import "server-only";
import { generateStructured } from "@/lib/ai/claude";
import type { RetrievalRequest } from "@/lib/analysis/handoff";
import type { CustomerAttributeCatalog } from "@/lib/customers/types";
import { finalizePlannedCriteria } from "./criteria";
import { SelectionCriteriaSchema, type SelectionCriteria } from "./schema";

export const PLANNER_PROMPT_VERSION = "population-planner-v2";

const SYSTEM_PROMPT = `You design the customer panel for a market simulation. You choose segments of EXISTING synthetic customers from a database by writing attribute filters. You never create customers.

Rules:
- Return 3 to 6 segments. Include at least one "target" segment (likely customers), at least one "adjacent" segment (plausible but less obvious customers), and at least one "skeptic" segment (people likely to be uninterested, price-resistant, or poorly served). You may add a "baseline" segment with an empty filter for a general cross-section.
- Non-target segments (adjacent + skeptic + baseline) must make up at least 30% of the shares. Shares sum to 1.
- Use ONLY attribute values that appear in the catalog, spelled exactly as given. Omit a filter field to leave it unconstrained.
- The catalog lists only the attributes this customer database records. Never filter on an attribute that isn't in the catalog (for example children, area or tech adoption when they're absent); such filters are discarded.
- Keep filters broad enough to match a meaningful number of customers: use 1 to 4 constraints per segment.
- Base target segments on what the analysis says about the market. If the target market is inferred or unknown, keep target filters broad and say so in the rationale.
- Income values are annual amounts in each customer's local currency.
- Keys are short kebab-case identifiers. Labels are short human-readable names.`;

/** The catalog without attributes the customer database doesn't record. */
function compactCatalog(catalog: CustomerAttributeCatalog) {
  const lists: Record<string, string[]> = {
    genders: catalog.genders,
    countries: catalog.countries,
    regions: catalog.regions,
    urbanicity: catalog.urbanicity,
    occupations: catalog.occupations,
    industries: catalog.industries,
    employment_statuses: catalog.employment_statuses,
    education_levels: catalog.education_levels,
    interests: catalog.interests,
    tech_adoption: catalog.tech_adoption,
    price_sensitivity: catalog.price_sensitivity,
  };
  return {
    total_customers: catalog.total_customers,
    populations: catalog.populations.map((p) => ({ id: p.id, name: p.name, customers: p.customer_count })),
    ...(catalog.age.min != null ? { age_range: catalog.age } : {}),
    ...(catalog.annual_income.min != null ? { annual_income_range: catalog.annual_income } : {}),
    ...Object.fromEntries(Object.entries(lists).filter(([, values]) => values.length > 0)),
    ...(catalog.has_children ? { has_children: "recorded (true/false)" } : {}),
  };
}

export async function planSegments(
  request: RetrievalRequest,
  catalog: CustomerAttributeCatalog,
): Promise<{ criteria: SelectionCriteria; warnings: string[]; model: string }> {
  const analysis: Partial<RetrievalRequest> = { ...request };
  delete analysis.analysisId;
  delete analysis.simulationId;
  const result = await generateStructured({
    system: SYSTEM_PROMPT,
    prompt: [
      "Design the customer panel for this business idea and call the record_population_plan tool.",
      `<business_idea_analysis>\n${JSON.stringify(analysis, null, 2)}\n</business_idea_analysis>`,
      `<customer_attribute_catalog>\n${JSON.stringify(compactCatalog(catalog))}\n</customer_attribute_catalog>`,
    ].join("\n\n"),
    toolName: "record_population_plan",
    toolDescription: "Record the segments of existing customers to include in the simulation panel.",
    schema: SelectionCriteriaSchema,
    maxTokens: 4096,
  });
  const finalized = finalizePlannedCriteria(result.data, catalog);
  return { ...finalized, model: result.model };
}
