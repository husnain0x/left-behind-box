import { NextResponse } from "next/server";
import { uuidPattern } from "@/lib/claims";
import { database } from "@/lib/database";
import { canUseAiMatching } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";
import { aiFeedbackSchema, firstZodError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ runId: string }> }) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canUseAiMatching(staff.role)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { runId } = await params;
  if (!uuidPattern.test(runId)) return NextResponse.json({ error: "Analysis run not found." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = aiFeedbackSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });

  const { candidateId, decision, useful, note } = parsed.data;
  if (decision === undefined && useful === undefined && note === undefined) {
    return NextResponse.json({ error: "Provide a staff decision or usefulness feedback." }, { status: 400 });
  }

  try {
    const db = database();
    const { rows: [updated] } = await db.query(
      `UPDATE ai_match_candidates
       SET
         staff_decision = COALESCE($4, staff_decision),
         decided_by = CASE WHEN $4 IS NOT NULL THEN $5 ELSE decided_by END,
         decided_by_name = CASE WHEN $4 IS NOT NULL THEN $6 ELSE decided_by_name END,
         decided_at = CASE WHEN $4 IS NOT NULL THEN clock_timestamp() ELSE decided_at END,
         feedback_useful = COALESCE($7, feedback_useful),
         feedback_note = CASE WHEN $8::boolean THEN $9 ELSE feedback_note END,
         feedback_by = CASE WHEN $7 IS NOT NULL OR $8::boolean THEN $5 ELSE feedback_by END,
         feedback_at = CASE WHEN $7 IS NOT NULL OR $8::boolean THEN clock_timestamp() ELSE feedback_at END
       WHERE id = $1 AND run_id = $2 AND workspace_id = $3
         AND ($4::text IS NULL OR staff_decision = 'pending')
       RETURNING id, staff_decision AS "staffDecision", decided_by_name AS "decidedByName",
                 feedback_useful AS "feedbackUseful", feedback_note AS "feedbackNote"`,
      [
        candidateId,
        runId,
        staff.workspaceId,
        decision ?? null,
        staff.id,
        staff.name,
        useful ?? null,
        note !== undefined,
        note ?? null,
      ],
    );

    if (!updated) {
      return NextResponse.json({ error: "Candidate record not found in your workspace." }, { status: 404 });
    }

    return NextResponse.json({ candidate: updated });
  } catch {
    return NextResponse.json({ error: "Could not save feedback. Please try again." }, { status: 500 });
  }
}
