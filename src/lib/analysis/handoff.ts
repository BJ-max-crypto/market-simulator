import type { BusinessIdeaAnalysis } from "./schema";

/**
 * The part of a business idea analysis the customer retrieval system needs.
 * This is the contract between the Business Idea Analyzer and population
 * selection.
 */
export type RetrievalRequest = {
  analysisId: string;
  simulationId: string;
  productName: string | null;
  productDescription: string;
  industry: string | null;
  targetMarket: BusinessIdeaAnalysis["targetMarket"];
  customerProblem: string | null;
  valueProposition: string | null;
  pricing: BusinessIdeaAnalysis["proposedPricing"];
  features: string[];
  competitors: string[];
  researchQuestions: string[];
  customerAssumptions: string[];
};

export function buildRetrievalRequest(
  analysis: BusinessIdeaAnalysis,
  ids: { analysisId: string; simulationId: string },
): RetrievalRequest {
  return {
    ...ids,
    productName: analysis.productName,
    productDescription: analysis.productDescription,
    industry: analysis.industry,
    targetMarket: analysis.targetMarket,
    customerProblem: analysis.customerProblem,
    valueProposition: analysis.valueProposition,
    pricing: analysis.proposedPricing,
    features: analysis.features.map((f) => f.name),
    competitors: analysis.competitors.map((c) => c.name),
    researchQuestions: analysis.researchQuestions.map((q) => q.question),
    customerAssumptions: analysis.assumptions
      .filter((a) => a.category === "customer" || a.category === "market")
      .map((a) => a.statement),
  };
}
