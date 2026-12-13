import "server-only";

import { database } from "@/lib/database";
import { applyBpsMinor } from "@/lib/pricing/money";
import {
  computePromotionEligibility,
  getPromotionByCodeOrId,
  listActivePromotions,
  loadGuestPromoContext,
  type EvaluatedPromotion,
} from "@/lib/promotions/engine";
import { nightsBetween } from "@/lib/reservation-validators";
import { addDaysIso, expireStalePendingReservations, getHotelTodayIso } from "@/lib/reservations/engine";

export interface HotelPricingConfig {
  currency: string;
  weekendDays: number[]; // 0 = Sun .. 6 = Sat; default [5, 6] (Fri & Sat)
  taxBps: number;
  serviceChargeBps: number;
  holdDurationMinutes: number;
  isDemonstrationPricing: boolean;
  pricingDisclaimer: string;
}

export interface RoomTypeRateSummary {
  roomTypeId: string;
  currency: string;
  weekdayNightlyMinor: number;
  weekendNightlyMinor: number;
  isDemonstration: boolean;
}

export interface NightlyRateLine {
  date: string;
  dayOfWeek: number;
  isWeekend: boolean;
  baseNightlyMinor: number;
  nightlyMinor: number;
  rateLabel: string;
  seasonalName: string | null;
  isSpecialEvent: boolean;
}

export interface StayPriceQuote {
  roomTypeId: string;
  currency: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  weekdayNights: number;
  weekendNights: number;
  nightlyBreakdown: NightlyRateLine[];
  roomSubtotalMinor: number;
  discountMinor: number;
  appliedPromotion: {
    id: string;
    code: string;
    name: string;
    badgeLabel: string;
    discountMinor: number;
  } | null;
  promotionError: string | null;
  taxableSubtotalMinor: number;
  taxBps: number;
  taxMinor: number;
  serviceChargeBps: number;
  serviceChargeMinor: number;
  totalMinor: number;
  isDemonstrationRate: boolean;
  pricingDisclaimer: string;
}

export interface CalendarDayInfo {
  date: string;
  dayOfWeek: number;
  isWeekend: boolean;
  availableCount: number;
  isAvailable: boolean;
  lowestNightlyMinor: number | null;
  currency: string;
  hasSpecialRate: boolean;
  specialLabel: string | null;
  hasEligibleOffer: boolean;
}

const FALLBACK_CONFIG: HotelPricingConfig = {
  currency: "PKR",
  weekendDays: [5, 6],
  taxBps: 1600,
  serviceChargeBps: 500,
  holdDurationMinutes: 15,
  isDemonstrationPricing: true,
  pricingDisclaimer:
    "Demonstration rates shown in PKR for academic and platform evaluation. No real monetary charges are processed.",
};

export async function getPricingConfig(): Promise<HotelPricingConfig> {
  try {
    const { rows } = await database().query<{
      currency: string;
      weekend_days_json: number[];
      tax_bps: number;
      service_charge_bps: number;
      hold_duration_minutes: number;
      is_demonstration_pricing: boolean;
      pricing_disclaimer: string;
    }>(`SELECT currency, weekend_days_json, tax_bps, service_charge_bps, hold_duration_minutes, is_demonstration_pricing, pricing_disclaimer FROM hotel_pricing_config WHERE id = 'default' LIMIT 1`);
    const row = rows[0];
    if (!row) return FALLBACK_CONFIG;
    return {
      currency: row.currency,
      weekendDays: Array.isArray(row.weekend_days_json) ? row.weekend_days_json.map(Number) : [5, 6],
      taxBps: row.tax_bps,
      serviceChargeBps: row.service_charge_bps,
      holdDurationMinutes: row.hold_duration_minutes,
      isDemonstrationPricing: row.is_demonstration_pricing,
      pricingDisclaimer: row.pricing_disclaimer,
    };
  } catch {
    return FALLBACK_CONFIG;
  }
}

