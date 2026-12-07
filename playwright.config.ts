import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against a local stack:
 *   npx supabase start && npx supabase db reset   (schema + seeded customer profiles)
 *   npm run mock:anthropic                        (mock Claude API on :4010)
 *   npm run dev                                   (with ANTHROPIC_BASE_URL=http://127.0.0.1:4010)
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    viewport: { width: 1280, height: 800 },
    video: { mode: "on", size: { width: 1280, height: 800 } },
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } }],
});
