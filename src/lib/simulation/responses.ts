import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { databaseError } from "@/lib/api";
import type { CustomerResult, ResponseQuery, SimulationResponseRecord } from "./schema";
import type { SummaryRow } from "./summary";

// Every read goes through the caller's session, so row-level security limits
// results to the caller's own simulations. A filter on someone else's
// simulation, customer or population simply matches nothing.

export async function listResponses(
  supabase: SupabaseClient,
  { simulationId, customerId, populationId, limit = 50, offset = 0 }: Partial<ResponseQuery>,
): Promise<{ responses: SimulationResponseRecord[]; total: number }> {
  let query = supabase.from("simulation_responses").select("*", { count: "exact" });
  if (simulationId) query = query.eq("simulation_id", simulationId);
  if (customerId) query = query.eq("customer_id", customerId);
  if (populationId) query = query.eq("population_id", populationId);
  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + limit - 1);
  if (error) throw databaseError(error, "load simulated responses");
  return { responses: (data ?? []) as SimulationResponseRecord[], total: count ?? 0 };
}

export async function listCustomerResults(
  supabase: SupabaseClient,
  simulationId: string,
  { status, limit = 50, offset = 0 }: { status?: CustomerResult["processing_status"]; limit?: number; offset?: number } = {},
): Promise<{ results: CustomerResult[]; total: number }> {
  let query = supabase
    .from("simulation_customer_results")
    .select("*", { count: "exact" })
    .eq("simulation_id", simulationId);
  if (status) query = query.eq("processing_status", status);
  const { data, count, error } = await query.order("position").range(offset, offset + limit - 1);
  if (error) throw databaseError(error, "load customer results");
  return { results: (data ?? []) as CustomerResult[], total: count ?? 0 };
}

/** All aggregation rows for a simulation, from the simulation_response_facts view. */
export async function getResponseFacts(supabase: SupabaseClient, simulationId: string): Promise<SummaryRow[]> {
  const rows: SummaryRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("simulation_response_facts")
      .select("segment_key,intent,product_interest,purchase_likelihood,sentiment,price_reaction")
      .eq("simulation_id", simulationId)
      .order("response_id")
      .range(from, from + 999);
    if (error) throw databaseError(error, "summarize responses");
    rows.push(...((data ?? []) as SummaryRow[]));
    if (!data || data.length < 1000) break;
  }
  return rows;
}
