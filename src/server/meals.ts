import "server-only";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { getDb, schema, type Db } from "@/db";
import {
  cardFingerprint,
  dishFingerprint,
  dishNutrients,
  itemNutrients,
  mealFingerprint,
  mealNutrients,
  normaliseName,
  type DishSnapshot,
} from "@/lib/nutrition";
import { localDate, minuteOfDay, shouldCreateCard, typicalMinute } from "@/lib/repeats";

const { users, ingredients, logEntries, logDishes, logItems, savedMeals, savedMealVersions } = schema;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type NewEntry = {
  userId: string;
  eatenAt: Date;
  rawText: string | null;
  source: "llm" | "card" | "card_edited";
  savedMealVersionId?: string | null;
  llmCallId?: string | null;
  dishes: DishSnapshot[];
};

async function userTimezone(tx: Tx, userId: string): Promise<string> {
  const [u] = await tx.select({ tz: users.timezone }).from(users).where(eq(users.id, userId));
  return u?.tz ?? "UTC";
}

async function insertEntry(tx: Tx, e: NewEntry, tz: string): Promise<string> {
  const totals = mealNutrients(e.dishes);
  const [entry] = await tx
    .insert(logEntries)
    .values({
      userId: e.userId,
      eatenAt: e.eatenAt,
      localDate: localDate(e.eatenAt, tz),
      rawText: e.rawText,
      source: e.source,
      savedMealVersionId: e.savedMealVersionId ?? null,
      llmCallId: e.llmCallId ?? null,
      mealFingerprint: mealFingerprint(e.dishes),
      ...totals,
    })
    .returning({ id: logEntries.id });

  for (const [di, dish] of e.dishes.entries()) {
    const [d] = await tx
      .insert(logDishes)
      .values({
        logEntryId: entry.id,
        position: di,
        name: dish.name,
        dishFingerprint: dishFingerprint(dish.items),
        ...dishNutrients(dish),
      })
      .returning({ id: logDishes.id });

    for (const [ii, item] of dish.items.entries()) {
      const canonicalName = normaliseName(item.canonicalName);
      // Grow the user's vocabulary; the first values seen for a name are kept.
      await tx
        .insert(ingredients)
        .values({ userId: e.userId, canonicalName, ...item.per100g, source: "llm" })
        .onConflictDoNothing();
      const [ing] = await tx
        .select({ id: ingredients.id })
        .from(ingredients)
        .where(and(eq(ingredients.userId, e.userId), eq(ingredients.canonicalName, canonicalName)));
      await tx.insert(logItems).values({
        logDishId: d.id,
        position: ii,
        ingredientId: ing?.id ?? null,
        canonicalName,
        displayName: item.displayName,
        quantity: item.quantity,
        unit: item.unit,
        grams: item.grams,
        ...itemNutrients(item),
      });
    }
  }
  return entry.id;
}

async function cardExists(tx: Tx, userId: string, kind: "dish" | "meal", fingerprint: string) {
  const [row] = await tx
    .select({ id: savedMeals.id })
    .from(savedMealVersions)
    .innerJoin(savedMeals, eq(savedMeals.id, savedMealVersions.savedMealId))
    .where(and(eq(savedMeals.userId, userId), eq(savedMeals.kind, kind), eq(savedMealVersions.fingerprint, fingerprint)))
    .limit(1);
  return Boolean(row);
}

async function createCard(
  tx: Tx,
  userId: string,
  kind: "dish" | "meal",
  name: string,
  dishes: DishSnapshot[],
  fingerprint: string,
  minutes: number[],
) {
  const [card] = await tx
    .insert(savedMeals)
    .values({ userId, kind, name: name.slice(0, 60), typicalMinuteOfDay: typicalMinute(minutes) })
    .returning({ id: savedMeals.id });
  const [version] = await tx
    .insert(savedMealVersions)
    .values({ savedMealId: card.id, versionNo: 1, fingerprint, dishes, ...mealNutrients(dishes) })
    .returning({ id: savedMealVersions.id });
  await tx.update(savedMeals).set({ currentVersionId: version.id }).where(eq(savedMeals.id, card.id));
}

