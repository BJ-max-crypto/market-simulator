"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, ButtonLink, Card, CardHeader, Field, Input, Spinner } from "@/components/ui";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import type { CustomerAttributeCatalog } from "@/lib/customers/types";
import { hasRequiredMix, nonTargetShare } from "@/lib/population/criteria";
import type { SelectionMemberView, SelectionRecord } from "@/lib/population/engine";
import {
  MAX_POPULATION_SIZE,
  MIN_NON_TARGET_SHARE,
  MIN_POPULATION_SIZE,
  type Segment,
  type SelectionCriteria,
} from "@/lib/population/schema";
import { BreakdownView } from "./breakdown-view";
import { describeFilter, INTENT_COPY, SegmentCard } from "./segment-editor";

const DEFAULT_SIZE = 100;
const SIZE_PRESETS = [50, 100, 250, 500];

type Phase = "idle" | "planning" | "selecting" | "confirming" | "verifying";

type Verification = {
  reproducible: boolean;
  storedCount: number;
  recomputedCount: number;
  matched: number;
  poolChanged: boolean;
};

const GENERAL_ONLY: SelectionCriteria = {
  segments: [
    {
      key: "general-population",
      label: "General population",
      intent: "baseline",
      rationale: "A random cross-section of all customers.",
      share: 1,
      filter: {},
    },
  ],
  notes: null,
};

function newSeed() {
  return Math.random().toString(36).slice(2, 10);
}

function uniqueKey(existing: Segment[]) {
  let n = existing.length + 1;
  while (existing.some((s) => s.key === `segment-${n}`)) n++;
  return `segment-${n}`;
}

