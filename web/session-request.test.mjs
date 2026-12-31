import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionRequest} from './session-request.mjs';

test('refresh a stale session once and stop on persistent rejection', async()=>{
  for (const status of [200,401]) {
    const calls=[];
    const response=await sessionRequest(options=>options?.skipCache?'new':'old',token=>{
      calls.push(token);
      return new Response(null,{status:token==='old'?401:status,headers:{'X-Simulate-Auth':'EXPIRED'}});
    });
    assert.equal(response.status,status);
    assert.deepEqual(calls,['old','new']);
  }
});

test('never submit with a missing token or retry a denial or uncertain submission',async()=>{
  assert.equal((await sessionRequest(()=>null,()=>assert.fail())).status,401);
  for(const status of [202,403,503]){
    let calls=0;
    await sessionRequest(()=>'token',()=>{calls++;return {status}});
    assert.equal(calls,1);
  }
});

test('a stalled Clerk token cannot block the screen or send a late request',async()=>{
  let resolve;
  const pending=new Promise(done=>{resolve=done});
  let sends=0;
  await assert.rejects(sessionRequest(()=>pending,()=>sends++,5),{name:'SessionTimeout'});
  resolve('late');
  await Promise.resolve();
  assert.equal(sends,0);
});

test('never replay a submission on proxy errors, revoked sessions or an unchanged token',async()=>{
  for(const code of [null,'SESSION','ORIGIN','EXPIRED']){
    let sends=0;
    const response=await sessionRequest(()=>'same',()=>{
      sends++;
      return new Response(null,{status:401,headers:code?{'X-Simulate-Auth':code}:{}});
    });
    assert.equal(response.status,401);
    assert.equal(sends,1);
  }
});

import {authCode,releaseId,supportReference} from './auth-status.mjs';
test('support references never display raw headers, credential values or provider errors',()=>{
  assert.equal(releaseId('private'),'v3');
  assert.equal(authCode('private'),'TOKEN');
  const ref=(code,release)=>supportReference(new Response(null,{headers:{
    'X-Simulate-Auth':code,'X-Simulate-Release':release,
  }}));
  assert.equal(ref('private','private'),'AUTH-ROUTE · unknown');
  assert.equal(ref(authCode('clerk_credentials'),releaseId('a'.repeat(40))),'AUTH-CREDENTIALS · aaaaaaa');
});
