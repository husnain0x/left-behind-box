import "server-only";

import { createHash } from "node:crypto";
import { database } from "@/lib/database";
import { transaction } from "@/lib/claims";
import { getDailyAiUsage, reserveAiRequest } from "@/lib/rate-limit";
import { requiresManagerApproval, requiresSecureStorage } from "@/lib/item-safety";
import { aiMatchModelOutputSchema } from "@/lib/validators";
import {
  AiProviderError,
  askProviderForJson,
  generateTextEmbedding,
  getAiProviderConfig,
} from "@/lib/ai/provider";
import { MATCHING_SYSTEM_PROMPT, PROMPT_VERSION, STRICT_JSON_REPAIR_PROMPT } from "@/lib/ai/prompts";
import {
  applyDeterministicBusinessRules,
  detectPromptInjection,
  neutralClarifyingQuestion,
  sanitizeUntrustedText,
  type AuthorizedCandidateRecord,
  type VerifiedPipelineOutput,
} from "@/lib/ai/guards";
import {
  buildFoundItemEmbeddingText,
  buildReportQueryText,
  hashEmbeddingText,
  retrieveTopCandidates,
  type RawFoundItemCandidate,
  type RetrievalReportInput,
} from "@/lib/ai/retrieval";

export interface StoredAiCandidate {
  id: string;
  itemId: string;
  rank: number;
  similarityScore: number;
  confidenceLevel: "high" | "medium" | "low";
  lexicalBaselineScore: number;
  embeddingSimilarity: number | null;
  matchingAttributes: string[];
  conflictingAttributes: string[];
  missingInformation: string[];
  reason: string;
  recommendedNextAction: string;
  staffDecision: "pending" | "confirmed" | "rejected";
  decidedByName: string | null;
  decidedAt: string | null;
  feedbackUseful: boolean | null;
  feedbackNote: string | null;
  itemSummary?: {
    category: string;
    description: string;
    locationName: string;
    shelf: string;
    foundAt: string;
    highValue: boolean;
    sensitive: boolean;
  };
}

export interface StoredAiRun {
  id: string;
  reportId: string;
  parentRunId: string | null;
  triggeredByName: string;
  triggerType: "manual" | "clarification_reeval" | "initial";
  mode: "ai" | "manual_fallback";
  analysisStatus: "match_suggested" | "ambiguous" | "no_reliable_match" | "insufficient_detail" | "fallback_only";
  provider: string;
  modelName: string;
  embeddingModel: string | null;
  retrievalMode: string;
  promptVersion: string;
  candidatesEvaluated: number;
  extractedAttributes: Record<string, unknown>;
  isAmbiguous: boolean;
  ambiguityReason: string | null;
  ambiguityResolved: boolean | null;
  clarifyingQuestion: string | null;
  privacyGuardTriggered: boolean;
  promptInjectionFlagged: boolean;
  recommendedOverallAction: string;
  fallbackReason: string | null;
  latencyMs: number;
  cached: boolean;
  createdAt: string;
  candidates: StoredAiCandidate[];
}

function buildUserPromptPayload(
  report: RetrievalReportInput,
  candidates: AuthorizedCandidateRecord[],
): string {
  const safeReport = {
    category: report.category,
    lostOn: report.lostOn,
    location: sanitizeUntrustedText(report.location),
    description: sanitizeUntrustedText(report.description),
    brand: report.brand ? sanitizeUntrustedText(report.brand) : null,
    model: report.model ? sanitizeUntrustedText(report.model) : null,
    color: report.color ? sanitizeUntrustedText(report.color) : null,
    material: report.material ? sanitizeUntrustedText(report.material) : null,
    distinguishingFeatures: report.distinguishingFeatures
      ? sanitizeUntrustedText(report.distinguishingFeatures)
      : null,
    clarifications: (report.clarifications ?? [])
      .filter((c) => c.answer)
      .map((c) => ({
        questionAskedByStaff: sanitizeUntrustedText(c.question),
        guestAnswer: sanitizeUntrustedText(c.answer ?? ""),
      })),
  };

  // Never include internal shelf numbers, guest emails, or private claim tokens in AI context.
  const safeCandidates = candidates.map((c) => ({
    itemId: c.id,
    category: c.category,
    description: requiresSecureStorage(c.category) ? "Held in secure storage." : c.description,
    locationFound: c.locationName,
    foundDate: c.foundAt.slice(0, 10),
    brand: c.brand,
    model: c.model,
    color: c.color,
    material: c.material,
    distinguishingFeatures: c.distinguishingFeatures,
    highValue: c.highValue,
    sensitive: c.sensitive || requiresSecureStorage(c.category),
    preRetrievalSignal: c.hybridRetrievalScore,
  }));

  return [
    "<guest_report_data>",
    JSON.stringify(safeReport, null, 2),
    "</guest_report_data>",
    "",
    "<hotel_found_candidates>",
    JSON.stringify(safeCandidates, null, 2),
    "</hotel_found_candidates>",
    "",
    "Analyze the guest report against the authorized hotel found candidates above and return ONLY the required JSON object.",
  ].join("\n");
}

