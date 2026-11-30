"use client";

import { useMemo, useState, useTransition } from "react";
import { deleteEntryAction, logEditedCardAction, parseIngredientAction } from "@/app/actions";
import { DishEditor, editableTotals, fromEditable, isValid, toEditable, type EditableDish } from "@/components/DishEditor";
import { Sheet } from "@/components/Sheet";
import { useToast } from "@/components/Toast";
import { kcal, macroLine } from "@/lib/format";
import { cardFingerprint } from "@/lib/nutrition";
import type { CardView } from "@/server/queries";

export function CardEditSheet({ card, onClose }: { card: CardView; onClose: () => void }) {
  const [dishes, setDishes] = useState<EditableDish[]>(() => toEditable(card.dishes));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  const original = useMemo(() => cardFingerprint(card.kind, card.dishes), [card]);
  const valid = isValid(dishes);
  const changed = valid && cardFingerprint(card.kind, fromEditable(dishes)) !== original;
  const total = editableTotals(dishes);

  function submit(saveAsNewVersion: boolean) {
    setError(null);
    startTransition(async () => {
      try {
        const res = await logEditedCardAction({ cardId: card.id, dishes: fromEditable(dishes), saveAsNewVersion });
        onClose();
        const message =
          res.mode === "new_version"
            ? `Logged · ${card.name} card updated`
            : res.mode === "today"
              ? `Logged ${card.name} (edited for today)`
              : `Logged ${card.name}`;
        toast(message, {
          label: "Undo",
          onClick: () =>
            startTransition(async () => {
              await deleteEntryAction(res.entryId);
              toast(res.mode === "new_version" ? "Entry removed. The card keeps its new version." : `Removed ${card.name}`);
            }),
        });
      } catch {
        setError("Couldn't save. Try again.");
      }
    });
  }

  return (
    <Sheet
      title={`Edit ${card.name}`}
      onClose={onClose}
      footer={
        <>
          <div className="flex items-baseline justify-between">
            <span className="tabular text-xs text-muted">{macroLine(total)}</span>
            <span className="tabular text-lg font-semibold">
              {kcal(total.kcal)} kcal
              {changed && (
                <span className="ml-1.5 text-xs font-normal text-muted">was {kcal(card.totals.kcal)}</span>
              )}
            </span>
          </div>
          {error && <p className="text-sm text-danger">{error}</p>}
          <button
            onClick={() => submit(false)}
            disabled={pending || !valid}
            className="w-full rounded-xl bg-accent py-3 font-semibold text-accent-ink disabled:opacity-40"
          >
            {pending ? "Saving…" : changed ? "Log for today" : "Log as usual"}
          </button>
          <button
            onClick={() => submit(true)}
            disabled={pending || !changed}
            className="w-full rounded-xl border border-line py-3 text-sm font-medium disabled:opacity-40"
          >
            Save as new version &amp; log
          </button>
          <p className="text-center text-[11px] text-muted">
            {changed
              ? "“Log for today” leaves the card as it is. A new version replaces it from now on."
              : "Change a quantity or ingredient to edit this card."}
          </p>
        </>
      }
    >
      <DishEditor dishes={dishes} onChange={setDishes} addIngredient={parseIngredientAction} />
    </Sheet>
  );
}
