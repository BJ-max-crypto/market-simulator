import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError, databaseError } from "@/lib/api";
import {
  getCustomerAttributeCatalog,
  getCustomerPoolFingerprint,
  getCustomersByIds,
  retrieveMatchingCustomerRefs,
} from "@/lib/customers/retrieval";
import type { CustomerProfile, CustomerRef } from "@/lib/customers/types";
import { computeBreakdown, type PopulationBreakdown } from "./breakdown";
import { hasRequiredMix, normalizeShares, sanitizeFilter } from "./criteria";
import { ALGORITHM_VERSION, BACKFILL_SEGMENT_KEY, generateSeed, selectMembers, type SelectedMember } from "./sampler";
import {
  MIN_NON_TARGET_SHARE,
  type SelectionCriteria,
  type SelectionReport,
} from "./schema";

export type PoolFingerprint = { total_customers: number; content_hash: string };

export type SelectionRecord = {
  id: string;
  simulation_id: string;
  analysis_id: string | null;
  status: "draft" | "confirmed";
  revision: number;
  requested_size: number;
  selected_count: number;
  seed: string;
  algorithm_version: string;
  criteria: SelectionCriteria;
  breakdown: PopulationBreakdown;
  report: SelectionReport;
  pool_fingerprint: PoolFingerprint;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type SelectionMemberView = {
  position: number;
  customer_id: string;
  population_id: string;
  segment_key: string;
  intent: SelectedMember["intent"];
  profile: Pick<
    CustomerProfile,
    "display_name" | "age" | "gender" | "city" | "region" | "country" | "occupation" | "annual_income"
  > | null;
};

type ComputedSelection = {
  criteria: SelectionCriteria;
  members: SelectedMember[];
  report: SelectionReport;
  fingerprint: PoolFingerprint;
};

/** Runs the deterministic selection without saving anything. */
async function computeSelection(
  supabase: SupabaseClient,
  { criteria, size, seed }: { criteria: SelectionCriteria; size: number; seed: string },
): Promise<ComputedSelection & { populationNames: Map<string, string> }> {
  if (!hasRequiredMix(criteria)) {
    throw new ApiError(
      400,
      "invalid_request",
      `At least ${Math.round(MIN_NON_TARGET_SHARE * 100)}% of the population must come from adjacent, skeptic, or baseline segments, not only likely buyers.`,
    );
  }

  const catalog = await getCustomerAttributeCatalog(supabase);
  const knownPopulations = new Set(catalog.populations.map((p) => p.id));
  const scope = criteria.populationIds?.length ? criteria.populationIds.filter((id) => knownPopulations.has(id)) : null;
  if (scope && !scope.length) throw new ApiError(400, "invalid_request", "The selected customer population doesn't exist.");
  const warnings: string[] = [];
  const segments = normalizeShares(
    criteria.segments.map((segment) => ({
      ...segment,
      filter: sanitizeFilter(segment.filter, catalog, segment.label, warnings),
    })),
  );
  const cleanCriteria: SelectionCriteria = { segments, notes: criteria.notes ?? null, populationIds: scope };

  const [fingerprint, pools] = await Promise.all([
    getCustomerPoolFingerprint(supabase),
    // A chosen population applies to every segment without changing the saved segment filters.
    Promise.all(segments.map((s) => retrieveMatchingCustomerRefs(supabase, scope ? { ...s.filter, populationIds: scope } : s.filter))),
  ]);
  const candidatesBySegment = new Map(segments.map((s, i) => [s.key, pools[i]]));

  let result = selectMembers({ segments, size, seed, candidatesBySegment, backfillPool: null });
  if (result.members.length < size) {
    const everyone: CustomerRef[] = await retrieveMatchingCustomerRefs(supabase, scope ? { populationIds: scope } : {});
    result = selectMembers({ segments, size, seed, candidatesBySegment, backfillPool: everyone });
  }
  result.report.warnings.unshift(...warnings);

  return {
    criteria: cleanCriteria,
    members: result.members,
    report: result.report,
    fingerprint,
    populationNames: new Map(catalog.populations.map((p) => [p.id, p.name])),
  };
}

export async function runPopulationSelection(
  supabase: SupabaseClient,
  input: {
    simulationId: string;
    analysisId: string | null;
    criteria: SelectionCriteria;
    size: number;
    seed?: string | null;
  },
): Promise<SelectionRecord> {
  const seed = input.seed || generateSeed();
  const computed = await computeSelection(supabase, { criteria: input.criteria, size: input.size, seed });

  const profiles = await getCustomersByIds(supabase, computed.members.map((m) => m.customer_id));
  const segmentLabels = new Map(computed.criteria.segments.map((s) => [s.key, s.label]));
  segmentLabels.set(BACKFILL_SEGMENT_KEY, "Backfill (general population)");
  const breakdown = computeBreakdown(computed.members, profiles, {
    segments: segmentLabels,
    populations: computed.populationNames,
  });

  const { error } = await supabase.rpc("save_population_selection", {
    p_simulation_id: input.simulationId,
    p_analysis_id: input.analysisId,
    p_requested_size: input.size,
    p_seed: seed,
    p_algorithm_version: ALGORITHM_VERSION,
    p_criteria: computed.criteria,
    p_breakdown: breakdown,
    p_report: computed.report,
    p_pool_fingerprint: computed.fingerprint,
    p_members: computed.members,
  });
  if (error) throw databaseError(error, "save the population selection");

  const saved = await getSelection(supabase, input.simulationId);
  if (!saved) throw new ApiError(500, "database_error", "The selection was not saved. Please try again.");
  return saved;
}

export async function getSelection(
  supabase: SupabaseClient,
  simulationId: string,
): Promise<SelectionRecord | null> {
  const { data, error } = await supabase
    .from("population_selections")
    .select("*")
    .eq("simulation_id", simulationId)
    .maybeSingle();
  if (error) throw databaseError(error, "load the population selection");
  return data as SelectionRecord | null;
}

export async function getSelectionMembers(
  supabase: SupabaseClient,
  selectionId: string,
  { offset = 0, limit = 50 }: { offset?: number; limit?: number } = {},
): Promise<SelectionMemberView[]> {
  const { data, error } = await supabase
    .from("population_selection_members")
    .select("position,customer_id,population_id,segment_key,intent")
    .eq("selection_id", selectionId)
    .order("position")
    .range(offset, offset + limit - 1);
  if (error) throw databaseError(error, "load selected customers");
  const members = (data ?? []) as Omit<SelectionMemberView, "profile">[];
  const profiles = new Map((await getCustomersByIds(supabase, members.map((m) => m.customer_id))).map((p) => [p.id, p]));
  return members.map((m) => ({ ...m, profile: profiles.get(m.customer_id) ?? null }));
}

/**
 * Re-runs the stored criteria and seed against the current customer pool and
 * compares the result with the stored members.
 */
export async function verifySelection(supabase: SupabaseClient, selection: SelectionRecord) {
  const { data: stored, error } = await supabase
    .from("population_selection_members")
    .select("customer_id,position")
    .eq("selection_id", selection.id)
    .order("position");
  if (error) throw databaseError(error, "load selected customers");

  const recomputed = await computeSelection(supabase, {
    criteria: selection.criteria,
    size: selection.requested_size,
    seed: selection.seed,
  });
  const storedIds = (stored ?? []).map((m) => m.customer_id as string);
  const recomputedIds = recomputed.members.map((m) => m.customer_id);
  const storedSet = new Set(storedIds);
  const matched = recomputedIds.filter((id) => storedSet.has(id)).length;
  const poolChanged =
    recomputed.fingerprint.total_customers !== selection.pool_fingerprint.total_customers ||
    recomputed.fingerprint.content_hash !== selection.pool_fingerprint.content_hash;

  return {
    reproducible:
      selection.algorithm_version === ALGORITHM_VERSION &&
      storedIds.length === recomputedIds.length &&
      storedIds.every((id, i) => id === recomputedIds[i]),
    algorithmVersion: { stored: selection.algorithm_version, current: ALGORITHM_VERSION },
    storedCount: storedIds.length,
    recomputedCount: recomputedIds.length,
    matched,
    poolChanged,
  };
}
