import { NextResponse } from "next/server";
import { readDashboardAnalytics } from "@/lib/dashboard-analytics";
import { getStaff } from "@/lib/staff-session";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getStaff();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    const analytics = await readDashboardAnalytics(user);
    return NextResponse.json(analytics, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Dashboard analytics couldn’t load." }, { status: 503 });
  }
}
