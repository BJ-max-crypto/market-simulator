import { connection } from "next/server";
import { errorResponse, parseQuery, requireUser } from "@/lib/api";
import { listResponses } from "@/lib/simulation/responses";
import { ResponseQuerySchema, SYNTHETIC_NOTICE } from "@/lib/simulation/schema";

/**
 * The caller's simulated responses, filtered by any combination of
 * simulationId, customerId and populationId (at least one is required).
 */
export async function GET(request: Request) {
  await connection();
  try {
    const { supabase } = await requireUser();
    const query = parseQuery(request, ResponseQuerySchema);
    const { responses, total } = await listResponses(supabase, query);
    return Response.json({
      responses,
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
