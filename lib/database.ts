import "server-only";

import { createHash } from "node:crypto";
import { Pool } from "pg";
import type {
  FoundItem, GuestStay, NewGuestStay, RegisterItem, Room, Stay,
} from "@/lib/register";

let pool: Pool | undefined;

class DatabaseNotConfigured extends Error {}

export function database() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new DatabaseNotConfigured();
  if (!pool) {
    pool = new Pool({
      connectionString,
      connectionTimeoutMillis: 10000,
      enableChannelBinding: true,
      max: 5,
    });
    // An idle connection can be closed by the database. The pool replaces it.
    pool.on("error", () => {});
  }
  return pool;
}

export function hasDatabaseCode(error: unknown, code: string) {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

export function databaseReadMessage(error: unknown) {
  if (error instanceof DatabaseNotConfigured) {
    return "Add DATABASE_URL to .env.local and run npm.cmd run db:setup to connect the register.";
  }
  if (hasDatabaseCode(error, "42P01")) {
    return "The database is connected. Run npm.cmd run db:setup to create the register tables.";
  }
  return "The database couldn’t be reached. Check the connection and try again.";
}

export async function listRooms() {
  const { rows } = await database().query<Room>("SELECT id, label FROM rooms ORDER BY label");
  return rows;
}

const staySummaryColumns = `
  id, room_id AS room, guest_name AS guest,
  to_char(check_in, 'YYYY-MM-DD"T"HH24:MI') AS "checkIn",
  to_char(checkout, 'YYYY-MM-DD"T"HH24:MI') AS checkout
`;

export async function listGuestStays() {
  const { rows } = await database().query<GuestStay>(`
    SELECT ${staySummaryColumns}, guest_email AS email
    FROM guest_stays
    ORDER BY room_id, check_in
  `);
  return rows;
}

export async function listStayChoices() {
  const { rows } = await database().query<Stay>(`
    SELECT ${staySummaryColumns}
    FROM guest_stays
    ORDER BY room_id, check_in
  `);
  return rows;
}

export async function listFoundItems() {
  const { rows } = await database().query<RegisterItem>(`
    SELECT i.id, i.category, i.description,
           COALESCE(i.room_id, 'lobby') AS location,
           COALESCE(r.label, 'Lobby') AS "locationName",
           to_char(i.found_at, 'YYYY-MM-DD"T"HH24:MI') AS "foundAt",
           i.shelf, i.stay_id AS "stayId", i.legacy_id AS "legacyId",
           (i.photo_pathname IS NOT NULL AND i.category NOT IN ('Passport','Bank card','Wallet')) AS "hasPhoto",
           i.found_at AT TIME ZONE hotel_time_zone() AS "foundInstant", i.hold_until AS "holdUntil",
           COALESCE(i.donated_at, h.recorded_at) AS "custodyEndedAt", i.donated_at AS "donatedAt",
           statement_timestamp() AS "asOf",
           (claims.awaiting_review > 0 OR claims.disputed OR claims.approved_claim_id IS NOT NULL) AS "activeClaim",
           claims.pickup_deadline AS "pickupDeadline", h.method AS "custodyMethod",
           CASE WHEN s.id IS NOT NULL THEN json_build_object(
             'guest', s.guest_name,
             'checkIn', to_char(s.check_in, 'YYYY-MM-DD"T"HH24:MI'),
             'checkout', to_char(s.checkout, 'YYYY-MM-DD"T"HH24:MI')
           ) END AS stay
    FROM found_items AS i
    LEFT JOIN rooms AS r ON r.id = i.room_id
    LEFT JOIN guest_stays AS s ON s.id = i.stay_id
    LEFT JOIN claim_handovers h ON h.item_id = i.id
    JOIN item_release_state claims ON claims.id = i.id
    ORDER BY i.item_number DESC
  `);
  return rows;
}

export async function findItemPhoto(id: string) {
  const { rows: [item] } = await database().query<{ photo_pathname: string | null }>(
    "SELECT photo_pathname FROM found_items WHERE id = $1 AND category NOT IN ('Passport','Bank card','Wallet')",
    [id],
  );
  return item?.photo_pathname ?? null;
}

export async function insertGuestStay(stay: NewGuestStay) {
  await database().query(`
    INSERT INTO guest_stays (room_id, guest_name, guest_email, check_in, checkout)
    VALUES ($1, $2, $3, $4, $5)
  `, [stay.room, stay.guest, stay.email, stay.checkIn, stay.checkout]);
}

export async function importLegacyItems(items: FoundItem[]) {
  const payload = items.map((item) => ({
    ...item,
    importKey: createHash("sha256").update(JSON.stringify([
      item.id, item.category, item.description, item.foundAt, item.location, item.shelf, item.stayId,
    ])).digest("hex"),
  }));

  // One statement imports the full batch or rolls it back together.
  const { rowCount } = await database().query(`
    INSERT INTO found_items (category, description, found_at, room_id, shelf, stay_id, legacy_id, legacy_key)
    SELECT category, description, "foundAt", NULLIF(location, 'lobby'), shelf, "stayId", id, "importKey"
    FROM jsonb_to_recordset($1::jsonb) AS item (
      id text, category text, description text, "foundAt" timestamp,
      location text, shelf text, "stayId" text, "importKey" text
    )
    ON CONFLICT (legacy_key) DO NOTHING
  `, [JSON.stringify(payload)]);
  return rowCount ?? 0;
}
