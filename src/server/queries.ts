import "server-only";
import { and, asc, desc, eq, inArray, isNull, lt, lte, sql } from "drizzle-orm";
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
  status: "suggested" | "active" | "hidden";
  createdAt: Date;
  typicalMinuteOfDay: number;
  versionId: string;
  versionNo: number;
  totals: Nutrients;
  dishes: DishSnapshot[];
};

/** Active cards by default; pass statuses for suggestions (Home) or hidden ones (Settings). */
export async function getCards(
  userId: string,
  { statuses = ["active"] }: { statuses?: CardView["status"][] } = {},
): Promise<CardView[]> {
  const db = await getDb();
  const rows = await db
    .select({ card: savedMeals, version: savedMealVersions })
    .from(savedMeals)
    .innerJoin(savedMealVersions, eq(savedMealVersions.id, savedMeals.currentVersionId))
    .where(and(eq(savedMeals.userId, userId), inArray(savedMeals.status, statuses)))
    .orderBy(asc(savedMeals.name));
  return rows.map(({ card, version }) => ({
    id: card.id,
    kind: card.kind,
    name: card.name,
    status: card.status,
    createdAt: card.createdAt,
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

// ---------- history ----------

export type DaySummary = { date: string; entries: number; totals: Nutrients };

/** Per-day totals before `beforeDate`, newest first. */
export async function getDaySummaries(userId: string, beforeDate: string, limit = 90): Promise<DaySummary[]> {
  const db = await getDb();
  const rows = await db
    .select({
      date: logEntries.localDate,
      entries: sql<number>`count(*)::int`,
      kcal: sql<number>`sum(${logEntries.kcal})`,
      proteinG: sql<number>`sum(${logEntries.proteinG})`,
      carbsG: sql<number>`sum(${logEntries.carbsG})`,
      fatG: sql<number>`sum(${logEntries.fatG})`,
      fibreG: sql<number>`sum(${logEntries.fibreG})`,
    })
    .from(logEntries)
    .where(and(eq(logEntries.userId, userId), isNull(logEntries.deletedAt), lt(logEntries.localDate, beforeDate)))
    .groupBy(logEntries.localDate)
    .orderBy(desc(logEntries.localDate))
    .limit(limit);
  return rows.map((r) => ({
    date: r.date,
    entries: Number(r.entries),
    totals: {
      kcal: Number(r.kcal),
      proteinG: Number(r.proteinG),
      carbsG: Number(r.carbsG),
      fatG: Number(r.fatG),
      fibreG: Number(r.fibreG),
    },
  }));
}

export type TargetRow = Nutrients & { effectiveFrom: string };

/** All target changes, oldest first; pair with targetsOn(). */
export async function getTargetsHistory(userId: string): Promise<TargetRow[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(targets)
    .where(eq(targets.userId, userId))
    .orderBy(asc(targets.effectiveFrom), asc(targets.createdAt));
  return rows.map((t) => ({ ...pickNutrients(t), effectiveFrom: t.effectiveFrom }));
}

/** Targets in force on `date`: the last change on or before it (or the first ever, for older days). */
export function targetsOn(date: string, history: TargetRow[]): Nutrients | null {
  let found: TargetRow | null = null;
  for (const t of history) {
    if (t.effectiveFrom <= date) found = t;
    else break;
  }
  return found ?? history[0] ?? null;
}

// ---------- export ----------

export async function getExportRows(userId: string) {
  const db = await getDb();
  return db
    .select({
      date: logEntries.localDate,
      eatenAt: logEntries.eatenAt,
      source: logEntries.source,
      typed: logEntries.rawText,
      dish: logDishes.name,
      ingredient: logItems.canonicalName,
      grams: logItems.grams,
      kcal: logItems.kcal,
      proteinG: logItems.proteinG,
      carbsG: logItems.carbsG,
      fatG: logItems.fatG,
      fibreG: logItems.fibreG,
    })
    .from(logItems)
    .innerJoin(logDishes, eq(logDishes.id, logItems.logDishId))
    .innerJoin(logEntries, eq(logEntries.id, logDishes.logEntryId))
    .where(and(eq(logEntries.userId, userId), isNull(logEntries.deletedAt)))
    .orderBy(asc(logEntries.eatenAt), asc(logDishes.position), asc(logItems.position));
}
