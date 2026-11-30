/**
 * Fills a throwaway demo database with a week of fake logs, for trying the UI.
 * Never point this at your real data folder.
 *
 *   PGLITE_DIR=$PWD/.data/pglite-demo npx vitest run --config vitest.seed.config.mts
 */
import { it } from "vitest";
import { getDb, schema } from "@/db";
import { mockParse } from "@/lib/llm/mock";
import { localDate } from "@/lib/repeats";
import { calculateTargets } from "@/lib/targets";
import { DEV_USER_ID } from "@/server/auth";
import { saveLoggedMeal } from "@/server/meals";

const TZ = "Asia/Kolkata";

const DAY_PLAN: [string, string][] = [
  ["12:30", "1 cup milk tea, 6 Milk Bikis"],
  ["15:30", "2 parathas with a bowl of curd"],
  ["20:00", "whey shake"],
  ["23:00", "2 bowls rice, a bowl of dal"],
];

it("seeds demo data", async () => {
  const dir = process.env.PGLITE_DIR ?? "";
  if (!dir.includes("demo")) throw new Error("Refusing to seed: PGLITE_DIR must point at a demo folder.");

  const db = await getDb();
  await db.insert(schema.users).values({ id: DEV_USER_ID, timezone: TZ }).onConflictDoNothing();
  const profile = {
    sex: "male" as const,
    birthDate: "1995-06-15",
    heightCm: 175,
    weightKg: 78,
    targetWeightKg: 72,
    goal: "lose" as const,
    paceKgPerWeek: 0.5,
    activityLevel: "light" as const,
  };
  await db.insert(schema.profiles).values({ userId: DEV_USER_ID, ...profile }).onConflictDoNothing();
  const t = calculateTargets({ ...profile, ageYears: 31 });
  const start = new Date(Date.now() - 7 * 86400_000);
  await db.insert(schema.targets).values({
    userId: DEV_USER_ID,
    kcal: t.kcal,
    proteinG: t.proteinG,
    carbsG: t.carbsG,
    fatG: t.fatG,
    fibreG: t.fibreG,
    source: "calculated",
    effectiveFrom: localDate(start, TZ),
  });

  for (let back = 6; back >= 1; back--) {
    const day = localDate(new Date(Date.now() - back * 86400_000), TZ);
    // Skip one meal on some days so totals vary.
    const plan = DAY_PLAN.filter((_, i) => !(back % 3 === 0 && i === 2));
    for (const [hm, text] of plan) {
      const meal = mockParse(text);
      await saveLoggedMeal({
        userId: DEV_USER_ID,
        eatenAt: new Date(`${day}T${hm}:00+05:30`),
        rawText: text,
        source: "llm",
        mealName: meal.mealName,
        dishes: meal.dishes,
      });
    }
  }
});
