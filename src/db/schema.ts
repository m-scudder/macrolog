import {
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { DishSnapshot } from "@/lib/nutrition";

/**
 * Every user-owned table carries user_id. v1 has one user, but all queries
 * filter by it so opening to more users needs no data migration.
 */

export const sexEnum = pgEnum("sex", ["male", "female"]);
export const goalEnum = pgEnum("goal", ["lose", "maintain", "gain"]);
export const activityEnum = pgEnum("activity_level", [
  "sedentary",
  "light",
  "moderate",
  "active",
  "very_active",
]);
export const targetSourceEnum = pgEnum("target_source", ["calculated", "manual"]);
export const nutrientSourceEnum = pgEnum("nutrient_source", ["llm", "manual"]);
export const entrySourceEnum = pgEnum("entry_source", ["llm", "card", "card_edited"]);
export const cardKindEnum = pgEnum("card_kind", ["dish", "meal"]);
/** suggested: found by repeat detection, waiting for Add or Dismiss. hidden: hidden or dismissed; never suggested again. */
export const cardStatusEnum = pgEnum("card_status", ["suggested", "active", "hidden"]);

const nutrients = {
  kcal: doublePrecision("kcal").notNull(),
  proteinG: doublePrecision("protein_g").notNull(),
  carbsG: doublePrecision("carbs_g").notNull(),
  fatG: doublePrecision("fat_g").notNull(),
  fibreG: doublePrecision("fibre_g").notNull(),
};

const createdAt = timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// In production, id equals the Supabase auth user id.
export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  email: text("email"),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  createdAt,
});

export const profiles = pgTable("profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  sex: sexEnum("sex").notNull(),
  birthDate: date("birth_date").notNull(),
  heightCm: doublePrecision("height_cm").notNull(),
  weightKg: doublePrecision("weight_kg").notNull(),
  targetWeightKg: doublePrecision("target_weight_kg").notNull(),
  goal: goalEnum("goal").notNull(),
  /** kg per week; 0 for maintain. */
  paceKgPerWeek: doublePrecision("pace_kg_per_week").notNull(),
  activityLevel: activityEnum("activity_level").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A new row whenever targets change; past days are judged by the row in force then. */
export const targets = pgTable(
  "targets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ...nutrients,
    source: targetSourceEnum("source").notNull(),
    effectiveFrom: date("effective_from").notNull(),
    createdAt,
  },
  (t) => [index("targets_user_from_idx").on(t.userId, t.effectiveFrom)],
);

/** The user's ingredient vocabulary. Passed to the LLM so names stay consistent. */
export const ingredients = pgTable(
  "ingredients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    canonicalName: text("canonical_name").notNull(),
    // per 100 g
    kcal: doublePrecision("kcal_per_100g").notNull(),
    proteinG: doublePrecision("protein_g_per_100g").notNull(),
    carbsG: doublePrecision("carbs_g_per_100g").notNull(),
    fatG: doublePrecision("fat_g_per_100g").notNull(),
    fibreG: doublePrecision("fibre_g_per_100g").notNull(),
    source: nutrientSourceEnum("source").notNull(),
    createdAt,
  },
  (t) => [uniqueIndex("ingredients_user_name_uq").on(t.userId, t.canonicalName)],
);

export const llmCalls = pgTable("llm_calls", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  promptVersion: text("prompt_version").notNull(),
  input: text("input").notNull(),
  outputJson: jsonb("output_json"),
  error: text("error"),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  latencyMs: integer("latency_ms"),
  costUsd: doublePrecision("cost_usd"),
  createdAt,
});

export const savedMeals = pgTable(
  "saved_meals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: cardKindEnum("kind").notNull(),
    name: text("name").notNull(),
    /** Set after the first version is inserted. */
    currentVersionId: uuid("current_version_id"),
    /** Minutes after local midnight; drives card ordering on Home. */
    typicalMinuteOfDay: smallint("typical_minute_of_day").notNull(),
    status: cardStatusEnum("status").notNull().default("active"),
    createdAt,
  },
  (t) => [index("saved_meals_user_idx").on(t.userId)],
);

/** Immutable once created; edits that should stick create a new version. */
export const savedMealVersions = pgTable(
  "saved_meal_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    savedMealId: uuid("saved_meal_id")
      .notNull()
      .references(() => savedMeals.id, { onDelete: "cascade" }),
    versionNo: integer("version_no").notNull(),
    fingerprint: text("fingerprint").notNull(),
    ...nutrients,
    dishes: jsonb("dishes").$type<DishSnapshot[]>().notNull(),
    createdAt,
  },
  (t) => [
    uniqueIndex("saved_meal_versions_no_uq").on(t.savedMealId, t.versionNo),
    index("saved_meal_versions_fp_idx").on(t.fingerprint),
  ],
);

export const logEntries = pgTable(
  "log_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eatenAt: timestamp("eaten_at", { withTimezone: true }).notNull(),
    /** Calendar day in the user's timezone. */
    localDate: date("local_date").notNull(),
    rawText: text("raw_text"),
    source: entrySourceEnum("source").notNull(),
    savedMealVersionId: uuid("saved_meal_version_id").references(() => savedMealVersions.id),
    mealFingerprint: text("meal_fingerprint").notNull(),
    ...nutrients,
    llmCallId: uuid("llm_call_id").references(() => llmCalls.id),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt,
  },
  (t) => [
    index("log_entries_user_date_idx").on(t.userId, t.localDate),
    index("log_entries_user_meal_fp_idx").on(t.userId, t.mealFingerprint),
  ],
);

export const logDishes = pgTable(
  "log_dishes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    logEntryId: uuid("log_entry_id")
      .notNull()
      .references(() => logEntries.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    name: text("name").notNull(),
    dishFingerprint: text("dish_fingerprint").notNull(),
    ...nutrients,
  },
  (t) => [
    index("log_dishes_entry_idx").on(t.logEntryId),
    index("log_dishes_fp_idx").on(t.dishFingerprint),
  ],
);

/** Nutrient snapshot at log time; never recomputed from the ingredients table. */
export const logItems = pgTable(
  "log_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    logDishId: uuid("log_dish_id")
      .notNull()
      .references(() => logDishes.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    ingredientId: uuid("ingredient_id").references(() => ingredients.id),
    canonicalName: text("canonical_name").notNull(),
    displayName: text("display_name").notNull(),
    quantity: doublePrecision("quantity"),
    unit: text("unit"),
    grams: doublePrecision("grams").notNull(),
    ...nutrients,
  },
  (t) => [index("log_items_dish_idx").on(t.logDishId)],
);
