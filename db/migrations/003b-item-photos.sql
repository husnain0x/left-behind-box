ALTER TABLE found_items
  ADD COLUMN IF NOT EXISTS photo_pathname text,
  ADD COLUMN IF NOT EXISTS submitted_by text REFERENCES staff_users (id),
  ADD COLUMN IF NOT EXISTS submission_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS found_items_photo_pathname_idx
  ON found_items (photo_pathname) WHERE photo_pathname IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS found_items_staff_submission_idx
  ON found_items (submitted_by, submission_id) WHERE submission_id IS NOT NULL;
