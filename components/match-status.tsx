const statuses: Record<string, { label: string; tone: string }> = {
  match_suggested: { label: "AI suggestion", tone: "badge-match" },
  ambiguous: { label: "Needs clarification · Similar candidates", tone: "badge-ambiguous" },
  no_reliable_match: { label: "No reliable match", tone: "badge-neutral" },
  insufficient_detail: { label: "Needs clarification · Missing details", tone: "badge-ambiguous" },
  fallback_only: { label: "AI unavailable · Keyword fallback", tone: "badge-fallback" },
};

export function MatchStatus({ run }: { run: { analysisStatus: string; isAmbiguous: boolean } }) {
  const status = statuses[run.analysisStatus] ?? { label: "Review manually", tone: "badge-neutral" };
  return (
    <>
      <span className={`ai-badge ${status.tone}`}>{status.label}</span>
      {run.isAmbiguous && run.analysisStatus === "fallback_only" && (
        <span className="ai-badge badge-ambiguous">Needs clarification</span>
      )}
    </>
  );
}
