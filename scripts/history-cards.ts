/**
 * Turns repeat meals from the old spreadsheet into cards. The spreadsheet only
 * decides WHICH meals and their usual time (eval/history-cards.json); every
 * number comes from the app's own LLM pipeline, as if you had typed the meal.
 *
 *   npm run history-cards            # preview: analyse with Claude, show the cards
 *   npm run history-cards -- --apply # create them (stop `npm run dev` first)
 *
 * Claude answers are cached in eval/cache, so --apply after a preview costs nothing.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { cachedParse, EVAL_DIR } from "@/lib/eval/cache";
import { getProvider } from "@/lib/llm/core";
import { grams, kcal, macroLine } from "@/lib/format";
import { mealNutrients, normaliseName, type DishSnapshot } from "@/lib/nutrition";
import { DEV_USER_ID } from "@/server/auth";
import { createCardFromDishes } from "@/server/meals";

try {
  process.loadEnvFile(".env.local");
} catch {
  // no .env.local
}

const candidateSchema = z.array(
  z.object({
    name: z.string().min(1).max(60),
    kind: z.enum(["dish", "meal"]),
    usualTime: z.string().regex(/^\d{2}:\d{2}$/),
    text: z.string().min(2),
    why: z.string().optional(),
  }),
);

const args = new Set(process.argv.slice(2));
const apply = args.has("--apply");
const allowMock = args.has("--allow-mock");

async function devServerRunning(): Promise<boolean> {
  try {
    await fetch("http://localhost:3000/manifest.webmanifest", { signal: AbortSignal.timeout(1500) });
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const provider = getProvider();
  if (provider.name === "mock" && !allowMock) {
    console.error("This needs Claude: set LLM_PROVIDER=anthropic and ANTHROPIC_API_KEY in .env.local.");
    process.exit(1);
  }

  const file = path.join(EVAL_DIR, "history-cards.json");
  if (!existsSync(file)) {
    console.error(`No candidate list at ${path.relative(process.cwd(), file)}.`);
    process.exit(1);
  }
  const candidates = candidateSchema.parse(JSON.parse(await readFile(file, "utf8")));
  console.log(`Analysing ${candidates.length} meals with ${provider.name} (${provider.model})…\n`);

  // Share ingredient names across candidates, as the app does across logs.
  const known = new Set<string>();
  const ready: { name: string; kind: "dish" | "meal"; minute: number; dishes: DishSnapshot[] }[] = [];

  for (const c of candidates) {
    const res = await cachedParse(c.text, [...known].sort());
    if ("error" in res) {
      console.log(`✗ ${c.name}: ${res.error}\n`);
      continue;
    }
    for (const d of res.meal.dishes) for (const it of d.items) known.add(normaliseName(it.canonicalName));

    // A dish card is one dish, even if the model split it (e.g. parathas + oil).
    const dishes: DishSnapshot[] =
      c.kind === "dish" ? [{ name: c.name, items: res.meal.dishes.flatMap((d) => d.items) }] : res.meal.dishes;
    const [h, m] = c.usualTime.split(":").map(Number);
    ready.push({ name: c.name, kind: c.kind, minute: h * 60 + m, dishes });

    const total = mealNutrients(dishes);
    console.log(`${c.name}  (${c.kind}, ~${c.usualTime})${res.cached ? "  [cached]" : ""}`);
    console.log(`  ${kcal(total.kcal)} kcal · ${macroLine(total)}`);
    for (const d of dishes) {
      const items = d.items.map((it) => `${it.canonicalName} ${grams(it.grams)} g`).join(", ");
      console.log(`  ${dishes.length > 1 ? `${d.name}: ` : ""}${items}`);
    }
    console.log("");
  }

  if (!apply) {
    console.log("Preview only. Run with --apply to create these cards.");
    return;
  }

  const usingRealDb = !process.env.PGLITE_DIR && !process.env.DATABASE_URL;
  if (usingRealDb && (await devServerRunning())) {
    console.error("Stop `npm run dev` first: the local database can only be open in one process at a time.");
    process.exit(1);
  }

  const db = await getDb();
  await db.insert(schema.users).values({ id: DEV_USER_ID }).onConflictDoNothing();
  for (const r of ready) {
    const res = await createCardFromDishes(DEV_USER_ID, r.kind, r.name, r.dishes, r.minute);
    console.log(res.created ? `✓ Created ${r.name}` : `– Skipped ${r.name}: ${res.reason}`);
  }
}

// The embedded database keeps the process alive, so exit explicitly.
main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
