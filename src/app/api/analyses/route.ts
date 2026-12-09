import type { SupabaseClient } from "@supabase/supabase-js";
import { analyzeBusinessIdea, ANALYZER_PROMPT_VERSION } from "@/lib/analysis/analyze";
import { AnalyzeRequestSchema } from "@/lib/analysis/schema";
import { ApiError, databaseError, errorResponse, parseJson, requireUser } from "@/lib/api";
import { getOrCreateDefaultProject, getProject } from "@/lib/data";

export const maxDuration = 120;

/** An earlier submission with the same key: its analysis if finished, or a conflict while it's still running. */
async function existingSubmission(supabase: SupabaseClient, submissionKey: string) {
  const { data, error } = await supabase
    .from("simulations")
    .select("id,business_idea_analyses(*)")
    .eq("submission_key", submissionKey)
    .maybeSingle();
  if (error) throw databaseError(error, "check for an earlier submission");
  if (!data) return null;
  const analysis = Array.isArray(data.business_idea_analyses) ? data.business_idea_analyses[0] : data.business_idea_analyses;
  if (!analysis) throw new ApiError(409, "conflict", "This idea is already being analyzed. Please wait for it to finish.");
  return Response.json({ analysis, simulationId: data.id, duplicate: true });
}

export async function POST(request: Request) {
  try {
    const { supabase, user } = await requireUser();
    const { projectId, submissionKey, input } = await parseJson(request, AnalyzeRequestSchema);

    if (submissionKey) {
      const existing = await existingSubmission(supabase, submissionKey);
      if (existing) return existing;
    }
    const project = projectId ? await getProject(supabase, projectId) : await getOrCreateDefaultProject(supabase, user.id);

    // Claim the submission key before calling the model, so a double submit
    // can't start two analyses. The draft is removed if the analysis fails,
    // leaving no records behind.
    const fallbackName = input.productName ?? input.description.slice(0, 60).trim() + (input.description.length > 60 ? "…" : "");
    const { data: simulation, error: simulationError } = await supabase
      .from("simulations")
      .insert({ project_id: project.id, user_id: user.id, name: fallbackName, status: "draft", submission_key: submissionKey ?? null })
      .select("id")
      .single();
    if (simulationError?.code === "23505" && submissionKey) {
      const existing = await existingSubmission(supabase, submissionKey);
      if (existing) return existing;
    }
    if (simulationError) throw databaseError(simulationError, "create the simulation");

    try {
      const result = await analyzeBusinessIdea(input);
      const { data: analysis, error: analysisError } = await supabase
        .from("business_idea_analyses")
        .insert({
          user_id: user.id,
          project_id: project.id,
          simulation_id: simulation.id,
          input,
          analysis: result.analysis,
          model: result.model,
          prompt_version: ANALYZER_PROMPT_VERSION,
          usage: result.usage,
        })
        .select("*")
        .single();
      if (analysisError) throw databaseError(analysisError, "save the analysis");

      const { error: updateError } = await supabase
        .from("simulations")
        .update({ name: result.analysis.productName ?? fallbackName, status: "analysis_ready" })
        .eq("id", simulation.id);
      if (updateError) throw databaseError(updateError, "update the simulation");

      return Response.json({ analysis, simulationId: simulation.id }, { status: 201 });
    } catch (error) {
      await supabase.from("simulations").delete().eq("id", simulation.id);
      throw error;
    }
  } catch (error) {
    return errorResponse(error);
  }
}
