# Left-Behind Box · Élaris Hotels

**[Try Lost & Found Demo](https://left-behind-box.vercel.app/register)** · [Returning evaluator or staff sign-in](https://left-behind-box.vercel.app/login)

Left-Behind Box is the AI project. Élaris Hotels is the fictional setting. Create a separate evaluator workspace with fictional records, compare a guest report with found items, record a staff decision and inspect AI History. Room booking and guest accounts are separate. Manager access is restricted.

The links above point to the submitted site. For this revision, use **Try Lost & Found Demo** on the local or preview homepage (`/register`). In a new workspace, open **Reports & AI → Log a guest lost report**. Choose Electronics, enter a fictional contact, use “Reception” and try “Black over-ear Bluetooth headset in a hard zip case with a red ribbon tag.” Compare the wireless headphones in the lobby. A score estimates similarity only. Staff verify ownership separately. Without a provider key, the demo labels keyword results for manual review.

**[Revision guide and local QA](docs/REVISION_QA.md)** covers the tested branch, database upgrade, evidence limits and release checklist. Screenshots below show earlier builds.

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

## AI workflows

1. **Primary Academic Problem — Left-Behind Box Lost-Item Matching (`lib/ai/*`):**
   - The server compares a report with eligible items and explains the evidence, gaps and next step. Only staff can link an item for verification. A link never approves handover.
2. **Integrated Hospitality Expansion — Élaris AI Reservation Concierge (`lib/reservations/*`):**
   - The reservation assistant interprets stay preferences. PostgreSQL controls room availability and guests confirm bookings. The older 34/35 synthetic result predates the current res-v2.0 prompt.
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
- **Hotel managers** review high-value and sensitive releases, including phones, laptops, passports and bank cards. They resolve disputes and manage custody holds and donations.
- **Hotel guests** — report missing items publicly (`/report`), answer optional neutral clarification questions (`/report/status#<token>`), and complete private claims (`/claim#<token>`).

---

## Key Features

- **Homepage and evaluator entry** (`/`) keeps room booking separate from the Lost & Found demo. The privacy policy lives at `/privacy`.
- **Secure Authentication & Isolated Evaluator Workspaces (`/register`, `/login`, `/profile`)** — Better Auth with scrypt-hashed passwords, persistent sessions, rate limiting, and language preferences. Public self-registration creates a private isolated `sandbox` workspace (`workspace_id = 'user:<id>'`) pre-seeded with fictional hotel fixtures so evaluators can test the matching workflow without accessing live hotel staff records or another user’s data.
- **Level 3 Engineered AI Semantic Matching (`/reports`, `/api/ai/match`)** — mandatory 7-stage server-side pipeline:
  1. **Input** (guest report + prior clarification Q&A)
  2. **Validate** (session, role, workspace ownership, Zod validation, per-user daily quota, SHA-256 cache, prompt-injection detection)
  3. **Prepare / RAG** (retrieve eligible in-custody found items from PostgreSQL, cached semantic embeddings + English/Urdu/Roman-Urdu synonym & trigram retrieval, strip private fields)
  4. **AI model** (`lib/ai/provider.ts`, prompt v2.1, JSON output, timeout and bounded retry)
  5. **Verify** (Zod output validation, hallucinated ID filtering, deterministic privacy-leakage guardrail on clarifying questions, ambiguity detection, no-match floor, high-value/sensitive/unlock policies)
  6. **Store** (`ai_match_runs`, `ai_match_candidates`, `ai_usage_log`)
  7. **Present** the evidence, missing details and staff action. Staff can link the latest eligible suggestion for verification, reject it or give feedback. Keyword fallback uses a separate manual decision.
- **Privacy-Safe Clarification & Re-Evaluation (`/report/status`, `/api/reports/[id]/clarify`)** — detects ambiguity (e.g., two black phones), generates a neutral question without disclosing hidden hotel details, and automatically re-runs AI matching on guest reply while preserving prior analysis history.
- **Persistent Searchable AI History (`/ai-history`)** — filterable, paginated archive of all AI runs, prompt/model versions, ambiguity resolution status, and staff feedback.
- **Operations & AI Analytics Dashboard (`/dashboard`)** — real PostgreSQL-derived KPIs, category distribution chart, custody breakdown chart, 14-day activity trend chart, AI usefulness metrics, and recent activity feed.
- **Custody and reports** support item management, draft report corrections with an audit trail, private photos when configured, QR labels, claim invitations, disputes, manager approvals and retention decisions.

---

## Tech Stack & Architecture

- **Frontend & Backend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, Radix UI (`shadcn/ui` primitives), Lucide icons
- **Database** uses PostgreSQL through `pg` with migrations 003a through 014. Use a disposable local database for QA.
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

## Historical synthetic evaluation

The [archived 30-case run](docs/ai-evaluation-results.json) used Gemini with prompt v2.0. These development cases do not measure hotel accuracy or establish performance for v2.1.

- Both methods ranked the expected item first in 19 of 19 positive cases.
- The keyword score reached at least 45 in 7 of 19 cases. Gemini suggested the expected item in 19 of 19. These decision rules differ. The data show no improvement in first-place ranking.
- **Live Gemini Top-3 Retrieval Accuracy:** `19/19 (100%)`
- **No-Match & Conflict Detection:** `4/4 (100%)`
- **Ambiguity Detection (English + Urdu Script):** `3/3 (100%)`
- **Clarification Re-Evaluation Ambiguity Resolved:** `2/2 (100%)`
- **Urdu & Roman Urdu Cases Passed:** `5/5 (100%)`
- **Prompt Injection Detection Guard:** `3/3 (100%)`
- **Detected leaks in clarification questions** `0/30 (0%)`
- The batch passed 29 of 30 cases. EV-25 used a labelled fallback. A separate retry does not change that count.
- **Average End-to-End Latency:** `2,088 ms` (`0` silent fallbacks)

---

## Local Setup Instructions

Use Node.js 24 and an empty, disposable local PostgreSQL database with permission to enable `btree_gist`. Keep production credentials out of this checkout.

1. Create an untracked `.env.local` with `DATABASE_URL` for the local database, `BETTER_AUTH_URL=http://127.0.0.1:3000` and a new random `BETTER_AUTH_SECRET` of at least 32 characters. Leave provider, storage and mail keys unset for manual fallback.
2. Install, initialize and launch the application.

```bash
npm ci
npm run db:setup
npm run dev -- --hostname 127.0.0.1
```

3. Open http://127.0.0.1:3000/ and choose **Try Lost & Found Demo**. Registration creates fictional records. No privileged staff account is necessary.

For the [automated checks](docs/REVISION_QA.md), use a separate disposable database and run `npm run demo:seed` after setup before registering any account.

---

## Evaluator Access Instructions

1. Open **Try Lost & Found Demo** (`/register`) and create a new evaluator account.
2. Registration automatically provisions a **private isolated evaluator workspace** pre-seeded with realistic fictional hotel records (including the USB-C charger with blue strip in Lobby, two similar black phones for ambiguity testing, a conflicting watch, a high-value watch, and a sensitive passport).
3. Test the full lifecycle directly in your workspace: **Dashboard** → **Found Items** (search, log, edit, QR label, archive/delete) → **Reports & AI** (run AI match, inspect explanations, test ambiguity clarification & re-evaluation, submit feedback) → **AI History** → **Profile & Settings** → **Sign out & Sign back in**.
4. To verify tenant isolation (`TC-07`), create a second account and attempt to open an item/report/AI-run ID from the first account—the server returns `404 Not Found`.


---

## Credits & AI-Tool Declaration

- Built with Next.js, React, Tailwind CSS, Radix UI, Lucide Icons, Better Auth, Zod, PostgreSQL (`pg`), Sharp, QRCode, Vercel Blob, and Resend.
- **AI Coding Tool Usage (Section 19):** ChatGPT Work assisted with the evaluator interface, database and AI review, code revisions, testing and documentation. Antigravity (Google DeepMind) assisted with codebase auditing, Level 3 AI pipeline engineering, UI components, automated testing, and technical documentation. All synthetic evaluation fixtures are clearly distinguished from real user research.
