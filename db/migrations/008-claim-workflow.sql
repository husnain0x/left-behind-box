-- Preserve the original tokens, review metadata, and single physical handover per item.
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='guest_claims'::regclass AND attname='claimant_key' AND NOT attisdropped) THEN
    ALTER TABLE claim_invitations ADD COLUMN legacy_link boolean NOT NULL DEFAULT false;
    UPDATE claim_invitations n SET legacy_link=true
      WHERE EXISTS (SELECT 1 FROM claim_reviews r WHERE r.item_id=n.item_id);
    ALTER TABLE claim_invitations ADD COLUMN claimant_key text
      GENERATED ALWAYS AS (lower(btrim(recipient))) STORED;

    ALTER TABLE guest_claims ADD COLUMN claimant_key text;
    ALTER TABLE claim_reviews ADD COLUMN claim_id uuid;
    ALTER TABLE claim_handovers ADD COLUMN claim_id uuid;
    UPDATE guest_claims c SET claimant_key=n.claimant_key FROM claim_invitations n WHERE n.item_id=c.item_id;
    UPDATE claim_reviews r SET claim_id=c.id FROM guest_claims c WHERE c.item_id=r.item_id;
    UPDATE claim_handovers h SET claim_id=r.claim_id FROM claim_reviews r WHERE r.item_id=h.item_id;

    ALTER TABLE claim_handovers DROP CONSTRAINT claim_handovers_item_id_fkey;
    ALTER TABLE claim_reviews DROP CONSTRAINT claim_reviews_item_id_fkey;
    ALTER TABLE guest_claims DROP CONSTRAINT guest_claims_item_id_fkey, DROP CONSTRAINT guest_claims_item_id_key;
    ALTER TABLE claim_invitations DROP CONSTRAINT claim_invitations_pkey, DROP CONSTRAINT claim_invitations_nonce_key;
    ALTER TABLE claim_invitations ADD PRIMARY KEY (nonce);
    ALTER TABLE guest_claims ALTER COLUMN claimant_key SET NOT NULL,
      ADD FOREIGN KEY (item_id) REFERENCES found_items(id) ON DELETE CASCADE,
      ADD UNIQUE (item_id, claimant_key), ADD UNIQUE (id, item_id);
    ALTER TABLE claim_reviews DROP CONSTRAINT claim_reviews_pkey,
      ALTER COLUMN claim_id SET NOT NULL, ADD PRIMARY KEY (claim_id), ADD UNIQUE (claim_id, item_id),
      ADD FOREIGN KEY (claim_id, item_id) REFERENCES guest_claims(id, item_id) ON DELETE CASCADE;
    ALTER TABLE claim_handovers ALTER COLUMN claim_id SET NOT NULL,
      ADD FOREIGN KEY (claim_id, item_id) REFERENCES claim_reviews(claim_id, item_id) ON DELETE CASCADE;
  END IF;
END
$migration$;

CREATE INDEX IF NOT EXISTS claim_links_item_claimant_idx ON claim_invitations (item_id, claimant_key, expires_at DESC);
ALTER TABLE claim_invitations ALTER COLUMN expires_at SET DEFAULT (clock_timestamp() + interval '24 hours');
CREATE INDEX IF NOT EXISTS claim_reviews_item_idx ON claim_reviews (item_id);
ALTER TABLE claim_handovers ADD COLUMN IF NOT EXISTS demonstrated_unlock boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS claim_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id uuid NOT NULL REFERENCES guest_claims(id) ON DELETE CASCADE,
  question text NOT NULL CHECK (length(btrim(question)) BETWEEN 1 AND 1000),
  asked_by text NOT NULL,
  asked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  answer text CHECK (length(btrim(answer)) BETWEEN 1 AND 2000),
  answered_at timestamptz,
  CHECK ((answer IS NULL) = (answered_at IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_claim_question ON claim_followups (claim_id) WHERE answered_at IS NULL;

CREATE TABLE IF NOT EXISTS claim_dispute_resolutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id text NOT NULL,
  claim_id uuid NOT NULL,
  claimant_count integer NOT NULL CHECK (claimant_count >= 2),
  manager_name text NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (claim_id, item_id) REFERENCES guest_claims(id, item_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS claim_dispute_item_time_idx ON claim_dispute_resolutions (item_id, decided_at DESC);

CREATE OR REPLACE VIEW item_claim_state AS
SELECT i.id, tally.claimant_count, tally.awaiting_review, choice.claim_id AS verified_claim_id,
  (tally.claimant_count > 1 AND tally.active_count > 0 AND choice.claim_id IS NULL) AS disputed,
  approval.claim_id AS release_claim_id, approval.pickup_deadline
FROM found_items i
CROSS JOIN LATERAL (
  SELECT count(*)::integer AS claimant_count, count(*) FILTER (WHERE r.claim_id IS NULL)::integer AS awaiting_review,
    count(*) FILTER (WHERE r.decision IS DISTINCT FROM 'declined') AS active_count
  FROM guest_claims c LEFT JOIN claim_reviews r ON r.claim_id=c.id
  WHERE c.item_id=i.id
) tally
LEFT JOIN LATERAL (
  SELECT selected.claim_id
  FROM (
    SELECT d.claim_id
    FROM claim_dispute_resolutions d
    WHERE d.item_id=i.id AND d.claimant_count=tally.claimant_count
    ORDER BY d.decided_at DESC, d.id DESC LIMIT 1
  ) selected
  LEFT JOIN claim_reviews r ON r.claim_id=selected.claim_id
  WHERE r.decision IS DISTINCT FROM 'declined'
) choice ON true
LEFT JOIN LATERAL (
  SELECT r.claim_id, r.pickup_deadline
  FROM claim_reviews r
  WHERE r.item_id=i.id AND r.decision='approved'
    AND (tally.claimant_count=1 OR r.claim_id=choice.claim_id)
  LIMIT 1
) approval ON true;

CREATE OR REPLACE VIEW item_custody AS
SELECT i.id, i.hold_until, s.pickup_deadline,
  CASE
    WHEN i.donated_at IS NOT NULL OR h.item_id IS NOT NULL THEN NULL
    WHEN s.disputed THEN 'claims'
    WHEN s.release_claim_id IS NOT NULL THEN 'pickup'
    WHEN s.awaiting_review > 0 THEN 'claims'
    WHEN i.hold_until <= statement_timestamp() THEN 'donation'
    WHEN i.hold_until <= statement_timestamp() + interval '168 hours' THEN 'expiring'
  END AS bucket,
  CASE
    WHEN i.donated_at IS NOT NULL OR h.item_id IS NOT NULL THEN NULL
    WHEN s.disputed THEN NULL
    WHEN s.release_claim_id IS NOT NULL THEN CASE WHEN s.pickup_deadline > statement_timestamp() THEN s.pickup_deadline END
    WHEN s.awaiting_review > 0 THEN NULL
    WHEN i.hold_until > statement_timestamp() + interval '168 hours' THEN i.hold_until - interval '168 hours'
    WHEN i.hold_until > statement_timestamp() THEN i.hold_until
  END AS next_transition
FROM found_items i JOIN item_claim_state s USING (id)
LEFT JOIN claim_handovers h ON h.item_id=i.id;
