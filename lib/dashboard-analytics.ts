import "server-only";

import { database } from "@/lib/database";
import { getDailyAiUsage } from "@/lib/rate-limit";
import { getAiProviderConfig } from "@/lib/ai/provider";
import type { AuthenticatedUser } from "@/lib/staff-session";
import { canManageCustody, canUseAiMatching } from "@/lib/staff-roles";

export interface DashboardAnalytics {
  summary: {
    totalFoundItems: number;
    inCustodyItems: number;
    returnedItems: number;
    donatedItems: number;
    unclaimedItems: number;
    highValueOrSensitive: number;
    activeLostReports: number;
    matchedLostReports: number;
    pendingClarifications: number;
    pendingClaims: number;
    readyForPickup: number;
    potentialAiMatches: number;
    ambiguousRuns: number;
  };
  aiInsights: {
    configured: boolean;
    provider: string;
    model: string;
    totalRuns: number;
    aiModeRuns: number;
    fallbackRuns: number;
    ambiguityResolvedCount: number;
    confirmedSuggestions: number;
    rejectedSuggestions: number;
    helpfulFeedbackCount: number;
    totalFeedbackCount: number;
    helpfulRatePercent: number | null;
    avgLatencyMs: number | null;
    dailyUsage: { used: number; limit: number; remaining: number };
  };
  categoryBreakdown: Array<{ category: string; count: number }>;
  custodyBreakdown: Array<{ label: string; count: number; tone: "primary" | "amber" | "sage" | "muted" }>;
  dailyTrend: Array<{ date: string; foundLogged: number; reportsSubmitted: number; aiRuns: number }>;
  recentActivity: Array<{
    id: string;
    type: "found_item" | "lost_report" | "ai_run" | "handover";
    title: string;
    subtitle: string;
    href: string;
    timestamp: string;
  }>;
  canViewReportsAndAi: boolean;
  canViewManagerQueues: boolean;
}

