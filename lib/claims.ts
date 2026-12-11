import "server-only";

import { createHash, createHmac, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { database } from "@/lib/database";
import { sendResendEmail, testRecipientError } from "@/lib/resend";
import type { GuestOutcome } from "@/lib/claim-outcome";
import { siteOrigin } from "@/lib/site-origin";
import { mentionsWalletContents, requiresSecureStorage } from "@/lib/item-safety";

export const itemIdPattern = /^LF-\d{4,19}$/;
export const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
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

export async function lockItem(client: PoolClient, itemId: string, workspaceId?: string) {
  const { rows: [item] } = await client.query<{ category: string; sensitive: boolean; high_value: boolean; donated_at: Date | null; archived_at: Date | null }>(
    workspaceId
      ? "SELECT category, sensitive, high_value, donated_at, archived_at FROM found_items WHERE id=$1 AND workspace_id=$2 FOR UPDATE"
      : "SELECT category, sensitive, high_value, donated_at, archived_at FROM found_items WHERE id=$1 FOR UPDATE",
    workspaceId ? [itemId, workspaceId] : [itemId],
  );
  if (!item || item.donated_at || item.archived_at) return null;
  const handedOver = await client.query("SELECT 1 FROM claim_handovers WHERE item_id=$1", [itemId]);
  return handedOver.rowCount ? null : item;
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

export async function sendInvitation(itemId: string, source: string, renewNonce?: string, workspaceId?: string): Promise<{ accepted?: boolean; error?: string }> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.CLAIM_FROM_EMAIL;
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!key || !from || !secret) return { error: "Set RESEND_API_KEY and CLAIM_FROM_EMAIL before sending." };
  let origin: string;
  try { origin = siteOrigin("CLAIM_BASE_URL"); } catch {
    return { error: "Set CLAIM_BASE_URL to the final HTTPS address of this demo." };
  }

  const reserved = await transaction(async (client) => {
    if (!await lockItem(client, itemId, workspaceId)) return { error: "This item is no longer in hotel custody." };
    const { rows: [contact] } = await client.query<{ email: string }>(`
      SELECT s.guest_email AS email FROM found_items i
      JOIN guest_stays s ON s.room_id=i.room_id AND s.workspace_id=i.workspace_id
      WHERE i.id=$1 AND s.id=$2
      UNION ALL
      SELECT r.guest_email FROM lost_reports r
      JOIN found_items i ON i.id=r.matched_item_id AND i.workspace_id=r.workspace_id
      WHERE r.matched_item_id=$1 AND 'report:' || r.id::text=$2
    `, [itemId, source]);
    if (!contact) return { error: "Confirm a stay for this room or match the guest’s lost-item report first." };
    const restriction = testRecipientError([contact.email]);
    if (restriction) return { error: restriction };
    const { rows: [latest] } = await client.query<Invitation>(`
      SELECT *, expires_at <= clock_timestamp() AS expired FROM claim_invitations
      WHERE item_id=$1 AND claimant_key=lower(btrim($2)) ORDER BY expires_at DESC, nonce DESC LIMIT 1
    `, [itemId, contact.email]);
    if (latest && !latest.expired) {
      if (latest.delivery === "pending") return { nonce: latest.nonce };
      if (latest.delivery === "sent" && latest.nonce !== renewNonce) return { accepted: true };
    }
    const nonce = randomUUID();
    await client.query(`
      INSERT INTO claim_invitations (item_id, nonce, token_hash, recipient, sender, origin)
      VALUES ($1, $2, $3, $4, $5, $6)
    `, [itemId, nonce, hash(tokenFor(nonce, secret)), contact.email, from, origin]);
    return { nonce };
  });
  if (!reserved.nonce) return reserved;

  return transaction(async (client) => {
    if (!await lockItem(client, itemId)) return { error: "This item is no longer in hotel custody." };
    const { rows: [invitation] } = await client.query<Invitation>(`
      SELECT *, expires_at <= clock_timestamp() AS expired FROM claim_invitations
      WHERE item_id=$1 AND nonce=$2 FOR UPDATE
    `, [itemId, reserved.nonce]);
    if (!invitation || invitation.expired || invitation.delivery === "failed") {
      return { error: "The invitation changed. Refresh and try again." };
    }
    if (invitation.delivery === "sent") return { accepted: true };
    const restriction = testRecipientError([invitation.recipient]);
    if (restriction) return { error: restriction };
    const token = tokenFor(invitation.nonce, secret);
    if (hash(token) !== invitation.token_hash) return { error: "The signing secret changed. Wait for this link to expire before issuing a new one." };
    const link = `${invitation.origin}/claim#${token}`;
    try {
      const response = await sendResendEmail(key, `claim/${invitation.nonce}`, {
        from: invitation.sender, to: [invitation.recipient],
        subject: "A message from the hotel about lost property",
        text: `Open this private link within 24 hours to submit a lost-property claim or respond to the hotel:\n\n${link}\n\nIf you did not leave anything behind, you can ignore this email.`,
      });
      if (!response.ok) {
        if ([400, 401, 403, 404, 422].includes(response.status)) {
          await client.query("UPDATE claim_invitations SET delivery='failed' WHERE nonce=$1", [invitation.nonce]);
        }
        return { error: "Resend did not accept the invitation. Check the sender and API settings, then retry." };
      }
      const sent = await response.json() as { id?: string };
      if (!sent.id) return { error: "The email response could not be confirmed. Retry the invitation." };
      await client.query("UPDATE claim_invitations SET delivery='sent', message_id=$2 WHERE nonce=$1", [invitation.nonce, sent.id]);
      return { accepted: true };
    } catch {
      return { error: "The email response could not be confirmed. Retry the invitation." };
    }
  });
}

