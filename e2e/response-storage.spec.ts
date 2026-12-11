import { loadEnvConfig } from "@next/env";
import { expect, request as playwrightRequest, test, type APIRequestContext, type APIResponse, type Browser } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { clickVisibly, fillVisibly, installCursor, MOCK_URL, point, sql, sqlError, sqlValue } from "./helpers";

loadEnvConfig(process.cwd());
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_KEY = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!;
const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const PASSWORD = "correct-horse-battery";
const SIZE = 30;
const stamp = Date.now();

type User = { email: string; authFile: string; api: APIRequestContext; db: SupabaseClient };
const users: Record<"owner" | "other", User> = {} as never;
const s: {
  sim1: string;
  sim2: string;
  run2: string;
  sharedCustomer: string;
  populations: string[];
  payload: Record<string, unknown>;
  checksum: string;
} = {} as never;

const supabaseClient = () => createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function createUser(browser: Browser, label: "owner" | "other"): Promise<User> {
  const email = `storage-${label}+${stamp}@example.com`;
  const authFile = `test-results/.auth/storage-${label}.json`;
  const context = await browser.newContext();
  const page = await context.newPage();
  await installCursor(page);
  await page.goto(`${BASE_URL}/workspace/login`);
  await clickVisibly(page.getByRole("button", { name: "Create an account" }));
  await fillVisibly(page.getByLabel("Email"), email);
  await fillVisibly(page.getByLabel("Password"), PASSWORD);
  await clickVisibly(page.getByRole("button", { name: "Create account" }));
  await expect(page).toHaveURL(/\/dashboard$/);
  await context.storageState({ path: authFile });
  await context.close();

  const db = supabaseClient();
  const { error } = await db.auth.signInWithPassword({ email, password: PASSWORD });
  expect(error).toBeNull();
  const api = await playwrightRequest.newContext({ baseURL: BASE_URL, storageState: authFile });
  return { email, authFile, api, db };
}

async function ok<T>(res: Promise<APIResponse>): Promise<T> {
  const r = await res;
  expect(r.ok(), `${r.url()} -> ${r.status()} ${await r.text()}`).toBe(true);
  return r.json() as Promise<T>;
}

/** Creates a simulation with a confirmed analysis and a confirmed population of SIZE customers. */
async function confirmedSimulation(api: APIRequestContext, projectId: string): Promise<string> {
  const created = await ok<{ simulationId: string; analysis: { id: string; analysis: unknown } }>(
    api.post("/workspace/api/analyses", {
      data: {
        projectId,
        input: {
          productName: "FridgeChef",
          description:
            "A mobile app that plans a week of healthy dinners from what's already in your fridge, then orders only the missing ingredients for delivery.",
          proposedPricing: "$9.99/month",
          targetCustomer: "Busy parents in US suburbs who cook most nights",
        },
      },
    }),
  );
  const sid = created.simulationId;
  await ok(api.patch(`/workspace/api/analyses/${created.analysis.id}`, { data: { analysis: created.analysis.analysis, confirm: true } }));
  const plan = await ok<{ criteria: unknown }>(api.post(`/workspace/api/simulations/${sid}/population/plan`));
  await ok(api.post(`/workspace/api/simulations/${sid}/population`, { data: { criteria: plan.criteria, size: SIZE, seed: "storage-e2e" } }));
  await ok(api.post(`/workspace/api/simulations/${sid}/population/confirm`));
  return sid;
}

async function processUntilDone(api: APIRequestContext, sid: string) {
  for (let i = 0; i < 60; i++) {
    const res = await api.post(`/workspace/api/simulations/${sid}/run/process`);
    if (res.status() === 409) return;
    expect(res.status(), await res.text()).toBe(200);
    if ((await res.json()).result.runStatus === "completed") return;
  }
  throw new Error("simulation did not finish");
}

const profilesChecksum = () =>
  sqlValue("select md5(string_agg(row_to_json(c)::text, '' order by id)) from public.customer_profiles c");

test.describe.configure({ mode: "serial" });

