# Left-Behind Box — Viva Preparation & Academic Submission Guide

## 1. Key Architecture Decisions to Explain in Your Viva

1. **Why Next.js App Router + Neon PostgreSQL (Path A)?**
   - A single TypeScript project hosts both React Server/Client Components and Node.js API Route Handlers/Server Actions, eliminating CORS issues, keeping secrets server-side, and deploying natively to Vercel.
   - PostgreSQL (Neon) enforces strict data integrity (foreign keys, `btree_gist` non-overlapping room stay constraints, unique handover lock per item, transactional dispute locking) while storing cached semantic embeddings in `jsonb` (`found_items.embedding_json`).
2. **Why `workspace_id` Tenant Isolation + `sandbox` Role?**
   - The instructor requires anyone opening the live Vercel URL to register a new account and test every feature, while proving User B cannot access User A’s data (`TC-11`).
   - At the same time, real hotel staff records (`hotel-main`) must never be exposed to arbitrary public sign-ups.
   - Solution: Public `/register` creates a `sandbox` user with an isolated `workspace_id = 'user:<id>'` pre-loaded with fictional hotel sample items. Every query filters strictly by `workspace_id`, so evaluators test the complete app safely while hotel staff roles (`housekeeping`, `front_desk`, `manager`) remain completely protected.
3. **Walkthrough: Click to Database on AI Semantic Matching (7-Stage Pipeline)**
   - **Stage 1 (Input):** Staff clicks **Analyze with AI** on a lost report (`/reports` -> `POST /api/ai/match`).
   - **Stage 2 (Validate):** Server checks session, role (`canUseAiMatching`), workspace ownership, Zod input schema, daily user AI quota (`ai_usage_log`), SHA-256 cache (`ai_match_runs.input_hash`), and prompt-injection patterns.
   - **Stage 3 (Prepare / RAG):** Retrieves ONLY eligible in-custody found items for that workspace, hydrates cached embeddings, expands English/Urdu/Roman-Urdu synonyms and trigrams, strips private fields (no guest emails/shelves/tokens), and selects Top-12 candidates.
   - **Stage 4 (AI Model):** Centralized `lib/ai/provider.ts` calls Google Gemini (`gemini-3.5-flash-lite` + `gemini-embedding-001`, 768-dim vectors) with versioned prompt `v2.0` (`lib/ai/prompts.ts`), JSON mode, `25s` timeout, `2048` max tokens, and 1 bounded JSON-repair retry. (Note: `gemini-2.5-flash` returned HTTP 404 for new API keys, so `gemini-3.5-flash-lite` was verified and adopted.)
   - **Stage 5 (Verify):** Validates JSON against `aiMatchModelOutputSchema`, strips any hallucinated ID not in the authorized candidate set, checks `clarifyingQuestion` with `verifyClarifyingQuestionPrivacy` to prevent leaking hotel-only details or requesting PINs, enforces ambiguity detection (close scores within 15 points), enforces no-match floor (`< 45`), and enforces hotel release rules (manager review for passports/bank cards/sensitive; live unlock at pickup for phones/laptops).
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
