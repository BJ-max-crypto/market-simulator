import test from 'node:test';
import assert from 'node:assert/strict';
import { workspace } from './access.mjs';

async function request(user, founder, method = 'GET', consent = 'beta-1', answers) {
  const calls = [];
  const res = {
    setHeader() {}, end() {}, json() {},
    status(code) { this.code = code; return this; },
  };
  await workspace({
    method, headers: { authorization: 'Bearer fixture' },
    body: { consent, answers, id: crypto.randomUUID(), idea: 'Calendar', founder: 'user_B' },
  }, res, async () => user, async (path, args) => {
    calls.push({ path, args });
    return [founder];
  });
  return { calls, code: res.code };
}

test('invalid identity and incomplete eligibility fail closed', async () => {
  assert.equal((await request(null)).code, 401);
  assert.equal((await request('user_A')).code, 403);
  assert.equal((await request('user_A', { owner_id: 'user_A', invited_at: 1 })).code, 403);
});

test('reads and submissions use the verified owner', async () => {
  const founder = { owner_id: 'user_A', invited_at: 1, adult_confirmed_at: 1 };
  assert.equal((await request('user_B', founder)).code, 403);
  const read = await request('user_A', founder);
  assert.match(read.calls[1].path, /^runs\?owner_id=eq.user_A&/);
  const write = await request('user_A', founder, 'POST');
  assert.equal((await request('user_A', founder, 'POST', null)).code, 400);
  assert.equal(write.calls[1].path, 'rpc/enqueue_claude');
  assert.equal(write.code, 202);
  assert.equal(write.calls[1].args.founder, 'user_A');
});

test('an unavailable identity service never reaches the database',async()=>{
  const res={setHeader(){},status(code){this.code=code;return this},json(data){this.data=data}};
  await workspace({method:'POST',headers:{authorization:'Bearer fixture'}},res,
    async()=>{throw Object.assign(new Error(),{name:'ClerkUnavailable'})},
    ()=>assert.fail('database called'));
  assert.equal(res.code,503);
  assert.equal(res.data.error,'identity_unavailable');
});

test('the API reserves 1000 characters for answers alone', async()=>{
  const founder={owner_id:'user_A',invited_at:1,adult_confirmed_at:1};
  for (const n of [1000,1001]) {
    const answers=['x'.repeat(n-5),'b','c','d','e','f'];
    const result=await request('user_A',founder,'POST','beta-1',answers);
    assert.equal(result.code,n===1000?202:400);
    if(n===1000) assert.equal(result.calls[1].args.body.length,1086);
  }
});

test('a legacy database rejecting a long draft returns a specific failure without retrying', async () => {
  const res = {setHeader(){}, status(code){this.code=code; return this;}, end(){}};
  const answers = Array(5).fill('a'.repeat(190)).concat('');
  let attempts = 0;
  await workspace({
    method:'POST', headers:{authorization:'Bearer fixture'},
    body:{answers, id:crypto.randomUUID(), consent:'beta-1'}
  }, res, async () => 'user_A', async path => {
    if (path.startsWith('founders?')) return [{owner_id:'user_A', invited_at:1, adult_confirmed_at:1}];
    attempts++;
    throw Object.assign(new Error(), {code:'draft_rejected'});
  });
  assert.equal(res.code,422);
  assert.equal(attempts,1);
});
