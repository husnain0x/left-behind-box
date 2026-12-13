import { NextResponse } from "next/server";
import { listReservationsForStaff } from "@/lib/reservations/engine";
import { getStaff } from "@/lib/staff-session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (staff.role !== "front_desk" && staff.role !== "manager") {
    return NextResponse.json({ error: "Front Desk or Manager access is required to view hotel reservations." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status") ?? "all";
  const search = searchParams.get("q") ?? "";

  try {
    const reservations = await listReservationsForStaff({ status, search });
    return NextResponse.json({ reservations }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to load hotel reservations right now." }, { status: 503 });
  }
}
