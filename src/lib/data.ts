import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError, databaseError } from "@/lib/api";
import type { AnalysisRecord } from "@/lib/analysis/schema";

export type Project = {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
};

export type SimulationStatus =
  | "draft"
  | "analysis_ready"
  | "analysis_confirmed"
  | "population_selected"
  | "simulating"
  | "simulation_completed"
  | "report_ready";

export type Simulation = {
  id: string;
  project_id: string;
  name: string;
  status: SimulationStatus;
  created_at: string;
  updated_at: string;
};

export async function listProjects(supabase: SupabaseClient): Promise<(Project & { simulation_count: number })[]> {
  const { data, error } = await supabase
    .from("projects")
    .select("id,name,description,created_at,simulations(count)")
    .order("created_at", { ascending: false });
  if (error) throw databaseError(error, "load projects");
  return (data ?? []).map(({ simulations, ...project }) => ({
    ...(project as Project),
    simulation_count: (simulations as { count: number }[] | null)?.[0]?.count ?? 0,
  }));
}

/** The project new simulations go into when none is chosen: the user's oldest, or a new one. */
export async function getOrCreateDefaultProject(supabase: SupabaseClient, userId: string): Promise<Project> {
  const { data, error } = await supabase
    .from("projects")
    .select("id,name,description,created_at")
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (error) throw databaseError(error, "load projects");
  if (data) return data as Project;
  const { data: created, error: createError } = await supabase
    .from("projects")
    .insert({ user_id: userId, name: "My simulations" })
    .select("id,name,description,created_at")
    .single();
  if (createError) throw databaseError(createError, "create your project");
  return created as Project;
}

export type SimulationOverview = {
  id: string;
  name: string;
  status: SimulationStatus;
  project_id: string;
  project_name: string;
  created_at: string;
  updated_at: string;
  selected_count: number | null;
  selection_status: "draft" | "confirmed" | null;
  run_status: "running" | "paused" | "completed" | null;
  total_customers: number | null;
  response_count: number;
  avg_interest: number | null;
  avg_likelihood: number | null;
  report_status: "generating" | "ready" | "failed" | null;
  report_verdict: string | null;
  report_completed_at: string | null;
};

/** The user's simulations, newest first. Drafts whose analysis is still running are left out. */
export async function listSimulationOverview(
  supabase: SupabaseClient,
  { limit = 200, search }: { limit?: number; search?: string } = {},
): Promise<SimulationOverview[]> {
  let query = supabase.from("simulation_overview").select("*").neq("status", "draft");
  if (search) query = query.ilike("name", `%${search.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(limit);
  if (error) throw databaseError(error, "load simulations");
  return (data ?? []) as SimulationOverview[];
}

export type UsageStats = {
  simulations: number;
  reports: number;
  customersSimulated: number;
  avgInterest: number | null;
};

export function usageStats(overview: SimulationOverview[]): UsageStats {
  const withResponses = overview.filter((s) => s.response_count > 0 && s.avg_interest != null);
  const responses = withResponses.reduce((sum, s) => sum + s.response_count, 0);
  return {
    simulations: overview.length,
    reports: overview.filter((s) => s.report_status === "ready").length,
    customersSimulated: overview.reduce((sum, s) => sum + s.response_count, 0),
    avgInterest: responses
      ? Math.round((withResponses.reduce((sum, s) => sum + s.avg_interest! * s.response_count, 0) / responses) * 10) / 10
      : null,
  };
}

export async function getProject(supabase: SupabaseClient, projectId: string): Promise<Project> {
  const { data, error } = await supabase
    .from("projects")
    .select("id,name,description,created_at")
    .eq("id", projectId)
    .maybeSingle();
  if (error) throw databaseError(error, "load the project");
  if (!data) throw new ApiError(404, "not_found", "Project not found.");
  return data as Project;
}

export async function listSimulations(
  supabase: SupabaseClient,
  projectId: string,
): Promise<(Simulation & { selected_count: number | null })[]> {
  const { data, error } = await supabase
    .from("simulations")
    .select("id,project_id,name,status,created_at,updated_at,population_selections(selected_count)")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) throw databaseError(error, "load simulations");
  return (data ?? []).map(({ population_selections, ...simulation }) => {
    const selection = population_selections as { selected_count: number } | { selected_count: number }[] | null;
    const count = Array.isArray(selection) ? selection[0]?.selected_count : selection?.selected_count;
    return { ...(simulation as Simulation), selected_count: count ?? null };
  });
}

export async function getSimulation(supabase: SupabaseClient, simulationId: string): Promise<Simulation> {
  const { data, error } = await supabase
    .from("simulations")
    .select("id,project_id,name,status,created_at,updated_at")
    .eq("id", simulationId)
    .maybeSingle();
  if (error) throw databaseError(error, "load the simulation");
  if (!data) throw new ApiError(404, "not_found", "Simulation not found.");
  return data as Simulation;
}

export async function getAnalysisForSimulation(
  supabase: SupabaseClient,
  simulationId: string,
): Promise<AnalysisRecord | null> {
  const { data, error } = await supabase
    .from("business_idea_analyses")
    .select("*")
    .eq("simulation_id", simulationId)
    .maybeSingle();
  if (error) throw databaseError(error, "load the analysis");
  return data as AnalysisRecord | null;
}

export async function getAnalysis(supabase: SupabaseClient, analysisId: string): Promise<AnalysisRecord> {
  const { data, error } = await supabase
    .from("business_idea_analyses")
    .select("*")
    .eq("id", analysisId)
    .maybeSingle();
  if (error) throw databaseError(error, "load the analysis");
  if (!data) throw new ApiError(404, "not_found", "Analysis not found.");
  return data as AnalysisRecord;
}
