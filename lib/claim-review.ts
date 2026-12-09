import "server-only";

import { database } from "@/lib/database";
import { transaction } from "@/lib/claims";
import { claimDate } from "@/lib/claim-outcome";
import { sendResendEmail } from "@/lib/resend";

export async function sendApprovalEmail(itemId: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.CLAIM_FROM_EMAIL;
  if (!key || !from) {
    await database().query(`
      UPDATE claim_reviews SET email_status = 'failed', email_updated_at = now()
      WHERE item_id = $1 AND decision = 'approved' AND email_status IN ('unsent', 'failed')
    `, [itemId]);
    return { error: "Set RESEND_API_KEY and CLAIM_FROM_EMAIL, then retry the approval email." };
  }

  // Persist an attempt before contacting Resend, so a lost response still has a retry deadline.
  await database().query(`
    UPDATE claim_reviews SET email_status = 'uncertain', email_first_attempt = COALESCE(email_first_attempt, now()),
      email_updated_at = now(), email_sender = COALESCE(email_sender, $2)
    WHERE item_id = $1 AND decision = 'approved' AND email_status IN ('unsent', 'failed')
  `, [itemId, from]);

  return transaction(async (client) => {
    const { rows: [row] } = await client.query<{
      id: string; recipient: string; email_status: string; email_sender: string; retry_expired: boolean;
      pickup_location: string; pickup_instructions: string; pickup_deadline: Date;
    }>(`
      SELECT c.id, n.recipient, r.*, r.email_first_attempt + interval '23 hours' <= clock_timestamp() AS retry_expired
      FROM claim_reviews r JOIN guest_claims c USING (item_id) JOIN claim_invitations n USING (item_id)
      WHERE r.item_id = $1 AND r.decision = 'approved' FOR UPDATE OF r
    `, [itemId]);
    if (!row) return { error: "Approve the claim before sending an email." };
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
        await client.query("UPDATE claim_reviews SET email_status = 'accepted', email_message_id = $2, email_updated_at = now() WHERE item_id = $1", [itemId, result.id]);
        return {};
      }
    }
    const definite = response && [400, 401, 403, 404, 422].includes(response.status);
    await client.query("UPDATE claim_reviews SET email_status = $2, email_updated_at = now() WHERE item_id = $1", [itemId, definite ? "failed" : "uncertain"]);
    return { error: definite ? "Resend rejected the approval email. Check the settings and retry." : "Email delivery could not be confirmed. Retry using the same approval." };
  });
}
