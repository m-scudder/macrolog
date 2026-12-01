import { beforeAll, describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { mockParse } from "@/lib/llm/mock";
import { deleteEntry, logCard, logEditedCard, saveEntryAsCard, saveLoggedMeal, setCardStatus } from "./meals";
import { getCards, getDayEntries } from "./queries";

// Runs against an in-memory PGlite database (PGLITE_DIR=memory:// in vitest config).
const USER = "00000000-0000-0000-0000-0000000000aa";
const TZ = "Asia/Kolkata";

async function logText(text: string, at: string) {
  const meal = mockParse(text);
  return saveLoggedMeal({
    userId: USER,
    eatenAt: new Date(at),
    loggedAt: new Date(at),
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
  it("suggests dish and meal cards on the third identical log, not before, and adds nothing on its own", async () => {
    const text = "1 cup milk tea, 6 Milk Bikis";
    const first = await logText(text, "2026-11-27T07:00:00Z"); // 12:30 IST
    const second = await logText(text, "2026-11-28T07:30:00Z"); // 13:00 IST
    expect(first.suggested).toEqual([]);
    expect(second.suggested).toEqual([]);

    const third = await logText(text, "2026-11-29T06:30:00Z"); // 12:00 IST
    expect(third.suggested).toEqual([
      { name: "Milk tea", kind: "dish" },
      { name: "Milk Bikis", kind: "dish" },
      { name: "Milk tea, Milk Bikis", kind: "meal" },
    ]);

    expect(await getCards(USER)).toHaveLength(0); // nothing on Home until added
    const suggestions = await getCards(USER, { statuses: ["suggested"] });
    expect(suggestions).toHaveLength(3);
    const meal = suggestions.find((c) => c.kind === "meal")!;
    expect(meal.typicalMinuteOfDay).toBe(12 * 60 + 30);
    expect(meal.dishes).toHaveLength(2);

    // A fourth identical log doesn't suggest again.
    const fourth = await logText(text, "2026-11-30T07:00:00Z");
    expect(fourth.suggested).toEqual([]);

    // Add all three; the tests below use them as cards.
    for (const c of suggestions) await setCardStatus(USER, c.id, "active");
    expect(await getCards(USER)).toHaveLength(3);
    expect(await getCards(USER, { statuses: ["suggested"] })).toHaveLength(0);
  });

  it("a dismissed suggestion is never suggested again", async () => {
    for (const d of ["2026-11-20", "2026-11-21", "2026-11-22"]) await logText("a plate of poha", `${d}T03:00:00Z`);
    const poha = (await getCards(USER, { statuses: ["suggested"] })).find((c) => c.name === "Poha")!;
    await setCardStatus(USER, poha.id, "hidden");
    const again = await logText("a plate of poha", "2026-11-23T03:00:00Z");
    expect(again.suggested).toEqual([]);
    expect((await getCards(USER, { statuses: ["suggested", "active"] })).some((c) => c.id === poha.id)).toBe(false);
  });

  it("a dish repeated inside different meals still becomes a card", async () => {
    await logText("2 parathas with curd", "2026-11-26T10:00:00Z");
    await logText("2 parathas, a plate of poha", "2026-11-27T10:00:00Z");
    const res = await logText("2 parathas and 1 cup coffee", "2026-11-28T10:00:00Z");
    expect(res.suggested).toEqual([{ name: "Paratha", kind: "dish" }]);
  });

  it("Save as card works from the first log: a dish, the whole meal, and no duplicates", async () => {
    const { entryId } = await logText("2 rice cakes, 2 tbsp peanut butter", "2026-11-25T12:30:00Z");

    const dish = await saveEntryAsCard(USER, entryId, 1);
    expect(dish.created).toBe(true);
    const whole = await saveEntryAsCard(USER, entryId, "meal");
    expect(whole.created).toBe(true);
    expect(await saveEntryAsCard(USER, entryId, "meal")).toMatchObject({ created: false, reason: "same card already exists" });

    const cards = await getCards(USER);
    const pb = cards.find((c) => c.name === "Peanut butter")!;
    const meal = cards.find((c) => c.name === "Rice cakes, Peanut butter")!;
    expect(pb.kind).toBe("dish");
    expect(meal.kind).toBe("meal");
    expect(meal.typicalMinuteOfDay).toBe(18 * 60); // 12:30 UTC = 18:00 IST
    // Same nutrients as what was logged.
    const logged = (await getDayEntries(USER, "2026-11-25")).find((e) => e.id === entryId)!;
    expect(meal.totals.kcal).toBeCloseTo(logged.totals.kcal);
  });

  it("Save as card on a suggested dish adds that suggestion instead of a duplicate", async () => {
    for (const d of ["2026-11-10", "2026-11-11"]) await logText("200 g paneer", `${d}T14:00:00Z`);
    const third = await logText("200 g paneer", "2026-11-12T14:00:00Z");
    const suggestion = (await getCards(USER, { statuses: ["suggested"] })).find((c) => c.name === "Paneer")!;
    const res = await saveEntryAsCard(USER, third.entryId, 0);
    expect(res).toMatchObject({ created: true, cardId: suggestion.id });
    expect((await getCards(USER)).filter((c) => c.name === "Paneer")).toHaveLength(1);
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

  it("editing with no real change logs as a plain card tap", async () => {
    const tea = (await getCards(USER)).find((c) => c.name === "Milk tea")!;
    // Milk 100 g -> 101 g rounds to the same 5 g bucket; small items (sugar) left as is.
    const same = tea.dishes.map((d) => ({
      ...d,
      items: d.items.map((it) => ({ ...it, grams: it.grams >= 20 ? it.grams + 1 : it.grams })),
    }));
    const res = await logEditedCard(USER, tea.id, same, true);
    expect(res.mode).toBe("unchanged");
    const after = (await getCards(USER)).find((c) => c.id === tea.id)!;
    expect(after.versionNo).toBe(1);
  });

  it("'log for today' records the edit once and leaves the card alone", async () => {
    const tea = (await getCards(USER)).find((c) => c.name === "Milk tea")!;
    const doubled = tea.dishes.map((d) => ({ ...d, items: d.items.map((it) => ({ ...it, grams: it.grams * 2 })) }));
    const at = new Date("2026-11-30T10:00:00Z");
    const res = await logEditedCard(USER, tea.id, doubled, false, at);
    expect(res.mode).toBe("today");

    const entry = (await getDayEntries(USER, "2026-11-30")).find((e) => e.id === res.entryId)!;
    expect(entry.source).toBe("card_edited");
    expect(entry.totals.kcal).toBeCloseTo(tea.totals.kcal * 2);

    const after = (await getCards(USER)).find((c) => c.id === tea.id)!;
    expect(after.versionNo).toBe(1);
    expect(after.totals.kcal).toBeCloseTo(tea.totals.kcal);
  });

  it("'save as new version' replaces the card from now on and keeps old entries intact", async () => {
    const tea = (await getCards(USER)).find((c) => c.name === "Milk tea")!;
    const noSugar = tea.dishes.map((d) => ({ ...d, items: d.items.filter((it) => it.canonicalName !== "sugar") }));
    const res = await logEditedCard(USER, tea.id, noSugar, true, new Date("2026-11-30T11:00:00Z"));
    expect(res.mode).toBe("new_version");

    const after = (await getCards(USER)).find((c) => c.id === tea.id)!;
    expect(after.versionNo).toBe(2);
    expect(after.totals.kcal).toBeLessThan(tea.totals.kcal);
    expect(after.dishes[0].items.some((it) => it.canonicalName === "sugar")).toBe(false);

    // The next plain tap uses version 2.
    const { entryId } = await logCard(USER, tea.id, new Date("2026-11-30T12:00:00Z"));
    const entry = (await getDayEntries(USER, "2026-11-30")).find((e) => e.id === entryId)!;
    expect(entry.totals.kcal).toBeCloseTo(after.totals.kcal);

    // Earlier entries still show what was actually eaten.
    const nov29 = await getDayEntries(USER, "2026-11-29");
    expect(nov29.some((e) => e.dishes.some((d) => d.items.some((it) => it.canonicalName === "sugar")))).toBe(true);
  });

  it("another user's card can't be edited", async () => {
    const tea = (await getCards(USER)).find((c) => c.name === "Milk tea")!;
    await expect(logEditedCard("00000000-0000-0000-0000-0000000000bb", tea.id, tea.dishes, true)).rejects.toThrow();
  });

  it("another user's card can't be tapped", async () => {
    const tea = (await getCards(USER)).find((c) => c.name === "Milk tea")!;
    await expect(logCard("00000000-0000-0000-0000-0000000000bb", tea.id)).rejects.toThrow();
  });
});

describe("logging for an earlier day", () => {
  const BACK = "00000000-0000-0000-0000-0000000000bb";

  async function logFor(text: string, eatenAt: string, loggedAt: string) {
    const meal = mockParse(text);
    return saveLoggedMeal({
      userId: BACK,
      eatenAt: new Date(eatenAt),
      loggedAt: new Date(loggedAt),
      rawText: text,
      source: "llm",
      mealName: meal.mealName,
      dishes: meal.dishes,
    });
  }

  beforeAll(async () => {
    const db = await getDb();
    await db.insert(schema.users).values({ id: BACK, timezone: TZ });
  });

  it("files the entry under the chosen day, counts it as a repeat, and ignores its guessed time", async () => {
    // Logged at 21:00 IST on the 29th for the 28th; the other two in real time at 08:00 IST.
    await logFor("a bowl of oats", "2026-11-27T02:30:00Z", "2026-11-27T02:30:00Z");
    await logFor("a bowl of oats", "2026-11-28T15:30:00Z", "2026-11-29T15:30:00Z");
    expect(await getDayEntries(BACK, "2026-11-28")).toHaveLength(1);
    expect(await getDayEntries(BACK, "2026-11-29")).toHaveLength(0);

    const third = await logFor("a bowl of oats", "2026-11-29T02:30:00Z", "2026-11-29T02:30:00Z");
    expect(third.suggested).toEqual([{ name: "Oats", kind: "dish" }]);
    const [oats] = await getCards(BACK, { statuses: ["suggested"] });
    expect(oats.typicalMinuteOfDay).toBe(8 * 60); // not pulled toward 21:00
  });
});
