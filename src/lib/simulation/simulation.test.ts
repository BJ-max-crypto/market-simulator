import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { BusinessIdeaAnalysis } from "@/lib/analysis/schema";
import { buildCustomerPrompt, buildSystemBlocks, renderCustomerProfile } from "./prompt";
import { buildCustomerResponseSchema, buildIdeaSnapshot, CustomerResultQuerySchema, ResponseQuerySchema, type CustomerResponse } from "./schema";
import { summarizeResponses } from "./summary";

const analysis: BusinessIdeaAnalysis = {
  productName: "FridgeChef",
  productDescription: "Plans dinners from what's in your fridge.",
  industry: "Food technology",
  productCategory: "Mobile app",
  targetMarket: { summary: "Busy parents", basis: "stated", segments: [] },
  customerProblem: "Deciding what to cook.",
  proposedSolution: "An app.",
  valueProposition: "Less waste.",
  proposedPricing: { stated: true, summary: "$9.99/month", amount: 9.99, currency: "USD", billingModel: "subscription", billingPeriod: "monthly" },
  features: [
    { name: "Fridge inventory", description: null },
    { name: "Weekly plan", description: "Seven dinners" },
    { name: "fridge inventory", description: "duplicate" },
  ],
  competitors: [{ name: "Mealime", type: "direct", rationale: "Meal planner" }],
  researchQuestions: [
    { question: "Would you log your fridge?", category: "features" },
    { question: "What would you pay?", category: "pricing" },
  ],
  assumptions: [],
  weaknesses: [],
  missingInformation: [],
};

const idea = buildIdeaSnapshot(analysis);

const valid: CustomerResponse = {
  product_interest: 40,
  purchase_likelihood: 15,
  perceived_value: { rating: "moderate", explanation: "Handy but not essential." },
  price_reaction: { reaction: "expensive_but_considering", willingness_to_pay: "$5 a month", explanation: "Bit steep." },
  primary_motivation: "Less food waste.",
  main_objections: ["Logging groceries is tedious"],
  perceived_problems: ["Throws away vegetables"],
  feature_preferences: [{ feature: "Weekly plan", preference: "nice_to_have", comment: null }],
  overall_reaction: { sentiment: "neutral", quote: "Interesting, but I doubt I'd keep it updated." },
  reasoning: "Medium price sensitivity and a busy schedule.",
  research_answers: [
    { question_id: "Q1", answer: "Probably not every week." },
    { question_id: "Q2", answer: "Maybe five dollars." },
  ],
};

describe("idea snapshot", () => {
  it("numbers research questions and drops duplicate feature names", () => {
    expect(idea.researchQuestions.map((q) => q.id)).toEqual(["Q1", "Q2"]);
    expect(idea.features.map((f) => f.name)).toEqual(["Fridge inventory", "Weekly plan"]);
    expect(idea.alternatives).toEqual([{ name: "Mealime", type: "direct" }]);
  });
});

describe("customer response schema", () => {
  const schema = buildCustomerResponseSchema(idea);

  it("accepts a complete, consistent response", () => {
    expect(schema.safeParse(valid).success).toBe(true);
  });

  it("converts to a JSON schema with enums for features and questions", () => {
    const json = JSON.stringify(z.toJSONSchema(schema, { target: "draft-2020-12" }));
    expect(json).toContain('"Weekly plan"');
    expect(json).toContain('"Q2"');
    expect(json).not.toContain("customer_id");
  });

  it("rejects scores outside 0-100 and non-integers", () => {
    expect(schema.safeParse({ ...valid, product_interest: 101 }).success).toBe(false);
    expect(schema.safeParse({ ...valid, purchase_likelihood: -1 }).success).toBe(false);
    expect(schema.safeParse({ ...valid, product_interest: 40.5 }).success).toBe(false);
  });

  it("rejects features that aren't in the idea and duplicate features", () => {
    const unknown = { ...valid, feature_preferences: [{ feature: "Teleporter", preference: "must_have", comment: null }] };
    expect(schema.safeParse(unknown).success).toBe(false);
    const dup = { ...valid, feature_preferences: [valid.feature_preferences[0], valid.feature_preferences[0]] };
    expect(schema.safeParse(dup).success).toBe(false);
  });

  it("requires every research question to be answered once", () => {
    const result = schema.safeParse({ ...valid, research_answers: [valid.research_answers[0]] });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toContain("Q2");
  });

  it("requires no_price_given exactly when the idea has no price", () => {
    expect(schema.safeParse({ ...valid, price_reaction: { ...valid.price_reaction, reaction: "no_price_given" } }).success).toBe(false);

    const unpriced = buildIdeaSnapshot({ ...analysis, proposedPricing: { ...analysis.proposedPricing, stated: false, summary: null, amount: null } });
    const unpricedSchema = buildCustomerResponseSchema(unpriced);
    expect(unpricedSchema.safeParse(valid).success).toBe(false);
    expect(unpricedSchema.safeParse({ ...valid, price_reaction: { ...valid.price_reaction, reaction: "no_price_given" } }).success).toBe(true);
  });
});

