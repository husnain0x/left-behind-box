"use server";

import { revalidatePath } from "next/cache";
import { database, deleteGuestStay, hasDatabaseCode, importLegacyItems, insertGuestStay } from "@/lib/database";
import { ItemPhotoError } from "@/lib/photo-storage";
import { categories, isHotelDateTime, type Category, type FoundItem, type NewFoundItem } from "@/lib/register";
import { saveFoundItem } from "@/lib/save-found-item";
import { canArchiveOrDeleteItems, canEditItems, canImportPartOne, canManageStays } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";
import { allowsItemPhoto, hasPrivateIdentifiers, mentionsWalletContents, privateDetailsHint, requiresSecureStorage, secureStoragePattern } from "@/lib/item-safety";
import { itemIdPattern } from "@/lib/claims";
import { firstZodError, foundItemUpdateSchema } from "@/lib/validators";

function cleanOptionalText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length <= max ? trimmed : null;
}

function cleanItem(value: unknown): NewFoundItem | null {
  if (typeof value !== "object" || value === null) return null;
  const {
    category, description, foundAt, location, shelf, stayId,
    brand, model, color, material, distinguishingFeatures,
  } = value as Partial<NewFoundItem>;
  if (
    typeof category !== "string" || !categories.includes(category as Category) ||
    typeof description !== "string" || !description.trim() || description.length > 1000 ||
    !isHotelDateTime(foundAt) ||
    typeof location !== "string" || !location.trim() || location.length > 100 ||
    typeof shelf !== "string" || !shelf.trim() || shelf.length > 120 ||
    (stayId !== null && (typeof stayId !== "string" || !stayId || stayId.length > 100)) ||
    (location === "lobby" && stayId !== null)
  ) return null;

  return {
    category: category as Category,
    description: description.trim(),
    foundAt,
    location,
    shelf: shelf.trim(),
    stayId,
    brand: cleanOptionalText(brand, 80),
    model: cleanOptionalText(model, 80),
    color: cleanOptionalText(color, 60),
    material: cleanOptionalText(material, 60),
    distinguishingFeatures: cleanOptionalText(distinguishingFeatures, 400),
  };
}

export async function logFoundItem(form: FormData) {
  const staff = await getStaff();
  if (!staff) return { error: "Sign in to log a found item." };
  if (!(form instanceof FormData)) return { error: "Check the item details and try again." };

  const rawCategory = String(form.get("category") ?? "");
  const secure = requiresSecureStorage(rawCategory);
  const item = cleanItem({
    category: rawCategory as Category,
    description: secure ? "Held in secure storage." : String(form.get("description") ?? ""),
    foundAt: String(form.get("foundAt") ?? ""),
    location: String(form.get("location") ?? ""),
    shelf: String(form.get("shelf") ?? ""),
    stayId: form.get("stayId") ? String(form.get("stayId")) : null,
    brand: secure ? null : String(form.get("brand") ?? ""),
    model: secure ? null : String(form.get("model") ?? ""),
    color: secure ? null : String(form.get("color") ?? ""),
    material: secure ? null : String(form.get("material") ?? ""),
    distinguishingFeatures: secure ? null : String(form.get("distinguishingFeatures") ?? ""),
  });
  const submissionId = form.get("submissionId");
  if (!item) return { error: "Check the item details and try again." };
  if ([
    item.description, item.shelf, item.brand ?? "", item.model ?? "",
    item.color ?? "", item.material ?? "", item.distinguishingFeatures ?? "",
  ].some(hasPrivateIdentifiers)) return { error: privateDetailsHint };
  if (requiresSecureStorage(item.category) && !secureStoragePattern.test(item.shelf)) {
    return { error: "Enter a secure storage reference such as SAFE-A-2." };
  }
  if (item.category === "Wallet" && mentionsWalletContents(`${item.description} ${item.distinguishingFeatures ?? ""}`)) {
    return { error: "Describe the wallet’s exterior only." };
  }
  if (typeof submissionId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(submissionId)) {
    return { error: "The save request wasn’t recognized. Reopen the form and try again." };
  }
  const file = form.get("photo");
  if (file !== null && !allowsItemPhoto(item.category)) return { error: "Photo uploads are disabled for this category." };
  if (file !== null && !(file instanceof File)) return { photoError: "Choose a JPEG or PNG photo." };

  let saved: { id: string };
  try {
    saved = await saveFoundItem(item, staff, submissionId, file, {
      highValue: form.get("highValue") === "on", sensitive: form.get("sensitive") === "on",
    });
  } catch (error) {
    if (error instanceof ItemPhotoError) return { photoError: error.message };
    if (hasDatabaseCode(error, "23503")) {
      return { error: "That room or stay is no longer available. Reopen the form and choose again." };
    }
    return { error: "The database couldn’t save the item. Your entries are still here. Try again." };
  }
  revalidatePath("/items");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
  return { id: saved.id };
}

