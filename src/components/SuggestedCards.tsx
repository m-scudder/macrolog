"use client";

import { useState, useTransition } from "react";
import { setCardStatusAction } from "@/app/actions";
import { useToast } from "@/components/Toast";
import { kcal } from "@/lib/format";
import type { CardView } from "@/server/queries";

/**
 * Dishes and meals logged 3 times with the same quantities. Nothing becomes a
 * card until you Add it; Dismiss means it won't be suggested again.
 */
const COLLAPSED = 3;

export function SuggestedCards({ cards }: { cards: CardView[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [, startTransition] = useTransition();
  const toast = useToast();
  if (cards.length === 0) return null;
  // Newest first, so today's repeat is what you see.
  const sorted = [...cards].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const shown = expanded ? sorted : sorted.slice(0, COLLAPSED);
  const more = sorted.length - shown.length;

  function decide(card: CardView, status: "active" | "hidden") {
    setBusy(card.id);
    startTransition(async () => {
      try {
        await setCardStatusAction(card.id, status);
        toast(
          status === "active" ? `${card.name} added to your cards` : `Dismissed. ${card.name} won't be suggested again.`,
          status === "hidden"
            ? { label: "Undo", onClick: () => startTransition(() => setCardStatusAction(card.id, "suggested")) }
            : undefined,
        );
      } catch {
        toast("Couldn't update that. Try again.");
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <section className="space-y-2" aria-label="Suggested cards">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">Suggested</h2>
        <span className="text-xs text-muted">Logged 3 times the same way</span>
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-dashed border-line bg-surface">
        {shown.map((c) => (
          <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{c.name}</div>
              <div className="tabular text-xs text-muted">
                {c.kind === "meal" ? "Meal" : "Dish"} · {kcal(c.totals.kcal)} kcal
              </div>
            </div>
            <button
              onClick={() => decide(c, "hidden")}
              disabled={busy === c.id}
              className="text-xs font-medium text-muted disabled:opacity-40"
            >
              Dismiss
            </button>
            <button
              onClick={() => decide(c, "active")}
              disabled={busy === c.id}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink disabled:opacity-40"
            >
              Add
            </button>
          </li>
        ))}
      </ul>
      {(more > 0 || expanded) && sorted.length > COLLAPSED && (
        <button onClick={() => setExpanded(!expanded)} className="text-xs font-medium text-muted">
          {expanded ? "Show fewer" : `Show ${more} more`}
        </button>
      )}
    </section>
  );
}
