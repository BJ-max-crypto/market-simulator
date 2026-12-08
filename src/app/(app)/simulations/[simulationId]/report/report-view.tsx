"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, Badge, Button, Card, CardHeader, Spinner, StatCard } from "@/components/ui";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import type { ResearchReport } from "@/lib/report/generate";
import { VERDICT_LABELS, type Verdict } from "@/lib/report/narrative";
import type { CategoryCount, ReportStatistics } from "@/lib/report/statistics";
import type { ThemeCount } from "@/lib/report/themes";

type RunInfo = { model: string; promptVersion: string; total: number; completed: number; failed: number };

const pct = (share: number) => `${Math.round(share * 100)}%`;

const VERDICT_TONES: Record<Verdict, "success" | "accent" | "warning" | "danger"> = {
  strong_signal: "success",
  promising: "accent",
  mixed: "warning",
  weak_signal: "danger",
};

function Bar({ share, className = "bg-accent" }: { share: number; className?: string }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-black/5">
      <div className={`h-full rounded-full ${className}`} style={{ width: `${Math.max(share * 100, share > 0 ? 2 : 0)}%` }} />
    </div>
  );
}

function CategoryBars({ items, tone }: { items: CategoryCount[]; tone?: (key: string) => string }) {
  return (
    <ul className="space-y-2.5">
      {items.map((c) => (
        <li key={c.key} className="grid grid-cols-[9.5rem_1fr_4.5rem] items-center gap-3 text-sm">
          <span className="truncate">{c.label}</span>
          <Bar share={c.share} className={tone?.(c.key)} />
          <span className="text-right text-xs text-muted tabular-nums">
            {c.count} · {pct(c.share)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Section({ title, description, children, testId }: { title: string; description?: string; children: ReactNode; testId?: string }) {
  return (
    <Card data-testid={testId} className="break-inside-avoid">
      <CardHeader title={title} description={description} />
      <div className="space-y-4 px-6 py-5">{children}</div>
    </Card>
  );
}

function Interpretation({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl bg-black/[0.03] px-4 py-3 text-sm leading-relaxed">
      <p className="mb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">AI interpretation</p>
      {children}
    </div>
  );
}

function ThemeList({ themes, total, color, segmentLabel }: { themes: ThemeCount[]; total: number; color: string; segmentLabel: (key: string) => string }) {
  if (!themes.length) return <p className="text-sm text-muted">No themes found.</p>;
  return (
    <ul className="space-y-4">
      {themes.map((t) => (
        <li key={t.id} className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-medium">{t.label}</p>
            <p className="shrink-0 text-xs text-muted tabular-nums">
              {t.count} of {total} · {pct(t.share)}
            </p>
          </div>
          <Bar share={t.share} className={color} />
          <p className="text-xs text-muted">{t.description}</p>
          {t.examples.length > 0 && (
            <ul className="space-y-0.5 text-xs italic text-zinc-600">
              {t.examples.slice(0, 2).map((e) => (
                <li key={e}>&ldquo;{e}&rdquo;</li>
              ))}
            </ul>
          )}
          {Object.keys(t.bySegment).length > 1 && (
            <p className="text-[11px] text-muted">
              {Object.entries(t.bySegment)
                .sort((a, b) => b[1] - a[1])
                .map(([k, n]) => `${segmentLabel(k)} ${n}`)
                .join(" · ")}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function Distribution({ stats }: { stats: ReportStatistics }) {
  const rows = stats.interest.distribution.map((d, i) => ({ range: d.range, interest: d, likelihood: stats.likelihood.distribution[i] }));
  const max = Math.max(...rows.flatMap((r) => [r.interest.count, r.likelihood.count]), 1);
  return (
    <div className="space-y-3">
      <div className="flex h-40 items-end gap-3 sm:gap-6" role="img" aria-label="Distribution of interest and purchase likelihood scores">
        {rows.map((r) => (
          <div key={r.range} className="flex flex-1 flex-col items-center gap-1.5">
            <div className="flex h-32 w-full items-end justify-center gap-1">
              <div className="w-1/2 max-w-7 rounded-t-md bg-accent" style={{ height: `${(r.interest.count / max) * 100}%` }} title={`Interest ${r.range}: ${r.interest.count}`} />
              <div className="w-1/2 max-w-7 rounded-t-md bg-violet-400" style={{ height: `${(r.likelihood.count / max) * 100}%` }} title={`Likelihood ${r.range}: ${r.likelihood.count}`} />
            </div>
            <span className="text-[11px] text-muted tabular-nums">{r.range}</span>
          </div>
        ))}
      </div>
      <div className="flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-accent" /> Interest
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-violet-400" /> Purchase likelihood
        </span>
      </div>
    </div>
  );
}

function ReportBody({ report, run }: { report: ResearchReport; run: RunInfo }) {
  const stats = report.statistics!;
  const themes = report.themes!;
  const n = report.narrative!;
  const verdict = n.final_assessment.verdict as Verdict;
  const segmentLabel = (key: string) => stats.segments.find((s) => s.key === key)?.label ?? key;
  const insightFor = new Map(n.segment_insights.map((s) => [s.segment, s.insight]));

  return (
    <div className="space-y-6" data-testid="report">
      <Card className="px-6 py-6 sm:px-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={VERDICT_TONES[verdict]} className="px-3 py-1" data-testid="report-verdict">
            {VERDICT_LABELS[verdict]}
          </Badge>
          <span className="text-xs text-muted">AI assessment of a synthetic simulation</span>
        </div>
        <h2 className="mt-3 text-xl leading-snug font-semibold tracking-tight sm:text-2xl" data-testid="report-headline">
          {n.headline}
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-zinc-700">{n.executive_summary}</p>
      </Card>

      <section aria-label="Key figures" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Simulated responses" value={stats.responseCount} data-testid="kpi-responses" />
        <StatCard label="Average interest" value={stats.interest.mean} detail={`Median ${stats.interest.median} · out of 100`} data-testid="kpi-interest" />
        <StatCard label="Average likelihood" value={stats.likelihood.mean} detail={`Median ${stats.likelihood.median} · out of 100`} data-testid="kpi-likelihood" />
        <StatCard label="Interested" value={pct(stats.interestedShare)} detail={`${stats.interestedCount} scored ${stats.thresholds.interested}+ interest`} data-testid="kpi-interested" />
        <StatCard label="Likely buyers" value={pct(stats.likelyBuyerShare)} detail={`${stats.likelyBuyerCount} scored ${stats.thresholds.likelyBuyer}+ likelihood`} data-testid="kpi-likely" />
      </section>

      <Section title="Overall interest" description="Scores from every simulated customer, grouped into bands.">
        <Distribution stats={stats} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium text-muted">Overall reaction</p>
            <CategoryBars
              items={stats.sentiment}
              tone={(k) => (k.includes("positive") ? "bg-emerald-500" : k.includes("negative") ? "bg-red-400" : "bg-zinc-400")}
            />
          </div>
          <div>
            <p className="mb-2 text-xs font-medium text-muted">Perceived value</p>
            <CategoryBars items={stats.valueRating} tone={() => "bg-sky-500"} />
          </div>
        </div>
        <Interpretation>{n.overall_interest}</Interpretation>
      </Section>

      <Section title="Segment breakdown" description="Includes skeptical and general-population segments, not only the target customer." testId="report-segments">
        <div className="-mx-6 overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-border">
                <th className="px-6 py-2 font-medium">Segment</th>
                <th className="px-3 py-2 text-right font-medium">Customers</th>
                <th className="px-3 py-2 text-right font-medium">Avg interest</th>
                <th className="px-3 py-2 text-right font-medium">Avg likelihood</th>
                <th className="px-6 py-2 text-right font-medium">Likely buyers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {stats.segments.map((s) => (
                <tr key={s.key} className="align-top">
                  <td className="px-6 py-3">
                    <p className="font-medium">{s.label}</p>
                    <p className="text-xs text-muted capitalize">{s.intent}</p>
                    {insightFor.get(s.key) && <p className="mt-1 max-w-md text-xs leading-relaxed text-zinc-600">{insightFor.get(s.key)}</p>}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{s.count}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{s.avgInterest}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{s.avgLikelihood}</td>
                  <td className="px-6 py-3 text-right tabular-nums">{pct(s.likelyBuyerShare)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Most common motivations" description="Themes found by Claude, counted across every response." testId="report-motivations">
          <ThemeList themes={themes.motivations} total={stats.responseCount} color="bg-emerald-500" segmentLabel={segmentLabel} />
          <Interpretation>{n.motivations_insight}</Interpretation>
        </Section>
        <Section title="Most common objections" description="Each customer can raise several objections." testId="report-objections">
          <ThemeList themes={themes.objections} total={stats.responseCount} color="bg-red-400" segmentLabel={segmentLabel} />
          <Interpretation>{n.objections_insight}</Interpretation>
        </Section>
      </div>

      <Section title="Pricing feedback" testId="report-pricing">
        <CategoryBars
          items={stats.priceReaction}
          tone={(k) => (k === "too_expensive" ? "bg-red-400" : k === "expensive_but_considering" ? "bg-amber-400" : "bg-emerald-500")}
        />
        <div className="grid gap-4 sm:grid-cols-[1fr_1fr]">
          {stats.byPriceSensitivity.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-medium text-muted">By price sensitivity</p>
              <ul className="space-y-1 text-sm">
                {stats.byPriceSensitivity.map((g) => (
                  <li key={g.key} className="flex justify-between gap-3">
                    <span>{g.label}</span>
                    <span className="text-xs text-muted tabular-nums">
                      {g.count} customers · likelihood {g.avgLikelihood}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {stats.willingnessToPay.examples.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-medium text-muted">
                What simulated customers said they&apos;d pay ({stats.willingnessToPay.statedCount} answered)
              </p>
              <ul className="flex flex-wrap gap-1.5">
                {stats.willingnessToPay.examples.map((e) => (
                  <li key={e} className="rounded-full bg-black/5 px-2.5 py-1 text-xs">
                    {e}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <Interpretation>{n.pricing_feedback}</Interpretation>
      </Section>

      <Section title="Most requested features" testId="report-features">
        {stats.features.length ? (
          <ul className="space-y-3">
            {stats.features.map((f) => (
              <li key={f.feature} className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[12rem_1fr_9rem]">
                <span className="text-sm font-medium">{f.feature}</span>
                <div className="flex h-2 overflow-hidden rounded-full bg-black/5">
                  <div className="bg-accent" style={{ width: pct(f.mustHaveShare) }} />
                  <div className="bg-accent/40" style={{ width: pct(f.wantedShare - f.mustHaveShare) }} />
                </div>
                <span className="text-xs text-muted tabular-nums sm:text-right">
                  {f.mustHave} must-have · {f.niceToHave} nice
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No features were listed for this idea.</p>
        )}
        <Interpretation>{n.feature_insights}</Interpretation>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Weaknesses" testId="report-weaknesses">
          <ul className="space-y-4">
            {n.weaknesses.map((w) => (
              <li key={w.title}>
                <p className="text-sm font-medium">{w.title}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-zinc-700">{w.detail}</p>
                <p className="mt-1 text-xs text-muted">Evidence: {w.evidence}</p>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Opportunities" testId="report-opportunities">
          <ul className="space-y-4">
            {n.opportunities.map((o) => (
              <li key={o.title}>
                <p className="text-sm font-medium">{o.title}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-zinc-700">{o.detail}</p>
                <p className="mt-1 text-xs text-muted">Evidence: {o.evidence}</p>
              </li>
            ))}
          </ul>
        </Section>
      </div>

      <Section title="Final AI assessment" testId="report-assessment">
        <div className="flex items-center gap-2">
          <Badge tone={VERDICT_TONES[verdict]} className="px-3 py-1">
            {VERDICT_LABELS[verdict]}
          </Badge>
        </div>
        <p className="text-[15px] leading-relaxed">{n.final_assessment.summary}</p>
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted">Recommended next steps with real customers</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {n.final_assessment.next_steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
        <Alert tone="warning" title="Limits of this simulation">
          {n.final_assessment.confidence_note}
        </Alert>
      </Section>

      <footer className="space-y-1 px-1 text-xs leading-relaxed text-muted" data-testid="report-methodology">
        <p className="font-medium text-foreground">Methodology</p>
        <p>
          {stats.responseCount} of {run.total} selected synthetic customers were simulated individually by {run.model} ({run.promptVersion})
          {run.failed > 0 && `; ${run.failed} failed and are excluded`}. Every number in this report was computed by the application from the
          stored responses. Claude grouped free-text answers into themes ({themes.sampledForDiscovery} responses sampled to find themes, then
          every response classified), and the application counted them. The written interpretation was generated by {report.model} (
          {report.prompt_version}) from those figures, and checked so it cites no numbers that aren&apos;t in the data.
        </p>
        <p>
          Generated {report.completed_at ? new Date(report.completed_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "—"}.
          These are AI-generated simulations, not real customer interviews, and do not prove market demand.
        </p>
      </footer>
    </div>
  );
}

export function ReportView({ simulationId, initialReport, run }: { simulationId: string; initialReport: ResearchReport | null; run: RunInfo }) {
  const router = useRouter();
  const [report, setReport] = useState(initialReport);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const started = useRef(false);

  async function generate() {
    if (generating) return;
    setGenerating(true);
    setError(null);
    setElapsed(0);
    try {
      const result = await apiFetch<{ report: ResearchReport }>(`/api/simulations/${simulationId}/report`, { method: "POST" });
      setReport(result.report);
      router.refresh();
    } catch (e) {
      setError(e instanceof ClientApiError ? e.message : "Report generation failed. Please try again.");
      const latest = await apiFetch<{ report: ResearchReport }>(`/api/simulations/${simulationId}/report`).catch(() => null);
      if (latest) setReport(latest.report);
    } finally {
      setGenerating(false);
    }
  }

  useEffect(() => {
    if (!initialReport && !started.current) {
      started.current = true;
      void generate();
    }
    // Generates once on the first visit when no report exists yet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pollingOther = !generating && report?.status === "generating";
  useEffect(() => {
    if (!pollingOther) return;
    const timer = setInterval(async () => {
      const latest = await apiFetch<{ report: ResearchReport }>(`/api/simulations/${simulationId}/report`).catch(() => null);
      if (latest && latest.report.status !== "generating") setReport(latest.report);
    }, 3000);
    return () => clearInterval(timer);
  }, [pollingOther, simulationId]);

  useEffect(() => {
    if (!generating) return;
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [generating]);

  const hasContent = report?.statistics && report.themes && report.narrative;

  return (
    <div className="space-y-6">
      <Alert tone="info" title="AI-generated simulation">
        Every response in this report was produced by an AI model role-playing a synthetic customer profile. It is not real customer
        research and does not prove market demand. Use it to decide what to test with real people.
      </Alert>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="min-h-5 text-sm text-muted" role="status">
          {generating ? (
            <span className="flex items-center gap-2">
              <Spinner className="size-3.5" />
              Computing statistics, finding themes and writing the interpretation… {elapsed}s
            </span>
          ) : pollingOther ? (
            <span className="flex items-center gap-2">
              <Spinner className="size-3.5" /> This report is being generated in another session…
            </span>
          ) : report?.status === "ready" ? (
            `Based on ${report.response_count} simulated responses.`
          ) : null}
        </div>
        <div className="flex gap-2">
          {hasContent && (
            <Button variant="secondary" onClick={() => window.print()}>
              Print
            </Button>
          )}
          <Button variant={hasContent ? "secondary" : "primary"} loading={generating} disabled={pollingOther} onClick={() => generate()}>
            {hasContent ? "Regenerate report" : "Generate report"}
          </Button>
        </div>
      </div>

      {error && <Alert title="Report generation failed">{error} Any earlier report is kept.</Alert>}
      {!error && report?.status === "failed" && report.error && <Alert title="The last report generation failed">{report.error}</Alert>}

      {hasContent ? (
        <ReportBody report={report} run={run} />
      ) : generating || pollingOther ? (
        <Card className="space-y-3 p-6">
          {["Computing statistics from stored responses", "Grouping motivations and objections into themes", "Writing the AI interpretation"].map((label) => (
            <div key={label} className="flex items-center gap-3 text-sm text-muted">
              <span className="size-1.5 animate-pulse rounded-full bg-accent" /> {label}
            </div>
          ))}
        </Card>
      ) : null}
    </div>
  );
}
