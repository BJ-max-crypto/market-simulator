import Link from "next/link";
import { Suspense } from "react";
import { SignOutButton } from "@/components/sign-out-button";
import { Alert, Badge, Card, CardHeader, PageHeader, PageSkeleton } from "@/components/ui";
import { getClaudeConfigStatus } from "@/lib/ai/claude";
import { getCustomerAttributeCatalog } from "@/lib/customers/retrieval";
import type { CustomerAttributeCatalog } from "@/lib/customers/types";
import { isClerkConfigured, savedDataUnavailableMessage } from "@/lib/env";
import { getSessionUser, requirePageSession } from "@/lib/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

const emptyCatalog: CustomerAttributeCatalog = {
  total_customers: 0,
  populations: [],
  age: { min: null, max: null },
  annual_income: { min: null, max: null },
  genders: [],
  countries: [],
  regions: [],
  urbanicity: [],
  occupations: [],
  industries: [],
  employment_statuses: [],
  education_levels: [],
  interests: [],
  tech_adoption: [],
  price_sensitivity: [],
  has_children: false,
};

async function SettingsContent() {
  const supabase = await createSupabaseServerClient();
  const user = await getSessionUser();
  let catalog = emptyCatalog;
  let catalogFailed = false;
  try {
    catalog = await getCustomerAttributeCatalog(supabase);
  } catch (error) {
    console.error(error);
    catalogFailed = true;
  }
  const ai = getClaudeConfigStatus();
  const supabaseHost = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).host;

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Settings" title="Settings" description="Your account, connected services and customer data." />

      <Card>
        <CardHeader title="Account" action={user && !isClerkConfigured() ? <SignOutButton /> : undefined} />
        <dl className="divide-y divide-border">
          <Row label="Email">{user?.email ?? "Not signed in"}</Row>
          <Row label="Member since">
            {user?.createdAt ? new Date(user.createdAt).toLocaleDateString("en-US", { dateStyle: "medium" }) : "—"}
          </Row>
          <Row label="Projects">
            <Link href="/projects" className="text-accent hover:underline">
              Manage projects
            </Link>
          </Row>
        </dl>
      </Card>

      <Card>
        <CardHeader title="Services" description="Configured with server environment variables. Keys are never sent to the browser." />
        <dl className="divide-y divide-border" data-testid="service-status">
          <Row label="Claude API">
            {ai.configured ? <Badge tone="success">Configured</Badge> : <Badge tone="danger">ANTHROPIC_API_KEY missing</Badge>}
          </Row>
          <Row label="Model">
            <code className="font-mono text-xs">{ai.model}</code>
          </Row>
          {ai.customEndpoint && (
            <Row label="API endpoint">
              <span className="text-amber-700">Custom: {ai.customEndpoint}</span>
            </Row>
          )}
          <Row label="Supabase">{supabaseHost}</Row>
        </dl>
      </Card>

      {catalogFailed ? (
        <Alert tone="warning" title="Customer populations are unavailable">
          {savedDataUnavailableMessage()}
        </Alert>
      ) : (
        <Card>
          <CardHeader
            title="Customer populations"
            description="Read from your database. Simulations sample these profiles and never modify them."
          />
          <ul className="divide-y divide-border" data-testid="population-list">
            {catalog.populations.map((p) => (
              <li key={p.id} className="flex items-center justify-between px-6 py-3.5 text-sm">
                <span>
                  <span className="font-medium">{p.name}</span> <span className="text-xs text-muted">{p.slug}</span>
                </span>
                <span className="tabular-nums">{p.customer_count.toLocaleString()} customers</span>
              </li>
            ))}
            <li className="flex items-center justify-between px-6 py-3.5 text-sm font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{catalog.total_customers.toLocaleString()} customers</span>
            </li>
          </ul>
        </Card>
      )}

      <p className="text-xs leading-relaxed text-muted">
        All responses and reports are AI-generated simulations based on synthetic customer profiles. They are not real customer
        interviews and do not prove market demand.
      </p>
    </div>
  );
}

export default async function SettingsPage() {
  await requirePageSession();
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SettingsContent />
    </Suspense>
  );
}
