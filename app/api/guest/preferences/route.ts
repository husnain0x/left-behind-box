import { NextResponse } from "next/server";
import { z } from "zod";
import { database } from "@/lib/database";
import { getGuest } from "@/lib/guest-session";

export const dynamic = "force-dynamic";

const prefsPatchSchema = z.object({
  toggleFavoriteRoomTypeId: z.string().trim().min(1).max(60).optional(),
  recordViewedSlug: z.string().trim().min(1).max(80).optional(),
});

export async function GET() {
  const guest = await getGuest();
  if (!guest) {
    return NextResponse.json({ favoriteRoomTypeIds: [], recentlyViewedSlugs: [] }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }
  const { rows: [row] } = await database().query<{
    favorite_room_type_ids_json: string[];
    recently_viewed_slugs_json: string[];
  }>(
    `SELECT favorite_room_type_ids_json, recently_viewed_slugs_json
     FROM guest_profiles WHERE guest_user_id = $1 LIMIT 1`,
    [guest.id],
  );
  return NextResponse.json(
    {
      favoriteRoomTypeIds: Array.isArray(row?.favorite_room_type_ids_json) ? row.favorite_room_type_ids_json : [],
      recentlyViewedSlugs: Array.isArray(row?.recently_viewed_slugs_json) ? row.recently_viewed_slugs_json : [],
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
  const guest = await getGuest();
  if (!guest) {
    return NextResponse.json({ error: "Sign in to save favourite suites." }, { status: 401 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }
  const parsed = prefsPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid preference payload." }, { status: 400 });
  }

  const db = database();
  const { rows: [row] } = await db.query<{
    favorite_room_type_ids_json: string[];
    recently_viewed_slugs_json: string[];
  }>(
    `SELECT favorite_room_type_ids_json, recently_viewed_slugs_json
     FROM guest_profiles WHERE guest_user_id = $1 LIMIT 1`,
    [guest.id],
  );

  let favorites = Array.isArray(row?.favorite_room_type_ids_json) ? [...row.favorite_room_type_ids_json] : [];
  let viewed = Array.isArray(row?.recently_viewed_slugs_json) ? [...row.recently_viewed_slugs_json] : [];

  if (parsed.data.toggleFavoriteRoomTypeId) {
    const id = parsed.data.toggleFavoriteRoomTypeId;
    favorites = favorites.includes(id) ? favorites.filter((x) => x !== id) : [id, ...favorites].slice(0, 10);
  }
  if (parsed.data.recordViewedSlug) {
    const slug = parsed.data.recordViewedSlug;
    viewed = [slug, ...viewed.filter((x) => x !== slug)].slice(0, 6);
  }

  await db.query(
    `INSERT INTO guest_profiles (guest_user_id, favorite_room_type_ids_json, recently_viewed_slugs_json)
     VALUES ($1, $2::jsonb, $3::jsonb)
     ON CONFLICT (guest_user_id)
     DO UPDATE SET favorite_room_type_ids_json = $2::jsonb, recently_viewed_slugs_json = $3::jsonb, updated_at = now()`,
    [guest.id, JSON.stringify(favorites), JSON.stringify(viewed)],
  );

  return NextResponse.json(
    { favoriteRoomTypeIds: favorites, recentlyViewedSlugs: viewed },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
