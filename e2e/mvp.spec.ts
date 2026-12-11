import { expect, test, type Page } from "@playwright/test";
import { clickVisibly, fillVisibly, installCursor, MOCK_URL, point, sql, sqlValue } from "./helpers";

/**
 * The MVP flow end to end through the UI: dashboard, new simulation,
 * analysis review, population choice, simulation, research report, history
 * and settings. Runs against local Supabase and the mock Claude server.
 */

const AUTH_FILE = "test-results/.auth/mvp-user.json";
const EMAIL = `mvp+${Date.now()}@example.com`;
const PASSWORD = "correct-horse-battery";
const SIZE = 50;
const IDEA = {
  name: "FridgeChef",
  description:
    "A mobile app that plans a week of healthy dinners from what's already in your fridge, then orders only the missing ingredients for delivery.",
  problem: "Deciding what to cook every night takes time, and half the groceries end up thrown away.",
  target: "Busy parents who cook at home most nights",
  price: "$9.99/month",
};

const state: { simulationId?: string; userId?: string; populationId?: string; populationName?: string; checksum?: string } = {};

const profilesChecksum = () =>
  sqlValue("select md5(string_agg(row_to_json(c)::text, '' order by id)) from public.customer_profiles c");

async function mockRequests(): Promise<{ tool: string | null }[]> {
  const res = await fetch(`${MOCK_URL}/__mock/requests`);
  return ((await res.json()) as { requests: { tool: string | null }[] }).requests;
}

async function setScenario(scenario: Record<string, unknown>) {
  const res = await fetch(`${MOCK_URL}/__mock/scenario`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "ok", delayMs: 40, ...scenario }),
  });
  expect(res.ok).toBe(true);
}

async function nav(page: Page, name: string) {
  // The sidebar and the mobile bar share a label; only the one visible at this viewport is in the accessibility tree.
  await clickVisibly(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true }));
}

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await installCursor(page);
});

