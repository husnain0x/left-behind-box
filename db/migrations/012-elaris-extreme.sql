-- Migration 012: Élaris Hotels Project Extreme
-- Additive schema for Dynamic Hotel Pricing Engine (integer minor units),
-- Promotions & Offers Engine, Temporary Reservation Hold Engine (GiST locked),
-- Immutable Booking Price Snapshots, Provider-Agnostic Hosted Sandbox Payments,
-- and Guest Conversion / Preference Extensions.
-- Strictly additive & idempotent; preserves 100% of existing Left-Behind Box
-- and Migration 011 Élaris Hotels records, staff credentials, and constraints.

-- 1. Hotel Pricing Configuration (configurable weekend days, tax/service BPS, hold duration).
CREATE TABLE IF NOT EXISTS hotel_pricing_config (
  id text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  currency text NOT NULL DEFAULT 'PKR' CHECK (currency IN ('PKR', 'USD', 'GBP', 'EUR')),
  -- ISO day-of-week numbers (0 = Sunday .. 6 = Saturday) for weekend nights; default Fri (5) & Sat (6).
  weekend_days_json jsonb NOT NULL DEFAULT '[5, 6]'::jsonb,
  tax_bps integer NOT NULL DEFAULT 1600 CHECK (tax_bps BETWEEN 0 AND 4000),
  service_charge_bps integer NOT NULL DEFAULT 500 CHECK (service_charge_bps BETWEEN 0 AND 3000),
  hold_duration_minutes integer NOT NULL DEFAULT 15 CHECK (hold_duration_minutes BETWEEN 5 AND 60),
  is_demonstration_pricing boolean NOT NULL DEFAULT true,
  pricing_disclaimer text NOT NULL DEFAULT 'Demonstration rates shown in PKR for academic and platform evaluation. No real monetary charges are processed.',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO hotel_pricing_config (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

-- 2. Rate Plans & Room Rates (stored strictly in integer minor units — 100 minor units = 1 major unit).
CREATE TABLE IF NOT EXISTS rate_plans (
  id text PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  cancellation_policy text NOT NULL,
  min_advance_days integer NOT NULL DEFAULT 0 CHECK (min_advance_days >= 0),
  min_nights integer NOT NULL DEFAULT 1 CHECK (min_nights >= 1),
  adjustment_bps integer NOT NULL DEFAULT 0 CHECK (adjustment_bps BETWEEN -5000 AND 5000),
  is_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  is_demonstration boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO rate_plans (id, code, name, description, cancellation_policy, min_advance_days, min_nights, adjustment_bps, is_default)
VALUES
  ('flexible-standard', 'FLEX', 'Élaris Flexible Rate', 'Complimentary date modifications and cancellation prior to check-in.', 'Free cancellation up to 24 hours before arrival.', 0, 1, 0, true),
  ('advance-sanctuary', 'ADV14', 'Advance Sanctuary Rate', 'Preferential demonstration rate for guests planning 14 or more days ahead.', 'Free date change up to 7 days prior to check-in.', 14, 1, -1000, false),
  ('weekend-escape', 'WKND', 'Weekend Escape Collection', 'Curated Friday-Saturday sanctuary stay with late checkout priority.', 'Free cancellation up to 48 hours before arrival.', 3, 2, -500, false)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS room_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_type_id text NOT NULL REFERENCES room_types (id) ON DELETE CASCADE,
  rate_plan_id text NOT NULL REFERENCES rate_plans (id) ON DELETE CASCADE,
  currency text NOT NULL DEFAULT 'PKR' CHECK (currency IN ('PKR', 'USD', 'GBP', 'EUR')),
  weekday_nightly_minor bigint NOT NULL CHECK (weekday_nightly_minor > 0),
  weekend_nightly_minor bigint NOT NULL CHECK (weekend_nightly_minor > 0),
  is_active boolean NOT NULL DEFAULT true,
  is_demonstration boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_type_id, rate_plan_id)
);

-- Seed clearly labeled demonstration rates in PKR minor units (paisas: PKR 42,000 = 4200000).
INSERT INTO room_rates (room_type_id, rate_plan_id, currency, weekday_nightly_minor, weekend_nightly_minor)
VALUES
  ('deluxe-king',          'flexible-standard', 'PKR',  4200000,  5000000),
  ('deluxe-twin',          'flexible-standard', 'PKR',  4600000,  5400000),
  ('executive-suite',      'flexible-standard', 'PKR',  7200000,  8600000),
  ('premium-family-suite', 'flexible-standard', 'PKR',  9500000, 11200000),
  ('presidential-suite',   'flexible-standard', 'PKR', 18500000, 21500000)
ON CONFLICT (room_type_id, rate_plan_id) DO NOTHING;

-- 3. Seasonal Rates & Special-Date Rate Calendar Overrides.
CREATE TABLE IF NOT EXISTS seasonal_rates (
  id text PRIMARY KEY,
  name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  multiplier_bps integer NOT NULL CHECK (multiplier_bps BETWEEN 5000 AND 25000),
  room_type_id text REFERENCES room_types (id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  is_demonstration boolean NOT NULL DEFAULT true,
  CONSTRAINT seasonal_dates_valid CHECK (start_date <= end_date)
);

INSERT INTO seasonal_rates (id, name, start_date, end_date, multiplier_bps, room_type_id)
VALUES
  ('winter-gala-2026', 'Winter Gala Collection', '2026-12-20', '2027-01-05', 11500, NULL),
  ('spring-serenity-2027', 'Spring Serenity Season', '2027-03-15', '2027-04-15', 11000, NULL)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS rate_calendar (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_type_id text NOT NULL REFERENCES room_types (id) ON DELETE CASCADE,
  rate_date date NOT NULL,
  currency text NOT NULL DEFAULT 'PKR',
  nightly_minor bigint NOT NULL CHECK (nightly_minor > 0),
  label text,
  is_special_event boolean NOT NULL DEFAULT false,
  UNIQUE (room_type_id, rate_date)
);

CREATE INDEX IF NOT EXISTS rate_calendar_date_idx ON rate_calendar (rate_date, room_type_id);

INSERT INTO rate_calendar (room_type_id, rate_date, currency, nightly_minor, label, is_special_event)
VALUES
  ('presidential-suite', '2026-12-31', 'PKR', 26000000, 'New Year Eve Crown Gala (Demo)', true),
  ('executive-suite',    '2026-12-31', 'PKR', 10500000, 'New Year Eve Gala (Demo)', true)
ON CONFLICT (room_type_id, rate_date) DO NOTHING;

-- 4. Promotions & Offers Engine (server-validated, non-stackable by default, audit-tracked).
CREATE TABLE IF NOT EXISTS promotions (
  id text PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  tagline text NOT NULL,
  description text NOT NULL,
  campaign_type text NOT NULL CHECK (campaign_type IN (
    'welcome', 'card_payment', 'early_booking', 'book_today',
    'extended_stay', 'weekend_escape', 'returning_guest', 'seasonal'
  )),
  discount_type text NOT NULL CHECK (discount_type IN ('percentage', 'fixed_minor')),
  discount_value bigint NOT NULL CHECK (discount_value > 0),
  max_discount_minor bigint CHECK (max_discount_minor IS NULL OR max_discount_minor > 0),
  currency text NOT NULL DEFAULT 'PKR',
  stackable boolean NOT NULL DEFAULT false,
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  max_total_uses integer CHECK (max_total_uses IS NULL OR max_total_uses > 0),
  max_uses_per_guest integer NOT NULL DEFAULT 1 CHECK (max_uses_per_guest BETWEEN 1 AND 50),
  is_active boolean NOT NULL DEFAULT true,
  is_featured boolean NOT NULL DEFAULT false,
  is_demonstration boolean NOT NULL DEFAULT true,
  badge_label text NOT NULL,
  terms_summary text NOT NULL,
  display_order integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS promotion_rules (
  promotion_id text PRIMARY KEY REFERENCES promotions (id) ON DELETE CASCADE,
  min_nights integer NOT NULL DEFAULT 1 CHECK (min_nights >= 1),
  min_advance_days integer NOT NULL DEFAULT 0 CHECK (min_advance_days >= 0),
  first_booking_only boolean NOT NULL DEFAULT false,
  returning_guest_only boolean NOT NULL DEFAULT false,
  same_day_booking_only boolean NOT NULL DEFAULT false,
  weekend_required boolean NOT NULL DEFAULT false,
  eligible_room_type_ids_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  eligible_payment_methods_json jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS promotion_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  promotion_id text NOT NULL REFERENCES promotions (id) ON DELETE RESTRICT,
  guest_user_id text NOT NULL REFERENCES guest_users (id) ON DELETE RESTRICT,
  reservation_id uuid NOT NULL UNIQUE REFERENCES reservations (id) ON DELETE CASCADE,
  discount_minor bigint NOT NULL CHECK (discount_minor >= 0),
  status text NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'released')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS promotion_redemptions_promo_guest_idx
  ON promotion_redemptions (promotion_id, guest_user_id) WHERE status = 'applied';

-- Seed 7 clearly labeled Demonstration Promotional Campaigns.
INSERT INTO promotions (
  id, code, name, tagline, description, campaign_type, discount_type, discount_value,
  max_discount_minor, stackable, valid_from, valid_until, max_total_uses, max_uses_per_guest,
  is_active, is_featured, is_demonstration, badge_label, terms_summary, display_order
) VALUES
  (
    'promo-welcome-10', 'WELCOME10', 'Élaris Welcome Privilege',
    '10% off your first eligible reservation upon joining Élaris.',
    'Create your Élaris guest account and enjoy a 10% welcome privilege on your inaugural stay across any suite category.',
    'welcome', 'percentage', 10, 5000000, false,
    '2026-01-01T00:00:00Z', '2027-12-31T23:59:59Z', 5000, 1,
    true, true, true, 'Welcome Offer · 10% Off',
    'Demonstration offer. Valid once for newly registered guests with no prior confirmed stays. Non-stackable; capped at PKR 50,000.', 1
  ),
  (
    'promo-early-15', 'EARLY15', 'Advance Sanctuary Privilege',
    'Reserve 14+ days in advance and enjoy 15% savings.',
    'Rewarding thoughtful travel planning with preferential suite rates when reserving at least fourteen days before arrival.',
    'early_booking', 'percentage', 15, 7500000, false,
    '2026-01-01T00:00:00Z', '2027-12-31T23:59:59Z', 3000, 5,
    true, false, true, 'Early Booking · 15% Off',
    'Demonstration offer. Requires booking at least 14 days before check-in. Non-stackable; capped at PKR 75,000.', 2
  ),
  (
    'promo-stay3-12', 'STAY3SAVE12', 'Extended Stay Collection',
    'Stay three or more nights and unlock 12% savings.',
    'Linger longer inside our quiet wings and private suites with an automatic 12% reduction on stays of three nights or more.',
    'extended_stay', 'percentage', 12, 7000000, false,
    '2026-01-01T00:00:00Z', '2027-12-31T23:59:59Z', 3000, 5,
    true, false, true, '3+ Nights · 12% Off',
    'Demonstration offer. Minimum 3-night consecutive stay required. Non-stackable; capped at PKR 70,000.', 3
  ),
  (
    'promo-weekend-10', 'WEEKEND10', 'Weekend Escape Privilege',
    'Reserve your Friday–Saturday escape early and save 10%.',
    'Plan your weekend retreat at least 5 days in advance and receive a curated 10% privilege on weekend stays.',
    'weekend_escape', 'percentage', 10, 4500000, false,
    '2026-01-01T00:00:00Z', '2027-12-31T23:59:59Z', 2000, 4,
    true, false, true, 'Weekend Escape · 10% Off',
    'Demonstration offer. Stay must include a configured weekend night (Fri/Sat) booked at least 5 days ahead. Non-stackable.', 4
  ),
  (
    'promo-card-10', 'CARD10', 'Verified Card Checkout Privilege',
    '10% off eligible reservations settled via Verified Sandbox Card.',
    'Activated exclusively when completing checkout through the verified Hosted Card Sandbox adapter (Safepay/PayFast test architecture).',
    'card_payment', 'percentage', 10, 5000000, false,
    '2026-01-01T00:00:00Z', '2027-12-31T23:59:59Z', 5000, 5,
    true, false, true, 'Verified Card · 10% Off',
    'Demonstration offer. Requires Hosted Card Sandbox payment method verification; cannot be used with Pay at Property.', 5
  ),
  (
    'promo-returning-8', 'RETURN8', 'Returning Guest Recognition',
    '8% off every subsequent stay for returning Élaris guests.',
    'Our quiet thank-you to guests who have already reserved or stayed with Élaris Hotels.',
    'returning_guest', 'percentage', 8, 4000000, false,
    '2026-01-01T00:00:00Z', '2027-12-31T23:59:59Z', 5000, 10,
    true, false, true, 'Returning Guest · 8% Off',
    'Demonstration offer. Available automatically to guest accounts with at least one previous non-cancelled booking.', 6
  ),
  (
    'promo-seasonal-winter', 'WINTERLUX', 'Winter Suite Collection',
    'PKR 15,000 savings on Executive, Family & Presidential Suites.',
    'Celebrate the winter season with a fixed PKR 15,000 credit on eligible multi-night suite reservations.',
    'seasonal', 'fixed_minor', 1500000, 1500000, false,
    '2026-11-01T00:00:00Z', '2027-02-28T23:59:59Z', 1000, 2,
    true, false, true, 'Seasonal Suite · PKR 15,000 Off',
    'Demonstration seasonal offer. Valid on Executive, Premium Family, and Presidential Suites for 2+ nights until 28 Feb 2027.', 7
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO promotion_rules (
  promotion_id, min_nights, min_advance_days, first_booking_only, returning_guest_only,
  same_day_booking_only, weekend_required, eligible_room_type_ids_json, eligible_payment_methods_json
) VALUES
  ('promo-welcome-10',      1,  0, true,  false, false, false, '[]'::jsonb, '[]'::jsonb),
  ('promo-early-15',        1, 14, false, false, false, false, '[]'::jsonb, '[]'::jsonb),
  ('promo-stay3-12',        3,  0, false, false, false, false, '[]'::jsonb, '[]'::jsonb),
  ('promo-weekend-10',      1,  5, false, false, false, true,  '[]'::jsonb, '[]'::jsonb),
  ('promo-card-10',         1,  0, false, false, false, false, '[]'::jsonb, '["safepay_sandbox_card"]'::jsonb),
  ('promo-returning-8',     1,  0, false, true,  false, false, '[]'::jsonb, '[]'::jsonb),
  ('promo-seasonal-winter', 2,  0, false, false, false, false, '["executive-suite","premium-family-suite","presidential-suite"]'::jsonb, '[]'::jsonb)
ON CONFLICT (promotion_id) DO NOTHING;

-- 5. Temporary Reservation Holds (GiST-locked so two guests cannot checkout the same room simultaneously).
CREATE TABLE IF NOT EXISTS reservation_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hold_token text NOT NULL UNIQUE,
  guest_user_id text NOT NULL REFERENCES guest_users (id) ON DELETE CASCADE,
  room_id text NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
  room_type_id text NOT NULL REFERENCES room_types (id) ON DELETE CASCADE,
  check_in_date date NOT NULL,
  check_out_date date NOT NULL,
  adults integer NOT NULL CHECK (adults BETWEEN 1 AND 8),
  children integer NOT NULL DEFAULT 0 CHECK (children BETWEEN 0 AND 6),
  special_requests text CHECK (special_requests IS NULL OR length(btrim(special_requests)) <= 1000),
  promotion_id text REFERENCES promotions (id) ON DELETE SET NULL,
  ai_run_id uuid,
  pricing_snapshot_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'converted', 'expired', 'released')),
  expires_at timestamptz NOT NULL,
  converted_reservation_id uuid REFERENCES reservations (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT reservation_hold_dates_valid CHECK (check_in_date < check_out_date),
  CONSTRAINT no_overlapping_active_holds EXCLUDE USING gist (
    room_id WITH =,
    daterange(check_in_date, check_out_date, '[)') WITH &&
  ) WHERE (status = 'active')
);

CREATE INDEX IF NOT EXISTS reservation_holds_guest_active_idx
  ON reservation_holds (guest_user_id, status, expires_at DESC);
CREATE INDEX IF NOT EXISTS reservation_holds_expiry_idx
  ON reservation_holds (expires_at) WHERE status = 'active';

-- 6. Immutable Booking Price Snapshots.
CREATE TABLE IF NOT EXISTS booking_price_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL UNIQUE REFERENCES reservations (id) ON DELETE CASCADE,
  currency text NOT NULL DEFAULT 'PKR',
  nights integer NOT NULL CHECK (nights >= 1),
  nightly_breakdown_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  room_subtotal_minor bigint NOT NULL CHECK (room_subtotal_minor >= 0),
  discount_minor bigint NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  applied_promotion_id text REFERENCES promotions (id) ON DELETE SET NULL,
  applied_promotion_code text,
  tax_minor bigint NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  service_charge_minor bigint NOT NULL DEFAULT 0 CHECK (service_charge_minor >= 0),
  total_minor bigint NOT NULL CHECK (total_minor >= 0),
  is_demonstration_rate boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- 7. Provider-Agnostic Hosted Payment Transactions & Webhook Events (ZERO raw PAN/CVV/OTP).
CREATE TABLE IF NOT EXISTS payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid REFERENCES reservations (id) ON DELETE SET NULL,
  hold_id uuid REFERENCES reservation_holds (id) ON DELETE SET NULL,
  guest_user_id text NOT NULL REFERENCES guest_users (id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('elaris_sandbox_hosted', 'safepay_pk', 'pay_at_property_demo')),
  method text NOT NULL CHECK (method IN (
    'pay_at_property_demo', 'safepay_sandbox_card', 'safepay_sandbox_wallet', 'safepay_sandbox_raast'
  )),
  idempotency_key text NOT NULL UNIQUE,
  provider_reference text NOT NULL UNIQUE,
  checkout_session_token text NOT NULL UNIQUE,
  currency text NOT NULL DEFAULT 'PKR',
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  status text NOT NULL DEFAULT 'initiated' CHECK (status IN (
    'initiated', 'pending_webhook', 'authorized', 'captured', 'failed', 'expired', 'refunded', 'cancelled'
  )),
  masked_label text,
  failure_reason text,
  is_test_mode boolean NOT NULL DEFAULT true,
  refunded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS payment_transactions_guest_idx ON payment_transactions (guest_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS payment_transactions_res_idx ON payment_transactions (reservation_id) WHERE reservation_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payment_transactions_hold_idx ON payment_transactions (hold_id) WHERE hold_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES payment_transactions (id) ON DELETE CASCADE,
  provider text NOT NULL,
  provider_event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  signature_verified boolean NOT NULL DEFAULT false,
  payload_redacted_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS payment_events_tx_idx ON payment_events (transaction_id, processed_at DESC);

-- 8. Additive extensions to `reservations` and `guest_profiles`.
ALTER TABLE reservations
  ADD COLUMN IF NOT EXISTS promotion_id text REFERENCES promotions (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS total_minor bigint,
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'PKR',
  ADD COLUMN IF NOT EXISTS hold_id uuid REFERENCES reservation_holds (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS pass_signature text;

-- Widen payment_mode / payment_status checks idempotently to support hosted sandbox adapters while keeping old values valid.
ALTER TABLE reservations DROP CONSTRAINT IF EXISTS reservations_payment_mode_check;
ALTER TABLE reservations ADD CONSTRAINT reservations_payment_mode_check
  CHECK (payment_mode IN (
    'pay_at_property_demo', 'sandbox_card',
    'safepay_sandbox_card', 'safepay_sandbox_wallet', 'safepay_sandbox_raast'
  ));

ALTER TABLE reservations DROP CONSTRAINT IF EXISTS reservations_payment_status_check;
ALTER TABLE reservations ADD CONSTRAINT reservations_payment_status_check
  CHECK (payment_status IN (
    'not_required', 'pending', 'authorized_demo', 'captured_demo', 'refunded_demo', 'failed_demo'
  ));

ALTER TABLE guest_profiles
  ADD COLUMN IF NOT EXISTS marketing_opt_in boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS favorite_room_type_ids_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS recently_viewed_slugs_json jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 9. Cross-Table Overlap Prevention Triggers (guarantees reservations <-> reservation_holds can NEVER overlap).
CREATE OR REPLACE FUNCTION elaris_prevent_hold_over_reservation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'active' AND NEW.expires_at > now() THEN
    PERFORM 1 FROM rooms WHERE id = NEW.room_id FOR UPDATE;
    IF EXISTS (
      SELECT 1 FROM reservations r
      WHERE r.room_id = NEW.room_id
        AND r.status IN ('pending', 'confirmed', 'checked_in')
        AND daterange(r.check_in_date, r.check_out_date, '[)') && daterange(NEW.check_in_date, NEW.check_out_date, '[)')
    ) THEN
      RAISE EXCEPTION 'Cannot place active hold overlapping an active reservation on room %', NEW.room_id
        USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_elaris_hold_no_reservation_overlap ON reservation_holds;
CREATE TRIGGER trg_elaris_hold_no_reservation_overlap
  BEFORE INSERT OR UPDATE ON reservation_holds
  FOR EACH ROW
  EXECUTE FUNCTION elaris_prevent_hold_over_reservation();

CREATE OR REPLACE FUNCTION elaris_prevent_reservation_over_foreign_hold()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IN ('pending', 'confirmed', 'checked_in') THEN
    PERFORM 1 FROM rooms WHERE id = NEW.room_id FOR UPDATE;
    IF EXISTS (
      SELECT 1 FROM reservation_holds h
      WHERE h.room_id = NEW.room_id
        AND h.status = 'active'
        AND h.expires_at > now()
        AND h.id IS DISTINCT FROM NEW.hold_id
        AND h.guest_user_id <> NEW.guest_user_id
        AND daterange(h.check_in_date, h.check_out_date, '[)') && daterange(NEW.check_in_date, NEW.check_out_date, '[)')
    ) THEN
      RAISE EXCEPTION 'Cannot confirm reservation overlapping another guest''s active hold on room %', NEW.room_id
        USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_elaris_reservation_no_hold_overlap ON reservations;
CREATE TRIGGER trg_elaris_reservation_no_hold_overlap
  BEFORE INSERT OR UPDATE ON reservations
  FOR EACH ROW
  EXECUTE FUNCTION elaris_prevent_reservation_over_foreign_hold();

