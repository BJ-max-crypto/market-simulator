import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { getSupabasePublicKey, getSupabaseUrl, isClerkConfigured } from "@/lib/env";

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  // Supabase auth reads the clock synchronously (session expiry), which Cache
  // Components rejects during prerendering; per-user data is request-time only.
  await io();
  return createServerClient(getSupabaseUrl(), getSupabasePublicKey(), {
    // Clerk's session token is the Supabase credential. The auth namespace is
    // unavailable on this client while this is set.
    ...(isClerkConfigured()
      ? {
          accessToken: async () => {
            const { auth } = await import("@clerk/nextjs/server");
            return (await auth()).getToken();
          },
        }
      : {}),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components can't set cookies; the proxy refreshes the session instead.
        }
      },
    },
  });
}

export type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
