# Left-Behind Box — Functional, API & Security Test Report

## 1. Automated Verification Summary

| Suite / Command | Scope | Status |
|---|---|---|
| `npx tsc --noEmit` | Full strict TypeScript type checking across App Router, API routes, AI pipeline, and UI | Pass (0 errors) |
| `npm run lint` | ESLint 9 + `eslint-config-next` (Core Web Vitals + React 19 + TypeScript) | Pass (0 errors, 0 warnings) |
| `npm audit --omit=dev` | Production dependency vulnerability audit | Pass (0 vulnerabilities) |
| `npm run test:email` | Resend fail-closed allowlist guard (7 subtests) | Pass (7/7) |
| `npm run test:ai` | Prompt-injection guard, privacy-leakage validator (incl. Passport idempotency), deterministic rules, multilingual retrieval, Zod validators, and provider 429/500/timeout/malformed-JSON recovery (7 test suites) | Pass (7/7; 14/14 total with email suite) |
| `npm run eval:ai` | 30-case synthetic AI evaluation against live Gemini (`gemini-3.5-flash-lite` + `gemini-embedding-001`) | Executed (**29/30 pass, 19/19 Top-1, 0/30 privacy leaks**) |
| `npm run build` | Next.js 16.5.1 (Turbopack) optimized production build | Pass |
| `npm run test:integration` | End-to-end HTTP integration, real Gemini inference, quota, rate-limit & cross-tenant security suite against live Next.js server + Neon PostgreSQL (`TC-01` – `TC-10`) | Pass (10/10) |

## 2. Functional & API Security Test Cases (`scripts/integration-api.test.mjs`)

| ID | Test Case | Steps | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|
| TC-01 | Public pages & health | `GET /`, `/report`, `/report/status`, `/privacy`, `/login`, `/register`, `/api/health` | All return `200`; health reports DB connected | All returned `200`; `ok: true` | Pass |
| TC-02 | Unauthenticated access blocked | `GET /dashboard`, `/items`, `/reports`, `/ai-history`, `/stays`, `/manager`, `/profile` and protected `/api/*` | Pages return `307` -> `/login`; APIs return `401` | Exact `307` redirects and `401` responses | Pass |
| TC-03 | Account registration & duplicate check | `POST /api/auth/register` with invalid input, valid User A, duplicate email, valid User B | Invalid -> `400`; User A -> `201` + session cookie + `role: sandbox`; duplicate -> `409`; User B -> `201` | As expected (after fixing Better Auth `signInEmail` response cookie propagation) | Pass |
| TC-04 | Dashboard real DB metrics | `GET /api/dashboard` as User A | Returns seeded counts (`>=7` found items, `>=4` reports), `canViewManagerQueues: false` | As expected | Pass |
| TC-05 | Found items full CRUD | `POST`, `GET`, `PATCH` `/api/items` as User A | Creates `LF-xxxx`, reads detail, updates shelf & metadata | As expected | Pass |
| TC-06 | AI pipeline, history & feedback | `POST /api/ai/match`, `GET /api/ai/history`, `POST /api/ai/history/:id/feedback` | Persists real Gemini run (`mode: "ai"`, `retrievalMode: "embeddings+lexical"`, `isAmbiguous: true`), appears in history, saves staff feedback | As expected (verified live Gemini + embeddings) | Pass |
| TC-07 | Cross-tenant isolation & RBAC (`TC-11`) | User B requests User A’s item, delete, QR label, report, AI run, AI match; User A requests `hotel-main` `LF-0001` and `/manager` | All cross-workspace ID requests return `404`; `/manager` returns `403` | All returned `404` and `/manager` returned `403` | Pass |
| TC-08 | Privacy-safe clarification & re-evaluation | Leaky question blocked (`400`), neutral question saved (`201`), public guest status omits hotel details, PIN reply blocked (`400`), valid reply triggers real Gemini re-evaluation preserving prior run | Zero leakage on public status; PIN rejected; history retains >= 2 runs; latest run resolves ambiguity (`ambiguityResolved: true`, `mode: "ai"`) | As expected | Pass |
| TC-09 | Delete item, profile update, logout & re-login | `DELETE /api/items/:id`, `PATCH /api/profile`, `POST /api/auth/sign-out`, invalid login (`401`), valid re-login (`204`), `GET /api/profile` | Deleted item removed; wrong password rejected; updated name & language persist after logout/login | As expected | Pass |
| TC-10 | AI daily quota & login rate limiting | Lower isolated User B `ai_daily_limit = 1`, run 2nd forced AI match; fire 21 failed logins from synthetic test IP | 2nd AI call returns `429` (`remaining: 0`); 21st login returns `429` | Exact `429` responses on both quota and login limits | Pass |

## 3. Initial Failures Discovered & Fixed During Testing

