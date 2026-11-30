import { beforeAll, describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { mockParse } from "@/lib/llm/mock";
import { deleteEntry, logCard, saveLoggedMeal } from "./meals";
import { getCards, getDayEntries } from "./queries";

// Runs against an in-memory PGlite database (PGLITE_DIR=memory:// in vitest config).
const USER = "00000000-0000-0000-0000-0000000000aa";
const TZ = "Asia/Kolkata";

async function logText(text: string, at: string) {
  const meal = mockParse(text);
  return saveLoggedMeal({
    userId: USER,
    eatenAt: new Date(at),
    rawText: text,
    source: "llm",
    mealName: meal.mealName,
    dishes: meal.dishes,
  });
}

beforeAll(async () => {
  const db = await getDb();
  await db.insert(schema.users).values({ id: USER, timezone: TZ });
});

describe("repeat cards end to end", () => {
  it("creates dish and meal cards on the third identical log, not before", async () => {
    const text = "1 cup milk tea, 6 Milk Bikis";
    const first = await logText(text, "2026-11-27T07:00:00Z"); // 12:30 IST
    const second = await logText(text, "2026-11-28T07:30:00Z"); // 13:00 IST
    expect(first.newCards).toEqual([]);
    expect(second.newCards).toEqual([]);

    const third = await logText(text, "2026-11-29T06:30:00Z"); // 12:00 IST
    expect(third.newCards.sort()).toEqual(["Milk Bikis", "Milk tea", "Milk tea, Milk Bikis"].sort());

    const cards = await getCards(USER);
    expect(cards).toHaveLength(3);
    const meal = cards.find((c) => c.kind === "meal")!;
    expect(meal.typicalMinuteOfDay).toBe(12 * 60 + 30);
    expect(meal.dishes).toHaveLength(2);

    // A fourth identical log doesn't duplicate cards.
    const fourth = await logText(text, "2026-11-30T07:00:00Z");
    expect(fourth.newCards).toEqual([]);
    expect(await getCards(USER)).toHaveLength(3);
  });

  it("a dish repeated inside different meals still becomes a card", async () => {
    await logText("2 parathas with curd", "2026-11-26T10:00:00Z");
    await logText("2 parathas, a plate of poha", "2026-11-27T10:00:00Z");
    const res = await logText("2 parathas and 1 cup coffee", "2026-11-28T10:00:00Z");
    expect(res.newCards).toEqual(["Paratha"]);
  });

  it("tapping a card logs saved values without the LLM, and undo removes it", async () => {
    const tea = (await getCards(USER)).find((c) => c.name === "Milk tea")!;
    const at = new Date("2026-11-30T09:00:00Z");
    const { entryId } = await logCard(USER, tea.id, at);

    let today = await getDayEntries(USER, "2026-11-30");
    const tapped = today.find((e) => e.id === entryId)!;
    expect(tapped.source).toBe("card");
    expect(tapped.totals.kcal).toBeCloseTo(tea.totals.kcal);

    await deleteEntry(USER, entryId);
    today = await getDayEntries(USER, "2026-11-30");
    expect(today.find((e) => e.id === entryId)).toBeUndefined();
  });

  it("card taps don't count toward creating new cards", async () => {
    const before = (await getCards(USER)).length;
    const bikis = (await getCards(USER)).find((c) => c.name === "Milk Bikis")!;
    for (let i = 0; i < 3; i++) await logCard(USER, bikis.id);
    expect(await getCards(USER)).toHaveLength(before);
  });

  it("another user's card can't be tapped", async () => {
    const tea = (await getCards(USER)).find((c) => c.name === "Milk tea")!;
    await expect(logCard("00000000-0000-0000-0000-0000000000bb", tea.id)).rejects.toThrow();
  });
});
