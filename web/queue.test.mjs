import test from 'node:test';
import assert from 'node:assert/strict';
import { processNext } from './queue.mjs';

const job = { id: 'sample', lease: 'first', idea: 'A fictional calendar' };

test('sends Python report with the matching lease', async () => {
  const calls = [];
  const status = await processNext(async (name, args) => {
    calls.push([name, args]);
    return name === 'claim_mock' ? job : true;
  });
  assert.equal(status, 'completed');
  const [name, args] = calls[1];
  assert.equal(name, 'finish_mock');
  assert.equal(args.job_id, job.id);
  assert.equal(args.lease, job.lease);
  assert.equal(args.result.overall.responses, 150);
});

test('engine errors release quota through the failure path', async () => {
  const status = await processNext(async (name, args) => {
    if (name === 'claim_mock') return job;
    assert.equal(args.result, null);
    return true;
  }, async () => { throw new Error(); });
  assert.equal(status, 'failed');
});

test('idle and stale jobs never report success', async () => {
  assert.equal(await processNext(async () => null), 'idle');
  assert.equal(await processNext(async name => name === 'claim_mock' ? job : false,
    async () => ({})), 'expired');
});
