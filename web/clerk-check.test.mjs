import test from 'node:test';
import assert from 'node:assert/strict';
import {checkClerk} from './clerk-check.mjs';

const env = {
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_' + Buffer.from('clerk.sapian.io$').toString('base64'),
  CLERK_SECRET_KEY: 'fixture',
};
const keys = n => Response.json({keys:[{kty:'RSA',kid:'one',e:'AQAB',n}]});

test('only the Clerk backend receives authorization and neither request follows redirects', async()=>{
  const calls=[];
  const result=await checkClerk(env,async(url,options)=>{
    calls.push([url,Boolean(options.headers?.Authorization),options.redirect]);
    return keys('same');
  });
  assert.equal(result,'keys_match');
  assert.deepEqual(calls,[
    ['https://api.clerk.com/v1/jwks',true,'error'],
    ['https://clerk.sapian.io/.well-known/jwks.json',false,'error'],
  ]);
});

test('distinguish wrong app, credential rejection, service errors and unmatched keys',async()=>{
  assert.equal(await checkClerk({},()=>assert.fail()),'frontend_configuration');
  assert.equal(await checkClerk({...env,CLERK_SECRET_KEY:''},()=>assert.fail()),'missing_secret');
  assert.equal(await checkClerk(env,async()=>new Response('private',{status:401})),'credentials_rejected');
  assert.equal(await checkClerk(env,async()=>{throw Error('private')}),'backend_unavailable');
  assert.equal(await checkClerk(env,async()=>Response.json({keys:[{}]})),'backend_unavailable');
  assert.equal(await checkClerk(env,async url=>keys(url)),'keys_differ');
  assert.equal(await checkClerk(env,async(url,options)=>options.headers ? keys('a') : new Response('private')),'frontend_unavailable');
});
