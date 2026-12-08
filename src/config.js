// -----------------------------------------------------------------------------
// Integration configuration.
//
// The configuration is filled in by the user in Gladys, from the `config_schema`
// declared in `gladys-assistant-integration.json`. The SDK fetches it
// (`gladys.getConfig()`) and notifies every change (`gladys.onConfigUpdated()`).
// This module only provides defaults and normalizes the received object, so the
// rest of the code never has to deal with `undefined` or with strings.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest (checked by test/manifest.test.js).
export const DEFAULT_CONFIG = {
  email: '',
  password: '',
  // Seconds between two reads of the SkyBell cloud. Home Assistant reads it
  // every 30 s: a ring is seen at most that long after the press.
  refresh_interval: 30,
};

// Bounds of `refresh_interval`, as declared in the manifest. Below 15 s the
// cloud is hammered for nothing (each refresh is several requests per doorbell).
export const REFRESH_INTERVAL_MIN = 15;
export const REFRESH_INTERVAL_MAX = 300;

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const interval = Number(raw.refresh_interval ?? DEFAULT_CONFIG.refresh_interval);
  return {
    email: String(raw.email ?? '').trim(),
    password: String(raw.password ?? ''),
    refresh_interval: Number.isFinite(interval)
      ? Math.min(REFRESH_INTERVAL_MAX, Math.max(REFRESH_INTERVAL_MIN, Math.round(interval)))
      : DEFAULT_CONFIG.refresh_interval,
  };
}

/** True when the user filled in the SkyBell account. */
export function hasCredentials(config) {
  return config.email !== '' && config.password !== '';
}
