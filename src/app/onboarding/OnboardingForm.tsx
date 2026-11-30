"use client";

import { useActionState, useMemo, useState } from "react";
import { saveProfileAction, type SaveProfileState } from "@/app/actions";
import {
  ACTIVITY_LABEL,
  ageFromBirthDate,
  calculateTargets,
  type ActivityLevel,
  type Goal,
  type Sex,
} from "@/lib/targets";

const ACTIVITIES = Object.keys(ACTIVITY_LABEL) as ActivityLevel[];
const PACES = [0.25, 0.5, 0.75, 1];

type TargetKey = "kcal" | "proteinG" | "carbsG" | "fatG" | "fibreG";
const TARGET_FIELDS: { key: TargetKey; label: string; unit: string }[] = [
  { key: "kcal", label: "Calories", unit: "kcal" },
  { key: "proteinG", label: "Protein", unit: "g" },
  { key: "carbsG", label: "Carbs", unit: "g" },
  { key: "fatG", label: "Fat", unit: "g" },
  { key: "fibreG", label: "Fibre", unit: "g" },
];

function Segmented<T extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid rounded-lg bg-surface-2 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map((o) => (
        <label
          key={o.value}
          className={`cursor-pointer rounded-md py-2 text-center text-sm font-medium transition-colors ${
            value === o.value ? "bg-surface text-ink shadow-sm" : "text-muted"
          }`}
        >
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            className="sr-only"
          />
          {o.label}
        </label>
      ))}
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

const inputCls =
  "w-full rounded-lg border border-line bg-surface px-3 py-2.5 outline-none focus:border-accent tabular";

export type ProfileInitial = {
  sex: Sex;
  birthDate: string;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  goal: Goal;
  paceKgPerWeek: number;
  activityLevel: ActivityLevel;
  /** Present when the current targets were set by hand. */
  manualTargets?: Record<TargetKey, number>;
};

export function OnboardingForm({
  initial,
  returnTo = "/",
  submitLabel = "Save and start logging",
}: {
  initial?: ProfileInitial;
  returnTo?: "/" | "/settings";
  submitLabel?: string;
}) {
  const [state, formAction, pending] = useActionState<SaveProfileState, FormData>(saveProfileAction, {});
  const [sex, setSex] = useState<Sex>(initial?.sex ?? "male");
  const [birthDate, setBirthDate] = useState(initial?.birthDate ?? "");
  const [heightCm, setHeightCm] = useState(initial ? String(initial.heightCm) : "");
  const [weightKg, setWeightKg] = useState(initial ? String(initial.weightKg) : "");
  const [targetWeightKg, setTargetWeightKg] = useState(initial ? String(initial.targetWeightKg) : "");
  const [goal, setGoal] = useState<Goal>(initial?.goal ?? "lose");
  const [pace, setPace] = useState(initial && initial.paceKgPerWeek > 0 ? initial.paceKgPerWeek : 0.5);
  const [activity, setActivity] = useState<ActivityLevel>(initial?.activityLevel ?? "light");
  const [overrides, setOverrides] = useState<Partial<Record<TargetKey, string>>>(() =>
    initial?.manualTargets
      ? Object.fromEntries(Object.entries(initial.manualTargets).map(([k, v]) => [k, String(v)]))
      : {},
  );

  // The device's timezone decides where "today" starts and ends.
  function submit(form: FormData) {
    form.set("timezone", Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    form.set("returnTo", returnTo);
    return formAction(form);
  }

  const calc = useMemo(() => {
    const h = Number(heightCm);
    const w = Number(weightKg);
    const tw = Number(targetWeightKg || weightKg);
    if (!birthDate || !h || !w || !tw) return null;
    return calculateTargets({
      sex,
      ageYears: ageFromBirthDate(birthDate),
      heightCm: h,
      weightKg: w,
      targetWeightKg: tw,
      goal,
      paceKgPerWeek: goal === "maintain" ? 0 : pace,
      activityLevel: activity,
    });
  }, [sex, birthDate, heightCm, weightKg, targetWeightKg, goal, pace, activity]);

  return (
    <form action={submit} className="mt-8 space-y-8">
      <section className="space-y-4">
        <h2 className="text-xs font-semibold text-muted">About you</h2>
        <Field label="Sex">
          <Segmented
            name="sex"
            value={sex}
            onChange={setSex}
            options={[
              { value: "male", label: "Male" },
              { value: "female", label: "Female" },
            ]}
          />
        </Field>
        <Field label="Date of birth">
          <input
            className={inputCls}
            type="date"
            name="birthDate"
            required
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Height (cm)">
            <input className={inputCls} name="heightCm" inputMode="decimal" required value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
          </Field>
          <Field label="Weight (kg)">
            <input className={inputCls} name="weightKg" inputMode="decimal" required value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
          </Field>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xs font-semibold text-muted">Goal</h2>
        <Segmented
          name="goal"
          value={goal}
          onChange={setGoal}
          options={[
            { value: "lose", label: "Lose" },
            { value: "maintain", label: "Maintain" },
            { value: "gain", label: "Gain" },
          ]}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Target weight (kg)">
            <input
              className={inputCls}
              name="targetWeightKg"
              inputMode="decimal"
              required
              placeholder={weightKg}
              value={targetWeightKg}
              onChange={(e) => setTargetWeightKg(e.target.value)}
            />
          </Field>
          {goal !== "maintain" ? (
            <Field label="Pace (kg / week)">
              <select className={inputCls} name="paceKgPerWeek" value={pace} onChange={(e) => setPace(Number(e.target.value))}>
                {PACES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <input type="hidden" name="paceKgPerWeek" value="0" />
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xs font-semibold text-muted">Activity</h2>
        <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {ACTIVITIES.map((a) => (
            <label key={a} className="flex cursor-pointer items-center gap-3 px-3 py-3 text-sm">
              <input
                type="radio"
                name="activityLevel"
                value={a}
                checked={activity === a}
                onChange={() => setActivity(a)}
                className="accent-[var(--accent)]"
              />
              {ACTIVITY_LABEL[a]}
            </label>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xs font-semibold text-muted">Your daily targets</h2>
        {calc ? (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {TARGET_FIELDS.map((f) => (
                <Field key={f.key} label={`${f.label} (${f.unit})`}>
                  <input
                    className={inputCls}
                    name={f.key}
                    inputMode="numeric"
                    value={overrides[f.key] ?? String(calc[f.key])}
                    onChange={(e) => setOverrides((o) => ({ ...o, [f.key]: e.target.value }))}
                  />
                </Field>
              ))}
            </div>
            <p className="text-xs text-muted">
              Maintenance ≈ {calc.tdee.toLocaleString("en-IN")} kcal. Protein 2 g per kg of target weight, fat 25% of
              calories, carbs the rest.
              {Object.keys(overrides).length > 0 && (
                <>
                  {" "}
                  <button type="button" className="underline" onClick={() => setOverrides({})}>
                    Reset to calculated
                  </button>
                </>
              )}
            </p>
          </>
        ) : (
          <p className="rounded-lg border border-dashed border-line px-3 py-4 text-sm text-muted">
            Fill in the fields above to see your targets.
          </p>
        )}
      </section>

      {state.error && <p className="text-sm text-danger">{state.error}</p>}

      <button
        type="submit"
        disabled={!calc || pending}
        className="w-full rounded-xl bg-accent py-3.5 font-semibold text-accent-ink disabled:opacity-40"
      >
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}
