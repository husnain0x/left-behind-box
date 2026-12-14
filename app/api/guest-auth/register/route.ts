import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { hashPassword } from "better-auth/crypto";
import { database, hasDatabaseCode } from "@/lib/database";
import { sendElarisNotificationEmail } from "@/lib/elaris-email";
import { guestAuth, isGuestAuthConfigured } from "@/lib/guest-auth";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { guestRegisterSchema } from "@/lib/reservation-validators";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isGuestAuthConfigured()) {
    return NextResponse.json({ error: "Guest authentication is not configured." }, { status: 503 });
  }

  const ip = clientIpFromHeaders(request.headers);
  const rate = await checkRateLimit(`guest-register:${ip}`, 10, 900);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many registration attempts. Please try again in 15 minutes." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = guestRegisterSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return NextResponse.json({ error: firstZodError(parsed.error), fieldErrors }, { status: 400 });
  }

  const { name, email, password, phone, marketingOptIn } = parsed.data;
  const db = database();
  const existing = await db.query<{ id: string }>("SELECT id FROM guest_users WHERE lower(email) = lower($1) LIMIT 1", [email]);
  if (existing.rowCount) {
    return NextResponse.json(
      { error: "An Élaris guest account with this email already exists. Please sign in instead.", fieldErrors: { email: "This email is already registered." } },
      { status: 409 },
    );
  }

  const guestId = randomUUID();
  const passwordHash = await hashPassword(password);
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO guest_users (id, name, email, "emailVerified") VALUES ($1, $2, $3, false)`,
      [guestId, name, email],
    );
    await client.query(
      `INSERT INTO guest_accounts (id, "accountId", "providerId", "userId", password)
       VALUES ($1, $2, 'credential', $2, $3)`,
      [randomUUID(), guestId, passwordHash],
    );
    await client.query(
      `INSERT INTO guest_profiles (guest_user_id, phone, terms_accepted_at, marketing_opt_in)
       VALUES ($1, $2, now(), $3)`,
      [guestId, phone?.trim() || null, Boolean(marketingOptIn)],
    );
    await client.query(
      `INSERT INTO guest_notifications (guest_user_id, type, title, body, action_href)
       VALUES ($1, 'account', 'Welcome to Élaris Hotels — WELCOME10 Ready', 'Your private Élaris guest profile is ready. Enjoy 10% off your first eligible demonstration stay with offer code WELCOME10.', '/offers')`,
      [guestId],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (hasDatabaseCode(error, "23505")) {
      return NextResponse.json({ error: "An Élaris guest account with this email already exists." }, { status: 409 });
    }
    return NextResponse.json({ error: "Unable to create guest account right now. Please try again." }, { status: 500 });
  } finally {
    client.release();
  }

  void sendElarisNotificationEmail({
    to: email,
    idempotencyKey: `elaris-guest-welcome-${guestId}`,
    subject: "Welcome to Élaris Hotels",
    heading: `Welcome, ${name}`,
    lines: [
      "Your Élaris Hotels guest account has been created.",
      "You can now reserve suites, manage bookings, and track Left-Behind Box requests from your private guest portal.",
    ],
  });

  // Auto sign-in cleanly using Better Auth's dedicated guest cookie namespace.
  const responseHeaders = new Headers({ "Cache-Control": "no-store" });
  let signedIn = false;
  try {
    const signInResponse = await guestAuth().api.signInEmail({
      body: { email, password, rememberMe: true },
      headers: request.headers,
      asResponse: true,
    });
    if (signInResponse.ok) {
      signedIn = true;
      for (const cookie of signInResponse.headers.getSetCookie()) {
        responseHeaders.append("Set-Cookie", cookie);
      }
    }
  } catch {
    // Account created even if immediate sign-in cookie fails; client can redirect to /guest/login.
  }

  return NextResponse.json(
    {
      signedIn,
      guest: { id: guestId, name, email },
    },
    { status: 201, headers: responseHeaders },
  );
}
