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

import {draftOrigins, startOnSapian} from './handoff.mjs';

test('production accepts its exact deployment and aliases, never arbitrary Vercel sites',()=>{
  const origins=draftOrigins({
    VERCEL_ENV:'production',VERCEL_URL:'market-simulator-123-team.vercel.app',
    VERCEL_BRANCH_URL:'market-simulator-git-main-team.vercel.app',
    SIMULATE_PREVIEW_ORIGIN:'https://approved.preview.chatgpt.site',
  });
  assert.ok(origins.includes('https://market-simulator-green.vercel.app'));
  assert.ok(origins.includes('https://market-simulator-123-team.vercel.app'));
  assert.ok(origins.includes('https://market-simulator-git-main-team.vercel.app'));
  assert.ok(origins.includes('https://approved.preview.chatgpt.site'));
  assert.ok(!origins.includes('https://market-simulator-evil.vercel.app'));
  assert.deepEqual(draftOrigins({VERCEL_ENV:'preview',VERCEL_URL:'untrusted.vercel.app',SIMULATE_PREVIEW_ORIGIN:'https://example.org'}),[]);
});

test('new live drafts start on Sapian, keeping existing drafts and local development intact',()=>{
  const alias='https://market-simulator-green.vercel.app';
  assert.ok(startOnSapian(alias,true,[]));
  assert.ok(!startOnSapian(alias,true,['partial']));
  assert.ok(!startOnSapian(production,true,[]));
  assert.ok(!startOnSapian(alias,false,[]));
  assert.ok(!startOnSapian('http://localhost:3000',true,[]));
});
