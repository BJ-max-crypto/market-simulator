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

// Never log raw SDK errors. They can contain token or request details.
const rejectionCodes = new Map([
  ['jwk-kid-mismatch', 'signing_key_mismatch'],
  ['token-invalid-authorized-parties', 'origin'],
  ['token-invalid-issuer', 'issuer'],
  ['token-invalid-signature', 'signature'],
  ['token-expired', 'expired'],
  ['token-not-active-yet', 'clock'],
  ['token-iat-in-the-future', 'clock'],
  ['token-invalid', 'invalid_token'],
  ['token-invalid-algorithm', 'algorithm'],
  ['token-verification-failed', 'verification_failed'],
]);

export async function sessionOwner(token, env, verify, getSession, expectedSession, report = () => {}) {
  function configurationError(reason) {
    report(reason);
    throw Object.assign(new Error('Identity configuration unavailable'), {name:'ClerkConfiguration'});
  }
  function deny(reason) {
    report(reason);
    return null;
  }
  const {publishableKey} = clerkConfig(env);
  const authorizedParties = trustedOrigins(env);
  if (!publishableKey || !env.CLERK_SECRET_KEY?.trim() || !authorizedParties.length) return configurationError('configuration');
  let claims;
  try {
    claims = await verify(token, {secretKey:env.CLERK_SECRET_KEY.trim(), authorizedParties});
  } catch (error) {
    if (error?.reason === 'secret-key-invalid') return configurationError('clerk_credentials');
    const rejected = rejectionCodes.get(error?.reason);
    if (rejected) {
      report(rejected);
      throw error;
    }
    // Clerk can propagate fetch and JSON errors directly. A fresh browser
    // token cannot fix a failed server lookup. Keep private data closed.
    let code = 'verification_unavailable';
    if (['jwk-remote-failed-to-load','jwk-remote-invalid','jwk-remote-missing',
      'jwk-local-missing','jwk-failed-to-resolve'].includes(error?.reason)) {
      code = 'verification_keys_unavailable';
    } else if (error instanceof SyntaxError) code = 'verification_response';
    else if (['TimeoutError','AbortError'].includes(error?.name)) code = 'verification_timeout';
    else if (error instanceof TypeError && error.message === 'fetch failed') code = 'verification_transport';
    else if (error instanceof TypeError) code = 'verification_type_error';
    report(code);
    throw Object.assign(new Error('Session verification unavailable'), {name:'ClerkUnavailable'});
  }
  const host = Buffer.from(publishableKey.slice(8),'base64').toString().slice(0,-1);
  if (claims.iss !== 'https://' + host) return deny('issuer');
  if (!authorizedParties.includes(claims.azp)) return deny('origin');
  if (!claims.sid || (claims.sts !== undefined && claims.sts !== 'active')) return deny('session_inactive');
  if (!/^user_[a-zA-Z0-9]+$/.test(claims.sub)) return deny('subject');
  // A session switch during a request must never cross account boundaries.
  if (!getSession || (expectedSession !== undefined && expectedSession !== claims.sid)) return deny('session_changed');
  let session;
  try {
    session = await getSession(claims.sid);
  } catch (error) {
    if (error.status === 404) return deny('session_missing');
    if (error.status === 401) return configurationError('clerk_credentials');
    report('session_lookup_unavailable');
    throw Object.assign(new Error('Session lookup unavailable'), {name:'ClerkUnavailable'});
  }
  if (session?.status !== 'active' || session.id !== claims.sid || session.userId !== claims.sub) return deny('session_mismatch');
  return claims.sub;
}

export function portalUrl(review) {
  const url = new URL('https://accounts.sapian.io/sign-in');
  url.searchParams.set('redirect_url', sapianOrigin + '/workspace/account' + (review ? '?review=1' : ''));
  return url.href;
}
