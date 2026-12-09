import { describe, expect, it } from "vitest";
import { buildRetrievalRequest } from "./handoff";
import { enforceProvidedInformation } from "./guard";
import { BusinessIdeaAnalysisSchema, IdeaInputSchema, type BusinessIdeaAnalysis, type IdeaInput } from "./schema";

const baseInput: IdeaInput = {
  productName: null,
  description: "A mobile app that plans healthy dinners from the food already in your fridge.",
  problem: null,
  targetCustomer: null,
  proposedPricing: null,
  additionalContext: null,
};

function modelOutput(overrides: Partial<BusinessIdeaAnalysis> = {}): BusinessIdeaAnalysis {
  return BusinessIdeaAnalysisSchema.parse({
    productName: "FridgeChef",
    productDescription: "An app that plans dinners from fridge contents.",
    industry: "Food tech",
    productCategory: null,
    targetMarket: {
      summary: "Busy parents aged 30-45",
      basis: "stated",
      segments: [{ name: "Busy parents", description: "Parents who cook most nights", basis: "stated" }],
    },
    customerProblem: "Deciding what to cook wastes time and food.",
    proposedSolution: "Generate meal plans from existing ingredients.",
    valueProposition: "Less waste, less planning.",
    proposedPricing: {
      stated: true,
      summary: "$9.99/month",
      amount: 9.99,
      currency: "USD",
      billingModel: "subscription",
      billingPeriod: "monthly",
    },
    features: [{ name: "Fridge scan", description: null }],
    competitors: [{ name: "Mealime", type: "direct", rationale: "Meal planning app" }],
    researchQuestions: [{ question: "Would you scan your fridge weekly?", category: "demand" }],
    assumptions: [],
    weaknesses: [],
    missingInformation: [],
    ...overrides,
  });
}

describe("IdeaInputSchema", () => {
  it("rejects a missing or too-short description", () => {
    expect(IdeaInputSchema.safeParse({}).success).toBe(false);
    const short = IdeaInputSchema.safeParse({ description: "An app" });
    expect(short.success).toBe(false);
    expect(short.error?.issues[0].message).toMatch(/at least 30 characters/);
  });

  it("rejects text that is long enough but not a sentence", () => {
    const result = IdeaInputSchema.safeParse({ description: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" });
    expect(result.success).toBe(false);
  });

  it("turns blank optional fields into null", () => {
    const result = IdeaInputSchema.parse({ ...baseInput, productName: "  ", proposedPricing: "" });
    expect(result.productName).toBeNull();
    expect(result.proposedPricing).toBeNull();
  });
});

describe("enforceProvidedInformation", () => {
  it("removes pricing the user did not provide and records it as missing", () => {
    const result = enforceProvidedInformation(modelOutput(), baseInput);
    expect(result.proposedPricing).toEqual({
      stated: false,
      summary: null,
      amount: null,
      currency: null,
      billingModel: null,
      billingPeriod: null,
    });
    expect(result.missingInformation.map((m) => m.field)).toContain("proposedPricing");
  });

  it("drops an invented product name but keeps one that appears in the user's text", () => {
    expect(enforceProvidedInformation(modelOutput(), baseInput).productName).toBeNull();
    const named = { ...baseInput, description: `${baseInput.description} It's called FridgeChef.` };
    expect(enforceProvidedInformation(modelOutput(), named).productName).toBe("FridgeChef");
  });

  it("marks the target market as inferred and adds an assumption when no customer was given", () => {
    const result = enforceProvidedInformation(modelOutput(), baseInput);
    expect(result.targetMarket.basis).toBe("inferred");
    expect(result.targetMarket.segments.every((s) => s.basis === "inferred")).toBe(true);
    expect(result.assumptions.some((a) => a.category === "customer")).toBe(true);
    expect(result.missingInformation.map((m) => m.field)).toContain("targetMarket");
  });

  it("keeps stated information and the user's own product name", () => {
    const input: IdeaInput = {
      ...baseInput,
      productName: "Pantry Pal",
      targetCustomer: "Busy parents",
      proposedPricing: "$9.99/month",
    };
    const result = enforceProvidedInformation(modelOutput(), input);
    expect(result.productName).toBe("Pantry Pal");
    expect(result.proposedPricing.stated).toBe(true);
    expect(result.proposedPricing.amount).toBe(9.99);
    expect(result.targetMarket.basis).toBe("stated");
    expect(result.missingInformation).toEqual([]);
    expect(BusinessIdeaAnalysisSchema.safeParse(result).success).toBe(true);
  });
});

describe("buildRetrievalRequest", () => {
  it("carries the fields population selection needs", () => {
    const request = buildRetrievalRequest(modelOutput(), { analysisId: "a", simulationId: "s" });
    expect(request).toMatchObject({
      analysisId: "a",
      simulationId: "s",
      industry: "Food tech",
      features: ["Fridge scan"],
      competitors: ["Mealime"],
    });
    expect(request.targetMarket.summary).toBe("Busy parents aged 30-45");
  });
});
