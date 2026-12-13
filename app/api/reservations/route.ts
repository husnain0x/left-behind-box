import { NextResponse } from "next/server";
import { getGuest } from "@/lib/guest-session";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { createReservationSchema } from "@/lib/reservation-validators";
import { createReservationAtomic, listReservationsForGuest } from "@/lib/reservations/engine";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function GET() {
  const guest = await getGuest();
  if (!guest) {
    return NextResponse.json({ error: "Please sign in to your Élaris guest account to view bookings." }, { status: 401 });
  }

  try {
    const reservations = await listReservationsForGuest(guest.id);
    return NextResponse.json({ reservations }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load your reservations right now." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const guest = await getGuest();
  if (!guest) {
    return NextResponse.json(
      { error: "Please sign in or create an Élaris guest account to confirm your reservation." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const ip = clientIpFromHeaders(request.headers);
  const rate = await checkRateLimit(`guest-book:${guest.id}:${ip}`, 15, 900);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many booking requests. Please wait a few minutes." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = createReservationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  try {
    const outcome = await createReservationAtomic({
      guest: { id: guest.id, name: guest.name, email: guest.email },
      roomId: parsed.data.roomId,
      checkInDate: parsed.data.checkInDate,
      checkOutDate: parsed.data.checkOutDate,
      adults: parsed.data.adults,
      children: parsed.data.children,
      specialRequests: parsed.data.specialRequests ?? null,
      aiRunId: parsed.data.aiRunId ?? null,
      promotionCode: parsed.data.promotionCode ?? null,
      holdId: parsed.data.holdId ?? null,
      paymentMode: parsed.data.paymentMode,
    });

    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status, headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({ reservation: outcome.reservation }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Reservation could not be saved right now. Please try again." }, { status: 503 });
  }
}
