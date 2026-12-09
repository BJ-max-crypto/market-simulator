import { requirePageSession } from "@/lib/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Steps } from "@/components/steps";
import { PageHeader, PageSkeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { getAnalysisForSimulation, getSimulation } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AnalysisEditor } from "./analysis-editor";

async function AnalysisContent({ params }: { params: Promise<{ simulationId: string }> }) {
  const { simulationId } = await params;
  const supabase = await createSupabaseServerClient();
  await getSimulation(supabase, simulationId).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const analysis = await getAnalysisForSimulation(supabase, simulationId);
  if (!analysis) notFound();

  return (
    <div className="space-y-6">
      <Steps current={2} simulationId={simulationId} />
      <PageHeader
        eyebrow={
          <Link href="/simulations" className="hover:text-foreground">
            ← Previous Simulations
          </Link>
        }
        title="Review the analysis"
        description="Claude extracted these details from your idea. Correct anything that's wrong or missing before choosing customers. Unknown values stay empty instead of being guessed."
      />
      <AnalysisEditor record={analysis} />
    </div>
  );
}

export default async function AnalysisPage({ params }: PageProps<"/simulations/[simulationId]/analysis">) {
  await requirePageSession();
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AnalysisContent params={params} />
    </Suspense>
  );
}
