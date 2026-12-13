import "server-only";

import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { database } from "@/lib/database";
import { siteOrigin } from "@/lib/site-origin";

function createGuestAuth(secret: string) {
  return betterAuth({
    appName: "Élaris Hotels",
    baseURL: siteOrigin("BETTER_AUTH_URL"),
    basePath: "/api/guest-auth",
    secret,
    database: database(),
    emailAndPassword: {
      enabled: true,
      // Public guest registration is routed through POST /api/guest-auth/register
      // which enforces Zod validation, terms acceptance, rate limits, and profile setup.
      disableSignUp: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    user: {
      modelName: "guest_users",
    },
    session: {
      modelName: "guest_sessions",
      expiresIn: 7 * 24 * 60 * 60,
      updateAge: 24 * 60 * 60,
    },
    account: { modelName: "guest_accounts" },
    verification: { modelName: "guest_verifications" },
    advanced: {
      // Strictly separate cookie namespace from staffAuth ("better-auth") so guest
      // and staff sessions can never collide or leak privileges.
      cookiePrefix: "elaris-guest",
    },
    rateLimit: { enabled: true },
    logger: { disabled: true },
    plugins: [nextCookies()],
  });
}

let guestAuthInstance: ReturnType<typeof createGuestAuth> | undefined;

export function isGuestAuthConfigured() {
  try { siteOrigin("BETTER_AUTH_URL"); } catch { return false; }
  return Boolean(process.env.DATABASE_URL && (process.env.BETTER_AUTH_SECRET?.length ?? 0) >= 32);
}

export function guestAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("Guest authentication has not been configured.");
  }
  return guestAuthInstance ??= createGuestAuth(secret);
}
