import { PRICE_REACTIONS, SENTIMENTS, VALUE_RATINGS } from "@/lib/simulation/schema";

/** One stored simulation response, reduced to the fields the report uses. */
export type ReportRow = {
  id: string;
  segment_key: string;
  intent: string;
  product_interest: number;
  purchase_likelihood: number;
  value_rating: string;
  price_reaction: { reaction: string; willingness_to_pay: string | null; explanation: string };
  primary_motivation: string;
  main_objections: string[];
  feature_preferences: { feature: string; preference: string; comment: string | null }[];
  sentiment: string;
  quote: string;
  age: number | null;
  price_sensitivity: string | null;
};

export type ScoreStats = {
  mean: number;
  median: number;
  stdDev: number;
  min: number;
  max: number;
  distribution: { range: string; count: number; share: number }[];
};

export type CategoryCount = { key: string; label: string; count: number; share: number };

export type SegmentStats = {
  key: string;
  label: string;
  intent: string;
  count: number;
  share: number;
  avgInterest: number;
  avgLikelihood: number;
  likelyBuyerShare: number;
  positiveShare: number;
};

export type FeatureStats = {
  feature: string;
  mentions: number;
  mustHave: number;
  niceToHave: number;
  indifferent: number;
  notWanted: number;
  mustHaveShare: number;
  wantedShare: number;
};

export type GroupStats = { key: string; label: string; count: number; avgInterest: number; avgLikelihood: number };

export type ReportStatistics = {
  responseCount: number;
  thresholds: { interested: number; likelyBuyer: number };
  interest: ScoreStats;
  likelihood: ScoreStats;
  interestedCount: number;
  interestedShare: number;
  likelyBuyerCount: number;
  likelyBuyerShare: number;
  sentiment: CategoryCount[];
  positiveShare: number;
  negativeShare: number;
  valueRating: CategoryCount[];
  priceReaction: CategoryCount[];
  willingnessToPay: { statedCount: number; examples: string[] };
  segments: SegmentStats[];
  features: FeatureStats[];
  byPriceSensitivity: GroupStats[];
  byAgeBand: GroupStats[];
};

export const INTERESTED_THRESHOLD = 60;
export const LIKELY_BUYER_THRESHOLD = 60;

const BANDS = [
  [0, 19],
  [20, 39],
  [40, 59],
  [60, 79],
  [80, 100],
] as const;

const AGE_BANDS = [
  [16, 24],
  [25, 34],
  [35, 44],
  [45, 54],
  [55, 64],
  [65, 100],
] as const;

const humanize = (key: string) => key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const round = (value: number, digits = 1) => {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
};
const share = (count: number, total: number) => (total > 0 ? round(count / total, 3) : 0);
const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);

export function scoreStats(values: number[]): ScoreStats {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const m = mean(sorted);
  const median = n === 0 ? 0 : n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const variance = n > 1 ? sorted.reduce((sum, v) => sum + (v - m) ** 2, 0) / (n - 1) : 0;
  return {
    mean: round(m),
    median: round(median),
    stdDev: round(Math.sqrt(variance)),
    min: n ? sorted[0] : 0,
    max: n ? sorted[n - 1] : 0,
    distribution: BANDS.map(([lo, hi]) => {
      const count = sorted.filter((v) => v >= lo && v <= hi).length;
      return { range: `${lo}–${hi}`, count, share: share(count, n) };
    }),
  };
}

function categoryCounts(values: string[], order: readonly string[]): CategoryCount[] {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return order
    .filter((key) => counts.has(key))
    .map((key) => ({ key, label: humanize(key), count: counts.get(key)!, share: share(counts.get(key)!, values.length) }));
}

