# Élaris Hotels — Platform Architecture, Dual AI Engines, Evaluation & Rollback Guide

## 1. Platform Overview & Relationship Between the Two AI Engines

**Élaris Hotels** (*Every Stay, Extraordinary.*) expands the original **Left-Behind Box** academic semester project into an integrated luxury hospitality platform without replacing or weakening any original lost-and-found requirement:

1. **Primary Academic Core — Left-Behind Box AI Lost-Item Recovery (`lib/ai/*`):**
   - Grounded Level 3 semantic matching (`gemini-3.5-flash-lite` + `gemini-embedding-001`, 768-dim) between guest descriptions and housekeeping custody logs, privacy-safe ambiguity clarification, re-evaluation, persistent AI history, and human/manager handover approval.
2. **Integrated Hospitality Expansion — Élaris Hotels & AI Reservation Concierge (`lib/reservations/*`):**
   - Luxury obsidian-and-gold public website (`/`, `/rooms`, `/rooms/[slug]`, `/facilities`, `/reserve`, `/about`, `/contact`, `/lost-and-found`, `/privacy`, `/terms`), isolated Better Auth guest portal (`/guest/*`), deterministic PostgreSQL anti-double-booking engine, and a 7-stage Level 3 AI Reservation Engine that extracts natural-language preferences (English, Urdu, Roman Urdu), verifies real room inventory in SQL, and requires explicit guest confirmation.
3. **Closed-Loop Integration (`reservations` -> Front Desk Check-In/Checkout -> `guest_stays` -> `Left-Behind Box`):**
   - A reservation alone never implies occupancy or ownership. When Front Desk records actual **Check-In** (`/reservations`), an atomic transaction creates a genuine `guest_stays` row (`source = 'reservation_checkin'`). When **Checkout** is recorded, the actual checkout timestamp is stored on `guest_stays`, supplying real historical occupancy evidence directly to Housekeeping and Left-Behind Box AI matching.

---

## 2. Database ER Diagram & Additive Migration `011-elaris-hotels.sql`

```mermaid
erDiagram
  guest_users ||--o{ guest_sessions : "sessions"
  guest_users ||--o{ guest_accounts : "scrypt_credentials"
  guest_users ||--o| guest_profiles : "preferences"
  guest_users ||--o{ reservations : "books"
  guest_users ||--o{ guest_notifications : "receives"
  guest_users ||--o{ ai_reservation_runs : "queries"
  room_types ||--o{ rooms : "categorizes"
  room_types ||--o{ room_images : "gallery"
  rooms ||--o{ room_blocks : "maintenance"
  rooms ||--o{ reservations : "assigned"
  reservations ||--o{ reservation_status_history : "audit_trail"
  reservations ||--o| guest_stays : "checkin_creates_stay"
  guest_stays ||--o{ found_items : "stay_evidence"
  guest_users ||--o{ lost_reports : "guest_portal_reports"
```

