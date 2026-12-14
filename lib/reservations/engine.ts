import "server-only";

import { randomBytes } from "node:crypto";
import { database, hasDatabaseCode } from "@/lib/database";
import { sendElarisNotificationEmail } from "@/lib/elaris-email";
import { formatMoney } from "@/lib/pricing/money";
import { quoteStayPrice } from "@/lib/pricing/engine";
import { nightsBetween } from "@/lib/reservation-validators";
import { signReservationPassReference } from "@/lib/reservations/pass";
import { siteOrigin } from "@/lib/site-origin";

export interface RoomTypeRecord {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  description: string;
  bedConfiguration: string;
  maxAdults: number;
  maxChildren: number;
  maxOccupancy: number;
  sizeSqm: number;
  amenities: string[];
  accessibilityFeatures: string[];
  heroImage: string;
  displayOrder: number;
  rateNotice: string;
  currency: string;
  weekdayNightlyMinor: number | null;
  weekendNightlyMinor: number | null;
  totalRooms: number;
  reservableRooms: number;
  images: Array<{ imageUrl: string; altText: string; caption: string | null; sortOrder: number }>;
}

export interface AvailableRoomCandidate {
  roomId: string;
  roomLabel: string;
  roomTypeId: string;
  roomTypeSlug: string;
  roomTypeName: string;
  subtitle: string;
  description: string;
  bedConfiguration: string;
  maxAdults: number;
  maxChildren: number;
  maxOccupancy: number;
  sizeSqm: number;
  floor: number;
  wing: string;
  viewType: string;
  isQuietZone: boolean;
  isAccessible: boolean;
  amenities: string[];
  accessibilityFeatures: string[];
  heroImage: string;
  rateNotice: string;
  embedding: number[] | null;
  embeddingModel: string | null;
  embeddingTextHash: string | null;
}

export interface AlternativeAvailability {
  kind: "nearby_dates" | "other_room_type";
  label: string;
  checkInDate: string;
  checkOutDate: string;
  availableCount: number;
  sampleRoomTypeName: string;
  sampleRoomTypeSlug: string;
}

export interface ReservationRecord {
  id: string;
  bookingReference: string;
  guestUserId: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string | null;
  roomId: string;
  roomLabel: string;
  floor: number;
  wing: string;
  viewType: string;
  roomTypeId: string;
  roomTypeName: string;
  roomTypeSlug: string;
  bedConfiguration: string;
  heroImage: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  adults: number;
  children: number;
  specialRequests: string | null;
  status: "pending" | "confirmed" | "checked_in" | "checked_out" | "cancelled" | "expired" | "no_show";
  paymentMode: "pay_at_property_demo" | "sandbox_card" | "safepay_sandbox_card" | "safepay_sandbox_wallet" | "safepay_sandbox_raast";
  paymentStatus: string;
  currency?: string;
  totalMinor?: number | null;
  roomSubtotalMinor?: number | null;
  discountMinor?: number | null;
  taxMinor?: number | null;
  serviceChargeMinor?: number | null;
  appliedPromotionCode?: string | null;
  appliedPromotionName?: string | null;
  passSignature?: string | null;
  maskedPaymentLabel?: string | null;
  stayId: string | null;
  aiRunId: string | null;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
}

export interface OperationalRoomRecord {
  id: string;
  label: string;
  roomTypeId: string;
  roomTypeName: string;
  floor: number;
  wing: string;
  viewType: string;
  isQuietZone: boolean;
  isAccessible: boolean;
  operationalStatus: "available" | "maintenance" | "out_of_service";
  isReservable: boolean;
  housekeepingStatus: "inspected" | "clean" | "turnover" | "occupied";
  notes: string | null;
  activeReservationCount: number;
  activeBlockCount: number;
}

