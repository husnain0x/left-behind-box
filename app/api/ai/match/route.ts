import { NextResponse } from "next/server";
import { runLostReportMatchingPipeline } from "@/lib/ai/pipeline";
import { canUseAiMatching } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";
import { aiMatchRequestSchema, firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(request: Request) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canUseAiMatching(staff.role)) {
    return NextResponse.json({ error: "Front desk, manager, or workspace access is required for AI matching." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = aiMatchRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  try {
    const result = await runLostReportMatchingPipeline({
      reportId: parsed.data.reportId,
      workspaceId: staff.workspaceId,
      actor: { id: staff.id, name: staff.name, aiDailyLimit: staff.aiDailyLimit },
      triggerType: "manual",
      forceRefresh: parsed.data.forceRefresh,
    });

    if (result.error) {
      return NextResponse.json(
        { error: result.error, usage: result.usage },
        { status: result.status ?? 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      { run: result.run, usage: result.usage },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "AI analysis could not be completed right now. Please try again or match manually." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
