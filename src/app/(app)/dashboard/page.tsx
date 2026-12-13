import { Suspense } from "react";
import { SimulationList } from "@/components/simulation-list";
import { Alert, ButtonLink, EmptyState, PageHeader, Skeleton, StatCard } from "@/components/ui";
import { listSimulationOverview, usageStats } from "@/lib/data";
import { savedDataUnavailableMessage } from "@/lib/env";
import { getSessionUser, requirePageSession } from "@/lib/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function DashboardContent() {
  const supabase = await createSupabaseServerClient();
  const user = await getSessionUser();
  let overview: Awaited<ReturnType<typeof listSimulationOverview>> = [];
  let failed = false;
  try {
    overview = await listSimulationOverview(supabase);
  } catch (error) {
    console.error(error);
    failed = true;
  }
  const stats = usageStats(overview);
  const name = user?.email?.split("@")[0];

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow="Dashboard"
        title={name ? `Welcome back, ${name}` : "Welcome back"}
        description="Test a business idea against synthetic customers from your population, then read an AI-generated research report."
        actions={<ButtonLink href="/simulations/new">New Simulation</ButtonLink>}
      />

      {failed ? (
        <Alert tone="warning" title="Saved simulations are unavailable">
          {savedDataUnavailableMessage()}
        </Alert>
      ) : (
        <>
          <section aria-label="Usage" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Simulations" value={stats.simulations} data-testid="stat-simulations" />
            <StatCard label="Reports" value={stats.reports} data-testid="stat-reports" />
            <StatCard label="Customer responses" value={stats.customersSimulated.toLocaleString()} detail="Simulated" data-testid="stat-responses" />
            <StatCard label="Average interest" value={stats.avgInterest ?? "—"} detail="Out of 100, across all runs" />
          </section>

          <section className="space-y-4">
            <div className="flex items-end justify-between">
              <h2 className="text-lg font-semibold tracking-tight">Recent simulations</h2>
              {overview.length > 5 && (
                <ButtonLink href="/simulations" variant="ghost" className="px-2 py-1 text-xs">
                  View all
                </ButtonLink>
              )}
            </div>
            {overview.length ? (
              <SimulationList simulations={overview.slice(0, 5)} />
            ) : (
              <EmptyState
                title="No simulations yet"
                description="Describe a business idea and we'll simulate how real customer profiles from your database might react."
                action={<ButtonLink href="/simulations/new">Start your first simulation</ButtonLink>}
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default async function DashboardPage() {
  await requirePageSession();
  return (
    <Suspense
      fallback={
        <div className="space-y-10">
          <Skeleton className="h-16 w-80" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
          <Skeleton className="h-64" />
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
