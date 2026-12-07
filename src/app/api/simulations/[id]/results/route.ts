import { ApiError, errorResponse, parseQuery, requireUser } from "@/lib/api";
import { getRun } from "@/lib/simulation/engine";
import { listCustomerResults } from "@/lib/simulation/responses";
import { CustomerResultQuerySchema, isUuid, SYNTHETIC_NOTICE } from "@/lib/simulation/schema";

/** Processing status for every selected customer in the simulation, with its response ID once completed. */
export async function GET(request: Request, ctx: RouteContext<"/api/simulations/[id]/results">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new ApiError(404, "not_found", "Simulation not found.");
    const query = parseQuery(request, CustomerResultQuerySchema);
    const run = await getRun(supabase, id);
    if (!run) throw new ApiError(404, "not_found", "This simulation hasn't been run.");
    const { results, total } = await listCustomerResults(supabase, id, query);
    return Response.json({
      run: { id: run.id, status: run.status, model: run.model, prompt_version: run.prompt_version },
      results,
      total,
      limit: query.limit,
      offset: query.offset,
      synthetic: true,
      notice: SYNTHETIC_NOTICE,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
