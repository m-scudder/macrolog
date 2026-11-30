"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { parsedDishSchema } from "@/lib/llm/schema";
import { eatenAtFor, isLoggableDay, localDate } from "@/lib/repeats";
import { ageFromBirthDate, calculateTargets } from "@/lib/targets";
import { parseMealText, PROMPT_VERSION } from "@/lib/llm";
import { getUserId } from "@/server/auth";
import { deleteEntry, logCard, logEditedCard, saveEntryAsCard, saveLoggedMeal, setCardStatus } from "@/server/meals";
import { getKnownIngredientNames, getUser } from "@/server/queries";

// Every action re-checks the user: server actions are reachable by direct POST.

// ---------- onboarding / profile ----------

const profileInput = z.object({
  sex: z.enum(["male", "female"]),
  birthDate: z.iso.date(),
  heightCm: z.coerce.number().min(100).max(250),
  weightKg: z.coerce.number().min(30).max(300),
  targetWeightKg: z.coerce.number().min(30).max(300),
  goal: z.enum(["lose", "maintain", "gain"]),
  paceKgPerWeek: z.coerce.number().min(0).max(1),
  activityLevel: z.enum(["sedentary", "light", "moderate", "active", "very_active"]),
  timezone: z.string().min(1).max(64),
  returnTo: z.enum(["/", "/settings"]).default("/"),
  // Optional manual overrides of the calculated targets.
  kcal: z.coerce.number().min(800).max(6000).optional(),
  proteinG: z.coerce.number().min(0).max(500).optional(),
  carbsG: z.coerce.number().min(0).max(1000).optional(),
  fatG: z.coerce.number().min(0).max(400).optional(),
  fibreG: z.coerce.number().min(0).max(150).optional(),
});

export type SaveProfileState = { error?: string };

export async function saveProfileAction(_prev: SaveProfileState, form: FormData): Promise<SaveProfileState> {
  const userId = await getUserId();
  const raw = Object.fromEntries([...form.entries()].filter(([, v]) => v !== ""));
  const parsed = profileInput.safeParse(raw);
  if (!parsed.success) return { error: "Some answers are missing or out of range." };
  const p = parsed.data;

  const calc = calculateTargets({ ...p, ageYears: ageFromBirthDate(p.birthDate) });
  const final = {
    kcal: p.kcal ?? calc.kcal,
    proteinG: p.proteinG ?? calc.proteinG,
    carbsG: p.carbsG ?? calc.carbsG,
    fatG: p.fatG ?? calc.fatG,
    fibreG: p.fibreG ?? calc.fibreG,
  };
  const manual = (Object.keys(final) as (keyof typeof final)[]).some((k) => final[k] !== calc[k]);

  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(schema.users).set({ timezone: p.timezone }).where(eq(schema.users.id, userId));
    const values = {
      sex: p.sex,
      birthDate: p.birthDate,
      heightCm: p.heightCm,
      weightKg: p.weightKg,
      targetWeightKg: p.targetWeightKg,
      goal: p.goal,
      paceKgPerWeek: p.goal === "maintain" ? 0 : p.paceKgPerWeek,
      activityLevel: p.activityLevel,
      updatedAt: new Date(),
    };
    await tx
      .insert(schema.profiles)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: schema.profiles.userId, set: values });
    await tx.insert(schema.targets).values({
      userId,
      ...final,
      source: manual ? "manual" : "calculated",
      effectiveFrom: localDate(new Date(), p.timezone),
    });
  });
  redirect(p.returnTo);
}

// ---------- logging ----------

export type ParseMealState =
  | { ok: true; llmCallId: string; mealName: string; dishes: z.infer<typeof parsedDishSchema>[] }
  | { ok: false; error: string };

/** Runs the LLM and records the call. Shared by meal logging and adding one ingredient. */
async function runParse(userId: string, text: string) {
  const known = await getKnownIngredientNames(userId);
  const res = await parseMealText(text, known);

  const db = await getDb();
  const [call] = await db
    .insert(schema.llmCalls)
    .values({
      userId,
      provider: res.provider,
      model: res.model,
      promptVersion: PROMPT_VERSION,
      input: text,
      outputJson: res.raw ?? null,
      error: res.ok ? null : res.error,
      inputTokens: res.ok ? res.usage.inputTokens : null,
      outputTokens: res.ok ? res.usage.outputTokens : null,
      costUsd: res.ok ? res.usage.costUsd : null,
      latencyMs: res.latencyMs,
    })
    .returning({ id: schema.llmCalls.id });

  return { res, llmCallId: call.id };
}

