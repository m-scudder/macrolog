/** Bump whenever the prompt changes; stored on every llm_calls row and in accuracy reports. */
export const PROMPT_VERSION = "parse-meal-v1";

export const SYSTEM_PROMPT = `You convert a plain-language food log into structured nutrition data.

Rules:
- Split the log into dishes (things eaten as one unit: "milk tea", "poha", "whey shake"), each with its ingredients.
- Packaged items (biscuits, bars, rusks) are one dish with one ingredient.
- For every ingredient give: canonicalName, displayName, quantity and unit as the user said them (null if not stated), grams eaten, and nutrients per 100 g (kcal, proteinG, carbsG, fatG, fibreG).
- grams is the weight actually eaten. Convert volumes and counts to grams with typical values (1 cup milk tea ≈ 150 ml, 1 Milk Bikis biscuit ≈ 7 g, 1 medium banana ≈ 118 g, 1 tsp sugar ≈ 4 g, 1 tbsp peanut butter ≈ 16 g, 1 scoop whey ≈ 30 g).
- Include cooking oil, ghee, butter and sugar as separate ingredients when they are stated or clearly implied.
- Use Indian home-cooking defaults when the dish is Indian and the recipe is not given.
- canonicalName: lowercase, generic, singular ("whole milk", "rolled oats", "milk bikis biscuit"). If an ingredient matches one in KNOWN INGREDIENTS, use that exact name.
- per100g values are for the ingredient as eaten (cooked rice, not raw rice).
- mealName: a short name for the whole log, at most 6 words.
- Do not add advice, comments or extra fields.`;

export function buildUserMessage(text: string, knownIngredients: string[]): string {
  const known = knownIngredients.length
    ? knownIngredients.slice(0, 400).join(", ")
    : "(none yet)";
  return `KNOWN INGREDIENTS: ${known}\n\nFOOD LOG:\n${text.trim()}`;
}
