import { NextResponse, type NextRequest } from "next/server";
import { uuidPattern } from "@/lib/claims";
import { database } from "@/lib/database";
import { canUseAiMatching } from "@/lib/staff-roles";
import { getStaff } from "@/lib/staff-session";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canUseAiMatching(staff.role)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const sp = request.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim().toLowerCase();
  const status = (sp.get("status") ?? "").trim();
  const mode = (sp.get("mode") ?? "").trim();
  const reportId = (sp.get("reportId") ?? "").trim();
  const page = Math.max(1, Number.parseInt(sp.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(30, Math.max(1, Number.parseInt(sp.get("pageSize") ?? "10", 10) || 10));
  const offset = (page - 1) * pageSize;

  const where: string[] = ["m.workspace_id = $1"];
  const params: unknown[] = [staff.workspaceId];

  if (status && ["match_suggested", "ambiguous", "no_reliable_match", "insufficient_detail", "fallback_only"].includes(status)) {
    params.push(status);
    where.push(`m.analysis_status = $${params.length}`);
  }
  if (mode && ["ai", "manual_fallback"].includes(mode)) {
    params.push(mode);
    where.push(`m.mode = $${params.length}`);
  }
  if (reportId) {
    if (!uuidPattern.test(reportId)) return NextResponse.json({ error: "Invalid report reference." }, { status: 400 });
    params.push(reportId);
    where.push(`m.report_id = $${params.length}`);
  }
  const runId = sp.get("run");
  if (runId) {
    if (!uuidPattern.test(runId)) {
      return NextResponse.json({ error: "Invalid run reference." }, { status: 400 });
    }
    params.push(runId);
    where.push(`m.id = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    const idx = params.length;
    where.push(`(
      lower(r.guest_name) LIKE $${idx}
      OR lower(r.description) LIKE $${idx}
      OR lower(r.category) LIKE $${idx}
      OR lower(m.model_name) LIKE $${idx}
      OR EXISTS (SELECT 1 FROM ai_match_candidates c WHERE c.workspace_id = m.workspace_id AND c.run_id = m.id AND lower(c.item_id) LIKE $${idx})
    )`);
  }

  const whereSql = where.join(" AND ");
  try {
    const db = database();
    const [countRes, runsRes] = await Promise.all([
      db.query<{ total: number }>(
        `SELECT count(*)::int AS total
         FROM ai_match_runs m
         JOIN lost_reports r ON r.id = m.report_id AND r.workspace_id = m.workspace_id
         WHERE ${whereSql}`,
        params,
      ),
      db.query(
        `SELECT m.id, m.report_id AS "reportId", m.parent_run_id AS "parentRunId",
                m.triggered_by_name AS "triggeredByName", m.trigger_type AS "triggerType",
                m.mode, m.analysis_status AS "analysisStatus", m.provider, m.model_name AS "modelName",
                m.embedding_model AS "embeddingModel", m.retrieval_mode AS "retrievalMode",
                m.prompt_version AS "promptVersion", m.candidates_evaluated AS "candidatesEvaluated",
                m.is_ambiguous AS "isAmbiguous", m.ambiguity_reason AS "ambiguityReason",
                m.ambiguity_resolved AS "ambiguityResolved", m.clarifying_question AS "clarifyingQuestion",
                m.privacy_guard_triggered AS "privacyGuardTriggered",
                m.prompt_injection_flagged AS "promptInjectionFlagged",
                m.recommended_overall_action AS "recommendedOverallAction",
                m.fallback_reason AS "fallbackReason", m.latency_ms AS "latencyMs",
                m.created_at AS "createdAt",
                r.guest_name AS "guestName", r.category AS "reportCategory",
                r.location AS "reportLocation", r.description AS "reportDescription",
                r.matched_item_id AS "matchedItemId",
                COALESCE(cands.items, '[]'::json) AS candidates
         FROM ai_match_runs m
         JOIN lost_reports r ON r.id = m.report_id AND r.workspace_id = m.workspace_id
         LEFT JOIN LATERAL (
           SELECT json_agg(
             json_build_object(
               'id', c.id,
               'itemId', c.item_id,
               'rank', c.rank,
               'similarityScore', c.similarity_score,
               'confidenceLevel', c.confidence_level,
               'lexicalBaselineScore', c.lexical_baseline_score,
               'embeddingSimilarity', c.embedding_similarity,
               'matchingAttributes', c.matching_attributes_json,
               'conflictingAttributes', c.conflicting_attributes_json,
               'missingInformation', c.missing_information_json,
               'reason', c.reason,
               'recommendedNextAction', c.recommended_next_action,
               'staffDecision', c.staff_decision,
               'decidedByName', c.decided_by_name,
               'feedbackUseful', c.feedback_useful,
               'feedbackNote', c.feedback_note,
               'itemCategory', fi.category,
               'itemLocation', COALESCE(rm.label, 'Lobby'),
               'itemShelf', fi.shelf,
               'itemDescription', fi.description
             ) ORDER BY c.rank ASC
           ) AS items
           FROM ai_match_candidates c
           JOIN found_items fi ON fi.id = c.item_id AND fi.workspace_id = c.workspace_id
           LEFT JOIN rooms rm ON rm.id = fi.room_id
           WHERE c.workspace_id = m.workspace_id AND c.run_id = m.id
         ) cands ON true
         WHERE ${whereSql}
         ORDER BY m.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, pageSize, offset],
      ),
    ]);

    const total = countRes.rows[0]?.total ?? 0;
    return NextResponse.json(
      {
        runs: runsRes.rows,
        pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "AI history couldn’t load." }, { status: 503 });
  }
}