function generateBookingReference(checkInDate: string) {
  const datePart = checkInDate.replace(/-/g, "").slice(0, 8);
  const randPart = randomBytes(3).toString("hex").toUpperCase().slice(0, 5);
  return `ELR-${datePart}-${randPart}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function getHotelTodayIso(): Promise<string> {
  const { rows: [row] } = await database().query<{ today: string }>(
    "SELECT to_char((now() AT TIME ZONE hotel_time_zone())::date, 'YYYY-MM-DD') AS today",
  );
  return row?.today ?? new Date().toISOString().slice(0, 10);
}

export async function expireStalePendingReservations() {
  await database()
    .query(
      `UPDATE reservations
       SET status = 'expired', updated_at = now()
       WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= now()`,
    )
    .catch(() => {});
}

export async function createGuestNotification(params: {
  guestUserId: string;
  type: "reservation" | "checkin" | "checkout" | "lost_and_found" | "account";
  title: string;
  body: string;
  actionHref?: string | null;
}) {
  await database()
    .query(
      `INSERT INTO guest_notifications (guest_user_id, type, title, body, action_href)
       VALUES ($1, $2, $3, $4, $5)`,
      [params.guestUserId, params.type, params.title, params.body, params.actionHref ?? null],
    )
    .catch(() => {});
}

export async function listRoomTypesWithGallery(): Promise<RoomTypeRecord[]> {
  const db = database();
  const [typesRes, imagesRes] = await Promise.all([
    db.query<{
      id: string;
      slug: string;
      name: string;
      subtitle: string;
      description: string;
      bed_configuration: string;
      max_adults: number;
      max_children: number;
      max_occupancy: number;
      size_sqm: number;
      amenities_json: string[];
      accessibility_features_json: string[];
      hero_image: string;
      display_order: number;
      rate_notice: string;
      currency: string | null;
      weekday_nightly_minor: string | number | null;
      weekend_nightly_minor: string | number | null;
      total_rooms: number;
      reservable_rooms: number;
    }>(`
      SELECT rt.id, rt.slug, rt.name, rt.subtitle, rt.description, rt.bed_configuration,
             rt.max_adults, rt.max_children, rt.max_occupancy, rt.size_sqm,
             rt.amenities_json, rt.accessibility_features_json, rt.hero_image,
             rt.display_order, rt.rate_notice,
             rr.currency, rr.weekday_nightly_minor, rr.weekend_nightly_minor,
             count(r.id)::int AS total_rooms,
             count(r.id) FILTER (WHERE r.operational_status = 'available' AND r.is_reservable)::int AS reservable_rooms
      FROM room_types rt
      LEFT JOIN rooms r ON r.room_type_id = rt.id
      LEFT JOIN room_rates rr ON rr.room_type_id = rt.id AND rr.rate_plan_id = 'flexible-standard' AND rr.is_active = true
      GROUP BY rt.id, rr.currency, rr.weekday_nightly_minor, rr.weekend_nightly_minor
      ORDER BY rt.display_order ASC, rt.name ASC
    `),
    db.query<{
      room_type_id: string;
      image_url: string;
      alt_text: string;
      caption: string | null;
      sort_order: number;
    }>(`
      SELECT room_type_id, image_url, alt_text, caption, sort_order
      FROM room_images
      ORDER BY room_type_id, sort_order ASC
    `),
  ]);

  const byType = new Map<string, RoomTypeRecord["images"]>();
  for (const img of imagesRes.rows) {
    const arr = byType.get(img.room_type_id) ?? [];
    arr.push({
      imageUrl: img.image_url,
      altText: img.alt_text,
      caption: img.caption,
      sortOrder: img.sort_order,
    });
    byType.set(img.room_type_id, arr);
  }

  return typesRes.rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    subtitle: row.subtitle,
    description: row.description,
    bedConfiguration: row.bed_configuration,
    maxAdults: row.max_adults,
    maxChildren: row.max_children,
    maxOccupancy: row.max_occupancy,
    sizeSqm: row.size_sqm,
    amenities: Array.isArray(row.amenities_json) ? row.amenities_json : [],
    accessibilityFeatures: Array.isArray(row.accessibility_features_json) ? row.accessibility_features_json : [],
    heroImage: row.hero_image,
    displayOrder: row.display_order,
    rateNotice: row.rate_notice,
    currency: row.currency ?? "PKR",
    weekdayNightlyMinor: row.weekday_nightly_minor !== null ? Number(row.weekday_nightly_minor) : null,
    weekendNightlyMinor: row.weekend_nightly_minor !== null ? Number(row.weekend_nightly_minor) : null,
    totalRooms: row.total_rooms,
    reservableRooms: row.reservable_rooms,
    images: byType.get(row.id) ?? [{ imageUrl: row.hero_image, altText: row.name, caption: row.subtitle, sortOrder: 1 }],
  }));
}

export async function getRoomTypeBySlug(slug: string) {
  const all = await listRoomTypesWithGallery();
  const roomType = all.find((rt) => rt.slug === slug || rt.id === slug);
  if (!roomType) return null;

  const { rows: rooms } = await database().query<{
    id: string;
    label: string;
    floor: number;
    wing: string;
    view_type: string;
    is_quiet_zone: boolean;
    is_accessible: boolean;
    operational_status: string;
    is_reservable: boolean;
  }>(
    `SELECT id, label, floor, wing, view_type, is_quiet_zone, is_accessible, operational_status, is_reservable
     FROM rooms
     WHERE room_type_id = $1
     ORDER BY floor DESC, id ASC`,
    [roomType.id],
  );

  return {
    roomType,
    rooms: rooms.map((r) => ({
      id: r.id,
      label: r.label,
      floor: r.floor,
      wing: r.wing,
      viewType: r.view_type,
      isQuietZone: r.is_quiet_zone,
      isAccessible: r.is_accessible,
      operationalStatus: r.operational_status,
      isReservable: r.is_reservable,
    })),
  };
}

export async function searchAvailableRooms(params: {
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children?: number;
  roomTypeId?: string;
  quietPreferred?: boolean;
  accessibleRequired?: boolean;
  highFloorPreferred?: boolean;
  excludeHoldForGuestId?: string | null;
}): Promise<AvailableRoomCandidate[]> {
  await expireStalePendingReservations();
  await database()
    .query(`UPDATE reservation_holds SET status = 'expired', updated_at = now() WHERE status = 'active' AND expires_at <= now()`)
    .catch(() => {});
  const children = params.children ?? 0;
  const totalGuests = params.adults + children;

  const { rows } = await database().query<{
    room_id: string;
    room_label: string;
    room_type_id: string;
    room_type_slug: string;
    room_type_name: string;
    subtitle: string;
    description: string;
    bed_configuration: string;
    max_adults: number;
    max_children: number;
    max_occupancy: number;
    size_sqm: number;
    floor: number;
    wing: string;
    view_type: string;
    is_quiet_zone: boolean;
    is_accessible: boolean;
    amenities_json: string[];
    accessibility_features_json: string[];
    hero_image: string;
    rate_notice: string;
    embedding_json: number[] | null;
    embedding_model: string | null;
    embedding_text_hash: string | null;
  }>(
    `SELECT r.id AS room_id, r.label AS room_label, r.floor, r.wing, r.view_type,
            r.is_quiet_zone, r.is_accessible,
            rt.id AS room_type_id, rt.slug AS room_type_slug, rt.name AS room_type_name,
            rt.subtitle, rt.description, rt.bed_configuration,
            rt.max_adults, rt.max_children, rt.max_occupancy, rt.size_sqm,
            rt.amenities_json, rt.accessibility_features_json, rt.hero_image, rt.rate_notice,
            rt.embedding_json, rt.embedding_model, rt.embedding_text_hash
     FROM rooms r
     JOIN room_types rt ON rt.id = r.room_type_id
     WHERE r.operational_status = 'available'
       AND r.is_reservable = true
       AND rt.max_occupancy >= $3
       AND rt.max_adults >= $4
       AND rt.max_children >= $5
       AND ($6::text IS NULL OR rt.id = $6 OR rt.slug = $6)
       AND ($7::boolean IS NOT TRUE OR r.is_accessible = true)
       AND NOT EXISTS (
         SELECT 1 FROM reservations res
         WHERE res.room_id = r.id
           AND res.status IN ('pending', 'confirmed', 'checked_in')
           AND daterange(res.check_in_date, res.check_out_date, '[)') && daterange($1::date, $2::date, '[)')
       )
       AND NOT EXISTS (
         SELECT 1 FROM room_blocks blk
         WHERE blk.room_id = r.id
           AND daterange(blk.start_date, blk.end_date, '[)') && daterange($1::date, $2::date, '[)')
       )
       AND NOT EXISTS (
         SELECT 1 FROM reservation_holds hld
         WHERE hld.room_id = r.id
           AND hld.status = 'active'
           AND hld.expires_at > now()
           AND ($10::text IS NULL OR hld.guest_user_id <> $10)
           AND daterange(hld.check_in_date, hld.check_out_date, '[)') && daterange($1::date, $2::date, '[)')
       )
     ORDER BY
       CASE WHEN $8::boolean IS TRUE AND r.is_quiet_zone THEN 0 ELSE 1 END,
       CASE WHEN $9::boolean IS TRUE THEN -r.floor ELSE rt.display_order END,
       rt.display_order ASC,
       r.floor DESC,
       r.id ASC`,
    [
      params.checkInDate,
      params.checkOutDate,
      totalGuests,
      params.adults,
      children,
      params.roomTypeId?.trim() || null,
      Boolean(params.accessibleRequired),
      Boolean(params.quietPreferred),
      Boolean(params.highFloorPreferred),
      params.excludeHoldForGuestId ?? null,
    ],
  );

  return rows.map((r) => ({
    roomId: r.room_id,
    roomLabel: r.room_label,
    roomTypeId: r.room_type_id,
    roomTypeSlug: r.room_type_slug,
    roomTypeName: r.room_type_name,
    subtitle: r.subtitle,
    description: r.description,
    bedConfiguration: r.bed_configuration,
    maxAdults: r.max_adults,
    maxChildren: r.max_children,
    maxOccupancy: r.max_occupancy,
    sizeSqm: r.size_sqm,
    floor: r.floor,
    wing: r.wing,
    viewType: r.view_type,
    isQuietZone: r.is_quiet_zone,
    isAccessible: r.is_accessible,
    amenities: Array.isArray(r.amenities_json) ? r.amenities_json : [],
    accessibilityFeatures: Array.isArray(r.accessibility_features_json) ? r.accessibility_features_json : [],
    heroImage: r.hero_image,
    rateNotice: r.rate_notice,
    embedding: Array.isArray(r.embedding_json) ? r.embedding_json : null,
    embeddingModel: r.embedding_model,
    embeddingTextHash: r.embedding_text_hash,
  }));
}

export async function findAlternativeAvailability(params: {
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children?: number;
  roomTypeId?: string;
}): Promise<AlternativeAvailability[]> {
  const alternatives: AlternativeAvailability[] = [];

  // 1. If a specific room type was requested, check whether OTHER room types are available on exact dates.
  if (params.roomTypeId) {
    const anyType = await searchAvailableRooms({
      checkInDate: params.checkInDate,
      checkOutDate: params.checkOutDate,
      adults: params.adults,
      children: params.children,
    });
    if (anyType.length > 0) {
      alternatives.push({
        kind: "other_room_type",
        label: `${anyType[0].roomTypeName} available on your exact dates`,
        checkInDate: params.checkInDate,
        checkOutDate: params.checkOutDate,
        availableCount: anyType.length,
        sampleRoomTypeName: anyType[0].roomTypeName,
        sampleRoomTypeSlug: anyType[0].roomTypeSlug,
      });
    }
  }

  // 2. Check nearby date shifts (+1, +2, +3, +7 days) of the same length.
  const today = await getHotelTodayIso();
  for (const offset of [1, 2, 3, -1, 7]) {
    const altIn = addDaysIso(params.checkInDate, offset);
    if (altIn < today) continue;
    const altOut = addDaysIso(params.checkOutDate, offset);
    const available = await searchAvailableRooms({
      checkInDate: altIn,
      checkOutDate: altOut,
      adults: params.adults,
      children: params.children,
      roomTypeId: params.roomTypeId,
    });
    if (available.length > 0) {
      alternatives.push({
        kind: "nearby_dates",
        label: `Available ${altIn} to ${altOut} (${available.length} eligible ${available.length === 1 ? "room" : "rooms"})`,
        checkInDate: altIn,
        checkOutDate: altOut,
        availableCount: available.length,
        sampleRoomTypeName: available[0].roomTypeName,
        sampleRoomTypeSlug: available[0].roomTypeSlug,
      });
      if (alternatives.length >= 3) break;
    }
  }

  return alternatives;
}

export async function createReservationAtomic(params: {
  guest: { id: string; name: string; email: string };
  roomId: string;
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children: number;
  specialRequests?: string | null;
  aiRunId?: string | null;
  promotionCode?: string | null;
  holdId?: string | null;
  paymentMode?: ReservationRecord["paymentMode"];
}): Promise<{ reservation?: ReservationRecord; error?: string; status: number }> {
  await expireStalePendingReservations();
  await database()
    .query(`UPDATE reservation_holds SET status = 'expired', updated_at = now() WHERE status = 'active' AND expires_at <= now()`)
    .catch(() => {});
  const today = await getHotelTodayIso();
  if (params.checkInDate < today) {
    return { status: 400, error: "Check-in date cannot be in the past." };
  }
  const nights = nightsBetween(params.checkInDate, params.checkOutDate);
  if (nights < 1 || nights > 60) {
    return { status: 400, error: "Stay duration must be between 1 and 60 nights." };
  }

  const client = await database().connect();
  try {
    await client.query("BEGIN");

    // Lock the target room row to serialize concurrent attempts before the GiST exclusion check.
    const { rows: [room] } = await client.query<{
      id: string;
      label: string;
      room_type_id: string;
      room_type_name: string;
      room_type_slug: string;
      bed_configuration: string;
      hero_image: string;
      floor: number;
      wing: string;
      view_type: string;
      max_adults: number;
      max_children: number;
      max_occupancy: number;
      operational_status: string;
      is_reservable: boolean;
    }>(
      `SELECT r.id, r.label, r.room_type_id, r.floor, r.wing, r.view_type,
              r.operational_status, r.is_reservable,
              rt.name AS room_type_name, rt.slug AS room_type_slug, rt.bed_configuration,
              rt.hero_image, rt.max_adults, rt.max_children, rt.max_occupancy
       FROM rooms r
       JOIN room_types rt ON rt.id = r.room_type_id
       WHERE r.id = $1
       FOR UPDATE OF r`,
      [params.roomId],
    );

    if (!room) {
      await client.query("ROLLBACK");
      return { status: 404, error: "Selected room does not exist." };
    }
    if (room.operational_status !== "available" || !room.is_reservable) {
      await client.query("ROLLBACK");
      return { status: 409, error: `${room.label} is currently unavailable for reservations.` };
    }
    if (
      params.adults + params.children > room.max_occupancy ||
      params.adults > room.max_adults ||
      params.children > room.max_children
    ) {
      await client.query("ROLLBACK");
      return {
        status: 400,
        error: `${room.room_type_name} accommodates up to ${room.max_occupancy} guests (${room.max_adults} adults, ${room.max_children} children).`,
      };
    }

    // Check maintenance blocks
    const blockCheck = await client.query(
      `SELECT 1 FROM room_blocks
       WHERE room_id = $1
         AND daterange(start_date, end_date, '[)') && daterange($2::date, $3::date, '[)')
       LIMIT 1`,
      [room.id, params.checkInDate, params.checkOutDate],
    );
    if (blockCheck.rowCount) {
      await client.query("ROLLBACK");
      return { status: 409, error: `${room.label} has a scheduled maintenance block during those dates.` };
    }

    // Check active holds by other guests
    const otherHold = await client.query(
      `SELECT 1 FROM reservation_holds
       WHERE room_id = $1 AND status = 'active' AND expires_at > now() AND guest_user_id <> $2
         AND daterange(check_in_date, check_out_date, '[)') && daterange($3::date, $4::date, '[)')
       LIMIT 1`,
      [room.id, params.guest.id, params.checkInDate, params.checkOutDate],
    );
    if (otherHold.rowCount) {
      await client.query("ROLLBACK");
      return { status: 409, error: `${room.label} is temporarily held by another guest during checkout.` };
    }

    const bookingReference = generateBookingReference(params.checkInDate);
    const paymentMode = params.paymentMode ?? "pay_at_property_demo";
    const paymentStatus =
      paymentMode === "pay_at_property_demo" ? "not_required" : "authorized_demo";

    // Compute authoritative server-side price snapshot (never trusting client totals!)
    const priceQuote = await quoteStayPrice({
      roomTypeId: room.room_type_id,
      checkInDate: params.checkInDate,
      checkOutDate: params.checkOutDate,
      guestUserId: params.guest.id,
      promotionCodeOrId: params.promotionCode ?? null,
      paymentMethod: paymentMode,
      todayIso: today,
    }).catch(() => null);

    const { rows: [inserted] } = await client.query<{
      id: string;
      booking_reference: string;
      created_at: Date;
    }>(
      `INSERT INTO reservations (
         booking_reference, guest_user_id, room_id, room_type_id,
         check_in_date, check_out_date, adults, children, special_requests,
         status, payment_mode, payment_status, ai_run_id,
         promotion_id, total_minor, currency, hold_id
       )
       VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, $8, $9, 'confirmed', $10, $11, $12, $13, $14, $15, $16)
       RETURNING id, booking_reference, created_at`,
      [
        bookingReference,
        params.guest.id,
        room.id,
        room.room_type_id,
        params.checkInDate,
        params.checkOutDate,
        params.adults,
        params.children,
        params.specialRequests?.trim() || null,
        paymentMode,
        paymentStatus,
        params.aiRunId ?? null,
        priceQuote?.appliedPromotion?.id ?? null,
        priceQuote?.totalMinor ?? null,
        priceQuote?.currency ?? "PKR",
        params.holdId ?? null,
      ],
    );

    const passSignature = signReservationPassReference(inserted.booking_reference, inserted.id);
    await client.query(`UPDATE reservations SET pass_signature = $2 WHERE id = $1`, [inserted.id, passSignature]);

    if (priceQuote) {
      await client.query(
        `INSERT INTO booking_price_snapshots (
           reservation_id, currency, nights, nightly_breakdown_json,
           room_subtotal_minor, discount_minor, applied_promotion_id, applied_promotion_code,
           tax_minor, service_charge_minor, total_minor, is_demonstration_rate
         ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          inserted.id,
          priceQuote.currency,
          priceQuote.nights,
          JSON.stringify(priceQuote.nightlyBreakdown),
          priceQuote.roomSubtotalMinor,
          priceQuote.discountMinor,
          priceQuote.appliedPromotion?.id ?? null,
          priceQuote.appliedPromotion?.code ?? null,
          priceQuote.taxMinor,
          priceQuote.serviceChargeMinor,
          priceQuote.totalMinor,
          priceQuote.isDemonstrationRate,
        ],
      );
      if (priceQuote.appliedPromotion && priceQuote.discountMinor > 0) {
        await client.query(
          `INSERT INTO promotion_redemptions (promotion_id, guest_user_id, reservation_id, discount_minor, status)
           VALUES ($1, $2, $3, $4, 'applied')
           ON CONFLICT (reservation_id) DO NOTHING`,
          [priceQuote.appliedPromotion.id, params.guest.id, inserted.id, priceQuote.discountMinor],
        );
      }
    }

    if (params.holdId) {
      await client.query(
        `UPDATE reservation_holds SET status = 'converted', converted_reservation_id = $2, updated_at = now()
         WHERE id = $1 AND guest_user_id = $3 AND status = 'active'`,
        [params.holdId, inserted.id, params.guest.id],
      );
    }

    await client.query(
      `INSERT INTO reservation_status_history (
         reservation_id, from_status, to_status, actor_type, actor_id, actor_name, note
       ) VALUES ($1, NULL, 'confirmed', 'guest', $2, $3, $4)`,
      [
        inserted.id,
        params.guest.id,
        params.guest.name,
        params.aiRunId ? "Confirmed via Élaris AI Reservation Assistant" : "Confirmed via Élaris Online Booking",
      ],
    );

    await client.query(
      `INSERT INTO guest_notifications (guest_user_id, type, title, body, action_href)
       VALUES ($1, 'reservation', $2, $3, '/guest/bookings')`,
      [
        params.guest.id,
        `Reservation Confirmed — ${inserted.booking_reference}`,
        `Your ${room.room_type_name} (${room.label}) is confirmed from ${params.checkInDate} to ${params.checkOutDate}.`,
      ],
    );

    await client.query("COMMIT");

    // Non-blocking branded email (respects CLAIM_TEST_RECIPIENT; never corrupts booking).
    let baseUrl = "";
    try { baseUrl = siteOrigin("BETTER_AUTH_URL"); } catch { /* ignore */ }
    void sendElarisNotificationEmail({
      to: params.guest.email,
      idempotencyKey: `elaris-res-confirm-${inserted.id}`,
      subject: `Élaris Hotels Reservation Confirmed (${inserted.booking_reference})`,
      heading: `Reservation ${inserted.booking_reference} Confirmed`,
      lines: [
        `Guest: ${params.guest.name}`,
        `Suite / Room: ${room.room_type_name} (${room.label}, Floor ${room.floor})`,
        `Check-in: ${params.checkInDate} (from 14:00)`,
        `Checkout: ${params.checkOutDate} (by 11:00)`,
        `Occupancy: ${params.adults} adult(s), ${params.children} child(ren)`,
        ...(priceQuote ? [`Demonstration Total: ${formatMoney(priceQuote.totalMinor, priceQuote.currency)}`] : []),
        ...(priceQuote?.appliedPromotion ? [`Applied Offer: ${priceQuote.appliedPromotion.name} (${priceQuote.appliedPromotion.code})`] : []),
        `Payment mode: Demonstration / Pay at Property (no real online charge)`,
      ],
      ctaLabel: baseUrl ? "View My Bookings" : undefined,
      ctaUrl: baseUrl ? `${baseUrl}/guest/bookings` : undefined,
    });

    return {
      status: 201,
      reservation: {
        id: inserted.id,
        bookingReference: inserted.booking_reference,
        guestUserId: params.guest.id,
        guestName: params.guest.name,
        guestEmail: params.guest.email,
        guestPhone: null,
        roomId: room.id,
        roomLabel: room.label,
        floor: room.floor,
        wing: room.wing,
        viewType: room.view_type,
        roomTypeId: room.room_type_id,
        roomTypeName: room.room_type_name,
        roomTypeSlug: room.room_type_slug,
        bedConfiguration: room.bed_configuration,
        heroImage: room.hero_image,
        checkInDate: params.checkInDate,
        checkOutDate: params.checkOutDate,
        nights,
        adults: params.adults,
        children: params.children,
        specialRequests: params.specialRequests?.trim() || null,
        status: "confirmed",
        paymentMode,
        paymentStatus,
        currency: priceQuote?.currency ?? "PKR",
        totalMinor: priceQuote?.totalMinor ?? null,
        roomSubtotalMinor: priceQuote?.roomSubtotalMinor ?? null,
        discountMinor: priceQuote?.discountMinor ?? 0,
        taxMinor: priceQuote?.taxMinor ?? 0,
        serviceChargeMinor: priceQuote?.serviceChargeMinor ?? 0,
        appliedPromotionCode: priceQuote?.appliedPromotion?.code ?? null,
        appliedPromotionName: priceQuote?.appliedPromotion?.name ?? null,
        passSignature,
        maskedPaymentLabel: paymentMode === "pay_at_property_demo" ? "Pay at Property (Demo)" : "Sandbox Checkout",
        stayId: null,
        aiRunId: params.aiRunId ?? null,
        checkedInAt: null,
        checkedOutAt: null,
        cancelledAt: null,
        cancellationReason: null,
        createdAt: inserted.created_at.toISOString(),
      },
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (hasDatabaseCode(error, "23P01")) {
      return {
        status: 409,
        error: "This room is no longer available for the selected dates due to a conflicting reservation. Please select another available room.",
      };
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function listReservationsForGuest(guestUserId: string): Promise<ReservationRecord[]> {
  await expireStalePendingReservations();
  const { rows } = await database().query<{
    id: string;
    booking_reference: string;
    guest_user_id: string;
    guest_name: string;
    guest_email: string;
    guest_phone: string | null;
    room_id: string;
    room_label: string;
    floor: number;
    wing: string;
    view_type: string;
    room_type_id: string;
    room_type_name: string;
    room_type_slug: string;
    bed_configuration: string;
    hero_image: string;
    check_in_date: string;
    check_out_date: string;
    adults: number;
    children: number;
    special_requests: string | null;
    status: ReservationRecord["status"];
    payment_mode: ReservationRecord["paymentMode"];
    payment_status: string;
    currency: string | null;
    total_minor: string | number | null;
    room_subtotal_minor: string | number | null;
    discount_minor: string | number | null;
    tax_minor: string | number | null;
    service_charge_minor: string | number | null;
    applied_promotion_code: string | null;
    applied_promotion_name: string | null;
    pass_signature: string | null;
    masked_payment_label: string | null;
    stay_id: string | null;
    ai_run_id: string | null;
    checked_in_at: Date | null;
    checked_out_at: Date | null;
    cancelled_at: Date | null;
    cancellation_reason: string | null;
    created_at: Date;
  }>(
    `SELECT res.id, res.booking_reference, res.guest_user_id,
            gu.name AS guest_name, gu.email AS guest_email, gp.phone AS guest_phone,
            r.id AS room_id, r.label AS room_label, r.floor, r.wing, r.view_type,
            rt.id AS room_type_id, rt.name AS room_type_name, rt.slug AS room_type_slug,
            rt.bed_configuration, rt.hero_image,
            to_char(res.check_in_date, 'YYYY-MM-DD') AS check_in_date,
            to_char(res.check_out_date, 'YYYY-MM-DD') AS check_out_date,
            res.adults, res.children, res.special_requests, res.status,
            res.payment_mode, res.payment_status, res.currency,
            COALESCE(bps.total_minor, res.total_minor) AS total_minor,
            bps.room_subtotal_minor, bps.discount_minor, bps.tax_minor, bps.service_charge_minor,
            bps.applied_promotion_code,
            promo.name AS applied_promotion_name,
            res.pass_signature,
            pt.masked_label AS masked_payment_label,
            res.stay_id, res.ai_run_id,
            res.checked_in_at, res.checked_out_at, res.cancelled_at, res.cancellation_reason,
            res.created_at
     FROM reservations res
     JOIN guest_users gu ON gu.id = res.guest_user_id
     LEFT JOIN guest_profiles gp ON gp.guest_user_id = gu.id
     JOIN rooms r ON r.id = res.room_id
     JOIN room_types rt ON rt.id = res.room_type_id
     LEFT JOIN booking_price_snapshots bps ON bps.reservation_id = res.id
     LEFT JOIN promotions promo ON promo.id = COALESCE(bps.applied_promotion_id, res.promotion_id)
     LEFT JOIN LATERAL (
       SELECT masked_label FROM payment_transactions
       WHERE reservation_id = res.id
       ORDER BY created_at DESC LIMIT 1
     ) pt ON true
     WHERE res.guest_user_id = $1
     ORDER BY res.check_in_date DESC, res.created_at DESC`,
    [guestUserId],
  );

  return rows.map((row) => ({
    id: row.id,
    bookingReference: row.booking_reference,
    guestUserId: row.guest_user_id,
    guestName: row.guest_name,
    guestEmail: row.guest_email,
    guestPhone: row.guest_phone,
    roomId: row.room_id,
    roomLabel: row.room_label,
    floor: row.floor,
    wing: row.wing,
    viewType: row.view_type,
    roomTypeId: row.room_type_id,
    roomTypeName: row.room_type_name,
    roomTypeSlug: row.room_type_slug,
    bedConfiguration: row.bed_configuration,
    heroImage: row.hero_image,
    checkInDate: row.check_in_date,
    checkOutDate: row.check_out_date,
    nights: nightsBetween(row.check_in_date, row.check_out_date),
    adults: row.adults,
    children: row.children,
    specialRequests: row.special_requests,
    status: row.status,
    paymentMode: row.payment_mode,
    paymentStatus: row.payment_status,
    currency: row.currency ?? "PKR",
    totalMinor: row.total_minor !== null ? Number(row.total_minor) : null,
    roomSubtotalMinor: row.room_subtotal_minor !== null ? Number(row.room_subtotal_minor) : null,
    discountMinor: row.discount_minor !== null ? Number(row.discount_minor) : 0,
    taxMinor: row.tax_minor !== null ? Number(row.tax_minor) : 0,
    serviceChargeMinor: row.service_charge_minor !== null ? Number(row.service_charge_minor) : 0,
    appliedPromotionCode: row.applied_promotion_code ?? null,
    appliedPromotionName: row.applied_promotion_name ?? null,
    passSignature: row.pass_signature ?? signReservationPassReference(row.booking_reference, row.id),
    maskedPaymentLabel: row.masked_payment_label ?? null,
    stayId: row.stay_id,
    aiRunId: row.ai_run_id,
    checkedInAt: row.checked_in_at?.toISOString() ?? null,
    checkedOutAt: row.checked_out_at?.toISOString() ?? null,
    cancelledAt: row.cancelled_at?.toISOString() ?? null,
    cancellationReason: row.cancellation_reason,
    createdAt: row.created_at.toISOString(),
  }));
}

export async function modifyGuestReservation(params: {
  reservationId: string;
  guest: { id: string; name: string; email: string };
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children: number;
  specialRequests?: string | null;
}): Promise<{ ok?: boolean; error?: string; status: number }> {
  const today = await getHotelTodayIso();
  if (params.checkInDate < today) {
    return { status: 400, error: "Check-in date cannot be in the past." };
  }

  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const { rows: [existing] } = await client.query<{
      id: string;
      booking_reference: string;
      guest_user_id: string;
      room_id: string;
      status: string;
      max_adults: number;
      max_children: number;
      max_occupancy: number;
      room_type_name: string;
    }>(
      `SELECT res.id, res.booking_reference, res.guest_user_id, res.room_id, res.status,
              rt.max_adults, rt.max_children, rt.max_occupancy, rt.name AS room_type_name
       FROM reservations res
       JOIN room_types rt ON rt.id = res.room_type_id
       WHERE res.id = $1 AND res.guest_user_id = $2
       FOR UPDATE OF res`,
      [params.reservationId, params.guest.id],
    );

    if (!existing) {
      await client.query("ROLLBACK");
      return { status: 404, error: "Reservation not found." };
    }
    if (existing.status !== "pending" && existing.status !== "confirmed") {
      await client.query("ROLLBACK");
      return { status: 409, error: "Only pending or confirmed reservations can be modified." };
    }
    if (
      params.adults + params.children > existing.max_occupancy ||
      params.adults > existing.max_adults ||
      params.children > existing.max_children
    ) {
      await client.query("ROLLBACK");
      return { status: 400, error: `${existing.room_type_name} accommodates up to ${existing.max_occupancy} guests.` };
    }

    // Lock the room row & expire stale holds so date modifications can never overlap another guest's active hold
    await client.query(`SELECT id FROM rooms WHERE id = $1 FOR UPDATE`, [existing.room_id]);
    await client.query(
      `UPDATE reservation_holds SET status = 'expired', updated_at = now()
       WHERE room_id = $1 AND status = 'active' AND expires_at <= now()`,
      [existing.room_id],
    );

    const holdOverlap = await client.query(
      `SELECT 1 FROM reservation_holds
       WHERE room_id = $1 AND status = 'active' AND expires_at > now() AND guest_user_id <> $2
         AND daterange(check_in_date, check_out_date, '[)') && daterange($3::date, $4::date, '[)')
       LIMIT 1`,
      [existing.room_id, params.guest.id, params.checkInDate, params.checkOutDate],
    );
    if (holdOverlap.rowCount) {
      await client.query("ROLLBACK");
      return { status: 409, error: "Another guest currently holds this room during the newly requested dates." };
    }

    const blockCheck = await client.query(
      `SELECT 1 FROM room_blocks
       WHERE room_id = $1
         AND daterange(start_date, end_date, '[)') && daterange($2::date, $3::date, '[)')
       LIMIT 1`,
      [existing.room_id, params.checkInDate, params.checkOutDate],
    );
    if (blockCheck.rowCount) {
      await client.query("ROLLBACK");
      return { status: 409, error: "The room has a maintenance block during the newly requested dates." };
    }

    await client.query(
      `UPDATE reservations
       SET check_in_date = $2::date, check_out_date = $3::date,
           adults = $4, children = $5, special_requests = $6, updated_at = now()
       WHERE id = $1`,
      [
        existing.id,
        params.checkInDate,
        params.checkOutDate,
        params.adults,
        params.children,
        params.specialRequests?.trim() || null,
      ],
    );

    await client.query(
      `INSERT INTO reservation_status_history (
         reservation_id, from_status, to_status, actor_type, actor_id, actor_name, note
       ) VALUES ($1, $2, $2, 'guest', $3, $4, $5)`,
      [
        existing.id,
        existing.status,
        params.guest.id,
        params.guest.name,
        `Modified dates to ${params.checkInDate} -> ${params.checkOutDate} (${params.adults} adults, ${params.children} children)`,
      ],
    );

    await client.query(
      `INSERT INTO guest_notifications (guest_user_id, type, title, body, action_href)
       VALUES ($1, 'reservation', $2, $3, '/guest/bookings')`,
      [
        params.guest.id,
        `Reservation Updated — ${existing.booking_reference}`,
        `Your reservation dates are now ${params.checkInDate} to ${params.checkOutDate}.`,
      ],
    );

    await client.query("COMMIT");
    return { status: 200, ok: true };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (hasDatabaseCode(error, "23P01")) {
      return { status: 409, error: "Your room is unavailable on those modified dates due to another reservation." };
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function cancelGuestReservation(params: {
  reservationId: string;
  guest: { id: string; name: string; email: string };
  reason?: string;
}): Promise<{ ok?: boolean; error?: string; status: number }> {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const { rows: [existing] } = await client.query<{
      id: string;
      booking_reference: string;
      status: string;
      payment_status: string;
    }>(
      `SELECT id, booking_reference, status, payment_status
       FROM reservations
       WHERE id = $1 AND guest_user_id = $2
       FOR UPDATE`,
      [params.reservationId, params.guest.id],
    );

    if (!existing) {
      await client.query("ROLLBACK");
      return { status: 404, error: "Reservation not found." };
    }
    if (existing.status !== "pending" && existing.status !== "confirmed") {
      await client.query("ROLLBACK");
      return { status: 409, error: `Cannot cancel a reservation with status "${existing.status}".` };
    }

    const nextPayStatus =
      existing.payment_status === "authorized_demo" || existing.payment_status === "captured_demo"
        ? "refunded_demo"
        : existing.payment_status;
    await client.query(
      `UPDATE reservations
       SET status = 'cancelled', cancelled_at = now(), cancellation_reason = $2,
           payment_status = $3, updated_at = now()
       WHERE id = $1`,
      [existing.id, params.reason?.trim() || "Cancelled by guest", nextPayStatus],
    );

    // Release any applied promotion redemption & mark captured sandbox payment refunded
    await client.query(
      `UPDATE promotion_redemptions SET status = 'released' WHERE reservation_id = $1 AND status = 'applied'`,
      [existing.id],
    );
    await client.query(
      `UPDATE payment_transactions SET status = 'refunded', refunded_at = now(), updated_at = now()
       WHERE reservation_id = $1 AND status = 'captured'`,
      [existing.id],
    );

    await client.query(
      `INSERT INTO reservation_status_history (
         reservation_id, from_status, to_status, actor_type, actor_id, actor_name, note
       ) VALUES ($1, $2, 'cancelled', 'guest', $3, $4, $5)`,
      [existing.id, existing.status, params.guest.id, params.guest.name, params.reason?.trim() || "Cancelled by guest"],
    );

    await client.query(
      `INSERT INTO guest_notifications (guest_user_id, type, title, body, action_href)
       VALUES ($1, 'reservation', $2, $3, '/guest/bookings')`,
      [
        params.guest.id,
        `Reservation Cancelled — ${existing.booking_reference}`,
        "Your reservation has been cancelled and the room inventory has been released.",
      ],
    );

    await client.query("COMMIT");
    return { status: 200, ok: true };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function listReservationsForStaff(filters: { status?: string; search?: string } = {}): Promise<ReservationRecord[]> {
  await expireStalePendingReservations();
  const params: unknown[] = [];
  const clauses: string[] = [];

  if (filters.status && filters.status !== "all") {
    params.push(filters.status);
    clauses.push(`res.status = $${params.length}`);
  }
  if (filters.search?.trim()) {
    params.push(`%${filters.search.trim().toLowerCase()}%`);
    clauses.push(
      `(lower(res.booking_reference) LIKE $${params.length} OR lower(gu.name) LIKE $${params.length} OR lower(gu.email) LIKE $${params.length} OR lower(r.label) LIKE $${params.length})`,
    );
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const { rows } = await database().query<{
    id: string;
    booking_reference: string;
    guest_user_id: string;
    guest_name: string;
    guest_email: string;
    guest_phone: string | null;
    room_id: string;
    room_label: string;
    floor: number;
    wing: string;
    view_type: string;
    room_type_id: string;
    room_type_name: string;
    room_type_slug: string;
    bed_configuration: string;
    hero_image: string;
    check_in_date: string;
    check_out_date: string;
    adults: number;
    children: number;
    special_requests: string | null;
    status: ReservationRecord["status"];
    payment_mode: ReservationRecord["paymentMode"];
    payment_status: string;
    stay_id: string | null;
    ai_run_id: string | null;
    checked_in_at: Date | null;
    checked_out_at: Date | null;
    cancelled_at: Date | null;
    cancellation_reason: string | null;
    created_at: Date;
  }>(
    `SELECT res.id, res.booking_reference, res.guest_user_id,
            gu.name AS guest_name, gu.email AS guest_email, gp.phone AS guest_phone,
            r.id AS room_id, r.label AS room_label, r.floor, r.wing, r.view_type,
            rt.id AS room_type_id, rt.name AS room_type_name, rt.slug AS room_type_slug,
            rt.bed_configuration, rt.hero_image,
            to_char(res.check_in_date, 'YYYY-MM-DD') AS check_in_date,
            to_char(res.check_out_date, 'YYYY-MM-DD') AS check_out_date,
            res.adults, res.children, res.special_requests, res.status,
            res.payment_mode, res.payment_status, res.stay_id, res.ai_run_id,
            res.checked_in_at, res.checked_out_at, res.cancelled_at, res.cancellation_reason,
            res.created_at
     FROM reservations res
     JOIN guest_users gu ON gu.id = res.guest_user_id
     LEFT JOIN guest_profiles gp ON gp.guest_user_id = gu.id
     JOIN rooms r ON r.id = res.room_id
     JOIN room_types rt ON rt.id = res.room_type_id
     ${where}
     ORDER BY
       CASE res.status
         WHEN 'checked_in' THEN 0
         WHEN 'confirmed' THEN 1
         WHEN 'pending' THEN 2
         WHEN 'checked_out' THEN 3
         ELSE 4
       END,
       res.check_in_date ASC,
       res.created_at DESC
     LIMIT 120`,
    params,
  );

  return rows.map((row) => ({
    id: row.id,
    bookingReference: row.booking_reference,
    guestUserId: row.guest_user_id,
    guestName: row.guest_name,
    guestEmail: row.guest_email,
    guestPhone: row.guest_phone,
    roomId: row.room_id,
    roomLabel: row.room_label,
    floor: row.floor,
    wing: row.wing,
    viewType: row.view_type,
    roomTypeId: row.room_type_id,
    roomTypeName: row.room_type_name,
    roomTypeSlug: row.room_type_slug,
    bedConfiguration: row.bed_configuration,
    heroImage: row.hero_image,
    checkInDate: row.check_in_date,
    checkOutDate: row.check_out_date,
    nights: nightsBetween(row.check_in_date, row.check_out_date),
    adults: row.adults,
    children: row.children,
    specialRequests: row.special_requests,
    status: row.status,
    paymentMode: row.payment_mode,
    paymentStatus: row.payment_status,
    stayId: row.stay_id,
    aiRunId: row.ai_run_id,
    checkedInAt: row.checked_in_at?.toISOString() ?? null,
    checkedOutAt: row.checked_out_at?.toISOString() ?? null,
    cancelledAt: row.cancelled_at?.toISOString() ?? null,
    cancellationReason: row.cancellation_reason,
    createdAt: row.created_at.toISOString(),
  }));
}

/**
 * Staff Front Desk / Manager operational transition.
 * CRITICAL INTEGRATION WITH LEFT-BEHIND BOX:
 * - check_in creates a genuine hotel-main `guest_stays` record linked to the reservation.
 * - check_out updates the `guest_stays.checkout` timestamp to actual checkout time so
 *   Housekeeping & Left-Behind Box AI matching use verified stay occupancy evidence.
 */
export async function staffTransitionReservation(params: {
  reservationId: string;
  action: "check_in" | "check_out" | "cancel" | "no_show";
  staff: { id: string; name: string; workspaceId: string };
  note?: string;
}): Promise<{ ok?: boolean; stayId?: string | null; status: number; error?: string }> {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const { rows: [res] } = await client.query<{
      id: string;
      booking_reference: string;
      guest_user_id: string;
      guest_name: string;
      guest_email: string;
      room_id: string;
      room_label: string;
      check_in_date: string;
      check_out_date: string;
      status: string;
      stay_id: string | null;
    }>(
      `SELECT r.id, r.booking_reference, r.guest_user_id,
              gu.name AS guest_name, gu.email AS guest_email,
              r.room_id, rm.label AS room_label,
              to_char(r.check_in_date, 'YYYY-MM-DD') AS check_in_date,
              to_char(r.check_out_date, 'YYYY-MM-DD') AS check_out_date,
              r.status, r.stay_id
       FROM reservations r
       JOIN guest_users gu ON gu.id = r.guest_user_id
       JOIN rooms rm ON rm.id = r.room_id
       WHERE r.id = $1
       FOR UPDATE OF r`,
      [params.reservationId],
    );

    if (!res) {
      await client.query("ROLLBACK");
      return { status: 404, error: "Reservation not found." };
    }

    if (params.action === "check_in") {
      if (res.status !== "confirmed" && res.status !== "pending") {
        await client.query("ROLLBACK");
        return { status: 409, error: `Cannot check in a reservation in status "${res.status}".` };
      }

      // Compute realistic hotel-local check-in/planned-checkout timestamps guaranteed ordered (check_in < checkout).
      const { rows: [stay] } = await client.query<{ id: string }>(
        `INSERT INTO guest_stays (
           workspace_id, room_id, guest_name, guest_email,
           check_in, checkout, reservation_id, guest_user_id, source
         )
         VALUES (
           $1, $2, $3, $4,
           date_trunc('minute', (now() AT TIME ZONE hotel_time_zone())),
           GREATEST(
             date_trunc('minute', (now() AT TIME ZONE hotel_time_zone())) + interval '2 hours',
             ($5::date::timestamp + interval '11 hours')
           ),
           $6, $7, 'reservation_checkin'
         )
         RETURNING id`,
        [
          params.staff.workspaceId,
          res.room_id,
          res.guest_name,
          res.guest_email,
          res.check_out_date,
          res.id,
          res.guest_user_id,
        ],
      );

      await client.query(
        `UPDATE reservations
         SET status = 'checked_in', stay_id = $2, checked_in_at = now(),
             checked_in_by = $3, updated_at = now()
         WHERE id = $1`,
        [res.id, stay.id, params.staff.id],
      );

      await client.query(
        `UPDATE rooms SET housekeeping_status = 'occupied' WHERE id = $1`,
        [res.room_id],
      );

      await client.query(
        `INSERT INTO reservation_status_history (
           reservation_id, from_status, to_status, actor_type, actor_id, actor_name, note
         ) VALUES ($1, $2, 'checked_in', 'staff', $3, $4, $5)`,
        [res.id, res.status, params.staff.id, params.staff.name, params.note?.trim() || `Checked in to ${res.room_label} (stay ${stay.id})`],
      );

      await client.query(
        `INSERT INTO guest_notifications (guest_user_id, type, title, body, action_href)
         VALUES ($1, 'checkin', $2, $3, '/guest/bookings')`,
        [
          res.guest_user_id,
          `Welcome to Élaris — Checked In (${res.room_label})`,
          `Your stay under reservation ${res.booking_reference} is now active. Enjoy every moment at Élaris Hotels.`,
        ],
      );

      await client.query("COMMIT");
      return { status: 200, ok: true, stayId: stay.id };
    }

    if (params.action === "check_out") {
      if (res.status !== "checked_in") {
        await client.query("ROLLBACK");
        return { status: 409, error: "Only checked-in reservations can be checked out." };
      }

      if (res.stay_id) {
        await client.query(
          `UPDATE guest_stays
           SET checkout = GREATEST(check_in + interval '1 minute', date_trunc('minute', now() AT TIME ZONE hotel_time_zone()))
           WHERE id = $1`,
          [res.stay_id],
        );
      }

      await client.query(
        `UPDATE reservations
         SET status = 'checked_out', checked_out_at = now(),
             checked_out_by = $2, updated_at = now()
         WHERE id = $1`,
        [res.id, params.staff.id],
      );

      await client.query(
        `UPDATE rooms SET housekeeping_status = 'turnover' WHERE id = $1`,
        [res.room_id],
      );

      await client.query(
        `INSERT INTO reservation_status_history (
           reservation_id, from_status, to_status, actor_type, actor_id, actor_name, note
         ) VALUES ($1, 'checked_in', 'checked_out', 'staff', $2, $3, $4)`,
        [res.id, params.staff.id, params.staff.name, params.note?.trim() || `Checked out from ${res.room_label}`],
      );

      await client.query(
        `INSERT INTO guest_notifications (guest_user_id, type, title, body, action_href)
         VALUES ($1, 'checkout', $2, $3, '/lost-and-found')`,
        [
          res.guest_user_id,
          `Thank You for Staying at Élaris (${res.booking_reference})`,
          `Checkout is complete for ${res.room_label}. If you ever realize an item was left behind, report it securely through Élaris Left-Behind Box.`,
        ],
      );

      await client.query("COMMIT");
      return { status: 200, ok: true, stayId: res.stay_id };
    }

    // cancel or no_show
    if (res.status !== "pending" && res.status !== "confirmed") {
      await client.query("ROLLBACK");
      return { status: 409, error: `Cannot mark reservation "${res.status}" as ${params.action}.` };
    }

    const nextStatus = params.action === "cancel" ? "cancelled" : "no_show";
    await client.query(
      `UPDATE reservations
       SET status = $2, cancelled_at = CASE WHEN $2 = 'cancelled' THEN now() ELSE cancelled_at END,
           cancellation_reason = COALESCE($3, cancellation_reason), updated_at = now()
       WHERE id = $1`,
      [res.id, nextStatus, params.note?.trim() || null],
    );

    await client.query(
      `INSERT INTO reservation_status_history (
         reservation_id, from_status, to_status, actor_type, actor_id, actor_name, note
       ) VALUES ($1, $2, $3, 'staff', $4, $5, $6)`,
      [res.id, res.status, nextStatus, params.staff.id, params.staff.name, params.note?.trim() || `Marked ${nextStatus} by staff`],
    );

    await client.query("COMMIT");
    return { status: 200, ok: true, stayId: res.stay_id };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (hasDatabaseCode(error, "23P01")) {
      return {
        status: 409,
        error: "This room already has an overlapping active stay in the stay register. Check out or adjust the existing stay first.",
      };
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function listOperationalRooms(): Promise<OperationalRoomRecord[]> {
  const { rows } = await database().query<{
    id: string;
    label: string;
    room_type_id: string;
    room_type_name: string;
    floor: number;
    wing: string;
    view_type: string;
    is_quiet_zone: boolean;
    is_accessible: boolean;
    operational_status: OperationalRoomRecord["operationalStatus"];
    is_reservable: boolean;
    housekeeping_status: OperationalRoomRecord["housekeepingStatus"];
    notes: string | null;
    active_reservation_count: number;
    active_block_count: number;
  }>(`
    SELECT r.id, r.label, r.room_type_id, rt.name AS room_type_name,
           r.floor, r.wing, r.view_type, r.is_quiet_zone, r.is_accessible,
           r.operational_status, r.is_reservable, r.housekeeping_status, r.notes,
           (SELECT count(*)::int FROM reservations res
            WHERE res.room_id = r.id AND res.status IN ('pending', 'confirmed', 'checked_in')
              AND res.check_out_date >= (now() AT TIME ZONE hotel_time_zone())::date) AS active_reservation_count,
           (SELECT count(*)::int FROM room_blocks b
            WHERE b.room_id = r.id AND b.end_date >= (now() AT TIME ZONE hotel_time_zone())::date) AS active_block_count
    FROM rooms r
    JOIN room_types rt ON rt.id = r.room_type_id
    ORDER BY r.floor ASC, r.id ASC
  `);

  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    roomTypeId: r.room_type_id,
    roomTypeName: r.room_type_name,
    floor: r.floor,
    wing: r.wing,
    viewType: r.view_type,
    isQuietZone: r.is_quiet_zone,
    isAccessible: r.is_accessible,
    operationalStatus: r.operational_status,
    isReservable: r.is_reservable,
    housekeepingStatus: r.housekeeping_status,
    notes: r.notes,
    activeReservationCount: r.active_reservation_count,
    activeBlockCount: r.active_block_count,
  }));
}
