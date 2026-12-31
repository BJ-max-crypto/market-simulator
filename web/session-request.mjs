// Only retry an explicit rejection. The API checks identity before queuing work.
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
  if (token) {
    const response = await send(token);
    if (response.status !== 401) return response;
  }
  const fresh = await read({skipCache:true});
  return fresh ? send(fresh) : new Response(null, {status:401});
}
