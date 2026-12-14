# Élaris Hotels & Left-Behind Box

**AI-powered luxury hotel platform and grounded lost-and-found management system** — uniting an international luxury hotel experience (*Every Stay, Extraordinary.*), deterministic PostgreSQL suite reservations, a Level 3 Gemini AI Reservation Concierge, and the original **Left-Behind Box** AI lost-and-found guest-care system.

- **Repository:** https://github.com/husnain0x/left-behind-box
- **Live Production URL:** https://left-behind-box.vercel.app

---

## Screenshots

| Élaris Hotels Homepage (Live Production) | Exclusive Offers & Guided Concierge |
|---|---|
| ![Élaris Homepage](docs/screenshots/extreme/live-prod-extreme-desktop-1440.png) | ![Exclusive Offers](docs/screenshots/extreme/live-prod-extreme-offers.png) |

| Digital Reservation Pass & Guest Portal | Front Desk Reservations & Stay Bridge |
|---|---|
| ![Guest Dashboard Pass](docs/screenshots/extreme/guest-dashboard-pass.png) | ![Staff Reservations](docs/screenshots/elaris/staff-reservations.png) |

| Left-Behind Box Dashboard | Lost-Item AI Matching |
|---|---|
| ![Operations Dashboard](docs/screenshots/dashboard-desktop.png) | ![Reports and AI Matching](docs/screenshots/reports-ai-desktop.png) |

---

## Dual Level 3 AI Engines (Google Gemini `gemini-3.5-flash-lite` + `gemini-embedding-001`)

1. **Primary Academic Problem — Left-Behind Box Lost-Item Matching (`lib/ai/*`):**
   - Grounded 7-stage semantic matching between guest lost-item descriptions and housekeeping records (`19/19 (100%)` Top-1 accuracy vs. `7/19 (37%)` keyword baseline, `0/30` privacy leaks, `29/30` batch pass rate).
2. **Integrated Hospitality Expansion — Élaris AI Reservation Concierge (`lib/reservations/*`):**
   - Extracts natural-language stay preferences in English, Urdu, and Roman Urdu, enforces authoritative PostgreSQL anti-double-booking availability (`btree_gist`), ranks only verified available rooms with 768-dim semantic preference embeddings, and requires explicit guest confirmation (`34/35 (97%)` pass rate, `13/13 (100%)` preference match vs. `2/13 (15%)` naive baseline, `0` hallucinated rooms, `0` invalid availability).
   - Front Desk check-in/checkout (`/reservations`) automatically creates verified `guest_stays` records that feed directly into Left-Behind Box evidence.

Detailed technical documentation:
- [docs/ELARIS_PROJECT_EXTREME.md](docs/ELARIS_PROJECT_EXTREME.md)
- [docs/ELARIS_HOTELS_ARCHITECTURE_AND_EVALUATION.md](docs/ELARIS_HOTELS_ARCHITECTURE_AND_EVALUATION.md)
- [docs/SYSTEM_DESIGN_AND_ARCHITECTURE.md](docs/SYSTEM_DESIGN_AND_ARCHITECTURE.md)
- [docs/AI_PIPELINE_AND_EVALUATION.md](docs/AI_PIPELINE_AND_EVALUATION.md)
- [docs/TEST_RESULTS_AND_SECURITY.md](docs/TEST_RESULTS_AND_SECURITY.md)
- [docs/VIVA_AND_SUBMISSION_GUIDE.md](docs/VIVA_AND_SUBMISSION_GUIDE.md)

---

## Problem & Target Users

Hotels recover forgotten belongings daily across rooms and shared areas. Housekeeping logs items quickly during room turnovers, while guests report lost property later using different phrasing (e.g., *"a phone plug with blue tape near reception"* vs. *"white USB-C charger with a blue strip, Lobby"*), spelling typos, or Urdu / Roman Urdu. Exact keyword search misses real matches, and exposing found-item lists publicly risks theft and privacy leaks.

**Target users:**
- **Front-desk staff** — review guest lost reports, run explainable AI matching, ask privacy-safe clarifying questions, send expiring claim links, and record pickups/shipments.
- **Housekeeping staff** — log recovered items from mobile or desktop with private photos, storage shelves, room stays, and release flags.
- **Hotel managers** — approve sensitive releases (passports, bank cards), resolve multi-claimant disputes, and manage custody hold deadlines and donations.
- **Hotel guests** — report missing items publicly (`/report`), answer optional neutral clarification questions (`/report/status#<token>`), and complete private claims (`/claim#<token>`).

