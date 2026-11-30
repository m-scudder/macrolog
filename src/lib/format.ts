import type { Nutrients } from "./nutrition";

export const MACROS = [
  { key: "proteinG", label: "Protein", short: "P", color: "var(--c-protein)" },
  { key: "carbsG", label: "Carbs", short: "C", color: "var(--c-carbs)" },
  { key: "fatG", label: "Fat", short: "F", color: "var(--c-fat)" },
  { key: "fibreG", label: "Fibre", short: "Fb", color: "var(--c-fibre)" },
] as const satisfies readonly { key: keyof Nutrients; label: string; short: string; color: string }[];

export function kcal(n: number): string {
  return Math.round(n).toLocaleString("en-IN");
}

export function grams(n: number): string {
  return n >= 10 ? String(Math.round(n)) : String(Math.round(n * 10) / 10);
}

export function macroLine(n: Nutrients): string {
  return `P ${grams(n.proteinG)} · C ${grams(n.carbsG)} · F ${grams(n.fatG)} · Fb ${grams(n.fibreG)}`;
}

export function timeLabel(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  const suffix = h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12}${suffix}` : `${h12}:${String(m).padStart(2, "0")}${suffix}`;
}

export function clockTime(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone, hour: "numeric", minute: "2-digit" }).format(date);
}

/** "2026-11-29" -> "Sun, 29 Nov" (the date string is already the user's local day). */
export function dayLabel(date: string): string {
  return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(date + "T00:00:00Z"),
  );
}
