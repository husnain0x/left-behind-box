CREATE TABLE IF NOT EXISTS lost_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_name text NOT NULL CHECK (length(btrim(guest_name)) BETWEEN 1 AND 120),
  guest_email text NOT NULL CHECK (length(btrim(guest_email)) BETWEEN 3 AND 254),
  category text NOT NULL,
  lost_on date NOT NULL,
  location text NOT NULL CHECK (length(btrim(location)) BETWEEN 1 AND 120),
  description text NOT NULL CHECK (length(description) <= 1000),
  submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  matched_item_id text REFERENCES found_items (id),
  matched_by text REFERENCES staff_users (id) ON DELETE SET NULL,
  matched_at timestamptz,
  CHECK ((matched_item_id IS NULL) = (matched_at IS NULL))
);

CREATE INDEX IF NOT EXISTS lost_reports_item_idx ON lost_reports (matched_item_id);
