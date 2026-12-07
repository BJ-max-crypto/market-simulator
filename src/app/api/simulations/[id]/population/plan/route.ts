import { buildRetrievalRequest } from "@/lib/analysis/handoff";
import { currentAnalysis } from "@/lib/analysis/schema";
import { ApiError, errorResponse, requireUser } from "@/lib/api";
import { getCustomerAttributeCatalog } from "@/lib/customers/retrieval";
import { getAnalysisForSimulation, getSimulation } from "@/lib/data";
import { planSegments } from "@/lib/population/planner";

export const maxDuration = 120;

/** Proposes segments for the simulation from its confirmed analysis. Saves nothing. */
export async function POST(_request: Request, ctx: RouteContext<"/api/simulations/[id]/population/plan">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    await getSimulation(supabase, id);
    const analysis = await getAnalysisForSimulation(supabase, id);
    if (!analysis || analysis.status !== "confirmed") {
      throw new ApiError(409, "conflict", "Confirm the business idea analysis before selecting a population.");
    }
    const catalog = await getCustomerAttributeCatalog(supabase);
    if (catalog.total_customers === 0) {
      throw new ApiError(409, "conflict", "The customer database is empty.");
    }
    const request = buildRetrievalRequest(currentAnalysis(analysis), {
      analysisId: analysis.id,
      simulationId: id,
    });
    const plan = await planSegments(request, catalog);
    return Response.json(plan);
  } catch (error) {
    return errorResponse(error);
  }
}
