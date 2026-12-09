import "server-only";

import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { database } from "@/lib/database";
import { staffRoles } from "@/lib/staff-roles";
import { siteOrigin } from "@/lib/site-origin";

function createAuth(secret: string) {
  return betterAuth({
    appName: "Left-Behind Box",
    baseURL: siteOrigin("BETTER_AUTH_URL"),
    secret,
    database: database(),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    user: {
      modelName: "staff_users",
      additionalFields: { role: { type: [...staffRoles], required: true, input: false } },
    },
    session: {
      modelName: "staff_sessions",
      expiresIn: 8 * 60 * 60,
      disableSessionRefresh: true,
    },
    account: { modelName: "staff_accounts" },
    verification: { modelName: "staff_verifications" },
    rateLimit: { enabled: true },
    logger: { disabled: true },
    plugins: [nextCookies()],
  });
}

let auth: ReturnType<typeof createAuth> | undefined;

export function isAuthConfigured() {
  try { siteOrigin("BETTER_AUTH_URL"); } catch { return false; }
  return Boolean(process.env.DATABASE_URL && (process.env.BETTER_AUTH_SECRET?.length ?? 0) >= 32);
}

export function staffAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("Staff authentication has not been set up.");
  return auth ??= createAuth(secret);
}
