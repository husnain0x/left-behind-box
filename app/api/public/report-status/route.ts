import { NextResponse } from "next/server";
import { database } from "@/lib/database";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { runLostReportMatchingPipeline } from "@/lib/ai/pipeline";
import { firstZodError, guestClarificationReplySchema } from "@/lib/validators";
import { hashTrackingToken } from "@/lib/workspace-seed";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,64}$/;
const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

/**
 * POST /api/public/report-status
 * Action "check": Reads generic, privacy-safe report status and any open clarifying question.
 * Action "reply": Records the guest's clarification answer and triggers server-side AI re-evaluation.
 *
 * SECURITY INVARIANT: This public endpoint NEVER reveals whether a found item exists,
 * candidate IDs, similarity scores, photos, or hotel storage locations.
 */
export async function POST(request: Request) {
  const ip = clientIpFromHeaders(request.headers);
  const rate = await checkRateLimit(`public-report-status:${ip}`, 30, 900);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many status requests. Please wait a few minutes and try again." },
      { status: 429, headers: PRIVATE_HEADERS },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400, headers: PRIVATE_HEADERS });
  }

  const action = body.action === "reply" ? "reply" : "check";

  if (action === "check") {
    const token = typeof body.token === "string" ? body.token.trim() : "";
    if (!TOKEN_PATTERN.test(token)) {
      return NextResponse.json({ state: "invalid" }, { status: 200, headers: PRIVATE_HEADERS });
    }

    const tokenHash = hashTrackingToken(token);
    const { rows: [row] } = await database().query<{
      id: string;
      category: string;
      submitted_at: Date;
      clarification_status: string;
      open_clarification_id: string | null;
      open_question: string | null;
      answered_count: number;
    }>(
      `SELECT r.id, r.category, r.submitted_at, r.clarification_status,
              q.id AS open_clarification_id, q.question AS open_question,
              (SELECT count(*)::int FROM report_clarifications c WHERE c.report_id = r.id AND c.answered_at IS NOT NULL) AS answered_count
       FROM lost_reports r
       LEFT JOIN report_clarifications q ON q.report_id = r.id AND q.answered_at IS NULL
       WHERE r.tracking_token_hash = $1 AND r.archived_at IS NULL`,
      [tokenHash],
    );

    if (!row) {
      return NextResponse.json({ state: "invalid" }, { status: 200, headers: PRIVATE_HEADERS });
    }

    return NextResponse.json(
      {
        state: "valid",
        category: row.category,
        submittedAt: row.submitted_at.toISOString(),
        statusLabel: row.open_clarification_id
          ? "Additional detail requested"
          : row.answered_count > 0
            ? "Additional detail received — under staff review"
            : "Report received — under staff review",
        openClarification: row.open_clarification_id
          ? { id: row.open_clarification_id, question: row.open_question }
          : null,
      },
      { status: 200, headers: PRIVATE_HEADERS },
    );
  }

  // Action: submit guest clarification reply
  const parsed = guestClarificationReplySchema.safeParse({
    token: body.token,
    clarificationId: body.clarificationId,
    answer: body.answer,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400, headers: PRIVATE_HEADERS });
  }

  const db = database();
  const tokenHash = hashTrackingToken(parsed.data.token);
  const { rows: [report] } = await db.query<{ id: string; workspace_id: string }>(
    "SELECT id, workspace_id FROM lost_reports WHERE tracking_token_hash = $1 AND archived_at IS NULL",
    [tokenHash],
  );
  if (!report) {
    return NextResponse.json({ error: "This tracking link is invalid." }, { status: 404, headers: PRIVATE_HEADERS });
  }

  const updated = await db.query(
    `UPDATE report_clarifications
     SET answer = $3, answered_at = clock_timestamp()
     WHERE id = $1 AND report_id = $2 AND answered_at IS NULL`,
    [parsed.data.clarificationId, report.id, parsed.data.answer],
  );
  if (!updated.rowCount) {
    return NextResponse.json(
      { error: "This question has already been answered or is no longer open." },
      { status: 409, headers: PRIVATE_HEADERS },
    );
  }

  await db.query(
    `UPDATE lost_reports SET clarification_status = 'answered', updated_at = clock_timestamp()
     WHERE id = $1`,
    [report.id],
  );

  // Automatically re-run Level 3 AI matching server-side without revealing ANY match details to the guest!
  try {
    const reeval = await runLostReportMatchingPipeline({
      reportId: report.id,
      workspaceId: report.workspace_id,
      actor: { id: null, name: "Guest clarification re-evaluation", aiDailyLimit: 50 },
      triggerType: "clarification_reeval",
      forceRefresh: true,
    });
    if (reeval.run) {
      await db.query("UPDATE report_clarifications SET reeval_run_id = $2 WHERE id = $1", [
        parsed.data.clarificationId,
        reeval.run.id,
      ]);
    }
  } catch {
    // Guest's answer is already safely stored; staff can re-run AI matching anytime.
  }

  return NextResponse.json(
    {
      state: "valid",
      replySaved: true,
      statusLabel: "Additional detail received — under staff review",
      openClarification: null,
    },
    { status: 200, headers: PRIVATE_HEADERS },
  );
}
