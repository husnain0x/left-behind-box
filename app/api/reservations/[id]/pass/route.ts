import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { getGuest } from "@/lib/guest-session";
import { listReservationsForGuest } from "@/lib/reservations/engine";
import { buildReservationIcs, signReservationPassReference } from "@/lib/reservations/pass";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guest = await getGuest();
  if (!guest) {
    return NextResponse.json({ error: "Please sign in to access your digital reservation pass." }, { status: 401 });
  }

  const { id } = await params;
  const reservations = await listReservationsForGuest(guest.id);
  const reservation = reservations.find((r) => r.id === id);
  if (!reservation) {
    return NextResponse.json({ error: "Reservation pass not found." }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format");

  if (format === "ics") {
    const ics = buildReservationIcs({
      bookingReference: reservation.bookingReference,
      roomTypeName: reservation.roomTypeName,
      roomLabel: reservation.roomLabel,
      checkInDate: reservation.checkInDate,
      checkOutDate: reservation.checkOutDate,
      nights: reservation.nights,
    });
    return new NextResponse(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="Elaris-${reservation.bookingReference}.ics"`,
        "Cache-Control": "no-store",
      },
    });
  }

  // Opaque signed QR code containing ONLY booking reference + HMAC signature (zero guest email/phone/payment PII)
  const signedRef =
    reservation.passSignature || signReservationPassReference(reservation.bookingReference, reservation.id);
  const qrDataUrl = await QRCode.toDataURL(signedRef, {
    width: 240,
    margin: 2,
    color: {
      dark: "#E8CF91",
      light: "#0D0D0D",
    },
  });

  return NextResponse.json(
    {
      reservation,
      qrPayload: signedRef,
      qrDataUrl,
      checkInTime: "14:00 (Hotel Local Time)",
      checkOutTime: "11:00 (Hotel Local Time)",
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
