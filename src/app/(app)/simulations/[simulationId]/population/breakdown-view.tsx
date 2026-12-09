import { Card, CardHeader } from "@/components/ui";
import { NOT_RECORDED, type BreakdownEntry, type PopulationBreakdown } from "@/lib/population/breakdown";

const INTENT_LABELS: Record<string, string> = {
  target: "Likely customers",
  adjacent: "Adjacent",
  skeptic: "Skeptics",
  baseline: "General population",
  backfill: "Backfill",
};

const pretty = (label: string) => INTENT_LABELS[label] ?? label.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

function Bars({ title, entries, total }: { title: string; entries: BreakdownEntry[]; total: number }) {
  return (
    <div className="space-y-2" data-testid={`breakdown-${title.toLowerCase().replace(/\s+/g, "-")}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{title}</p>
      <ul className="space-y-1.5">
        {entries.map((e) => {
          const pct = total ? Math.round((e.count / total) * 100) : 0;
          return (
            <li key={e.label} className="grid grid-cols-[minmax(0,8rem)_1fr_4.5rem] items-center gap-2 text-xs">
              <span className="truncate" title={pretty(e.label)}>
                {pretty(e.label)}
              </span>
              <span className="h-1.5 overflow-hidden rounded-full bg-zinc-100">
                <span className="block h-full rounded-full bg-zinc-800" style={{ width: `${pct}%` }} />
              </span>
              <span className="whitespace-nowrap text-right tabular-nums text-muted">
                {e.count} <span className="text-zinc-400">· {pct}%</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function BreakdownView({ breakdown }: { breakdown: PopulationBreakdown }) {
  const t = breakdown.total;
  const groups: [string, BreakdownEntry[]][] = [
    ["Purchase likelihood", breakdown.intent],
    ["Segment", breakdown.segment],
    ["Age", breakdown.age],
    ["Gender", breakdown.gender],
    ["Country", breakdown.country],
    ["Region", breakdown.region],
    ["Area", breakdown.urbanicity],
    ["Annual income", breakdown.income],
    ["Employment", breakdown.employment],
    ["Occupation", breakdown.occupation],
    ["Industry", breakdown.industry],
    ["Education", breakdown.education],
    ["Tech adoption", breakdown.techAdoption],
    ["Price sensitivity", breakdown.priceSensitivity],
    ["Children", breakdown.hasChildren],
    ["Source population", breakdown.population],
  ];
  return (
    <Card>
      <CardHeader
        title="Demographic breakdown"
        description={`${t} customers · median age ${breakdown.medianAge ?? "–"} · median income ${
          breakdown.medianIncome != null ? breakdown.medianIncome.toLocaleString() : "–"
        } (local currency)`}
      />
      <div className="grid gap-x-8 gap-y-6 p-5 sm:grid-cols-2 lg:grid-cols-3">
        {groups.filter(([, entries]) => entries.some((e) => e.label !== NOT_RECORDED)).map(([title, entries]) => (
          <Bars key={title} title={title} entries={entries} total={t} />
        ))}
      </div>
    </Card>
  );
}
