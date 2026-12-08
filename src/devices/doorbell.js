// -----------------------------------------------------------------------------
// Device type: SKYBELL DOORBELL
//
// One Gladys device per doorbell of the SkyBell account, the same entities as
// Home Assistant:
//   - ring             the button was pressed (1 until the next refresh)
//   - motion           motion was detected (1 until the next refresh)
//   - camera           snapshot of the last event (or the avatar picture)
//   - led, led-brightness, led-color   the ring light around the button
//   - chime-level      outdoor chime volume: off, low, medium, high
//   - do-not-disturb   indoor chime off
//   - do-not-ring      outdoor chime off
//   - motion-detection motion sensing on or off
//
// The settings features are only published when the account may change
// them: a doorbell shared in read-only mode (`acl: device:read`) has none.
//
// This module is pure: it maps a doorbell "snapshot" read from the cloud
// (see src/skybell/hub.js) to Gladys payloads, and Gladys commands to SkyBell
// settings. It never talks to the network.
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';

// Device type of the external ids: `ext:<selector>:doorbell:<skybell id>`.
// External ids are forever: never rename the type nor the feature keys.
export const DEVICE_TYPE = 'doorbell';

export const FEATURES = {
  RING: 'ring',
  MOTION: 'motion',
  CAMERA: 'camera',
  LED: 'led',
  LED_BRIGHTNESS: 'led-brightness',
  LED_COLOR: 'led-color',
  CHIME_LEVEL: 'chime-level',
  DO_NOT_DISTURB: 'do-not-disturb',
  DO_NOT_RING: 'do-not-ring',
  MOTION_DETECTION: 'motion-detection',
};

// Activity event types of the SkyBell cloud.
export const EVENTS = {
  BUTTON: 'device:sensor:button',
  MOTION: 'device:sensor:motion',
  ON_DEMAND: 'application:on-demand',
};

// Outdoor chime levels: SkyBell value (0-3) ↔ option value of the feature
// and of the `set_chime_level` scene action. Option values are forever.
export const CHIME_LEVELS = ['off', 'low', 'medium', 'high'];

const CHIME_LABELS = ['Off', 'Low', 'Medium', 'High'];

const CATEGORIES = DEVICE_FEATURE_CATEGORIES;
const TYPES = DEVICE_FEATURE_TYPES;

const ACL_READ = 'device:read';

const MOTION_POLICY_ON = 'call';
const MOTION_POLICY_OFF = 'disabled';

// The LED brightness turned on when the light was off (0) and the user only
// asked "on".
const DEFAULT_LED_INTENSITY = 100;

/** The doorbell may be configured by this account. */
export function canConfigure(snapshot) {
  return snapshot.acl !== ACL_READ;
}

/** External ids of one doorbell. */
export function doorbellIds(gladys, skybellId) {
  return gladys.externalIds(DEVICE_TYPE, skybellId);
}

/** SkyBell device id behind a Gladys device external id, null if not ours. */
export function skybellIdOf(gladys, externalId) {
  const prefix = gladys.externalIds(DEVICE_TYPE, '').device;
  if (typeof externalId !== 'string' || !externalId.startsWith(prefix)) {
    return null;
  }
  const rest = externalId.slice(prefix.length);
  // A feature external id is `<device>:<feature>`; SkyBell ids have no colon.
  const id = rest.split(':')[0];
  return id === '' ? null : id;
}

// ---------------------------------------------------------------------------
// SkyBell settings → values
// ---------------------------------------------------------------------------

const toInt = (value, fallback = 0) => {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) ? number : fallback;
};

// The cloud stores booleans as strings ("true" / "false").
const isTrue = (value) => String(value).toLowerCase() === 'true';

export function chimeLevel(settings) {
  const level = toInt(settings?.chime_level, 0);
  return CHIME_LEVELS[Math.min(Math.max(level, 0), CHIME_LEVELS.length - 1)];
}