/**
 * After an LLM-logged entry, turn any dish or whole meal seen CARD_THRESHOLD
 * times into a card. Only LLM logs count; card taps never create cards.
 */
async function detectRepeats(tx: Tx, userId: string, entryId: string, e: NewEntry, tz: string, mealName: string) {
  const created: { name: string; kind: "dish" | "meal" }[] = [];
  const now = minuteOfDay(e.eatenAt, tz);
  const seen = new Set<string>();

  for (const dish of e.dishes) {
    const fp = dishFingerprint(dish.items);
    if (seen.has(fp)) continue;
    seen.add(fp);
    const prior = await tx
      .select({ eatenAt: logEntries.eatenAt })
      .from(logDishes)
      .innerJoin(logEntries, eq(logEntries.id, logDishes.logEntryId))
      .where(
        and(
          eq(logEntries.userId, userId),
          isNull(logEntries.deletedAt),
          eq(logEntries.source, "llm"),
          eq(logDishes.dishFingerprint, fp),
          ne(logEntries.id, entryId),
        ),
      );
    if (shouldCreateCard(prior.length, await cardExists(tx, userId, "dish", fp))) {
      await createCard(tx, userId, "dish", dish.name, [dish], fp, [...prior.map((p) => minuteOfDay(p.eatenAt, tz)), now]);
      created.push({ name: dish.name, kind: "dish" });
    }
  }

  if (e.dishes.length > 1) {
    const fp = mealFingerprint(e.dishes);
    const prior = await tx
      .select({ eatenAt: logEntries.eatenAt })
      .from(logEntries)
      .where(
        and(
          eq(logEntries.userId, userId),
          isNull(logEntries.deletedAt),
          eq(logEntries.source, "llm"),
          eq(logEntries.mealFingerprint, fp),
          ne(logEntries.id, entryId),
        ),
      );
    if (shouldCreateCard(prior.length, await cardExists(tx, userId, "meal", fp))) {
      await createCard(tx, userId, "meal", mealName, e.dishes, fp, [...prior.map((p) => minuteOfDay(p.eatenAt, tz)), now]);
      created.push({ name: mealName, kind: "meal" });
    }
  }
  return created;
}

/** Save an LLM-parsed (and possibly user-adjusted) meal. Returns any new card names. */
export async function saveLoggedMeal(e: NewEntry & { mealName: string }) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const tz = await userTimezone(tx, e.userId);
    const entryId = await insertEntry(tx, e, tz);
    const newCards = e.source === "llm" ? await detectRepeats(tx, e.userId, entryId, e, tz, e.mealName) : [];
    return { entryId, newCards };
  });
}

async function loadCard(tx: Tx, userId: string, cardId: string) {
  const [row] = await tx
    .select({ card: savedMeals, version: savedMealVersions })
    .from(savedMeals)
    .innerJoin(savedMealVersions, eq(savedMealVersions.id, savedMeals.currentVersionId))
    .where(and(eq(savedMeals.id, cardId), eq(savedMeals.userId, userId)));
  if (!row) throw new Error("Card not found");
  return row;
}

/** Nudge a card's usual time toward when it's actually eaten (weight ~1/5). */
async function nudgeTypicalTime(tx: Tx, cardId: string, current: number, eatenAt: Date, tz: string) {
  const updated = typicalMinute([current, current, current, current, minuteOfDay(eatenAt, tz)]);
  await tx.update(savedMeals).set({ typicalMinuteOfDay: updated }).where(eq(savedMeals.id, cardId));
}

/** Log a card instantly from its current version. No LLM call. */
export async function logCard(userId: string, cardId: string, eatenAt = new Date()) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const row = await loadCard(tx, userId, cardId);
    const tz = await userTimezone(tx, userId);
    const entryId = await insertEntry(
      tx,
      { userId, eatenAt, rawText: null, source: "card", savedMealVersionId: row.version.id, dishes: row.version.dishes },
      tz,
    );
    await nudgeTypicalTime(tx, cardId, row.card.typicalMinuteOfDay, eatenAt, tz);
    return { entryId, name: row.card.name };
  });
}

