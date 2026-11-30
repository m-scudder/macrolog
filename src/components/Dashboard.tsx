import { MACROS, grams, kcal } from "@/lib/format";
import type { Nutrients } from "@/lib/nutrition";

function Bar({ value, target, color }: { value: number; target: number; color: string }) {
  const pct = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  const over = target > 0 && value > target;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
      <div
        className="h-full rounded-full"
        style={{ width: `${pct}%`, background: over ? "var(--danger)" : color }}
      />
    </div>
  );
}

export function Dashboard({ eaten, targets }: { eaten: Nutrients; targets: Nutrients }) {
  const left = Math.round(targets.kcal - eaten.kcal);
  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-end justify-between">
        <div>
          <div className="text-xs font-medium text-muted">Calories</div>
          <div className="tabular mt-0.5 text-3xl font-semibold tracking-tight">
            {kcal(eaten.kcal)}
            <span className="text-base font-normal text-muted"> / {kcal(targets.kcal)}</span>
          </div>
        </div>
        <div className={`tabular text-sm ${left < 0 ? "text-danger" : "text-muted"}`}>
          {left >= 0 ? `${kcal(left)} left` : `${kcal(-left)} over`}
        </div>
      </div>
      <div className="mt-3">
        <Bar value={eaten.kcal} target={targets.kcal} color="var(--c-kcal)" />
      </div>

      <div className="mt-4 grid grid-cols-4 gap-3">
        {MACROS.map((m) => (
          <div key={m.key}>
            <div className="text-xs text-muted">{m.label}</div>
            <div className="tabular mt-0.5 text-sm font-medium">
              {grams(eaten[m.key])}
              <span className="font-normal text-muted">/{grams(targets[m.key])}g</span>
            </div>
            <div className="mt-1.5">
              <Bar value={eaten[m.key]} target={targets[m.key]} color={m.color} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
