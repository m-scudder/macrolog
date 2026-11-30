/**
 * Claude provider. Uses structured outputs, so the reply is guaranteed to be
 * JSON in the shape of parsedMealSchema; it is still validated again by the
 * caller before anything is saved.
 *
 * Config (all optional except credentials):
 *   ANTHROPIC_API_KEY  or an `ant auth login` profile; never hard-coded
 *   LLM_MODEL          default claude-opus-5-5
 *   LLM_EFFORT         low | medium | high (default medium)
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { parsedMealSchema } from "./schema";
import type { LlmProvider, LlmRawResult } from "./types";

export const DEFAULT_MODEL = "claude-opus-5-5";

/** USD per million tokens (input, output). Used only to record an estimated cost per call. */
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-opus-5": [5, 25],
  "claude-opus-4-8": [5, 25],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};

type Effort = "low" | "medium" | "high";

function effortFromEnv(): Effort {
  const e = process.env.LLM_EFFORT;
  return e === "low" || e === "high" ? e : "medium";
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  // Interactive logging: fail in a minute rather than the SDK's default 10.
  client ??= new Anthropic({ timeout: 60_000, maxRetries: 2 });
  return client;
}

/** For tests: swap in a fake client. */
export function setAnthropicClientForTests(fake: Anthropic | null) {
  client = fake;
}

export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number | undefined {
  const price = PRICES[model];
  if (!price) return undefined;
  return (inputTokens * price[0] + outputTokens * price[1]) / 1_000_000;
}

/** Turns SDK errors into messages a person can act on; the app shows these in the log sheet. */
export function describeError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "Claude API key is missing or invalid. Check ANTHROPIC_API_KEY.";
  if (e instanceof Anthropic.PermissionDeniedError) return "This API key can't use that model.";
  if (e instanceof Anthropic.NotFoundError) return "Model not found. Check LLM_MODEL.";
  if (e instanceof Anthropic.RateLimitError) return "Claude is rate-limiting requests. Try again in a minute.";
  if (e instanceof Anthropic.BadRequestError) return `Claude rejected the request: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return "Couldn't reach Claude. Check your connection.";
  if (e instanceof Anthropic.APIError) return `Claude API error (${e.status ?? "unknown"}). Try again.`;
  return e instanceof Error ? e.message : "Claude call failed.";
}

export function createAnthropicProvider(model = process.env.LLM_MODEL || DEFAULT_MODEL): LlmProvider {
  return {
    name: "anthropic",
    model,
    async parseMeal({ system, user }): Promise<LlmRawResult> {
      let response;
      try {
        response = await getClient().beta.messages.parse({
          model,
          max_tokens: 16000,
          system,
          messages: [{ role: "user", content: user }],
          output_config: { effort: effortFromEnv(), format: betaZodOutputFormat(parsedMealSchema) },
          // If a safety classifier declines, the API retries on a suitable fallback model in the same call.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        });
      } catch (e) {
        throw new Error(describeError(e));
      }

      if (response.stop_reason === "refusal") {
        throw new Error("Claude declined to analyse this meal. Try rewording it.");
      }
      if (response.stop_reason === "max_tokens") {
        throw new Error("The reply was cut off. Try logging fewer items at once.");
      }

      const inputTokens = response.usage.input_tokens;
      const outputTokens = response.usage.output_tokens;
      return {
        json: response.parsed_output,
        usage: {
          inputTokens,
          outputTokens,
          // response.model is the model that actually answered (a fallback may have run).
          costUsd: estimateCostUsd(response.model, inputTokens, outputTokens),
        },
      };
    },
  };
}
