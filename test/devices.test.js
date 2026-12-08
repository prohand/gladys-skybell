import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  CHIME_LEVELS,
  FEATURES,
  buildDevice,
  chimeLevel,
  ledColor,
  mergeSettings,
  settingsForCommand,
  settingsStates,
  skybellIdOf,
} from '../src/devices/doorbell.js';
import { featureKeyOf, requireSkybellId } from '../src/devices/index.js';

const gladys = createFakeGladys();

const snapshot = {
  id: 'abc123',
  name: 'Front door',
  status: 'up',
  acl: 'owner',
  settings: {
    do_not_disturb: 'true',
    do_not_ring: 'false',
    chime_level: '3',
    motion_policy: 'disabled',
    led_intensity: '0',
    green_r: '255',
    green_g: '0',
    green_b: '16',
  },
};

test('Gladys accepts the discovery payload', async () => {
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices([buildDevice(fresh, snapshot)]);
  assert.equal(fresh.fake.discoveredDevices.length, 1);
});

test('every feature carries the columns Gladys needs to create it', () => {
  const device = buildDevice(gladys, snapshot);
  for (const feature of device.features) {
    const where = `${device.name} / ${feature.name}`;
    assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
    assert.ok(Number.isFinite(feature.min), `${where}: min`);
    assert.ok(Number.isFinite(feature.max), `${where}: max`);
    assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
    assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
    assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
  }
});

test('the external ids are built from the SkyBell id, never from the name', () => {
  const device = buildDevice(gladys, snapshot);
  assert.equal(device.external_id, gladys.externalIds('doorbell', 'abc123').device);
  const renamed = buildDevice(gladys, { ...snapshot, name: 'Back door' });
  assert.equal(renamed.external_id, device.external_id);
  assert.deepEqual(
    device.features.map((f) => f.external_id),
    renamed.features.map((f) => f.external_id),
  );
});

test('the doorbell is not polled by Gladys: the hub refreshes it', () => {
  const device = buildDevice(gladys, snapshot);
  assert.equal(device.poll_frequency, undefined);
});

test('the chime feature lists the four levels', () => {
  const device = buildDevice(gladys, snapshot);
  const chime = device.features.find((f) => f.external_id.endsWith(`:${FEATURES.CHIME_LEVEL}`));
  assert.deepEqual(
    chime.supported_options.map((o) => o.value),
    CHIME_LEVELS,
  );
});

test('the settings become feature states', () => {
  const ids = gladys.externalIds('doorbell', 'abc123');
  const states = Object.fromEntries(
    settingsStates(gladys, snapshot).map((s) => [s.device_feature_external_id, s.state ?? s.text]),
  );
  assert.deepEqual(states, {
    [ids.feature(FEATURES.LED)]: 0,
    [ids.feature(FEATURES.LED_BRIGHTNESS)]: 0,
    [ids.feature(FEATURES.LED_COLOR)]: 0xff0010,
    [ids.feature(FEATURES.CHIME_LEVEL)]: 'high',
    [ids.feature(FEATURES.DO_NOT_DISTURB)]: 1,
    [ids.feature(FEATURES.DO_NOT_RING)]: 0,
    [ids.feature(FEATURES.MOTION_DETECTION)]: 0,
  });
});

test('odd settings values stay in range', () => {
  assert.equal(chimeLevel({ chime_level: '9' }), 'high');
  assert.equal(chimeLevel({}), 'off');
  assert.equal(ledColor({ green_r: '300', green_g: 'x', green_b: '-4' }), 0xff0000);
});

test('the commands become SkyBell settings', () => {
  assert.deepEqual(settingsForCommand(FEATURES.LED, 1, { led_intensity: '0' }), {
    led_intensity: 100,
  });
  assert.deepEqual(settingsForCommand(FEATURES.LED, 1, { led_intensity: '40' }), {
    led_intensity: 40,
  });
  assert.deepEqual(settingsForCommand(FEATURES.LED_BRIGHTNESS, 70), { led_intensity: 70 });
  assert.deepEqual(settingsForCommand(FEATURES.LED_COLOR, 0x102030), {
    green_r: 0x10,
    green_g: 0x20,
    green_b: 0x30,
  });
  assert.deepEqual(settingsForCommand(FEATURES.CHIME_LEVEL, 'low'), { chime_level: 1 });
  assert.deepEqual(settingsForCommand(FEATURES.DO_NOT_DISTURB, 0), { do_not_disturb: 'False' });
  assert.deepEqual(settingsForCommand(FEATURES.DO_NOT_RING, 1), { do_not_ring: 'True' });
  assert.deepEqual(settingsForCommand(FEATURES.MOTION_DETECTION, 1), { motion_policy: 'call' });
  assert.throws(() => settingsForCommand(FEATURES.LED_BRIGHTNESS, 150));
  assert.throws(() => settingsForCommand(FEATURES.CHIME_LEVEL, 'loud'));
  assert.throws(() => settingsForCommand(FEATURES.RING, 1));
});

test('a settings patch is merged the way the cloud stores it', () => {
  assert.deepEqual(mergeSettings({ chime_level: '1' }, { chime_level: 3, do_not_ring: 'True' }), {
    chime_level: '3',
    do_not_ring: 'true',
  });
});

test('a Gladys device or feature routes back to its doorbell', () => {
  const device = buildDevice(gladys, snapshot);
  assert.equal(skybellIdOf(gladys, device.external_id), 'abc123');
  assert.equal(skybellIdOf(gladys, device.features[0].external_id), 'abc123');
  assert.equal(skybellIdOf(gladys, 'ext:other:thing'), null);
  assert.equal(requireSkybellId(gladys, device), 'abc123');
  assert.throws(() => requireSkybellId(gladys, 'nope'));
  assert.equal(featureKeyOf(device, device.features[0]), FEATURES.RING);
  assert.throws(() => featureKeyOf(device, { external_id: `${device.external_id}:unknown` }));
});
