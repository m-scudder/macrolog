import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageShell } from "@/components/AppNav";
import { CardManager } from "@/components/CardManager";
import { SetPasswordForm } from "@/components/SetPasswordForm";
import { grams, kcal } from "@/lib/format";
import { localDate } from "@/lib/repeats";
import { ACTIVITY_LABEL } from "@/lib/targets";
import { signOut } from "@/app/login/actions";
import { supabaseConfig } from "@/lib/supabase/config";
import { getUserId } from "@/server/auth";
import { getCards, getProfile, getTargets, getUser } from "@/server/queries";

export const metadata = { title: "Settings · Macrolog" };

export default function SettingsPage() {
  return (
    <PageShell>
      <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
      <Suspense fallback={<div className="h-64 rounded-2xl bg-surface-2" aria-busy="true" />}>
        <SettingsContent />
      </Suspense>
    </PageShell>
  );
}

const GOAL_LABEL = { lose: "Lose weight", maintain: "Maintain", gain: "Gain weight" } as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

async function SettingsContent() {
  const userId = await getUserId();
  const [user, profile] = await Promise.all([getUser(userId), getProfile(userId)]);
  if (!profile) redirect("/onboarding");
  const tz = user?.timezone ?? "UTC";
  const [targets, cards] = await Promise.all([
    getTargets(userId, localDate(new Date(), tz)),
    getCards(userId, { statuses: ["active", "hidden"] }),
  ]);

  return (
    <div className="space-y-7">
      <Section title="Daily targets">
        <div className="rounded-2xl border border-line bg-surface p-4">
          {targets && (
            <div className="tabular grid grid-cols-5 gap-2 text-center">
              {[
                ["kcal", kcal(targets.kcal)],
                ["Protein", `${grams(targets.proteinG)}g`],
                ["Carbs", `${grams(targets.carbsG)}g`],
                ["Fat", `${grams(targets.fatG)}g`],
                ["Fibre", `${grams(targets.fibreG)}g`],
              ].map(([label, value]) => (
                <div key={label}>
                  <div className="text-sm font-semibold">{value}</div>
                  <div className="text-[11px] text-muted">{label}</div>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-xs text-muted">
            {GOAL_LABEL[profile.goal]}
            {profile.goal !== "maintain" && ` · ${profile.paceKgPerWeek} kg/week`} · {profile.weightKg} kg →{" "}
            {profile.targetWeightKg} kg · {ACTIVITY_LABEL[profile.activityLevel]}
            {targets?.source === "manual" && " · targets set by hand"}
          </p>
          <Link
            href="/settings/profile"
            className="mt-3 block rounded-xl border border-line py-2.5 text-center text-sm font-medium"
          >
            Edit profile and targets
          </Link>
        </div>
      </Section>

      <Section title="Cards">
        <CardManager cards={cards} />
      </Section>

      <Section title="Your data">
        <div className="rounded-2xl border border-line bg-surface p-4 text-sm">
          <a href="/export" download className="font-medium text-accent">
            Download all logs as CSV
          </a>
          <p className="mt-1 text-xs text-muted">One row per ingredient, with date, time, dish and nutrients.</p>
          <p className="mt-3 text-xs text-muted">Timezone: {tz} (taken from this device when you saved your profile)</p>
        </div>
      </Section>

      {supabaseConfig() && (
        <Section title="Account">
          <div className="rounded-2xl border border-line bg-surface p-4 text-sm">
            <form action={signOut}>
              {user?.email && <p className="text-xs text-muted">Signed in as {user.email}</p>}
              <button type="submit" className="mt-2 font-medium text-danger">
                Sign out
              </button>
            </form>
            <SetPasswordForm />
          </div>
        </Section>
      )}
    </div>
  );
}
