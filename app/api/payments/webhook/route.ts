import { NextResponse } from "next/server";
import { z } from "zod";
import { processVerifiedPaymentWebhook } from "@/lib/payments/gateway";

export const dynamic = "force-dynamic";

const webhookSchema = z.object({
  eventId: z.string().min(4).max(120),
  providerReference: z.string().min(4).max(100),
  eventType: z.enum(["payment.captured", "payment.failed", "payment.refunded"]),
  maskedLabel: z.string().max(80).nullable().optional(),
  failureReason: z.string().max(240).nullable().optional(),
  reportedAmountMinor: z.number().int().nonnegative().nullable().optional(),
});

/**
 * Authoritative Payment Webhook Receiver.
 * Requires valid HMAC-SHA256 signature in `X-Elaris-Signature` (mirrors Safepay `X-SFPY-SIGNATURE`).
 * Strictly idempotent by `eventId`, validates server-side authoritative amounts, and rejects forged calls (401).
 */
export async function POST(request: Request) {
  const signatureHex =
    request.headers.get("x-elaris-signature") ??
    request.headers.get("x-sfpy-signature") ??
    "";

  let rawBody = "";
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ error: "Unable to read webhook payload." }, { status: 400 });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = webhookSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid webhook event schema." }, { status: 400 });
  }

  const result = await processVerifiedPaymentWebhook({
    rawBody,
    signatureHex,
    eventId: parsed.data.eventId,
    providerReference: parsed.data.providerReference,
    eventType: parsed.data.eventType,
    maskedLabel: parsed.data.maskedLabel ?? null,
    failureReason: parsed.data.failureReason ?? null,
    reportedAmountMinor: parsed.data.reportedAmountMinor ?? null,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status, headers: { "Cache-Control": "no-store" } });
  }

  return NextResponse.json(
    {
      received: true,
      duplicateEvent: Boolean(result.duplicateEvent),
      paymentStatus: result.paymentStatus ?? null,
      bookingReference: result.bookingReference ?? null,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
