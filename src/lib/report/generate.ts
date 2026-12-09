import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateStructured, getClaudeModel } from "@/lib/ai/claude";
import { currentAnalysis } from "@/lib/analysis/schema";
import { ApiError, databaseError } from "@/lib/api";
import { getAnalysis } from "@/lib/data";
import { getSelection } from "@/lib/population/engine";
import { getRun } from "@/lib/simulation/engine";
import {
  buildNarrativePrompt,
  buildNarrativeSchema,
  NARRATIVE_SYSTEM,
  REPORT_PROMPT_VERSION,
  type ReportNarrative,
  selectQuotes,
} from "./narrative";
import { computeReportStatistics, type ReportRow, type ReportStatistics } from "./statistics";
import {
  buildAssignmentSchema,
  CLASSIFY_CHUNK_SIZE,
  countThemes,
  DISCOVERY_SAMPLE_SIZE,
  renderResponseLine,
  type ReportThemes,
  sampleRows,
  ThemeDiscoverySchema,
  toDefinitions,
} from "./themes";

export type ResearchReport = {
  id: string;
  simulation_id: string;
  run_id: string;
  status: "generating" | "ready" | "failed";
  response_count: number;
  statistics: ReportStatistics | null;
  themes: ReportThemes | null;
  narrative: ReportNarrative | null;
  model: string | null;
  prompt_version: string;
  usage: Usage | null;
  error: string | null;
  is_synthetic: true;
  started_at: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

type Usage = { calls: number; input_tokens: number; output_tokens: number };

const REPORT_COLUMNS =
  "id,simulation_id,run_id,status,response_count,statistics,themes,narrative,model,prompt_version,usage,error,is_synthetic,started_at,completed_at,created_at,updated_at";

const ROW_COLUMNS = [
  "id",
  "segment_key",
  "intent",
  "product_interest",
  "purchase_likelihood",
  "value_rating:perceived_value->>rating",
  "price_reaction",
  "primary_motivation",
  "main_objections",
  "feature_preferences",
  "sentiment:overall_reaction->>sentiment",
  "quote:overall_reaction->>quote",
  "age:customer_snapshot->age",
  "price_sensitivity:customer_snapshot->>price_sensitivity",
].join(",");

const CLASSIFY_CONCURRENCY = 3;

export async function getReport(supabase: SupabaseClient, simulationId: string): Promise<ResearchReport | null> {
  const { data, error } = await supabase.from("research_reports").select(REPORT_COLUMNS).eq("simulation_id", simulationId).maybeSingle();
  if (error) throw databaseError(error, "load the report");
  return data as ResearchReport | null;
}

/** Every stored response for the simulation, read in pages so large runs aren't truncated. */
export async function loadReportRows(supabase: SupabaseClient, simulationId: string): Promise<ReportRow[]> {
  const rows: ReportRow[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from("simulation_responses")
      .select(ROW_COLUMNS)
      .eq("simulation_id", simulationId)
      .order("id")
      .range(from, from + page - 1);
    if (error) throw databaseError(error, "load the simulation responses");
    rows.push(...(data as unknown as ReportRow[]));
    if (!data || data.length < page) break;
  }
  return rows;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i], i);
      }
    }),
  );
  return results;
}

const THEMES_SYSTEM = `You analyse free-text answers from a SYNTHETIC customer simulation (AI-simulated customers, not real people). Group what simulated customers said into clear, distinct themes. Base themes only on the answers shown; do not add themes nobody mentioned. Keep labels short, specific and mutually exclusive.`;

async function buildThemes(rows: ReportRow[], label: (key: string) => string, usage: Usage): Promise<ReportThemes> {
  const sample = sampleRows(rows, DISCOVERY_SAMPLE_SIZE);
  const discovery = await generateStructured({
    system: THEMES_SYSTEM,
    prompt: [
      "Here are responses from simulated customers. Identify the main motivation themes (why they would consider the product) and objection themes (what holds them back).",
      "",
      ...sample.map((r, i) => renderResponseLine(`R${i + 1}`, r, label(r.segment_key))),
    ].join("\n"),
    toolName: "record_report_themes",
    toolDescription: "Record the motivation and objection themes found in the responses.",
    schema: ThemeDiscoverySchema,
    maxTokens: 2000,
  });
  addUsage(usage, discovery.usage);
  const motivationDefs = toDefinitions("M", discovery.data.motivation_themes);
  const objectionDefs = toDefinitions("O", discovery.data.objection_themes);
  const themeList = [
    "Motivation themes:",
    ...motivationDefs.map((t) => `- ${t.id}: ${t.label} — ${t.description}`),
    "Objection themes:",
    ...objectionDefs.map((t) => `- ${t.id}: ${t.label} — ${t.description}`),
  ].join("\n");

  const chunks: ReportRow[][] = [];
  for (let i = 0; i < rows.length; i += CLASSIFY_CHUNK_SIZE) chunks.push(rows.slice(i, i + CLASSIFY_CHUNK_SIZE));
  const assignments = new Map<string, { motivation: string; objections: string[] }>();
  await mapLimit(chunks, CLASSIFY_CONCURRENCY, async (chunk) => {
    const refs = chunk.map((_, i) => `R${i + 1}`);
    const result = await generateStructured({
      system: THEMES_SYSTEM,
      prompt: [
        themeList,
        "",
        "Classify each response below. Give the single best motivation theme (or none if no theme fits) and every objection theme it raises (up to 3, or none).",
        "",
        ...chunk.map((r, i) => renderResponseLine(refs[i], r, label(r.segment_key))),
      ].join("\n"),
      toolName: "record_theme_assignments",
      toolDescription: "Record the theme assignment for every response.",
      schema: buildAssignmentSchema(
        refs,
        motivationDefs.map((t) => t.id),
        objectionDefs.map((t) => t.id),
      ),
      maxTokens: 6000,
    });
    addUsage(usage, result.usage);
    for (const a of result.data.assignments) {
      const row = chunk[refs.indexOf(a.ref)];
      assignments.set(row.id, { motivation: a.motivation, objections: [...new Set(a.objections)] });
    }
  });

  return countThemes(rows, assignments, motivationDefs, objectionDefs, sample.length);
}

