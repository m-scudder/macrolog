"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { parseMealAction, saveMealAction } from "@/app/actions";
import { useToast } from "@/components/Toast";
import { grams, kcal, macroLine } from "@/lib/format";
import { dishNutrients, mealNutrients, type DishSnapshot } from "@/lib/nutrition";

type Phase = "input" | "review";

export function LogSheet() {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("input");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [llmCallId, setLlmCallId] = useState<string | null>(null);
  const [mealName, setMealName] = useState("");
  const [dishes, setDishes] = useState<DishSnapshot[]>([]);
  const [pending, startTransition] = useTransition();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const toast = useToast();

  useEffect(() => {
    if (open && phase === "input") textRef.current?.focus();
  }, [open, phase]);

  function reset() {
    setOpen(false);
    setPhase("input");
    setText("");
    setError(null);
    setDishes([]);
    setLlmCallId(null);
  }

  function analyse() {
    setError(null);
    startTransition(async () => {
      const res = await parseMealAction(text);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setLlmCallId(res.llmCallId);
      setMealName(res.mealName);
      setDishes(res.dishes);
      setPhase("review");
    });
  }

  function save() {
    if (!llmCallId) return;
    startTransition(async () => {
      try {
        const res = await saveMealAction({ text, llmCallId, mealName, dishes });
        reset();
        toast(res.newCards.length ? `Logged. New card: ${res.newCards.join(", ")}` : "Logged");
      } catch {
        setError("Couldn't save. Try again.");
      }
    });
  }

  function setGrams(di: number, ii: number, value: string) {
    const g = Number(value);
    setDishes((ds) =>
      ds.map((d, i) =>
        i !== di ? d : { ...d, items: d.items.map((it, j) => (j !== ii ? it : { ...it, grams: Number.isFinite(g) && g > 0 ? g : 0 })) },
      ),
    );
  }

  function removeItem(di: number, ii: number) {
    setDishes((ds) =>
      ds
        .map((d, i) => (i !== di ? d : { ...d, items: d.items.filter((_, j) => j !== ii) }))
        .filter((d) => d.items.length > 0),
    );
  }

  const total = mealNutrients(dishes);
  const valid = dishes.length > 0 && dishes.every((d) => d.items.every((it) => it.grams > 0));

  return (
    <>
      <button
        aria-label="Log food"
        onClick={() => setOpen(true)}
        className="fixed right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-ink shadow-lg active:scale-95"
        style={{ bottom: "calc(env(safe-area-inset-bottom) + 20px)" }}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>

      {open && (
        <div className="fixed inset-0 z-40 flex items-end justify-center" role="dialog" aria-modal="true" aria-label="Log food">
          <button aria-label="Close" className="absolute inset-0 bg-black/40" onClick={reset} />
          <div
            className="relative flex max-h-[88dvh] w-full max-w-lg flex-col rounded-t-2xl bg-surface"
            style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
          >
            <div className="flex items-center justify-between px-4 pt-4">
              <h2 className="text-base font-semibold">{phase === "input" ? "What did you eat?" : "Check and save"}</h2>
              <button onClick={reset} className="text-sm text-muted">
                Cancel
              </button>
            </div>

            {phase === "input" ? (
              <div className="space-y-3 p-4">
                <textarea
                  ref={textRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={4}
                  placeholder="1 cup milk tea, 6 Milk Bikis and a small plate of poha"
                  className="w-full resize-none rounded-xl border border-line bg-bg px-3 py-2.5 outline-none focus:border-accent"
                />
                {error && <p className="text-sm text-danger">{error}</p>}
                <button
                  onClick={analyse}
                  disabled={pending || text.trim().length < 2}
                  className="w-full rounded-xl bg-accent py-3 font-semibold text-accent-ink disabled:opacity-40"
                >
                  {pending ? "Analysing…" : "Analyse"}
                </button>
              </div>
            ) : (
              <>
                <div className="flex-1 space-y-4 overflow-y-auto px-4 pt-3">
                  {dishes.map((d, di) => (
                    <div key={di}>
                      <div className="flex justify-between text-sm font-semibold">
                        <span>{d.name}</span>
                        <span className="tabular">{kcal(dishNutrients(d).kcal)} kcal</span>
                      </div>
                      <ul className="mt-1.5 space-y-1.5">
                        {d.items.map((it, ii) => (
                          <li key={ii} className="flex items-center gap-2 text-sm">
                            <span className="min-w-0 flex-1 truncate text-muted">{it.canonicalName}</span>
                            <input
                              aria-label={`Grams of ${it.canonicalName}`}
                              inputMode="decimal"
                              defaultValue={grams(it.grams)}
                              onChange={(e) => setGrams(di, ii, e.target.value)}
                              className="tabular w-16 rounded-md border border-line bg-bg px-2 py-1 text-right"
                            />
                            <span className="w-3 text-xs text-muted">g</span>
                            <button
                              aria-label={`Remove ${it.canonicalName}`}
                              onClick={() => removeItem(di, ii)}
                              className="px-1 text-muted"
                            >
                              ×
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                <div className="space-y-3 border-t border-line p-4">
                  <div className="flex items-baseline justify-between">
                    <span className="tabular text-xs text-muted">{macroLine(total)}</span>
                    <span className="tabular text-lg font-semibold">{kcal(total.kcal)} kcal</span>
                  </div>
                  {error && <p className="text-sm text-danger">{error}</p>}
                  <div className="flex gap-2">
                    <button onClick={() => setPhase("input")} className="rounded-xl border border-line px-4 py-3 text-sm font-medium">
                      Back
                    </button>
                    <button
                      onClick={save}
                      disabled={pending || !valid}
                      className="flex-1 rounded-xl bg-accent py-3 font-semibold text-accent-ink disabled:opacity-40"
                    >
                      {pending ? "Saving…" : "Save"}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
