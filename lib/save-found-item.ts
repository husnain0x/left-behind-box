import "server-only";

import { createHash } from "node:crypto";
import { database } from "@/lib/database";
import { deleteItemPhoto, prepareItemPhoto, uploadItemPhoto } from "@/lib/photo-storage";
import type { NewFoundItem } from "@/lib/register";

export async function saveFoundItem(item: NewFoundItem, staff: { id: string; name: string }, submissionId: string, file: File | null,
  flags: { highValue: boolean; sensitive: boolean }) {
  const requestKey = `${staff.id}:${submissionId}`;
  const client = await database().connect();
  let attemptedPhoto: string | null = null;
  let committing = false;
  let discardConnection = false;

  try {
    await client.query("BEGIN");
    // The lock and unique index make concurrent retries use the same item.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [requestKey]);
    const { rows: [existing] } = await client.query<{ id: string }>(`
      SELECT id FROM found_items WHERE submitted_by = $1 AND submission_id = $2
    `, [staff.id, submissionId]);
    if (existing) {
      await client.query("COMMIT");
      return existing;
    }

    const photo = file ? await prepareItemPhoto(file) : null;
    const pathname = photo ? `found-items/${createHash("sha256").update(requestKey).digest("hex")}` : null;
    const { rows: [saved] } = await client.query<{ id: string }>(`
      INSERT INTO found_items (category, description, found_at, room_id, shelf, stay_id, submitted_by, submission_id, photo_pathname, high_value, sensitive)
      VALUES ($1, $2, $3, NULLIF($4, 'lobby'), $5, $6, $7, $8, $9, $10, $11)
      RETURNING id
    `, [item.category, item.description, item.foundAt, item.location, item.shelf, item.stayId, staff.id, submissionId, pathname, flags.highValue, flags.sensitive]);
    if (flags.highValue || flags.sensitive) await client.query(
      "INSERT INTO item_flag_events (item_id,staff_id,staff_name,high_value,sensitive) VALUES ($1,$2,$3,$4,$5)",
      [saved.id, staff.id, staff.name, flags.highValue, flags.sensitive],
    );
    if (photo && pathname) {
      attemptedPhoto = pathname;
      await uploadItemPhoto(pathname, photo);
    }
    committing = true;
    await client.query("COMMIT");
    return saved;
  } catch (error) {
    // Once COMMIT was sent, a lost response can mean the row already exists.
    // Leave its blob alone in that case so a retry can safely reopen the item.
    if (attemptedPhoto && !committing) await deleteItemPhoto(attemptedPhoto).catch(() => {});
    try {
      await client.query("ROLLBACK");
    } catch {
      discardConnection = true;
    }
    throw error;
  } finally {
    client.release(discardConnection);
  }
}
