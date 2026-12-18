"use client";

import { MatchStatus } from "@/components/match-status";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  History,
  Search,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface HistoryCandidate {
  id: string;
  itemId: string;
  rank: number;
  similarityScore: number;
  confidenceLevel: string;
  lexicalBaselineScore: number;
  matchingAttributes: string[];
  conflictingAttributes: string[];
  missingInformation: string[];
  reason: string;
  recommendedNextAction: string;
  staffDecision: string;
  decidedByName: string | null;
  feedbackUseful: boolean | null;
  feedbackNote: string | null;
  itemCategory: string;
  itemLocation: string;
  itemShelf: string;
  itemDescription: string;
}

interface HistoryRun {
  id: string;
  reportId: string;
  triggeredByName: string;
  triggerType: string;
  mode: string;
  analysisStatus: string;
  provider: string;
  modelName: string;
  promptVersion: string;
  retrievalMode: string;
  candidatesEvaluated: number;
  isAmbiguous: boolean;
  ambiguityReason: string | null;
  ambiguityResolved: boolean | null;
  clarifyingQuestion: string | null;
  privacyGuardTriggered: boolean;
  promptInjectionFlagged: boolean;
  recommendedOverallAction: string;
  fallbackReason: string | null;
  latencyMs: number;
  createdAt: string;
  guestName: string;
  reportCategory: string;
  reportLocation: string;
  reportDescription: string;
  matchedItemId: string | null;
  candidates: HistoryCandidate[];
}