export type ClaimResult =
  | { state: "expired" | "invalid" | "unavailable" }
  | { state: "open"; descriptionMode: "collection" | "exterior" | "general" }
  | { state: "submitted"; id: string; outcome?: GuestOutcome; question?: { id: string; text: string }; underReview?: boolean };

export async function readClaim(token: unknown, client: Pick<PoolClient, "query"> = database()): Promise<ClaimResult> {
  if (typeof token !== "string" || !tokenPattern.test(token)) return { state: "invalid" };
  const { rows: [row] } = await client.query<{
    id: string | null; expired: boolean; category: string; outcome: GuestOutcome | null;
    question: { id: string; text: string } | null; under_review: boolean;
  }>(`
    SELECT c.id, i.category,
      CASE WHEN n.legacy_link AND r.decision IS NOT NULL
        THEN greatest(r.decided_at, h.recorded_at, r.pickup_deadline) + interval '30 days' <= clock_timestamp()
        ELSE n.expires_at <= clock_timestamp() END AS expired,
      CASE WHEN r.decision='declined' OR h.claim_id=c.id OR s.release_claim_id=c.id THEN json_build_object(
        'decision', r.decision, 'location', r.pickup_location, 'instructions', r.pickup_instructions,
        'deadline', r.pickup_deadline, 'method', CASE WHEN h.claim_id=c.id THEN h.method END,
        'carrier', CASE WHEN h.claim_id=c.id THEN h.carrier END, 'tracking', CASE WHEN h.claim_id=c.id THEN h.tracking END,
        'asOf', statement_timestamp()
      ) END AS outcome,
      CASE WHEN r.claim_id IS NULL AND i.donated_at IS NULL AND h.item_id IS NULL AND q.id IS NOT NULL
        THEN json_build_object('id', q.id, 'text', q.question) END AS question,
      COALESCE(r.decision='approved' AND h.claim_id IS DISTINCT FROM c.id AND s.release_claim_id IS DISTINCT FROM c.id, false) AS under_review
    FROM claim_invitations n JOIN found_items i ON i.id=n.item_id JOIN item_release_state s ON s.id=i.id
    LEFT JOIN guest_claims c ON c.item_id=i.id AND c.claimant_key=n.claimant_key
    LEFT JOIN claim_reviews r ON r.claim_id=c.id
    LEFT JOIN claim_handovers h ON h.item_id=i.id
    LEFT JOIN claim_followups q ON q.claim_id=c.id AND q.answered_at IS NULL
    WHERE n.token_hash=$1 AND n.delivery <> 'failed'
      AND ((i.donated_at IS NULL AND h.item_id IS NULL) OR c.id IS NOT NULL)
  `, [hash(token)]);
  if (!row) return { state: "invalid" };
  if (row.expired) return { state: "expired" };
  if (!row.id) return { state: "open", descriptionMode: requiresSecureStorage(row.category) ? "collection" : row.category === "Wallet" ? "exterior" : "general" };
  return {
    state: "submitted", id: row.id, question: row.question ?? undefined, underReview: row.under_review,
    outcome: row.outcome ? { ...row.outcome, asOf: new Date(row.outcome.asOf), deadline: row.outcome.deadline && new Date(row.outcome.deadline) } : undefined,
  };
}

export async function recordClaim(token: unknown, description: string, questionId?: string): Promise<ClaimResult | { error: string }> {
  if (typeof token !== "string" || !tokenPattern.test(token)) return { state: "invalid" };
  return transaction(async (client) => {
    const { rows: [link] } = await client.query<{ item_id: string; claimant_key: string }>(
      "SELECT item_id, claimant_key FROM claim_invitations WHERE token_hash=$1", [hash(token)],
    );
    if (!link) return { state: "invalid" };
    const item = await lockItem(client, link.item_id);
    const current = await readClaim(token, client);
    if (!item) return current.state === "open" ? { state: "invalid" } : current;
    if (item.category === "Wallet" && mentionsWalletContents(description)) return { error: "Describe the wallet’s exterior only." };
    if (current.state === "submitted" && current.question && questionId === current.question.id) {
      await client.query(`
        UPDATE claim_followups SET answer=$2, answered_at=clock_timestamp()
        WHERE id=$1 AND claim_id=$3 AND answered_at IS NULL
      `, [questionId, description, current.id]);
    } else if (current.state === "open" && !questionId) {
      await client.query(`
        INSERT INTO guest_claims (item_id, claimant_key, description) VALUES ($1,$2,$3)
        ON CONFLICT (item_id, claimant_key) DO NOTHING
      `, [link.item_id, link.claimant_key, requiresSecureStorage(item.category) ? "Guest will identify the item in person." : description]);
    }
    return readClaim(token, client);
  });
}
