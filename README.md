# Élaris Hotels · Left-Behind Box

**AI-assisted hospitality, reservations and lost-property recovery**

Élaris Hotels is a fictional, full-stack hotel experience that integrates room reservations, guest services and hotel operations with **Left-Behind Box**, the primary academic AI project. Instead of exposing a public list of recovered belongings, the system helps staff compare guest descriptions with items in custody, investigate the evidence and verify ownership before returning property.

> Academic demonstration platform. Hotel rooms, facilities, prices and sample stays are fictional. Payments are demonstration/sandbox flows; do not enter real payment credentials or sensitive personal information.

## Explore the live application

| Experience | Open | Who it is for |
| --- | --- | --- |
| **Élaris Hotels website** | [Visit hotel](https://left-behind-box.vercel.app/) | Visitors exploring suites, facilities and offers |
| **Guest portal** | [Guest sign in](https://left-behind-box.vercel.app/guest/login) · [Create guest account](https://left-behind-box.vercel.app/guest/register) | Guests managing reservations and lost-item requests |
| **AI reservation concierge** | [Plan a stay](https://left-behind-box.vercel.app/reserve?mode=ai) | Guests describing their travel preferences |
| **Staff operations portal** | [Staff sign in](https://left-behind-box.vercel.app/login) | Authorized housekeeping, front desk and managers |
| **Left-Behind Box evaluator demo** | [Try the AI demo](https://left-behind-box.vercel.app/register) | Instructors and evaluators using an isolated workspace |
| **System health** | [Health endpoint](https://left-behind-box.vercel.app/api/health) | Developers checking the database and provider configuration |

**Live application check · 20 December 2026:** The homepage and both sign-in pages loaded. The health endpoint reported a connected database, with Gemini configured as `gemini-3.5-flash-lite`. This endpoint verifies database connectivity and AI configuration, not an inference request, an authenticated workflow, email delivery or successful payment.

## Live product preview

Screenshots captured from the actual deployed hotel website on **20 December 2026**. [View the complete live screenshot gallery (23 pages)](docs/screenshots/live-2026-12-20/README.md).

| Hotel homepage | Rooms & suites |
| --- | --- |
| ![Hotel homepage](docs/screenshots/live-2026-12-20/home.jpg) | ![Room catalogue](docs/screenshots/live-2026-12-20/rooms.jpg) |
| **Offers** | **Reservation calendar** |
| ![Current offers](docs/screenshots/live-2026-12-20/offers.jpg) | ![Reservation calendar](docs/screenshots/live-2026-12-20/reserve.jpg) |
| **AI reservation concierge** | **Lost and found** |
| ![AI reservation concierge](docs/screenshots/live-2026-12-20/ai-concierge.jpg) | ![Lost and found](docs/screenshots/live-2026-12-20/lost-and-found.jpg) |
| **Guest portal sign-in** | **Staff portal sign-in** |
| ![Guest sign-in](docs/screenshots/live-2026-12-20/guest-login.jpg) | ![Staff sign-in](docs/screenshots/live-2026-12-20/staff-login.jpg) |

The public screenshot gallery includes the five suite detail pages, facilities, contact and policy pages, guest account entry, evaluator registration and public report/status forms. Authenticated dashboard screenshots require authorized demo access; the historical screenshots remain in the repository for earlier development evidence.

## 1. Élaris Hotels — hotel and guest experience

### Public website

| Page | Route | Purpose |
| --- | --- | --- |
| Home | `/` | Hotel photo carousel, date and occupancy search, suite filters, offers and lost-property demo entry |
| Rooms & suites | `/rooms`, `/rooms/[slug]` | Five room categories, galleries, amenities, occupancy and demo rates |
| Offers | `/offers` | Eligibility-based demonstration promotions |
| Facilities | `/facilities` | Dining, spa and wellness information |
| Book a stay | `/reserve` | Date calendar, availability, pricing, room hold and demonstration checkout |
| AI concierge | `/reserve?mode=ai` | Natural-language stay planning in English, Urdu and Roman Urdu |
| Lost & Found | `/lost-and-found` | Guest recovery support and safe reporting |
| About and contact | `/about`, `/contact` | Hotel concept and concierge contact |
| Policies | `/privacy`, `/terms` | Privacy, AI, reservation and demonstration-payment disclosures |

The reservation flow uses PostgreSQL for available rooms, occupancy restrictions, temporary holds and room assignments. Server-side pricing calculates weekday/weekend (Friday and Saturday by default), seasonal rates, taxes, service charges and eligible discounts. The demo supports pay-at-property and simulated hosted card, wallet and Raast checkout. It does not require raw card numbers, CVV, PIN or OTP. Real-money processing is not established by this demonstration.

### Guest portal

Guest authentication is separate from staff/evaluator authentication. The hotel portal has responsive layouts, light/dark theme controls and these authenticated tabs:

| Tab | Route | Function |
| --- | --- | --- |
| Overview | `/guest` | Upcoming stays, digital reservation pass, notifications, saved suites and relevant offers |
| My Bookings & Stays | `/guest/bookings` | Reservation details and stay history |
| AI Reservation | `/guest/ai` | Preference-based AI booking guidance |
| Lost & Found | `/guest/lost-and-found` | Submit and track forgotten-property requests |
| Notifications | `/guest/notifications` | Guest updates |
| Profile & Settings | `/guest/profile` | Personal preferences, account settings and language |

## 2. Left-Behind Box — staff operations

Hotel teams use the separate [staff sign-in](https://left-behind-box.vercel.app/login). The server enforces roles and workspace scope; navigation is also role-dependent.

| Module | Route | Function |
| --- | --- | --- |
| Dashboard | `/dashboard` | PostgreSQL-derived KPIs, category/custody charts, activity trends and AI usefulness metrics |
| Found items | `/items` | Search and review custody records, storage slots/shelves, status and QR labels |
| Log recovered item | `/log` | Item description, category, found location, storage and private photo when configured |
| Reservations | `/reservations` | Front desk and manager room operations, arrivals, checkout and room availability management |
| Reports & AI | `/reports` | Guest reports, explainable matching, clarification, candidate review and verification |
| AI History | `/ai-history` | Searchable runs, model/prompt versions, feedback and staff decisions |
| Stays | `/stays` | Guest-stay records used as evidence in recovery |
| Manager | `/manager` | Restricted custody queues, claims, disputes, sensitive releases and donation holds |
| Profile & Settings | `/profile` | Staff/evaluator account settings |

### Access by role

| Role | Responsibilities |
| --- | --- |
| Housekeeping | Log property recovered during room turnover; access the dashboard, found-item register and profile |
| Front desk | Review lost reports, run AI matching, manage reservations and stays, invite claims and support authorized handovers |
| Manager | Front desk capabilities plus restricted custody decisions, approvals, disputes and retention controls |
| Evaluator (`sandbox`) | Independent, fictional records for testing item and AI workflows; no access to hotel operations or manager queues |

Guests can report a lost item at [`/report`](https://left-behind-box.vercel.app/report), follow their report via a private status token at `/report/status`, and verify a claim through a private expiring invitation at `/claim`. Found-item inventories and private evidence are not published to guests.

### How the two systems connect

```mermaid
flowchart TD
    A["Élaris guest website"] --> B["Room selection or AI concierge"]
    B --> C["Database availability and price"]
    C --> D["Reservation and digital pass"]
    D --> E["Front desk check-in / checkout"]
    E --> F["Verified guest-stay records"]
    G["Guest lost-property report"] --> H["Left-Behind Box AI matching"]
    I["Housekeeping found-item register"] --> H
    F --> H
    H --> J["Staff evidence and clarification"]
    J --> K["Ownership verification"]
    K --> L["Manager approval when required"]
    L --> M["Authorized handover"]
```

## 3. AI engineering

The AI is decision support, not an authority to invent bookings, prices or ownership decisions.

### Lost-property matching — primary academic workflow

Hotel guests and staff often describe the same object differently, including spelling variations and multilingual wording. The AI pipeline compares a report against eligible recovered items, explains similarities and conflicts, and recommends the next verification step.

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

A similarity score is not proof of ownership. Staff review the evidence; linking a candidate does not authorize release. High-value, sensitive and restricted items require the applicable additional verification and manager decisions. When the provider is unavailable, results are explicitly labelled keyword/manual fallback.

### AI reservation concierge — hospitality expansion

The concierge extracts dates, occupancy, budget and room preferences, retrieves eligible room options from PostgreSQL, and ranks them with explanations. It asks about missing critical information and can present alternative availability. Server-side validation prevents invented rooms and authoritative prices from being accepted; the guest confirms the final booking. The current source uses reservation prompt `res-v2.0`.

## 4. Architecture and technology

| Layer | Technology / implementation |
| --- | --- |
| Application | Next.js 16 App Router · React 19 · TypeScript |
| UI | Tailwind CSS 4 · Radix UI · Lucide · GSAP · Motion · Lenis |
| Database | Neon/PostgreSQL · `pg` · SQL schema and migrations 003a–014 |
| Authentication | Better Auth · database-backed sessions · role checks · separate guest access · workspace isolation |
| AI | Configurable Gemini, OpenAI, Groq and Anthropic provider layer · semantic embeddings · deterministic retrieval/fallback |
| Validation and privacy | Zod · server-side input/output validation · rate limits · AI guardrails · private photo access |
| Hotel booking | PostgreSQL availability, holds, pricing, promotions, signed reservation pass and simulated payment gateway |
| Optional services | Vercel Blob private storage · Resend allowlisted demo email |
| Hosting | Vercel |

### Repository structure

```text
app/                     Hotel, guest, staff and public pages; API routes
components/
  elaris/                Hotel UI, guest portal and reservation workbench
  ...                    Staff dashboard, reports, claims and intake tools
lib/
  ai/                    Matching, retrieval, prompts, provider and guardrails
  reservations/          Reservation engine, AI concierge, holds and passes
  pricing/               Server-side rates and quotes
  promotions/            Promotion rules
  payments/              Demonstration payment gateway
  ...                    Auth, custody, claims and database access
db/
  schema.sql             Base PostgreSQL schema
  migrations/            Incremental database migrations
docs/                    Architecture, screenshots, evaluation and revision QA
public/images/elaris/    Hotel imagery
scripts/                 Setup, seed, staff provisioning, tests and evaluations
```

## 5. Evaluation and testing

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

The historical reservation evaluation achieved 34/35 on synthetic cases before the current reservation prompt. These figures do not establish real-world accuracy. Consult [the reservation evaluation results](docs/ai-reservation-evaluation-results.json) and [revision QA](docs/REVISION_QA.md) for evidence limits and the release checklist.

### Local development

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

See [`.env.example`](.env.example) for optional AI, private photo storage, demo email and payment/pass settings. Never commit keys or staff credentials. Staff accounts are provisioned separately using `npm run staff:setup` in an authorized development environment. Never seed or run integration tests against live hotel data.

On a disposable test database, follow the [revision QA instructions](docs/REVISION_QA.md) for lint, production build, unit tests, custody integration, API integration, reservation integration and the extended suite.

## 6. Try the academic demo

1. Open [Try Lost & Found Demo](https://left-behind-box.vercel.app/register) and create a separate evaluator account using fictional information.
2. Open **Reports & AI → Log a guest lost report**. Choose Electronics, enter a fictional contact, location “Reception” and description “Black over-ear Bluetooth headset in a hard zip case with a red ribbon tag.”
3. Compare the candidate headphones, evidence, missing details and conflicts. Review the similarity score as an estimate, not proof.
4. Select an appropriate staff decision, review **AI History**, and explore the found-item register and profile.
5. Try two similar black phones for ambiguity, or an unrelated strap for no-match handling. Keyword fallback remains a manual review path.

New evaluator workspaces are seeded independently of hotel accounts. Manager access and real hotel reservations are restricted. The [revision guide](docs/REVISION_QA.md) documents local checks and prerequisites before a future deployment or academic resubmission. No privileged credentials are required for the evaluator walkthrough.

## Documentation

| Document | Contents |
| --- | --- |
| [Revision QA](docs/REVISION_QA.md) | Latest documented local revision, migration rehearsal and release checklist |
| [System design](docs/SYSTEM_DESIGN_AND_ARCHITECTURE.md) | Architecture, database and API design |
| [Élaris Hotels architecture](docs/ELARIS_HOTELS_ARCHITECTURE_AND_EVALUATION.md) | Hotel platform and reservation evaluation |
| [Élaris extended features](docs/ELARIS_PROJECT_EXTREME.md) | Booking, pricing, payment sandbox and guest experience |
| [AI pipeline and evaluation](docs/AI_PIPELINE_AND_EVALUATION.md) | Matching technical methodology and archived evaluation |
| [Test results and security](docs/TEST_RESULTS_AND_SECURITY.md) | Historical tests and security considerations |
| [Viva and submission guide](docs/VIVA_AND_SUBMISSION_GUIDE.md) | Academic demonstration and submission preparation |

## Credits & AI-Tool Declaration

- Built with Next.js, React, Tailwind CSS, Radix UI, Lucide Icons, Better Auth, Zod, PostgreSQL (`pg`), Sharp, QRCode, Vercel Blob, and Resend.
- **AI Coding Tool Usage (Section 19):** ChatGPT Work assisted with the evaluator interface, database and AI review, code revisions, testing and documentation. Antigravity (Google DeepMind) assisted with codebase auditing, Level 3 AI pipeline engineering, UI components, automated testing, and technical documentation. All synthetic evaluation fixtures are clearly distinguished from real user research.
