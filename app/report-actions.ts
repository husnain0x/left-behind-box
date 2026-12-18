"use server";

import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { database } from "@/lib/database";
import { transaction, itemIdPattern, uuidPattern } from "@/lib/claims";
import { lockReviewCandidate } from "@/lib/claim-decision";
import { getStaff } from "@/lib/staff-session";
import { canArchiveOrDeleteItems, canManageStays } from "@/lib/staff-roles";
import { requiresSecureStorage } from "@/lib/item-safety";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { firstZodError, lostReportInputSchema } from "@/lib/validators";
import { generateTrackingToken } from "@/lib/workspace-seed";

export async function submitLostReport(form: FormData) {
  if (!(form instanceof FormData)) return { error: "Enter your contact and lost item details." };

  const ip = clientIpFromHeaders(await headers());
  const limit = await checkRateLimit(`public-report:${ip}`, 15, 3600);
  if (!limit.allowed) {
    return { error: "Too many reports submitted from this connection. Please wait a while and try again." };
  }

  const get = (name: string) => String(form.get(name) ?? "").trim();
  const id = get("submission");
  if (!uuidPattern.test(id)) {
    return { error: "The submission reference wasn’t recognized. Refresh the page and try again." };
  }

  const category = get("category");
  const secure = requiresSecureStorage(category);
  const parsed = lostReportInputSchema.safeParse({
    name: get("name"),
    email: get("email"),
    category,
    lostOn: get("lostOn"),
    location: get("location"),
    description: secure ? "" : get("description"),
    brand: secure ? null : get("brand"),
    model: secure ? null : get("model"),
    color: secure ? null : get("color"),
    material: secure ? null : get("material"),
    distinguishingFeatures: secure ? null : get("distinguishingFeatures"),
  });

  if (!parsed.success) {
    return { error: firstZodError(parsed.error) };
  }

  const tracking = generateTrackingToken();
  try {
    await database().query(
      `INSERT INTO lost_reports (
         id, workspace_id, guest_name, guest_email, category, lost_on, location,
         description, brand, model, color, material, distinguishing_features, tracking_token_hash
       )
       VALUES ($1,'hotel-main',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (id) DO NOTHING`,
      [
        id,
        parsed.data.name,
        parsed.data.email,
        parsed.data.category,
        parsed.data.lostOn,
        parsed.data.location,
        parsed.data.description,
        parsed.data.brand ?? null,
        parsed.data.model ?? null,
        parsed.data.color ?? null,
        parsed.data.material ?? null,
        parsed.data.distinguishingFeatures ?? null,
        tracking.hash,
      ],
    );
    revalidatePath("/reports");
    revalidatePath("/dashboard");
    // Return only the privacy-safe tracking token; NEVER reveal whether any found item matches.
    return { saved: true, trackingToken: tracking.token };
  } catch {
    return { error: "The report couldn’t be saved. Your entries are still here. Please try again." };
  }
}

