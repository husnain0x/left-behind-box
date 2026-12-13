import { NextResponse } from "next/server";
import { database } from "@/lib/database";
import { roomBlockCreateSchema, roomOperationalUpdateSchema } from "@/lib/reservation-validators";
import { listOperationalRooms } from "@/lib/reservations/engine";
import { isHotelStaff } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function GET() {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!isHotelStaff(staff.role)) {
    return NextResponse.json({ error: "Hotel staff access is required for room operations." }, { status: 403 });
  }

  const [rooms, blocks] = await Promise.all([
    listOperationalRooms(),
    database().query<{
      id: string;
      room_id: string;
      start_date: string;
      end_date: string;
      reason: string;
    }>(
      `SELECT id, room_id, to_char(start_date, 'YYYY-MM-DD') AS start_date,
              to_char(end_date, 'YYYY-MM-DD') AS end_date, reason
       FROM room_blocks
       WHERE end_date >= (now() AT TIME ZONE hotel_time_zone())::date
       ORDER BY start_date ASC`,
    ),
  ]);

  return NextResponse.json(
    {
      rooms,
      blocks: blocks.rows.map((b) => ({
        id: b.id,
        roomId: b.room_id,
        startDate: b.start_date,
        endDate: b.end_date,
        reason: b.reason,
      })),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!isHotelStaff(staff.role)) {
    return NextResponse.json({ error: "Hotel staff permissions required." }, { status: 403 });
  }

  let body: { roomId?: string } & Record<string, unknown>;
  try {
    body = (await request.json()) as { roomId?: string } & Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const roomId = String(body.roomId ?? "").trim();
  if (!roomId) return NextResponse.json({ error: "roomId is required." }, { status: 400 });

  const parsed = roomOperationalUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  // Housekeeping can only update housekeeping_status and notes; Manager/Front Desk can update operationalStatus/isReservable.
  const canManageAvailability = staff.role === "manager" || staff.role === "front_desk";
  if ((parsed.data.operationalStatus !== undefined || parsed.data.isReservable !== undefined) && !canManageAvailability) {
    return NextResponse.json({ error: "Only Front Desk or Manager can change room reservation eligibility." }, { status: 403 });
  }

  const sets: string[] = [];
  const params: unknown[] = [roomId];
  if (parsed.data.housekeepingStatus !== undefined) {
    params.push(parsed.data.housekeepingStatus);
    sets.push(`housekeeping_status = $${params.length}`);
  }
  if (parsed.data.notes !== undefined) {
    params.push(parsed.data.notes);
    sets.push(`notes = $${params.length}`);
  }
  if (canManageAvailability && parsed.data.operationalStatus !== undefined) {
    params.push(parsed.data.operationalStatus);
    sets.push(`operational_status = $${params.length}`);
  }
  if (canManageAvailability && parsed.data.isReservable !== undefined) {
    params.push(parsed.data.isReservable);
    sets.push(`is_reservable = $${params.length}`);
  }

  if (!sets.length) return NextResponse.json({ error: "No updates provided." }, { status: 400 });

  const updated = await database().query(`UPDATE rooms SET ${sets.join(", ")} WHERE id = $1`, params);
  if (!updated.rowCount) return NextResponse.json({ error: "Room not found." }, { status: 404 });

  return NextResponse.json({ ok: true }, { status: 200 });
}

export async function POST(request: Request) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (staff.role !== "manager") {
    return NextResponse.json({ error: "Manager access is required to create room maintenance blocks." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = roomBlockCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { rows: [block] } = await database().query<{ id: string }>(
    `INSERT INTO room_blocks (room_id, start_date, end_date, reason, created_by)
     VALUES ($1, $2::date, $3::date, $4, $5)
     RETURNING id`,
    [parsed.data.roomId, parsed.data.startDate, parsed.data.endDate, parsed.data.reason, staff.id],
  );

  return NextResponse.json({ id: block.id }, { status: 201 });
}

export async function DELETE(request: Request) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (staff.role !== "manager") {
    return NextResponse.json({ error: "Manager access is required to remove maintenance blocks." }, { status: 403 });
  }
  const { searchParams } = new URL(request.url);
  const blockId = searchParams.get("blockId") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(blockId)) {
    return NextResponse.json({ error: "Invalid blockId." }, { status: 400 });
  }
  await database().query("DELETE FROM room_blocks WHERE id = $1", [blockId]);
  return NextResponse.json({ ok: true }, { status: 200 });
}
