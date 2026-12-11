import { requirePageSession } from "@/lib/session";
import Link from "next/link";
import { Suspense } from "react";
import { Card, PageHeader, PageSkeleton } from "@/components/ui";
import { listProjects } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { NewProjectForm } from "./new-project-form";

async function ProjectList() {
  const supabase = await createSupabaseServerClient();
  const projects = await listProjects(supabase);

  return (
    <div className="space-y-6">
      <PageHeader title="Projects" description="Group related business ideas and the simulations you run on them." />
      <NewProjectForm autoFocus={projects.length === 0} />
      {projects.length === 0 ? (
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
