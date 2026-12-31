const sapianOrigin = 'https://simulate.sapian.io';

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
  if (key.startsWith('pk_live_') && host === 'clerk.sapian.io$') {
    const config = {
      afterSignOutUrl:sapianOrigin + "/workspace",
      publishableKey:key,
      signInUrl:'https://accounts.sapian.io/sign-in',
      signUpUrl:'https://accounts.sapian.io/sign-up',
    };
    return config;
  }
  return { publishableKey: key };
}

// Never trust the incoming Host header or a sibling Sapian product.
export function trustedOrigins(env) {
  if (env.VERCEL_ENV === 'production' || clerkConfig(env).signInUrl) return [sapianOrigin];
  const candidates = [env.SIMULATE_ORIGIN, env.VERCEL_URL && 'https://' + env.VERCEL_URL].filter(Boolean);
  if (!candidates.length && !env.VERCEL) return ['http://localhost:3000'];
  const origins = new Set();
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate);
      if (url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === 'localhost')) {
        origins.add(url.origin);
      }
    } catch { /* Invalid configuration grants no access. */ }
  }
  return [...origins];
}

export async function sessionOwner(token, env, verify, getSession) {
  const {publishableKey} = clerkConfig(env);
  const authorizedParties = trustedOrigins(env);
  if (!publishableKey || !env.CLERK_SECRET_KEY || !authorizedParties.length) return null;
  let claims;
  try {
    claims = await verify(token, {secretKey:env.CLERK_SECRET_KEY.trim(), authorizedParties});
  } catch (error) {
    if (['jwk-remote-failed-to-load','jwk-remote-invalid'].includes(error.reason)) {
      throw Object.assign(new Error('Verification keys unavailable'), {name:'ClerkUnavailable'});
    }
    throw error;
  }
  const host = Buffer.from(publishableKey.slice(8),'base64').toString().slice(0,-1);
  if (claims.iss !== 'https://' + host || !authorizedParties.includes(claims.azp)) return null;
  if (!claims.sid || (claims.sts !== undefined && claims.sts !== 'active')) return null;
  if (!/^user_[a-zA-Z0-9]+$/.test(claims.sub)) return null;
  // Recheck revocation before reserving a slot. History polling uses the short-lived token.
  if (getSession) {
    let session;
    try {
      session = await getSession(claims.sid);
    } catch (error) {
      if (error.status === 404) return null;
      throw Object.assign(new Error('Session lookup unavailable'), {name:'ClerkUnavailable'});
    }
    if (session?.status !== 'active' || session.id !== claims.sid || session.userId !== claims.sub) return null;
  }
  return claims.sub;
}

export function portalUrl(review) {
  const url = new URL('https://accounts.sapian.io/sign-in');
  url.searchParams.set('redirect_url', sapianOrigin + '/workspace/account' + (review ? '?review=1' : ''));
  return url.href;
}
