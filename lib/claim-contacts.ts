import "server-only";
import type { Pool, PoolClient } from "pg";

type ClaimDb = Pool | PoolClient;

export function listClaimContacts(db: ClaimDb, itemId: string, workspaceId: string) {
  return db.query<{
    id: string; guest: string; email: string; source: "stay" | "report"; primaryStay: boolean;
    checkIn: string | null; checkout: string | null; nonce: string | null; delivery: string | null; expiresAt: Date | null;
  }>(`
    WITH contacts AS (
      SELECT s.id, s.guest_name AS guest, lower(btrim(s.guest_email)) AS email, 'stay' AS source,
        COALESCE(s.id=i.stay_id, false) AS "primaryStay",
        to_char(s.check_in, 'YYYY-MM-DD"T"HH24:MI') AS "checkIn",
        to_char(s.checkout, 'YYYY-MM-DD"T"HH24:MI') AS checkout
      FROM found_items i JOIN guest_stays s ON s.room_id=i.room_id AND s.workspace_id=i.workspace_id
      WHERE i.id=$1 AND i.workspace_id=$2 AND i.archived_at IS NULL
      UNION ALL
      SELECT 'report:' || r.id::text, r.guest_name, lower(btrim(r.guest_email)), 'report', false, NULL, NULL
      FROM lost_reports r JOIN found_items i ON i.id=r.matched_item_id AND i.workspace_id=r.workspace_id
      WHERE i.id=$1 AND i.workspace_id=$2 AND i.archived_at IS NULL AND r.archived_at IS NULL
    )
    SELECT contacts.*, n.nonce, CASE WHEN n.expires_at<=clock_timestamp() THEN 'expired' ELSE n.delivery END AS delivery, n.expires_at AS "expiresAt"
    FROM contacts LEFT JOIN LATERAL (
      SELECT nonce, delivery, expires_at FROM claim_invitations WHERE item_id=$1 AND claimant_key=contacts.email
      ORDER BY expires_at DESC, nonce DESC LIMIT 1
    ) n ON true ORDER BY "primaryStay" DESC, "checkIn" DESC NULLS LAST, id
  `, [itemId, workspaceId]);
}

export function linkClaimStay(db: ClaimDb, itemId: string, stayId: string, workspaceId: string) {
  return db.query(`
    UPDATE found_items i SET stay_id=s.id FROM guest_stays s
    WHERE i.id=$1 AND i.stay_id IS NULL AND i.donated_at IS NULL AND i.room_id=s.room_id AND s.id=$2
      AND i.workspace_id=$3 AND s.workspace_id=i.workspace_id AND i.archived_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM claim_handovers h WHERE h.item_id=i.id)
  `, [itemId, stayId, workspaceId]);
}