describe("prompts", () => {
  const profile = {
    id: "5bd7d133-4682-47d7-a39e-eeae602bcfd1",
    population_id: "7f6c1b0e-3d55-4a51-9f0a-1a2b3c4d5e01",
    customer_code: "CUST-000001",
    display_name: "CUST-000001",
    age: 43,
    annual_income: 66000,
    has_children: false,
    interests: ["film", "gadgets"],
    personality: { openness: "high", conscientiousness: "low" },
    bio: null,
    created_at: "2026-12-07T16:22:58Z",
  };

  it("renders every descriptive column, including ones the app doesn't know about", () => {
    const text = renderCustomerProfile(profile);
    expect(text).toContain("- annual income: 66,000");
    expect(text).toContain("- has children: no");
    expect(text).toContain("- interests: film, gadgets");
    expect(text).toContain("- personality: openness: high; conscientiousness: low");
  });

  it("leaves out IDs, timestamps, empty values, and selection labels", () => {
    const text = buildCustomerPrompt(profile);
    expect(text).not.toContain(profile.id);
    expect(text).not.toContain(profile.population_id);
    expect(text).not.toContain("CUST-000001");
    expect(text).not.toContain("created at");
    expect(text).not.toContain("bio");
    expect(text).not.toMatch(/skeptic|target|segment|intent/i);
  });

  it("puts the shared idea in a cacheable system block and marks the output synthetic", () => {
    const blocks = buildSystemBlocks(idea);
    expect(blocks[0].text).toContain("synthetic simulation, not real customer research");
    expect(blocks[1]).toMatchObject({ cache_control: { type: "ephemeral" } });
    expect(blocks[1].text).toContain("Q1: Would you log your fridge?");
    expect(blocks[1].text).toContain("$9.99/month");
  });

  it("tells the model not to assume a price when none is set", () => {
    const unpriced = buildIdeaSnapshot({ ...analysis, proposedPricing: { ...analysis.proposedPricing, stated: false } });
    expect(buildSystemBlocks(unpriced)[1].text).toContain("No price has been set. Do not assume one.");
  });
});

describe("summary", () => {
  it("averages overall and per segment, in selection order", () => {
    const rows = [
      { segment_key: "skeptics", intent: "skeptic", product_interest: 10, purchase_likelihood: 0, sentiment: "negative" as const, price_reaction: "too_expensive" as const },
      { segment_key: "parents", intent: "target", product_interest: 80, purchase_likelihood: 70, sentiment: "positive" as const, price_reaction: "fair" as const },
      { segment_key: "parents", intent: "target", product_interest: 60, purchase_likelihood: 40, sentiment: "neutral" as const, price_reaction: "fair" as const },
    ];
    const summary = summarizeResponses(rows, new Map([["parents", "Busy parents"], ["skeptics", "Skeptics"]]));
    expect(summary.count).toBe(3);
    expect(summary.avgInterest).toBe(50);
    expect(summary.likelyBuyers).toBe(1);
    expect(summary.sentiment).toMatchObject({ positive: 1, neutral: 1, negative: 1, very_positive: 0 });
    expect(summary.priceReaction).toEqual({ too_expensive: 1, fair: 2 });
    expect(summary.segments.map((s) => [s.label, s.count, s.avgInterest, s.avgLikelihood])).toEqual([
      ["Busy parents", 2, 70, 55],
      ["Skeptics", 1, 10, 0],
    ]);
  });
});

describe("response queries", () => {
  const id = "0c7d7736-58eb-4d73-b4cd-9d5468b5dc82";

  it("requires at least one of simulation, customer or population", () => {
    expect(ResponseQuerySchema.safeParse({}).success).toBe(false);
    expect(ResponseQuerySchema.safeParse({ limit: "10" }).success).toBe(false);
    for (const key of ["simulationId", "customerId", "populationId"]) {
      expect(ResponseQuerySchema.safeParse({ [key]: id }).success).toBe(true);
    }
  });

  it("coerces paging from query strings and bounds it", () => {
    expect(ResponseQuerySchema.parse({ customerId: id })).toEqual({ customerId: id, limit: 50, offset: 0 });
    expect(ResponseQuerySchema.parse({ customerId: id, limit: "200", offset: "40" })).toMatchObject({ limit: 200, offset: 40 });
    expect(ResponseQuerySchema.safeParse({ customerId: id, limit: "201" }).success).toBe(false);
    expect(ResponseQuerySchema.safeParse({ customerId: id, offset: "-1" }).success).toBe(false);
  });

  it("rejects malformed IDs and unknown statuses", () => {
    expect(ResponseQuerySchema.safeParse({ simulationId: "abc" }).success).toBe(false);
    expect(CustomerResultQuerySchema.safeParse({ status: "failed" }).success).toBe(true);
    expect(CustomerResultQuerySchema.safeParse({ status: "done" }).success).toBe(false);
  });
});
