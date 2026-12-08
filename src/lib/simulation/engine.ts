import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateStructured, getClaudeModel } from "@/lib/ai/claude";
import { currentAnalysis } from "@/lib/analysis/schema";
import { ApiError, databaseError } from "@/lib/api";
import { getFullCustomerProfiles } from "@/lib/customers/retrieval";
import { getAnalysisForSimulation } from "@/lib/data";
import { getSelection } from "@/lib/population/engine";
import { buildCustomerPrompt, buildSystemBlocks } from "./prompt";
import {
  buildCustomerResponseSchema,
  buildIdeaSnapshot,
  DEFAULT_BATCH_SIZE,
  MAX_ATTEMPTS,
  SIMULATION_PROMPT_VERSION,
  type CustomerResponse,
  type IdeaSnapshot,
  type RunProgress,
  type SimulationResponseRecord,
  type SimulationRun,
} from "./schema";
import { summarizeResponses, type SimulationSummary, type SummaryRow } from "./summary";

/** How long a worker owns claimed customers before another worker may reclaim them. */
export const LEASE_SECONDS = 180;
/** Claude calls in flight at once within a batch. */
const CONCURRENCY = Math.max(1, Math.min(10, Number(process.env.SIMULATION_CONCURRENCY) || 4));
const RATE_LIMIT_BACKOFF_MS = 5_000;
/** Deadlock and serialization failures: safe to retry, and cheaper than re-running the model call. */
const TRANSIENT_PG_CODES = new Set(["40P01", "40001"]);

async function withTransientRetry<T extends { error: { code?: string } | null }>(call: () => PromiseLike<T>): Promise<T> {
  let result = await call();
  for (let attempt = 1; attempt < 3 && result.error && TRANSIENT_PG_CODES.has(result.error.code ?? ""); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 50 * attempt + Math.random() * 100));
    result = await call();
  }
  return result;
}

type RunItem = {
  run_id: string;
  simulation_id: string;
  customer_id: string;
  population_id: string;
  segment_key: string;
  intent: string;
  position: number;
  attempts: number;
  lease_token: string;
};

export type BatchResult = {
  claimed: number;
  completed: number;
  /** Customers that failed this attempt and went back into the queue. */
  requeued: number;
  /** Customers that used every attempt. */
  failed: number;
  /** Customers returned to the queue untouched because the batch stopped. */
  released: number;
  halted: { code: string; message: string; retryAfterMs: number | null } | null;
  runStatus: SimulationRun["status"];
};

function rpcError(error: { message: string; code?: string }, context: string): ApiError {
  if (error.code === "P0001") return new ApiError(409, "conflict", error.message);
  if (error.code === "P0002") return new ApiError(404, "not_found", error.message);
  return databaseError(error, context);
}

export async function getRun(supabase: SupabaseClient, simulationId: string): Promise<SimulationRun | null> {
  const { data, error } = await supabase.from("simulation_runs").select("*").eq("simulation_id", simulationId).maybeSingle();
  if (error) throw databaseError(error, "load the simulation run");
  return data as SimulationRun | null;
}

export async function getRunProgress(supabase: SupabaseClient, runId: string): Promise<RunProgress> {
  const { data, error } = await supabase.rpc("simulation_run_progress", { p_run_id: runId });
  if (error) throw databaseError(error, "load simulation progress");
  return data as RunProgress;
}

export async function startSimulationRun(
  supabase: SupabaseClient,
  simulationId: string,
  { batchSize = DEFAULT_BATCH_SIZE }: { batchSize?: number } = {},
): Promise<SimulationRun> {
  const existing = await getRun(supabase, simulationId);
  if (existing) return existing;

  const [analysis, selection] = await Promise.all([
    getAnalysisForSimulation(supabase, simulationId),
    getSelection(supabase, simulationId),
  ]);
  if (!analysis || analysis.status !== "confirmed") {
    throw new ApiError(409, "conflict", "Confirm the business idea analysis before starting the simulation.");
  }
  if (!selection || selection.status !== "confirmed") {
    throw new ApiError(409, "conflict", "Confirm the population before starting the simulation.");
  }

  const { error } = await supabase.rpc("start_simulation_run", {
    p_simulation_id: simulationId,
    p_batch_size: batchSize,
    p_max_attempts: MAX_ATTEMPTS,
    p_model: getClaudeModel(),
    p_prompt_version: SIMULATION_PROMPT_VERSION,
    p_idea_snapshot: buildIdeaSnapshot(currentAnalysis(analysis)),
  });
  if (error) throw rpcError(error, "start the simulation");
  const run = await getRun(supabase, simulationId);
  if (!run) throw new ApiError(500, "database_error", "The simulation did not start. Please try again.");
  return run;
}

