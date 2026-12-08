// -----------------------------------------------------------------------------
// SkyBell hub: the link between the SkyBell cloud and Gladys.
//
// SkyBell pushes nothing to third parties: like Home Assistant, the hub reads
// the cloud at a fixed interval (30 s by default) and turns what changed into
// Gladys states and scene events:
//   - a NEW button activity → `ring` = 1, `doorbell_pressed` scene event and
//     the event snapshot on the camera feature; back to 0 at the next refresh;
//   - a NEW motion activity → the same with `motion` and `motion_detected`;
//   - the doorbell went online or offline → transport badge and
//     `doorbell_connection_changed` scene event;
//   - the settings (light, chime, do not disturb…) → their feature states.
//
// The first refresh only records what already happened: past activities are
// never replayed as new rings.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { createLogger, DEVICE_TRANSPORTS } from '@gladysassistant/integration-sdk';
import {
  EVENTS,
  FEATURES,
  buildDevice,
  canConfigure,
  doorbellIds,
  mergeSettings,
  settingsForCommand,
  settingsStates,
} from '../devices/doorbell.js';

const logger = createLogger({ name: 'skybell-hub' });

// Scene trigger keys, as declared in the manifest `scene_triggers`. Keys are
// forever: scenes store them.
export const SCENE_TRIGGERS = {
  DOORBELL_PRESSED: 'doorbell_pressed',
  MOTION_DETECTED: 'motion_detected',
  CONNECTION_CHANGED: 'doorbell_connection_changed',
};

// Values of the `status` filter of `doorbell_connection_changed`.
export const CONNECTION_STATUS = { ONLINE: 'online', OFFLINE: 'offline' };

// Where a snapshot comes from: the `source` output of `update_camera_image`.
export const IMAGE_SOURCES = {
  BUTTON: 'button',
  MOTION: 'motion',
  ON_DEMAND: 'on_demand',
  AVATAR: 'avatar',
};

const SOURCE_BY_EVENT = {
  [EVENTS.BUTTON]: IMAGE_SOURCES.BUTTON,
  [EVENTS.MOTION]: IMAGE_SOURCES.MOTION,
  [EVENTS.ON_DEMAND]: IMAGE_SOURCES.ON_DEMAND,
};

// The image bounds of Gladys: 150 KB for a camera image (the whole
// `image/jpg;base64,...` string), 300 KB decoded for a widget image.
const CAMERA_IMAGE_PREFIX = 'image/jpg;base64,';
const MAX_CAMERA_IMAGE_LENGTH = 150 * 1024;
export const MAX_WIDGET_IMAGE_BYTES = 300 * 1024;

const STATUS_UP = 'up';

/** Newest activity of one event type, undefined when there is none. */
export function latestActivity(activities, eventType) {
  let latest;
  for (const activity of activities ?? []) {
    if (eventType && activity.event !== eventType) {
      continue;
    }
    if (!latest || String(activity.createdAt) > String(latest.createdAt)) {
      latest = activity;
    }
  }
  return latest;
}

function timeOf(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}

export class SkyBellHub {
  /**
   * @param {object} options
   * @param {object} options.gladys SDK client
   * @param {import('./client.js').SkyBellClient} options.client SkyBell cloud client
   * @param {() => void} [options.onChange] called when what the widget shows changed
   */
  constructor({ gladys, client, onChange = () => {} }) {
    this.gladys = gladys;
    this.client = client;
    this.onChange = onChange;
    // SkyBell id → last snapshot read from the cloud.
    this.snapshots = new Map();
    // SkyBell id → what the previous refreshes saw (activity ids, status…).
    this.memory = new Map();
    // SkyBell id → last snapshot image { buffer, key, source, created_at }.
    this.images = new Map();
    this.publishedDevicesSignature = null;
    this.lastRefreshAt = null;
    this.running = null;
  }

  /** Doorbells known after the last refresh, in the cloud order. */
  get doorbells() {
    return [...this.snapshots.values()];
  }

