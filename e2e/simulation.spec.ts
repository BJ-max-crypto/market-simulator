import { expect, test, type APIRequestContext } from "@playwright/test";
import { clickVisibly, fillVisibly, installCursor, MOCK_URL, point, sql, sqlError, sqlValue } from "./helpers";

const AUTH_FILE = "test-results/.auth/simulation-user.json";
const EMAIL = `sim+${Date.now()}@example.com`;
const PASSWORD = "correct-horse-battery";
const POPULATION_SIZE = 40;

const state: {
  simulationId?: string;
  projectId?: string;
  runId?: string;
  failingCustomer?: { id: string; name: string };
  profilesChecksum?: string;
} = {};

type Scenario = {
  mode?: "ok" | "rate_limit";
  failFor?: { names: string[]; kind: "error" | "invalid" } | null;
  flakyEvery?: number;
  delayMs?: number;
};

async function setScenario(scenario: Scenario) {
  const res = await fetch(`${MOCK_URL}/__mock/scenario`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "ok", ...scenario }),
  });
  expect(res.ok).toBe(true);
}

/** Calls that reached the model for one customer, excluding rate-limited ones. */
async function customerCalls(name: string): Promise<number> {
  const res = await fetch(`${MOCK_URL}/__mock/requests`);
  const { requests } = (await res.json()) as { requests: { customer: string | null; mode: string }[] };
  return requests.filter((r) => r.customer === name && r.mode !== "rate_limit").length;
}

const profilesChecksum = () =>
  sqlValue("select md5(string_agg(row_to_json(c)::text, '' order by id)) from public.customer_profiles c");

const completedCount = () =>
  Number(sqlValue(`select count(*) from public.simulation_run_items where run_id = '${state.runId}' and status = 'completed'`));

async function json<T>(request: APIRequestContext, method: "get" | "post" | "patch", url: string, data?: unknown): Promise<T> {
  const res = await request[method](url, data === undefined ? undefined : { data });
  expect(res.ok(), `${method.toUpperCase()} ${url} -> ${res.status()} ${await res.text()}`).toBe(true);
  return res.json() as Promise<T>;
}

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await installCursor(page);
});

test("setup: confirmed analysis and a confirmed population of 40 customers", async ({ page }) => {
  await fetch(`${MOCK_URL}/__mock/reset`, { method: "POST" });
  state.profilesChecksum = profilesChecksum();

  await page.goto("/login");
  await clickVisibly(page.getByRole("button", { name: "Create an account" }));
  await fillVisibly(page.getByLabel("Email"), EMAIL);
  await fillVisibly(page.getByLabel("Password"), PASSWORD);
  await clickVisibly(page.getByRole("button", { name: "Create account" }));
  await expect(page).toHaveURL(/\/projects$/);

  const r = page.request;
  const { project } = await json<{ project: { id: string } }>(r, "post", "/api/projects", { name: "Simulation test" });
  state.projectId = project.id;
  const created = await json<{ simulationId: string; analysis: { id: string; analysis: unknown } }>(r, "post", "/api/analyses", {
    projectId: project.id,
    input: {
      productName: "FridgeChef",
      description:
        "A mobile app that plans a week of healthy dinners from what's already in your fridge, then orders only the missing ingredients for delivery.",
      proposedPricing: "$9.99/month",
      targetCustomer: "Busy parents in US suburbs who cook most nights",
    },
  });
  state.simulationId = created.simulationId;
  await json(r, "patch", `/api/analyses/${created.analysis.id}`, { analysis: created.analysis.analysis, confirm: true });
  const plan = await json<{ criteria: unknown }>(r, "post", `/api/simulations/${state.simulationId}/population/plan`);
  await json(r, "post", `/api/simulations/${state.simulationId}/population`, { criteria: plan.criteria, size: POPULATION_SIZE, seed: "sim-e2e" });

  await page.goto(`/simulations/${state.simulationId}/population`);
  await clickVisibly(page.getByRole("button", { name: "Confirm population" }));
  await clickVisibly(page.getByRole("link", { name: "Continue to simulation" }));
  await expect(page).toHaveURL(new RegExp(`/simulations/${state.simulationId}/simulation$`));
  await expect(page.getByText(`${POPULATION_SIZE} customers will each evaluate the idea individually`)).toBeVisible();

  const [id, name] = sql(
    `select m.customer_id, p.display_name from public.population_selection_members m
     join public.customer_profiles p on p.id = m.customer_id
     where m.simulation_id = '${state.simulationId}' order by m.position limit 1 offset 6`,
  )[0];
  state.failingCustomer = { id, name };
  await page.context().storageState({ path: AUTH_FILE });
});

