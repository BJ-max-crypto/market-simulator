import { requirePageSession } from "@/lib/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { nextHrefForSimulation, SimulationStatusBadge } from "@/components/status";
import { ButtonLink, Card, PageHeader, PageSkeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { getProject, listSimulations } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function ProjectDetail({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const supabase = await createSupabaseServerClient();
  const project = await getProject(supabase, projectId).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const simulations = await listSimulations(supabase, projectId);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <Link href="/projects" className="hover:text-foreground">
            ← Projects
          </Link>
        }
        title={project.name}
        description={project.description ?? undefined}
        actions={<ButtonLink href={`/projects/${project.id}/ideas/new`}>Analyze a new idea</ButtonLink>}
      />
      {simulations.length === 0 ? (
        <Card className="px-6 py-12 text-center">
          <p className="font-medium">No ideas yet</p>
          <p className="mt-1 text-sm text-muted">Describe a business idea and we&apos;ll turn it into a research specification.</p>
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {simulations.map((s) => (
              <li key={s.id}>
                <Link
                  href={nextHrefForSimulation(s.id, s.status)}
                  className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-zinc-50"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{s.name}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      Created {new Date(s.created_at).toLocaleDateString(undefined, { dateStyle: "medium" })}
                      {s.selected_count != null && ` · ${s.selected_count} customers selected`}
                    </p>
                  </div>
                  <SimulationStatusBadge status={s.status} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export default async function ProjectPage({ params }: PageProps<"/projects/[projectId]">) {
  await requirePageSession();
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProjectDetail params={params} />
    </Suspense>
  );
}
