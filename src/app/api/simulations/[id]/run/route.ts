import { errorResponse, parseJson, requireUser } from "@/lib/api";
import { getSimulation } from "@/lib/data";
import { getFailedItems, getRun, getRunProgress, getSimulationSummary, startSimulationRun } from "@/lib/simulation/engine";
import { StartRunRequestSchema, SYNTHETIC_NOTICE } from "@/lib/simulation/schema";

export async function GET(_request: Request, ctx: RouteContext<"/api/simulations/[id]/run">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    await getSimulation(supabase, id);
    const run = await getRun(supabase, id);
    if (!run) return Response.json({ run: null, synthetic: true, notice: SYNTHETIC_NOTICE });
    const [progress, summary, failed] = await Promise.all([
      getRunProgress(supabase, run.id),
      getSimulationSummary(supabase, run),
      getFailedItems(supabase, run.id),
    ]);
    return Response.json({ run, progress, summary, failed, synthetic: true, notice: SYNTHETIC_NOTICE });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, ctx: RouteContext<"/api/simulations/[id]/run">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    const body = await parseJson(request, StartRunRequestSchema);
    await getSimulation(supabase, id);
    const run = await startSimulationRun(supabase, id, { batchSize: body.batchSize });
    const progress = await getRunProgress(supabase, run.id);
    return Response.json({ run, progress, synthetic: true, notice: SYNTHETIC_NOTICE }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