  /** Snapshot of the doorbell behind a Gladys device external id. */
  findByExternalId(externalId) {
    return this.doorbells.find(
      (snapshot) => doorbellIds(this.gladys, snapshot.id).device === externalId,
    );
  }

  /** Discovery payload of every doorbell of the account. */
  buildDiscoveredDevices() {
    return this.doorbells.map((snapshot) => buildDevice(this.gladys, snapshot));
  }

  // -------------------------------------------------------------------------
  // Refresh (the timer lives in src/integration.js)
  // -------------------------------------------------------------------------

  /**
   * Read the whole account once and publish what changed. Concurrent calls
   * (the timer, a scene action, the widget button) share the same run.
   * @returns {Promise<{ doorbells: number, online: number }>}
   */
  refresh() {
    if (!this.running) {
      this.running = this.#refresh().finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  async #refresh() {
    const devices = await this.client.getDevices();
    const snapshots = await Promise.all(devices.map((device) => this.#readDoorbell(device)));

    this.snapshots = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]));
    for (const id of this.memory.keys()) {
      if (!this.snapshots.has(id)) {
        this.memory.delete(id);
        this.images.delete(id);
      }
    }

    await this.#publishDevicesIfChanged();
    let changed = false;
    for (const snapshot of snapshots) {
      changed = (await this.#publishDoorbell(snapshot)) || changed;
    }
    this.lastRefreshAt = new Date();
    if (changed) {
      this.onChange();
    }
    return {
      doorbells: snapshots.length,
      online: snapshots.filter((snapshot) => snapshot.status === STATUS_UP).length,
    };
  }

  async #readDoorbell(device) {
    const id = String(device.id);
    const configurable = canConfigure(device);
    // The owner alone may read the network info; a read-only share has no
    // settings. A failing side read keeps the previous value.
    const previous = this.snapshots.get(id) ?? {};
    const [info, settings, avatar, activities] = await Promise.all([
      device.acl === 'owner' ? this.client.getInfo(id).catch(() => previous.info) : null,
      configurable ? this.client.getSettings(id).catch(() => previous.settings) : null,
      this.client.getAvatar(id).catch(() => previous.avatar),
      this.client.getActivities(id).catch(() => previous.activities ?? []),
    ]);
    return {
      id,
      name: device.name,
      type: device.type,
      status: device.status,
      acl: device.acl,
      info: info ?? null,
      settings: settings ?? null,
      avatar: avatar ?? null,
      activities: Array.isArray(activities) ? activities : [],
    };
  }

