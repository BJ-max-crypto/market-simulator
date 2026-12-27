import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arcs} from './arcs.mjs';

test('clockwise groups reserve gaps and preserve small segments',()=>{
  const layout = arcs([50,50].map(share=>({share,percent:[50,50,0]})));
  assert.deepEqual(layout[0].parts,[88.5,88.5,0]);
  assert.equal(layout[1].start,180);
  const tiny=arcs([0.1,99.9].map(share=>({share,percent:[99,1,0]})));
  assert.equal(tiny[0].size,2);
  assert.equal(tiny[1].size,352);
  assert.ok(tiny[0].parts[1]>0);
});