function buildManualFallbackOutput(
  report: RetrievalReportInput,
  retrieved: AuthorizedCandidateRecord[],
  reason: string,
): {
  mode: "manual_fallback";
  analysisStatus: "fallback_only";
  fallbackReason: string;
  verified: VerifiedPipelineOutput;
} {
  const plausible = retrieved.filter((c) => c.lexicalBaselineScore >= 25 || c.hybridRetrievalScore >= 35).slice(0, 3);
  const candidates = plausible.map((c) => {
    const score = Math.min(75, Math.max(c.lexicalBaselineScore, Math.round(c.hybridRetrievalScore * 0.75)));
    const nextAction =
      requiresManagerApproval(c.category, c.sensitive, c.highValue)
        ? ("verify_in_person_manager" as const)
        : ("manual_review" as const);
    return {
      itemId: c.id,
      similarityScore: score,
      confidenceLevel: (score >= 60 ? "medium" : "low") as "medium" | "low",
      matchingAttributes: [
        c.category === report.category ? `Same category (${c.category})` : `Related category (${c.category})`,
        `Non-AI lexical keyword overlap score: ${c.lexicalBaselineScore}/100`,
      ],
      conflictingAttributes: [],
      missingInformation: ["Full AI semantic analysis did not run; verify details manually."],
      reason: "Non-AI keyword fallback suggestion based on category and overlapping text terms.",
      recommendedNextAction: nextAction,
    };
  });

  const ambiguous = candidates.length >= 2 && candidates[0].similarityScore - candidates[1].similarityScore <= 12;

  return {
    mode: "manual_fallback",
    analysisStatus: "fallback_only",
    fallbackReason: reason,
    verified: {
      analysisStatus: "insufficient_detail",
      extractedAttributes: {
        itemType: report.category,
        color: report.color ?? null,
        brand: report.brand ?? null,
        model: report.model ?? null,
        material: report.material ?? null,
        distinguishingMarks: report.distinguishingFeatures ? [report.distinguishingFeatures] : [],
        locationNormalized: report.location,
        languageDetected: "Unknown (non-AI fallback)",
      },
      candidates,
      isAmbiguous: ambiguous,
      ambiguityReason: ambiguous ? "Multiple candidates have similar keyword overlap. Review manually." : null,
      clarifyingQuestion: ambiguous ? neutralClarifyingQuestion(report.category) : null,
      recommendedOverallAction:
        "AI provider is temporarily unavailable. Review these non-AI lexical candidates or match manually below.",
      privacyGuardTriggered: false,
      ambiguityResolved: null,
    },
  };
}

/**
 * Pure stages 3-5 runner used both by the live DB-backed pipeline AND by
 * the Phase 12 evaluation harness (scripts/ai-eval.mjs).
 */
