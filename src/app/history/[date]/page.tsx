import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { PageShell } from "@/components/AppNav";
import { Dashboard } from "@/components/Dashboard";
import { TodayLog } from "@/components/TodayLog";
import { dayLabel } from "@/lib/format";
import { ZERO, sumNutrients } from "@/lib/nutrition";
import { getUserId } from "@/server/auth";
import { getDayEntries, getProfile, getTargetsHistory, getUser, targetsOn } from "@/server/queries";

export const metadata = { title: "Day · Macrolog" };

export default function DayPage({ params }: { params: Promise<{ date: string }> }) {
  return (
    <PageShell>
      <Link href="/history" className="text-sm text-muted">
        ← History
      </Link>
      <Suspense fallback={<div className="h-64 rounded-2xl bg-surface-2" aria-busy="true" />}>
        {params.then(({ date }) => (
          <Day date={date} />
        ))}
      </Suspense>
    </PageShell>
  );
}

async function Day({ date }: { date: string }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();
  const userId = await getUserId();
  const [user, profile] = await Promise.all([getUser(userId), getProfile(userId)]);
  if (!profile) redirect("/onboarding");

  const [entries, targetHistory] = await Promise.all([getDayEntries(userId, date), getTargetsHistory(userId)]);
  const targets = targetsOn(date, targetHistory) ?? ZERO;

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-semibold tracking-tight">{dayLabel(date)}</h1>
      <Dashboard eaten={sumNutrients(entries.map((e) => e.totals))} targets={targets} />
      <TodayLog entries={entries} timeZone={user?.timezone ?? "UTC"} emptyText="Nothing logged on this day." />
    </div>
  );
}