test("setup: two users, one completed simulation and one started simulation", async ({ browser }) => {
  await fetch(`${MOCK_URL}/__mock/reset`, { method: "POST" });
  await fetch(`${MOCK_URL}/__mock/scenario`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "ok" }) });
  s.checksum = profilesChecksum();
  users.owner = await createUser(browser, "owner");
  users.other = await createUser(browser, "other");

  const api = users.owner.api;
  const { project } = await ok<{ project: { id: string } }>(api.post("/workspace/api/projects", { data: { name: "Storage test" } }));
  s.sim1 = await confirmedSimulation(api, project.id);
  await ok(api.post(`/workspace/api/simulations/${s.sim1}/run`, { data: { batchSize: 10 } }));
  await processUntilDone(api, s.sim1);

  // Same plan and seed, so the second simulation selects the same customers.
  s.sim2 = await confirmedSimulation(api, project.id);
  const started = await ok<{ run: { id: string } }>(api.post(`/workspace/api/simulations/${s.sim2}/run`, { data: { batchSize: 10 } }));
  s.run2 = started.run.id;

  s.populations = sql(`select distinct population_id from public.simulation_responses where simulation_id = '${s.sim1}' order by 1`).map((r) => r[0]);
  expect(s.populations, "every customer comes from the imported customer population").toEqual(["00000000-0000-4000-8000-000000000001"]);
  s.sharedCustomer = sqlValue(
    `select customer_id from public.population_selection_members where simulation_id = '${s.sim2}'
     intersect select customer_id from public.simulation_responses where simulation_id = '${s.sim1}' limit 1`,
  );
  expect(s.sharedCustomer).not.toBe("");
  s.payload = JSON.parse(
    sqlValue(`select response - 'customer_id' - 'simulation_id' - 'is_synthetic' from public.simulation_responses where simulation_id = '${s.sim1}' limit 1`),
  );
});

test("insertion: every response stores the complete structured response, model, prompt version, timestamps and status", async () => {
  const [row] = sql(
    `select count(*),
       -- complete structured response, identical to the typed columns
       bool_and(r.response->>'customer_id' = r.customer_id::text and r.response->>'simulation_id' = r.simulation_id::text
         and r.response->'perceived_value' = r.perceived_value and r.response->'price_reaction' = r.price_reaction
         and r.response->'overall_reaction' = r.overall_reaction and r.response->'feature_preferences' = r.feature_preferences
         and r.response->'research_answers' = r.research_answers and r.response->>'reasoning' = r.reasoning
         and r.response->>'primary_motivation' = r.primary_motivation
         and r.response->'main_objections' = to_jsonb(r.main_objections)
         and r.response->'perceived_problems' = to_jsonb(r.perceived_problems)
         and (r.response->>'is_synthetic')::boolean),
       -- model and prompt version from the run
       bool_and(r.model = run.model and r.prompt_version = run.prompt_version and r.prompt_version = 'customer-sim-v1'),
       -- timestamps
       bool_and(r.created_at between run.started_at and now()),
       -- the profile exactly as the model saw it
       bool_and(r.customer_snapshot = to_jsonb(p) - 'created_at'),
       -- processing status
       bool_and(i.status = 'completed' and i.started_at is not null and i.finished_at >= i.started_at and i.attempts >= 1)
     from public.simulation_responses r
     join public.simulation_runs run on run.id = r.run_id
     join public.customer_profiles p on p.id = r.customer_id
     join public.simulation_run_items i on i.simulation_id = r.simulation_id and i.customer_id = r.customer_id
     where r.simulation_id = '${s.sim1}'`,
  );
  expect(row).toEqual([String(SIZE), "t", "t", "t", "t", "t"]);

  const all = await ok<{ results: { processing_status: string; response_id: string | null; finished_at: string | null }[]; total: number; run: { prompt_version: string } }>(
    users.owner.api.get(`/workspace/api/simulations/${s.sim1}/results?limit=200`),
  );
  expect(all.total).toBe(SIZE);
  expect(all.results.every((r) => r.processing_status === "completed" && r.response_id && r.finished_at)).toBe(true);
  expect(all.run.prompt_version).toBe("customer-sim-v1");

  const pending = await ok<{ results: { processing_status: string; response_id: string | null }[]; total: number }>(
    users.owner.api.get(`/workspace/api/simulations/${s.sim2}/results?status=pending`),
  );
  expect(pending.total).toBe(SIZE);
  expect(pending.results.every((r) => r.response_id === null)).toBe(true);
});