export type EditedCardMode = "unchanged" | "today" | "new_version";

/**
 * Log an edited card.
 * - Same ingredients and rounded grams as the card: logged as a plain card tap.
 * - saveAsNewVersion false: logged once as "card_edited"; the card is untouched.
 * - saveAsNewVersion true: a new version becomes the card's current one
 *   (old versions are kept, so past entries stay accurate), then it's logged.
 */
export async function logEditedCard(
  userId: string,
  cardId: string,
  dishes: DishSnapshot[],
  saveAsNewVersion: boolean,
  eatenAt = new Date(),
) {
  if (dishes.length === 0 || dishes.some((d) => d.items.length === 0)) throw new Error("Nothing to log");
  const db = await getDb();
  return db.transaction(async (tx) => {
    const row = await loadCard(tx, userId, cardId);
    const tz = await userTimezone(tx, userId);
    const fp = cardFingerprint(row.card.kind, dishes);

    let mode: EditedCardMode;
    let versionId = row.version.id;
    let source: NewEntry["source"] = "card_edited";

    if (fp === row.version.fingerprint) {
      mode = "unchanged";
      source = "card";
      dishes = row.version.dishes;
    } else if (saveAsNewVersion) {
      mode = "new_version";
      source = "card";
      const [{ maxNo }] = await tx
        .select({ maxNo: sql<number>`coalesce(max(${savedMealVersions.versionNo}), 0)` })
        .from(savedMealVersions)
        .where(eq(savedMealVersions.savedMealId, cardId));
      const [version] = await tx
        .insert(savedMealVersions)
        .values({ savedMealId: cardId, versionNo: Number(maxNo) + 1, fingerprint: fp, dishes, ...mealNutrients(dishes) })
        .returning({ id: savedMealVersions.id });
      versionId = version.id;
      await tx.update(savedMeals).set({ currentVersionId: versionId }).where(eq(savedMeals.id, cardId));
    } else {
      mode = "today";
    }

    const entryId = await insertEntry(tx, { userId, eatenAt, rawText: null, source, savedMealVersionId: versionId, dishes }, tz);
    await nudgeTypicalTime(tx, cardId, row.card.typicalMinuteOfDay, eatenAt, tz);
    return { entryId, name: row.card.name, mode };
  });
}

/** Soft delete: powers both Undo and Delete. */
export async function deleteEntry(userId: string, entryId: string) {
  const db = await getDb();
  await db
    .update(logEntries)
    .set({ deletedAt: sql`now()` })
    .where(and(eq(logEntries.id, entryId), eq(logEntries.userId, userId)));
}

/**
 * Create a card directly, without three logs (used to bring over repeat meals
 * from the old spreadsheet, with macros freshly computed by the app's LLM).
 * Skips a card whose fingerprint or name already exists, hidden ones included.
 */
export async function createCardFromDishes(
  userId: string,
  kind: "dish" | "meal",
  name: string,
  dishes: DishSnapshot[],
  typicalMinuteOfDay: number,
): Promise<{ created: boolean; reason?: string }> {
  if (dishes.length === 0 || dishes.some((d) => d.items.length === 0)) throw new Error("Nothing to save");
  const db = await getDb();
  return db.transaction(async (tx) => {
    const fp = cardFingerprint(kind, dishes);
    if (await cardExists(tx, userId, kind, fp)) return { created: false, reason: "same card already exists" };
    const [sameName] = await tx
      .select({ id: savedMeals.id })
      .from(savedMeals)
      .where(and(eq(savedMeals.userId, userId), eq(savedMeals.name, name)));
    if (sameName) return { created: false, reason: "a card with this name already exists" };

    for (const item of dishes.flatMap((d) => d.items)) {
      await tx
        .insert(ingredients)
        .values({ userId, canonicalName: normaliseName(item.canonicalName), ...item.per100g, source: "llm" })
        .onConflictDoNothing();
    }
    await createCard(tx, userId, kind, name, dishes, fp, [typicalMinuteOfDay]);
    return { created: true };
  });
}
