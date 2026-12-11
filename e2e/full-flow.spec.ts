import { expect, test, type Page } from "@playwright/test";
import {
  clickVisibly,
  fillVisibly,
  installCursor,
  mockRequestCount,
  point,
  setMockMode,
  sql,
  sqlError,
  sqlValue,
} from "./helpers";

const AUTH_FILE = "test-results/.auth/user.json";
const EMAIL = `founder+${Date.now()}@example.com`;
const PASSWORD = "correct-horse-battery";

const IDEA =
  "A mobile app that plans a week of healthy dinners from what's already in your fridge, then orders only the missing ingredients for delivery.";

const state: {
  projectId?: string;
  userId?: string;
  missingInfoSimulationId?: string;
  simulationId?: string;
  analysisId?: string;
} = {};

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await installCursor(page);
  await setMockMode("ok");
});

async function openNewIdea(page: Page) {
  await page.goto(`/workspace/projects/${state.projectId}/ideas/new`);
  await expect(page.getByRole("heading", { name: /idea/i }).first()).toBeVisible();
}

test.describe("account", () => {
  test("sign up and create a project", async ({ page }) => {
    await page.goto("/workspace/projects");
    await expect(page).toHaveURL(/\/login\?next=%2Fprojects/);

    await clickVisibly(page.getByRole("button", { name: "Create an account" }));
    await fillVisibly(page.getByLabel("Email"), EMAIL);
    await fillVisibly(page.getByLabel("Password"), PASSWORD);
    await clickVisibly(page.getByRole("button", { name: "Create account" }));
    await expect(page).toHaveURL(/\/projects$/);

    await fillVisibly(page.getByLabel("Project name"), "Meal planning research");
    await clickVisibly(page.getByRole("button", { name: "Create project" }));
    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: "Meal planning research" })).toBeVisible();

    state.projectId = page.url().split("/").pop();
    state.userId = sqlValue(`select id from auth.users where email = '${EMAIL}'`);
    expect(sqlValue(`select user_id from public.projects where id = '${state.projectId}'`)).toBe(state.userId);

    await page.context().storageState({ path: AUTH_FILE });
  });
});

