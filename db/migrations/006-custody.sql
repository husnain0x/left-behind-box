CREATE TABLE IF NOT EXISTS hotel_hold_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  hold_days integer NOT NULL CHECK (hold_days BETWEEN 1 AND 365)
);
INSERT INTO hotel_hold_settings (singleton, hold_days) VALUES (true, 30) ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION hotel_time_zone() RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT 'Asia/Karachi'::text $$;

ALTER TABLE found_items ADD COLUMN IF NOT EXISTS hold_until timestamptz;
ALTER TABLE found_items ADD COLUMN IF NOT EXISTS donated_at timestamptz;

UPDATE found_items SET hold_until = (found_at + interval '30 days') AT TIME ZONE hotel_time_zone()
WHERE hold_until IS NULL;

ALTER TABLE found_items ALTER COLUMN hold_until SET NOT NULL;

CREATE OR REPLACE FUNCTION set_item_hold_deadline() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.hold_until IS NULL THEN
    NEW.hold_until := (NEW.found_at + make_interval(days => (
      SELECT hold_days FROM hotel_hold_settings WHERE singleton
    ))) AT TIME ZONE hotel_time_zone();
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE TRIGGER found_items_set_hold_deadline BEFORE INSERT ON found_items
FOR EACH ROW EXECUTE FUNCTION set_item_hold_deadline();

CREATE TABLE IF NOT EXISTS item_hold_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id text NOT NULL REFERENCES found_items (id) ON DELETE CASCADE,
  manager_id text REFERENCES staff_users (id) ON DELETE SET NULL,
  manager_name text NOT NULL,
  recorded_at timestamptz NOT NULL,
  decision text NOT NULL CHECK (decision IN ('extended', 'donated')),
  details text NOT NULL,
  new_deadline timestamptz,
  CHECK ((decision = 'extended') = (new_deadline IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS item_hold_events_item_idx ON item_hold_events (item_id, recorded_at);
CREATE UNIQUE INDEX IF NOT EXISTS one_donation_per_item ON item_hold_events (item_id) WHERE decision = 'donated';

CREATE OR REPLACE VIEW item_custody AS
SELECT i.id, i.hold_until, r.pickup_deadline,
  CASE
    WHEN i.donated_at IS NOT NULL OR h.recorded_at IS NOT NULL THEN NULL
    WHEN r.decision = 'approved' THEN 'pickup'
    WHEN c.id IS NOT NULL AND r.decision IS NULL THEN 'claims'
    WHEN i.hold_until <= statement_timestamp() THEN 'donation'
    WHEN i.hold_until <= statement_timestamp() + interval '168 hours' THEN 'expiring'
  END AS bucket,
  CASE
    WHEN i.donated_at IS NOT NULL OR h.recorded_at IS NOT NULL THEN NULL
    WHEN r.decision = 'approved' THEN CASE WHEN r.pickup_deadline > statement_timestamp() THEN r.pickup_deadline END
    WHEN c.id IS NOT NULL AND r.decision IS NULL THEN NULL
    WHEN i.hold_until > statement_timestamp() + interval '168 hours' THEN i.hold_until - interval '168 hours'
    WHEN i.hold_until > statement_timestamp() THEN i.hold_until
  END AS next_transition
FROM found_items i
LEFT JOIN guest_claims c ON c.item_id = i.id
LEFT JOIN claim_reviews r ON r.item_id = i.id
LEFT JOIN claim_handovers h ON h.item_id = i.id;
