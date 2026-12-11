import "server-only";

export type AiProviderName = "gemini" | "openai" | "groq" | "anthropic";

export interface AiProviderConfig {
  configured: boolean;
  provider: AiProviderName;
  apiKey: string;
  model: string;
  embeddingModel: string | null;
  baseUrl: string;
}

export interface AiJsonCallResult {
  rawText: string;
  parsed: unknown;
  provider: AiProviderName;
  model: string;
  usage: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  } | null;
}

export interface AiEmbeddingResult {
  vector: number[];
  model: string;
}

export class AiProviderError extends Error {
  readonly code: "NOT_CONFIGURED" | "TIMEOUT" | "RATE_LIMITED" | "UPSTREAM_ERROR" | "INVALID_JSON";
  readonly retryable: boolean;

  constructor(
    message: string,
    code: AiProviderError["code"],
    retryable = false,
  ) {
    super(message);
    this.name = "AiProviderError";
    this.code = code;
    this.retryable = retryable;
  }
}

const DEFAULT_MODELS: Record<AiProviderName, { chat: string; embedding: string | null; baseUrl: string }> = {
  gemini: {
    chat: "gemini-3.5-flash-lite",
    embedding: "gemini-embedding-001",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
  },
  openai: {
    chat: "gpt-4o-mini",
    embedding: "text-embedding-3-small",
    baseUrl: "https://api.openai.com/v1",
  },
  groq: {
    chat: "llama-3.3-70b-versatile",
    embedding: null,
    baseUrl: "https://api.groq.com/openai/v1",
  },
  anthropic: {
    chat: "claude-3-5-haiku-latest",
    embedding: null,
    baseUrl: "https://api.anthropic.com/v1",
  },
};

function detectProvider(): { provider: AiProviderName; apiKey: string } {
  const explicit = (process.env.AI_PROVIDER ?? "").trim().toLowerCase();
  const genericKey = (process.env.AI_API_KEY ?? "").trim();

  if (explicit === "gemini" || explicit === "openai" || explicit === "groq" || explicit === "anthropic") {
    const providerKey =
      explicit === "gemini"
        ? genericKey || (process.env.GEMINI_API_KEY ?? "").trim()
        : explicit === "openai"
          ? genericKey || (process.env.OPENAI_API_KEY ?? "").trim()
          : explicit === "groq"
            ? genericKey || (process.env.GROQ_API_KEY ?? "").trim()
            : genericKey || (process.env.ANTHROPIC_API_KEY ?? "").trim();
    return { provider: explicit, apiKey: providerKey };
  }

  if ((process.env.GEMINI_API_KEY ?? "").trim()) {
    return { provider: "gemini", apiKey: process.env.GEMINI_API_KEY!.trim() };
  }
  if ((process.env.GROQ_API_KEY ?? "").trim()) {
    return { provider: "groq", apiKey: process.env.GROQ_API_KEY!.trim() };
  }
  if ((process.env.OPENAI_API_KEY ?? "").trim()) {
    return { provider: "openai", apiKey: process.env.OPENAI_API_KEY!.trim() };
  }
  if ((process.env.ANTHROPIC_API_KEY ?? "").trim()) {
    return { provider: "anthropic", apiKey: process.env.ANTHROPIC_API_KEY!.trim() };
  }
  if (genericKey) {
    if (genericKey.startsWith("AIza") || genericKey.startsWith("AQ.")) return { provider: "gemini", apiKey: genericKey };
    if (genericKey.startsWith("gsk_")) return { provider: "groq", apiKey: genericKey };
    if (genericKey.startsWith("sk-ant-")) return { provider: "anthropic", apiKey: genericKey };
    return { provider: "openai", apiKey: genericKey };
  }

  return { provider: "gemini", apiKey: "" };
}

export function getAiProviderConfig(): AiProviderConfig {
  const { provider, apiKey } = detectProvider();
  const defaults = DEFAULT_MODELS[provider];
  const model = (process.env.AI_MODEL ?? "").trim() || defaults.chat;
  const embeddingModelEnv = (process.env.AI_EMBEDDING_MODEL ?? "").trim();
  const embeddingModel =
    embeddingModelEnv === "none"
      ? null
      : embeddingModelEnv || defaults.embedding;
  const baseUrl = ((process.env.AI_BASE_URL ?? "").trim() || defaults.baseUrl).replace(/\/+$/, "");

  return {
    configured: Boolean(apiKey),
    provider,
    apiKey,
    model,
    embeddingModel,
    baseUrl,
  };
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new AiProviderError("Model response did not contain a JSON object.", "INVALID_JSON", true);
  }
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    throw new AiProviderError("Model response contained malformed JSON.", "INVALID_JSON", true);
  }
}

