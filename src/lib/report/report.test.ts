import { describe, expect, it } from "vitest";
import type { IdeaSnapshot } from "@/lib/simulation/schema";
import { buildNarrativeSchema, type NarrativeInput, selectQuotes } from "./narrative";
import { allowedNumbers, extractNumbers, unsupportedNumbers } from "./number-guard";
import { computeReportStatistics, type ReportRow, scoreStats } from "./statistics";
import { buildAssignmentSchema, countThemes, sampleRows } from "./themes";

function row(id: string, overrides: Partial<ReportRow> = {}): ReportRow {
  return {
    id,
    segment_key: "target",
    intent: "target",
    product_interest: 50,
    purchase_likelihood: 40,
    value_rating: "moderate",
    price_reaction: { reaction: "fair", willingness_to_pay: null, explanation: "ok" },
    primary_motivation: "Saves time.",
    main_objections: [],
    feature_preferences: [],
    sentiment: "neutral",
    quote: `Quote ${id}`,
    age: 30,
    price_sensitivity: "medium",
    ...overrides,
  };
}

const rows: ReportRow[] = [
  row("a", {
    product_interest: 90,
    purchase_likelihood: 80,
    sentiment: "very_positive",
    value_rating: "high",
    price_reaction: { reaction: "good_value", willingness_to_pay: "$10 a month", explanation: "" },
    feature_preferences: [
      { feature: "Plans", preference: "must_have", comment: null },
      { feature: "Ordering", preference: "nice_to_have", comment: null },
    ],
    age: 34,
    price_sensitivity: "low",
  }),
  row("b", {
    product_interest: 70,
    purchase_likelihood: 60,
    sentiment: "positive",
    feature_preferences: [{ feature: "Plans", preference: "must_have", comment: null }],
    age: 41,
  }),
  row("c", { segment_key: "skeptic", intent: "skeptic", product_interest: 20, purchase_likelihood: 5, sentiment: "negative", price_reaction: { reaction: "too_expensive", willingness_to_pay: null, explanation: "" }, age: 70, price_sensitivity: "high", main_objections: ["Too pricey"] }),
  row("d", { segment_key: "skeptic", intent: "skeptic", product_interest: 0, purchase_likelihood: 0, sentiment: "very_negative", age: 22, price_sensitivity: "high", main_objections: ["Not my problem", "Too pricey"] }),
];

const labels = new Map([
  ["target", "Busy parents"],
  ["skeptic", "Retirees"],
]);

describe("computeReportStatistics", () => {
  const stats = computeReportStatistics(rows, labels, ["Plans", "Ordering", "Unused"]);

  it("computes score statistics from the responses", () => {
    expect(stats.responseCount).toBe(4);
    expect(stats.interest).toMatchObject({ mean: 45, median: 45, min: 0, max: 90 });
    expect(stats.likelihood.mean).toBe(36.3);
    expect(stats.interest.distribution.map((d) => d.count)).toEqual([1, 1, 0, 1, 1]);
    expect(stats.interest.stdDev).toBe(42);
  });

  it("uses the 60-point thresholds for interested and likely buyers", () => {
    expect(stats.interestedCount).toBe(2);
    expect(stats.interestedShare).toBe(0.5);
    expect(stats.likelyBuyerCount).toBe(2);
    expect(stats.positiveShare).toBe(0.5);
    expect(stats.negativeShare).toBe(0.5);
  });

  it("counts categories in schema order and skips empty ones", () => {
    expect(stats.sentiment.map((s) => s.key)).toEqual(["very_negative", "negative", "positive", "very_positive"]);
    expect(stats.priceReaction).toEqual([
      { key: "too_expensive", label: "Too expensive", count: 1, share: 0.25 },
      { key: "fair", label: "Fair", count: 2, share: 0.5 },
      { key: "good_value", label: "Good value", count: 1, share: 0.25 },
    ]);
    expect(stats.willingnessToPay).toEqual({ statedCount: 1, examples: ["$10 a month"] });
  });

  it("breaks results down by segment, feature, price sensitivity and age", () => {
    expect(stats.segments).toEqual([
      expect.objectContaining({ key: "target", label: "Busy parents", count: 2, avgInterest: 80, likelyBuyerShare: 1 }),
      expect.objectContaining({ key: "skeptic", label: "Retirees", count: 2, avgInterest: 10, likelyBuyerShare: 0 }),
    ]);
    expect(stats.features[0]).toMatchObject({ feature: "Plans", mustHave: 2, mustHaveShare: 0.5, wantedShare: 0.5 });
    expect(stats.features.find((f) => f.feature === "Ordering")).toMatchObject({ niceToHave: 1, wantedShare: 0.25 });
    expect(stats.features.find((f) => f.feature === "Unused")).toMatchObject({ mentions: 0 });
    expect(stats.byPriceSensitivity.map((g) => [g.key, g.count])).toEqual([
      ["low", 1],
      ["medium", 1],
      ["high", 2],
    ]);
    expect(stats.byAgeBand.map((g) => g.label)).toEqual(["16–24", "25–34", "35–44", "65+"]);
  });

  it("handles an empty set without dividing by zero", () => {
    const empty = computeReportStatistics([], labels);
    expect(empty.interest.mean).toBe(0);
    expect(empty.interestedShare).toBe(0);
    expect(scoreStats([42]).stdDev).toBe(0);
  });
});