test.describe("business idea analyzer", () => {
  test.use({ storageState: AUTH_FILE });

  test("rejects invalid input without calling Claude", async ({ page }) => {
    const before = await mockRequestCount();
    await openNewIdea(page);

    await clickVisibly(page.getByRole("button", { name: "Analyze idea" }));
    await expect(page.getByText("Describe your idea in at least 30 characters.")).toBeVisible();

    await expect(page.getByText("Give your idea a name.")).toBeVisible();
    await expect(page.getByText("Enter a proposed price, e.g. $9.99/month.")).toBeVisible();

    await fillVisibly(page.getByLabel("Business description"), "Supercalifragilisticexpialidocious mealplanning");
    await clickVisibly(page.getByRole("button", { name: "Analyze idea" }));
    await expect(page.getByText("Describe your idea in at least a full sentence.")).toBeVisible();

    const api = await page.request.post("/workspace/api/analyses", {
      data: { projectId: state.projectId, input: { description: "too short" } },
    });
    expect(api.status()).toBe(400);
    const body = await api.json();
    expect(body.error.code).toBe("invalid_request");
    expect(body.error.details.fieldErrors[0].path).toBe("input.description");

    const notUuid = await page.request.post("/workspace/api/analyses", { data: { projectId: "nope", input: { description: IDEA } } });
    expect(notUuid.status()).toBe(400);

    expect(await mockRequestCount()).toBe(before);
    expect(sqlValue(`select count(*) from public.simulations where project_id = '${state.projectId}'`)).toBe("0");
  });

  test("shows AI errors, keeps the input, and saves nothing", async ({ page }) => {
    await openNewIdea(page);
    await fillVisibly(page.getByLabel("Business name"), "FridgeChef");
    await fillVisibly(page.getByLabel("Business description"), IDEA);
    await fillVisibly(page.getByLabel("Problem being solved"), "Deciding what to cook every night takes time.");
    await fillVisibly(page.getByLabel("Target customer"), "Busy parents");
    await fillVisibly(page.getByLabel("Proposed price"), "$9.99/month");

    const cases: { mode: "error_500" | "rate_limit" | "auth_error" | "invalid_output"; message: RegExp }[] = [
      { mode: "error_500", message: /The AI service returned an error/ },
      { mode: "rate_limit", message: /The AI service is busy/ },
      { mode: "auth_error", message: /rejected the server's API key/ },
      { mode: "invalid_output", message: /./ },
    ];
    for (const c of cases) {
      await setMockMode(c.mode);
      const response = page.waitForResponse((r) => r.url().endsWith("/workspace/api/analyses") && r.request().method() === "POST");
      await clickVisibly(page.getByRole("button", { name: /Analyze idea|Try again/ }).last());
      const res = await response;
      expect(res.status()).toBeGreaterThanOrEqual(429);
      const alert = page.getByRole("alert").filter({ hasText: "Analysis failed" });
      await expect(alert).toBeVisible();
      await expect(alert).toContainText(c.message);
      await expect(alert).toContainText("Your input has been kept.");
      await expect(page.getByLabel("Business description")).toHaveValue(IDEA);
      await expect(page.getByLabel("Proposed price")).toHaveValue("$9.99/month");
      const code = (await res.json()).error.code;
      expect(code).toBe(
        { error_500: "ai_unavailable", rate_limit: "ai_rate_limited", auth_error: "ai_not_configured", invalid_output: "ai_invalid_output" }[c.mode],
      );
      await page.waitForTimeout(600);
    }

    expect(sqlValue(`select count(*) from public.simulations where project_id = '${state.projectId}'`)).toBe("0");
    expect(sqlValue(`select count(*) from public.business_idea_analyses where project_id = '${state.projectId}'`)).toBe("0");
  });

  test("flags missing information instead of inventing it", async ({ page }) => {
    // The form requires name, problem, customer and price, but the API accepts a bare description, so the guard is still tested.
    const res = await page.request.post("/workspace/api/analyses", { data: { projectId: state.projectId, input: { description: IDEA } } });
    expect(res.status()).toBe(201);
    state.missingInfoSimulationId = (await res.json()).simulationId;
    await page.goto(`/workspace/simulations/${state.missingInfoSimulationId}/analysis`);

    const missing = page.getByRole("status").filter({ hasText: "Some information wasn't provided" });
    await expect(missing).toBeVisible();
    await expect(missing).toContainText("Pricing:");
    await expect(missing).toContainText("Target market:");
    await expect(missing).toContainText("Product name:");

    // The mock model invented "MealMate", "$14.99/month" and a "stated" market; the guard removed them.
    await expect(page.locator("#productName:visible")).toHaveValue("");
    await point(page.getByText("Not provided. No price has been assumed."));
    await expect(page.locator("#pricingSummary:visible")).toHaveValue("");
    await expect(page.locator("#pricingAmount:visible")).toHaveValue("");
    await expect(page.locator("#targetBasis:visible")).toHaveValue("inferred");
    await point(page.getByText("Inferred from your idea. Treat as an assumption until validated."));

    const [row] = sql(
      `select analysis->>'productName', analysis->'proposedPricing'->>'stated', analysis->'proposedPricing'->>'amount',
              analysis->'targetMarket'->>'basis', analysis->'targetMarket'->'segments'->0->>'basis', status
       from public.business_idea_analyses where simulation_id = '${state.missingInfoSimulationId}'`,
    );
    expect(row).toEqual(["", "false", "", "inferred", "inferred", "draft"]);
  });

  test("successful analysis can be edited, saved and confirmed", async ({ page }) => {
    await openNewIdea(page);
    await fillVisibly(page.getByLabel("Business description"), IDEA);
    await fillVisibly(page.getByLabel("Business name"), "FridgeChef");
    await fillVisibly(page.getByLabel("Problem being solved"), "Deciding what to cook every night takes time, and food goes to waste.");
    await fillVisibly(page.getByLabel("Proposed price"), "$9.99/month");
    await fillVisibly(page.getByLabel("Target customer"), "Busy parents in US suburbs who cook most nights");
    await fillVisibly(page.getByLabel("Additional context"), "Pre-launch, two founders.");
    await clickVisibly(page.getByRole("button", { name: "Analyze idea" }));
    await expect(page).toHaveURL(/\/simulations\/[0-9a-f-]{36}\/analysis$/, { timeout: 60_000 });
    state.simulationId = page.url().split("/").at(-2);
    state.analysisId = sqlValue(`select id from public.business_idea_analyses where simulation_id = '${state.simulationId}'`);

    await expect(page.getByText("Some information wasn't provided")).toHaveCount(0);
    await expect(page.locator("#productName:visible")).toHaveValue("FridgeChef");
    await expect(page.locator("#pricingSummary:visible")).toHaveValue("$9.99/month");
    await expect(page.locator("#pricingAmount:visible")).toHaveValue("9.99");
    await expect(page.locator("#targetBasis:visible")).toHaveValue("stated");
    await expect(page.getByLabel("Competitor 1 name")).toHaveValue("Mealime");

    await fillVisibly(page.getByLabel("Feature 1 name"), "Smart fridge inventory");
    await clickVisibly(page.getByRole("button", { name: "Add competitor" }));
    await fillVisibly(page.getByLabel("Competitor 3 name"), "Supercook");
    await fillVisibly(page.getByLabel("Competitor 3 rationale"), "Free recipe search by ingredients on hand");
    await expect(page.getByText("Unsaved changes")).toBeVisible();
    await clickVisibly(page.getByRole("button", { name: "Save changes" }));
    await expect(page.getByText("Changes saved.")).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Feature 1 name")).toHaveValue("Smart fridge inventory");
    await expect(page.getByLabel("Competitor 3 name")).toHaveValue("Supercook");
    const [row] = sql(
      `select edited_analysis->'features'->0->>'name', edited_analysis->'competitors'->2->>'name', analysis->'features'->0->>'name'
       from public.business_idea_analyses where id = '${state.analysisId}'`,
    );
    expect(row).toEqual(["Smart fridge inventory", "Supercook", "Fridge inventory"]);

    const handoff = await page.request.get(`/workspace/api/analyses/${state.analysisId}/retrieval-request`);
    expect(handoff.status()).toBe(200);
    expect((await handoff.json()).retrievalRequest.simulationId).toBe(state.simulationId);

    await clickVisibly(page.getByRole("button", { name: "Confirm and select customers" }));
    await expect(page).toHaveURL(new RegExp(`/simulations/${state.simulationId}/population$`));
    expect(sqlValue(`select status from public.business_idea_analyses where id = '${state.analysisId}'`)).toBe("confirmed");
    // The customer database has a single population, so selection starts without a picker.
    await expect(page.getByRole("heading", { name: "Choose a customer population" })).toHaveCount(0);
    await expect(page.getByTestId("selected-count")).toContainText("100", { timeout: 60_000 });
    // The planner proposed an occupation that doesn't exist in the customer database; it was dropped, not used.
    await expect(page.getByText(/Astronaut/).first()).toBeVisible();
  });

  test("API keys are never sent to the browser", async ({ page }) => {
    await page.goto(`/workspace/simulations/${state.simulationId}/analysis`);
    const scripts = await page.locator("script[src]").evaluateAll((els) => els.map((e) => (e as HTMLScriptElement).src));
    const html = await page.content();
    let bundle = html;
    for (const src of scripts) bundle += await (await page.request.get(src)).text();
    expect(scripts.length).toBeGreaterThan(0);
    expect(bundle).not.toContain(process.env.ANTHROPIC_API_KEY ?? "mock-key-for-local-testing");
    expect(bundle).not.toContain("ANTHROPIC_API_KEY");
  });
});

test.describe("population selection", () => {
  test.use({ storageState: AUTH_FILE });

  test("auto-selected a mixed population with a demographic breakdown", async ({ page }) => {
    await page.goto(`/workspace/simulations/${state.simulationId}/population`);
    await expect(page.getByText("Choosing customer segments from your analysis…")).toHaveCount(0);
    await expect(page.getByTestId("selected-count")).toContainText("100", { timeout: 60_000 });
    await expect(page.getByTestId("selected-count")).toContainText("/ 100 customers selected");

    await expect(page.getByTestId("segment-busy-parents")).toBeVisible();
    await expect(page.getByTestId("segment-low-tech-retirees")).toBeVisible();
    await expect(page.getByTestId("segment-price-sensitive-students")).toBeVisible();
    await point(page.getByTestId("segment-low-tech-retirees"));
    await expect(page.getByText(/Non-target share: \d+%/)).toBeVisible();
    const breakdown = page.getByText("Demographic breakdown");
    await point(breakdown);
    await expect(page.getByText(/^100 customers · median age \d+/)).toBeVisible();
    for (const group of ["Purchase likelihood", "Age", "Region", "Annual income", "Occupation", "Price sensitivity", "Source population"]) {
      await expect(page.getByText(group, { exact: true }).first()).toBeVisible();
    }
    // Attributes the imported customer table doesn't record are left out rather than shown as empty bars.
    for (const group of ["Country", "Industry", "Children"]) {
      await expect(page.getByText(group, { exact: true })).toHaveCount(0);
    }
    await page.waitForTimeout(800);
    await expect(page.getByTestId("members-table").locator("tbody tr")).toHaveCount(50);
    await point(page.getByTestId("members-table"));

    const sid = state.simulationId;
    const [counts] = sql(
      `select count(*), count(distinct m.customer_id), count(*) filter (where p.id is null),
              count(distinct m.intent), bool_or(m.intent in ('skeptic','baseline'))
       from public.population_selection_members m
       left join public.customer_profiles p on p.id = m.customer_id and p.population_id = m.population_id
       where m.simulation_id = '${sid}'`,
    );
    expect(counts).toEqual(["100", "100", "0", expect.any(String), "t"]);
    expect(Number(counts[3])).toBeGreaterThanOrEqual(3);
    expect(sqlValue(`select count(*) from public.customer_profiles`)).toBe("1200");
    const [sel] = sql(
      `select requested_size, selected_count, algorithm_version, jsonb_array_length(criteria->'segments'), status, revision
       from public.population_selections where simulation_id = '${sid}'`,
    );
    expect(sel).toEqual(["100", "100", "stratified-seeded-v1", "4", "draft", "1"]);
  });

  test("adjusts size and segments, and enforces the non-target minimum", async ({ page }) => {
    await page.goto(`/workspace/simulations/${state.simulationId}/population`);
    await expect(page.getByTestId("selected-count")).toContainText("100");

    await clickVisibly(page.getByRole("button", { name: "250", exact: true }));
    await expect(page.getByText("You have unapplied changes.")).toBeVisible();

    const nonTarget = ["health-focused-young-adults", "low-tech-retirees", "price-sensitive-students"];
    for (const key of nonTarget) {
      const slider = page.getByTestId(`segment-${key}`).getByRole("slider");
      await point(slider);
      await slider.fill("0");
    }
    const mixAlert = page.getByText(/At least 15% must come from adjacent, skeptic, or general-population segments/);
    await expect(mixAlert).toBeVisible();
    await expect(page.getByRole("button", { name: "Apply and re-select" })).toBeDisabled();

    const blocked = await page.request.post(`/workspace/api/simulations/${state.simulationId}/population`, {
      data: {
        size: 50,
        criteria: {
          segments: [{ key: "only-target", label: "Only target", intent: "target", rationale: "x", share: 1, filter: {} }],
          notes: null,
        },
      },
    });
    expect(blocked.status()).toBe(400);

    for (const [key, value] of [
      ["low-tech-retirees", "20"],
      ["price-sensitive-students", "15"],
    ] as const) {
      const slider = page.getByTestId(`segment-${key}`).getByRole("slider");
      await point(slider);
      await slider.fill(value);
    }
    await expect(mixAlert).toHaveCount(0);

    const retirees = page.getByTestId("segment-low-tech-retirees");
    await clickVisibly(retirees.getByRole("button", { name: "Edit criteria" }));
    await fillVisibly(retirees.getByLabel("Min age"), "65");
    await expect(retirees.getByText(/matching customers/)).toBeVisible();

    await clickVisibly(page.getByTestId("segment-health-focused-young-adults").getByRole("button", { name: "Remove segment" }));
    await expect(page.getByTestId("segment-health-focused-young-adults")).toHaveCount(0);

    await clickVisibly(page.getByRole("button", { name: "Apply and re-select" }));
    await expect(page.getByTestId("selected-count")).toContainText("250", { timeout: 60_000 });
    await expect(page.getByText("revision 2")).toBeVisible();
    await expect(page.getByText("Selection matches these criteria.")).toBeVisible();

    const [row] = sql(
      `select s.requested_size, s.selected_count, s.revision, jsonb_array_length(s.criteria->'segments'),
              (select count(distinct customer_id) from public.population_selection_members where selection_id = s.id),
              (select bool_and(p.age >= 65) from public.population_selection_members m join public.customer_profiles p on p.id = m.customer_id
                 where m.selection_id = s.id and m.segment_key = 'low-tech-retirees')
       from public.population_selections s where s.simulation_id = '${state.simulationId}'`,
    );
    expect(row).toEqual(["250", "250", "2", "3", "250", "t"]);
  });

  test("database prevents duplicate customers within a simulation", async () => {
    const [member] = sql(
      `select selection_id, simulation_id, customer_id, population_id from public.population_selection_members
       where simulation_id = '${state.simulationId}' limit 1`,
    );
    const error = sqlError(
      `insert into public.population_selection_members (selection_id, simulation_id, customer_id, population_id, segment_key, intent, position)
       values ('${member[0]}', '${member[1]}', '${member[2]}', '${member[3]}', 'dup', 'target', 9999)`,
    );
    expect(error).toMatch(/duplicate key value violates unique constraint/);
  });

  test("verifies reproducibility and confirms the population", async ({ page }) => {
    await page.goto(`/workspace/simulations/${state.simulationId}/population`);
    await expect(page.getByTestId("selected-count")).toContainText("250");

    await clickVisibly(page.getByRole("button", { name: "Verify reproducibility" }));
    await expect(page.getByTestId("verification-result")).toHaveText(
      "Reproduced exactly: 250/250 customers in the same order.",
    );

    await clickVisibly(page.getByRole("button", { name: "Confirm population" }));
    await expect(page.getByText("Confirmed · ready for simulation")).toBeVisible();
    await expect(page.getByRole("link", { name: "Continue to simulation" })).toBeVisible();

    expect(sqlValue(`select status from public.population_selections where simulation_id = '${state.simulationId}'`)).toBe("confirmed");
    expect(sqlValue(`select status from public.simulations where id = '${state.simulationId}'`)).toBe("population_selected");

    await page.reload();
    await expect(page.getByTestId("selected-count")).toContainText("250");
    await expect(page.getByText("Confirmed · ready for simulation")).toBeVisible();

    await page.goto(`/workspace/projects/${state.projectId}`);
    await expect(page.getByText("250 customers selected")).toBeVisible();
    await point(page.getByText("FridgeChef"));
  });

  test("falls back to a general sample when the AI planner fails", async ({ page }) => {
    const analysisId = sqlValue(
      `select id from public.business_idea_analyses where simulation_id = '${state.missingInfoSimulationId}'`,
    );
    await page.goto(`/workspace/simulations/${state.missingInfoSimulationId}/analysis`);
    const blocked = await page.request.post(`/workspace/api/simulations/${state.missingInfoSimulationId}/population`, {
      data: { size: 50, criteria: { segments: [{ key: "a", label: "A", intent: "baseline", rationale: "x", share: 1, filter: {} }], notes: null } },
    });
    expect(blocked.status()).toBe(409);

    const confirmed = await page.request.get(`/workspace/api/analyses/${analysisId}`);
    const { analysis } = await confirmed.json();
    const res = await page.request.patch(`/workspace/api/analyses/${analysisId}`, {
      data: { analysis: analysis.edited_analysis ?? analysis.analysis, confirm: true },
    });
    expect(res.status()).toBe(200);

    await setMockMode("error_500");
    await page.goto(`/workspace/simulations/${state.missingInfoSimulationId}/population`);
    await expect(page.getByText("Couldn't plan the population")).toBeVisible({ timeout: 30_000 });
    await setMockMode("ok");
    await clickVisibly(page.getByRole("button", { name: "Start from a general sample" }));
    await expect(page.getByTestId("selected-count")).toContainText("100", { timeout: 60_000 });
    await expect(page.getByTestId("segment-general-population")).toBeVisible();

    const otherSim = state.simulationId;
    const overlap = sqlValue(
      `select count(*) from public.population_selection_members a
       join public.population_selection_members b on a.customer_id = b.customer_id
       where a.simulation_id = '${state.missingInfoSimulationId}' and b.simulation_id = '${otherSim}'`,
    );
    // Customers may appear in different simulations; uniqueness is per simulation.
    expect(Number(overlap)).toBeGreaterThanOrEqual(0);
    expect(
      sqlValue(
        `select count(*) = count(distinct customer_id) from public.population_selection_members where simulation_id = '${state.missingInfoSimulationId}'`,
      ),
    ).toBe("t");
  });
});