export async function controlRun(
  supabase: SupabaseClient,
  run: SimulationRun,
  action: "pause" | "resume" | "retry_failed",
): Promise<void> {
  if (action === "retry_failed") {
    const { error } = await supabase.rpc("retry_failed_simulation_items", { p_run_id: run.id });
    if (error) throw rpcError(error, "retry failed customers");
    return;
  }
  if (run.status === "completed") throw new ApiError(409, "conflict", "The simulation has already finished.");
  const { error } = await supabase
    .from("simulation_runs")
    .update(action === "pause" ? { status: "paused" } : { status: "running", last_error: null })
    .eq("id", run.id);
  if (error) throw databaseError(error, `${action} the simulation`);
  if (action === "resume") {
    const { error: refreshError } = await supabase.rpc("refresh_simulation_run", { p_run_id: run.id });
    if (refreshError) throw rpcError(refreshError, "resume the simulation");
  }
}

/** Removes answers the idea has no slot for; the schema allows free text only when the idea lists none. */
export function normalizeResponse(response: CustomerResponse, idea: IdeaSnapshot): CustomerResponse {
  return {
    ...response,
    feature_preferences: idea.features.length ? response.feature_preferences : [],
    research_answers: idea.researchQuestions.length ? response.research_answers : [],
  };
}

async function simulateCustomer(idea: IdeaSnapshot, profile: Record<string, unknown>) {
  const result = await generateStructured({
    system: buildSystemBlocks(idea),
    prompt: buildCustomerPrompt(profile),
    toolName: "record_customer_response",
    toolDescription: "Record this synthetic customer's reaction to the product idea.",
    schema: buildCustomerResponseSchema(idea),
    maxTokens: 2500,
  });
  return { ...result, data: normalizeResponse(result.data, idea) };
}

/**
 * Claims the next batch of customers, simulates each one (CONCURRENCY at a
 * time), and stores every validated response as soon as it arrives.
 *
 * Failures are isolated per customer: a failed customer goes back into the
 * queue until it has used every attempt. Rate limits and configuration
 * errors stop the batch and return unprocessed customers without using an
 * attempt. Safe to call from several workers at once.
 */
