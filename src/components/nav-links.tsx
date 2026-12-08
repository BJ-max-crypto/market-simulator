"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";

const icon = (d: string) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className="size-[18px] shrink-0" aria-hidden>
    <path d={d} />
  </svg>
);

export const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: icon("M3 10.5 10 4l7 6.5M5 9v7h4v-4h2v4h4V9") },
  { href: "/simulations/new", label: "New Simulation", icon: icon("M10 4v12M4 10h12") },
  { href: "/simulations", label: "Previous Simulations", icon: icon("M4 5h12M4 10h12M4 15h8") },
  { href: "/settings", label: "Settings", icon: icon("M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM16 10l1.5-1-1.5-2.6-1.8.4-1.2-1-.5-1.8h-3l-.5 1.8-1.2 1-1.8-.4L2.5 9 4 10l-1.5 1 1.5 2.6 1.8-.4 1.2 1 .5 1.8h3l.5-1.8 1.2-1 1.8.4 1.5-2.6Z") },
] as const;

function isActive(pathname: string, href: string) {
  if (href === "/simulations") {
    return pathname === "/simulations" || (pathname.startsWith("/simulations/") && !pathname.startsWith("/simulations/new"));
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function NavLinks({ layout }: { layout: "sidebar" | "bar" }) {
  return <NavList layout={layout} pathname={usePathname()} />;
}

/** Rendered without an active item until the pathname is available. */
export function NavList({ layout, pathname }: { layout: "sidebar" | "bar"; pathname: string }) {
  return (
    <nav aria-label="Main" className={layout === "sidebar" ? "space-y-0.5" : "flex gap-1 overflow-x-auto"}>
      {NAV_ITEMS.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex items-center gap-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-colors",
              layout === "sidebar" ? "px-3 py-2" : "px-3 py-1.5",
              active ? "bg-white text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.06)] ring-1 ring-black/5" : "text-muted hover:bg-black/[0.04] hover:text-foreground",
            )}
          >
            <span className={active ? "text-accent" : undefined}>{item.icon}</span>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
