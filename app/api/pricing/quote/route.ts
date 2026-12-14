import { NextResponse } from "next/server";
import { getGuest } from "@/lib/guest-session";
import { listEvaluatedPromotionsForStay, quoteStayPrice } from "@/lib/pricing/engine";
import { priceQuoteSchema } from "@/lib/reservation-validators";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = priceQuoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  try {
    const guest = await getGuest();
    const [quote, evaluated] = await Promise.all([
      quoteStayPrice({
        roomTypeId: parsed.data.roomTypeId,
        checkInDate: parsed.data.checkInDate,
        checkOutDate: parsed.data.checkOutDate,
        guestUserId: guest?.id ?? null,
        promotionCodeOrId: parsed.data.promotionCode ?? null,
        paymentMethod: parsed.data.paymentMethod ?? null,
      }),
      listEvaluatedPromotionsForStay({
        roomTypeId: parsed.data.roomTypeId,
        checkInDate: parsed.data.checkInDate,
        checkOutDate: parsed.data.checkOutDate,
        guestUserId: guest?.id ?? null,
        paymentMethod: parsed.data.paymentMethod ?? null,
      }),
    ]);

    return NextResponse.json(
      { quote, evaluatedPromotions: evaluated.promotions },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not calculate stay quote." },
      { status: 400 },
    );
  }
}
