import type { CustomerAttributeCatalog, CustomerFilter } from "@/lib/customers/types";
import { MIN_NON_TARGET_SHARE, type Segment, type SelectionCriteria } from "./schema";

/** Rounds shares so they sum to exactly 1 (to 3 decimals). */
export function normalizeShares(segments: Segment[]): Segment[] {
  const total = segments.reduce((sum, s) => sum + s.share, 0);
  if (total <= 0) return segments.map((s) => ({ ...s, share: Number((1 / segments.length).toFixed(3)) }));
  const normalized = segments.map((s) => ({ ...s, share: Math.round((s.share / total) * 1000) / 1000 }));
  const drift = 1 - normalized.reduce((sum, s) => sum + s.share, 0);
  if (Math.abs(drift) > 1e-9) {
    const largest = normalized.reduce((max, s, i, arr) => (s.share > arr[max].share ? i : max), 0);
    normalized[largest].share = Math.round((normalized[largest].share + drift) * 1000) / 1000;
  }
  return normalized;
}

export function nonTargetShare(criteria: SelectionCriteria): number {
  const total = criteria.segments.reduce((sum, s) => sum + s.share, 0);
  if (total <= 0) return 0;
  return criteria.segments.filter((s) => s.intent !== "target").reduce((sum, s) => sum + s.share, 0) / total;
}

export function hasRequiredMix(criteria: SelectionCriteria): boolean {
  return nonTargetShare(criteria) >= MIN_NON_TARGET_SHARE - 1e-9;
}

function canonicalize(
  values: readonly string[] | null | undefined,
  allowed: readonly string[],
  field: string,
  segmentLabel: string,
  warnings: string[],
): string[] | null {
  if (!values || !values.length) return null;
  const lookup = new Map(allowed.map((v) => [v.toLowerCase(), v]));
  const kept: string[] = [];
  for (const value of values) {
    const match = lookup.get(value.trim().toLowerCase());
    if (match) {
      if (!kept.includes(match)) kept.push(match);
    } else {
      warnings.push(`Ignored ${field} "${value}" in "${segmentLabel}": no customers have that value.`);
    }
  }
  return kept.length ? kept : null;
}

/**
 * Restricts a filter to attribute values that exist in the customer database
 * and fixes inverted ranges. Unknown values are dropped with a warning rather
 * than silently matching nobody.
 */
export function sanitizeFilter(
  filter: CustomerFilter,
  catalog: CustomerAttributeCatalog,
  segmentLabel: string,
  warnings: string[],
): CustomerFilter {
  const c = (values: readonly string[] | null | undefined, allowed: readonly string[], field: string) =>
    canonicalize(values, allowed, field, segmentLabel, warnings);
  const populationIds = catalog.populations.map((p) => p.id);
  let ageMin = filter.ageMin ?? null;
  let ageMax = filter.ageMax ?? null;
  if (ageMin != null && ageMax != null && ageMin > ageMax) [ageMin, ageMax] = [ageMax, ageMin];
  let incomeMin = filter.incomeMin ?? null;
  let incomeMax = filter.incomeMax ?? null;
  if (incomeMin != null && incomeMax != null && incomeMin > incomeMax) [incomeMin, incomeMax] = [incomeMax, incomeMin];

  const sanitized: CustomerFilter = {
    populationIds: filter.populationIds?.filter((id) => populationIds.includes(id)) || null,
    ageMin,
    ageMax,
    genders: c(filter.genders, catalog.genders, "gender"),
    countries: c(filter.countries, catalog.countries, "country"),
    regions: c(filter.regions, catalog.regions, "region"),
    urbanicity: c(filter.urbanicity, catalog.urbanicity, "area") as CustomerFilter["urbanicity"],
    occupations: c(filter.occupations, catalog.occupations, "occupation"),
    industries: c(filter.industries, catalog.industries, "industry"),
    employmentStatuses: c(filter.employmentStatuses, catalog.employment_statuses, "employment status"),
    educationLevels: c(filter.educationLevels, catalog.education_levels, "education level"),
    incomeMin,
    incomeMax,
    hasChildren: catalog.has_children ? (filter.hasChildren ?? null) : null,
    interestsAny: c(filter.interestsAny, catalog.interests, "interest"),
    techAdoption: c(filter.techAdoption, catalog.tech_adoption, "tech adoption") as CustomerFilter["techAdoption"],
    priceSensitivity: c(filter.priceSensitivity, catalog.price_sensitivity, "price sensitivity") as CustomerFilter["priceSensitivity"],
  };
  if (filter.hasChildren != null && !catalog.has_children) {
    warnings.push(`Ignored the children filter in "${segmentLabel}": the customer database doesn't record children.`);
  }
  if (sanitized.populationIds && !sanitized.populationIds.length) sanitized.populationIds = null;
  return Object.fromEntries(Object.entries(sanitized).filter(([, v]) => v != null)) as CustomerFilter;
}

export const BASELINE_SEGMENT: Segment = {
  key: "general-population",
  label: "General population",
  intent: "baseline",
  rationale: "A random cross-section of all customers, for comparison with the targeted segments.",
  share: 0.2,
  filter: {},
};

/**
 * Cleans AI-proposed criteria: valid catalog values only, unique keys, shares
 * summing to 1, and at least MIN_NON_TARGET_SHARE of non-target customers
 * (adding a general-population baseline when the plan lacks one).
 */
export function finalizePlannedCriteria(
  criteria: SelectionCriteria,
  catalog: CustomerAttributeCatalog,
): { criteria: SelectionCriteria; warnings: string[] } {
  const warnings: string[] = [];
  const seen = new Set<string>();
  let segments = criteria.segments
    .filter((s) => s.share > 0)
    .map((segment) => {
      let key = segment.key;
      for (let n = 2; seen.has(key); n++) key = `${segment.key.slice(0, 36)}-${n}`;
      seen.add(key);
      return { ...segment, key, filter: sanitizeFilter(segment.filter, catalog, segment.label, warnings) };
    });

  if (!segments.length) segments = [{ ...BASELINE_SEGMENT, share: 1 }];
  segments = normalizeShares(segments);

  if (!hasRequiredMix({ segments })) {
    const scale = 1 - BASELINE_SEGMENT.share;
    segments = segments.map((s) => ({ ...s, share: s.share * scale }));
    const key = seen.has(BASELINE_SEGMENT.key) ? `${BASELINE_SEGMENT.key}-2` : BASELINE_SEGMENT.key;
    segments.push({ ...BASELINE_SEGMENT, key });
    segments = normalizeShares(segments);
    warnings.push("Added a general-population segment so the panel isn't limited to likely buyers.");
  }

  return { criteria: { segments, notes: criteria.notes ?? null }, warnings };
}
