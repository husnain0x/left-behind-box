-- Migration 010: Isolated evaluator workspaces, structured item metadata,
-- privacy-safe report clarifications, Level 3 AI matching history, feedback,
-- and serverless-safe rate limiting / AI quota tracking.

-- 1. Staff users: add isolated 'sandbox' evaluator role, workspace boundary, and user preferences.
DO $migration$
DECLARE
  role_constraint text;
BEGIN
  SELECT conname INTO role_constraint
  FROM pg_constraint
  WHERE conrelid = 'staff_users'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%housekeeping%'
  LIMIT 1;

  IF role_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE staff_users DROP CONSTRAINT %I', role_constraint);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'staff_users'::regclass AND conname = 'staff_users_role_check'
  ) THEN
    ALTER TABLE staff_users
      ADD CONSTRAINT staff_users_role_check
      CHECK (role IN ('housekeeping', 'front_desk', 'manager', 'sandbox'));
  END IF;
END
$migration$;

ALTER TABLE staff_users
  ADD COLUMN IF NOT EXISTS workspace_id text NOT NULL DEFAULT 'hotel-main',
  ADD COLUMN IF NOT EXISTS preferred_language text NOT NULL DEFAULT 'en'
    CHECK (preferred_language IN ('en', 'ur', 'ur-Latn')),
  ADD COLUMN IF NOT EXISTS ai_daily_limit integer NOT NULL DEFAULT 25
    CHECK (ai_daily_limit BETWEEN 1 AND 500);

CREATE INDEX IF NOT EXISTS staff_users_workspace_idx ON staff_users (workspace_id);

-- 2. Guest stays: workspace boundary so sandbox accounts never collide with hotel-main stays.
ALTER TABLE guest_stays
  ADD COLUMN IF NOT EXISTS workspace_id text NOT NULL DEFAULT 'hotel-main';

DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'guest_stays'::regclass
      AND conname = 'no_overlapping_room_stays'
      AND pg_get_constraintdef(oid) NOT LIKE '%workspace_id%'
  ) THEN
    ALTER TABLE guest_stays DROP CONSTRAINT no_overlapping_room_stays;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'guest_stays'::regclass
      AND conname = 'no_overlapping_room_stays'
  ) THEN
    ALTER TABLE guest_stays
      ADD CONSTRAINT no_overlapping_room_stays EXCLUDE USING gist (
        workspace_id WITH =,
        room_id WITH =,
        tsrange(check_in, checkout, '[)') WITH &&
      );
  END IF;
END
$migration$;

CREATE INDEX IF NOT EXISTS guest_stays_workspace_room_idx
  ON guest_stays (workspace_id, room_id, check_in);

-- 3. Found items: workspace isolation, structured attributes, controlled archive, and cached embeddings.
ALTER TABLE found_items
  ADD COLUMN IF NOT EXISTS workspace_id text NOT NULL DEFAULT 'hotel-main',
  ADD COLUMN IF NOT EXISTS brand text CHECK (brand IS NULL OR length(btrim(brand)) <= 80),
  ADD COLUMN IF NOT EXISTS model text CHECK (model IS NULL OR length(btrim(model)) <= 80),
  ADD COLUMN IF NOT EXISTS color text CHECK (color IS NULL OR length(btrim(color)) <= 60),
  ADD COLUMN IF NOT EXISTS material text CHECK (material IS NULL OR length(btrim(material)) <= 60),
  ADD COLUMN IF NOT EXISTS distinguishing_features text CHECK (distinguishing_features IS NULL OR length(btrim(distinguishing_features)) <= 400),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS embedding_json jsonb,
  ADD COLUMN IF NOT EXISTS embedding_model text,
  ADD COLUMN IF NOT EXISTS embedding_text_hash text,
  ADD COLUMN IF NOT EXISTS embedding_updated_at timestamptz;

CREATE INDEX IF NOT EXISTS found_items_workspace_number_idx
  ON found_items (workspace_id, item_number DESC);
CREATE INDEX IF NOT EXISTS found_items_workspace_category_idx
  ON found_items (workspace_id, category);
CREATE INDEX IF NOT EXISTS found_items_workspace_active_idx
  ON found_items (workspace_id, item_number DESC)
  WHERE archived_at IS NULL AND donated_at IS NULL;

