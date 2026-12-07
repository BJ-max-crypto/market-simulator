import { ApiError, errorResponse, requireUser } from "@/lib/api";
import { getRun, getRunProgress, processNextBatch } from "@/lib/simulation/engine";

// One batch per request keeps each call well inside serverless time limits;
// the client (or any worker) calls again until the run completes.
export const maxDuration = 300;

export async function POST(_request: Request, ctx: RouteContext<"/api/simulations/[id]/run/process">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    const run = await getRun(supabase, id);
    if (!run) throw new ApiError(404, "not_found", "Start the simulation first.");
    const result = await processNextBatch(supabase, run);
    const progress = await getRunProgress(supabase, run.id);
    return Response.json({ result, progress });
  } catch (error) {
    return errorResponse(error);
  }
}
