import nextEnv from "@next/env";
import pg from "pg";

nextEnv.loadEnvConfig(process.cwd(), true, {
  info() {},
  error() { console.error("Could not load a local environment file."); },
});

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Set DATABASE_URL in .env.local before starting the demo.");
  process.exitCode = 1;
} else {
  let client;
  try {
    client = new pg.Client({ connectionString, connectionTimeoutMillis: 10000, enableChannelBinding: true });
    await client.connect();
    const { rows } = await client.query(`
      WITH demo(label, due) AS (
        VALUES ('DEMO — one-minute hold', statement_timestamp() + interval '1 minute'),
               ('DEMO — expired hold for donation', statement_timestamp() - interval '1 minute')
      )
      INSERT INTO found_items (category, description, found_at, shelf, hold_until)
      SELECT 'Other', label, (due AT TIME ZONE hotel_time_zone()) - interval '30 days', 'Class demo shelf', due FROM demo
      RETURNING id, description
    `);
    for (const row of rows) console.log(`${row.id} · ${row.description}`);
  } catch {
    console.error("Could not create the fictional items. Run npm.cmd run db:setup and check the connection.");
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => {});
  }
}