test.describe("signed in", () => {
  test("signs up and lands on an empty dashboard with navigation", async ({ page }) => {
    await fetch(`${MOCK_URL}/__mock/reset`, { method: "POST" });
    await setScenario({});
    state.checksum = profilesChecksum();

    await page.goto("/workspace/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
    await clickVisibly(page.getByRole("button", { name: "Create an account" }));
    await fillVisibly(page.getByLabel("Email"), EMAIL);
    await fillVisibly(page.getByLabel("Password"), PASSWORD);
    await clickVisibly(page.getByRole("button", { name: "Create account" }));
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.context().storageState({ path: AUTH_FILE });
    state.userId = sqlValue(`select id from auth.users where email = '${EMAIL}'`);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Welcome back, ${EMAIL.split("@")[0]}`);
    const navLinks = page.getByRole("navigation", { name: "Main" }).getByRole("link");
    await expect(navLinks).toHaveText(["Dashboard", "New Simulation", "Previous Simulations", "Settings"]);
    await expect(page.getByTestId("stat-simulations")).toContainText("0");
    await point(page.getByText("No simulations yet"));
  });
});

test.describe("simulation flow", () => {
  test.use({ storageState: AUTH_FILE });

  test("new simulation validates the form, then Claude's analysis is shown for review", async ({ page }) => {
    await page.goto("/workspace/dashboard");
    await nav(page, "New Simulation");
    await expect(page).toHaveURL(/\/simulations\/new$/);
    await expect(page.getByRole("list", { name: "Progress" }).getByRole("listitem")).toHaveText(["1Idea", "2Analysis", "3Population", "4Simulation", "5Report"]);

    const before = (await mockRequests()).length;
    await clickVisibly(page.getByRole("button", { name: "Analyze idea" }));
    await expect(page.getByText("Give your idea a name.")).toBeVisible();
    await expect(page.getByText("Describe the problem it solves.")).toBeVisible();
    await expect(page.getByText("Enter a proposed price, e.g. $9.99/month.")).toBeVisible();
    expect((await mockRequests()).length).toBe(before);

    await fillVisibly(page.getByLabel("Business name"), IDEA.name);
    await fillVisibly(page.getByLabel("Business description"), IDEA.description);
    await fillVisibly(page.getByLabel("Problem being solved"), IDEA.problem);
    await fillVisibly(page.getByLabel("Target customer"), IDEA.target);
    await fillVisibly(page.getByLabel("Proposed price"), IDEA.price);
    await fillVisibly(page.getByLabel(/Additional context/), "Pre-launch, no users yet.");

    // A double click must not create two simulations.
    await page.getByRole("button", { name: "Analyze idea" }).dblclick();
    await expect(page).toHaveURL(/\/simulations\/[0-9a-f-]{36}\/analysis$/, { timeout: 60_000 });
    state.simulationId = page.url().split("/").at(-2);
    expect(sqlValue(`select count(*) from public.simulations where user_id = '${state.userId}'`)).toBe("1");
    expect((await mockRequests()).filter((r) => r.tool === "record_business_idea_analysis")).toHaveLength(1);

    const summary = page.getByTestId("analysis-summary");
    await expect(summary).toContainText("Meal planning app");
    await expect(summary).toContainText("Food technology");
    await expect(summary).toContainText(IDEA.price);
    await point(summary);
    await expect(page.getByLabel("Product category")).toHaveValue("Meal planning app");
    await expect(page.getByLabel("Customer problem")).toHaveValue(IDEA.problem);
    await expect(page.getByRole("heading", { name: "Key features" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Questions customers should evaluate" })).toBeVisible();
    await expect(page.getByLabel("Weakness 1", { exact: true })).toHaveValue(/fridge inventory current/);
    await point(page.getByLabel("Weakness 1", { exact: true }));
    expect(sqlValue(`select input->>'problem' from public.business_idea_analyses where simulation_id = '${state.simulationId}'`)).toBe(IDEA.problem);

    await clickVisibly(page.getByRole("button", { name: "Confirm and select customers" }));
    await expect(page).toHaveURL(new RegExp(`/simulations/${state.simulationId}/population$`));
  });

  test("population step reads the imported customers and samples a representative mix", async ({ page }) => {
    await page.goto(`/workspace/simulations/${state.simulationId}/population`);
    const [populationId, populationName, populationCount] = sql(
      "select p.id, p.name, count(c.*) from public.customer_populations p join public.customer_profiles c on c.population_id = p.id group by 1, 2",
    )[0];
    expect(populationCount, "every imported row is readable through the view").toBe(sqlValue("select count(*) from public.populations where coalesce(customer_id, '') <> ''"));
    state.populationId = populationId;
    state.populationName = populationName;

    // With a single population there is nothing to choose, so customers are selected straight away.
    await expect(page.getByRole("radiogroup", { name: "Customer population" })).toHaveCount(0);
    await expect(page.getByTestId("selected-count")).toContainText("100", { timeout: 60_000 });
    const scope = page.getByLabel("Customer population");
    await expect(scope).toHaveValue(populationId);
    await expect(scope.locator("option:checked")).toHaveText(`${populationName} (${Number(populationCount).toLocaleString("en-US")} customers)`);
    await clickVisibly(page.getByRole("button", { name: "50", exact: true }));
    await clickVisibly(page.getByRole("button", { name: "Apply and re-select" }));
    await expect(page.getByTestId("selected-count")).toContainText(`${SIZE} / ${SIZE} customers selected`, { timeout: 60_000 });

    const members = sql(
      `select m.population_id, m.intent, count(*) from public.population_selection_members m where m.simulation_id = '${state.simulationId}' group by 1, 2`,
    );
    expect(members.every(([pid]) => pid === populationId)).toBe(true);
    expect(members.reduce((sum, [, , n]) => sum + Number(n), 0)).toBe(SIZE);
    // A representative sample includes people who probably aren't interested.
    expect(members.some(([, intent]) => intent === "skeptic" || intent === "baseline")).toBe(true);
    expect(
      sqlValue(
        `select count(*) from public.population_selection_members m where m.simulation_id = '${state.simulationId}'
         and not exists (select 1 from public.populations p where md5('customer:' || p.customer_id)::uuid = m.customer_id)`,
      ),
      "every member is one of the imported customer rows",
    ).toBe("0");

    await clickVisibly(page.getByRole("button", { name: "Confirm population" }));
    await expect(page.getByText("Confirmed · ready for simulation")).toBeVisible();
    await clickVisibly(page.getByRole("link", { name: "Continue to simulation" }));
    await expect(page).toHaveURL(new RegExp(`/simulations/${state.simulationId}/simulation$`));
  });

  test("simulation runs every customer and links to the report", async ({ page }) => {
    await page.goto(`/workspace/simulations/${state.simulationId}/simulation`);
    await clickVisibly(page.getByRole("button", { name: "Start simulation" }));
    await expect(page.getByTestId("run-status")).toContainText("Completed", { timeout: 90_000 });
    await expect(page.getByTestId("sim-progress")).toContainText(`${SIZE} / ${SIZE}`);
    expect(sqlValue(`select count(*) from public.simulation_responses where simulation_id = '${state.simulationId}'`)).toBe(`${SIZE}`);
    expect(sqlValue(`select count(distinct population_id) from public.simulation_responses where simulation_id = '${state.simulationId}'`)).toBe("1");
    await clickVisibly(page.getByRole("link", { name: "View research report" }));
    await expect(page).toHaveURL(new RegExp(`/simulations/${state.simulationId}/report$`));
  });

  test("report is generated, labelled synthetic, and its numbers match the database", async ({ page }) => {
    await page.goto(`/workspace/simulations/${state.simulationId}/report`);
    const report = page.getByTestId("report");
    await expect(report).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText("AI-generated simulation", { exact: true })).toBeVisible();
    await expect(page.getByText(/not real customer research and does not prove market demand/)).toBeVisible();

    const sid = state.simulationId;
    const [count, avgInterest, avgLikelihood, interested, likely] = sql(
      `select count(*), round(avg(product_interest), 1), round(avg(purchase_likelihood), 1),
              count(*) filter (where product_interest >= 60), count(*) filter (where purchase_likelihood >= 60)
         from public.simulation_responses where simulation_id = '${sid}'`,
    )[0];
    await expect(page.getByTestId("kpi-responses")).toContainText(count);
    await expect(page.getByTestId("kpi-interest")).toContainText(String(Number(avgInterest)));
    await expect(page.getByTestId("kpi-likelihood")).toContainText(String(Number(avgLikelihood)));
    await expect(page.getByTestId("kpi-interested")).toContainText(`${interested} scored 60+ interest`);
    await expect(page.getByTestId("kpi-likely")).toContainText(`${likely} scored 60+ likelihood`);
    await point(page.getByTestId("kpi-interest"));

    const segments = page.getByTestId("report-segments");
    for (const [key, n] of sql(`select segment_key, count(*) from public.simulation_responses where simulation_id = '${sid}' group by 1`)) {
      const label = sqlValue(
        `select s->>'label' from public.population_selections, jsonb_array_elements(criteria->'segments') s where simulation_id = '${sid}' and s->>'key' = '${key}'`,
      ) || "Backfill (general population)";
      await expect(segments.getByRole("row").filter({ hasText: label }).getByRole("cell").nth(1)).toHaveText(n);
    }
    await point(segments);

    const tooExpensive = sqlValue(`select count(*) from public.simulation_responses where simulation_id = '${sid}' and price_reaction->>'reaction' = 'too_expensive'`);
    await expect(page.getByTestId("report-pricing")).toContainText(`Too expensive${tooExpensive} ·`);
    await expect(page.getByTestId("report-motivations")).toContainText("Saves time on weekly meal planning");
    await expect(page.getByTestId("report-objections")).toContainText(/of 50/);
    await expect(page.getByTestId("report-features")).toContainText("Fridge inventory");
    await expect(page.getByTestId("report-verdict")).toHaveText(/Strong signal|Promising|Mixed|Weak signal/);
    await point(page.getByTestId("report-assessment"));
    await expect(page.getByTestId("report-methodology")).toContainText("Every number in this report was computed by the application");

    const stored = sql(`select status, response_count, is_synthetic, (statistics->>'responseCount') from public.research_reports where simulation_id = '${sid}'`)[0];
    expect(stored).toEqual(["ready", count, "t", count]);
    expect(sqlValue(`select status from public.simulations where id = '${sid}'`)).toBe("report_ready");
  });

  test("a narrative citing invented numbers is rejected and corrected", async ({ page }) => {
    await page.goto(`/workspace/simulations/${state.simulationId}/report`);
    await expect(page.getByTestId("report")).toBeVisible();
    await setScenario({ inventNumbers: true });
    const before = (await mockRequests()).filter((r) => r.tool === "record_research_report").length;

    await clickVisibly(page.getByRole("button", { name: "Regenerate report" }));
    await expect(page.getByRole("button", { name: "Regenerate report" })).toBeEnabled({ timeout: 90_000 });
    await expect(page.getByTestId("report")).toBeVisible();
    const after = (await mockRequests()).filter((r) => r.tool === "record_research_report").length;
    expect(after - before).toBe(2);
    const narrative = sqlValue(`select narrative::text from public.research_reports where simulation_id = '${state.simulationId}'`);
    expect(narrative).not.toContain("1,234,567");
    expect(narrative).not.toContain("987,654,321");
    await expect(page.getByText("1,234,567")).toHaveCount(0);
    await setScenario({});
  });

  test("history, dashboard usage and settings reflect the saved simulation", async ({ page }) => {
    await page.goto("/workspace/dashboard");
    await expect(page.getByTestId("stat-simulations")).toContainText("1");
    await expect(page.getByTestId("stat-reports")).toContainText("1");
    await expect(page.getByTestId("stat-responses")).toContainText(`${SIZE}`);
    await expect(page.getByTestId("simulation-list")).toContainText(IDEA.name);

    await nav(page, "Previous Simulations");
    await expect(page).toHaveURL(/\/simulations$/);
    const item = page.getByTestId("simulation-list").getByRole("link").filter({ hasText: IDEA.name });
    await expect(item).toContainText("Report ready");
    await expect(item).toContainText(`${SIZE}/${SIZE} customers simulated`);
    await fillVisibly(page.getByRole("searchbox", { name: "Search simulations" }), "no such idea");
    await clickVisibly(page.getByRole("button", { name: "Search" }));
    await expect(page.getByText("No matching simulations")).toBeVisible();
    await fillVisibly(page.getByRole("searchbox", { name: "Search simulations" }), "fridge");
    await clickVisibly(page.getByRole("button", { name: "Search" }));
    await clickVisibly(page.getByTestId("simulation-list").getByRole("link").filter({ hasText: IDEA.name }));
    await expect(page).toHaveURL(new RegExp(`/simulations/${state.simulationId}/report$`));
    await expect(page.getByTestId("report")).toBeVisible();

    await nav(page, "Settings");
    await expect(page.getByTestId("service-status")).toContainText("Configured");
    await expect(page.getByTestId("service-status")).toContainText("Custom: 127.0.0.1:4010");
    const list = page.getByTestId("population-list");
    for (const [, name, count] of sql("select p.id, p.name, count(c.*) from public.customer_populations p join public.customer_profiles c on c.population_id = p.id group by 1, 2")) {
      await expect(list.getByRole("listitem").filter({ hasText: name })).toContainText(`${Number(count).toLocaleString("en-US")} customers`);
    }
    await point(list);
    expect(await page.content()).not.toContain(process.env.ANTHROPIC_API_KEY ?? "__no_key__");
  });

  test("the same submission key never creates a second simulation", async ({ page }) => {
    const key = crypto.randomUUID();
    const body = { submissionKey: key, input: { productName: "Twice", description: "A subscription box of locally roasted coffee, delivered monthly." } };
    const [a, b] = await Promise.all([
      page.request.post("/workspace/api/analyses", { data: body }),
      page.request.post("/workspace/api/analyses", { data: body }),
    ]);
    // One request creates it; the other sees it in progress (409) or finished (200, duplicate).
    const statuses = [a.status(), b.status()];
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect([200, 409]).toContain(statuses.find((s) => s !== 201));
    const again = await page.request.post("/workspace/api/analyses", { data: body });
    expect(again.status()).toBe(200);
    const json = await again.json();
    expect(json.duplicate).toBe(true);
    expect(sqlValue(`select count(*) from public.simulations where submission_key = '${key}'`)).toBe("1");
    expect(json.simulationId).toBe(sqlValue(`select id from public.simulations where submission_key = '${key}'`));
  });

  test("customer profiles were never modified", async () => {
    expect(profilesChecksum()).toBe(state.checksum);
  });
});

test.describe("mobile", () => {
  test.use({ storageState: AUTH_FILE, viewport: { width: 390, height: 844 } });

  test("navigation and report are usable on a phone", async ({ page }) => {
    await page.goto("/workspace/dashboard");
    const bar = page.getByRole("navigation", { name: "Main" });
    await expect(bar.getByRole("link", { name: "New Simulation" })).toBeVisible();
    await page.screenshot({ path: "test-results/mvp-mobile-dashboard.png", fullPage: true });
    await page.goto(`/workspace/simulations/${state.simulationId}/report`);
    await expect(page.getByTestId("report")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.screenshot({ path: "test-results/mvp-mobile-report.png", fullPage: true });
  });
});
