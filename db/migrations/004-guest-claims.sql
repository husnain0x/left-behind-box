CREATE TABLE IF NOT EXISTS claim_invitations (
  item_id text PRIMARY KEY REFERENCES found_items (id) ON DELETE CASCADE,
  nonce uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  recipient text NOT NULL,
  sender text NOT NULL,
  origin text NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  delivery text NOT NULL DEFAULT 'pending' CHECK (delivery IN ('pending', 'sent', 'failed')),
  message_id text
);

CREATE TABLE IF NOT EXISTS guest_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id text NOT NULL UNIQUE REFERENCES claim_invitations (item_id) ON DELETE CASCADE,
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 2000),
  submitted_at timestamptz NOT NULL DEFAULT now()
);
