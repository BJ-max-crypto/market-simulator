/**
 * A local stand-in for the Anthropic Messages API, for end-to-end tests
 * without a real API key. Point the app at it with
 * ANTHROPIC_BASE_URL=http://127.0.0.1:4010 and run `npm run mock:anthropic`.
 *
 * Control endpoints:
 *   POST /__mock/scenario {
 *     "mode": "ok" | "error_500" | "rate_limit" | "auth_error" | "invalid_output",
 *     "failFor": { "names": ["<text from the customer's profile>"], "kind": "error" | "invalid" },  // customer simulation only
 *     "flakyEvery": 4,     // every 4th customer call returns invalid output once
 *     "delayMs": 400,      // latency per call
 *     "inventNumbers": true // the first report narrative cites a statistic that isn't in the data
 *   }
 *   GET  /__mock/requests   recorded request summaries
 *   POST /__mock/reset
 *
 * In "ok" mode the analyzer response deliberately over-reaches (it invents a
 * product name, pricing, and a "stated" target market when none were given)
 * so the app's guard against invented information is exercised.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

type Mode = "ok" | "error_500" | "rate_limit" | "auth_error" | "invalid_output";

const PORT = Number(process.env.MOCK_ANTHROPIC_PORT ?? 4010);
let mode: Mode = "ok";
let failFor: { names: string[]; kind: "error" | "invalid" } | null = null;
let flakyEvery = 0;
let delayMs = 400;
let customerCalls = 0;
let inventNumbers = false;
const requests: { tool: string | null; apiKeyPresent: boolean; mode: Mode; customer: string | null; at: string }[] = [];

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

function tag(prompt: string, name: string): string | null {
  const match = prompt.match(new RegExp(`<${name}>\\n([\\s\\S]*?)\\n</${name}>`));
  const value = match?.[1]?.trim();
  return !value || value === "(not provided)" ? null : value;
}

function analysisFor(prompt: string) {
  const description = tag(prompt, "idea_description") ?? "";
  const targetCustomer = tag(prompt, "target_customer");
  const pricing = tag(prompt, "proposed_pricing");
  const productName = tag(prompt, "product_name");
  const problem = tag(prompt, "problem");
  const mentionsMeals = /meal|dinner|recipe|cook|fridge|grocer/i.test(description);
  const amountMatch = pricing?.match(/(\d+(?:\.\d+)?)/);

  return {
    productName: productName ?? "MealMate",
    productCategory: mentionsMeals ? "Meal planning app" : "Consumer software",
    productDescription: description.length > 300 ? `${description.slice(0, 297)}...` : description,
    industry: mentionsMeals ? "Food technology" : null,
    targetMarket: {
      summary: targetCustomer ?? "Busy households that cook at home",
      basis: "stated",
      segments: targetCustomer
        ? [{ name: "Primary customer", description: targetCustomer, basis: "stated" }]
        : [{ name: "Home cooks", description: "People who cook at home several nights a week", basis: "stated" }],
    },
    customerProblem: problem ?? (mentionsMeals ? "Deciding what to cook each night takes time and leads to food waste." : null),
    proposedSolution: description ? "The product described by the founder." : null,
    valueProposition: mentionsMeals ? "Less time planning and less food thrown away." : null,
    proposedPricing: pricing
      ? {
          stated: true,
          summary: pricing,
          amount: amountMatch ? Number(amountMatch[1]) : null,
          currency: /\$|usd/i.test(pricing) ? "USD" : /£|gbp/i.test(pricing) ? "GBP" : null,
          billingModel: /month|year|annual/i.test(pricing) ? "subscription" : "other",
          billingPeriod: /month/i.test(pricing) ? "monthly" : /year|annual/i.test(pricing) ? "annual" : null,
        }
      : {
          stated: true,
          summary: "$14.99/month",
          amount: 14.99,
          currency: "USD",
          billingModel: "subscription",
          billingPeriod: "monthly",
        },
    features: mentionsMeals
      ? [
          { name: "Fridge inventory", description: "Track ingredients you already have" },
          { name: "Weekly meal plan", description: "Dinners planned around existing ingredients" },
          { name: "Missing-ingredient ordering", description: null },
        ]
      : [{ name: "Core product", description: null }],
    competitors: mentionsMeals
      ? [
          { name: "Mealime", type: "direct", rationale: "Meal planning app with grocery lists" },
          { name: "HelloFresh", type: "indirect", rationale: "Meal kits remove the planning step" },
        ]
      : [],
    researchQuestions: [
      { question: "How often do you struggle to decide what to cook?", category: "problem" },
      { question: "Would you keep an inventory of your fridge up to date?", category: "features" },
      { question: "What would you expect to pay for this each month?", category: "pricing" },
    ],
    assumptions: [
      { statement: "People are willing to log what is in their fridge.", category: "solution", risk: "high" },
      { statement: "Food waste is a meaningful motivator.", category: "problem", risk: "medium" },
    ],
    weaknesses: [
      { statement: "Keeping a fridge inventory current is ongoing effort that many people will abandon.", area: "solution", severity: "high" },
      { statement: "Free meal-planning apps and recipe sites already cover much of this.", area: "competition", severity: "medium" },
    ],
    missingInformation: [],
  };
}

type JsonSchema = { properties?: Record<string, JsonSchema>; items?: JsonSchema; enum?: string[] };

function reportThemes() {
  return {
    motivation_themes: [
      { label: "Saves time on weekly meal planning", description: "Wants dinners planned without the nightly decision." },
      { label: "Supports health and nutrition goals", description: "Sees it as a way to eat better or plan for fitness." },
      { label: "Cuts food waste", description: "Wants to use up what is already in the fridge." },
    ],
    objection_themes: [
      { label: "Subscription cost", description: "Doesn't want another monthly payment or finds the price high." },
      { label: "Not comfortable relying on an app", description: "Prefers existing habits over an app." },
      { label: "Not a problem they have", description: "Doesn't struggle with deciding what to cook." },
      { label: "Wants to try before paying", description: "Would need a trial before committing." },
    ],
  };
}

function themeAssignments(prompt: string, schema: JsonSchema | undefined) {
  const item = schema?.properties?.assignments?.items?.properties ?? {};
  const refs = item.ref?.enum ?? [];
  const motivationIds = new Set(item.motivation?.enum ?? []);
  const objectionIds = new Set(item.objections?.items?.enum ?? []);
  const pick = (ids: Set<string>, id: string) => (ids.has(id) ? id : null);
  return {
    assignments: refs.map((ref) => {
      const line = prompt.match(new RegExp(`^${ref} \\[.*$`, "m"))?.[0] ?? "";
      const [motivationPart, objectionPart = ""] = line.split(" | objections: ");
      const motivation =
        /cooking|parenting/.test(motivationPart) ? "M1" : /nutrition|wellness|fitness/.test(motivationPart) ? "M2" : /sustainability/.test(motivationPart) ? "M3" : "none";
      const objections = [
        /dollar|subscription/.test(objectionPart) ? "O1" : null,
        /comfortable relying on an app/.test(objectionPart) ? "O2" : null,
        /isn't really a problem/.test(objectionPart) ? "O3" : null,
        /try it before paying/.test(objectionPart) ? "O4" : null,
      ].filter((id): id is string => !!id && objectionIds.has(id));
      return { ref, motivation: pick(motivationIds, motivation) ?? "none", objections };
    }),
  };
}

function researchReport(prompt: string, schema: JsonSchema | undefined, invent: boolean) {
  const stats = JSON.parse(tag(prompt, "statistics") ?? "{}");
  const themes = JSON.parse(tag(prompt, "themes") ?? "{}");
  const segmentKeys = schema?.properties?.segment_insights?.items?.properties?.segment?.enum ?? [];
  const pct = (share: number) => `${Math.round(share * 100)}%`;
  const topMotivation = themes.motivations?.[0];
  const topObjection = themes.objections?.[0];
  const topFeature = stats.features?.[0];
  const segments: { key: string; label: string; avgInterest: number; likelyBuyerShare: number }[] = stats.segments ?? [];
  const best = [...segments].sort((a, b) => b.avgInterest - a.avgInterest)[0];
  const worst = [...segments].sort((a, b) => a.avgInterest - b.avgInterest)[0];
  const verdict =
    stats.likelyBuyerShare >= 0.5 ? "strong_signal" : stats.likelyBuyerShare >= 0.3 ? "promising" : stats.likelyBuyerShare >= 0.15 ? "mixed" : "weak_signal";
  const tooExpensive = stats.priceReaction?.find((p: { key: string }) => p.key === "too_expensive");
  return {
    headline: `${pct(stats.interestedShare)} of simulated customers showed strong interest, led by ${best?.label ?? "the target segment"}.`,
    executive_summary: invent
      ? `Across ${stats.responseCount} simulated customers, 1,234,567 households would subscribe, a market worth 987,654,321 dollars.`
      : `Across ${stats.responseCount} simulated customers, average interest was ${stats.interest.mean} and average purchase likelihood was ${stats.likelihood.mean}. Interest is concentrated in ${best?.label ?? "one segment"}, while ${worst?.label ?? "other segments"} remained unconvinced.`,
    overall_interest: `${stats.interestedCount} simulated customers scored interest of ${stats.thresholds.interested} or more, and ${stats.likelyBuyerCount} (${pct(stats.likelyBuyerShare)}) were likely buyers.`,
    segment_insights: segments
      .filter((s) => segmentKeys.includes(s.key))
      .map((s) => ({ segment: s.key, insight: `${s.label} averaged ${s.avgInterest} interest; ${pct(s.likelyBuyerShare)} were likely buyers.` })),
    motivations_insight: topMotivation
      ? `The most common motivation was "${topMotivation.label}", mentioned by ${topMotivation.count} simulated customers.`
      : "No clear motivation theme emerged.",
    objections_insight: topObjection
      ? `"${topObjection.label}" was the leading objection, raised by ${topObjection.count} simulated customers.`
      : "Few objections were raised.",
    pricing_feedback: tooExpensive
      ? `${tooExpensive.count} simulated customers (${pct(tooExpensive.share)}) found the price too expensive; price-sensitive profiles pushed back hardest.`
      : "Simulated customers did not object strongly to the price.",
    feature_insights: topFeature
      ? `${topFeature.feature} was the most requested feature, rated must-have by ${topFeature.mustHave} simulated customers.`
      : "No feature stood out.",
    weaknesses: [
      {
        title: topObjection?.label ?? "Limited appeal outside the target segment",
        detail: "This objection appeared across several segments and would need to be addressed in positioning.",
        evidence: topObjection ? `Raised by ${topObjection.count} simulated customers.` : `Average interest ${stats.interest.mean}.`,
      },
    ],
    opportunities: [
      {
        title: `Lead with ${best?.label ?? "the strongest segment"}`,
        detail: "Focus early marketing and interviews on the segment with the highest simulated interest.",
        evidence: best ? `${best.label} averaged ${best.avgInterest} interest.` : "Highest segment interest.",
      },
    ],
    final_assessment: {
      verdict,
      summary: "The simulation suggests where to look next, but it is not evidence of real demand.",
      next_steps: ["Interview real people from the strongest segment.", "Run a landing-page test with the proposed price."],
      confidence_note: "These are AI-simulated reactions from synthetic profiles. Real customers may behave differently.",
    },
  };
}

function populationPlan() {
  return {
    segments: [
      {
        key: "busy-parents",
        label: "Busy parents who cook",
        intent: "target",
        rationale: "Households with children that cook at home are the clearest fit.",
        share: 0.45,
        filter: { ageMin: 28, ageMax: 54, hasChildren: true, interestsAny: ["cooking", "parenting", "nutrition"] },
      },
      {
        key: "health-focused-young-adults",
        label: "Health-focused young adults",
        intent: "adjacent",
        rationale: "Younger adults interested in fitness and nutrition may plan meals for health reasons.",
        share: 0.2,
        filter: { ageMin: 22, ageMax: 35, interestsAny: ["fitness", "wellness", "nutrition"], occupations: ["Astronaut"] },
      },
      {
        key: "low-tech-retirees",
        label: "Low-tech retirees",
        intent: "skeptic",
        rationale: "Retirees with low tech adoption are unlikely to keep an app inventory current.",
        share: 0.2,
        filter: { ageMin: 65, employmentStatuses: ["retired"], techAdoption: ["late_majority", "laggard"] },
      },
      {
        key: "price-sensitive-students",
        label: "Price-sensitive students",
        intent: "skeptic",
        rationale: "Students with tight budgets may reject a subscription.",
        share: 0.15,
        filter: { occupations: ["Student"], priceSensitivity: ["high"] },
      },
    ],
    notes: "Mock plan",
  };
}

function profileField(prompt: string, key: string): string | null {
  const match = prompt.match(new RegExp(`^- ${key}: (.*)$`, "m"));
  return match?.[1]?.trim() ?? null;
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) / 2 ** 32;
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/** A plausible reaction derived from the profile, so results vary by customer like a real model's would. */
function customerResponse(prompt: string, system: string, schema: Record<string, unknown> | undefined) {
  const name = profileField(prompt, "occupation") ?? "Customer";
  const summary = profileField(prompt, "bio") ?? prompt;
  const age = Number(profileField(prompt, "age") ?? 40);
  const interests = (profileField(prompt, "interests") ?? "").split(", ");
  const tech = profileField(prompt, "tech adoption") ?? "early_majority";
  const priceSensitivity = profileField(prompt, "price sensitivity") ?? "medium";
  const hasChildren =
    profileField(prompt, "has children") === "yes" || /children/i.test(profileField(prompt, "lifestyle") ?? "");
  const relevant = interests.filter((i) => ["cooking", "nutrition", "parenting", "wellness", "fitness", "sustainability"].includes(i));
  const priced = !system.includes("No price has been set");

  let interest = 25 + relevant.length * 14 + (hasChildren ? 12 : 0) + (hash(summary) - 0.5) * 24;
  interest += { innovator: 15, early_adopter: 10, early_majority: 0, late_majority: -12, laggard: -22 }[tech] ?? 0;
  if (age >= 65) interest -= 10;
  if (priceSensitivity === "high") interest -= 8;
  const productInterest = clamp(interest);
  const likelihood = clamp(productInterest * 0.9 - (priceSensitivity === "high" ? 12 : 0) - (priced ? 0 : 5) - 4);
  const sentiment =
    productInterest >= 75 ? "very_positive" : productInterest >= 55 ? "positive" : productInterest >= 35 ? "neutral" : productInterest >= 15 ? "negative" : "very_negative";

  type Props = Record<string, { items?: { properties?: Record<string, { enum?: string[] }> } }>;
  const props = (schema?.properties ?? {}) as Props;
  const features = props.feature_preferences?.items?.properties?.feature?.enum ?? [];
  const questionIds = props.research_answers?.items?.properties?.question_id?.enum ?? [];

  const objections = [
    ...(priceSensitivity === "high" ? ["I watch every dollar and this feels like an extra subscription."] : []),
    ...(tech === "laggard" || tech === "late_majority" ? ["I'm not comfortable relying on an app for this."] : []),
    ...(relevant.length === 0 ? ["This isn't really a problem I have."] : []),
  ];

  return {
    product_interest: productInterest,
    purchase_likelihood: likelihood,
    perceived_value: {
      rating: productInterest >= 70 ? "high" : productInterest >= 45 ? "moderate" : productInterest >= 20 ? "low" : "very_low",
      explanation: relevant.length ? `It fits my interest in ${relevant.join(" and ")}.` : "It doesn't match how I live day to day.",
    },
    price_reaction: priced
      ? {
          reaction: priceSensitivity === "high" ? "too_expensive" : priceSensitivity === "medium" ? "expensive_but_considering" : "fair",
          willingness_to_pay: likelihood > 20 ? (priceSensitivity === "high" ? "Maybe $3 a month" : "Around $7 a month") : null,
          explanation: `With ${priceSensitivity} price sensitivity, the price is ${priceSensitivity === "low" ? "easy to justify" : "something I'd think hard about"}.`,
        }
      : {
          reaction: "no_price_given",
          willingness_to_pay: likelihood > 20 ? "A few dollars a month at most" : null,
          explanation: "No price was mentioned, so I'd need to know the cost first.",
        },
    primary_motivation: relevant.length ? `Saving time on ${relevant[0]}-related planning.` : "Little motivation; it solves a problem I don't have.",
    main_objections: objections.length ? objections : ["I'd want to try it before paying."],
    perceived_problems: relevant.length ? ["Deciding what to make for dinner during a busy week."] : [],
    feature_preferences: features.map((feature, i) => ({
      feature,
      preference: productInterest >= 60 ? (i === 0 ? "must_have" : "nice_to_have") : productInterest >= 30 ? "indifferent" : "not_wanted",
      comment: null,
    })),
    overall_reaction: {
      sentiment,
      quote:
        productInterest >= 55
          ? "Honestly, this sounds like it would make my week easier."
          : productInterest >= 35
            ? "It's a nice idea, but I'm not sure I'd stick with it."
            : "Not for me. I don't see myself using this.",
    },
    reasoning: `This ${name.toLowerCase()} is ${age}, ${tech.replace("_", " ")} with technology, has ${priceSensitivity} price sensitivity, ${hasChildren ? "has children" : "has no children"}, and ${relevant.length ? `is interested in ${relevant.join(", ")}` : "has no related interests"}.`,
    research_answers: questionIds.map((question_id) => ({
      question_id,
      answer: productInterest >= 50 ? "Yes, I could see myself doing that." : "Probably not; it's not a priority for me.",
    })),
  };
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);

  if (url.pathname === "/__mock/scenario" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)) || "{}");
    mode = body.mode ?? "ok";
    failFor = body.failFor ?? null;
    flakyEvery = body.flakyEvery ?? 0;
    delayMs = body.delayMs ?? 400;
    inventNumbers = body.inventNumbers ?? false;
    return send(res, 200, { mode, failFor, flakyEvery, delayMs, inventNumbers });
  }
  if (url.pathname === "/__mock/requests") return send(res, 200, { requests });
  if (url.pathname === "/__mock/reset" && req.method === "POST") {
    mode = "ok";
    failFor = null;
    flakyEvery = 0;
    delayMs = 400;
    customerCalls = 0;
    inventNumbers = false;
    requests.length = 0;
    return send(res, 200, { ok: true });
  }

  if (url.pathname !== "/v1/messages" || req.method !== "POST") {
    return send(res, 404, { type: "error", error: { type: "not_found_error", message: "Not found" } });
  }

  const body = JSON.parse(await readBody(req));
  const toolName: string | null = body.tool_choice?.name ?? body.tools?.[0]?.name ?? null;
  const firstUser = body.messages?.find((m: { role: string }) => m.role === "user");
  const prompt = typeof firstUser?.content === "string" ? firstUser.content : "";
  const failing =
    toolName === "record_customer_response" && failFor ? failFor.names.some((text) => prompt.includes(text)) : false;
  requests.push({ tool: toolName, apiKeyPresent: !!req.headers["x-api-key"], mode, customer: toolName === "record_customer_response" ? profileField(prompt, "bio") : null, at: new Date().toISOString() });

  if (mode === "auth_error") {
    return send(res, 401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
  }
  if (mode === "rate_limit") {
    return send(res, 429, { type: "error", error: { type: "rate_limit_error", message: "Rate limited" } }, { "retry-after": "0" });
  }
  if (mode === "error_500") {
    return send(res, 500, { type: "error", error: { type: "api_error", message: "Internal server error" } });
  }

  let input: unknown;
  if (toolName === "record_customer_response") {
    await new Promise((r) => setTimeout(r, delayMs));
    customerCalls += 1;
    if (failing && failFor?.kind === "error") {
      return send(res, 500, { type: "error", error: { type: "api_error", message: "Internal server error" } });
    }
    const system = Array.isArray(body.system) ? body.system.map((b: { text: string }) => b.text).join("\n") : String(body.system ?? "");
    const response = customerResponse(prompt, system, body.tools?.[0]?.input_schema);
    const invalid =
      mode === "invalid_output" ||
      (failing && failFor?.kind === "invalid") ||
      (flakyEvery > 0 && customerCalls % flakyEvery === 0 && body.messages.length === 1);
    input = invalid ? { ...response, product_interest: 150, research_answers: [] } : response;
  } else if (mode === "invalid_output") {
    input = { productDescription: 42, segments: "not-a-list" };
  } else if (toolName === "record_business_idea_analysis") {
    input = analysisFor(prompt);
  } else if (toolName === "record_population_plan") {
    input = populationPlan();
  } else if (toolName === "record_report_themes") {
    input = reportThemes();
  } else if (toolName === "record_theme_assignments") {
    input = themeAssignments(prompt, body.tools?.[0]?.input_schema);
  } else if (toolName === "record_research_report") {
    input = researchReport(prompt, body.tools?.[0]?.input_schema, inventNumbers && body.messages.length === 1);
  } else {
    input = {};
  }

  if (toolName !== "record_customer_response") await new Promise((r) => setTimeout(r, 400));
  send(res, 200, {
    id: `msg_mock_${Date.now()}`,
    type: "message",
    role: "assistant",
    model: body.model,
    content: [{ type: "tool_use", id: `toolu_mock_${Date.now()}`, name: toolName, input }],
    stop_reason: "tool_use",
    stop_sequence: null,
    usage: { input_tokens: Math.ceil(prompt.length / 4), output_tokens: 600 },
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Mock Anthropic API listening on http://127.0.0.1:${PORT}`);
});
