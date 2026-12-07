import { z } from "zod";
import { errorResponse, parseJson, requireUser } from "@/lib/api";
import { countCustomers } from "@/lib/customers/retrieval";
import { CustomerFilterSchema } from "@/lib/customers/types";

const CountRequestSchema = z.object({ filters: z.array(CustomerFilterSchema).min(1).max(8) });

/** Number of customers matching each filter, for live feedback while editing segments. */
export async function POST(request: Request) {
  try {
    const { supabase } = await requireUser();
    const { filters } = await parseJson(request, CountRequestSchema);
    const counts = await Promise.all(filters.map((filter) => countCustomers(supabase, filter)));
    return Response.json({ counts });
  } catch (error) {
    return errorResponse(error);
  }
}
