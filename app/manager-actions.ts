"use server";

import { revalidatePath } from "next/cache";
import { database } from "@/lib/database";
import { itemIdPattern, transaction } from "@/lib/claims";
import { isHotelDateTime } from "@/lib/register";
import { canManageCustody } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";
import { hasPrivateIdentifiers, privateDetailsHint } from "@/lib/item-safety";

async function getManager() {
  const staff = await getStaff();
  return staff && canManageCustody(staff.role) ? staff : null;
}

export async function setDefaultHold(form: FormData) {
  if (!await getManager()) return { error: "Manager access is required." };
  const value = form instanceof FormData ? form.get("days") : null;
  if (typeof value !== "string" || !/^\d{1,3}$/.test(value) || Number(value) < 1 || Number(value) > 365) {
    return { error: "Enter a whole number from 1 to 365." };
  }
  try {
    await database().query("UPDATE hotel_hold_settings SET hold_days = $1 WHERE singleton", [Number(value)]);
  } catch { return { error: "The new default could not be saved. Try again." }; }
  revalidatePath("/manager");
  return {};
}

export async function decideCustody(itemId: string, form: FormData) {
  const manager = await getManager();
  if (!manager) return { error: "Manager access is required." };
  if (typeof itemId !== "string" || !itemIdPattern.test(itemId) || !(form instanceof FormData)) {
    return { error: "Open an item to make a custody decision." };
  }
  const decision = form.get("decision");
  const raw = form.get("details");
  const details = typeof raw === "string" ? raw.trim() : "";
  const deadline = form.get("deadline");
  if (!details || details.length > 300 ||
      (decision === "extended" ? !isHotelDateTime(deadline) : decision !== "donated" || form.get("confirmed") !== itemId)) {
    return { error: "Enter the required details and confirm the decision." };
  }
  if (hasPrivateIdentifiers(details)) return { error: privateDetailsHint };
  try {
    const result = await transaction(async (client) => {
      // Claim submission takes the same lock before checking custody.
      await client.query("SELECT id FROM found_items WHERE id = $1 AND workspace_id = $2 FOR UPDATE", [itemId, manager.workspaceId]);
      const eligibility = await client.query<{ bucket: string | null }>("SELECT bucket FROM item_custody WHERE id = $1", [itemId]);
      if (eligibility.rows[0]?.bucket !== "donation") return { error: "This item is no longer eligible for donation review." };

      const changed = await client.query<{ time: Date; deadline: Date | null }>(`
        WITH timing AS (
          SELECT statement_timestamp() AS time, $3::timestamp AT TIME ZONE hotel_time_zone() AS deadline
        )
        UPDATE found_items i SET hold_until = COALESCE(timing.deadline, i.hold_until),
          donated_at = CASE WHEN $2 = 'donated' THEN timing.time END
        FROM timing WHERE i.id = $1 AND ($2 = 'donated' OR timing.deadline > timing.time)
        RETURNING timing.time, timing.deadline
      `, [itemId, decision, decision === "extended" ? deadline : null]);
      const change = changed.rows[0];
      if (!change) return { error: "Choose a future deadline in hotel time." };
      await client.query(`
        INSERT INTO item_hold_events (item_id, manager_id, manager_name, recorded_at, decision, details, new_deadline)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
      `, [itemId, manager.id, manager.name, change.time, decision, details, change.deadline]);
      return {};
    });
    revalidatePath("/manager");
    revalidatePath("/");
    return result;
  } catch { return { error: "The decision could not be confirmed. Refresh before retrying." }; }
}
