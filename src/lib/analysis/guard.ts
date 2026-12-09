import type { BusinessIdeaAnalysis, IdeaInput } from "./schema";

type MissingField = BusinessIdeaAnalysis["missingInformation"][number]["field"];

const EMPTY_PRICING: BusinessIdeaAnalysis["proposedPricing"] = {
  stated: false,
  summary: null,
  amount: null,
  currency: null,
  billingModel: null,
  billingPeriod: null,
};

/**
 * Enforces the "don't invent" rules on a model-produced analysis using what
 * the user actually submitted. The model is instructed to follow these rules;
 * this makes them hold even when it doesn't.
 */
export function enforceProvidedInformation(
  analysis: BusinessIdeaAnalysis,
  input: IdeaInput,
): BusinessIdeaAnalysis {
  const result: BusinessIdeaAnalysis = structuredClone(analysis);
  const missing = new Map<MissingField, string>(
    result.missingInformation.map((item) => [item.field, item.note]),
  );
  const userText = [input.productName, input.description, input.problem, input.targetCustomer, input.additionalContext]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();

  if (input.proposedPricing) {
    result.proposedPricing.stated = true;
    result.proposedPricing.summary ??= input.proposedPricing;
    missing.delete("proposedPricing");
  } else {
    result.proposedPricing = { ...EMPTY_PRICING };
    if (!missing.has("proposedPricing")) {
      missing.set("proposedPricing", "No pricing was provided.");
    }
  }

  if (input.productName) {
    result.productName = input.productName;
    missing.delete("productName");
  } else if (result.productName && !userText.includes(result.productName.toLowerCase())) {
    result.productName = null;
  }
  if (!result.productName && !missing.has("productName")) {
    missing.set("productName", "No product name was provided.");
  }

  if (!input.targetCustomer) {
    if (result.targetMarket.basis === "stated") result.targetMarket.basis = "inferred";
    result.targetMarket.segments = result.targetMarket.segments.map((segment) => ({
      ...segment,
      basis: "inferred" as const,
    }));
    if (!missing.has("targetMarket")) {
      missing.set("targetMarket", "No target customer was provided; any segments are inferred.");
    }
    const hasCustomerAssumption = result.assumptions.some((a) => a.category === "customer");
    if (result.targetMarket.summary && !hasCustomerAssumption) {
      result.assumptions.unshift({
        statement: `The target market is inferred from the idea and needs validation: ${result.targetMarket.summary}`,
        category: "customer",
        risk: "high",
      });
      result.assumptions = result.assumptions.slice(0, 15);
    }
  }

  result.missingInformation = [...missing.entries()].map(([field, note]) => ({ field, note }));
  return result;
}
