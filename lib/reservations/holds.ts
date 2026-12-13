import "server-only";

import { randomBytes } from "node:crypto";
import { database, hasDatabaseCode } from "@/lib/database";
import { getPricingConfig, quoteStayPrice, type StayPriceQuote } from "@/lib/pricing/engine";
import { nightsBetween } from "@/lib/reservation-validators";
import { expireStalePendingReservations, getHotelTodayIso } from "@/lib/reservations/engine";

export interface ReservationHoldRecord {
  id: string;
  holdToken: string;
  guestUserId: string;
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
  promotionId: string | null;
  aiRunId: string | null;
  pricingQuote: StayPriceQuote;
  status: "active" | "converted" | "expired" | "released";
  expiresAt: string;
  remainingSeconds: number;
  createdAt: string;
}

export async function expireStaleReservationHolds(): Promise<number> {
  const { rowCount } = await database().query(
    `UPDATE reservation_holds
     SET status = 'expired', updated_at = now()
     WHERE status = 'active' AND expires_at <= now()`,
  );
  return rowCount ?? 0;
}

export async function createOrRefreshReservationHold(params: {
  guestUserId: string;
  roomId: string;
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children: number;
  specialRequests?: string | null;
  promotionCodeOrId?: string | null;
  paymentMethod?: string | null;
  aiRunId?: string | null;
  customHoldSeconds?: number;
}): Promise<{ hold?: ReservationHoldRecord; error?: string; status: number }> {
  await Promise.all([expireStalePendingReservations(), expireStaleReservationHolds()]);

  const today = await getHotelTodayIso();
  if (params.checkInDate < today) {
    return { status: 400, error: "Check-in date cannot be in the past." };
  }
  const nights = nightsBetween(params.checkInDate, params.checkOutDate);
  if (nights < 1 || nights > 60) {
    return { status: 400, error: "Stay duration must be between 1 and 60 nights." };
  }

  const config = await getPricingConfig();
  const holdSeconds =
    params.customHoldSeconds && params.customHoldSeconds >= 5 && params.customHoldSeconds <= 3600
      ? params.customHoldSeconds
      : config.holdDurationMinutes * 60;

  const client = await database().connect();
  try {
    await client.query("BEGIN");

    // Lock room row to prevent concurrent hold/reservation races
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
      return { status: 409, error: `${room.label} is currently unavailable.` };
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

    // Release any previous active hold held by THIS SAME guest so switching suites never leaves dangling holds
    await client.query(
      `UPDATE reservation_holds
       SET status = 'released', updated_at = now()
       WHERE guest_user_id = $1 AND status = 'active'`,
      [params.guestUserId],
    );

    // Expire any holds on this room that lapsed right before the lock
    await client.query(
      `UPDATE reservation_holds
       SET status = 'expired', updated_at = now()
       WHERE room_id = $1 AND status = 'active' AND expires_at <= now()`,
      [room.id],
    );

    // Verify no overlapping active reservation or maintenance block
    const overlapRes = await client.query(
      `SELECT 1 FROM reservations
       WHERE room_id = $1
         AND status IN ('pending', 'confirmed', 'checked_in')
         AND daterange(check_in_date, check_out_date, '[)') && daterange($2::date, $3::date, '[)')
       LIMIT 1`,
      [room.id, params.checkInDate, params.checkOutDate],
    );
    if (overlapRes.rowCount) {
      await client.query("ROLLBACK");
      return { status: 409, error: `${room.label} is already reserved for overlapping dates.` };
    }

    const blockRes = await client.query(
      `SELECT 1 FROM room_blocks
       WHERE room_id = $1
         AND daterange(start_date, end_date, '[)') && daterange($2::date, $3::date, '[)')
       LIMIT 1`,
      [room.id, params.checkInDate, params.checkOutDate],
    );
    if (blockRes.rowCount) {
      await client.query("ROLLBACK");
      return { status: 409, error: `${room.label} has a scheduled maintenance block during those dates.` };
    }

    // Calculate authoritative deterministic price snapshot server-side
    const quote = await quoteStayPrice({
      roomTypeId: room.room_type_id,
      checkInDate: params.checkInDate,
      checkOutDate: params.checkOutDate,
      guestUserId: params.guestUserId,
      promotionCodeOrId: params.promotionCodeOrId ?? null,
      paymentMethod: params.paymentMethod ?? null,
      todayIso: today,
    });

    const holdToken = `HLD-${randomBytes(12).toString("hex").toUpperCase()}`;
    const { rows: [inserted] } = await client.query<{
      id: string;
      hold_token: string;
      expires_at: Date;
      created_at: Date;
    }>(
      `INSERT INTO reservation_holds (
         hold_token, guest_user_id, room_id, room_type_id,
         check_in_date, check_out_date, adults, children, special_requests,
         promotion_id, ai_run_id, pricing_snapshot_json, status, expires_at
       )
       VALUES (
         $1, $2, $3, $4,
         $5::date, $6::date, $7, $8, $9,
         $10, $11, $12::jsonb, 'active', clock_timestamp() + make_interval(secs => $13)
       )
       RETURNING id, hold_token, expires_at, created_at`,
      [
        holdToken,
        params.guestUserId,
        room.id,
        room.room_type_id,
        params.checkInDate,
        params.checkOutDate,
        params.adults,
        params.children,
        params.specialRequests?.trim() || null,
        quote.appliedPromotion?.id ?? null,
        params.aiRunId ?? null,
        JSON.stringify(quote),
        holdSeconds,
      ],
    );

    await client.query("COMMIT");

    const remainingSeconds = Math.max(0, Math.floor((inserted.expires_at.getTime() - Date.now()) / 1000));

    return {
      status: 201,
      hold: {
        id: inserted.id,
        holdToken: inserted.hold_token,
        guestUserId: params.guestUserId,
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
        promotionId: quote.appliedPromotion?.id ?? null,
        aiRunId: params.aiRunId ?? null,
        pricingQuote: quote,
        status: "active",
        expiresAt: inserted.expires_at.toISOString(),
        remainingSeconds,
        createdAt: inserted.created_at.toISOString(),
      },
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (hasDatabaseCode(error, "23P01")) {
      return {
        status: 409,
        error: "Another guest is currently completing checkout for this room on overlapping dates. Please choose another available suite or try again shortly.",
      };
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function updateHoldPricingAndOffer(params: {
  holdId: string;
  guestUserId: string;
  promotionCodeOrId?: string | null;
  paymentMethod?: string | null;
  specialRequests?: string | null;
}): Promise<{ hold?: ReservationHoldRecord; error?: string; status: number }> {
  await expireStaleReservationHolds();
  const db = database();
  const { rows: [row] } = await db.query<{
    id: string;
    hold_token: string;
    guest_user_id: string;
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
    ai_run_id: string | null;
    status: ReservationHoldRecord["status"];
    expires_at: Date;
    created_at: Date;
  }>(
    `SELECT h.id, h.hold_token, h.guest_user_id, h.room_id, r.label AS room_label,
            r.floor, r.wing, r.view_type, h.room_type_id, rt.name AS room_type_name,
            rt.slug AS room_type_slug, rt.bed_configuration, rt.hero_image,
            to_char(h.check_in_date, 'YYYY-MM-DD') AS check_in_date,
            to_char(h.check_out_date, 'YYYY-MM-DD') AS check_out_date,
            h.adults, h.children, h.special_requests, h.ai_run_id,
            h.status, h.expires_at, h.created_at
     FROM reservation_holds h
     JOIN rooms r ON r.id = h.room_id
     JOIN room_types rt ON rt.id = h.room_type_id
     WHERE h.id = $1 AND h.guest_user_id = $2
     LIMIT 1`,
    [params.holdId, params.guestUserId],
  );

  if (!row) return { status: 404, error: "Reservation hold was not found." };
  if (row.status !== "active" || row.expires_at <= new Date()) {
    return { status: 410, error: "Your temporary room hold has expired. Please re-select your suite to verify live availability." };
  }

  const quote = await quoteStayPrice({
    roomTypeId: row.room_type_id,
    checkInDate: row.check_in_date,
    checkOutDate: row.check_out_date,
    guestUserId: params.guestUserId,
    promotionCodeOrId: params.promotionCodeOrId ?? null,
    paymentMethod: params.paymentMethod ?? null,
  });

  const nextSpecial = params.specialRequests !== undefined ? params.specialRequests?.trim() || null : row.special_requests;

  await db.query(
    `UPDATE reservation_holds
     SET promotion_id = $2,
         special_requests = $3,
         pricing_snapshot_json = $4::jsonb,
         updated_at = now()
     WHERE id = $1 AND status = 'active'`,
    [row.id, quote.appliedPromotion?.id ?? null, nextSpecial, JSON.stringify(quote)],
  );

  const remainingSeconds = Math.max(0, Math.floor((row.expires_at.getTime() - Date.now()) / 1000));
  return {
    status: 200,
    hold: {
      id: row.id,
      holdToken: row.hold_token,
      guestUserId: row.guest_user_id,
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
      specialRequests: nextSpecial,
      promotionId: quote.appliedPromotion?.id ?? null,
      aiRunId: row.ai_run_id,
      pricingQuote: quote,
      status: "active",
      expiresAt: row.expires_at.toISOString(),
      remainingSeconds,
      createdAt: row.created_at.toISOString(),
    },
  };
}

export async function releaseReservationHold(holdId: string, guestUserId: string): Promise<boolean> {
  const { rowCount } = await database().query(
    `UPDATE reservation_holds
     SET status = 'released', updated_at = now()
     WHERE id = $1 AND guest_user_id = $2 AND status = 'active'`,
    [holdId, guestUserId],
  );
  return (rowCount ?? 0) > 0;
}
