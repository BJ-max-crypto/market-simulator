import { ApiError, errorResponse, requireUser } from "@/lib/api";
import { generateResearchReport, getReport } from "@/lib/report/generate";
import { isUuid, SYNTHETIC_NOTICE } from "@/lib/simulation/schema";

export const maxDuration = 300;

/** The research report for a completed simulation, if one has been generated. */
export async function GET(_request: Request, ctx: RouteContext<"/api/simulations/[id]/report">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new ApiError(404, "not_found", "Simulation not found.");
    const report = await getReport(supabase, id);
    if (!report) throw new ApiError(404, "not_found", "No report has been generated for this simulation yet.");
    return Response.json({ report, synthetic: true, notice: SYNTHETIC_NOTICE });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Generates (or regenerates) the report from the stored simulation responses. */
export async function POST(_request: Request, ctx: RouteContext<"/api/simulations/[id]/report">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new ApiError(404, "not_found", "Simulation not found.");
    const report = await generateResearchReport(supabase, id);
    return Response.json({ report, synthetic: true, notice: SYNTHETIC_NOTICE });
  } catch (error) {
    return errorResponse(error);
  }
}
