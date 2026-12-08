import Link from "next/link";
import { cx } from "./ui";

const STEPS = [
  { label: "Idea", path: null },
  { label: "Analysis", path: "analysis" },
  { label: "Population", path: "population" },
  { label: "Simulation", path: "simulation" },
  { label: "Report", path: "report" },
] as const;

/** Progress through the five-step simulation flow. Completed steps link back when a simulation exists. */
export function Steps({ current, simulationId }: { current: 1 | 2 | 3 | 4 | 5; simulationId?: string }) {
  return (
    <ol className="no-print flex flex-wrap items-center gap-1.5 text-xs" aria-label="Progress">
      {STEPS.map(({ label, path }, i) => {
        const step = i + 1;
        const done = step < current;
        const active = step === current;
        const content = (
          <span
            aria-current={active ? "step" : undefined}
            className={cx(
              "flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors",
              active && "bg-foreground text-white shadow-sm",
              done && "bg-white/80 text-zinc-700 ring-1 ring-black/5",
              !active && !done && "text-zinc-400",
            )}
          >
            <span className="tabular-nums">{done ? "✓" : step}</span>
            {label}
          </span>
        );
        return (
          <li key={label} className="flex items-center gap-1.5">
            {done && simulationId && path ? (
              <Link href={`/simulations/${simulationId}/${path}`} className="rounded-full hover:opacity-80">
                {content}
              </Link>
            ) : (
              content
            )}
            {step < STEPS.length && <span className="h-px w-3 bg-black/10" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}
