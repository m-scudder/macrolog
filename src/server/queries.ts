import "server-only";
import { and, asc, desc, eq, inArray, isNull, lte } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { DishSnapshot, Nutrients } from "@/lib/nutrition";

const { users, profiles, targets, logEntries, logDishes, logItems, savedMeals, savedMealVersions, ingredients } = schema;

export function pickNutrients(row: Nutrients): Nutrients {
  return { kcal: row.kcal, proteinG: row.proteinG, carbsG: row.carbsG, fatG: row.fatG, fibreG: row.fibreG };
}

export async function getUser(userId: string) {
  const db = await getDb();
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  return u ?? null;
}

export async function getProfile(userId: string) {
  const db = await getDb();
  const [p] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  return p ?? null;
}

/** Targets in force on a given date. */
export async function getTargets(userId: string, date: string) {
  const db = await getDb();
  const [t] = await db
    .select()
    .from(targets)
    .where(and(eq(targets.userId, userId), lte(targets.effectiveFrom, date)))
    .orderBy(desc(targets.effectiveFrom), desc(targets.createdAt))
    .limit(1);
  return t ?? null;
}

export type EntryView = {
  id: string;
  eatenAt: Date;
  rawText: string | null;
  source: "llm" | "card" | "card_edited";
  totals: Nutrients;
  dishes: (DishSnapshot & { totals: Nutrients })[];
};

export async function getDayEntries(userId: string, date: string): Promise<EntryView[]> {
  const db = await getDb();
  const entries = await db
    .select()
    .from(logEntries)
    .where(and(eq(logEntries.userId, userId), eq(logEntries.localDate, date), isNull(logEntries.deletedAt)))
    .orderBy(desc(logEntries.eatenAt));
  if (!entries.length) return [];

  const dishes = await db
    .select()
    .from(logDishes)
    .where(inArray(logDishes.logEntryId, entries.map((e) => e.id)))
    .orderBy(asc(logDishes.position));
  const items = dishes.length
    ? await db
        .select()
        .from(logItems)
        .where(inArray(logItems.logDishId, dishes.map((d) => d.id)))
        .orderBy(asc(logItems.position))
    : [];

  return entries.map((e) => ({
    id: e.id,
    eatenAt: e.eatenAt,
    rawText: e.rawText,
    source: e.source,
    totals: pickNutrients(e),
    dishes: dishes
      .filter((d) => d.logEntryId === e.id)
      .map((d) => ({
        name: d.name,
        totals: pickNutrients(d),
        items: items
          .filter((i) => i.logDishId === d.id)
          .map((i) => ({
            canonicalName: i.canonicalName,
            displayName: i.displayName,
            quantity: i.quantity,
            unit: i.unit,
            grams: i.grams,
            per100g: perHundred(pickNutrients(i), i.grams),
          })),
      })),
  }));
}

function perHundred(n: Nutrients, grams: number): Nutrients {
  const f = grams > 0 ? 100 / grams : 0;
  return { kcal: n.kcal * f, proteinG: n.proteinG * f, carbsG: n.carbsG * f, fatG: n.fatG * f, fibreG: n.fibreG * f };
}

export type CardView = {
  id: string;
  kind: "dish" | "meal";
  name: string;
  typicalMinuteOfDay: number;
  versionId: string;
  versionNo: number;
  totals: Nutrients;
  dishes: DishSnapshot[];
};

export async function getCards(userId: string): Promise<CardView[]> {
  const db = await getDb();
  const rows = await db
    .select({ card: savedMeals, version: savedMealVersions })
    .from(savedMeals)
    .innerJoin(savedMealVersions, eq(savedMealVersions.id, savedMeals.currentVersionId))
    .where(and(eq(savedMeals.userId, userId), eq(savedMeals.hidden, false)));
  return rows.map(({ card, version }) => ({
    id: card.id,
    kind: card.kind,
    name: card.name,
    typicalMinuteOfDay: card.typicalMinuteOfDay,
    versionId: version.id,
    versionNo: version.versionNo,
    totals: pickNutrients(version),
    dishes: version.dishes,
  }));
}

export async function getKnownIngredientNames(userId: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .select({ name: ingredients.canonicalName })
    .from(ingredients)
    .where(eq(ingredients.userId, userId))
    .orderBy(asc(ingredients.canonicalName));
  return rows.map((r) => r.name);
}
