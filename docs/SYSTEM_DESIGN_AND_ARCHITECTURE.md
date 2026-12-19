# Left-Behind Box — System Design & Architecture

## 1. Project Overview & One-Line Pitch

**One-line pitch:**  
For hotel front-desk and housekeeping staff who struggle to match guests’ natural-language lost-item inquiries against stored found-property logs, **Left-Behind Box** is an AI-assisted hotel lost-and-found web application that performs grounded semantic matching, privacy-safe ambiguity clarification, and staff-verified custody tracking. Unlike manual spreadsheets or generic chatbots, it compares guest descriptions directly against the hotel’s own live custody register, explains matching and conflicting traits, prevents leaking hidden item details to guests, and enforces role-based release controls.

## 2. Problem Statement & Target Users

Hotels recover forgotten belongings daily across guest rooms and shared spaces (chargers, phones, watches, wallets, jackets, keys, passports). Housekeeping logs items quickly during room turnover, while guests contact the front desk hours or days later using completely different words (e.g., *"a phone plug with blue tape near reception"* vs. *"white USB-C charger with a blue strip, Lobby"*), spelling mistakes, or Urdu / Roman Urdu phrasing. Exact keyword lookup misses genuine matches, while exposing found-item inventories publicly creates theft and privacy risks.

### Primary Personas
1. **Front-Desk Staff (e.g., Farah Malik):** Receives guest lost-item inquiries by web form, phone, or desk; needs fast, explainable match suggestions grounded in current custody, privacy-safe clarification links when multiple items look similar, and controlled claim verification.
2. **Housekeeping Staff (e.g., Maya Chen):** Logs recovered items quickly from a mobile phone during room turnover (with private photo, storage shelf, room/stay selection, and high-value/sensitive flags) without needing access to guest emails or manager custody settings.
3. **Hotel Manager (e.g., Imran Noor):** Oversees high-value/sensitive approvals (including phones, laptops, passports and bank cards), resolves multi-claimant disputes, manages hold deadlines, extensions, and donations, and reviews operational/AI metrics.
4. **Hotel Guest (Public / Unauthenticated):** Reports a lost item via `/report`, answers optional clarifying questions via a private token link (`/report/status#<token>`), and completes ownership claims via expiring 24-hour claim links (`/claim#<token>`).
5. **Evaluator / Instructor Account (`sandbox` role):** Registers via `/register` into an isolated private workspace (`workspace_id = 'user:<id>'`) pre-seeded with fictional hotel records to test the evaluator workflow without touching real hotel records.

## 3. Feature Scope (MoSCoW)

- **Must Have:** Authentication (register, login, logout, persistent sessions, hashed passwords), strict role & workspace authorization, CRUD on found items and controlled corrections to draft lost reports, Level 3 7-stage AI semantic matching pipeline grounded in PostgreSQL, explainable candidate ranking, ambiguity detection & privacy-safe clarification + re-evaluation, persistent searchable/paginated AI history + staff feedback, real DB-derived dashboard with charts, responsive 360px+ UI, public landing page, privacy policy, Vercel deployment.
- **Should Have:** Private item photo storage (Vercel Blob Private), QR staff labels, guest claim invitations (Resend with safe allowlist guard), multi-claimant dispute resolution, high-value & sensitive release flags, manager custody/donation queues, profile & language preferences (English / Urdu / Roman Urdu).
- **Could Have:** Legacy Part-1 browser import, automated embedding caching per item.
- **Won’t Have (Now):** Native mobile apps, paid courier label purchasing, automated release without staff verification.

## 4. User Stories & Acceptance Criteria

1. **Guest Lost Report:** *As a guest, I want to submit a lost-item report without creating an account so hotel staff can check for my item.*
   - Validates fields with Zod; rejects PINs, passwords, card/passport numbers; returns generic confirmation + private status token without revealing whether any found item exists.
2. **Found Item Registration & CRUD:** *As housekeeping or front-desk staff, I want to log, search, edit, and archive found items so the custody register stays accurate.*
   - Enforces category safety rules (no photos on passports/bank cards/wallets; `SAFE-`/`LOCKER-` shelf pattern on sensitive categories); supports search, category/status filters, pagination, editing, and controlled archiving when audit history exists.
