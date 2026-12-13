# market-simulator

Test a business idea against a panel of synthetic customers.

**Everything this app produces is an AI-generated simulation.** Synthetic customer profiles are role-played by Claude. The results are not real customer interviews and do not prove market demand.

The app is organised into Dashboard, New Simulation, Previous Simulations and Settings. A simulation goes through five steps: idea, analysis, population, simulation and report.

1. **Business idea analyzer.** Fill in the idea form: name, description, problem, target customer, proposed price, and optional context. Claude turns it into a structured research specification covering product, target market, problem and solution, pricing, features, competitors, research questions and assumptions. You then review and edit it. Anything you didn't provide stays unknown instead of being guessed.
2. **Population selection.** From the confirmed analysis, the engine picks existing customer profiles from Supabase (your imported `public.populations` rows) across several segments. These include likely buyers, adjacent customers, skeptics and a general-population baseline. It shows the demographic breakdown, and you can adjust the selection before confirming it. Selections are seeded and stored with their criteria, so they can be reproduced exactly.
3. **Customer simulation.** Each selected customer evaluates the idea individually. One Claude call per customer receives that customer's complete profile and the frozen idea, and returns a schema-validated JSON response: interest and purchase likelihood (0–100), perceived value, price reaction, motivation, objections, problems, feature preferences, an overall reaction, reasoning, and an answer to every research question. Customers are processed in batches through a database work queue, so a run can be paused, survives a closed tab or a crashed worker, and can retry failed customers. Every response is stored as synthetic (`is_synthetic`, enforced by the database) and labelled as a simulation in the API and UI. It is not real customer research.
4. **Response storage.** Each response is stored once per customer and simulation in `simulation_responses`. A row holds the complete structured response, the customer profile exactly as the model saw it, the model, the prompt version, and timestamps. Responses can be retrieved by simulation, customer or population. Row-level security limits every read to the owner's simulations, and responses are written only by the server-side save function. Flat views prepare the data for statistical aggregation.
5. **Research report.** The backend computes every statistic from the stored responses: overall interest, average likelihood, score bands, segment breakdown, price reactions, willingness to pay, feature demand, and price sensitivity by income and age. Claude then groups motivations and objections into themes, assigns every response to a theme (the counts are computed in code), and writes the interpretation: headline, segment insights, pricing feedback, weaknesses, opportunities and a final assessment. A guard rejects any narrative that cites a number not present in the computed statistics, and Claude is asked once to correct it. Reports are stored in `research_reports` and can be revisited or regenerated.

Stack: Next.js 16 (App Router, Cache Components), Supabase (Postgres, Auth, RLS), the Anthropic SDK, Zod and Tailwind.

## Setup

Requirements: Node 22+ and Docker, used for the local Supabase stack.

```bash
npm install
cp .env.example .env.local      # then fill in values, see below
npx supabase start              # local Postgres, Auth and API on :54321
npx supabase db reset           # applies migrations and loads supabase/seed.sql
npm run dev                     # http://localhost:3000
```

### Environment variables

Keys live only in `.env.local`, which is git-ignored, or in your host's environment settings. They are never committed.

| Variable | Where it's used |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase API URL. For the local stack, use `npx supabase status`. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or `NEXT_PUBLIC_SUPABASE_ANON_KEY`) | Public client key. Row-level security protects all data. |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | The shared Sapian Clerk publishable key (`clerk.sapian.io`). When this and `CLERK_SECRET_KEY` are set, opening the app sends you to Sapian sign-in and then back. Without them, local development keeps the Supabase email form. |
| `CLERK_SECRET_KEY` | **Server only.** The full Sapian Clerk secret (`sk_live_` or `sk_test_` plus the rest of the key). A shortened copy cannot finish sign-in. |
| `CLERK_DISABLE_AUTO_PROXY` | Set to `1` in production. This Clerk instance rejects the Vercel `/__clerk` proxy. |
| `ANTHROPIC_API_KEY` | **Server only.** It is read in API routes (`src/lib/ai/claude.ts`) and never reaches the browser. |
| `ANTHROPIC_MODEL` | Optional model override. The default is `claude-sonnet-5-5`. |
| `ANTHROPIC_BASE_URL` | Optional. Set it to `http://127.0.0.1:4010` to use the local mock, described in the testing section. |
| `SIMULATION_CONCURRENCY` | Optional. Claude calls in flight at once within a simulation batch, from 1 to 10. The default is 4. |