export async function executeAiMatchingStages(params: {
  report: RetrievalReportInput;
  allEligibleItems: RawFoundItemCandidate[];
  previousRun?: { isAmbiguous: boolean } | null;
  enableEmbeddings?: boolean;
}): Promise<{
  mode: "ai" | "manual_fallback";
  analysisStatus: StoredAiRun["analysisStatus"];
  provider: string;
  modelName: string;
  embeddingModel: string | null;
  retrievalMode: string;
  promptVersion: string;
  candidatesEvaluated: number;
  promptInjectionFlagged: boolean;
  verified: VerifiedPipelineOutput;
  retrievedCandidates: AuthorizedCandidateRecord[];
  fallbackReason: string | null;
  latencyMs: number;
  tokenUsage: Record<string, number | undefined> | null;
}> {
  const startedAt = Date.now();
  const config = getAiProviderConfig();
  const guestCombinedText = buildReportQueryText(params.report);
  const promptInjectionFlagged = detectPromptInjection(guestCombinedText);

  // Stage 3: Prepare & Retrieve eligible records (with embeddings when available).
  let queryEmbedding: number[] | null = null;
  let usedEmbeddingModel: string | null = null;

  if (params.enableEmbeddings !== false && config.configured && config.embeddingModel && params.allEligibleItems.length > 0) {
    const embedded = await generateTextEmbedding(guestCombinedText);
    if (embedded) {
      queryEmbedding = embedded.vector;
      usedEmbeddingModel = embedded.model;
    }
  }

  const retrievedCandidates = retrieveTopCandidates(
    params.report,
    params.allEligibleItems,
    queryEmbedding,
    12,
  );
  const hasAnyItemEmbedding = retrievedCandidates.some((c) => c.embeddingSimilarity !== null);
  const retrievalMode = queryEmbedding && hasAnyItemEmbedding ? "embeddings+lexical" : "semantic-lexical";

  // Short-circuit if the hotel register currently has zero eligible found items.
  if (retrievedCandidates.length === 0) {
    return {
      mode: config.configured ? "ai" : "manual_fallback",
      analysisStatus: "no_reliable_match",
      provider: config.provider,
      modelName: config.configured ? config.model : "non-ai-fallback",
      embeddingModel: usedEmbeddingModel,
      retrievalMode,
      promptVersion: PROMPT_VERSION,
      candidatesEvaluated: 0,
      promptInjectionFlagged,
      verified: {
        analysisStatus: "no_reliable_match",
        extractedAttributes: {
          itemType: params.report.category,
          color: params.report.color ?? null,
          brand: params.report.brand ?? null,
          model: params.report.model ?? null,
          material: params.report.material ?? null,
          distinguishingMarks: params.report.distinguishingFeatures ? [params.report.distinguishingFeatures] : [],
          locationNormalized: params.report.location,
          languageDetected: "English",
        },
        candidates: [],
        isAmbiguous: false,
        ambiguityReason: null,
        clarifyingQuestion: null,
        recommendedOverallAction: "There are currently no unclaimed found items in custody to compare against this report.",
        privacyGuardTriggered: false,
        ambiguityResolved: null,
      },
      retrievedCandidates: [],
      fallbackReason: null,
      latencyMs: Date.now() - startedAt,
      tokenUsage: null,
    };
  }

  // Stage 4: Call AI Model (with 1 bounded schema-repair retry on malformed JSON).
  if (!config.configured) {
    const fallback = buildManualFallbackOutput(
      params.report,
      retrievedCandidates,
      "AI API key is not configured on the server. Add AI_API_KEY in environment settings to enable AI matching.",
    );
    return {
      mode: "manual_fallback",
      analysisStatus: "fallback_only",
      provider: "none",
      modelName: "non-ai-lexical-fallback",
      embeddingModel: null,
      retrievalMode: "lexical_fallback",
      promptVersion: PROMPT_VERSION,
      candidatesEvaluated: retrievedCandidates.length,
      promptInjectionFlagged,
      verified: fallback.verified,
      retrievedCandidates,
      fallbackReason: fallback.fallbackReason,
      latencyMs: Date.now() - startedAt,
      tokenUsage: null,
    };
  }

  const userPayload = buildUserPromptPayload(params.report, retrievedCandidates);

  try {
    let callResult = await askProviderForJson(MATCHING_SYSTEM_PROMPT, userPayload, {
      maxTokens: 2048,
      temperature: 0.1,
      timeoutMs: 25_000,
    });

    let validated = aiMatchModelOutputSchema.safeParse(callResult.parsed);
    if (!validated.success) {
      // Bounded single retry with stricter repair instruction.
      const repairMessage = `${userPayload}\n\n${STRICT_JSON_REPAIR_PROMPT}\nValidation issues: ${validated.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`;
      callResult = await askProviderForJson(MATCHING_SYSTEM_PROMPT, repairMessage, {
        maxTokens: 2048,
        temperature: 0.0,
        timeoutMs: 25_000,
      });
      validated = aiMatchModelOutputSchema.safeParse(callResult.parsed);
    }

    if (!validated.success) {
      const fallback = buildManualFallbackOutput(
        params.report,
        retrievedCandidates,
        "The AI model returned an invalid structure after retry. Showing non-AI keyword comparison instead.",
      );
      return {
        mode: "manual_fallback",
        analysisStatus: "fallback_only",
        provider: config.provider,
        modelName: config.model,
        embeddingModel: usedEmbeddingModel,
        retrievalMode: "lexical_fallback",
        promptVersion: PROMPT_VERSION,
        candidatesEvaluated: retrievedCandidates.length,
        promptInjectionFlagged,
        verified: fallback.verified,
        retrievedCandidates,
        fallbackReason: fallback.fallbackReason,
        latencyMs: Date.now() - startedAt,
        tokenUsage: callResult.usage,
      };
    }

    // Stage 5: Verify candidate IDs, privacy guard, ambiguity detection, and business rules.
    const verified = applyDeterministicBusinessRules(
      validated.data,
      retrievedCandidates,
      params.report.category,
      guestCombinedText,
      params.previousRun ?? null,
    );

    return {
      mode: "ai",
      analysisStatus: verified.analysisStatus,
      provider: callResult.provider,
      modelName: callResult.model,
      embeddingModel: usedEmbeddingModel,
      retrievalMode,
      promptVersion: PROMPT_VERSION,
      candidatesEvaluated: retrievedCandidates.length,
      promptInjectionFlagged,
      verified,
      retrievedCandidates,
      fallbackReason: null,
      latencyMs: Date.now() - startedAt,
      tokenUsage: callResult.usage,
    };
  } catch (error) {
    const friendlyReason =
      error instanceof AiProviderError && error.code === "RATE_LIMITED"
        ? "AI provider quota or rate limit was reached. Showing non-AI keyword comparison."
        : error instanceof AiProviderError && error.code === "TIMEOUT"
          ? "AI provider timed out. Showing non-AI keyword comparison."
          : "AI provider is temporarily unavailable. Showing non-AI keyword comparison.";

    const fallback = buildManualFallbackOutput(params.report, retrievedCandidates, friendlyReason);
    return {
      mode: "manual_fallback",
      analysisStatus: "fallback_only",
      provider: config.provider,
      modelName: config.model,
      embeddingModel: usedEmbeddingModel,
      retrievalMode: "lexical_fallback",
      promptVersion: PROMPT_VERSION,
      candidatesEvaluated: retrievedCandidates.length,
      promptInjectionFlagged,
      verified: fallback.verified,
      retrievedCandidates,
      fallbackReason: fallback.fallbackReason,
      latencyMs: Date.now() - startedAt,
      tokenUsage: null,
    };
  }
}

