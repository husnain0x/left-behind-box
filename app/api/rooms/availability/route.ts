import { NextResponse } from "next/server";
import { availabilitySearchSchema, nightsBetween } from "@/lib/reservation-validators";
import { findAlternativeAvailability, getHotelTodayIso, searchAvailableRooms } from "@/lib/reservations/engine";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

async function handleSearch(payload: Record<string, unknown>) {
  const parsed = availabilitySearchSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  try {
    const today = await getHotelTodayIso();
    if (parsed.data.checkInDate < today) {
      return NextResponse.json({ error: `Check-in date must be on or after ${today}.` }, { status: 400 });
    }

    const availableRooms = await searchAvailableRooms(parsed.data);
    const alternatives =
      availableRooms.length === 0 ? await findAlternativeAvailability(parsed.data) : [];

    return NextResponse.json(
      {
        search: {
          ...parsed.data,
          nights: nightsBetween(parsed.data.checkInDate, parsed.data.checkOutDate),
        },
        availableRooms: availableRooms.map((r) => ({
          roomId: r.roomId,
          roomLabel: r.roomLabel,
          roomTypeId: r.roomTypeId,
          roomTypeSlug: r.roomTypeSlug,
          roomTypeName: r.roomTypeName,
          subtitle: r.subtitle,
          description: r.description,
          bedConfiguration: r.bedConfiguration,
          maxAdults: r.maxAdults,
          maxChildren: r.maxChildren,
          maxOccupancy: r.maxOccupancy,
          sizeSqm: r.sizeSqm,
          floor: r.floor,
          wing: r.wing,
          viewType: r.viewType,
          isQuietZone: r.isQuietZone,
          isAccessible: r.isAccessible,
          amenities: r.amenities,
          accessibilityFeatures: r.accessibilityFeatures,
          heroImage: r.heroImage,
          rateNotice: r.rateNotice,
        })),
        alternatives,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Room availability could not be checked right now." }, { status: 503 });
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  return handleSearch({
    checkInDate: searchParams.get("checkIn") ?? searchParams.get("checkInDate") ?? "",
    checkOutDate: searchParams.get("checkOut") ?? searchParams.get("checkOutDate") ?? "",
    adults: searchParams.get("adults") ?? "2",
    children: searchParams.get("children") ?? "0",
    roomTypeId: searchParams.get("roomTypeId") ?? undefined,
    quietPreferred: searchParams.get("quiet") === "true",
    accessibleRequired: searchParams.get("accessible") === "true",
    highFloorPreferred: searchParams.get("highFloor") === "true",
  });
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }
  return handleSearch(body);
}
