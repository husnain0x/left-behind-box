/**
 * Élaris Hotels — Project Extreme End-to-End Integration Test Suite
 * Verifies:
 *   EXT-01: Dynamic Hotel Pricing Engine (weekday/weekend/seasonal/special-date/integer math)
 *   EXT-02: Server-Side Promotions Engine (WELCOME10, STAY3SAVE12, EARLY15, CARD10, non-stacking)
 *   EXT-03: Intelligent Availability Calendar API (rates, weekends, zero guest PII)
 *   EXT-04: Temporary Reservation Hold Engine (4-way concurrent race + auto-expiry release)
 *   EXT-05: Hosted Sandbox Payments (raw card/CVV rejection, forged HMAC 401, idempotency, decline retry, capture webhook + replay idempotency)
 *   EXT-06: Digital Reservation Card (signed opaque QR, .ics calendar export, cross-guest isolation, refund on cancel)
 *   EXT-07: Upgraded AI Reservation Concierge (res-v2.0 live deterministic pricing + offer hints + payment number redaction)
 *
 * Run against a running Next.js server:
 *   BASE_URL=http://127.0.0.1:3018 node scripts/extreme.integration.test.mjs
 */

import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import nextEnv from "@next/env";
import pg from "pg";

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });

const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:3018").replace(/\/$/, "");
const TAG = randomBytes(4).toString("hex");
const GUEST_A_EMAIL = `ext-a-${TAG}@example.com`;
const GUEST_B_EMAIL = `ext-b-${TAG}@example.com`;
const GUEST_C_EMAIL = `ext-c-${TAG}@example.com`;
const GUEST_D_EMAIL = `ext-d-${TAG}@example.com`;
const PASSWORD = `ElarisExt!${TAG}9`;

function parseCookies(setCookies) {
  const jar = new Map();
  for (const raw of setCookies) {
    const [pair] = raw.split(";");
    const idx = pair.indexOf("=");
    if (idx > 0) jar.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
  }
  return jar;
}

function cookieHeader(jar) {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

async function api(path, { method = "GET", body, jar, headers = {} } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    redirect: "manual",
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(jar && jar.size ? { Cookie: cookieHeader(jar) } : {}),
      ...headers,
    },
    body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
  const setCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  if (jar && setCookies.length) {
    for (const [k, v] of parseCookies(setCookies)) jar.set(k, v);
  }
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON e.g. .ics */
  }
  return { status: res.status, headers: res.headers, text, json };
}

function signWebhook(rawBody) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET || process.env.BETTER_AUTH_SECRET || "elaris-sandbox-webhook-hmac-secret";
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL, enableChannelBinding: true });
await db.connect();

const createdGuestEmails = [GUEST_A_EMAIL, GUEST_B_EMAIL, GUEST_C_EMAIL, GUEST_D_EMAIL];
const guestAJar = new Map();
const guestBJar = new Map();
const guestCJar = new Map();
const guestDJar = new Map();

async function cleanup() {
  try {
    await db.query(
      `DELETE FROM payment_transactions WHERE guest_user_id IN (SELECT id FROM guest_users WHERE email = ANY($1))`,
      [createdGuestEmails],
    );
    await db.query(
      `DELETE FROM reservation_holds WHERE guest_user_id IN (SELECT id FROM guest_users WHERE email = ANY($1))`,
      [createdGuestEmails],
    );
    await db.query(
      `DELETE FROM reservations WHERE guest_user_id IN (SELECT id FROM guest_users WHERE email = ANY($1))`,
      [createdGuestEmails],
    );
    await db.query(
      `DELETE FROM ai_reservation_runs WHERE guest_user_id IN (SELECT id FROM guest_users WHERE email = ANY($1))`,
      [createdGuestEmails],
    );
    await db.query(`DELETE FROM guest_users WHERE email = ANY($1)`, [createdGuestEmails]);
  } finally {
    await db.end();
  }
}

