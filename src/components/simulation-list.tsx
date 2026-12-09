import Link from "next/link";
import type { SimulationOverview } from "@/lib/data";
import { VERDICT_LABELS, type Verdict } from "@/lib/report/narrative";
import { nextHrefForSimulation, SimulationStatusBadge } from "./status";

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export function SimulationList({ simulations }: { simulations: SimulationOverview[] }) {
  return (
    <ul className="glass divide-y divide-border overflow-hidden rounded-2xl" data-testid="simulation-list">
      {simulations.map((s) => {
        const verdict = s.report_verdict as Verdict | null;
        return (
          <li key={s.id}>
            <Link
              href={nextHrefForSimulation(s.id, s.status)}
              className="grid gap-x-6 gap-y-1 px-5 py-4 transition-colors hover:bg-white/60 sm:grid-cols-[1fr_auto_auto] sm:items-center"
            >
              <div className="min-w-0">
                <p className="truncate text-[15px] font-medium">{s.name}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {dateFormat.format(new Date(s.created_at))}
                  {s.total_customers != null && ` · ${s.response_count}/${s.total_customers} customers simulated`}
                  {s.total_customers == null && s.selected_count != null && ` · ${s.selected_count} customers selected`}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-muted sm:justify-end">
                {s.avg_interest != null && (
                  <span>
                    Interest <span className="font-semibold text-foreground tabular-nums">{s.avg_interest}</span>
                  </span>
                )}
                {verdict && VERDICT_LABELS[verdict] && <span className="font-medium text-foreground">{VERDICT_LABELS[verdict]}</span>}
              </div>
              <div className="sm:text-right">
                <SimulationStatusBadge status={s.status} />
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
