import { NextResponse } from "next/server";
import { uuidPattern } from "@/lib/claims";
import { loadAiRunById } from "@/lib/ai/pipeline";
import { canUseAiMatching } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canUseAiMatching(staff.role)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { runId } = await params;
  if (!uuidPattern.test(runId)) return NextResponse.json({ error: "Analysis run not found." }, { status: 404 });

  const run = await loadAiRunById(runId, staff.workspaceId);
  if (!run) return NextResponse.json({ error: "Analysis run not found." }, { status: 404 });

  return NextResponse.json({ run }, { headers: { "Cache-Control": "no-store" } });
}
