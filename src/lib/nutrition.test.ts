import { describe, expect, it } from "vitest";
import {
  dishFingerprint,
  dishNutrients,
  mealFingerprint,
  roundGrams,
  type DishSnapshot,
} from "./nutrition";

const per = (kcal: number, p: number, c: number, f: number, fib: number) => ({
  kcal,
  proteinG: p,
  carbsG: c,
  fatG: f,
  fibreG: fib,
});

const tea: DishSnapshot = {
  name: "Milk tea",
  items: [
    { canonicalName: "whole milk", displayName: "milk", quantity: 150, unit: "ml", grams: 155, per100g: per(61, 3.2, 4.8, 3.3, 0) },
    { canonicalName: "sugar", displayName: "sugar", quantity: 1, unit: "tsp", grams: 4, per100g: per(387, 0, 100, 0, 0) },
  ],
};

describe("dishNutrients", () => {
  it("scales per-100 g values by grams", () => {
    const n = dishNutrients(tea);
    expect(n.kcal).toBeCloseTo(61 * 1.55 + 387 * 0.04);
    expect(n.carbsG).toBeCloseTo(4.8 * 1.55 + 4);
  });
});

describe("roundGrams", () => {
  it("rounds large amounts to 5 g and keeps small amounts at 1 g", () => {
    expect(roundGrams(152)).toBe(150);
    expect(roundGrams(153)).toBe(155);
    expect(roundGrams(4.4)).toBe(4);
    expect(roundGrams(0.3)).toBe(1);
  });
});

describe("fingerprints", () => {
  it("ignores ingredient order, case and small gram differences", () => {
    const a = dishFingerprint([
      { canonicalName: "Whole Milk", grams: 152 },
      { canonicalName: "sugar", grams: 4 },
    ]);
    const b = dishFingerprint([
      { canonicalName: "sugar", grams: 4.2 },
      { canonicalName: "whole  milk", grams: 150 },
    ]);
    expect(a).toBe(b);
    expect(a).toBe("sugar|4;whole milk|150");
  });

  it("differs when a quantity really changes", () => {
    const a = dishFingerprint([{ canonicalName: "banana", grams: 120 }]);
    const b = dishFingerprint([{ canonicalName: "banana", grams: 240 }]);
    expect(a).not.toBe(b);
  });

  it("merges repeated ingredients within a dish", () => {
    expect(
      dishFingerprint([
        { canonicalName: "banana", grams: 120 },
        { canonicalName: "banana", grams: 120 },
      ]),
    ).toBe("banana|240");
  });

  it("meal fingerprint ignores dish order", () => {
    const biscuits: DishSnapshot = {
      name: "Milk Bikis",
      items: [{ canonicalName: "milk bikis biscuit", displayName: "Milk Bikis", quantity: 6, unit: "pcs", grams: 42, per100g: per(450, 7, 72, 15, 2) }],
    };
    expect(mealFingerprint([tea, biscuits])).toBe(mealFingerprint([biscuits, tea]));
  });
});
