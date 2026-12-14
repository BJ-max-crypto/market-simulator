/**
 * Supabase settings that are missing. They are NEXT_PUBLIC_ variables, so Next.js inlines them at build
 * time: after adding them in the host's settings the app must be rebuilt.
 */
export function missingSupabaseConfig(): string[] {
  const missing: string[] = [];
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY && !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    missing.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  }
  return missing;
}

export function getSupabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set");
  return url;
}

export function getSupabasePublicKey(): string {
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }
  return key;
}

/**
 * Temporary switch so the workspace can be used without Sapian sign-in.
 * Set AUTH_DISABLED=1 on the host. Unset it to restore Clerk.
 */
export function isAuthDisabled(): boolean {
  return process.env.AUTH_DISABLED === "1";
}

/** Clerk replaces Supabase sign-in when both keys are present. */
export function isClerkConfigured(): boolean {
  if (isAuthDisabled()) return false;
  return Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);
}
