import test from 'node:test';
import assert from 'node:assert/strict';
import {fromWindow, production, validDraft, reviewPath} from './handoff.mjs';
import {portalUrl} from './clerk-config.mjs';

test('draft handshake pins both the window and exact origin',()=>{
  const peer={};
  const event={source:peer,origin:production};
  assert.ok(fromWindow(event,peer,production));
  assert.ok(!fromWindow(event,{},production));
  assert.ok(!fromWindow({...event,origin:production+'.example.org'},peer,production));
  assert.ok(!fromWindow(event,null,production));
});
test('accept complete drafts only and strip transfer flags on portal return',()=>{
  const answers=['a','b','c','d','e',''];
  assert.ok(validDraft(answers));
  assert.ok(!validDraft(['',...answers.slice(1)]));
  assert.ok(!validDraft([...answers.slice(0,5),'x'.repeat(1000)]));
  assert.ok(!validDraft(null));
  assert.equal(new URL(portalUrl(true)).searchParams.get('redirect_url'),production+reviewPath);
});
