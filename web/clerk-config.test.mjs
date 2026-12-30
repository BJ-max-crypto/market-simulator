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
  });
  assert.equal(await check({}),'user_A');
  for(const change of [{sts:'pending'},{sid:null},{iss:'https://other.example'},{azp:'https://pane.sapian.io'},{sub:'other'}]){
    assert.equal(await check(change),null);
  }
  assert.equal(await sessionOwner('token',{},()=>claims),null);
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

test('Sapian production uses the hosted portal and stable Vercel domain',()=>{
  const publishableKey='pk_live_'+Buffer.from('clerk.sapian.io$').toString('base64');
  const env={NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:publishableKey,VERCEL_ENV:'production',
    VERCEL_PROJECT_PRODUCTION_URL:'sample-workspace.vercel.app',VERCEL_URL:'build.vercel.app'};
  const config=clerkConfig(env);
  assert.equal(config.signInUrl,'https://accounts.sapian.io/sign-in');
  assert.equal(config.signUpUrl,'https://accounts.sapian.io/sign-up');
  assert.equal(config.isSatellite,true);
  assert.equal(config.proxyUrl,'/workspace/api/clerk');
  assert.deepEqual(trustedOrigins(env),['https://sample-workspace.vercel.app','https://build.vercel.app']);
  assert.ok(!trustedOrigins({...env,VERCEL_ENV:'preview'}).includes('https://sample-workspace.vercel.app'));
  assert.equal(clerkConfig({...env,SIMULATE_ORIGIN:'https://simulate.sapian.io'}).isSatellite,undefined);
  assert.equal(clerkConfig({...env,NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:key}).proxyUrl,undefined);
});
