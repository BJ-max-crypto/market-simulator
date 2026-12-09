"use client";

import { useState } from "react";
import { Badge, Button, Field, Input, Select, Textarea, cx } from "@/components/ui";
import type { CustomerAttributeCatalog, CustomerFilter } from "@/lib/customers/types";
import { SEGMENT_INTENTS, type Segment } from "@/lib/population/schema";

export const INTENT_COPY: Record<Segment["intent"], { label: string; tone: "accent" | "neutral" | "warning" | "success" }> = {
  target: { label: "Likely customers", tone: "success" },
  adjacent: { label: "Adjacent", tone: "accent" },
  skeptic: { label: "Skeptics", tone: "warning" },
  baseline: { label: "General population", tone: "neutral" },
};

type ListKey =
  | "genders"
  | "countries"
  | "regions"
  | "urbanicity"
  | "occupations"
  | "industries"
  | "employmentStatuses"
  | "educationLevels"
  | "interestsAny"
  | "techAdoption"
  | "priceSensitivity";

const LIST_FIELDS: { key: ListKey; label: string; options: (c: CustomerAttributeCatalog) => string[] }[] = [
  { key: "countries", label: "Countries", options: (c) => c.countries },
  { key: "regions", label: "Regions", options: (c) => c.regions },
  { key: "urbanicity", label: "Area", options: (c) => c.urbanicity },
  { key: "genders", label: "Genders", options: (c) => c.genders },
  { key: "occupations", label: "Occupations", options: (c) => c.occupations },
  { key: "industries", label: "Industries", options: (c) => c.industries },
  { key: "employmentStatuses", label: "Employment", options: (c) => c.employment_statuses },
  { key: "educationLevels", label: "Education", options: (c) => c.education_levels },
  { key: "interestsAny", label: "Interests (any of)", options: (c) => c.interests },
  { key: "techAdoption", label: "Tech adoption", options: (c) => c.tech_adoption },
  { key: "priceSensitivity", label: "Price sensitivity", options: (c) => c.price_sensitivity },
];

const humanize = (value: string) => value.replace(/_/g, " ");

export function describeFilter(filter: CustomerFilter, catalog: CustomerAttributeCatalog): string[] {
  const parts: string[] = [];
  if (filter.ageMin != null || filter.ageMax != null) {
    parts.push(
      filter.ageMin != null && filter.ageMax != null
        ? `Age ${filter.ageMin}–${filter.ageMax}`
        : filter.ageMin != null
          ? `Age ${filter.ageMin}+`
          : `Age ≤ ${filter.ageMax}`,
    );
  }
  if (filter.incomeMin != null || filter.incomeMax != null) {
    const fmt = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
    parts.push(
      filter.incomeMin != null && filter.incomeMax != null
        ? `Income ${fmt(filter.incomeMin)}–${fmt(filter.incomeMax)}`
        : filter.incomeMin != null
          ? `Income ≥ ${fmt(filter.incomeMin)}`
          : `Income ≤ ${fmt(filter.incomeMax!)}`,
    );
  }
  if (filter.hasChildren != null) parts.push(filter.hasChildren ? "Has children" : "No children");
  if (filter.populationIds?.length) {
    parts.push(
      filter.populationIds.map((id) => catalog.populations.find((p) => p.id === id)?.name ?? id).join(" or "),
    );
  }
  for (const { key, label } of LIST_FIELDS) {
    const values = filter[key] as string[] | null | undefined;
    if (values?.length) {
      const shown = values.slice(0, 3).map(humanize).join(", ");
      parts.push(`${label}: ${shown}${values.length > 3 ? ` +${values.length - 3}` : ""}`);
    }
  }
  return parts.length ? parts : ["Anyone"];
}

function TokenPicker({
  id,
  label,
  options,
  values,
  onChange,
}: {
  id: string;
  label: string;
  options: string[];
  values: string[];
  onChange: (values: string[]) => void;
}) {
  const remaining = options.filter((o) => !values.includes(o));
  return (
    <Field label={label} htmlFor={id}>
      <div className="space-y-2">
        {values.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {values.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => onChange(values.filter((x) => x !== v))}
                className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 hover:bg-zinc-200"
                aria-label={`Remove ${v}`}
              >
                {humanize(v)} <span aria-hidden>×</span>
              </button>
            ))}
          </div>
        )}
        <Select
          id={id}
          value=""
          disabled={!remaining.length}
          onChange={(e) => e.target.value && onChange([...values, e.target.value])}
        >
          <option value="">{values.length ? "Add another…" : "Any"}</option>
          {remaining.map((o) => (
            <option key={o} value={o}>
              {humanize(o)}
            </option>
          ))}
        </Select>
      </div>
    </Field>
  );
}

function NumberInput({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  placeholder: string;
}) {
  return (
    <Input
      id={id}
      type="number"
      min={0}
      placeholder={placeholder}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value))))}
    />
  );
}

