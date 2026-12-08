// -----------------------------------------------------------------------------
// The SkyBell integration: every SDK handler, registered on a Gladys client.
//
// index.js creates the real client and calls `registerHandlers`; the tests call
// it with the SDK's fake Gladys and a fake `fetch`, so the whole integration
// runs without network.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { hasCredentials, normalizeConfig } from './config.js';
import { featureKeyOf, requireSkybellId } from './devices/index.js';
import { SkyBellAuthError, SkyBellClient, loadIdentity } from './skybell/client.js';
import { SkyBellHub } from './skybell/hub.js';
import { SCENE_ACTIONS } from './scenes.js';
import { WIDGETS, getWidgetImage, refreshWidgets } from './widgets.js';

const logger = createLogger({ name: 'skybell' });

// Keys of the manifest `actions` (Configuration screen buttons).
export const MANIFEST_ACTIONS = { TEST_CONNECTION: 'test_connection' };

export const MESSAGES = {
  missingCredentials: {
    en: 'Enter the email and the password of your SkyBell account.',
    fr: 'Renseignez l’e-mail et le mot de passe de votre compte SkyBell.',
    de: 'Geben Sie die E-Mail-Adresse und das Passwort Ihres SkyBell-Kontos ein.',
    es: 'Introduzca el correo electrónico y la contraseña de su cuenta SkyBell.',
  },
  authFailed: {
    en: 'SkyBell refused the email or the password.',
    fr: 'SkyBell a refusé l’e-mail ou le mot de passe.',
    de: 'SkyBell hat die E-Mail-Adresse oder das Passwort abgelehnt.',
    es: 'SkyBell rechazó el correo electrónico o la contraseña.',
  },
  unreachable: {
    en: 'The SkyBell cloud cannot be reached, new attempt at the next refresh.',
    fr: 'Le cloud SkyBell est injoignable, nouvel essai au prochain rafraîchissement.',
    de: 'Die SkyBell-Cloud ist nicht erreichbar, neuer Versuch bei der nächsten Aktualisierung.',
    es: 'No se puede acceder a la nube de SkyBell, nuevo intento en la próxima actualización.',
  },
  noAccount: {
    en: 'The SkyBell account is not connected: check the configuration.',
    fr: 'Le compte SkyBell n’est pas connecté : vérifiez la configuration.',
    de: 'Das SkyBell-Konto ist nicht verbunden: Prüfen Sie die Konfiguration.',
    es: 'La cuenta SkyBell no está conectada: compruebe la configuración.',
  },
};

function connectedMessage(count) {
  return {
    en: `Connected to SkyBell: ${count} doorbell(s) found.`,
    fr: `Connecté à SkyBell : ${count} sonnette(s) trouvée(s).`,
    de: `Mit SkyBell verbunden: ${count} Türklingel(n) gefunden.`,
    es: `Conectado a SkyBell: ${count} timbre(s) encontrado(s).`,
  };
}

/**
 * Register every handler on `gladys`. Call it before `gladys.connect()`.
 * @param {object} gladys SDK client (real or fake)
 * @param {object} [options]
 * @param {typeof fetch} [options.fetch] HTTP client of the SkyBell cloud (tests)
 * @param {string | null} [options.identityPath] where the app identity is kept
 */
