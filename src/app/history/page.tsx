import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageShell } from "@/components/AppNav";
import { dayLabel, grams, kcal } from "@/lib/format";
import { localDate } from "@/lib/repeats";
import { getUserId } from "@/server/auth";
import { getDaySummaries, getProfile, getTargetsHistory, getUser, targetsOn } from "@/server/queries";

export const metadata = { title: "History · Macrolog" };

export default function HistoryPage() {
  return (
    <PageShell>
      <h1 className="text-xl font-semibold tracking-tight">History</h1>
      <Suspense fallback={<div className="h-64 rounded-2xl bg-surface-2" aria-busy="true" />}>
        <HistoryList />
      </Suspense>
    </PageShell>
  );
}

async function HistoryList() {
  const userId = await getUserId();
  const [user, profile] = await Promise.all([getUser(userId), getProfile(userId)]);
  if (!profile) redirect("/onboarding");

  const today = localDate(new Date(), user?.timezone ?? "UTC");
  const [days, targetHistory] = await Promise.all([getDaySummaries(userId, today), getTargetsHistory(userId)]);

  if (days.length === 0) {
    return <p className="text-sm text-muted">Past days show up here once you&apos;ve logged on more than one day.</p>;
  }

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
      {days.map((d) => {
        const t = targetsOn(d.date, targetHistory);
        const pct = t && t.kcal > 0 ? Math.min(100, (d.totals.kcal / t.kcal) * 100) : 0;
        const over = t ? d.totals.kcal > t.kcal : false;
        return (
          <li key={d.date}>
            <Link href={`/history/${d.date}`} className="block px-4 py-3">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-medium">{dayLabel(d.date)}</span>
                <span className="tabular text-sm">
                  <span className="font-semibold">{kcal(d.totals.kcal)}</span>
                  {t && <span className="text-muted"> / {kcal(t.kcal)}</span>}
                </span>
              </div>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-surface-2">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${pct}%`, background: over ? "var(--danger)" : "var(--c-kcal)" }}
                />
              </div>
              <div className="tabular mt-1.5 flex justify-between text-xs text-muted">
                <span>
                  P {grams(d.totals.proteinG)}
                  {t && `/${grams(t.proteinG)}`} · C {grams(d.totals.carbsG)} · F {grams(d.totals.fatG)} · Fb{" "}
                  {grams(d.totals.fibreG)}
                </span>
                <span>
                  {d.entries} {d.entries === 1 ? "entry" : "entries"}
                </span>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