export async function parseMealAction(text: string): Promise<ParseMealState> {
  const userId = await getUserId();
  const input = z.string().trim().min(2).max(2000).safeParse(text);
  if (!input.success) return { ok: false, error: "Type what you ate first." };

  const { res, llmCallId } = await runParse(userId, input.data);
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, llmCallId, mealName: res.meal.mealName, dishes: res.meal.dishes };
}

export type ParseIngredientState =
  | { ok: true; items: z.infer<typeof parsedDishSchema>["items"] }
  | { ok: false; error: string };

/** One small LLM call for an ingredient added while editing, e.g. "1 tsp ghee". */
export async function parseIngredientAction(text: string): Promise<ParseIngredientState> {
  const userId = await getUserId();
  const input = z.string().trim().min(2).max(200).safeParse(text);
  if (!input.success) return { ok: false, error: "Type the ingredient and amount." };

  const { res } = await runParse(userId, input.data);
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, items: res.meal.dishes.flatMap((d) => d.items) };
}

const saveMealInput = z.object({
  text: z.string().trim().min(1).max(2000),
  llmCallId: z.uuid(),
  mealName: z.string().min(1).max(80),
  dishes: z.array(parsedDishSchema).min(1),
  /** Local day to log for (YYYY-MM-DD); omitted means today. */
  date: z.iso.date().optional(),
});

export async function saveMealAction(input: z.infer<typeof saveMealInput>) {
  const userId = await getUserId();
  const data = saveMealInput.parse(input);

  const db = await getDb();
  const [call] = await db
    .select({ id: schema.llmCalls.id })
    .from(schema.llmCalls)
    .where(and(eq(schema.llmCalls.id, data.llmCallId), eq(schema.llmCalls.userId, userId)));
  if (!call) throw new Error("Unknown analysis");

  const tz = (await getUser(userId))?.timezone ?? "UTC";
  const now = new Date();
  const day = data.date ?? localDate(now, tz);
  if (!isLoggableDay(day, localDate(now, tz))) throw new Error("That day can't be logged");

  const res = await saveLoggedMeal({
    userId,
    eatenAt: eatenAtFor(day, now, tz),
    loggedAt: now,
    rawText: data.text,
    source: "llm",
    llmCallId: data.llmCallId,
    mealName: data.mealName,
    dishes: data.dishes,
  });
  refresh();
  return res;
}

export async function logCardAction(cardId: string) {
  const userId = await getUserId();
  const res = await logCard(userId, z.uuid().parse(cardId));
  refresh();
  return res;
}

const editedCardInput = z.object({
  cardId: z.uuid(),
  dishes: z.array(parsedDishSchema).min(1),
  saveAsNewVersion: z.boolean(),
});

export async function logEditedCardAction(input: z.infer<typeof editedCardInput>) {
  const userId = await getUserId();
  const data = editedCardInput.parse(input);
  const res = await logEditedCard(userId, data.cardId, data.dishes, data.saveAsNewVersion);
  refresh();
  return res;
}

// ---------- card management ----------

export async function renameCardAction(cardId: string, name: string) {
  const userId = await getUserId();
  const id = z.uuid().parse(cardId);
  const clean = z.string().trim().min(1).max(60).parse(name);
  const db = await getDb();
  await db
    .update(schema.savedMeals)
    .set({ name: clean })
    .where(and(eq(schema.savedMeals.id, id), eq(schema.savedMeals.userId, userId)));
  refresh();
}

/**
 * Add a suggestion or show a hidden card (active), dismiss/hide one (hidden:
 * never suggested again), or undo a dismiss (suggested).
 */
export async function setCardStatusAction(cardId: string, status: "suggested" | "active" | "hidden") {
  const userId = await getUserId();
  await setCardStatus(userId, z.uuid().parse(cardId), z.enum(["suggested", "active", "hidden"]).parse(status));
  refresh();
}

/** "Save as card" on a logged entry: the whole meal or one dish (by position). */
export async function saveEntryAsCardAction(entryId: string, target: "meal" | number) {
  const userId = await getUserId();
  const t = z.union([z.literal("meal"), z.number().int().min(0)]).parse(target);
  const res = await saveEntryAsCard(userId, z.uuid().parse(entryId), t);
  refresh();
  return res;
}

export async function deleteEntryAction(entryId: string) {
  const userId = await getUserId();
  await deleteEntry(userId, z.uuid().parse(entryId));
  refresh();
}
