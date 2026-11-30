import { describe, expect, it } from "vitest";
import { circularDistance, localDate, minuteOfDay, orderCards, shouldCreateCard, typicalMinute } from "./repeats";

describe("typicalMinute", () => {
  it("averages around midnight correctly", () => {
    expect(typicalMinute([23 * 60 + 30, 30])).toBe(0);
  });
  it("averages normal times", () => {
    expect(typicalMinute([12 * 60, 13 * 60])).toBe(12 * 60 + 30);
  });
});

describe("circularDistance", () => {
  it("wraps around the day", () => {
    expect(circularDistance(10, 1430)).toBe(20);
    expect(circularDistance(600, 720)).toBe(120);
  });
});

describe("orderCards", () => {
  it("puts cards closest to now first", () => {
    const cards = [
      { name: "Dinner", typicalMinuteOfDay: 22 * 60 },
      { name: "Tea", typicalMinuteOfDay: 12 * 60 + 30 },
      { name: "Shake", typicalMinuteOfDay: 20 * 60 },
    ];
    expect(orderCards(cards, 19 * 60).map((c) => c.name)).toEqual(["Shake", "Dinner", "Tea"]);
  });
});

describe("shouldCreateCard", () => {
  it("creates on the third identical log only", () => {
    expect(shouldCreateCard(1, false)).toBe(false);
    expect(shouldCreateCard(2, false)).toBe(true);
    expect(shouldCreateCard(5, true)).toBe(false);
  });
});

describe("timezone helpers", () => {
  it("uses the user's timezone for date and minute", () => {
    const d = new Date("2026-11-29T20:00:00Z"); // 01:30 next day in IST
    expect(localDate(d, "Asia/Kolkata")).toBe("2026-11-30");
    expect(minuteOfDay(d, "Asia/Kolkata")).toBe(90);
  });
});
