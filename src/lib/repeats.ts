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

// ---------- logging for an earlier day ----------

/** How far back the log sheet can go; matches the days History shows. */
export const BACKDATE_DAYS = 90;

/** "2026-11-30" plus n days (n may be negative). */
export function addDays(date: string, n: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Earliest day the log sheet accepts, given today's local date. */
export function earliestLoggableDay(today: string): string {
  return addDays(today, -(BACKDATE_DAYS - 1));
}

export function isLoggableDay(day: string, today: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today && day >= earliestLoggableDay(today);
}

/** Minutes the timezone is ahead of UTC at this instant. */
function offsetMinutes(at: Date, timeZone: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return Math.round((asUtc - Math.floor(at.getTime() / 60000) * 60000) / 60000);
}

/** The instant that reads as `day` at `minute` past midnight in the timezone. */
export function atLocalTime(day: string, minute: number, timeZone: string): Date {
  const wall = new Date(day + "T00:00:00Z").getTime() + minute * 60000;
  let at = new Date(wall - offsetMinutes(new Date(wall), timeZone) * 60000);
  // A second pass settles days where the offset changes (daylight saving).
  at = new Date(wall - offsetMinutes(at, timeZone) * 60000);
  return at;
}

/**
 * When an entry for `day` counts as eaten: now if `day` is today, otherwise
 * the same clock time on that day (the real time isn't known).
 */
export function eatenAtFor(day: string, now: Date, timeZone: string): Date {
  if (day === localDate(now, timeZone)) return now;
  return atLocalTime(day, minuteOfDay(now, timeZone), timeZone);
}

/** True for an entry logged on a later day than the one it counts for. */
export function isBackdated(eatenAt: Date, createdAt: Date, timeZone: string): boolean {
  return localDate(createdAt, timeZone) > localDate(eatenAt, timeZone);
}
