import { ApiError, databaseError, errorResponse, requireUser } from "@/lib/api";
import { getSelection } from "@/lib/population/engine";
import { getRun } from "@/lib/simulation/engine";

export async function POST(_request: Request, ctx: RouteContext<"/api/simulations/[id]/population/confirm">) {
  try {
    const { supabase } = await requireUser();
    const { id } = await ctx.params;
    const selection = await getSelection(supabase, id);
    if (!selection) throw new ApiError(404, "not_found", "Select a population first.");
    if (await getRun(supabase, id)) {
      throw new ApiError(409, "conflict", "The simulation has started, so its population is already locked.");
    }
    if (selection.selected_count === 0) {
      throw new ApiError(409, "conflict", "The selection is empty. Adjust the criteria and try again.");
    }

    const { data, error } = await supabase
      .from("population_selections")
      .update({ status: "confirmed", confirmed_at: new Date().toISOString() })
      .eq("id", selection.id)
      .select("*")
      .single();
    if (error) throw databaseError(error, "confirm the selection");

    const { error: simError } = await supabase
      .from("simulations")
      .update({ status: "population_selected" })
      .eq("id", id);
    if (simError) throw databaseError(simError, "update the simulation");

    return Response.json({ selection: data });
  } catch (error) {
    return errorResponse(error);
  }
}
