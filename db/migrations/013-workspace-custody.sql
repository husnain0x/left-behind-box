-- Run inside a transaction. Refuse inconsistent data rather than guessing the correct stay.
DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1 FROM found_items i JOIN guest_stays s ON s.id = i.stay_id
    WHERE i.workspace_id IS DISTINCT FROM s.workspace_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0013',
      MESSAGE = 'Review inconsistent item and stay workspaces before migration 013.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint
      WHERE conrelid='guest_stays'::regclass AND conname='stay_workspace_id_room') THEN
    ALTER TABLE guest_stays ADD CONSTRAINT stay_workspace_id_room
      UNIQUE (workspace_id, id, room_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
      WHERE conrelid='found_items'::regclass AND conname='item_stay_matches_workspace_room') THEN
    ALTER TABLE found_items ADD CONSTRAINT item_stay_matches_workspace_room
      FOREIGN KEY (workspace_id, stay_id, room_id)
      REFERENCES guest_stays (workspace_id, id, room_id);
  END IF;
  ALTER TABLE found_items DROP CONSTRAINT IF EXISTS item_stay_matches_room;
END
$migration$;

-- Preserve the existing audit table and view contract. A previous approval without
-- a recorded manager decision goes on hold until a manager checks the claim.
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
CROSS JOIN LATERAL (SELECT i.sensitive OR i.high_value OR i.category IN ('Passport','Bank card','Phone','Laptop') AS manager_required) policy
LEFT JOIN sensitive_claim_approvals a ON a.claim_id=s.release_claim_id;
