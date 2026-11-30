import { getUserId } from "@/server/auth";
import { getExportRows, getUser } from "@/server/queries";

/** CSV of every logged ingredient. Opens in Excel or Google Sheets. */
export async function GET() {
  const userId = await getUserId();
  const [user, rows] = await Promise.all([getUser(userId), getExportRows(userId)]);
  const tz = user?.timezone ?? "UTC";
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

  const header = ["date", "time", "source", "typed text", "dish", "ingredient", "grams", "kcal", "protein_g", "carbs_g", "fat_g", "fibre_g"];
  const r1 = (n: number) => String(Math.round(n * 10) / 10);
  const lines = rows.map((r) =>
    [
      r.date,
      time.format(r.eatenAt),
      r.source,
      r.typed ?? "",
      r.dish,
      r.ingredient,
      r1(r.grams),
      r1(r.kcal),
      r1(r.proteinG),
      r1(r.carbsG),
      r1(r.fatG),
      r1(r.fibreG),
    ]
      .map(csvCell)
      .join(","),
  );

  // BOM so Excel reads UTF-8 correctly.
  const body = "﻿" + [header.join(","), ...lines].join("\r\n") + "\r\n";
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="macrolog-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

function csvCell(value: string): string {
  // Quote when needed; neutralise leading characters spreadsheets treat as formulas.
  let v = value;
  if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
  return /[",\r\n]/.test(v) || v !== value ? `"${v.replace(/"/g, '""')}"` : v;
}