export async function processNextBatch(supabase: SupabaseClient, run: SimulationRun): Promise<BatchResult> {
  if (run.status !== "running") {
    throw new ApiError(409, "conflict", run.status === "paused" ? "The simulation is paused." : "The simulation has finished.");
  }
  const result: BatchResult = { claimed: 0, completed: 0, requeued: 0, failed: 0, released: 0, halted: null, runStatus: run.status };

  const { data: claimedRows, error: claimError } = await supabase.rpc("claim_simulation_items", {
    p_run_id: run.id,
    p_limit: run.batch_size,
    p_lease_seconds: LEASE_SECONDS,
  });
  if (claimError) throw rpcError(claimError, "claim customers to simulate");
  const claimed = (claimedRows ?? []) as RunItem[];
  result.claimed = claimed.length;

  if (claimed.length) {
    const leaseToken = claimed[0].lease_token;
    const profiles = await getFullCustomerProfiles(supabase, claimed.map((item) => item.customer_id));
    const queue = [...claimed];
    const toRelease: string[] = [];

    const fail = async (item: RunItem, message: string) => {
      const { data, error } = await supabase.rpc("fail_simulation_item", {
        p_run_id: run.id,
        p_customer_id: item.customer_id,
        p_lease_token: leaseToken,
        p_error: message,
      });
      if (error) throw rpcError(error, "record a failed customer");
      if (data === "failed") result.failed += 1;
      else if (data === "pending") result.requeued += 1;
    };

    const worker = async () => {
      while (queue.length && !result.halted) {
        const item = queue.shift()!;
        const profile = profiles.get(item.customer_id);
        if (!profile) {
          await fail(item, "Customer profile not found.");
          continue;
        }
        try {
          const response = await simulateCustomer(run.idea_snapshot, profile);
          const { data: recorded, error } = await withTransientRetry(() =>
            supabase.rpc("record_simulation_response", {
              p_run_id: run.id,
              p_customer_id: item.customer_id,
              p_lease_token: leaseToken,
              p_response: response.data,
              p_model: response.model,
              p_usage: response.usage,
            }),
          );
          if (error) throw rpcError(error, "save a simulated response");
          if (recorded) result.completed += 1;
        } catch (error) {
          if (error instanceof ApiError && (error.code === "ai_rate_limited" || error.code === "ai_not_configured")) {
            result.halted ??= {
              code: error.code,
              message: error.message,
              retryAfterMs: error.code === "ai_rate_limited" ? RATE_LIMIT_BACKOFF_MS : null,
            };
            toRelease.push(item.customer_id);
            continue;
          }
          if (error instanceof ApiError && error.code === "database_error") throw error;
          await fail(item, error instanceof Error ? error.message : "Simulation failed.");
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, claimed.length) }, worker));

    toRelease.push(...queue.map((item) => item.customer_id));
    if (toRelease.length) {
      const { data, error } = await supabase.rpc("release_simulation_items", {
        p_run_id: run.id,
        p_lease_token: leaseToken,
        p_customer_ids: toRelease,
      });
      if (error) throw rpcError(error, "return customers to the queue");
      result.released = (data as number) ?? 0;
    }
    if (result.halted?.code === "ai_not_configured") {
      await supabase.from("simulation_runs").update({ status: "paused", last_error: result.halted.message }).eq("id", run.id);
    }
  }

  const { data: status, error: refreshError } = await supabase.rpc("refresh_simulation_run", { p_run_id: run.id });
  if (refreshError) throw rpcError(refreshError, "update simulation progress");
  result.runStatus = status as SimulationRun["status"];
  return result;
}

export async function getResponses(
  supabase: SupabaseClient,
  runId: string,
  { offset = 0, limit = 50 }: { offset?: number; limit?: number } = {},
): Promise<SimulationResponseRecord[]> {
  const { data, error } = await supabase
    .from("simulation_responses")
    .select("*,profile:customer_profiles(display_name,age,gender,city,region,country,occupation)")
    .eq("run_id", runId)
    .order("created_at", { ascending: false })
    .order("customer_id")
    .range(offset, offset + limit - 1);
  if (error) throw databaseError(error, "load simulated responses");
  return (data ?? []) as unknown as SimulationResponseRecord[];
}

export async function getFailedItems(supabase: SupabaseClient, runId: string) {
  const { data, error } = await supabase
    .from("simulation_run_items")
    .select("customer_id,attempts,last_error,profile:customer_profiles(display_name)")
    .eq("run_id", runId)
    .eq("status", "failed")
    .order("position")
    .limit(50);
  if (error) throw databaseError(error, "load failed customers");
  return (data ?? []) as unknown as { customer_id: string; attempts: number; last_error: string | null; profile: { display_name: string } | null }[];
}

export async function getSimulationSummary(
  supabase: SupabaseClient,
  run: SimulationRun,
): Promise<SimulationSummary> {
  const rows: SummaryRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("simulation_responses")
      .select("segment_key,intent,product_interest,purchase_likelihood,overall_reaction->>sentiment,price_reaction->>reaction")
      .eq("run_id", run.id)
      .order("customer_id")
      .range(from, from + 999);
    if (error) throw databaseError(error, "summarize responses");
    for (const row of data ?? []) {
      const r = row as unknown as Record<string, unknown>;
      rows.push({
        segment_key: r.segment_key as string,
        intent: r.intent as string,
        product_interest: r.product_interest as number,
        purchase_likelihood: r.purchase_likelihood as number,
        sentiment: r.sentiment as SummaryRow["sentiment"],
        price_reaction: r.reaction as SummaryRow["price_reaction"],
      });
    }
    if (!data || data.length < 1000) break;
  }
  const selection = await getSelection(supabase, run.simulation_id);
  const labels = new Map((selection?.criteria.segments ?? []).map((s) => [s.key, s.label]));
  return summarizeResponses(rows, labels);
}
