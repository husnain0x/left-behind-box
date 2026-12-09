import "server-only";

import { database } from "@/lib/database";
import { transaction } from "@/lib/claims";
import { claimDate } from "@/lib/claim-outcome";
import { sendResendEmail, testRecipientError } from "@/lib/resend";

export async function sendApprovalEmail(itemId: string, claimId: string) {
  const { rows: [claim] } = await database().query<{ claimant_key: string }>(
    "SELECT claimant_key FROM guest_claims WHERE id=$1 AND item_id=$2", [claimId, itemId],
  );
  if (!claim) return { error: "Choose an approved claim." };
  const restriction = testRecipientError([claim.claimant_key]);
  if (restriction) return { error: restriction };
  const key = process.env.RESEND_API_KEY;
  const from = process.env.CLAIM_FROM_EMAIL;
  if (!key || !from) {
    await database().query(`
      UPDATE claim_reviews SET email_status = 'failed', email_updated_at = now()
      WHERE item_id = $1 AND claim_id = $2 AND decision = 'approved' AND email_status IN ('unsent', 'failed')
    `, [itemId, claimId]);
    return { error: "Set RESEND_API_KEY and CLAIM_FROM_EMAIL, then retry the approval email." };
  }

  // Persist an attempt before contacting Resend, so a lost response still has a retry deadline.
  await database().query(`
    UPDATE claim_reviews SET email_status = 'uncertain', email_first_attempt = COALESCE(email_first_attempt, now()),
      email_updated_at = now(), email_sender = COALESCE(email_sender, $3)
    WHERE item_id = $1 AND claim_id = $2 AND decision = 'approved' AND email_status IN ('unsent', 'failed')
      AND EXISTS (SELECT 1 FROM item_release_state s WHERE s.id=$1 AND s.release_claim_id=$2)
  `, [itemId, claimId, from]);

  return transaction(async (client) => {
    await client.query("SELECT id FROM found_items WHERE id=$1 FOR UPDATE", [itemId]);
    const { rows: [row] } = await client.query<{
      id: string; recipient: string; email_status: string; email_sender: string; retry_expired: boolean;
      pickup_location: string; pickup_instructions: string; pickup_deadline: Date;
    }>(`
      SELECT c.id, c.claimant_key AS recipient, r.*, r.email_first_attempt + interval '23 hours' <= clock_timestamp() AS retry_expired
      FROM claim_reviews r JOIN guest_claims c ON c.id=r.claim_id JOIN item_release_state s ON s.id=r.item_id
      WHERE r.item_id=$1 AND r.claim_id=$2 AND s.release_claim_id=r.claim_id FOR UPDATE OF r
    `, [itemId, claimId]);
    if (!row) return { error: "The claim must be approved and cleared for release before sending an email." };
    if (row.email_status === "accepted") return {};
    if (row.retry_expired) return { error: "The delivery could not be confirmed and the safe retry window expired. Check the Resend email history before contacting the guest." };
    if (row.email_status !== "uncertain") return { error: "The previous attempt failed. Retry to send again." };

    const response = await sendResendEmail(key, `claim-approved/${row.id}`, {
      from: row.email_sender, to: [row.recipient], subject: "Your lost property claim was approved",
      text: `The hotel approved your lost property claim.\n\nPickup location: ${row.pickup_location}\nPickup instructions: ${row.pickup_instructions}\nPickup deadline: ${claimDate(row.pickup_deadline)}\n\nOpen your original private claim link to see the latest status.`,
    }).catch(() => null);
    if (response?.ok) {
      const result = await response.json().catch(() => null) as { id?: string } | null;
      if (result?.id) {
        await client.query("UPDATE claim_reviews SET email_status = 'accepted', email_message_id = $2, email_updated_at = now() WHERE claim_id = $1", [claimId, result.id]);
        return {};
      }
    }
    const definite = response && [400, 401, 403, 404, 422].includes(response.status);
    await client.query("UPDATE claim_reviews SET email_status = $2, email_updated_at = now() WHERE claim_id = $1", [claimId, definite ? "failed" : "uncertain"]);
    return { error: definite ? "Resend rejected the approval email. Check the settings and retry." : "Email delivery could not be confirmed. Retry using the same approval." };
  });
}
