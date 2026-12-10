import "server-only";
import { isClerkConfigured } from "@/lib/env";

export type SessionUser = {
  id: string;
  email: string | null;
  createdAt: string | null;
};

/** The signed-in person. Clerk when it is configured, otherwise the Supabase session. */
export async function getSessionUser(): Promise<SessionUser | null> {
  if (isClerkConfigured()) {
    const { auth, currentUser } = await import("@clerk/nextjs/server");
    const { userId } = await auth();
    if (!userId) return null;
    const user = await currentUser();
    return {
      id: userId,
      email: user?.primaryEmailAddress?.emailAddress ?? null,
      createdAt: user?.createdAt == null ? null : new Date(user.createdAt).toISOString(),
    };
  }

  const { createSupabaseServerClient } = await import("@/lib/supabase/server");
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  return { id: user.id, email: user.email ?? null, createdAt: user.created_at };
}

/**
 * Sends a signed-out visitor to Clerk sign-in. No-op when Clerk is not configured;
 * the proxy still redirects those requests to the Supabase login form.
 */
export async function requirePageSession(): Promise<void> {
  if (!isClerkConfigured()) return;
  const { auth } = await import("@clerk/nextjs/server");
  await auth.protect({ unauthenticatedUrl: "/login" });
}
