"use server";

import { database } from "@/lib/database";
import { itemIdPattern, uuidPattern, lockItem, readClaim, recordClaim, sendInvitation, transaction, type ClaimResult } from "@/lib/claims";
import { canManageCustody, canManageStays } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";
import { sendApprovalEmail } from "@/lib/claim-review";
import { hasPrivateIdentifiers, isUnlockable, mentionsWalletContents, privateDetailsHint, requiresSecureStorage } from "@/lib/item-safety";

async function authorized(itemId: string) {
  const staff = await getStaff();
  if (!staff || !canManageStays(staff.role) || typeof itemId !== "string" || !itemIdPattern.test(itemId)) {
    return null;
  }
  const { rows: [row] } = await database().query<{ id: string }>(
    "SELECT id FROM found_items WHERE id = $1 AND workspace_id = $2",
    [itemId, staff.workspaceId],
  );
  return row ? staff : null;
}

export async function getClaimDetails(itemId: string) {
  const staff = await authorized(itemId);
  if (!staff) return { error: "Front desk or manager access is required." };
  try {
    const [items, claims, contacts, events, resolutions, invitations, flagEvents] = await Promise.all([
      database().query<{
        room: string | null; stayId: string | null; category: string; loggedAt: Date | null; foundAt: string;
        donatedAt: Date | null; asOf: Date; disputed: boolean; verifiedClaim: string | null;
        releaseClaim: string | null; handedAt: Date | null;
        highValue: boolean; sensitive: boolean; managerRequired: boolean; approvedClaim: string | null;
      }>(`
        SELECT i.room_id AS room, i.stay_id AS "stayId", i.category, i.logged_at AS "loggedAt",
          to_char(i.found_at, 'YYYY-MM-DD"T"HH24:MI') AS "foundAt",
          i.donated_at AS "donatedAt", statement_timestamp() AS "asOf", s.disputed,
          s.verified_claim_id AS "verifiedClaim", s.release_claim_id AS "releaseClaim", h.recorded_at AS "handedAt",
          i.high_value AS "highValue", i.sensitive, s.manager_required AS "managerRequired", s.approved_claim_id AS "approvedClaim"
        FROM found_items i JOIN item_release_state s ON s.id=i.id LEFT JOIN claim_handovers h ON h.item_id=i.id WHERE i.id=$1
      `, [itemId]),
      database().query<{
        id: string; email: string; description: string; submittedAt: Date;
        decision: "approved" | "declined" | null; reviewer: string | null; decidedAt: Date | null;
        deadline: Date | null; location: string | null; instructions: string | null;
        emailStatus: string | null; emailAt: Date | null; method: "pickup" | "shipment" | null;
        handler: string | null; handedAt: Date | null; recipient: string | null; carrier: string | null;
        tracking: string | null; demonstratedUnlock: boolean;
        managerApprovedBy: string | null; managerApprovedAt: Date | null;
        followups: { id: string; question: string; answer: string | null; askedBy: string; askedAt: Date; answeredAt: Date | null }[];
      }>(`
        SELECT c.id, c.claimant_key AS email, c.description, c.submitted_at AS "submittedAt",
          r.decision, r.reviewer_name AS reviewer, r.decided_at AS "decidedAt", r.pickup_deadline AS deadline,
          r.pickup_location AS location, r.pickup_instructions AS instructions,
          r.email_status AS "emailStatus", r.email_updated_at AS "emailAt",
          h.method, h.staff_name AS handler, h.recorded_at AS "handedAt", h.recipient, h.carrier, h.tracking,
          h.demonstrated_unlock AS "demonstratedUnlock", a.manager_name AS "managerApprovedBy", a.decided_at AS "managerApprovedAt",
          COALESCE(followups.entries, '[]'::json) AS followups
        FROM guest_claims c LEFT JOIN claim_reviews r ON r.claim_id=c.id LEFT JOIN claim_handovers h ON h.claim_id=c.id
        LEFT JOIN sensitive_claim_approvals a ON a.claim_id=c.id
        LEFT JOIN LATERAL (
          SELECT json_agg(json_build_object('id',q.id, 'question',q.question, 'answer',q.answer, 'askedBy',q.asked_by,
            'askedAt',q.asked_at, 'answeredAt',q.answered_at) ORDER BY q.asked_at) AS entries
          FROM claim_followups q WHERE q.claim_id=c.id
        ) followups ON true
        WHERE c.item_id=$1 ORDER BY c.submitted_at
      `, [itemId]),
      database().query<{
        id: string; guest: string; email: string; source: "stay" | "report"; primaryStay: boolean;
        checkIn: string | null; checkout: string | null; nonce: string | null; delivery: string | null; expiresAt: Date | null;
      }>(`
        WITH contacts AS (
          SELECT s.id, s.guest_name AS guest, lower(btrim(s.guest_email)) AS email, 'stay' AS source,
            COALESCE(s.id=i.stay_id, false) AS "primaryStay",
            to_char(s.check_in, 'YYYY-MM-DD"T"HH24:MI') AS "checkIn",
            to_char(s.checkout, 'YYYY-MM-DD"T"HH24:MI') AS checkout
          FROM found_items i JOIN guest_stays s ON s.room_id=i.room_id WHERE i.id=$1
          UNION ALL
          SELECT 'report:' || id::text, guest_name, lower(btrim(guest_email)), 'report', false, NULL, NULL
          FROM lost_reports WHERE matched_item_id=$1
        )
        SELECT contacts.*, n.nonce, CASE WHEN n.expires_at<=clock_timestamp() THEN 'expired' ELSE n.delivery END AS delivery, n.expires_at AS "expiresAt"
        FROM contacts LEFT JOIN LATERAL (
          SELECT nonce, delivery, expires_at FROM claim_invitations WHERE item_id=$1 AND claimant_key=contacts.email
          ORDER BY expires_at DESC, nonce DESC LIMIT 1
        ) n ON true ORDER BY "primaryStay" DESC, "checkIn" DESC NULLS LAST, id
      `, [itemId]),
      database().query<{ id: string; date: Date; decision: "extended" | "donated"; manager: string; details: string; deadline: Date | null }>(
        "SELECT id, recorded_at AS date, decision, manager_name AS manager, details, new_deadline AS deadline FROM item_hold_events WHERE item_id=$1 ORDER BY recorded_at", [itemId],
      ),
      database().query<{ id: string; claimId: string; date: Date; manager: string; reason: string }>(
        'SELECT id, claim_id AS "claimId", decided_at AS date, manager_name AS manager, reason FROM claim_dispute_resolutions WHERE item_id=$1 ORDER BY decided_at', [itemId],
      ),
      database().query<{ email: string; delivery: string; issuedAt: Date }>(
        "SELECT claimant_key AS email, delivery, expires_at - interval '24 hours' AS \"issuedAt\" FROM claim_invitations WHERE item_id=$1 ORDER BY expires_at", [itemId],
      ),
      database().query<{ staff: string; date: Date; highValue: boolean; sensitive: boolean }>(
        'SELECT staff_name AS staff, recorded_at AS date, high_value AS "highValue", sensitive FROM item_flag_events WHERE item_id=$1 ORDER BY recorded_at', [itemId],
      ),
    ]);
    const item = items.rows[0];
    if (!item) return { error: "This item is no longer available." };
    return { item, claims: claims.rows, contacts: contacts.rows, events: events.rows, resolutions: resolutions.rows, invitations: invitations.rows,
      flagEvents: flagEvents.rows, manager: canManageCustody(staff.role) };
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
  if (!(form instanceof FormData)) return { error: "Choose a claim decision." };
  const claimId = field(form, "claim");
  const decision = field(form, "decision");
  const approving = decision === "approved";
  const location = field(form, "location");
  const instructions = field(form, "instructions");
  if (!uuidPattern.test(claimId) || (!approving && decision !== "declined")) return { error: "Choose a claim decision." };
  if (approving && (!location || location.length > 160 || !instructions || instructions.length > 1500)) {
    return { error: "Enter a pickup location and instructions within the field limits." };
  }
  if ([location, instructions].some(hasPrivateIdentifiers)) return { error: privateDetailsHint };
  try {
    const result = await transaction(async (client) => {
      const item = await lockItem(client, itemId);
      if (!item) return { error: "The item is no longer in hotel custody." };
      if (approving && (item.sensitive || requiresSecureStorage(item.category)) && !canManageCustody(staff.role)) {
        return { error: "A manager must approve this sensitive claim." };
      }
      const { rows: [state] } = await client.query<{ claimant_count: number; verified_claim_id: string | null }>(
        "SELECT claimant_count, verified_claim_id FROM item_claim_state WHERE id=$1", [itemId],
      );
      if (approving && state.claimant_count > 1 && state.verified_claim_id !== claimId) {
        return { error: "A manager must select the verified claim before approval." };
      }
      const saved = await client.query(`
        INSERT INTO claim_reviews (item_id, claim_id, decision, reviewer_id, reviewer_name, decided_at, pickup_location, pickup_instructions, pickup_deadline)
        SELECT c.item_id, c.id, $3, $4, $5, clock.at, $6, $7, CASE WHEN $3='approved' THEN clock.at + interval '336 hours' END
        FROM guest_claims c CROSS JOIN (SELECT statement_timestamp() AS at) clock
        WHERE c.item_id=$1 AND c.id=$2
          AND ($3='declined' OR NOT EXISTS (SELECT 1 FROM claim_followups q WHERE q.claim_id=c.id AND q.answered_at IS NULL))
        ON CONFLICT (claim_id) DO NOTHING
      `, [itemId, claimId, decision, staff.id, staff.name, approving ? location : null, approving ? instructions : null]);
      if (!saved.rowCount) return { error: "This claim was reviewed, is unavailable, or is waiting for the guest’s reply." };
      if (approving && (item.sensitive || requiresSecureStorage(item.category))) {
        await client.query("INSERT INTO sensitive_claim_approvals (claim_id,manager_id,manager_name) VALUES ($1,$2,$3)", [claimId, staff.id, staff.name]);
      }
      return {};
    });
    if (result.error) return result;
  } catch {
    return { error: "The review could not be saved. Reopen the item to check its status." };
  }
  if (approving && form.get("sendEmail") === "on") return sendClaimApprovalEmail(itemId, claimId);
  return {};
}

export async function sendClaimApprovalEmail(itemId: string, claimId: string) {
  if (!await authorized(itemId)) return { error: "Front desk or manager access is required." };
  if (typeof claimId !== "string" || !uuidPattern.test(claimId)) return { error: "Choose an approved claim." };
  try { return await sendApprovalEmail(itemId, claimId); } catch {
    return { error: "Email delivery could not be confirmed. The review decision is saved." };
  }
}

export async function recordClaimHandover(itemId: string, form: FormData) {
  const staff = await authorized(itemId);
  if (!staff) return { error: "Front desk or manager access is required." };
  if (!(form instanceof FormData)) return { error: "Choose an approved claim." };
  const claimId = field(form, "claim");
  const method = field(form, "method");
  const recipient = field(form, "recipient");
  const carrier = field(form, "carrier");
  const tracking = field(form, "tracking");
  const pickup = method === "pickup";
  if (!uuidPattern.test(claimId) || (pickup ? !recipient || recipient.length > 120 :
    method !== "shipment" || !carrier || carrier.length > 120 || !tracking || tracking.length > 120)) {
    return { error: "Enter the recipient name or the carrier and tracking number." };
  }
  if ([recipient, carrier].some(hasPrivateIdentifiers)) return { error: privateDetailsHint };
  try {
    return await transaction(async (client) => {
      const item = await lockItem(client, itemId);
      if (!item) return { error: "Handover can be recorded only once while the item is in custody." };
      const secure = requiresSecureStorage(item.category);
      if (secure && !pickup) return { error: "Passports and bank cards must be collected in person." };
      const unlock = pickup && isUnlockable(item.category);
      if (unlock && form.get("unlock") !== "on") return { error: "Confirm the guest demonstrated unlock at pickup." };
      const { rows: [state] } = await client.query<{ disputed: boolean; release_claim_id: string | null; approval_on_hold: boolean }>(
        "SELECT disputed, release_claim_id, approval_on_hold FROM item_release_state WHERE id=$1", [itemId],
      );
      if (state.disputed) return { error: "This item is disputed. A manager must verify a claim before release." };
      if (state.approval_on_hold) return { error: "A manager must approve this sensitive claim before release." };
      if (state.release_claim_id !== claimId) return { error: "Handover requires the approved claim cleared for release." };
      const result = await client.query(`
        INSERT INTO claim_handovers (item_id, claim_id, method, staff_id, staff_name, recipient, carrier, tracking, demonstrated_unlock)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (item_id) DO NOTHING
      `, [itemId, claimId, method, staff.id, staff.name, pickup ? recipient : null, pickup ? null : carrier, pickup ? null : tracking, unlock]);
      return result.rowCount ? {} : { error: "Handover can be recorded only once." };
    });
  } catch {
    return { error: "The handover could not be saved. Reopen the item to check its status." };
  }
}

export async function changeReleaseFlags(itemId: string, form: FormData) {
  const staff = await authorized(itemId);
  if (!staff || !canManageCustody(staff.role)) return { error: "Manager access is required." };
  if (!(form instanceof FormData)) return { error: "Choose the item flags." };
  const highValue = form.get("highValue") === "on";
  const sensitive = form.get("sensitive") === "on";
  try {
    return await transaction(async (client) => {
      const item = await lockItem(client, itemId);
      if (!item) return { error: "The item is no longer in hotel custody." };
      if (item.high_value === highValue && item.sensitive === sensitive) return {};
      await client.query("UPDATE found_items SET high_value=$2,sensitive=$3 WHERE id=$1", [itemId, highValue, sensitive]);
      await client.query("INSERT INTO item_flag_events (item_id,staff_id,staff_name,high_value,sensitive) VALUES ($1,$2,$3,$4,$5)",
        [itemId, staff.id, staff.name, highValue, sensitive]);
      return {};
    });
  } catch { return { error: "The flags could not be saved. Refresh to check their status." }; }
}

export async function approveSensitiveRelease(itemId: string, claimId: string) {
  const staff = await authorized(itemId);
  if (!staff || !canManageCustody(staff.role)) return { error: "Manager access is required." };
  if (typeof claimId !== "string" || !uuidPattern.test(claimId)) return { error: "Choose the approved claim." };
  try {
    return await transaction(async (client) => {
      if (!await lockItem(client, itemId)) return { error: "The item is no longer in hotel custody." };
      const saved = await client.query(`
        INSERT INTO sensitive_claim_approvals (claim_id,manager_id,manager_name)
        SELECT approved_claim_id,$3,$4 FROM item_release_state
        WHERE id=$1 AND approved_claim_id=$2 AND approval_on_hold
        ON CONFLICT (claim_id) DO NOTHING
      `, [itemId, claimId, staff.id, staff.name]);
      return saved.rowCount ? {} : { error: "This claim is no longer awaiting sensitive approval." };
    });
  } catch { return { error: "The manager approval could not be saved." }; }
}

export async function askClaimQuestion(itemId: string, form: FormData) {
  const staff = await authorized(itemId);
  if (!staff) return { error: "Front desk or manager access is required." };
  if (!(form instanceof FormData)) return { error: "Enter one question." };
  const claim = field(form, "claim");
  const question = field(form, "question");
  if (!uuidPattern.test(claim) || !question || question.length > 1000) return { error: "Enter a question up to 1,000 characters." };
  if (hasPrivateIdentifiers(question)) return { error: privateDetailsHint };
  try {
    return await transaction(async (client) => {
      const item = await lockItem(client, itemId);
      if (!item || requiresSecureStorage(item.category)) return { error: "Verify this item in person." };
      if (item.category === "Wallet" && mentionsWalletContents(question)) return { error: "Ask about the wallet’s exterior only." };
      const result = await client.query(`
        INSERT INTO claim_followups (claim_id, question, asked_by)
        SELECT c.id, $3, $4 FROM guest_claims c WHERE c.id=$2 AND c.item_id=$1
          AND NOT EXISTS (SELECT 1 FROM claim_reviews r WHERE r.claim_id=c.id)
        ON CONFLICT DO NOTHING
      `, [itemId, claim, question, staff.name]);
      return result.rowCount ? {} : { error: "Only one unanswered question is allowed for a claim awaiting review." };
    });
  } catch { return { error: "The question couldn’t be saved." }; }
}

export async function resolveClaimDispute(itemId: string, form: FormData) {
  const staff = await authorized(itemId);
  if (!staff || !canManageCustody(staff.role)) return { error: "Manager access is required." };
  if (!(form instanceof FormData)) return { error: "Choose a verified claimant and enter a reason." };
  const claim = field(form, "claim");
  const reason = field(form, "reason");
  if (!uuidPattern.test(claim) || !reason || reason.length > 500) return { error: "Choose a verified claimant and enter a reason." };
  if (hasPrivateIdentifiers(reason)) return { error: privateDetailsHint };
  try {
    return await transaction(async (client) => {
      if (!await lockItem(client, itemId)) return { error: "The item is no longer in hotel custody." };
      const result = await client.query(`
        INSERT INTO claim_dispute_resolutions (item_id, claim_id, claimant_count, manager_name, reason)
        SELECT s.id, c.id, s.claimant_count, $3, $4 FROM item_claim_state s JOIN guest_claims c ON c.item_id=s.id
        LEFT JOIN claim_reviews r ON r.claim_id=c.id
        WHERE s.id=$1 AND c.id=$2 AND s.disputed AND r.decision IS DISTINCT FROM 'declined'
      `, [itemId, claim, staff.name, reason]);
      return result.rowCount ? {} : { error: "This dispute has changed or the selected claim was declined." };
    });
  } catch { return { error: "The dispute decision couldn’t be saved." }; }
}

export async function confirmClaimStay(itemId: string, stayId: string) {
  if (!await authorized(itemId)) return { error: "Front desk or manager access is required." };
  if (typeof stayId !== "string" || !stayId || stayId.length > 100) return { error: "Choose a stay first." };
  try {
    const result = await database().query(`
      UPDATE found_items i SET stay_id=s.id FROM guest_stays s
      WHERE i.id=$1 AND i.stay_id IS NULL AND i.donated_at IS NULL AND i.room_id=s.room_id AND s.id=$2
        AND NOT EXISTS (SELECT 1 FROM claim_handovers h WHERE h.item_id=i.id)
    `, [itemId, stayId]);
    return result.rowCount ? { linked: true } : { error: "That stay could not be linked. Reopen the item to see the current match." };
  } catch { return { error: "The stay couldn’t be linked. Try again." }; }
}

export async function inviteGuest(itemId: string, source: string, renewNonce?: string) {
  const staff = await authorized(itemId);
  if (!staff) return { error: "Front desk or manager access is required." };
  if (typeof source !== "string" || !source || source.length > 100 ||
    (renewNonce !== undefined && (typeof renewNonce !== "string" || !uuidPattern.test(renewNonce)))) return { error: "Choose the intended guest first." };
  try { return await sendInvitation(itemId, source, renewNonce, staff.workspaceId); } catch {
    return { error: "The invitation could not be confirmed. Try again." };
  }
}

export async function checkGuestClaim(token: unknown): Promise<ClaimResult> {
  try { return await readClaim(token); } catch { return { state: "unavailable" }; }
}

export async function submitGuestClaim(token: unknown, description: unknown, questionId?: string): Promise<ClaimResult | { error: string }> {
  if (typeof description !== "string" || !description.trim() || description.length > 2000 ||
    (questionId !== undefined && (typeof questionId !== "string" || !uuidPattern.test(questionId)))) {
    return { error: "Enter a description or reply up to 2,000 characters." };
  }
  if (hasPrivateIdentifiers(description)) return { error: privateDetailsHint };
  try { return await recordClaim(token, description.trim(), questionId); } catch {
    return { error: "Your claim couldn’t be saved. Your answer is still here. Try again." };
  }
}
