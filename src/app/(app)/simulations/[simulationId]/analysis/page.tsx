import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Steps } from "@/components/steps";
import { PageHeader, PageSkeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { getAnalysisForSimulation, getProject, getSimulation } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AnalysisEditor } from "./analysis-editor";

async function AnalysisContent({ params }: { params: Promise<{ simulationId: string }> }) {
  const { simulationId } = await params;
  const supabase = await createSupabaseServerClient();
  const simulation = await getSimulation(supabase, simulationId).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const [project, analysis] = await Promise.all([
    getProject(supabase, simulation.project_id),
    getAnalysisForSimulation(supabase, simulationId),
  ]);
  if (!analysis) notFound();

  return (
    <div className="space-y-6">
      <Steps current={2} />
      <PageHeader
        eyebrow={
          <Link href={`/projects/${project.id}`} className="hover:text-foreground">
            ← {project.name}
          </Link>
        }
        title="Review the analysis"
        description="Correct anything that's wrong or missing. Unknown values stay empty instead of being guessed."
      />
      <AnalysisEditor record={analysis} />
    </div>
  );
}

export default function AnalysisPage({ params }: PageProps<"/simulations/[simulationId]/analysis">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AnalysisContent params={params} />
    </Suspense>
  );
}
