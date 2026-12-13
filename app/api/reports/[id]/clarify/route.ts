import { NextResponse } from "next/server";
import { uuidPattern } from "@/lib/claims";
import { database } from "@/lib/database";
import { verifyClarifyingQuestionPrivacy, type AuthorizedCandidateRecord } from "@/lib/ai/guards";
import { runLostReportMatchingPipeline } from "@/lib/ai/pipeline";
import { canUseAiMatching } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";
import { clarifyRequestSchema, firstZodError } from "@/lib/validators";
import { generateTrackingToken } from "@/lib/workspace-seed";
import { hasPrivateIdentifiers, privateDetailsHint } from "@/lib/item-safety";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

/**
 * POST /api/reports/[id]/clarify
 * Staff saves a privacy-safe clarifying question for a lost-item report and gets a
 * private guest clarification URL (/report/status#<token>) to share with the guest.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canUseAiMatching(staff.role)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { id } = await params;
  if (!uuidPattern.test(id)) return NextResponse.json({ error: "Report not found." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = clarifyRequestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: firstZodError(parsed.error) }, { status: 400 });

  const db = database();
  const { rows: [report] } = await db.query<{
    id: string;
    category: string;
    description: string;
    location: string;
    matched_item_id: string | null;
  }>(
    `SELECT id, category, description, location, matched_item_id
     FROM lost_reports
     WHERE id = $1 AND workspace_id = $2 AND archived_at IS NULL`,
    [id, staff.workspaceId],
  );
  if (!report) return NextResponse.json({ error: "Report not found." }, { status: 404 });
  if (report.matched_item_id) {
    return NextResponse.json({ error: "This report has already been matched to a found item." }, { status: 409 });
  }

  // Run the same privacy-leakage check on staff-edited clarifying questions before saving.
  const { rows: activeItems } = await db.query<{
    id: string;
    category: string;
    description: string;
    location_name: string;
    shelf: string;
    brand: string | null;
    model: string | null;
    color: string | null;
    material: string | null;
    distinguishing_features: string | null;
  }>(
    `SELECT i.id, i.category, i.description, COALESCE(r.label, 'Lobby') AS location_name,
            i.shelf, i.brand, i.model, i.color, i.material, i.distinguishing_features
     FROM found_items i LEFT JOIN rooms r ON r.id = i.room_id
     WHERE i.workspace_id = $1 AND i.archived_at IS NULL AND i.donated_at IS NULL
     LIMIT 50`,
    [staff.workspaceId],
  );

  const candidates: AuthorizedCandidateRecord[] = activeItems.map((i) => ({
    id: i.id,
    category: i.category,
    description: i.description,
    location: i.location_name,
    locationName: i.location_name,
    foundAt: "",
    shelf: i.shelf,
    highValue: false,
    sensitive: false,
    brand: i.brand,
    model: i.model,
    color: i.color,
    material: i.material,
    distinguishingFeatures: i.distinguishing_features,
    lexicalBaselineScore: 0,
    embeddingSimilarity: null,
    hybridRetrievalScore: 0,
  }));

  const privacyCheck = verifyClarifyingQuestionPrivacy(
    parsed.data.question,
    report.category,
    `${report.description} ${report.location}`,
    candidates,
  );
  if (privacyCheck.guardTriggered) {
    return NextResponse.json(
      {
        error:
          "That question may reveal hidden found-item details or request private credentials. Use a neutral question instead.",
        suggestedSafeQuestion: privacyCheck.safeQuestion,
      },
      { status: 400 },
    );
  }

  // Issue a fresh privacy-safe tracking token for the guest clarification link.
  const tracking = generateTrackingToken();
  try {
    const { rows: [saved] } = await db.query<{ id: string; question: string; asked_at: Date }>(
      `INSERT INTO report_clarifications (
         report_id, workspace_id, source_run_id, question, ai_generated, asked_by, asked_by_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT DO NOTHING
       RETURNING id, question, asked_at`,
      [
        id,
        staff.workspaceId,
        parsed.data.sourceRunId ?? null,
        parsed.data.question,
        parsed.data.aiGenerated,
        staff.name,
        staff.id,
      ],
    );
    if (!saved) {
      return NextResponse.json(
        { error: "This report already has an unanswered clarification question waiting for the guest." },
        { status: 409 },
      );
    }

    await db.query(
      `UPDATE lost_reports
       SET clarification_status = 'requested', tracking_token_hash = $2, updated_at = clock_timestamp()
       WHERE id = $1 AND workspace_id = $3`,
      [id, tracking.hash, staff.workspaceId],
    );

    if (staff.workspaceId === "hotel-main") {
      await db
        .query(
          `INSERT INTO guest_notifications (guest_user_id, type, title, body, action_href)
           SELECT gu.id, 'lost_and_found', 'Verification Question — Left-Behind Box',
                  'Our Front Desk team requested one additional detail to help verify your lost-item report.',
                  '/guest/lost-and-found'
           FROM lost_reports r
           JOIN guest_users gu ON gu.id = r.guest_user_id OR lower(gu.email) = lower(r.guest_email)
           WHERE r.id = $1
           LIMIT 1`,
          [id],
        )
        .catch(() => {});
    }

    return NextResponse.json(
      {
        clarification: {
          id: saved.id,
          question: saved.question,
          askedAt: saved.asked_at.toISOString(),
        },
        guestStatusPath: `/report/status#${tracking.token}`,
      },
      { status: 201 },
    );
  } catch {
    return NextResponse.json({ error: "Could not save the clarifying question." }, { status: 500 });
  }
}

/**
 * PATCH /api/reports/[id]/clarify
 * Records a guest's clarification answer received by phone/front-desk (or evaluator test)
 * and automatically triggers AI re-evaluation while preserving previous analysis history.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canUseAiMatching(staff.role)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const { id } = await params;
  if (!uuidPattern.test(id)) return NextResponse.json({ error: "Report not found." }, { status: 404 });

  let body: { clarificationId?: string; answer?: string };
  try {
    body = (await request.json()) as { clarificationId?: string; answer?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const clarificationId = typeof body.clarificationId === "string" ? body.clarificationId.trim() : "";
  const answer = typeof body.answer === "string" ? body.answer.trim() : "";
  if (!uuidPattern.test(clarificationId) || answer.length < 2 || answer.length > 2000) {
    return NextResponse.json({ error: "Enter a guest clarification reply between 2 and 2,000 characters." }, { status: 400 });
  }
  if (hasPrivateIdentifiers(answer)) {
    return NextResponse.json({ error: privateDetailsHint }, { status: 400 });
  }

  const db = database();
  const updated = await db.query(
    `UPDATE report_clarifications
     SET answer = $3, answered_at = clock_timestamp()
     WHERE id = $1 AND report_id = $2 AND workspace_id = $4 AND answered_at IS NULL`,
    [clarificationId, id, answer, staff.workspaceId],
  );
  if (!updated.rowCount) {
    return NextResponse.json({ error: "No pending clarification question found for this report." }, { status: 404 });
  }

  await db.query(
    `UPDATE lost_reports SET clarification_status = 'answered', updated_at = clock_timestamp()
     WHERE id = $1 AND workspace_id = $2`,
    [id, staff.workspaceId],
  );

  // Re-run Level 3 AI matching pipeline with the new clarification while preserving history.
  const reeval = await runLostReportMatchingPipeline({
    reportId: id,
    workspaceId: staff.workspaceId,
    actor: { id: staff.id, name: staff.name, aiDailyLimit: staff.aiDailyLimit },
    triggerType: "clarification_reeval",
    forceRefresh: true,
  });

  if (reeval.run) {
    await db.query("UPDATE report_clarifications SET reeval_run_id = $2 WHERE id = $1", [
      clarificationId,
      reeval.run.id,
    ]);
  }

  return NextResponse.json({
    saved: true,
    reevaluation: reeval.run ?? null,
    reevaluationError: reeval.error ?? null,
  });
}
