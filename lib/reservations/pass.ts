import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

function passSigningSecret(): string {
  return process.env.RESERVATION_PASS_SECRET || process.env.BETTER_AUTH_SECRET || "elaris-dev-pass-signing-key";
}

/**
 * Generates an opaque, cryptographically signed reservation verification code
 * for Digital Reservation Card QR codes. Contains ONLY booking reference +
 * HMAC-SHA256 digest — never private guest email, phone, or payment data.
 */
export function signReservationPassReference(bookingReference: string, reservationId: string): string {
  const sig = createHmac("sha256", passSigningSecret())
    .update(`elaris-pass:v1:${bookingReference}:${reservationId}`)
    .digest("hex")
    .slice(0, 16)
    .toUpperCase();
  return `ELR-PASS:${bookingReference}:${sig}`;
}

export function verifyReservationPassReference(
  qrPayload: string,
  bookingReference: string,
  reservationId: string,
): boolean {
  const expected = signReservationPassReference(bookingReference, reservationId);
  const a = Buffer.from(qrPayload, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function escapeIcsText(input: string): string {
  return input
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

/**
 * Generates a privacy-safe RFC 5545 .ics calendar invite for a guest's confirmed stay.
 * Includes stay dates, suite category, and booking reference without sensitive PII or payment details.
 */
export function buildReservationIcs(params: {
  bookingReference: string;
  roomTypeName: string;
  roomLabel: string | null;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
}): string {
  const dtStart = `${params.checkInDate.replace(/-/g, "")}T140000`;
  const dtEnd = `${params.checkOutDate.replace(/-/g, "")}T110000`;
  const dtStamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const roomSummary = params.roomLabel ? `${params.roomTypeName} (${params.roomLabel})` : params.roomTypeName;

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Elaris Hotels//Digital Reservation Pass//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${params.bookingReference}@elaris-hotels.local`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcsText(`Élaris Hotels — ${params.roomTypeName} (${params.bookingReference})`)}`,
    `LOCATION:${escapeIcsText("Élaris Hotels (Demonstration Luxury Property)")}`,
    `DESCRIPTION:${escapeIcsText(`Booking Reference: ${params.bookingReference}\nAccommodation: ${roomSummary}\nDuration: ${params.nights} night(s)\nCheck-in from 14:00 · Checkout by 11:00\nEvery Stay, Extraordinary.`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return `${lines.join("\r\n")}\r\n`;
}
