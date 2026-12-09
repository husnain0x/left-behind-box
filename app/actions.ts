"use server";

import { revalidatePath } from "next/cache";
import { hasDatabaseCode, importLegacyItems, insertGuestStay } from "@/lib/database";
import { ItemPhotoError } from "@/lib/photo-storage";
import { categories, isHotelDateTime, type Category, type FoundItem, type NewFoundItem } from "@/lib/register";
import { saveFoundItem } from "@/lib/save-found-item";
import { canImportPartOne, canManageStays } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";
import { allowsItemPhoto, hasPrivateIdentifiers, mentionsWalletContents, privateDetailsHint, requiresSecureStorage, secureStoragePattern } from "@/lib/item-safety";

function cleanItem(value: unknown): NewFoundItem | null {
  if (typeof value !== "object" || value === null) return null;
  const { category, description, foundAt, location, shelf, stayId } = value as Partial<NewFoundItem>;
  if (
    typeof category !== "string" || !categories.includes(category as Category) ||
    typeof description !== "string" || !description.trim() || description.length > 1000 ||
    !isHotelDateTime(foundAt) ||
    typeof location !== "string" || !location.trim() || location.length > 100 ||
    typeof shelf !== "string" || !shelf.trim() || shelf.length > 120 ||
    (stayId !== null && (typeof stayId !== "string" || !stayId || stayId.length > 100)) ||
    (location === "lobby" && stayId !== null)
  ) return null;

  return { category, description: description.trim(), foundAt, location, shelf: shelf.trim(), stayId };
}

export async function logFoundItem(form: FormData) {
  const staff = await getStaff();
  if (!staff) return { error: "Sign in to log a found item." };
  if (!(form instanceof FormData)) return { error: "Check the item details and try again." };

  const item = cleanItem({
    category: form.get("category"),
    description: requiresSecureStorage(String(form.get("category"))) ? "Held in secure storage." : form.get("description"),
    foundAt: form.get("foundAt"),
    location: form.get("location"),
    shelf: form.get("shelf"),
    stayId: form.get("stayId"),
  });
  const submissionId = form.get("submissionId");
  if (!item) return { error: "Check the item details and try again." };
  if ([item.description, item.shelf].some(hasPrivateIdentifiers)) return { error: privateDetailsHint };
  if (requiresSecureStorage(item.category) && !secureStoragePattern.test(item.shelf)) {
    return { error: "Enter a secure storage reference such as SAFE-A-2." };
  }
  if (item.category === "Wallet" && mentionsWalletContents(item.description)) return { error: "Describe the wallet’s exterior only." };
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
  revalidatePath("/");
  return { id: saved.id };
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
    await insertGuestStay({ guest, email, room, checkIn, checkout });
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
    copied = await importLegacyItems(items);
  } catch (error) {
    if (hasDatabaseCode(error, "23503")) {
      return { error: "A Part 1 room or stay is missing from the database. Run database setup before copying." };
    }
    return { error: "The database couldn’t copy the items. The browser records are still available. Try again." };
  }
  revalidatePath("/");
  return { copied, existing: items.length - copied };
}