test("duplicate prevention: one response per customer per simulation, even under concurrent saves", async () => {
  const db = users.owner.db;
  const usageCalls = () => Number(sqlValue(`select usage->>'calls' from public.simulation_runs where id = '${s.run2}'`));
  const rows = (customer: string) =>
    Number(sqlValue(`select count(*) from public.simulation_responses where simulation_id = '${s.sim2}' and customer_id = '${customer}'`));
  const claim = async (limit: number) => {
    const { data, error } = await db.rpc("claim_simulation_items", { p_run_id: s.run2, p_limit: limit, p_lease_seconds: 60 });
    expect(error).toBeNull();
    return data as { customer_id: string; lease_token: string }[];
  };
  const record = (item: { customer_id: string; lease_token: string }, response: unknown = s.payload) =>
    db.rpc("record_simulation_response", {
      p_run_id: s.run2,
      p_customer_id: item.customer_id,
      p_lease_token: item.lease_token,
      p_response: response,
      p_model: "claude-test",
      p_usage: { input_tokens: 10, output_tokens: 20, calls: 1 },
    });

  const [first, second, stale, malformed] = await claim(4);
  const callsBefore = usageCalls();

  expect((await record(first)).data).toBe(true);
  expect((await record(first)).data, "a second save for the same customer writes nothing").toBe(false);
  expect(rows(first.customer_id)).toBe(1);
  expect(usageCalls(), "usage counted once").toBe(callsBefore + 1);

  const concurrent = await Promise.all(Array.from({ length: 6 }, () => record(second)));
  expect(concurrent.map((r) => r.error)).toEqual(Array(6).fill(null));
  expect(concurrent.filter((r) => r.data === true)).toHaveLength(1);
  expect(rows(second.customer_id)).toBe(1);

  expect((await record({ ...stale, lease_token: crypto.randomUUID() })).data, "a stale lease writes nothing").toBe(false);
  expect(rows(stale.customer_id)).toBe(0);

  const missing = { ...s.payload, reasoning: undefined };
  expect((await record(malformed, missing)).error?.code, "incomplete responses are rejected").toBe("23502");
  expect((await record(malformed, { ...s.payload, product_interest: 150 })).error?.code, "out-of-range scores are rejected").toBe("23514");
  expect((await record(malformed, { ...s.payload, overall_reaction: { sentiment: "ecstatic", quote: "x" } })).error?.code).toBe("23514");
  expect(rows(malformed.customer_id)).toBe(0);

  const spoofed = await record(stale, { ...s.payload, customer_id: s.sharedCustomer, simulation_id: s.sim1 });
  expect(spoofed.data).toBe(true);
  expect(
    sql(`select response->>'customer_id', response->>'simulation_id' from public.simulation_responses where simulation_id = '${s.sim2}' and customer_id = '${stale.customer_id}'`)[0],
    "identity in the payload is ignored",
  ).toEqual([stale.customer_id, s.sim2]);

  expect(
    sqlError(
      `insert into public.simulation_responses (user_id, run_id, simulation_id, customer_id, population_id, segment_key, intent,
         product_interest, purchase_likelihood, perceived_value, price_reaction, primary_motivation, overall_reaction,
         reasoning, response, customer_snapshot, model, prompt_version, attempts)
       select user_id, run_id, simulation_id, customer_id, population_id, segment_key, intent, product_interest,
         purchase_likelihood, perceived_value, price_reaction, primary_motivation, overall_reaction, reasoning, response,
         customer_snapshot, model, prompt_version, attempts
       from public.simulation_responses where simulation_id = '${s.sim2}' and customer_id = '${first.customer_id}'`,
    ),
  ).toMatch(/duplicate key value violates unique constraint "simulation_responses_simulation_id_customer_id_key"/);

  await db.rpc("release_simulation_items", { p_run_id: s.run2, p_lease_token: malformed.lease_token, p_customer_ids: [malformed.customer_id] });
  await processUntilDone(users.owner.api, s.sim2);
  const [done] = sql(`select count(*), count(distinct customer_id), count(*) filter (where model = 'claude-test') from public.simulation_responses where simulation_id = '${s.sim2}'`);
  expect(done, "the engine skipped already-saved customers").toEqual([String(SIZE), String(SIZE), "3"]);
});

