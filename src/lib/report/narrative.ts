import { z } from "zod";
import { renderIdea } from "@/lib/simulation/prompt";
import type { IdeaSnapshot } from "@/lib/simulation/schema";
import { allowedNumbers, findUnsupportedNumbers } from "./number-guard";
import type { ReportRow, ReportStatistics } from "./statistics";
import type { ReportThemes } from "./themes";

export const REPORT_PROMPT_VERSION = "research-report-v1";

export const VERDICTS = ["strong_signal", "promising", "mixed", "weak_signal"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_LABELS: Record<Verdict, string> = {
  strong_signal: "Strong signal",
  promising: "Promising",
  mixed: "Mixed",
  weak_signal: "Weak signal",
};

export type Quote = { segment: string; interest: number; likelihood: number; quote: string };

export type NarrativeInput = {
  idea: IdeaSnapshot;
  weaknesses: { statement: string; area: string; severity: string }[];
  statistics: ReportStatistics;
  themes: ReportThemes;
  quotes: Quote[];
};

const text = (max: number) => z.string().trim().min(1).max(max);
const point = z.object({
  title: text(100),
  detail: text(600),
  evidence: text(300).describe("The statistic or theme from the data that supports this point."),
});

export function buildNarrativeSchema(input: NarrativeInput) {
  const segmentKeys = input.statistics.segments.map((s) => s.key);
  const allowed = narrativeAllowedNumbers(input);
  return z
    .object({
      headline: text(160).describe("One sentence capturing the main finding."),
      executive_summary: text(1200),
      overall_interest: text(800).describe("Interpretation of interest and purchase likelihood."),
      segment_insights: z
        .array(z.object({ segment: z.enum(segmentKeys as [string, ...string[]]), insight: text(500) }))
        .max(segmentKeys.length),
      motivations_insight: text(800),
      objections_insight: text(800),
      pricing_feedback: text(1000),
      feature_insights: text(800),
      weaknesses: z.array(point).min(1).max(6),
      opportunities: z.array(point).min(1).max(6),
      final_assessment: z.object({
        verdict: z.enum(VERDICTS),
        summary: text(1000),
        next_steps: z.array(text(300)).min(1).max(5).describe("Concrete validation steps with real customers."),
        confidence_note: text(600).describe("Limits of this synthetic simulation and what it can't tell you."),
      }),
    })
    .superRefine((value, ctx) => {
      const segments = value.segment_insights.map((s) => s.segment);
      if (new Set(segments).size !== segments.length) {
        ctx.addIssue({ code: "custom", path: ["segment_insights"], message: "Describe each segment once." });
      }
      for (const problem of findUnsupportedNumbers(value, allowed)) {
        ctx.addIssue({
          code: "custom",
          path: problem.path,
          message: `Contains numbers that are not in the provided statistics: ${problem.numbers.join(", ")}. Cite only figures from <statistics>, <themes> or <quotes>, or describe the finding without a number.`,
        });
      }
    });
}

export type ReportNarrative = z.infer<ReturnType<typeof buildNarrativeSchema>>;

export function narrativeAllowedNumbers(input: NarrativeInput): Set<number> {
  return allowedNumbers(
    input.statistics,
    input.themes.motivations.map((t) => ({ count: t.count, share: t.share, bySegment: t.bySegment })),
    input.themes.objections.map((t) => ({ count: t.count, share: t.share, bySegment: t.bySegment })),
    input.themes.unclassifiedMotivations,
    input.themes.respondentsWithoutObjections,
    input.quotes.map((q) => [q.interest, q.likelihood]),
    // Figures the founder wrote into the idea are theirs to cite, not invented statistics.
    renderIdea(input.idea),
    input.weaknesses.map((w) => w.statement),
  );
}

/** A spread of real quotes chosen by the backend: the most and least interested, plus the middle. */
export function selectQuotes(rows: ReportRow[], segmentLabel: (key: string) => string, count = 8): Quote[] {
  const sorted = [...rows].sort((a, b) => b.product_interest - a.product_interest || a.id.localeCompare(b.id));
  if (sorted.length <= count) return sorted.map((r) => toQuote(r, segmentLabel));
  const top = sorted.slice(0, 3);
  const bottom = sorted.slice(-3);
  const midStart = Math.floor(sorted.length / 2) - 1;
  const middle = sorted.slice(midStart, midStart + count - 6);
  return [...top, ...middle, ...bottom].map((r) => toQuote(r, segmentLabel));
}

function toQuote(r: ReportRow, segmentLabel: (key: string) => string): Quote {
  return { segment: segmentLabel(r.segment_key), interest: r.product_interest, likelihood: r.purchase_likelihood, quote: r.quote };
}

export const NARRATIVE_SYSTEM = `You are a senior market research analyst writing up the results of a SYNTHETIC customer simulation. Every respondent was an AI-simulated customer based on a fictional profile; none of this is real customer research or proof of market demand.

Rules:
- Use only the figures provided in <statistics>, <themes> and <quotes>. Never calculate, estimate or invent new numbers (no new percentages, averages, market sizes, revenue or growth figures). If you want to describe a figure that isn't provided, describe it qualitatively instead.
- Shares in the data are fractions (0.425 means 42.5%). When you cite one, write it as a percentage rounded to a whole number or one decimal place.
- Call respondents "simulated customers" or "simulated respondents", never "customers said" as if they were real.
- Do not cite outside studies, real companies' results, or real-world statistics.
- Be balanced and specific: name the segments, themes and features involved. Do not oversell; weak results should be called weak.
- Weaknesses and opportunities must each point to evidence in the data.
- Verdict: strong_signal only when interest and likelihood are high across target segments with few serious objections; weak_signal when most simulated customers are uninterested or objections dominate; otherwise promising or mixed.
- next_steps should be concrete ways to validate the findings with real people (interviews, landing-page tests, pricing tests, pilots).
- confidence_note must explain the limits of a synthetic simulation.`;

export function buildNarrativePrompt(input: NarrativeInput): string {
  const { statistics, themes } = input;
  const segmentLines = statistics.segments.map((s) => `- ${s.key}: ${s.label} (${s.intent})`).join("\n");
  const themeJson = (list: ReportThemes["motivations"]) =>
    list.map((t) => ({ id: t.id, label: t.label, description: t.description, count: t.count, share: t.share, bySegment: t.bySegment, examples: t.examples }));
  return [
    "<idea>",
    renderIdea(input.idea),
    "</idea>",
    "",
    "<analysis_weaknesses>",
    input.weaknesses.length ? input.weaknesses.map((w) => `- [${w.area}, ${w.severity}] ${w.statement}`).join("\n") : "- None identified",
    "</analysis_weaknesses>",
    "",
    "<segments>",
    segmentLines,
    "</segments>",
    "",
    "<statistics>",
    JSON.stringify(statistics),
    "</statistics>",
    "",
    "<themes>",
    JSON.stringify({
      motivations: themeJson(themes.motivations),
      objections: themeJson(themes.objections),
      unclassifiedMotivations: themes.unclassifiedMotivations,
      respondentsWithoutObjections: themes.respondentsWithoutObjections,
    }),
    "</themes>",
    "",
    "<quotes>",
    JSON.stringify(input.quotes),
    "</quotes>",
    "",
    "Write the research report for this synthetic simulation using the record_research_report tool.",
  ].join("\n");
}
