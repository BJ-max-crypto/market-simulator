"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, ButtonLink, Card, CardHeader, Field, Select, Spinner } from "@/components/ui";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import {
  DEFAULT_BATCH_SIZE,
  SYNTHETIC_NOTICE,
  type IdeaSnapshot,
  type RunProgress,
  type SimulationResponseRecord,
  type SimulationRun,
} from "@/lib/simulation/schema";
import type { SimulationSummary } from "@/lib/simulation/summary";
import { ResponseCard, SummaryView } from "./results-view";

type FailedItem = { customer_id: string; attempts: number; last_error: string | null; profile: { display_name: string } | null };

export type RunState =
  | { run: null }
  | { run: SimulationRun; progress: RunProgress; summary: SimulationSummary; failed: FailedItem[] };

type BatchResponse = {
  result: {
    claimed: number;
    completed: number;
    requeued: number;
    failed: number;
    released: number;
    halted: { code: string; message: string; retryAfterMs: number | null } | null;
    runStatus: SimulationRun["status"];
  };
  progress: RunProgress;
};

type Notice = { tone: "info" | "warning" | "danger"; message: string } | null;

const PAGE_SIZE = 25;
const MAX_NETWORK_RETRIES = 4;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function SimulationRunner({
  simulationId,
  initial,
  initialResponses,
  idea,
  populationSize,
}: {
  simulationId: string;
  initial: RunState;
  initialResponses: SimulationResponseRecord[];
  idea: IdeaSnapshot;
  populationSize: number;
}) {
  const router = useRouter();
  const [state, setState] = useState<RunState>(initial);
  const [responses, setResponses] = useState(initialResponses);
  const [batchSize, setBatchSize] = useState(DEFAULT_BATCH_SIZE);
  const [driving, setDriving] = useState(false);
  const [busy, setBusy] = useState<"start" | "pause" | "resume" | "retry" | "more" | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [resumedFrom] = useState<number | null>(() =>
    initial.run !== null && initial.run.status === "running" && initial.progress.completed > 0 ? initial.progress.completed : null,
  );
  const drivingRef = useRef(false);
  const mountedRef = useRef(true);
  const responseCountRef = useRef(Math.max(PAGE_SIZE, initialResponses.length));
  useEffect(() => {
    responseCountRef.current = Math.max(PAGE_SIZE, responses.length);
  }, [responses.length]);

  const refresh = useCallback(async () => {
    const [next, list] = await Promise.all([
      apiFetch<RunState>(`/api/simulations/${simulationId}/run`),
      apiFetch<{ responses: SimulationResponseRecord[] }>(
        `/api/simulations/${simulationId}/responses?limit=${Math.min(200, responseCountRef.current)}`,
      ),
    ]);
    if (!mountedRef.current) return;
    setState(next);
    setResponses(list.responses);
  }, [simulationId]);

  /**
   * Processes batches until the run finishes, is paused, or hits an error it
   * can't wait out. Progress lives in the database, so stopping at any point
   * (closing the tab included) loses nothing.
   */
  const drive = useCallback(async () => {
    if (drivingRef.current) return;
    drivingRef.current = true;
    setDriving(true);
    let networkFailures = 0;
    let rateLimitStreak = 0;
    try {
      while (drivingRef.current && mountedRef.current) {
        let batch: BatchResponse;
        try {
          batch = await apiFetch<BatchResponse>(`/api/simulations/${simulationId}/run/process`, { method: "POST" });
          networkFailures = 0;
        } catch (e) {
          if (e instanceof ClientApiError && (e.status === 409 || e.status === 404)) {
            await refresh();
            break;
          }
          networkFailures += 1;
          const message = e instanceof ClientApiError ? e.message : "Something went wrong.";
          if (networkFailures > MAX_NETWORK_RETRIES) {
            setNotice({ tone: "danger", message: `${message} Progress is saved; resume when ready.` });
            break;
          }
          const wait = 1000 * 2 ** networkFailures;
          setNotice({ tone: "warning", message: `${message} Retrying in ${wait / 1000}s…` });
          await sleep(wait);
          continue;
        }

        const { result } = batch;
        if (result.halted) {
          await refresh();
          if (result.halted.code === "ai_rate_limited") {
            rateLimitStreak += 1;
            const wait = Math.min(60_000, (result.halted.retryAfterMs ?? 5_000) * 2 ** (rateLimitStreak - 1));
            setNotice({ tone: "warning", message: `The AI service is busy. Retrying in ${Math.round(wait / 1000)}s…` });
            await sleep(wait);
            continue;
          }
          setNotice({ tone: "danger", message: `${result.halted.message} The simulation is paused.` });
          break;
        }
        rateLimitStreak = 0;
        setNotice(null);
        await refresh();
        if (result.runStatus !== "running") break;
        if (result.claimed === 0) {
          const held = batch.progress.processing + batch.progress.stalled;
          if (held === 0) break;
          setNotice({
            tone: "info",
            message: `Waiting for ${held} customer${held === 1 ? "" : "s"} still being processed by another session…`,
          });
          await sleep(5_000);
        }
      }
    } finally {
      drivingRef.current = false;
      if (mountedRef.current) {
        setDriving(false);
        router.refresh();
      }
    }
  }, [simulationId, refresh, router]);

  useEffect(() => {
    mountedRef.current = true;
    if (initial.run?.status === "running") void drive();
    return () => {
      mountedRef.current = false;
      drivingRef.current = false;
    };
    // Resumes an interrupted run once, on load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function start() {
    setBusy("start");
    setNotice(null);
    try {
      await apiFetch(`/api/simulations/${simulationId}/run`, { method: "POST", json: { batchSize } });
      await refresh();
      void drive();
    } catch (e) {
      setNotice({ tone: "danger", message: e instanceof ClientApiError ? e.message : "Couldn't start the simulation." });
    } finally {
      setBusy(null);
    }
  }

  async function control(action: "pause" | "resume" | "retry_failed") {
    setBusy(action === "retry_failed" ? "retry" : action);
    if (action === "pause") drivingRef.current = false;
    setNotice(null);
    try {
      await apiFetch(`/api/simulations/${simulationId}/run/control`, { method: "POST", json: { action } });
      await refresh();
      if (action !== "pause") void drive();
    } catch (e) {
      setNotice({ tone: "danger", message: e instanceof ClientApiError ? e.message : "That didn't work. Please try again." });
    } finally {
      setBusy(null);
    }
  }

  async function loadMore() {
    setBusy("more");
    try {
      const list = await apiFetch<{ responses: SimulationResponseRecord[] }>(
        `/api/simulations/${simulationId}/responses?offset=${responses.length}&limit=${PAGE_SIZE}`,
      );
      setResponses((r) => [...r, ...list.responses.filter((n) => !r.some((o) => o.id === n.id))]);
    } finally {
      setBusy(null);
    }
  }

  const syntheticBanner = (
    <Alert tone="info" title="Synthetic simulation">
      {SYNTHETIC_NOTICE} Use the results to decide what to validate with real customers.
    </Alert>
  );

  if (!state.run) {
    return (
      <div className="space-y-5">
        {syntheticBanner}
        <Card>
          <CardHeader
            title="Ready to simulate"
            description={`${populationSize} customers will each evaluate the idea individually and answer ${idea.researchQuestions.length} research questions.`}
          />
          <div className="flex flex-wrap items-end justify-between gap-4 px-5 py-4">
            <Field label="Batch size" htmlFor="batch-size" hint="Customers processed per request. Progress is saved after every customer.">
              <Select id="batch-size" className="w-32" value={batchSize} onChange={(e) => setBatchSize(Number(e.target.value))}>
                {[5, 10, 25].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </Field>
            <Button onClick={start} loading={busy === "start"} disabled={populationSize === 0}>
              Start simulation
            </Button>
          </div>
        </Card>
        {notice && <Alert tone={notice.tone}>{notice.message}</Alert>}
      </div>
    );
  }

  const { run, progress, summary, failed } = state;
  const total = progress.total || 1;
  const done = progress.completed + progress.failed;
  const pct = (n: number) => `${(n / total) * 100}%`;
  const statusBadge =
    run.status === "completed" ? (
      <Badge tone={progress.failed ? "warning" : "success"}>{progress.failed ? "Finished with failures" : "Completed"}</Badge>
    ) : run.status === "paused" ? (
      <Badge tone="warning">Paused</Badge>
    ) : (
      <Badge tone="accent">{driving ? "Running" : "Interrupted"}</Badge>
    );

  return (
    <div className="space-y-5">
      {syntheticBanner}

      <Card>
        <CardHeader
          title={
            <span className="flex items-center gap-2" data-testid="run-status">
              Simulation progress {statusBadge}
            </span>
          }
          description={`Batch size ${run.batch_size} · up to ${run.max_attempts} attempts per customer · ${run.model} · ${run.prompt_version}`}
          action={
            <div className="flex gap-2">
              {run.status === "running" && driving && (
                <Button variant="secondary" loading={busy === "pause"} onClick={() => control("pause")}>
                  Pause
                </Button>
              )}
              {(run.status === "paused" || (run.status === "running" && !driving)) && (
                <Button loading={busy === "resume"} onClick={() => (run.status === "paused" ? control("resume") : drive())}>
                  Resume
                </Button>
              )}
            </div>
          }
        />
        <div className="space-y-3 px-5 py-4">
          <div className="flex items-baseline justify-between gap-4">
            <p className="text-2xl font-semibold tabular-nums" data-testid="sim-progress">
              {progress.completed}
              <span className="text-base font-normal text-muted"> / {progress.total} customers simulated</span>
            </p>
            <p className="text-xs text-muted tabular-nums">{Math.round((done / total) * 100)}%</p>
          </div>
          <div className="flex h-2.5 overflow-hidden rounded-full bg-zinc-100" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.completed}>
            <div className="bg-emerald-500 transition-all" style={{ width: pct(progress.completed) }} />
            <div className="bg-indigo-400 transition-all" style={{ width: pct(progress.processing + progress.stalled) }} />
            <div className="bg-red-400 transition-all" style={{ width: pct(progress.failed) }} />
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <li>
              <span className="tabular-nums text-foreground">{progress.pending}</span> waiting
            </li>
            <li>
              <span className="tabular-nums text-foreground">{progress.processing}</span> in progress
            </li>
            {progress.stalled > 0 && (
              <li>
                <span className="tabular-nums text-foreground">{progress.stalled}</span> interrupted, will be retried
              </li>
            )}
            <li data-testid="sim-failed">
              <span className="tabular-nums text-foreground">{progress.failed}</span> failed
            </li>
            <li>
              <span className="tabular-nums text-foreground">{progress.retried}</span> needed a retry
            </li>
            <li>
              <span className="tabular-nums text-foreground">{run.usage.calls}</span> model calls ·{" "}
              {(run.usage.input_tokens + run.usage.output_tokens).toLocaleString()} tokens
            </li>
          </ul>
          {driving && (
            <p className="flex items-center gap-2 text-xs text-muted" role="status">
              <Spinner className="size-3" /> Simulating customers. You can leave this page; progress is saved and resumes when you return.
            </p>
          )}
          {resumedFrom != null && (
            <p className="text-xs text-muted">Resumed an interrupted run; {resumedFrom} customers were already done.</p>
          )}
        </div>
      </Card>

      {run.status === "completed" && progress.completed > 0 && (
        <Alert
          tone="success"
          title="Simulation complete"
          action={<ButtonLink href={`/simulations/${simulationId}/report`}>View research report</ButtonLink>}
        >
          {progress.completed} simulated responses are saved. Turn them into a research report with statistics and Claude&apos;s interpretation.
        </Alert>
      )}
      {notice && <Alert tone={notice.tone}>{notice.message}</Alert>}
      {run.last_error && run.status === "paused" && !notice && <Alert title="Paused">{run.last_error}</Alert>}

      {failed.length > 0 && (
        <Alert
          tone="warning"
          title={`${progress.failed} customer${progress.failed === 1 ? "" : "s"} failed after ${run.max_attempts} attempts`}
          action={
            <Button variant="secondary" loading={busy === "retry"} disabled={driving} onClick={() => control("retry_failed")}>
              Retry failed
            </Button>
          }
        >
          <ul className="mt-1 space-y-0.5 text-xs">
            {failed.slice(0, 5).map((f) => (
              <li key={f.customer_id}>
                <span className="font-medium">{f.profile?.display_name ?? f.customer_id.slice(0, 8)}</span>: {f.last_error ?? "Unknown error"}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {summary.count > 0 && <SummaryView summary={summary} />}

      <Card>
        <CardHeader
          title="Individual responses"
          description="Each response is one synthetic customer's simulated reaction. Expand a row for the full response."
        />
        {responses.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted">No responses yet.</p>
        ) : (
          <ul className="divide-y divide-border" data-testid="responses-list">
            {responses.map((r) => (
              <ResponseCard key={r.id} response={r} idea={run.idea_snapshot} />
            ))}
          </ul>
        )}
        {responses.length < summary.count && (
          <div className="border-t border-border px-5 py-3">
            <Button variant="secondary" loading={busy === "more"} onClick={loadMore}>
              Show more ({summary.count - responses.length} remaining)
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
