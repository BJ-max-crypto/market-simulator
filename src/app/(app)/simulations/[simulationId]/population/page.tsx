import { requirePageSession } from "@/lib/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Steps } from "@/components/steps";
import { Alert, ButtonLink, PageHeader, PageSkeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { currentAnalysis } from "@/lib/analysis/schema";
import { getCustomerAttributeCatalog } from "@/lib/customers/retrieval";
import { getAnalysisForSimulation, getSimulation } from "@/lib/data";
import { getSelection, getSelectionMembers } from "@/lib/population/engine";
import { getRun } from "@/lib/simulation/engine";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PopulationSelector } from "./population-selector";

async function PopulationContent({ params }: { params: Promise<{ simulationId: string }> }) {
  const { simulationId } = await params;
  const supabase = await createSupabaseServerClient();
  const simulation = await getSimulation(supabase, simulationId).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const [analysis, selection, catalog, run] = await Promise.all([
    getAnalysisForSimulation(supabase, simulationId),
    getSelection(supabase, simulationId),
    getCustomerAttributeCatalog(supabase),
    getRun(supabase, simulationId),
  ]);
  const members = selection ? await getSelectionMembers(supabase, selection.id, { limit: 50 }) : [];
  const idea = analysis ? currentAnalysis(analysis) : null;

  return (
    <div className="space-y-6">
      <Steps current={3} simulationId={simulationId} />
      <PageHeader
        eyebrow={
          <Link href="/simulations" className="hover:text-foreground">
            ← Previous Simulations
          </Link>
        }
        title="Select the customer population"
        description={
          <>
            Existing synthetic customers chosen for{" "}
            <span className="font-medium text-foreground">{idea?.productName ?? simulation.name}</span>. The panel mixes likely
            buyers with adjacent, skeptical, and general-population customers.
          </>
        }
        actions={
          <ButtonLink href={`/simulations/${simulationId}/analysis`} variant="secondary">
            Edit analysis
          </ButtonLink>
        }
      />
      {!analysis || analysis.status !== "confirmed" ? (
        <Alert
          tone="warning"
          title="Confirm the analysis first"
          action={<ButtonLink href={`/simulations/${simulationId}/analysis`}>Review analysis</ButtonLink>}
        >
          Population selection uses the confirmed business idea analysis.
        </Alert>
      ) : (
        <PopulationSelector
          simulationId={simulationId}
          catalog={catalog}
          initialSelection={selection}
          initialMembers={members}
          analysisUpdatedAt={analysis.updated_at}
          locked={!!run}
        />
      )}
    </div>
  );
}

export default async function PopulationPage({ params }: PageProps<"/simulations/[simulationId]/population">) {
  await requirePageSession();
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PopulationContent params={params} />
    </Suspense>
  );
}
