import { NextResponse } from "next/server";
import { getCalendarDayAvailabilityAndRates } from "@/lib/pricing/engine";
import { getHotelTodayIso } from "@/lib/reservations/engine";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const startParam = searchParams.get("start")?.trim() || "";
  const daysParam = Number.parseInt(searchParams.get("days") || "45", 10);
  const adultsParam = Number.parseInt(searchParams.get("adults") || "2", 10);
  const childrenParam = Number.parseInt(searchParams.get("children") || "0", 10);
  const roomTypeId = searchParams.get("roomTypeId")?.trim() || null;

  try {
    const todayIso = await getHotelTodayIso();
    const startDate = /^\d{4}-\d{2}-\d{2}$/.test(startParam) && startParam >= todayIso ? startParam : todayIso;
    const days = Number.isFinite(daysParam) ? Math.max(14, Math.min(90, daysParam)) : 45;
    const adults = Number.isFinite(adultsParam) ? Math.max(1, Math.min(8, adultsParam)) : 2;
    const children = Number.isFinite(childrenParam) ? Math.max(0, Math.min(6, childrenParam)) : 0;

    const data = await getCalendarDayAvailabilityAndRates({
      startDate,
      days,
      adults,
      children,
      roomTypeId,
    });

    return NextResponse.json(
      { todayIso, startDate, ...data },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Could not load availability calendar right now." }, { status: 503 });
  }
}
