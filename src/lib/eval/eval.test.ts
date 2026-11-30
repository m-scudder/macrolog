import { describe, expect, it } from "vitest";
import { nutrientStats, summarise } from "./metrics";
import { parseCsv, readFoodLog } from "./sheet";

// Synthetic rows in the same shape as the real sheet (the real data stays out of the repo).
const CSV = [
  "Date,Time,Meal,Meal name,Ingredients / recipe,Portion,Calories (kcal),Protein (g),Carbs (g),Fat (g),Fiber (g),Sugar (g)",
  '2026-10-19,13:30,First meal,Tea and biscuits,"Milk tea (milk, ginger, 1 tsp sugar); 7 biscuits",1 cup + 7 biscuits,445,13.5,75,10.8,5.7,14',
  "2026-10-19,14:00,Hydration,Plain water,Plain water,400 ml,0,0,0,0,0,0",
  ",,,,,,,,,,,",
  '2026-10-19,20:00,Shake,Whey shake,"30 g whey, 200 ml milk",1 shake,"1,043.5",54.35,143,35.6,17.3,87',
  "2026-10-20,19:00,Snack,Protein bar,10 g protein wafer bar,1 bar,186,10,19,8,,5",
  "2026-10-20,21:00,Dinner,Pizza,,4 slices,900,28,112,38,6,10",
].join("\r\n");

describe("parseCsv", () => {
  it("handles quotes, embedded commas, doubled quotes and newlines", () => {
    expect(parseCsv('a,"b, c","say ""hi""","line\nbreak"\n1,2,3,4')).toEqual([
      ["a", "b, c", 'say "hi"', "line\nbreak"],
      ["1", "2", "3", "4"],
    ]);
  });
  it("strips a UTF-8 BOM", () => {
    expect(parseCsv("﻿x,y")).toEqual([["x", "y"]]);
  });
});

describe("readFoodLog", () => {
  const { cases, skipped } = readFoodLog(CSV);

  it("keeps food rows and explains skipped ones", () => {
    expect(cases.map((c) => c.sheetRow)).toEqual([2, 5, 6]);
    expect(skipped).toEqual([
      { sheetRow: 3, reason: "water only" },
      { sheetRow: 7, reason: "no ingredients" },
    ]);
  });

  it("adds the portion to the text and parses thousands separators", () => {
    expect(cases[0].text).toBe("Milk tea (milk, ginger, 1 tsp sugar); 7 biscuits\nPortion: 1 cup + 7 biscuits");
    expect(cases[1].expected.kcal).toBe(1043.5);
  });

  it("treats a blank fibre cell as unknown, not zero", () => {
    expect(Number.isNaN(cases[2].expected.fibreG)).toBe(true);
  });

  it("rejects a CSV from the wrong tab", () => {
    expect(() => readFoodLog("Date,Calories (kcal)\n2026-10-19,2000")).toThrow(/Missing columns/);
  });
});

describe("metrics", () => {
  it("computes MAE, bias and % bands", () => {
    const s = nutrientStats(
      [
        { expected: 100, actual: 110 },
        { expected: 200, actual: 150 },
        { expected: 10, actual: 30 }, // below the floor: counts for MAE, not for %
      ],
      50,
    );
    expect(s.n).toBe(3);
    expect(s.mae).toBeCloseTo((10 + 50 + 20) / 3);
    expect(s.bias).toBeCloseTo((10 - 50 + 20) / 3);
    expect(s.mape).toBeCloseTo((0.1 + 0.25) / 2);
    expect(s.within10).toBe(0.5);
    expect(s.within20).toBe(0.5);
  });

  it("ignores unknown sheet values and failed calls, and lets daily errors cancel", () => {
    const n = (kcal: number, fibreG = 1) => ({ kcal, proteinG: 1, carbsG: 1, fatG: 1, fibreG });
    const summary = summarise([
      { sheetRow: 2, date: "d1", name: "a", expected: n(500, NaN), actual: n(600) },
      { sheetRow: 3, date: "d1", name: "b", expected: n(500), actual: n(400) },
      { sheetRow: 4, date: "d2", name: "c", expected: n(300), actual: null, error: "bad shape" },
    ]);
    expect(summary.failed).toBe(1);
    expect(summary.perMeal.kcal.mae).toBe(100);
    expect(summary.perMeal.fibreG.n).toBe(1);
    expect(summary.perDay.kcal.mae).toBe(0); // +100 and -100 cancel within the day
    expect(summary.days).toBe(1);
  });
});