export function SegmentCard({
  segment,
  index,
  catalog,
  matchCount,
  sharePercent,
  onChange,
  onRemove,
  canRemove,
  report,
}: {
  segment: Segment;
  index: number;
  catalog: CustomerAttributeCatalog;
  matchCount: number | null;
  sharePercent: number;
  onChange: (segment: Segment) => void;
  onRemove: () => void;
  canRemove: boolean;
  report?: { requested: number; selected: number; available: number };
}) {
  const [open, setOpen] = useState(false);
  const f = segment.filter;
  const setFilter = (patch: Partial<CustomerFilter>) => onChange({ ...segment, filter: { ...f, ...patch } });
  const prefix = `segment-${index}`;

  return (
    <li className="space-y-3 px-5 py-4" data-testid={`segment-${segment.key}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">{segment.label}</p>
            <Badge tone={INTENT_COPY[segment.intent].tone}>{INTENT_COPY[segment.intent].label}</Badge>
          </div>
          <p className="text-xs text-muted">{segment.rationale}</p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {describeFilter(f, catalog).map((part) => (
              <span key={part} className="rounded-md border border-border px-1.5 py-0.5 text-[11px] text-zinc-600">
                {part}
              </span>
            ))}
          </div>
        </div>
        <div className="w-48 shrink-0 space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor={`${prefix}-share`} className="font-medium">
              Share
            </label>
            <span className="tabular-nums text-muted">{sharePercent}%</span>
          </div>
          <input
            id={`${prefix}-share`}
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(segment.share * 100)}
            onChange={(e) => onChange({ ...segment, share: Number(e.target.value) / 100 })}
            className="w-full accent-zinc-900"
          />
          <p className={cx("text-[11px]", matchCount === 0 ? "text-red-600" : "text-muted")}>
            {matchCount == null ? "Counting matches…" : `${matchCount.toLocaleString()} matching customers`}
            {report && ` · ${report.selected}/${report.requested} selected`}
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" className="px-2 py-1 text-xs" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Hide criteria" : "Edit criteria"}
        </Button>
        {canRemove && (
          <Button type="button" variant="danger" className="px-2 py-1 text-xs" onClick={onRemove}>
            Remove segment
          </Button>
        )}
      </div>
      {open && (
        <div className="space-y-4 rounded-lg border border-border bg-zinc-50/60 p-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Label" htmlFor={`${prefix}-label`}>
              <Input id={`${prefix}-label`} value={segment.label} maxLength={80} onChange={(e) => onChange({ ...segment, label: e.target.value })} />
            </Field>
            <Field label="Type" htmlFor={`${prefix}-intent`}>
              <Select id={`${prefix}-intent`} value={segment.intent} onChange={(e) => onChange({ ...segment, intent: e.target.value as Segment["intent"] })}>
                {SEGMENT_INTENTS.map((i) => (
                  <option key={i} value={i}>
                    {INTENT_COPY[i].label}
                  </option>
                ))}
              </Select>
            </Field>
            {catalog.has_children && (
              <Field label="Children" htmlFor={`${prefix}-children`}>
                <Select
                  id={`${prefix}-children`}
                  value={f.hasChildren == null ? "" : String(f.hasChildren)}
                  onChange={(e) => setFilter({ hasChildren: e.target.value === "" ? null : e.target.value === "true" })}
                >
                  <option value="">Any</option>
                  <option value="true">Has children</option>
                  <option value="false">No children</option>
                </Select>
              </Field>
            )}
          </div>
          <Field label="Rationale" htmlFor={`${prefix}-rationale`}>
            <Textarea id={`${prefix}-rationale`} rows={2} maxLength={400} value={segment.rationale} onChange={(e) => onChange({ ...segment, rationale: e.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Min age" htmlFor={`${prefix}-age-min`}>
              <NumberInput id={`${prefix}-age-min`} placeholder={catalog.age.min != null ? String(catalog.age.min) : "Any"} value={f.ageMin} onChange={(v) => setFilter({ ageMin: v })} />
            </Field>
            <Field label="Max age" htmlFor={`${prefix}-age-max`}>
              <NumberInput id={`${prefix}-age-max`} placeholder={catalog.age.max != null ? String(catalog.age.max) : "Any"} value={f.ageMax} onChange={(v) => setFilter({ ageMax: v })} />
            </Field>
            <Field label="Min income" htmlFor={`${prefix}-income-min`}>
              <NumberInput id={`${prefix}-income-min`} placeholder="Any" value={f.incomeMin} onChange={(v) => setFilter({ incomeMin: v })} />
            </Field>
            <Field label="Max income" htmlFor={`${prefix}-income-max`}>
              <NumberInput id={`${prefix}-income-max`} placeholder="Any" value={f.incomeMax} onChange={(v) => setFilter({ incomeMax: v })} />
            </Field>
          </div>
          <TokenPicker
            id={`${prefix}-populations`}
            label="Source populations"
            options={catalog.populations.map((p) => p.name)}
            values={(f.populationIds ?? []).map((id) => catalog.populations.find((p) => p.id === id)?.name ?? id)}
            onChange={(names) =>
              setFilter({
                populationIds: names
                  .map((n) => catalog.populations.find((p) => p.name === n)?.id)
                  .filter((id): id is string => !!id),
              })
            }
          />
          <div className="grid gap-4 sm:grid-cols-2">
            {LIST_FIELDS.filter(({ options }) => options(catalog).length > 0).map(({ key, label, options }) => (
              <TokenPicker
                key={key}
                id={`${prefix}-${key}`}
                label={label}
                options={options(catalog)}
                values={(f[key] as string[] | null | undefined) ?? []}
                onChange={(values) => setFilter({ [key]: values.length ? values : null } as Partial<CustomerFilter>)}
              />
            ))}
          </div>
        </div>
      )}
    </li>
  );
}
