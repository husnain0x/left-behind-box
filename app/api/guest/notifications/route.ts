import { NextResponse } from "next/server";
import { database } from "@/lib/database";
import { getGuest } from "@/lib/guest-session";

export const dynamic = "force-dynamic";

export async function GET() {
  const guest = await getGuest();
  if (!guest) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { rows } = await database().query<{
    id: string;
    type: string;
    title: string;
    body: string;
    action_href: string | null;
    read_at: Date | null;
    created_at: Date;
  }>(
    `SELECT id, type, title, body, action_href, read_at, created_at
     FROM guest_notifications
     WHERE guest_user_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [guest.id],
  );

  return NextResponse.json(
    {
      notifications: rows.map((r) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        body: r.body,
        actionHref: r.action_href,
        readAt: r.read_at?.toISOString() ?? null,
        createdAt: r.created_at.toISOString(),
      })),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
  const guest = await getGuest();
  if (!guest) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let id: string | null = null;
  try {
    const body = (await request.json()) as { id?: string };
    id = body.id ?? null;
  } catch {
    // Mark all read
  }

  if (id && /^[0-9a-f-]{36}$/i.test(id)) {
    await database().query(
      `UPDATE guest_notifications SET read_at = now() WHERE id = $1 AND guest_user_id = $2`,
      [id, guest.id],
    );
  } else {
    await database().query(
      `UPDATE guest_notifications SET read_at = now() WHERE guest_user_id = $1 AND read_at IS NULL`,
      [guest.id],
    );
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
