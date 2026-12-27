import test from 'node:test';
import assert from 'node:assert/strict';
import { runMock } from './mock.mjs';

test('rejects invalid submissions before starting Python', () => {
  for (const idea of [null, {}, '  ', 'x'.repeat(1001)]) {
    assert.throws(() => runMock(idea), RangeError);
  }
});

test('receives the full experimental report from Python', async () => {
  const report = await runMock('A fictional bike rental service');
  assert.equal(report.badge, 'EXPERIMENTAL');
  assert.equal(report.overall.responses, 150);
  assert.equal(report.overall.intent_pct.length, 2);
  assert.ok(report.board_fixture.dissent);
});

test('reports an unavailable engine', async () => {
  const original = process.env.PATH;
  try {
    process.env.PATH = '/missing';
    await assert.rejects(runMock('Example'));
  } finally {
    process.env.PATH = original;
  }
});
