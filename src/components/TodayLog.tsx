"use client";

import { useState, useTransition } from "react";
import { deleteEntryAction, saveEntryAsCardAction } from "@/app/actions";
import { useToast } from "@/components/Toast";
import { clockTime, grams, kcal, macroLine } from "@/lib/format";
import type { EntryView } from "@/server/queries";

const SOURCE_LABEL = { llm: "Typed", card: "Card", card_edited: "Card, edited" } as const;

export function TodayLog({
  entries,
  timeZone,
  emptyText = "Nothing logged yet today. Tap + to add what you ate.",
}: {
  entries: EntryView[];
  timeZone: string;
  emptyText?: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  if (entries.length === 0) {
    return <p className="text-sm text-muted">{emptyText}</p>;
  }

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
      {entries.map((e) => {
        const isOpen = open === e.id;
        const title = e.dishes.map((d) => d.name).join(", ");
        return (
          <li key={e.id}>
            <button
              className="flex w-full items-start gap-3 px-4 py-3 text-left"
              onClick={() => setOpen(isOpen ? null : e.id)}
              aria-expanded={isOpen}
            >
              <span className="tabular w-16 shrink-0 pt-0.5 text-xs text-muted">{clockTime(e.eatenAt, timeZone)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{title}</span>
                <span className="tabular block text-xs text-muted">{macroLine(e.totals)}</span>
              </span>
              <span className="tabular shrink-0 text-sm font-semibold">{kcal(e.totals.kcal)}</span>
            </button>

            {isOpen && (
              <div className="space-y-3 px-4 pb-4">
                {e.rawText && <p className="text-xs italic text-muted">“{e.rawText}”</p>}
                {e.dishes.map((d, i) => (
                  <div key={i}>
                    <div className="flex justify-between text-xs font-semibold">
                      <span>{d.name}</span>
                      <span className="tabular">{kcal(d.totals.kcal)} kcal</span>
                    </div>
                    <ul className="mt-1 space-y-0.5">
                      {d.items.map((it, j) => (
                        <li key={j} className="tabular flex justify-between text-xs text-muted">
                          <span className="truncate">{it.canonicalName}</span>
                          <span>{grams(it.grams)} g</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                <SaveAsCard entry={e} />
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-muted">{SOURCE_LABEL[e.source]}</span>
                  <button
                    disabled={pending}
                    className="text-xs font-medium text-danger"
                    onClick={() =>
                      startTransition(async () => {
                        await deleteEntryAction(e.id);
                        setOpen(null);
                        toast("Entry deleted");
                      })
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Make a card from what was logged, without waiting for 3 repeats. No LLM call. */
function SaveAsCard({ entry }: { entry: EntryView }) {
  const [choosing, setChoosing] = useState(false);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function save(target: "meal" | number, label: string) {
    startTransition(async () => {
      try {
        const res = await saveEntryAsCardAction(entry.id, target);
        setChoosing(false);
        toast(res.created ? `${label} saved as a card` : res.reason === "same card already exists" ? `${label} is already a card` : "A card with that name already exists. Rename it in Settings.");
      } catch {
        toast("Couldn't save that as a card. Try again.");
      }
    });
  }

  const single = entry.dishes.length === 1;
  if (single || !choosing) {
    return (
      <button
        disabled={pending}
        onClick={() => (single ? save(0, entry.dishes[0].name) : setChoosing(true))}
        className="text-xs font-medium text-accent disabled:opacity-40"
      >
        Save as card
      </button>
    );
  }
  return (
    <div className="space-y-1.5">
      <div className="text-xs text-muted">Save which as a card?</div>
      <div className="flex flex-wrap gap-1.5">
        <button
          disabled={pending}
          onClick={() => save("meal", "This meal")}
          className="rounded-full border border-accent px-2.5 py-1 text-xs font-medium text-accent disabled:opacity-40"
        >
          Whole meal
        </button>
        {entry.dishes.map((d, i) => (
          <button
            key={i}
            disabled={pending}
            onClick={() => save(i, d.name)}
            className="rounded-full border border-line px-2.5 py-1 text-xs font-medium disabled:opacity-40"
          >
            {d.name}
          </button>
        ))}
        <button onClick={() => setChoosing(false)} className="px-1.5 text-xs text-muted">
          Cancel
        </button>
      </div>
    </div>
  );
}
