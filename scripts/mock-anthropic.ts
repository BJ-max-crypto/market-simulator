/**
 * A local stand-in for the Anthropic Messages API, for end-to-end tests
 * without a real API key. Point the app at it with
 * ANTHROPIC_BASE_URL=http://127.0.0.1:4010 and run `npm run mock:anthropic`.
 *
 * Control endpoints:
 *   POST /__mock/scenario {"mode": "ok" | "error_500" | "rate_limit" | "auth_error" | "invalid_output"}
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
const requests: { tool: string | null; apiKeyPresent: boolean; mode: Mode; at: string }[] = [];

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
  const mentionsMeals = /meal|dinner|recipe|cook|fridge|grocer/i.test(description);
  const amountMatch = pricing?.match(/(\d+(?:\.\d+)?)/);

  return {
    productName: productName ?? "MealMate",
    productDescription: description.length > 300 ? `${description.slice(0, 297)}...` : description,
    industry: mentionsMeals ? "Food technology" : null,
    targetMarket: {
      summary: targetCustomer ?? "Busy households that cook at home",
      basis: "stated",
      segments: targetCustomer
        ? [{ name: "Primary customer", description: targetCustomer, basis: "stated" }]
        : [{ name: "Home cooks", description: "People who cook at home several nights a week", basis: "stated" }],
    },
    customerProblem: mentionsMeals ? "Deciding what to cook each night takes time and leads to food waste." : null,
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
    missingInformation: [],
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
        filter: { employmentStatuses: ["retired"], techAdoption: ["late_majority", "laggard"] },
      },
      {
        key: "price-sensitive-students",
        label: "Price-sensitive students",
        intent: "skeptic",
        rationale: "Students with tight budgets may reject a subscription.",
        share: 0.15,
        filter: { employmentStatuses: ["student"], priceSensitivity: ["high"] },
      },
    ],
    notes: "Mock plan",
  };
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);

  if (url.pathname === "/__mock/scenario" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)) || "{}");
    mode = body.mode ?? "ok";
    return send(res, 200, { mode });
  }
  if (url.pathname === "/__mock/requests") return send(res, 200, { requests });
  if (url.pathname === "/__mock/reset" && req.method === "POST") {
    mode = "ok";
    requests.length = 0;
    return send(res, 200, { ok: true });
  }

  if (url.pathname !== "/v1/messages" || req.method !== "POST") {
    return send(res, 404, { type: "error", error: { type: "not_found_error", message: "Not found" } });
  }

  const body = JSON.parse(await readBody(req));
  const toolName: string | null = body.tool_choice?.name ?? body.tools?.[0]?.name ?? null;
  requests.push({ tool: toolName, apiKeyPresent: !!req.headers["x-api-key"], mode, at: new Date().toISOString() });

  if (mode === "auth_error") {
    return send(res, 401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
  }
  if (mode === "rate_limit") {
    return send(res, 429, { type: "error", error: { type: "rate_limit_error", message: "Rate limited" } }, { "retry-after": "0" });
  }
  if (mode === "error_500") {
    return send(res, 500, { type: "error", error: { type: "api_error", message: "Internal server error" } });
  }

  const firstUser = body.messages?.find((m: { role: string }) => m.role === "user");
  const prompt = typeof firstUser?.content === "string" ? firstUser.content : "";
  let input: unknown;
  if (mode === "invalid_output") {
    input = { productDescription: 42, segments: "not-a-list" };
  } else if (toolName === "record_business_idea_analysis") {
    input = analysisFor(prompt);
  } else if (toolName === "record_population_plan") {
    input = populationPlan();
  } else {
    input = {};
  }

  await new Promise((r) => setTimeout(r, 400));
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
