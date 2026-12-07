import { connection } from "next/server";
import { errorResponse, requireUser } from "@/lib/api";
import { getCustomerAttributeCatalog } from "@/lib/customers/retrieval";

export async function GET() {
  // Per-user response; without this, the parameterless GET is prerendered at build time.
  await connection();
  try {
    const { supabase } = await requireUser();
    return Response.json({ catalog: await getCustomerAttributeCatalog(supabase) });
  } catch (error) {
    return errorResponse(error);
  }
}
