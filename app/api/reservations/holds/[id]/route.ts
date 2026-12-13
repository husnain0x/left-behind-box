import { NextResponse } from "next/server";
import { getGuest } from "@/lib/guest-session";
import { updateHoldSchema } from "@/lib/reservation-validators";
import { releaseReservationHold, updateHoldPricingAndOffer } from "@/lib/reservations/holds";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guest = await getGuest();
  if (!guest) {
    return NextResponse.json({ error: "Please sign in to update your reservation hold." }, { status: 401 });
  }
  const { id } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = updateHoldSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  try {
    const outcome = await updateHoldPricingAndOffer({
      holdId: id,
      guestUserId: guest.id,
      promotionCodeOrId: parsed.data.promotionCode ?? null,
      paymentMethod: parsed.data.paymentMethod ?? null,
      specialRequests: parsed.data.specialRequests,
    });
    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ hold: outcome.hold }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not update hold pricing." }, { status: 503 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guest = await getGuest();
  if (!guest) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const { id } = await params;
  const released = await releaseReservationHold(id, guest.id);
  return NextResponse.json({ released }, { status: 200, headers: { "Cache-Control": "no-store" } });
}
