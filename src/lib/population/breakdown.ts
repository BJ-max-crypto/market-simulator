import type { CustomerProfile } from "@/lib/customers/types";
import type { SelectedMember } from "./sampler";

export type BreakdownEntry = { label: string; count: number };

/** Label for customers whose record doesn't include the attribute. */
export const NOT_RECORDED = "Not recorded";

export type PopulationBreakdown = {
  total: number;
  medianAge: number | null;
  medianIncome: number | null;
  intent: BreakdownEntry[];
  segment: BreakdownEntry[];
  population: BreakdownEntry[];
  age: BreakdownEntry[];
  gender: BreakdownEntry[];
  country: BreakdownEntry[];
  region: BreakdownEntry[];
  urbanicity: BreakdownEntry[];
  income: BreakdownEntry[];
  employment: BreakdownEntry[];
  occupation: BreakdownEntry[];
  industry: BreakdownEntry[];
  education: BreakdownEntry[];
  techAdoption: BreakdownEntry[];
  priceSensitivity: BreakdownEntry[];
  hasChildren: BreakdownEntry[];
};

const AGE_BANDS: [string, number, number][] = [
  ["16–24", 16, 24],
  ["25–34", 25, 34],
  ["35–44", 35, 44],
  ["45–54", 45, 54],
  ["55–64", 55, 64],
  ["65+", 65, 200],
];

const INCOME_BANDS: [string, number, number][] = [
  ["Under 25k", 0, 24_999],
  ["25k–50k", 25_000, 49_999],
  ["50k–75k", 50_000, 74_999],
  ["75k–100k", 75_000, 99_999],
  ["100k–150k", 100_000, 149_999],
  ["150k+", 150_000, Number.MAX_SAFE_INTEGER],
];

function tally(values: string[], { top, order }: { top?: number; order?: string[] } = {}): BreakdownEntry[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let entries = [...counts.entries()].map(([label, count]) => ({ label, count }));
  if (order) {
    entries.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
  } else {
    entries.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }
  if (top && entries.length > top) {
    const rest = entries.slice(top).reduce((sum, e) => sum + e.count, 0);
    entries = [...entries.slice(0, top), { label: "Other", count: rest }];
  }
  return entries;
}

function band(value: number | null, bands: [string, number, number][]): string {
  if (value == null) return NOT_RECORDED;
  return bands.find(([, min, max]) => value >= min && value <= max)?.[0] ?? NOT_RECORDED;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export function computeBreakdown(
  members: SelectedMember[],
  profiles: CustomerProfile[],
  labels: { segments: Map<string, string>; populations: Map<string, string> },
): PopulationBreakdown {
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const selected = members.map((m) => byId.get(m.customer_id)).filter((p): p is CustomerProfile => !!p);
  const pick = (fn: (p: CustomerProfile) => string | null) => selected.map((p) => fn(p) ?? NOT_RECORDED);
  const known = (values: (number | null)[]) => values.filter((v): v is number => v != null);

  return {
    total: members.length,
    medianAge: median(known(selected.map((p) => p.age))),
    medianIncome: median(known(selected.map((p) => p.annual_income))),
    intent: tally(members.map((m) => m.intent), { order: ["target", "adjacent", "skeptic", "baseline", "backfill"] }),
    segment: tally(members.map((m) => labels.segments.get(m.segment_key) ?? m.segment_key)),
    population: tally(members.map((m) => labels.populations.get(m.population_id) ?? m.population_id)),
    age: tally(pick((p) => band(p.age, AGE_BANDS)), { order: [...AGE_BANDS.map(([l]) => l), NOT_RECORDED] }),
    gender: tally(pick((p) => p.gender)),
    country: tally(pick((p) => p.country)),
    region: tally(pick((p) => p.region), { top: 8 }),
    urbanicity: tally(pick((p) => p.urbanicity), { order: ["urban", "suburban", "rural", NOT_RECORDED] }),
    income: tally(pick((p) => band(p.annual_income, INCOME_BANDS)), { order: [...INCOME_BANDS.map(([l]) => l), NOT_RECORDED] }),
    employment: tally(pick((p) => p.employment_status)),
    occupation: tally(pick((p) => p.occupation), { top: 8 }),
    industry: tally(pick((p) => p.industry), { top: 8 }),
    education: tally(pick((p) => p.education)),
    techAdoption: tally(pick((p) => p.tech_adoption), {
      order: ["innovator", "early_adopter", "early_majority", "late_majority", "laggard", NOT_RECORDED],
    }),
    priceSensitivity: tally(pick((p) => p.price_sensitivity), { order: ["low", "medium", "high", NOT_RECORDED] }),
    hasChildren: tally(pick((p) => (p.has_children == null ? null : p.has_children ? "Has children" : "No children"))),
  };
}