export function registerHandlers(gladys, options = {}) {
  const { fetch: fetchImpl = globalThis.fetch, identityPath = '/data/skybell.json' } = options;

  let config = normalizeConfig();
  let hub = null;
  let timer = null;
  let identity = null;
  let lastStatus = null;
  // Each (re)start gets a generation: a refresh of a previous account never
  // overwrites the status of the current one.
  let generation = 0;

  async function setStatus(connected, message) {
    const signature = JSON.stringify([connected, message ?? null]);
    if (signature === lastStatus) {
      return;
    }
    lastStatus = signature;
    await gladys.setConnectionStatus(connected, message).catch((err) => {
      lastStatus = null;
      logger.warn(`Connection status not published: ${err.message}`);
    });
  }

  function stopLoop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function requireHub() {
    if (!hub) {
      throw new Error(MESSAGES.noAccount.en);
    }
    return hub;
  }

  /** Refresh the account, keeping the connection status in line. */
  async function refresh() {
    const current = requireHub();
    const run = generation;
    try {
      const result = await current.refresh();
      if (run === generation) {
        await setStatus(true);
      }
      return result;
    } catch (err) {
      if (run === generation) {
        if (err instanceof SkyBellAuthError) {
          // Never retry a refused password in a loop: the account could be
          // locked. The user fixes the configuration, which restarts.
          stopLoop();
          await setStatus(false, MESSAGES.authFailed);
        } else {
          await setStatus(false, MESSAGES.unreachable);
        }
      }
      throw err;
    }
  }

  /** (Re)start from the current config: new client, first refresh, timer. */
  async function start() {
    stopLoop();
    generation += 1;
    hub = null;
    refreshWidgets(gladys);
    if (!hasCredentials(config)) {
      await setStatus(false, MESSAGES.missingCredentials);
      return null;
    }
    identity ??= await loadIdentity(identityPath);
    const client = new SkyBellClient({
      email: config.email,
      password: config.password,
      identity,
      fetch: fetchImpl,
    });
    hub = new SkyBellHub({ gladys, client, onChange: () => refreshWidgets(gladys) });
    let result = null;
    let error = null;
    try {
      result = await refresh();
    } catch (err) {
      error = err;
      logger.warn(`First SkyBell refresh failed: ${err.message}`);
    }
    if (!(error instanceof SkyBellAuthError)) {
      timer = setInterval(() => {
        refresh().catch((err) => logger.warn(`SkyBell refresh failed: ${err.message}`));
      }, config.refresh_interval * 1000);
      timer.unref?.();
    }
    if (error) {
      throw error;
    }
    return result;
  }

  // What the scene actions and widgets reach.
  const context = {
    gladys,
    get hub() {
      return hub;
    },
    requireHub,
    refresh,
  };

  // --- Discovery ---------------------------------------------------------------
  gladys.onScanRequest(async () => {
    const current = requireHub();
    await refresh();
    await gladys.publishDiscoveredDevices(current.buildDiscoveredDevices());
  });

  // --- Commands on a feature (light, chime, switches) --------------------------
  gladys.onSetValue(async (device, feature, value) => {
    logger.info(`onSetValue <- ${feature.external_id} = ${value}`);
    const featureKey = featureKeyOf(device, feature);
    await requireHub().setValue(requireSkybellId(gladys, device), featureKey, value);
  });

  // --- The user added a doorbell: publish its states again -------------------
  gladys.onDeviceCreated(async (device) => {
    if (!hub) {
      return;
    }
    hub.republish(requireSkybellId(gladys, device));
    await refresh().catch((err) => logger.warn(`SkyBell refresh failed: ${err.message}`));
  });

  // --- Camera: fresh snapshot for the dashboard or the chat --------------------
  gladys.onGetImage(async (device) => {
    return requireHub().getCameraImage(requireSkybellId(gladys, device));
  });

  // --- Configuration screen button ---------------------------------------------
  gladys.onAction(MANIFEST_ACTIONS.TEST_CONNECTION, async () => {
    if (!hasCredentials(config)) {
      return MESSAGES.missingCredentials;
    }
    try {
      const { doorbells } = await start();
      return connectedMessage(doorbells);
    } catch (err) {
      if (err instanceof SkyBellAuthError) {
        return MESSAGES.authFailed;
      }
      return MESSAGES.unreachable;
    }
  });

  // --- Scene actions -------------------------------------------------------------
  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) => handler(context, fields));
  }

  // --- Dashboard widgets -----------------------------------------------------------
  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(key, (request) => widget.get(context, request));
    gladys.onWidgetAction(key, (actionKey, params, extra) =>
      widget.action(context, { actionKey, params, ...extra }),
    );
  }
  gladys.onWidgetGetImage((imageKey) => getWidgetImage(context, imageKey));

  // --- Configuration and lifecycle ----------------------------------------------
  gladys.onConfigUpdated(async (newConfig) => {
    logger.info('Configuration updated');
    config = normalizeConfig(newConfig);
    await start().catch(() => {});
  });

  gladys.on('connected', async () => {
    try {
      config = normalizeConfig(await gladys.getConfig());
    } catch (err) {
      logger.error('Cannot read the configuration', err);
      return;
    }
    // A failed first refresh is already logged and shown as the status.
    await start().catch(() => {});
  });

  gladys.on('disconnected', () => stopLoop());

  return {
    context,
    stop: stopLoop,
  };
}