1. **Neutral clarifying question false-positive leak (caught by `npm run eval:ai`):** The neutral `Accessories` fallback question contained `"pouch"` and `"exterior"`, which overlapped with structured words on `LF-0004` / `LF-0005`. Refined `NEUTRAL_CLARIFYING_QUESTIONS` and `STOP_WORDS` in `lib/ai/guards.ts` and added a regression test covering every category. Privacy leakage failures dropped from `4/30` to `0/30`.
2. **Route-level `loading.tsx` returning HTTP `200` before `redirect("/login")` (caught by `TC-02`):** Removed route-level `loading.tsx` files on protected pages so `requireStaff()` issues a clean HTTP `307` redirect before flushing any body bytes.
3. **Registration auto-sign-in cookie header (caught by `TC-03`):** Switched `POST /api/auth/register` from manual synthetic `Request` dispatch to `staffAuth().api.signInEmail({ ..., asResponse: true })`, cleanly setting the persistent Better Auth session cookie on registration.
4. **Google Gemini `gemini-2.5-flash` HTTP 404 for new API keys (caught by live model verification):** Direct API probing confirmed `models/gemini-2.5-flash` is no longer available to new users and recommended `gemini-3.5-flash-lite`. Verified `gemini-3.5-flash-lite` + `gemini-embedding-001` (`768` dims) live, updated defaults/config, and documented the change.
5. **Passport privacy-guard idempotency false positive (caught by live `EV-20`):** `verifyClarifyingQuestionPrivacy` flagged its own static passport verification message when re-checked. Fixed idempotency in `lib/ai/guards.ts` and added a regression test in `scripts/ai-pipeline.test.mjs`.

## 4. Live Production Browser, Gemini AI & Lighthouse Verification (`https://left-behind-box.vercel.app`)

| Check | Tool / Browser | Result |
|---|---|---|
| Live Production Gemini AI & API Suite (`LIVE-01` – `LIVE-07`) | Node `fetch` against live Vercel URL + production Neon DB + live Google Gemini API | **Pass (7/7)** — `/api/health` confirms `configured: true, provider: "gemini", model: "gemini-3.5-flash-lite"`; semantic paraphrase matched (`mode: "ai"`, `embeddings+lexical`, score `92`, `1376ms`); Roman Urdu wallet matched (`mode: "ai"`, score `95`); ambiguous black phones detected -> leaky question blocked (`400`) -> neutral question sent -> PIN reply blocked (`400`) -> valid guest reply resolved ambiguity (`ambiguityResolved: true`, score `95`, 2 runs preserved); staff feedback, cross-tenant `404`, and `/manager` `403` verified. |
| Interactive Desktop & 360px Mobile E2E (Chrome) | Headless Google Chrome (`1280×840` & `360×780`) | **Pass** — Landing, `/report`, `/privacy`, `/register` -> `/dashboard`, `/items`, `/log`, `/stays`, `/reports` live Gemini AI match (no fallback), `/ai-history` persistence, `/profile`, `/manager` `403`, 360px mobile (`0px` overflow), sign-out & re-login all verified with **0 page errors**, **0 unexpected 4xx/5xx**, and **0 `/favicon.ico` 404s** (resolved by `app/icon.svg`). |
| Interactive Desktop & 360px Mobile E2E (Edge) | Headless Microsoft Edge (`1280×840` & `360×780`) | **Pass** — Full end-to-end walkthrough across every tab, live Gemini matching, `/ai-history`, `/manager` `403`, 360px mobile (`0px` overflow), and sign-out/re-login with **0 console errors**, **0 page errors**, and **0 unexpected 4xx/5xx**. |
| Lighthouse Production Audit (`/`) | Google Lighthouse CLI against `https://left-behind-box.vercel.app` | **Performance: 99 / 100**, **Accessibility: 100 / 100**, **Best Practices: 96 / 100** (exceeds instructor's 80+ target) |

## 5. Security Checklist Verification

- [x] Secrets stored only in `.env.local` / Vercel Environment Variables; `.env.example` committed with placeholders only; `.gitignore` ignores `.env*` except `!.env.example`.
- [x] Passwords hashed via Better Auth scrypt (`staff_accounts`).
- [x] Every DB query uses parameterized SQL (`$1, $2, ...`) — zero string concatenation.
- [x] Every protected endpoint verifies authentication, role permissions, and `workspace_id`.
- [x] Serverless PostgreSQL rate limiting enforced on login, registration, public reports, and public status lookups; per-user daily AI quotas enforced via `ai_usage_log`.
- [x] Private item photos stored in Vercel Blob Private store and served via authenticated `no-store` proxy route (`/api/items/[id]/photo`).
- [x] Security HTTP headers configured globally in `next.config.ts`.
