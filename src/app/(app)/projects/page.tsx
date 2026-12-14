import { requirePageSession } from "@/lib/session";
import Link from "next/link";
import { Suspense } from "react";
import { Alert, Card, PageHeader, PageSkeleton } from "@/components/ui";
import { listProjects } from "@/lib/data";
import { savedDataUnavailableMessage } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { NewProjectForm } from "./new-project-form";

async function ProjectList() {
  const supabase = await createSupabaseServerClient();
  let projects: Awaited<ReturnType<typeof listProjects>> = [];
  let failed = false;
  try {
    projects = await listProjects(supabase);
  } catch (error) {
    console.error(error);
    failed = true;
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Projects" description="Group related business ideas and the simulations you run on them." />
      <NewProjectForm autoFocus={!failed && projects.length === 0} />
      {failed ? (
        <Alert tone="warning" title="Projects are unavailable">
          {savedDataUnavailableMessage()}
        </Alert>
      ) : projects.length === 0 ? (
        <p className="text-sm text-muted">No projects yet. Create one to analyze your first business idea.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {projects.map((project) => (
            <li key={project.id}>
              <Link href={`/projects/${project.id}`} className="block">
                <Card className="h-full p-5 transition-colors hover:border-zinc-300">
                  <p className="font-medium">{project.name}</p>
                  {project.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{project.description}</p>}
                  <p className="mt-3 text-xs text-muted">
                    {project.simulation_count} {project.simulation_count === 1 ? "idea" : "ideas"}
                  </p>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function ProjectsPage() {
  await requirePageSession();
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProjectList />
    </Suspense>
  );
}
