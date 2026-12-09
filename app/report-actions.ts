"use server";

import { revalidatePath } from "next/cache";
import { database } from "@/lib/database";
import { transaction, itemIdPattern, uuidPattern } from "@/lib/claims";
import { getStaff } from "@/lib/staff-session";
import { canManageStays } from "@/lib/staff-roles";
import { categories, isHotelDateTime, type Category } from "@/lib/register";
import { hasPrivateIdentifiers, mentionsWalletContents, privateDetailsHint, requiresSecureStorage } from "@/lib/item-safety";

export async function submitLostReport(form: FormData) {
  if (!(form instanceof FormData)) return { error: "Enter your contact and lost item details." };
  const get = (name: string) => String(form.get(name) ?? "").trim();
  const id = get("submission");
  const name = get("name");
  const email = get("email").toLowerCase();
  const category = get("category") as Category;
  const lostOn = get("lostOn");
  const location = get("location");
  const description = requiresSecureStorage(category) ? "" : get("description");
  if (!uuidPattern.test(id) || !name || name.length > 120 || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !categories.includes(category) ||
      !isHotelDateTime(lostOn + "T00:00") || !location || location.length > 120 ||
      (!requiresSecureStorage(category) && !description) || description.length > 1000) {
    return { error: "Check the contact details, category, date, and location before submitting." };
  }
  if ([name, location, description].some(hasPrivateIdentifiers)) return { error: privateDetailsHint };
  if (category === "Wallet" && mentionsWalletContents(description)) return { error: "Describe the wallet’s exterior only." };
  try {
    await database().query(
      "INSERT INTO lost_reports (id, guest_name, guest_email, category, lost_on, location, description) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING",
      [id, name, email, category, lostOn, location, description],
    );
    return { saved: true };
  } catch {
    return { error: "The report couldn’t be saved. Your entries are still here. Please try again." };
  }
}

export async function matchLostReport(form: FormData) {
  const staff = await getStaff();
  if (!staff || !canManageStays(staff.role)) return { error: "Front desk or manager access is required." };
  if (!(form instanceof FormData)) return { error: "Choose a report and found item." };
  const reportId = form.get("report");
  const itemId = form.get("item");
  if (typeof reportId !== "string" || !uuidPattern.test(reportId) || typeof itemId !== "string" || !itemIdPattern.test(itemId)) {
    return { error: "Choose a found item to match." };
  }
  try {
    const result = await transaction(async (client) => {
      const item = await client.query("SELECT id FROM found_items WHERE id=$1 AND donated_at IS NULL FOR UPDATE", [itemId]);
      if (!item.rowCount || (await client.query("SELECT 1 FROM claim_handovers WHERE item_id=$1", [itemId])).rowCount) {
        return { error: "That item is no longer in hotel custody." };
      }
      const saved = await client.query(
        "UPDATE lost_reports SET matched_item_id=$1, matched_by=$2, matched_at=clock_timestamp() WHERE id=$3 AND matched_item_id IS NULL",
        [itemId, staff.id, reportId],
      );
      return saved.rowCount ? { saved: true } : { error: "This report has already been matched. Refresh for the current match." };
    });
    revalidatePath("/reports");
    return result;
  } catch {
    return { error: "The match couldn’t be saved. Refresh before trying again." };
  }
}
