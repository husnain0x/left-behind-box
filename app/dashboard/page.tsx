import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  Archive,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  HelpCircle,
  Plus,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { ActivityTrendChart, CategoryBarChart, CustodyStatusChart } from "@/components/dashboard-charts";
import { Button } from "@/components/ui/button";
import { readDashboardAnalytics } from "@/lib/dashboard-analytics";
import { staffRoleLabels } from "@/lib/staff-roles";
import { requireStaff } from "@/lib/staff-session";
import { hotelDate } from "@/lib/custody";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireStaff();
  const data = await readDashboardAnalytics(user).catch(() => null);

  return (
    <main className="shell page">
      <section className="register-hero" aria-labelledby="dashboard-title">
        <div className="hero-pattern" aria-hidden="true"><span /><span /><span /></div>
        <div className="hero-copy">
          <p className="eyebrow hero-eyebrow">
            <span /> {staffRoleLabels[user.role]}
            {user.role === "sandbox" ? " · Isolated Demo Sandbox" : " · Hotel Operations"}
          </p>
          <h1 id="dashboard-title">Operations dashboard</h1>
          <p className="hero-description">
            Live database metrics, AI semantic matching insights, and custody status for your workspace.
          </p>
        </div>
        <div className="hero-cta-stack">
          <Button asChild variant="light" className="hero-action">
            <Link href="/log"><Plus aria-hidden="true" />Log found item</Link>
          </Button>
          {data?.canViewReportsAndAi && (
            <Button asChild variant="outline" className="hero-action landing-outline-light">
              <Link href="/reports"><Sparkles aria-hidden="true" />Run AI matching</Link>
            </Button>
          )}
        </div>
      </section>

      {user.role === "sandbox" && (
        <div className="save-confirmation" role="status">
          <Sparkles aria-hidden="true" size={20} />
          <p>
            <strong>Private evaluator workspace active.</strong> Your items, lost reports, and AI analyses are strictly
            isolated from hotel staff records and other accounts. Pre-loaded fictional demo items are ready in{" "}
            <Link href="/reports" className="inline-link">Reports &amp; AI</Link>.
          </p>
        </div>
      )}

      {!data ? (
        <p className="database-notice" role="alert" style={{ marginTop: 24 }}>
          The dashboard metrics couldn’t load right now. Check the database connection and refresh.
        </p>
      ) : (
        <>
          <section className="kpi-grid" aria-label="Key metrics">
            <Link href="/items" className="kpi-card">
              <span className="kpi-icon"><Archive aria-hidden="true" size={18} /></span>
              <strong>{data.summary.totalFoundItems}</strong>
              <span>Total found items</span>
              <small>{data.summary.inCustodyItems} in custody · {data.summary.unclaimedItems} unclaimed</small>
            </Link>

            {data.canViewReportsAndAi && (
              <Link href="/reports" className="kpi-card">
                <span className="kpi-icon"><ClipboardList aria-hidden="true" size={18} /></span>
                <strong>{data.summary.activeLostReports}</strong>
                <span>Active lost reports</span>
                <small>{data.summary.matchedLostReports} already matched</small>
              </Link>
            )}

            {data.canViewReportsAndAi && (
              <Link href="/ai-history" className="kpi-card">
                <span className="kpi-icon"><Sparkles aria-hidden="true" size={18} /></span>
                <strong>{data.summary.potentialAiMatches}</strong>
                <span>Potential AI matches</span>
                <small>{data.aiInsights.totalRuns} total analyses stored</small>
              </Link>
            )}

            {data.canViewReportsAndAi && (
              <Link href="/reports?status=clarification" className="kpi-card">
                <span className="kpi-icon"><HelpCircle aria-hidden="true" size={18} /></span>
                <strong>{data.summary.pendingClarifications}</strong>
                <span>Pending clarifications</span>
                <small>{data.summary.ambiguousRuns} ambiguous runs detected</small>
              </Link>
            )}

            <Link href={data.canViewManagerQueues ? "/manager?list=claims" : "/items?status=in_custody"} className="kpi-card">
              <span className="kpi-icon"><ShieldAlert aria-hidden="true" size={18} /></span>
              <strong>{data.summary.pendingClaims}</strong>
              <span>Pending claims</span>
              <small>{data.summary.readyForPickup} ready for pickup</small>
            </Link>

            <Link href="/items?status=returned" className="kpi-card">
              <span className="kpi-icon"><CheckCircle2 aria-hidden="true" size={18} /></span>
              <strong>{data.summary.returnedItems}</strong>
              <span>Returned to guests</span>
              <small>{data.summary.donatedItems} donated · {data.summary.highValueOrSensitive} flagged in custody</small>
            </Link>
          </section>

          {data.canViewReportsAndAi && (
            <section className="register-panel ai-insights-panel" aria-labelledby="ai-insights-heading">
              <div className="register-panel-header">
                <span className="section-icon"><Sparkles aria-hidden="true" size={19} /></span>
                <h2 id="ai-insights-heading">AI matching insights</h2>
                <span className="item-count">
                  {data.aiInsights.configured
                    ? `${data.aiInsights.provider} · ${data.aiInsights.model}`
                    : "AI key not set (fallback mode)"}
                </span>
              </div>
              <div className="ai-insights-grid">
                <div className="insight-metric">
                  <span>Staff confirmed matches</span>
                  <strong>{data.aiInsights.confirmedSuggestions}</strong>
                  <small>{data.aiInsights.rejectedSuggestions} rejected suggestions</small>
                </div>
                <div className="insight-metric">
                  <span>Verified usefulness rate</span>
                  <strong>
                    {data.aiInsights.helpfulRatePercent !== null
                      ? `${data.aiInsights.helpfulRatePercent}%`
                      : "No ratings yet"}
                  </strong>
                  <small>
                    {data.aiInsights.helpfulFeedbackCount}/{data.aiInsights.totalFeedbackCount} staff ratings marked helpful
                  </small>
                </div>
                <div className="insight-metric">
                  <span>Ambiguities resolved</span>
                  <strong>{data.aiInsights.ambiguityResolvedCount}</strong>
                  <small>After guest clarification re-evaluation</small>
                </div>
                <div className="insight-metric">
                  <span>Daily AI quota &amp; speed</span>
                  <strong>
                    {data.aiInsights.dailyUsage.used}/{data.aiInsights.dailyUsage.limit}
                  </strong>
                  <small>
                    {data.aiInsights.avgLatencyMs !== null
                      ? `Avg response ${data.aiInsights.avgLatencyMs} ms`
                      : "No AI runs recorded yet"}
                  </small>
                </div>
              </div>
            </section>
          )}

          <div className="dashboard-charts-grid">
            <section className="register-panel" aria-labelledby="cat-chart-heading">
              <div className="register-panel-header">
                <span className="section-icon"><BarChart3 aria-hidden="true" size={19} /></span>
                <h2 id="cat-chart-heading">Found items by category</h2>
              </div>
              <div className="chart-body">
                <CategoryBarChart data={data.categoryBreakdown} />
              </div>
            </section>

            <section className="register-panel" aria-labelledby="custody-chart-heading">
              <div className="register-panel-header">
                <span className="section-icon"><Archive aria-hidden="true" size={19} /></span>
                <h2 id="custody-chart-heading">Custody &amp; resolution status</h2>
              </div>
              <div className="chart-body">
                <CustodyStatusChart data={data.custodyBreakdown} />
              </div>
            </section>
          </div>

          <div className="dashboard-charts-grid">
            <section className="register-panel" aria-labelledby="trend-chart-heading">
              <div className="register-panel-header">
                <span className="section-icon"><Activity aria-hidden="true" size={19} /></span>
                <h2 id="trend-chart-heading">14-day activity trend</h2>
              </div>
              <div className="chart-body">
                <ActivityTrendChart data={data.dailyTrend} includeAi={data.canViewReportsAndAi} />
              </div>
            </section>

            <section className="register-panel" aria-labelledby="recent-activity-heading">
              <div className="register-panel-header">
                <span className="section-icon"><ClipboardList aria-hidden="true" size={19} /></span>
                <h2 id="recent-activity-heading">Recent activity</h2>
              </div>
              {data.recentActivity.length === 0 ? (
                <p className="register-notice">Recent items, reports, and AI runs will appear here.</p>
              ) : (
                <ul className="activity-feed">
                  {data.recentActivity.map((event) => (
                    <li key={event.id}>
                      <Link href={event.href} className="activity-row">
                        <div>
                          <strong>{event.title}</strong>
                          <p>{event.subtitle}</p>
                        </div>
                        <time dateTime={event.timestamp}>{hotelDate(new Date(event.timestamp))}</time>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
