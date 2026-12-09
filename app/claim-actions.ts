"use server";

import { database } from "@/lib/database";
import { itemIdPattern, readClaim, recordClaim, sendInvitation, type ClaimResult } from "@/lib/claims";
import { canManageStays } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";
import { sendApprovalEmail } from "@/lib/claim-review";

async function authorized(itemId: string) {
  const staff = await getStaff();
  return staff && canManageStays(staff.role) && typeof itemId === "string" && itemIdPattern.test(itemId) ? staff : null;
}

export async function getClaimDetails(itemId: string) {
  if (!await authorized(itemId)) return { error: "Front desk or manager access is required." };
  try {
    const { rows: [item] } = await database().query<{
      room: string | null; stayId: string | null; guest: string | null; email: string | null;
      delivery: string | null; description: string | null; claimId: string | null; submittedAt: Date | null;
      loggedAt: Date | null; foundAt: string; decision: "approved" | "declined" | null;
      reviewer: string | null; decidedAt: Date | null; deadline: Date | null; location: string | null;
      instructions: string | null; emailStatus: string | null; emailAt: Date | null;
      method: "pickup" | "shipment" | null; handler: string | null; handedAt: Date | null;
      recipient: string | null; carrier: string | null; tracking: string | null; claimEmail: string | null;
      donatedAt: Date | null; asOf: Date;
    }>(`
      SELECT i.room_id AS room, i.stay_id AS "stayId", s.guest_name AS guest, s.guest_email AS email,
        CASE WHEN n.expires_at <= now() THEN 'expired' ELSE n.delivery END AS delivery,
        c.description, c.id AS "claimId", c.submitted_at AS "submittedAt", i.logged_at AS "loggedAt",
        to_char(i.found_at, 'YYYY-MM-DD"T"HH24:MI') AS "foundAt",
        r.decision, r.reviewer_name AS reviewer, r.decided_at AS "decidedAt", r.pickup_deadline AS deadline,
        r.pickup_location AS location, r.pickup_instructions AS instructions,
        r.email_status AS "emailStatus", r.email_updated_at AS "emailAt",
        h.method, h.staff_name AS handler, h.recorded_at AS "handedAt", h.recipient, h.carrier, h.tracking,
        n.recipient AS "claimEmail", i.donated_at AS "donatedAt", statement_timestamp() AS "asOf"
      FROM found_items i LEFT JOIN guest_stays s ON s.id = i.stay_id
      LEFT JOIN claim_invitations n ON n.item_id = i.id LEFT JOIN guest_claims c ON c.item_id = i.id
      LEFT JOIN claim_reviews r ON r.item_id = i.id LEFT JOIN claim_handovers h ON h.item_id = i.id
      WHERE i.id = $1
    `, [itemId]);
    if (!item) return { error: "This item is no longer available." };
    const choices = item.room && !item.stayId ? (await database().query<{
      id: string; guest: string; checkIn: string; checkout: string;
    }>(`
      SELECT id, guest_name AS guest, to_char(check_in, 'YYYY-MM-DD"T"HH24:MI') AS "checkIn",
        to_char(checkout, 'YYYY-MM-DD"T"HH24:MI') AS checkout
      FROM guest_stays WHERE room_id = $1 ORDER BY check_in
    `, [item.room])).rows : [];
    const events = (await database().query<{
      id: string; date: Date; decision: "extended" | "donated"; manager: string; details: string; deadline: Date | null;
    }>(`
      SELECT id, recorded_at AS date, decision, manager_name AS manager, details, new_deadline AS deadline
      FROM item_hold_events WHERE item_id = $1 ORDER BY recorded_at
    `, [itemId])).rows;
    return { item, choices, events };
  } catch {
    return { error: "Claim details couldn’t load. Reopen the item to try again." };
  }
}

