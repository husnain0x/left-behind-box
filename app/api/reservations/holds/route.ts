import { NextResponse } from "next/server";
import { getGuest } from "@/lib/guest-session";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { createHoldSchema } from "@/lib/reservation-validators";
import { createOrRefreshReservationHold } from "@/lib/reservations/holds";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const guest = await getGuest();
  if (!guest) {
    return NextResponse.json(
      { error: "Please sign in or create an Élaris guest account to place a temporary suite hold." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const ip = clientIpFromHeaders(request.headers);
  const rate = await checkRateLimit(`guest-hold:${guest.id}:${ip}`, 30, 900);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many hold requests. Please wait a few minutes." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = createHoldSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  try {
    const outcome = await createOrRefreshReservationHold({
      guestUserId: guest.id,
      roomId: parsed.data.roomId,
      checkInDate: parsed.data.checkInDate,
      checkOutDate: parsed.data.checkOutDate,
      adults: parsed.data.adults,
      children: parsed.data.children,
      specialRequests: parsed.data.specialRequests ?? null,
      promotionCodeOrId: parsed.data.promotionCode ?? null,
      paymentMethod: parsed.data.paymentMethod ?? null,
      aiRunId: parsed.data.aiRunId ?? null,
    });
    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ hold: outcome.hold }, { status: outcome.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not reserve a temporary hold right now. Please try again." }, { status: 503 });
  }
}
