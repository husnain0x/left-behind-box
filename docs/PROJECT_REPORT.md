# Élaris Hotels and Left-Behind Box
## AI-assisted reservations and lost-property recovery

**Husnain Ajmal** · Full-stack AI project report · 20 December 2026

[Watch the narrated walkthrough](https://left-behind-box.vercel.app/demo.html) · [Explore the hotel](https://left-behind-box.vercel.app/) · [Try the matching demo](https://left-behind-box.vercel.app/register)

## 1. The problem

A guest calls reception after checkout. They remember leaving a Bluetooth headset in a hard case with a red ribbon. Housekeeping has already logged wireless headphones near the lobby. The two descriptions use different words for the object and location. A literal search can miss the connection. Publishing a catalogue of found property would give a false claimant details that staff need for verification.

Left-Behind Box addresses both problems. It helps authorized staff find likely candidates while keeping the inventory private. Élaris Hotels connects this workflow to reservations and recorded stays. The project uses fictional hotel data and simulated payments.

## 2. How the system works

| Stage | Action | Evidence or decision |
| --- | --- | --- |
| Plan a stay | A guest requests dates, occupancy and room preferences. | The booking service checks capacity, availability, rates and eligible offers. |
| Confirm and arrive | The guest confirms a booking and receives a digital pass. Front desk staff record actual arrival and departure. | A stay record can support a later search. It cannot establish item ownership by itself. |
| Record a find | Housekeeping logs the object, location, storage shelf and optional private photo. | Staff can locate the physical item during review. |
| Report a loss | The guest describes the missing item independently and keeps a private tracking link. | The report supplies details that staff can compare with the private record. |
| Investigate | Front desk staff assess suggested matches, missing details and conflicts. | Staff may request clarification, keep the report open or link an item for verification. |
| Resolve | Staff verify ownership. Managers review restricted releases and disputes. | An authorized person records the handover or keeps the item in custody. |

## 3. Where AI is implemented

### Reservation concierge

The [concierge](../lib/reservations/ai-engine.ts) extracts dates, guest counts and preferences from English, Urdu or Roman Urdu requests. For example, “a quiet room for two adults, starting 10 January for two nights” combines a capacity requirement with a preference. The assistant can ask for missing dates. The [reservation service](../lib/reservations/engine.ts) filters eligible rooms, and the [pricing engine](../lib/pricing/engine.ts) calculates charges. The model explains the trade-offs among available options. The guest confirms the booking.

### Lost-property matching

1. **Validate the report.** The server checks session, role, workspace, input and usage limits before analysis.
2. **Retrieve candidates.** [Retrieval](../lib/ai/retrieval.ts) combines lexical matching with embeddings when available. Embeddings represent text numerically so similar descriptions can be compared across wording differences. The current retrieval window covers up to 150 recent eligible items.
3. **Compare evidence.** The [AI pipeline](../lib/ai/pipeline.ts) sends a shortlist with private fields removed to the configured provider. Gemini can explain similarities, conflicting details and gaps.
4. **Check the response.** The server validates the output and rejects identifiers outside the shortlist. It checks questions for disclosure of hidden details. A similarity score does not establish ownership.
5. **Review and record.** Staff can review previous runs and feedback in AI History. A clarification can trigger a new comparison. If the provider fails, the interface identifies keyword results for manual review.

In the headphones example, the ribbon is a stronger clue than the shared word “black.” If two cases still fit, staff can ask “What else was inside the case?” This keeps the expected answer private. If the evidence remains inconclusive, the report stays open.

## 4. Architecture and privacy

The Next.js application uses React and TypeScript for the guest and operations interfaces. Server routes and actions apply validation and role checks. PostgreSQL stores bookings, stays, item records, claims and AI history. The [role definitions](../lib/staff-roles.ts) distinguish housekeeping, front desk, manager and evaluator access. Evaluators receive a separate workspace seeded with fictional records.

Private photo storage and allowlisted email delivery are optional integrations. The payment flow demonstrates checkout without requiring real card details. Staff credentials, claim tokens and private contact details should stay out of public demonstrations.

## 5. Evaluation and limitations

The [archived Gemini evaluation](ai-evaluation-results.json) used 30 synthetic development cases and prompt v2.0. It predates the v2.1 matching prompt.

| Measure | Archived result |
| --- | --- |
| Cases passing the evaluation | 29 of 30, with one explicitly labeled fallback |
| Expected item ranked first | 19 of 19 for both keyword search and Gemini |
| Correct suggestions under each method’s decision rule | 7 of 19 for keywords and 19 of 19 for Gemini |
| No-match detection | 4 of 4 |
| Ambiguity detection | 3 of 3 |
| Security and privacy cases | 3 of 4 |

The keyword method required a score of at least 45 to suggest a match. Gemini used a different decision rule. Both ranked the correct item first equally often, so this comparison cannot establish a ranking improvement. The synthetic sample also cannot predict real hotel recovery rates.

The [local revision checks](REVISION_QA.md) recorded 16 passing unit tests, 3 database tests, 8 reservation tests and 9 extended integration tests. API tests passed in both keyless and simulated-provider modes. These checks exercise software behavior. The simulated provider returned predefined answers, so those checks do not measure model quality.

The next evaluation should include older inventory outside the current retrieval window, independently labeled multilingual cases, and observed staff decisions. Useful outcomes include time to locate the correct record, incorrect links and reports that staff correctly leave unresolved.

## 6. Reproduce the walkthrough

Open the [evaluator registration page](https://left-behind-box.vercel.app/register) and create an isolated workspace with fictional details. In **Reports & AI**, enter the headset description above under Electronics and use Reception as the location. Compare the evidence with the lobby record and inspect AI History. Repeat with two similar black phones to explore ambiguity.

The video uses AI narration, public website captures and labeled earlier dashboard screenshots. Its fictional example illustrates the workflow. For development setup and AI-tool disclosures, see the [README](../README.md).
