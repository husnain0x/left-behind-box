import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { database } from "@/lib/database";
import { requiresSecureStorage } from "@/lib/item-safety";
import { canManageStays } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";
import { firstZodError, lostReportInputSchema } from "@/lib/validators";
import { generateTrackingToken } from "@/lib/workspace-seed";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canManageStays(staff.role)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const sp = request.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim().toLowerCase();
  const status = (sp.get("status") ?? "open").trim();
  const category = (sp.get("category") ?? "").trim();
  const page = Math.max(1, Number.parseInt(sp.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(30, Math.max(1, Number.parseInt(sp.get("pageSize") ?? "10", 10) || 10));
  const offset = (page - 1) * pageSize;

  const where: string[] = ["r.workspace_id = $1", "r.archived_at IS NULL"];
  const params: unknown[] = [staff.workspaceId];

  if (status === "open") {
    where.push("r.matched_item_id IS NULL");
  } else if (status === "matched") {
    where.push("r.matched_item_id IS NOT NULL");
  } else if (status === "clarification") {
    where.push("r.clarification_status = 'requested' AND r.matched_item_id IS NULL");
  }

  if (category) {
    params.push(category);
    where.push(`r.category = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    const idx = params.length;
    where.push(`(lower(r.guest_name) LIKE $${idx} OR lower(r.description) LIKE $${idx} OR lower(r.location) LIKE $${idx} OR lower(r.category) LIKE $${idx})`);
  }

  const whereSql = where.join(" AND ");
  try {
    const db = database();
    const [countRes, rowsRes] = await Promise.all([
      db.query<{ total: number }>(`SELECT count(*)::int AS total FROM lost_reports r WHERE ${whereSql}`, params),
      db.query(
        `SELECT r.id, r.guest_name AS "guestName", r.guest_email AS "guestEmail", r.category,
                to_char(r.lost_on, 'YYYY-MM-DD') AS "lostOn", r.location, r.description,
                r.brand, r.model, r.color, r.material, r.distinguishing_features AS "distinguishingFeatures",
                r.clarification_status AS "clarificationStatus", r.matched_item_id AS "matchedItemId",
                r.submitted_at AS "submittedAt"
         FROM lost_reports r
         WHERE ${whereSql}
         ORDER BY r.matched_at IS NOT NULL, r.submitted_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, pageSize, offset],
      ),
    ]);
    const total = countRes.rows[0]?.total ?? 0;
    return NextResponse.json(
      {
        reports: rowsRes.rows,
        pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Reports couldn’t load." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canManageStays(staff.role)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = lostReportInputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });

  const id = randomUUID();
  const tracking = generateTrackingToken();
  const secure = requiresSecureStorage(parsed.data.category);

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
      secure ? "" : parsed.data.description,
      secure ? null : parsed.data.brand ?? null,
      secure ? null : parsed.data.model ?? null,
      secure ? null : parsed.data.color ?? null,
      secure ? null : parsed.data.material ?? null,
      secure ? null : parsed.data.distinguishingFeatures ?? null,
      tracking.hash,
    ],
  );

  return NextResponse.json({ id, trackingToken: tracking.token }, { status: 201 });
}
