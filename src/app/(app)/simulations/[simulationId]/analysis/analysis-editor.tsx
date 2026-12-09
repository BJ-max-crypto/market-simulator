"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import {
  BusinessIdeaAnalysisSchema,
  currentAnalysis,
  type AnalysisRecord,
  type BusinessIdeaAnalysis,
} from "@/lib/analysis/schema";
import { apiFetch, ClientApiError } from "@/lib/client-api";

type Analysis = BusinessIdeaAnalysis;

const FIELD_LABELS: Record<string, string> = {
  productName: "Product name",
  productCategory: "Product category",
  productDescription: "Product description",
  industry: "Industry",
  targetMarket: "Target market",
  customerProblem: "Customer problem",
  proposedSolution: "Proposed solution",
  valueProposition: "Value proposition",
  proposedPricing: "Pricing",
  features: "Features",
  competitors: "Competitors",
};

const nullable = (value: string) => (value.trim() ? value : null);

function UnknownBadge({ value }: { value: unknown }) {
  return value == null || value === "" ? <Badge tone="warning">Unknown</Badge> : null;
}

function ListSection<T>({
  title,
  description,
  items,
  onChange,
  empty,
  make,
  render,
  addLabel,
  max,
}: {
  title: string;
  description?: string;
  items: T[];
  onChange: (items: T[]) => void;
  empty: string;
  make: () => T;
  render: (item: T, update: (patch: Partial<T>) => void, index: number) => ReactNode;
  addLabel: string;
  max: number;
}) {
  return (
    <Card>
      <CardHeader
        title={title}
        description={description}
        action={
          <Button
            type="button"
            variant="secondary"
            className="px-2.5 py-1 text-xs"
            disabled={items.length >= max}
            onClick={() => onChange([...items, make()])}
          >
            {addLabel}
          </Button>
        }
      />
      {items.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item, index) => (
            <li key={index} className="flex gap-3 px-5 py-4">
              <div className="flex-1 space-y-3">
                {render(item, (patch) => onChange(items.map((it, i) => (i === index ? { ...it, ...patch } : it))), index)}
              </div>
              <Button
                type="button"
                variant="danger"
                className="h-8 self-start px-2 text-xs"
                aria-label={`Remove ${title.toLowerCase()} ${index + 1}`}
                onClick={() => onChange(items.filter((_, i) => i !== index))}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function AnalysisEditor({ record }: { record: AnalysisRecord }) {
  const router = useRouter();
  const initial = useMemo(() => currentAnalysis(record), [record]);
  const [draft, setDraft] = useState<Analysis>(initial);
  const [saved, setSaved] = useState<Analysis>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<{ tone: "success" | "danger"; message: string } | null>(null);
  const [busy, setBusy] = useState<"save" | "confirm" | null>(null);
  const [confirmed, setConfirmed] = useState(record.status === "confirmed");

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = <K extends keyof Analysis>(key: K, value: Analysis[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const err = (path: string) => errors[path] ?? null;

  async function persist(confirm: boolean) {
    setStatus(null);
    const parsed = BusinessIdeaAnalysisSchema.safeParse(draft);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[issue.path.join(".")] ??= issue.message;
      setErrors(next);
      setStatus({ tone: "danger", message: "Fix the highlighted fields before saving." });
      return;
    }
    setErrors({});
    setBusy(confirm ? "confirm" : "save");
    try {
      await apiFetch(`/api/analyses/${record.id}`, { method: "PATCH", json: { analysis: parsed.data, confirm } });
      setSaved(parsed.data);
      setDraft(parsed.data);
      if (confirm) {
        setConfirmed(true);
        router.push(`/simulations/${record.simulation_id}/population`);
        return;
      }
      setStatus({ tone: "success", message: "Changes saved." });
      router.refresh();
    } catch (e) {
      setStatus({ tone: "danger", message: e instanceof ClientApiError ? e.message : "Could not save your changes." });
    } finally {
      setBusy(null);
    }
  }

  const missing = draft.missingInformation;
  const input = record.input;

  return (
    <div className="space-y-5">
      {missing.length > 0 && (
        <Alert tone="warning" title="Some information wasn't provided">
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {missing.map((m) => (
              <li key={m.field}>
                <span className="font-medium">{FIELD_LABELS[m.field] ?? m.field}:</span> {m.note}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      <section aria-label="Extracted summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="analysis-summary">
        {(
          [
            ["Product category", draft.productCategory],
            ["Industry", draft.industry],
            ["Target market", draft.targetMarket.summary],
            ["Price", draft.proposedPricing.stated ? draft.proposedPricing.summary : null],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="glass rounded-2xl px-4 py-3">
            <p className="text-xs font-medium text-muted">{label}</p>
            <p className="mt-1 line-clamp-2 text-sm font-medium">{value ?? <span className="text-amber-700">Unknown</span>}</p>
          </div>
        ))}
      </section>

      <details className="glass rounded-2xl px-5 py-3 text-sm">
        <summary className="cursor-pointer font-medium">What you submitted</summary>
        <dl className="mt-3 grid gap-3 text-muted sm:grid-cols-[10rem_1fr]">
          {(
            [
              ["Product name", input.productName],
              ["Business idea", input.description],
              ["Problem", input.problem],
              ["Target customer", input.targetCustomer],
              ["Proposed pricing", input.proposedPricing],
              ["Additional context", input.additionalContext],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="font-medium text-foreground">{label}</dt>
              <dd className="whitespace-pre-wrap">{value ?? <span className="italic">Not provided</span>}</dd>
            </div>
          ))}
        </dl>
      </details>

      <Card>
        <CardHeader title="Product" />
        <div className="grid gap-5 p-5 sm:grid-cols-3">
          <Field label={<>Product name <UnknownBadge value={draft.productName} /></>} htmlFor="productName" error={err("productName")}>
            <Input id="productName" value={draft.productName ?? ""} placeholder="Unknown" onChange={(e) => set("productName", nullable(e.target.value))} />
          </Field>
          <Field label={<>Product category <UnknownBadge value={draft.productCategory} /></>} htmlFor="productCategory" error={err("productCategory")}>
            <Input id="productCategory" value={draft.productCategory ?? ""} placeholder="Unknown" onChange={(e) => set("productCategory", nullable(e.target.value))} />
          </Field>
          <Field label={<>Industry <UnknownBadge value={draft.industry} /></>} htmlFor="industry" error={err("industry")}>
            <Input id="industry" value={draft.industry ?? ""} placeholder="Unknown" onChange={(e) => set("industry", nullable(e.target.value))} />
          </Field>
          <Field label="Product description" htmlFor="productDescription" error={err("productDescription")} className="sm:col-span-3">
            <Textarea id="productDescription" rows={3} invalid={!!err("productDescription")} value={draft.productDescription} onChange={(e) => set("productDescription", e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Target market"
          description={
            draft.targetMarket.basis === "stated"
              ? "Based on the customer you described."
              : draft.targetMarket.basis === "inferred"
                ? "Inferred from your idea. Treat as an assumption until validated."
                : "No basis for a target market yet."
          }
          action={<Badge tone={draft.targetMarket.basis === "stated" ? "success" : "warning"}>{draft.targetMarket.basis}</Badge>}
        />
        <div className="space-y-5 p-5">
          <div className="grid gap-5 sm:grid-cols-[1fr_12rem]">
            <Field label={<>Summary <UnknownBadge value={draft.targetMarket.summary} /></>} htmlFor="targetSummary" error={err("targetMarket.summary")}>
              <Textarea
                id="targetSummary"
                rows={2}
                placeholder="Unknown"
                value={draft.targetMarket.summary ?? ""}
                onChange={(e) => set("targetMarket", { ...draft.targetMarket, summary: nullable(e.target.value) })}
              />
            </Field>
            <Field label="Basis" htmlFor="targetBasis">
              <Select
                id="targetBasis"
                value={draft.targetMarket.basis}
                onChange={(e) => set("targetMarket", { ...draft.targetMarket, basis: e.target.value as Analysis["targetMarket"]["basis"] })}
              >
                <option value="stated">Stated by me</option>
                <option value="inferred">Inferred</option>
                <option value="unknown">Unknown</option>
              </Select>
            </Field>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Segments</p>
              <Button
                type="button"
                variant="secondary"
                className="px-2.5 py-1 text-xs"
                disabled={draft.targetMarket.segments.length >= 6}
                onClick={() =>
                  set("targetMarket", {
                    ...draft.targetMarket,
                    segments: [...draft.targetMarket.segments, { name: "", description: "", basis: "stated" }],
                  })
                }
              >
                Add segment
              </Button>
            </div>
            {draft.targetMarket.segments.length === 0 && <p className="text-sm text-muted">No segments.</p>}
            {draft.targetMarket.segments.map((segment, i) => {
              const update = (patch: Partial<typeof segment>) =>
                set("targetMarket", {
                  ...draft.targetMarket,
                  segments: draft.targetMarket.segments.map((s, j) => (j === i ? { ...s, ...patch } : s)),
                });
              return (
                <div key={i} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-[1fr_2fr_auto_auto]">
                  <Input aria-label={`Segment ${i + 1} name`} placeholder="Name" invalid={!!err(`targetMarket.segments.${i}.name`)} value={segment.name} onChange={(e) => update({ name: e.target.value })} />
                  <Input aria-label={`Segment ${i + 1} description`} placeholder="Description" invalid={!!err(`targetMarket.segments.${i}.description`)} value={segment.description} onChange={(e) => update({ description: e.target.value })} />
                  <Select aria-label={`Segment ${i + 1} basis`} value={segment.basis} onChange={(e) => update({ basis: e.target.value as "stated" | "inferred" })}>
                    <option value="stated">Stated</option>
                    <option value="inferred">Inferred</option>
                  </Select>
                  <Button
                    type="button"
                    variant="danger"
                    className="px-2 text-xs"
                    onClick={() => set("targetMarket", { ...draft.targetMarket, segments: draft.targetMarket.segments.filter((_, j) => j !== i) })}
                  >
                    Remove
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Problem and solution" />
        <div className="grid gap-5 p-5">
          {(
            [
              ["customerProblem", "Customer problem"],
              ["proposedSolution", "Proposed solution"],
              ["valueProposition", "Value proposition"],
            ] as const
          ).map(([key, label]) => (
            <Field key={key} label={<>{label} <UnknownBadge value={draft[key]} /></>} htmlFor={key} error={err(key)}>
              <Textarea id={key} rows={2} placeholder="Unknown" value={draft[key] ?? ""} onChange={(e) => set(key, nullable(e.target.value))} />
            </Field>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Pricing"
          description={draft.proposedPricing.stated ? "As you stated it." : "Not provided. No price has been assumed."}
          action={<Badge tone={draft.proposedPricing.stated ? "success" : "warning"}>{draft.proposedPricing.stated ? "Stated" : "Unknown"}</Badge>}
        />
        <div className="grid gap-5 p-5 sm:grid-cols-4">
          <Field label="Summary" htmlFor="pricingSummary" className="sm:col-span-4" error={err("proposedPricing.summary")}>
            <Input
              id="pricingSummary"
              placeholder="Unknown"
              value={draft.proposedPricing.summary ?? ""}
              onChange={(e) => {
                const summary = nullable(e.target.value);
                set("proposedPricing", { ...draft.proposedPricing, summary, stated: summary != null || draft.proposedPricing.amount != null });
              }}
            />
          </Field>
          <Field label="Amount" htmlFor="pricingAmount" error={err("proposedPricing.amount")}>
            <Input
              id="pricingAmount"
              type="number"
              min={0}
              step="0.01"
              placeholder="Unknown"
              value={draft.proposedPricing.amount ?? ""}
              onChange={(e) => {
                const amount = e.target.value === "" ? null : Number(e.target.value);
                set("proposedPricing", { ...draft.proposedPricing, amount, stated: amount != null || draft.proposedPricing.summary != null });
              }}
            />
          </Field>
          <Field label="Currency" htmlFor="pricingCurrency" error={err("proposedPricing.currency")}>
            <Input
              id="pricingCurrency"
              placeholder="USD"
              maxLength={3}
              value={draft.proposedPricing.currency ?? ""}
              onChange={(e) => set("proposedPricing", { ...draft.proposedPricing, currency: nullable(e.target.value.toUpperCase()) })}
            />
          </Field>
          <Field label="Model" htmlFor="pricingModel">
            <Select
              id="pricingModel"
              value={draft.proposedPricing.billingModel ?? ""}
              onChange={(e) => set("proposedPricing", { ...draft.proposedPricing, billingModel: (e.target.value || null) as Analysis["proposedPricing"]["billingModel"] })}
            >
              <option value="">Unknown</option>
              <option value="one_time">One-time</option>
              <option value="subscription">Subscription</option>
              <option value="usage_based">Usage-based</option>
              <option value="freemium">Freemium</option>
              <option value="tiered">Tiered</option>
              <option value="other">Other</option>
            </Select>
          </Field>
          <Field label="Period" htmlFor="pricingPeriod">
            <Select
              id="pricingPeriod"
              value={draft.proposedPricing.billingPeriod ?? ""}
              onChange={(e) => set("proposedPricing", { ...draft.proposedPricing, billingPeriod: (e.target.value || null) as Analysis["proposedPricing"]["billingPeriod"] })}
            >
              <option value="">Unknown</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="annual">Annual</option>
              <option value="per_use">Per use</option>
              <option value="other">Other</option>
            </Select>
          </Field>
        </div>
        <div className="border-t border-border px-5 py-4">
          <p className="text-xs font-medium text-muted">Pricing assumptions</p>
          {draft.assumptions.some((a) => a.category === "pricing") ? (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-sm" data-testid="pricing-assumptions">
              {draft.assumptions
                .filter((a) => a.category === "pricing")
                .map((a, i) => (
                  <li key={i}>
                    {a.statement} <span className="text-xs text-muted">({a.risk} risk)</span>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-muted">None identified. Add one under Assumptions with the Pricing category.</p>
          )}
        </div>
      </Card>

      <ListSection
        title="Key features"
        items={draft.features}
        onChange={(v) => set("features", v)}
        empty="No features listed."
        addLabel="Add feature"
        max={12}
        make={() => ({ name: "", description: null })}
        render={(item, update, i) => (
          <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
            <Input aria-label={`Feature ${i + 1} name`} placeholder="Feature" invalid={!!err(`features.${i}.name`)} value={item.name} onChange={(e) => update({ name: e.target.value })} />
            <Input aria-label={`Feature ${i + 1} description`} placeholder="Description (optional)" value={item.description ?? ""} onChange={(e) => update({ description: nullable(e.target.value) })} />
          </div>
        )}
      />

      <ListSection
        title="Competitors and alternatives"
        description="Only listed when reasonably identifiable."
        items={draft.competitors}
        onChange={(v) => set("competitors", v)}
        empty="None identified. Add any you know of."
        addLabel="Add competitor"
        max={8}
        make={() => ({ name: "", type: "direct" as const, rationale: "" })}
        render={(item, update, i) => (
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem_2fr]">
            <Input aria-label={`Competitor ${i + 1} name`} placeholder="Name" invalid={!!err(`competitors.${i}.name`)} value={item.name} onChange={(e) => update({ name: e.target.value })} />
            <Select aria-label={`Competitor ${i + 1} type`} value={item.type} onChange={(e) => update({ type: e.target.value as typeof item.type })}>
              <option value="direct">Direct</option>
              <option value="indirect">Indirect</option>
              <option value="alternative">Alternative</option>
            </Select>
            <Input aria-label={`Competitor ${i + 1} rationale`} placeholder="Why it competes" invalid={!!err(`competitors.${i}.rationale`)} value={item.rationale} onChange={(e) => update({ rationale: e.target.value })} />
          </div>
        )}
      />

      <ListSection
        title="Questions customers should evaluate"
        description="Every simulated customer answers these."
        items={draft.researchQuestions}
        onChange={(v) => set("researchQuestions", v)}
        empty="No research questions."
        addLabel="Add question"
        max={12}
        make={() => ({ question: "", category: "demand" as const })}
        render={(item, update, i) => (
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
            <Input aria-label={`Research question ${i + 1}`} placeholder="Question" invalid={!!err(`researchQuestions.${i}.question`)} value={item.question} onChange={(e) => update({ question: e.target.value })} />
            <Select aria-label={`Research question ${i + 1} category`} value={item.category} onChange={(e) => update({ category: e.target.value as typeof item.category })}>
              {["demand", "problem", "pricing", "features", "positioning", "channels", "other"].map((c) => (
                <option key={c} value={c}>
                  {c[0].toUpperCase() + c.slice(1)}
                </option>
              ))}
            </Select>
          </div>
        )}
      />

      <ListSection
        title="Assumptions to validate"
        items={draft.assumptions}
        onChange={(v) => set("assumptions", v)}
        empty="No assumptions listed."
        addLabel="Add assumption"
        max={15}
        make={() => ({ statement: "", category: "customer" as const, risk: "medium" as const })}
        render={(item, update, i) => (
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem_7rem]">
            <Input aria-label={`Assumption ${i + 1}`} placeholder="Assumption" invalid={!!err(`assumptions.${i}.statement`)} value={item.statement} onChange={(e) => update({ statement: e.target.value })} />
            <Select aria-label={`Assumption ${i + 1} category`} value={item.category} onChange={(e) => update({ category: e.target.value as typeof item.category })}>
              {["customer", "problem", "solution", "pricing", "market", "competition", "other"].map((c) => (
                <option key={c} value={c}>
                  {c[0].toUpperCase() + c.slice(1)}
                </option>
              ))}
            </Select>
            <Select aria-label={`Assumption ${i + 1} risk`} value={item.risk} onChange={(e) => update({ risk: e.target.value as typeof item.risk })}>
              <option value="low">Low risk</option>
              <option value="medium">Medium risk</option>
              <option value="high">High risk</option>
            </Select>
          </div>
        )}
      />

      <ListSection
        title="Potential weaknesses"
        description="Risks in the idea itself, before any customer feedback."
        items={draft.weaknesses}
        onChange={(v) => set("weaknesses", v)}
        empty="No weaknesses identified."
        addLabel="Add weakness"
        max={10}
        make={() => ({ statement: "", area: "other" as const, severity: "medium" as const })}
        render={(item, update, i) => (
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem_8rem]">
            <Input aria-label={`Weakness ${i + 1}`} placeholder="Weakness" invalid={!!err(`weaknesses.${i}.statement`)} value={item.statement} onChange={(e) => update({ statement: e.target.value })} />
            <Select aria-label={`Weakness ${i + 1} area`} value={item.area} onChange={(e) => update({ area: e.target.value as typeof item.area })}>
              {["demand", "problem", "solution", "pricing", "competition", "execution", "other"].map((c) => (
                <option key={c} value={c}>
                  {c[0].toUpperCase() + c.slice(1)}
                </option>
              ))}
            </Select>
            <Select aria-label={`Weakness ${i + 1} severity`} value={item.severity} onChange={(e) => update({ severity: e.target.value as typeof item.severity })}>
              <option value="low">Low severity</option>
              <option value="medium">Medium severity</option>
              <option value="high">High severity</option>
            </Select>
          </div>
        )}
      />

      <div className="glass sticky bottom-3 z-10 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-h-5 text-sm">
            {status ? (
              <span className={status.tone === "success" ? "text-emerald-700" : "text-red-600"} role={status.tone === "danger" ? "alert" : "status"}>
                {status.message}
              </span>
            ) : dirty ? (
              <span className="text-muted">Unsaved changes</span>
            ) : confirmed ? (
              <span className="text-muted">Confirmed</span>
            ) : null}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" loading={busy === "save"} disabled={!dirty || busy !== null} onClick={() => persist(false)}>
              Save changes
            </Button>
            <Button type="button" loading={busy === "confirm"} disabled={busy !== null} onClick={() => persist(true)}>
              Confirm and select customers
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
