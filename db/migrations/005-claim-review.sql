ALTER TABLE found_items ADD COLUMN IF NOT EXISTS logged_at timestamptz;
ALTER TABLE found_items ALTER COLUMN logged_at SET DEFAULT now();

CREATE TABLE IF NOT EXISTS claim_reviews (
  item_id text PRIMARY KEY REFERENCES guest_claims (item_id) ON DELETE CASCADE,
  decision text NOT NULL CHECK (decision IN ('approved', 'declined')),
  reviewer_id text REFERENCES staff_users (id) ON DELETE SET NULL,
  reviewer_name text NOT NULL,
  decided_at timestamptz NOT NULL,
  pickup_location text,
  pickup_instructions text,
  pickup_deadline timestamptz,
  email_status text NOT NULL DEFAULT 'unsent' CHECK (email_status IN ('unsent', 'failed', 'uncertain', 'accepted')),
  email_first_attempt timestamptz,
  email_updated_at timestamptz,
  email_sender text,
  email_message_id text,
  CHECK ((decision = 'approved') = (pickup_deadline IS NOT NULL AND pickup_location IS NOT NULL AND pickup_instructions IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS claim_handovers (
  item_id text PRIMARY KEY REFERENCES claim_reviews (item_id) ON DELETE CASCADE,
  method text NOT NULL CHECK (method IN ('pickup', 'shipment')),
  staff_id text REFERENCES staff_users (id) ON DELETE SET NULL,
  staff_name text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  recipient text,
  carrier text,
  tracking text,
  CHECK ((method = 'pickup' AND recipient IS NOT NULL AND carrier IS NULL AND tracking IS NULL)
      OR (method = 'shipment' AND recipient IS NULL AND carrier IS NOT NULL AND tracking IS NOT NULL))
);
