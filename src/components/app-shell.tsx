import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { isClerkConfigured } from "@/lib/env";
import { getSessionUser } from "@/lib/session";
import { NavLinks, NavList } from "./nav-links";
import { SignOutButton } from "./sign-out-button";

async function UserMenu() {
  if (isClerkConfigured()) {
    const { Show, UserButton } = await import("@clerk/nextjs");
    return (
      <Show when="signed-in">
        <UserButton />
      </Show>
    );
  }
  const user = await getSessionUser();
  if (!user) return null;
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="truncate text-xs text-muted" title={user.email ?? undefined}>
        {user.email}
      </span>
      <SignOutButton />
    </div>
  );
}

function Brand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
      <span className="grid size-7 place-items-center rounded-lg bg-gradient-to-br from-[#1d1d1f] to-[#48484a] text-[11px] font-bold text-white shadow-sm">
        MS
      </span>
      Market Simulator
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1">
      <aside className="no-print glass sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-6 rounded-none border-y-0 border-l-0 px-4 py-5 lg:flex">
        <div className="px-2">
          <Brand />
        </div>
        <Suspense fallback={<NavList layout="sidebar" pathname="" />}>
          <NavLinks layout="sidebar" />
        </Suspense>
        <div className="mt-auto space-y-3 px-2">
          <p className="text-[11px] leading-relaxed text-muted">
            Results are AI-generated simulations of synthetic customers, not real market research.
          </p>
          <Suspense fallback={null}>
            <UserMenu />
          </Suspense>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print glass sticky top-0 z-10 space-y-2 rounded-none border-x-0 border-t-0 px-4 py-3 lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <Brand />
            <Suspense fallback={null}>
              <div className="max-w-[55%]">
                <UserMenu />
              </div>
            </Suspense>
          </div>
          <Suspense fallback={<NavList layout="bar" pathname="" />}>
            <NavLinks layout="bar" />
          </Suspense>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-8 lg:py-12">{children}</main>
      </div>
    </div>
  );
}
