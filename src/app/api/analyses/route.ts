import { analyzeBusinessIdea, ANALYZER_PROMPT_VERSION } from "@/lib/analysis/analyze";
import { AnalyzeRequestSchema } from "@/lib/analysis/schema";
import { databaseError, errorResponse, parseJson, requireUser } from "@/lib/api";
import { getProject } from "@/lib/data";

export const maxDuration = 120;

export async function POST(request: Request) {
  try {
    const { supabase, user } = await requireUser();
    const { projectId, input } = await parseJson(request, AnalyzeRequestSchema);
    await getProject(supabase, projectId);

    // Call the model before writing anything so a failed analysis leaves no records.
    const result = await analyzeBusinessIdea(input);

    const name =
      result.analysis.productName ?? input.description.slice(0, 60).trim() + (input.description.length > 60 ? "…" : "");
    const { data: simulation, error: simulationError } = await supabase
      .from("simulations")
      .insert({ project_id: projectId, user_id: user.id, name, status: "analysis_ready" })
      .select("id")
      .single();
    if (simulationError) throw databaseError(simulationError, "create the simulation");

    const { data: analysis, error: analysisError } = await supabase
      .from("business_idea_analyses")
      .insert({
        user_id: user.id,
        project_id: projectId,
        simulation_id: simulation.id,
        input,
        analysis: result.analysis,
        model: result.model,
        prompt_version: ANALYZER_PROMPT_VERSION,
        usage: result.usage,
      })
      .select("*")
      .single();
    if (analysisError) {
      await supabase.from("simulations").delete().eq("id", simulation.id);
      throw databaseError(analysisError, "save the analysis");
    }

    return Response.json({ analysis, simulationId: simulation.id }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
