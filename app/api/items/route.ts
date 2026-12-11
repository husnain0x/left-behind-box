import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { database } from "@/lib/database";
import { saveFoundItem } from "@/lib/save-found-item";
import { requiresSecureStorage } from "@/lib/item-safety";
import { getStaff } from "@/lib/staff-session";
import { firstZodError, foundItemCreateApiSchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim().toLowerCase();
  const category = (sp.get("category") ?? "").trim();
  const status = (sp.get("status") ?? "active").trim();
  const page = Math.max(1, Number.parseInt(sp.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(sp.get("pageSize") ?? "12", 10) || 12));
  const offset = (page - 1) * pageSize;

  try {
    const where: string[] = ["i.workspace_id = $1"];
    const params: unknown[] = [staff.workspaceId];

    if (status === "archived") {
      where.push("i.archived_at IS NOT NULL");
    } else {
      where.push("i.archived_at IS NULL");
      if (status === "in_custody") {
        where.push("i.donated_at IS NULL AND h.item_id IS NULL");
      } else if (status === "returned") {
        where.push("h.item_id IS NOT NULL");
      } else if (status === "donated") {
        where.push("i.donated_at IS NOT NULL");
      } else if (status === "flagged") {
        where.push("(i.high_value OR i.sensitive OR i.category IN ('Passport','Bank card'))");
      }
    }

    if (category) {
      params.push(category);
      where.push(`i.category = $${params.length}`);
    }

    if (q) {
      params.push(`%${q}%`);
      const idx = params.length;
      where.push(
        `(lower(i.id) LIKE $${idx} OR lower(i.description) LIKE $${idx} OR lower(i.shelf) LIKE $${idx} OR lower(COALESCE(i.brand,'')) LIKE $${idx} OR lower(COALESCE(i.color,'')) LIKE $${idx} OR lower(COALESCE(r.label,'Lobby')) LIKE $${idx})`,
      );
    }

    const whereSql = where.join(" AND ");
    const countResult = await database().query<{ total: number }>(
      `SELECT count(*)::int AS total
       FROM found_items i
       LEFT JOIN rooms r ON r.id = i.room_id
       LEFT JOIN claim_handovers h ON h.item_id = i.id
       WHERE ${whereSql}`,
      params,
    );

    const listParams = [...params, pageSize, offset];
    const itemsResult = await database().query(
      `SELECT i.id, i.category, i.description, i.brand, i.model, i.color, i.material,
              i.distinguishing_features AS "distinguishingFeatures",
              COALESCE(i.room_id, 'lobby') AS location,
              COALESCE(r.label, 'Lobby') AS "locationName",
              to_char(i.found_at, 'YYYY-MM-DD"T"HH24:MI') AS "foundAt",
              i.shelf, i.high_value AS "highValue", i.sensitive,
              i.donated_at AS "donatedAt", i.archived_at AS "archivedAt",
              h.method AS "custodyMethod"
       FROM found_items i
       LEFT JOIN rooms r ON r.id = i.room_id
       LEFT JOIN claim_handovers h ON h.item_id = i.id
       WHERE ${whereSql}
       ORDER BY i.item_number DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      listParams,
    );

    const total = countResult.rows[0]?.total ?? 0;
    return NextResponse.json(
      {
        items: itemsResult.rows,
        pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Found items couldn’t load." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = foundItemCreateApiSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const d = parsed.data;
  const secure = requiresSecureStorage(d.category);
  try {
    const saved = await saveFoundItem(
      {
        category: d.category,
        description: secure ? "Held in secure storage." : d.description,
        foundAt: d.foundAt,
        location: d.location,
        shelf: d.shelf,
        stayId: d.stayId ?? null,
        brand: secure ? null : d.brand ?? null,
        model: secure ? null : d.model ?? null,
        color: secure ? null : d.color ?? null,
        material: secure ? null : d.material ?? null,
        distinguishingFeatures: secure ? null : d.distinguishingFeatures ?? null,
      },
      staff,
      randomUUID(),
      null,
      { highValue: d.highValue, sensitive: d.sensitive },
    );
    return NextResponse.json({ id: saved.id }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not save found item. Verify room and stay details." }, { status: 400 });
  }
}
