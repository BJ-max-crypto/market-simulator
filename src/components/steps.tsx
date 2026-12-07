import { cx } from "./ui";

const STEPS = ["Business idea", "Analysis", "Population", "Simulation"] as const;

export function Steps({ current }: { current: 1 | 2 | 3 | 4 }) {
  return (
    <ol className="flex flex-wrap items-center gap-2 text-xs" aria-label="Progress">
      {STEPS.map((label, i) => {
        const step = i + 1;
        const done = step < current;
        const active = step === current;
        return (
          <li key={label} className="flex items-center gap-2">
            <span
              aria-current={active ? "step" : undefined}
              className={cx(
                "flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium",
                active && "bg-zinc-900 text-white",
                done && "bg-zinc-100 text-zinc-700",
                !active && !done && "text-zinc-400",
              )}
            >
              <span className="tabular-nums">{done ? "✓" : step}</span>
              {label}
            </span>
            {step < STEPS.length && <span className="h-px w-4 bg-border" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}
