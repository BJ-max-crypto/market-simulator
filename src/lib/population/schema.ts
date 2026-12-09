import { z } from "zod";
import { CustomerFilterSchema } from "@/lib/customers/types";

export const SEGMENT_INTENTS = ["target", "adjacent", "skeptic", "baseline"] as const;
export type SegmentIntent = (typeof SEGMENT_INTENTS)[number];

export const SegmentSchema = z.object({
  key: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{0,39}$/, "Use lowercase letters, numbers, and dashes.")
    .describe("Short unique kebab-case identifier, e.g. 'urban-young-professionals'."),
  label: z.string().trim().min(1).max(80),
  intent: z
    .enum(SEGMENT_INTENTS)
    .describe(
      "target = likely customers; adjacent = plausible but less obvious; skeptic = likely uninterested or resistant; baseline = general population for comparison.",
    ),
  rationale: z.string().trim().min(1).max(400).describe("Why this segment belongs in the panel."),
  share: z.number().min(0).max(1).describe("Fraction of the population for this segment. Shares sum to 1."),
  filter: CustomerFilterSchema.describe(
    "Attribute filter. Use only values from the customer attribute catalog. Omit a field to leave it unconstrained.",
  ),
});

export type Segment = z.infer<typeof SegmentSchema>;

export const SelectionCriteriaSchema = z
  .object({
    segments: z.array(SegmentSchema).min(1, "Add at least one segment.").max(8, "Use at most 8 segments."),
    notes: z.string().trim().max(1000).nullish(),
    /** Customer populations to sample from. Null or absent means every population. */
    populationIds: z.array(z.uuid()).min(1).max(10).nullish(),
  })
  .superRefine((criteria, ctx) => {
    const keys = new Set<string>();
    criteria.segments.forEach((segment, i) => {
      if (keys.has(segment.key)) {
        ctx.addIssue({ code: "custom", path: ["segments", i, "key"], message: "Segment keys must be unique." });
      }
      keys.add(segment.key);
    });
  });

export type SelectionCriteria = z.infer<typeof SelectionCriteriaSchema>;

export const MIN_POPULATION_SIZE = 10;
export const MAX_POPULATION_SIZE = 1000;
// Share of the panel that must come from segments other than likely buyers.
export const MIN_NON_TARGET_SHARE = 0.15;

export const RunSelectionRequestSchema = z.object({
  size: z
    .int("Population size must be a whole number.")
    .min(MIN_POPULATION_SIZE, `Choose at least ${MIN_POPULATION_SIZE} customers.`)
    .max(MAX_POPULATION_SIZE, `Choose at most ${MAX_POPULATION_SIZE} customers.`),
  seed: z.string().trim().min(1).max(64).nullish(),
  criteria: SelectionCriteriaSchema,
});

export type SegmentReport = {
  key: string;
  label: string;
  intent: SegmentIntent;
  requested: number;
  available: number;
  selected: number;
  shortfall: number;
};

export type SelectionReport = {
  segments: SegmentReport[];
  backfilled: number;
  warnings: string[];
};
