// -----------------------------------------------------------------------------
// SkyBell cloud client.
//
// SkyBell doorbells have no local API: everything goes through the SkyBell
// cloud, like the Home Assistant integration (library `aioskybell`), whose
// requests this client mirrors:
//
//   POST  login/                       → { access_token }
//   GET   devices/                     → [{ id, name, type, status, acl, ... }]
//   GET   devices/<id>/info/           → { mac, serialNo, firmwareVersion, essid, status: { wifiLink } ... }
//   GET   devices/<id>/settings/       → { do_not_disturb, chime_level, motion_policy, green_r ... }
//   PATCH devices/<id>/settings/
//   GET   devices/<id>/avatar/         → { createdAt, url }
//   GET   devices/<id>/activities/     → [{ id, event, createdAt, media, mediaSmall }]
//
// Every request carries an app id and a client id the app generates once:
// they are kept in /data (the only writable volume) so a restart is not seen
// as a new phone by the account. The password and the access token are never
// logged, nor written to disk.
// -----------------------------------------------------------------------------

import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'skybell-client' });

export const BASE_URL = 'https://cloud.myskybell.com/api/v3/';

// Requests that hang are abandoned: a refresh must never block the next one.
const REQUEST_TIMEOUT_MS = 30_000;

/** The SkyBell account refused the email or the password. */
export class SkyBellAuthError extends Error {
  constructor(message = 'SkyBell refused the email or the password') {
    super(message);
    this.name = 'SkyBellAuthError';
  }
}

/** Any other failure talking to the SkyBell cloud. */
export class SkyBellError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'SkyBellError';
    this.status = status;
  }
}

function generateToken() {
  // 32 alphanumeric characters, like the official app.
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from(randomBytes(32), (byte) => alphabet[byte % alphabet.length]).join('');
}

/**
 * Load (or create) the app identity: `{ appId, clientId, token }`.
 * @param {string | null} path JSON file under /data, null to keep it in memory
 */
export async function loadIdentity(path) {
  if (path) {
    try {
      const saved = JSON.parse(await readFile(path, 'utf8'));
      if (saved.appId && saved.clientId && saved.token) {
        return { appId: saved.appId, clientId: saved.clientId, token: saved.token };
      }
    } catch {
      // No file yet (first start) or unreadable: a new identity is created.
    }
  }
  const identity = { appId: randomUUID(), clientId: randomUUID(), token: generateToken() };
  if (path) {
    try {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, JSON.stringify(identity), 'utf8');
    } catch (err) {
      logger.warn(`Cannot save the SkyBell app identity (${err.message}): kept in memory`);
    }
  }
  return identity;
}

export class SkyBellClient {
  /**
   * @param {object} options
   * @param {string} options.email
   * @param {string} options.password
   * @param {{ appId: string, clientId: string, token: string }} options.identity
   * @param {typeof fetch} [options.fetch] injected by the tests
   */
  constructor({ email, password, identity, fetch: fetchImpl = globalThis.fetch }) {
    this.email = email;
    this.password = password;
    this.identity = identity;
    this.fetch = fetchImpl;
    this.accessToken = null;
  }

  async login() {
    this.accessToken = null;
    const response = await this.#send('login/', {
      method: 'POST',
      body: {
        username: this.email,
        password: this.password,
        appId: this.identity.appId,
        token: this.identity.token,
      },
      authenticated: false,
    });
    if (!response?.access_token) {
      throw new SkyBellAuthError();
    }
    this.accessToken = response.access_token;
    logger.info('Logged in to the SkyBell cloud');
  }

  /**
   * Authenticated request; logs in first when needed, and once more when the
   * access token expired (401).
   */
  async request(path, { method = 'GET', body } = {}) {
    if (!this.accessToken) {
      await this.login();
    }
    try {
      return await this.#send(path, { method, body, authenticated: true });
    } catch (err) {
      if (!(err instanceof SkyBellAuthError)) {
        throw err;
      }
      await this.login();
      return this.#send(path, { method, body, authenticated: true });
    }
  }

  async #send(path, { method, body, authenticated }) {
    const headers = {
      'content-type': 'application/json',
      accept: '*/*',
      'x-skybell-app-id': this.identity.appId,
      'x-skybell-client-id': this.identity.clientId,
    };
    if (authenticated) {
      headers.authorization = `Bearer ${this.accessToken}`;
    }
    let response;
    try {
      response = await this.fetch(new URL(path, BASE_URL), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new SkyBellError(`SkyBell cloud unreachable: ${err.message}`);
    }
    if (response.status === 401 || (path === 'login/' && response.status === 400)) {
      throw new SkyBellAuthError();
    }
    // The cloud answers 403/404 for a device removed from the account or a
    // media no longer stored: "nothing", not a failure of the whole refresh.
    if (response.status === 403 || response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new SkyBellError(`SkyBell cloud answered HTTP ${response.status}`, response.status);
    }
    const text = await response.text();
    if (text === '') {
      return null;
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new SkyBellError('SkyBell cloud answered an invalid JSON');
    }
  }

  async getDevices() {
    return (await this.request('devices/')) ?? [];
  }

  async getInfo(deviceId) {
    return this.request(`devices/${encodeURIComponent(deviceId)}/info/`);
  }

  async getSettings(deviceId) {
    return this.request(`devices/${encodeURIComponent(deviceId)}/settings/`);
  }

  async getAvatar(deviceId) {
    return this.request(`devices/${encodeURIComponent(deviceId)}/avatar/`);
  }

  async getActivities(deviceId) {
    return (await this.request(`devices/${encodeURIComponent(deviceId)}/activities/`)) ?? [];
  }

  async patchSettings(deviceId, settings) {
    return this.request(`devices/${encodeURIComponent(deviceId)}/settings/`, {
      method: 'PATCH',
      body: settings,
    });
  }

  /**
   * Download a snapshot (avatar or event media). The URL is a pre-signed
   * storage URL handed out by the cloud: no SkyBell header goes with it.
   * @returns {Promise<Buffer | null>}
   */
  async downloadImage(url) {
    let response;
    try {
      response = await this.fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (err) {
      throw new SkyBellError(`Snapshot download failed: ${err.message}`);
    }
    if (!response.ok) {
      return null;
    }
    return Buffer.from(await response.arrayBuffer());
  }
}
