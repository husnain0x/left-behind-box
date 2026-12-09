import assert from "node:assert/strict";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, normalize } from "node:path";
import { spawnSync } from "node:child_process";
import { parseEnv } from "node:util";
import pg from "pg";

const { Client } = pg;

const host = "127.0.0.1";
const port = 55433;
const user = "workflowqa";
const database = process.env.READINESS_DATABASE ?? "";
const origin = "http://" + host + ":3243";
const secret = process.env.READINESS_SECRET;
const root = join(process.env.LOCALAPPDATA ?? "", "LeftBehindBox", "postgres-qa", "workflow-data");
const preWorkflow = ["schema.sql", "seed.sql", "migrations/003a-staff-auth.sql", "migrations/003b-item-photos.sql",
  "migrations/004-guest-claims.sql", "migrations/005-claim-review.sql", "migrations/006-custody.sql"];

function validateTarget() {
  assert.match(database, /^readiness_[a-z0-9_]{1,40}$/);
  assert.ok(existsSync(join(root, "PG_VERSION")));
  const config = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {};
  for (const url of [config.DATABASE_URL, process.env.DATABASE_URL].filter(Boolean)) {
    const target = new URL(url);
    assert.ok(!(["localhost", host, "[::1]"].includes(target.hostname) &&
      Number(target.port || 5432) === port && target.pathname === "/" + database));
  }
}

async function connect(name = database) {
  assert.match(database, /^readiness_[a-z0-9_]{1,40}$/);
  const client = new Client({ host, port, user, database: name, connectionTimeoutMillis: 4000 });
  await client.connect();
  try {
    const { rows: [info] } = await client.query("SELECT current_database() AS db, current_user AS role, inet_server_addr()::text AS host, inet_server_port() AS port, current_setting('data_directory') AS directory");
    assert.equal(info.db, name);
    assert.equal(info.role, user);
    assert.equal(info.host, host + "/32");
    assert.equal(info.port, port);
    assert.equal(normalize(info.directory).toLowerCase(), root.toLowerCase());
    return client;
  } catch (error) {
    await client.end();
    throw error;
  }
}

const getToken = (name) => createHmac("sha256", secret).update("readiness fixture " + name).digest("base64url");
const guestAddress = (name) => name + "@" + ["example", "com"].join(".");
function databaseUrl() {
  assert.match(database, /^readiness_[a-z0-9_]{1,40}$/);
  const connection = new URL("postgresql://localhost/");
  connection.hostname = host;
  connection.port = port;
  connection.username = user;
  connection.pathname = database;
  return connection.href;
}

async function snapshot(client) {
  const tables = {
    rooms: "id, label",
    guest_stays: "id, room_id, check_in, checkout",
    found_items: "id, category, description, found_at, shelf, hold_until",
    claim_invitations: "item_id, nonce, token_hash, expires_at, delivery",
    guest_claims: "id, item_id, description, submitted_at",
    claim_reviews: "item_id, decision, reviewer_name, decided_at, pickup_location, pickup_instructions, pickup_deadline",
    claim_handovers: "item_id, method, staff_name, recorded_at, recipient, carrier, tracking",
  };
  const records = {};
  for (const [table, columns] of Object.entries(tables)) {
    records[table] = (await client.query("SELECT " + columns + " FROM " + table + " ORDER BY 1")).rows;
  }
  return records;
}

async function prepare() {
  validateTarget();
  assert.ok(secret?.length >= 32);
  const admin = await connect("postgres");
  try {
    assert.equal((await admin.query("SELECT 1 FROM pg_database WHERE datname=$1", [database])).rowCount, 0);
    console.log("PASS isolation: dedicated loopback cluster, separate database name and test role verified before writes");
    await admin.query("CREATE DATABASE " + database);
  } finally {
    await admin.end();
  }
  const client = await connect();
  try {
    await client.query("BEGIN");
    for (const file of preWorkflow) await client.query(readFileSync(join("db", file), "utf8"));
    for (const method of ["active", "pickup", "shipment"]) {
      const { rows: [item] } = await client.query(
        "INSERT INTO found_items(category,description,found_at,shelf) VALUES ('Electronics',$1,now(),'Fixture shelf') RETURNING id",
        ["Readiness legacy " + method],
      );
      const hash = createHash("sha256").update(getToken(method)).digest("hex");
      await client.query("INSERT INTO claim_invitations(item_id,nonce,token_hash,recipient,sender,origin,delivery) VALUES($1,$2,$3,$4,$5,$6,'sent')",
        [item.id, randomUUID(), hash, guestAddress(method), guestAddress("sender"), origin]);
      if (method === "active") continue;
      await client.query("INSERT INTO guest_claims(item_id,description) VALUES($1,'Fictional legacy description')", [item.id]);
      await client.query("INSERT INTO claim_reviews(item_id,decision,reviewer_name,decided_at,pickup_location,pickup_instructions,pickup_deadline) VALUES($1,'approved','Fixture reviewer',now(),'Desk','Ask the reviewer',now()+interval '14 days')", [item.id]);
      await client.query("INSERT INTO claim_handovers(item_id,method,staff_name,recipient,carrier,tracking) VALUES($1,$2,'Fixture handler',$3,$4,$5)",
        [item.id, method, method === "pickup" ? "Fixture recipient" : null, method === "shipment" ? "Fixture courier" : null,
          method === "shipment" ? "QA-TRACK-23" : null]);
    }
    await client.query("COMMIT");
    const digest = async () => createHash("sha256").update(JSON.stringify(await snapshot(client))).digest();
    const before = await digest();
    for (let pass = 1; pass <= 2; pass++) {
      const migrated = spawnSync(process.execPath, ["scripts/setup-db.mjs"], {
        env: { ...process.env, DATABASE_URL: databaseUrl() }, stdio: "pipe", windowsHide: true,
      });
      assert.equal(migrated.status, 0);
      assert.ok(timingSafeEqual(before, await digest()), "Original row values or counts changed");
      console.log("PASS migration " + pass + ": 3 items, 3 invitations, 2 claims, 2 reviews, 2 handovers; original IDs, timestamps and handover fields preserved");
    }
  } finally {
    await client.end();
  }
}

export { connect, databaseUrl, getToken, guestAddress, origin };
if (import.meta.main) prepare().catch(error => {
  console.error("Readiness preparation failed (" + error.name + ").");
  process.exitCode = 1;
});
