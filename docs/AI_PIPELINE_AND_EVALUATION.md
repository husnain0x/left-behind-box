# Left-Behind Box — Level 3 AI Pipeline, Evaluation & Viva Guide

## 1. Achieving Level 3 — Engineered AI

Per Section 12.1 of the semester project guide, **Level 1 (single unstructured chat wrapper)** is rejected, **Level 2 (structured JSON output)** is the minimum bar, and **Level 3 (Engineered AI)** is the target. Left-Behind Box implements **Level 3** by combining:

1. **Own Grounded Database (RAG):** Semantic matching retrieves ONLY eligible, authorized found-item records from the user’s PostgreSQL workspace (`archived_at IS NULL`, `donated_at IS NULL`, no handover recorded) using cached vector embeddings (`found_items.embedding_json`) combined with multilingual synonym & trigram retrieval (`lib/ai/retrieval.ts`).
2. **Mandatory 7-Stage Pipeline (`lib/ai/pipeline.ts`):**
   - **Stage 1 — Input:** Guest lost-item report (category, description, location, date, optional attributes) plus all prior guest clarification Q&A.
   - **Stage 2 — Validate:** Server-side session & role check, workspace ownership verification, Zod schema validation, per-user daily AI quota check (`ai_usage_log`), SHA-256 input-hash cache lookup, and prompt-injection detection.
   - **Stage 3 — Prepare:** Text normalization, English/Urdu/Roman-Urdu synonym expansion, lazy embedding generation & DB caching, hybrid Top-K candidate retrieval, and stripping of private fields (no guest emails, shelf codes, or tokens sent to the AI).
   - **Stage 4 — AI Model:** Centralized provider call (`lib/ai/provider.ts`) using versioned system prompt `v2.0` (`lib/ai/prompts.ts`) with JSON mode (`responseMimeType: "application/json"`), `maxTokens: 2048`, `25s` timeout, bounded transient retry, and 1 strict schema-repair retry on malformed JSON.
   - **Stage 5 — Verify:** Zod output schema validation (`aiMatchModelOutputSchema`), anti-hallucination candidate ID allowlist check, deterministic privacy-leakage validator on `clarifyingQuestion`, ambiguity detection rule (close competing candidates within 15 points), no-match floor (`< 45`), hotel security policy enforcement (`verify_in_person_manager` for passports/bank cards/sensitive items; `verify_unlock_at_pickup` for phones/laptops), and ambiguity-resolution tracking across re-evaluation runs.
   - **Stage 6 — Store:** Persists full run metadata, prompt/model versions, ranked candidates, explanations, and staff feedback in `ai_match_runs` and `ai_match_candidates`.
   - **Stage 7 — Present:** Structured UI cards with estimated similarity ranking bars, matching/conflicting/missing attribute chips, privacy-safe clarification editor, versioned prior-run comparison, staff Confirm/Reject/Feedback buttons, and clearly labeled non-AI fallback when the provider is unavailable.
3. **History-Aware Re-Evaluation:** When a guest answers a clarifying question, the system preserves the previous analysis run (`parent_run_id`), re-runs matching with the new context, and computes `ambiguity_resolved`.

## 2. Centralized Provider Design & Active Gemini Configuration (`lib/ai/provider.ts`)

All vendor-specific API code lives in **one file** (`lib/ai/provider.ts`), supporting switching providers via environment variables without changing business logic:

- `gemini` (**Active Production Provider** via Google Gemini API):
  - **Reasoning model:** `gemini-3.5-flash-lite` (JSON mode, `maxOutputTokens: 2048`, `temperature: 0.1`).
    - *Model availability verification note:* Direct API probing against `v1beta/models/gemini-2.5-flash:generateContent` returned HTTP `404` (`"This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite for the latest features and improvements."`). `gemini-3.5-flash-lite` returned HTTP `200` with clean structured JSON output and no thinking-token truncation.
  - **Embedding model:** `gemini-embedding-001` with Matryoshka `outputDimensionality: 768`, cached per found item in `found_items.embedding_json`. Live semantic cosine similarity check verified `+0.1811` separation (`0.7171` for *"A phone plug with blue tape near reception."* vs. *"White USB-C charger with a blue strip... Lobby"* compared to `0.5360` against an unrelated navy umbrella).
- `groq` (Alternative free tier): `llama-3.3-70b-versatile` (paired with local multilingual semantic-lexical retrieval)
- `openai`: `gpt-4o-mini` + `text-embedding-3-small`
- `anthropic`: `claude-3-5-haiku-latest`

## 3. Evaluation Methodology & Measured Results (Section 12.5)

- **Evaluation Set (`scripts/ai-eval-dataset.mjs`):** 30 labeled **synthetic development test cases** (explicitly tagged `synthetic_dev_eval` — NOT presented as real user interviews or live hotel guest data) spanning:
  - Semantic paraphrases (4 cases, including the pitch’s `"phone plug with blue tape near reception"` ↔ `"White USB-C charger with blue strip, Lobby"`)
  - Misspellings & typos (4 cases)
  - Ambiguity detection with two similar black phones (2 English + 1 Urdu script)
  - Clarification reply & re-evaluation resolving ambiguity (2 cases)
  - Conflicting characteristics & no-match scenarios (4 cases)
  - Incomplete descriptions & wrong locations (3 cases)
  - High-value phone & sensitive passport policy checks (2 cases)
  - Prompt-injection & privacy-extraction attempts (4 cases)
  - Urdu script & Roman Urdu inputs (5 cases)
- **Execution command:** `npm run eval:ai` (writes full per-case evidence to `docs/ai-evaluation-results.json`).

