import { NextResponse } from "next/server";
import { getRoomTypeBySlug, listRoomTypesWithGallery } from "@/lib/reservations/engine";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const slug = searchParams.get("slug");
    if (slug) {
      const detail = await getRoomTypeBySlug(slug);
      if (!detail) return NextResponse.json({ error: "Room type not found." }, { status: 404 });
      return NextResponse.json(detail, { status: 200 });
    }
    const roomTypes = await listRoomTypesWithGallery();
    return NextResponse.json({ roomTypes }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Unable to load room catalogue right now." }, { status: 503 });
  }
}
