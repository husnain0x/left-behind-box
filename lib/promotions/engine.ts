import "server-only";

import { database } from "@/lib/database";
import { percentOfMinor } from "@/lib/pricing/money";
import { nightsBetween } from "@/lib/reservation-validators";

export interface PromotionRecord {
  id: string;
  code: string;
  name: string;
  tagline: string;
  description: string;
  campaignType:
    | "welcome"
    | "card_payment"
    | "early_booking"
    | "book_today"
    | "extended_stay"
    | "weekend_escape"
    | "returning_guest"
    | "seasonal";
  discountType: "percentage" | "fixed_minor";
  discountValue: number;
  maxDiscountMinor: number | null;
  currency: string;
  stackable: boolean;
  validFrom: string;
  validUntil: string | null;
  maxTotalUses: number | null;
  maxUsesPerGuest: number;
  totalUsed: number;
  isActive: boolean;
  isFeatured: boolean;
  isDemonstration: boolean;
  badgeLabel: string;
  termsSummary: string;
  displayOrder: number;
  rules: {
    minNights: number;
    minAdvanceDays: number;
    firstBookingOnly: boolean;
    returningGuestOnly: boolean;
    sameDayBookingOnly: boolean;
    weekendRequired: boolean;
    eligibleRoomTypeIds: string[];
    eligiblePaymentMethods: string[];
  };
}

export interface EvaluatedPromotion {
  promotion: PromotionRecord;
  eligible: boolean;
  discountMinor: number;
  reason: string;
}

interface PromoRow {
  id: string;
  code: string;
  name: string;
  tagline: string;
  description: string;
  campaign_type: PromotionRecord["campaignType"];
  discount_type: PromotionRecord["discountType"];
  discount_value: string | number;
  max_discount_minor: string | number | null;
  currency: string;
  stackable: boolean;
  valid_from: Date;
  valid_until: Date | null;
  max_total_uses: number | null;
  max_uses_per_guest: number;
  total_used: number;
  is_active: boolean;
  is_featured: boolean;
  is_demonstration: boolean;
  badge_label: string;
  terms_summary: string;
  display_order: number;
  min_nights: number | null;
  min_advance_days: number | null;
  first_booking_only: boolean | null;
  returning_guest_only: boolean | null;
  same_day_booking_only: boolean | null;
  weekend_required: boolean | null;
  eligible_room_type_ids_json: string[] | null;
  eligible_payment_methods_json: string[] | null;
}

function mapPromoRow(row: PromoRow): PromotionRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    campaignType: row.campaign_type,
    discountType: row.discount_type,
    discountValue: Number(row.discount_value),
    maxDiscountMinor: row.max_discount_minor !== null ? Number(row.max_discount_minor) : null,
    currency: row.currency,
    stackable: row.stackable,
    validFrom: row.valid_from.toISOString(),
    validUntil: row.valid_until?.toISOString() ?? null,
    maxTotalUses: row.max_total_uses,
    maxUsesPerGuest: row.max_uses_per_guest,
    totalUsed: Number(row.total_used ?? 0),
    isActive: row.is_active,
    isFeatured: row.is_featured,
    isDemonstration: row.is_demonstration,
    badgeLabel: row.badge_label,
    termsSummary: row.terms_summary,
    displayOrder: row.display_order,
    rules: {
      minNights: row.min_nights ?? 1,
      minAdvanceDays: row.min_advance_days ?? 0,
      firstBookingOnly: Boolean(row.first_booking_only),
      returningGuestOnly: Boolean(row.returning_guest_only),
      sameDayBookingOnly: Boolean(row.same_day_booking_only),
      weekendRequired: Boolean(row.weekend_required),
      eligibleRoomTypeIds: Array.isArray(row.eligible_room_type_ids_json) ? row.eligible_room_type_ids_json : [],
      eligiblePaymentMethods: Array.isArray(row.eligible_payment_methods_json) ? row.eligible_payment_methods_json : [],
    },
  };
}

