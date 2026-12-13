import { NextResponse } from "next/server";
import { staffReservationActionSchema } from "@/lib/reservation-validators";
import { staffTransitionReservation } from "@/lib/reservations/engine";
import { getStaff } from "@/lib/staff-session";
import { firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (staff.role !== "front_desk" && staff.role !== "manager") {
    return NextResponse.json({ error: "Front Desk or Manager permissions are required." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid reservation ID." }, { status: 400 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = staffReservationActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  try {
    const result = await staffTransitionReservation({
      reservationId: id,
      action: parsed.data.action,
      staff: { id: staff.id, name: staff.name, workspaceId: staff.workspaceId },
      note: parsed.data.note,
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, stayId: result.stayId ?? null }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Could not update reservation status right now." }, { status: 503 });
  }
}