export function ledColor(settings) {
  const channel = (key) => Math.min(255, Math.max(0, toInt(settings?.[key], 0)));
  return (channel('green_r') << 16) + (channel('green_g') << 8) + channel('green_b');
}

export function ledIntensity(settings) {
  return Math.min(100, Math.max(0, toInt(settings?.led_intensity, 0)));
}

export function isDoNotDisturb(settings) {
  return isTrue(settings?.do_not_disturb);
}

export function isDoNotRing(settings) {
  return isTrue(settings?.do_not_ring);
}

export function isMotionDetectionOn(settings) {
  return settings?.motion_policy === MOTION_POLICY_ON;
}

// ---------------------------------------------------------------------------
// Gladys payloads
// ---------------------------------------------------------------------------

function feature(ids, key, name, category, type, extra) {
  return {
    name,
    external_id: ids.feature(key),
    category,
    type,
    min: 0,
    max: 1,
    read_only: true,
    has_feedback: false,
    keep_history: true,
    ...extra,
  };
}

/**
 * Discovery payload of one doorbell.
 * @param {object} gladys SDK client
 * @param {object} snapshot doorbell read from the cloud
 */
export function buildDevice(gladys, snapshot) {
  const ids = doorbellIds(gladys, snapshot.id);
  const features = [
    feature(ids, FEATURES.RING, 'Ring', CATEGORIES.DOORBELL, TYPES.DOORBELL.RING),
    feature(ids, FEATURES.MOTION, 'Motion', CATEGORIES.MOTION_SENSOR, TYPES.SENSOR.BINARY),
    feature(ids, FEATURES.CAMERA, 'Last snapshot', CATEGORIES.CAMERA, TYPES.CAMERA.IMAGE, {
      // No range for an image, but Gladys still requires min and max.
      max: 0,
      // Images go through their own channel, never the states history.
      keep_history: false,
    }),
  ];
  if (canConfigure(snapshot)) {
    // The settings are read back after every change: has_feedback.
    const writable = { read_only: false, has_feedback: true };
    features.push(
      feature(ids, FEATURES.LED, 'Ring light', CATEGORIES.LIGHT, TYPES.LIGHT.BINARY, writable),
      feature(
        ids,
        FEATURES.LED_BRIGHTNESS,
        'Ring light brightness',
        CATEGORIES.LIGHT,
        TYPES.LIGHT.BRIGHTNESS,
        { ...writable, max: 100 },
      ),
      feature(ids, FEATURES.LED_COLOR, 'Ring light color', CATEGORIES.LIGHT, TYPES.LIGHT.COLOR, {
        ...writable,
        max: 0xffffff,
      }),
      feature(ids, FEATURES.CHIME_LEVEL, 'Outdoor chime', CATEGORIES.TEXT, TYPES.TEXT.SELECT, {
        ...writable,
        // A text feature has no range.
        max: 0,
        supported_options: CHIME_LEVELS.map((value, index) => ({
          value,
          label: CHIME_LABELS[index],
          sort_order: index,
        })),
      }),
      feature(
        ids,
        FEATURES.DO_NOT_DISTURB,
        'Do not disturb',
        CATEGORIES.SWITCH,
        TYPES.SWITCH.BINARY,
        writable,
      ),
      feature(
        ids,
        FEATURES.DO_NOT_RING,
        'Outdoor chime muted',
        CATEGORIES.SWITCH,
        TYPES.SWITCH.BINARY,
        writable,
      ),
      feature(
        ids,
        FEATURES.MOTION_DETECTION,
        'Motion detection',
        CATEGORIES.SWITCH,
        TYPES.SWITCH.BINARY,
        writable,
      ),
    );
  }
  return {
    name: snapshot.name || `SkyBell ${snapshot.id}`,
    external_id: ids.device,
    params: [{ name: 'skybell_id', value: snapshot.id }],
    features,
  };
}

/**
 * States of the settings features, in the `publishStates` format. The ring
 * and motion states are event-driven: see the hub.
 */
