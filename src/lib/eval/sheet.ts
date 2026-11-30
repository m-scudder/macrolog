/**
 * Reads the historical "Food Log" sheet (downloaded as CSV) into test cases.
 * Test data only: nothing here feeds the app's own calculations.
 */
import type { Nutrients } from "@/lib/nutrition";

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export type EvalCase = {
  /** 1-based row number in the sheet, header included, so it matches what you see in Sheets. */
  sheetRow: number;
  date: string;
  time: string;
  meal: string;
  name: string;
  /** Text sent to the LLM: the ingredients column plus the portion. */
  text: string;
  expected: Nutrients;
};

export type Skipped = { sheetRow: number; reason: string };

/** Column lookups are by header name, so column order and extra columns don't matter. */
const COLUMNS = {
  date: /^date$/i,
  time: /^time$/i,
  meal: /^meal$/i,
  name: /^meal name$/i,
  ingredients: /^ingredients/i,
  portion: /^portion$/i,
  kcal: /^calories/i,
  proteinG: /^protein \(g\)/i,
  carbsG: /^carbs/i,
  fatG: /^fat \(g\)/i,
  fibreG: /^fib(re|er)/i,
};

export function readFoodLog(csv: string): { cases: EvalCase[]; skipped: Skipped[] } {
  const [header, ...rows] = parseCsv(csv);
  if (!header) throw new Error("The CSV is empty.");

  const idx = {} as Record<keyof typeof COLUMNS, number>;
  for (const [key, re] of Object.entries(COLUMNS) as [keyof typeof COLUMNS, RegExp][]) {
    idx[key] = header.findIndex((h) => re.test(h.trim()));
  }
  const missing = (["ingredients", "kcal", "proteinG", "carbsG", "fatG"] as const).filter((k) => idx[k] < 0);
  if (missing.length) {
    throw new Error(`Missing columns: ${missing.join(", ")}. Download the "Food Log" tab as CSV.`);
  }

  const cases: EvalCase[] = [];
  const skipped: Skipped[] = [];
  rows.forEach((cells, i) => {
    const sheetRow = i + 2;
    const get = (k: keyof typeof COLUMNS) => (idx[k] >= 0 ? (cells[idx[k]] ?? "").trim() : "");
    if (cells.every((c) => c.trim() === "")) return; // blank line
    if (/hydration/i.test(get("meal"))) return skipped.push({ sheetRow, reason: "water only" });
    const ingredients = get("ingredients");
    if (!ingredients) return skipped.push({ sheetRow, reason: "no ingredients" });

    const num = (k: keyof typeof COLUMNS) => {
      const v = get(k);
      return v === "" ? NaN : Number(v.replace(/,/g, ""));
    };
    const expected: Nutrients = {
      kcal: num("kcal"),
      proteinG: num("proteinG"),
      carbsG: num("carbsG"),
      fatG: num("fatG"),
      fibreG: idx.fibreG >= 0 ? num("fibreG") : NaN,
    };
    if ([expected.kcal, expected.proteinG, expected.carbsG, expected.fatG].some((n) => !Number.isFinite(n))) {
      return skipped.push({ sheetRow, reason: "missing calories or macros" });
    }
    if (expected.kcal <= 0) return skipped.push({ sheetRow, reason: "0 kcal" });

    const portion = get("portion");
    cases.push({
      sheetRow,
      date: get("date"),
      time: get("time"),
      meal: get("meal"),
      name: get("name"),
      text: portion ? `${ingredients}\nPortion: ${portion}` : ingredients,
      expected,
    });
  });
  return { cases, skipped };
}
