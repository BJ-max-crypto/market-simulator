import { buildRetrievalRequest } from "@/lib/analysis/handoff";
import { currentAnalysis } from "@/lib/analysis/schema";
import { errorResponse, requireUser } from "@/lib/api";
import { getAnalysis } from "@/lib/data";

/** The analysis in the shape the customer retrieval system consumes. */
export async function GET(_request: Request, ctx: RouteContext<"/api/analyses/[id]/retrieval-request">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    const record = await getAnalysis(supabase, id);
    return Response.json({
      retrievalRequest: buildRetrievalRequest(currentAnalysis(record), {
        analysisId: record.id,
        simulationId: record.simulation_id,
      }),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
