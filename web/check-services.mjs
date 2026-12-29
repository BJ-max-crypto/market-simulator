// Read-only checks. Never print environment values, response bodies or provider errors.
import {clerkConfig} from './clerk-config.mjs';
const env = process.env;
async function check(name, read){
  let status;
  try {status=await read()}
  catch {status='Could not connect or parse response'}
  if(status!=='OK')process.exitCode=1;
  console.log(name, status);
}
async function get(url, headers, verify){
  const response=await fetch(url,{redirect:'error',headers,signal:AbortSignal.timeout(10000)});
  if(!response.ok)return 'HTTP '+response.status;
  return verify(await response.json());
}
await check('Clerk',async()=>{
  if(!clerkConfig(env).publishableKey || !env.CLERK_SECRET_KEY)return 'Check key configuration';
  return get('https://api.clerk.com/v1/jwks',{Authorization:'Bearer '+env.CLERK_SECRET_KEY},
    body=>body.keys?.length?'OK':'No verification keys');
});
await check('Supabase Claude queue',async()=>{
  const db=new URL(env.SUPABASE_URL);
  if(db.protocol!=='https:' || !db.hostname.endsWith('.supabase.co') || !env.SUPABASE_SECRET_KEY)return 'Check server settings';
  return get(db.origin+'/rest/v1/',{apikey:env.SUPABASE_SECRET_KEY},body=>
    ['enqueue_claude','claim_claude','finish_claude'].every(name=>body.paths?.['/rpc/'+name]?.post)
    ?'OK':'Check migration 20261227000300_claude.sql');
});
await check('Anthropic model list',async()=>{
  if(!env.ANTHROPIC_API_KEY)return 'Missing key';
  return get('https://api.anthropic.com/v1/models?limit=1',
    {'x-api-key':env.ANTHROPIC_API_KEY,'anthropic-version':'2023-06-01'},
    body=>body.data?.length?'OK':'No models available');
});
