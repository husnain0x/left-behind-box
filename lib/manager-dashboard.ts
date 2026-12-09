import "server-only";
import { database } from "@/lib/database";
import type { DashboardBucket } from "@/lib/custody";

export async function readDashboard() {
  const [items, settings] = await Promise.all([
    database().query<{
      id: string; location: string; shelf: string; bucket: DashboardBucket;
      deadline: Date | null; description: string; asOf: Date; nextTransition: Date | null;
    }>(`
      WITH custody AS MATERIALIZED (SELECT * FROM item_custody)
      SELECT i.id, COALESCE(rooms.label, 'Lobby') AS location, i.shelf, i.description, c.bucket,
        CASE c.bucket WHEN 'pickup' THEN c.pickup_deadline WHEN 'claims' THEN NULL ELSE c.hold_until END AS deadline,
        statement_timestamp() AS "asOf", (SELECT min(next_transition) FROM custody) AS "nextTransition"
      FROM custody c JOIN found_items i ON i.id = c.id LEFT JOIN rooms ON rooms.id = i.room_id
      WHERE c.bucket IS NOT NULL ORDER BY deadline NULLS LAST, i.item_number
    `),
    database().query<{ hold_days: number }>("SELECT hold_days FROM hotel_hold_settings WHERE singleton"),
  ]);
  return {
    rows: items.rows,
    asOf: items.rows[0]?.asOf ?? new Date(),
    nextTransition: items.rows[0]?.nextTransition ?? null,
    defaultDays: settings.rows[0].hold_days,
  };
}
