import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { hashPassword } from "better-auth/crypto";
import { database } from "@/lib/database";
import { sendElarisNotificationEmail } from "@/lib/elaris-email";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { guestPasswordResetConfirmSchema, guestPasswordResetRequestSchema } from "@/lib/reservation-validators";
import { siteOrigin } from "@/lib/site-origin";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function POST(request: Request) {
  const ip = clientIpFromHeaders(request.headers);
  const rate = await checkRateLimit(`guest-reset:${ip}`, 10, 900);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many reset requests. Please try again shortly." }, { status: 429 });
  }

  let body: { action?: string };
  try {
    body = (await request.json()) as { action?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const db = database();

  if (body.action === "request") {
    const parsed = guestPasswordResetRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }

    // Always return identical non-enumerating response whether account exists or not.
    const { rows: [guest] } = await db.query<{ id: string; name: string; email: string }>(
      "SELECT id, name, email FROM guest_users WHERE lower(email) = lower($1) LIMIT 1",
      [parsed.data.email],
    );

    if (guest) {
      const rawToken = randomBytes(32).toString("base64url");
      const tokenHash = sha256(rawToken);
      await db.query(
        `INSERT INTO guest_password_resets (guest_user_id, token_hash, expires_at)
         VALUES ($1, $2, now() + interval '1 hour')`,
        [guest.id, tokenHash],
      );
      let baseUrl = "";
      try { baseUrl = siteOrigin("BETTER_AUTH_URL"); } catch { /* ignore */ }
      void sendElarisNotificationEmail({
        to: guest.email,
        idempotencyKey: `elaris-guest-reset-${tokenHash.slice(0, 16)}`,
        subject: "Élaris Hotels — Password Reset Request",
        heading: "Reset your Élaris guest password",
        lines: [
          `Hello ${guest.name},`,
          "A password reset was requested for your Élaris Hotels account. This link expires in 60 minutes.",
          "If you did not request this, you can safely ignore this email.",
        ],
        ctaLabel: baseUrl ? "Reset Password" : undefined,
        ctaUrl: baseUrl ? `${baseUrl}/guest/reset-password#${rawToken}` : undefined,
      });
    }

    return NextResponse.json(
      {
        ok: true,
        message: "If an account exists for that email address, password reset instructions have been issued.",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (body.action === "confirm") {
    const parsed = guestPasswordResetConfirmSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }

    const tokenHash = sha256(parsed.data.token);
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const { rows: [resetRow] } = await client.query<{ id: string; guest_user_id: string }>(
        `SELECT id, guest_user_id
         FROM guest_password_resets
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
         FOR UPDATE`,
        [tokenHash],
      );
      if (!resetRow) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "This reset token is invalid or has expired." }, { status: 400 });
      }

      const newHash = await hashPassword(parsed.data.password);
      await client.query(
        `UPDATE guest_accounts
         SET password = $1, "updatedAt" = now()
         WHERE "providerId" = 'credential' AND "userId" = $2`,
        [newHash, resetRow.guest_user_id],
      );
      await client.query("UPDATE guest_password_resets SET used_at = now() WHERE id = $1", [resetRow.id]);
      // Revoke all existing guest sessions after password reset.
      await client.query('DELETE FROM guest_sessions WHERE "userId" = $1', [resetRow.guest_user_id]);
      await client.query("COMMIT");

      return NextResponse.json({ ok: true, message: "Password updated. You can now sign in with your new password." }, { status: 200 });
    } catch {
      await client.query("ROLLBACK").catch(() => {});
      return NextResponse.json({ error: "Could not complete password reset. Please try again." }, { status: 500 });
    } finally {
      client.release();
    }
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