export async function listActivePromotions(): Promise<PromotionRecord[]> {
  const { rows } = await database().query<PromoRow>(`
    SELECT p.*,
           pr.min_nights, pr.min_advance_days, pr.first_booking_only, pr.returning_guest_only,
           pr.same_day_booking_only, pr.weekend_required,
           pr.eligible_room_type_ids_json, pr.eligible_payment_methods_json,
           COALESCE(red.used_cnt, 0)::int AS total_used
    FROM promotions p
    LEFT JOIN promotion_rules pr ON pr.promotion_id = p.id
    LEFT JOIN (
      SELECT promotion_id, count(*)::int AS used_cnt
      FROM promotion_redemptions
      WHERE status = 'applied'
      GROUP BY promotion_id
    ) red ON red.promotion_id = p.id
    WHERE p.is_active = true
      AND (p.valid_until IS NULL OR p.valid_until >= now())
    ORDER BY p.is_featured DESC, p.display_order ASC, p.name ASC
  `);
  return rows.map(mapPromoRow);
}

export async function getPromotionByCodeOrId(codeOrId: string): Promise<PromotionRecord | null> {
  const clean = codeOrId.trim();
  if (!clean) return null;
  const { rows } = await database().query<PromoRow>(
    `SELECT p.*,
            pr.min_nights, pr.min_advance_days, pr.first_booking_only, pr.returning_guest_only,
            pr.same_day_booking_only, pr.weekend_required,
            pr.eligible_room_type_ids_json, pr.eligible_payment_methods_json,
            COALESCE(red.used_cnt, 0)::int AS total_used
     FROM promotions p
     LEFT JOIN promotion_rules pr ON pr.promotion_id = p.id
     LEFT JOIN (
       SELECT promotion_id, count(*)::int AS used_cnt
       FROM promotion_redemptions
       WHERE status = 'applied'
       GROUP BY promotion_id
     ) red ON red.promotion_id = p.id
     WHERE p.id = $1 OR upper(p.code) = upper($1)
     LIMIT 1`,
    [clean],
  );
  return rows[0] ? mapPromoRow(rows[0]) : null;
}

export interface GuestPromoContext {
  priorNonCancelledBookings: number;
  redemptionsByPromoId: Map<string, number>;
}

export async function loadGuestPromoContext(guestUserId: string | null | undefined): Promise<GuestPromoContext> {
  if (!guestUserId) {
    return { priorNonCancelledBookings: 0, redemptionsByPromoId: new Map() };
  }
  const db = database();
  const [bookingRes, redRes] = await Promise.all([
    db.query<{ cnt: number }>(
      `SELECT count(*)::int AS cnt
       FROM reservations
       WHERE guest_user_id = $1 AND status IN ('confirmed', 'checked_in', 'checked_out')`,
      [guestUserId],
    ),
    db.query<{ promotion_id: string; cnt: number }>(
      `SELECT promotion_id, count(*)::int AS cnt
       FROM promotion_redemptions
       WHERE guest_user_id = $1 AND status = 'applied'
       GROUP BY promotion_id`,
      [guestUserId],
    ),
  ]);
  const map = new Map<string, number>();
  for (const r of redRes.rows) map.set(r.promotion_id, Number(r.cnt));
  return {
    priorNonCancelledBookings: Number(bookingRes.rows[0]?.cnt ?? 0),
    redemptionsByPromoId: map,
  };
}