  async #publishDevicesIfChanged() {
    const devices = this.buildDiscoveredDevices();
    // Re-publish only when a doorbell appears, disappears, is renamed or
    // changes its access: the list replaces the previous one in Gladys.
    const signature = JSON.stringify(
      devices.map((device) => [device.external_id, device.name, device.features.length]),
    );
    if (signature !== this.publishedDevicesSignature) {
      await this.gladys.publishDiscoveredDevices(devices);
      this.publishedDevicesSignature = signature;
    }
  }

  /** Publish one doorbell; resolves true when something the widget shows changed. */
  async #publishDoorbell(snapshot) {
    const ids = doorbellIds(this.gladys, snapshot.id);
    const first = !this.memory.has(snapshot.id);
    const memory = this.memory.get(snapshot.id) ?? {
      button: null,
      motion: null,
      ringing: true, // publish the initial 0
      moving: true,
      status: null,
      avatarAt: null,
      settings: null,
    };
    this.memory.set(snapshot.id, memory);
    let changed = first;

    // Online / offline.
    const status =
      snapshot.status === STATUS_UP ? CONNECTION_STATUS.ONLINE : CONNECTION_STATUS.OFFLINE;
    if (memory.status !== status) {
      await this.gladys.publishTransports([
        {
          external_id: ids.device,
          transport:
            status === CONNECTION_STATUS.ONLINE
              ? DEVICE_TRANSPORTS.CLOUD
              : DEVICE_TRANSPORTS.UNREACHABLE,
        },
      ]);
      if (memory.status !== null) {
        logger.info(`${snapshot.name} is now ${status}`);
        await this.gladys.publishSceneEvent(SCENE_TRIGGERS.CONNECTION_CHANGED, {
          device: ids.device,
          device_name: snapshot.name,
          status,
        });
      }
      memory.status = status;
      changed = true;
    }

    // Settings features.
    const settingsSignature = JSON.stringify(snapshot.settings);
    if (settingsSignature !== memory.settings) {
      memory.settings = settingsSignature;
      changed = true;
    }
    const states = settingsStates(this.gladys, snapshot);
    if (states.length > 0) {
      await this.gladys.publishChangedStates(states);
    }

    // Ring and motion: one event per NEW activity.
    const button = latestActivity(snapshot.activities, EVENTS.BUTTON);
    const motion = latestActivity(snapshot.activities, EVENTS.MOTION);
    const rang = await this.#publishActivity(snapshot, memory, {
      activity: button,
      memoryKey: 'button',
      activeKey: 'ringing',
      feature: FEATURES.RING,
      trigger: SCENE_TRIGGERS.DOORBELL_PRESSED,
      first,
    });
    const moved = await this.#publishActivity(snapshot, memory, {
      activity: motion,
      memoryKey: 'motion',
      activeKey: 'moving',
      feature: FEATURES.MOTION,
      trigger: SCENE_TRIGGERS.MOTION_DETECTED,
      first,
    });
    changed = changed || rang || moved;

    // Camera: the snapshot of the newest event, else the avatar picture.
    if (
      rang ||
      moved ||
      first ||
      memory.imageStale ||
      snapshot.avatar?.createdAt !== memory.avatarAt
    ) {
      memory.imageStale = false;
      memory.avatarAt = snapshot.avatar?.createdAt ?? null;
      const newest = [rang && button, moved && motion].filter(Boolean);
      const updated = await this.#updateImage(snapshot, newest[newest.length - 1]).catch((err) => {
        logger.warn(`Snapshot of ${snapshot.name} not updated: ${err.message}`);
        return null;
      });
      changed = changed || Boolean(updated);
    }
    return changed;
  }

  async #publishActivity(
    snapshot,
    memory,
    { activity, memoryKey, activeKey, feature, trigger, first },
  ) {
    const ids = doorbellIds(this.gladys, snapshot.id);
    const activityId = activity?.id ?? null;
    const isNew = !first && activityId !== null && activityId !== memory[memoryKey];
    memory[memoryKey] = activityId ?? memory[memoryKey];
    if (isNew) {
      logger.info(`${snapshot.name}: ${trigger}`);
      await this.gladys.publishState(ids.feature(feature), 1);
      memory[activeKey] = true;
      await this.gladys.publishSceneEvent(trigger, {
        device: ids.device,
        device_name: snapshot.name,
        created_at: activity.createdAt ?? null,
      });
      return true;
    }
    if (memory[activeKey]) {
      await this.gladys.publishState(ids.feature(feature), 0);
      memory[activeKey] = false;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // Snapshots
  // -------------------------------------------------------------------------

  /**
   * Download the snapshot of `activity` (or the newest event or avatar when
   * omitted), keep it for the widget and publish it on the camera feature.
   * @returns {Promise<{ source: string, created_at: string | null } | null>}
   */
  async #updateImage(snapshot, activity) {
    const candidate = activity
      ? {
          url: activity.mediaSmall || activity.media,
          source: SOURCE_BY_EVENT[activity.event] ?? IMAGE_SOURCES.ON_DEMAND,
          created_at: activity.createdAt ?? null,
        }
      : this.#newestImage(snapshot);
    if (!candidate?.url) {
      return null;
    }
    const buffer = await this.client.downloadImage(candidate.url);
    if (!buffer || buffer.length === 0) {
      return null;
    }
    const key = `snap-${createHash('sha1').update(buffer).digest('hex').slice(0, 16)}`;
    this.images.set(snapshot.id, {
      buffer,
      key,
      source: candidate.source,
      created_at: candidate.created_at,
    });
    const image = `${CAMERA_IMAGE_PREFIX}${buffer.toString('base64')}`;
    if (image.length <= MAX_CAMERA_IMAGE_LENGTH) {
      await this.gladys.publishCameraImage(doorbellIds(this.gladys, snapshot.id).device, image);
    } else {
      logger.warn(`Snapshot of ${snapshot.name} too large for Gladys (${buffer.length} bytes)`);
    }
    return { source: candidate.source, created_at: candidate.created_at };
  }

  #newestImage(snapshot) {
    const event = latestActivity(
      (snapshot.activities ?? []).filter((activity) => activity.mediaSmall || activity.media),
    );
    const avatar = snapshot.avatar?.url ? snapshot.avatar : null;
    if (event && (!avatar || timeOf(event.createdAt) >= timeOf(avatar.createdAt))) {
      return {
        url: event.mediaSmall || event.media,
        source: SOURCE_BY_EVENT[event.event] ?? IMAGE_SOURCES.ON_DEMAND,
        created_at: event.createdAt ?? null,
      };
    }
    if (avatar) {
      return {
        url: avatar.url,
        source: IMAGE_SOURCES.AVATAR,
        created_at: avatar.createdAt ?? null,
      };
    }
    return null;
  }

  /**
   * Read the newest snapshot of a doorbell from the cloud and publish it.
   * @returns {Promise<{ source: string, created_at: string | null } | null>}
   */
  async updateCameraImage(skybellId) {
    const snapshot = this.snapshots.get(skybellId);
    if (!snapshot) {
      throw new Error('Unknown SkyBell doorbell');
    }
    const [avatar, activities] = await Promise.all([
      this.client.getAvatar(skybellId),
      this.client.getActivities(skybellId),
    ]);
    snapshot.avatar = avatar ?? snapshot.avatar;
    snapshot.activities = Array.isArray(activities) ? activities : snapshot.activities;
    const updated = await this.#updateImage(snapshot);
    if (updated) {
      this.onChange();
    }
    return updated;
  }

  /** The `image/jpg;base64,...` snapshot of a doorbell, fetched when none is kept. */
  async getCameraImage(skybellId) {
    if (!this.images.has(skybellId)) {
      await this.updateCameraImage(skybellId);
    }
    const image = this.images.get(skybellId);
    if (!image) {
      throw new Error('No snapshot available for this doorbell yet');
    }
    return `${CAMERA_IMAGE_PREFIX}${image.buffer.toString('base64')}`;
  }

  /** The kept snapshot behind a widget image key, undefined if unknown. */
  imageByKey(key) {
    return [...this.images.values()].find((image) => image.key === key);
  }

  /**
   * The user just created the doorbell in Gladys: the states published
   * before were dropped (the features did not exist yet). Publish the ring,
   * motion and snapshot again at the next refresh — the settings states are
   * forgotten by the SDK itself.
   */
  republish(skybellId) {
    const memory = this.memory.get(skybellId);
    if (memory) {
      memory.ringing = true;
      memory.moving = true;
      memory.imageStale = true;
    }
  }

  // -------------------------------------------------------------------------
  // Commands
  // -------------------------------------------------------------------------

  /**
   * Apply a settings patch to a doorbell, then publish the new states.
   * @param {string} skybellId
   * @param {Record<string, string | number>} patch
   */
  async applySettings(skybellId, patch) {
    const snapshot = this.snapshots.get(skybellId);
    if (!snapshot) {
      throw new Error('Unknown SkyBell doorbell');
    }
    if (!canConfigure(snapshot)) {
      throw new Error(`${snapshot.name} is shared read-only with this SkyBell account`);
    }
    await this.client.patchSettings(skybellId, patch);
    snapshot.settings = mergeSettings(snapshot.settings ?? {}, patch);
    await this.gladys.publishChangedStates(settingsStates(this.gladys, snapshot));
    this.onChange();
    return snapshot.settings;
  }

  /** Run a Gladys command on a doorbell feature. */
  async setValue(skybellId, featureKey, value) {
    const snapshot = this.snapshots.get(skybellId);
    if (!snapshot) {
      throw new Error('Unknown SkyBell doorbell');
    }
    return this.applySettings(skybellId, settingsForCommand(featureKey, value, snapshot.settings));
  }
}
