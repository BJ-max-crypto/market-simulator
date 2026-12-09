import type { IdeaSnapshot } from "./schema";

/**
 * Columns that identify the record rather than describe the person (the
 * import has no names, so the display name is the customer code). The
 * selection segment and intent are not stored on the profile, and are never
 * shown to the model, so labels like "skeptic" can't bias the response.
 */
const HIDDEN_PROFILE_KEYS = new Set([
  "id",
  "population_id",
  "customer_code",
  "display_name",
  "created_at",
  "updated_at",
  "embedding",
]);

const humanize = (key: string) => key.replace(/_/g, " ");

function formatValue(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (Array.isArray(value)) return value.length ? value.map((v) => formatValue(v) ?? "").filter(Boolean).join(", ") : null;
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return Number.isInteger(value) ? value.toLocaleString("en-US") : String(value);
  if (typeof value === "object") {
    const parts = Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => {
        const formatted = formatValue(v);
        return formatted ? `${humanize(k)}: ${formatted}` : null;
      })
      .filter(Boolean);
    return parts.length ? parts.join("; ") : null;
  }
  return String(value);
}

/**
 * Renders every populated profile column, so any additional attributes in the
 * customer database (personality, motivations, behaviors, needs) reach the
 * model without code changes.
 */
export function renderCustomerProfile(profile: Record<string, unknown>): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(profile)) {
    if (HIDDEN_PROFILE_KEYS.has(key)) continue;
    const formatted = formatValue(value);
    if (formatted) lines.push(`- ${humanize(key)}: ${formatted}`);
  }
  return lines.join("\n");
}

export function renderIdea(idea: IdeaSnapshot): string {
  const pricing = idea.pricing.stated
    ? [idea.pricing.summary, idea.pricing.amount != null ? `${idea.pricing.amount} ${idea.pricing.currency ?? ""}`.trim() : null, idea.pricing.billingModel, idea.pricing.billingPeriod]
        .filter(Boolean)
        .join(" · ")
    : "No price has been set. Do not assume one.";
  const unknown = "Not specified";
  return [
    `Product name: ${idea.productName ?? "Not named yet"}`,
    `What it is: ${idea.productDescription}`,
    `Category: ${idea.industry ?? unknown}`,
    `Problem it addresses: ${idea.customerProblem ?? unknown}`,
    `How it works: ${idea.proposedSolution ?? unknown}`,
    `Value proposition: ${idea.valueProposition ?? unknown}`,
    `Price: ${pricing}`,
    "Features:",
    ...(idea.features.length ? idea.features.map((f) => `- ${f.name}${f.description ? `: ${f.description}` : ""}`) : ["- None listed"]),
    "Existing alternatives the customer may already know:",
    ...(idea.alternatives.length ? idea.alternatives.map((a) => `- ${a.name}`) : ["- None listed"]),
    "Research questions to answer (by ID):",
    ...(idea.researchQuestions.length ? idea.researchQuestions.map((q) => `- ${q.id}: ${q.question}`) : ["- None"]),
  ].join("\n");
}

const INSTRUCTIONS = `You simulate how one synthetic customer would react to a proposed product. The customer is a fictional profile from a synthetic customer database, not a real person, and your output is a synthetic simulation, not real customer research.

Rules:
- Stay in character as the customer described in the profile. Base every judgment on their attributes: age, life stage, household, location, income, occupation, education, interests, values, technology habits, price sensitivity, and anything else in the profile.
- Be realistic, not polite. Most people are not interested in most new products. Low interest and low purchase likelihood are normal and expected when the product doesn't fit the person's life, budget, or habits.
- Purchase likelihood should usually be lower than interest: interest is curiosity, purchase means paying or committing.
- React only to the product as described. Do not invent features, prices, discounts, or facts about it. If no price is given, use "no_price_given" and say what the customer would expect or be willing to pay instead.
- Do not cite real studies, statistics, surveys, or named real people, and do not claim the response comes from a real customer.
- Answer every research question by its ID, in the customer's own voice.
- Only list feature preferences for the features named in the idea.
- In "reasoning", explain which profile attributes drive the reaction.

Respond only by calling the record_customer_response tool.`;

/**
 * System prompt split into a static instruction block and the idea block. The
 * idea block is identical for every customer in a run and is marked for
 * prompt caching.
 */
export function buildSystemBlocks(idea: IdeaSnapshot) {
  return [
    { type: "text" as const, text: INSTRUCTIONS },
    {
      type: "text" as const,
      text: `<product_idea>\n${renderIdea(idea)}\n</product_idea>`,
      cache_control: { type: "ephemeral" as const },
    },
  ];
}

export function buildCustomerPrompt(profile: Record<string, unknown>): string {
  return `<customer_profile>\n${renderCustomerProfile(profile)}\n</customer_profile>\n\nAs this customer, react to the product idea and record your response.`;
}
