import { createAnthropicProvider } from "./anthropic";
import { mockProvider } from "./mock";
import { SYSTEM_PROMPT, PROMPT_VERSION, buildUserMessage } from "./prompt";
import { parsedMealJsonSchema, parsedMealSchema, type ParsedMeal } from "./schema";
import type { LlmProvider, LlmUsage } from "./types";

export { PROMPT_VERSION };
export type { ParsedMeal };

/**
 * LLM_PROVIDER selects the implementation: "anthropic" (Claude) or "mock"
 * (canned responses for development; the default). Adding another provider
 * means a new file implementing LlmProvider.
 */
export function getProvider(): LlmProvider {
  const name = process.env.LLM_PROVIDER ?? "mock";
  switch (name) {
    case "mock":
      return mockProvider;
    case "anthropic":
      return createAnthropicProvider();
    default:
      throw new Error(`LLM provider "${name}" is not supported. Use "anthropic" or "mock".`);
  }
}

export type ParseResult =
  | { ok: true; meal: ParsedMeal; provider: string; model: string; usage: LlmUsage; latencyMs: number; raw: unknown }
  | { ok: false; error: string; provider: string; model: string; latencyMs: number; raw: unknown };

export async function parseMealText(text: string, knownIngredients: string[]): Promise<ParseResult> {
  const provider = getProvider();
  const started = Date.now();
  let raw: unknown = null;
  try {
    const res = await provider.parseMeal({
      system: SYSTEM_PROMPT,
      user: buildUserMessage(text, knownIngredients),
      jsonSchema: parsedMealJsonSchema,
    });
    raw = res.json;
    const parsed = parsedMealSchema.safeParse(res.json);
    const latencyMs = Date.now() - started;
    if (!parsed.success) {
      return { ok: false, error: "The model returned data in an unexpected shape.", provider: provider.name, model: provider.model, latencyMs, raw };
    }
    return { ok: true, meal: parsed.data, provider: provider.name, model: provider.model, usage: res.usage, latencyMs, raw };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "LLM call failed",
      provider: provider.name,
      model: provider.model,
      latencyMs: Date.now() - started,
      raw,
    };
  }
}
