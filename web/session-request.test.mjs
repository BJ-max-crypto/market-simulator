import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionRequest} from './session-request.mjs';

test('refresh a stale session once and stop on persistent rejection', async()=>{
  for (const status of [200,401]) {
    const calls=[];
    const response=await sessionRequest(options=>options?.skipCache?'new':'old',token=>{
      calls.push(token);
      return {status:token==='old'?401:status};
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