3. **Level 3 AI Semantic Matching:** *As front-desk staff, I want AI to compare a guest’s description semantically against eligible found items and explain why candidates match or conflict.*
   - Runs 7-stage server-side pipeline; enforces daily AI quota and input-hash cache; validates JSON output against Zod; rejects hallucinated IDs; presents structured cards with estimated similarity score, matching/conflicting/missing attributes, and non-AI fallback if provider fails.
4. **Ambiguity Detection & Privacy-Safe Clarification:** *As front-desk staff, when two similar black phones fit a vague report, I want the system to ask a neutral clarifying question without revealing hotel details and re-rank once the guest replies.*
   - Detects close competing candidates; privacy guardrail blocks leaked brands/stickers/shelves/IDs/PIN requests; guest reply via `/report/status#<token>` triggers server-side re-evaluation while preserving prior runs in history.
5. **Evaluator Registration & Tenant Isolation:** *As an instructor, I want to register a new account and verify that User B cannot access User A’s or the hotel’s private records.*
   - Public `/register` creates an isolated `sandbox` workspace; workspace records are scoped by `workspace_id`; cross-user ID lookups return `404`; `/manager` returns `403`.

## 5. System architecture

Élaris is the fictional hotel. Next.js serves the hotel pages and authenticated operations portal. The flow below focuses on the graded lost-property workflow. The reservation system can supply a stay at check-in. It cannot approve a claim.

```mermaid
flowchart TD
  Guest[Guest report] --> Intake[Report intake]
  Staff[Staff or evaluator] --> Auth[Better Auth and role check]
  Auth --> Desk[Workspace reports]
  Intake --> DB[(PostgreSQL)]
  Desk --> Review[Authorized report and eligible items]
  DB --> Review
  Review --> Match[Matching pipeline]
  Match --> Provider[Gemini]
  Provider --> Verify[Validate evidence and ambiguity]
  Match -->|Unavailable| Manual[Labelled keyword comparison]
  Verify --> History[Run and candidate history]
  Manual --> History
  History --> Decision{Staff review}
  Decision -->|Need details| Ask[Neutral guest question]
  Ask -->|Reply| Review
  Decision -->|No link| Open[Keep report open]
  Decision -->|Link| Claim[Separate ownership check]
  Claim --> Gate{Manager required?}
  Gate -->|Yes| Manager[Manager approval]
  Gate -->|No| Pickup[Staff handover checks]
  Manager --> Pickup
```

The server checks authorization on each protected action. Private item photos use Vercel Blob when configured. The email adapter restricts demo delivery to the approved recipient. An invitation record alone cannot establish delivery. The public guest flow and evaluator workspaces have different scopes.

## 6. Database schema

Local setup applies `db/schema.sql`, demo reference data and migrations 003a through 014. See [upgrade checks](REVISION_QA.md) before deploying. This diagram shows the main relationships. The report and found item each belong to the staff member’s authorized workspace when reviewed.

```mermaid
erDiagram
    GUEST_STAYS o|--o{ FOUND_ITEMS : contextualizes
    FOUND_ITEMS o|--o{ LOST_REPORTS : linked_by_staff
    LOST_REPORTS ||--o{ REPORT_CORRECTIONS : preserves
    LOST_REPORTS ||--o{ REPORT_CLARIFICATIONS : collects
    LOST_REPORTS ||--o{ AI_MATCH_RUNS : analyzes
    AI_MATCH_RUNS ||--o{ AI_MATCH_CANDIDATES : ranks
    FOUND_ITEMS ||--o{ AI_MATCH_CANDIDATES : references
    FOUND_ITEMS ||--o{ GUEST_CLAIMS : receives
    GUEST_CLAIMS ||--o| SENSITIVE_CLAIM_APPROVALS : requires
    GUEST_CLAIMS ||--o| CLAIM_HANDOVERS : permits
```