function addUsage(total: Usage, usage: { calls: number; input_tokens: number; output_tokens: number }) {
  total.calls += usage.calls;
  total.input_tokens += usage.input_tokens;
  total.output_tokens += usage.output_tokens;
}

/**
 * Builds the research report: statistics from the stored responses, themes
 * classified by Claude and counted here, then Claude's interpretation of
 * those figures. Only one generation per simulation can run at a time.
 */
export async function generateResearchReport(supabase: SupabaseClient, simulationId: string): Promise<ResearchReport> {
  const { data: token, error: beginError } = await supabase.rpc("begin_research_report", {
    p_simulation_id: simulationId,
    p_prompt_version: REPORT_PROMPT_VERSION,
  });
  if (beginError) {
    if (beginError.code === "P0001") throw new ApiError(409, "conflict", beginError.message);
    throw databaseError(beginError, "start the report");
  }

  try {
    const run = await getRun(supabase, simulationId);
    if (!run) throw new ApiError(404, "not_found", "This simulation hasn't been run.");
    const [selection, analysisRecord, rows] = await Promise.all([
      getSelection(supabase, simulationId),
      getAnalysis(supabase, run.analysis_id),
      loadReportRows(supabase, simulationId),
    ]);
    const labels = new Map((selection?.criteria.segments ?? []).map((s) => [s.key, s.label]));
    const statistics = computeReportStatistics(
      rows,
      labels,
      run.idea_snapshot.features.map((f) => f.name),
    );
    const segmentLabel = (key: string) => statistics.segments.find((s) => s.key === key)?.label ?? key;

    const usage: Usage = { calls: 0, input_tokens: 0, output_tokens: 0 };
    const themes = await buildThemes(rows, segmentLabel, usage);

    const input = {
      idea: run.idea_snapshot,
      weaknesses: currentAnalysis(analysisRecord).weaknesses,
      statistics,
      themes,
      quotes: selectQuotes(rows, segmentLabel),
    };
    const narrative = await generateStructured({
      system: NARRATIVE_SYSTEM,
      prompt: buildNarrativePrompt(input),
      toolName: "record_research_report",
      toolDescription: "Record the written research report for this synthetic simulation.",
      schema: buildNarrativeSchema(input),
      maxTokens: 6000,
    });
    addUsage(usage, narrative.usage);

    const { data, error } = await supabase
      .from("research_reports")
      .update({
        status: "ready",
        response_count: rows.length,
        statistics,
        themes,
        narrative: narrative.data,
        model: getClaudeModel(),
        usage,
        error: null,
        completed_at: new Date().toISOString(),
      })
      .eq("simulation_id", simulationId)
      .eq("generation_token", token as string)
      .select(REPORT_COLUMNS)
      .maybeSingle();
    if (error) throw databaseError(error, "save the report");
    if (!data) throw new ApiError(409, "conflict", "A newer report generation replaced this one.");

    const { error: statusError } = await supabase
      .from("simulations")
      .update({ status: "report_ready" })
      .eq("id", simulationId);
    if (statusError) throw databaseError(statusError, "update the simulation status");
    return data as ResearchReport;
  } catch (error) {
    const message = error instanceof ApiError ? error.message : "Report generation failed unexpectedly.";
    // Only the generation that holds the token may mark the report failed.
    await supabase
      .from("research_reports")
      .update({ status: "failed", error: message })
      .eq("simulation_id", simulationId)
      .eq("generation_token", token as string)
      .then(
        () => undefined,
        () => undefined,
      );
    throw error;
  }
}