export async function updateFoundItem(itemId: string, form: FormData) {
  const staff = await getStaff();
  if (!staff || !canEditItems(staff.role)) return { error: "Front desk, manager, or workspace access is required." };
  if (!itemIdPattern.test(itemId) || !(form instanceof FormData)) return { error: "Invalid item update request." };

  const category = String(form.get("category") ?? "");
  const secure = requiresSecureStorage(category);
  const parsed = foundItemUpdateSchema.safeParse({
    category,
    description: secure ? "Held in secure storage." : String(form.get("description") ?? ""),
    shelf: String(form.get("shelf") ?? ""),
    brand: secure ? null : String(form.get("brand") ?? ""),
    model: secure ? null : String(form.get("model") ?? ""),
    color: secure ? null : String(form.get("color") ?? ""),
    material: secure ? null : String(form.get("material") ?? ""),
    distinguishingFeatures: secure ? null : String(form.get("distinguishingFeatures") ?? ""),
  });

  if (!parsed.success) {
    return { error: firstZodError(parsed.error) };
  }

  try {
    const result = await database().query(
      `UPDATE found_items
       SET category = $3, description = $4, shelf = $5,
           brand = $6, model = $7, color = $8, material = $9, distinguishing_features = $10,
           updated_at = clock_timestamp(),
           embedding_json = NULL, embedding_text_hash = NULL, embedding_updated_at = NULL
       WHERE id = $1 AND workspace_id = $2
         AND archived_at IS NULL AND donated_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM claim_handovers h WHERE h.item_id = found_items.id)`,
      [
        itemId,
        staff.workspaceId,
        parsed.data.category,
        parsed.data.description,
        parsed.data.shelf,
        parsed.data.brand ?? null,
        parsed.data.model ?? null,
        parsed.data.color ?? null,
        parsed.data.material ?? null,
        parsed.data.distinguishingFeatures ?? null,
      ],
    );
    if (!result.rowCount) {
      return { error: "This item could not be updated because it is archived or has left hotel custody." };
    }
    revalidatePath("/items");
    revalidatePath("/dashboard");
    revalidatePath("/reports");
    return { saved: true };
  } catch {
    return { error: "The item changes couldn’t be saved. Try again." };
  }
}

export async function archiveOrDeleteFoundItem(itemId: string) {
  const staff = await getStaff();
  if (!staff || !canArchiveOrDeleteItems(staff.role)) {
    return { error: "Manager or workspace owner access is required to archive or delete items." };
  }
  if (!itemIdPattern.test(itemId)) return { error: "Invalid item ID." };

  try {
    const db = database();
    const { rows: [check] } = await db.query<{
      id: string;
      has_audit_history: boolean;
    }>(
      `SELECT i.id,
         (
           EXISTS (SELECT 1 FROM guest_claims c WHERE c.item_id = i.id) OR
           EXISTS (SELECT 1 FROM claim_handovers h WHERE h.item_id = i.id) OR
           EXISTS (SELECT 1 FROM lost_reports r WHERE r.matched_item_id = i.id) OR
           EXISTS (SELECT 1 FROM ai_match_candidates a WHERE a.item_id = i.id) OR
           i.donated_at IS NOT NULL
         ) AS has_audit_history
       FROM found_items i
       WHERE i.id = $1 AND i.workspace_id = $2`,
      [itemId, staff.workspaceId],
    );

    if (!check) return { error: "Item not found in your workspace." };

    if (check.has_audit_history) {
      await db.query(
        "UPDATE found_items SET archived_at = clock_timestamp(), updated_at = clock_timestamp() WHERE id = $1 AND workspace_id = $2",
        [itemId, staff.workspaceId],
      );
      revalidatePath("/items");
      revalidatePath("/dashboard");
      revalidatePath("/manager");
      return { action: "archived" as const };
    }

    await db.query("DELETE FROM found_items WHERE id = $1 AND workspace_id = $2", [itemId, staff.workspaceId]);
    revalidatePath("/items");
    revalidatePath("/dashboard");
    revalidatePath("/manager");
    return { action: "deleted" as const };
  } catch {
    return { error: "The item couldn’t be removed. Try again." };
  }
}

