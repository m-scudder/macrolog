"use client";

import { useState, useTransition } from "react";
import { grams, kcal } from "@/lib/format";
import { dishNutrients, mealNutrients, type DishSnapshot, type ItemSnapshot } from "@/lib/nutrition";

/**
 * Editable copy of a meal. Each row gets a stable id so inputs keep the
 * right value when rows are removed, and grams are kept as typed text.
 */
export type EditableItem = ItemSnapshot & { id: string; gramsText: string };
export type EditableDish = { id: string; name: string; items: EditableItem[] };

let nextId = 0;
const uid = () => `r${++nextId}`;

export function toEditable(dishes: DishSnapshot[]): EditableDish[] {
  return dishes.map((d) => ({ id: uid(), name: d.name, items: d.items.map(toEditableItem) }));
}

function toEditableItem(item: ItemSnapshot): EditableItem {
  return { ...item, id: uid(), gramsText: grams(item.grams) };
}

/** Back to plain snapshots; drops the client-only fields. */
export function fromEditable(dishes: EditableDish[]): DishSnapshot[] {
  return dishes.map((d) => ({
    name: d.name,
    items: d.items.map((it) => ({
      canonicalName: it.canonicalName,
      displayName: it.displayName,
      quantity: it.quantity,
      unit: it.unit,
      grams: it.grams,
      per100g: it.per100g,
    })),
  }));
}

export function isValid(dishes: EditableDish[]): boolean {
  return dishes.length > 0 && dishes.every((d) => d.items.length > 0 && d.items.every((it) => it.grams > 0));
}

export function editableTotals(dishes: EditableDish[]) {
  return mealNutrients(fromEditable(dishes));
}

export type AddIngredient = (text: string) => Promise<{ ok: true; items: ItemSnapshot[] } | { ok: false; error: string }>;

export function DishEditor({
  dishes,
  onChange,
  addIngredient,
}: {
  dishes: EditableDish[];
  onChange: (dishes: EditableDish[]) => void;
  addIngredient?: AddIngredient;
}) {
  function updateItem(dishId: string, itemId: string, patch: Partial<EditableItem>) {
    onChange(
      dishes.map((d) =>
        d.id !== dishId ? d : { ...d, items: d.items.map((it) => (it.id !== itemId ? it : { ...it, ...patch })) },
      ),
    );
  }

  function setGrams(dishId: string, itemId: string, text: string) {
    const g = Number(text);
    updateItem(dishId, itemId, { gramsText: text, grams: Number.isFinite(g) && g > 0 ? g : 0 });
  }

  function removeItem(dishId: string, itemId: string) {
    onChange(
      dishes
        .map((d) => (d.id !== dishId ? d : { ...d, items: d.items.filter((it) => it.id !== itemId) }))
        .filter((d) => d.items.length > 0),
    );
  }

  function appendItems(dishId: string, items: ItemSnapshot[]) {
    onChange(dishes.map((d) => (d.id !== dishId ? d : { ...d, items: [...d.items, ...items.map(toEditableItem)] })));
  }

  return (
    <div className="flex-1 space-y-5 overflow-y-auto px-4 pt-3 pb-2">
      {dishes.map((d) => (
        <div key={d.id}>
          <div className="flex justify-between text-sm font-semibold">
            <span>{d.name}</span>
            <span className="tabular">{kcal(dishNutrients(fromEditable([d])[0]).kcal)} kcal</span>
          </div>
          <ul className="mt-1.5 space-y-1.5">
            {d.items.map((it) => (
              <li key={it.id} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate text-muted">{it.canonicalName}</span>
                <input
                  aria-label={`Grams of ${it.canonicalName}`}
                  inputMode="decimal"
                  value={it.gramsText}
                  onChange={(e) => setGrams(d.id, it.id, e.target.value)}
                  className={`tabular w-16 rounded-md border bg-bg px-2 py-1 text-right ${
                    it.grams > 0 ? "border-line" : "border-danger"
                  }`}
                />
                <span className="w-3 text-xs text-muted">g</span>
                <button
                  aria-label={`Remove ${it.canonicalName}`}
                  onClick={() => removeItem(d.id, it.id)}
                  className="px-1 text-lg leading-none text-muted"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          {addIngredient && <AddIngredientRow onAdd={addIngredient} onAdded={(items) => appendItems(d.id, items)} />}
        </div>
      ))}
    </div>
  );
}

function AddIngredientRow({ onAdd, onAdded }: { onAdd: AddIngredient; onAdded: (items: ItemSnapshot[]) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mt-2 text-xs font-medium text-accent">
        + Add ingredient
      </button>
    );
  }

  function add() {
    setError(null);
    startTransition(async () => {
      const res = await onAdd(text);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onAdded(res.items);
      setText("");
      setOpen(false);
    });
  }

  return (
    <div className="mt-2 space-y-1">
      <div className="flex gap-2">
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && text.trim().length > 1 && add()}
          placeholder="e.g. 1 tsp ghee"
          className="min-w-0 flex-1 rounded-md border border-line bg-bg px-2 py-1.5 text-sm"
        />
        <button
          onClick={add}
          disabled={pending || text.trim().length < 2}
          className="rounded-md bg-accent px-3 text-sm font-medium text-accent-ink disabled:opacity-40"
        >
          {pending ? "…" : "Add"}
        </button>
        <button onClick={() => setOpen(false)} className="px-1 text-sm text-muted">
          ×
        </button>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
