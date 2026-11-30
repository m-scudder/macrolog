/**
 * Accuracy check: runs each meal from the historical Food Log through the same
 * LLM pipeline the app uses and compares the result with the ChatGPT values
 * recorded in the sheet. The sheet is test data only; nothing is written to
 * the app's database.
 *
 *   npm run accuracy                         # eval/food-log.csv, all rows
 *   npm run accuracy -- path/to/file.csv --limit 20 --no-cache
 *
 * LLM_PROVIDER (and its key) come from the environment or .env.local.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getProvider, parseMealText, PROMPT_VERSION } from "@/lib/llm/core";
import { parsedMealSchema, type ParsedMeal } from "@/lib/llm/schema";
import { mealNutrients, normaliseName, NUTRIENT_KEYS } from "@/lib/nutrition";
import { summarise, type CaseResult, type NutrientKey, type NutrientStats, type Summary } from "@/lib/eval/metrics";
import { readFoodLog, type EvalCase } from "@/lib/eval/sheet";

try {
  process.loadEnvFile(".env.local");
} catch {
  // no .env.local: fine, use the environment as is
}

const EVAL_DIR = path.join(process.cwd(), "eval");
const LABEL: Record<NutrientKey, string> = { kcal: "kcal", proteinG: "Protein g", carbsG: "Carbs g", fatG: "Fat g", fibreG: "Fibre g" };

function parseArgs(argv: string[]) {
  const args = { csv: path.join(EVAL_DIR, "food-log.csv"), limit: Infinity, cache: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--limit") args.limit = Number(argv[++i]);
    else if (a === "--no-cache") args.cache = false;
    else if (a === "--help" || a === "-h") {
      console.log("Usage: npm run accuracy -- [file.csv] [--limit N] [--no-cache]");
      process.exit(0);
    } else args.csv = path.resolve(a);
  }
  return args;
}

/** Cached by provider, model, prompt version and input text, so re-runs don't pay twice. */
async function cachedParse(c: EvalCase, known: string[], useCache: boolean): Promise<{ meal: ParsedMeal } | { error: string }> {
  const provider = getProvider();
  const key = createHash("sha256").update([provider.name, provider.model, PROMPT_VERSION, c.text].join("\n")).digest("hex").slice(0, 32);
  const file = path.join(EVAL_DIR, "cache", `${key}.json`);

  if (useCache && existsSync(file)) {
    const hit = parsedMealSchema.safeParse(JSON.parse(await readFile(file, "utf8")));
    if (hit.success) return { meal: hit.data };
  }
  const res = await parseMealText(c.text, known);
  if (!res.ok) return { error: res.error };
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(res.meal, null, 2));
  return { meal: res.meal };
}

const fmt = (n: number | null, digits = 0) => (n === null || !Number.isFinite(n) ? "–" : n.toFixed(digits));
const pct = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);
const signed = (n: number, digits = 0) => (Number.isFinite(n) ? `${n >= 0 ? "+" : ""}${n.toFixed(digits)}` : "–");

function statsTable(stats: Record<NutrientKey, NutrientStats>): string {
  const rows = NUTRIENT_KEYS.map((k) => {
    const s = stats[k];
    const d = k === "kcal" ? 0 : 1;
    return `| ${LABEL[k]} | ${s.n} | ${fmt(s.mae, d)} | ${signed(s.bias, d)} | ${pct(s.mape)} | ${pct(s.within10)} | ${pct(s.within20)} |`;
  });
  return [
    "| Nutrient | Rows | Avg error | Bias | Avg % error | Within 10% | Within 20% |",
    "|---|---|---|---|---|---|---|",
    ...rows,
  ].join("\n");
}

