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
  | "simulation_completed";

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
