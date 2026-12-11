import { createHash, randomBytes } from "node:crypto";
import nextEnv from "@next/env";
import pg from "pg";

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

/**
 * Seeds realistic, clearly fictional demonstration records into the main hotel
 * workspace ('hotel-main') so staff accounts have all pitch & Phase 9 scenarios ready:
 *  - Semantic match ("White USB-C charger with blue strip in Lobby" <-> "phone plug with blue tape near reception")
 *  - Two similar black phones (ambiguity & clarification re-evaluation)
 *  - Conflicting watch description
 *  - No-match lost report
 *  - High-value watch and sensitive passport
 */
async function seedDemo() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("Set DATABASE_URL before seeding demo records.");
    process.exitCode = 1;
    return;
  }

  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10000, enableChannelBinding: true });
  await client.connect();
  try {
    await client.query("BEGIN");

    const demoItems = [
      {
        key: "demo-pitch-charger-lobby",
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
        key: "demo-ambiguous-phone-1",
        category: "Phone",
        description: "Black smartphone in a matte dark silicone case with a small silver star sticker near the camera bump.",
        foundAt: "2026-12-10 09:40",
        roomId: "204",
        shelf: "Locker B, Slot 4",
        stayId: null,
        highValue: true,
        sensitive: false,
        brand: "Apple",
        model: "iPhone 15",
        color: "Black",
        material: "Glass and aluminum",
        distinguishing: "Matte black silicone case with small silver star sticker near camera",
      },
      {
        key: "demo-ambiguous-phone-2",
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
        key: "demo-highvalue-watch",
        category: "Accessories",
        description: "Silver analog wristwatch with stainless steel bracelet and dark blue dial in a soft grey pouch.",
        foundAt: "2026-12-09 16:30",
        roomId: "101",
        shelf: "Safe Tray 1",
        stayId: null,
        highValue: true,
        sensitive: false,
        brand: "Seiko",
        model: "Presage",
        color: "Silver",
        material: "Stainless steel",
        distinguishing: "Dark blue dial, kept in soft grey travel pouch",
      },
      {
        key: "demo-leather-wallet",
        category: "Wallet",
        description: "Dark brown textured leather bifold wallet with a lightly scuffed bottom corner.",
        foundAt: "2026-12-09 19:05",
        roomId: "307",
        shelf: "Cupboard C, Shelf 1",
        stayId: null,
        highValue: false,
        sensitive: false,
        brand: null,
        model: null,
        color: "Brown",
        material: "Leather",
        distinguishing: "Scuffed lower corner, exterior stitch line",
      },
      {
        key: "demo-sensitive-passport",
        category: "Passport",
        description: "Held in secure storage.",
        foundAt: "2026-12-10 08:50",
        roomId: "101",
        shelf: "SAFE-A-2",
        stayId: null,
        highValue: true,
        sensitive: true,
        brand: null,
        model: null,
        color: null,
        material: null,
        distinguishing: null,
      },
    ];

    let insertedItems = 0;
    for (const item of demoItems) {
      const res = await client.query(
        `INSERT INTO found_items (
           workspace_id, category, description, found_at, room_id, shelf, stay_id,
           legacy_key, high_value, sensitive, brand, model, color, material, distinguishing_features
         ) VALUES ('hotel-main',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         ON CONFLICT (legacy_key) DO NOTHING`,
        [
          item.category, item.description, item.foundAt, item.roomId, item.shelf, item.stayId,
          item.key, item.highValue, item.sensitive, item.brand, item.model, item.color,
          item.material, item.distinguishing,
        ],
      );
      insertedItems += res.rowCount ?? 0;
    }

    const demoReports = [
      {
        id: "11111111-1111-4111-8111-111111111101",
        guestName: "Zainab Tariq (Demo)",
        guestEmail: "zainab.demo@example.com",
        category: "Electronics",
        lostOn: "2026-12-09",
        location: "Near reception",
        description: "A phone plug with blue tape near reception.",
        color: "White",
        distinguishing: "Blue tape wrapped on plug",
      },
      {
        id: "11111111-1111-4111-8111-111111111102",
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
        id: "11111111-1111-4111-8111-111111111103",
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
        id: "11111111-1111-4111-8111-111111111104",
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

    let insertedReports = 0;
    for (const report of demoReports) {
      const tokenHash = hashToken(randomBytes(32).toString("base64url"));
      const res = await client.query(
        `INSERT INTO lost_reports (
           id, workspace_id, guest_name, guest_email, category, lost_on, location,
           description, color, distinguishing_features, tracking_token_hash
         ) VALUES ($1,'hotel-main',$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO NOTHING`,
        [
          report.id, report.guestName, report.guestEmail, report.category, report.lostOn,
          report.location, report.description, report.color, report.distinguishing, tokenHash,
        ],
      );
      insertedReports += res.rowCount ?? 0;
    }

    await client.query("COMMIT");
    console.log(`Demo seed complete: inserted ${insertedItems} fictional found items and ${insertedReports} fictional lost reports.`);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Demo seed failed:", error.message);
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

await seedDemo();
