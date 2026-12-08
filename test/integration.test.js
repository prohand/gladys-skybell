// End-to-end: the whole integration against the SDK's fake Gladys and a fake
// SkyBell cloud (test/fake-skybell.js). No network.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers, MESSAGES } from '../src/integration.js';
import { FEATURES } from '../src/devices/doorbell.js';
import { SCENE_TRIGGERS } from '../src/skybell/hub.js';
import { DOORBELL_ID, EMAIL, PASSWORD, createFakeSkyBell, jpeg } from './fake-skybell.js';

async function setup({ config = { email: EMAIL, password: PASSWORD } } = {}) {
  const gladys = createFakeGladys({ config });
  const skybell = createFakeSkyBell();
  const integration = registerHandlers(gladys, { fetch: skybell.fetch, identityPath: null });
  await gladys.connect();
  const ids = gladys.externalIds('doorbell', DOORBELL_ID);
  const hub = () => integration.context.hub;
  return { gladys, skybell, integration, ids, hub };
}

test('publishes the doorbells of the account on connection', async (t) => {
  const { gladys, integration, ids } = await setup();
  t.after(integration.stop);
  assert.equal(gladys.fake.discoveredDevices.length, 1);
  const [device] = gladys.fake.discoveredDevices;
  assert.equal(device.external_id, ids.device);
  assert.equal(device.name, 'Front door');
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  assert.equal(gladys.fake.transports.at(-1).transport, 'cloud');
});

test('publishes the settings states and the first snapshot, without replaying past rings', async (t) => {
  const { gladys, integration, ids } = await setup();
  t.after(integration.stop);
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.RING)), 0);
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.MOTION)), 0);
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.LED)), 1);
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.LED_BRIGHTNESS)), 50);
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.LED_COLOR)), 0x0080ff);
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.CHIME_LEVEL)), 'medium');
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.DO_NOT_DISTURB)), 0);
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.MOTION_DETECTION)), 1);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'the old ring is not a new one');
  // The old button snapshot is newer than nothing but older than the avatar.
  assert.equal(gladys.fake.cameraImages.length, 1);
  assert.equal(
    gladys.fake.cameraImages[0].image,
    `image/jpg;base64,${jpeg('avatar-1').toString('base64')}`,
  );
});

test('a new ring fires doorbell_pressed once, sets ring to 1 then back to 0', async (t) => {
  const { gladys, skybell, integration, ids, hub } = await setup();
  t.after(integration.stop);
  skybell.cloud.addActivity(
    'device:sensor:button',
    'act-ring-1',
    '2026-12-08T09:00:00.000Z',
    'https://media.example/ring-1.jpg',
  );
  await hub().refresh();
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.RING)), 1);
  assert.deepEqual(gladys.fake.sceneEvents, [
    {
      key: SCENE_TRIGGERS.DOORBELL_PRESSED,
      data: {
        device: ids.device,
        device_name: 'Front door',
        created_at: '2026-12-08T09:00:00.000Z',
      },
    },
  ]);
  const image = gladys.fake.cameraImages.at(-1).image.replace('image/jpg;base64,', '');
  assert.ok(Buffer.from(image, 'base64').toString().endsWith('ring-1'), 'the ring snapshot');
  assert.ok(gladys.fake.widgetRefreshes.includes('doorbell'), 'the widget is nudged');

  await hub().refresh();
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.RING)), 0);
  assert.equal(gladys.fake.sceneEvents.length, 1, 'one event per ring');
});

test('a new motion fires motion_detected', async (t) => {
  const { gladys, skybell, integration, ids, hub } = await setup();
  t.after(integration.stop);
  skybell.cloud.addActivity(
    'device:sensor:motion',
    'act-motion-1',
    '2026-12-08T09:05:00.000Z',
    'https://media.example/motion-1.jpg',
  );
  await hub().refresh();
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.MOTION)), 1);
  assert.equal(gladys.fake.sceneEvents.at(-1).key, SCENE_TRIGGERS.MOTION_DETECTED);
  assert.equal(gladys.fake.sceneEvents.at(-1).data.device, ids.device);
});

test('a doorbell going offline fires doorbell_connection_changed and flips the badge', async (t) => {
  const { gladys, skybell, integration, ids, hub } = await setup();
  t.after(integration.stop);
  skybell.cloud.devices[0].status = 'down';
  await hub().refresh();
  assert.deepEqual(gladys.fake.sceneEvents.at(-1), {
    key: SCENE_TRIGGERS.CONNECTION_CHANGED,
    data: { device: ids.device, device_name: 'Front door', status: 'offline' },
  });
  assert.equal(gladys.fake.transports.at(-1).transport, 'unreachable');

  skybell.cloud.devices[0].status = 'up';
  await hub().refresh();
  assert.equal(gladys.fake.sceneEvents.at(-1).data.status, 'online');
  assert.equal(gladys.fake.transports.at(-1).transport, 'cloud');
});

