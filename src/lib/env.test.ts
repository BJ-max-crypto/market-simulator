import { afterEach, describe, expect, it } from "vitest";
import { isClerkConfigured, isUsableClerkSecret, savedDataUnavailableMessage } from "./env";

const CLERK_KEYS = ["NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"] as const;

function restore(saved: Record<(typeof CLERK_KEYS)[number], string | undefined>) {
  for (const key of CLERK_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
}

describe("Clerk secret", () => {
  const saved = Object.fromEntries(CLERK_KEYS.map((key) => [key, process.env[key]])) as Record<
    (typeof CLERK_KEYS)[number],
    string | undefined
  >;

  afterEach(() => {
    restore(saved);
  });

  it("accepts a full live or test secret", () => {
    expect(isUsableClerkSecret(`sk_live_${"a".repeat(40)}`)).toBe(true);
    expect(isUsableClerkSecret(`sk_test_${"B".repeat(20)}`)).toBe(true);
    expect(isUsableClerkSecret(`sk_live_${"a".repeat(10)}-${"b".repeat(10)}`)).toBe(true);
  });

  it("rejects a truncated, short, or non-ascii secret", () => {
    expect(isUsableClerkSecret("sk_live_g\u2026bJVv")).toBe(false);
    expect(isUsableClerkSecret("sk_live_short")).toBe(false);
    expect(isUsableClerkSecret("sk_live_")).toBe(false);
    expect(isUsableClerkSecret("")).toBe(false);
    expect(isUsableClerkSecret(undefined)).toBe(false);
  });

  it("turns Clerk on only when the publishable key and a usable secret are both set", () => {
    delete process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
    delete process.env.CLERK_SECRET_KEY;
    expect(isClerkConfigured()).toBe(false);

    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "pk_test_publishable";
    process.env.CLERK_SECRET_KEY = "sk_live_g\u2026bJVv";
    expect(isClerkConfigured()).toBe(false);
    expect(savedDataUnavailableMessage()).toContain("incomplete");

    process.env.CLERK_SECRET_KEY = `sk_live_${"a".repeat(40)}`;
    expect(isClerkConfigured()).toBe(true);
    expect(savedDataUnavailableMessage()).toBe("Could not load this data. Please try again.");
  });
});
