// Apply the same ranking measure to both methods. A decision may abstain even
// when its first-ranked item is correct. Fallback rows never earn AI credit.
export function matchMetrics(cases, aiExecuted) {
  const matches = cases.filter(row => row.expected.startsWith("match:"));
  const pct = n => matches.length ? `${n}/${matches.length} (${Math.round(100*n/matches.length)}%)` : "No match cases";
  const aiPct = n => aiExecuted ? pct(n) : "No AI responses";
  let keywordFirst = 0, keywordSuggested = 0, aiFirst = 0, aiSuggested = 0, aiTop3 = 0;
  for (const row of matches) {
    const expected = row.expected.slice("match:".length);
    const [, keyword, score] = /^(\S+) \((\d+(?:\.\d+)?)\)$/.exec(row.baselineTop) ?? [];
    if (keyword === expected) {
      keywordFirst++;
      if (Number(score) >= 45) keywordSuggested++;
    }
    if (row.actualMode !== "ai") continue;
    if (row.actualTop.split(" ")[0] === expected) {
      aiFirst++;
      if (row.actualStatus === "match_suggested") aiSuggested++;
    }
    if (row.top3.includes(expected)) aiTop3++;
  }
  return {
    keywordRankedFirst: pct(keywordFirst),
    keywordCorrectSuggestions: pct(keywordSuggested),
    aiRankedFirst: aiPct(aiFirst),
    aiCorrectSuggestions: aiPct(aiSuggested),
    aiTop3RetrievalAccuracy: aiPct(aiTop3),
  };
}