export async function listRoomTypeBaseRates(): Promise<Map<string, RoomTypeRateSummary>> {
  const map = new Map<string, RoomTypeRateSummary>();
  const { rows } = await database().query<{
    room_type_id: string;
    currency: string;
    weekday_nightly_minor: string | number;
    weekend_nightly_minor: string | number;
    is_demonstration: boolean;
  }>(`
    SELECT rr.room_type_id, rr.currency, rr.weekday_nightly_minor, rr.weekend_nightly_minor, rr.is_demonstration
    FROM room_rates rr
    JOIN rate_plans rp ON rp.id = rr.rate_plan_id
    WHERE rr.is_active = true AND rp.is_default = true
  `);
  for (const r of rows) {
    map.set(r.room_type_id, {
      roomTypeId: r.room_type_id,
      currency: r.currency,
      weekdayNightlyMinor: Number(r.weekday_nightly_minor),
      weekendNightlyMinor: Number(r.weekend_nightly_minor),
      isDemonstration: r.is_demonstration,
    });
  }
  return map;
}

function utcDayOfWeek(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

export async function quoteStayPrice(params: {
  roomTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  guestUserId?: string | null;
  promotionCodeOrId?: string | null;
  paymentMethod?: string | null;
  todayIso?: string;
}): Promise<StayPriceQuote> {
  const nights = nightsBetween(params.checkInDate, params.checkOutDate);
  if (nights < 1 || nights > 60) {
    throw new Error("Stay duration must be between 1 and 60 nights.");
  }

  const db = database();
  const [config, rateRes, seasonalRes, calendarRes, todayIso] = await Promise.all([
    getPricingConfig(),
    db.query<{
      currency: string;
      weekday_nightly_minor: string | number;
      weekend_nightly_minor: string | number;
      is_demonstration: boolean;
    }>(
      `SELECT rr.currency, rr.weekday_nightly_minor, rr.weekend_nightly_minor, rr.is_demonstration
       FROM room_rates rr
       JOIN rate_plans rp ON rp.id = rr.rate_plan_id
       WHERE rr.room_type_id = $1 AND rr.is_active = true AND rp.is_default = true
       LIMIT 1`,
      [params.roomTypeId],
    ),
    db.query<{
      name: string;
      start_date: string;
      end_date: string;
      multiplier_bps: number;
      room_type_id: string | null;
    }>(
      `SELECT name, to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date,
              multiplier_bps, room_type_id
       FROM seasonal_rates
       WHERE is_active = true
         AND (room_type_id IS NULL OR room_type_id = $1)
         AND daterange(start_date, end_date + 1, '[)') && daterange($2::date, $3::date, '[)')
       ORDER BY room_type_id NULLS LAST, multiplier_bps DESC`,
      [params.roomTypeId, params.checkInDate, params.checkOutDate],
    ),
    db.query<{
      rate_date: string;
      nightly_minor: string | number;
      label: string | null;
      is_special_event: boolean;
    }>(
      `SELECT to_char(rate_date, 'YYYY-MM-DD') AS rate_date, nightly_minor, label, is_special_event
       FROM rate_calendar
       WHERE room_type_id = $1 AND rate_date >= $2::date AND rate_date < $3::date`,
      [params.roomTypeId, params.checkInDate, params.checkOutDate],
    ),
    params.todayIso ? Promise.resolve(params.todayIso) : getHotelTodayIso(),
  ]);

  const rateRow = rateRes.rows[0];
  if (!rateRow) {
    throw new Error(`No active rate configured for suite category ${params.roomTypeId}.`);
  }

  const weekdayMinor = Number(rateRow.weekday_nightly_minor);
  const weekendMinor = Number(rateRow.weekend_nightly_minor);
  const currency = rateRow.currency || config.currency;
  const calendarByDate = new Map(calendarRes.rows.map((c) => [c.rate_date, c]));
  const weekendSet = new Set(config.weekendDays);

  const nightlyBreakdown: NightlyRateLine[] = [];
  let roomSubtotalMinor = 0;
  let weekdayNights = 0;
  let weekendNights = 0;

  for (let i = 0; i < nights; i++) {
    const date = addDaysIso(params.checkInDate, i);
    const dow = utcDayOfWeek(date);
    const isWeekend = weekendSet.has(dow);
    if (isWeekend) weekendNights += 1;
    else weekdayNights += 1;

    const special = calendarByDate.get(date);
    if (special) {
      const specialMinor = Number(special.nightly_minor);
      roomSubtotalMinor += specialMinor;
      nightlyBreakdown.push({
        date,
        dayOfWeek: dow,
        isWeekend,
        baseNightlyMinor: isWeekend ? weekendMinor : weekdayMinor,
        nightlyMinor: specialMinor,
        rateLabel: special.label ?? "Special Event Rate",
        seasonalName: special.label ?? null,
        isSpecialEvent: special.is_special_event,
      });
      continue;
    }

    const baseNightlyMinor = isWeekend ? weekendMinor : weekdayMinor;
    const season = seasonalRes.rows.find((s) => date >= s.start_date && date <= s.end_date);
    const nightlyMinor = season ? applyBpsMinor(baseNightlyMinor, season.multiplier_bps) : baseNightlyMinor;
    roomSubtotalMinor += nightlyMinor;

    nightlyBreakdown.push({
      date,
      dayOfWeek: dow,
      isWeekend,
      baseNightlyMinor,
      nightlyMinor,
      rateLabel: season
        ? `${isWeekend ? "Weekend" : "Weekday"} · ${season.name}`
        : isWeekend
          ? "Weekend Rate"
          : "Standard Weekday Rate",
      seasonalName: season?.name ?? null,
      isSpecialEvent: false,
    });
  }

  // Evaluate requested promotion strictly server-side
  let discountMinor = 0;
  let appliedPromotion: StayPriceQuote["appliedPromotion"] = null;
  let promotionError: string | null = null;

  if (params.promotionCodeOrId?.trim()) {
    const promo = await getPromotionByCodeOrId(params.promotionCodeOrId);
    if (!promo) {
      promotionError = `Offer code "${params.promotionCodeOrId.trim().toUpperCase()}" was not found.`;
    } else {
      const guestCtx = await loadGuestPromoContext(params.guestUserId);
      const evaluation = computePromotionEligibility({
        promotion: promo,
        guestContext: guestCtx,
        guestSignedIn: Boolean(params.guestUserId),
        roomTypeId: params.roomTypeId,
        checkInDate: params.checkInDate,
        checkOutDate: params.checkOutDate,
        todayIso,
        nights,
        weekendNights,
        roomSubtotalMinor,
        paymentMethod: params.paymentMethod,
      });
      if (evaluation.eligible && evaluation.discountMinor > 0) {
        discountMinor = evaluation.discountMinor;
        appliedPromotion = {
          id: promo.id,
          code: promo.code,
          name: promo.name,
          badgeLabel: promo.badgeLabel,
          discountMinor,
        };
      } else {
        promotionError = evaluation.reason;
      }
    }
  }

  const taxableSubtotalMinor = Math.max(0, roomSubtotalMinor - discountMinor);
  const serviceChargeMinor = applyBpsMinor(taxableSubtotalMinor, config.serviceChargeBps);
  const taxMinor = applyBpsMinor(taxableSubtotalMinor, config.taxBps);
  const totalMinor = taxableSubtotalMinor + serviceChargeMinor + taxMinor;

  return {
    roomTypeId: params.roomTypeId,
    currency,
    checkInDate: params.checkInDate,
    checkOutDate: params.checkOutDate,
    nights,
    weekdayNights,
    weekendNights,
    nightlyBreakdown,
    roomSubtotalMinor,
    discountMinor,
    appliedPromotion,
    promotionError,
    taxableSubtotalMinor,
    taxBps: config.taxBps,
    taxMinor,
    serviceChargeBps: config.serviceChargeBps,
    serviceChargeMinor,
    totalMinor,
    isDemonstrationRate: config.isDemonstrationPricing || rateRow.is_demonstration,
    pricingDisclaimer: config.pricingDisclaimer,
  };
}

export async function listEvaluatedPromotionsForStay(params: {
  roomTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  guestUserId?: string | null;
  paymentMethod?: string | null;
  todayIso?: string;
}): Promise<{ quote: StayPriceQuote; promotions: EvaluatedPromotion[] }> {
  const todayIso = params.todayIso ?? (await getHotelTodayIso());
  const [quote, allPromos, guestCtx] = await Promise.all([
    quoteStayPrice({
      roomTypeId: params.roomTypeId,
      checkInDate: params.checkInDate,
      checkOutDate: params.checkOutDate,
      guestUserId: params.guestUserId,
      paymentMethod: params.paymentMethod,
      todayIso,
    }),
    listActivePromotions(),
    loadGuestPromoContext(params.guestUserId),
  ]);

  const evaluated = allPromos.map((promotion) =>
    computePromotionEligibility({
      promotion,
      guestContext: guestCtx,
      guestSignedIn: Boolean(params.guestUserId),
      roomTypeId: params.roomTypeId,
      checkInDate: params.checkInDate,
      checkOutDate: params.checkOutDate,
      todayIso,
      nights: quote.nights,
      weekendNights: quote.weekendNights,
      roomSubtotalMinor: quote.roomSubtotalMinor,
      paymentMethod: params.paymentMethod,
    }),
  );

  evaluated.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    return b.discountMinor - a.discountMinor;
  });

  return { quote, promotions: evaluated };
}