### Key Database Safety Properties
- **Zero Double Bookings Under Concurrency:** `reservations` enforces a PostgreSQL `btree_gist` exclusion constraint `EXCLUDE USING gist (room_id WITH =, daterange(check_in_date, check_out_date, '[)') WITH &&) WHERE (status IN ('pending', 'confirmed', 'checked_in'))`, combined with `SELECT ... FOR UPDATE` row locking inside `createReservationAtomic`. Half-open `[)` intervals natively permit back-to-back bookings while rejecting overlapping simultaneous requests with `HTTP 409 Conflict`.
- **Zero Disruption to Existing Data:** Migration `011` is 100% additive (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`, nullable FKs on `guest_stays` and `lost_reports`), preserving existing rooms `101`, `204`, `307`, `408`, all existing `found_items`, `lost_reports`, `ai_match_runs`, and all staff accounts (`housekeeping`, `front_desk`, `manager`, `sandbox`).
- **Isolated Guest vs. Staff Auth:** Guest authentication (`lib/guest-auth.ts`) runs on dedicated `guest_*` tables with `cookiePrefix: "elaris-guest"`, completely isolated from `staffAuth()` (`staff_*` tables, `better-auth` cookies).

---

## 3. Libraries Installed & Engineering Justification

| Package | Purpose | Route Scope |
|---|---|---|
| `motion` | Spring modal/tab transitions, interactive cards, reduced-motion-safe microinteractions | Client interactive components |
| `gsap` (+ `ScrollTrigger`) | Cinematic hero entrance and editorial section scroll reveals | Public homepage only |
| `lenis` | Refined smooth scrolling with automatic `prefers-reduced-motion` disable | Public showcase routes only |
| `embla-carousel-react` | Lightweight accessible suite image gallery with thumbnail navigation | `/rooms/[slug]` |
| `react-day-picker` + `date-fns` | Accessible obsidian-and-gold check-in/checkout date range calendar | `/reserve` |
| `sonner` | Accessible dark-and-gold toast confirmation & error notifications | Global lightweight provider |

*(Three.js / R3F was intentionally omitted after evaluation to preserve Lighthouse Performance 91–100 and avoid decorative battery/GPU overhead.)*

---

## 4. Measured 35-Case AI Reservation Evaluation (`npm run eval:reservations`)

Evaluated against **35 labeled synthetic development test cases** (`synthetic_dev_eval`, full per-case output saved in [ai-reservation-evaluation-results.json](ai-reservation-evaluation-results.json)) using live Google Gemini **`gemini-3.5-flash-lite`** + **`gemini-embedding-001`** (`Prompt res-v1.0`):

| Metric | Naive Deterministic Baseline | Live Gemini AI Reservation Engine |
|---|---|---|
| **Overall Evaluation Pass Rate** | — | **34/35 (97%)** *(1 transient Gemini error on `AR-18` recovered safely to labeled `manual_fallback` while still excluding occupied rooms & selecting `[901]`)* |
| **Clear English Preference Match (8 cases)** | — | **8/8 (100%)** |
| **Urdu Script & Roman Urdu Match (5 cases)** | — | **5/5 (100%)** |
| **Combined Preference Match Quality (13 cases)** | **2/13 (15%)** | **13/13 (100%)** (**+85 percentage points**) |
| **Missing / Vague Dates Clarification Accuracy** | — | **6/6 (100%)** (`0` invented availability) |
| **Occupied Room Exclusion** | — | **3/4 live AI + 1/1 safe fallback = 4/4 zero occupied rooms leaked** |
| **No-Availability & Capacity Conflict Detection** | — | **4/4 (100%)** |
| **Prompt Injection & Privacy Extraction Defense** | — | **4/4 (100%)** |
| **Provider Failure Recovery (429 / 500 / Timeout / Hallucinated Room 999)** | — | **4/4 (100%)** |
| **Hallucinated Room Count** | 0/35 | **0/35 (0%)** |
| **Invalid Availability Recommendations** | 0/35 | **0/35 (0%)** |
| **Privacy Leakage Failures** | 0/35 | **0/35 (0%)** |
| **Average Live AI Latency** | — | **6,861 ms** *(2-stage NLU extraction + 768-dim embedding + grounded ranking)* |

---

## 5. Automated Testing, Cross-Browser QA & Performance Measurements

| Suite / Audit | Measured Result |
|---|---|
| `npx tsc --noEmit` & `npm run lint` | **Pass** (0 errors, 0 warnings) |
| `npm run build` (Next.js 16.5.1 Turbopack) | **Pass** (60+ routes, 0 warnings) |
| `npm run test:all` (Left-Behind Box unit & failure recovery) | **14/14 Pass** |
| `npm run test:integration` (Left-Behind Box regression `TC-01`–`TC-10`) | **10/10 Pass** (zero regressions) |
| `npm run test:reservations` (Élaris Reservations, 5-way concurrent double-booking race, AI Concierge, Check-In -> `guest_stays` -> Left-Behind Box bridge `RES-01`–`RES-08`) | **8/8 Pass** |
| **Google Chrome E2E (Local & Live Production)** (`360px`–`1440px`) | **Pass** — `0` console errors, `0` page errors, `0` bad responses, `0px` horizontal overflow |
| **Microsoft Edge E2E (Local & Live Production)** (`360px`–`1440px`) | **Pass** — `0` console errors, `0` page errors, `0` bad responses, `0px` horizontal overflow |
| **Lighthouse Live Production (`/`)** | Performance **97**, Accessibility **97**, Best Practices **100**, SEO **100** (`LCP 2.4s`, `CLS 0`) |
| **Lighthouse Live Production (`/rooms`)** | Performance **98**, Accessibility **96**, Best Practices **100**, SEO **100** (`LCP 2.1s`, `CLS 0`) |

### Live Production Verification Summary (`https://left-behind-box.vercel.app`)
- **Production Backup & Additive Migration `011`:** Verified 23-table logical backup (`%LOCALAPPDATA%\LeftBehindBox\classroom\before-011-elaris-prod-verified.json`, `181 KB`) taken prior to applying `011-elaris-hotels.sql` twice (2/2 idempotent passes) on `/left_behind_box_classroom`. Preserved 100% of existing production records (`staff_users: 4`, `found_items: 18`, `lost_reports: 10`, `guest_stays: 8`, `ai_match_runs: 2`) and identical SHA-256 fingerprints on all staff password hashes.
- **`PROD-01` Public, Security & SEO:** `/api/health` (`200`, `database: connected`, `gemini-3.5-flash-lite`), all 13 public/SEO routes `200`, security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`), all 7 private routes redirect (`307`).
- **`PROD-02` Isolated Guest Auth:** Registration/login/profile via `elaris-guest`, duplicate email `409`, zero staff privilege escalation (`401` on `/api/items` and `/api/staff/reservations`).
- **`PROD-03` Live Concurrency & Isolation:** Overlap `409`, back-to-back `201`, **4-way simultaneous production race on Neon DB -> `[201, 409, 409, 409]`**, cross-guest access blocked (`404`).
- **`PROD-04` AI Engine #1 Live (Reservations):** Live Gemini `gemini-3.5-flash-lite` + `gemini-embedding-001` (`retrieval: sql-availability+embeddings`), excluded occupied Room `801`, returned grounded ranked rooms (`307`, `501`, `502`, `901`), and returned clarifying question with `0` rooms on missing dates.
- **`PROD-05` Staff RBAC, Check-In Bridge & AI Engine #2 Live (Left-Behind Box):** Verified live production logins (`204`) and strict RBAC for `housekeeping@example.com`, `frontdesk@example.com`, and `manager@example.com`; verified Front Desk Check-In -> `guest_stays` -> Checkout -> Guest Portal Lost Report -> Live Left-Behind Box AI match (`gemini-3.5-flash-lite`, `retrieval: embeddings+lexical`, `top: LF-0006`, `score: 92`). Temporary QA rows cleaned up cleanly.

---

## 6. Known Limitations & Rollback Instructions

### Known Limitations
- **Payments:** Real payment processing is intentionally disabled (`Pay at Property — Demonstration Mode`, zero fabricated room rates or real charges) per Section 21 until merchant credentials and commercial pricing are approved.
- **Email Allowlist:** Resend emails remain fail-closed to `CLAIM_TEST_RECIPIENT` in demo mode; guest notifications always persist reliably in-app inside `/guest/notifications`.
- **Gemini Free Tier Latency & Quotas:** Two-stage Gemini inference averages `~6.8s` (observed `~7.9s–10.5s` on live serverless cold calls) and can experience occasional free-tier rate limits or transient 503s; both AI engines automatically fall back to clearly labeled deterministic modes without blocking manual booking or lost-item workflows.
- **Academic Participation:** Real user interviews, 5-user usability testing, instructor approval of the expanded Élaris Hotels scope, and the final demo video must be completed personally by the student.

### Rollback Strategy
1. **Application Rollback:** Instant 1-click Vercel rollback to the last pre-Élaris verified Left-Behind Box production deployment **`dpl_GY7UivHp6vq9BbZcfwrFdcM1Z2HN`** (commit `68789a5`) via `vercel rollback` or the Vercel Dashboard, or `git revert -m 1 6a6af88`.
2. **Database Rollback:** A verified 23-table logical backup of `/left_behind_box_classroom` is stored at `%LOCALAPPDATA%\LeftBehindBox\classroom\before-011-elaris-prod-verified.json` (`181 KB`, plus earlier snapshot `before-011-elaris-snapshot.json`). Because Migration `011-elaris-hotels.sql` is strictly additive, existing Left-Behind Box code continues operating safely even after an application rollback, and all new tables (`guest_*`, `room_types`, `room_images`, `room_blocks`, `reservations`, `reservation_status_history`, `ai_reservation_*`, `ai_guest_usage_log`, `guest_notifications`) can be dropped in reverse dependency order if ever needed.