export function PopulationSelector({
  simulationId,
  catalog,
  initialSelection,
  initialMembers,
  analysisUpdatedAt,
  locked,
}: {
  simulationId: string;
  catalog: CustomerAttributeCatalog;
  initialSelection: SelectionRecord | null;
  initialMembers: SelectionMemberView[];
  analysisUpdatedAt: string;
  /** True once a simulation run exists; the population can no longer change. */
  locked: boolean;
}) {
  const router = useRouter();
  const [selection, setSelection] = useState(initialSelection);
  const [members, setMembers] = useState(initialMembers);
  const [criteria, setCriteria] = useState<SelectionCriteria | null>(initialSelection?.criteria ?? null);
  const [size, setSize] = useState<number>(initialSelection?.requested_size ?? DEFAULT_SIZE);
  const [sizeText, setSizeText] = useState(String(initialSelection?.requested_size ?? DEFAULT_SIZE));
  const [seed, setSeed] = useState(initialSelection?.seed ?? newSeed());
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<{ message: string; canFallback: boolean } | null>(null);
  const [planWarnings, setPlanWarnings] = useState<string[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [verification, setVerification] = useState<Verification | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const started = useRef(false);
  const singlePopulation = catalog.populations.length === 1 ? catalog.populations[0].id : null;
  const [scope, setScope] = useState<string | null>(
    initialSelection ? (initialSelection.criteria.populationIds?.[0] ?? null) : singlePopulation,
  );
  const scopeIds = scope ? [scope] : null;
  const [choosing, setChoosing] = useState(!initialSelection && catalog.populations.length > 1);
  const available = scope
    ? (catalog.populations.find((p) => p.id === scope)?.customer_count ?? 0)
    : catalog.total_customers;

  async function runSelection(next: { criteria: SelectionCriteria; size: number; seed: string }) {
    setPhase("selecting");
    setError(null);
    setVerification(null);
    try {
      const result = await apiFetch<{ selection: SelectionRecord; members: SelectionMemberView[] }>(
        `/api/simulations/${simulationId}/population`,
        { method: "POST", json: { ...next, criteria: { ...next.criteria, populationIds: scopeIds } } },
      );
      setSelection(result.selection);
      setMembers(result.members);
      setCriteria(result.selection.criteria);
      setSize(result.selection.requested_size);
      setSizeText(String(result.selection.requested_size));
      setSeed(result.selection.seed);
      router.refresh();
    } catch (e) {
      setError({ message: e instanceof ClientApiError ? e.message : "Selection failed. Please try again.", canFallback: false });
    } finally {
      setPhase("idle");
    }
  }

  async function planAndSelect() {
    setPhase("planning");
    setError(null);
    try {
      const plan = await apiFetch<{ criteria: SelectionCriteria; warnings: string[] }>(
        `/api/simulations/${simulationId}/population/plan`,
        { method: "POST" },
      );
      setPlanWarnings(plan.warnings);
      setCriteria(plan.criteria);
      await runSelection({ criteria: plan.criteria, size, seed });
    } catch (e) {
      setPhase("idle");
      setError({
        message: e instanceof ClientApiError ? e.message : "Couldn't plan the population. Please try again.",
        canFallback: true,
      });
    }
  }

  useEffect(() => {
    // With one population there is nothing to choose, so selection starts right away.
    if (!initialSelection && !started.current && catalog.populations.length <= 1) {
      started.current = true;
      void planAndSelect();
    }
    // Runs once on first load when no selection exists yet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scopedFilter = (filter: Segment["filter"]) => (scopeIds ? { ...filter, populationIds: scopeIds } : filter);
  const filtersKey = JSON.stringify(criteria?.segments.map((s) => scopedFilter(s.filter)) ?? []);
  useEffect(() => {
    if (!criteria) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{ counts: number[] }>("/api/customers/count", {
          method: "POST",
          json: { filters: criteria.segments.map((s) => scopedFilter(s.filter)) },
          signal: controller.signal,
        });
        setCounts((prev) => {
          const next = { ...prev };
          criteria.segments.forEach((s, i) => {
            next[JSON.stringify(scopedFilter(s.filter))] = res.counts[i];
          });
          return next;
        });
      } catch {
        // Counts are advisory; leave the previous values.
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtersKey]);

  const totalShare = criteria?.segments.reduce((sum, s) => sum + s.share, 0) ?? 0;
  const sharePercent = (s: Segment) => (totalShare > 0 ? Math.round((s.share / totalShare) * 100) : 0);
  const mixOk = criteria ? hasRequiredMix(criteria) : true;
  const sizeValid = Number.isInteger(size) && size >= MIN_POPULATION_SIZE && size <= MAX_POPULATION_SIZE;
  const labelsValid = criteria?.segments.every((s) => s.label.trim() && s.rationale.trim()) ?? true;
  const dirty = useMemo(() => {
    if (!selection || !criteria) return !!criteria;
    const withoutScope = (c: SelectionCriteria) => JSON.stringify({ ...c, populationIds: undefined });
    return (
      withoutScope(criteria) !== withoutScope(selection.criteria) ||
      scope !== (selection.criteria.populationIds?.[0] ?? null) ||
      size !== selection.requested_size ||
      seed !== selection.seed
    );
  }, [criteria, selection, size, seed, scope]);
  const reportByKey = new Map(selection?.report.segments.map((r) => [r.key, r]) ?? []);
  const analysisChanged = !!selection && new Date(analysisUpdatedAt) > new Date(selection.updated_at);
  const busy = phase !== "idle" || locked;

  function updateSegment(index: number, segment: Segment) {
    setCriteria((c) => c && { ...c, segments: c.segments.map((s, i) => (i === index ? segment : s)) });
  }

  async function confirm() {
    setPhase("confirming");
    setError(null);
    try {
      const { selection: confirmed } = await apiFetch<{ selection: SelectionRecord }>(
        `/api/simulations/${simulationId}/population/confirm`,
        { method: "POST" },
      );
      setSelection(confirmed);
      router.refresh();
    } catch (e) {
      setError({ message: e instanceof ClientApiError ? e.message : "Could not confirm the population.", canFallback: false });
    } finally {
      setPhase("idle");
    }
  }

  async function verify() {
    setPhase("verifying");
    try {
      const { verification: v } = await apiFetch<{ verification: Verification }>(
        `/api/simulations/${simulationId}/population/verify`,
        { method: "POST" },
      );
      setVerification(v);
    } catch (e) {
      setError({ message: e instanceof ClientApiError ? e.message : "Could not verify the selection.", canFallback: false });
    } finally {
      setPhase("idle");
    }
  }

  async function loadMore() {
    setLoadingMore(true);
    try {
      const res = await apiFetch<{ members: SelectionMemberView[] }>(
        `/api/simulations/${simulationId}/population?offset=${members.length}&limit=50`,
      );
      setMembers((m) => [...m, ...res.members]);
    } finally {
      setLoadingMore(false);
    }
  }

  if (!criteria && choosing) {
    return (
      <Card className="space-y-5 p-6">
        <div>
          <h2 className="text-base font-semibold">Choose a customer population</h2>
          <p className="mt-1 text-sm text-muted">
            Customers are drawn from the existing profiles in your database. Profiles are never created or changed.
          </p>
        </div>
        <PopulationPicker catalog={catalog} value={scope} onChange={setScope} />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <Field label="Sample size" htmlFor="population-size" hint={`${available.toLocaleString()} customers available`}>
            <div className="flex flex-wrap gap-2">
              {SIZE_PRESETS.map((p) => (
                <Button
                  key={p}
                  type="button"
                  variant={size === p ? "primary" : "secondary"}
                  className="px-3 py-1.5 text-xs"
                  disabled={p > available}
                  onClick={() => {
                    setSize(p);
                    setSizeText(String(p));
                  }}
                >
                  {p}
                </Button>
              ))}
            </div>
          </Field>
          <Button
            onClick={() => {
              started.current = true;
              setChoosing(false);
              void planAndSelect();
            }}
            disabled={available === 0}
          >
            Select customers
          </Button>
        </div>
      </Card>
    );
  }

  if (!criteria) {
    return (
      <Card className="p-8">
        {phase === "planning" || phase === "selecting" ? (
          <div className="flex items-center gap-3 text-sm text-muted" role="status">
            <Spinner />
            {phase === "planning"
              ? "Choosing customer segments from your analysis…"
              : "Selecting customers from the database…"}
          </div>
        ) : error ? (
          <div className="space-y-4">
            <Alert title="Couldn't plan the population">{error.message}</Alert>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => planAndSelect()}>Try again</Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setCriteria(GENERAL_ONLY);
                  void runSelection({ criteria: GENERAL_ONLY, size, seed });
                }}
              >
                Start from a general sample
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 text-sm text-muted">
            <Spinner /> Preparing…
          </div>
        )}
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {locked && (
        <Alert
          tone="info"
          title="Population locked"
          action={<ButtonLink href={`/simulations/${simulationId}/simulation`}>View simulation</ButtonLink>}
        >
          The simulation has started with these customers, so the selection can no longer change.
        </Alert>
      )}
      {analysisChanged && !locked && (
        <Alert tone="warning" title="The analysis changed after this selection">
          Re-plan the segments to reflect your latest edits, or keep the current selection.
        </Alert>
      )}
      {error && <Alert title="Something went wrong">{error.message}</Alert>}

      {selection && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
            <div>
              <p className="text-3xl font-semibold tabular-nums" data-testid="selected-count">
                {selection.selected_count}
                <span className="text-base font-normal text-muted"> / {selection.requested_size} customers selected</span>
              </p>
              <p className="mt-1 text-xs text-muted">
                Seed <code className="font-mono">{selection.seed}</code> · revision {selection.revision} ·{" "}
                {selection.report.backfilled > 0 && `${selection.report.backfilled} backfilled · `}
                pool of {selection.pool_fingerprint.total_customers.toLocaleString()} profiles
              </p>
            </div>
            <div className="flex items-center gap-2">
              {selection.status === "confirmed" ? (
                <Badge tone="success" className="px-2.5 py-1">Confirmed · ready for simulation</Badge>
              ) : (
                <Badge tone="warning" className="px-2.5 py-1">Draft</Badge>
              )}
            </div>
          </div>
          {(selection.report.warnings.length > 0 || planWarnings.length > 0) && (
            <div className="border-t border-border px-5 py-3">
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-amber-800">
                {[...new Set([...planWarnings, ...selection.report.warnings])].map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}

      <Card>
        <CardHeader
          title="Selection criteria"
          description={`Non-target share: ${Math.round(nonTargetShare(criteria) * 100)}% (minimum ${Math.round(MIN_NON_TARGET_SHARE * 100)}%)`}
          action={
            <Button
              type="button"
              variant="secondary"
              className="px-2.5 py-1 text-xs"
              disabled={criteria.segments.length >= 8 || busy}
              onClick={() =>
                setCriteria({
                  ...criteria,
                  segments: [
                    ...criteria.segments,
                    {
                      key: uniqueKey(criteria.segments),
                      label: "New segment",
                      intent: "adjacent",
                      rationale: "Added manually.",
                      share: 0.1,
                      filter: {},
                    },
                  ],
                })
              }
            >
              Add segment
            </Button>
          }
        />
        <div className="border-b border-border px-5 py-4">
          <Field label="Customer population" htmlFor="population-scope">
            <select
              id="population-scope"
              className="w-full max-w-md rounded-xl border border-border bg-white/80 px-3 py-2 text-sm shadow-xs outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
              value={scope ?? ""}
              disabled={busy}
              onChange={(e) => setScope(e.target.value || null)}
            >
              <option value="">All populations ({catalog.total_customers.toLocaleString()} customers)</option>
              {catalog.populations.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.customer_count.toLocaleString()} customers)
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid gap-5 border-b border-border px-5 py-4 sm:grid-cols-[1fr_1fr]">
          <Field
            label="Population size"
            htmlFor="population-size"
            error={sizeValid ? null : `Choose between ${MIN_POPULATION_SIZE} and ${MAX_POPULATION_SIZE} customers.`}
            hint={`${available.toLocaleString()} customers available`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="population-size"
                type="number"
                min={MIN_POPULATION_SIZE}
                max={MAX_POPULATION_SIZE}
                className="w-28"
                invalid={!sizeValid}
                value={sizeText}
                onChange={(e) => {
                  setSizeText(e.target.value);
                  setSize(e.target.value === "" ? NaN : Number(e.target.value));
                }}
              />
              {SIZE_PRESETS.map((p) => (
                <Button
                  key={p}
                  type="button"
                  variant={size === p ? "primary" : "secondary"}
                  className="px-2.5 py-1 text-xs"
                  onClick={() => {
                    setSize(p);
                    setSizeText(String(p));
                  }}
                >
                  {p}
                </Button>
              ))}
            </div>
          </Field>
          <Field label="Seed" htmlFor="seed" hint="The same seed and criteria always select the same customers.">
            <div className="flex gap-2">
              <Input id="seed" className="font-mono" value={seed} maxLength={64} onChange={(e) => setSeed(e.target.value.trim())} />
              <Button type="button" variant="secondary" onClick={() => setSeed(newSeed())}>
                Reshuffle
              </Button>
            </div>
          </Field>
        </div>
        <ul className="divide-y divide-border">
          {criteria.segments.map((segment, index) => (
            <SegmentCard
              key={segment.key}
              segment={segment}
              index={index}
              catalog={catalog}
              matchCount={counts[JSON.stringify(scopedFilter(segment.filter))] ?? null}
              sharePercent={sharePercent(segment)}
              onChange={(s) => updateSegment(index, s)}
              onRemove={() => setCriteria({ ...criteria, segments: criteria.segments.filter((_, i) => i !== index) })}
              canRemove={criteria.segments.length > 1}
              report={dirty ? undefined : reportByKey.get(segment.key)}
            />
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
          <p className="text-xs text-muted" role={mixOk ? undefined : "alert"}>
            {!mixOk ? (
              <span className="text-red-600">
                At least {Math.round(MIN_NON_TARGET_SHARE * 100)}% must come from adjacent, skeptic, or general-population
                segments.
              </span>
            ) : dirty ? (
              "You have unapplied changes."
            ) : (
              "Selection matches these criteria."
            )}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => planAndSelect()}>
              Re-plan with AI
            </Button>
            <Button
              type="button"
              variant={dirty ? "primary" : "secondary"}
              loading={phase === "selecting"}
              disabled={busy || !mixOk || !sizeValid || !labelsValid || !seed}
              onClick={() => runSelection({ criteria, size, seed })}
            >
              {selection ? "Apply and re-select" : "Select customers"}
            </Button>
          </div>
        </div>
      </Card>

      {phase === "planning" && (
        <div className="flex items-center gap-3 text-sm text-muted" role="status">
          <Spinner /> Choosing customer segments from your analysis…
        </div>
      )}

      {selection && (
        <>
          <BreakdownView breakdown={selection.breakdown} />

          <Card>
            <CardHeader
              title="Selected customers"
              description="Permanent customer IDs and population IDs are preserved for the simulation."
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm" data-testid="members-table">
                <thead className="text-xs text-muted">
                  <tr className="border-b border-border">
                    <th className="px-5 py-2 font-medium">#</th>
                    <th className="px-3 py-2 font-medium">Customer</th>
                    <th className="px-3 py-2 font-medium">Location</th>
                    <th className="px-3 py-2 font-medium">Occupation</th>
                    <th className="px-3 py-2 font-medium">Segment</th>
                    <th className="px-3 py-2 font-medium">Customer ID</th>
                    <th className="px-5 py-2 font-medium">Population</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {members.map((m) => {
                    const segment = selection.criteria.segments.find((s) => s.key === m.segment_key);
                    const population = catalog.populations.find((p) => p.id === m.population_id);
                    return (
                      <tr key={m.customer_id}>
                        <td className="px-5 py-2 tabular-nums text-muted">{m.position + 1}</td>
                        <td className="px-3 py-2">
                          <p className="font-medium">{m.profile?.display_name}</p>
                          <p className="text-xs text-muted">
                            {[m.profile?.age, m.profile?.gender].filter((v) => v != null).join(" · ")}
                          </p>
                        </td>
                        <td className="px-3 py-2 text-xs">
                          {[m.profile?.city, m.profile?.region, m.profile?.country].filter(Boolean).join(", ") || "–"}
                        </td>
                        <td className="px-3 py-2 text-xs">{m.profile?.occupation ?? "–"}</td>
                        <td className="px-3 py-2">
                          <Badge tone={m.intent === "backfill" ? "neutral" : INTENT_COPY[m.intent].tone}>
                            {segment?.label ?? "Backfill"}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-muted" title={m.customer_id}>
                          {m.customer_id.slice(0, 8)}
                        </td>
                        <td className="px-5 py-2 text-xs text-muted" title={m.population_id}>
                          {population?.name ?? m.population_id.slice(0, 8)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {members.length < selection.selected_count && (
              <div className="border-t border-border px-5 py-3">
                <Button variant="secondary" loading={loadingMore} onClick={loadMore}>
                  Show more ({selection.selected_count - members.length} remaining)
                </Button>
              </div>
            )}
          </Card>

          <Card className="px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 text-sm">
                <p className="font-medium">Reproducibility</p>
                <p className="text-xs text-muted">
                  The criteria, seed, and algorithm version are stored with the selection.{" "}
                  {selection.criteria.segments.length} segments:{" "}
                  {selection.criteria.segments
                    .map((s) => `${s.label} (${describeFilter(s.filter, catalog).join("; ")})`)
                    .join(" · ")}
                </p>
                {verification && (
                  <p
                    data-testid="verification-result"
                    className={verification.reproducible ? "text-xs text-emerald-700" : "text-xs text-amber-800"}
                  >
                    {verification.reproducible
                      ? `Reproduced exactly: ${verification.matched}/${verification.storedCount} customers in the same order.`
                      : `Not identical: ${verification.matched}/${verification.storedCount} customers matched${
                          verification.poolChanged ? " (the customer database has changed since selection)" : ""
                        }.`}
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" loading={phase === "verifying"} disabled={phase !== "idle" || dirty} onClick={verify}>
                  Verify reproducibility
                </Button>
                {selection.status === "confirmed" && !dirty ? (
                  <ButtonLink href={`/simulations/${simulationId}/simulation`}>Continue to simulation</ButtonLink>
                ) : (
                  <Button
                    loading={phase === "confirming"}
                    disabled={busy || dirty || selection.selected_count === 0}
                    onClick={confirm}
                  >
                    Confirm population
                  </Button>
                )}
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function PopulationPicker({
  catalog,
  value,
  onChange,
}: {
  catalog: CustomerAttributeCatalog;
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const options = [
    { id: null, name: "All populations", count: catalog.total_customers, note: "A mix across every population" },
    ...catalog.populations.map((p) => ({ id: p.id, name: p.name, count: p.customer_count, note: p.slug })),
  ];
  return (
    <div role="radiogroup" aria-label="Customer population" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {options.map((o) => {
        const selected = value === o.id;
        return (
          <button
            key={o.id ?? "all"}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.id)}
            className={`rounded-2xl border px-4 py-3 text-left transition ${
              selected
                ? "border-accent bg-accent/5 ring-2 ring-accent/20"
                : "border-border bg-white/70 hover:border-zinc-300 hover:bg-white"
            }`}
          >
            <span className="block text-sm font-medium">{o.name}</span>
            <span className="mt-1 block text-2xl font-semibold tabular-nums">{o.count.toLocaleString()}</span>
            <span className="block text-xs text-muted">customers · {o.note}</span>
          </button>
        );
      })}
    </div>
  );
}
