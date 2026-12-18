import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import pg from "pg";

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });

const PORT = 3279;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function extractCookies(response) {
  const list = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  return list.map((c) => c.split(";")[0]).join("; ");
}

async function waitForServer(url, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Timed out waiting for Next.js server to start.");
}

async function runTests() {
  console.log(`Starting production server on ${BASE_URL} for integration & security tests...`);
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(PORT)], {
    env: {
      ...process.env,
      BETTER_AUTH_URL: BASE_URL,
      CLAIM_BASE_URL: BASE_URL,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const testRunTag = randomUUID().slice(0, 8);
  const emailA = `eval.a.${testRunTag}@example.com`;
  const emailB = `eval.b.${testRunTag}@example.com`;
  const password = "TestPassword123";
  const syntheticRateIp = `198.51.100.${Math.floor(Math.random() * 200) + 10}`;
  let userIdA = null;
  let userIdB = null;
  const results = [];
  let providerConfigured;

  async function record(id, name, fn) {
    try {
      await fn();
      results.push({ id, name, status: "PASS" });
      console.log(`  ✔ ${id} ${name}`);
    } catch (error) {
      results.push({ id, name, status: "FAIL", error: error.message });
      console.error(`  ✘ ${id} ${name}: ${error.message}`);
      throw error;
    }
  }

  try {
    await waitForServer(BASE_URL);

    await record("TC-01", "Public landing, report, status, and privacy pages load (200)", async () => {
      for (const path of ["/", "/report", "/report/status", "/privacy", "/login", "/register"]) {
        const res = await fetch(`${BASE_URL}${path}`);
        assert.equal(res.status, 200, `Expected 200 for ${path}, got ${res.status}`);
      }
      const health = await (await fetch(`${BASE_URL}/api/health`)).json();
      assert.equal(health.ok, true);
      providerConfigured = health.ai.configured;
      assert.equal(typeof providerConfigured, "boolean");
    });

    await record("TC-02", "Unauthenticated access to protected pages redirects & protected APIs return 401", async () => {
      for (const page of ["/dashboard", "/items", "/reports", "/ai-history", "/stays", "/manager", "/profile"]) {
        const res = await fetch(`${BASE_URL}${page}`, { redirect: "manual" });
        assert.equal(res.status, 307, `Expected redirect for ${page}`);
        assert.match(res.headers.get("location") ?? "", /\/login/);
      }
      for (const api of ["/api/dashboard", "/api/items", "/api/reports", "/api/ai/history", "/api/profile"]) {
        const res = await fetch(`${BASE_URL}${api}`);
        assert.equal(res.status, 401, `Expected 401 for ${api}`);
      }
    });

    let cookieA = "";
    let cookieB = "";

    await record("TC-03", "Registration validates inputs, creates isolated User A, and rejects duplicate email (409)", async () => {
      const badRes = await fetch(`${BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "A", email: "not-an-email", password: "short" }),
      });
      assert.equal(badRes.status, 400);

      const okRes = await fetch(`${BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Evaluator Alpha", email: emailA, password }),
      });
      assert.equal(okRes.status, 201);
      const okData = await okRes.json();
      userIdA = okData.user.id;
      assert.equal(okData.user.role, "sandbox");
      cookieA = extractCookies(okRes);
      assert.ok(cookieA.length > 10, "Expected session cookie on register");

      const dupRes = await fetch(`${BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Evaluator Alpha", email: emailA, password }),
      });
      assert.equal(dupRes.status, 409);

      const okB = await fetch(`${BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Evaluator Beta", email: emailB, password }),
      });
      assert.equal(okB.status, 201);
      userIdB = (await okB.json()).user.id;
      cookieB = extractCookies(okB);
    });

    await record("TC-04", "Dashboard loads real seeded data for newly registered User A", async () => {
      const res = await fetch(`${BASE_URL}/api/dashboard`, { headers: { Cookie: cookieA } });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.ok(data.summary.totalFoundItems >= 7, "Expected seeded demo found items");
      assert.ok(data.summary.activeLostReports >= 4, "Expected seeded demo reports");
      assert.equal(data.canViewManagerQueues, false, "Sandbox account must not have manager privileges");
    });

    let createdItemId = "";
    await record("TC-05", "Found items full CRUD (create, read, update, delete) works for User A", async () => {
      const createRes = await fetch(`${BASE_URL}/api/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieA },
        body: JSON.stringify({
          category: "Electronics",
          description: "Green power bank with braided cable",
          foundAt: "2026-12-10T14:30",
          location: "lobby",
          shelf: "Cupboard D, Shelf 1",
          brand: "Anker",
          color: "Green",
        }),
      });
      assert.equal(createRes.status, 201);
      createdItemId = (await createRes.json()).id;
      assert.match(createdItemId, /^LF-\d{4,}$/);

      const getRes = await fetch(`${BASE_URL}/api/items/${createdItemId}`, { headers: { Cookie: cookieA } });
      assert.equal(getRes.status, 200);

      const patchRes = await fetch(`${BASE_URL}/api/items/${createdItemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookieA },
        body: JSON.stringify({
          category: "Electronics",
          description: "Green Anker power bank with braided USB-C cable",
          shelf: "Cupboard D, Shelf 2",
          brand: "Anker",
          color: "Green",
        }),
      });
      assert.equal(patchRes.status, 200);
      const patched = await patchRes.json();
      assert.equal(patched.item.shelf, "Cupboard D, Shelf 2");
    });

    let reportAId = "";
    let aiRunAId = "";
    await record("TC-06", "AI match pipeline runs on User A's report, persists to AI history, and saves feedback", async () => {
      const listRes = await fetch(`${BASE_URL}/api/reports`, { headers: { Cookie: cookieA } });
      assert.equal(listRes.status, 200);
      const listData = await listRes.json();
      const phoneReport = listData.reports.find((r) => r.category === "Phone");
      assert.ok(phoneReport, "Expected seeded phone report");
      reportAId = phoneReport.id;

      const matchRes = await fetch(`${BASE_URL}/api/ai/match`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieA },
        body: JSON.stringify({ reportId: reportAId }),
      });
      assert.equal(matchRes.status, 201);
      const matchData = await matchRes.json();
      assert.ok(matchData.run?.id);
      if (process.env.AI_API_KEY) {
        assert.equal(matchData.run.mode, "ai", "Configured test provider must return structured results");
        assert.equal(matchData.run.retrievalMode, "embeddings+lexical", "Expected hybrid retrieval with configured embeddings");
        assert.equal(matchData.run.isAmbiguous, true, "Ambiguous black phone report must flag ambiguity");
      }
      aiRunAId = matchData.run.id;

      const histRes = await fetch(`${BASE_URL}/api/ai/history`, { headers: { Cookie: cookieA } });
      assert.equal(histRes.status, 200);
      const histData = await histRes.json();
      assert.ok(histData.runs.some((r) => r.id === aiRunAId), "Run must persist in AI history");

      const selected = await fetch(`${BASE_URL}/api/ai/history?run=${aiRunAId}`, { headers: { Cookie: cookieA } });
      assert.deepEqual((await selected.json()).runs.map((r) => r.id), [aiRunAId]);
      const malformed = await fetch(`${BASE_URL}/api/ai/history?run=invalid`, { headers: { Cookie: cookieA } });
      assert.equal(malformed.status, 400);

      if (matchData.run.candidates.length > 0) {
        const candId = matchData.run.candidates[0].id;
        const fbRes = await fetch(`${BASE_URL}/api/ai/history/${aiRunAId}/feedback`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: cookieA },
          body: JSON.stringify({ candidateId: candId, useful: true, note: "Accurate ranking" }),
        });
        assert.equal(fbRes.status, 200);
        const unlinked = await fetch(`${BASE_URL}/api/ai/history/${aiRunAId}/feedback`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: cookieA },
          body: JSON.stringify({ candidateId: candId, decision: "confirmed" }),
        });
        assert.equal(unlinked.status, 400, "Use the report link action to confirm a candidate");
      }
    });

    await record("TC-07", "Strict tenant isolation & RBAC: User B cannot read/edit/delete User A's records or open /manager", async () => {
      assert.equal((await fetch(`${BASE_URL}/api/items/${createdItemId}`, { headers: { Cookie: cookieB } })).status, 404);
      assert.equal(
        (
          await fetch(`${BASE_URL}/api/items/${createdItemId}`, {
            method: "DELETE",
            headers: { Cookie: cookieB },
          })
        ).status,
        404,
      );
      assert.equal((await fetch(`${BASE_URL}/api/items/${createdItemId}/label`, { headers: { Cookie: cookieB } })).status, 404);
      assert.equal((await fetch(`${BASE_URL}/api/reports/${reportAId}`, { headers: { Cookie: cookieB } })).status, 404);
      assert.equal((await fetch(`${BASE_URL}/api/ai/history/${aiRunAId}`, { headers: { Cookie: cookieB } })).status, 404);
      assert.equal(
        (
          await fetch(`${BASE_URL}/api/ai/match`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Cookie: cookieB },
            body: JSON.stringify({ reportId: reportAId }),
          })
        ).status,
        404,
      );
      const hidden = await fetch(`${BASE_URL}/api/ai/history?run=${aiRunAId}`, { headers: { Cookie: cookieB } });
      assert.equal(hidden.status, 200);
      assert.deepEqual((await hidden.json()).runs, []);
      // Seed the local hotel fixtures before this suite so LF-0001 belongs to hotel-main.
      assert.equal((await fetch(`${BASE_URL}/api/items/LF-0001`, { headers: { Cookie: cookieA } })).status, 404);
      // Manager route must return 403 for sandbox user
      assert.equal((await fetch(`${BASE_URL}/manager`, { headers: { Cookie: cookieA } })).status, 403);
    });

    await record("TC-08", "Privacy-safe clarification guard blocks leaks, allows neutral question, and re-evaluates on guest reply", async () => {
      const leakyRes = await fetch(`${BASE_URL}/api/reports/${reportAId}/clarify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieA },
        body: JSON.stringify({ question: "Does your Apple iPhone 15 have a silver star sticker?" }),
      });
      assert.equal(leakyRes.status, 400, "Leaky clarifying question must be blocked");

      const safeRes = await fetch(`${BASE_URL}/api/reports/${reportAId}/clarify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieA },
        body: JSON.stringify({ question: "Can you describe any distinctive mark or feature of the phone case?" }),
      });
      assert.equal(safeRes.status, 201);
      const safeData = await safeRes.json();
      const token = safeData.guestStatusPath.split("#")[1];
      assert.ok(token.length >= 32);

      // Guest checks public report status: must NEVER leak found item details!
      const guestCheck = await fetch(`${BASE_URL}/api/public/report-status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check", token }),
      });
      assert.equal(guestCheck.status, 200);
      const guestStatusText = await guestCheck.text();
      assert.ok(!/iPhone|Samsung|star sticker|Locker|LF-/i.test(guestStatusText), "Public guest response leaked hotel details!");
      const guestStatus = JSON.parse(guestStatusText);
      assert.equal(guestStatus.state, "valid");
      assert.ok(guestStatus.openClarification?.id);

      // Guest reply containing PIN must be rejected
      const badReply = await fetch(`${BASE_URL}/api/public/report-status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reply",
          token,
          clarificationId: guestStatus.openClarification.id,
          answer: "My unlock PIN is 9042",
        }),
      });
      assert.equal(badReply.status, 400);

      // Valid guest reply triggers server-side re-evaluation preserving prior run
      const okReply = await fetch(`${BASE_URL}/api/public/report-status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reply",
          token,
          clarificationId: guestStatus.openClarification.id,
          answer: "Matte black silicone case with a small silver star sticker near the camera.",
        }),
      });
      assert.equal(okReply.status, 200);

      const histAfter = await (await fetch(`${BASE_URL}/api/ai/history?reportId=${reportAId}`, { headers: { Cookie: cookieA } })).json();
      const original = await fetch(`${BASE_URL}/api/ai/history?run=${aiRunAId}`, { headers: { Cookie: cookieA } });
      assert.deepEqual((await original.json()).runs.map((r) => r.id), [aiRunAId]);
      assert.ok(histAfter.runs.length >= 2, "Re-evaluation must preserve previous analysis run");
      if (process.env.AI_API_KEY) {
        const latest = histAfter.runs[0];
        assert.equal(latest.mode, "ai", "Expected structured re-evaluation");
        assert.equal(latest.ambiguityResolved, true, "Distinguishing case reply must resolve ambiguity");
        assert.equal(latest.analysisStatus, "match_suggested");
      }
    });

    const quotaCase = providerConfigured ? "Daily AI quota (429)" : "Keyless fallback does not consume AI quota";
    await record("TC-10", `${quotaCase} and sliding-window login rate limit (429)`, async () => {
      // 1. Test per-user daily AI quota on isolated User B by lowering User B's daily limit to 1.
      const dbClient = new pg.Client({ connectionString: process.env.DATABASE_URL, enableChannelBinding: true });
      await dbClient.connect();
      try {
        await dbClient.query("UPDATE staff_users SET ai_daily_limit = 1 WHERE id = $1", [userIdB]);
      } finally {
        await dbClient.end();
      }

      const bReports = await (await fetch(`${BASE_URL}/api/reports`, { headers: { Cookie: cookieB } })).json();
      const bReportId = bReports.reports[0]?.id;
      assert.ok(bReportId, "Expected seeded report for User B");

      const firstRun = await fetch(`${BASE_URL}/api/ai/match`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieB },
        body: JSON.stringify({ reportId: bReportId }),
      });
      assert.equal(firstRun.status, 201, "First AI call within quota must succeed");

      const quotaBlocked = await fetch(`${BASE_URL}/api/ai/match`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieB },
        body: JSON.stringify({ reportId: bReportId, forceRefresh: true }),
      });
      const quotaPayload = await quotaBlocked.json();
      if (providerConfigured) {
        assert.equal(quotaBlocked.status, 429, "AI call beyond daily user quota must return 429");
        assert.equal(quotaPayload.usage?.remaining, 0);
      } else {
        assert.equal((await firstRun.json()).run.mode, "manual_fallback");
        assert.equal(quotaBlocked.status, 201);
        assert.equal(quotaPayload.run.mode, "manual_fallback");
        assert.equal(quotaPayload.run.analysisStatus, "fallback_only");
      }

      // 2. Test sliding-window login rate limiting (20 attempts allowed, 21st blocked with 429) on a synthetic test IP.
      let blockedStatus = 0;
      for (let i = 0; i < 21; i += 1) {
        const res = await fetch(`${BASE_URL}/api/auth/sign-in/email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            origin: BASE_URL,
            "x-forwarded-for": syntheticRateIp,
          },
          body: JSON.stringify({ email: `nonexistent.${testRunTag}@example.com`, password: "WrongPassword1" }),
        });
        if (i === 20) blockedStatus = res.status;
      }
      assert.equal(blockedStatus, 429, "21st login attempt from same IP within window must be rate limited (429)");
    });

    await record("TC-09", "Profile update, item delete, logout, and re-login persistence work", async () => {
      const delRes = await fetch(`${BASE_URL}/api/items/${createdItemId}`, {
        method: "DELETE",
        headers: { Cookie: cookieA },
      });
      assert.equal(delRes.status, 200);

      const profPatch = await fetch(`${BASE_URL}/api/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookieA },
        body: JSON.stringify({ name: "Evaluator Alpha Updated", preferredLanguage: "ur-Latn" }),
      });
      assert.equal(profPatch.status, 200);

      const signOutRes = await fetch(`${BASE_URL}/api/auth/sign-out`, {
        method: "POST",
        headers: { Cookie: cookieA },
      });
      assert.equal(signOutRes.status, 200);

      const badLogin = await fetch(`${BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: BASE_URL },
        body: JSON.stringify({ email: emailA, password: "WrongPassword99" }),
      });
      assert.equal(badLogin.status, 401);

      const relogin = await fetch(`${BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: BASE_URL },
        body: JSON.stringify({ email: emailA, password, rememberMe: true }),
      });
      assert.equal(relogin.status, 204);
      const freshCookie = extractCookies(relogin);
      const profGet = await (await fetch(`${BASE_URL}/api/profile`, { headers: { Cookie: freshCookie } })).json();
      assert.equal(profGet.profile.name, "Evaluator Alpha Updated");
      assert.equal(profGet.profile.preferredLanguage, "ur-Latn");
    });

    console.log(`\nAll ${results.length}/${results.length} integration & security tests passed!`);
  } finally {
    server.kill();
    // Clean up temporary test users and their isolated sandbox workspaces.
    if (process.env.DATABASE_URL && (userIdA || userIdB)) {
      const client = new pg.Client({ connectionString: process.env.DATABASE_URL, enableChannelBinding: true });
      await client.connect().catch(() => {});
      try {
        for (const uid of [userIdA, userIdB].filter(Boolean)) {
          const ws = `user:${uid}`;
          await client.query("DELETE FROM lost_reports WHERE workspace_id = $1", [ws]);
          await client.query("DELETE FROM found_items WHERE workspace_id = $1", [ws]);
          await client.query("DELETE FROM guest_stays WHERE workspace_id = $1", [ws]);
          await client.query("DELETE FROM staff_users WHERE id = $1", [uid]);
        }
        await client.query("DELETE FROM rate_limit_events WHERE bucket_key = $1", [`login:${syntheticRateIp}`]);
      } finally {
        await client.end().catch(() => {});
      }
    }
  }
}

await runTests();
