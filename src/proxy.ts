import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isClerkConfigured, missingSupabaseConfig } from "@/lib/env";
import { SAPIAN_APP_BASE_PATH } from "@/lib/sapian-auth";

const PUBLIC_PATHS = ["/login"];

/** Paths inside the app, without /workspace. Next includes the base path on the request. */
function appPathname(pathname: string): string {
  if (pathname === SAPIAN_APP_BASE_PATH) return "/";
  const prefix = `${SAPIAN_APP_BASE_PATH}/`;
  if (pathname.startsWith(prefix)) return pathname.slice(SAPIAN_APP_BASE_PATH.length);
  return pathname;
}

export async function proxy(request: NextRequest, event: unknown) {
  const missing = missingSupabaseConfig();
  if (missing.length > 0) {
    const pathname = appPathname(request.nextUrl.pathname);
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

  // The publishable key is set, but the secret cannot complete a handshake.
  // Sending people to accounts.sapian.io loops, and the local email form is not Sapian sign-in.
  if (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && !isClerkConfigured()) {
    const pathname = appPathname(request.nextUrl.pathname);
    if (pathname === "/login" || pathname.startsWith("/login/") || pathname === "/sign-up" || pathname.startsWith("/sign-up/")) {
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return NextResponse.next({ request });
  }

  // Clerk reads the session here. Signed-out visitors go to the Sapian account
  // portal (accounts.sapian.io), then back to this app. CLERK_DISABLE_AUTO_PROXY
  // must stay set: this production Clerk instance rejects the /__clerk proxy.
  if (isClerkConfigured()) {
    const { clerkMiddleware } = await import("@clerk/nextjs/server");
    const { SAPIAN_SIGN_IN_URL, SAPIAN_SIGN_UP_URL } = await import("@/lib/sapian-auth");
    return clerkMiddleware({
      signInUrl: SAPIAN_SIGN_IN_URL,
      signUpUrl: SAPIAN_SIGN_UP_URL,
      frontendApiProxy: { enabled: false },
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

  const pathname = appPathname(request.nextUrl.pathname);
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
  ],
};
