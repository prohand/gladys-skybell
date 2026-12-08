import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, hasCredentials, normalizeConfig } from '../src/config.js';
import { loadIdentity } from '../src/skybell/client.js';

test('normalizeConfig fills the defaults', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig trims the email and bounds the refresh interval', () => {
  const config = normalizeConfig({
    email: ' me@example.com ',
    password: 'x',
    refresh_interval: '5',
  });
  assert.equal(config.email, 'me@example.com');
  assert.equal(config.refresh_interval, 15);
  assert.equal(normalizeConfig({ refresh_interval: 9999 }).refresh_interval, 300);
  assert.equal(normalizeConfig({ refresh_interval: 'abc' }).refresh_interval, 30);
});

test('hasCredentials needs both the email and the password', () => {
  assert.equal(hasCredentials(normalizeConfig({ email: 'a@b.c' })), false);
  assert.equal(hasCredentials(normalizeConfig({ email: 'a@b.c', password: 'p' })), true);
});

test('the app identity is created once, then kept on disk', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'skybell-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'skybell.json');
  const first = await loadIdentity(path);
  assert.match(first.token, /^[A-Za-z0-9]{32}$/);
  assert.deepEqual(await loadIdentity(path), first);
  const saved = JSON.parse(await readFile(path, 'utf8'));
  assert.deepEqual(Object.keys(saved).sort(), ['appId', 'clientId', 'token']);
});

test('without a path the identity stays in memory', async () => {
  const a = await loadIdentity(null);
  const b = await loadIdentity(null);
  assert.notEqual(a.appId, b.appId);
});
