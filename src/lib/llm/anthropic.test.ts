import { afterEach, describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { createAnthropicProvider, estimateCostUsd, setAnthropicClientForTests } from "./anthropic";
import { parseMealText } from "./core";
import { mockParse } from "./mock";

// A fake SDK client: no network, no cost.
function fakeClient(response: object) {
  const parse = vi.fn().mockResolvedValue(response);
  setAnthropicClientForTests({ beta: { messages: { parse } } } as unknown as Anthropic);
  return parse;
}

const meal = mockParse("1 cup milk tea, 6 Milk Bikis");
const ok = {
  stop_reason: "end_turn",
  model: "claude-opus-5-5",
  parsed_output: meal,
  usage: { input_tokens: 1000, output_tokens: 2000 },
};

afterEach(() => {
  setAnthropicClientForTests(null);
  vi.unstubAllEnvs();
});

describe("Claude provider", () => {
  it("sends structured output, effort and refusal fallbacks, and returns the parsed meal", async () => {
    const parse = fakeClient(ok);
    const res = await createAnthropicProvider().parseMeal({ system: "SYS", user: "USER", jsonSchema: {} });

    const req = parse.mock.calls[0][0];
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.system).toBe("SYS");
    expect(req.messages).toEqual([{ role: "user", content: "USER" }]);
    expect(req.output_config.effort).toBe("medium");
    expect(req.output_config.format.type).toBe("json_schema");
    expect(req.fallbacks).toBe("default");
    expect(req.betas).toContain("server-side-fallback-2026-07-01");
    expect(req).not.toHaveProperty("temperature");
    expect(req).not.toHaveProperty("thinking");

    expect(res.json).toEqual(meal);
    expect(res.usage.costUsd).toBeCloseTo((1000 * 4 + 2000 * 20) / 1e6);
  });

  it("respects LLM_MODEL and LLM_EFFORT", async () => {
    vi.stubEnv("LLM_MODEL", "claude-sonnet-5-5");
    vi.stubEnv("LLM_EFFORT", "low");
    const parse = fakeClient({ ...ok, model: "claude-sonnet-5-5" });
    const provider = createAnthropicProvider();
    await provider.parseMeal({ system: "", user: "x", jsonSchema: {} });
    expect(provider.model).toBe("claude-sonnet-5-5");
    expect(parse.mock.calls[0][0].output_config.effort).toBe("low");
  });

  it("turns a refusal or a cut-off reply into a clear error", async () => {
    fakeClient({ ...ok, stop_reason: "refusal", parsed_output: null });
    await expect(createAnthropicProvider().parseMeal({ system: "", user: "x", jsonSchema: {} })).rejects.toThrow(/declined/);
    fakeClient({ ...ok, stop_reason: "max_tokens", parsed_output: null });
    await expect(createAnthropicProvider().parseMeal({ system: "", user: "x", jsonSchema: {} })).rejects.toThrow(/cut off/);
  });

  it("works through the app pipeline, including the second validation", async () => {
    vi.stubEnv("LLM_PROVIDER", "anthropic");
    fakeClient(ok);
    const res = await parseMealText("1 cup milk tea, 6 Milk Bikis", ["whole milk"]);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.meal.dishes.map((d) => d.name)).toEqual(["Milk tea", "Milk Bikis"]);

    fakeClient({ ...ok, parsed_output: { mealName: "x", dishes: [] } });
    const bad = await parseMealText("x", []);
    expect(bad.ok).toBe(false);
  });

  it("reports SDK failures as a failed parse, not a crash", async () => {
    vi.stubEnv("LLM_PROVIDER", "anthropic");
    setAnthropicClientForTests({
      beta: { messages: { parse: vi.fn().mockRejectedValue(new Error("socket hang up")) } },
    } as unknown as Anthropic);
    const res = await parseMealText("x", []);
    expect(res).toMatchObject({ ok: false, error: "socket hang up", provider: "anthropic" });
  });

  it("only estimates cost for known models", () => {
    expect(estimateCostUsd("claude-haiku-5-5", 1e6, 1e6)).toBeCloseTo(0.6);
    expect(estimateCostUsd("some-other-model", 1, 1)).toBeUndefined();
  });
});
