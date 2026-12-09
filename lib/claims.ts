import "server-only";

import { createHash, createHmac, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { database } from "@/lib/database";
import { sendResendEmail } from "@/lib/resend";
import type { GuestOutcome } from "@/lib/claim-outcome";
import { siteOrigin } from "@/lib/site-origin";

export const itemIdPattern = /^LF-\d{4,19}$/;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const tokenFor = (nonce: string, secret: string) => createHmac("sha256", secret).update(`claim/v1/${nonce}`).digest("base64url");

export async function transaction<T>(run: (client: PoolClient) => Promise<T>) {
  const client = await database().connect();
  let broken = false;
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { broken = true; }
    throw error;
  } finally {
    client.release(broken);
  }
}

interface Invitation {
  nonce: string;
  recipient: string;
  sender: string;
  origin: string;
  token_hash: string;
  delivery: string;
  expired: boolean;
}

export async function sendInvitation(itemId: string, confirmedStayId: string): Promise<{ accepted?: boolean; error?: string }> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.CLAIM_FROM_EMAIL;
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!key || !from || !secret) return { error: "Set RESEND_API_KEY and CLAIM_FROM_EMAIL before sending." };
  let origin: string;
  try { origin = siteOrigin("CLAIM_BASE_URL"); } catch {
    return { error: "Set CLAIM_BASE_URL to the final HTTPS address of this demo." };
  }

  const reserved = await transaction(async (client) => {
    const { rows: [item] } = await client.query<{ stay_id: string; email: string }>(`
      SELECT i.stay_id, s.guest_email AS email FROM found_items i
      JOIN guest_stays s ON s.id = i.stay_id WHERE i.id = $1 FOR UPDATE OF i
    `, [itemId]);
    if (!item || item.stay_id !== confirmedStayId) return { error: "Refresh and confirm the current linked guest before sending." };
    if ((await client.query("SELECT 1 FROM found_items WHERE id = $1 AND donated_at IS NOT NULL", [itemId])).rowCount) {
      return { error: "This item has been donated." };
    }
    const { rows: [invitation] } = await client.query<Invitation>(`
      SELECT *, expires_at <= clock_timestamp() AS expired FROM claim_invitations
      WHERE item_id = $1 FOR UPDATE
    `, [itemId]);
    const claimed = invitation && (await client.query("SELECT 1 FROM guest_claims WHERE item_id = $1", [itemId])).rowCount;
    if (claimed || (invitation?.delivery === "sent" && !invitation.expired)) return { accepted: true };
    if (invitation && !invitation.expired && invitation.delivery === "pending") {
      if (invitation.recipient !== item.email) return { error: "The guest email changed. Wait for the previous invitation to expire before sending again." };
      return { nonce: invitation.nonce };
    }

    const nonce = randomUUID();
    await client.query(`
      INSERT INTO claim_invitations (item_id, nonce, token_hash, recipient, sender, origin)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (item_id) DO UPDATE SET nonce = EXCLUDED.nonce, token_hash = EXCLUDED.token_hash,
        recipient = EXCLUDED.recipient, sender = EXCLUDED.sender, origin = EXCLUDED.origin,
        expires_at = EXCLUDED.expires_at, delivery = 'pending', message_id = NULL
    `, [itemId, nonce, hash(tokenFor(nonce, secret)), item.email, from, origin]);
    return { nonce };
  });
  if (!reserved.nonce) return { accepted: reserved.accepted, error: reserved.error };

  return transaction(async (client) => {
    const { rows: [item] } = await client.query("SELECT donated_at FROM found_items WHERE id = $1 FOR UPDATE", [itemId]);
    if (!item || item.donated_at) return { error: "This item is no longer in custody." };
    const { rows: [invitation] } = await client.query<Invitation>(`
      SELECT *, expires_at <= now() AS expired FROM claim_invitations
      WHERE item_id = $1 AND nonce = $2 FOR UPDATE
    `, [itemId, reserved.nonce]);
    if (!invitation || invitation.expired || invitation.delivery === "failed") {
      return { error: "The invitation changed. Refresh and try again." };
    }
    if (invitation.delivery === "sent") return { accepted: true };
    const token = tokenFor(invitation.nonce, secret);
    if (hash(token) !== invitation.token_hash) return { error: "The signing secret changed. This invitation must expire before it can be replaced." };
    const link = `${invitation.origin}/claim#${token}`;
    try {
      const response = await sendResendEmail(key, `claim/${invitation.nonce}`, {
          from: invitation.sender, to: [invitation.recipient],
          subject: "A message from the hotel about lost property",
          text: `The hotel invites you to submit a private lost-property claim. Open this link before it expires:\n\n${link}\n\nIf you did not leave anything behind, you can ignore this email.`,
      });
      if (!response.ok) {
        if ([400, 401, 403, 404, 422].includes(response.status)) {
          await client.query("UPDATE claim_invitations SET delivery = 'failed' WHERE item_id = $1", [itemId]);
        }
        return { error: "Resend did not accept the invitation. Check the sender and API settings, then retry." };
      }
      const sent = await response.json() as { id?: string };
      if (!sent.id) return { error: "The email response could not be confirmed. Retry the invitation." };
      await client.query("UPDATE claim_invitations SET delivery = 'sent', message_id = $2 WHERE item_id = $1", [itemId, sent.id]);
      return { accepted: true };
    } catch {
      return { error: "The email response could not be confirmed. Retry the invitation." };
    }
  });
}

