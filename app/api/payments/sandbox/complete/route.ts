import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { database } from "@/lib/database";
import { getGuest } from "@/lib/guest-session";
import {
  containsForbiddenPaymentCredentials,
  processVerifiedPaymentWebhook,
  signWebhookBody,
} from "@/lib/payments/gateway";
import { sandboxCheckoutCompleteSchema } from "@/lib/reservation-validators";
import { listReservationsForGuest } from "@/lib/reservations/engine";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

/**
 * Hosted Sandbox Checkout Simulator:
 * Verifies the authenticated guest owns the initiated test-mode transaction and checkout token,
 * signs a genuine HMAC-SHA256 webhook event, and executes the exact webhook reconciliation handler.
 * Never accepts or stores raw card numbers, CVV, PIN, or OTP codes.
 */
export async function POST(request: Request) {
  const guest = await getGuest();
  if (!guest) {
    return NextResponse.json({ error: "Please sign in to complete sandbox checkout." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (containsForbiddenPaymentCredentials(body)) {
    return NextResponse.json(
      { error: "Raw card credentials, CVV, PIN, or OTP values are strictly rejected by Élaris payment privacy controls." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = sandboxCheckoutCompleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { rows: [tx] } = await database().query<{
    id: string;
    guest_user_id: string;
    provider_reference: string;
    checkout_session_token: string;
    amount_minor: string | number;
    is_test_mode: boolean;
  }>(
    `SELECT id, guest_user_id, provider_reference, checkout_session_token, amount_minor, is_test_mode
     FROM payment_transactions
     WHERE provider_reference = $1 AND guest_user_id = $2
     LIMIT 1`,
    [parsed.data.providerReference, guest.id],
  );

  if (!tx || tx.checkout_session_token !== parsed.data.checkoutSessionToken) {
    return NextResponse.json({ error: "Checkout session was not found or has expired." }, { status: 404 });
  }
  if (!tx.is_test_mode) {
    return NextResponse.json({ error: "Sandbox completion endpoint is disabled for live transactions." }, { status: 403 });
  }

  const eventId = `evt-sandbox-${randomBytes(8).toString("hex")}`;
  const eventType = parsed.data.outcome === "capture" ? "payment.captured" : "payment.failed";
  const payload = {
    eventId,
    providerReference: tx.provider_reference,
    eventType,
    reportedAmountMinor: Number(tx.amount_minor),
    maskedLabel: parsed.data.maskedLabel ?? null,
    failureReason: parsed.data.failureReason ?? null,
    sandboxMode: true,
  };
  const rawBody = JSON.stringify(payload);
  const signatureHex = signWebhookBody(rawBody);

  const outcome = await processVerifiedPaymentWebhook({
    rawBody,
    signatureHex,
    eventId,
    providerReference: tx.provider_reference,
    eventType,
    maskedLabel: parsed.data.maskedLabel ?? null,
    failureReason: parsed.data.failureReason ?? null,
    reportedAmountMinor: Number(tx.amount_minor),
  });

  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.status, headers: { "Cache-Control": "no-store" } });
  }

  let reservation = null;
  if (outcome.reservationId) {
    const all = await listReservationsForGuest(guest.id);
    reservation = all.find((r) => r.id === outcome.reservationId) ?? null;
  }

  return NextResponse.json(
    {
      ok: true,
      paymentStatus: outcome.paymentStatus,
      bookingReference: outcome.bookingReference ?? null,
      reservationId: outcome.reservationId ?? null,
      reservation,
      eventId,
      signatureVerified: true,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
