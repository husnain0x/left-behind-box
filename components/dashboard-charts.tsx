import type { DashboardAnalytics } from "@/lib/dashboard-analytics";

export function CategoryBarChart({ data }: { data: DashboardAnalytics["categoryBreakdown"] }) {
  if (!data.length) {
    return <p className="register-notice">Log found items to see category distribution.</p>;
  }
  const max = Math.max(...data.map((d) => d.count), 1);

  return (
    <div className="chart-bars" role="list" aria-label="Found items by category">
      {data.map((entry) => {
        const pct = Math.max(6, Math.round((entry.count / max) * 100));
        return (
          <div className="chart-bar-row" role="listitem" key={entry.category}>
            <div className="chart-bar-label">
              <span>{entry.category}</span>
              <strong>{entry.count}</strong>
            </div>
            <div className="chart-bar-track" aria-hidden="true">
              <div className="chart-bar-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function CustodyStatusChart({ data }: { data: DashboardAnalytics["custodyBreakdown"] }) {
  const total = data.reduce((sum, item) => sum + item.count, 0);
  if (total === 0) {
    return <p className="register-notice">Custody breakdown will appear once items are logged.</p>;
  }

  return (
    <div className="chart-bars" role="list" aria-label="Item custody status breakdown">
      {data.map((entry) => {
        const pct = Math.round((entry.count / total) * 100);
        return (
          <div className="chart-bar-row" role="listitem" key={entry.label}>
            <div className="chart-bar-label">
              <span>{entry.label}</span>
              <strong>{entry.count} ({pct}%)</strong>
            </div>
            <div className="chart-bar-track" aria-hidden="true">
              <div className={`chart-bar-fill tone-${entry.tone}`} style={{ width: `${Math.max(entry.count ? 5 : 0, pct)}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ActivityTrendChart({
  data,
  includeAi,
}: {
  data: DashboardAnalytics["dailyTrend"];
  includeAi: boolean;
}) {
  const max = Math.max(
    1,
    ...data.map((d) => Math.max(d.foundLogged, d.reportsSubmitted, d.aiRuns)),
  );
  const totalEvents = data.reduce(
    (sum, d) => sum + d.foundLogged + d.reportsSubmitted + d.aiRuns,
    0,
  );

  if (totalEvents === 0) {
    return (
      <p className="register-notice">
        No activity recorded in the last 14 days yet. Log an item or run AI matching to populate trends.
      </p>
    );
  }

  const width = 560;
  const height = 160;
  const padX = 16;
  const padY = 16;
  const slotWidth = (width - padX * 2) / Math.max(1, data.length);

  return (
    <div className="trend-chart-wrap">
      <div className="trend-legend">
        <span><i className="legend-dot dot-found" />Found items logged</span>
        {includeAi && <span><i className="legend-dot dot-report" />Lost reports</span>}
        {includeAi && <span><i className="legend-dot dot-ai" />AI match runs</span>}
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="trend-svg"
        role="img"
        aria-label="14-day lost and found activity chart"
      >
        <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="#dedfd3" strokeWidth="1" />
        {data.map((day, idx) => {
          const x = padX + idx * slotWidth;
          const barW = includeAi ? Math.max(4, Math.floor((slotWidth - 8) / 3)) : Math.max(8, Math.floor(slotWidth - 10));
          const maxBarH = height - padY * 2 - 14;
          const hFound = Math.round((day.foundLogged / max) * maxBarH);
          const hRep = Math.round((day.reportsSubmitted / max) * maxBarH);
          const hAi = Math.round((day.aiRuns / max) * maxBarH);

          return (
            <g key={day.date}>
              <title>{`${day.date}: ${day.foundLogged} found, ${day.reportsSubmitted} reports, ${day.aiRuns} AI runs`}</title>
              {hFound > 0 && (
                <rect
                  x={x + 2}
                  y={height - padY - hFound}
                  width={barW}
                  height={hFound}
                  rx="2"
                  fill="#1a4435"
                />
              )}
              {includeAi && hRep > 0 && (
                <rect
                  x={x + 2 + barW + 1}
                  y={height - padY - hRep}
                  width={barW}
                  height={hRep}
                  rx="2"
                  fill="#b07b32"
                />
              )}
              {includeAi && hAi > 0 && (
                <rect
                  x={x + 2 + (barW + 1) * 2}
                  y={height - padY - hAi}
                  width={barW}
                  height={hAi}
                  rx="2"
                  fill="#3b7a62"
                />
              )}
              {(idx === 0 || idx === 6 || idx === data.length - 1) && (
                <text
                  x={x + slotWidth / 2}
                  y={height - 2}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#58685d"
                >
                  {day.date.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
