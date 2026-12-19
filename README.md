# Left-Behind Box · Élaris Hotels

AI helps hotel staff compare lost reports with items in custody, explain the evidence and decide what to verify before returning an item.

**[Try Lost & Found Demo](https://left-behind-box.vercel.app/register)** · [Live Élaris website](https://left-behind-box.vercel.app/) · [Staff and evaluator sign-in](https://left-behind-box.vercel.app/login) · [Report a lost item](https://left-behind-box.vercel.app/report)

A guest remembers a **Bluetooth headset with a red ribbon at reception**. Housekeeping logged **wireless headphones with a crimson tag in the lobby**. The descriptions sound similar. What could the guest tell the front desk that only the owner would know?

> **Example from the local build.** The hotel and records are fictional. A simulated provider supplied the 84% similarity score and explanation. The score cannot establish ownership. Only authorized staff can approve handover.

![Reports and AI comparing the headset report and found headphones, with evidence, a missing brand and model, and staff controls](docs/screenshots/portals/review-cobalt.png)

## Try the headset case

1. Open **Try Lost & Found Demo** and [create an evaluator account](https://left-behind-box.vercel.app/register). Each new account gets a separate workspace with fictional items. Older workspaces may lack the headphones. Return through [sign-in](https://left-behind-box.vercel.app/login) with the credentials you chose. Guest registration and room booking are separate.
2. Open **Reports & AI → Log a guest lost report**. Use fictional contact details and the example below. To try draft corrections, change the location to *Reception desk* before analysis.
3. Select **Analyze with AI**. Review **Why it matched**, **What’s missing** and **Next staff action**. Compare the descriptions and ask the guest to describe the case without revealing the stored details.
4. Open **AI History** and return to the report. If the evidence supports further verification, link the suggested item. Otherwise reject the suggestion or ask for clarification. Reopen history to see the recorded decision. **Linking starts verification.** Claims, manager review when required, and physical handover are separate steps.

| Field | Example |
| --- | --- |
| Category | Electronics |
| Lost on | 10 December 2026 |
| Location | Reception |
| Description | Black over-ear Bluetooth headset in a hard zip case with a red ribbon tag. |

### What if the answer is uncertain?

| Situation | What staff should do |
| --- | --- |
| Two similar black phones | Ask a neutral question, then review the new analysis alongside the original run. |
| No reliable match, such as an unrelated woven camera strap | Keep the report open and check again when new items arrive. |
| Provider unavailable | Look for the keyword fallback label. Compare records manually, even if there are zero keyword results. |

## Guest and staff portals

Élaris Hotels is the fictional setting for Left-Behind Box. Guests can [explore rooms](https://left-behind-box.vercel.app/rooms), [request a stay](https://left-behind-box.vercel.app/reserve), report a loss and [check its status](https://left-behind-box.vercel.app/report/status). The guest website and staff portal remember light or dark mode independently in the browser.

| Guest · Mountain collection, light | Guest · Heritage collection, dark |
| --- | --- |
| ![Daylight mountain chalet and the demo entry below the date selector](docs/screenshots/portals/mountain.jpg) | ![Heritage courtyard at night with the same demo entry](docs/screenshots/portals/heritage.jpg) |
| [View at 360 px](docs/screenshots/portals/mountain-mobile.jpg) | [View at 360 px](docs/screenshots/portals/heritage-mobile.jpg) |

| Staff · Cobalt, light | Staff · Midnight, dark |
| --- | --- |
| ![Light dashboard with activity and custody metrics](docs/screenshots/portals/dashboard-cobalt.png) | ![Dark dashboard with the same fictional workspace](docs/screenshots/portals/dashboard-midnight.png) |

- **Housekeeping** records recovered items, distinguishing features and shelf locations. Private photos are available when storage is configured.
- **Front desk** reviews reports, follows up with guests, checks claims and records authorized pickups or shipments.
- **Managers** review high-value or sensitive releases, disputes and custody holds. Evaluator accounts have no Manager access.

[Registration screen](docs/screenshots/portals/register.jpg) · [Dark review and AI History with simulated results](docs/REVISION_QA.md#current-portal-checks)

## How matching works

```mermaid
flowchart TD
    A[Staff submits a report] --> B[Next.js API · session, role and workspace checks]
    B --> C[Retrieve eligible items]
    D[(Neon PostgreSQL)] -->|Items in custody| C
    C --> E{Provider available?}
    E -->|Yes| F[Gemini compares descriptions]
    F --> G[Validate IDs, evidence and clarification]
    E -->|No| H[Label keyword fallback]
    G -->|Invalid after retry| H
    G -->|Verified output| I[Save run and candidates]
    H --> I
    I --> D
    I --> J[Reports and AI History]
    J --> K{Staff decision}
    K -->|Ask for details| L[Guest clarification]
    L --> C
    K -->|Reject| M[Keep report open]
    K -->|Link for verification| N[Claim checks and required approvals]
```

1. The [match endpoint](app/api/ai/match/route.ts) checks permissions and input. The [pipeline](lib/ai/pipeline.ts) applies quota, cache and input guards.
2. [Retrieval](lib/ai/retrieval.ts) combines English, Urdu and Roman Urdu terms with embeddings when available. It searches the newest 150 eligible items in the workspace. The model receives a shortlist without private contact or shelf fields.
3. The [provider adapter](lib/ai/provider.ts) uses the Gemini API by default with `gemini-3.5-flash-lite` and `gemini-embedding-001`. [Prompt v2.1](lib/ai/prompts.ts) requests structured output. [Server checks](lib/ai/guards.ts) help filter unknown items and unsafe questions. The application distinguishes ambiguity, no reliable match and unavailable AI.
4. PostgreSQL retains runs, candidates and usage records. Staff can inspect previous results, give feedback and review the evidence behind a suggestion.

The separate [reservation assistant](lib/reservations/ai-engine.ts) interprets stay preferences. The booking engine checks availability in PostgreSQL and asks the guest to confirm. Hosted checkout is a sandbox feature.

### Evaluation and limits

The [archived Gemini run](docs/ai-evaluation-results.json) passed **29 of 30 synthetic cases** with prompt v2.0. EV-25 used fallback. Both keyword retrieval and Gemini ranked the expected item first in all 19 positive cases. Seven keyword scores met the 45-point threshold, while Gemini suggested the expected item in all 19. Those rules differ. This run establishes neither a ranking improvement nor real hotel accuracy for v2.1.

See the [evaluation method](docs/AI_PIPELINE_AND_EVALUATION.md) and [release checks](docs/REVISION_QA.md) for evidence and limitations.

## Run locally

Use Node.js 24, npm and an empty local PostgreSQL database with permission to enable `btree_gist`. The tested database version was 17. Keep production credentials and hotel data out of local development.

1. Clone the project and install the locked dependencies.

   ```bash
   git clone https://github.com/husnain0x/left-behind-box.git
   cd left-behind-box
   npm ci
   ```

2. Use [.env.example](.env.example) as a reference. Create an untracked `.env.local` with `DATABASE_URL` pointing to your disposable database, `BETTER_AUTH_URL=http://127.0.0.1:3000` and a fresh `BETTER_AUTH_SECRET` of at least 32 characters. Leave provider keys unset to use keyword fallback. For Gemini, configure `AI_API_KEY` only on the server. Storage, mail and payment keys are optional for this walkthrough.
3. Initialize the **local** database and start the app.

   ```bash
   npm run db:setup
   npm run dev -- --hostname 127.0.0.1
   ```

4. Open [localhost](http://127.0.0.1:3000/) and register a new evaluator. Registration [creates the fictional items](lib/workspace-seed.ts). Automated suites use a separate empty database. Follow the [test setup](docs/REVISION_QA.md#repeat-the-automated-checks) before creating any accounts there.

## Implementation and credits

- **Application** · Next.js 16 App Router, React 19, TypeScript, Tailwind CSS, Radix UI, shadcn/ui and Lucide.
- **Server and storage** · Better Auth, Zod, PostgreSQL via `pg` on Neon, Vercel hosting, private Vercel Blob, Sharp, QRCode and Resend with demo recipient restrictions.
- **Data and artwork** · The evaluator records and development cases are fictional. Hotel and headset illustrations include AI-generated artwork. The screenshots show the local application with demo data.
- **Development assistance** · Antigravity assisted with implementation, AI workflows, testing and technical documentation. ChatGPT Work assisted with interface revisions, database and AI review, testing and documentation.

[System design](docs/SYSTEM_DESIGN_AND_ARCHITECTURE.md) · [Hotel architecture](docs/ELARIS_HOTELS_ARCHITECTURE_AND_EVALUATION.md) · [Security tests](docs/TEST_RESULTS_AND_SECURITY.md) · [Viva guide](docs/VIVA_AND_SUBMISSION_GUIDE.md)
