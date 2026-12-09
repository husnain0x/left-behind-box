# Left-Behind Box pre-deployment readiness

**Date** 10 December 2026, Asia/Karachi

**Base commit** `0d20f5d52ca075f14499ae64a5f8818963a25c8e`

**Source under test** The local working tree, including tracked edits and untracked files present before the run. The existing changes were preserved.

## Test environment

PostgreSQL 17.12 ran in the dedicated local QA cluster on loopback port 55433. The run used the fresh databases `readiness_20261210` and `readiness_20261210_final`. Before creating either database, the preparation script checked the server address, port, role, cluster data directory, database name availability, and separation from the current app configuration. The application ran on loopback port 3243 with fresh test-only authentication secrets and fictional staff accounts. The tests used separate Chrome browser contexts for staff and guests.

The provider mock allowed loopback network traffic, intercepted all Resend calls, served an artificial PNG from a mock private Blob endpoint, and blocked provider writes. The second claimant used a database fixture for their separate invitation because the mock run allowlisted exactly one inbox. Hosted data, GitHub and deployment were outside the run.

## Commands and reproduction

Use the README’s portable Node.js 24 runtime and the dedicated local QA PostgreSQL cluster. Pick a fresh database name starting with `readiness_`. The preparation script creates the database only after it verifies isolation. Keep the generated secret in the test PowerShell process for both the fixture and browser checks.

```powershell
$env:READINESS_DATABASE = 'readiness_your_fresh_run'
$env:READINESS_SECRET = node -p "require('node:crypto').randomBytes(40).toString('base64url')"
$toolRoot = Join-Path $env:TEMP 'left-behind-readiness-tools'
npm.cmd install --prefix $toolRoot playwright-core jsqr@1.4.0
$env:READINESS_PLAYWRIGHT = Join-Path $toolRoot 'node_modules'
$env:READINESS_DECODER = $env:READINESS_PLAYWRIGHT

node scripts/predeployment-db.mjs
node scripts/predeployment-timers.mjs
npm.cmd run test:email
npm.cmd run lint
$env:DATABASE_URL = node --input-type=module -e "import { databaseUrl } from './scripts/predeployment-db.mjs'; console.log(databaseUrl())"
npm.cmd run build
npx.cmd --no-install tsc --noEmit
Remove-Item Env:DATABASE_URL
Remove-Item Env:READINESS_SUITE -ErrorAction SilentlyContinue
node scripts/predeployment-browser.mjs
$env:READINESS_SUITE = 'focused'
node scripts/predeployment-browser.mjs
```

The preparation runner invokes `scripts/setup-db.mjs` twice. The main browser runner invokes `scripts/demo-holds.mjs` and both browser runs invoke `scripts/setup-staff.mjs` with the verified test target. Run the browser suites serially because they share the preview port. The QR decoder is independent of the QR generator. Print output is generated in memory.

## Results

| Scenario | Expected | Observed | Evidence | Status |
|---|---|---|---|---|
| Migration compatibility | Apply 007–009 twice to pre-007 fixtures. Preserve active link, original IDs, pickup, shipment, details and counts. | The final row snapshots matched the original after each run. Counts stayed at 3 items, 3 invitations, 2 claims, 2 reviews and 2 handovers. The active legacy claim form opened and the completed legacy links showed pickup and shipment with tracking. | Database snapshots compared across both migrations. Separate guest browser opened all three original links. | Pass |
| Lobby item with no known guest | Public response reveals no match. Front desk links report, guest submits, staff approves and records pickup. Linking alone cannot release an item. | The public page showed generic confirmation. A matched lobby report offered no handover until approval. One pickup row was then recorded. | Focused browser journey and PostgreSQL row check. | Pass |
| Follow-up and dispute | Same claimant retries without a dispute. A distinct claim blocks pickup and shipment until a manager records the chosen claimant and reason. The other charger stays untouched. | Two already-open claim forms were submitted for the same link. One claim existed and the dispute flag stayed clear. The reply appeared alongside the original description. After the second claimant submitted, both stale release actions were rejected. The manager’s reason and selected claim were persisted. The similar charger had zero claims. | Two guest contexts, browser submissions and PostgreSQL. | Pass |
| Concurrent handover | Pickup and shipment race on the same cleared claim. Exactly one succeeds and one row exists. | Shipment won the final race. One request showed the duplicate-handover rejection, and PostgreSQL contained one handover row. | Two simultaneous browser actions and an independent PostgreSQL query. | Pass |
| High-value and Sensitive flags | Authorized front desk can release high-value. Manager approval required for sensitive release. Reject passport photo uploads and record phone unlock only as a checkbox. | Front desk completed the high-value watch pickup. A sensitive upgrade blocked stale pickup and shipment until the manager acted. An injected passport photo was rejected by the server. The passport needed manager approval and offered in-person pickup. Phone pickup stored the unlock checkbox as a boolean. | Browser, actual server-action responses and PostgreSQL. | Pass |
| Manager queues and privacy | Counts equal lists, overlapping entry leaves both queues after decisions, and guest and housekeeping restrictions hold. | One item appeared in both queues. Counts matched their lists before and after the decisions. Housekeeping received 403 on the manager route and was denied when calling dispute and sensitive-approval actions. Anonymous guests were denied the register, stays and photo. The other guest’s rendered view and action response omitted the selected guest’s reply, review reason and tracking details. | Browser, authenticated and anonymous HTTP checks, PostgreSQL and private Blob mock. | Pass |
| Labels and layouts | Decode exact staff URL, preserve destination through login, expose only brand and ID on printed label. Phone and desktop remain usable. | The generated QR decoded to the exact protected item URL, with no query or guest data. Signing in from that URL opened the correct item. Print media displayed the brand and item ID and generated a PDF in memory. The public report, claim reply, staff review, queues and label were usable at 320 px and 1280 px. | Browser, jsQR independent decoding and in-memory PDF. | Pass |
| Timers and donations | Observe one-minute demo, verify 24-hour, 14-day and 30-day behavior at the boundaries. Keep overdue approved pickup out of donation review. | The open dashboard refreshed and the fictional item appeared in Donation review. Controlled ±10-second fixtures verified both sides of the deadlines and left the overdue approved claim in Ready for pickup. Browser checks confirmed link expiry and renewed-link access. | Browser dashboard, demo command and rollback-only PostgreSQL fixtures. | Pass |
| Email guard and build | Blocked recipients cause zero calls, allowed recipient produces one expected call. Lint, TypeScript and production build pass. | Six blocked mock cases made zero calls and the normalized allowed inbox made one call. In the app, a blocked approval preserved its decision and retry state. A simulated provider rejection was retried without changing the pickup deadline. Lint, TypeScript and production build passed. | Transport mock, browser, PostgreSQL and CLI exit codes. | Pass |

## Initial failures and retests

- The first draft of the browser harness stopped before running a scenario during test bootstrap. Its CommonJS helpers also triggered the repository’s no-`require()` lint rule. After converting the helpers to ES modules and using a file-URL preload for the provider mocks, lint and both browser suites passed. The strengthened checks were rerun on the second fresh database.

The final database check found one recorded phone unlock confirmation and zero device credential columns on handovers. `git diff --check` also passed. All nine required scenarios passed.

**Ready for deployment approval**
