ALTER TABLE found_items
  ADD COLUMN IF NOT EXISTS high_value boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sensitive boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS item_flag_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id text NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
  staff_id text REFERENCES staff_users(id) ON DELETE SET NULL,
  staff_name text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  high_value boolean NOT NULL,
  sensitive boolean NOT NULL
);
CREATE INDEX IF NOT EXISTS item_flag_events_item_idx ON item_flag_events(item_id, recorded_at);

CREATE TABLE IF NOT EXISTS sensitive_claim_approvals (
  claim_id uuid PRIMARY KEY REFERENCES claim_reviews(claim_id) ON DELETE CASCADE,
  manager_id text REFERENCES staff_users(id) ON DELETE SET NULL,
  manager_name text NOT NULL,
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- These categories already required a manager under the previous workflow.
INSERT INTO sensitive_claim_approvals (claim_id, manager_id, manager_name, decided_at)
SELECT r.claim_id, r.reviewer_id, r.reviewer_name, r.decided_at
FROM claim_reviews r JOIN found_items i ON i.id=r.item_id
WHERE r.decision='approved' AND i.category IN ('Passport','Bank card')
ON CONFLICT (claim_id) DO NOTHING;

CREATE OR REPLACE VIEW item_release_state AS
SELECT s.id, s.claimant_count, s.awaiting_review, s.verified_claim_id, s.disputed,
  s.release_claim_id AS approved_claim_id,
  CASE WHEN NOT policy.manager_required OR a.claim_id IS NOT NULL THEN s.release_claim_id END AS release_claim_id,
  CASE WHEN NOT policy.manager_required OR a.claim_id IS NOT NULL THEN s.pickup_deadline END AS pickup_deadline,
  policy.manager_required,
  (policy.manager_required AND s.release_claim_id IS NOT NULL AND a.claim_id IS NULL) AS approval_on_hold,
  (policy.manager_required AND (s.disputed OR s.awaiting_review > 0 OR s.release_claim_id IS NOT NULL)
    AND (s.release_claim_id IS NULL OR a.claim_id IS NULL)) AS sensitive_pending
FROM item_claim_state s JOIN found_items i ON i.id=s.id
CROSS JOIN LATERAL (SELECT i.sensitive OR i.category IN ('Passport','Bank card') AS manager_required) policy
LEFT JOIN sensitive_claim_approvals a ON a.claim_id=s.release_claim_id;

CREATE OR REPLACE VIEW item_custody AS
SELECT i.id, i.hold_until, s.pickup_deadline,
  CASE
    WHEN i.donated_at IS NOT NULL OR h.item_id IS NOT NULL THEN NULL
    WHEN s.disputed OR s.approval_on_hold THEN 'claims'
    WHEN s.release_claim_id IS NOT NULL THEN 'pickup'
    WHEN s.awaiting_review > 0 THEN 'claims'
    WHEN i.hold_until <= statement_timestamp() THEN 'donation'
    WHEN i.hold_until <= statement_timestamp() + interval '168 hours' THEN 'expiring'
  END AS bucket,
  CASE
    WHEN i.donated_at IS NOT NULL OR h.item_id IS NOT NULL THEN NULL
    WHEN s.disputed OR s.approval_on_hold THEN NULL
    WHEN s.release_claim_id IS NOT NULL THEN CASE WHEN s.pickup_deadline > statement_timestamp() THEN s.pickup_deadline END
    WHEN s.awaiting_review > 0 THEN NULL
    WHEN i.hold_until > statement_timestamp() + interval '168 hours' THEN i.hold_until - interval '168 hours'
    WHEN i.hold_until > statement_timestamp() THEN i.hold_until
  END AS next_transition
FROM found_items i JOIN item_release_state s USING (id)
LEFT JOIN claim_handovers h ON h.item_id=i.id;
