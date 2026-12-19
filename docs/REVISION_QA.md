# Left-Behind Box · Revision checks

## Current portal checks

19 December 2026 · [Application revision 7472e4c](https://github.com/husnain0x/left-behind-box/commit/7472e4cf626fa505c49345504f16be331dabbd30) · [Try Lost & Found Demo](https://left-behind-box.vercel.app/register)

| Environment | What was checked |
| --- | --- |
| Public site, signed out | The guest theme switched, the demo entry opened evaluator registration and the staff theme preference persisted independently. No production accounts or reports were created for these checks. |
| Local production build | Lint, TypeScript and build passed. All 16 unit tests and 10 integration tests passed with isolated data and a simulated provider for integration. |
| Local Chromium at 360 and 1440 px | Registered, signed out and back in, corrected a headset report, analyzed it, opened history, returned to the report and checked the saved staff decision. The evaluator received HTTP 403 on Manager. |
| Local matching | A simulated provider returned a headset suggestion, two similar phones and no candidate for an unrelated strap. A separate run without a key exercised keyword fallback and manual review. |
| Local guest pages | Checked the carousel, room filters and availability handoff at 320, 360, 768, 1024 and 1440 px. Ten guest pages had no observed horizontal overflow at 360 and 1280 px. |

**Evidence limits.** These checks did not measure live model accuracy, verify delivery to an inbox or test physical handover. The screen captures come from the local production build with fictional data. The provider name, latency and score shown in the following screens come from a simulated run.

### Staff review in dark mode

![Midnight view of the simulated headset comparison and staff controls](screenshots/portals/review-midnight.png)

### AI History

![History of the simulated comparison with account and contact details masked](screenshots/portals/history.png)

See the [current walkthrough](../README.md#try-the-headset-case) and [four themes](../README.md#guest-and-staff-portals).

## Earlier revision checks

The remaining results and release checklist describe the earlier `submission-polish` branch based on `30e6130`. They record what was tested at that stage. Use the current checks above for the deployed interface.

### What the evaluator sees

1. Choose **Try Lost & Found Demo** on the Élaris homepage. Register a fresh evaluator. The separate account receives fictional records including headphones. Existing accounts receive no backfill. Sign out and return through /login.
2. In **Reports & AI**, create an Electronics report with fictional contact details, 10 December 2026, Reception and “Black over-ear Bluetooth headset in a hard zip case with a red ribbon tag.” Correct the location to “Reception desk” before analysis. The application retains the original values with the report and locks editing after analysis.
3. Compare the wireless headphones with the crimson tag in the lobby. Review the evidence, missing details and conflicts. The number expresses similarity only. Ask for an independent identifying detail before deciding ownership.
4. Open AI History, return to the same report and link it for verification only if appropriate. Reopen history to check the staff decision. A manual comparison uses a separate control. A guest claim, any required manager approval and an authorized staff handover remain separate steps.
5. Try the two black phones and an unrelated strap. A clarification asks a neutral question. No reliable match keeps the report open. A provider outage shows a separate keyword fallback label even when keywords produce zero candidates.

### Observed results

The test environment used Node 24, PostgreSQL 17, fictional data, a local Next.js production build and Chromium 158. The provider fixture returned predefined JSON and placeholder vectors. It exercised the application and supplied no independent evidence of model quality. The other run used no provider key.

| Check | Observed |
|---|---|
| Lint, TypeScript and production build | Passed |
| Unit tests | 16/16, including simulated provider errors, malformed JSON and recovery |
| Database tests | 3/3 covering contact isolation, release policy, candidate binding and quota concurrency |
| API integration | 10/10 keyless and 10/10 simulated, including cross-workspace denial, session persistence and clarification replies |
| Reservation and extended integration | 8/8 and 9/9 locally with fictional bookings |
| Desktop 1440×900 and touch emulation 360×800 with reduced motion on mobile | Completed the above journey in both modes. Keyboard entry worked. No horizontal overflow observed. Report actions were at least 44 pixels tall. Manager returned HTTP 403. |
| Selected automated accessibility checks | No axe WCAG 2.0/2.1 A or AA violations reported on the sampled home, registration, dashboard, review and history states. Manual assistive technology checks remain. |
| Simulated provider | One headset suggestion, two ambiguous phones and zero candidates for the strap. Staff confirmation appeared in history. |
| No key | Keyword comparison, manual link and history worked. All 30 synthetic evaluation cases declared fallback. No live AI score was calculated. |
| Upgrade rehearsal | Rebuilt the submitted schema through 012, verified a deliberately mismatched stay blocked 013 with P0013, rolled back the fixture and applied 013 and 014. Repeated setup succeeded. |
| Failed write rehearsal | A temporary constraint rejected a candidate insert. The workspace retained zero runs, candidates or usage rows. Removing the test constraint allowed a successful retry. |

## Repeat the automated checks

Use a disposable local database with btree_gist enabled or permission to create it. Configure the three local environment variables in the README. Keep all provider, payment, storage and email credentials out of these tests. Start with no accounts. Run the commands in a separate copy from any active dev server.

```bash
npm ci
npm run db:setup
npm run demo:seed
npm run lint
npm run test:all
npm run test:custody
npm run eval:ai
npm run build
npx tsc --noEmit
npm run test:integration
npm run test:reservations
```

For the extended integration suite, start the built site with npm run start on the loopback interface. Set BASE_URL to http://127.0.0.1:3000 in a second terminal and run npm run test:extreme. Use a fresh disposable database for each suite to reproduce this review. Never run seed or test commands against hotel data.

## Historical pre-deployment and academic checklist

- At that stage, the local branch had no verified isolated Vercel Preview. For future changes, confirm the target Neon project and preview variable scope. Use an empty preview database with fictional data.
- The original upgrade rehearsal covered migrations 013 and 014 from schema 012. Check the actual migration state before any upgrade. Do not repeat these migrations on an upgraded database. Avoid the development setup and seed scripts on production. Investigate any P0013 mismatch with the owner. Never guess a guest association. Review existing holds that now need a manager. Test manager approval, disputes, pickup and unlock in staging. Application authorization remains essential. This revision does not add database row-level security.
- Verify the configured provider and embeddings with v2.1 on an isolated deployment. Retrieval considers the newest 150 eligible items. Test older items, multilingual descriptions and unavailable embeddings. The [archived v2.0 evaluation](AI_PIPELINE_AND_EVALUATION.md) uses synthetic inputs. Both methods ranked the expected item first in 19/19 positive cases. The 7/19 keyword figure counts suggestions meeting the threshold. Neither establishes real-world accuracy.
- Confirm private uploads, delivery to an approved inbox, slow or offline behavior, actual phones and another browser. Until a message is received, describe the email flow as a walkthrough. Remove private identifiers from any public evidence, including report tokens, claim URLs, contact details and visible account fields.
- Check instructor approval and resubmission permission. Document five genuine interviews, usability sessions with five target users, and 20–50 independently labelled real examples with consent and de-identification. Collect five real live inputs plus invalid input and current device and network evidence. Update the report, slides, screenshots and AI-tool disclosure with verified results. Keep the 3–5 minute live demonstration on hold for the student's narration and approval.
