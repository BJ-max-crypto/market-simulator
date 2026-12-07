import { execFileSync } from "node:child_process";
import type { Page, Locator } from "@playwright/test";

export const MOCK_URL = process.env.MOCK_ANTHROPIC_URL ?? "http://127.0.0.1:4010";
const DB_CONTAINER = process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_market-simulator";

export type MockMode = "ok" | "error_500" | "rate_limit" | "auth_error" | "invalid_output";

export async function setMockMode(mode: MockMode) {
  const res = await fetch(`${MOCK_URL}/__mock/scenario`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode }),
  });
  if (!res.ok) throw new Error(`mock scenario failed: ${res.status}`);
}

export async function mockRequestCount(): Promise<number> {
  const res = await fetch(`${MOCK_URL}/__mock/requests`);
  const body = (await res.json()) as { requests: unknown[] };
  return body.requests.length;
}

/** Runs SQL against the local Supabase Postgres and returns rows as tab-separated strings. */
export function sql(query: string): string[][] {
  const out = execFileSync("docker", ["exec", DB_CONTAINER, "psql", "-U", "postgres", "-qtA", "-F", "\t", "-c", query], {
    encoding: "utf8",
  });
  return out
    .replace(/\n+$/, "")
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("\t"));
}

export function sqlValue(query: string): string {
  return sql(query)[0]?.[0] ?? "";
}

/** Tries a SQL statement that is expected to fail and returns the error text. */
export function sqlError(query: string): string {
  try {
    execFileSync("docker", ["exec", DB_CONTAINER, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-c", query], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return "";
  } catch (e) {
    return String((e as { stderr?: string }).stderr ?? e);
  }
}

/** Shows a visible cursor in recordings without intercepting clicks. */
export async function installCursor(page: Page) {
  await page.addInitScript(() => {
    const install = () => {
      if (document.getElementById("__pw_cursor")) return;
      const dot = document.createElement("div");
      dot.id = "__pw_cursor";
      Object.assign(dot.style, {
        position: "fixed",
        left: "0px",
        top: "0px",
        width: "18px",
        height: "18px",
        marginLeft: "-9px",
        marginTop: "-9px",
        borderRadius: "50%",
        background: "rgba(79, 70, 229, 0.35)",
        border: "2px solid rgba(79, 70, 229, 0.9)",
        pointerEvents: "none",
        zIndex: "2147483647",
        transition: "transform 80ms ease",
      });
      document.documentElement.appendChild(dot);
      document.addEventListener(
        "mousemove",
        (e) => {
          dot.style.left = `${e.clientX}px`;
          dot.style.top = `${e.clientY}px`;
        },
        true,
      );
      document.addEventListener("mousedown", () => (dot.style.transform = "scale(0.7)"), true);
      document.addEventListener("mouseup", () => (dot.style.transform = "scale(1)"), true);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
    else install();
  });
}

/** Moves the visible cursor onto an element before acting on it. */
export async function point(locator: Locator) {
  await locator.scrollIntoViewIfNeeded();
  await locator.hover();
}

export async function clickVisibly(locator: Locator) {
  await point(locator);
  await locator.click();
}

export async function fillVisibly(locator: Locator, value: string) {
  await point(locator);
  await locator.click();
  await locator.fill(value);
}
