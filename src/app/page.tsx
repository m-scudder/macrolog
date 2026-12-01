import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageShell } from "@/components/AppNav";
import { CardsRow } from "@/components/CardsRow";
import { Dashboard } from "@/components/Dashboard";
import { LogSheet } from "@/components/LogSheet";
import { SuggestedCards } from "@/components/SuggestedCards";
import { TodayLog } from "@/components/TodayLog";
import { sumNutrients } from "@/lib/nutrition";
import { localDate, minuteOfDay, orderCards } from "@/lib/repeats";
import { getUserId } from "@/server/auth";
import { getCards, getDayEntries, getProfile, getTargets, getUser, pickNutrients } from "@/server/queries";

export default function HomePage() {
  return (
    <PageShell>
      <Suspense fallback={<HomeSkeleton />}>
        <HomeContent />
      </Suspense>
    </PageShell>
  );
}

async function HomeContent() {
  const userId = await getUserId();
  const [user, profile] = await Promise.all([getUser(userId), getProfile(userId)]);
  if (!profile) redirect("/onboarding");

  const tz = user?.timezone ?? "UTC";
  const now = new Date();
  const today = localDate(now, tz);
  const [targets, entries, cards, suggested] = await Promise.all([
    getTargets(userId, today),
    getDayEntries(userId, today),
    getCards(userId),
    getCards(userId, { statuses: ["suggested"] }),
  ]);
  if (!targets) redirect("/onboarding");

  const eaten = sumNutrients(entries.map((e) => e.totals));
  const dateLabel = new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "long", day: "numeric", month: "short" }).format(now);

  return (
    <div className="space-y-6">
      <header className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Today</h1>
        <span className="text-sm text-muted">{dateLabel}</span>
      </header>

      <Dashboard eaten={eaten} targets={pickNutrients(targets)} />

      <SuggestedCards cards={suggested} />

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Your meals</h2>
        <CardsRow cards={orderCards(cards, minuteOfDay(now, tz))} />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Logged today</h2>
        <TodayLog entries={entries} timeZone={tz} />
      </section>

      <LogSheet today={today} />
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="h-7 w-24 rounded bg-surface-2" />
      <div className="h-40 rounded-2xl bg-surface-2" />
      <div className="h-28 rounded-xl bg-surface-2" />
      <div className="h-32 rounded-2xl bg-surface-2" />
    </div>
  );
}
