import { NextResponse } from "next/server";
import { uuidPattern } from "@/lib/claims";
import { database } from "@/lib/database";
import { canArchiveOrDeleteItems, canManageStays } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canManageStays(staff.role)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { id } = await params;
  if (!uuidPattern.test(id)) return NextResponse.json({ error: "Report not found." }, { status: 404 });

  const { rows: [report] } = await database().query(
    `SELECT id, guest_name AS "guestName", guest_email AS "guestEmail", category,
            to_char(lost_on, 'YYYY-MM-DD') AS "lostOn", location, description,
            brand, model, color, material, distinguishing_features AS "distinguishingFeatures",
            clarification_status AS "clarificationStatus", matched_item_id AS "matchedItemId",
            submitted_at AS "submittedAt"
     FROM lost_reports
     WHERE id = $1 AND workspace_id = $2 AND archived_at IS NULL`,
    [id, staff.workspaceId],
  );
  if (!report) return NextResponse.json({ error: "Report not found." }, { status: 404 });

  return NextResponse.json({ report }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canArchiveOrDeleteItems(staff.role)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { id } = await params;
  if (!uuidPattern.test(id)) return NextResponse.json({ error: "Report not found." }, { status: 404 });

  const db = database();
  const { rows: [row] } = await db.query<{ matched_item_id: string | null; has_ai: boolean }>(
    `SELECT r.matched_item_id, EXISTS (SELECT 1 FROM ai_match_runs m WHERE m.report_id = r.id) AS has_ai
     FROM lost_reports r WHERE r.id = $1 AND r.workspace_id = $2`,
    [id, staff.workspaceId],
  );
  if (!row) return NextResponse.json({ error: "Report not found." }, { status: 404 });

  if (row.matched_item_id || row.has_ai) {
    await db.query("UPDATE lost_reports SET archived_at = clock_timestamp() WHERE id = $1 AND workspace_id = $2", [
      id,
      staff.workspaceId,
    ]);
    return NextResponse.json({ action: "archived", id });
  }

  await db.query("DELETE FROM lost_reports WHERE id = $1 AND workspace_id = $2", [id, staff.workspaceId]);
  return NextResponse.json({ action: "deleted", id });
}
