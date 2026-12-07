import { SENTIMENTS, type CustomerResponse } from "./schema";

export type SummaryRow = Pick<CustomerResponse, "product_interest" | "purchase_likelihood"> & {
  segment_key: string;
  intent: string;
  sentiment: CustomerResponse["overall_reaction"]["sentiment"];
  price_reaction: CustomerResponse["price_reaction"]["reaction"];
};

export type GroupStats = {
  key: string;
  label: string;
  intent: string;
  count: number;
  avgInterest: number | null;
  avgLikelihood: number | null;
  likelyBuyers: number;
};

export type SimulationSummary = {
  count: number;
  avgInterest: number | null;
  avgLikelihood: number | null;
  /** Responses with purchase likelihood of 60 or more. */
  likelyBuyers: number;
  sentiment: Record<(typeof SENTIMENTS)[number], number>;
  priceReaction: Record<string, number>;
  segments: GroupStats[];
};

export const LIKELY_BUYER_THRESHOLD = 60;

const avg = (values: number[]) =>
  values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null;

export function summarizeResponses(rows: SummaryRow[], segmentLabels: Map<string, string>): SimulationSummary {
  const sentiment = Object.fromEntries(SENTIMENTS.map((s) => [s, 0])) as SimulationSummary["sentiment"];
  const priceReaction: Record<string, number> = {};
  const groups = new Map<string, SummaryRow[]>();
  for (const row of rows) {
    sentiment[row.sentiment] += 1;
    priceReaction[row.price_reaction] = (priceReaction[row.price_reaction] ?? 0) + 1;
    const list = groups.get(row.segment_key) ?? [];
    list.push(row);
    groups.set(row.segment_key, list);
  }
  const order = [...segmentLabels.keys()];
  const segments = [...groups.entries()]
    .map(([key, list]) => ({
      key,
      label: segmentLabels.get(key) ?? (key === "backfill" ? "Backfill (general population)" : key),
      intent: list[0].intent,
      count: list.length,
      avgInterest: avg(list.map((r) => r.product_interest)),
      avgLikelihood: avg(list.map((r) => r.purchase_likelihood)),
      likelyBuyers: list.filter((r) => r.purchase_likelihood >= LIKELY_BUYER_THRESHOLD).length,
    }))
    .sort((a, b) => {
      const ia = order.indexOf(a.key);
      const ib = order.indexOf(b.key);
      return (ia === -1 ? order.length : ia) - (ib === -1 ? order.length : ib);
    });
  return {
    count: rows.length,
    avgInterest: avg(rows.map((r) => r.product_interest)),
    avgLikelihood: avg(rows.map((r) => r.purchase_likelihood)),
    likelyBuyers: rows.filter((r) => r.purchase_likelihood >= LIKELY_BUYER_THRESHOLD).length,
    sentiment,
    priceReaction,
    segments,
  };
}
