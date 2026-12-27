# market-simulator

## SIMULATE offline stress test

Use fictional ideas only. The mock uses the input as a random seed and
selects canned responses. The board uses fixed examples. All percentages
are synthetic test data and provide no evidence about demand.

In the prepared cloud terminal run

```bash
cd /workspace/market-simulator
source /workspace/.simulate-venv/bin/activate
pytest
python -m simulate_engine.cli idea.json --n 150 --seed 1 --model mock
```

Use a JSON object with a single string field named `idea`. The local
command accepts 1–500 personas. The seed controls the population.
No network calls, accounts, or API keys are involved.

The offline scorer averages word overlap across three phrasings for
each of five intent levels. Ties are excluded and counted as failures.
Intent is the share of usable responses at levels 4 or 5. Each response
has one mock objection. Objections are ranked by frequency. Percentage
pairs are 95% bootstrap intervals from 1,000 resamples within each group.
Small or uniform groups can give identical endpoints. These ranges only
describe variation within the mock sample.

The single-prompt baseline is a fixture for future comparison.
No backtest or advantage over the baseline has been established.

## Step 2 — Supabase database

Run `bash supabase/test.sh` from the repository root with Docker running.
It starts a disposable PostgreSQL 17 container with external networking
disabled, applies the migration, tests permissions and limits, then stops
the container. No project keys are needed. The test setup simulates
Supabase roles and trusted JWT claims. Never run the test SQL in Supabase.

For a fresh development project, run only
`supabase/migrations/20261227000100_simulate.sql` once in the Supabase
SQL Editor. API keys alone cannot apply this schema. Verify access again
with real Clerk sessions after configuring Clerk as a trusted provider.

- Only the trusted server may create founder records after verifying
  invitation and adult eligibility. It must supply a positive run limit.
  Timestamps record these checks and cannot perform them.
- Use authenticated user tokens for reads. The verified subject must
  match the founder's Clerk ID. Anonymous users have no table access.
- The service role bypasses row security. Keep it server-side and derive
  ownership from verified identity. Never accept an owner ID from a form.
- Reserve an available slot from 1 through the founder's limit on insert.
  Retry a different slot on a collision. Queued, running and completed
  runs occupy slots for the beta lifetime. Mark failures failed to free
  their slots. Record actual tokens and cost even on failure.
- The mock CLI remains offline. No database requests are made by the CLI.
