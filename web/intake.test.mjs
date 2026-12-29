import test from 'node:test';
import assert from 'node:assert/strict';
import {restore,hint,total} from './intake.mjs';
test('review suggestions are optional and specific',()=>{
  assert.match(hint(2,' Everyone '),/group/);
  assert.equal(hint(3,'$12'),'');
  assert.equal(hint(5,''),'');
  assert.match(hint(0,'Delays'),/example/);
});
test('draft shape remains compatible with review',()=>{
  assert.equal(total,7);
  const empty=restore(null);
  assert.deepEqual(restore('[false]'),empty);
  empty[1]='A solution';
  assert.deepEqual(restore(JSON.stringify(empty)),empty);
});

import {ideaText} from './intake.mjs';
test('only a complete review can populate a private submission',()=>{
  assert.equal(ideaText(restore(null)),'');
  assert.equal(ideaText(['a','b','c','d','e','']), 'Problem: a\nSolution: b\nTarget customer: c\nMonthly price: d\nCurrent alternative: e');
});
