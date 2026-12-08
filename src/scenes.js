// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`).
//
// Each handler receives the integration context (see src/integration.js) and
// the RESOLVED fields (a `"source": "devices"` field is the chosen device
// external id), and resolves the outputs declared in the manifest. Throwing
// fails this action only: the scene logs it and goes on.
//
// The light, the do-not-disturb and motion switches are regular device
// features: the core "Control a device" action already drives them. These
// actions cover what a feature cannot: refresh the cloud, fetch a snapshot,
// pick the outdoor chime level.
//
// Scene TRIGGERS go the other way: the hub fires them (src/skybell/hub.js).
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { requireSkybellId } from './devices/index.js';
import { chimeLevelSettings } from './devices/doorbell.js';

const logger = createLogger({ name: 'scenes' });

export const SCENE_ACTIONS = {
  // Read the SkyBell cloud now instead of waiting for the next refresh.
  async refresh_doorbells(context) {
    logger.info('Scene action refresh_doorbells');
    const { doorbells, online } = await context.refresh();
    return { doorbell_count: doorbells, online_count: online };
  },

  // Fetch the newest snapshot (last event, or avatar) and publish it on the
  // camera feature: the core "Send a camera image" action can follow.
  async update_camera_image(context, fields) {
    logger.info(`Scene action update_camera_image <- ${fields.device}`);
    const hub = context.requireHub();
    const updated = await hub.updateCameraImage(requireSkybellId(context.gladys, fields.device));
    return {
      updated: Boolean(updated),
      source: updated?.source ?? '',
      created_at: updated?.created_at ?? '',
    };
  },

  // Outdoor chime volume: off, low, medium or high.
  async set_chime_level(context, fields) {
    logger.info(`Scene action set_chime_level <- ${fields.device} = ${fields.level}`);
    const hub = context.requireHub();
    await hub.applySettings(
      requireSkybellId(context.gladys, fields.device),
      chimeLevelSettings(fields.level),
    );
    return { level: fields.level };
  },
};
