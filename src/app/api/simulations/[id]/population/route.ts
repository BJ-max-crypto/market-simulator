import { ApiError, errorResponse, parseJson, requireUser } from "@/lib/api";
import { getAnalysisForSimulation, getSimulation } from "@/lib/data";
import { getSelection, getSelectionMembers, runPopulationSelection } from "@/lib/population/engine";
import { RunSelectionRequestSchema } from "@/lib/population/schema";
import { getRun } from "@/lib/simulation/engine";

export const maxDuration = 60;

export async function GET(request: Request, ctx: RouteContext<"/api/simulations/[id]/population">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    await getSimulation(supabase, id);
    const url = new URL(request.url);
    const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0);
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 50) || 50));
    const selection = await getSelection(supabase, id);
    const members = selection ? await getSelectionMembers(supabase, selection.id, { offset, limit }) : [];
    return Response.json({ selection, members });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, ctx: RouteContext<"/api/simulations/[id]/population">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    const body = await parseJson(request, RunSelectionRequestSchema);
    await getSimulation(supabase, id);
    const analysis = await getAnalysisForSimulation(supabase, id);
    if (!analysis || analysis.status !== "confirmed") {
      throw new ApiError(409, "conflict", "Confirm the business idea analysis before selecting a population.");
    }
    if (await getRun(supabase, id)) {
      throw new ApiError(409, "conflict", "The simulation has started, so its population can no longer change.");
    }
    const selection = await runPopulationSelection(supabase, {
      simulationId: id,
      analysisId: analysis.id,
      criteria: body.criteria,
      size: body.size,
      seed: body.seed,
    });
    const members = await getSelectionMembers(supabase, selection.id, { limit: 50 });
    return Response.json({ selection, members });
  } catch (error) {
    return errorResponse(error);
  }
}