function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function reviewClaim(itemId: string, form: FormData) {
  const staff = await authorized(itemId);
  if (!staff) return { error: "Front desk or manager access is required." };
  const decision = field(form, "decision");
  if (decision !== "approved" && decision !== "declined") return { error: "Choose a review decision." };
  const location = field(form, "location");
  const instructions = field(form, "instructions");
  if (decision === "approved" && (!location || location.length > 160 || !instructions || instructions.length > 1500)) {
    return { error: "Enter a pickup location and instructions within the field limits." };
  }
  try {
    const saved = await database().query(`
      INSERT INTO claim_reviews (item_id, decision, reviewer_id, reviewer_name, decided_at, pickup_location, pickup_instructions, pickup_deadline)
      SELECT item_id, $2, $3, $4, clock.timestamp, $5, $6,
        CASE WHEN $2 = 'approved' THEN clock.timestamp + interval '336 hours' END
      FROM guest_claims CROSS JOIN (SELECT statement_timestamp() AS timestamp) clock
      WHERE item_id = $1 ON CONFLICT (item_id) DO NOTHING
    `, [itemId, decision, staff.id, staff.name, decision === "approved" ? location : null, decision === "approved" ? instructions : null]);
    if (!saved.rowCount) return { error: "This claim has already been reviewed or is unavailable." };
  } catch {
    return { error: "The review could not be saved. Reopen the item to check its status." };
  }
  if (decision === "approved" && form.get("sendEmail") === "on") return sendClaimApprovalEmail(itemId);
  return {};
}

export async function sendClaimApprovalEmail(itemId: string) {
  if (!await authorized(itemId)) return { error: "Front desk or manager access is required." };
  try { return await sendApprovalEmail(itemId); } catch {
    return { error: "Email delivery could not be confirmed. The review decision is saved." };
  }
}

export async function recordClaimHandover(itemId: string, form: FormData) {
  const staff = await authorized(itemId);
  if (!staff) return { error: "Front desk or manager access is required." };
  const method = field(form, "method");
  const recipient = field(form, "recipient");
  const carrier = field(form, "carrier");
  const tracking = field(form, "tracking");
  if (method === "pickup" ? !recipient || recipient.length > 120 :
    method !== "shipment" || !carrier || carrier.length > 120 || !tracking || tracking.length > 120) {
    return { error: "Enter the recipient name or the carrier and tracking number." };
  }
  try {
    const result = await database().query(`
      INSERT INTO claim_handovers (item_id, method, staff_id, staff_name, recipient, carrier, tracking)
      SELECT item_id, $2, $3, $4, $5, $6, $7 FROM claim_reviews
      WHERE item_id = $1 AND decision = 'approved' ON CONFLICT (item_id) DO NOTHING
    `, [itemId, method, staff.id, staff.name, method === "pickup" ? recipient : null, method === "shipment" ? carrier : null, method === "shipment" ? tracking : null]);
    return result.rowCount ? {} : { error: "Handover requires approval and can be recorded only once." };
  } catch {
    return { error: "The handover could not be saved. Reopen the item to check its status." };
  }
}

export async function confirmClaimStay(itemId: string, stayId: string) {
  if (!await authorized(itemId)) return { error: "Front desk or manager access is required." };
  if (typeof stayId !== "string" || !stayId || stayId.length > 100) return { error: "Choose a stay first." };
  try {
    const result = await database().query(`
      UPDATE found_items i SET stay_id = s.id FROM guest_stays s
      WHERE i.id = $1 AND i.stay_id IS NULL AND i.donated_at IS NULL AND i.room_id = s.room_id AND s.id = $2
    `, [itemId, stayId]);
    if (!result.rowCount) return { error: "That stay could not be linked. Reopen the item to see the current match." };
    return { linked: true };
  } catch {
    return { error: "The stay couldn’t be linked. Try again." };
  }
}

export async function inviteGuest(itemId: string, stayId: string) {
  if (!await authorized(itemId)) return { error: "Front desk or manager access is required." };
  if (typeof stayId !== "string" || !stayId || stayId.length > 100) return { error: "Confirm a stay first." };
  try { return await sendInvitation(itemId, stayId); } catch {
    return { error: "The invitation could not be confirmed. Try again." };
  }
}

export async function checkGuestClaim(token: unknown): Promise<ClaimResult> {
  try { return await readClaim(token); } catch { return { state: "unavailable" }; }
}

export async function submitGuestClaim(token: unknown, description: unknown): Promise<ClaimResult | { error: string }> {
  if (typeof description !== "string" || !description.trim() || description.length > 2000) {
    return { error: "Enter a description up to 2,000 characters." };
  }
  try { return await recordClaim(token, description.trim()); } catch {
    return { error: "Your claim couldn’t be saved. Your answer is still here. Try again." };
  }
}
