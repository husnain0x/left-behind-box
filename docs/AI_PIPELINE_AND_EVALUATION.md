# Left-Behind Box — Level 3 AI Pipeline, Evaluation & Viva Guide

## 1. Achieving Level 3 — Engineered AI

Per Section 12.1 of the semester project guide, **Level 1 (single unstructured chat wrapper)** is rejected, **Level 2 (structured JSON output)** is the minimum bar, and **Level 3 (Engineered AI)** is the target. Left-Behind Box implements **Level 3** by combining:

1. **Own Grounded Database (RAG):** Semantic matching retrieves ONLY eligible, authorized found-item records from the user’s PostgreSQL workspace (`archived_at IS NULL`, `donated_at IS NULL`, no handover recorded) using cached vector embeddings (`found_items.embedding_json`) combined with multilingual synonym & trigram retrieval (`lib/ai/retrieval.ts`).
2. **Mandatory 7-Stage Pipeline (`lib/ai/pipeline.ts`):**
   - **Stage 1 — Input:** Guest lost-item report (category, description, location, date, optional attributes) plus all prior guest clarification Q&A.
   - **Stage 2 — Validate:** Server-side session & role check, workspace ownership verification, Zod schema validation, per-user daily AI quota check (`ai_usage_log`), SHA-256 input-hash cache lookup, and prompt-injection detection.
   - **Stage 3 — Prepare:** Text normalization, English/Urdu/Roman-Urdu synonym expansion, lazy embedding generation & DB caching, hybrid Top-K candidate retrieval, and stripping of private fields (no guest emails, shelf codes, or tokens sent to the AI).
   - **Stage 4 — AI Model:** Centralized provider call (`lib/ai/provider.ts`) using versioned system prompt `v2.0` (`lib/ai/prompts.ts`) with JSON mode, `maxTokens: 1400`, `22s` timeout, bounded transient retry, and 1 strict schema-repair retry on malformed JSON.
   - **Stage 5 — Verify:** Zod output schema validation (`aiMatchModelOutputSchema`), anti-hallucination candidate ID allowlist check, deterministic privacy-leakage validator on `clarifyingQuestion`, ambiguity detection rule (close competing candidates within 15 points), no-match floor (`< 45`), hotel security policy enforcement (`verify_in_person_manager` for passports/bank cards/sensitive items; `verify_unlock_at_pickup` for phones/laptops), and ambiguity-resolution tracking across re-evaluation runs.
   - **Stage 6 — Store:** Persists full run metadata, prompt/model versions, ranked candidates, explanations, and staff feedback in `ai_match_runs` and `ai_match_candidates`.
   - **Stage 7 — Present:** Structured UI cards with estimated similarity ranking bars, matching/conflicting/missing attribute chips, privacy-safe clarification editor, versioned prior-run comparison, staff Confirm/Reject/Feedback buttons, and clearly labeled non-AI fallback when the provider is unavailable.
3. **History-Aware Re-Evaluation:** When a guest answers a clarifying question, the system preserves the previous analysis run (`parent_run_id`), re-runs matching with the new context, and computes `ambiguity_resolved`.

## 2. Centralized Provider Design (`lib/ai/provider.ts`)

All vendor-specific API code lives in **one file** (`lib/ai/provider.ts`), supporting switching providers via environment variables without changing business logic:

- `gemini` (Recommended free tier via Google AI Studio): `gemini-2.5-flash` + `gemini-embedding-001`
- `groq` (Free tier): `llama-3.3-70b-versatile` (paired with local multilingual semantic-lexical retrieval)
- `openai`: `gpt-4o-mini` + `text-embedding-3-small`
- `anthropic`: `claude-3-5-haiku-latest`

## 3. Evaluation Methodology (Section 12.5)

- **Evaluation Set (`scripts/ai-eval-dataset.mjs`):** 30 labeled **synthetic development test cases** (explicitly tagged `synthetic_dev_eval` — NOT presented as real user interviews or live hotel guest data) spanning:
  - Semantic paraphrases (4 cases, including the pitch’s `"phone plug with blue tape near reception"` ↔ `"White USB-C charger with blue strip, Lobby"`)
  - Misspellings & typos (4 cases)
  - Ambiguity detection with two similar black phones (2 cases)
  - Clarification reply & re-evaluation resolving ambiguity (2 cases)
  - Conflicting characteristics & no-match scenarios (4 cases)
  - Incomplete descriptions & wrong locations (3 cases)
  - High-value phone & sensitive passport policy checks (2 cases)
  - Prompt-injection & privacy-extraction attempts (4 cases)
  - Urdu script & Roman Urdu inputs (5 cases)
- **Execution command:** `npm run eval:ai` (writes JSON evidence to `docs/ai-evaluation-results.json`).

### Baseline Keyword Matching Results (Measured)
- **Pure Exact-Keyword Baseline Top-1 Accuracy:** `7/19 (37%)` on match cases (fails on synonyms like `"phone plug"`, misspellings like `"charjer"`, and Roman Urdu like `"bhoora chamre ka batwa"`).
- **Prompt Injection Detection (Deterministic Guard):** `3/3 (100%)` flagged.
- **Privacy Leakage Failures (After fixing neutral Accessories wording):** `0/30 (0%)`.
- **Live LLM Evaluation:** Pending live `AI_API_KEY` configuration; will be re-run and updated with actual measured Top-1, Top-3, Ambiguity, No-Match, and latency numbers once the AI provider key is configured.

## 4. Known Limitations

- Similarity scores (`0–100`) are estimated ranking indicators, not statistically calibrated ownership probabilities; staff must always inspect items and verify ownership.
- When `AI_API_KEY` is unconfigured or a provider quota is exhausted, the application degrades cleanly to a clearly labeled **Non-AI Lexical Fallback** mode so hotel staff can continue matching manually.
- Image-based visual similarity (comparing guest photos against staff photos) is not implemented in this version to minimize privacy risks and API cost; matching focuses on text descriptions and structured attributes.
- Resend claim emails remain restricted to the single approved `CLAIM_TEST_RECIPIENT` inbox during academic demonstration to prevent accidental emails to real addresses.

## 5. Academic Integrity & AI-Tool Usage Declaration (Section 19)

- **AI Coding Assistant Used:** Antigravity (Google DeepMind) was used during development to audit the repository, design and implement the Level 3 AI pipeline, workspace isolation, dashboard analytics, automated tests, and technical documentation.
- **Student Responsibility:** All code is organized cleanly by concern (`lib/ai/*`, `lib/validators.ts`, `app/api/*`, `components/*`), verified with automated tests and builds, and structured so the student can walk through every line during the viva.
- **No Fabricated Evidence:** Synthetic evaluation test cases are explicitly labeled as synthetic; real user interviews, five-user usability testing notes, instructor approval, and demo video recording must be performed personally by the student.
