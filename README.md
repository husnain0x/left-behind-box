# Élaris Hotels · Left-Behind Box

[Visit Élaris Hotels](https://left-behind-box.vercel.app/) · [Try the lost-and-found demo](https://left-behind-box.vercel.app/register) · [Guest sign-in](https://left-behind-box.vercel.app/guest/login) · [Staff sign-in](https://left-behind-box.vercel.app/login)

Élaris Hotels connects room reservations with a problem that often comes up after checkout. When a guest reports a missing item, **Left-Behind Box** helps staff compare the guest’s description with recovered belongings and verify ownership without publishing the hotel’s inventory.

**[▶ Watch the project demo · 3:45](https://left-behind-box.vercel.app/demo.html)** · [Read the project report](docs/PROJECT_REPORT.md) · [Download MP4](https://github.com/husnain0x/left-behind-box/raw/refs/heads/main/public/Elaris-Hotels-AI-Demo.mp4)

[![Watch the Élaris Hotels and Left-Behind Box demo](docs/screenshots/live-2026-12-20/home.jpg)](https://left-behind-box.vercel.app/demo.html)

[Browse the screenshot gallery](docs/screenshots/live-2026-12-20/README.md)

## Try a lost-item search

1. [Create an evaluator workspace](https://left-behind-box.vercel.app/register). It comes with fictional hotel records and is separate from guest and staff accounts.
2. Open **Reports & AI → Log a guest lost report**. Choose **Electronics**, use fictional contact details and enter **Reception** as the location.
3. Describe the item as *“Black over-ear Bluetooth headset in a hard zip case with a red ribbon tag.”*
4. Compare the report with the headphones found in the lobby. Review the matching details and gaps, then open **AI History** to see the recorded analysis.

A similarity score helps staff decide what to check next. Staff verify ownership before handover, and managers review restricted releases. If the AI provider is unavailable, the interface labels keyword results for manual review.

## How the hotel works

| Who | What they can do |
| --- | --- |
| Guests | [Browse rooms](https://left-behind-box.vercel.app/rooms), compare offers, check dates and manage bookings, digital passes and [lost-item reports](https://left-behind-box.vercel.app/report). |
| Housekeeping | Log recovered items with a description, location, storage shelf and optional private photo. |
| Front desk | Manage arrivals and departures, review lost reports, ask follow-up questions and record handovers. |
| Managers | Review sensitive claims, resolve disputes and manage custody holds. |

The [AI reservation concierge](https://left-behind-box.vercel.app/reserve?mode=ai) understands stay requests in English, Urdu and Roman Urdu. It recommends rooms from available inventory. The server calculates rates and discounts, and the guest confirms the booking. Front desk check-in and checkout create stay records that staff can use during lost-property reviews.

> Élaris is an academic demo with fictional rooms and simulated payments. Use fictional details and keep real payment credentials out of the demo.

## Run locally

The application uses Next.js 16, React 19, TypeScript, Tailwind CSS, Better Auth and PostgreSQL. Gemini is the default AI provider. Private photo storage and email use optional Vercel Blob and Resend integrations.

Use Node.js 24 and an empty local PostgreSQL database with permission to enable `btree_gist`.

```bash
git clone https://github.com/husnain0x/left-behind-box.git
cd left-behind-box
npm ci
```

Copy [`.env.example`](.env.example) to `.env.local`. Set `DATABASE_URL` to your local database, `BETTER_AUTH_URL` to `http://127.0.0.1:3000` and `BETTER_AUTH_SECRET` to a random value of at least 32 characters. Leave optional API keys blank to try the fallback workflow.

```bash
npm run db:setup
npm run dev
```

Open [the local demo](http://127.0.0.1:3000/register). Run `npm run lint` and `npm run test:all` for basic checks. Use a separate disposable database for the [integration tests](docs/REVISION_QA.md).

## Technical documentation

- [System architecture](docs/SYSTEM_DESIGN_AND_ARCHITECTURE.md) · [Reservations and pricing](docs/ELARIS_PROJECT_EXTREME.md)
- [AI matching and evaluation](docs/AI_PIPELINE_AND_EVALUATION.md) · [Reservation concierge evaluation](docs/ELARIS_HOTELS_ARCHITECTURE_AND_EVALUATION.md)
- [Revision and test results](docs/REVISION_QA.md) · [Viva and submission guide](docs/VIVA_AND_SUBMISSION_GUIDE.md)

The archived matching evaluation used synthetic examples and an earlier prompt. Both Gemini and keyword search ranked the expected item first in all 19 positive cases. The full batch passed 29 of 30 cases. These results do not establish real-world accuracy.

<details>
<summary>AI tool disclosure · Section 19</summary>

ChatGPT Work assisted with the evaluator interface, database and AI review, code revisions, testing and documentation. Antigravity (Google DeepMind) assisted with code auditing, AI pipeline engineering, UI components, automated testing and technical documentation.

</details>
