import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/integration.js';
import { FEATURES } from '../src/devices/doorbell.js';
import { DOORBELL_ID, EMAIL, PASSWORD, createFakeSkyBell } from './fake-skybell.js';

async function setup(config = { email: EMAIL, password: PASSWORD }) {
  const gladys = createFakeGladys({ config });
  const skybell = createFakeSkyBell();
  const integration = registerHandlers(gladys, { fetch: skybell.fetch, identityPath: null });
  await gladys.connect();
  return { gladys, skybell, integration, ids: gladys.externalIds('doorbell', DOORBELL_ID) };
}

test('refresh_doorbells counts the doorbells and the online ones', async (t) => {
  const { gladys, skybell, integration } = await setup();
  t.after(integration.stop);
  skybell.cloud.devices.push({
    id: 'second',
    name: 'Garage',
    status: 'down',
    acl: 'device:read',
  });
  skybell.cloud.avatars.second = null;
  skybell.cloud.activities.second = [];
  const ack = await gladys.fake.sceneAction('refresh_doorbells', {});
  assert.deepEqual(ack, {
    success: true,
    data: { outputs: { doorbell_count: 2, online_count: 1 } },
  });
  assert.equal(gladys.fake.discoveredDevices.length, 2, 'the new doorbell is discovered');
});

test('update_camera_image publishes the newest snapshot', async (t) => {
  const { gladys, skybell, integration, ids } = await setup();
  t.after(integration.stop);
  skybell.cloud.addActivity(
    'device:sensor:motion',
    'act-motion-1',
    '2026-12-08T09:30:00.000Z',
    'https://media.example/motion-1.jpg',
  );
  const before = gladys.fake.cameraImages.length;
  const ack = await gladys.fake.sceneAction('update_camera_image', { device: ids.device });
  assert.deepEqual(ack.data.outputs, {
    updated: true,
    source: 'motion',
    created_at: '2026-12-08T09:30:00.000Z',
  });
  assert.equal(gladys.fake.cameraImages.length, before + 1);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'an action never fires a trigger');
});

test('set_chime_level changes the outdoor chime', async (t) => {
  const { gladys, skybell, integration, ids } = await setup();
  t.after(integration.stop);
  const ack = await gladys.fake.sceneAction('set_chime_level', {
    device: ids.device,
    level: 'low',
  });
  assert.deepEqual(ack, { success: true, data: { outputs: { level: 'low' } } });
  assert.deepEqual(skybell.cloud.patches.at(-1), { id: DOORBELL_ID, patch: { chime_level: 1 } });
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.CHIME_LEVEL)), 'low');
});

test('the scene actions fail cleanly without an account', async (t) => {
  const { gladys, integration, ids } = await setup({});
  t.after(integration.stop);
  const ack = await gladys.fake.sceneAction('set_chime_level', {
    device: ids.device,
    level: 'low',
  });
  assert.equal(ack.success, false);
  assert.match(ack.error, /not connected/);
});
