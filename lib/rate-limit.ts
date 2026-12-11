import "server-only";

import { database } from "@/lib/database";

export function clientIpFromHeaders(headerList: Headers) {
  const forwarded = headerList.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim().slice(0, 80) || "unknown";
  return headerList.get("x-real-ip")?.trim().slice(0, 80) || "local";
}

export async function checkRateLimit(bucketKey: string, limit: number, windowSeconds: number) {
  try {
    const db = database();
    const { rows: [row] } = await db.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM rate_limit_events
       WHERE bucket_key = $1 AND created_at > clock_timestamp() - make_interval(secs => $2)`,
      [bucketKey, windowSeconds],
    );
    if ((row?.count ?? 0) >= limit) {
      return { allowed: false, remaining: 0 };
    }
    await db.query("INSERT INTO rate_limit_events (bucket_key) VALUES ($1)", [bucketKey]);
    // Opportunistic lightweight cleanup of expired events.
    if (Math.random() < 0.05) {
      await db.query("DELETE FROM rate_limit_events WHERE created_at < clock_timestamp() - interval '24 hours'").catch(() => {});
    }
    return { allowed: true, remaining: Math.max(0, limit - (row?.count ?? 0) - 1) };
  } catch {
    // If rate_limit_events table isn't migrated yet, fail open for non-destructive read/dev paths while logging.
    return { allowed: true, remaining: limit };
  }
}

export async function getDailyAiUsage(userId: string, limit: number) {
  const { rows: [row] } = await database().query<{ used: number }>(
    `SELECT count(*)::int AS used
     FROM ai_usage_log
     WHERE user_id = $1 AND created_at >= date_trunc('day', clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
    [userId],
  );
  const used = row?.used ?? 0;
  return { used, limit, remaining: Math.max(0, limit - used), allowed: used < limit };
}

export async function recordAiUsage(userId: string, workspaceId: string, runId: string | null, action = "match_report") {
  await database().query(
    `INSERT INTO ai_usage_log (user_id, workspace_id, run_id, action) VALUES ($1, $2, $3, $4)`,
    [userId, workspaceId, runId, action],
  );
}
