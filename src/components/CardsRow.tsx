"use client";

import { useState, useTransition } from "react";
import { deleteEntryAction, logCardAction } from "@/app/actions";
import { useToast } from "@/components/Toast";
import { grams, kcal, timeLabel } from "@/lib/format";
import type { CardView } from "@/server/queries";

export function CardsRow({ cards }: { cards: CardView[] }) {
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  if (cards.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">
        Meals and dishes you log 3 times with the same quantities show up here for one-tap logging.
      </p>
    );
  }

  function tap(card: CardView) {
    if (busyId) return;
    setBusyId(card.id);
    startTransition(async () => {
      try {
        const { entryId } = await logCardAction(card.id);
        toast(`Logged ${card.name}`, {
          label: "Undo",
          onClick: () =>
            startTransition(async () => {
              await deleteEntryAction(entryId);
              toast(`Removed ${card.name}`);
            }),
        });
      } catch {
        toast("Couldn't log that. Try again.");
      } finally {
        setBusyId(null);
      }
    });
  }

  return (
    <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
      {cards.map((card) => (
        <button
          key={card.id}
          onClick={() => tap(card)}
          disabled={busyId === card.id}
          className="w-40 shrink-0 snap-start rounded-xl border border-line bg-surface p-3 text-left transition-transform active:scale-[0.97] disabled:opacity-60"
        >
          <div className="flex items-center justify-between text-[11px] text-muted">
            <span>{card.kind === "meal" ? "Meal" : "Dish"}</span>
            <span>~{timeLabel(card.typicalMinuteOfDay)}</span>
          </div>
          <div className="mt-1 line-clamp-2 min-h-10 text-sm font-medium leading-5">{card.name}</div>
          <div className="tabular mt-2 text-lg font-semibold">
            {kcal(card.totals.kcal)} <span className="text-xs font-normal text-muted">kcal</span>
          </div>
          <div className="tabular text-[11px] text-muted">
            P {grams(card.totals.proteinG)} · C {grams(card.totals.carbsG)} · F {grams(card.totals.fatG)}
          </div>
        </button>
      ))}
    </div>
  );
}
