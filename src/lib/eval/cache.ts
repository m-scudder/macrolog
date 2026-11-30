/**
 * Disk cache for LLM answers used by scripts (accuracy check, history cards),
 * keyed by provider, model, prompt version and input text. Re-runs only pay
 * for what changed. Lives in the git-ignored eval/cache folder.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getProvider, parseMealText, PROMPT_VERSION } from "@/lib/llm/core";
import { parsedMealSchema, type ParsedMeal } from "@/lib/llm/schema";

export const EVAL_DIR = path.join(process.cwd(), "eval");

export async function cachedParse(
  text: string,
  known: string[],
  useCache = true,
): Promise<{ meal: ParsedMeal; cached: boolean } | { error: string }> {
  const provider = getProvider();
  const key = createHash("sha256")
    .update([provider.name, provider.model, PROMPT_VERSION, text].join("\n"))
    .digest("hex")
    .slice(0, 32);
  const file = path.join(EVAL_DIR, "cache", `${key}.json`);

  if (useCache && existsSync(file)) {
    const hit = parsedMealSchema.safeParse(JSON.parse(await readFile(file, "utf8")));
    if (hit.success) return { meal: hit.data, cached: true };
  }
  const res = await parseMealText(text, known);
  if (!res.ok) return { error: res.error };
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(res.meal, null, 2));
  return { meal: res.meal, cached: false };
}
