<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# SIMULATE

Read before each task. Stop and ask if instructions conflict. Follow the founder's
approved demo scope. Keep the CSV sample and local draft open. Private runs require
hosted Clerk sign-in, a verified adult invitation, consent and the Claude queue.
Never use an email as proof of identity. Public sharing stays disabled.

Pre-launch founders stress test an idea with synthetic customers and an adversarial
board. The report covers purchase-intent ranges, ranked objections with percentages,
segment results and board verdicts with dissent. Find reasons the idea could fail.
No predictions or advice. Free invite-only beta for about 20 founders. No payments.

## Architecture and build order

Next.js on Vercel, hosted Clerk, Supabase Postgres with RLS, queue and worker,
two AI provider families and embeddings. Hosted checkout later. Ask before adding
major services or dependencies. Never build login or billing by hand.

Work one step at a time. Each must run and pass tests before the next.

1. Mock CLI engine with tests.
2. Schema with row-level security.
3. Intake, progress and report pages.
4. Job queue.
5. Sign-in.
6. Real models and second provider.
7. Backtest harness.
8. Public sharing.

## Hard rules

- Server environment variables only for secrets. Never expose them to client code,
  Git, logs or chat. Ignore env files except a names-only .env.example.
- Adults 18+ only. Enforce owner-only reads with RLS and all limits on the server.
- Hard maximum constant for personas and per-user run caps. Log tokens and estimated
  cost per run. Failed runs do not count. Handle outages and report partial failures.
- Score free text by similarity to five reference statements (1–5), averaging several
  wordings. No direct model star ratings as the primary score.
- Show bootstrap ranges and sample sizes. Use two model families for live results.
  Treat disagreement as uncertainty. Demonstrate improvement over a one-prompt baseline.
- Seed deterministic personas and store permanent attributes separately from reactions.
  Fence untrusted idea text in prompts and explicitly treat it as data.
- simulate_engine/contract.py is frozen. Ask before editing. Offline word overlap
  is for tests only. Never present it as a real result.
- Say stress test. Never claim proven performance without backtests. Label reports
  EXPERIMENTAL and disclose models, persona count, seed, engine version and limits.
  Identify unavailable metadata and sample content. Never invent statistics.
- Terms and privacy policy required before real submissions. Disclose AI processing.
- Keep raw customer CSV local. Do not log rows or send them to external services.

## Workflow

Explain changes in two or three plain sentences before editing. Write scoring and
aggregation tests first. Keep modules small and documented. Do not guess. Verify
the app, tests and secret-free diff. Commit each working step. Explain how to run
and test afterwards.

- Engine tests: pytest
- Mock engine: python -m simulate_engine.cli idea.json --n 150 --seed 1 --model mock
- Demo: npm run dev and open /workspace
- Web checks: npm test and npm run build
- Regenerate aggregate locally: python baseline.py /path/to/customers.csv