### Deploying to Vercel

Import the repository in Vercel and add the environment variables listed in the previous section under **Project → Settings → Environment Variables**. Use your hosted Supabase project's URL and publishable or anon key, and a real `ANTHROPIC_API_KEY` (mark it Sensitive). Don't set `ANTHROPIC_BASE_URL` in production. `NEXT_PUBLIC_*` values are built into the app, so redeploy after changing them. Until the Supabase variables are set, every page redirects to `/setup`, which lists what's missing.

The app is served at https://simulate.sapian.io/workspace. Opening that address sends a signed-out person to https://accounts.sapian.io and, after they sign in, back to https://simulate.sapian.io/workspace/dashboard. https://simulate.sapian.io by itself redirects to the Simulate page on Wix. Pane and the other Sapian apps use this same Clerk instance, so it is one account across them. Set `CLERK_DISABLE_AUTO_PROXY=1`. The secret has to be the complete key from the Sapian Clerk instance; Clerk stays off, and the workspace stays open, when the stored value is truncated. In the Clerk dashboard, allow `https://simulate.sapian.io` under redirect URLs, turn on the Supabase integration so session tokens include `role: authenticated`, and in the Supabase dashboard add Clerk as a third-party provider with the domain `clerk.sapian.io`.

Set up the hosted database once by pasting `supabase/production-setup.sql` into the Supabase **SQL editor** and running it. If you already ran an earlier copy of that script, run `supabase/migrations/20261209000100_clerk_user_ids.sql` as well. It stores the owner of each row as the Clerk user id and does not change `public.populations`. It needs the customer CSV already imported into `public.populations`, and it runs in a single transaction that rolls back if anything fails or if `public.populations` would change. Alternatively, run `npx supabase link --project-ref <ref>` and then `npx supabase db push`. After changing a migration, rebuild the script with `npm run setup-sql:build`; a unit test fails if it is out of date. Simulation batches and report generation run as API routes with `maxDuration` of 300 seconds. **Settings** in the app shows whether Claude and Supabase are configured, without revealing any keys.

### Customer profiles

Customers come from the CSV import in `public.populations`, with one row per customer: `customer_id`, `age`, `gender`, `location`, `occupation`, `education`, `annual_income`, `personality`, `values`, `interests`, `customer_summary`, and so on. The app never writes to that table and doesn't change its grants or row-level security. It reads the table through two read-only views:

- `customer_profiles` maps each row to the app's profile shape. The `id` is a stable UUID derived from `customer_id`. `location` ("Austin TX") is split into `city` and `region`, `annual_income` ("$115,000") becomes a number, `interests` becomes a list, and `customer_summary` becomes `bio`. The text columns (`personality`, `motivations`, `pain_points`, `objections` and the rest) are passed through, so the model sees the whole person. The source `purchase_likelihood` and `product_interest` scores are left out so they can't anchor the simulated answers. Attributes the CSV doesn't have, such as country, industry and children, are null; the planner isn't offered them, and the breakdown hides them.
- `customer_populations` presents the import as a single population.

Only signed-in users can read the views. The base table keeps row-level security with no policies, so it isn't readable directly through the API. `supabase/seed.sql` loads 1,200 deterministic synthetic rows in the same CSV shape for local development; it is generated by `npm run seed:generate`.

## Testing

```bash
npm test                 # unit tests: analysis guard, sampler, quotas, breakdown, criteria, simulation schema and prompt
npm run typecheck && npm run lint
```

End-to-end tests (Playwright) run the whole flow in a real browser, against local Supabase and a mock Claude API. The mock returns real Messages API responses and can be switched into error modes.

```bash
npm run mock:anthropic   # terminal 1, :4010
# .env.local: ANTHROPIC_API_KEY=anything, ANTHROPIC_BASE_URL=http://127.0.0.1:4010
npm run dev              # terminal 2
npx playwright install chromium
npm run test:e2e
```

For customer simulation, `POST /__mock/scenario` also accepts `failFor: { names: ["Customer Name"], kind: "error" | "invalid" }` to fail specific customers, `flakyEvery: n` to make every nth call return invalid output once (the corrective retry then fixes it), and `delayMs` to slow responses down.

