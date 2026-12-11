import { NextResponse } from "next/server";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { database } from "@/lib/database";
import { getDailyAiUsage } from "@/lib/rate-limit";
import { getStaff } from "@/lib/staff-session";
import { staffRoleLabels } from "@/lib/staff-roles";
import { firstZodError, passwordChangeSchema, profileUpdateSchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getStaff();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const aiUsage = await getDailyAiUsage(user.id, user.aiDailyLimit);
  return NextResponse.json(
    {
      profile: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        roleLabel: staffRoleLabels[user.role],
        workspaceScope: user.role === "sandbox" ? "Isolated evaluator workspace" : "Hotel main register",
        preferredLanguage: user.preferredLanguage,
      },
      aiUsage,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
  const user = await getStaff();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;
  if ("currentPassword" in payload || "newPassword" in payload) {
    const parsed = passwordChangeSchema.safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
    }

    const db = database();
    const { rows: [account] } = await db.query<{ id: string; password: string | null }>(
      `SELECT id, password FROM staff_accounts WHERE "userId" = $1 AND "providerId" = 'credential'`,
      [user.id],
    );
    if (!account?.password) {
      return NextResponse.json({ error: "Password updates are unavailable for this account." }, { status: 400 });
    }
    const valid = await verifyPassword({ hash: account.password, password: parsed.data.currentPassword });
    if (!valid) {
      return NextResponse.json({ error: "Your current password is incorrect." }, { status: 400 });
    }
    const nextHash = await hashPassword(parsed.data.newPassword);
    await db.query(`UPDATE staff_accounts SET password = $2, "updatedAt" = now() WHERE id = $1`, [
      account.id,
      nextHash,
    ]);
    return NextResponse.json({ updated: true, message: "Password updated." });
  }

  const parsed = profileUpdateSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  await database().query(
    `UPDATE staff_users SET name = $2, preferred_language = $3, "updatedAt" = now() WHERE id = $1`,
    [user.id, parsed.data.name, parsed.data.preferredLanguage],
  );
  return NextResponse.json({
    updated: true,
    profile: { name: parsed.data.name, preferredLanguage: parsed.data.preferredLanguage },
  });
}
