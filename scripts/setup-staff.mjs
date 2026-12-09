import { randomBytes, randomUUID } from "node:crypto";
import { appendFile } from "node:fs/promises";
import passwordPrompt from "@inquirer/password";
import nextEnv from "@next/env";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import pg from "pg";

const accounts = [
  { role: "housekeeping", label: "Housekeeping", name: "Maya Chen", email: "housekeeping@example.com", variable: "DEMO_HOUSEKEEPING_PASSWORD" },
  { role: "front_desk", label: "Front desk", name: "Farah Malik", email: "frontdesk@example.com", variable: "DEMO_FRONT_DESK_PASSWORD" },
  { role: "manager", label: "Manager", name: "Imran Noor", email: "manager@example.com", variable: "DEMO_MANAGER_PASSWORD" },
];

const logger = {
  info() {},
  error() { console.error("Could not load a local environment file."); },
};
nextEnv.loadEnvConfig(process.cwd(), true, logger);

function validPassword(value) {
  return value.trim().length >= 8 && value.length <= 128;
}

async function provisionStaff() {
  const connectionString = process.env.DATABASE_URL;
  const authSecret = process.env.BETTER_AUTH_SECRET;
  if (!connectionString) {
    console.error("Set DATABASE_URL in .env.local before creating staff accounts.");
    process.exitCode = 1;
    return;
  }
  if (authSecret !== undefined && authSecret.length < 32) {
    console.error("Use a BETTER_AUTH_SECRET of at least 32 characters in .env.local.");
    process.exitCode = 1;
    return;
  }
  if (!process.stdin.isTTY && accounts.some(({ variable }) => process.env[variable] === undefined)) {
    console.error("Run staff setup in an interactive terminal to enter the three passwords.");
    process.exitCode = 1;
    return;
  }

  let client;
  try {
    const passwords = [];
    for (const account of accounts) {
      const value = process.env[account.variable] ?? await passwordPrompt({
        message: `Password for ${account.label} (${account.email})`,
        mask: true,
        validate: (entry) => validPassword(entry) || "Use 8 to 128 characters.",
      });
      if (!validPassword(value)) {
        console.error("Each demo password must use 8 to 128 characters.");
        process.exitCode = 1;
        return;
      }
      passwords.push(value);
    }
    if (new Set(passwords).size !== accounts.length) {
      console.error("Choose a different password for each demo account.");
      process.exitCode = 1;
      return;
    }

    client = new pg.Client({ connectionString, connectionTimeoutMillis: 10000, enableChannelBinding: true });
    await client.connect();
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('left-behind-box.demo-staff'))");

    for (const [index, account] of accounts.entries()) {
      const { rows: [user] } = await client.query(`
        INSERT INTO staff_users (id, name, email, role)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (email) DO UPDATE
          SET name = EXCLUDED.name, role = EXCLUDED.role, "updatedAt" = now()
        RETURNING id
      `, [randomUUID(), account.name, account.email, account.role]);
      const { rows: [credential] } = await client.query(`
        SELECT password FROM staff_accounts
        WHERE "providerId" = 'credential' AND "accountId" = $1
      `, [user.id]);
      const value = passwords[index];
      if (credential?.password && await verifyPassword({ hash: credential.password, password: value })) continue;

      await client.query(`
        INSERT INTO staff_accounts (id, "accountId", "providerId", "userId", password)
        VALUES ($1, $2, 'credential', $2, $3)
        ON CONFLICT ("providerId", "accountId") DO UPDATE
          SET password = EXCLUDED.password, "updatedAt" = now()
      `, [randomUUID(), user.id, await hashPassword(value)]);
      await client.query('DELETE FROM staff_sessions WHERE "userId" = $1', [user.id]);
    }

    // Reload before creating a secret so a preceding setup run can keep its value.
    if (!authSecret) {
      nextEnv.loadEnvConfig(process.cwd(), true, logger, true);
      if (!process.env.BETTER_AUTH_SECRET) {
        await appendFile(".env.local", `\nBETTER_AUTH_SECRET=${randomBytes(32).toString("base64url")}\n`, { mode: 0o600 });
      }
    }
    await client.query("COMMIT");
    console.log("The three demo staff accounts are ready.");
  } catch (error) {
    if (error?.code === "42P01") {
      console.error("Run npm.cmd run db:setup before creating staff accounts.");
    } else if (error?.name === "ExitPromptError") {
      console.error("Staff setup was cancelled.");
    } else {
      console.error("Staff setup failed. Check the database connection and try again.");
    }
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => {});
  }
}

await provisionStaff();