describe("number guard", () => {
  const allowed = allowedNumbers({ mean: 45.25, share: 0.467, count: 14 }, "Price is $9.99/month");

  it("accepts figures from the data, including shares written as percentages", () => {
    expect(unsupportedNumbers("Average interest was 45.3 and 47% (46.7%) were interested; 14 customers.", allowed)).toEqual([]);
    expect(unsupportedNumbers("At $9.99 a month, 3 segments responded.", allowed)).toEqual([]);
  });

  it("flags numbers that are not in the data", () => {
    expect(unsupportedNumbers("73% would buy and the market is worth 2,400,000.", allowed)).toEqual([73, 2400000]);
  });

  it("ignores digits inside identifiers", () => {
    expect(extractNumbers("Theme M12 and question Q3")).toEqual([]);
  });
});

describe("themes", () => {
  it("requires every response to be classified exactly once", () => {
    const schema = buildAssignmentSchema(["R1", "R2"], ["M1"], ["O1"]);
    expect(schema.safeParse({ assignments: [{ ref: "R1", motivation: "M1", objections: [] }] }).error?.issues[0].message).toContain("Missing: R2");
    expect(
      schema.safeParse({
        assignments: [
          { ref: "R1", motivation: "M1", objections: [] },
          { ref: "R1", motivation: "none", objections: ["O1"] },
          { ref: "R2", motivation: "none", objections: [] },
        ],
      }).success,
    ).toBe(false);
    expect(schema.safeParse({ assignments: [{ ref: "R1", motivation: "M9", objections: [] }, { ref: "R2", motivation: "none", objections: [] }] }).success).toBe(false);
  });

  it("counts themes against actual responses, with verbatim examples", () => {
    const assignments = new Map([
      ["a", { motivation: "M1", objections: [] }],
      ["b", { motivation: "M1", objections: [] }],
      ["c", { motivation: "none", objections: ["O1"] }],
      ["d", { motivation: "none", objections: ["O1", "O2"] }],
    ]);
    const themes = countThemes(
      rows,
      assignments,
      [{ id: "M1", label: "Saves time", description: "" }],
      [
        { id: "O2", label: "Not relevant", description: "" },
        { id: "O1", label: "Cost", description: "" },
      ],
      4,
    );
    expect(themes.motivations[0]).toMatchObject({ id: "M1", count: 2, share: 0.5, bySegment: { target: 2 }, examples: ["Saves time."] });
    expect(themes.objections.map((o) => [o.id, o.count])).toEqual([
      ["O1", 2],
      ["O2", 1],
    ]);
    expect(themes.objections[0].bySegment).toEqual({ skeptic: 2 });
    // Only answers with a single objection are quoted, so the quote belongs to the theme.
    expect(themes.objections[0].examples).toEqual(["Too pricey"]);
    expect(themes.objections[1].examples).toEqual([]);
    expect(themes.unclassifiedMotivations).toBe(2);
    expect(themes.respondentsWithoutObjections).toBe(2);
  });

  it("samples evenly and deterministically", () => {
    const items = Array.from({ length: 10 }, (_, i) => i);
    expect(sampleRows(items, 5)).toEqual([0, 2, 4, 6, 8]);
    expect(sampleRows(items, 20)).toBe(items);
  });
});

describe("narrative schema", () => {
  const idea: IdeaSnapshot = {
    productName: "FridgeChef",
    productDescription: "Plans dinners.",
    industry: null,
    customerProblem: null,
    proposedSolution: null,
    valueProposition: null,
    pricing: { stated: true, summary: "$9.99/month", amount: 9.99, currency: "USD", billingModel: "subscription", billingPeriod: "monthly" },
    features: [{ name: "Plans", description: null }],
    alternatives: [],
    researchQuestions: [],
  };
  const statistics = computeReportStatistics(rows, labels, ["Plans"]);
  const input: NarrativeInput = {
    idea,
    weaknesses: [],
    statistics,
    themes: { motivations: [], objections: [], unclassifiedMotivations: 4, respondentsWithoutObjections: 2, sampledForDiscovery: 4 },
    quotes: selectQuotes(rows, (k) => labels.get(k) ?? k),
  };
  const point = { title: "Lead with parents", detail: "Strongest segment.", evidence: "Busy parents averaged 80 interest." };
  const valid = {
    headline: "50% of simulated customers were interested.",
    executive_summary: "Across 4 simulated customers, average interest was 45 at $9.99 per month.",
    overall_interest: "Interest split sharply by segment.",
    segment_insights: [{ segment: "target", insight: "Busy parents averaged 80." }],
    motivations_insight: "Time savings.",
    objections_insight: "Price.",
    pricing_feedback: "25% found it too expensive.",
    feature_insights: "Plans was must-have for 2.",
    weaknesses: [point],
    opportunities: [point],
    final_assessment: { verdict: "mixed", summary: "Mixed.", next_steps: ["Interview parents."], confidence_note: "Synthetic." },
  };

  it("accepts a narrative that only cites computed figures", () => {
    const result = buildNarrativeSchema(input).safeParse(valid);
    expect(result.error?.issues).toBeUndefined();
  });

  it("rejects invented statistics and names the offending numbers", () => {
    const result = buildNarrativeSchema(input).safeParse({ ...valid, executive_summary: "73% of real buyers would pay $49." });
    expect(result.success).toBe(false);
    expect(result.error!.issues[0].path).toEqual(["executive_summary"]);
    expect(result.error!.issues[0].message).toContain("73, 49");
  });

  it("only allows segment keys from the data, once each", () => {
    const schema = buildNarrativeSchema(input);
    expect(schema.safeParse({ ...valid, segment_insights: [{ segment: "made-up", insight: "x" }] }).success).toBe(false);
    expect(
      schema.safeParse({
        ...valid,
        segment_insights: [
          { segment: "target", insight: "x" },
          { segment: "target", insight: "y" },
        ],
      }).success,
    ).toBe(false);
  });
});
