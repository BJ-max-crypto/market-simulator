import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Badge, Card } from "@/components/ui";
import { missingSupabaseConfig } from "@/lib/env";

export const metadata: Metadata = { title: "Configuration required · Market Simulator" };

const VARIABLES = [
  {
    name: "NEXT_PUBLIC_SUPABASE_URL",
    description: "Your Supabase project URL, from Project Settings → API.",
  },
  {
    name: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    description: "The publishable (or legacy anon) key. NEXT_PUBLIC_SUPABASE_ANON_KEY also works.",
  },
  {
    name: "ANTHROPIC_API_KEY",
    description: "Server-only Claude API key. Its status appears under Settings once the database is connected.",
  },
];

export default function SetupPage() {
  const missing = missingSupabaseConfig();
  if (missing.length === 0) redirect("/dashboard");

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-xl space-y-6">
        <div className="space-y-2 text-center">
          <p className="text-sm font-semibold tracking-tight">Market Simulator</p>
          <h1 className="text-3xl font-semibold tracking-tight">Configuration required</h1>
          <p className="text-sm text-muted">
            This deployment isn&apos;t connected to a database yet, so nothing can be shown. No sample or mock data is
            used in its place.
          </p>
        </div>
        <Card className="space-y-4 p-6" data-testid="setup-variables">
          <h2 className="text-base font-semibold">Environment variables</h2>
          <ul className="space-y-3">
            {VARIABLES.map((v) => {
              const isMissing = missing.includes(v.name);
              const isSupabase = v.name.startsWith("NEXT_PUBLIC_");
              return (
                <li key={v.name} className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <code className="break-all text-sm font-medium">{v.name}</code>
                    <p className="text-sm text-muted">{v.description}</p>
                  </div>
                  {isSupabase ? (
                    <Badge tone={isMissing ? "danger" : "success"} className="shrink-0">
                      {isMissing ? "Missing" : "Set"}
                    </Badge>
                  ) : (
                    <Badge className="shrink-0">Required</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
        <Card className="space-y-2 p-6 text-sm">
          <h2 className="text-base font-semibold">How to fix it</h2>
          <ol className="list-decimal space-y-1 pl-5 text-muted">
            <li>In Vercel, open the project&apos;s Settings → Environment Variables and add the values above.</li>
            <li>
              Set up the database once: paste <code>supabase/production-setup.sql</code> from the repository into the
              Supabase SQL editor and run it. It reads your customers from <code>public.populations</code> without
              changing them.
            </li>
            <li>Redeploy. Supabase settings are built into the app, so a redeploy is needed after adding them.</li>
          </ol>
        </Card>
      </div>
    </main>
  );
}