---

## Key Features

- **Public Landing Page (`/`) & Privacy Policy (`/privacy`)** — explains the product, workflows, and AI privacy guarantees in under 10 seconds.
- **Secure Authentication & Isolated Evaluator Workspaces (`/register`, `/login`, `/profile`)** — Better Auth with scrypt-hashed passwords, persistent sessions, rate limiting, and language preferences. Public self-registration creates a private isolated `sandbox` workspace (`workspace_id = 'user:<id>'`) pre-seeded with fictional hotel fixtures so evaluators can test every feature without accessing live hotel staff records or another user’s data.
- **Level 3 Engineered AI Semantic Matching (`/reports`, `/api/ai/match`)** — mandatory 7-stage server-side pipeline:
  1. **Input** (guest report + prior clarification Q&A)
  2. **Validate** (session, role, workspace ownership, Zod validation, per-user daily quota, SHA-256 cache, prompt-injection detection)
  3. **Prepare / RAG** (retrieve eligible in-custody found items from PostgreSQL, cached semantic embeddings + English/Urdu/Roman-Urdu synonym & trigram retrieval, strip private fields)
  4. **AI Model** (centralized `lib/ai/provider.ts`, versioned prompt `v2.0` in `lib/ai/prompts.ts`, JSON mode, timeouts, bounded retry, schema-repair retry)
  5. **Verify** (Zod output validation, hallucinated ID filtering, deterministic privacy-leakage guardrail on clarifying questions, ambiguity detection, no-match floor, high-value/sensitive/unlock policies)
  6. **Store** (`ai_match_runs`, `ai_match_candidates`, `ai_usage_log`)
  7. **Present** (structured candidate cards with estimated similarity scores, matching/conflicting/missing attribute chips, editable clarifying question, staff Confirm/Reject/Helpful feedback, and clearly labeled Non-AI fallback when provider is unavailable)
- **Privacy-Safe Clarification & Re-Evaluation (`/report/status`, `/api/reports/[id]/clarify`)** — detects ambiguity (e.g., two black phones), generates a neutral question without disclosing hidden hotel details, and automatically re-runs AI matching on guest reply while preserving prior analysis history.
- **Persistent Searchable AI History (`/ai-history`)** — filterable, paginated archive of all AI runs, prompt/model versions, ambiguity resolution status, and staff feedback.
- **Operations & AI Analytics Dashboard (`/dashboard`)** — real PostgreSQL-derived KPIs, category distribution chart, custody breakdown chart, 14-day activity trend chart, AI usefulness metrics, and recent activity feed.
- **Complete Hotel Lost & Found Workflows (`/items`, `/log`, `/stays`, `/manager`, `/claim`)** — full CRUD (search, filter, pagination, edit, controlled archive/delete), private Vercel Blob photos, printable QR labels, Resend email allowlist guard, multi-claimant disputes, sensitive approvals, and hold/donation management.

---

## Tech Stack & Architecture

- **Frontend & Backend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, Radix UI (`shadcn/ui` primitives), Lucide icons
- **Database:** Neon PostgreSQL (`pg` serverless-cached connection pool, migrations `003a`–`010`)
- **Authentication:** Better Auth (scrypt password hashing, DB-backed sessions, RBAC + workspace isolation)
- **Validation:** Zod v4 (`lib/validators.ts`)
- **AI Provider Layer:** Centralized in `lib/ai/provider.ts` (supports Google Gemini, Groq, OpenAI, and Anthropic via environment variables)
- **Storage & Email:** Vercel Blob (Private access) & Resend (allowlisted demo guard)
- **Hosting:** Vercel

Detailed design diagrams, database schema, API reference, security report, and viva notes live in:
- [docs/SYSTEM_DESIGN_AND_ARCHITECTURE.md](docs/SYSTEM_DESIGN_AND_ARCHITECTURE.md)
- [docs/AI_PIPELINE_AND_EVALUATION.md](docs/AI_PIPELINE_AND_EVALUATION.md)
- [docs/TEST_RESULTS_AND_SECURITY.md](docs/TEST_RESULTS_AND_SECURITY.md)
- [docs/VIVA_AND_SUBMISSION_GUIDE.md](docs/VIVA_AND_SUBMISSION_GUIDE.md)

---

## AI Evaluation Summary (`scripts/ai-eval.mjs`)

