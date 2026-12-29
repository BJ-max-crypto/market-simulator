// Only a publishable key may cross the server-to-browser boundary.
export function clerkConfig(env) {
  const key = (env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim() ||
    env.CLERK_PUBLISHABLE_KEY?.trim());
  if (!key) return { issue: 'missing' };
  if (!/^pk_(test|live)_[A-Za-z0-9+/=_-]+$/.test(key)) {
    return { issue: 'invalid' };
  }
  const host = Buffer.from(key.split('_').slice(2).join('_'), 'base64').toString();
  if (!/^[a-z0-9.-]+\.[a-z]+\$$/i.test(host)) return { issue: 'invalid' };
  return { publishableKey: key };
}
