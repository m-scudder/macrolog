"use client";

import { useState, useTransition } from "react";
import { deleteEntryAction, logCardAction } from "@/app/actions";
import { CardEditSheet } from "@/components/CardEditSheet";
import { useToast } from "@/components/Toast";
import { grams, kcal, timeLabel } from "@/lib/format";
import type { CardView } from "@/server/queries";

export function CardsRow({ cards }: { cards: CardView[] }) {
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<CardView | null>(null);
  const [, startTransition] = useTransition();

  if (cards.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">
        Cards you add show up here for one-tap logging. Log the same meal 3 times and it&apos;s suggested, or open any logged meal and tap Save as card.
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
    <>
      <div className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1">
        {cards.map((card) => (
          <div
            key={card.id}
            className="flex w-40 shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-line bg-surface"
          >
            <button
              onClick={() => tap(card)}
              disabled={busyId === card.id}
              aria-label={`Log ${card.name}`}
              className="flex-1 p-3 text-left transition-transform active:scale-[0.97] disabled:opacity-60"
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
            <button
              onClick={() => setEditing(card)}
              aria-label={`Edit ${card.name}`}
              className="border-t border-line py-2 text-xs font-medium text-muted"
            >
              Edit{card.versionNo > 1 ? ` · v${card.versionNo}` : ""}
            </button>
          </div>
        ))}
      </div>
      {editing && <CardEditSheet card={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