function report(meta: Record<string, string>, summary: Summary, results: CaseResult[], skipped: { sheetRow: number; reason: string }[]) {
  const ok = results.filter((r) => r.actual);
  const worst = [...ok]
    .sort((a, b) => Math.abs(b.actual!.kcal - b.expected.kcal) - Math.abs(a.actual!.kcal - a.expected.kcal))
    .slice(0, 15);
  const failed = results.filter((r) => !r.actual);
  const skippedCounts = Object.entries(
    skipped.reduce<Record<string, number>>((acc, s) => ((acc[s.reason] = (acc[s.reason] ?? 0) + 1), acc), {}),
  )
    .map(([r, n]) => `${n} ${r}`)
    .join(", ");

  return `# Accuracy check

${Object.entries(meta)
  .map(([k, v]) => `- **${k}:** ${v}`)
  .join("\n")}
- **Rows compared:** ${summary.cases - summary.failed} of ${summary.cases}${summary.failed ? ` (${summary.failed} failed)` : ""}${skippedCounts ? `; skipped ${skippedCounts}` : ""}
${meta.Provider === "mock" ? "\n> The mock provider only knows about 20 foods and guesses everything else. These numbers test the pipeline, not real accuracy.\n" : ""}
"Bias" is app minus sheet: positive means the app reads higher than ChatGPT did. Percentages only count rows where the sheet value is large enough for a % to mean something.

## Per meal

${statsTable(summary.perMeal)}

## Per day (${summary.days} days)

Daily totals are what the dashboard shows; errors in opposite directions partly cancel.

${statsTable(summary.perDay)}

## Biggest calorie differences

| Sheet row | Date | Meal | Sheet kcal | App kcal | Difference |
|---|---|---|---|---|---|
${worst.map((r) => `| ${r.sheetRow} | ${r.date} | ${r.name.replace(/\|/g, "/")} | ${fmt(r.expected.kcal)} | ${fmt(r.actual!.kcal)} | ${signed(r.actual!.kcal - r.expected.kcal)} |`).join("\n")}
${failed.length ? `\n## Failed rows\n\n${failed.map((r) => `- Row ${r.sheetRow} (${r.name}): ${r.error}`).join("\n")}\n` : ""}`;
}

function rowsCsv(results: CaseResult[]): string {
  const head = ["sheet_row", "date", "meal", ...NUTRIENT_KEYS.flatMap((k) => [`sheet_${k}`, `app_${k}`]), "error"];
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = results.map((r) =>
    [
      String(r.sheetRow),
      r.date,
      r.name,
      ...NUTRIENT_KEYS.flatMap((k) => [fmt(r.expected[k], 1), r.actual ? fmt(r.actual[k], 1) : ""]),
      r.error ?? "",
    ]
      .map(cell)
      .join(","),
  );
  return [head.join(","), ...lines].join("\n") + "\n";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!existsSync(args.csv)) {
    console.error(`No CSV at ${path.relative(process.cwd(), args.csv)}.\nIn Google Sheets open the "Food Log" tab, then File > Download > Comma-separated values, and save it as eval/food-log.csv.`);
    process.exit(1);
  }

  const { cases: all, skipped } = readFoodLog(await readFile(args.csv, "utf8"));
  const cases = all.slice(0, args.limit);
  const provider = getProvider();
  console.log(`Checking ${cases.length} meals with ${provider.name} (${provider.model}), prompt ${PROMPT_VERSION}…`);

  // Grow the ingredient vocabulary as we go, like the app does across days.
  const known = new Set<string>();
  const results: CaseResult[] = [];
  for (const [i, c] of cases.entries()) {
    const res = await cachedParse(c, [...known].sort(), args.cache);
    if ("meal" in res) {
      for (const d of res.meal.dishes) for (const it of d.items) known.add(normaliseName(it.canonicalName));
      results.push({ sheetRow: c.sheetRow, date: c.date, name: c.name, expected: c.expected, actual: mealNutrients(res.meal.dishes) });
    } else {
      results.push({ sheetRow: c.sheetRow, date: c.date, name: c.name, expected: c.expected, actual: null, error: res.error });
    }
    process.stdout.write(`\r  ${i + 1}/${cases.length}`);
  }
  process.stdout.write("\n");

  const summary = summarise(results);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const base = path.join(EVAL_DIR, "reports", `${stamp}-${provider.name}-${PROMPT_VERSION}`);
  await mkdir(path.dirname(base), { recursive: true });
  const meta = {
    Provider: provider.name,
    Model: provider.model,
    "Prompt version": PROMPT_VERSION,
    Run: new Date().toLocaleString("en-IN"),
    Source: path.relative(process.cwd(), args.csv),
  };
  await writeFile(`${base}.md`, report(meta, summary, results, skipped));
  await writeFile(`${base}.csv`, rowsCsv(results));

  const k = summary.perMeal.kcal;
  const p = summary.perMeal.proteinG;
  console.log(
    `Per meal: calories off by ${fmt(k.mae)} kcal on average (${pct(k.mape)}), bias ${signed(k.bias)} kcal; protein off by ${fmt(p.mae, 1)} g.`,
  );
  console.log(`Per day:  calories off by ${fmt(summary.perDay.kcal.mae)} kcal on average (${pct(summary.perDay.kcal.mape)}).`);
  if (summary.failed) console.log(`${summary.failed} meals failed; see the report.`);
  console.log(`Report: ${path.relative(process.cwd(), base)}.md (row-by-row: .csv)`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
