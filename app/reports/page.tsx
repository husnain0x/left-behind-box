import Link from "next/link";
import { forbidden } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ReportsWorkbench, type ReportListRecord } from "@/components/report-ai-workbench";
import type { StoredAiRun } from "@/lib/ai/pipeline";
import { database } from "@/lib/database";
import { canArchiveOrDeleteItems, canManageStays } from "@/lib/staff-roles";
import { requireStaff } from "@/lib/staff-session";

export const metadata = { title: "Lost item reports & AI matching" };
export const dynamic = "force-dynamic";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const staff = await requireStaff();
  if (!canManageStays(staff.role)) forbidden();
  const { status } = await searchParams;

  const data = await Promise.all([
    database().query<{
      id: string;
      guest_name: string;
      guest_email: string;
      category: string;
      lost_on: string;
      location: string;
      description: string;
      brand: string | null;
      model: string | null;
      color: string | null;
      material: string | null;
      distinguishing_features: string | null;
      clarification_status: "none" | "requested" | "answered";
      matched_item_id: string | null;
      submitted_at: Date;
    }>(
      `SELECT id, guest_name, guest_email, category, to_char(lost_on, 'YYYY-MM-DD') AS lost_on,
              location, description, brand, model, color, material, distinguishing_features,
              clarification_status, matched_item_id, submitted_at
       FROM lost_reports
       WHERE workspace_id = $1 AND archived_at IS NULL
       ORDER BY matched_at IS NOT NULL, submitted_at DESC`,
      [staff.workspaceId],
    ),
    database().query<{ id: string; label: string }>(
      `SELECT i.id, concat_ws(' · ', i.id, i.category, COALESCE(r.label, 'Lobby'), left(i.description, 45)) AS label
       FROM found_items i LEFT JOIN rooms r ON r.id = i.room_id
       WHERE i.workspace_id = $1 AND i.donated_at IS NULL AND i.archived_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM claim_handovers h WHERE h.item_id = i.id)
       ORDER BY i.item_number DESC`,
      [staff.workspaceId],
    ),
    database().query<{
      id: string;
      report_id: string;
      question: string;
      ai_generated: boolean;
      asked_by: string;
      asked_at: Date;
      answer: string | null;
      answered_at: Date | null;
      reeval_run_id: string | null;
    }>(
      `SELECT id, report_id, question, ai_generated, asked_by, asked_at, answer, answered_at, reeval_run_id
       FROM report_clarifications
       WHERE workspace_id = $1
       ORDER BY asked_at ASC`,
      [staff.workspaceId],
    ),
    database().query<{
      id: string;
      report_id: string;
      parent_run_id: string | null;
      triggered_by_name: string;
      trigger_type: StoredAiRun["triggerType"];
      mode: StoredAiRun["mode"];
      analysis_status: StoredAiRun["analysisStatus"];
      provider: string;
      model_name: string;
      embedding_model: string | null;
      retrieval_mode: string;
      prompt_version: string;
      candidates_evaluated: number;
      extracted_attributes_json: Record<string, unknown>;
      is_ambiguous: boolean;
      ambiguity_reason: string | null;
      ambiguity_resolved: boolean | null;
      clarifying_question: string | null;
      privacy_guard_triggered: boolean;
      prompt_injection_flagged: boolean;
      recommended_overall_action: string;
      fallback_reason: string | null;
      latency_ms: number;
      created_at: Date;
    }>(
      `SELECT * FROM ai_match_runs WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 120`,
      [staff.workspaceId],
    ),
    database().query<{
      id: string;
      run_id: string;
      item_id: string;
      rank: number;
      similarity_score: number;
      confidence_level: "high" | "medium" | "low";
      lexical_baseline_score: number;
      embedding_similarity: number | null;
      matching_attributes_json: string[];
      conflicting_attributes_json: string[];
      missing_information_json: string[];
      reason: string;
      recommended_next_action: string;
      staff_decision: "pending" | "confirmed" | "rejected";
      decided_by_name: string | null;
      decided_at: Date | null;
      feedback_useful: boolean | null;
      feedback_note: string | null;
      category: string;
      description: string;
      location_name: string;
      shelf: string;
      found_at: string;
      high_value: boolean;
      sensitive: boolean;
    }>(
      `SELECT c.*, i.category, i.description, COALESCE(r.label, 'Lobby') AS location_name,
              i.shelf, to_char(i.found_at, 'YYYY-MM-DD"T"HH24:MI') AS found_at,
              i.high_value, i.sensitive
       FROM ai_match_candidates c
       JOIN found_items i ON i.id = c.item_id
       LEFT JOIN rooms r ON r.id = i.room_id
       WHERE c.workspace_id = $1
       ORDER BY c.rank ASC`,
      [staff.workspaceId],
    ),
  ]).catch(() => null);

  let records: ReportListRecord[] = [];
  if (data) {
    const [reportsRes, , clarRes, runsRes, candsRes] = data;
    const candsByRun = new Map<string, StoredAiRun["candidates"]>();
    for (const c of candsRes.rows) {
      const list = candsByRun.get(c.run_id) ?? [];
      list.push({
        id: c.id,
        itemId: c.item_id,
        rank: c.rank,
        similarityScore: c.similarity_score,
        confidenceLevel: c.confidence_level,
        lexicalBaselineScore: c.lexical_baseline_score,
        embeddingSimilarity: c.embedding_similarity,
        matchingAttributes: Array.isArray(c.matching_attributes_json) ? c.matching_attributes_json : [],
        conflictingAttributes: Array.isArray(c.conflicting_attributes_json) ? c.conflicting_attributes_json : [],
        missingInformation: Array.isArray(c.missing_information_json) ? c.missing_information_json : [],
        reason: c.reason,
        recommendedNextAction: c.recommended_next_action,
        staffDecision: c.staff_decision,
        decidedByName: c.decided_by_name,
        decidedAt: c.decided_at ? c.decided_at.toISOString() : null,
        feedbackUseful: c.feedback_useful,
        feedbackNote: c.feedback_note,
        itemSummary: {
          category: c.category,
          description: c.description,
          locationName: c.location_name,
          shelf: c.shelf,
          foundAt: c.found_at,
          highValue: c.high_value,
          sensitive: c.sensitive,
        },
      });
      candsByRun.set(c.run_id, list);
    }

    const runsByReport = new Map<string, StoredAiRun[]>();
    for (const run of runsRes.rows) {
      const list = runsByReport.get(run.report_id) ?? [];
      list.push({
        id: run.id,
        reportId: run.report_id,
        parentRunId: run.parent_run_id,
        triggeredByName: run.triggered_by_name,
        triggerType: run.trigger_type,
        mode: run.mode,
        analysisStatus: run.analysis_status,
        provider: run.provider,
        modelName: run.model_name,
        embeddingModel: run.embedding_model,
        retrievalMode: run.retrieval_mode,
        promptVersion: run.prompt_version,
        candidatesEvaluated: run.candidates_evaluated,
        extractedAttributes: run.extracted_attributes_json ?? {},
        isAmbiguous: run.is_ambiguous,
        ambiguityReason: run.ambiguity_reason,
        ambiguityResolved: run.ambiguity_resolved,
        clarifyingQuestion: run.clarifying_question,
        privacyGuardTriggered: run.privacy_guard_triggered,
        promptInjectionFlagged: run.prompt_injection_flagged,
        recommendedOverallAction: run.recommended_overall_action,
        fallbackReason: run.fallback_reason,
        latencyMs: run.latency_ms,
        cached: false,
        createdAt: run.created_at.toISOString(),
        candidates: candsByRun.get(run.id) ?? [],
      });
      runsByReport.set(run.report_id, list);
    }

    const clarsByReport = new Map<string, ReportListRecord["clarifications"]>();
    for (const q of clarRes.rows) {
      const list = clarsByReport.get(q.report_id) ?? [];
      list.push({
        id: q.id,
        question: q.question,
        aiGenerated: q.ai_generated,
        askedBy: q.asked_by,
        askedAt: q.asked_at.toISOString(),
        answer: q.answer,
        answeredAt: q.answered_at ? q.answered_at.toISOString() : null,
        reevalRunId: q.reeval_run_id,
      });
      clarsByReport.set(q.report_id, list);
    }

    records = reportsRes.rows.map((r) => ({
      id: r.id,
      guestName: r.guest_name,
      guestEmail: r.guest_email,
      category: r.category,
      lostOn: r.lost_on,
      location: r.location,
      description: r.description,
      brand: r.brand,
      model: r.model,
      color: r.color,
      material: r.material,
      distinguishingFeatures: r.distinguishing_features,
      clarificationStatus: r.clarification_status,
      matchedItemId: r.matched_item_id,
      submittedAt: r.submitted_at.toISOString(),
      clarifications: clarsByReport.get(r.id) ?? [],
      aiRuns: runsByReport.get(r.id) ?? [],
    }));
  }

  return (
    <main className="shell page">
      <Link className="back-link" href="/dashboard">
        <ArrowLeft aria-hidden="true" size={17} /> Dashboard
      </Link>
      <div className="form-intro">
        <h1>Lost item reports &amp; AI matching</h1>
        <p>
          Run grounded Level 3 AI semantic matching against your found-property register, inspect explainable candidate
          rankings, request privacy-safe guest clarifications, and confirm matches with staff authority.
        </p>
      </div>
      {!data ? (
        <p role="alert" className="database-notice">
          The reports couldn’t load. Check that database migrations have been applied and refresh.
        </p>
      ) : (
        <ReportsWorkbench
          reports={records}
          availableItems={data[1].rows}
          initialStatus={status ?? "all"}
          canArchive={canArchiveOrDeleteItems(staff.role)}
        />
      )}
    </main>
  );
}
