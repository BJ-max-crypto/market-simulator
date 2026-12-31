import test from 'node:test';
import assert from 'node:assert/strict';
import { clerkConfig } from './clerk-config.mjs';

const key = 'pk_test_' + Buffer.from('fixture.example.com$').toString('base64');

test('accepts either publishable key name and only returns the public value', () => {
  for (const name of ['NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'CLERK_PUBLISHABLE_KEY']) {
    assert.deepEqual(clerkConfig({ [name]: key + ' ', CLERK_SECRET_KEY: 'private' }),
      { publishableKey: key });
  }
});

test('distinguishes missing configuration and invalid values without echoing them', () => {
  assert.deepEqual(clerkConfig({}), { issue: 'missing' });
  for (const value of ['sk_test_private', 'pk_test_bad']) {
    assert.deepEqual(clerkConfig({ CLERK_PUBLISHABLE_KEY: value }), { issue: 'invalid' });
  }
});

import {sessionOwner, trustedOrigins} from './clerk-config.mjs';

test('origin trust is limited to SIMULATE and this deployment',()=>{
  assert.deepEqual(trustedOrigins({}),['http://localhost:3000']);
  assert.deepEqual(trustedOrigins({VERCEL_URL:'preview.vercel.app',SIMULATE_ORIGIN:'https://simulate.sapian.io/'}),['https://simulate.sapian.io','https://preview.vercel.app']);
  assert.deepEqual(trustedOrigins({SIMULATE_ORIGIN:'http://untrusted.example'}),[]);
});

test('only active Sapian sessions issued for the workspace identify an owner',async()=>{
  const env={NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:key,CLERK_SECRET_KEY:'fixture'};
  const claims={iss:'https://fixture.example.com',sid:'sess_1',sub:'user_A',sts:'active',azp:'http://localhost:3000'};
  const check=changes=>sessionOwner('token',env,async(token,opts)=>{
    assert.equal(token,'token');
    assert.deepEqual(opts.authorizedParties,[claims.azp]);
    return {...claims,...changes};
  },async id=>({id,userId:claims.sub,status:'active'}));
  assert.equal(await check({}),'user_A');
  for(const change of [{sts:'pending'},{sid:null},{iss:'https://other.example'},{azp:'https://pane.sapian.io'},{sub:'other'}]){
    assert.equal(await check(change),null);
  }
  await assert.rejects(sessionOwner('token',{},()=>claims),{name:'ClerkConfiguration'});
  await assert.rejects(sessionOwner('bad',env,async()=>{throw Error('rejected')}));
});

test('submitting a run requires a matching active Clerk session',async()=>{
  const env={NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:key,CLERK_SECRET_KEY:'fixture'};
  const claims={iss:'https://fixture.example.com',sid:'sess_A',sub:'user_A',azp:'http://localhost:3000'};
  const submit=patch=>sessionOwner('token',env,async()=>claims,async id=>{
    assert.equal(id,claims.sid);
    return {id,userId:claims.sub,status:'active',...patch};
  });
  assert.equal(await submit({}),'user_A');
  for(const change of [{status:'revoked'},{status:'expired'},{userId:'user_B'},{id:'sess_B'}]){
    assert.equal(await submit(change),null);
  }
  await assert.rejects(sessionOwner('token',env,async()=>claims,async()=>{throw Error('offline')}),{name:'ClerkUnavailable'});
});

test('Sapian production uses the hosted portal and only the SIMULATE origin',()=>{
  const publishableKey='pk_live_'+Buffer.from('clerk.sapian.io$').toString('base64');
  const env={NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:publishableKey,VERCEL_ENV:'production',
    VERCEL_PROJECT_PRODUCTION_URL:'sample-workspace.vercel.app',VERCEL_URL:'build.vercel.app'};
  const config=clerkConfig(env);
  assert.equal(config.signInUrl,'https://accounts.sapian.io/sign-in');
  assert.equal(config.signUpUrl,'https://accounts.sapian.io/sign-up');
  assert.equal(config.isSatellite,undefined);
  assert.equal(config.proxyUrl,undefined);
  assert.equal(config.afterSignOutUrl,'https://simulate.sapian.io/workspace');
  assert.deepEqual(trustedOrigins({...env,SIMULATE_ORIGIN:'https://old.vercel.app'}),['https://simulate.sapian.io']);
  assert.deepEqual(trustedOrigins({...env,VERCEL_ENV:'preview'}),['https://simulate.sapian.io']);
});

test('hosted login returns only to the fixed workspace path',()=>{
  for (const review of [true,false]) {
    const url=new URL(portalUrl(review));
    assert.equal(url.origin+url.pathname,'https://accounts.sapian.io/sign-in');
    assert.equal(url.searchParams.get('redirect_url'),
      'https://simulate.sapian.io/workspace/account'+(review?'?review=1':''));
  }
});
import {portalUrl} from './clerk-config.mjs';

test('a Clerk key service outage is distinct from a rejected session',async()=>{
  const env={NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:key,CLERK_SECRET_KEY:'fixture'};
  await assert.rejects(sessionOwner('token',env,async()=>{
    throw Object.assign(new Error(),{reason:'jwk-remote-failed-to-load'});
  }),{name:'ClerkUnavailable'});
});

test('a changed browser session cannot use the previous account request',async()=>{
  const env={NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:key,CLERK_SECRET_KEY:'fixture'};
  const claims={iss:'https://fixture.example.com',sid:'sess_B',sub:'user_B',azp:'http://localhost:3000'};
  const lookup=async()=>({id:'sess_B',userId:'user_B',status:'active'});
  assert.equal(await sessionOwner('token',env,async()=>claims,lookup,'sess_A'),null);
  assert.equal(await sessionOwner('token',env,async()=>claims,lookup,'sess_B'),'user_B');
  assert.equal(await sessionOwner('token',env,async()=>claims),null);
});

test('server diagnostics use fixed codes without token or provider details',async()=>{
  const env={NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:key,CLERK_SECRET_KEY:'fixture'};
  const events=[];
  const verify=async()=>{throw Object.assign(new Error('sensitive'),{reason:'sensitive'})};
  await assert.rejects(sessionOwner('private',env,verify,null,null,code=>events.push(code)));
  assert.deepEqual(events,['verification_unavailable']);
});

test('server credential failures never prompt a browser token refresh or database access', async()=>{
  const {workspace}=await import('./access.mjs');
  const {sessionRequest}=await import('./session-request.mjs');
  for(const method of ['GET','POST']){
    const events=[];
    let reads=0;
    const env={NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:key,CLERK_SECRET_KEY:'fixture'};
    const verify=async()=>{throw Object.assign(new Error('private'),{reason:'secret-key-invalid'})};
    const response=await sessionRequest(()=>{reads++;return 'fixture'},async token=>{
      const res={setHeader(){},status(code){this.status=code;return this},json(body){this.body=body},end(){}};
      await workspace({method,headers:{authorization:'Bearer '+token}},res,
        value=>sessionOwner(value,env,verify,null,null,code=>events.push(code)),()=>assert.fail());
      return res;
    });
    assert.equal(response.status,503);
    assert.deepEqual(response.body,{error:'identity_configuration'});
    assert.deepEqual(events,['clerk_credentials']);
    assert.equal(reads,1);
  }
});

test('distinguish unmatched signing keys from expired sessions without granting access',async()=>{
  const env={NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:key,CLERK_SECRET_KEY:'fixture'};
  const events=[];
  for(const reason of ['jwk-kid-mismatch','token-expired']){
    const verify=async()=>{throw Object.assign(new Error('private'),{reason})};
    await assert.rejects(sessionOwner('fixture',env,verify,()=>assert.fail(),null,code=>events.push(code)));
  }
  assert.deepEqual(events,['signing_key_mismatch','expired']);
});

test('verification service failures stop after one browser request and never reach storage',async()=>{
  const {workspace}=await import('./access.mjs');
  const {sessionRequest}=await import('./session-request.mjs');
  const env={NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:key,CLERK_SECRET_KEY:'fixture'};
  for(const [error,code] of [
    [new TypeError('fetch failed'),'verification_transport'],
    [new SyntaxError('private upstream body'),'verification_response'],
    [new DOMException('private','TimeoutError'),'verification_timeout'],
    [new Error('private'),'verification_unavailable'],
  ]){
    const events=[];
    let reads=0;
    const response=await sessionRequest(()=>{reads++;return 'fixture'},async token=>{
      const res={setHeader(){},status(code){this.status=code;return this},json(body){this.body=body},end(){}};
      await workspace({method:'GET',headers:{authorization:'Bearer '+token}},res,
        value=>sessionOwner(value,env,async()=>{throw error},null,null,event=>events.push(event)),()=>assert.fail());
      return res;
    });
    assert.equal(response.status,503);
    assert.deepEqual(response.body,{error:'identity_unavailable'});
    assert.deepEqual(events,[code]);
    assert.equal(reads,1);
  }
});