test('commands on the features change the SkyBell settings', async (t) => {
  const { gladys, skybell, integration, ids } = await setup();
  t.after(integration.stop);
  const device = gladys.fake.discoveredDevices[0];
  const feature = (key) => device.features.find((f) => f.external_id === ids.feature(key));

  assert.deepEqual(await gladys.fake.setValue(device, feature(FEATURES.DO_NOT_DISTURB), 1), {
    success: true,
  });
  assert.deepEqual(skybell.cloud.patches.at(-1).patch, { do_not_disturb: 'True' });
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.DO_NOT_DISTURB)), 1);

  await gladys.fake.setValue(device, feature(FEATURES.LED_COLOR), 0xff0000);
  assert.deepEqual(skybell.cloud.patches.at(-1).patch, { green_r: 255, green_g: 0, green_b: 0 });
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.LED_COLOR)), 0xff0000);

  await gladys.fake.setValue(device, feature(FEATURES.LED), 0);
  assert.deepEqual(skybell.cloud.patches.at(-1).patch, { led_intensity: 0 });
  await gladys.fake.setValue(device, feature(FEATURES.LED), 1);
  assert.deepEqual(skybell.cloud.patches.at(-1).patch, { led_intensity: 100 });

  await gladys.fake.setValue(device, feature(FEATURES.CHIME_LEVEL), 'off');
  assert.deepEqual(skybell.cloud.patches.at(-1).patch, { chime_level: 0 });
  assert.equal(gladys.fake.lastState(ids.feature(FEATURES.CHIME_LEVEL)), 'off');

  await gladys.fake.setValue(device, feature(FEATURES.MOTION_DETECTION), 0);
  assert.deepEqual(skybell.cloud.patches.at(-1).patch, { motion_policy: 'disabled' });

  const refused = await gladys.fake.setValue(device, feature(FEATURES.RING), 1);
  assert.equal(refused.success, false, 'the ring is read-only');
});

test('onGetImage resolves the kept snapshot', async (t) => {
  const { gladys, integration } = await setup();
  t.after(integration.stop);
  const ack = await gladys.fake.getImage(gladys.fake.discoveredDevices[0]);
  assert.equal(ack.success, true);
  assert.match(ack.data.image, /^image\/jpg;base64,/);
});

test('the access token is renewed when it expires', async (t) => {
  const { skybell, integration, hub } = await setup();
  t.after(integration.stop);
  skybell.cloud.tokens.clear();
  await hub().refresh();
  assert.equal(skybell.cloud.loginCount, 2);
});

test('every cloud request carries the app identity, never the password in a header', async (t) => {
  const { skybell, integration } = await setup();
  t.after(integration.stop);
  const cloudRequests = skybell.cloud.requests.filter((r) => r.url.includes('myskybell'));
  for (const request of cloudRequests) {
    assert.ok(request.headers['x-skybell-app-id']);
    assert.ok(request.headers['x-skybell-client-id']);
    assert.ok(!JSON.stringify(request.headers).includes(PASSWORD));
  }
});

test('without credentials the integration asks for them', async (t) => {
  const { gladys, integration } = await setup({ config: {} });
  t.after(integration.stop);
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.missingCredentials,
  });
  assert.equal(gladys.fake.discoveredDevices.length, 0);
});

test('a refused password is reported and never retried in a loop', async (t) => {
  const { gladys, integration } = await setup({
    config: { email: EMAIL, password: 'wrong' },
  });
  t.after(integration.stop);
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.authFailed,
  });
  const ack = await gladys.fake.action('test_connection', {});
  assert.deepEqual(ack.data.message, MESSAGES.authFailed);
});

test('an unreachable cloud is reported, and the next refresh reconnects', async (t) => {
  const { gladys, skybell, integration, hub } = await setup();
  t.after(integration.stop);
  skybell.cloud.unreachable = true;
  await assert.rejects(integration.context.refresh());
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.unreachable,
  });
  skybell.cloud.unreachable = false;
  await integration.context.refresh();
  assert.ok(hub());
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
});

test('test_connection reports the doorbells found', async (t) => {
  const { gladys, integration } = await setup();
  t.after(integration.stop);
  const ack = await gladys.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.match(ack.data.message.en, /1 doorbell/);
  assert.match(ack.data.message.fr, /1 sonnette/);
  assert.ok(ack.data.message.de && ack.data.message.es);
});

test('a configuration update reconnects with the new account', async (t) => {
  const { gladys, skybell, integration } = await setup({ config: {} });
  t.after(integration.stop);
  await gladys.fake.configUpdated({ email: EMAIL, password: PASSWORD, refresh_interval: 60 });
  assert.equal(skybell.cloud.loginCount, 1);
  assert.equal(gladys.fake.discoveredDevices.length, 1);
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
});

test('a scan re-publishes the doorbells', async (t) => {
  const { gladys, integration } = await setup();
  t.after(integration.stop);
  await gladys.fake.scanRequest();
  assert.equal(gladys.fake.discoveredDevices.length, 1);
});

test('a doorbell shared read-only exposes no settings feature', async (t) => {
  const gladys = createFakeGladys({ config: { email: EMAIL, password: PASSWORD } });
  const skybell = createFakeSkyBell();
  skybell.cloud.devices[0].acl = 'device:read';
  const integration = registerHandlers(gladys, { fetch: skybell.fetch, identityPath: null });
  t.after(integration.stop);
  await gladys.connect();
  const keys = gladys.fake.discoveredDevices[0].features.map((f) =>
    f.external_id.split(':').at(-1),
  );
  assert.deepEqual(keys, [FEATURES.RING, FEATURES.MOTION, FEATURES.CAMERA]);
  assert.ok(!skybell.cloud.requests.some((r) => r.url.includes('/settings/')));
});

test('creating the doorbell in Gladys publishes its states again', async (t) => {
  const { gladys, integration, ids } = await setup();
  t.after(integration.stop);
  const images = gladys.fake.cameraImages.length;
  const states = gladys.fake.states.length;
  await gladys.fake.deviceCreated(gladys.fake.discoveredDevices[0]);
  assert.equal(gladys.fake.cameraImages.length, images + 1, 'the snapshot again');
  const republished = gladys.fake.states.slice(states).map((s) => s.device_feature_external_id);
  assert.ok(republished.includes(ids.feature(FEATURES.RING)));
  assert.ok(republished.includes(ids.feature(FEATURES.DO_NOT_DISTURB)));
});
