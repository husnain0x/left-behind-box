import { NextResponse } from "next/server";
import { getGuest } from "@/lib/guest-session";
import { listEvaluatedPromotionsForStay } from "@/lib/pricing/engine";
import { listActivePromotions } from "@/lib/promotions/engine";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const roomTypeId = searchParams.get("roomTypeId")?.trim() || "";
  const checkIn = searchParams.get("checkIn")?.trim() || "";
  const checkOut = searchParams.get("checkOut")?.trim() || "";
  const paymentMethod = searchParams.get("paymentMethod")?.trim() || null;

  try {
    const guest = await getGuest();
    if (roomTypeId && /^\d{4}-\d{2}-\d{2}$/.test(checkIn) && /^\d{4}-\d{2}-\d{2}$/.test(checkOut) && checkIn < checkOut) {
      const evaluated = await listEvaluatedPromotionsForStay({
        roomTypeId,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        guestUserId: guest?.id ?? null,
        paymentMethod,
      });
      return NextResponse.json(
        {
          quote: evaluated.quote,
          evaluatedPromotions: evaluated.promotions,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const promotions = await listActivePromotions();
    return NextResponse.json(
      { promotions },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Could not load Élaris offers right now." }, { status: 503 });
  }
}