| Table / View | Key Columns | Purpose & Relationships |
|---|---|---|
| `rooms` | `id`, `label` | Hotel room reference catalog (`101`, `204`, `307`) |
| `staff_users`, `staff_sessions`, `staff_accounts`, `staff_verifications` | `id`, `email`, `role` (`housekeeping`, `front_desk`, `manager`, `sandbox`), `workspace_id`, `preferred_language`, `ai_daily_limit` | Better Auth tables + workspace tenant boundary & preferences |
| `guest_stays` | `id`, `workspace_id`, `room_id`, `guest_name`, `guest_email`, `check_in`, `checkout` | Non-overlapping room stays per workspace (`btree_gist` exclusion constraint) |
| `found_items` | `id` (`LF-0001`), `workspace_id`, `category`, `description`, `brand`, `model`, `color`, `material`, `distinguishing_features`, `found_at`, `room_id`, `shelf`, `stay_id`, `photo_pathname`, `high_value`, `sensitive`, `hold_until`, `donated_at`, `archived_at`, `embedding_json`, `embedding_model` | Core found-property inventory with cached semantic embeddings and controlled archival |
| `lost_reports` | `id`, `workspace_id`, `guest_name`, `guest_email`, `category`, `lost_on`, `location`, `description`, `brand`, `model`, `color`, `material`, `distinguishing_features`, `tracking_token_hash`, `clarification_status`, `matched_item_id`, `archived_at` | Guest lost-item reports with hashed privacy-safe tracking token |
| report_corrections | report_id, changed_by, changed_at, previous_description, previous_location | Draft edits before analysis, retained with the parent report |
| `report_clarifications` | `id`, `report_id`, `workspace_id`, `source_run_id`, `question`, `ai_generated`, `asked_by`, `answer`, `answered_at`, `reeval_run_id` | Privacy-safe clarification Q&A thread linking initial and re-evaluated AI runs |
| `ai_match_runs` | `id`, `workspace_id`, `report_id`, `parent_run_id`, `trigger_type`, `mode`, `analysis_status`, `provider`, `model_name`, `embedding_model`, `retrieval_mode`, `prompt_version`, `input_hash`, `is_ambiguous`, `ambiguity_resolved`, `clarifying_question`, `privacy_guard_triggered`, `prompt_injection_flagged`, `latency_ms` | Versioned persistent AI analysis history and cache index |
| `ai_match_candidates` | `id`, `run_id`, `workspace_id`, `item_id`, `rank`, `similarity_score`, `confidence_level`, `lexical_baseline_score`, `embedding_similarity`, `matching_attributes_json`, `conflicting_attributes_json`, `missing_information_json`, `reason`, `recommended_next_action`, `staff_decision`, `feedback_useful`, `feedback_note` | Ranked explainable candidates + staff verification decisions & usefulness feedback |
| `claim_invitations`, `guest_claims`, `claim_followups`, `claim_reviews`, `claim_dispute_resolutions`, `sensitive_claim_approvals`, `claim_handovers` | `item_id`, `claim_id`, `token_hash`, `decision`, `pickup_deadline`, `method`, `demonstrated_unlock` | End-to-end guest claim verification, dispute resolution, sensitive clearance, and single-handover enforcement |
| `hotel_hold_settings`, `item_hold_events`, `item_flag_events` | `hold_days`, `decision`, `high_value`, `sensitive` | Custody retention, hold extensions, donations, and audit timeline |
| `ai_usage_log`, `rate_limit_events` | `user_id`, `bucket_key`, `created_at` | Serverless-safe per-user daily AI quotas and sliding-window rate limiting |

## 7. API & Server Action Reference

