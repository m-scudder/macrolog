/**
 * Nutrient maths and repeat-meal fingerprints. Pure functions, no I/O.
 * The LLM supplies grams and per-100 g values; all totals are computed here.
 */

export type Nutrients = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
};

export const NUTRIENT_KEYS = ["kcal", "proteinG", "carbsG", "fatG", "fibreG"] as const;

export const ZERO: Nutrients = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 };

/** One ingredient line as stored in a log entry or saved card version. */
export type ItemSnapshot = {
  canonicalName: string;
  displayName: string;
  quantity: number | null;
  unit: string | null;
  grams: number;
  per100g: Nutrients;
};

export type DishSnapshot = {
  name: string;
  items: ItemSnapshot[];
};

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function add(a: Nutrients, b: Nutrients): Nutrients {
  return {
    kcal: a.kcal + b.kcal,
    proteinG: a.proteinG + b.proteinG,
    carbsG: a.carbsG + b.carbsG,
    fatG: a.fatG + b.fatG,
    fibreG: a.fibreG + b.fibreG,
  };
}

export function roundNutrients(n: Nutrients): Nutrients {
  return {
    kcal: Math.round(n.kcal),
    proteinG: round1(n.proteinG),
    carbsG: round1(n.carbsG),
    fatG: round1(n.fatG),
    fibreG: round1(n.fibreG),
  };
}

export function itemNutrients(item: Pick<ItemSnapshot, "grams" | "per100g">): Nutrients {
  const f = item.grams / 100;
  return {
    kcal: item.per100g.kcal * f,
    proteinG: item.per100g.proteinG * f,
    carbsG: item.per100g.carbsG * f,
    fatG: item.per100g.fatG * f,
    fibreG: item.per100g.fibreG * f,
  };
}

export function dishNutrients(dish: DishSnapshot): Nutrients {
  return dish.items.map(itemNutrients).reduce(add, ZERO);
}

export function mealNutrients(dishes: DishSnapshot[]): Nutrients {
  return dishes.map(dishNutrients).reduce(add, ZERO);
}

export function sumNutrients(list: Nutrients[]): Nutrients {
  return list.reduce(add, ZERO);
}

// ---------- fingerprints ----------

/** "Grilled  Chicken Breast " -> "grilled chicken breast" */
export function normaliseName(name: string): string {
  return name.toLowerCase().trim().replace(/\s+/g, " ");
}

/**
 * Small amounts (spices, sugar, oil) round to the nearest 1 g so they don't
 * collapse to 0; everything else rounds to the nearest 5 g, so 150 g and 152 g
 * count as the same meal.
 */
export function roundGrams(grams: number): number {
  if (grams < 20) return Math.max(1, Math.round(grams));
  return Math.round(grams / 5) * 5;
}

/**
 * A readable, order-independent fingerprint, e.g.
 * "milk|150;sugar|5;tea leaves|2". Same ingredients at the same rounded
 * grams -> same fingerprint, regardless of the order typed.
 */
export function dishFingerprint(items: Pick<ItemSnapshot, "canonicalName" | "grams">[]): string {
  // Merge duplicates of the same ingredient before rounding.
  const byName = new Map<string, number>();
  for (const it of items) {
    const key = normaliseName(it.canonicalName);
    byName.set(key, (byName.get(key) ?? 0) + it.grams);
  }
  return [...byName.entries()]
    .map(([name, g]) => `${name}|${roundGrams(g)}`)
    .sort()
    .join(";");
}

export function mealFingerprint(dishes: DishSnapshot[]): string {
  return dishes
    .map((d) => dishFingerprint(d.items))
    .sort()
    .join(" + ");
}

/** Dish cards are fingerprinted like a dish, meal cards like a meal. */
export function cardFingerprint(kind: "dish" | "meal", dishes: DishSnapshot[]): string {
  return kind === "dish" ? dishFingerprint(dishes.flatMap((d) => d.items)) : mealFingerprint(dishes);
}
