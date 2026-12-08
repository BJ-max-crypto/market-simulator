<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Cursor Cloud specific instructions

- Local stack: `npx supabase start -x storage-api,imgproxy,edge-runtime,logflare,vector,supavisor`, then `npx supabase db reset` (migrations plus 3,000 seeded profiles). There is no host `psql`. Use `docker exec supabase_db_market-simulator psql -U postgres`.
- On the cloud VM, Docker containers can't reach each other unless iptables uses the legacy backend (`update-alternatives --set iptables /usr/sbin/iptables-legacy`, same for `ip6tables`) before `dockerd` starts. If `supabase start` fails with `DbSetupError`, check this first.
- Never commit keys. `.env.local` is git-ignored. For tests without a real Claude key, run `npm run mock:anthropic` and set `ANTHROPIC_BASE_URL=http://127.0.0.1:4010` in `.env.local`.
- Checks: `npm test`, `npm run typecheck`, `npm run lint`, and `npm run test:e2e` (needs Supabase, the mock and `npm run dev` running). Restart the mock after editing `scripts/mock-anthropic.ts`. It doesn't reload.
- After navigation, Next.js keeps the previous route mounted but hidden, so e2e locators may need `:visible`.
