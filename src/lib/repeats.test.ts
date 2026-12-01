import { describe, expect, it } from "vitest";
import {
  addDays,
  atLocalTime,
  circularDistance,
  eatenAtFor,
  isBackdated,
  isLoggableDay,
  localDate,
  minuteOfDay,
  orderCards,
  shouldCreateCard,
  typicalMinute,
} from "./repeats";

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

describe("logging for an earlier day", () => {
  it("adds days across month ends", () => {
    expect(addDays("2026-12-01", -1)).toBe("2026-11-30");
    expect(addDays("2026-11-30", -89)).toBe("2026-09-02");
  });

  it("accepts today back to 90 days, never the future", () => {
    expect(isLoggableDay("2026-11-30", "2026-11-30")).toBe(true);
    expect(isLoggableDay("2026-09-02", "2026-11-30")).toBe(true);
    expect(isLoggableDay("2026-09-01", "2026-11-30")).toBe(false);
    expect(isLoggableDay("2026-12-01", "2026-11-30")).toBe(false);
    expect(isLoggableDay("30-11-2026", "2026-11-30")).toBe(false);
  });

  it("finds the instant for a local day and time, daylight saving included", () => {
    expect(atLocalTime("2026-11-28", 21 * 60, "Asia/Kolkata").toISOString()).toBe("2026-11-28T15:30:00.000Z");
    expect(atLocalTime("2026-07-01", 9 * 60, "Europe/London").toISOString()).toBe("2026-07-01T08:00:00.000Z");
    expect(atLocalTime("2026-01-01", 9 * 60, "Europe/London").toISOString()).toBe("2026-01-01T09:00:00.000Z");
  });

  it("keeps now for today and the same clock time on an earlier day", () => {
    const now = new Date("2026-11-30T15:44:00Z"); // 21:14 IST
    expect(eatenAtFor("2026-11-30", now, "Asia/Kolkata")).toBe(now);
    const past = eatenAtFor("2026-11-28", now, "Asia/Kolkata");
    expect(localDate(past, "Asia/Kolkata")).toBe("2026-11-28");
    expect(minuteOfDay(past, "Asia/Kolkata")).toBe(21 * 60 + 14);
    expect(isBackdated(past, now, "Asia/Kolkata")).toBe(true);
    expect(isBackdated(now, now, "Asia/Kolkata")).toBe(false);
  });
});
