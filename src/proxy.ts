import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isClerkConfigured, missingSupabaseConfig } from "@/lib/env";

const PUBLIC_PATHS = ["/login"];

export async function proxy(request: NextRequest, event: unknown) {
  const missing = missingSupabaseConfig();
  if (missing.length > 0) {
    const { pathname } = request.nextUrl;
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        {
          error: {
            code: "not_configured",
            message: `The database is not configured. Set ${missing.join(" and ")} and redeploy.`,
          },
        },
        { status: 503 },
      );
    }
    if (pathname === "/setup") return NextResponse.next({ request });
    const url = request.nextUrl.clone();
    url.pathname = "/setup";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // Clerk reads the session here. Each page and route handler decides who may continue.
  if (isClerkConfigured()) {
    const { clerkMiddleware } = await import("@clerk/nextjs/server");
    // Stay on this app. The Clerk account portal for this instance sits behind a
    // Cloudflare check and rejects this site's redirect URL.
    return clerkMiddleware({
      signInUrl: "/login",
      signUpUrl: "/sign-up",
    })(request, event as never);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Refreshes the session cookie when the access token has expired.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!user && !isApi && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (user && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    // Clerk's browser script is a .js file under /__clerk. The pattern above
    // skips every .js path, so the proxy never runs and the sign-in widget 404s.
    "/__clerk/(.*)",
  ],
};