export async function addGuestStay(form: FormData) {
  const staff = await getStaff();
  if (!staff) return { error: "Sign in to add a guest stay." };
  if (!canManageStays(staff.role)) return { error: "Only front desk staff and managers can add guest stays." };

  const guest = String(form.get("guest") ?? "").trim();
  const email = String(form.get("email") ?? "").trim();
  const room = String(form.get("room") ?? "");
  const checkIn = form.get("checkIn");
  const checkout = form.get("checkout");

  if (!guest || guest.length > 120) return { field: "guest", error: "Enter the guest’s name (up to 120 characters)." };
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { field: "email", error: "Enter a valid email address." };
  }
  if (!room || room.length > 100) return { field: "room", error: "Choose a room." };
  if (!isHotelDateTime(checkIn)) return { field: "checkIn", error: "Enter a valid check-in date and time." };
  if (!isHotelDateTime(checkout)) return { field: "checkout", error: "Enter a valid checkout date and time." };
  if (checkout <= checkIn) return { field: "checkout", error: "Checkout must be after check-in." };

  try {
    await insertGuestStay({ guest, email, room, checkIn, checkout }, staff.workspaceId);
  } catch (error) {
    if (hasDatabaseCode(error, "23P01")) {
      return { field: "checkIn", error: "This room already has a stay that overlaps those dates and times." };
    }
    if (hasDatabaseCode(error, "23503")) return { field: "room", error: "This room is no longer available." };
    return { error: "The database couldn’t save the stay. Your entries are still here. Try again." };
  }
  revalidatePath("/stays");
  revalidatePath("/log");
  return { guest };
}

export async function removeGuestStay(stayId: string) {
  const staff = await getStaff();
  if (!staff || !canManageStays(staff.role)) return { error: "Front desk, manager, or workspace access is required." };
  if (typeof stayId !== "string" || !stayId.trim() || stayId.length > 100) return { error: "Invalid stay ID." };
  try {
    const result = await deleteGuestStay(stayId, staff.workspaceId);
    if (!result.error) {
      revalidatePath("/stays");
      revalidatePath("/log");
    }
    return result;
  } catch {
    return { error: "The stay couldn’t be deleted. Try again." };
  }
}

export async function copyPartOneItems(input: unknown) {
  const staff = await getStaff();
  if (!staff) return { error: "Sign in to copy Part 1 items." };
  if (!canImportPartOne(staff.role)) return { error: "Only managers can copy Part 1 items." };

  if (!Array.isArray(input) || !input.length) return { error: "There are no Part 1 items to copy." };

  const items: FoundItem[] = [];
  for (const entry of input) {
    const item = cleanItem(entry);
    if (!item || typeof entry.id !== "string" || !/^LF-\d{4,16}$/.test(entry.id)) {
      return { error: "A Part 1 item couldn’t be read. The browser records are still available." };
    }
    items.push({ ...item, id: entry.id });
  }

  let copied: number;
  try {
    copied = await importLegacyItems(items, staff.workspaceId);
  } catch (error) {
    if (hasDatabaseCode(error, "23503")) {
      return { error: "A Part 1 room or stay is missing from the database. Run database setup before copying." };
    }
    return { error: "The database couldn’t copy the items. The browser records are still available. Try again." };
  }
  revalidatePath("/items");
  revalidatePath("/dashboard");
  return { copied, existing: items.length - copied };
}