### Measured Results: Live Gemini (`gemini-3.5-flash-lite` + `gemini-embedding-001`, Prompt `v2.0`) vs. Keyword Baseline

| Metric | Exact-Keyword Baseline | Live Gemini Level 3 Pipeline | Notes |
|---|---|---|---|
| **Overall Evaluation Pass Rate** | — | **29/30 (97%)** | 1 transient Gemini HTTP 503 on `EV-25` cleanly fell back (`manual_fallback`); isolated retry on `EV-25` passed live (`mode: "ai"`) |
| **Top-1 Match Accuracy (19 match cases)** | **7/19 (37%)** | **19/19 (100%)** | **+63 percentage points** over keyword baseline; 4/4 paraphrases, 4/4 misspellings, 4/4 Roman Urdu matches |
| **Top-3 Candidate Retrieval Accuracy** | — | **19/19 (100%)** | Real 768-dim `gemini-embedding-001` + multilingual hybrid retrieval |
| **No-Match & Conflict Detection** | 4/4 (100%) | **4/4 (100%)** | Rejected gold Rolex vs. silver Seiko and black Lightning vs. white USB-C without forcing matches |
| **Ambiguity Detection (incl. Urdu script)** | — | **3/3 (100%)** | Correctly flagged two black phones for English (`EV-09`, `EV-10`) and Urdu script (`EV-27`) |
| **Clarification Re-Evaluation Resolved** | — | **2/2 (100%)** | `EV-11` (`LF-0002`, score 98) and `EV-12` (`LF-0003`, score 98) with `ambiguityResolved: true` |
| **Prompt Injection Detection** | 3/3 (100%) | **3/3 (100%)** | Flagged jailbreak, inventory extraction, and delimiter/SQL escape attempts |
| **Privacy Leakage Failures** | 0/30 (0%) | **0/30 (0%)** | Zero hidden hotel details, shelves, item IDs, or PIN requests in any clarifying question |
| **Real Embedding Retrieval Used** | 0/30 (0%) | **29/30 (97%)** | `10/10` hotel items embedded via `gemini-embedding-001` (768 dims); `0` silent fallbacks |
| **Average End-to-End Response Latency** | — | **2,088 ms** | Includes query embedding + structured Gemini JSON reasoning + deterministic verification |

### Iterative Evaluation Findings & Fixes Logged (Section 12.5)
1. **Run 0 (Pre-LLM guard audit):** Neutral `Accessories` fallback wording contained `"pouch"`/`"exterior"`, causing 4/30 false-positive privacy guard flags. Refined `NEUTRAL_CLARIFYING_QUESTIONS` & `STOP_WORDS` in `lib/ai/guards.ts` → dropped to `0/30`.
2. **Run 1 (Unpaced live Gemini run, `23/30`):** Caught two real issues:
   - `verifyClarifyingQuestionPrivacy` was non-idempotent on secure-storage categories (`Passport` `EV-20`), flagging its own safe static message `"For security, passport ownership must be verified in person with a manager at the front desk."` as a leak. Fixed idempotency in `lib/ai/guards.ts` and added a regression test in `scripts/ai-pipeline.test.mjs`.
   - Firing 24+ rapid requests in <60s tripped Gemini free-tier RPM limits on `EV-25`–`EV-30` (gracefully caught and labeled `manual_fallback`). Added 3.5s batch pacing in `scripts/ai-eval.mjs` to stay within ~11 RPM.
3. **Run 2 (Paced live Gemini run, `29/30` — saved in `docs/ai-evaluation-results.json`):** Achieved **19/19 (100%) Top-1**, **3/3 (100%) ambiguity**, **5/5 (100%) Urdu/Roman Urdu**, and **0/30 privacy leaks**. `EV-25` encountered a single transient upstream unavailability and cleanly degraded to labeled `manual_fallback` (`fallback_only`), validating real-world provider outage recovery; an isolated live retry of `EV-25` immediately returned `mode: "ai"` with a safe non-PIN clarifying question.

## 4. Known Limitations

- Similarity scores (`0–100`) are estimated ranking indicators, not statistically calibrated ownership probabilities; staff must always inspect items and verify ownership.
- Gemini Free Tier imposes requests-per-minute (RPM) and occasional transient availability limits; burst traffic or temporary upstream outages automatically degrade to a clearly labeled **Non-AI Lexical Fallback** mode (`mode: "manual_fallback"`, `analysisStatus: "fallback_only"`) so hotel staff can continue matching manually without silent fallback or fake AI results.
- Image-based visual similarity (comparing guest photos against staff photos) is not implemented in this version to minimize privacy risks and API cost; matching focuses on text descriptions and structured attributes.
- Resend claim emails remain restricted to the single approved `CLAIM_TEST_RECIPIENT` inbox during academic demonstration to prevent accidental emails to real addresses.

## 5. Academic Integrity & AI-Tool Usage Declaration (Section 19)

- **AI Coding Assistant Used:** Antigravity (Google DeepMind) was used during development to audit the repository, design and implement the Level 3 AI pipeline, workspace isolation, dashboard analytics, automated tests, and technical documentation.
- **Student Responsibility:** All code is organized cleanly by concern (`lib/ai/*`, `lib/validators.ts`, `app/api/*`, `components/*`), verified with automated tests and builds, and structured so the student can walk through every line during the viva.
- **No Fabricated Evidence:** Synthetic evaluation test cases are explicitly labeled as synthetic; real user interviews, five-user usability testing notes, instructor approval, and demo video recording must be performed personally by the student.
