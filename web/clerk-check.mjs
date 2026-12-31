import {clerkConfig} from './clerk-config.mjs';

// A deployment diagnostic only. Do not use these results to authorize requests.
async function signingKeys(response) {
  if (!response.ok) throw new Error('Unavailable');
  const {keys} = await response.json();
  const valid = keys.filter(key => key.kty === 'RSA' &&
    [key.kid,key.n,key.e].every(value => typeof value === 'string' && value.length));
  if (!valid.length) throw new Error('No keys');
  return valid;
}

export async function checkClerk(env, request = fetch) {
  if (!clerkConfig(env).signInUrl) return 'frontend_configuration';
  const secret = env.CLERK_SECRET_KEY?.trim();
  if (!secret) return 'missing_secret';
  const options = {redirect:'error',signal:AbortSignal.timeout(8000)};
  let backend;
  try {
    const response = await request('https://api.clerk.com/v1/jwks',{
      ...options,headers:{Authorization:'Bearer '+secret},
    });
    if (response.status === 401) return 'credentials_rejected';
    backend = await signingKeys(response);
  } catch {
    return 'backend_unavailable';
  }
  try {
    const frontend = await signingKeys(await request('https://clerk.sapian.io/.well-known/jwks.json',options));
    const match = backend.some(a => frontend.some(b => a.kid === b.kid && a.n === b.n && a.e === b.e));
    return match ? 'keys_match' : 'keys_differ';
  } catch {
    return 'frontend_unavailable';
  }
}