export async function createStaffLostReport(form: FormData) {
  const staff = await getStaff();
  if (!staff || !canManageStays(staff.role)) return { error: "Front desk, manager, or workspace access is required." };
  if (!(form instanceof FormData)) return { error: "Enter the guest and lost item details." };

  const get = (name: string) => String(form.get(name) ?? "").trim();
  const category = get("category");
  const secure = requiresSecureStorage(category);
  const parsed = lostReportInputSchema.safeParse({
    name: get("name"),
    email: get("email"),
    category,
    lostOn: get("lostOn"),
    location: get("location"),
    description: secure ? "" : get("description"),
    brand: secure ? null : get("brand"),
    model: secure ? null : get("model"),
    color: secure ? null : get("color"),
    material: secure ? null : get("material"),
    distinguishingFeatures: secure ? null : get("distinguishingFeatures"),
  });

  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const id = randomUUID();
  const tracking = generateTrackingToken();
  try {
    await database().query(
      `INSERT INTO lost_reports (
         id, workspace_id, guest_name, guest_email, category, lost_on, location,
         description, brand, model, color, material, distinguishing_features, tracking_token_hash
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [
        id,
        staff.workspaceId,
        parsed.data.name,
        parsed.data.email,
        parsed.data.category,
        parsed.data.lostOn,
        parsed.data.location,
        parsed.data.description,
        parsed.data.brand ?? null,
        parsed.data.model ?? null,
        parsed.data.color ?? null,
        parsed.data.material ?? null,
        parsed.data.distinguishingFeatures ?? null,
        tracking.hash,
      ],
    );
    revalidatePath("/reports");
    revalidatePath("/dashboard");
    return { saved: true, reportId: id, trackingToken: tracking.token };
  } catch {
    return { error: "The report couldn’t be saved. Try again." };
  }
}

export async function matchLostReport(form: FormData) {
  const staff = await getStaff();
  if (!staff || !canManageStays(staff.role)) return { error: "Front desk or manager access is required." };
  if (!(form instanceof FormData)) return { error: "Choose a report and found item." };
  const reportId = form.get("report");
  const itemId = form.get("item");
  const candidateId = form.get("candidateId");
  if (candidateId !== null && (typeof candidateId !== "string" || !uuidPattern.test(candidateId))) {
    return { error: "Choose a valid suggestion." };
  }
  if (typeof reportId !== "string" || !uuidPattern.test(reportId) || typeof itemId !== "string" || !itemIdPattern.test(itemId)) {
    return { error: "Choose a found item to match." };
  }
  try {
    const result = await transaction(async (client) => {
      const item = await client.query(
        "SELECT id FROM found_items WHERE id=$1 AND workspace_id=$2 AND donated_at IS NULL AND archived_at IS NULL FOR UPDATE",
        [itemId, staff.workspaceId],
      );
      if (!item.rowCount || (await client.query("SELECT 1 FROM claim_handovers WHERE item_id=$1", [itemId])).rowCount) {
        return { error: "That item is no longer in hotel custody." };
      }
      const report = await client.query(
        `SELECT 1 FROM lost_reports WHERE id=$1 AND workspace_id=$2 AND archived_at IS NULL
           AND matched_item_id IS NULL AND clarification_status <> 'requested' FOR UPDATE`,
        [reportId, staff.workspaceId],
      );
      if (!report.rowCount) return { error: "Refresh the report and resolve any outstanding clarification first." };
      if (candidateId && !await lockReviewCandidate(client, staff.workspaceId, reportId, itemId, candidateId)) {
        return { error: "This suggestion is unavailable. Refresh the report and review the current evidence." };
      }
      const saved = await client.query(
        "UPDATE lost_reports SET matched_item_id=$1, matched_by=$2, matched_at=clock_timestamp(), updated_at=clock_timestamp() WHERE id=$3 AND workspace_id=$4 AND matched_item_id IS NULL AND archived_at IS NULL",
        [itemId, staff.id, reportId, staff.workspaceId],
      );
      if (!saved.rowCount) {
        return { error: "This report has already been matched or is unavailable. Refresh for the current status." };
      }
      if (candidateId) {
        await client.query(
          `UPDATE ai_match_candidates
           SET staff_decision='confirmed', decided_by=$2, decided_by_name=$3, decided_at=clock_timestamp()
           WHERE id=$1 AND workspace_id=$4`,
          [candidateId, staff.id, staff.name, staff.workspaceId],
        );
      }
      return { saved: true };
    });
    revalidatePath("/reports");
    revalidatePath("/dashboard");
    revalidatePath("/ai-history");
    return result;
  } catch {
    return { error: "The match couldn’t be saved. Refresh before trying again." };
  }
}

export async function archiveOrDeleteReport(reportId: string) {
  const staff = await getStaff();
  if (!staff || !canArchiveOrDeleteItems(staff.role)) {
    return { error: "Manager or workspace owner access is required to remove reports." };
  }
  if (!uuidPattern.test(reportId)) return { error: "Invalid report ID." };

  try {
    const db = database();
    const { rows: [row] } = await db.query<{ matched_item_id: string | null; has_ai: boolean }>(
      `SELECT r.matched_item_id,
              EXISTS (SELECT 1 FROM ai_match_runs m WHERE m.report_id = r.id) AS has_ai
       FROM lost_reports r
       WHERE r.id = $1 AND r.workspace_id = $2`,
      [reportId, staff.workspaceId],
    );
    if (!row) return { error: "Report not found." };

    if (row.matched_item_id || row.has_ai) {
      await db.query(
        "UPDATE lost_reports SET archived_at = clock_timestamp(), updated_at = clock_timestamp() WHERE id = $1 AND workspace_id = $2",
        [reportId, staff.workspaceId],
      );
      revalidatePath("/reports");
      revalidatePath("/dashboard");
      return { action: "archived" as const };
    }

    await db.query("DELETE FROM lost_reports WHERE id = $1 AND workspace_id = $2", [reportId, staff.workspaceId]);
    revalidatePath("/reports");
    revalidatePath("/dashboard");
    return { action: "deleted" as const };
  } catch {
    return { error: "The report couldn’t be removed. Try again." };
  }
}

export async function correctLostReport(form: FormData) {
  const staff = await getStaff();
  if (!staff || !canManageStays(staff.role)) return { error: "Report access required." };
  if (!(form instanceof FormData)) return { error: "Select a report." };
  const id = String(form.get("report") ?? "");
  const revision = String(form.get("revision") ?? "");
  if (!uuidPattern.test(id) || revision.length > 64) return { error: "Refresh this report." };
  try {
    const result = await transaction(async (client) => {
      const { rows: [current] } = await client.query(
        `SELECT guest_name AS name, guest_email AS email, category, description, location,
                to_char(lost_on, 'YYYY-MM-DD') AS "lostOn", updated_at::text AS revision
         FROM lost_reports WHERE id=$1 AND workspace_id=$2 AND matched_item_id IS NULL
           AND archived_at IS NULL AND clarification_status='none' FOR UPDATE`,
        [id, staff.workspaceId],
      );
      if (!current || current.revision !== revision) return { error: "Refresh to see the current report." };
      const history = await client.query(
        "SELECT 1 FROM ai_match_runs WHERE report_id=$1 AND workspace_id=$2 LIMIT 1",
        [id, staff.workspaceId],
      );
      if (history.rowCount) return { error: "Analysis has started. Use guest clarification to add evidence." };
      const parsed = lostReportInputSchema.safeParse({
        ...current,
        location: form.get("location"),
        description: requiresSecureStorage(current.category) ? current.description : form.get("description"),
      });
      if (!parsed.success) return { error: firstZodError(parsed.error) };
      const { location, description } = parsed.data;
      if (location === current.location && description === current.description) return { saved: true };
      await client.query(
        `INSERT INTO report_corrections (report_id, changed_by, previous_description, previous_location)
         VALUES ($1,$2,$3,$4)`, [id, staff.id, current.description, current.location],
      );
      await client.query(
        "UPDATE lost_reports SET location=$3, description=$4, updated_at=clock_timestamp() WHERE id=$1 AND workspace_id=$2",
        [id, staff.workspaceId, location, description],
      );
      return { saved: true };
    });
    if ("saved" in result) revalidatePath("/reports");
    return result;
  } catch {
    return { error: "Could not save the correction. Refresh and try again." };
  }
}
