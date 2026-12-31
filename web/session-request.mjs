// Only retry an explicit rejection. The API checks identity before queuing work.
export async function sessionRequest(getToken, send) {
  const token = await getToken();
  if (token) {
    const response = await send(token);
    if (response.status !== 401) return response;
  }
  const fresh = await getToken({skipCache:true});
  return fresh ? send(fresh) : new Response(null, {status:401});
}