function groupStats(rows: ReportRow[], keyOf: (r: ReportRow) => string | null, order: string[], labelOf: (k: string) => string) {
  const groups = new Map<string, ReportRow[]>();
  for (const r of rows) {
    const key = keyOf(r);
    if (key == null) continue;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return order
    .filter((k) => groups.has(k))
    .map((key) => {
      const g = groups.get(key)!;
      return {
        key,
        label: labelOf(key),
        count: g.length,
        avgInterest: round(mean(g.map((r) => r.product_interest))),
        avgLikelihood: round(mean(g.map((r) => r.purchase_likelihood))),
      };
    });
}

/**
 * Computes every number in the research report from the stored responses.
 * Claude interprets these figures; it never produces them.
 */
export function computeReportStatistics(
  rows: ReportRow[],
  segmentLabels: Map<string, string>,
  featureOrder: string[] = [],
): ReportStatistics {
  const n = rows.length;
  const interested = rows.filter((r) => r.product_interest >= INTERESTED_THRESHOLD).length;
  const likely = rows.filter((r) => r.purchase_likelihood >= LIKELY_BUYER_THRESHOLD).length;
  const isPositive = (s: string) => s === "positive" || s === "very_positive";
  const isNegative = (s: string) => s === "negative" || s === "very_negative";

  const segmentOrder = [...segmentLabels.keys(), ...new Set(rows.map((r) => r.segment_key))].filter(
    (k, i, all) => all.indexOf(k) === i && rows.some((r) => r.segment_key === k),
  );
  const segments: SegmentStats[] = segmentOrder.map((key) => {
    const g = rows.filter((r) => r.segment_key === key);
    return {
      key,
      label: segmentLabels.get(key) ?? (key === "backfill" ? "Backfill (general population)" : humanize(key)),
      intent: g[0].intent,
      count: g.length,
      share: share(g.length, n),
      avgInterest: round(mean(g.map((r) => r.product_interest))),
      avgLikelihood: round(mean(g.map((r) => r.purchase_likelihood))),
      likelyBuyerShare: share(g.filter((r) => r.purchase_likelihood >= LIKELY_BUYER_THRESHOLD).length, g.length),
      positiveShare: share(g.filter((r) => isPositive(r.sentiment)).length, g.length),
    };
  });

  const features = new Map<string, FeatureStats>();
  for (const name of featureOrder) {
    features.set(name, { feature: name, mentions: 0, mustHave: 0, niceToHave: 0, indifferent: 0, notWanted: 0, mustHaveShare: 0, wantedShare: 0 });
  }
  for (const r of rows) {
    for (const p of r.feature_preferences) {
      const f =
        features.get(p.feature) ??
        features.set(p.feature, { feature: p.feature, mentions: 0, mustHave: 0, niceToHave: 0, indifferent: 0, notWanted: 0, mustHaveShare: 0, wantedShare: 0 }).get(p.feature)!;
      f.mentions += 1;
      if (p.preference === "must_have") f.mustHave += 1;
      else if (p.preference === "nice_to_have") f.niceToHave += 1;
      else if (p.preference === "indifferent") f.indifferent += 1;
      else if (p.preference === "not_wanted") f.notWanted += 1;
    }
  }
  const featureStats = [...features.values()]
    .map((f) => ({ ...f, mustHaveShare: share(f.mustHave, n), wantedShare: share(f.mustHave + f.niceToHave, n) }))
    .sort((a, b) => b.mustHave - a.mustHave || b.wantedShare - a.wantedShare);

  const wtp = rows.map((r) => r.price_reaction.willingness_to_pay?.trim()).filter((v): v is string => !!v);

  return {
    responseCount: n,
    thresholds: { interested: INTERESTED_THRESHOLD, likelyBuyer: LIKELY_BUYER_THRESHOLD },
    interest: scoreStats(rows.map((r) => r.product_interest)),
    likelihood: scoreStats(rows.map((r) => r.purchase_likelihood)),
    interestedCount: interested,
    interestedShare: share(interested, n),
    likelyBuyerCount: likely,
    likelyBuyerShare: share(likely, n),
    sentiment: categoryCounts(rows.map((r) => r.sentiment), SENTIMENTS),
    positiveShare: share(rows.filter((r) => isPositive(r.sentiment)).length, n),
    negativeShare: share(rows.filter((r) => isNegative(r.sentiment)).length, n),
    valueRating: categoryCounts(rows.map((r) => r.value_rating), VALUE_RATINGS),
    priceReaction: categoryCounts(rows.map((r) => r.price_reaction.reaction), PRICE_REACTIONS),
    willingnessToPay: { statedCount: wtp.length, examples: [...new Set(wtp)].slice(0, 8) },
    segments,
    features: featureStats,
    byPriceSensitivity: groupStats(rows, (r) => r.price_sensitivity, ["low", "medium", "high"], (k) => `${humanize(k)} price sensitivity`),
    byAgeBand: groupStats(
      rows,
      (r) => {
        if (r.age == null) return null;
        const band = AGE_BANDS.find(([lo, hi]) => r.age! >= lo && r.age! <= hi);
        return band ? `${band[0]}-${band[1]}` : null;
      },
      AGE_BANDS.map(([lo, hi]) => `${lo}-${hi}`),
      (k) => (k === "65-100" ? "65+" : k.replace("-", "–")),
    ),
  };
}
