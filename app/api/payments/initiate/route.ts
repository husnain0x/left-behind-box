import { NextResponse } from "next/server";
import { getGuest } from "@/lib/guest-session";
import {
  containsForbiddenPaymentCredentials,
  getPaymentProviderStatus,
  initiateHostedPaymentSession,
} from "@/lib/payments/gateway";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { paymentInitiateSchema } from "@/lib/reservation-validators";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getPaymentProviderStatus(), { status: 200, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const guest = await getGuest();
  if (!guest) {
    return NextResponse.json({ error: "Please sign in to initiate checkout." }, { status: 401 });
  }

  const ip = clientIpFromHeaders(request.headers);
  const rate = await checkRateLimit(`guest-pay-init:${guest.id}:${ip}`, 20, 900);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many checkout requests. Please wait a few minutes." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  // Strict Payment Privacy Guard: Reject any raw card number, CVV, PIN, or OTP immediately.
  if (containsForbiddenPaymentCredentials(body)) {
    return NextResponse.json(
      { error: "Raw card numbers, CVV, PINs, or OTP credentials are never accepted or stored by Élaris servers. Use the hosted checkout flow." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = paymentInitiateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  try {
    const outcome = await initiateHostedPaymentSession({
      holdId: parsed.data.holdId,
      guest: { id: guest.id, name: guest.name, email: guest.email },
      method: parsed.data.method,
      idempotencyKey: parsed.data.idempotencyKey,
      promotionCodeOrId: parsed.data.promotionCode,
      specialRequests: parsed.data.specialRequests ?? null,
    });
    if (outcome.error) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json(
      {
        transaction: outcome.transaction,
        pricingQuote: outcome.pricingQuote,
        reused: outcome.reused,
        providerInfo: getPaymentProviderStatus(),
      },
      { status: outcome.status, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Unable to initiate hosted sandbox checkout right now." }, { status: 503 });
  }
}