test.describe("customer simulation", () => {
  test.use({ storageState: AUTH_FILE });

  test("runs in batches with concurrent workers, pauses, resumes, and survives closing the tab", async ({ page }) => {
    // One customer always returns schema-invalid output; every 5th call is invalid once and fixed by the corrective retry.
    await setScenario({ delayMs: 1000, flakyEvery: 5, failFor: { names: [state.failingCustomer!.name], kind: "invalid" } });

    await page.goto(`/simulations/${state.simulationId}/simulation`);
    await expect(page.getByText("Synthetic simulation", { exact: true })).toBeVisible();
    await point(page.getByText(/not real customer research/).first());
    await page.getByLabel("Batch size").selectOption("5");
    await clickVisibly(page.getByRole("button", { name: "Start simulation" }));
    await expect(page.getByTestId("run-status")).toContainText("Running");
    state.runId = sqlValue(`select id from public.simulation_runs where simulation_id = '${state.simulationId}'`);
    expect(sql(`select batch_size, status, total_customers from public.simulation_runs where id = '${state.runId}'`)[0]).toEqual([
      "5",
      "running",
      String(POPULATION_SIZE),
    ]);

    // Two more workers on the same run at once; SKIP LOCKED leases keep them from overlapping.
    const extra = await Promise.all(
      [0, 1].map(() => page.request.post(`/api/simulations/${state.simulationId}/run/process`)),
    );
    for (const res of extra) expect(res.status()).toBe(200);
    const claimed = (await Promise.all(extra.map((r) => r.json()))).map((b) => b.result.claimed as number);
    expect(claimed.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);

    await expect.poll(completedCount, { timeout: 30_000 }).toBeGreaterThanOrEqual(10);
    await clickVisibly(page.getByRole("button", { name: "Pause" }));
    await expect(page.getByTestId("run-status")).toContainText("Paused");
    expect(sqlValue(`select status from public.simulation_runs where id = '${state.runId}'`)).toBe("paused");
    await page.waitForTimeout(2500);
    const whilePaused = completedCount();
    await page.waitForTimeout(2000);
    expect(completedCount()).toBe(whilePaused);
    const paused = await page.request.post(`/api/simulations/${state.simulationId}/run/process`);
    expect(paused.status()).toBe(409);

    await clickVisibly(page.getByRole("button", { name: "Resume" }));
    await expect(page.getByTestId("run-status")).toContainText("Running");
    await expect.poll(completedCount, { timeout: 30_000 }).toBeGreaterThan(whilePaused);
    // Closing the page here interrupts the run mid-way.
  });

  test("resumes an interrupted run, reclaims a crashed worker's customers, and waits out rate limits", async ({ page }) => {
    await setScenario({ delayMs: 600, failFor: { names: [state.failingCustomer!.name], kind: "invalid" } });
    await page.waitForTimeout(3000);
    const beforeResume = completedCount();
    await page.waitForTimeout(2000);
    expect(completedCount(), "nothing runs while no worker is attached").toBe(beforeResume);
    expect(sqlValue(`select status from public.simulation_runs where id = '${state.runId}'`)).toBe("running");
    expect(beforeResume).toBeLessThan(POPULATION_SIZE - 1);

    // Simulate a worker that crashed mid-batch: two customers stuck in processing with an expired lease.
    const crashed = sql(
      `update public.simulation_run_items set status = 'processing', attempts = 1, lease_token = gen_random_uuid(),
         lease_expires_at = now() - interval '1 minute'
       where (run_id, customer_id) in (
         select run_id, customer_id from public.simulation_run_items
         where run_id = '${state.runId}' and status = 'pending' and customer_id <> '${state.failingCustomer!.id}'
         order by position desc limit 2)
       returning customer_id`,
    ).map((row) => row[0]);
    expect(crashed).toHaveLength(2);

    await page.goto(`/simulations/${state.simulationId}/simulation`);
    await expect(page.getByText(`Resumed an interrupted run; ${beforeResume} customers were already done.`)).toBeVisible();

    await expect.poll(completedCount, { timeout: 30_000 }).toBeGreaterThan(beforeResume + 1);
    await setScenario({ mode: "rate_limit", delayMs: 300, failFor: { names: [state.failingCustomer!.name], kind: "invalid" } });
    await expect(page.getByText(/The AI service is busy\. Retrying in \d+s/)).toBeVisible({ timeout: 30_000 });
    await setScenario({ delayMs: 400, failFor: { names: [state.failingCustomer!.name], kind: "invalid" } });

    await expect(page.getByTestId("run-status")).toContainText("Finished with failures", { timeout: 90_000 });
    await expect(page.getByTestId("sim-progress")).toContainText(`${POPULATION_SIZE - 1} / ${POPULATION_SIZE} customers simulated`);
    const failedAlert = page.getByRole("status").filter({ hasText: "1 customer failed after 3 attempts" });
    await expect(failedAlert).toContainText(state.failingCustomer!.name);
    await expect(failedAlert).toContainText("The AI returned a response we couldn't use");
    await point(failedAlert);

    const [items] = sql(
      `select count(*) filter (where status = 'completed'), count(*) filter (where status = 'failed'),
              count(*) filter (where status in ('pending', 'processing')),
              max(attempts) filter (where customer_id = '${state.failingCustomer!.id}'),
              bool_and(status = 'completed') filter (where customer_id in ('${crashed.join("','")}'))
       from public.simulation_run_items where run_id = '${state.runId}'`,
    );
    expect(items).toEqual([String(POPULATION_SIZE - 1), "1", "0", "3", "t"]);
    // Three attempts, each a call plus one corrective retry; rate-limited batches did not use up attempts.
    expect(await customerCalls(state.failingCustomer!.name)).toBe(6);
    expect(sqlValue(`select status from public.simulations where id = '${state.simulationId}'`)).toBe("simulation_completed");
  });

  test("retries failed customers until every customer has a response", async ({ page }) => {
    await setScenario({ delayMs: 300 });
    await page.goto(`/simulations/${state.simulationId}/simulation`);
    await clickVisibly(page.getByRole("button", { name: "Retry failed" }));
    await expect(page.getByTestId("run-status")).toContainText("Completed", { timeout: 30_000 });
    await expect(page.getByTestId("sim-progress")).toContainText(`${POPULATION_SIZE} / ${POPULATION_SIZE} customers simulated`);
    await expect(page.getByText(/failed after 3 attempts/)).toHaveCount(0);
  });

  test("stores one validated synthetic response per selected customer and leaves profiles unchanged", async ({ page }) => {
    const sid = state.simulationId;
    const [row] = sql(
      `select count(*), count(distinct r.customer_id), bool_and(r.is_synthetic),
              bool_and(r.product_interest between 0 and 100 and r.purchase_likelihood between 0 and 100),
              count(*) filter (where m.customer_id is null or m.population_id <> r.population_id),
              bool_and(jsonb_array_length(r.research_answers) = 3),
              bool_and(r.price_reaction->>'reaction' <> 'no_price_given'),
              count(distinct r.prompt_version)
       from public.simulation_responses r
       left join public.population_selection_members m on m.simulation_id = r.simulation_id and m.customer_id = r.customer_id
       where r.simulation_id = '${sid}'`,
    );
    expect(row).toEqual([String(POPULATION_SIZE), String(POPULATION_SIZE), "t", "t", "0", "t", "t", "1"]);
    expect(sqlValue(`select count(*) from public.population_selection_members where simulation_id = '${sid}'`)).toBe(String(POPULATION_SIZE));
    expect(profilesChecksum(), "customer profiles are read-only").toBe(state.profilesChecksum);
    expect(sqlValue("select count(*) from public.customer_profiles")).toBe("3000");

    const api = await page.request.get(`/api/simulations/${sid}/responses?limit=1`);
    const body = await api.json();
    expect(body.synthetic).toBe(true);
    expect(body.notice).toMatch(/not real customer research/);
    const response = body.responses[0];
    for (const key of [
      "customer_id", "simulation_id", "product_interest", "purchase_likelihood", "perceived_value", "price_reaction",
      "primary_motivation", "main_objections", "perceived_problems", "feature_preferences", "overall_reaction", "reasoning",
    ]) {
      expect(response, key).toHaveProperty(key);
    }
    expect(response.simulation_id).toBe(sid);
    expect(response.is_synthetic).toBe(true);

    await page.goto(`/simulations/${sid}/simulation`);
    await expect(page.getByText("Results so far")).toBeVisible();
    await expect(page.getByTestId("avg-interest")).toHaveText(/^\d+(\.\d)?$/);
    await point(page.getByTestId("segment-results"));
    await expect(page.getByTestId("segment-results").locator("tbody tr")).not.toHaveCount(0);
    await expect(page.getByTestId("response-row")).toHaveCount(25);
    const first = page.getByTestId("response-row").first();
    await clickVisibly(first.locator("summary"));
    await expect(first.getByText("Answers to research questions")).toBeVisible();
    await expect(first.getByText(/^Synthetic response · customer/)).toBeVisible();
    await point(first.getByText("Reasoning"));
    await page.waitForTimeout(600);
  });

  test("prevents duplicate responses and locks the population once simulated", async ({ page }) => {
    const sid = state.simulationId;
    const [existing] = sql(
      `select run_id, customer_id, population_id, segment_key, intent from public.simulation_responses where simulation_id = '${sid}' limit 1`,
    );
    const duplicate = sqlError(
      `insert into public.simulation_responses (run_id, simulation_id, customer_id, population_id, segment_key, intent,
         product_interest, purchase_likelihood, perceived_value, price_reaction, primary_motivation, overall_reaction,
         reasoning, model, prompt_version, attempts, user_id)
       values ('${existing[0]}', '${sid}', '${existing[1]}', '${existing[2]}', '${existing[3]}', '${existing[4]}',
         50, 50, '{}', '{}', 'x', '{}', 'x', 'm', 'v', 1, (select user_id from public.simulations where id = '${sid}'))`,
    );
    expect(duplicate).toMatch(/duplicate key value violates unique constraint "simulation_responses_simulation_id_customer_id_key"/);
    expect(sqlError(`update public.simulation_responses set is_synthetic = false where simulation_id = '${sid}'`)).toMatch(
      /violates check constraint/,
    );

    const restart = await page.request.post(`/api/simulations/${sid}/run`, { data: {} });
    expect((await restart.json()).run.id, "starting again returns the same run").toBe(state.runId);
    expect((await page.request.post(`/api/simulations/${sid}/run/process`)).status()).toBe(409);

    const reselect = await page.request.post(`/api/simulations/${sid}/population`, {
      data: { size: 10, criteria: { segments: [{ key: "a", label: "A", intent: "baseline", rationale: "x", share: 1, filter: {} }], notes: null } },
    });
    expect(reselect.status()).toBe(409);
    expect((await page.request.post(`/api/simulations/${sid}/population/confirm`)).status()).toBe(409);

    await page.goto(`/simulations/${sid}/population`);
    await expect(page.getByText("Population locked")).toBeVisible();
    await expect(page.getByRole("button", { name: "Apply and re-select" })).toBeDisabled();
    await page.goto(`/projects/${state.projectId}`);
    await expect(page.getByText("Simulation complete")).toBeVisible();
    await point(page.getByText("Simulation complete"));
  });
});
