import "server-only";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { database, hasDatabaseCode } from "@/lib/database";
import { sendElarisNotificationEmail } from "@/lib/elaris-email";
import { formatMoney } from "@/lib/pricing/money";
import { quoteStayPrice, type StayPriceQuote } from "@/lib/pricing/engine";
import { nightsBetween } from "@/lib/reservation-validators";
import { expireStaleReservationHolds } from "@/lib/reservations/holds";
import { signReservationPassReference } from "@/lib/reservations/pass";
import { siteOrigin } from "@/lib/site-origin";

export type PaymentMethodId =
  | "pay_at_property_demo"
  | "safepay_sandbox_card"
  | "safepay_sandbox_wallet"
  | "safepay_sandbox_raast";

export type PaymentProviderId = "elaris_sandbox_hosted" | "safepay_pk" | "pay_at_property_demo";

export interface PaymentTransactionRecord {
  id: string;
  reservationId: string | null;
  holdId: string | null;
  guestUserId: string;
  provider: PaymentProviderId;
  method: PaymentMethodId;
  idempotencyKey: string;
  providerReference: string;
  checkoutSessionToken: string;
  currency: string;
  amountMinor: number;
  status: "initiated" | "pending_webhook" | "authorized" | "captured" | "failed" | "expired" | "refunded" | "cancelled";
  maskedLabel: string | null;
  failureReason: string | null;
  isTestMode: boolean;
  refundedAt: string | null;
  createdAt: string;
}

const FORBIDDEN_CREDENTIAL_KEYS = [
  "cardnumber",
  "card_number",
  "pan",
  "cvv",
  "cvc",
  "cvv2",
  "pin",
  "cardpin",
  "otp",
  "otpcode",
  "accountnumber",
  "iban",
  "secret",
];

/**
 * Payment Privacy Guard: Rejects any payload containing raw card numbers, CVV, PIN, or OTP fields.
 */
export function containsForbiddenPaymentCredentials(obj: unknown): boolean {
  if (!obj || typeof obj !== "object") return false;
  if (Array.isArray(obj)) return obj.some(containsForbiddenPaymentCredentials);
  for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
    const norm = key.toLowerCase().replace(/[^a-z0-9_]/g, "");
    if (FORBIDDEN_CREDENTIAL_KEYS.includes(norm)) return true;
    if (typeof val === "string" && /\b(?:\d[ -]*?){13,19}\b/.test(val.replace(/ELR-[A-Z0-9-]+/g, ""))) {
      return true;
    }
    if (val && typeof val === "object" && containsForbiddenPaymentCredentials(val)) return true;
  }
  return false;
}

export function redactWebhookPayload(obj: Record<string, unknown>): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    const norm = key.toLowerCase().replace(/[^a-z0-9_]/g, "");
    if (FORBIDDEN_CREDENTIAL_KEYS.includes(norm)) {
      safe[key] = "[REDACTED]";
    } else if (val && typeof val === "object" && !Array.isArray(val)) {
      safe[key] = redactWebhookPayload(val as Record<string, unknown>);
    } else {
      safe[key] = val;
    }
  }
  return safe;
}

function webhookSecret(): string {
  return process.env.PAYMENT_WEBHOOK_SECRET || process.env.BETTER_AUTH_SECRET || "elaris-sandbox-webhook-hmac-secret";
}

export function signWebhookBody(rawBody: string): string {
  return createHmac("sha256", webhookSecret()).update(rawBody).digest("hex");
}

