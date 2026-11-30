import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { mockParse } from "@/lib/llm/mock";
import { createCardFromDishes, deleteEntry, saveLoggedMeal } from "./meals";
import { getCards, getDaySummaries, getExportRows, getKnownIngredientNames, targetsOn, type TargetRow } from "./queries";

const USER = "00000000-0000-0000-0000-0000000000cc";

async function log(text: string, at: string) {
  const meal = mockParse(text);
  return saveLoggedMeal({ userId: USER, eatenAt: new Date(at), rawText: text, source: "llm", mealName: meal.mealName, dishes: meal.dishes });
}

beforeAll(async () => {
  const db = await getDb();
  await db.insert(schema.users).values({ id: USER, timezone: "Asia/Kolkata" });
});

describe("targetsOn", () => {
  const t = (effectiveFrom: string, kcal: number): TargetRow => ({ effectiveFrom, kcal, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 });
  const history = [t("2026-11-01", 2000), t("2026-11-15", 1800), t("2026-11-15", 1850)];

  it("uses the latest change on or before the day", () => {
    expect(targetsOn("2026-11-10", history)?.kcal).toBe(2000);
    expect(targetsOn("2026-11-15", history)?.kcal).toBe(1850);
    expect(targetsOn("2026-11-30", history)?.kcal).toBe(1850);
  });

  it("falls back to the first targets for days before onboarding", () => {
    expect(targetsOn("2026-10-01", history)?.kcal).toBe(2000);
  });
});

describe("day summaries", () => {
  it("sums each local day, skips deleted entries and today", async () => {
    await log("1 cup milk tea", "2026-11-27T04:00:00Z"); // 27 Nov IST
    await log("6 Milk Bikis", "2026-11-27T10:00:00Z");
    await log("2 parathas", "2026-11-27T19:00:00Z"); // 00:30 on 28 Nov IST
    const gone = await log("a plate of poha", "2026-11-28T05:00:00Z");
    await deleteEntry(USER, gone.entryId);
    await log("1 cup milk tea", "2026-11-29T05:00:00Z"); // "today" below

    const days = await getDaySummaries(USER, "2026-11-29");
    expect(days.map((d) => [d.date, d.entries])).toEqual([
      ["2026-11-28", 1],
      ["2026-11-27", 2],
    ]);
    expect(days[1].totals.kcal).toBeGreaterThan(0);
  });
});

describe("hidden cards", () => {
  it("are left out of Home and not suggested again by further logs", async () => {
    for (const d of ["2026-11-20", "2026-11-21", "2026-11-22"]) await log("200 g paneer", `${d}T08:00:00Z`);
    const card = (await getCards(USER, { statuses: ["suggested"] })).find((c) => c.name === "Paneer")!;
    expect(card).toBeDefined();

    const db = await getDb();
    await db.update(schema.savedMeals).set({ status: "active" }).where(eq(schema.savedMeals.id, card.id));
    expect((await getCards(USER)).some((c) => c.id === card.id)).toBe(true);
    await db.update(schema.savedMeals).set({ status: "hidden" }).where(eq(schema.savedMeals.id, card.id));

    expect((await getCards(USER)).some((c) => c.id === card.id)).toBe(false);
    expect((await getCards(USER, { statuses: ["active", "hidden"] })).some((c) => c.id === card.id)).toBe(true);

    const again = await log("200 g paneer", "2026-11-23T08:00:00Z");
    expect(again.suggested).toEqual([]);
  });
});

describe("cards created directly (history import)", () => {
  it("creates a card with its usual time, adds its ingredients to the vocabulary, and never duplicates", async () => {
    const dishes = mockParse("2 parathas").dishes;
    const first = await createCardFromDishes(USER, "dish", "2 parathas", dishes, 15 * 60);
    expect(first.created).toBe(true);

    const card = (await getCards(USER)).find((c) => c.name === "2 parathas")!;
    expect(card.typicalMinuteOfDay).toBe(15 * 60);
    expect(await getKnownIngredientNames(USER)).toContain("whole wheat paratha");

    const again = await createCardFromDishes(USER, "dish", "Parathas again", dishes, 15 * 60);
    expect(again).toMatchObject({ created: false, reason: "same card already exists" });
    const sameName = await createCardFromDishes(USER, "dish", "2 parathas", mockParse("3 parathas").dishes, 600);
    expect(sameName.created).toBe(false);
  });
});

describe("export rows", () => {
  it("has one row per ingredient and excludes deleted entries", async () => {
    const rows = await getExportRows(USER);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((r) => r.dish === "Poha")).toBe(false);
    expect(rows.every((r) => r.grams > 0)).toBe(true);
  });
});
