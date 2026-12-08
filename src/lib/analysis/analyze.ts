import "server-only";
import { generateStructured } from "@/lib/ai/claude";
import { enforceProvidedInformation } from "./guard";
import { BusinessIdeaAnalysisSchema, type BusinessIdeaAnalysis, type IdeaInput } from "./schema";

export const ANALYZER_PROMPT_VERSION = "idea-analyzer-v2";

const SYSTEM_PROMPT = `You are a market research analyst. You convert a founder's business idea into a structured research specification that a customer simulation will use.

Rules:
- Use only what the founder wrote plus widely known facts. Never invent specifics.
- Pricing: copy it only if the founder gave it. If no pricing was given, set stated=false and every other pricing field to null. Do not suggest a price.
- Target market: if the founder described their customer, use basis "stated". If not, you may describe a plausible market with basis "inferred", and you must also list it as an assumption. Never invent ages, genders, incomes, or locations the founder did not mention.
- Product name: null unless the founder gave one or named the product in their text.
- Competitors: include only well-known, real products or clear categories of alternatives that are reasonably identifiable. Leave the list empty if you are not confident.
- Use null for any field you cannot determine, and add it to missingInformation.
- Product category: the kind of product (app, service, physical product, marketplace, SaaS...). Null if unclear.
- Customer problem: use the founder's stated problem if given.
- Assumptions: list the beliefs the idea depends on that must be validated, including anything you inferred. Include pricing assumptions with category "pricing".
- Weaknesses: list concrete potential weaknesses of the idea as described (demand, pricing, competition, execution). Reason from the idea; never cite statistics or studies.
- Research questions: write specific, answerable questions a simulated customer panel could respond to.
- Be concise and neutral. Do not praise or judge the idea.`;

function buildPrompt(input: IdeaInput): string {
  const field = (label: string, value: string | null) =>
    `<${label}>\n${value ?? "(not provided)"}\n</${label}>`;
  return [
    "Analyze this business idea and call the record_business_idea_analysis tool.",
    field("product_name", input.productName),
    field("idea_description", input.description),
    field("problem", input.problem),
    field("target_customer", input.targetCustomer),
    field("proposed_pricing", input.proposedPricing),
    field("additional_context", input.additionalContext),
  ].join("\n\n");
}

export async function analyzeBusinessIdea(input: IdeaInput): Promise<{
  analysis: BusinessIdeaAnalysis;
  model: string;
  usage: { input_tokens: number; output_tokens: number };
}> {
  const result = await generateStructured({
    system: SYSTEM_PROMPT,
    prompt: buildPrompt(input),
    toolName: "record_business_idea_analysis",
    toolDescription: "Record the structured research specification for the business idea.",
    schema: BusinessIdeaAnalysisSchema,
    maxTokens: 4096,
  });
  return {
    analysis: enforceProvidedInformation(result.data, input),
    model: result.model,
    usage: result.usage,
  };
}