test("retrieval: by simulation, customer and population, through the API and the database", async ({ page }) => {
  const api = users.owner.api;
  type List = { responses: { id: string; simulation_id: string; customer_id: string; population_id: string; response: { customer_id: string }; customer_snapshot: { id: string } }[]; total: number };

  const bySim = await ok<List>(api.get(`/workspace/api/responses?simulationId=${s.sim1}&limit=200`));
  expect(bySim.total).toBe(SIZE);
  expect(bySim.responses.every((r) => r.simulation_id === s.sim1 && r.response.customer_id === r.customer_id && r.customer_snapshot.id === r.customer_id)).toBe(true);

  const pages = await Promise.all([0, 10, 20].map((offset) => ok<List>(api.get(`/workspace/api/responses?simulationId=${s.sim1}&limit=10&offset=${offset}`))));
  expect(new Set(pages.flatMap((p) => p.responses.map((r) => r.id))).size, "pages don't overlap").toBe(SIZE);

  const byCustomer = await ok<List>(api.get(`/workspace/api/responses?customerId=${s.sharedCustomer}`));
  expect(byCustomer.total).toBe(2);
  expect(byCustomer.responses.map((r) => r.simulation_id).sort()).toEqual([s.sim1, s.sim2].sort());

  for (const populationId of s.populations) {
    const expected = Number(sqlValue(`select count(*) from public.simulation_responses where population_id = '${populationId}' and simulation_id in ('${s.sim1}', '${s.sim2}')`));
    const byPopulation = await ok<List>(api.get(`/workspace/api/responses?populationId=${populationId}&limit=200`));
    expect(byPopulation.total).toBe(expected);
    expect(byPopulation.responses.every((r) => r.population_id === populationId)).toBe(true);
    const combined = await ok<List>(api.get(`/workspace/api/responses?simulationId=${s.sim1}&populationId=${populationId}&limit=200`));
    expect(combined.total).toBe(expected / 2);
    const { count } = await users.owner.db.from("simulation_responses").select("id", { count: "exact", head: true }).eq("population_id", populationId);
    expect(count).toBe(expected);
  }

  expect((await api.get("/workspace/api/responses")).status(), "a filter is required").toBe(400);
  expect((await api.get("/workspace/api/responses?customerId=not-a-uuid")).status()).toBe(400);
  expect((await api.get(`/workspace/api/responses?simulationId=${s.sim1}&limit=500`)).status()).toBe(400);
  expect((await api.get("/workspace/api/simulations/not-a-uuid/results")).status()).toBe(404);

  // Aggregation-ready views agree with the stored responses.
  const facts = await users.owner.db.from("simulation_response_facts").select("*").eq("simulation_id", s.sim1);
  expect(facts.error).toBeNull();
  expect(facts.data).toHaveLength(SIZE);
  const f = facts.data![0];
  expect(typeof f.age).toBe("number");
  expect(typeof f.annual_income).toBe("number");
  expect(f.has_children, "the imported table doesn't record children").toBeNull();
  expect(typeof f.price_sensitivity).toBe("string");
  expect(f.sentiment).toMatch(/negative|neutral|positive/);
  const avg = facts.data!.reduce((sum, r) => sum + r.product_interest, 0) / SIZE;
  const run = await ok<{ summary: { count: number; avgInterest: number } }>(api.get(`/workspace/api/simulations/${s.sim1}/run`));
  expect(run.summary.count, "the summary is computed from the facts view").toBe(SIZE);
  expect(run.summary.avgInterest).toBeCloseTo(avg, 1);
  const [features, featureRows, answers, unnamed] = sql(
    `select (select sum(jsonb_array_length(feature_preferences)) from public.simulation_responses where simulation_id = '${s.sim1}'),
            (select count(*) from public.simulation_response_features where simulation_id = '${s.sim1}'),
            (select count(*) from public.simulation_response_answers where simulation_id = '${s.sim1}'),
            (select count(*) from public.simulation_response_answers where simulation_id = '${s.sim1}' and question is null)`,
  )[0];
  expect(featureRows).toBe(features);
  expect(answers).toBe(String(SIZE * 3));
  expect(unnamed).toBe("0");

  // The results page shows each customer from the stored snapshot.
  await page.context().addCookies((await users.owner.api.storageState()).cookies);
  await installCursor(page);
  await page.goto(`/workspace/simulations/${s.sim1}/simulation`);
  const card = page.getByTestId("response-row").first();
  const snapshotName = sqlValue(
    `select customer_snapshot->>'display_name' from public.simulation_responses where simulation_id = '${s.sim1}' order by created_at desc, id limit 1`,
  );
  await expect(card).toContainText(snapshotName);
  await clickVisibly(card.locator("summary"));
  await expect(card.getByText(/^Synthetic response · customer/)).toBeVisible();
  await point(card.getByText("Reasoning"));
});