async function hydrateMissingEmbeddings(
  workspaceId: string,
  items: Array<RawFoundItemCandidate & { embeddingModel: string | null; embeddingTextHash: string | null }>,
) {
  const config = getAiProviderConfig();
  if (!config.configured || !config.embeddingModel) return;

  // Lazily embed up to 10 items per run that lack an up-to-date embedding for the current model.
  const stale = items
    .map((item) => {
      const text = buildFoundItemEmbeddingText(item);
      const textHash = hashEmbeddingText(text);
      const needsUpdate =
        !item.embedding ||
        item.embeddingModel !== config.embeddingModel ||
        item.embeddingTextHash !== textHash;
      if (needsUpdate) item.embedding = null;
      return { item, text, textHash, needsUpdate };
    })
    .filter((entry) => entry.needsUpdate)
    .slice(0, 10);

  if (stale.length === 0) return;

  await Promise.all(
    stale.map(async ({ item, text, textHash }) => {
      const embedded = await generateTextEmbedding(text);
      if (!embedded) return;
      item.embedding = embedded.vector;
      await database()
        .query(
          `UPDATE found_items
           SET embedding_json = $2::jsonb, embedding_model = $3, embedding_text_hash = $4, embedding_updated_at = clock_timestamp()
           WHERE id = $1 AND workspace_id = $5`,
          [item.id, JSON.stringify(embedded.vector), embedded.model, textHash, workspaceId],
        )
        .catch(() => {});
    }),
  );
}