-- 4. Lost reports: workspace isolation, structured details, privacy-safe tracking token, clarification state.
ALTER TABLE lost_reports
  ADD COLUMN IF NOT EXISTS workspace_id text NOT NULL DEFAULT 'hotel-main',
  ADD COLUMN IF NOT EXISTS brand text CHECK (brand IS NULL OR length(btrim(brand)) <= 80),
  ADD COLUMN IF NOT EXISTS model text CHECK (model IS NULL OR length(btrim(model)) <= 80),
  ADD COLUMN IF NOT EXISTS color text CHECK (color IS NULL OR length(btrim(color)) <= 60),
  ADD COLUMN IF NOT EXISTS material text CHECK (material IS NULL OR length(btrim(material)) <= 60),
  ADD COLUMN IF NOT EXISTS distinguishing_features text CHECK (distinguishing_features IS NULL OR length(btrim(distinguishing_features)) <= 400),
  ADD COLUMN IF NOT EXISTS tracking_token_hash text,
  ADD COLUMN IF NOT EXISTS clarification_status text NOT NULL DEFAULT 'none'
    CHECK (clarification_status IN ('none', 'requested', 'answered')),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS lost_reports_tracking_token_idx
  ON lost_reports (tracking_token_hash) WHERE tracking_token_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS lost_reports_workspace_submitted_idx
  ON lost_reports (workspace_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS lost_reports_workspace_unmatched_idx
  ON lost_reports (workspace_id, submitted_at DESC)
  WHERE matched_item_id IS NULL AND archived_at IS NULL;

-- 5. AI Match Runs (persisted versioned analysis history).
CREATE TABLE IF NOT EXISTS ai_match_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL DEFAULT 'hotel-main',
  report_id uuid NOT NULL REFERENCES lost_reports (id) ON DELETE CASCADE,
  parent_run_id uuid REFERENCES ai_match_runs (id) ON DELETE SET NULL,
  triggered_by text REFERENCES staff_users (id) ON DELETE SET NULL,
  triggered_by_name text NOT NULL DEFAULT 'System',
  trigger_type text NOT NULL CHECK (trigger_type IN ('manual', 'clarification_reeval', 'initial')),
  mode text NOT NULL CHECK (mode IN ('ai', 'manual_fallback')),
  analysis_status text NOT NULL CHECK (analysis_status IN (
    'match_suggested', 'ambiguous', 'no_reliable_match', 'insufficient_detail', 'fallback_only'
  )),
  provider text NOT NULL,
  model_name text NOT NULL,
  embedding_model text,
  retrieval_mode text NOT NULL DEFAULT 'semantic-lexical',
  prompt_version text NOT NULL,
  input_hash text NOT NULL,
  candidates_evaluated integer NOT NULL DEFAULT 0,
  extracted_attributes_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_ambiguous boolean NOT NULL DEFAULT false,
  ambiguity_reason text,
  ambiguity_resolved boolean,
  clarifying_question text,
  privacy_guard_triggered boolean NOT NULL DEFAULT false,
  prompt_injection_flagged boolean NOT NULL DEFAULT false,
  recommended_overall_action text NOT NULL,
  fallback_reason text,
  latency_ms integer NOT NULL DEFAULT 0,
  token_usage_json jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS ai_match_runs_workspace_created_idx
  ON ai_match_runs (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_match_runs_report_created_idx
  ON ai_match_runs (report_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_match_runs_cache_idx
  ON ai_match_runs (workspace_id, report_id, input_hash, created_at DESC);

-- 6. Ranked AI Match Candidates (explainable evidence + staff verification & feedback).
CREATE TABLE IF NOT EXISTS ai_match_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES ai_match_runs (id) ON DELETE CASCADE,
  workspace_id text NOT NULL DEFAULT 'hotel-main',
  item_id text NOT NULL REFERENCES found_items (id) ON DELETE CASCADE,
  rank integer NOT NULL CHECK (rank >= 1),
  similarity_score integer NOT NULL CHECK (similarity_score BETWEEN 0 AND 100),
  confidence_level text NOT NULL CHECK (confidence_level IN ('high', 'medium', 'low')),
  lexical_baseline_score integer NOT NULL DEFAULT 0 CHECK (lexical_baseline_score BETWEEN 0 AND 100),
  embedding_similarity real,
  matching_attributes_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  conflicting_attributes_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  missing_information_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  reason text NOT NULL,
  recommended_next_action text NOT NULL,
  staff_decision text NOT NULL DEFAULT 'pending' CHECK (staff_decision IN ('pending', 'confirmed', 'rejected')),
  decided_by text REFERENCES staff_users (id) ON DELETE SET NULL,
  decided_by_name text,
  decided_at timestamptz,
  feedback_useful boolean,
  feedback_note text CHECK (feedback_note IS NULL OR length(feedback_note) <= 500),
  feedback_by text REFERENCES staff_users (id) ON DELETE SET NULL,
  feedback_at timestamptz,
  UNIQUE (run_id, item_id)
);

CREATE INDEX IF NOT EXISTS ai_match_candidates_run_rank_idx
  ON ai_match_candidates (run_id, rank);
CREATE INDEX IF NOT EXISTS ai_match_candidates_workspace_item_idx
  ON ai_match_candidates (workspace_id, item_id);
CREATE INDEX IF NOT EXISTS ai_match_candidates_feedback_idx
  ON ai_match_candidates (workspace_id, feedback_useful) WHERE feedback_useful IS NOT NULL;

-- 7. Privacy-safe Guest Clarification Q&A tied to Lost Reports.
CREATE TABLE IF NOT EXISTS report_clarifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES lost_reports (id) ON DELETE CASCADE,
  workspace_id text NOT NULL DEFAULT 'hotel-main',
  source_run_id uuid REFERENCES ai_match_runs (id) ON DELETE SET NULL,
  question text NOT NULL CHECK (length(btrim(question)) BETWEEN 1 AND 1000),
  ai_generated boolean NOT NULL DEFAULT false,
  asked_by text NOT NULL,
  asked_by_id text REFERENCES staff_users (id) ON DELETE SET NULL,
  asked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  answer text CHECK (answer IS NULL OR length(btrim(answer)) BETWEEN 1 AND 2000),
  answered_at timestamptz,
  reeval_run_id uuid REFERENCES ai_match_runs (id) ON DELETE SET NULL,
  CHECK ((answer IS NULL) = (answered_at IS NULL))
);

CREATE INDEX IF NOT EXISTS report_clarifications_report_idx
  ON report_clarifications (report_id, asked_at);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_report_clarification
  ON report_clarifications (report_id) WHERE answered_at IS NULL;

-- 8. Serverless-safe AI usage tracking and rate limiting.
CREATE TABLE IF NOT EXISTS ai_usage_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES staff_users (id) ON DELETE CASCADE,
  workspace_id text NOT NULL DEFAULT 'hotel-main',
  run_id uuid REFERENCES ai_match_runs (id) ON DELETE SET NULL,
  action text NOT NULL DEFAULT 'match_report',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS ai_usage_log_user_day_idx
  ON ai_usage_log (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS rate_limit_events (
  id bigserial PRIMARY KEY,
  bucket_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS rate_limit_events_bucket_time_idx
  ON rate_limit_events (bucket_key, created_at DESC);

-- 9. Refresh item_custody view to exclude archived items.
CREATE OR REPLACE VIEW item_custody AS
SELECT i.id, i.hold_until, s.pickup_deadline,
  CASE
    WHEN i.donated_at IS NOT NULL OR i.archived_at IS NOT NULL OR h.item_id IS NOT NULL THEN NULL
    WHEN s.disputed OR s.approval_on_hold THEN 'claims'
    WHEN s.release_claim_id IS NOT NULL THEN 'pickup'
    WHEN s.awaiting_review > 0 THEN 'claims'
    WHEN i.hold_until <= statement_timestamp() THEN 'donation'
    WHEN i.hold_until <= statement_timestamp() + interval '168 hours' THEN 'expiring'
  END AS bucket,
  CASE
    WHEN i.donated_at IS NOT NULL OR i.archived_at IS NOT NULL OR h.item_id IS NOT NULL THEN NULL
    WHEN s.disputed OR s.approval_on_hold THEN NULL
    WHEN s.release_claim_id IS NOT NULL THEN CASE WHEN s.pickup_deadline > statement_timestamp() THEN s.pickup_deadline END
    WHEN s.awaiting_review > 0 THEN NULL
    WHEN i.hold_until > statement_timestamp() + interval '168 hours' THEN i.hold_until - interval '168 hours'
    WHEN i.hold_until > statement_timestamp() THEN i.hold_until
  END AS next_transition
FROM found_items i JOIN item_release_state s USING (id)
LEFT JOIN claim_handovers h ON h.item_id = i.id;
