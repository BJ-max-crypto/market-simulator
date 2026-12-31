// Only replay an explicitly expired token, and only if Clerk replaces it.
export async function sessionRequest(getToken, send, timeoutMs = 6000) {
  async function read(options) {
    let timer;
    try {
      return await Promise.race([
        getToken(options),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Object.assign(new Error('Session timed out'),
            {name:'SessionTimeout'})), timeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
  const token = await read();
  const response = token ? await send(token) : null;
  if (response && (response.status !== 401 ||
      response.headers?.get('X-Simulate-Auth') !== 'EXPIRED')) return response;
  const fresh = await read({skipCache:true});
  if (fresh && fresh !== token) return send(fresh);
  return response ?? new Response(null, {status:401, headers:{'X-Simulate-Auth':'BROWSER'}});
}