export async function loadAiRunById(runId: string, workspaceId: string): Promise<StoredAiRun | null> {
  const db = database();
  const { rows: [run] } = await db.query<{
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
    `SELECT * FROM ai_match_runs WHERE id = $1 AND workspace_id = $2`,
    [runId, workspaceId],
  );
  if (!run) return null;

  const { rows: candidates } = await db.query<{
    id: string;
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
     JOIN found_items i ON i.id = c.item_id AND i.workspace_id = c.workspace_id
     LEFT JOIN rooms r ON r.id = i.room_id
     WHERE c.run_id = $1 AND c.workspace_id = $2
     ORDER BY c.rank ASC`,
    [runId, workspaceId],
  );

  return {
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
    candidates: candidates.map((c) => ({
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
    })),
  };
}

/**
 * Full 7-stage server-side pipeline for a persisted lost-item report.
 * Enforces workspace ownership, daily AI usage quotas, input-hash caching,
 * embeddings hydration, structured LLM reasoning, deterministic guardrails,
 * and PostgreSQL persistence.
 */
export async function runLostReportMatchingPipeline(params: {
  reportId: string;
  workspaceId: string;
  actor: { id: string | null; name: string; aiDailyLimit: number };
  triggerType: "manual" | "clarification_reeval" | "initial";
  forceRefresh?: boolean;
}): Promise<{ run?: StoredAiRun; error?: string; status?: number; usage?: { used: number; limit: number; remaining: number } }> {
  const db = database();

  // Stage 2A: Verify report belongs to authorized workspace and is active.
  const { rows: [report] } = await db.query<{
    id: string;
    category: string;
    lost_on: string;
    location: string;
    description: string;
    brand: string | null;
    model: string | null;
    color: string | null;
    material: string | null;
    distinguishing_features: string | null;
    matched_item_id: string | null;
    archived_at: Date | null;
    revision: string;
  }>(
    `SELECT id, category, to_char(lost_on, 'YYYY-MM-DD') AS lost_on, location, description,
            brand, model, color, material, distinguishing_features, matched_item_id, archived_at, updated_at::text AS revision
     FROM lost_reports
     WHERE id = $1 AND workspace_id = $2`,
    [params.reportId, params.workspaceId],
  );

  if (!report || report.archived_at) {
    return { error: "Lost-item report not found in your workspace.", status: 404 };
  }

  // Fetch clarification Q&A history and previous AI run for this report.
  const [clarificationsResult, prevRunResult, eligibleItemsResult] = await Promise.all([
    db.query<{ question: string; answer: string | null }>(
      `SELECT question, answer FROM report_clarifications
       WHERE report_id = $1 AND workspace_id = $2
       ORDER BY asked_at ASC`,
      [params.reportId, params.workspaceId],
    ),
    db.query<{ id: string; is_ambiguous: boolean }>(
      `SELECT id, is_ambiguous FROM ai_match_runs
       WHERE report_id = $1 AND workspace_id = $2
       ORDER BY created_at DESC LIMIT 1`,
      [params.reportId, params.workspaceId],
    ),
    db.query<{
      id: string;
      category: string;
      description: string;
      location: string;
      location_name: string;
      found_at: string;
      shelf: string;
      high_value: boolean;
      sensitive: boolean;
      brand: string | null;
      model: string | null;
      color: string | null;
      material: string | null;
      distinguishing_features: string | null;
      embedding_json: number[] | null;
      embedding_model: string | null;
      embedding_text_hash: string | null;
      updated_at: Date;
    }>(
      `SELECT i.id, i.category, i.description, COALESCE(i.room_id, 'lobby') AS location,
              COALESCE(r.label, 'Lobby') AS location_name,
              to_char(i.found_at, 'YYYY-MM-DD"T"HH24:MI') AS found_at,
              i.shelf, i.high_value, i.sensitive,
              i.brand, i.model, i.color, i.material, i.distinguishing_features,
              i.embedding_json, i.embedding_model, i.embedding_text_hash, i.updated_at
       FROM found_items i
       LEFT JOIN rooms r ON r.id = i.room_id
       WHERE i.workspace_id = $1
         AND i.donated_at IS NULL
         AND i.archived_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM claim_handovers h WHERE h.item_id = i.id)
       ORDER BY i.item_number DESC
       LIMIT 150`,
      [params.workspaceId],
    ),
  ]);

  const reportInput: RetrievalReportInput = {
    category: report.category,
    description: report.description,
    location: report.location,
    lostOn: report.lost_on,
    brand: report.brand,
    model: report.model,
    color: report.color,
    material: report.material,
    distinguishingFeatures: report.distinguishing_features,
    clarifications: clarificationsResult.rows,
  };

  const config = getAiProviderConfig();
  const snapshotKey = eligibleItemsResult.rows.map((i) => `${i.id}:${i.updated_at.toISOString()}`).join("|");
  const inputHash = createHash("sha256")
    .update(
      JSON.stringify({
        reportInput,
        snapshotKey,
        provider: config.configured ? config.provider : "none",
        model: config.configured ? config.model : "fallback",
        embeddingModel: config.configured ? config.embeddingModel : null,
        promptVersion: PROMPT_VERSION,
      }),
    )
    .digest("hex");

  // Stage 2B: Cache check to avoid unnecessary duplicate AI API calls.
  if (!params.forceRefresh && params.triggerType !== "clarification_reeval") {
    const { rows: [cachedRun] } = await db.query<{ id: string }>(
      `SELECT id FROM ai_match_runs
       WHERE workspace_id = $1 AND report_id = $2 AND input_hash = $3 AND mode = 'ai'
         AND id=(SELECT id FROM ai_match_runs WHERE workspace_id=$1 AND report_id=$2 ORDER BY created_at DESC, id DESC LIMIT 1)
       ORDER BY created_at DESC LIMIT 1`,
      [params.workspaceId, params.reportId, inputHash],
    );
    if (cachedRun) {
      const loaded = await loadAiRunById(cachedRun.id, params.workspaceId);
      if (loaded) {
        const usage = params.actor.id
          ? await getDailyAiUsage(params.actor.id, params.actor.aiDailyLimit)
          : undefined;
        return {
          run: { ...loaded, cached: true },
          usage: usage ? { used: usage.used, limit: usage.limit, remaining: usage.remaining } : undefined,
        };
      }
    }
  }

  // Stage 2C: Enforce per-user daily AI usage quota before invoking external AI APIs.
  let reservationId: string | null = null;
  if (config.configured && eligibleItemsResult.rows.length) {
    const limit = params.actor.aiDailyLimit;
    const quota = await reserveAiRequest(params.actor.id, params.workspaceId, limit);
    if (!quota.reservationId) {
      return {
        error: `Daily AI matching limit reached (${quota.used}/${limit} today, including in-progress requests). Try again tomorrow or use manual matching below.`,
        status: 429,
        usage: { used: quota.used, limit, remaining: 0 },
      };
    }
    if (params.actor.id) reservationId = quota.reservationId;
  }

  const rawCandidates = eligibleItemsResult.rows.map((row) => ({
    id: row.id,
    category: row.category,
    description: row.description,
    location: row.location,
    locationName: row.location_name,
    foundAt: row.found_at,
    shelf: row.shelf,
    highValue: row.high_value,
    sensitive: row.sensitive,
    brand: row.brand,
    model: row.model,
    color: row.color,
    material: row.material,
    distinguishingFeatures: row.distinguishing_features,
    embedding: Array.isArray(row.embedding_json) ? row.embedding_json : null,
    embeddingModel: row.embedding_model,
    embeddingTextHash: row.embedding_text_hash,
  }));

  let runId: string;
  try {
    // Lazily populate cached item embeddings before retrieval.
    await hydrateMissingEmbeddings(params.workspaceId, rawCandidates);

    const previousRun = prevRunResult.rows[0]
      ? { id: prevRunResult.rows[0].id, isAmbiguous: prevRunResult.rows[0].is_ambiguous }
      : null;

    // Stages 3, 4, 5: Retrieve -> AI Model -> Deterministic Verify & Guards.
    const executed = await executeAiMatchingStages({
      report: reportInput,
      allEligibleItems: rawCandidates,
      previousRun: previousRun ? { isAmbiguous: previousRun.isAmbiguous } : null,
      enableEmbeddings: true,
    });

    runId = await transaction(async (client) => {
      // Serialize against corrections while saving evidence, without holding a lock during inference.
      const current = await client.query(
        `SELECT 1 FROM lost_reports WHERE id=$1 AND workspace_id=$2
           AND updated_at=$3::timestamptz AND archived_at IS NULL FOR UPDATE`,
        [params.reportId, params.workspaceId, report.revision],
      );
      if (!current.rowCount) throw new Error("Report changed during review.");
      // Stage 6: Store run and ranked candidates in PostgreSQL.
      const { rows: [insertedRun] } = await client.query<{ id: string }>(
        `INSERT INTO ai_match_runs (
           workspace_id, report_id, parent_run_id, triggered_by, triggered_by_name,
           trigger_type, mode, analysis_status, provider, model_name, embedding_model,
           retrieval_mode, prompt_version, input_hash, candidates_evaluated,
           extracted_attributes_json, is_ambiguous, ambiguity_reason, ambiguity_resolved,
           clarifying_question, privacy_guard_triggered, prompt_injection_flagged,
           recommended_overall_action, fallback_reason, latency_ms, token_usage_json
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26::jsonb
         ) RETURNING id`,
        [
          params.workspaceId,
          params.reportId,
          previousRun?.id ?? null,
          params.actor.id,
          params.actor.name,
          params.triggerType,
          executed.mode,
          executed.analysisStatus,
          executed.provider,
          executed.modelName,
          executed.embeddingModel,
          executed.retrievalMode,
          executed.promptVersion,
          inputHash,
          executed.candidatesEvaluated,
          JSON.stringify(executed.verified.extractedAttributes),
          executed.verified.isAmbiguous,
          executed.verified.ambiguityReason,
          executed.verified.ambiguityResolved,
          executed.verified.clarifyingQuestion,
          executed.verified.privacyGuardTriggered,
          executed.promptInjectionFlagged,
          executed.verified.recommendedOverallAction,
          executed.fallbackReason,
          executed.latencyMs,
          executed.tokenUsage ? JSON.stringify(executed.tokenUsage) : null,
        ],
      );

      const retrievedById = new Map(executed.retrievedCandidates.map((c) => [c.id, c]));
      for (let index = 0; index < executed.verified.candidates.length; index++) {
        const cand = executed.verified.candidates[index];
        const meta = retrievedById.get(cand.itemId);
        await client.query(
          `INSERT INTO ai_match_candidates (
             run_id, workspace_id, item_id, rank, similarity_score, confidence_level,
             lexical_baseline_score, embedding_similarity,
             matching_attributes_json, conflicting_attributes_json, missing_information_json,
             reason, recommended_next_action
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,$12,$13)
           ON CONFLICT (run_id, item_id) DO NOTHING`,
          [
            insertedRun.id,
            params.workspaceId,
            cand.itemId,
            index + 1,
            cand.similarityScore,
            cand.confidenceLevel,
            meta?.lexicalBaselineScore ?? 0,
            meta?.embeddingSimilarity ?? null,
            JSON.stringify(cand.matchingAttributes),
            JSON.stringify(cand.conflictingAttributes),
            JSON.stringify(cand.missingInformation),
            cand.reason,
            cand.recommendedNextAction,
          ],
        );
      }

      if (params.actor.id && executed.mode === "ai" && executed.candidatesEvaluated > 0) {
        await client.query(
          "INSERT INTO ai_usage_log (user_id, workspace_id, run_id, action) VALUES ($1, $2, $3, $4)",
          [params.actor.id, params.workspaceId, insertedRun.id, params.triggerType],
        );
      }
      if (reservationId) await client.query("DELETE FROM rate_limit_events WHERE id=$1", [reservationId]);
      return insertedRun.id;
    });
  } catch (error) {
    if (reservationId) await db.query("DELETE FROM rate_limit_events WHERE id=$1", [reservationId]).catch(() => {});
    throw error;
  }

  const stored = await loadAiRunById(runId, params.workspaceId);
  const usage = params.actor.id
    ? await getDailyAiUsage(params.actor.id, params.actor.aiDailyLimit)
    : undefined;

  return {
    run: stored ?? undefined,
    usage: usage ? { used: usage.used, limit: usage.limit, remaining: usage.remaining } : undefined,
  };
}
