import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";

export function hashTrackingToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function generateTrackingToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashTrackingToken(token) };
}

/**
 * Seeds a realistic, completely fictional demonstration dataset inside an isolated
 * workspace (either a newly registered evaluator's sandbox workspace or hotel-main demo).
 * Covers all scenarios required by the project pitch and Phase 9:
 *  - Clear semantic match ("phone plug with blue tape near reception" <-> "White USB-C charger with blue strip, Lobby")
 *  - Multiple similar items / ambiguity (two black phones)
 *  - No reliable match
 *  - Conflicting item description
 *  - High-value item (watch) and sensitive item (passport)
 */
export async function seedWorkspaceDemoData(client: PoolClient, workspaceId: string, staffId: string | null) {
  // Ensure base rooms exist.
  await client.query(`
    INSERT INTO rooms (id, label)
    VALUES ('101', 'Room 101'), ('204', 'Room 204'), ('307', 'Room 307')
    ON CONFLICT (id) DO NOTHING
  `);

  const existingItems = await client.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM found_items WHERE workspace_id = $1",
    [workspaceId],
  );
  if ((existingItems.rows[0]?.count ?? 0) > 0) return;

  // Insert fictional guest stays scoped to this workspace.
  const stay1 = randomUUID();
  const stay2 = randomUUID();
  const stay3 = randomUUID();
  await client.query(
    `INSERT INTO guest_stays (id, workspace_id, room_id, guest_name, guest_email, check_in, checkout)
     VALUES
       ($1, $4, '204', 'Ayesha Khan (Demo)', 'ayesha.demo@example.com', '2026-12-07 14:00', '2026-12-09 10:00'),
       ($2, $4, '101', 'Mira Patel (Demo)', 'mira.demo@example.com', '2026-12-08 15:00', '2026-12-10 10:00'),
       ($3, $4, '307', 'Omar Malik (Demo)', 'omar.demo@example.com', '2026-12-08 14:00', '2026-12-12 10:00')
     ON CONFLICT DO NOTHING`,
    [stay1, stay2, stay3, workspaceId],
  );

  // Insert 7 fictional found items covering all key AI matching & hotel security scenarios.
  const demoItems = [
    {
      category: "Electronics",
      description: "White USB-C charger with a blue strip wrapped near the adapter plug, found by the front lobby seating.",
      foundAt: "2026-12-09 11:15",
      roomId: null,
      shelf: "Cupboard A, Shelf 2",
      stayId: null,
      highValue: false,
      sensitive: false,
      brand: "Anker",
      model: "USB-C 30W",
      color: "White",
      material: "Plastic",
      distinguishing: "Blue adhesive strip around the plug",
    },
    {
      category: "Phone",
      description: "Black smartphone in a matte dark silicone case with a small silver star sticker near the camera bump.",
      foundAt: "2026-12-10 09:40",
      roomId: "204",
      shelf: "Locker B, Slot 4",
      stayId: stay1,
      highValue: true,
      sensitive: false,
      brand: "Apple",
      model: "iPhone 15",
      color: "Black",
      material: "Glass and aluminum",
      distinguishing: "Matte black silicone case with small silver star sticker near camera",
    },
    {
      category: "Phone",
      description: "Black smartphone in a plain dark rubber bumper cover with a small scuff on the lower-left edge.",
      foundAt: "2026-12-10 13:20",
      roomId: null,
      shelf: "Locker B, Slot 5",
      stayId: null,
      highValue: true,
      sensitive: false,
      brand: "Samsung",
      model: "Galaxy S24",
      color: "Black",
      material: "Glass and metal",
      distinguishing: "Plain dark bumper cover, scuff on bottom-left corner",
    },
    {
      category: "Accessories",
      description: "Silver analog wristwatch with stainless steel bracelet and dark blue dial in a soft grey pouch.",
      foundAt: "2026-12-09 16:30",
      roomId: "101",
      shelf: "Safe Tray 1",
      stayId: stay2,
      highValue: true,
      sensitive: false,
      brand: "Seiko",
      model: "Presage",
      color: "Silver",
      material: "Stainless steel",
      distinguishing: "Dark blue dial, kept in soft grey travel pouch",
    },
    {
      category: "Wallet",
      description: "Dark brown textured leather bifold wallet with a lightly scuffed bottom corner.",
      foundAt: "2026-12-09 19:05",
      roomId: "307",
      shelf: "Cupboard C, Shelf 1",
      stayId: stay3,
      highValue: false,
      sensitive: false,
      brand: null,
      model: null,
      color: "Brown",
      material: "Leather",
      distinguishing: "Scuffed lower corner, exterior stitch line",
    },
    {
      category: "Clothing",
      description: "Navy waterproof rain jacket with grey hood lining and zip pockets.",
      foundAt: "2026-12-08 20:10",
      roomId: null,
      shelf: "Coat Rack 2",
      stayId: null,
      highValue: false,
      sensitive: false,
      brand: "Uniqlo",
      model: "Blocktech Parka",
      color: "Navy",
      material: "Polyester",
      distinguishing: "Grey hood lining",
    },
    {
      category: "Passport",
      description: "Held in secure storage.",
      foundAt: "2026-12-10 08:50",
      roomId: "101",
      shelf: "SAFE-A-2",
      stayId: stay2,
      highValue: true,
      sensitive: true,
      brand: null,
      model: null,
      color: null,
      material: null,
      distinguishing: null,
    },
    // Only newly registered sandboxes get this walkthrough record.
    ...(staffId && workspaceId === `user:${staffId}` ? [{
      category: "Electronics",
      description: "Dark over-ear wireless headphones in a hard zip case with a crimson tag, found in the lobby.",
      foundAt: "2026-12-10 11:30",
      roomId: null,
      shelf: "Cupboard B, Shelf 4",
      stayId: null,
      highValue: false,
      sensitive: false,
      brand: null,
      model: null,
      color: "Graphite",
      material: null,
      distinguishing: "Crimson tag on the case",
    }] : []),
  ];

  for (const item of demoItems) {
    await client.query(
      `INSERT INTO found_items (
         workspace_id, category, description, found_at, room_id, shelf, stay_id,
         submitted_by, high_value, sensitive, brand, model, color, material, distinguishing_features
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [
        workspaceId,
        item.category,
        item.description,
        item.foundAt,
        item.roomId,
        item.shelf,
        item.stayId,
        staffId,
        item.highValue,
        item.sensitive,
        item.brand,
        item.model,
        item.color,
        item.material,
        item.distinguishing,
      ],
    );
  }

  // Insert 4 realistic fictional lost-item reports matching our key test scenarios.
  const demoReports = [
    {
      guestName: "Zainab Tariq (Demo)",
      guestEmail: "zainab.demo@example.com",
      category: "Electronics",
      lostOn: "2026-12-09",
      location: "Near reception",
      description: "A phone plug with blue tape near reception.",
      color: "White",
      distinguishing: "Blue tape wrapped on it",
    },
    {
      guestName: "Hassan Raza (Demo)",
      guestEmail: "hassan.demo@example.com",
      category: "Phone",
      lostOn: "2026-12-10",
      location: "Hotel lobby or room",
      description: "I left my black mobile phone somewhere in the hotel yesterday morning.",
      color: "Black",
      distinguishing: null,
    },
    {
      guestName: "Nadia Qureshi (Demo)",
      guestEmail: "nadia.demo@example.com",
      category: "Accessories",
      lostOn: "2026-12-09",
      location: "Room 101",
      description: "Gold analog watch with brown leather strap.",
      color: "Gold",
      distinguishing: "Brown leather strap",
    },
    {
      guestName: "Kamran Siddiqui (Demo)",
      guestEmail: "kamran.demo@example.com",
      category: "Other",
      lostOn: "2026-12-10",
      location: "Poolside lounge",
      description: "Red woven camera strap with quick-release clips.",
      color: "Red",
      distinguishing: "Quick-release clips",
    },
  ];

  for (const report of demoReports) {
    const token = generateTrackingToken();
    await client.query(
      `INSERT INTO lost_reports (
         workspace_id, guest_name, guest_email, category, lost_on, location,
         description, color, distinguishing_features, tracking_token_hash
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        workspaceId,
        report.guestName,
        report.guestEmail,
        report.category,
        report.lostOn,
        report.location,
        report.description,
        report.color,
        report.distinguishing,
        token.hash,
      ],
    );
  }
}
