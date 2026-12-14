# Élaris Hotels — Project Extreme
## Luxury Experience, Customer Conversion, Dynamic Pricing, Offers, Guided Reservations & Hosted Sandbox Payments

---

## 1. Luxury Hospitality Design Research & Adaptations

Before writing code, we researched digital flagship patterns across **Aman Resorts, Four Seasons, Mandarin Oriental, Rosewood Hotels, Ritz-Carlton, One&Only**, and **Awwwards** luxury hospitality sites:
- **Editorial Pacing over E-Commerce Clutter:** Generous whitespace, magazine-like typography hierarchy (Cormorant Garamond + Inter), restrained gold accents, and selective storytelling rather than aggressive pop-ups or fabricated scarcity timers.
- **Discreet Intelligent Navigation:** Transparent top bar transitioning to frosted obsidian on scroll, single-row top links with a refined `Discover` dropdown, dismissible slim welcome-privilege announcement strip that auto-collapses on scroll, and a compact `60px` mobile header.
- **Selective Scroll-Driven Storytelling:** On desktop (`>= 1024px`), a pinned 5-chapter crossfading architectural story (`GSAP ScrollTrigger`) pairs narrative photography with an interactive chapter selector; on mobile (`< 1024px`), it automatically switches to a thumb-friendly swipeable `Embla Carousel` deck with native touch scrolling (zero scroll-jacking).
- **Concierge-Led Guided Booking:** Progressive disclosure 6-step experience (`Your Escape -> Your Suite -> Your Details -> Your Benefits -> Secure Payment -> Your Stay Awaits`) with an Intelligent Availability Calendar displaying real nightly demonstration rates and weekend highlights.

---

## 2. Motion Architecture & Harmonic Oscillator Spring System

