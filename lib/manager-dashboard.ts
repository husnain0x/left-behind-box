import "server-only";
import { database } from "@/lib/database";
import type { DashboardBucket } from "@/lib/custody";

export async function readDashboard(workspaceId = "hotel-main") {
  const [items, settings] = await Promise.all([
    database().query<{
      id: string; location: string; shelf: string; bucket: DashboardBucket;
      deadline: Date | null; description: string; reason: string | null; asOf: Date; nextTransition: Date | null;
    }>(`
      WITH custody AS MATERIALIZED (
        SELECT c.* FROM item_custody c
        JOIN found_items fi ON fi.id = c.id
        WHERE fi.workspace_id = $1 AND fi.archived_at IS NULL
      )
      SELECT i.id, COALESCE(rooms.label, 'Lobby') AS location, i.shelf, i.description, queue.bucket, queue.reason,
        CASE queue.bucket WHEN 'pickup' THEN c.pickup_deadline WHEN 'expiring' THEN c.hold_until WHEN 'donation' THEN c.hold_until END AS deadline,
        statement_timestamp() AS "asOf", (SELECT min(next_transition) FROM custody) AS "nextTransition"
      FROM custody c JOIN found_items i ON i.id = c.id LEFT JOIN rooms ON rooms.id = i.room_id
      JOIN item_release_state s ON s.id=i.id
      CROSS JOIN LATERAL (
        SELECT c.bucket, NULL::text AS reason WHERE c.bucket IS NOT NULL
        UNION ALL SELECT 'disputed', 'Competing claimants. A manager must verify one claim.'
          WHERE s.disputed AND c.bucket IS NOT NULL
        UNION ALL SELECT 'sensitive',
          CASE WHEN s.approval_on_hold THEN 'A manager must confirm the earlier approval.'
               WHEN s.disputed THEN 'Resolve the dispute and confirm manager approval.'
               ELSE 'This sensitive claim needs manager approval.' END
          WHERE s.sensitive_pending AND c.bucket IS NOT NULL
      ) queue
      ORDER BY deadline NULLS LAST, i.item_number
    `, [workspaceId]),
    database().query<{ hold_days: number }>("SELECT hold_days FROM hotel_hold_settings WHERE singleton"),
  ]);
  return {
    rows: items.rows,
    asOf: items.rows[0]?.asOf ?? new Date(),
    nextTransition: items.rows[0]?.nextTransition ?? null,
    defaultDays: settings.rows[0].hold_days,
  };
}
