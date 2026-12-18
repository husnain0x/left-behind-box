import { readFile } from "node:fs/promises";
import nextEnv from "@next/env";
import pg from "pg";

const logger = {
  info() {},
  error() { console.error("Could not load a local environment file."); },
};
nextEnv.loadEnvConfig(process.cwd(), true, logger);

async function setup() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("Set DATABASE_URL in .env.local before setting up the database.");
    process.exitCode = 1;
    return;
  }

  let client;
  try {
    const [schema, seed, staffMigration, photoMigration, claimMigration, reviewMigration, custodyMigration, reportsMigration, workflowMigration, flagMigration, aiMigration, elarisMigration, extremeMigration, custodyIsolationMigration, correctionsMigration] = await Promise.all([
      readFile(new URL("../db/schema.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/seed.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/migrations/003a-staff-auth.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/migrations/003b-item-photos.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/migrations/004-guest-claims.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/migrations/005-claim-review.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/migrations/006-custody.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/migrations/007-reports.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/migrations/008-claim-workflow.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/migrations/009-release-flags.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/migrations/010-workspaces-and-ai.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/migrations/011-elaris-hotels.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/migrations/012-elaris-extreme.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/migrations/013-workspace-custody.sql", import.meta.url), "utf8"),
      readFile(new URL("../db/migrations/014-report-corrections.sql", import.meta.url), "utf8"),
    ]);
    client = new pg.Client({ connectionString, connectionTimeoutMillis: 10000, enableChannelBinding: true });
    await client.connect();
    await client.query("BEGIN");
    await client.query(schema);
    await client.query(seed);
    await client.query(staffMigration);
    await client.query(photoMigration);
    await client.query(claimMigration);
    await client.query(reviewMigration);
    await client.query(custodyMigration);
    await client.query(reportsMigration);
    await client.query(workflowMigration);
    await client.query(flagMigration);
    await client.query(aiMigration);
    await client.query(elarisMigration);
    await client.query(extremeMigration);
    await client.query(custodyIsolationMigration);
    await client.query(correctionsMigration);
    await client.query("COMMIT");
    console.log("Database is ready. Demo rooms, stays, staff tables, photo fields, claims, reports, AI matching, Élaris Hotels, and Project Extreme tables are present.");
  } catch (error) {
    if (error?.code === "P0013") {
      console.error("Setup rolled back. Review item and stay workspace mismatches before retrying migration 013.");
    } else if (error?.code === "42501") {
      console.error("The database role needs permission to create tables and enable btree_gist.");
    } else if (error?.code === "23P01") {
      console.error("A current stay overlaps a demo stay. Setup left the existing records intact.");
    } else {
      console.error("Database setup failed. Check the connection and the database role, then retry.");
    }
    process.exitCode = 1;
  } finally {
    // Ending an open transaction rolls it back if setup failed before COMMIT.
    await client?.end().catch(() => {});
  }
}

await setup();
