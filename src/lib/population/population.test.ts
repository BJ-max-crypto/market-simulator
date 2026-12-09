import { describe, expect, it } from "vitest";
import type { CustomerAttributeCatalog, CustomerProfile, CustomerRef } from "@/lib/customers/types";
import { NOT_RECORDED, computeBreakdown } from "./breakdown";
import { finalizePlannedCriteria, hasRequiredMix, normalizeShares, sanitizeFilter } from "./criteria";
import { allocateQuotas, selectMembers, seededShuffle } from "./sampler";
import type { Segment } from "./schema";

const refs = (prefix: string, n: number, population = "pop-1"): CustomerRef[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}-${String(i).padStart(4, "0")}`, population_id: population }));

const segment = (key: string, intent: Segment["intent"], share: number): Segment => ({
  key,
  label: key,
  intent,
  rationale: "test",
  share,
  filter: {},
});

const catalog: CustomerAttributeCatalog = {
  total_customers: 10,
  populations: [{ id: "11111111-1111-4111-8111-111111111111", slug: "us", name: "US", customer_count: 10 }],
  age: { min: 16, max: 85 },
  annual_income: { min: 0, max: 400000 },
  genders: ["female", "male", "non-binary"],
  countries: ["United States"],
  regions: ["California", "Texas"],
  urbanicity: ["rural", "suburban", "urban"],
  occupations: ["Teacher", "Software Engineer"],
  industries: ["Education", "Technology"],
  employment_statuses: ["full-time", "retired"],
  education_levels: ["Bachelor's degree"],
  interests: ["cooking", "fitness"],
  tech_adoption: ["innovator", "laggard"],
  price_sensitivity: ["high", "low", "medium"],
  has_children: true,
};

describe("allocateQuotas", () => {
  it("sums exactly to the requested size", () => {
    for (const size of [10, 33, 100, 257]) {
      const quotas = allocateQuotas([{ share: 0.45 }, { share: 0.2 }, { share: 0.2 }, { share: 0.15 }], size);
      expect(quotas.reduce((a, b) => a + b, 0)).toBe(size);
    }
  });
});

describe("seededShuffle", () => {
  it("is deterministic for a seed and independent of input order", () => {
    const items = refs("c", 50);
    const a = seededShuffle(items, "seed-1", "seg").map((r) => r.id);
    const b = seededShuffle([...items].reverse(), "seed-1", "seg").map((r) => r.id);
    const c = seededShuffle(items, "seed-2", "seg").map((r) => r.id);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
});

describe("selectMembers", () => {
  const segments = [segment("target", "target", 0.6), segment("skeptic", "skeptic", 0.2), segment("baseline", "baseline", 0.2)];
  const shared = refs("shared", 40);
  const candidatesBySegment = new Map([
    ["target", [...refs("t", 100), ...shared]],
    ["skeptic", [...refs("s", 100), ...shared]],
    ["baseline", [...refs("t", 100), ...refs("s", 100), ...shared]],
  ]);

  it("never selects the same customer twice, even across overlapping segments", () => {
    const { members } = selectMembers({ segments, size: 120, seed: "x", candidatesBySegment, backfillPool: null });
    expect(members).toHaveLength(120);
    expect(new Set(members.map((m) => m.customer_id)).size).toBe(120);
    expect(members.map((m) => m.position)).toEqual([...Array(120).keys()]);
  });

  it("includes non-target customers in proportion to their share", () => {
    const { members, report } = selectMembers({ segments, size: 100, seed: "x", candidatesBySegment, backfillPool: null });
    expect(members.filter((m) => m.intent === "target")).toHaveLength(60);
    expect(members.filter((m) => m.intent !== "target")).toHaveLength(40);
    expect(report.segments.every((r) => r.shortfall === 0)).toBe(true);
  });

  it("reproduces the same members from the same seed and pools", () => {
    const run = () =>
      selectMembers({ segments, size: 100, seed: "repro", candidatesBySegment, backfillPool: null }).members.map(
        (m) => m.customer_id,
      );
    expect(run()).toEqual(run());
  });

  it("reports shortfalls and backfills from the general pool", () => {
    const small = new Map([
      ["target", refs("t", 5)],
      ["skeptic", []],
      ["baseline", refs("b", 10)],
    ]);
    const pool = [...refs("t", 5), ...refs("b", 10), ...refs("x", 200)];
    const { members, report } = selectMembers({ segments, size: 50, seed: "x", candidatesBySegment: small, backfillPool: pool });
    expect(members).toHaveLength(50);
    expect(new Set(members.map((m) => m.customer_id)).size).toBe(50);
    expect(report.segments.find((r) => r.key === "skeptic")).toMatchObject({ available: 0, selected: 0, shortfall: 10 });
    expect(report.backfilled).toBeGreaterThan(0);
    expect(report.warnings.join(" ")).toMatch(/No customers match "skeptic"/);
  });

  it("returns fewer members with a warning when the database runs out", () => {
    const tiny = new Map([["target", refs("t", 3)], ["skeptic", refs("s", 2)], ["baseline", []]]);
    const { members, report } = selectMembers({
      segments,
      size: 20,
      seed: "x",
      candidatesBySegment: tiny,
      backfillPool: [...refs("t", 3), ...refs("s", 2)],
    });
    expect(members).toHaveLength(5);
    expect(report.warnings.join(" ")).toMatch(/Only 5 customers could be selected/);
  });
});

describe("criteria", () => {
  it("normalizes shares to sum to 1", () => {
    const result = normalizeShares([segment("a", "target", 3), segment("b", "skeptic", 1)]);
    expect(result.map((s) => s.share)).toEqual([0.75, 0.25]);
  });

  it("requires a minimum share of non-target customers", () => {
    expect(hasRequiredMix({ segments: [segment("a", "target", 1)] })).toBe(false);
    expect(hasRequiredMix({ segments: [segment("a", "target", 0.85), segment("b", "skeptic", 0.15)] })).toBe(true);
  });

  it("drops values that don't exist in the database and canonicalizes case", () => {
    const warnings: string[] = [];
    const filter = sanitizeFilter(
      { occupations: ["teacher", "Astronaut"], ageMin: 60, ageMax: 30, regions: ["Mars"] },
      catalog,
      "Seg",
      warnings,
    );
    expect(filter).toEqual({ occupations: ["Teacher"], ageMin: 30, ageMax: 60 });
    expect(warnings).toHaveLength(2);
  });

  it("drops filters on attributes the customer database doesn't record", () => {
    const imported: CustomerAttributeCatalog = {
      ...catalog,
      countries: [],
      urbanicity: [],
      employment_statuses: [],
      tech_adoption: [],
      has_children: false,
    };
    const warnings: string[] = [];
    const filter = sanitizeFilter(
      { ageMin: 65, hasChildren: true, urbanicity: ["rural"], employmentStatuses: ["retired"], techAdoption: ["laggard"] },
      imported,
      "Retirees",
      warnings,
    );
    expect(filter).toEqual({ ageMin: 65 });
    expect(warnings).toHaveLength(4);
    expect(warnings.join(" ")).toMatch(/doesn't record children/);
  });

  it("adds a baseline segment when a plan only targets likely buyers", () => {
    const { criteria, warnings } = finalizePlannedCriteria(
      { segments: [segment("buyers", "target", 1)], notes: null },
      catalog,
    );
    expect(criteria.segments.map((s) => s.intent)).toEqual(["target", "baseline"]);
    expect(hasRequiredMix(criteria)).toBe(true);
    expect(criteria.segments.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1, 6);
    expect(warnings[0]).toMatch(/general-population/);
  });
});

describe("computeBreakdown", () => {
  it("counts demographics of the selected customers", () => {
    const profile = (id: string, age: number, gender: string, income: number): CustomerProfile => ({
      id,
      population_id: "pop-1",
      customer_code: id,
      display_name: id,
      age,
      gender,
      country: "United States",
      region: "Texas",
      city: "Austin",
      urbanicity: "urban",
      occupation: "Teacher",
      industry: "Education",
      employment_status: "full-time",
      annual_income: income,
      education: "Bachelor's degree",
      household_size: 2,
      has_children: false,
      interests: [],
      personal_values: [],
      tech_adoption: "innovator",
      price_sensitivity: "low",
    });
    const members = [
      { customer_id: "a", population_id: "pop-1", segment_key: "t", intent: "target" as const, position: 0 },
      { customer_id: "b", population_id: "pop-1", segment_key: "s", intent: "skeptic" as const, position: 1 },
      { customer_id: "c", population_id: "pop-1", segment_key: "s", intent: "skeptic" as const, position: 2 },
    ];
    const breakdown = computeBreakdown(members, [profile("a", 22, "female", 30000), profile("b", 40, "male", 80000), profile("c", 70, "male", 20000)], {
      segments: new Map([["t", "Target"], ["s", "Skeptics"]]),
      populations: new Map([["pop-1", "US adults"]]),
    });
    expect(breakdown.total).toBe(3);
    expect(breakdown.medianAge).toBe(40);
    expect(breakdown.gender).toEqual([{ label: "male", count: 2 }, { label: "female", count: 1 }]);
    expect(breakdown.intent).toEqual([{ label: "target", count: 1 }, { label: "skeptic", count: 2 }]);
    expect(breakdown.age.map((e) => e.label)).toEqual(["16–24", "35–44", "65+"]);
    expect(breakdown.population).toEqual([{ label: "US adults", count: 3 }]);
  });

  it("labels attributes missing from a customer's record as not recorded", () => {
    const sparse: CustomerProfile = {
      id: "a", population_id: "pop-1", customer_code: "CUST-000001", display_name: "CUST-000001",
      age: null, gender: "Female", country: null, region: "TX", city: "Austin", urbanicity: null,
      occupation: "Teacher", industry: null, employment_status: null, annual_income: null,
      education: null, household_size: null, has_children: null, interests: [], personal_values: [],
      tech_adoption: null, price_sensitivity: "medium",
    };
    const breakdown = computeBreakdown(
      [{ customer_id: "a", population_id: "pop-1", segment_key: "t", intent: "target", position: 0 }],
      [sparse],
      { segments: new Map(), populations: new Map() },
    );
    expect(breakdown.medianAge).toBeNull();
    expect(breakdown.medianIncome).toBeNull();
    expect(breakdown.age).toEqual([{ label: NOT_RECORDED, count: 1 }]);
    expect(breakdown.hasChildren).toEqual([{ label: NOT_RECORDED, count: 1 }]);
    expect(breakdown.region).toEqual([{ label: "TX", count: 1 }]);
  });
});
