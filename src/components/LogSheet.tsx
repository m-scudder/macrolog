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
import { dayLabel, kcal, macroLine } from "@/lib/format";
import { earliestLoggableDay } from "@/lib/repeats";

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

/**
 * The + button and log sheet. `today` is the user's local date; the sheet logs
 * for `defaultDate` (today unless given, e.g. a History day) and the day can be
 * changed before saving.
 */
export function LogSheet({ today, defaultDate = today }: { today: string; defaultDate?: string }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(defaultDate);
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
    setDate(defaultDate);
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
        const res = await saveMealAction({ text, llmCallId, mealName, dishes: fromEditable(dishes), date });
        reset();
        const msg = suggestedMessage(res.suggested);
        toast(isToday ? msg : msg.replace("Logged", `Logged for ${dayLabel(date)}`), undefined, cardsSuggested(res.suggested));
      } catch {
        setError("Couldn't save. Try again.");
      }
    });
  }

  const total = editableTotals(dishes);
  const isToday = date === today;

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
            <label className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted">Day</span>
              <span className="flex items-center gap-2">
                {isToday ? (
                  <span className="text-xs text-muted">Today</span>
                ) : (
                  <button type="button" onClick={() => setDate(today)} className="text-xs text-accent">
                    Back to today
                  </button>
                )}
                <input
                  type="date"
                  value={date}
                  min={earliestLoggableDay(today)}
                  max={today}
                  required
                  onChange={(e) => e.target.value && setDate(e.target.value)}
                  className="tabular rounded-lg border border-line bg-bg px-2 py-1.5 outline-none focus:border-accent"
                />
              </span>
            </label>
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
          title={isToday ? "Check and save" : `Check and save for ${dayLabel(date)}`}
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
                  {pending ? "Saving…" : isToday ? "Save" : `Save for ${dayLabel(date)}`}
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
