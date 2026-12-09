SELECT pg_advisory_xact_lock(hashtext('left-behind-box.setup'));

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS rooms (
  id text PRIMARY KEY,
  label text NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS guest_stays (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  room_id text NOT NULL REFERENCES rooms (id),
  guest_name text NOT NULL CHECK (length(btrim(guest_name)) BETWEEN 1 AND 120),
  guest_email text NOT NULL CHECK (length(btrim(guest_email)) BETWEEN 1 AND 254),
  check_in timestamp(0) NOT NULL,
  checkout timestamp(0) NOT NULL,
  CONSTRAINT stay_dates_in_order CHECK (check_in < checkout),
  CONSTRAINT stay_id_and_room UNIQUE (id, room_id),
  CONSTRAINT no_overlapping_room_stays EXCLUDE USING gist (
    room_id WITH =,
    tsrange(check_in, checkout, '[)') WITH &&
  )
);

CREATE TABLE IF NOT EXISTS found_items (
  item_number bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id text GENERATED ALWAYS AS (
    'LF-' || lpad(item_number::text, greatest(4, length(item_number::text)), '0')
  ) STORED UNIQUE,
  category text NOT NULL,
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 1000),
  found_at timestamp(0) NOT NULL,
  room_id text REFERENCES rooms (id),
  shelf text NOT NULL CHECK (length(btrim(shelf)) BETWEEN 1 AND 120),
  stay_id text,
  legacy_id text,
  legacy_key text UNIQUE,
  CONSTRAINT item_stay_requires_room CHECK (stay_id IS NULL OR room_id IS NOT NULL),
  CONSTRAINT item_stay_matches_room FOREIGN KEY (stay_id, room_id)
    REFERENCES guest_stays (id, room_id)
);
