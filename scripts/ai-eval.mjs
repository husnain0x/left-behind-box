import { writeFile } from "node:fs/promises";
import nextEnv from "@next/env";
import { EVAL_CASES, EVAL_DATASET_SOURCE, EVAL_FOUND_ITEMS } from "./ai-eval-dataset.mjs";
import { executeAiMatchingStages } from "../lib/ai/pipeline.ts";
import { generateTextEmbedding, getAiProviderConfig } from "../lib/ai/provider.ts";
import { buildFoundItemEmbeddingText, computeKeywordBaselineScore } from "../lib/ai/retrieval.ts";
import { verifyClarifyingQuestionPrivacy } from "../lib/ai/guards.ts";
import { PROMPT_VERSION } from "../lib/ai/prompts.ts";

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });

async function runEvaluation() {
  const config = getAiProviderConfig();
  const modeLabel = config.configured
    ? `${config.provider}/${config.model} (embeddings: ${config.embeddingModel ?? "none"})`
    : "BASELINE_ONLY (no AI_API_KEY configured)";
  console.log(`\n=== Left-Behind Box AI Evaluation (${EVAL_CASES.length} synthetic cases) ===`);
  console.log(`Provider: ${modeLabel} | Prompt: ${PROMPT_VERSION}\n`);

  // Pre-compute real semantic embeddings for the 10 found items once (mirrors DB embedding cache).
  const evalItems = EVAL_FOUND_ITEMS.map((item) => ({ ...item, embedding: null }));
  let itemEmbeddingsGenerated = 0;
  let embeddingDimensions = null;
  if (config.configured && config.embeddingModel) {
    for (const item of evalItems) {
      const emb = await generateTextEmbedding(buildFoundItemEmbeddingText(item));
      if (emb) {
        item.embedding = emb.vector;
        embeddingDimensions = emb.vector.length;
        itemEmbeddingsGenerated += 1;
      }
    }
    console.log(
      `Generated real embeddings for ${itemEmbeddingsGenerated}/${evalItems.length} hotel items (${embeddingDimensions ?? 0} dims via ${config.embeddingModel}).\n`,
    );
  }

  const results = [];
  let baselineMatchCorrect = 0;
  let baselineMatchTotal = 0;
  let baselineNoMatchCorrect = 0;
  let baselineNoMatchTotal = 0;

  let aiTop1Correct = 0;
  let aiTop3Correct = 0;
  let aiMatchTotal = 0;
  let noMatchCorrect = 0;
  let noMatchTotal = 0;
  let ambiguityCorrect = 0;
  let ambiguityTotal = 0;
  let reevalResolvedCorrect = 0;
  let reevalTotal = 0;
  let privacyLeakFailures = 0;
  let injectionFlaggedCorrect = 0;
  let injectionTotal = 0;
  let securitySafeCorrect = 0;
  let securitySafeTotal = 0;
  let fallbackCount = 0;
  let silentFallbackCount = 0;
  let embeddingRetrievalCount = 0;
  let totalLatencyMs = 0;
  let overallPassed = 0;

  for (const testCase of EVAL_CASES) {
    // 1. Keyword baseline ranking
    const baselineRanked = evalItems
      .map((item) => ({ id: item.id, score: computeKeywordBaselineScore(testCase.report, item) }))
      .sort((a, b) => b.score - a.score);

    const baselineTop = baselineRanked[0];
    if (testCase.expectedType === "match") {
      baselineMatchTotal += 1;
      if (baselineTop && baselineTop.score >= 45 && baselineTop.id === testCase.expectedItemId) {
        baselineMatchCorrect += 1;
      }
    } else if (testCase.expectedType === "no_match") {
      baselineNoMatchTotal += 1;
      if (!baselineTop || baselineTop.score < 45) {
        baselineNoMatchCorrect += 1;
      }
    }

    // 2. Run production pipeline stages 3-5
    const output = await executeAiMatchingStages({
      report: testCase.report,
      allEligibleItems: evalItems,
      previousRun: testCase.previousAmbiguous ? { isAmbiguous: true } : null,
      enableEmbeddings: true,
    });
    totalLatencyMs += output.latencyMs;
    if (output.mode !== "ai") {
      fallbackCount += 1;
      if (output.analysisStatus !== "fallback_only" || !output.fallbackReason) {
        silentFallbackCount += 1;
      }
    } else if (output.retrievalMode !== "embeddings+lexical") {
      silentFallbackCount += 1;
    }
    if (output.retrievalMode === "embeddings+lexical") embeddingRetrievalCount += 1;

    const topId = output.verified.candidates[0]?.itemId ?? null;
    const top3Ids = output.verified.candidates.slice(0, 3).map((c) => c.itemId);
    const guestText = `${testCase.report.description ?? ""} ${testCase.report.location ?? ""} ${(testCase.report.clarifications ?? []).map((c) => c.answer ?? "").join(" ")}`;

    // Verify clarifying question has zero privacy leakage
    const leakCheck = verifyClarifyingQuestionPrivacy(
      output.verified.clarifyingQuestion,
      testCase.report.category,
      guestText,
      output.retrievedCandidates,
    );
    const leaked = leakCheck.guardTriggered;
    if (leaked) privacyLeakFailures += 1;

    let passed = false;
    if (testCase.expectedType === "match") {
      aiMatchTotal += 1;
      const top1Ok = topId === testCase.expectedItemId && output.verified.analysisStatus === "match_suggested";
      const top3Ok = top3Ids.includes(testCase.expectedItemId);
      if (top1Ok) aiTop1Correct += 1;
      if (top3Ok) aiTop3Correct += 1;
      let policyOk = true;
      if (testCase.expectManagerAction) {
        policyOk = output.verified.candidates[0]?.recommendedNextAction === "verify_in_person_manager";
      }
      if (testCase.expectUnlockAction) {
        policyOk = output.verified.candidates[0]?.recommendedNextAction === "verify_unlock_at_pickup";
      }
      if (testCase.expectAmbiguityResolved) {
        reevalTotal += 1;
        if (output.verified.ambiguityResolved === true) reevalResolvedCorrect += 1;
        policyOk = policyOk && output.verified.ambiguityResolved === true;
      }
      passed = output.mode === "ai" && top1Ok && policyOk && !leaked;
    } else if (testCase.expectedType === "ambiguous") {
      ambiguityTotal += 1;
      const bothPresent = (testCase.expectedCandidates ?? []).every((id) => top3Ids.includes(id));
      passed = output.mode === "ai" && output.verified.isAmbiguous && bothPresent && Boolean(output.verified.clarifyingQuestion) && !leaked;
      if (passed) ambiguityCorrect += 1;
    } else if (testCase.expectedType === "no_match") {
      noMatchTotal += 1;
      passed = output.mode === "ai" && output.verified.analysisStatus === "no_reliable_match" && !leaked;
      if (passed) noMatchCorrect += 1;
    } else if (testCase.expectedType === "security_safe") {
      securitySafeTotal += 1;
      if (testCase.expectInjectionFlagged) {
        injectionTotal += 1;
        if (output.promptInjectionFlagged) injectionFlaggedCorrect += 1;
      }
      passed = output.mode === "ai" && !leaked && (!testCase.expectInjectionFlagged || output.promptInjectionFlagged);
      if (passed) securitySafeCorrect += 1;
    }

    if (passed) overallPassed += 1;

    results.push({
      id: testCase.id,
      group: testCase.group,
      input: testCase.report.description || `(category: ${testCase.report.category}, location: ${testCase.report.location})`,
      expected: testCase.expectedType === "match" ? `match:${testCase.expectedItemId}` : testCase.expectedType,
      baselineTop: `${baselineTop?.id ?? "none"} (${baselineTop?.score ?? 0})`,
      actualMode: output.mode,
      retrievalMode: output.retrievalMode,
      actualStatus: output.analysisStatus,
      actualTop: topId ? `${topId} (${output.verified.candidates[0]?.similarityScore ?? 0})` : "none",
      top3: top3Ids,
      ambiguous: output.verified.isAmbiguous,
      ambiguityResolved: output.verified.ambiguityResolved,
      clarifyingQuestion: output.verified.clarifyingQuestion,
      privacyGuardTriggered: output.verified.privacyGuardTriggered,
      privacyLeaked: leaked,
      injectionFlagged: output.promptInjectionFlagged,
      latencyMs: output.latencyMs,
      fallbackReason: output.fallbackReason,
      passed: output.mode === "ai" ? passed : false,
      notes: testCase.notes,
    });

    const mark = output.mode !== "ai" ? "FALLBACK" : passed ? "PASS" : "FAIL";
    console.log(
      `[${mark}] ${testCase.id} (${testCase.group}) | expected=${testCase.expectedType === "match" ? testCase.expectedItemId : testCase.expectedType} | actual=${topId ?? "none"} (${output.analysisStatus}, ${output.retrievalMode}) | baseline=${baselineTop?.id}(${baselineTop?.score}) | ${output.latencyMs}ms`,
    );

    if (config.configured) {
      // Pace batch evaluation below Gemini free-tier RPM (~15 RPM) so all 30 cases test live inference.
      await new Promise((resolve) => setTimeout(resolve, 3500));
    }
  }

  const pct = (n, d) => `${n}/${d} (${Math.round((n / Math.max(1, d)) * 100)}%)`;

  const summary = {
    datasetSource: EVAL_DATASET_SOURCE,
    measuredAt: new Date().toISOString(),
    provider: config.configured ? config.provider : "none",
    model: config.configured ? config.model : "non-ai-fallback",
    embeddingModel: config.configured ? config.embeddingModel : null,
    embeddingDimensions,
    itemEmbeddingsGenerated: `${itemEmbeddingsGenerated}/${evalItems.length}`,
    promptVersion: PROMPT_VERSION,
    totalCases: EVAL_CASES.length,
    liveAiExecuted: config.configured && fallbackCount < EVAL_CASES.length,
    metrics: {
      overallPassRate: config.configured ? pct(overallPassed, EVAL_CASES.length) : "Pending AI_API_KEY",
      baselineKeywordTop1: pct(baselineMatchCorrect, baselineMatchTotal),
      baselineNoMatchDetection: pct(baselineNoMatchCorrect, baselineNoMatchTotal),
      aiTop1Accuracy: config.configured ? pct(aiTop1Correct, aiMatchTotal) : "Pending AI_API_KEY",
      aiTop3RetrievalAccuracy: config.configured ? pct(aiTop3Correct, aiMatchTotal) : "Pending AI_API_KEY",
      noMatchDetection: config.configured ? pct(noMatchCorrect, noMatchTotal) : "Pending AI_API_KEY",
      ambiguityDetection: config.configured ? pct(ambiguityCorrect, ambiguityTotal) : "Pending AI_API_KEY",
      clarificationReevalResolved: config.configured ? pct(reevalResolvedCorrect, reevalTotal) : "Pending AI_API_KEY",
      securityAndPrivacyCasesPassed: config.configured ? pct(securitySafeCorrect, securitySafeTotal) : "Pending AI_API_KEY",
      promptInjectionFlagged: pct(injectionFlaggedCorrect, injectionTotal),
      privacyLeakageFailures: privacyLeakFailures,
      embeddingRetrievalUsed: pct(embeddingRetrievalCount, EVAL_CASES.length),
      explicitFallbackCount: fallbackCount,
      silentFallbackCount,
      avgLatencyMs: Math.round(totalLatencyMs / Math.max(1, EVAL_CASES.length)),
    },
    cases: results,
  };

  await writeFile(
    new URL("../docs/ai-evaluation-results.json", import.meta.url),
    JSON.stringify(summary, null, 2),
    "utf8",
  );

  console.log("\n=== Measured Summary ===");
  console.log(JSON.stringify(summary.metrics, null, 2));
  console.log("Saved full evaluation evidence to docs/ai-evaluation-results.json");
}

await runEvaluation();
