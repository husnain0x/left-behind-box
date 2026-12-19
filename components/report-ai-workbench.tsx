"use client";

import { DEMO_HEADSET_DESCRIPTION } from "@/lib/demo-headset";
import { MatchStatus } from "@/components/match-status";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  HelpCircle,
  History,
  PackageOpen,
  Search,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  XCircle,
} from "lucide-react";
import { requiresSecureStorage } from "@/lib/item-safety";
import { correctLostReport, archiveOrDeleteReport, matchLostReport } from "@/app/report-actions";
import { MatchReportForm, StaffReportCreator } from "@/components/report-forms";
import { Button } from "@/components/ui/button";
import type { StoredAiRun } from "@/lib/ai/pipeline";
import { categories, formatDate } from "@/lib/register";

export interface ReportClarificationEntry {
  id: string;
  question: string;
  aiGenerated: boolean;
  askedBy: string;
  askedAt: string;
  answer: string | null;
  answeredAt: string | null;
  reevalRunId: string | null;
}

export interface ReportListRecord {
  id: string;
  guestName: string;
  guestEmail: string;
  category: string;
  lostOn: string;
  location: string;
  description: string;
  brand: string | null;
  model: string | null;
  color: string | null;
  material: string | null;
  distinguishingFeatures: string | null;
  clarificationStatus: "none" | "requested" | "answered";
  matchedItemId: string | null;
  submittedAt: string;
  revision: string;
  clarifications: ReportClarificationEntry[];
  aiRuns: StoredAiRun[];
}

const ACTION_LABELS: Record<string, string> = {
  invite_to_claim: "Verify details & invite guest to claim",
  request_clarification: "Request privacy-safe guest clarification first",
  verify_in_person_manager: "Request manager approval before release",
  verify_unlock_at_pickup: "Invite to claim & confirm guest unlocks device at pickup (never ask for PIN)",
  manual_review: "Compare manually with hotel register & shelf",
};

const PAGE_SIZE = 6;

