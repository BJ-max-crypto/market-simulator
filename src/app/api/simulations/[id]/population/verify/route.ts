import { ApiError, errorResponse, requireUser } from "@/lib/api";
import { getSelection, verifySelection } from "@/lib/population/engine";

/** Re-runs the stored criteria and seed and reports whether the same customers come back. */
export async function POST(_request: Request, ctx: RouteContext<"/api/simulations/[id]/population/verify">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    const selection = await getSelection(supabase, id);
    if (!selection) throw new ApiError(404, "not_found", "No population has been selected yet.");
    return Response.json({ verification: await verifySelection(supabase, selection) });
  } catch (error) {
    return errorResponse(error);
  }
}