All animation libraries were already present in `package.json` (`gsap@3.15.1` — including commercially free `SplitText`, `Flip`, and `ScrollTrigger` under GreenSock/Webflow's standard no-charge license — `motion@15.0.2`, `lenis@1.3.30`, `embla-carousel-react@8.6.0`, `react-day-picker@10.0.3`, `sonner@2.0.8`, `qrcode@1.5.4`). **Zero unnecessary or heavy WebGL/3D dependencies were added**, keeping Lighthouse Performance at **94–99**.

### Physically Inspired Spring Presets (`lib/motion/springs.ts`)
Modeled via $m\ddot{x} + c\dot{x} + kx = 0$ with near-critically / critically damped tuning ($\zeta \approx 0.89\text{–}1.00$):
- **Button:** `stiffness: 350, damping: 30, mass: 0.8` ($\zeta \approx 0.896$)
- **Card Hover/Reveal:** `stiffness: 220, damping: 28, mass: 1.0` ($\zeta \approx 0.944$)
- **Modal / Drawer:** `stiffness: 180, damping: 26, mass: 1.0` ($\zeta \approx 0.969$)
- **Large Layout / Pass:** `stiffness: 120, damping: 24, mass: 1.2` ($\zeta \approx 1.00$)
- **Guided Step Transition:** `stiffness: 240, damping: 30, mass: 0.95`

### Performance & Mobile Animation Discipline
- **GSAP `SplitText`** drives the desktop hero display headline mask reveal with `aria-label` preserved and automatic `.revert()` cleanup; returning visitors within the same session skip the long intro automatically.
- **GSAP `Flip`** animates suite category filter transitions cleanly (`All Collection`, `King & Twin`, `Skyline Suites`, `Family & Crown`).
- **Ambient Ken Burns motion** pauses automatically via `IntersectionObserver`, `document.visibilityState`, `prefers-reduced-motion`, and `navigator.connection?.saveData` using direct DOM class toggling (zero React re-renders).
- **Lenis** runs strictly on desktop non-touch viewports synced with `ScrollTrigger.update` and disables automatically on mobile touch devices and reduced-motion preferences.

---

## 3. Additive Database Migration `012-elaris-extreme.sql`

Strictly additive and idempotent (verified 2/2 consecutive passes on `/neondb`; pre-migration backup saved at `%LOCALAPPDATA%\LeftBehindBox\dev-backups\before-012-elaris-extreme-dev.json`):
- **Pricing:** `hotel_pricing_config` (configurable weekend days `[5, 6]`, tax `16%`, service `5%`, `15m` hold duration), `rate_plans`, `room_rates` (integer minor units `bigint` PKR paisas), `seasonal_rates`, `rate_calendar`.
- **Offers:** `promotions` (7 clearly labeled demonstration campaigns), `promotion_rules`, `promotion_redemptions`.
- **Checkout Holds:** `reservation_holds` with PostgreSQL `btree_gist` exclusion constraint `no_overlapping_active_holds` preventing two competing guests from holding or checking out the same room/dates concurrently.
- **Price Snapshots & Payments:** `booking_price_snapshots`, `payment_transactions`, `payment_events` (zero raw PAN/CVV/PIN/OTP columns!).
- **Additive Extensions:** `reservations` (`promotion_id`, `total_minor`, `currency`, `hold_id`, `pass_signature`) and `guest_profiles` (`marketing_opt_in`, `favorite_room_type_ids_json`, `recently_viewed_slugs_json`).

---

## 4. Payment Provider Research & Payment Privacy Architecture

- **Market Research Decision:** Stripe does **not** directly support Pakistan-registered merchant entities without an overseas LLC/LTD. State Bank of Pakistan (SBP)-regulated gateways **Safepay** (`getsafepay.pk`) and **PayFast Pakistan** support **Visa/Mastercard cards, JazzCash, Easypaisa, and Raast** with hosted checkout, HMAC-SHA256 webhooks, and refunds.
- **Implementation (`lib/payments/gateway.ts`):** Provider-agnostic hosted checkout engine operating strictly in **Sandbox / Test Mode** (`elaris_sandbox_hosted`, with fail-closed `safepay_pk` production adapter stub requiring explicit `SAFEPAY_LIVE_ENABLED=true` + merchant approval).
- **Security Guarantees Verified:**
  - Rejects any request payload containing raw card numbers, CVV, PIN, or OTP with `HTTP 400`.
  - Never sends payment credentials to Google Gemini, logs, analytics, database, or browser storage.
  - Enforces idempotency keys (`payment_transactions.idempotency_key UNIQUE`), server-side authoritative totals from `booking_price_snapshots`, HMAC-SHA256 webhook verification (`X-Elaris-Signature`, `timingSafeEqual`), replay protection (`payment_events.provider_event_id UNIQUE`), failed-payment hold preservation for retry, and automatic refund/promotion release upon booking cancellation.

---

## 5. Upgraded Gemini AI Concierge (`Prompt res-v2.0`)

- Preserves full grounded SQL availability + 768-dim `gemini-embedding-001` preference matching while upgrading to `Prompt res-v2.0`:
  - Scrubs any card-like digit strings before text ever reaches Gemini.
  - Attaches authoritative deterministic `pricing` & `bestEligibleOffer` computed strictly by `lib/pricing/engine.ts` (AI never calculates prices or invents discounts!).
  - Supports flexible-date prompts by proactively verifying nearby open dates in PostgreSQL.

---

## 6. Measured Automated, Cross-Browser, Frame-Pacing & Live Production Results

| Verification Suite | Measured Result |
|---|---|
| `npx tsc --noEmit`, `npm run lint`, `npm run build` | **0 errors, 0 warnings** (74 routes) |
| `npm run test:all` (Left-Behind Box Unit & Failure Recovery) | **14/14 PASS** |
| `npm run test:extreme` (Pricing, Offers, Calendar, 4-Way Hold Race `[201,409,409,409]`, Auto-Expiry, Payment Privacy `400`, Forged HMAC `401`, Amount Tamper `400`, Idempotency, Decline Retry, Capture Webhook, Signed Pass QR + `.ics` + Refund, Live Gemini `res-v2.0`, Cross-Table Hold/Booking/Modify Race `EXT-08`, Late-Payment Auto-Reversal `EXT-09`) | **9/9 PASS** |
| `npm run test:reservations` (5-Way Booking Race, Check-In -> `guest_stays` -> Left-Behind Box Bridge) | **8/8 PASS** |
| `npm run test:integration` (Left-Behind Box API, Auth, Tenant Isolation, AI Matching & Rate Limits) | **10/10 PASS** |
| **Live Production 4-Browser QA (`https://left-behind-box.vercel.app`)** — Chrome, Microsoft Edge, Firefox 162, WebKit 27.2 (Safari) across 8 routes + `1440px`, `1366×768`, `360px` | **PASS** — `0` console errors, `0` page errors, `0` bad responses, `0px` horizontal overflow across all 4 engines |
| **Frame-Pacing & Mobile Typography Telemetry** | Laptop `1366×768`: **`55 FPS` avg, `17.4 ms` p95, `1` longTask**. Mobile `360px`: `h1=36px`, `h2=26.4px`, `body=16px`, `ctaH=45px`, `0px` overflow (4× CPU-throttled headless SwiftShader software raster improved `616.8 ms` -> `366.7 ms` p95 after removing mobile Ken Burns, mobile `backdrop-blur`, and mobile ScrollTrigger) |
| **Live Production Lighthouse (`/`)** | Performance **94**, Accessibility **97**, Best Practices **100**, SEO **100** (`LCP 2.5s`, `CLS 0`) |
| **Live Production Lighthouse (`/offers`)** | Performance **96**, Accessibility **96**, Best Practices **100**, SEO **100** (`LCP 1.1s`, `CLS 0`) |
| **Live Production Lighthouse (`/reserve`)** | Performance **97**, Accessibility **97**, Best Practices **100**, SEO **100** (`LCP 1.2s`, `CLS 0.007`) |

---

## 7. Production Deployment, Backup, Rollback & Commercial Governance

1. **Public Production Live:** Deployed publicly to https://left-behind-box.vercel.app (code promotion merge `834881c`, deployment `dpl_4Su9T2Bnc315mhhDXyqK8npXvnFC`) after verifying a 38-table logical production backup (`%LOCALAPPDATA%\LeftBehindBox\classroom\before-012-elaris-extreme-prod-verified.json`, `262 KB`) and 2/2 idempotent passes of additive Migration `012` on `/left_behind_box_classroom`.
2. **Preserved Production Integrity:** `staff_users: 4 -> 4` (identical SHA-256 password hash fingerprint `c8b443e2c76e0894...`), `guest_stays: 8 -> 8`, `found_items: 18 -> 18`, `lost_reports: 10 -> 10`, `ai_match_runs: 2 -> 2`, `rooms: 11 -> 11`. Verified live production logins & RBAC for Housekeeping, Front Desk, and Manager, plus live Gemini inference on BOTH AI Engine #1 (`res-v2.0`, `5,499 ms`) and AI Engine #2 (Left-Behind Box, `LF-0006`, `1,174 ms`).
3. **Rollback Plan:** Because Migration `012-elaris-extreme.sql` is 100% additive, Production can roll back in 1 click to `dpl_23pLdGZNZKoY7zcEyMYRf7dymgLA` (Élaris v1) or `dpl_GY7UivHp6vq9BbZcfwrFdcM1Z2HN` (original Left-Behind Box).
4. **Commercial Governance (Sandbox & Demo Mode Active):**
   - All rates (`PKR 42,000`–`PKR 215,000`) and all 7 promotional offers remain clearly labeled **Demonstration Mode**.
   - All online checkout flows remain strictly in **Sandbox / Test Mode** (`SAFEPAY_LIVE_ENABLED=false`) until commercial pricing and merchant onboarding credentials are explicitly approved.