export type ClaimResult = { state: "open" | "expired" | "invalid" | "unavailable" } | { state: "submitted"; id: string; outcome?: GuestOutcome };

export async function readClaim(token: unknown): Promise<ClaimResult> {
  if (typeof token !== "string" || !tokenPattern.test(token)) return { state: "invalid" };
  const { rows: [row] } = await database().query<{ id: string | null; expired: boolean; outcome: GuestOutcome | null }>(`
    SELECT c.id, CASE WHEN r.decision IS NULL THEN n.expires_at <= now()
                     ELSE greatest(r.decided_at, h.recorded_at, r.pickup_deadline) + interval '30 days' <= now() END AS expired,
      CASE WHEN r.decision IS NOT NULL THEN json_build_object(
        'decision', r.decision, 'location', r.pickup_location, 'instructions', r.pickup_instructions,
        'deadline', r.pickup_deadline, 'method', h.method, 'carrier', h.carrier, 'tracking', h.tracking,
        'asOf', statement_timestamp()
      ) END AS outcome
    FROM claim_invitations n JOIN found_items i ON i.id = n.item_id LEFT JOIN guest_claims c ON c.item_id = n.item_id
    LEFT JOIN claim_reviews r ON r.item_id = n.item_id LEFT JOIN claim_handovers h ON h.item_id = n.item_id
    WHERE n.token_hash = $1 AND n.delivery <> 'failed' AND (i.donated_at IS NULL OR c.id IS NOT NULL)
  `, [hash(token)]);
  if (!row) return { state: "invalid" };
  if (row.expired) return { state: "expired" };
  return row.id ? {
    state: "submitted", id: row.id,
    outcome: row.outcome ? { ...row.outcome, asOf: new Date(row.outcome.asOf), deadline: row.outcome.deadline && new Date(row.outcome.deadline) } : undefined,
  } : { state: "open" };
}

export async function recordClaim(token: unknown, description: string): Promise<ClaimResult> {
  if (typeof token !== "string" || !tokenPattern.test(token)) return { state: "invalid" };
  return transaction(async (client) => {
    const tokenHash = hash(token);
    const { rows: [item] } = await client.query(`
      SELECT i.donated_at FROM found_items i JOIN claim_invitations n ON n.item_id = i.id
      WHERE n.token_hash = $1 FOR UPDATE OF i
    `, [tokenHash]);
    if (!item || item.donated_at) return { state: "invalid" };
    const { rows: [invitation] } = await client.query<{ item_id: string; expired: boolean }>(`
      SELECT item_id, expires_at <= clock_timestamp() AS expired FROM claim_invitations
      WHERE token_hash = $1 AND delivery <> 'failed' FOR UPDATE
    `, [tokenHash]);
    if (!invitation) return { state: "invalid" };
    if (invitation.expired) return { state: "expired" };
    const { rows: [saved] } = await client.query<{ id: string }>(`
      INSERT INTO guest_claims (item_id, description) VALUES ($1, $2) ON CONFLICT (item_id) DO NOTHING RETURNING id
    `, [invitation.item_id, description]);
    const id = saved?.id ?? (await client.query<{ id: string }>(
      "SELECT id FROM guest_claims WHERE item_id = $1", [invitation.item_id],
    )).rows[0].id;
    return { state: "submitted", id };
  });
}
