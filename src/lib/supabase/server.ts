import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { getSupabasePublicKey, getSupabaseUrl, isClerkConfigured } from "@/lib/env";

export async function createSupabaseServerClient(): Promise<SupabaseClient> {
  // Supabase auth reads the clock synchronously (session expiry), which Cache
  // Components rejects during prerendering; per-user data is request-time only.
  await io();

  // The cookie client touches supabase.auth, which throws once a Clerk access
  // token is set. Clerk sessions use the token-only client instead.
  if (isClerkConfigured()) {
    return createClient(getSupabaseUrl(), getSupabasePublicKey(), {
      accessToken: async () => {
        const { auth } = await import("@clerk/nextjs/server");
        return (await auth()).getToken();
      },
    });
  }

  const cookieStore = await cookies();
  return createServerClient(getSupabaseUrl(), getSupabasePublicKey(), {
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

export type SupabaseServerClient = SupabaseClient;
