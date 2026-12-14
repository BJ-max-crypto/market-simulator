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
 * A Clerk secret the handshake can send as an HTTP header.
 * A shortened key (for example one copied with an ellipsis) is not latin1, and Node throws
 * before Clerk can save the session. That bounce is the accounts.sapian.io loop.
 */
const CLERK_SECRET_PATTERN = /^sk_(live|test)_[A-Za-z0-9_-]{20,}$/;

export function isUsableClerkSecret(secret: string | undefined = process.env.CLERK_SECRET_KEY): boolean {
  return typeof secret === "string" && CLERK_SECRET_PATTERN.test(secret);
}

/** Clerk replaces Supabase sign-in only when both keys are present and the secret can complete a handshake. */
export function isClerkConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && isUsableClerkSecret());
}

/** Shown when a page cannot read the signed-in user's rows. */
export function savedDataUnavailableMessage(): string {
  if (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && !isUsableClerkSecret()) {
    return "Sapian sign-in cannot finish because the Clerk secret on this project is incomplete. Saved simulations stay locked until that secret is the full key from the Sapian Clerk instance.";
  }
  if (!isClerkConfigured()) {
    return "Sign in to load saved simulations.";
  }
  return "Could not load this data. Please try again.";
}
