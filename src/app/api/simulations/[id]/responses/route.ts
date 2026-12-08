import { errorResponse, requireUser } from "@/lib/api";
import { getRun, getResponses } from "@/lib/simulation/engine";
import { SYNTHETIC_NOTICE } from "@/lib/simulation/schema";

export async function GET(request: Request, ctx: RouteContext<"/api/simulations/[id]/responses">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    const url = new URL(request.url);
    const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0);
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 50) || 50));
    const run = await getRun(supabase, id);
    const responses = run ? await getResponses(supabase, run.id, { offset, limit }) : [];
    return Response.json({ responses, synthetic: true, notice: SYNTHETIC_NOTICE });
  } catch (error) {
    return errorResponse(error);
  }
}
