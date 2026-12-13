import { NextResponse } from "next/server";
import { getGuest } from "@/lib/guest-session";
import { cancelReservationSchema, modifyReservationSchema } from "@/lib/reservation-validators";
import {
  cancelGuestReservation,
  listReservationsForGuest,
  modifyGuestReservation,
} from "@/lib/reservations/engine";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guest = await getGuest();
  if (!guest) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Reservation not found." }, { status: 404 });

  const all = await listReservationsForGuest(guest.id);
  const found = all.find((r) => r.id === id);
  if (!found) return NextResponse.json({ error: "Reservation not found." }, { status: 404 });

  return NextResponse.json({ reservation: found }, { status: 200, headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guest = await getGuest();
  if (!guest) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Reservation not found." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = modifyReservationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  try {
    const res = await modifyGuestReservation({
      reservationId: id,
      guest: { id: guest.id, name: guest.name, email: guest.email },
      checkInDate: parsed.data.checkInDate,
      checkOutDate: parsed.data.checkOutDate,
      adults: parsed.data.adults,
      children: parsed.data.children,
      specialRequests: parsed.data.specialRequests ?? null,
    });
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Could not modify reservation right now." }, { status: 503 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guest = await getGuest();
  if (!guest) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Reservation not found." }, { status: 404 });

  let reason: string | undefined;
  try {
    const raw = await request.json();
    const parsed = cancelReservationSchema.safeParse(raw);
    if (parsed.success) reason = parsed.data.reason;
  } catch {
    // Optional body
  }

  try {
    const res = await cancelGuestReservation({
      reservationId: id,
      guest: { id: guest.id, name: guest.name, email: guest.email },
      reason,
    });
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Could not cancel reservation right now." }, { status: 503 });
  }
}
