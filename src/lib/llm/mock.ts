/**
 * Canned LLM stand-in for development, used until a real provider is chosen.
 * It recognises a small table of common foods by keyword and fakes the same
 * JSON shape a real model returns. Nutrient values are rough typical figures,
 * good enough to exercise the app, not for real tracking.
 */
import type { LlmProvider, LlmRawResult } from "./types";
import type { ParsedDish, ParsedItem, ParsedMeal } from "./schema";

type Per100 = ParsedItem["per100g"];
const n = (kcal: number, p: number, c: number, f: number, fib: number): Per100 => ({
  kcal,
  proteinG: p,
  carbsG: c,
  fatG: f,
  fibreG: fib,
});

type Part = { canonicalName: string; gramsPerUnit: number; per100g: Per100 };
type Food = { keywords: string[]; dish: string; unit: string; parts: Part[] };

const MILK = n(61, 3.2, 4.8, 3.3, 0);
const SUGAR = n(387, 0, 100, 0, 0);

const FOODS: Food[] = [
  {
    keywords: ["milk tea", "chai", "tea"],
    dish: "Milk tea",
    unit: "cup",
    parts: [
      { canonicalName: "whole milk", gramsPerUnit: 100, per100g: MILK },
      { canonicalName: "sugar", gramsPerUnit: 4, per100g: SUGAR },
      { canonicalName: "tea leaves", gramsPerUnit: 2, per100g: n(0, 0, 0, 0, 0) },
    ],
  },
  {
    keywords: ["coffee"],
    dish: "Milk coffee",
    unit: "cup",
    parts: [
      { canonicalName: "whole milk", gramsPerUnit: 120, per100g: MILK },
      { canonicalName: "sugar", gramsPerUnit: 4, per100g: SUGAR },
    ],
  },
  { keywords: ["milk bikis", "bikis"], dish: "Milk Bikis", unit: "biscuit", parts: [{ canonicalName: "milk bikis biscuit", gramsPerUnit: 7, per100g: n(452, 7.5, 72, 15, 1.5) }] },
  { keywords: ["parle-g", "parle g"], dish: "Parle-G", unit: "biscuit", parts: [{ canonicalName: "parle-g biscuit", gramsPerUnit: 5, per100g: n(454, 7, 77, 13, 1.5) }] },
  { keywords: ["rusk"], dish: "Cake rusk", unit: "piece", parts: [{ canonicalName: "cake rusk", gramsPerUnit: 10, per100g: n(484, 7.4, 68, 20, 3.4) }] },
  { keywords: ["poha"], dish: "Poha", unit: "plate", parts: [{ canonicalName: "poha (cooked)", gramsPerUnit: 150, per100g: n(180, 3.5, 30, 5.5, 1.5) }] },
  { keywords: ["paratha"], dish: "Paratha", unit: "paratha", parts: [{ canonicalName: "whole wheat paratha", gramsPerUnit: 80, per100g: n(290, 7, 42, 10, 6) }] },
  { keywords: ["roti", "chapati"], dish: "Roti", unit: "roti", parts: [{ canonicalName: "whole wheat roti", gramsPerUnit: 40, per100g: n(265, 9, 50, 3.5, 7) }] },
  { keywords: ["curd", "dahi", "yogurt"], dish: "Curd", unit: "bowl", parts: [{ canonicalName: "plain curd", gramsPerUnit: 150, per100g: n(65, 3.5, 4.7, 3.5, 0) }] },
  { keywords: ["rice"], dish: "Rice", unit: "bowl", parts: [{ canonicalName: "cooked white rice", gramsPerUnit: 150, per100g: n(130, 2.7, 28, 0.3, 0.4) }] },
  { keywords: ["dal"], dish: "Dal", unit: "bowl", parts: [{ canonicalName: "cooked dal", gramsPerUnit: 180, per100g: n(110, 6, 15, 3, 3) }] },
  { keywords: ["sabzi", "sabji"], dish: "Sabzi", unit: "bowl", parts: [{ canonicalName: "mixed vegetable sabzi", gramsPerUnit: 150, per100g: n(95, 2, 9, 6, 3) }] },
  { keywords: ["chana"], dish: "Roasted chana", unit: "handful", parts: [{ canonicalName: "roasted chana", gramsPerUnit: 30, per100g: n(370, 22, 58, 5.5, 17) }] },
  { keywords: ["egg"], dish: "Eggs", unit: "egg", parts: [{ canonicalName: "whole egg", gramsPerUnit: 50, per100g: n(143, 12.6, 0.7, 9.5, 0) }] },
  { keywords: ["peanut butter"], dish: "Peanut butter", unit: "tbsp", parts: [{ canonicalName: "peanut butter", gramsPerUnit: 16, per100g: n(588, 25, 20, 50, 6) }] },
  { keywords: ["rice cake"], dish: "Rice cakes", unit: "cake", parts: [{ canonicalName: "plain rice cake", gramsPerUnit: 9, per100g: n(387, 8, 81, 2.8, 4.2) }] },
  {
    keywords: ["shake", "whey"],
    dish: "Whey shake",
    unit: "shake",
    parts: [
      { canonicalName: "whey protein", gramsPerUnit: 30, per100g: n(400, 80, 8, 6, 0) },
      { canonicalName: "whole milk", gramsPerUnit: 200, per100g: MILK },
      { canonicalName: "rolled oats", gramsPerUnit: 30, per100g: n(379, 13, 68, 6.5, 10) },
      { canonicalName: "banana", gramsPerUnit: 236, per100g: n(89, 1.1, 23, 0.3, 2.6) },
    ],
  },
  { keywords: ["banana"], dish: "Banana", unit: "banana", parts: [{ canonicalName: "banana", gramsPerUnit: 118, per100g: n(89, 1.1, 23, 0.3, 2.6) }] },
  { keywords: ["oats"], dish: "Oats", unit: "g", parts: [{ canonicalName: "rolled oats", gramsPerUnit: 1, per100g: n(379, 13, 68, 6.5, 10) }] },
  { keywords: ["paneer"], dish: "Paneer", unit: "g", parts: [{ canonicalName: "paneer", gramsPerUnit: 1, per100g: n(265, 18, 3.6, 20, 0) }] },
];

