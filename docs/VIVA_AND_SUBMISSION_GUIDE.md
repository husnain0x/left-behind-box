# Left-Behind Box — Viva Preparation & Academic Submission Guide

## 1. Key Architecture Decisions to Explain in Your Viva

1. **Why Next.js App Router + Neon PostgreSQL (Path A)?**
   - A single TypeScript project hosts both React Server/Client Components and Node.js API Route Handlers/Server Actions, eliminating CORS issues, keeping secrets server-side, and deploying natively to Vercel.
   - PostgreSQL (Neon) enforces strict data integrity (foreign keys, `btree_gist` non-overlapping room stay constraints, unique handover lock per item, transactional dispute locking) while storing cached semantic embeddings in `jsonb` (`found_items.embedding_json`).
2. **Why `workspace_id` Tenant Isolation + `sandbox` Role?**
   - Demonstrate the [evaluator walkthrough](../README.md#try-the-headset-case) in a fresh workspace. Integration test `TC-07` checks isolation between accounts and denial of Manager access.
   - At the same time, real hotel staff records (`hotel-main`) must never be exposed to arbitrary public sign-ups.
   - Public `/register` creates a `sandbox` account with its own workspace and fictional sample items. The server scopes records by workspace and checks role permissions. If the instructor requires a pre-created test login under section 16.1, arrange access privately using a dedicated evaluator account. Keep credentials out of the repository.
3. **Walkthrough: Click to Database on AI Semantic Matching (7-Stage Pipeline)**
   - **Stage 1 (Input):** Staff clicks **Analyze with AI** on a lost report (`/reports` -> `POST /api/ai/match`).
   - **Stage 2 (Validate):** Server checks session, role (`canUseAiMatching`), workspace ownership, Zod input schema, daily user AI quota (`ai_usage_log`), SHA-256 cache (`ai_match_runs.input_hash`), and prompt-injection patterns.
   - **Stage 3 (Prepare / RAG):** Retrieves ONLY eligible in-custody found items for that workspace, hydrates cached embeddings, expands English/Urdu/Roman-Urdu synonyms and trigrams, strips private fields (no guest emails/shelves/tokens), and selects Top-12 candidates.
   - **Stage 4** uses the centralized provider, prompt v2.1 and validated JSON. The archived Gemini run used v2.0. Both methods ranked the correct item first on all 19 positive synthetic examples. The keyword threshold accepted seven.
   - **Stage 5** checks evidence. The server rejects unknown candidate IDs and checks questions for sensitive content. An empty list or best score below 40 forces no reliable match. Scores from 40 through 44 indicate insufficient detail. Two scores of at least 50 within 15 points trigger clarification. Linking a suggestion requires a pending candidate scoring at least 50 on the latest unambiguous suggested run with no unanswered question. Manager approval covers sensitive or high-value items, phones, laptops, bank cards and passports. Devices also require an unlock demonstration at pickup.
   - **Stage 6 (Store):** Inserts versioned rows into `ai_match_runs`, `ai_match_candidates`, and `ai_usage_log`.
   - **Stage 7 (Present):** Renders structured candidate cards, attribute chips, clarification workflow, and staff Confirm/Reject/Helpful feedback controls.
4. **What happens if the AI returns invalid JSON or the API is down?**
   - Malformed JSON triggers 1 strict schema-repair retry. If still invalid, or if the provider times out, hits rate limits, or has no API key, the pipeline degrades cleanly to a clearly labeled **Non-AI Lexical Fallback** mode (`mode: "manual_fallback"`), preserving the full manual matching workflow without crashing or faking AI results.
5. **Where is input validated and ownership checked?**
   - Input validation: `lib/validators.ts` (Zod v4 schemas) + `lib/item-safety.ts` (blocks PINs, passwords, card/passport numbers, wallet contents, non-secure passport shelves).
   - Ownership & authorization: `lib/staff-session.ts` (`getStaff`/`requireStaff`) + `lib/staff-roles.ts` + `WHERE workspace_id = $2` on every item, report, photo, label, AI run, and feedback query.

## 2. Academic Deliverables Requiring Personal Student Participation

The following deliverables from Section 16 & Appendix B of the instructor’s guide **cannot** be fabricated by AI and must be completed personally by you before final submission:

1. **Real User Interviews (Stage 1, Step 3):** Conduct and record genuine interviews with at least 5 real target users (e.g., hotel receptionists, hostel wardens, front-desk staff, or guests who lost items) and include their real quotes in your proposal/report.
2. **Real Usability Testing with 5 Target Users (Section 14):** Observe 5 real users using the live Vercel URL, take notes on where they hesitate or get confused, and log any UX tweaks you make afterward.
3. **Instructor Proposal Approval (Section 8):** Confirm your written proposal approval from your instructor.
4. **3–5 Minute Demo Video (Section 16.3):** Record your screen and voice walking through the live Vercel URL (problem & real interview quote → sign-up, live AI workflow, ambiguity clarification, history, dashboard, error handling → architecture & measured evaluation → limitations).
5. **Final Report PDF & Presentation Slides (Section 16.2 & 16.4):** Compile the technical docs in `/docs/` together with your real interview/usability findings into your final PDF report and slides, and prepare for live viva code edits.