test("authorization: other users and anonymous callers can't read or write another user's responses", async () => {
  const before = sqlValue("select count(*) from public.simulation_responses");
  const ownerRow = sql(`select id, customer_id, md5(row_to_json(r)::text) from public.simulation_responses r where simulation_id = '${s.sim1}' limit 1`)[0];
  const other = users.other;

  // Through the app's API.
  expect((await ok<{ total: number }>(other.api.get(`/workspace/api/responses?simulationId=${s.sim1}`))).total).toBe(0);
  expect((await ok<{ total: number }>(other.api.get(`/workspace/api/responses?customerId=${s.sharedCustomer}`))).total).toBe(0);
  expect((await ok<{ total: number }>(other.api.get(`/workspace/api/responses?populationId=${s.populations[0]}`))).total).toBe(0);
  expect((await ok<{ total: number }>(other.api.get(`/workspace/api/simulations/${s.sim1}/responses`))).total).toBe(0);
  expect((await other.api.get(`/workspace/api/simulations/${s.sim1}/results`)).status()).toBe(404);
  expect((await other.api.get(`/workspace/api/simulations/${s.sim1}/run`)).status()).toBe(404);
  const anonymousApi = await playwrightRequest.newContext({ baseURL: BASE_URL });
  expect((await anonymousApi.get(`/workspace/api/responses?simulationId=${s.sim1}`)).status()).toBe(401);
  expect((await anonymousApi.get(`/workspace/api/simulations/${s.sim1}/results`)).status()).toBe(401);

  // Directly against Supabase with the other user's session: RLS hides every row.
  for (const table of ["simulation_responses", "simulation_response_facts", "simulation_customer_results", "simulation_response_features", "simulation_response_answers"]) {
    const { data, error } = await other.db.from(table).select("*").eq("simulation_id", s.sim1);
    expect(error, table).toBeNull();
    expect(data, table).toEqual([]);
  }
  const forged = await other.db.rpc("record_simulation_response", {
    p_run_id: sqlValue(`select id from public.simulation_runs where simulation_id = '${s.sim1}'`),
    p_customer_id: s.sharedCustomer,
    p_lease_token: crypto.randomUUID(),
    p_response: s.payload,
    p_model: "x",
    p_usage: null,
  });
  expect(forged.error?.code, "can't write into another user's run").toBe("P0002");

  // Nobody writes responses or profiles directly, not even the owner.
  for (const db of [users.owner.db, other.db]) {
    expect((await db.from("simulation_responses").insert({ simulation_id: s.sim1, customer_id: ownerRow[1] })).error?.code).toBe("42501");
    expect((await db.from("simulation_responses").update({ product_interest: 100 }).eq("id", ownerRow[0])).error?.code).toBe("42501");
    expect((await db.from("simulation_responses").delete().eq("id", ownerRow[0])).error?.code).toBe("42501");
    // customer_profiles is a read-only view over the imported table: no write privilege, and not updatable.
    expect(["42501", "0A000"]).toContain((await db.from("customer_profiles").update({ age: 99 }).eq("id", ownerRow[1])).error?.code);
  }

  // Anonymous callers have no access at all.
  const anon = supabaseClient();
  for (const table of ["simulation_responses", "simulation_response_facts", "simulation_customer_results", "customer_profiles"]) {
    expect((await anon.from(table).select("*").limit(1)).error?.code, table).toBe("42501");
  }
  expect((await anon.rpc("record_simulation_response", { p_run_id: crypto.randomUUID(), p_customer_id: crypto.randomUUID(), p_lease_token: crypto.randomUUID(), p_response: {}, p_model: "x", p_usage: null })).error?.code).toBe("42501");

  expect(sqlValue("select count(*) from public.simulation_responses")).toBe(before);
  expect(sqlValue(`select md5(row_to_json(r)::text) from public.simulation_responses r where id = '${ownerRow[0]}'`), "the response is unchanged").toBe(ownerRow[2]);
});

test("original customer profiles are preserved", async () => {
  expect(profilesChecksum()).toBe(s.checksum);
  expect(sqlValue("select count(*) from public.customer_profiles")).toBe("1200");
  expect(
    sqlValue(`select count(*) from public.simulation_responses r join public.customer_profiles p on p.id = r.customer_id
      where r.simulation_id in ('${s.sim1}', '${s.sim2}') and r.customer_snapshot <> to_jsonb(p) - 'created_at'`),
  ).toBe("0");
});
