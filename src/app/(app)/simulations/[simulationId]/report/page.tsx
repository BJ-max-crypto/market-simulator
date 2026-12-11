import { requirePageSession } from "@/lib/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Steps } from "@/components/steps";
import { Alert, ButtonLink, PageHeader, PageSkeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { getSimulation } from "@/lib/data";
import { getReport } from "@/lib/report/generate";
import { getRun, getRunProgress } from "@/lib/simulation/engine";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ReportView } from "./report-view";

async function ReportContent({ params }: { params: Promise<{ simulationId: string }> }) {
  const { simulationId } = await params;
  const supabase = await createSupabaseServerClient();
  const simulation = await getSimulation(supabase, simulationId).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const [run, report] = await Promise.all([getRun(supabase, simulationId), getReport(supabase, simulationId)]);
  const progress = run ? await getRunProgress(supabase, run.id) : null;

  return (
    <div className="space-y-8">
      <Steps current={5} simulationId={simulationId} />
      <PageHeader
        eyebrow={
          <Link href="/simulations" className="no-print hover:text-foreground">
            ← Previous Simulations
          </Link>
        }
        title={run?.idea_snapshot.productName ?? simulation.name}
        description="Research report from a synthetic customer simulation."
      />
      {!run || run.status !== "completed" || !progress?.completed ? (
        <Alert
          tone="warning"
          title="The simulation hasn't finished yet"
          action={<ButtonLink href={`/simulations/${simulationId}/simulation`}>Go to simulation</ButtonLink>}
        >
          A report is generated from completed simulation responses.
        </Alert>
      ) : (
        <ReportView
          simulationId={simulationId}
          initialReport={report}
          run={{ model: run.model, promptVersion: run.prompt_version, total: run.total_customers, completed: progress.completed, failed: progress.failed }}
        />
      )}
    </div>
  );
}

export default async function ReportPage({ params }: PageProps<"/simulations/[simulationId]/report">) {
  await requirePageSession();
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ReportContent params={params} />
    </Suspense>
  );
}
