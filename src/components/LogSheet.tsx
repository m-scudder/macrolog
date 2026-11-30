"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { parseIngredientAction, parseMealAction, saveMealAction } from "@/app/actions";
import {
  DishEditor,
  editableTotals,
  fromEditable,
  isValid,
  toEditable,
  type EditableDish,
} from "@/components/DishEditor";
import { Sheet } from "@/components/Sheet";
import { useToast } from "@/components/Toast";
import { kcal, macroLine } from "@/lib/format";

type Phase = "input" | "review";

/** Keep a suggestion message up a little longer so it can be read. */
const cardsSuggested = (cards: unknown[]) => (cards.length ? 8000 : 4000);

/** "Logged · Milk tea, Milk Bikis and this whole meal could be cards" */
function suggestedMessage(cards: { name: string; kind: "dish" | "meal" }[]): string {
  if (cards.length === 0) return "Logged";
  const parts = cards.filter((c) => c.kind === "dish").map((c) => c.name);
  if (cards.some((c) => c.kind === "meal")) parts.push("this whole meal");
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `Logged · ${list} could be ${cards.length > 1 ? "cards" : "a card"}. See Suggested.`;
}

export function LogSheet() {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("input");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [llmCallId, setLlmCallId] = useState<string | null>(null);
  const [mealName, setMealName] = useState("");
  const [dishes, setDishes] = useState<EditableDish[]>([]);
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
      setDishes(toEditable(res.dishes));
      setPhase("review");
    });
  }

  function save() {
    if (!llmCallId) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await saveMealAction({ text, llmCallId, mealName, dishes: fromEditable(dishes) });
        reset();
        toast(suggestedMessage(res.suggested), undefined, cardsSuggested(res.suggested));
      } catch {
        setError("Couldn't save. Try again.");
      }
    });
  }

  const total = editableTotals(dishes);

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

      {open && phase === "input" && (
        <Sheet title="What did you eat?" onClose={reset}>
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
        </Sheet>
      )}

      {open && phase === "review" && (
        <Sheet
          title="Check and save"
          onClose={reset}
          footer={
            <>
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
                  disabled={pending || !isValid(dishes)}
                  className="flex-1 rounded-xl bg-accent py-3 font-semibold text-accent-ink disabled:opacity-40"
                >
                  {pending ? "Saving…" : "Save"}
                </button>
              </div>
            </>
          }
        >
          <DishEditor dishes={dishes} onChange={setDishes} addIngredient={parseIngredientAction} />
        </Sheet>
      )}
    </>
  );
}