function ReportAiCard({
  report,
  availableItems,
  canArchive,
}: {
  report: ReportListRecord;
  availableItems: { id: string; label: string }[];
  canArchive: boolean;
}) {
  const router = useRouter();
  const [runs, setRuns] = useState<StoredAiRun[]>(report.aiRuns);
  const [clarifications, setClarifications] = useState<ReportClarificationEntry[]>(report.clarifications);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [infoNotice, setInfoNotice] = useState("");
  const [clarifyDraft, setClarifyDraft] = useState(report.aiRuns[0]?.clarifyingQuestion ?? "");
  const [clarifyLink, setClarifyLink] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [clarifyBusy, setClarifyBusy] = useState(false);
  const [replyBusy, setReplyBusy] = useState(false);
  const [feedbackBusyId, setFeedbackBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const latestRun = runs[0] ?? null;
  const fallback = latestRun?.analysisStatus === "fallback_only";
  const noMatch = latestRun?.analysisStatus === "no_reliable_match";
  const needsDetails = latestRun?.isAmbiguous || latestRun?.analysisStatus === "insufficient_detail";
  const openClarification = clarifications.find((c) => !c.answer) ?? null;

  async function runMatching(forceRefresh = false) {
    if (running) return;
    setRunning(true);
    setError("");
    setInfoNotice("");
    try {
      const response = await fetch("/api/ai/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId: report.id, forceRefresh }),
      });
      const data = (await response.json()) as {
        run?: StoredAiRun;
        error?: string;
      };
      if (!response.ok || !data.run) {
        setError(data.error ?? "AI matching couldn’t complete right now. You can match manually below.");
        return;
      }
      setRuns((prev) => [data.run!, ...prev.filter((r) => r.id !== data.run!.id)]);
      setClarifyDraft(data.run.clarifyingQuestion ?? "");
      if (data.run.cached) {
        setInfoNotice("Showing the saved result for this report and inventory.");
      } else if (data.run.mode === "manual_fallback") {
        setInfoNotice("Saved for manual review in AI History.");
      } else {
        setInfoNotice(`AI analysis saved (${data.run.modelName}, ${data.run.latencyMs} ms).`);
      }
    } catch {
      setError("Could not reach the AI matching endpoint. Please try again.");
    } finally {
      setRunning(false);
    }
  }

  async function confirmMatch(itemId: string, candidateId: string) {
    setFeedbackBusyId(candidateId);
    setError("");
    try {
      const form = new FormData();
      form.set("report", report.id);
      form.set("item", itemId);
      form.set("candidateId", candidateId);
      const res = await matchLostReport(form);
      if (res.error) {
        setError(res.error);
      } else {
        router.refresh();
      }
    } catch {
      setError("Could not link this match. Refresh and try again.");
    } finally {
      setFeedbackBusyId(null);
    }
  }

  async function sendCandidateFeedback(
    runId: string,
    candidateId: string,
    payload: { decision?: "rejected"; useful?: boolean; note?: string },
  ) {
    setFeedbackBusyId(candidateId);
    setError("");
    try {
      const response = await fetch(`/api/ai/history/${runId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId, ...payload }),
      });
      const data = (await response.json()) as {
        candidate?: {
          id: string;
          staffDecision: "pending" | "confirmed" | "rejected";
          decidedByName: string | null;
          feedbackUseful: boolean | null;
          feedbackNote: string | null;
        };
        error?: string;
      };
      if (!response.ok || !data.candidate) {
        setError(data.error ?? "Could not save staff feedback.");
        return;
      }
      setRuns((prev) =>
        prev.map((run) =>
          run.id !== runId
            ? run
            : {
                ...run,
                candidates: run.candidates.map((c) =>
                  c.id !== candidateId
                    ? c
                    : {
                        ...c,
                        staffDecision: data.candidate!.staffDecision,
                        decidedByName: data.candidate!.decidedByName,
                        feedbackUseful: data.candidate!.feedbackUseful,
                        feedbackNote: data.candidate!.feedbackNote,
                      },
                ),
              },
        ),
      );
    } catch {
      setError("Could not save staff feedback.");
    } finally {
      setFeedbackBusyId(null);
    }
  }

  async function saveClarificationRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (clarifyBusy || !clarifyDraft.trim()) return;
    const aiGenerated = latestRun?.mode === "ai" && latestRun.clarifyingQuestion === clarifyDraft.trim();
    setClarifyBusy(true);
    setError("");
    setInfoNotice("");
    try {
      const response = await fetch(`/api/reports/${report.id}/clarify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: clarifyDraft.trim(),
          sourceRunId: latestRun?.id ?? null,
          aiGenerated,
        }),
      });
      const data = (await response.json()) as {
        clarification?: { id: string; question: string; askedAt: string };
        guestStatusPath?: string;
        suggestedSafeQuestion?: string;
        error?: string;
      };
      if (!response.ok || !data.clarification) {
        setError(data.error ?? "Could not save clarification question.");
        if (data.suggestedSafeQuestion) setClarifyDraft(data.suggestedSafeQuestion);
        return;
      }
      setClarifications((prev) => [
        ...prev,
        {
          id: data.clarification!.id,
          question: data.clarification!.question,
          aiGenerated,
          askedBy: "You",
          askedAt: data.clarification!.askedAt,
          answer: null,
          answeredAt: null,
          reevalRunId: null,
        },
      ]);
      if (data.guestStatusPath) setClarifyLink(data.guestStatusPath);
      setInfoNotice("Privacy-safe clarification saved. Share the guest link or record their reply below.");
    } catch {
      setError("Could not save clarification question.");
    } finally {
      setClarifyBusy(false);
    }
  }

  async function recordClarificationReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (replyBusy || !openClarification) return;
    const form = event.currentTarget;
    const answer = String(new FormData(form).get("answer") ?? "").trim();
    if (!answer) return;

    setReplyBusy(true);
    setError("");
    setInfoNotice("");
    try {
      const response = await fetch(`/api/reports/${report.id}/clarify`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clarificationId: openClarification.id, answer }),
      });
      const data = (await response.json()) as {
        saved?: boolean;
        reevaluation?: StoredAiRun | null;
        reevaluationError?: string | null;
        error?: string;
      };
      if (!response.ok) {
        setError(data.error ?? "Could not save the guest’s reply.");
        return;
      }
      setClarifications((prev) =>
        prev.map((c) =>
          c.id === openClarification.id
            ? { ...c, answer, answeredAt: new Date().toISOString(), reevalRunId: data.reevaluation?.id ?? null }
            : c,
        ),
      );
      if (data.reevaluation) {
        setRuns((prev) => [data.reevaluation!, ...prev]);
        setClarifyDraft(data.reevaluation.clarifyingQuestion ?? "");
        setInfoNotice(
          data.reevaluation.mode === "manual_fallback"
            ? "Reply saved. AI unavailable. Review the keyword results manually."
            : data.reevaluation.ambiguityResolved
            ? "Guest clarification saved and AI re-evaluation resolved the ambiguity!"
            : "Guest clarification saved and AI re-evaluation completed. Previous analysis preserved in history.",
        );
      } else if (data.reevaluationError) {
        setError(data.reevaluationError);
      }
      form.reset();
    } catch {
      setError("Could not record the guest’s reply.");
    } finally {
      setReplyBusy(false);
    }
  }

  async function saveCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setInfoNotice("");
    try {
      const result = await correctLostReport(new FormData(event.currentTarget));
      if (result.error) setError(result.error);
      else {
        setEditing(false);
        setInfoNotice("Correction saved. The original details are kept in the audit record.");
        router.refresh();
      }
    } catch {
      setError("Could not save the correction. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleArchiveReport() {
    const res = await archiveOrDeleteReport(report.id);
    if (res.error) setError(res.error);
    else router.refresh();
  }

  return (
    <article id={`case-${report.id}`} tabIndex={-1} className="form-panel report-card">
      <div className="report-card-header">
        <div>
          <div className="report-title-row">
            <h2>{report.category} · Lost {formatDate(`${report.lostOn}T00:00`)}</h2>
            {report.matchedItemId ? (
              <span className="ai-badge badge-match">Matched to {report.matchedItemId}</span>
            ) : openClarification ? (
              <span className="ai-badge badge-ambiguous">Awaiting guest clarification</span>
            ) : (
              <span className="ai-badge badge-neutral">Open report</span>
            )}
          </div>
          <p className="report-meta">
            <strong>{report.guestName}</strong> · {report.guestEmail} · Last seen at <strong>{report.location}</strong>
          </p>
        </div>

        <div className="report-header-actions">
          {!report.matchedItemId && (
            <Button type="button" disabled={running || editing} onClick={() => void runMatching(Boolean(latestRun))}>
              <Sparkles aria-hidden="true" size={15} />
              {running ? "Analyzing…" : latestRun ? "Re-run AI matching" : "Analyze with AI"}
            </Button>
          )}
          {latestRun && (
            <Button asChild variant="outline">
              <Link href={`/ai-history?run=${latestRun.id}`}>
                <History aria-hidden="true" size={15} />AI History
              </Link>
            </Button>
          )}
          {canArchive && !confirmRemove && (
            <Button type="button" variant="outline" onClick={() => setConfirmRemove(true)} aria-label="Remove report">
              <Trash2 aria-hidden="true" size={14} />
            </Button>
          )}
        </div>
      </div>

      {confirmRemove && (
        <div className="confirm-danger-box" role="alertdialog">
          <p><strong>Remove this lost-item report?</strong> Reports with AI history or matches are archived; others are deleted.</p>
          <div className="review-buttons">
            <Button type="button" onClick={() => void handleArchiveReport()}>Confirm remove</Button>
            <Button type="button" variant="outline" onClick={() => setConfirmRemove(false)}>Cancel</Button>
          </div>
        </div>
      )}

      {report.description && <p className="item-description report-desc">{report.description}</p>}
      {!latestRun && !report.matchedItemId && !clarifications.length && (
        editing ? (
          <form className="report-correction" onSubmit={saveCorrection}>
            <input type="hidden" name="report" value={report.id} />
            <input type="hidden" name="revision" value={report.revision} />
            <label className="field">Last seen at
              <input required name="location" maxLength={120} defaultValue={report.location} />
            </label>
            {!requiresSecureStorage(report.category) && (
              <label className="field">Description
                <textarea required name="description" rows={3} maxLength={1000} defaultValue={report.description} />
              </label>
            )}
            <p className="field-hint">Correct typos before analysis. The original details are retained. Omit private identifiers.</p>
            <div className="review-buttons">
              <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save correction"}</Button>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </form>
        ) : (
          <Button type="button" variant="outline" disabled={running} onClick={() => setEditing(true)}>Edit report details</Button>
        )
      )}

      {(report.brand || report.model || report.color || report.material || report.distinguishingFeatures) && (
        <div className="attr-chip-list">
          {report.brand && <span className="attr-chip">Brand: {report.brand}</span>}
          {report.model && <span className="attr-chip">Model: {report.model}</span>}
          {report.color && <span className="attr-chip">Color: {report.color}</span>}
          {report.material && <span className="attr-chip">Material: {report.material}</span>}
          {report.distinguishingFeatures && <span className="attr-chip">Mark: {report.distinguishingFeatures}</span>}
        </div>
      )}

      {error && <p className="field-error" role="alert">{error}</p>}
      {infoNotice && <p className="legacy-status" role="status">{infoNotice}</p>}

      {clarifications.length > 0 && (
        <section className="clarification-thread" aria-label="Guest clarification history">
          <h3><HelpCircle aria-hidden="true" size={15} /> Privacy-safe guest clarifications</h3>
          {clarifications.map((entry) => (
            <div className="claim-followup" key={entry.id}>
              <p><strong>Question ({entry.aiGenerated ? "AI-assisted" : "Staff"}):</strong> {entry.question}</p>
              <p>
                <strong>Guest answer:</strong>{" "}
                {entry.answer ? entry.answer : <em>Waiting for guest response…</em>}
              </p>
            </div>
          ))}
          {clarifyLink && (
            <div className="tracking-token-box">
              <p><strong>Private guest clarification link</strong> (reveals zero hotel found-item details):</p>
              <div className="review-buttons">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const url = `${window.location.origin}${clarifyLink}`;
                    void navigator.clipboard?.writeText(url).then(() => {
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2500);
                    });
                  }}
                >
                  {copiedLink ? <Check aria-hidden="true" size={14} /> : <Copy aria-hidden="true" size={14} />}
                  {copiedLink ? "Copied" : "Copy link"}
                </Button>
                <Button asChild variant="outline">
                  <Link href={clarifyLink} target="_blank">Open guest clarification view</Link>
                </Button>
              </div>
            </div>
          )}
          {openClarification && !report.matchedItemId && (
            <form className="reply-inline-form" onSubmit={recordClarificationReply}>
              <label className="field">
                Record guest reply (from phone, front desk, or test) &amp; re-evaluate AI
                <textarea
                  name="answer"
                  rows={2}
                  maxLength={2000}
                  required
                  placeholder="e.g. It has a matte dark case with a small silver star sticker near the camera"
                />
              </label>
              <Button type="submit" disabled={replyBusy}>
                <Sparkles aria-hidden="true" size={15} />
                {replyBusy ? "Re-evaluating…" : "Save reply & re-run AI"}
              </Button>
            </form>
          )}
        </section>
      )}

      {latestRun && (
        <section className="ai-result-panel" aria-label="Latest AI matching analysis">
          <div className="ai-result-header">
            <div className="ai-status-row">
              <MatchStatus run={latestRun} />
              {latestRun.ambiguityResolved && (
                <span className="ai-badge badge-resolved">
                  <CheckCircle2 aria-hidden="true" size={13} /> Ambiguity resolved after clarification
                </span>
              )}
              {latestRun.promptInjectionFlagged && (
                <span className="ai-badge badge-danger">
                  <ShieldAlert aria-hidden="true" size={13} /> Untrusted prompt pattern neutralized
                </span>
              )}
              {latestRun.privacyGuardTriggered && (
                <span className="ai-badge badge-ambiguous">Privacy guard sanitized question</span>
              )}
            </div>
            <details className="ai-meta-line">
              <summary>Run details · {latestRun.candidatesEvaluated} items compared</summary>
              {latestRun.modelName} · {latestRun.promptVersion} · {latestRun.retrievalMode} · {latestRun.latencyMs} ms
              {latestRun.cached ? " · Cached" : ""}
            </details>
          </div>

          <div className="review-step">
            <strong>{report.matchedItemId ? "Staff decision" : "Next staff action"}</strong>
            {report.matchedItemId ? `Staff linked ${report.matchedItemId}. Verify ownership before release.`
              : openClarification ? "Wait for the guest’s reply before deciding."
              : needsDetails ? "Ask for a detail the guest can describe without seeing the hotel record."
              : fallback ? "Compare the register manually. The AI provider did not complete this review."
              : latestRun.recommendedOverallAction}
            <p className="field-hint">Scores estimate similarity only. They cannot prove ownership. Only authorized staff can approve handover.</p>
          </div>

          {needsDetails && !report.matchedItemId && (
            <div className="ambiguity-box">
              <p>
                <AlertTriangle aria-hidden="true" size={16} className="inline-icon" />{" "}
                <strong>Needs clarification</strong> {latestRun.ambiguityReason ?? latestRun.recommendedOverallAction}
              </p>
              {!openClarification && !report.matchedItemId && (
                <form className="clarify-draft-form" onSubmit={saveClarificationRequest}>
                  <label className="field">
                    Privacy-safe clarifying question for guest (editable before saving)
                    <textarea
                      value={clarifyDraft}
                      onChange={(e) => setClarifyDraft(e.target.value)}
                      rows={2}
                      maxLength={1000}
                      required
                    />
                  </label>
                  <p className="field-hint">
                    Never mention hidden hotel item details, item IDs, shelves, or room numbers.
                  </p>
                  <Button type="submit" disabled={clarifyBusy}>
                    <HelpCircle aria-hidden="true" size={15} />
                    {clarifyBusy ? "Saving…" : "Request guest clarification"}
                  </Button>
                </form>
              )}
            </div>
          )}

          {latestRun.candidates.length === 0 ? (
            <div className="empty-inline-box">
              <p><strong>{fallback ? "No keyword candidates" : "No reliable match"}</strong> · Keep the report open and check for new items later.</p>
            </div>
          ) : (
            <div className="candidate-list">
              {latestRun.candidates.map((cand) => (
                <div className="candidate-card" key={cand.id}>
                  <div className="case-comparison">
                    <div className="case-record">
                      <strong>Guest report · {report.location}</strong>
                      <p>{report.description || report.category}</p>
                    </div>
                    {cand.itemSummary?.description === DEMO_HEADSET_DESCRIPTION ? (
                      <figure className="case-illustration">
                        <Image src="/images/elaris/headset-illustration.webp" width={240} height={240} alt="" />
                        <figcaption>Demo illustration</figcaption>
                      </figure>
                    ) : <PackageOpen size={62} strokeWidth={1.2} aria-hidden />}
                    <div className="case-record">
                      <strong>Found item</strong>
                      <div>
                        <span className="candidate-rank">#{cand.rank}</span>{" "}
                        <Link href={`/items?item=${cand.itemId}`} className="candidate-item-link">
                          {cand.itemId}
                        </Link>
                        {cand.itemSummary && (
                          <span className="candidate-sub">
                            {" "}· {cand.itemSummary.category} · {cand.itemSummary.locationName} · {cand.itemSummary.shelf}
                          </span>
                        )}
                        {cand.itemSummary?.highValue && <span className="row-badge">High-value</span>}
                        {cand.itemSummary?.sensitive && <span className="row-badge">Sensitive</span>}
                      </div>
                      {cand.itemSummary && <p>{cand.itemSummary.description}</p>}
                    </div>
                  </div>
                  <div className="case-evidence">
                    <div className="case-score">
                      <strong style={{ backgroundImage: `conic-gradient(var(--primary) ${cand.similarityScore}%, var(--border) 0)` }}>
                        <span>{cand.similarityScore}%</span>
                      </strong>
                      <div><b>Estimated similarity · {cand.confidenceLevel}</b>
                        <p className="field-hint">Staff must verify ownership separately.</p>
                      </div>
                    </div>
                    <p className="candidate-reason"><strong>{fallback ? "Why it surfaced · Keyword review" : noMatch || needsDetails ? "Evidence to review" : "Why it matched"}</strong> {cand.reason}</p>

                    <div className="explain-grid">
                      <div>
                        <span className="explain-label">{fallback ? "Keyword evidence" : "Matching details"}</span>
                        {cand.matchingAttributes.length ? (
                          <ul className="chip-list chip-good">
                            {cand.matchingAttributes.map((m, i) => <li key={i}>{m}</li>)}
                          </ul>
                        ) : <p className="field-hint">None noted</p>}
                      </div>
                      <div>
                        <span className="explain-label">Conflicts</span>
                        {cand.conflictingAttributes.length ? (
                          <ul className="chip-list chip-conflict">
                            {cand.conflictingAttributes.map((m, i) => <li key={i}>{m}</li>)}
                          </ul>
                        ) : <p className="field-hint">{fallback ? "Check manually" : "None reported"}</p>}
                      </div>
                      <div>
                        <span className="explain-label">What’s missing</span>
                        {cand.missingInformation.length ? (
                          <ul className="chip-list chip-missing">
                            {cand.missingInformation.map((m, i) => <li key={i}>{m}</li>)}
                          </ul>
                        ) : <p className="field-hint">None</p>}
                      </div>
                    </div>

                    <p className="candidate-next">
                      <strong>Staff decision · </strong>
                      {report.matchedItemId ? (report.matchedItemId === cand.itemId ? "Linked for verification" : "Another item linked")
                        : cand.staffDecision === "rejected" ? "Rejected"
                        : noMatch ? "Keep this report open"
                        : needsDetails || openClarification ? "Clarify before linking"
                        : fallback || cand.similarityScore < 50 ? "Compare manually before linking"
                        : ACTION_LABELS[cand.recommendedNextAction] ?? cand.recommendedNextAction}
                      {" "}· <span className="field-hint">Keyword baseline: {cand.lexicalBaselineScore}/100</span>
                      {cand.embeddingSimilarity !== null && (
                        <span className="field-hint"> · Vector cosine: {Math.round(cand.embeddingSimilarity * 100)}%</span>
                      )}
                    </p>

                    <div className="candidate-actions">
                      {!report.matchedItemId && latestRun.analysisStatus === "match_suggested" && cand.similarityScore >= 50 && !needsDetails && !openClarification && cand.staffDecision === "pending" && (
                        <Button
                          type="button"
                          disabled={feedbackBusyId === cand.id}
                          onClick={() => void confirmMatch(cand.itemId, cand.id)}
                        >
                          <CheckCircle2 aria-hidden="true" size={15} />
                          Confirm &amp; link {cand.itemId}
                        </Button>
                      )}
                      {cand.staffDecision === "pending" && !report.matchedItemId && (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={feedbackBusyId === cand.id}
                          onClick={() => void sendCandidateFeedback(latestRun.id, cand.id, { decision: "rejected" })}
                        >
                          <XCircle aria-hidden="true" size={15} />Reject
                        </Button>
                      )}
                      {cand.staffDecision !== "pending" && (
                        <span className={`ai-badge ${cand.staffDecision === "confirmed" ? "badge-match" : "badge-neutral"}`}>
                          Staff {cand.staffDecision}{cand.decidedByName ? ` by ${cand.decidedByName}` : ""}
                        </span>
                      )}

                      <div className="feedback-controls" role="group" aria-label="AI suggestion usefulness feedback">
                        <span className="field-hint">Useful?</span>
                        <Button
                          type="button"
                          variant={cand.feedbackUseful === true ? "default" : "outline"}
                          className="compact-btn"
                          disabled={feedbackBusyId === cand.id}
                          onClick={() => void sendCandidateFeedback(latestRun.id, cand.id, { useful: true })}
                        >
                          <ThumbsUp aria-hidden="true" size={13} />Yes
                        </Button>
                        <Button
                          type="button"
                          variant={cand.feedbackUseful === false ? "default" : "outline"}
                          className="compact-btn"
                          disabled={feedbackBusyId === cand.id}
                          onClick={() => void sendCandidateFeedback(latestRun.id, cand.id, { useful: false })}
                        >
                          <ThumbsDown aria-hidden="true" size={13} />No
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {runs.length > 1 && (
            <details className="prior-runs-box">
              <summary>
                <History aria-hidden="true" size={14} className="inline-icon" /> Recent analyses for this report ({runs.length - 1})
              </summary>
              <ul className="prior-runs-list">
                {runs.slice(1).map((prev) => (
                  <li key={prev.id}>
                    <strong><MatchStatus run={prev} /></strong> · {prev.triggerType} ·{" "}
                    {prev.modelName} ({prev.promptVersion}) · Top candidate:{" "}
                    {prev.candidates[0]
                      ? `${prev.candidates[0].itemId} (${prev.candidates[0].similarityScore}/100)`
                      : "None"}
                    {" "}· <Link href={`/ai-history?run=${prev.id}`}>Inspect</Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      <div className="report-card-footer">
        {report.matchedItemId ? (
          <Link className="back-link" href={`/items?item=${report.matchedItemId}`}>
            Open matched item {report.matchedItemId} &amp; claim workflow →
          </Link>
        ) : openClarification ? (
          <p className="field-hint">Record the guest’s reply before linking an item.</p>
        ) : editing ? null : (
          <MatchReportForm reportId={report.id} items={availableItems} />
        )}
      </div>
    </article>
  );
}

export function ReportsWorkbench({
  reports,
  availableItems,
  focused = false,
  initialStatus = "all",
  canArchive,
}: {
  reports: ReportListRecord[];
  availableItems: { id: string; label: string }[];
  focused?: boolean;
  initialStatus?: string;
  canArchive: boolean;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reports.filter((r) => {
      if (statusFilter === "open" && r.matchedItemId) return false;
      if (statusFilter === "matched" && !r.matchedItemId) return false;
      if (statusFilter === "clarification" && (r.clarificationStatus !== "requested" || r.matchedItemId)) return false;
      if (categoryFilter && r.category !== categoryFilter) return false;
      if (q) {
        const hay = `${r.guestName} ${r.guestEmail} ${r.category} ${r.location} ${r.description} ${r.matchedItemId ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reports, query, statusFilter, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="reports-workbench">
      {!focused && <StaffReportCreator />}

      <div className="filter-toolbar form-panel" role="search" aria-label="Filter lost reports">
        <label className="search-input-wrap">
          <Search aria-hidden="true" size={16} />
          <input
            type="search"
            placeholder="Search guest, description, location, category…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All reports ({reports.length})</option>
          <option value="open">Open / Unmatched</option>
          <option value="clarification">Awaiting clarification</option>
          <option value="matched">Matched</option>
        </select>
        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>
      </div>

      {paged.length === 0 ? (
        <div className="form-panel empty-state">
          <h3>No lost-item reports match these filters</h3>
          <p>Guest reports submitted through the public form or logged by staff will appear here for AI semantic matching.</p>
        </div>
      ) : (
        <div className="case-layout">
          {paged.length > 1 && (
            <nav className="case-queue" aria-label="Report queue">
              <h2>Report queue</h2>
              {paged.map(r => (
                <a key={r.id} href={`#case-${r.id}`}>
                  <strong>{r.category}</strong>
                  <span>{r.location}</span>
                  <small>{r.matchedItemId ? "Linked" : r.clarificationStatus === "requested" ? "Awaiting reply" : "Open"}</small>
                </a>
              ))}
            </nav>
          )}
          <div className="report-card-list">
            {paged.map((report) => (
              <ReportAiCard
                key={`${report.id}-${report.matchedItemId ?? "open"}`}
                report={report}
                availableItems={availableItems}
                canArchive={canArchive}
              />
            ))}
          </div>
        </div>
      )}

      {totalPages > 1 && (
        <nav className="pagination-bar" aria-label="Lost reports pagination">
          <Button type="button" variant="outline" disabled={currentPage <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span>Page {currentPage} of {totalPages}</span>
          <Button type="button" variant="outline" disabled={currentPage >= totalPages} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </nav>
      )}
    </div>
  );
}