async function fetchWithBoundedRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  maxRetries = 1,
): Promise<Response> {
  let attempt = 0;
  while (true) {
    try {
      const response = await fetch(url, {
        ...init,
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.ok) return response;

      const retryable = response.status === 429 || response.status >= 500;
      if (retryable && attempt < maxRetries) {
        attempt += 1;
        const retryAfter = Number(response.headers.get("retry-after") ?? "0");
        const delayMs = Math.min(2500, Math.max(400, retryAfter > 0 ? retryAfter * 1000 : 600 * attempt));
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }

      if (response.status === 429) {
        throw new AiProviderError("AI provider rate limit or quota reached.", "RATE_LIMITED", false);
      }
      throw new AiProviderError(`AI provider returned HTTP ${response.status}.`, "UPSTREAM_ERROR", false);
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      const isTimeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      if (attempt < maxRetries) {
        attempt += 1;
        await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
        continue;
      }
      if (isTimeout) {
        throw new AiProviderError("AI provider timed out.", "TIMEOUT", false);
      }
      throw new AiProviderError("Could not reach the AI provider.", "UPSTREAM_ERROR", false);
    }
  }
}

export async function askProviderForJson(
  systemPrompt: string,
  userMessage: string,
  options: { maxTokens?: number; temperature?: number; timeoutMs?: number } = {},
): Promise<AiJsonCallResult> {
  const config = getAiProviderConfig();
  if (!config.configured) {
    throw new AiProviderError("No AI provider API key is configured.", "NOT_CONFIGURED", false);
  }

  const maxTokens = Math.min(options.maxTokens ?? 2048, 4096);
  const temperature = options.temperature ?? 0.1;
  const timeoutMs = options.timeoutMs ?? 25_000;

  if (config.provider === "gemini") {
    const endpoint = `${config.baseUrl}/models/${encodeURIComponent(config.model)}:generateContent`;
    const response = await fetchWithBoundedRetry(
      endpoint,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": config.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userMessage }] }],
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
            responseMimeType: "application/json",
          },
        }),
      },
      timeoutMs,
      1,
    );

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim() ?? "";
    if (!rawText) {
      throw new AiProviderError("Gemini returned an empty response.", "INVALID_JSON", true);
    }

    return {
      rawText,
      parsed: extractJsonObject(rawText),
      provider: config.provider,
      model: config.model,
      usage: payload.usageMetadata
        ? {
            promptTokens: payload.usageMetadata.promptTokenCount,
            completionTokens: payload.usageMetadata.candidatesTokenCount,
            totalTokens: payload.usageMetadata.totalTokenCount,
          }
        : null,
    };
  }

  if (config.provider === "anthropic") {
    const endpoint = `${config.baseUrl}/messages`;
    const response = await fetchWithBoundedRetry(
      endpoint,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": config.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: config.model,
          max_tokens: maxTokens,
          temperature,
          system: systemPrompt,
          messages: [{ role: "user", content: userMessage }],
        }),
      },
      timeoutMs,
      1,
    );

    const payload = (await response.json()) as {
      content?: Array<{ type?: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const rawText = payload.content?.find((part) => part.type === "text")?.text?.trim() ?? "";
    if (!rawText) {
      throw new AiProviderError("Anthropic returned an empty response.", "INVALID_JSON", true);
    }

    return {
      rawText,
      parsed: extractJsonObject(rawText),
      provider: config.provider,
      model: config.model,
      usage: payload.usage
        ? {
            promptTokens: payload.usage.input_tokens,
            completionTokens: payload.usage.output_tokens,
            totalTokens: (payload.usage.input_tokens ?? 0) + (payload.usage.output_tokens ?? 0),
          }
        : null,
    };
  }

  // OpenAI and OpenAI-compatible providers (including Groq).
  const endpoint = `${config.baseUrl}/chat/completions`;
  const response = await fetchWithBoundedRetry(
    endpoint,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature,
        max_tokens: maxTokens,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
      }),
    },
    timeoutMs,
    1,
  );

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };
  const rawText = payload.choices?.[0]?.message?.content?.trim() ?? "";
  if (!rawText) {
    throw new AiProviderError("AI model returned an empty response.", "INVALID_JSON", true);
  }

  return {
    rawText,
    parsed: extractJsonObject(rawText),
    provider: config.provider,
    model: config.model,
    usage: payload.usage
      ? {
          promptTokens: payload.usage.prompt_tokens,
          completionTokens: payload.usage.completion_tokens,
          totalTokens: payload.usage.total_tokens,
        }
      : null,
  };
}

export async function generateTextEmbedding(text: string): Promise<AiEmbeddingResult | null> {
  const config = getAiProviderConfig();
  if (!config.configured || !config.embeddingModel) return null;

  const cleaned = text.trim().slice(0, 2000);
  if (!cleaned) return null;

  try {
    if (config.provider === "gemini") {
      const endpoint = `${config.baseUrl}/models/${encodeURIComponent(config.embeddingModel)}:embedContent`;
      const response = await fetchWithBoundedRetry(
        endpoint,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": config.apiKey,
          },
          body: JSON.stringify({
            model: `models/${config.embeddingModel}`,
            content: { parts: [{ text: cleaned }] },
            outputDimensionality: 768,
          }),
        },
        10_000,
        1,
      );
      const payload = (await response.json()) as { embedding?: { values?: number[] } };
      const values = payload.embedding?.values;
      if (Array.isArray(values) && values.length > 0 && values.every((n) => typeof n === "number" && Number.isFinite(n))) {
        return { vector: values, model: config.embeddingModel };
      }
      return null;
    }

    if (config.provider === "openai") {
      const endpoint = `${config.baseUrl}/embeddings`;
      const response = await fetchWithBoundedRetry(
        endpoint,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify({
            model: config.embeddingModel,
            input: cleaned,
          }),
        },
        10_000,
        0,
      );
      const payload = (await response.json()) as { data?: Array<{ embedding?: number[] }> };
      const values = payload.data?.[0]?.embedding;
      if (Array.isArray(values) && values.length > 0 && values.every((n) => typeof n === "number" && Number.isFinite(n))) {
        return { vector: values, model: config.embeddingModel };
      }
      return null;
    }
  } catch {
    // Graceful degradation: retrieval continues with multilingual semantic-lexical scoring.
    return null;
  }

  return null;
}
