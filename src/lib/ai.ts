import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";

export type AiRouteConfig = {
  route: string;
  providerName?: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  inputPriceIdrPer1M: number;
  cachedPriceIdrPer1M: number;
  outputPriceIdrPer1M: number;
};

export type AiTextPart = {
  type: "text";
  text: string;
};

export type AiImagePart = {
  type: "image_url";
  image_url: {
    url: string;
    detail?: "low" | "high" | "auto";
  };
};

export type AiMessageContent = string | Array<AiTextPart | AiImagePart>;

export type AiChatMessage = {
  role: "system" | "user" | "assistant";
  content: AiMessageContent;
};

export type AiCompletionResult = {
  content: string;
  model: string;
  route: string;
  tokensIn: number;
  tokensOut: number;
  tokensCached: number;
  costIdr: number;
  latencyMs: number;
  raw: unknown;
};

function parseEnvNumber(key: string, fallback: number): number {
  const raw = process.env[key];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/**
 * Resolves AI provider configuration from environment variables (sync fallback).
 */
export function getAiRouteConfig(route: string): AiRouteConfig {
  const prefix = `AI_${route.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;

  const baseUrl =
    process.env[`${prefix}_BASE_URL`] || process.env.AI_DEFAULT_BASE_URL;
  const apiKey =
    process.env[`${prefix}_API_KEY`] || process.env.AI_DEFAULT_API_KEY;
  const model =
    process.env[`${prefix}_MODEL`] || process.env.AI_DEFAULT_MODEL;

  if (!baseUrl || !apiKey || !model) {
    throw new Error(
      `Konfigurasi AI untuk rute "${route}" belum lengkap. Atur di Admin Console (/admin → Pengaturan AI) atau set ${prefix}_BASE_URL, ${prefix}_API_KEY, ${prefix}_MODEL.`
    );
  }

  const defaultIn = route === "ocr" ? 8000 : route === "escalation" ? 25000 : 3000;
  const defaultOut = route === "ocr" ? 24000 : route === "escalation" ? 100000 : 12000;

  return {
    route,
    providerName: "env",
    baseUrl: baseUrl.replace(/\/+$/, ""),
    apiKey,
    model,
    inputPriceIdrPer1M: parseEnvNumber(
      `${prefix}_INPUT_IDR_PER_1M`,
      parseEnvNumber("AI_DEFAULT_INPUT_IDR_PER_1M", defaultIn)
    ),
    cachedPriceIdrPer1M: parseEnvNumber(
      `${prefix}_CACHED_IDR_PER_1M`,
      parseEnvNumber("AI_DEFAULT_CACHED_IDR_PER_1M", defaultIn * 0.25)
    ),
    outputPriceIdrPer1M: parseEnvNumber(
      `${prefix}_OUTPUT_IDR_PER_1M`,
      parseEnvNumber("AI_DEFAULT_OUTPUT_IDR_PER_1M", defaultOut)
    ),
  };
}

/**
 * Resolves AI provider config: DB `ai_route_settings` (route -> default) first,
 * then environment variable fallback (`AI_<ROUTE>_*` -> `AI_DEFAULT_*`).
 */
export async function resolveAiRouteConfig(route: string): Promise<AiRouteConfig> {
  const normalizedRoute = route.trim().toLowerCase();
  try {
    const rows = await prisma.aiRouteSetting.findMany({
      where: { route: { in: [normalizedRoute, "default"] } },
    });
    const exact = rows.find((r) => r.route === normalizedRoute);
    const fallback = rows.find((r) => r.route === "default");
    const chosen = exact ?? fallback;

    if (chosen && chosen.baseUrl && chosen.encryptedApiKey && chosen.model) {
      return {
        route: normalizedRoute,
        providerName: chosen.providerName,
        baseUrl: chosen.baseUrl.replace(/\/+$/, ""),
        apiKey: decryptSecret(chosen.encryptedApiKey),
        model: chosen.model,
        inputPriceIdrPer1M: chosen.inputPriceIdrPer1M,
        cachedPriceIdrPer1M: chosen.cachedPriceIdrPer1M,
        outputPriceIdrPer1M: chosen.outputPriceIdrPer1M,
      };
    }
  } catch {
    // Fallback to env vars if DB is unavailable (e.g. offline eval script)
  }

  return getAiRouteConfig(route);
}

export function estimateCallCostIdr(
  config: Pick<
    AiRouteConfig,
    "inputPriceIdrPer1M" | "cachedPriceIdrPer1M" | "outputPriceIdrPer1M"
  >,
  tokensIn: number,
  tokensOut: number,
  tokensCached = 0
): number {
  const uncachedIn = Math.max(0, tokensIn - tokensCached);
  const cost =
    (uncachedIn / 1_000_000) * config.inputPriceIdrPer1M +
    (tokensCached / 1_000_000) * config.cachedPriceIdrPer1M +
    (tokensOut / 1_000_000) * config.outputPriceIdrPer1M;
  return Math.round(cost * 100) / 100;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function callAiChatCompletion(params: {
  route: string;
  messages: AiChatMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  retries?: number;
  timeoutMs?: number;
  overrideConfig?: AiRouteConfig;
}): Promise<AiCompletionResult> {
  const config = params.overrideConfig ?? (await resolveAiRouteConfig(params.route));
  const maxAttempts = Math.max(1, (params.retries ?? 2) + 1);
  const timeoutMs = params.timeoutMs ?? 90_000;

  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const body: Record<string, unknown> = {
        model: config.model,
        messages: params.messages,
        temperature: params.temperature ?? 0.1,
        max_tokens: params.maxTokens,
      };

      if (params.jsonMode) {
        body.response_format = { type: "json_object" };
      }

      const response = await fetch(`${config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        const errorBody = await response.text().catch(() => "");
        const isRetryable = response.status === 429 || response.status >= 500;
        const err = new Error(
          `AI request failed for route "${params.route}" (${response.status}): ${errorBody.slice(0, 500)}`
        );
        if (isRetryable && attempt < maxAttempts) {
          lastError = err;
          await sleep(800 * Math.pow(2, attempt - 1));
          continue;
        }
        throw err;
      }

      const raw = (await response.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string } }>;
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          prompt_tokens_details?: { cached_tokens?: number };
        };
      };

      const content = raw.choices?.[0]?.message?.content ?? "";
      const tokensIn = raw.usage?.prompt_tokens ?? 0;
      const tokensOut = raw.usage?.completion_tokens ?? 0;
      const tokensCached = raw.usage?.prompt_tokens_details?.cached_tokens ?? 0;
      const latencyMs = Date.now() - started;
      const costIdr = estimateCallCostIdr(
        config,
        tokensIn,
        tokensOut,
        tokensCached
      );

      return {
        content,
        model: raw.model ?? config.model,
        route: params.route,
        tokensIn,
        tokensOut,
        tokensCached,
        costIdr,
        latencyMs,
        raw,
      };
    } catch (error) {
      clearTimeout(timer);
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt < maxAttempts) {
        await sleep(800 * Math.pow(2, attempt - 1));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error(`AI request failed on route "${params.route}"`);
}
