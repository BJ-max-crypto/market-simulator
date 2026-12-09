import { requirePageSession } from "@/lib/session";
import Form from "next/form";
import { Suspense } from "react";
import { SimulationList } from "@/components/simulation-list";
import { Button, ButtonLink, EmptyState, Input, PageHeader, PageSkeleton } from "@/components/ui";
import { listSimulationOverview } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function History({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const search = (Array.isArray(q) ? q[0] : q)?.trim().slice(0, 100) || undefined;
  const supabase = await createSupabaseServerClient();
  const simulations = await listSimulationOverview(supabase, { search });

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="History"
        title="Previous Simulations"
        description="Every simulation and report is saved, so you can come back to it at any time."
        actions={<ButtonLink href="/simulations/new">New Simulation</ButtonLink>}
      />
      <Form action="/simulations" className="flex max-w-md gap-2" role="search">
        <Input name="q" type="search" aria-label="Search simulations" placeholder="Search by name" defaultValue={search} />
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </Form>
      {simulations.length ? (
        <SimulationList simulations={simulations} />
      ) : search ? (
        <EmptyState title="No matching simulations" description={`Nothing matches "${search}".`} />
      ) : (
        <EmptyState
          title="No simulations yet"
          description="Your simulations will appear here once you've analyzed an idea."
          action={<ButtonLink href="/simulations/new">Start a simulation</ButtonLink>}
        />
      )}
    </div>
  );
}

export default async function SimulationsPage({ searchParams }: PageProps<"/simulations">) {
  await requirePageSession();
  return (
    <Suspense fallback={<PageSkeleton />}>
      <History searchParams={searchParams} />
    </Suspense>
  );
}
