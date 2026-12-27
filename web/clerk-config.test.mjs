import test from 'node:test';
import assert from 'node:assert/strict';
import { clerkConfig } from './clerk-config.mjs';

const key = 'pk_test_' + Buffer.from('fixture.example.com$').toString('base64');

test('accepts either publishable key name and only returns the public value', () => {
  for (const name of ['NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'CLERK_PUBLISHABLE_KEY']) {
    assert.deepEqual(clerkConfig({ [name]: key + ' ', CLERK_SECRET_KEY: 'private' }),
      { publishableKey: key });
  }
});

test('distinguishes missing configuration and invalid values without echoing them', () => {
  assert.deepEqual(clerkConfig({}), { issue: 'missing' });
  for (const value of ['sk_test_private', 'pk_test_bad']) {
    assert.deepEqual(clerkConfig({ CLERK_PUBLISHABLE_KEY: value }), { issue: 'invalid' });
  }
});