export function verifyWebhookSignature(rawBody: string, providedHex: string | null | undefined): boolean {
  if (!providedHex || !/^[0-9a-f]{64}$/i.test(providedHex.trim())) return false;
  const expected = signWebhookBody(rawBody);
  const a = Buffer.from(providedHex.trim().toLowerCase(), "utf8");
  const b = Buffer.from(expected.toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Provider configuration status: Safepay Pakistan adapter fails closed unless explicitly approved & configured.
 */
export function getPaymentProviderStatus() {
  const safepayConfigured =
    process.env.SAFEPAY_LIVE_ENABLED === "true" &&
    Boolean(process.env.SAFEPAY_API_KEY) &&
    Boolean(process.env.SAFEPAY_WEBHOOK_SECRET);

  return {
    activeProvider: safepayConfigured ? ("safepay_pk" as const) : ("elaris_sandbox_hosted" as const),
    isTestMode: !safepayConfigured,
    supportedRegion: "Pakistan (SBP-regulated Safepay / PayFast architecture) + International Cards",
    realMoneyProcessingEnabled: safepayConfigured,
    methods: [
      {
        id: "pay_at_property_demo" as PaymentMethodId,
        label: "Pay at Property (Demonstration)",
        subtitle: "Zero online charge · Settle directly at Élaris Front Desk upon arrival.",
        badge: "No Online Charge",
      },
      {
        id: "safepay_sandbox_card" as PaymentMethodId,
        label: "Visa / Mastercard Hosted Checkout (Sandbox)",
        subtitle: "Provider-hosted tokenized checkout · Eligible for CARD10 privilege · No raw card stored.",
        badge: "Sandbox · CARD10 Eligible",
      },
      {
        id: "safepay_sandbox_wallet" as PaymentMethodId,
        label: "JazzCash / Easypaisa Digital Wallet (Sandbox)",
        subtitle: "Hosted mobile wallet confirmation via Safepay/PayFast Pakistan sandbox rail.",
        badge: "Pakistan Wallet Sandbox",
      },
      {
        id: "safepay_sandbox_raast" as PaymentMethodId,
        label: "Raast Instant Bank Payment (Sandbox)",
        subtitle: "State Bank of Pakistan Raast instant transfer simulation with webhook confirmation.",
        badge: "Raast Sandbox",
      },
    ],
  };
}

function generateBookingRef(checkInDate: string) {
  const datePart = checkInDate.replace(/-/g, "").slice(0, 8);
  const randPart = randomBytes(3).toString("hex").toUpperCase().slice(0, 5);
  return `ELR-${datePart}-${randPart}`;
}

export async function initiateHostedPaymentSession(params: {
  holdId: string;
  guest: { id: string; name: string; email: string };
  method: PaymentMethodId;
  idempotencyKey: string;
  promotionCodeOrId?: string | null;
  specialRequests?: string | null;
}): Promise<{
  transaction?: PaymentTransactionRecord;
  pricingQuote?: StayPriceQuote;
  reused?: boolean;
  error?: string;
  status: number;
}> {
  await expireStaleReservationHolds();
  const db = database();

  // 1. Idempotency check — return existing session cleanly to prevent duplicate payment sessions
  const { rows: [existingTx] } = await db.query<{
    id: string;
    reservation_id: string | null;
    hold_id: string | null;
    guest_user_id: string;
    provider: PaymentProviderId;
    method: PaymentMethodId;
    idempotency_key: string;
    provider_reference: string;
    checkout_session_token: string;
    currency: string;
    amount_minor: string | number;
    status: PaymentTransactionRecord["status"];
    masked_label: string | null;
    failure_reason: string | null;
    is_test_mode: boolean;
    refunded_at: Date | null;
    created_at: Date;
  }>(
    `SELECT * FROM payment_transactions WHERE idempotency_key = $1 AND guest_user_id = $2 LIMIT 1`,
    [params.idempotencyKey, params.guest.id],
  );

  if (existingTx) {
    return {
      status: 200,
      reused: true,
      transaction: {
        id: existingTx.id,
        reservationId: existingTx.reservation_id,
        holdId: existingTx.hold_id,
        guestUserId: existingTx.guest_user_id,
        provider: existingTx.provider,
        method: existingTx.method,
        idempotencyKey: existingTx.idempotency_key,
        providerReference: existingTx.provider_reference,
        checkoutSessionToken: existingTx.checkout_session_token,
        currency: existingTx.currency,
        amountMinor: Number(existingTx.amount_minor),
        status: existingTx.status,
        maskedLabel: existingTx.masked_label,
        failureReason: existingTx.failure_reason,
        isTestMode: existingTx.is_test_mode,
        refundedAt: existingTx.refunded_at?.toISOString() ?? null,
        createdAt: existingTx.created_at.toISOString(),
      },
    };
  }

  // 2. Verify active hold belongs to this guest and is unexpired
  const { rows: [hold] } = await db.query<{
    id: string;
    room_id: string;
    room_type_id: string;
    check_in_date: string;
    check_out_date: string;
    status: string;
    expires_at: Date;
    promotion_id: string | null;
  }>(
    `SELECT id, room_id, room_type_id,
            to_char(check_in_date, 'YYYY-MM-DD') AS check_in_date,
            to_char(check_out_date, 'YYYY-MM-DD') AS check_out_date,
            status, expires_at, promotion_id
     FROM reservation_holds
     WHERE id = $1 AND guest_user_id = $2
     LIMIT 1`,
    [params.holdId, params.guest.id],
  );

  if (!hold) {
    return { status: 404, error: "Temporary reservation hold was not found." };
  }
  if (hold.status !== "active" || hold.expires_at <= new Date()) {
    return { status: 410, error: "Your room hold expired before payment started. Please refresh availability." };
  }

  // 3. Recompute authoritative server-side total (validating payment-method-bound offers like CARD10!)
  const promoCodeOrId = params.promotionCodeOrId !== undefined ? params.promotionCodeOrId : hold.promotion_id;
  const quote = await quoteStayPrice({
    roomTypeId: hold.room_type_id,
    checkInDate: hold.check_in_date,
    checkOutDate: hold.check_out_date,
    guestUserId: params.guest.id,
    promotionCodeOrId: promoCodeOrId,
    paymentMethod: params.method,
  });

  // Persist authoritative quote onto the hold before payment capture
  await db.query(
    `UPDATE reservation_holds
     SET promotion_id = $2,
         pricing_snapshot_json = $3::jsonb,
         special_requests = COALESCE($4, special_requests),
         updated_at = now()
     WHERE id = $1 AND status = 'active'`,
    [hold.id, quote.appliedPromotion?.id ?? null, JSON.stringify(quote), params.specialRequests?.trim() || null],
  );

  const provider: PaymentProviderId =
    params.method === "pay_at_property_demo" ? "pay_at_property_demo" : "elaris_sandbox_hosted";
  const providerReference = `SFPY-DEMO-${randomBytes(6).toString("hex").toUpperCase()}`;
  const checkoutSessionToken = `CHK-${randomBytes(16).toString("hex")}`;

  const { rows: [tx] } = await db.query<{
    id: string;
    created_at: Date;
  }>(
    `INSERT INTO payment_transactions (
       hold_id, guest_user_id, provider, method, idempotency_key,
       provider_reference, checkout_session_token, currency, amount_minor, status, is_test_mode
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'initiated', true)
     RETURNING id, created_at`,
    [
      hold.id,
      params.guest.id,
      provider,
      params.method,
      params.idempotencyKey,
      providerReference,
      checkoutSessionToken,
      quote.currency,
      quote.totalMinor,
    ],
  );

  return {
    status: 201,
    reused: false,
    pricingQuote: quote,
    transaction: {
      id: tx.id,
      reservationId: null,
      holdId: hold.id,
      guestUserId: params.guest.id,
      provider,
      method: params.method,
      idempotencyKey: params.idempotencyKey,
      providerReference,
      checkoutSessionToken,
      currency: quote.currency,
      amountMinor: quote.totalMinor,
      status: "initiated",
      maskedLabel: null,
      failureReason: null,
      isTestMode: true,
      refundedAt: null,
      createdAt: tx.created_at.toISOString(),
    },
  };
}

/**
 * Processes an authenticated HMAC-SHA256 signed webhook event from the hosted payment provider
 * (or the internal sandbox simulator). Handles idempotent replay, server-side amount verification,
 * atomic hold -> reservation conversion, failure retention, and refund reconciliation.
 */
export async function processVerifiedPaymentWebhook(params: {
  rawBody: string;
  signatureHex: string;
  eventId: string;
  providerReference: string;
  eventType: "payment.captured" | "payment.failed" | "payment.refunded";
  maskedLabel?: string | null;
  failureReason?: string | null;
  reportedAmountMinor?: number | null;
}): Promise<{
  ok: boolean;
  status: number;
  duplicateEvent?: boolean;
  reservationId?: string | null;
  bookingReference?: string | null;
  paymentStatus?: string;
  error?: string;
}> {
  // 1. Cryptographic HMAC-SHA256 signature verification
  if (!verifyWebhookSignature(params.rawBody, params.signatureHex)) {
    return { ok: false, status: 401, error: "Invalid payment webhook signature." };
  }

  let parsedPayload: Record<string, unknown> = {};
  try {
    parsedPayload = JSON.parse(params.rawBody) as Record<string, unknown>;
  } catch {
    return { ok: false, status: 400, error: "Malformed webhook JSON." };
  }
  if (containsForbiddenPaymentCredentials(parsedPayload)) {
    return { ok: false, status: 400, error: "Raw payment credentials are forbidden in webhook payloads." };
  }

  const client = await database().connect();
  try {
    await client.query("BEGIN");

    // 2. Idempotent webhook replay check
    const existingEvent = await client.query<{ id: string }>(
      `SELECT id FROM payment_events WHERE provider_event_id = $1 LIMIT 1`,
      [params.eventId],
    );
    if (existingEvent.rowCount) {
      await client.query("COMMIT");
      return { ok: true, status: 200, duplicateEvent: true };
    }

    // 3. Lock payment transaction
    const { rows: [tx] } = await client.query<{
      id: string;
      reservation_id: string | null;
      hold_id: string | null;
      guest_user_id: string;
      provider: PaymentProviderId;
      method: PaymentMethodId;
      currency: string;
      amount_minor: string | number;
      status: string;
    }>(
      `SELECT id, reservation_id, hold_id, guest_user_id, provider, method, currency, amount_minor, status
       FROM payment_transactions
       WHERE provider_reference = $1
       FOR UPDATE`,
      [params.providerReference],
    );

    if (!tx) {
      await client.query("ROLLBACK");
      return { ok: false, status: 404, error: "Payment transaction reference not found." };
    }

    const expectedAmount = Number(tx.amount_minor);
    if (params.reportedAmountMinor !== undefined && params.reportedAmountMinor !== null && params.reportedAmountMinor !== expectedAmount) {
      await client.query("ROLLBACK");
      return { ok: false, status: 400, error: "Webhook amount does not match server-side authoritative transaction total." };
    }

    // Record verified webhook event
    await client.query(
      `INSERT INTO payment_events (transaction_id, provider, provider_event_id, event_type, signature_verified, payload_redacted_json)
       VALUES ($1, $2, $3, $4, true, $5::jsonb)`,
      [tx.id, tx.provider, params.eventId, params.eventType, JSON.stringify(redactWebhookPayload(parsedPayload))],
    );

    // Handle payment failure cleanly (keep unexpired hold alive so guest can retry!)
    if (params.eventType === "payment.failed") {
      await client.query(
        `UPDATE payment_transactions
         SET status = 'failed', failure_reason = $2, masked_label = COALESCE($3, masked_label), updated_at = now()
         WHERE id = $1`,
        [tx.id, params.failureReason || "Sandbox payment declined by test bank.", params.maskedLabel ?? null],
      );
      await client.query("COMMIT");
      return { ok: true, status: 200, paymentStatus: "failed" };
    }

    // Handle refund reconciliation
    if (params.eventType === "payment.refunded") {
      await client.query(
        `UPDATE payment_transactions
         SET status = 'refunded', refunded_at = now(), updated_at = now()
         WHERE id = $1`,
        [tx.id],
      );
      if (tx.reservation_id) {
        await client.query(
          `UPDATE reservations SET payment_status = 'refunded_demo', updated_at = now() WHERE id = $1`,
          [tx.reservation_id],
        );
      }
      await client.query("COMMIT");
      return { ok: true, status: 200, reservationId: tx.reservation_id, paymentStatus: "refunded" };
    }

    // Handle payment.captured -> convert hold atomically to confirmed reservation!
    if (tx.status === "captured" && tx.reservation_id) {
      const { rows: [resRow] } = await client.query<{ booking_reference: string }>(
        `SELECT booking_reference FROM reservations WHERE id = $1`,
        [tx.reservation_id],
      );
      await client.query("COMMIT");
      return {
        ok: true,
        status: 200,
        duplicateEvent: true,
        reservationId: tx.reservation_id,
        bookingReference: resRow?.booking_reference ?? null,
        paymentStatus: "captured",
      };
    }

    if (!tx.hold_id) {
      await client.query("ROLLBACK");
      return { ok: false, status: 409, error: "Payment transaction has no linked reservation hold." };
    }

    // Lock room row first (consistent lock order across holds, direct bookings, modifications, and payment webhooks)
    const { rows: [holdMeta] } = await client.query<{ room_id: string }>(
      `SELECT room_id FROM reservation_holds WHERE id = $1`,
      [tx.hold_id],
    );
    if (holdMeta?.room_id) {
      await client.query(`SELECT id FROM rooms WHERE id = $1 FOR UPDATE`, [holdMeta.room_id]);
    }

    const { rows: [hold] } = await client.query<{
      id: string;
      guest_user_id: string;
      room_id: string;
      room_type_id: string;
      check_in_date: string;
      check_out_date: string;
      adults: number;
      children: number;
      special_requests: string | null;
      promotion_id: string | null;
      ai_run_id: string | null;
      pricing_snapshot_json: StayPriceQuote;
      status: string;
      expires_at: Date;
    }>(
      `SELECT id, guest_user_id, room_id, room_type_id,
              to_char(check_in_date, 'YYYY-MM-DD') AS check_in_date,
              to_char(check_out_date, 'YYYY-MM-DD') AS check_out_date,
              adults, children, special_requests, promotion_id, ai_run_id,
              pricing_snapshot_json, status, expires_at
       FROM reservation_holds
       WHERE id = $1
       FOR UPDATE`,
      [tx.hold_id],
    );

    // Late-payment protection: if hold expired or was already released, NEVER double-book; auto-reverse in sandbox!
    if (!hold || hold.status !== "active" || hold.expires_at <= new Date()) {
      if (hold && hold.status === "active") {
        await client.query(
          `UPDATE reservation_holds SET status = 'expired', updated_at = now() WHERE id = $1`,
          [hold.id],
        );
      }
      await client.query(
        `UPDATE payment_transactions
         SET status = 'refunded',
             refunded_at = now(),
             failure_reason = 'Late payment arrived after temporary hold expired — automatically reversed in sandbox',
             updated_at = now()
         WHERE id = $1`,
        [tx.id],
      );
      await client.query(
        `INSERT INTO payment_events (transaction_id, provider, provider_event_id, event_type, signature_verified, payload_redacted_json)
         VALUES ($1, $2, $3, 'payment.auto_refunded_late_hold', true, $4::jsonb)
         ON CONFLICT (provider_event_id) DO NOTHING`,
        [
          tx.id,
          tx.provider,
          `${params.eventId}:late-reversal`,
          JSON.stringify({ reason: "hold_expired_prior_to_capture", holdId: tx.hold_id }),
        ],
      );
      await client.query(
        `INSERT INTO guest_notifications (guest_user_id, type, title, body, action_href)
         VALUES ($1, 'reservation', 'Late Sandbox Payment Reversed — Hold Expired', 'Your temporary room hold expired before the payment confirmation arrived, so the sandbox payment was automatically reversed and no room was double-booked. Please choose an available suite to reserve again.', '/reserve')`,
        [tx.guest_user_id],
      );
      await client.query("COMMIT");
      return {
        ok: false,
        status: 410,
        paymentStatus: "refunded",
        error: "Reservation hold expired before late payment arrived. Sandbox payment was automatically reversed.",
      };
    }

    const { rows: [guestRow] } = await client.query<{ name: string; email: string }>(
      `SELECT name, email FROM guest_users WHERE id = $1`,
      [hold.guest_user_id],
    );
    const { rows: [roomRow] } = await client.query<{ label: string; floor: number; room_type_name: string }>(
      `SELECT r.label, r.floor, rt.name AS room_type_name
       FROM rooms r JOIN room_types rt ON rt.id = r.room_type_id WHERE r.id = $1`,
      [hold.room_id],
    );

    const quote = hold.pricing_snapshot_json;
    const bookingReference = generateBookingRef(hold.check_in_date);
    const resPaymentStatus = tx.method === "pay_at_property_demo" ? "not_required" : "captured_demo";
    const maskedLabel =
      params.maskedLabel ??
      (tx.method === "safepay_sandbox_card"
        ? "Sandbox Visa •••• 4242"
        : tx.method === "safepay_sandbox_wallet"
          ? "JazzCash / Easypaisa Sandbox"
          : tx.method === "safepay_sandbox_raast"
            ? "Raast Instant Sandbox"
            : "Pay at Property (Demo)");

    const { rows: [insertedRes] } = await client.query<{ id: string }>(
      `INSERT INTO reservations (
         booking_reference, guest_user_id, room_id, room_type_id,
         check_in_date, check_out_date, adults, children, special_requests,
         status, payment_mode, payment_status, ai_run_id,
         promotion_id, total_minor, currency, hold_id
       )
       VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, $8, $9, 'confirmed', $10, $11, $12, $13, $14, $15, $16)
       RETURNING id`,
      [
        bookingReference,
        hold.guest_user_id,
        hold.room_id,
        hold.room_type_id,
        hold.check_in_date,
        hold.check_out_date,
        hold.adults,
        hold.children,
        hold.special_requests,
        tx.method,
        resPaymentStatus,
        hold.ai_run_id,
        quote?.appliedPromotion?.id ?? hold.promotion_id,
        quote?.totalMinor ?? expectedAmount,
        quote?.currency ?? tx.currency,
        hold.id,
      ],
    );

    const passSignature = signReservationPassReference(bookingReference, insertedRes.id);
    await client.query(`UPDATE reservations SET pass_signature = $2 WHERE id = $1`, [insertedRes.id, passSignature]);

    // Store immutable booking price snapshot
    const nights = nightsBetween(hold.check_in_date, hold.check_out_date);
    await client.query(
      `INSERT INTO booking_price_snapshots (
         reservation_id, currency, nights, nightly_breakdown_json,
         room_subtotal_minor, discount_minor, applied_promotion_id, applied_promotion_code,
         tax_minor, service_charge_minor, total_minor, is_demonstration_rate
       ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, $11, true)`,
      [
        insertedRes.id,
        quote?.currency ?? tx.currency,
        nights,
        JSON.stringify(quote?.nightlyBreakdown ?? []),
        quote?.roomSubtotalMinor ?? expectedAmount,
        quote?.discountMinor ?? 0,
        quote?.appliedPromotion?.id ?? null,
        quote?.appliedPromotion?.code ?? null,
        quote?.taxMinor ?? 0,
        quote?.serviceChargeMinor ?? 0,
        quote?.totalMinor ?? expectedAmount,
      ],
    );

    // Record promotion redemption if applied
    if (quote?.appliedPromotion?.id && quote.discountMinor > 0) {
      await client.query(
        `INSERT INTO promotion_redemptions (promotion_id, guest_user_id, reservation_id, discount_minor, status)
         VALUES ($1, $2, $3, $4, 'applied')
         ON CONFLICT (reservation_id) DO NOTHING`,
        [quote.appliedPromotion.id, hold.guest_user_id, insertedRes.id, quote.discountMinor],
      );
    }

    // Mark hold converted & transaction captured
    await client.query(
      `UPDATE reservation_holds SET status = 'converted', converted_reservation_id = $2, updated_at = now() WHERE id = $1`,
      [hold.id, insertedRes.id],
    );
    await client.query(
      `UPDATE payment_transactions
       SET status = 'captured', reservation_id = $2, masked_label = $3, updated_at = now()
       WHERE id = $1`,
      [tx.id, insertedRes.id, maskedLabel],
    );

    await client.query(
      `INSERT INTO reservation_status_history (
         reservation_id, from_status, to_status, actor_type, actor_id, actor_name, note
       ) VALUES ($1, NULL, 'confirmed', 'guest', $2, $3, $4)`,
      [
        insertedRes.id,
        hold.guest_user_id,
        guestRow?.name ?? "Guest",
        `Confirmed via ${maskedLabel}${quote?.appliedPromotion ? ` (Offer ${quote.appliedPromotion.code})` : ""}`,
      ],
    );

    await client.query(
      `INSERT INTO guest_notifications (guest_user_id, type, title, body, action_href)
       VALUES ($1, 'reservation', $2, $3, '/guest/bookings')`,
      [
        hold.guest_user_id,
        `Reservation Confirmed — ${bookingReference}`,
        `Your ${roomRow?.room_type_name ?? "Suite"} (${roomRow?.label ?? hold.room_id}) is confirmed from ${hold.check_in_date} to ${hold.check_out_date}. Total: ${formatMoney(quote?.totalMinor ?? expectedAmount, tx.currency)} (${maskedLabel}).`,
      ],
    );

    await client.query("COMMIT");

    // Non-blocking branded confirmation email (respects demo email allowlist)
    if (guestRow?.email) {
      let baseUrl = "";
      try {
        baseUrl = siteOrigin("BETTER_AUTH_URL");
      } catch {
        /* ignore */
      }
      void sendElarisNotificationEmail({
        to: guestRow.email,
        idempotencyKey: `elaris-res-confirm-${insertedRes.id}`,
        subject: `Élaris Hotels Digital Reservation Pass (${bookingReference})`,
        heading: `Your Extraordinary Stay Awaits — ${bookingReference}`,
        lines: [
          `Guest: ${guestRow.name}`,
          `Suite: ${roomRow?.room_type_name ?? "Suite"} (${roomRow?.label ?? hold.room_id})`,
          `Stay: ${hold.check_in_date} (14:00) → ${hold.check_out_date} (11:00) · ${nights} night(s)`,
          ...(quote?.appliedPromotion ? [`Applied Offer: ${quote.appliedPromotion.name} (${quote.appliedPromotion.code})`] : []),
          `Authoritative Demo Total: ${formatMoney(quote?.totalMinor ?? expectedAmount, tx.currency)}`,
          `Payment: ${maskedLabel} (Test / Demonstration Mode — no real charge)`,
        ],
        ctaLabel: baseUrl ? "Open Digital Reservation Card" : undefined,
        ctaUrl: baseUrl ? `${baseUrl}/guest/bookings` : undefined,
      });
    }

    return {
      ok: true,
      status: 200,
      reservationId: insertedRes.id,
      bookingReference,
      paymentStatus: "captured",
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (hasDatabaseCode(error, "23P01")) {
      return { ok: false, status: 409, error: "Room became unavailable due to a conflicting booking." };
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function refundSandboxPaymentForReservation(params: {
  reservationId: string;
  guestUserId?: string;
}): Promise<{ ok: boolean; status: number; error?: string }> {
  const { rows: [tx] } = await database().query<{
    id: string;
    provider_reference: string;
    amount_minor: string | number;
    status: string;
    guest_user_id: string;
  }>(
    `SELECT id, provider_reference, amount_minor, status, guest_user_id
     FROM payment_transactions
     WHERE reservation_id = $1 AND status = 'captured'
     ORDER BY created_at DESC LIMIT 1`,
    [params.reservationId],
  );
  if (!tx) return { ok: false, status: 404, error: "No captured sandbox payment found for this reservation." };
  if (params.guestUserId && tx.guest_user_id !== params.guestUserId) {
    return { ok: false, status: 403, error: "Unauthorized refund request." };
  }

  const eventId = `evt-refund-${randomBytes(8).toString("hex")}`;
  const rawBody = JSON.stringify({
    eventId,
    providerReference: tx.provider_reference,
    eventType: "payment.refunded",
    reportedAmountMinor: Number(tx.amount_minor),
  });
  const sig = signWebhookBody(rawBody);
  const res = await processVerifiedPaymentWebhook({
    rawBody,
    signatureHex: sig,
    eventId,
    providerReference: tx.provider_reference,
    eventType: "payment.refunded",
    reportedAmountMinor: Number(tx.amount_minor),
  });
  return { ok: res.ok, status: res.status, error: res.error };
}