export async function readDashboardAnalytics(user: AuthenticatedUser): Promise<DashboardAnalytics> {
  const db = database();
  const ws = user.workspaceId;
  const allowReportsAndAi = canUseAiMatching(user.role);
  const allowManager = canManageCustody(user.role);
  const aiConfig = getAiProviderConfig();

  const [
    itemStats,
    categoryRows,
    reportStats,
    aiStats,
    feedbackStats,
    trendRows,
    recentFound,
    recentReports,
    recentAi,
    dailyUsage,
  ] = await Promise.all([
    db.query<{
      total: number;
      returned: number;
      donated: number;
      in_custody: number;
      unclaimed: number;
      pending_claims: number;
      ready_pickup: number;
      high_value_or_sensitive: number;
    }>(
      `SELECT
         count(*)::int AS total,
         count(*) FILTER (WHERE h.item_id IS NOT NULL)::int AS returned,
         count(*) FILTER (WHERE i.donated_at IS NOT NULL)::int AS donated,
         count(*) FILTER (WHERE i.donated_at IS NULL AND h.item_id IS NULL)::int AS in_custody,
         count(*) FILTER (
           WHERE i.donated_at IS NULL AND h.item_id IS NULL
             AND s.awaiting_review = 0 AND NOT s.disputed AND s.approved_claim_id IS NULL
         )::int AS unclaimed,
         count(*) FILTER (
           WHERE i.donated_at IS NULL AND h.item_id IS NULL
             AND (s.awaiting_review > 0 OR s.disputed OR s.approval_on_hold)
         )::int AS pending_claims,
         count(*) FILTER (
           WHERE i.donated_at IS NULL AND h.item_id IS NULL
             AND s.release_claim_id IS NOT NULL
         )::int AS ready_pickup,
         count(*) FILTER (
           WHERE i.donated_at IS NULL AND h.item_id IS NULL
             AND (i.high_value OR i.sensitive OR i.category IN ('Passport','Bank card'))
         )::int AS high_value_or_sensitive
       FROM found_items i
       JOIN item_release_state s ON s.id = i.id
       LEFT JOIN claim_handovers h ON h.item_id = i.id
       WHERE i.workspace_id = $1 AND i.archived_at IS NULL`,
      [ws],
    ),
    db.query<{ category: string; count: number }>(
      `SELECT category, count(*)::int AS count
       FROM found_items
       WHERE workspace_id = $1 AND archived_at IS NULL
       GROUP BY category
       ORDER BY count DESC, category ASC
       LIMIT 8`,
      [ws],
    ),
    allowReportsAndAi
      ? db.query<{ active: number; matched: number; pending_clarifications: number }>(
          `SELECT
             count(*) FILTER (WHERE matched_item_id IS NULL)::int AS active,
             count(*) FILTER (WHERE matched_item_id IS NOT NULL)::int AS matched,
             count(*) FILTER (WHERE clarification_status = 'requested' AND matched_item_id IS NULL)::int AS pending_clarifications
           FROM lost_reports
           WHERE workspace_id = $1 AND archived_at IS NULL`,
          [ws],
        )
      : Promise.resolve({ rows: [{ active: 0, matched: 0, pending_clarifications: 0 }] }),
    allowReportsAndAi
      ? db.query<{
          total_runs: number;
          ai_runs: number;
          fallback_runs: number;
          potential_matches: number;
          ambiguous_runs: number;
          ambiguity_resolved: number;
          avg_latency: number | null;
        }>(
          `SELECT
             count(*)::int AS total_runs,
             count(*) FILTER (WHERE mode = 'ai')::int AS ai_runs,
             count(*) FILTER (WHERE mode = 'manual_fallback')::int AS fallback_runs,
             count(*) FILTER (WHERE analysis_status IN ('match_suggested', 'ambiguous'))::int AS potential_matches,
             count(*) FILTER (WHERE is_ambiguous)::int AS ambiguous_runs,
             count(*) FILTER (WHERE ambiguity_resolved IS TRUE)::int AS ambiguity_resolved,
             round(avg(latency_ms))::int AS avg_latency
           FROM ai_match_runs
           WHERE workspace_id = $1`,
          [ws],
        )
      : Promise.resolve({
          rows: [
            {
              total_runs: 0,
              ai_runs: 0,
              fallback_runs: 0,
              potential_matches: 0,
              ambiguous_runs: 0,
              ambiguity_resolved: 0,
              avg_latency: null,
            },
          ],
        }),
    allowReportsAndAi
      ? db.query<{
          confirmed: number;
          rejected: number;
          helpful: number;
          total_feedback: number;
        }>(
          `SELECT
             count(*) FILTER (WHERE staff_decision = 'confirmed')::int AS confirmed,
             count(*) FILTER (WHERE staff_decision = 'rejected')::int AS rejected,
             count(*) FILTER (WHERE feedback_useful IS TRUE)::int AS helpful,
             count(*) FILTER (WHERE feedback_useful IS NOT NULL)::int AS total_feedback
           FROM ai_match_candidates
           WHERE workspace_id = $1`,
          [ws],
        )
      : Promise.resolve({ rows: [{ confirmed: 0, rejected: 0, helpful: 0, total_feedback: 0 }] }),
    db.query<{ day: string; found_logged: number; reports_submitted: number; ai_runs: number }>(
      `WITH days AS (
         SELECT generate_series(
           (current_date - interval '13 days')::date,
           current_date::date,
           interval '1 day'
         )::date AS d
       )
       SELECT
         to_char(days.d, 'YYYY-MM-DD') AS day,
         (SELECT count(*)::int FROM found_items i
          WHERE i.workspace_id = $1 AND i.archived_at IS NULL
            AND COALESCE(i.logged_at::date, i.found_at::date) = days.d) AS found_logged,
         CASE WHEN $2::boolean THEN
           (SELECT count(*)::int FROM lost_reports r
            WHERE r.workspace_id = $1 AND r.archived_at IS NULL AND r.submitted_at::date = days.d)
         ELSE 0 END AS reports_submitted,
         CASE WHEN $2::boolean THEN
           (SELECT count(*)::int FROM ai_match_runs m
            WHERE m.workspace_id = $1 AND m.created_at::date = days.d)
         ELSE 0 END AS ai_runs
       FROM days
       ORDER BY days.d ASC`,
      [ws, allowReportsAndAi],
    ),
    db.query<{ id: string; category: string; description: string; ts: Date }>(
      `SELECT id, category, description, COALESCE(logged_at, found_at AT TIME ZONE hotel_time_zone()) AS ts
       FROM found_items
       WHERE workspace_id = $1 AND archived_at IS NULL
       ORDER BY item_number DESC LIMIT 5`,
      [ws],
    ),
    allowReportsAndAi
      ? db.query<{ id: string; guest_name: string; category: string; location: string; ts: Date }>(
          `SELECT id, guest_name, category, location, submitted_at AS ts
           FROM lost_reports
           WHERE workspace_id = $1 AND archived_at IS NULL
           ORDER BY submitted_at DESC LIMIT 5`,
          [ws],
        )
      : Promise.resolve({ rows: [] }),
    allowReportsAndAi
      ? db.query<{ id: string; report_id: string; analysis_status: string; mode: string; model_name: string; ts: Date }>(
          `SELECT id, report_id, analysis_status, mode, model_name, created_at AS ts
           FROM ai_match_runs
           WHERE workspace_id = $1
           ORDER BY created_at DESC LIMIT 5`,
          [ws],
        )
      : Promise.resolve({ rows: [] }),
    getDailyAiUsage(user.id, user.aiDailyLimit),
  ]);

  const item = itemStats.rows[0];
  const rep = reportStats.rows[0];
  const ai = aiStats.rows[0];
  const fb = feedbackStats.rows[0];

  const recentActivity: DashboardAnalytics["recentActivity"] = [
    ...recentFound.rows.map((row) => ({
      id: `item-${row.id}`,
      type: "found_item" as const,
      title: `Logged ${row.id} (${row.category})`,
      subtitle: row.description.slice(0, 90),
      href: `/items?item=${row.id}`,
      timestamp: row.ts.toISOString(),
    })),
    ...recentReports.rows.map((row) => ({
      id: `report-${row.id}`,
      type: "lost_report" as const,
      title: `Lost report · ${row.category}`,
      subtitle: `${row.guest_name} · Last seen at ${row.location}`,
      href: `/reports?report=${row.id}`,
      timestamp: row.ts.toISOString(),
    })),
    ...recentAi.rows.map((row) => ({
      id: `ai-${row.id}`,
      type: "ai_run" as const,
      title: `${row.mode === "ai" ? "AI match" : "Fallback check"} · ${row.analysis_status.replaceAll("_", " ")}`,
      subtitle: `Model: ${row.model_name}`,
      href: `/ai-history?run=${row.id}`,
      timestamp: row.ts.toISOString(),
    })),
  ]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 10);

  return {
    summary: {
      totalFoundItems: item.total,
      inCustodyItems: item.in_custody,
      returnedItems: item.returned,
      donatedItems: item.donated,
      unclaimedItems: item.unclaimed,
      highValueOrSensitive: item.high_value_or_sensitive,
      activeLostReports: rep.active,
      matchedLostReports: rep.matched,
      pendingClarifications: rep.pending_clarifications,
      pendingClaims: item.pending_claims,
      readyForPickup: item.ready_pickup,
      potentialAiMatches: ai.potential_matches,
      ambiguousRuns: ai.ambiguous_runs,
    },
    aiInsights: {
      configured: aiConfig.configured,
      provider: aiConfig.provider,
      model: aiConfig.model,
      totalRuns: ai.total_runs,
      aiModeRuns: ai.ai_runs,
      fallbackRuns: ai.fallback_runs,
      ambiguityResolvedCount: ai.ambiguity_resolved,
      confirmedSuggestions: fb.confirmed,
      rejectedSuggestions: fb.rejected,
      helpfulFeedbackCount: fb.helpful,
      totalFeedbackCount: fb.total_feedback,
      helpfulRatePercent:
        fb.total_feedback > 0 ? Math.round((fb.helpful / fb.total_feedback) * 100) : null,
      avgLatencyMs: ai.avg_latency,
      dailyUsage: {
        used: dailyUsage.used,
        limit: dailyUsage.limit,
        remaining: dailyUsage.remaining,
      },
    },
    categoryBreakdown: categoryRows.rows,
    custodyBreakdown: [
      { label: "Unclaimed in custody", count: item.unclaimed, tone: "sage" },
      { label: "Pending claim review", count: item.pending_claims, tone: "amber" },
      { label: "Ready for pickup", count: item.ready_pickup, tone: "primary" },
      { label: "Returned to guest", count: item.returned, tone: "primary" },
      { label: "Donated", count: item.donated, tone: "muted" },
    ],
    dailyTrend: trendRows.rows.map((r) => ({
      date: r.day,
      foundLogged: r.found_logged,
      reportsSubmitted: r.reports_submitted,
      aiRuns: r.ai_runs,
    })),
    recentActivity,
    canViewReportsAndAi: allowReportsAndAi,
    canViewManagerQueues: allowManager,
  };
}