Evaluated on **30 labeled synthetic development test cases** (`scripts/ai-eval-dataset.mjs` — explicitly synthetic, not fabricated user studies) using live **Google Gemini (`gemini-3.5-flash-lite` + `gemini-embedding-001` 768-dim embeddings, Prompt `v2.0`)** covering synonyms, misspellings, ambiguity, clarification re-evaluation, conflicting items, no-match cases, prompt injections, privacy extraction, and Urdu/Roman Urdu inputs (full evidence in [docs/ai-evaluation-results.json](docs/ai-evaluation-results.json)):

- **Exact-Keyword Baseline Top-1 Accuracy:** `7/19 (37%)`
- **Live Gemini Level 3 AI Top-1 Accuracy:** `19/19 (100%)` (**+63 percentage points** over baseline)
- **Live Gemini Top-3 Retrieval Accuracy:** `19/19 (100%)`
- **No-Match & Conflict Detection:** `4/4 (100%)`
- **Ambiguity Detection (English + Urdu Script):** `3/3 (100%)`
- **Clarification Re-Evaluation Ambiguity Resolved:** `2/2 (100%)`
- **Urdu & Roman Urdu Cases Passed:** `5/5 (100%)`
- **Prompt Injection Detection Guard:** `3/3 (100%)`
- **Privacy Leakage Failures:** `0/30 (0%)`
- **Overall Batch Pass Rate:** `29/30 (97%)` (`1` transient upstream 503 on `EV-25` cleanly fell back to labeled `manual_fallback`; isolated live retry passed with `mode: "ai"`)
- **Average End-to-End Latency:** `2,088 ms` (`0` silent fallbacks)

---

## Local Setup Instructions

Requires Node.js `>= 20.9.0` and a Neon PostgreSQL connection string.

1. Copy `.env.example` to `.env.local` and fill in your environment variables (never commit `.env.local`):
   - `DATABASE_URL`
   - `BETTER_AUTH_SECRET` (32+ random characters)
   - `BETTER_AUTH_URL` (`http://127.0.0.1:3000` locally; final HTTPS origin in production)
   - `AI_PROVIDER` (`gemini`, `groq`, `openai`, or `anthropic`), `AI_API_KEY`, `AI_MODEL`, `AI_EMBEDDING_MODEL`
   - Optional for photos/emails: `BLOB_READ_WRITE_TOKEN`, `RESEND_API_KEY`, `CLAIM_FROM_EMAIL`, `CLAIM_BASE_URL`, `CLAIM_TEST_RECIPIENT`
2. Install dependencies and run migrations:
   ```bash
   npm ci
   npm run db:setup
   npm run staff:setup   # interactive setup for hotel-main demo staff accounts
   npm run demo:seed     # optional fictional hotel demo items & lost reports
   ```
3. Start development server:
   ```bash
   npm run dev
   ```
4. Run verification suites:
   ```bash
   npm run lint
   npx tsc --noEmit
   npm run test:all
   npm run eval:ai
   npm run build
   npm run test:integration
   ```

---

## Evaluator Access Instructions

1. Open the live Vercel URL and click **Create account** (`/register`) to register a brand-new account.
2. Registration automatically provisions a **private isolated evaluator workspace** pre-seeded with realistic fictional hotel records (including the USB-C charger with blue strip in Lobby, two similar black phones for ambiguity testing, a conflicting watch, a high-value watch, and a sensitive passport).
3. Test the full lifecycle directly in your workspace: **Dashboard** → **Found Items** (search, log, edit, QR label, archive/delete) → **Reports & AI** (run AI match, inspect explanations, test ambiguity clarification & re-evaluation, submit feedback) → **AI History** → **Profile & Settings** → **Sign out & Sign back in**.
4. To verify tenant isolation (`TC-11`), create a second account and attempt to open an item/report/AI-run ID from the first account—the server returns `404 Not Found`.

*(Privileged hotel staff passwords for `housekeeping@example.com`, `frontdesk@example.com`, and `manager@example.com` are never stored in this public repository.)*

---

## Credits & AI-Tool Declaration

- Built with Next.js, React, Tailwind CSS, Radix UI, Lucide Icons, Better Auth, Zod, PostgreSQL (`pg`), Sharp, QRCode, Vercel Blob, and Resend.
- **AI Coding Tool Usage (Section 19):** Antigravity (Google DeepMind) assisted with codebase auditing, Level 3 AI pipeline engineering, UI components, automated testing, and technical documentation. All synthetic evaluation fixtures are clearly distinguished from real user research.
