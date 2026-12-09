import { z } from "zod";
import type { ReportRow } from "./statistics";

export type ThemeDefinition = { id: string; label: string; description: string };

export type ThemeCount = ThemeDefinition & {
  count: number;
  share: number;
  bySegment: Record<string, number>;
  examples: string[];
};

export type ReportThemes = {
  motivations: ThemeCount[];
  objections: ThemeCount[];
  unclassifiedMotivations: number;
  respondentsWithoutObjections: number;
  sampledForDiscovery: number;
};

export type ThemeAssignment = { ref: string; motivation: string; objections: string[] };

export const DISCOVERY_SAMPLE_SIZE = 120;
export const CLASSIFY_CHUNK_SIZE = 80;

const text = (max: number) => z.string().trim().min(1).max(max);
const theme = z.object({
  label: text(80).describe("A short, specific theme name, e.g. 'Saves time on meal planning'."),
  description: text(240).describe("One sentence describing what responses in this theme have in common."),
});

export const ThemeDiscoverySchema = z.object({
  motivation_themes: z.array(theme).min(1).max(8),
  objection_themes: z.array(theme).min(1).max(8),
});

export type ThemeDiscovery = z.infer<typeof ThemeDiscoverySchema>;

/** Evenly spaced, deterministic sample so discovery sees every part of the response set. */
export function sampleRows<T>(rows: T[], size: number): T[] {
  if (rows.length <= size) return rows;
  const step = rows.length / size;
  return Array.from({ length: size }, (_, i) => rows[Math.floor(i * step)]);
}

export function renderResponseLine(ref: string, row: ReportRow, segmentLabel: string): string {
  const objections = row.main_objections.length ? row.main_objections.map((o) => `"${o}"`).join("; ") : "none";
  return `${ref} [${segmentLabel}] motivation: "${row.primary_motivation}" | objections: ${objections}`;
}

export function toDefinitions(prefix: "M" | "O", themes: ThemeDiscovery["motivation_themes"]): ThemeDefinition[] {
  return themes.map((t, i) => ({ id: `${prefix}${i + 1}`, label: t.label, description: t.description }));
}

/**
 * Schema for classifying one chunk. Refs and theme IDs are enums, and every
 * ref must be classified exactly once, so counts can't drift from the data.
 */
export function buildAssignmentSchema(refs: string[], motivationIds: string[], objectionIds: string[]) {
  return z
    .object({
      assignments: z.array(
        z.object({
          ref: z.enum(refs as [string, ...string[]]),
          motivation: z.enum(["none", ...motivationIds] as [string, ...string[]]).describe("The best-matching motivation theme, or none."),
          objections: z
            .array(z.enum(objectionIds as [string, ...string[]]))
            .max(3)
            .describe("Objection themes this response raises. Empty if it raises none."),
        }),
      ),
    })
    .superRefine((value, ctx) => {
      const seen = new Set<string>();
      for (const a of value.assignments) {
        if (seen.has(a.ref)) ctx.addIssue({ code: "custom", path: ["assignments"], message: `${a.ref} is listed more than once.` });
        seen.add(a.ref);
      }
      const missing = refs.filter((r) => !seen.has(r));
      if (missing.length) {
        ctx.addIssue({ code: "custom", path: ["assignments"], message: `Classify every response. Missing: ${missing.join(", ")}.` });
      }
    });
}

/** Counts theme assignments against the actual responses and picks verbatim examples. */
export function countThemes(
  rows: ReportRow[],
  assignments: Map<string, { motivation: string; objections: string[] }>,
  motivationDefs: ThemeDefinition[],
  objectionDefs: ThemeDefinition[],
  sampledForDiscovery: number,
): ReportThemes {
  const n = rows.length;
  const tally = (defs: ThemeDefinition[], pick: (a: { motivation: string; objections: string[] }) => string[], quote: (r: ReportRow) => string | null) =>
    defs
      .map((def) => {
        const matched = rows.filter((r) => {
          const a = assignments.get(r.id);
          return a ? pick(a).includes(def.id) : false;
        });
        const bySegment: Record<string, number> = {};
        for (const r of matched) bySegment[r.segment_key] = (bySegment[r.segment_key] ?? 0) + 1;
        const examples = [...new Set(matched.map(quote).filter((q): q is string => !!q))]
          .sort((a, b) => a.length - b.length)
          .slice(0, 3);
        return { ...def, count: matched.length, share: n ? Math.round((matched.length / n) * 1000) / 1000 : 0, bySegment, examples };
      })
      .sort((a, b) => b.count - a.count);

  const motivations = tally(motivationDefs, (a) => [a.motivation], (r) => r.primary_motivation);
  const objections = tally(
    objectionDefs,
    (a) => a.objections,
    // With several objections we can't tell which one matched the theme, so only single-objection answers are quoted.
    (r) => (r.main_objections.length === 1 ? r.main_objections[0] : null),
  );
  return {
    motivations,
    objections,
    unclassifiedMotivations: rows.filter((r) => (assignments.get(r.id)?.motivation ?? "none") === "none").length,
    respondentsWithoutObjections: rows.filter((r) => !(assignments.get(r.id)?.objections.length)).length,
    sampledForDiscovery,
  };
}
