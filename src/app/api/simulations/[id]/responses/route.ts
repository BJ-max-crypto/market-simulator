import { ApiError, errorResponse, parseQuery, requireUser } from "@/lib/api";
import { listResponses } from "@/lib/simulation/responses";
import { isUuid, PageQuerySchema, SYNTHETIC_NOTICE } from "@/lib/simulation/schema";

export async function GET(request: Request, ctx: RouteContext<"/api/simulations/[id]/responses">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new ApiError(404, "not_found", "Simulation not found.");
    const { limit, offset } = parseQuery(request, PageQuerySchema);
    const { responses, total } = await listResponses(supabase, { simulationId: id, limit, offset });
    return Response.json({ responses, total, limit, offset, synthetic: true, notice: SYNTHETIC_NOTICE });
  } catch (error) {
    return errorResponse(error);
  }
}