export function computePromotionEligibility(params: {
  promotion: PromotionRecord;
  guestContext: GuestPromoContext;
  guestSignedIn: boolean;
  roomTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  todayIso: string;
  nights: number;
  weekendNights: number;
  roomSubtotalMinor: number;
  paymentMethod?: string | null;
  now?: Date;
}): EvaluatedPromotion {
  const { promotion: p, guestContext } = params;
  const now = params.now ?? new Date();

  if (!p.isActive) {
    return { promotion: p, eligible: false, discountMinor: 0, reason: "This offer is no longer active." };
  }
  if (new Date(p.validFrom) > now) {
    return { promotion: p, eligible: false, discountMinor: 0, reason: "This offer is not yet active." };
  }
  if (p.validUntil && new Date(p.validUntil) < now) {
    return { promotion: p, eligible: false, discountMinor: 0, reason: "This offer has expired." };
  }
  if (p.maxTotalUses !== null && p.totalUsed >= p.maxTotalUses) {
    return { promotion: p, eligible: false, discountMinor: 0, reason: "This offer has reached its maximum allocation." };
  }

  const guestUses = guestContext.redemptionsByPromoId.get(p.id) ?? 0;
  if (params.guestSignedIn && guestUses >= p.maxUsesPerGuest) {
    return {
      promotion: p,
      eligible: false,
      discountMinor: 0,
      reason: `You have already used ${p.code} the maximum allowed ${p.maxUsesPerGuest} time(s).`,
    };
  }

  if (p.rules.firstBookingOnly) {
    if (params.guestSignedIn && guestContext.priorNonCancelledBookings > 0) {
      return {
        promotion: p,
        eligible: false,
        discountMinor: 0,
        reason: "Valid exclusively for a guest's first eligible reservation.",
      };
    }
  }

  if (p.rules.returningGuestOnly) {
    if (!params.guestSignedIn || guestContext.priorNonCancelledBookings < 1) {
      return {
        promotion: p,
        eligible: false,
        discountMinor: 0,
        reason: "Available exclusively to returning Élaris guests with a prior stay or booking.",
      };
    }
  }

  if (params.nights < p.rules.minNights) {
    return {
      promotion: p,
      eligible: false,
      discountMinor: 0,
      reason: `Requires a minimum stay of ${p.rules.minNights} consecutive nights.`,
    };
  }

  const advanceDays = Math.max(0, nightsBetween(params.todayIso, params.checkInDate));
  if (p.rules.sameDayBookingOnly && advanceDays !== 0) {
    return {
      promotion: p,
      eligible: false,
      discountMinor: 0,
      reason: "Valid only for same-day check-in bookings.",
    };
  }
  if (p.rules.minAdvanceDays > 0 && advanceDays < p.rules.minAdvanceDays) {
    return {
      promotion: p,
      eligible: false,
      discountMinor: 0,
      reason: `Requires booking at least ${p.rules.minAdvanceDays} days in advance (currently ${advanceDays} day${advanceDays === 1 ? "" : "s"}).`,
    };
  }

  if (p.rules.weekendRequired && params.weekendNights < 1) {
    return {
      promotion: p,
      eligible: false,
      discountMinor: 0,
      reason: "Stay must include at least one configured weekend night (Friday or Saturday).",
    };
  }

  if (p.rules.eligibleRoomTypeIds.length > 0 && !p.rules.eligibleRoomTypeIds.includes(params.roomTypeId)) {
    return {
      promotion: p,
      eligible: false,
      discountMinor: 0,
      reason: "Valid only on selected Executive, Family, or Presidential Suite categories.",
    };
  }

  if (p.rules.eligiblePaymentMethods.length > 0) {
    if (!params.paymentMethod || !p.rules.eligiblePaymentMethods.includes(params.paymentMethod)) {
      return {
        promotion: p,
        eligible: false,
        discountMinor: 0,
        reason: "Select Verified Sandbox Card Checkout in Step 5 to unlock this payment privilege.",
      };
    }
  }

  // Exact integer minor-unit discount calculation with strict cap protection
  let discountMinor =
    p.discountType === "percentage"
      ? percentOfMinor(params.roomSubtotalMinor, p.discountValue)
      : Math.round(p.discountValue);

  if (p.maxDiscountMinor !== null) {
    discountMinor = Math.min(discountMinor, p.maxDiscountMinor);
  }
  // Never exceed 50% of room subtotal or the room subtotal itself
  const hardMax = percentOfMinor(params.roomSubtotalMinor, 50);
  discountMinor = Math.max(0, Math.min(discountMinor, params.roomSubtotalMinor, hardMax));

  return {
    promotion: p,
    eligible: true,
    discountMinor,
    reason: `Eligible — ${p.badgeLabel} applied.`,
  };
}
