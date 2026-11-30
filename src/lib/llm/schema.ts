import { z } from "zod";

/** What the LLM must return for a logged meal. Validated before anything is saved. */

const per100g = z.object({
  kcal: z.number().min(0).max(950),
  proteinG: z.number().min(0).max(100),
  carbsG: z.number().min(0).max(100),
  fatG: z.number().min(0).max(100),
  fibreG: z.number().min(0).max(100),
});

export const parsedItemSchema = z.object({
  /** Lowercase generic name; reuses the user's vocabulary when it matches. */
  canonicalName: z.string().min(1),
  /** How the user referred to it, e.g. "Milk Bikis". */
  displayName: z.string().min(1),
  quantity: z.number().positive().nullable(),
  unit: z.string().nullable(),
  grams: z.number().positive().max(5000),
  per100g,
});

export const parsedDishSchema = z.object({
  /** Short dish name, e.g. "Milk tea". Used as the card name. */
  name: z.string().min(1).max(60),
  items: z.array(parsedItemSchema).min(1),
});

export const parsedMealSchema = z.object({
  /** Short meal name, e.g. "Tea, Milk Bikis and poha". */
  mealName: z.string().min(1).max(80),
  dishes: z.array(parsedDishSchema).min(1),
});

export type ParsedItem = z.infer<typeof parsedItemSchema>;
export type ParsedDish = z.infer<typeof parsedDishSchema>;
export type ParsedMeal = z.infer<typeof parsedMealSchema>;

/** JSON Schema for providers that support structured output. */
export const parsedMealJsonSchema = z.toJSONSchema(parsedMealSchema);
