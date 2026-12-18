-- Preserve original evidence and staff accountability while a report is still a draft.
CREATE TABLE IF NOT EXISTS report_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES lost_reports(id) ON DELETE CASCADE,
  changed_by text REFERENCES staff_users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  previous_description text NOT NULL,
  previous_location text NOT NULL
);
CREATE INDEX IF NOT EXISTS report_corrections_report_time_idx
  ON report_corrections (report_id, changed_at DESC);
