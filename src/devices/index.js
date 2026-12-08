// -----------------------------------------------------------------------------
// Device registry.
//
// The SkyBell account only holds doorbells: one device type, in doorbell.js.
// This module routes a Gladys device or feature back to its SkyBell doorbell.
// -----------------------------------------------------------------------------

import { FEATURES, skybellIdOf } from './doorbell.js';

export { buildDevice, settingsStates, DEVICE_TYPE, FEATURES } from './doorbell.js';

const FEATURE_KEYS = new Set(Object.values(FEATURES));

/**
 * SkyBell doorbell id behind a Gladys device (or its external id).
 * @throws when the device is not a SkyBell doorbell of this integration
 */
export function requireSkybellId(gladys, deviceOrExternalId) {
  const externalId =
    typeof deviceOrExternalId === 'string' ? deviceOrExternalId : deviceOrExternalId?.external_id;
  const id = skybellIdOf(gladys, externalId);
  if (!id) {
    throw new Error(`Not a SkyBell doorbell: ${externalId}`);
  }
  return id;
}

/**
 * Feature key (one of FEATURES) of a Gladys feature of a doorbell.
 * @throws when the feature is not one of a doorbell
 */
export function featureKeyOf(device, feature) {
  const prefix = `${device.external_id}:`;
  const key = feature?.external_id?.startsWith(prefix)
    ? feature.external_id.slice(prefix.length)
    : null;
  if (!FEATURE_KEYS.has(key)) {
    throw new Error(`Unknown SkyBell feature: ${feature?.external_id}`);
  }
  return key;
}