export async function getCalendarDayAvailabilityAndRates(params: {
  startDate: string;
  days: number;
  adults: number;
  children?: number;
  roomTypeId?: string | null;
}): Promise<{
  currency: string;
  weekendDays: number[];
  isDemonstrationPricing: boolean;
  days: CalendarDayInfo[];
  bookedWeekendRanges: Array<{ friday: string; sunday: string }>;
}> {
  await expireStalePendingReservations();
  const db = database();
  await db
    .query(`UPDATE reservation_holds SET status = 'expired', updated_at = now() WHERE status = 'active' AND expires_at <= now()`)
    .catch(() => {});

  const safeDays = Math.max(7, Math.min(90, params.days));
  const endDate = addDaysIso(params.startDate, safeDays);
  const children = params.children ?? 0;
  const totalGuests = params.adults + children;

  const [config, roomsRes, resRes, holdsRes, blocksRes, ratesRes, seasonalRes, calRes] = await Promise.all([
    getPricingConfig(),
    db.query<{ id: string; room_type_id: string }>(
      `SELECT r.id, r.room_type_id
       FROM rooms r
       JOIN room_types rt ON rt.id = r.room_type_id
       WHERE r.operational_status = 'available'
         AND r.is_reservable = true
         AND rt.max_occupancy >= $1
         AND rt.max_adults >= $2
         AND rt.max_children >= $3
         AND ($4::text IS NULL OR rt.id = $4 OR rt.slug = $4)`,
      [totalGuests, params.adults, children, params.roomTypeId?.trim() || null],
    ),
    db.query<{ room_id: string; check_in: string; check_out: string }>(
      `SELECT room_id, to_char(check_in_date, 'YYYY-MM-DD') AS check_in, to_char(check_out_date, 'YYYY-MM-DD') AS check_out
       FROM reservations
       WHERE status IN ('pending', 'confirmed', 'checked_in')
         AND daterange(check_in_date, check_out_date, '[)') && daterange($1::date, $2::date, '[)')`,
      [params.startDate, endDate],
    ),
    db.query<{ room_id: string; check_in: string; check_out: string }>(
      `SELECT room_id, to_char(check_in_date, 'YYYY-MM-DD') AS check_in, to_char(check_out_date, 'YYYY-MM-DD') AS check_out
       FROM reservation_holds
       WHERE status = 'active' AND expires_at > now()
         AND daterange(check_in_date, check_out_date, '[)') && daterange($1::date, $2::date, '[)')`,
      [params.startDate, endDate],
    ),
    db.query<{ room_id: string; start_date: string; end_date: string }>(
      `SELECT room_id, to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date
       FROM room_blocks
       WHERE daterange(start_date, end_date, '[)') && daterange($1::date, $2::date, '[)')`,
      [params.startDate, endDate],
    ),
    listRoomTypeBaseRates(),
    db.query<{ name: string; start_date: string; end_date: string; multiplier_bps: number; room_type_id: string | null }>(
      `SELECT name, to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date,
              multiplier_bps, room_type_id
       FROM seasonal_rates
       WHERE is_active = true
         AND daterange(start_date, end_date + 1, '[)') && daterange($1::date, $2::date, '[)')`,
      [params.startDate, endDate],
    ),
    db.query<{ room_type_id: string; rate_date: string; nightly_minor: string | number; label: string | null }>(
      `SELECT room_type_id, to_char(rate_date, 'YYYY-MM-DD') AS rate_date, nightly_minor, label
       FROM rate_calendar
       WHERE rate_date >= $1::date AND rate_date < $2::date`,
      [params.startDate, endDate],
    ),
  ]);

  const weekendSet = new Set(config.weekendDays);
  const todayIso = await getHotelTodayIso();
  const specialMap = new Map<string, { nightlyMinor: number; label: string | null }>();
  for (const c of calRes.rows) {
    specialMap.set(`${c.room_type_id}:${c.rate_date}`, {
      nightlyMinor: Number(c.nightly_minor),
      label: c.label,
    });
  }

  const days: CalendarDayInfo[] = [];
  const bookedWeekendRanges: Array<{ friday: string; sunday: string }> = [];

  for (let i = 0; i < safeDays; i++) {
    const date = addDaysIso(params.startDate, i);
    const dow = utcDayOfWeek(date);
    const isWeekend = weekendSet.has(dow);

    const openRooms = roomsRes.rows.filter((rm) => {
      const hasRes = resRes.rows.some((r) => r.room_id === rm.id && date >= r.check_in && date < r.check_out);
      if (hasRes) return false;
      const hasHold = holdsRes.rows.some((h) => h.room_id === rm.id && date >= h.check_in && date < h.check_out);
      if (hasHold) return false;
      const hasBlock = blocksRes.rows.some((b) => b.room_id === rm.id && date >= b.start_date && date < b.end_date);
      return !hasBlock;
    });

    let lowestNightlyMinor: number | null = null;
    let specialLabel: string | null = null;
    let hasSpecialRate = false;

    const typesToPrice = new Set(openRooms.map((r) => r.room_type_id));
    for (const rtId of typesToPrice) {
      const base = ratesRes.get(rtId);
      if (!base) continue;
      const spec = specialMap.get(`${rtId}:${date}`);
      let nightly: number;
      if (spec) {
        nightly = spec.nightlyMinor;
        hasSpecialRate = true;
        if (!specialLabel) specialLabel = spec.label;
      } else {
        const raw = isWeekend ? base.weekendNightlyMinor : base.weekdayNightlyMinor;
        const season = seasonalRes.rows.find(
          (s) => (s.room_type_id === null || s.room_type_id === rtId) && date >= s.start_date && date <= s.end_date,
        );
        nightly = season ? applyBpsMinor(raw, season.multiplier_bps) : raw;
        if (season && !specialLabel) specialLabel = season.name;
      }
      if (lowestNightlyMinor === null || nightly < lowestNightlyMinor) {
        lowestNightlyMinor = nightly;
      }
    }

    const advanceDays = Math.max(0, nightsBetween(todayIso, date));
    const hasEligibleOffer = openRooms.length > 0 && (advanceDays >= 14 || (isWeekend && advanceDays >= 5));

    days.push({
      date,
      dayOfWeek: dow,
      isWeekend,
      availableCount: openRooms.length,
      isAvailable: openRooms.length > 0,
      lowestNightlyMinor,
      currency: config.currency,
      hasSpecialRate,
      specialLabel,
      hasEligibleOffer,
    });

    if (dow === 5 && openRooms.length === 0) {
      bookedWeekendRanges.push({ friday: date, sunday: addDaysIso(date, 2) });
    }
  }

  return {
    currency: config.currency,
    weekendDays: config.weekendDays,
    isDemonstrationPricing: config.isDemonstrationPricing,
    days,
    bookedWeekendRanges,
  };
}
