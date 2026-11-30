import { NUTRIENT_KEYS, type Nutrients } from "@/lib/nutrition";

export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

export type CaseResult = {
  sheetRow: number;
  date: string;
  name: string;
  expected: Nutrients;
  /** null when the LLM call failed or returned an invalid shape. */
  actual: Nutrients | null;
  error?: string;
};

export type NutrientStats = {
  n: number;
  /** Mean absolute error, in kcal or grams. */
  mae: number;
  /** Mean signed error (app minus sheet): positive means the app reads high. */
  bias: number;
  /** Mean absolute % error, on rows where the sheet value is big enough to make % meaningful. */
  mape: number | null;
  within10: number | null;
  within20: number | null;
};

/** Below these, a % error is noise (e.g. 0.5 g vs 1 g of fibre is "100% off"). */
export const PCT_FLOOR: Record<NutrientKey, number> = { kcal: 50, proteinG: 3, carbsG: 5, fatG: 3, fibreG: 2 };

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
}

export function nutrientStats(pairs: { expected: number; actual: number }[], floor: number): NutrientStats {
  const valid = pairs.filter((p) => Number.isFinite(p.expected) && Number.isFinite(p.actual));
  const errors = valid.map((p) => p.actual - p.expected);
  const pct = valid.filter((p) => p.expected >= floor).map((p) => Math.abs(p.actual - p.expected) / p.expected);
  return {
    n: valid.length,
    mae: mean(errors.map(Math.abs)),
    bias: mean(errors),
    mape: pct.length ? mean(pct) : null,
    within10: pct.length ? pct.filter((x) => x <= 0.1).length / pct.length : null,
    within20: pct.length ? pct.filter((x) => x <= 0.2).length / pct.length : null,
  };
}

export type Summary = {
  cases: number;
  failed: number;
  perMeal: Record<NutrientKey, NutrientStats>;
  /** Same comparison on whole-day totals, which is what the dashboard shows. */
  perDay: Record<NutrientKey, NutrientStats>;
  days: number;
};

export function summarise(results: CaseResult[]): Summary {
  const ok = results.filter((r): r is CaseResult & { actual: Nutrients } => r.actual !== null);

  const days = new Map<string, { expected: Nutrients; actual: Nutrients }>();
  for (const r of ok) {
    const d = days.get(r.date) ?? { expected: zero(), actual: zero() };
    for (const k of NUTRIENT_KEYS) {
      d.expected[k] += Number.isFinite(r.expected[k]) ? r.expected[k] : 0;
      d.actual[k] += r.actual[k];
    }
    days.set(r.date, d);
  }

  const perMeal = {} as Record<NutrientKey, NutrientStats>;
  const perDay = {} as Record<NutrientKey, NutrientStats>;
  for (const k of NUTRIENT_KEYS) {
    perMeal[k] = nutrientStats(ok.map((r) => ({ expected: r.expected[k], actual: r.actual[k] })), PCT_FLOOR[k]);
    perDay[k] = nutrientStats([...days.values()].map((d) => ({ expected: d.expected[k], actual: d.actual[k] })), PCT_FLOOR[k] * 4);
  }
  return { cases: results.length, failed: results.length - ok.length, perMeal, perDay, days: days.size };
}

function zero(): Nutrients {
  return { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 };
}
