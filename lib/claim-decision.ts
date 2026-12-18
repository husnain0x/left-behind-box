import "server-only";
import type { PoolClient } from "pg";

// The staff decision belongs to a specific pending candidate on the current report.
// Lock it before modifying the report. Manual links use a separate path.
export async function lockReviewCandidate(
  client: PoolClient,
  workspaceId: string,
  reportId: string,
  itemId: string,
  candidateId: string,
) {
  const result = await client.query(
    `SELECT c.id FROM ai_match_candidates c
       JOIN ai_match_runs r ON r.id=c.run_id AND r.workspace_id=c.workspace_id
      WHERE c.id=$1 AND c.workspace_id=$2 AND c.item_id=$3 AND r.report_id=$4
        AND c.staff_decision='pending' AND c.similarity_score >= 50
        AND r.mode='ai' AND r.analysis_status='match_suggested' AND NOT r.is_ambiguous
        AND r.id=(SELECT id FROM ai_match_runs WHERE workspace_id=$2 AND report_id=$4
                  ORDER BY created_at DESC, id DESC LIMIT 1)
        AND NOT EXISTS (SELECT 1 FROM report_clarifications
                        WHERE report_id=$4 AND workspace_id=$2 AND answered_at IS NULL)
      FOR UPDATE OF c`,
    [candidateId, workspaceId, itemId, reportId],
  );
  return result.rowCount === 1;
}
