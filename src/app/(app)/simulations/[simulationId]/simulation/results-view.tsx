import type { ReactNode } from "react";
import { Badge, Card, CardHeader, cx } from "@/components/ui";
import type { IdeaSnapshot, SimulationResponseRecord } from "@/lib/simulation/schema";
import { LIKELY_BUYER_THRESHOLD, type SimulationSummary } from "@/lib/simulation/summary";
import { INTENT_COPY } from "../population/segment-editor";

const SENTIMENT_COPY: Record<string, { label: string; className: string; tone: "danger" | "warning" | "neutral" | "accent" | "success" }> = {
  very_negative: { label: "Very negative", className: "bg-red-500", tone: "danger" },
  negative: { label: "Negative", className: "bg-red-300", tone: "danger" },
  neutral: { label: "Neutral", className: "bg-zinc-300", tone: "neutral" },
  positive: { label: "Positive", className: "bg-emerald-300", tone: "success" },
  very_positive: { label: "Very positive", className: "bg-emerald-500", tone: "success" },
};

export const PRICE_COPY: Record<string, string> = {
  too_expensive: "Too expensive",
  expensive_but_considering: "Expensive, but considering",
  fair: "Fair",
  good_value: "Good value",
  no_price_given: "No price given",
};

const FEATURE_COPY: Record<string, { label: string; tone: "success" | "accent" | "neutral" | "danger" }> = {
  must_have: { label: "Must have", tone: "success" },
  nice_to_have: { label: "Nice to have", tone: "accent" },
  indifferent: { label: "Indifferent", tone: "neutral" },
  not_wanted: { label: "Not wanted", tone: "danger" },
};

const pretty = (value: string) => value.replace(/_/g, " ");

function intentBadge(intent: string) {
  if (intent in INTENT_COPY) {
    const copy = INTENT_COPY[intent as keyof typeof INTENT_COPY];
    return <Badge tone={copy.tone}>{copy.label}</Badge>;
  }
  return <Badge>Backfill</Badge>;
}

function Stat({ label, value, hint, testId }: { label: string; value: ReactNode; hint?: string; testId?: string }) {
  return (
    <div className="px-5 py-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums" data-testid={testId}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-[11px] text-muted">{hint}</p>}
    </div>
  );
}

