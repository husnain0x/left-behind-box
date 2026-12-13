-- Migration 011: Élaris Hotels Platform — Isolated Guest Auth, Room Catalogue,
-- Deterministic Anti-Double-Booking Reservations, Reservation <-> Left-Behind Box
-- Stay Bridge, Level 3 AI Reservation Engine Persistence, and Guest Notifications.
-- Strictly additive & idempotent; preserves all existing Left-Behind Box tables,
-- staff accounts, roles, rooms (101, 204, 307, 408), stays, items, and AI history.

-- 1. Isolated Better Auth tables for Hotel Guests (separate from staff_users / staff_sessions).
CREATE TABLE IF NOT EXISTS guest_users (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  "emailVerified" boolean NOT NULL DEFAULT false,
  image text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS guest_sessions (
  id text PRIMARY KEY,
  token text NOT NULL UNIQUE,
  "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  "ipAddress" text,
  "userAgent" text,
  "userId" text NOT NULL REFERENCES guest_users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS guest_accounts (
  id text PRIMARY KEY,
  "accountId" text NOT NULL,
  "providerId" text NOT NULL,
  "userId" text NOT NULL REFERENCES guest_users (id) ON DELETE CASCADE,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  scope text,
  password text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("providerId", "accountId")
);

CREATE TABLE IF NOT EXISTS guest_verifications (
  id text PRIMARY KEY,
  identifier text NOT NULL,
  value text NOT NULL,
  "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS guest_sessions_user_idx ON guest_sessions ("userId");
CREATE INDEX IF NOT EXISTS guest_accounts_user_idx ON guest_accounts ("userId");
CREATE INDEX IF NOT EXISTS guest_verifications_identifier_idx ON guest_verifications (identifier);

CREATE TABLE IF NOT EXISTS guest_profiles (
  guest_user_id text PRIMARY KEY REFERENCES guest_users (id) ON DELETE CASCADE,
  phone text CHECK (phone IS NULL OR length(btrim(phone)) <= 32),
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'ur', 'ur-Latn')),
  bed_preference text CHECK (bed_preference IS NULL OR bed_preference IN ('king', 'twin', 'suite', 'no_preference')),
  floor_preference text CHECK (floor_preference IS NULL OR floor_preference IN ('high', 'mid', 'low', 'no_preference')),
  quiet_room_preferred boolean NOT NULL DEFAULT false,
  accessibility_notes text CHECK (accessibility_notes IS NULL OR length(btrim(accessibility_notes)) <= 300),
  terms_accepted_at timestamptz NOT NULL DEFAULT now(),
  ai_daily_limit integer NOT NULL DEFAULT 25 CHECK (ai_daily_limit BETWEEN 1 AND 200),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS guest_password_resets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_user_id text NOT NULL REFERENCES guest_users (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS guest_password_resets_user_idx ON guest_password_resets (guest_user_id, created_at DESC);

-- 2. Room Types & Imagery Catalogue.
CREATE TABLE IF NOT EXISTS room_types (
  id text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  subtitle text NOT NULL,
  description text NOT NULL,
  bed_configuration text NOT NULL,
  max_adults integer NOT NULL CHECK (max_adults BETWEEN 1 AND 8),
  max_children integer NOT NULL DEFAULT 0 CHECK (max_children BETWEEN 0 AND 6),
  max_occupancy integer NOT NULL CHECK (max_occupancy BETWEEN 1 AND 10),
  size_sqm integer NOT NULL CHECK (size_sqm BETWEEN 20 AND 500),
  amenities_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  accessibility_features_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  hero_image text NOT NULL,
  display_order integer NOT NULL DEFAULT 1,
  rate_notice text NOT NULL DEFAULT 'Demonstration booking — rate confirmed at property (no online charge)',
  embedding_json jsonb,
  embedding_model text,
  embedding_text_hash text,
  embedding_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS room_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_type_id text NOT NULL REFERENCES room_types (id) ON DELETE CASCADE,
  image_url text NOT NULL,
  alt_text text NOT NULL,
  caption text,
  sort_order integer NOT NULL DEFAULT 1,
  UNIQUE (room_type_id, sort_order)
);

-- Seed 5 luxury Élaris Hotels demonstration room types idempotently.
INSERT INTO room_types (
  id, slug, name, subtitle, description, bed_configuration,
  max_adults, max_children, max_occupancy, size_sqm,
  amenities_json, accessibility_features_json, hero_image, display_order
) VALUES
(
  'deluxe-king',
  'deluxe-king-room',
  'Deluxe King Room',
  'Architectural Serenity & Warm Gold Accents',
  'An intimate sanctuary framed in charcoal walnut paneling, brushed metallic gold fixtures, and crisp warm-ivory linens. Engineered acoustic insulation and concealed cove lighting make it ideal for solo executives or couples seeking calm refinement.',
  '1 King Bed',
  2, 1, 2, 42,
  '["Acoustic soundproofing","King-size artisanal mattress","Rainfall marble shower","Dedicated executive desk","High-speed fiber Wi-Fi","Curated espresso bar","Smart blackout drapery","24-hour in-room dining"]'::jsonb,
  '["Step-free entrance available on select floors","Wide 92cm bathroom doorway option","Visual doorbell & alarm alert"]'::jsonb,
  '/images/elaris/room-deluxe-king.webp',
  1
),
(
  'deluxe-twin',
  'deluxe-twin-room',
  'Deluxe Twin Room',
  'Tailored Dual Comfort in Obsidian & Ivory',
  'Thoughtfully proportioned for colleagues, friends, or traveling companions, featuring two bespoke twin beds dressed in high-thread-count ivory cotton, twin marble vanity basins, and warm bronze bedside pendant lighting.',
  '2 Twin Beds',
  2, 1, 3, 46,
  '["Two custom twin beds","Dual marble vanity","High-speed fiber Wi-Fi","Acoustic wall treatments","Curated tea & espresso station","Walk-in rainfall shower","Smart climate control","24-hour concierge"]'::jsonb,
  '["Lowered light & drapery switches","Handheld adjustable shower wand"]'::jsonb,
  '/images/elaris/room-deluxe-twin.webp',
  2
),
(
  'executive-suite',
  'executive-suite',
  'Executive Suite',
  'High-Floor Skyline Views & Private Salon',
  'Elevated on our upper floors, the Executive Suite pairs a tranquil king bedroom with an architectural living salon overlooking the illuminated city skyline. Includes quiet-wing placement, executive lounge privileges, and seamless workspace ergonomics.',
  '1 King Bed + Salon Lounge',
  2, 2, 3, 68,
  '["Panoramic skyline windows","Separate private living salon","Quiet high-floor wing","Executive lounge privileges","King bed with pillow menu","Deep soaking tub & rain shower","Dedicated ergonomic workstation","Express check-in & late checkout priority"]'::jsonb,
  '["Elevator proximity on request","Roll-in shower configuration available"]'::jsonb,
  '/images/elaris/room-executive-suite.webp',
  3
),
(
  'premium-family-suite',
  'premium-family-suite',
  'Premium Family Suite',
  'Generous Multi-Guest Sanctuary for Effortless Stays',
  'Designed for families and small groups who refuse to compromise on atmosphere. Combines a primary king sanctuary with a spacious adjoining twin sleeping alcove, generous dining seating, and thoughtful sound separation.',
  '1 King Bed + 2 Twin Beds',
  4, 2, 5, 92,
  '["Primary king bedroom + twin sleeping area","Two full marble bathrooms","Generous family lounge & dining table","Acoustic door separation","Complimentary crib or rollaway on request","High-speed fiber Wi-Fi","Smart entertainment system","Dedicated family concierge"]'::jsonb,
  '["Step-free suite layout","Wide circulation paths","Accessible bathroom grab rails"]'::jsonb,
  '/images/elaris/room-family-suite.webp',
  4
),
(
  'presidential-suite',
  'presidential-suite',
  'Presidential Suite',
  'Our Pinnacle Penthouse Residence',
  'Occupying our crown floor, the Presidential Suite unites double-height bronze marble architecture, a grand entertaining salon, private dining for six, panoramic twilight skyline views, and dedicated personal concierge service.',
  '1 Grand King Bed + Private Residence Salon',
  4, 2, 4, 155,
  '["Crown-floor panoramic skyline terrace","Grand entertaining salon & dining for 6","Private pantry & sommelier cellar","Sculptural marble spa bathroom","Personal 24-hour butler & concierge","Ultra-quiet private elevator foyer","Executive lounge & spa suite access","Priority private arrival transfer coordination"]'::jsonb,
  '["Private elevator foyer access","Step-free residence floorplan","Roll-in spa rain shower"]'::jsonb,
  '/images/elaris/room-presidential-suite.webp',
  5
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO room_images (room_type_id, image_url, alt_text, caption, sort_order) VALUES
  ('deluxe-king', '/images/elaris/room-deluxe-king.webp', 'Élaris Deluxe King Room with warm gold cove lighting', 'Signature king sanctuary with dark walnut paneling', 1),
  ('deluxe-king', '/images/elaris/hero-lobby.webp', 'Élaris Hotels grand marble lobby corridor', 'Arrival through the obsidian and crystal chandelier gallery', 2),
  ('deluxe-king', '/images/elaris/facility-spa-pool.webp', 'Élaris thermal spa and heated indoor pool', 'Complimentary guest access to the thermal sanctuary', 3),
  ('deluxe-twin', '/images/elaris/room-deluxe-twin.webp', 'Élaris Deluxe Twin Room with bespoke ivory linens', 'Two tailored twin beds with brushed brass bedside sconces', 1),
  ('deluxe-twin', '/images/elaris/facility-dining.webp', 'Élaris fine dining restaurant with warm gold table lamps', 'Evening dining at Lumière, our signature restaurant', 2),
  ('executive-suite', '/images/elaris/room-executive-suite.webp', 'Élaris Executive Suite overlooking city skyline at night', 'High-floor private salon framed by panoramic glass', 1),
  ('executive-suite', '/images/elaris/room-deluxe-king.webp', 'Élaris Executive Suite king bedroom sanctuary', 'Acoustically insulated king bedroom retreat', 2),
  ('executive-suite', '/images/elaris/facility-dining.webp', 'Élaris signature dining lounge', 'Executive culinary privileges throughout your stay', 3),
  ('premium-family-suite', '/images/elaris/room-family-suite.webp', 'Élaris Premium Family Suite living area and king bed', 'Expansive multi-guest layout with serene warm lighting', 1),
  ('premium-family-suite', '/images/elaris/room-deluxe-twin.webp', 'Adjoining twin sleeping sanctuary in the Family Suite', 'Dedicated adjoining twin sleeping space for family privacy', 2),
  ('premium-family-suite', '/images/elaris/facility-spa-pool.webp', 'Élaris indoor heated pool', 'All-season indoor thermal pool access', 3),
  ('presidential-suite', '/images/elaris/room-presidential-suite.webp', 'Élaris Presidential Suite grand marble salon', 'Double-height bronze marble salon on the crown floor', 1),
  ('presidential-suite', '/images/elaris/room-executive-suite.webp', 'Presidential Suite evening skyline lounge', 'Panoramic twilight views above the city', 2),
  ('presidential-suite', '/images/elaris/facility-spa-pool.webp', 'Élaris private thermal sanctuary', 'Priority spa and wellness sanctuary access', 3)
ON CONFLICT (room_type_id, sort_order) DO NOTHING;

-- 3. Extend existing `rooms` table in-place (preserving 101, 204, 307, 408 and all FKs).
ALTER TABLE rooms
  ADD COLUMN IF NOT EXISTS room_type_id text REFERENCES room_types (id),
  ADD COLUMN IF NOT EXISTS floor integer NOT NULL DEFAULT 1 CHECK (floor BETWEEN 1 AND 99),
  ADD COLUMN IF NOT EXISTS wing text NOT NULL DEFAULT 'Main Wing',
  ADD COLUMN IF NOT EXISTS view_type text NOT NULL DEFAULT 'City View',
  ADD COLUMN IF NOT EXISTS is_quiet_zone boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_accessible boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS operational_status text NOT NULL DEFAULT 'available'
    CHECK (operational_status IN ('available', 'maintenance', 'out_of_service')),
  ADD COLUMN IF NOT EXISTS is_reservable boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS housekeeping_status text NOT NULL DEFAULT 'inspected'
    CHECK (housekeeping_status IN ('inspected', 'clean', 'turnover', 'occupied')),
  ADD COLUMN IF NOT EXISTS notes text;

-- Map existing rooms safely only when room_type_id is not yet set.
UPDATE rooms SET room_type_id = 'deluxe-king', floor = 1, wing = 'Garden Wing', view_type = 'Courtyard Garden', is_quiet_zone = false, is_accessible = true
WHERE id = '101' AND room_type_id IS NULL;

UPDATE rooms SET room_type_id = 'deluxe-twin', floor = 2, wing = 'East Wing', view_type = 'Avenue View', is_quiet_zone = false, is_accessible = false
WHERE id = '204' AND room_type_id IS NULL;

UPDATE rooms SET room_type_id = 'deluxe-king', floor = 3, wing = 'Quiet Wing', view_type = 'City View', is_quiet_zone = true, is_accessible = false
WHERE id = '307' AND room_type_id IS NULL;

UPDATE rooms SET room_type_id = 'executive-suite', floor = 4, wing = 'Quiet Wing', view_type = 'Skyline View', is_quiet_zone = true, is_accessible = false
WHERE id = '408' AND room_type_id IS NULL;

-- Add additional luxury rooms so all 5 room types have real bookable inventory.
INSERT INTO rooms (id, label, room_type_id, floor, wing, view_type, is_quiet_zone, is_accessible, operational_status, is_reservable) VALUES
  ('501', 'Suite 501', 'executive-suite', 5, 'Skyline Wing', 'Panoramic Skyline', true, false, 'available', true),
  ('502', 'Suite 502', 'executive-suite', 5, 'Quiet Wing', 'City Skyline', true, true, 'available', true),
  ('601', 'Suite 601', 'premium-family-suite', 6, 'Family Wing', 'City & Garden View', false, true, 'available', true),
  ('602', 'Suite 602', 'premium-family-suite', 6, 'Quiet Wing', 'Skyline View', true, false, 'available', true),
  ('702', 'Room 702', 'deluxe-twin', 7, 'Quiet Wing', 'High-Floor Skyline', true, false, 'available', true),
  ('801', 'Room 801', 'deluxe-king', 8, 'Quiet Wing', 'High-Floor Panoramic', true, false, 'available', true),
  ('901', 'Penthouse 901', 'presidential-suite', 9, 'Crown Floor', '360° Panoramic Skyline', true, true, 'available', true)
ON CONFLICT (id) DO NOTHING;

CREATE INDEX IF NOT EXISTS rooms_type_status_idx ON rooms (room_type_id, operational_status, is_reservable);

-- 4. Room Maintenance / Operational Blocks (prevents booking blocked date ranges).
CREATE TABLE IF NOT EXISTS room_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id text NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 2 AND 240),
  created_by text REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT room_block_dates_in_order CHECK (start_date < end_date)
);

CREATE INDEX IF NOT EXISTS room_blocks_room_range_idx
  ON room_blocks USING gist (room_id, daterange(start_date, end_date, '[)'));

-- 5. Deterministic Reservations with PostgreSQL Anti-Double-Booking Exclusion Constraint.
CREATE TABLE IF NOT EXISTS reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_reference text NOT NULL UNIQUE,
  guest_user_id text NOT NULL REFERENCES guest_users (id) ON DELETE RESTRICT,
  room_id text NOT NULL REFERENCES rooms (id) ON DELETE RESTRICT,
  room_type_id text NOT NULL REFERENCES room_types (id) ON DELETE RESTRICT,
  check_in_date date NOT NULL,
  check_out_date date NOT NULL,
  adults integer NOT NULL CHECK (adults BETWEEN 1 AND 8),
  children integer NOT NULL DEFAULT 0 CHECK (children BETWEEN 0 AND 6),
  special_requests text CHECK (special_requests IS NULL OR length(btrim(special_requests)) <= 1000),
  status text NOT NULL DEFAULT 'confirmed'
    CHECK (status IN ('pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'expired', 'no_show')),
  payment_mode text NOT NULL DEFAULT 'pay_at_property_demo'
    CHECK (payment_mode IN ('pay_at_property_demo', 'sandbox_card')),
  payment_status text NOT NULL DEFAULT 'not_required'
    CHECK (payment_status IN ('not_required', 'pending', 'authorized_demo', 'refunded_demo', 'failed_demo')),
  ai_run_id uuid,
  stay_id text REFERENCES guest_stays (id) ON DELETE SET NULL,
  checked_in_at timestamptz,
  checked_in_by text REFERENCES staff_users (id) ON DELETE SET NULL,
  checked_out_at timestamptz,
  checked_out_by text REFERENCES staff_users (id) ON DELETE SET NULL,
  cancelled_at timestamptz,
  cancellation_reason text CHECK (cancellation_reason IS NULL OR length(btrim(cancellation_reason)) <= 300),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reservation_dates_in_order CHECK (check_in_date < check_out_date),
  CONSTRAINT no_overlapping_active_reservations EXCLUDE USING gist (
    room_id WITH =,
    daterange(check_in_date, check_out_date, '[)') WITH &&
  ) WHERE (status IN ('pending', 'confirmed', 'checked_in'))
);

CREATE INDEX IF NOT EXISTS reservations_guest_created_idx ON reservations (guest_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS reservations_status_dates_idx ON reservations (status, check_in_date, check_out_date);
CREATE INDEX IF NOT EXISTS reservations_room_dates_idx ON reservations (room_id, check_in_date, check_out_date);

CREATE TABLE IF NOT EXISTS reservation_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES reservations (id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  actor_type text NOT NULL CHECK (actor_type IN ('guest', 'staff', 'system')),
  actor_id text,
  actor_name text NOT NULL,
  note text CHECK (note IS NULL OR length(btrim(note)) <= 500),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS reservation_history_res_idx ON reservation_status_history (reservation_id, created_at DESC);

-- 6. Connect Reservations <-> Left-Behind Box (`guest_stays` & `lost_reports` extensions).
ALTER TABLE guest_stays
  ADD COLUMN IF NOT EXISTS reservation_id uuid REFERENCES reservations (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS guest_user_id text REFERENCES guest_users (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual', 'reservation_checkin'));

CREATE UNIQUE INDEX IF NOT EXISTS guest_stays_reservation_unique_idx
  ON guest_stays (reservation_id) WHERE reservation_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS guest_stays_guest_user_idx
  ON guest_stays (guest_user_id) WHERE guest_user_id IS NOT NULL;

ALTER TABLE lost_reports
  ADD COLUMN IF NOT EXISTS guest_user_id text REFERENCES guest_users (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS stay_id text REFERENCES guest_stays (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS lost_reports_guest_user_idx
  ON lost_reports (guest_user_id, submitted_at DESC) WHERE guest_user_id IS NOT NULL;

-- 7. Level 3 AI Reservation Engine Persistence & Usage Limits.
CREATE TABLE IF NOT EXISTS ai_reservation_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_user_id text REFERENCES guest_users (id) ON DELETE SET NULL,
  visitor_key text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE IF NOT EXISTS ai_reservation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid REFERENCES ai_reservation_sessions (id) ON DELETE SET NULL,
  guest_user_id text REFERENCES guest_users (id) ON DELETE SET NULL,
  prompt_text text NOT NULL,
  extracted_requirements_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  mode text NOT NULL CHECK (mode IN ('ai', 'manual_fallback')),
  status text NOT NULL CHECK (status IN ('recommendations_ready', 'clarification_needed', 'no_availability', 'fallback_only')),
  provider text NOT NULL,
  model_name text NOT NULL,
  embedding_model text,
  retrieval_mode text NOT NULL DEFAULT 'deterministic-sql',
  prompt_version text NOT NULL,
  retrieved_room_ids_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  recommendations_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  alternatives_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  clarifying_question text,
  prompt_injection_flagged boolean NOT NULL DEFAULT false,
  fallback_reason text,
  latency_ms integer NOT NULL DEFAULT 0,
  token_usage_json jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS ai_reservation_runs_guest_idx ON ai_reservation_runs (guest_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_reservation_runs_session_idx ON ai_reservation_runs (session_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_guest_usage_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_key text NOT NULL,
  run_id uuid REFERENCES ai_reservation_runs (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS ai_guest_usage_log_actor_day_idx ON ai_guest_usage_log (actor_key, created_at DESC);

-- 8. Guest In-App Notifications.
CREATE TABLE IF NOT EXISTS guest_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_user_id text NOT NULL REFERENCES guest_users (id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('reservation', 'checkin', 'checkout', 'lost_and_found', 'account')),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 1000),
  action_href text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS guest_notifications_user_idx ON guest_notifications (guest_user_id, created_at DESC);