| Method | Endpoint | Auth / Role | Purpose |
|---|---|---|---|
| `GET` | `/api/health` | Public | Database connectivity and AI provider configuration status |
| `POST` | `/api/auth/register` | Public (rate-limited) | Register isolated `sandbox` evaluator account + seed demo workspace |
| `POST` | `/api/auth/sign-in/email` | Public (rate-limited) | Email/password login via Better Auth |
| `POST` | `/api/auth/sign-out` | Authenticated | Revoke active session |
| `GET` / `PATCH` | `/api/profile` | Authenticated | Read/update display name, language preference, password, and view AI quota |
| `GET` | `/api/dashboard` | Authenticated | Workspace-scoped KPI counts, charts, AI insights, and recent activity |
| `GET` / `POST` | `/api/items` | Authenticated | Searchable, filterable, paginated found items list & item creation |
| `GET` / `PATCH` / `DELETE` | `/api/items/[id]` | Authenticated (`PATCH`: front_desk/manager/sandbox; `DELETE`: manager/sandbox) | Single item read, edit, and controlled archive/delete (404 across workspaces) |
| `GET` | `/api/items/[id]/photo` | Authenticated (workspace-scoped) | Streams private Vercel Blob item photo with `no-store` cache headers |
| `GET` | `/api/items/[id]/label` | Authenticated (workspace-scoped) | Generates SVG QR label encoding only `/items/[id]` |
| `GET` / `POST` | `/api/reports` | Front desk / Manager / Sandbox | List/filter workspace lost reports & create desk/test reports |
| `GET` / `DELETE` | `/api/reports/[id]` | Front desk / Manager / Sandbox | Single report read & controlled archive/delete |
| `POST` / `PATCH` | `/api/reports/[id]/clarify` | Front desk / Manager / Sandbox | Save privacy-safe clarifying question & link (`POST`); record reply & trigger AI re-evaluation (`PATCH`) |
| `POST` | `/api/ai/match` | Front desk / Manager / Sandbox | Execute 7-stage Level 3 AI matching pipeline with quota & cache |
| `GET` | `/api/ai/history` | Front desk / Manager / Sandbox | Searchable, filterable, paginated persisted AI match runs |
| `GET` | `/api/ai/history/[runId]` | Front desk / Manager / Sandbox | Inspect a specific AI match run (404 across workspaces) |
| `POST` | `/api/ai/history/[runId]/feedback` | Front desk / Manager / Sandbox | Reject a pending suggestion or save usefulness feedback. Linking requires a separate staff action |
| `POST` | `/api/public/report-status` | Public token (rate-limited) | Guest checks generic status (`action: "check"`) or answers clarification (`action: "reply"`) without leaking found items |
| Server action | correctLostReport | Front desk / Manager / Sandbox | Correct an open draft before analysis. Secure categories allow location changes only |
| Server action | matchLostReport | Front desk / Manager / Sandbox | Link an eligible suggestion or manual selection for separate verification |

## 8. Main Screen Layouts (Mobile-First 360px & Desktop)

- **Guest website** opens with the Mountain collection in light mode. Dark mode shows the Heritage collection. **Try Lost & Found Demo** opens `/register`. Booking and guest accounts use separate routes. See the [desktop and mobile captures](../README.md#guest-and-staff-portals).
- **Operations dashboard** (`/dashboard`) shows activity, custody and AI metrics. Staff can switch between a light cobalt interface and a dark midnight interface with gold accents. The [theme switch](../components/portal-theme.tsx) stores guest and staff choices independently for one year in `elaris-guest-theme` and `elaris-staff-theme`. Both default to light.
- **Found Items Register (`/items`):** Search + category + status filter toolbar, paginated responsive table (switches to 2-column mobile cards at `<760px`), detail modal with photo, structured attributes, edit form, controlled archive/delete confirmation, QR label link, and guest claim workflow.
- **Reports & AI** presents the next action, matching evidence, missing details and a separate staff decision. In dark mode, a case queue appears on wide screens (at least 1260 px) when multiple reports are available. The [mobile layout](../app/themes.css) keeps the report controls sticky. Staff can correct a draft, analyze the report, review supporting facts and gaps, request clarification or make a manual comparison. The report shows the latest five runs. AI History provides the full list and links back to the relevant report.
- **AI Matching History (`/ai-history`):** Searchable, filterable, paginated ledger of all past AI runs with model/prompt badges, ambiguity-resolved tags, and feedback toggles.
- **Guest Public Flows (`/report`, `/report/status`, `/claim`, `/privacy`):** Single-column focused mobile-friendly forms with zero navigation clutter and strict anti-leakage responses.

## 9. Security, Privacy & Data Retention

- **Tenant & Role Isolation:** Workspace-specific item and report queries scope access by `workspace_id`. Public registration forces `role = 'sandbox'` and `workspace_id = 'user:<id>'`, preventing privilege escalation into `hotel-main`.
- **Passwords & Sessions:** Passwords are hashed with Better Auth’s scrypt implementation; sessions are stored in `staff_sessions` with HttpOnly cookies.
- **Validation & Identifier Blocking:** Every endpoint validates payloads with Zod v4 (`lib/validators.ts`) and rejects PINs, passwords, passcodes, CVVs, card numbers, and passport/document numbers (`lib/item-safety.ts`).
- **Controlled Archive vs. Delete:** Found items and lost reports with existing claims, handovers, or AI audit trails are soft-archived (`archived_at`) instead of hard-deleted so custody accountability and legal retention records remain intact; unlinked draft records can be deleted with explicit confirmation.
- **Security Headers:** `next.config.ts` enforces `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and `Cache-Control: private, no-store` on `/claim`, `/report/status`, and item photo/label routes.