// Longest keyword first, so "milk tea" wins over "tea" and "rice cake" over "rice".
const KEYWORDS = FOODS.flatMap((food) => food.keywords.map((k) => ({ k, food }))).sort(
  (a, b) => b.k.length - a.k.length,
);

const WORD_NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, half: 0.5 };

function parseSegment(segment: string): ParsedDish | null {
  const s = segment.toLowerCase().trim();
  if (!s) return null;
  const hit = KEYWORDS.find(({ k }) => s.includes(k));

  const grams = s.match(/(\d+(?:\.\d+)?)\s*(g|gm|grams?|ml)\b/);
  // "30g whey" is a weight, not a count of 30.
  const count = grams
    ? null
    : (s.match(/^(\d+(?:\.\d+)?)/) ?? s.match(/^(a|an|one|two|three|four|five|six|seven|eight|half)\b/));
  const qty = count ? (WORD_NUMBERS[count[1]] ?? Number(count[1])) : 1;

  if (!hit) {
    // Unknown food: a placeholder so the UI still has something to show.
    return {
      name: segment.trim().slice(0, 60),
      items: [{ canonicalName: s.slice(0, 60), displayName: segment.trim().slice(0, 60), quantity: qty, unit: null, grams: 100, per100g: n(150, 5, 20, 5, 2) }],
    };
  }

  const { food } = hit;
  const items: ParsedItem[] = food.parts.map((part, i) => {
    // An explicit weight applies to single-ingredient foods only.
    const g = grams && food.parts.length === 1 ? Number(grams[1]) : part.gramsPerUnit * qty;
    return {
      canonicalName: part.canonicalName,
      displayName: i === 0 ? segment.trim() : part.canonicalName,
      quantity: grams && food.parts.length === 1 ? Number(grams[1]) : qty,
      unit: grams && food.parts.length === 1 ? grams[2] : food.unit,
      grams: Math.max(1, Math.round(g)),
      per100g: part.per100g,
    };
  });
  return { name: food.dish, items };
}

export function mockParse(foodLog: string): ParsedMeal {
  const segments = foodLog.split(/,|;|\+|\band\b|\bwith\b|\n/i);
  const dishes = segments.map(parseSegment).filter((d): d is ParsedDish => d !== null);
  const safe = dishes.length ? dishes : [parseSegment(foodLog || "food")!];
  return {
    mealName: safe.map((d) => d.name).slice(0, 3).join(", "),
    dishes: safe,
  };
}

export const mockProvider: LlmProvider = {
  name: "mock",
  model: "canned-v1",
  async parseMeal({ user }): Promise<LlmRawResult> {
    const foodLog = user.split("FOOD LOG:\n")[1] ?? user;
    await new Promise((r) => setTimeout(r, 400)); // feel like a network call
    return { json: mockParse(foodLog), usage: {} };
  },
};
