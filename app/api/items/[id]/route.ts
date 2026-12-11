import { NextResponse } from "next/server";
import { itemIdPattern } from "@/lib/claims";
import { database, getFoundItemById } from "@/lib/database";
import { requiresSecureStorage } from "@/lib/item-safety";
import { canArchiveOrDeleteItems, canEditItems } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";
import { firstZodError, foundItemUpdateSchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { id } = await params;
  if (!itemIdPattern.test(id)) return NextResponse.json({ error: "Item not found." }, { status: 404 });

  const item = await getFoundItemById(id, staff.workspaceId);
  if (!item) return NextResponse.json({ error: "Item not found." }, { status: 404 });

  return NextResponse.json({ item }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canEditItems(staff.role)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { id } = await params;
  if (!itemIdPattern.test(id)) return NextResponse.json({ error: "Item not found." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = foundItemUpdateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });

  const secure = requiresSecureStorage(parsed.data.category);
  const updated = await database().query(
    `UPDATE found_items
     SET category = $3, description = $4, shelf = $5,
         brand = $6, model = $7, color = $8, material = $9, distinguishing_features = $10,
         updated_at = clock_timestamp(),
         embedding_json = NULL, embedding_text_hash = NULL, embedding_updated_at = NULL
     WHERE id = $1 AND workspace_id = $2
       AND archived_at IS NULL AND donated_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM claim_handovers h WHERE h.item_id = found_items.id)
     RETURNING id`,
    [
      id,
      staff.workspaceId,
      parsed.data.category,
      secure ? "Held in secure storage." : parsed.data.description,
      parsed.data.shelf,
      secure ? null : parsed.data.brand ?? null,
      secure ? null : parsed.data.model ?? null,
      secure ? null : parsed.data.color ?? null,
      secure ? null : parsed.data.material ?? null,
      secure ? null : parsed.data.distinguishingFeatures ?? null,
    ],
  );

  if (!updated.rowCount) {
    return NextResponse.json({ error: "Item not found or cannot be edited." }, { status: 404 });
  }
  const item = await getFoundItemById(id, staff.workspaceId);
  return NextResponse.json({ item });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canArchiveOrDeleteItems(staff.role)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { id } = await params;
  if (!itemIdPattern.test(id)) return NextResponse.json({ error: "Item not found." }, { status: 404 });

  const db = database();
  const { rows: [check] } = await db.query<{ id: string; has_history: boolean }>(
    `SELECT i.id,
       (
         EXISTS (SELECT 1 FROM guest_claims c WHERE c.item_id = i.id) OR
         EXISTS (SELECT 1 FROM claim_handovers h WHERE h.item_id = i.id) OR
         EXISTS (SELECT 1 FROM lost_reports r WHERE r.matched_item_id = i.id) OR
         EXISTS (SELECT 1 FROM ai_match_candidates a WHERE a.item_id = i.id) OR
         i.donated_at IS NOT NULL
       ) AS has_history
     FROM found_items i
     WHERE i.id = $1 AND i.workspace_id = $2`,
    [id, staff.workspaceId],
  );
  if (!check) return NextResponse.json({ error: "Item not found." }, { status: 404 });

  if (check.has_history) {
    await db.query(
      "UPDATE found_items SET archived_at = clock_timestamp(), updated_at = clock_timestamp() WHERE id = $1 AND workspace_id = $2",
      [id, staff.workspaceId],
    );
    return NextResponse.json({ action: "archived", id });
  }

  await db.query("DELETE FROM found_items WHERE id = $1 AND workspace_id = $2", [id, staff.workspaceId]);
  return NextResponse.json({ action: "deleted", id });
}
