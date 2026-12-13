import { NextResponse } from "next/server";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { database } from "@/lib/database";
import { getGuest } from "@/lib/guest-session";
import { guestProfileUpdateSchema } from "@/lib/reservation-validators";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function GET() {
  const guest = await getGuest();
  if (!guest) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  return NextResponse.json({ profile: guest }, { status: 200, headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  const guest = await getGuest();
  if (!guest) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  // Handle password change action cleanly if requested
  if (body.action === "change_password") {
    const currentPassword = String(body.currentPassword ?? "");
    const newPassword = String(body.newPassword ?? "");
    if (newPassword.length < 8 || newPassword.length > 128 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      return NextResponse.json({ error: "New password must be 8–128 characters with at least one letter and one number." }, { status: 400 });
    }
    const db = database();
    const { rows: [acc] } = await db.query<{ password: string }>(
      `SELECT password FROM guest_accounts WHERE "providerId" = 'credential' AND "userId" = $1`,
      [guest.id],
    );
    if (!acc?.password || !(await verifyPassword({ hash: acc.password, password: currentPassword }))) {
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
    }
    const nextHash = await hashPassword(newPassword);
    await db.query(
      `UPDATE guest_accounts SET password = $1, "updatedAt" = now() WHERE "providerId" = 'credential' AND "userId" = $2`,
      [nextHash, guest.id],
    );
    return NextResponse.json({ ok: true, message: "Password updated successfully." }, { status: 200 });
  }

  const parsed = guestProfileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const db = database();
  await db.query(`UPDATE guest_users SET name = $1, "updatedAt" = now() WHERE id = $2`, [parsed.data.name, guest.id]);
  await db.query(
    `INSERT INTO guest_profiles (
       guest_user_id, phone, preferred_language, bed_preference,
       floor_preference, quiet_room_preferred, accessibility_notes, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (guest_user_id) DO UPDATE SET
       phone = EXCLUDED.phone,
       preferred_language = EXCLUDED.preferred_language,
       bed_preference = EXCLUDED.bed_preference,
       floor_preference = EXCLUDED.floor_preference,
       quiet_room_preferred = EXCLUDED.quiet_room_preferred,
       accessibility_notes = EXCLUDED.accessibility_notes,
       updated_at = now()`,
    [
      guest.id,
      parsed.data.phone?.trim() || null,
      parsed.data.preferredLanguage,
      parsed.data.bedPreference ?? null,
      parsed.data.floorPreference ?? null,
      Boolean(parsed.data.quietRoomPreferred),
      parsed.data.accessibilityNotes?.trim() || null,
    ],
  );

  return NextResponse.json({ ok: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
}
