import { requirePageSession } from "@/lib/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Steps } from "@/components/steps";
import { PageHeader, PageSkeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { getProject } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { IdeaForm } from "@/app/(app)/simulations/new/idea-form";

async function NewIdea({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const supabase = await createSupabaseServerClient();
  const project = await getProject(supabase, projectId).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });

  return (
    <div className="space-y-6">
      <Steps current={1} />
      <PageHeader
        eyebrow={
          <Link href={`/projects/${project.id}`} className="hover:text-foreground">
            ← {project.name}
          </Link>
        }
        title="Describe your business idea"
        description="Only the description is required. Leave anything you're unsure about blank and it will be marked as unknown rather than guessed."
      />
      <IdeaForm projectId={project.id} />
    </div>
  );
}

export default async function NewIdeaPage({ params }: PageProps<"/projects/[projectId]/ideas/new">) {
  await requirePageSession();
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewIdea params={params} />
    </Suspense>
  );
}
