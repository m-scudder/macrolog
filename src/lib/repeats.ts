/** Repeat-card rules. Pure functions, no I/O. */

/** Identical logs needed before a dish or meal becomes a card. */
export const CARD_THRESHOLD = 3;

export const MINUTES_PER_DAY = 1440;

export function minuteOfDay(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

/** YYYY-MM-DD in the given timezone. */
export function localDate(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
}

/**
 * Average time of day on a circle, so 23:30 and 00:30 average to 00:00
 * rather than 12:00.
 */
export function typicalMinute(minutes: number[]): number {
  if (minutes.length === 0) return 12 * 60;
  let x = 0;
  let y = 0;
  for (const m of minutes) {
    const a = (m / MINUTES_PER_DAY) * 2 * Math.PI;
    x += Math.cos(a);
    y += Math.sin(a);
  }
  let angle = Math.atan2(y, x);
  if (angle < 0) angle += 2 * Math.PI;
  return Math.round((angle / (2 * Math.PI)) * MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

/** Shortest distance between two times of day, in minutes (0..720). */
export function circularDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % MINUTES_PER_DAY;
  return Math.min(d, MINUTES_PER_DAY - d);
}

/** Cards nearest the current time of day first; ties broken by name. */
export function orderCards<T extends { typicalMinuteOfDay: number; name: string }>(
  cards: T[],
  nowMinute: number,
): T[] {
  return [...cards].sort(
    (a, b) =>
      circularDistance(a.typicalMinuteOfDay, nowMinute) -
        circularDistance(b.typicalMinuteOfDay, nowMinute) || a.name.localeCompare(b.name),
  );
}

/**
 * Decide whether a fingerprint should become a card.
 * `priorCount` counts earlier LLM-logged occurrences (not card taps),
 * so this log makes priorCount + 1.
 */
export function shouldCreateCard(priorCount: number, cardExists: boolean): boolean {
  return !cardExists && priorCount + 1 >= CARD_THRESHOLD;
}
