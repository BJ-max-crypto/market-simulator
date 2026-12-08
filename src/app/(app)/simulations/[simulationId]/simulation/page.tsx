import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Steps } from "@/components/steps";
import { Alert, ButtonLink, PageHeader, PageSkeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { currentAnalysis } from "@/lib/analysis/schema";
import { getAnalysisForSimulation, getProject, getSimulation } from "@/lib/data";
import { getSelection } from "@/lib/population/engine";
import { getFailedItems, getRun, getRunProgress, getSimulationSummary } from "@/lib/simulation/engine";
import { listResponses } from "@/lib/simulation/responses";
import { buildIdeaSnapshot, type SimulationResponseRecord } from "@/lib/simulation/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SimulationRunner, type RunState } from "./simulation-runner";

async function SimulationContent({ params }: { params: Promise<{ simulationId: string }> }) {
  const { simulationId } = await params;
  const supabase = await createSupabaseServerClient();
  const simulation = await getSimulation(supabase, simulationId).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const [project, analysis, selection, run] = await Promise.all([
    getProject(supabase, simulation.project_id),
    getAnalysisForSimulation(supabase, simulationId),
    getSelection(supabase, simulationId),
    getRun(supabase, simulationId),
  ]);

  let initial: RunState = { run: null };
  let responses: SimulationResponseRecord[] = [];
  if (run) {
    const [progress, summary, failed, firstPage] = await Promise.all([
      getRunProgress(supabase, run.id),
      getSimulationSummary(supabase, run),
      getFailedItems(supabase, run.id),
      listResponses(supabase, { simulationId, limit: 25 }),
    ]);
    initial = { run, progress, summary, failed };
    responses = firstPage.responses;
  }
  const idea = run?.idea_snapshot ?? (analysis ? buildIdeaSnapshot(currentAnalysis(analysis)) : null);
  const ready = selection?.status === "confirmed" && analysis?.status === "confirmed";

  return (
    <div className="space-y-6">
      <Steps current={4} />
      <PageHeader
        eyebrow={
          <Link href={`/projects/${project.id}`} className="hover:text-foreground">
            ← {project.name}
          </Link>
        }
        title="Simulate customer reactions"
        description={
          <>
            Each selected synthetic customer evaluates{" "}
            <span className="font-medium text-foreground">{idea?.productName ?? simulation.name}</span> individually, based on
            their own profile.
          </>
        }
        actions={
          <ButtonLink href={`/simulations/${simulationId}/population`} variant="secondary">
            View population
          </ButtonLink>
        }
      />
      {!run && !ready ? (
        <Alert
          tone="warning"
          title="Confirm the population first"
          action={<ButtonLink href={`/simulations/${simulationId}/population`}>Go to population</ButtonLink>}
        >
          The simulation runs on a confirmed population and a confirmed business idea analysis.
        </Alert>
      ) : (
        <SimulationRunner
          simulationId={simulationId}
          initial={initial}
          initialResponses={responses}
          idea={idea!}
          populationSize={selection?.selected_count ?? 0}
        />
      )}
    </div>
  );
}

export default function SimulationPage({ params }: PageProps<"/simulations/[simulationId]/simulation">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SimulationContent params={params} />
    </Suspense>
  );
}