export function SummaryView({ summary }: { summary: SimulationSummary }) {
  const total = summary.count || 1;
  return (
    <Card>
      <CardHeader title="Results so far" description={`${summary.count} synthetic responses. Averages update as customers are simulated.`} />
      <div className="grid grid-cols-2 divide-x divide-y divide-border border-b border-border sm:grid-cols-4 sm:divide-y-0">
        <Stat label="Average interest" value={summary.avgInterest ?? "–"} hint="0–100" testId="avg-interest" />
        <Stat label="Average purchase likelihood" value={summary.avgLikelihood ?? "–"} hint="0–100" testId="avg-likelihood" />
        <Stat
          label="Likely buyers"
          value={summary.count ? `${Math.round((summary.likelyBuyers / total) * 100)}%` : "–"}
          hint={`${summary.likelyBuyers} with likelihood ≥ ${LIKELY_BUYER_THRESHOLD}`}
        />
        <Stat label="Responses" value={summary.count} />
      </div>
      <div className="space-y-5 px-5 py-4">
        <div>
          <p className="mb-2 text-xs font-medium">Overall reaction</p>
          <div className="flex h-3 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
            {Object.entries(summary.sentiment).map(([key, n]) =>
              n ? <div key={key} className={SENTIMENT_COPY[key].className} style={{ width: `${(n / total) * 100}%` }} /> : null,
            )}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {Object.entries(summary.sentiment).map(([key, n]) => (
              <li key={key} className="flex items-center gap-1.5">
                <span className={cx("size-2 rounded-full", SENTIMENT_COPY[key].className)} />
                {SENTIMENT_COPY[key].label} <span className="tabular-nums">{n}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="mb-2 text-xs font-medium">Price reaction</p>
          <ul className="flex flex-wrap gap-2 text-xs">
            {Object.entries(summary.priceReaction)
              .sort((a, b) => b[1] - a[1])
              .map(([key, n]) => (
                <li key={key} className="rounded-md border border-border px-2 py-1">
                  {PRICE_COPY[key] ?? pretty(key)} <span className="tabular-nums text-muted">{n}</span>
                </li>
              ))}
          </ul>
        </div>
      </div>
      {summary.segments.length > 0 && (
        <div className="overflow-x-auto border-t border-border">
          <table className="w-full text-left text-sm" data-testid="segment-results">
            <thead className="text-xs text-muted">
              <tr className="border-b border-border">
                <th className="px-5 py-2 font-medium">Segment</th>
                <th className="px-3 py-2 font-medium">Responses</th>
                <th className="px-3 py-2 font-medium">Avg interest</th>
                <th className="px-3 py-2 font-medium">Avg likelihood</th>
                <th className="px-5 py-2 font-medium">Likely buyers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {summary.segments.map((s) => (
                <tr key={s.key}>
                  <td className="px-5 py-2">
                    <span className="mr-2 font-medium">{s.label}</span>
                    {intentBadge(s.intent)}
                  </td>
                  <td className="px-3 py-2 tabular-nums">{s.count}</td>
                  <td className="px-3 py-2 tabular-nums">{s.avgInterest ?? "–"}</td>
                  <td className="px-3 py-2 tabular-nums">{s.avgLikelihood ?? "–"}</td>
                  <td className="px-5 py-2 tabular-nums">{s.likelyBuyers}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Score({ label, value }: { label: string; value: number }) {
  return (
    <div className="w-24 shrink-0">
      <div className="flex justify-between text-[11px] text-muted">
        <span>{label}</span>
        <span className="tabular-nums text-foreground">{value}</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-zinc-100">
        <div className="h-full rounded-full bg-accent" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium text-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm text-zinc-600">{children}</dd>
    </div>
  );
}

function List({ items, empty }: { items: string[]; empty: string }) {
  if (!items.length) return <span className="italic text-muted">{empty}</span>;
  return (
    <ul className="list-disc space-y-0.5 pl-4">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export function ResponseCard({ response, idea }: { response: SimulationResponseRecord; idea: IdeaSnapshot }) {
  const sentiment = SENTIMENT_COPY[response.overall_reaction.sentiment];
  const questions = new Map(idea.researchQuestions.map((q) => [q.id, q.question]));
  const p = response.customer_snapshot;
  return (
    <li data-testid="response-row">
      <details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-4 px-5 py-3 hover:bg-zinc-50">
          <div className="min-w-48 flex-1">
            <p className="font-medium">
              {p?.display_name ?? response.customer_id.slice(0, 8)}{" "}
              <span className="text-xs font-normal text-muted">
                {p ? [p.age, p.occupation, p.city].filter((v) => v != null && v !== "").join(" · ") : ""}
              </span>
            </p>
            <p className="mt-0.5 line-clamp-1 text-xs text-muted">“{response.overall_reaction.quote}”</p>
          </div>
          {intentBadge(response.intent)}
          <Badge tone={sentiment.tone}>{sentiment.label}</Badge>
          <Score label="Interest" value={response.product_interest} />
          <Score label="Likelihood" value={response.purchase_likelihood} />
        </summary>
        <div className="space-y-4 border-t border-border bg-zinc-50/60 px-5 py-4">
          <blockquote className="border-l-2 border-accent pl-3 text-sm italic">“{response.overall_reaction.quote}”</blockquote>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Detail label="Primary motivation">{response.primary_motivation}</Detail>
            <Detail label={`Perceived value: ${pretty(response.perceived_value.rating)}`}>{response.perceived_value.explanation}</Detail>
            <Detail label={`Price reaction: ${PRICE_COPY[response.price_reaction.reaction] ?? pretty(response.price_reaction.reaction)}`}>
              {response.price_reaction.explanation}
              {response.price_reaction.willingness_to_pay && (
                <span className="mt-1 block text-xs">Would pay: {response.price_reaction.willingness_to_pay}</span>
              )}
            </Detail>
            <Detail label="Main objections">
              <List items={response.main_objections} empty="None" />
            </Detail>
            <Detail label="Problems they recognize">
              <List items={response.perceived_problems} empty="Doesn't have this problem" />
            </Detail>
            <Detail label="Feature preferences">
              {response.feature_preferences.length ? (
                <ul className="space-y-1">
                  {response.feature_preferences.map((f) => (
                    <li key={f.feature} className="flex flex-wrap items-center gap-2">
                      <Badge tone={FEATURE_COPY[f.preference].tone}>{FEATURE_COPY[f.preference].label}</Badge>
                      <span>{f.feature}</span>
                      {f.comment && <span className="text-xs text-muted">· {f.comment}</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="italic text-muted">None</span>
              )}
            </Detail>
          </dl>
          {response.research_answers.length > 0 && (
            <Detail label="Answers to research questions">
              <ul className="mt-1 space-y-2">
                {response.research_answers.map((a) => (
                  <li key={a.question_id}>
                    <p className="text-xs text-muted">{questions.get(a.question_id) ?? a.question_id}</p>
                    <p>{a.answer}</p>
                  </li>
                ))}
              </ul>
            </Detail>
          )}
          <Detail label="Reasoning">{response.reasoning}</Detail>
          <p className="text-[11px] text-muted">
            Synthetic response · customer <code className="font-mono">{response.customer_id}</code> · {response.model} ·{" "}
            {response.prompt_version} · attempt {response.attempts}
          </p>
        </div>
      </details>
    </li>
  );
}