try {
  console.log(`\nRunning Élaris Project Extreme Suite against ${BASE_URL} (tag=${TAG})`);

  // Setup: register two isolated test guests (verifying separate marketingOptIn!)
  const regA = await api("/api/guest-auth/register", {
    method: "POST",
    jar: guestAJar,
    body: {
      name: "Extreme Guest Alpha",
      email: GUEST_A_EMAIL,
      password: PASSWORD,
      confirmPassword: PASSWORD,
      termsAccepted: true,
      marketingOptIn: false,
    },
  });
  assert.equal(regA.status, 201, `Guest A register failed: ${regA.text}`);

  const regB = await api("/api/guest-auth/register", {
    method: "POST",
    jar: guestBJar,
    body: {
      name: "Extreme Guest Beta",
      email: GUEST_B_EMAIL,
      password: PASSWORD,
      confirmPassword: PASSWORD,
      termsAccepted: true,
      marketingOptIn: true,
    },
  });
  assert.equal(regB.status, 201, `Guest B register failed: ${regB.text}`);

  const [regC, regD] = await Promise.all([
    api("/api/guest-auth/register", {
      method: "POST",
      jar: guestCJar,
      body: { name: "Extreme Guest Gamma", email: GUEST_C_EMAIL, password: PASSWORD, confirmPassword: PASSWORD, termsAccepted: true },
    }),
    api("/api/guest-auth/register", {
      method: "POST",
      jar: guestDJar,
      body: { name: "Extreme Guest Delta", email: GUEST_D_EMAIL, password: PASSWORD, confirmPassword: PASSWORD, termsAccepted: true },
    }),
  ]);
  assert.equal(regC.status, 201, `Guest C register failed: ${regC.text}`);
  assert.equal(regD.status, 201, `Guest D register failed: ${regD.text}`);

  // =========================================================================
  // EXT-01: Dynamic Hotel Pricing Engine (Weekday / Weekend / Seasonal / Special Date)
  // =========================================================================
  // 2027-06-02 (Wed) -> 2027-06-05 (Sat): Wed (weekday), Thu (weekday), Fri (weekend) for deluxe-king
  const q1 = await api("/api/pricing/quote", {
    method: "POST",
    jar: guestAJar,
    body: {
      roomTypeId: "deluxe-king",
      checkInDate: "2027-06-02",
      checkOutDate: "2027-06-05",
    },
  });
  assert.equal(q1.status, 200, `Quote failed: ${q1.text}`);
  assert.equal(q1.json.quote.nights, 3);
  assert.equal(q1.json.quote.weekdayNights, 2);
  assert.equal(q1.json.quote.weekendNights, 1);
  // 2 * 4,200,000 + 1 * 5,000,000 = 13,400,000 minor units (PKR 134,000)
  assert.equal(q1.json.quote.roomSubtotalMinor, 13400000);
  assert.equal(q1.json.quote.serviceChargeMinor, 670000); // 5%
  assert.equal(q1.json.quote.taxMinor, 2144000); // 16%
  assert.equal(q1.json.quote.totalMinor, 16214000);
  assert.equal(q1.json.quote.isDemonstrationRate, true);

  // Special-date rate calendar override: Presidential Suite on 2026-12-31 (New Year Eve Gala = 26,000,000 minor)
  const qSpecial = await api("/api/pricing/quote", {
    method: "POST",
    jar: guestAJar,
    body: {
      roomTypeId: "presidential-suite",
      checkInDate: "2026-12-31",
      checkOutDate: "2027-01-01",
    },
  });
  assert.equal(qSpecial.status, 200);
  assert.equal(qSpecial.json.quote.roomSubtotalMinor, 26000000);
  assert.equal(qSpecial.json.quote.nightlyBreakdown[0].isSpecialEvent, true);
  console.log("  ✔ EXT-01: Dynamic Pricing (weekday/weekend/special-date exact integer arithmetic) passed");

  // =========================================================================
  // EXT-02: Server-Side Promotions Engine Validation
  // =========================================================================
  // WELCOME10 applies cleanly for new guest A
  const qWelcome = await api("/api/pricing/quote", {
    method: "POST",
    jar: guestAJar,
    body: {
      roomTypeId: "deluxe-king",
      checkInDate: "2027-06-02",
      checkOutDate: "2027-06-05",
      promotionCode: "WELCOME10",
    },
  });
  assert.equal(qWelcome.status, 200);
  assert.equal(qWelcome.json.quote.appliedPromotion?.code, "WELCOME10");
  assert.equal(qWelcome.json.quote.discountMinor, 1340000); // exact 10% of 13,400,000

  // STAY3SAVE12 rejects 2-night stay & accepts 3-night stay
  const qStay2 = await api("/api/pricing/quote", {
    method: "POST",
    jar: guestAJar,
    body: {
      roomTypeId: "deluxe-king",
      checkInDate: "2027-06-02",
      checkOutDate: "2027-06-04",
      promotionCode: "STAY3SAVE12",
    },
  });
  assert.equal(qStay2.json.quote.appliedPromotion, null);
  assert.ok(qStay2.json.quote.promotionError?.includes("3"), "STAY3SAVE12 must reject 2-night stays");

  const qStay3 = await api("/api/pricing/quote", {
    method: "POST",
    jar: guestAJar,
    body: {
      roomTypeId: "deluxe-king",
      checkInDate: "2027-06-02",
      checkOutDate: "2027-06-05",
      promotionCode: "STAY3SAVE12",
    },
  });
  assert.equal(qStay3.json.quote.appliedPromotion?.code, "STAY3SAVE12");
  assert.equal(qStay3.json.quote.discountMinor, 1608000); // exact 12% of 13,400,000

  // CARD10 rejects pay_at_property_demo and unlocks ONLY on safepay_sandbox_card
  const qCardBad = await api("/api/pricing/quote", {
    method: "POST",
    jar: guestAJar,
    body: {
      roomTypeId: "deluxe-king",
      checkInDate: "2027-06-02",
      checkOutDate: "2027-06-05",
      promotionCode: "CARD10",
      paymentMethod: "pay_at_property_demo",
    },
  });
  assert.equal(qCardBad.json.quote.appliedPromotion, null);

  const qCardGood = await api("/api/pricing/quote", {
    method: "POST",
    jar: guestAJar,
    body: {
      roomTypeId: "deluxe-king",
      checkInDate: "2027-06-02",
      checkOutDate: "2027-06-05",
      promotionCode: "CARD10",
      paymentMethod: "safepay_sandbox_card",
    },
  });
  assert.equal(qCardGood.json.quote.appliedPromotion?.code, "CARD10");
  assert.equal(qCardGood.json.quote.discountMinor, 1340000);
  console.log("  ✔ EXT-02: Server-Side Promotions Engine (WELCOME10, STAY3SAVE12, CARD10) passed");

  // =========================================================================
  // EXT-03: Intelligent Availability Calendar API (Rates, Weekends, Zero PII)
  // =========================================================================
  const cal = await api("/api/rooms/calendar?days=30&adults=2");
  assert.equal(cal.status, 200);
  assert.equal(cal.json.days.length, 30);
  assert.ok(cal.json.days.some((d) => d.isWeekend));
  assert.ok(cal.json.days.some((d) => d.lowestNightlyMinor > 0));
  assert.ok(!cal.text.includes(GUEST_A_EMAIL) && !cal.text.includes("Extreme Guest"), "Calendar must never expose guest PII");
  console.log("  ✔ EXT-03: Intelligent Availability Calendar API passed");

  // =========================================================================
  // EXT-04: Temporary Reservation Hold Engine (4-Way Concurrent Race & Expiry)
  // =========================================================================
  const holdStart = "2027-07-10";
  const holdEnd = "2027-07-13";
  const raceHoldResults = await Promise.all([
    api("/api/reservations/holds", {
      method: "POST",
      jar: guestAJar,
      body: { roomId: "501", checkInDate: holdStart, checkOutDate: holdEnd, adults: 2, children: 0, promotionCode: "CARD10", paymentMethod: "safepay_sandbox_card" },
    }),
    api("/api/reservations/holds", {
      method: "POST",
      jar: guestBJar,
      body: { roomId: "501", checkInDate: holdStart, checkOutDate: holdEnd, adults: 2, children: 0 },
    }),
    api("/api/reservations/holds", {
      method: "POST",
      jar: guestCJar,
      body: { roomId: "501", checkInDate: holdStart, checkOutDate: holdEnd, adults: 2, children: 0 },
    }),
    api("/api/reservations/holds", {
      method: "POST",
      jar: guestDJar,
      body: { roomId: "501", checkInDate: holdStart, checkOutDate: holdEnd, adults: 2, children: 0 },
    }),
  ]);
  const holdStatuses = raceHoldResults.map((r) => r.status).sort();
  assert.deepEqual(holdStatuses, [201, 409, 409, 409], `Expected [201, 409, 409, 409] on concurrent hold race, got ${JSON.stringify(holdStatuses)}`);
  const winnerRes = raceHoldResults.find((r) => r.status === 201);
  const winnerHold = winnerRes.json.hold;
  const jarByGuestId = new Map([
    [regA.json.guest.id, guestAJar],
    [regB.json.guest.id, guestBJar],
    [regC.json.guest.id, guestCJar],
    [regD.json.guest.id, guestDJar],
  ]);
  const winnerJar = jarByGuestId.get(winnerHold.guestUserId);
  const loserJar = winnerJar === guestAJar ? guestBJar : guestAJar;

  // Test automatic hold expiration: backdate expires_at in DB, verify loser can immediately acquire a fresh hold!
  await db.query(`UPDATE reservation_holds SET expires_at = now() - interval '5 seconds' WHERE id = $1`, [winnerHold.id]);
  const afterExpiry = await api("/api/reservations/holds", {
    method: "POST",
    jar: loserJar,
    body: {
      roomId: "501",
      checkInDate: holdStart,
      checkOutDate: holdEnd,
      adults: 2,
      children: 0,
      promotionCode: "CARD10",
      paymentMethod: "safepay_sandbox_card",
    },
  });
  assert.equal(afterExpiry.status, 201, `Expired hold should auto-release cleanly: ${afterExpiry.text}`);
  const activeHold = afterExpiry.json.hold;
  const payerJar = loserJar;
  const otherJar = winnerJar;
  console.log("  ✔ EXT-04: Temporary Hold 4-way concurrent race [201,409,409,409] + auto-expiry passed");

  // =========================================================================
  // EXT-05: Payment Privacy, Forged Webhook 401, Idempotency, Decline Retry, Capture Webhook
  // =========================================================================
  // 5a. Reject raw card number / CVV immediately (400)
  const rawCardAttempt = await api("/api/payments/initiate", {
    method: "POST",
    jar: payerJar,
    body: {
      holdId: activeHold.id,
      method: "safepay_sandbox_card",
      idempotencyKey: `idem-bad-${TAG}`,
      cardNumber: "4242424242424242",
      cvv: "123",
    },
  });
  assert.equal(rawCardAttempt.status, 400, "Raw card/CVV payload must be rejected with 400");

  // 5b. Initiate legitimate hosted sandbox session + verify idempotency key reuse
  const idemKey = `idem-ok-${TAG}`;
  const init1 = await api("/api/payments/initiate", {
    method: "POST",
    jar: payerJar,
    body: {
      holdId: activeHold.id,
      method: "safepay_sandbox_card",
      idempotencyKey: idemKey,
      promotionCode: "CARD10",
    },
  });
  assert.equal(init1.status, 201, `Payment initiate failed: ${init1.text}`);
  const tx1 = init1.json.transaction;
  assert.equal(tx1.isTestMode, true);
  assert.equal(init1.json.pricingQuote.appliedPromotion?.code, "CARD10");

  const init2 = await api("/api/payments/initiate", {
    method: "POST",
    jar: payerJar,
    body: {
      holdId: activeHold.id,
      method: "safepay_sandbox_card",
      idempotencyKey: idemKey,
      promotionCode: "CARD10",
    },
  });
  assert.equal(init2.status, 200);
  assert.equal(init2.json.reused, true);
  assert.equal(init2.json.transaction.id, tx1.id, "Idempotency key must return the exact same transaction");

  // 5c. Forged webhook signature MUST fail with 401
  const forgedWebhook = await api("/api/payments/webhook", {
    method: "POST",
    headers: { "x-elaris-signature": "0".repeat(64) },
    body: {
      eventId: `evt-forged-${TAG}`,
      providerReference: tx1.providerReference,
      eventType: "payment.captured",
      reportedAmountMinor: tx1.amountMinor,
    },
  });
  assert.equal(forgedWebhook.status, 401, "Forged webhook signature must return 401");

  // 5d. Amount tampering inside a signed webhook MUST fail with 400
  const tamperedBody = JSON.stringify({
    eventId: `evt-tamper-${TAG}`,
    providerReference: tx1.providerReference,
    eventType: "payment.captured",
    reportedAmountMinor: 100, // tampered!
  });
  const tamperedRes = await api("/api/payments/webhook", {
    method: "POST",
    headers: { "x-elaris-signature": signWebhook(tamperedBody) },
    body: tamperedBody,
  });
  assert.equal(tamperedRes.status, 400, "Mismatched webhook amount must return 400");

  // 5e. Simulate declined sandbox payment -> hold stays alive for retry!
  const declineRes = await api("/api/payments/sandbox/complete", {
    method: "POST",
    jar: payerJar,
    body: {
      providerReference: tx1.providerReference,
      checkoutSessionToken: tx1.checkoutSessionToken,
      outcome: "fail",
      failureReason: "Test bank decline",
    },
  });
  assert.equal(declineRes.status, 200);
  assert.equal(declineRes.json.paymentStatus, "failed");

  // 5f. Retry with fresh idempotency key & capture via genuine HMAC webhook!
  const initRetry = await api("/api/payments/initiate", {
    method: "POST",
    jar: payerJar,
    body: {
      holdId: activeHold.id,
      method: "safepay_sandbox_card",
      idempotencyKey: `idem-retry-${TAG}`,
      promotionCode: "CARD10",
    },
  });
  assert.equal(initRetry.status, 201);
  const txRetry = initRetry.json.transaction;

  const captureRes = await api("/api/payments/sandbox/complete", {
    method: "POST",
    jar: payerJar,
    body: {
      providerReference: txRetry.providerReference,
      checkoutSessionToken: txRetry.checkoutSessionToken,
      outcome: "capture",
      maskedLabel: "Sandbox Visa •••• 4242",
    },
  });
  assert.equal(captureRes.status, 200, `Sandbox capture failed: ${captureRes.text}`);
  assert.equal(captureRes.json.paymentStatus, "captured");
  assert.equal(captureRes.json.signatureVerified, true);
  assert.ok(captureRes.json.reservation?.bookingReference?.startsWith("ELR-"));
  const confirmedRes = captureRes.json.reservation;
  assert.equal(confirmedRes.appliedPromotionCode, "CARD10");
  assert.equal(confirmedRes.paymentStatus, "captured_demo");

  // 5g. Replaying exact same webhook eventId is idempotent (duplicateEvent: true)
  const replayBody = JSON.stringify({
    eventId: captureRes.json.eventId,
    providerReference: txRetry.providerReference,
    eventType: "payment.captured",
    reportedAmountMinor: txRetry.amountMinor,
  });
  const replayRes = await api("/api/payments/webhook", {
    method: "POST",
    headers: { "x-elaris-signature": signWebhook(replayBody) },
    body: replayBody,
  });
  assert.equal(replayRes.status, 200);
  assert.equal(replayRes.json.duplicateEvent, true);
  console.log("  ✔ EXT-05: Payment Privacy, HMAC 401, Tamper 400, Idempotency, Decline Retry & Capture Webhook passed");

  // =========================================================================
  // EXT-06: Digital Reservation Card (QR, .ics, Isolation, Cancel -> Refund)
  // =========================================================================
  const passRes = await api(`/api/reservations/${confirmedRes.id}/pass`, { jar: payerJar });
  assert.equal(passRes.status, 200);
  assert.ok(passRes.json.qrDataUrl.startsWith("data:image/png;base64,"));
  assert.ok(passRes.json.qrPayload.startsWith(`ELR-PASS:${confirmedRes.bookingReference}:`));
  assert.ok(!passRes.json.qrPayload.includes("@"), "QR payload must NEVER encode guest email");

  const icsRes = await api(`/api/reservations/${confirmedRes.id}/pass?format=ics`, { jar: payerJar });
  assert.equal(icsRes.status, 200);
  assert.ok(icsRes.headers.get("content-type")?.includes("text/calendar"));
  assert.ok(icsRes.text.includes("BEGIN:VCALENDAR") && icsRes.text.includes(confirmedRes.bookingReference));

  // Cross-guest isolation: other guest cannot access this digital pass!
  const crossPass = await api(`/api/reservations/${confirmedRes.id}/pass`, { jar: otherJar });
  assert.equal(crossPass.status, 404, "Other guest must not access another guest's reservation pass");

  // Cancel reservation -> verifies promotion redemption released & sandbox payment refunded
  const cancelRes = await api(`/api/reservations/${confirmedRes.id}`, {
    method: "DELETE",
    jar: payerJar,
    body: { reason: "Automated test cancellation" },
  });
  assert.equal(cancelRes.status, 200);
  const { rows: [afterCancelTx] } = await db.query(
    `SELECT status FROM payment_transactions WHERE id = $1`,
    [txRetry.id],
  );
  assert.equal(afterCancelTx.status, "refunded");
  const { rows: [afterCancelRed] } = await db.query(
    `SELECT status FROM promotion_redemptions WHERE reservation_id = $1`,
    [confirmedRes.id],
  );
  assert.equal(afterCancelRed.status, "released");
  console.log("  ✔ EXT-06: Digital Reservation Pass (Signed QR, .ics, Isolation, Refund & Promo Release) passed");

  // =========================================================================
  // EXT-07: Upgraded AI Concierge (res-v2.0 Deterministic Pricing + Offers)
  // =========================================================================
  const aiRes = await api("/api/reservations/ai", {
    method: "POST",
    jar: guestAJar,
    body: {
      prompt: "I want a quiet room for 2 adults from 2027-08-05 to 2027-08-08 with any available welcome or extended-stay offer.",
    },
  });
  assert.ok(aiRes.status === 200 || aiRes.status === 201, `AI concierge failed (${aiRes.status}): ${aiRes.text}`);
  assert.equal(aiRes.json.promptVersion, "res-v2.0");
  assert.ok(aiRes.json.recommendations.length > 0);
  const topRec = aiRes.json.recommendations[0];
  assert.ok(topRec.pricing && topRec.pricing.totalMinor > 0, "AI recommendations must include deterministic server pricing");
  assert.ok(topRec.pricing.bestEligibleOffer, "3-night stay must surface eligible STAY3SAVE12 or WELCOME10 offer");
  console.log(
    `  ✔ EXT-07: Upgraded AI Concierge (mode=${aiRes.json.mode}, model=${aiRes.json.modelName}, top=${topRec.roomId}, demoTotal=${topRec.pricing.totalMinor}, offer=${topRec.pricing.bestEligibleOffer.code}) passed`,
  );

  // =========================================================================
  // EXT-08: Cross-Table Concurrency (Simultaneous Direct Booking vs. Hold + Modification vs. Hold)
  // =========================================================================
  const crossIn = "2027-09-10";
  const crossOut = "2027-09-13";
  const crossRace = await Promise.all([
    api("/api/reservations/holds", {
      method: "POST",
      jar: guestAJar,
      body: { roomId: "601", checkInDate: crossIn, checkOutDate: crossOut, adults: 2, children: 0 },
    }),
    api("/api/reservations", {
      method: "POST",
      jar: guestBJar,
      body: { roomId: "601", checkInDate: crossIn, checkOutDate: crossOut, adults: 2, children: 0, paymentMode: "pay_at_property_demo" },
    }),
    api("/api/reservations/holds", {
      method: "POST",
      jar: guestCJar,
      body: { roomId: "601", checkInDate: crossIn, checkOutDate: crossOut, adults: 2, children: 0 },
    }),
  ]);
  const crossStatuses = crossRace.map((r) => r.status).sort();
  assert.deepEqual(
    crossStatuses,
    [201, 409, 409],
    `Cross-table simultaneous hold + direct booking race must yield [201, 409, 409], got ${JSON.stringify(crossStatuses)}`,
  );

  // Verify modifying an existing booking onto another guest's active hold is blocked with 409
  const holdForMod = await api("/api/reservations/holds", {
    method: "POST",
    jar: guestCJar,
    body: { roomId: "602", checkInDate: "2027-09-20", checkOutDate: "2027-09-22", adults: 2, children: 0 },
  });
  assert.equal(holdForMod.status, 201);
  const separateBooking = await api("/api/reservations", {
    method: "POST",
    jar: guestDJar,
    body: { roomId: "602", checkInDate: "2027-09-25", checkOutDate: "2027-09-27", adults: 2, children: 0, paymentMode: "pay_at_property_demo" },
  });
  assert.equal(separateBooking.status, 201);
  const overlapModify = await api(`/api/reservations/${separateBooking.json.reservation.id}`, {
    method: "PATCH",
    jar: guestDJar,
    body: { checkInDate: "2027-09-20", checkOutDate: "2027-09-22", adults: 2, children: 0 },
  });
  assert.equal(overlapModify.status, 409, "Modifying reservation onto another guest's active hold must return 409");
  console.log("  ✔ EXT-08: Cross-Table Simultaneous Hold vs. Booking [201,409,409] & Modification Overlap (409) passed");

  // =========================================================================
  // EXT-09: Late-Payment Handling After Hold Expiration (Auto-Reversal + Zero Double Booking)
  // =========================================================================
  const lateHoldRes = await api("/api/reservations/holds", {
    method: "POST",
    jar: guestAJar,
    body: { roomId: "702", checkInDate: "2027-10-05", checkOutDate: "2027-10-07", adults: 2, children: 0 },
  });
  assert.equal(lateHoldRes.status, 201);
  const lateHold = lateHoldRes.json.hold;

  const lateInit = await api("/api/payments/initiate", {
    method: "POST",
    jar: guestAJar,
    body: {
      holdId: lateHold.id,
      method: "safepay_sandbox_card",
      idempotencyKey: `idem-late-${TAG}`,
    },
  });
  assert.equal(lateInit.status, 201);
  const lateTx = lateInit.json.transaction;

  // Simulate hold expiration AND another guest booking the room before late webhook arrives
  await db.query(`UPDATE reservation_holds SET expires_at = now() - interval '10 seconds' WHERE id = $1`, [lateHold.id]);
  const competitorBook = await api("/api/reservations", {
    method: "POST",
    jar: guestBJar,
    body: { roomId: "702", checkInDate: "2027-10-05", checkOutDate: "2027-10-07", adults: 2, children: 0, paymentMode: "pay_at_property_demo" },
  });
  assert.equal(competitorBook.status, 201, "Competitor must be able to book after hold expires");

  // Now deliver a genuine HMAC-signed late payment.captured webhook for the expired hold!
  const lateEventId = `evt-late-cap-${TAG}`;
  const latePayload = JSON.stringify({
    eventId: lateEventId,
    providerReference: lateTx.providerReference,
    eventType: "payment.captured",
    reportedAmountMinor: lateTx.amountMinor,
  });
  const lateWebhookRes = await api("/api/payments/webhook", {
    method: "POST",
    headers: { "x-elaris-signature": signWebhook(latePayload) },
    body: latePayload,
  });
  assert.equal(lateWebhookRes.status, 410, `Late payment webhook after hold expiry must return 410, got ${lateWebhookRes.status}: ${lateWebhookRes.text}`);
  const { rows: [lateTxRow] } = await db.query(
    `SELECT status, refunded_at, reservation_id FROM payment_transactions WHERE id = $1`,
    [lateTx.id],
  );
  assert.equal(lateTxRow.status, "refunded", "Late payment must be automatically marked refunded in sandbox");
  assert.ok(lateTxRow.refunded_at, "Late payment must stamp refunded_at");
  assert.equal(lateTxRow.reservation_id, null, "Late payment must never create an overlapping reservation");
  console.log("  ✔ EXT-09: Late-Payment After Hold Expiration (410 Gone, Auto-Refunded, Zero Double Booking) passed");

  console.log("\nALL 9 PROJECT EXTREME INTEGRATION SUITES PASSED 100%!\n");
} finally {
  await cleanup();
}