export function settingsStates(gladys, snapshot) {
  if (!canConfigure(snapshot) || !snapshot.settings) {
    return [];
  }
  const ids = doorbellIds(gladys, snapshot.id);
  const { settings } = snapshot;
  const state = (key, value) => ({ device_feature_external_id: ids.feature(key), state: value });
  return [
    state(FEATURES.LED, ledIntensity(settings) > 0 ? 1 : 0),
    state(FEATURES.LED_BRIGHTNESS, ledIntensity(settings)),
    state(FEATURES.LED_COLOR, ledColor(settings)),
    { device_feature_external_id: ids.feature(FEATURES.CHIME_LEVEL), text: chimeLevel(settings) },
    state(FEATURES.DO_NOT_DISTURB, isDoNotDisturb(settings) ? 1 : 0),
    state(FEATURES.DO_NOT_RING, isDoNotRing(settings) ? 1 : 0),
    state(FEATURES.MOTION_DETECTION, isMotionDetectionOn(settings) ? 1 : 0),
  ];
}

// ---------------------------------------------------------------------------
// Gladys commands → SkyBell settings
// ---------------------------------------------------------------------------

/** SkyBell settings for an outdoor chime level ('off' … 'high'). */
export function chimeLevelSettings(level) {
  const index = CHIME_LEVELS.indexOf(String(level));
  if (index === -1) {
    throw new Error(`Unknown chime level "${level}" (${CHIME_LEVELS.join(', ')})`);
  }
  return { chime_level: index };
}

/** SkyBell settings for the "do not disturb" switch. */
export function doNotDisturbSettings(enabled) {
  // The settings endpoint takes the Python-style booleans ("True" / "False").
  return { do_not_disturb: enabled ? 'True' : 'False' };
}

/**
 * SkyBell settings for a Gladys command.
 * @param {string} featureKey one of FEATURES
 * @param {number|string} value the command value
 * @param {object} settings current settings (to turn the LED back on)
 */
export function settingsForCommand(featureKey, value, settings = {}) {
  const on = Number(value) === 1;
  switch (featureKey) {
    case FEATURES.LED: {
      if (!on) {
        return { led_intensity: 0 };
      }
      const current = ledIntensity(settings);
      return { led_intensity: current > 0 ? current : DEFAULT_LED_INTENSITY };
    }
    case FEATURES.LED_BRIGHTNESS: {
      const intensity = Math.round(Number(value));
      if (!Number.isFinite(intensity) || intensity < 0 || intensity > 100) {
        throw new Error(`Invalid brightness ${value} (0 to 100)`);
      }
      return { led_intensity: intensity };
    }
    case FEATURES.LED_COLOR: {
      const color = Math.round(Number(value));
      if (!Number.isFinite(color) || color < 0 || color > 0xffffff) {
        throw new Error(`Invalid color ${value}`);
      }
      return { green_r: (color >> 16) & 0xff, green_g: (color >> 8) & 0xff, green_b: color & 0xff };
    }
    case FEATURES.CHIME_LEVEL:
      return chimeLevelSettings(value);
    case FEATURES.DO_NOT_DISTURB:
      return doNotDisturbSettings(on);
    case FEATURES.DO_NOT_RING:
      return { do_not_ring: on ? 'True' : 'False' };
    case FEATURES.MOTION_DETECTION:
      return { motion_policy: on ? MOTION_POLICY_ON : MOTION_POLICY_OFF };
    default:
      throw new Error(`The "${featureKey}" feature cannot be controlled`);
  }
}

/**
 * Merge a settings PATCH into the cached settings, the way the cloud stores
 * them (strings), so the states published right after are the new ones.
 */
export function mergeSettings(settings, patch) {
  const merged = { ...settings };
  for (const [key, value] of Object.entries(patch)) {
    merged[key] = typeof value === 'string' ? value.toLowerCase() : String(value);
  }
  return merged;
}
