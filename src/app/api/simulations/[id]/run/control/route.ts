import { ApiError, errorResponse, parseJson, requireUser } from "@/lib/api";
import { controlRun, getRun, getRunProgress } from "@/lib/simulation/engine";
import { RunControlRequestSchema } from "@/lib/simulation/schema";

export async function POST(request: Request, ctx: RouteContext<"/api/simulations/[id]/run/control">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    const { action } = await parseJson(request, RunControlRequestSchema);
    const run = await getRun(supabase, id);
    if (!run) throw new ApiError(404, "not_found", "Start the simulation first.");
    await controlRun(supabase, run, action);
    const updated = await getRun(supabase, id);
    return Response.json({ run: updated, progress: await getRunProgress(supabase, run.id) });
  } catch (error) {
    return errorResponse(error);
  }
}