export function AiHistoryClient({ initialHighlightRun }: { initialHighlightRun?: string }) {
  const [runs, setRuns] = useState<HistoryRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [mode, setMode] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [busyFeedback, setBusyFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), pageSize: "8" });
    if (initialHighlightRun) params.set("run", initialHighlightRun);
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    if (mode) params.set("mode", mode);

    fetch(`/api/ai/history?${params.toString()}`)
      .then(async (response) => {
        const data = (await response.json()) as {
          runs?: HistoryRun[];
          pagination?: { page: number; totalPages: number; total: number };
          error?: string;
        };
        if (!active) return;
        if (!response.ok) {
          setError(data.error ?? "AI history couldn’t load.");
        } else {
          setError("");
          setRuns(data.runs ?? []);
          setTotalPages(data.pagination?.totalPages ?? 1);
          setTotal(data.pagination?.total ?? 0);
        }
      })
      .catch(() => {
        if (active) setError("Could not reach the server to load AI history.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, q, status, mode, initialHighlightRun]);

  async function rateCandidate(runId: string, candidateId: string, useful: boolean) {
    setBusyFeedback(candidateId);
    try {
      const response = await fetch(`/api/ai/history/${runId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId, useful }),
      });
      if (response.ok) {
        setRuns((prev) =>
          prev.map((r) =>
            r.id !== runId
              ? r
              : {
                  ...r,
                  candidates: r.candidates.map((c) => (c.id === candidateId ? { ...c, feedbackUseful: useful } : c)),
                },
          ),
        );
      }
    } finally {
      setBusyFeedback(null);
    }
  }

  return (
    <div className="reports-workbench">
      {initialHighlightRun ? (
        <Link className="back-link" href="/ai-history">← Show all runs</Link>
      ) : (
        <div className="filter-toolbar form-panel" role="search" aria-label="Search AI history">
          <label className="search-input-wrap">
            <Search aria-hidden="true" size={16} />
            <input
              type="search"
              placeholder="Search guest, description, model, or item ID (LF-…)…"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <select
            aria-label="Filter by analysis status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses ({total})</option>
            <option value="match_suggested">Match suggested</option>
            <option value="ambiguous">Ambiguous</option>
            <option value="no_reliable_match">No reliable match</option>
            <option value="fallback_only">Non-AI fallback</option>
          </select>
          <select
            aria-label="Filter by mode"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value);
              setPage(1);
            }}
          >
            <option value="">AI &amp; Fallback</option>
            <option value="ai">AI only</option>
            <option value="manual_fallback">Fallback only</option>
          </select>
        </div>
      )}
      {error && <p className="database-notice" role="alert">{error}</p>}

      {loading ? (
        <div className="form-panel register-notice" role="status">Loading persisted AI analysis history…</div>
      ) : runs.length === 0 ? (
        <div className="form-panel empty-state">
          <span className="empty-icon"><History aria-hidden="true" size={26} /></span>
          <h3>No matching analyses</h3>
          <p>Try another filter or open Reports &amp; AI to compare a guest report.</p>
          <Button asChild>
            <Link href="/reports"><Sparkles aria-hidden="true" size={16} />Open Reports &amp; AI</Link>
          </Button>
        </div>
      ) : (
        <div className="report-card-list">
          {runs.map((run) => (
            <article
              key={run.id}
              className={`form-panel report-card ${initialHighlightRun === run.id ? "highlighted-card" : ""}`}
            >
              <div className="report-card-header">
                <div>
                  <div className="report-title-row">
                    <h2>{run.reportCategory} · {run.guestName}</h2>
                    <MatchStatus run={run} />
                    {run.ambiguityResolved && (
                      <span className="ai-badge badge-resolved">
                        <CheckCircle2 aria-hidden="true" size={13} /> Ambiguity resolved
                      </span>
                    )}
                  </div>
                  <p className="report-meta">
                    {new Date(run.createdAt).toLocaleString()} · Triggered by {run.triggeredByName} ({run.triggerType}) ·
                    Model: <strong>{run.modelName}</strong> (prompt <code>{run.promptVersion}</code>) · {run.latencyMs} ms
                  </p>
                </div>
                <Link className="back-link" href={`/reports?report=${run.reportId}`}>Open report →</Link>
              </div>

              <p className="item-description report-desc">
                <strong>Guest description:</strong> {run.reportDescription || "(Secure item category)"} · <em>{run.reportLocation}</em>
              </p>

              {run.clarifyingQuestion && (
                <p className="shared-location-note">
                  <strong>Clarifying question proposed:</strong> {run.clarifyingQuestion}
                </p>
              )}

              {run.candidates.length > 0 ? (
                <div className="history-candidates-compact">
                  {run.candidates.map((cand) => (
                    <div className="history-cand-row" key={cand.id}>
                      <div>
                        <strong>#{cand.rank}</strong>{" "}
                        <Link href={`/items?item=${cand.itemId}`} className="candidate-item-link">{cand.itemId}</Link>{" "}
                        · {cand.similarityScore}/100 ({cand.confidenceLevel}) · {cand.itemCategory} ({cand.itemLocation})
                        <p className="field-hint">{cand.reason}</p>
                      </div>
                      <div className="feedback-controls">
                        <span className="ai-badge badge-neutral">Staff decision · {cand.staffDecision}</span>
                        <Button
                          type="button"
                          variant={cand.feedbackUseful === true ? "default" : "outline"}
                          className="compact-btn"
                          disabled={busyFeedback === cand.id}
                          onClick={() => void rateCandidate(run.id, cand.id, true)}
                          aria-label="Mark helpful"
                        >
                          <ThumbsUp aria-hidden="true" size={13} />
                        </Button>
                        <Button
                          type="button"
                          variant={cand.feedbackUseful === false ? "default" : "outline"}
                          className="compact-btn"
                          disabled={busyFeedback === cand.id}
                          onClick={() => void rateCandidate(run.id, cand.id, false)}
                          aria-label="Mark not helpful"
                        >
                          <ThumbsDown aria-hidden="true" size={13} />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="field-hint">No candidates suggested for this run.</p>
              )}
            </article>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <nav className="pagination-bar" aria-label="AI history pagination">
          <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            Previous
          </Button>
          <span>Page {page} of {totalPages}</span>
          <Button type="button" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
            Next
          </Button>
        </nav>
      )}
    </div>
  );
}
