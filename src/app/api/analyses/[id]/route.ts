import { UpdateAnalysisRequestSchema } from "@/lib/analysis/schema";
import { databaseError, errorResponse, parseJson, requireUser } from "@/lib/api";
import { getAnalysis } from "@/lib/data";

export async function GET(_request: Request, ctx: RouteContext<"/api/analyses/[id]">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    return Response.json({ analysis: await getAnalysis(supabase, id) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/analyses/[id]">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    const body = await parseJson(request, UpdateAnalysisRequestSchema);
    const existing = await getAnalysis(supabase, id);

    const { data, error } = await supabase
      .from("business_idea_analyses")
      .update({
        edited_analysis: body.analysis,
        ...(body.confirm ? { status: "confirmed" } : {}),
      })
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw databaseError(error, "save your changes");

    const simulationUpdate: Record<string, string> = {};
    if (body.analysis.productName) simulationUpdate.name = body.analysis.productName;
    if (body.confirm) simulationUpdate.status = "analysis_confirmed";
    if (Object.keys(simulationUpdate).length) {
      let query = supabase.from("simulations").update(simulationUpdate).eq("id", existing.simulation_id);
      if (body.confirm) query = query.in("status", ["draft", "analysis_ready", "analysis_confirmed"]);
      const { error: simError } = await query;
      if (simError) throw databaseError(simError, "update the simulation");
    }

    return Response.json({ analysis: data });
  } catch (error) {
    return errorResponse(error);
  }
}
