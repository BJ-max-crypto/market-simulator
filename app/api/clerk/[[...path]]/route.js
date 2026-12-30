import {clerkFrontendApiProxy} from '@clerk/nextjs/server';
import {clerkConfig, trustedOrigins} from '../../../../web/clerk-config.mjs';

// The Vercel satellite cannot set DNS records under vercel.app. Clerk's
// official proxy handles its first-party cookies and session handshake.
async function forward(request){
  const config=clerkConfig(process.env);
  const [origin]=trustedOrigins(process.env);
  if(!config.isSatellite || !origin || !process.env.CLERK_SECRET_KEY){
    return new Response(null,{status:503});
  }
  const url=new URL(request.url);
  if(url.origin!==origin || request.headers.get('host')!==url.host){
    return new Response(null,{status:403});
  }
  const headers=new Headers(request.headers);
  headers.set('x-forwarded-host',url.host);
  headers.set('x-forwarded-proto','https');
  return clerkFrontendApiProxy(new Request(request,{headers}),{
    publishableKey:config.publishableKey,proxyPath:config.proxyUrl,
    secretKey:process.env.CLERK_SECRET_KEY
  });
}

export {forward as GET,forward as POST,forward as PUT,forward as PATCH,forward as DELETE};
