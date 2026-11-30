"use client";

import { useState, useTransition } from "react";
import { renameCardAction, setCardStatusAction } from "@/app/actions";
import { useToast } from "@/components/Toast";
import { kcal, macroLine } from "@/lib/format";
import type { CardView } from "@/server/queries";

export function CardManager({ cards }: { cards: CardView[] }) {
  if (cards.length === 0) {
    return <p className="text-sm text-muted">No cards yet. After you log the same dish or meal 3 times, it&apos;s suggested on Home; you can also save any logged meal as a card.</p>;
  }
  const visible = cards.filter((c) => c.status === "active");
  const hidden = cards.filter((c) => c.status === "hidden");
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {visible.map((c) => (
          <CardRow key={c.id} card={c} />
        ))}
        {visible.length === 0 && <li className="px-4 py-3 text-sm text-muted">All cards are hidden.</li>}
      </ul>
      {hidden.length > 0 && (
        <>
          <h3 className="pt-1 text-xs font-semibold text-muted">Hidden and dismissed</h3>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {hidden.map((c) => (
              <CardRow key={c.id} card={c} />
            ))}
          </ul>
        </>
      )}
      <p className="text-xs text-muted">
        Hidden and dismissed cards stay off the home screen and won&apos;t be suggested again, even if you keep logging that meal. Show brings one back as a card.
      </p>
    </div>
  );
}

function CardRow({ card }: { card: CardView }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(card.name);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function saveName() {
    const clean = name.trim();
    if (!clean || clean === card.name) {
      setName(card.name);
      setEditing(false);
      return;
    }
    startTransition(async () => {
      await renameCardAction(card.id, clean);
      setEditing(false);
      toast("Card renamed");
    });
  }

  function toggleHidden() {
    startTransition(async () => {
      const hidden = card.status === "hidden";
      await setCardStatusAction(card.id, hidden ? "active" : "hidden");
      toast(hidden ? `${card.name} is back on Home` : `${card.name} hidden`);
    });
  }

  return (
    <li className={`px-4 py-3 ${card.status === "hidden" ? "opacity-70" : ""}`}>
      {editing ? (
        <div className="flex gap-2">
          <input
            autoFocus
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveName();
              if (e.key === "Escape") {
                setName(card.name);
                setEditing(false);
              }
            }}
            className="min-w-0 flex-1 rounded-md border border-line bg-bg px-2 py-1.5 text-sm"
            aria-label="Card name"
          />
          <button
            onClick={saveName}
            disabled={pending}
            className="rounded-md bg-accent px-3 text-sm font-medium text-accent-ink disabled:opacity-40"
          >
            Save
          </button>
        </div>
      ) : (
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{card.name}</div>
            <div className="tabular text-xs text-muted">
              {card.kind === "meal" ? "Meal" : "Dish"}
              {card.versionNo > 1 && ` · v${card.versionNo}`} · {kcal(card.totals.kcal)} kcal · {macroLine(card.totals)}
            </div>
          </div>
          <div className="flex shrink-0 gap-3 text-xs font-medium">
            <button onClick={() => setEditing(true)} className="text-muted">
              Rename
            </button>
            <button
              onClick={toggleHidden}
              disabled={pending}
              className={card.status === "hidden" ? "text-accent" : "text-muted"}
            >
              {card.status === "hidden" ? "Show" : "Hide"}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
