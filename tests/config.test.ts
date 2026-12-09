import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { loadConfig } from '../src/config.ts';

test('uses home directory database by default', () => {
  const config = loadConfig({}, '/home/u');
  assert.equal(config.databasePath, join('/home/u', '.spec-knowledge', 'specs.db'));
  assert.equal(config.cloudflare, null);
});

test('reads database path and Cloudflare credentials from env', () => {
  const config = loadConfig(
    { SPEC_KNOWLEDGE_DB: '/tmp/x.db', CLOUDFLARE_ACCOUNT_ID: 'acc', CLOUDFLARE_API_TOKEN: 'tok', SPEC_KNOWLEDGE_EMBED_MODEL: '@cf/m' },
    '/home/u',
  );
  assert.equal(config.databasePath, '/tmp/x.db');
  assert.deepEqual(config.cloudflare, { accountId: 'acc', apiToken: 'tok', model: '@cf/m' });
});

test('disables Cloudflare when only one credential is set', () => {
  assert.equal(loadConfig({ CLOUDFLARE_ACCOUNT_ID: 'acc' }, '/home/u').cloudflare, null);
});
