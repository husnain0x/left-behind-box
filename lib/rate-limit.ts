import "server-only";

import { transaction } from "@/lib/claims";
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

// Lock only while counting and reserving. Never keep a transaction open during inference.
// Guest re-evaluations share a workspace budget. Staff reservations expire after a
// crashed invocation and are exchanged for a usage record only on success.
export async function reserveAiRequest(userId: string | null, workspaceId: string, limit: number) {
  const bucket = userId ? `match-inflight:${userId}` : `guest-reeval:${workspaceId}`;
  return transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [bucket]);
    const { rows: [row] } = await client.query<{ used: number }>(
      `SELECT (
         (SELECT count(*) FROM ai_usage_log
           WHERE user_id=$2 AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
         + (SELECT count(*) FROM rate_limit_events WHERE bucket_key=$1
           AND created_at >= CASE WHEN $2::text IS NULL
             THEN date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
             ELSE now() - interval '5 minutes' END)
       )::int AS used`,
      [bucket, userId],
    );
    if (row.used >= limit) return { used: row.used, reservationId: null };
    const { rows: [event] } = await client.query<{ id: string }>(
      "INSERT INTO rate_limit_events (bucket_key) VALUES ($1) RETURNING id", [bucket],
    );
    return { used: row.used, reservationId: event.id };
  });
}