They cover:
- invalid input, and AI errors (500, 429, rejected key, invalid output), where nothing is saved;
- missing information: the mock deliberately invents a name, a price and a target market, and the guard removes them;
- a successful analysis, followed by editing, saving and confirming;
- automatic population selection;
- size and segment adjustment, and the non-target minimum;
- duplicate prevention at the database level;
- reproducibility verification and confirmation;
- a batched simulation with extra concurrent workers, pausing and resuming, and closing the tab mid-run;
- automatic resume, recovery of customers held by a crashed worker, and waiting out rate limits without using up attempts;
- a customer that fails all 3 attempts, then succeeds when retried;
- one synthetic response per selected customer, scores within range, customer profiles unchanged, and duplicate responses rejected by the database;
- the population locking once a simulation has started;
- the MVP flow: dashboard and navigation, idea form validation, the analysis review, choosing a population with real counts and sampling only from it, a full simulation, and the report, whose figures are checked against SQL;
- a narrative citing invented numbers is rejected and corrected; double submissions create one simulation; history and dashboard stats; mobile layout;
- response storage: the complete response, model, prompt version, timestamps and status; retrieval by simulation, customer and population; a second user and anonymous callers denied at both the API and the database; concurrent and repeated saves producing one row; malformed responses rejected; profiles unchanged.

## How it fits together

| Path | What it does |
| --- | --- |
| `src/lib/analysis/` | Input and output schemas, the Claude prompt, the guard against invented information, and the handoff to customer retrieval |
| `src/lib/customers/` | Customer filters and retrieval from Supabase |
| `src/lib/population/` | Segment planning (Claude), seeded stratified sampling, the breakdown, and save/verify |
| `src/lib/simulation/` | Idea snapshot, response schema, per-customer prompt, the batch engine, and result summaries |
| `src/lib/report/` | Backend statistics, theme discovery and assignment, the narrative prompt and schema, and the number guard |
| `src/app/api/` | Authenticated route handlers. Claude is only called from here |
| `supabase/migrations/` | Schema, RLS, the catalog function, and the atomic `save_population_selection` RPC, and the simulation work queue RPCs |

The database enforces no duplicate customers within a simulation (`unique (simulation_id, customer_id)`). Each member keeps its permanent `customer_id` and `population_id`. Because `customer_profiles` is a view, `save_population_selection` checks that every member exists in it instead of relying on a foreign key.

A simulation run copies the confirmed population into `simulation_run_items`, a work queue. Each batch claims customers with a time-limited lease (`FOR UPDATE SKIP LOCKED`), so several workers never process the same customer. If a worker disappears, its customers are reclaimed when the lease expires. `simulation_responses` allows one row per customer and simulation, and responses can't be updated. Rate limits and configuration errors hand customers back without using up an attempt. Other failures use one of 3 attempts.

### Response storage and retrieval

| What | Where |
| --- | --- |
| Complete structured response | `simulation_responses.response` (jsonb). It includes `customer_id` and `simulation_id`, which the server assigns. The typed columns (`product_interest`, `price_reaction`, …) are copies, and check constraints keep them equal to the JSON. |
| Profile the model saw | `simulation_responses.customer_snapshot`. `customer_profiles` is read-only for every app user. |
| Model and prompt version | `simulation_responses.model`, `prompt_version` |
| Timestamps and processing status | `simulation_responses.created_at`; `simulation_run_items.status`, `attempts`, `started_at`, `finished_at`, `last_error`; both combined in the `simulation_customer_results` view |
| One response per customer per simulation | `unique (simulation_id, customer_id)`. Saving again, or saving with a stale lease, writes nothing. |

Retrieval goes through the signed-in user's session, so results only ever include their own simulations:

- `GET /api/responses?simulationId=&customerId=&populationId=&limit=&offset=`: any combination of filters, at least one required, up to 200 per page.
- `GET /api/simulations/:id/responses?limit=&offset=`
- `GET /api/simulations/:id/results?status=pending|processing|completed|failed`: every selected customer's processing status, with its response ID once completed.

Authorization:
- `simulation_responses` has a select policy for the owner and no write grants for `anon` or `authenticated`.
- Responses are written only by `record_simulation_response`. It is `SECURITY DEFINER`, checks that the caller owns the run and holds the customer's lease, and builds the profile snapshot itself.

For aggregation, these `security_invoker` views respect the same row-level security:
- `simulation_response_facts`: one typed row per response, with scores, categories and the customer's demographics at simulation time;
- `simulation_response_features`: one row per feature preference;
- `simulation_response_answers`: one row per research answer, with the question text from the run's frozen idea.
