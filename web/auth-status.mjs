// Only fixed support codes may cross the browser boundary.
const codes = new Map([
  ['configuration','CONFIG'], ['clerk_credentials','CREDENTIALS'],
  ['issuer','ISSUER'], ['origin','ORIGIN'], ['signing_key_mismatch','KEYS'],
  ['expired','EXPIRED'], ['clock','CLOCK'], ['session_changed','CHANGED'],
  ['session_inactive','SESSION'], ['session_missing','SESSION'], ['session_mismatch','SESSION'],
  ['verification_keys_unavailable','LOOKUP'], ['verification_response','RESPONSE'],
  ['verification_timeout','TIMEOUT'], ['verification_transport','NETWORK'],
  ['verification_type_error','TYPE'], ['verification_unavailable','SERVICE'],
  ['session_lookup_unavailable','SERVICE'], ['missing_header','HEADER'],
]);
const allowed = new Set([...codes.values(),'TOKEN','BROWSER']);

export function authCode(reason) {
  return codes.get(reason) ?? 'TOKEN';
}

export function releaseId(sha) {
  return /^[a-f0-9]{40}$/.test(sha) ? sha.slice(0,7) : 'v3';
}

export function supportReference(response) {
  const code = response.headers.get('X-Simulate-Auth');
  const version = response.headers.get('X-Simulate-Release');
  const release = /^(?:[0-9a-f]{7}|v3)$/.test(version) ? version : 'unknown';
  return 'AUTH-' + (allowed.has(code) ? code : 'ROUTE') + ' · ' + release;
}
