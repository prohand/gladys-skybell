// -----------------------------------------------------------------------------
// Dashboard widgets (manifest `widgets`).
//
// `doorbell`: the essentials of one doorbell — last snapshot, online or not,
// last ring and last motion, Wi-Fi, outdoor chime, do not disturb — with
// shortcut buttons (refresh, new snapshot, do not disturb on/off).
//
// The content is declarative (rendered by the core, theme and translations
// included). The handlers receive the integration context (see
// src/integration.js) on top of what the SDK passes.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { requireSkybellId } from './devices/index.js';
import {
  EVENTS,
  canConfigure,
  chimeLevel,
  doNotDisturbSettings,
  doorbellIds,
  isDoNotDisturb,
} from './devices/doorbell.js';
import { MAX_WIDGET_IMAGE_BYTES, latestActivity } from './skybell/hub.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const DOORBELL_WIDGET = 'doorbell';

// Keys of the `button` actions of the content.
export const WIDGET_ACTIONS = {
  REFRESH: 'refresh',
  SNAPSHOT: 'snapshot',
  DO_NOT_DISTURB: 'do_not_disturb',
};

const T = {
  noAccount: {
    en: 'Enter your SkyBell account in the integration configuration.',
    fr: "Renseignez votre compte SkyBell dans la configuration de l'intégration.",
    de: 'Geben Sie Ihr SkyBell-Konto in der Konfiguration der Integration ein.',
    es: 'Introduzca su cuenta SkyBell en la configuración de la integración.',
  },
  noDoorbell: {
    en: 'No doorbell found on this SkyBell account.',
    fr: 'Aucune sonnette trouvée sur ce compte SkyBell.',
    de: 'Keine Türklingel in diesem SkyBell-Konto gefunden.',
    es: 'No se encontró ningún timbre en esta cuenta SkyBell.',
  },
  snapshotAlt: {
    en: 'Last doorbell snapshot',
    fr: 'Dernière image de la sonnette',
    de: 'Letztes Bild der Türklingel',
    es: 'Última imagen del timbre',
  },
  connection: { en: 'Connection', fr: 'Connexion', de: 'Verbindung', es: 'Conexión' },
  online: { en: 'Online', fr: 'En ligne', de: 'Online', es: 'En línea' },
  offline: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Sin conexión' },
  lastRing: { en: 'Last ring', fr: 'Dernier appui', de: 'Letztes Klingeln', es: 'Último timbre' },
  lastMotion: {
    en: 'Last motion',
    fr: 'Dernier mouvement',
    de: 'Letzte Bewegung',
    es: 'Último movimiento',
  },
  never: { en: 'Never', fr: 'Jamais', de: 'Nie', es: 'Nunca' },
  wifi: { en: 'Wi-Fi', fr: 'Wi-Fi', de: 'WLAN', es: 'Wi-Fi' },
  chime: {
    en: 'Outdoor chime',
    fr: 'Carillon extérieur',
    de: 'Außengong',
    es: 'Timbre exterior',
  },
  chimeLevels: {
    off: { en: 'Off', fr: 'Coupé', de: 'Aus', es: 'Apagado' },
    low: { en: 'Low', fr: 'Faible', de: 'Leise', es: 'Bajo' },
    medium: { en: 'Medium', fr: 'Moyen', de: 'Mittel', es: 'Medio' },
    high: { en: 'High', fr: 'Fort', de: 'Laut', es: 'Alto' },
  },
  doNotDisturb: {
    en: 'Do not disturb',
    fr: 'Ne pas déranger',
    de: 'Nicht stören',
    es: 'No molestar',
  },
  on: { en: 'On', fr: 'Activé', de: 'An', es: 'Activado' },
  off: { en: 'Off', fr: 'Désactivé', de: 'Aus', es: 'Desactivado' },
  refresh: { en: 'Refresh', fr: 'Actualiser', de: 'Aktualisieren', es: 'Actualizar' },
  snapshot: { en: 'New snapshot', fr: 'Nouvelle image', de: 'Neues Bild', es: 'Nueva imagen' },
  dndOn: { en: 'Do not disturb', fr: 'Ne pas déranger', de: 'Nicht stören', es: 'No molestar' },
  dndOff: {
    en: 'Ring indoors',
    fr: 'Sonner à l’intérieur',
    de: 'Innen klingeln',
    es: 'Sonar dentro',
  },
  refreshed: {
    en: 'Doorbells refreshed',
    fr: 'Sonnettes actualisées',
    de: 'Türklingeln aktualisiert',
    es: 'Timbres actualizados',
  },
  snapshotUpdated: {
    en: 'Snapshot updated',
    fr: 'Image mise à jour',
    de: 'Bild aktualisiert',
    es: 'Imagen actualizada',
  },
  noSnapshot: {
    en: 'No snapshot available',
    fr: 'Aucune image disponible',
    de: 'Kein Bild verfügbar',
    es: 'Ninguna imagen disponible',
  },
  dndEnabled: {
    en: 'Do not disturb enabled',
    fr: 'Ne pas déranger activé',
    de: 'Nicht stören aktiviert',
    es: 'No molestar activado',
  },
  dndDisabled: {
    en: 'Do not disturb disabled',
    fr: 'Ne pas déranger désactivé',
    de: 'Nicht stören deaktiviert',
    es: 'No molestar desactivado',
  },
};

const LANGUAGES = ['en', 'fr', 'de', 'es'];

/**
 * "5 minutes ago", in the language of the viewer. Relative, so the time zone
 * of the container never shows.
 */
export function relativeTime(isoDate, language, now = Date.now()) {
  const time = Date.parse(isoDate);
  if (!Number.isFinite(time)) {
    return T.never;
  }
  const lang = LANGUAGES.includes(language) ? language : 'en';
  const format = new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'short' });
  const seconds = Math.round((time - now) / 1000);
  const steps = [
    [60, 'second'],
    [60, 'minute'],
    [24, 'hour'],
    [Infinity, 'day'],
  ];
  let value = seconds;
  for (const [size, unit] of steps) {
    if (Math.abs(value) < size) {
      return format.format(value, unit);
    }
    value = Math.round(value / size);
  }
  return format.format(value, 'day');
}

function textContent(text) {
  return { ttl_seconds: 60, components: [{ type: 'text', variant: 'body', text }] };
}

/** The doorbell the widget instance shows: the chosen one, else the first one. */
function pickDoorbell(context, settings) {
  const { hub } = context;
  if (settings?.device) {
    const chosen = hub.findByExternalId(settings.device);
    if (chosen) {
      return chosen;
    }
  }
  return hub.doorbells[0];
}

export const WIDGETS = {
  [DOORBELL_WIDGET]: {
    async get(context, { settings, language }) {
      logger.debug(`onWidgetGet <- ${DOORBELL_WIDGET}`);
      if (!context.hub) {
        return textContent(T.noAccount);
      }
      const doorbell = pickDoorbell(context, settings);
      if (!doorbell) {
        return textContent(T.noDoorbell);
      }
      const { gladys, hub } = context;
      const externalId = doorbellIds(gladys, doorbell.id).device;
      const online = doorbell.status === 'up';
      const image = hub.images.get(doorbell.id);
      const ring = latestActivity(doorbell.activities, EVENTS.BUTTON);
      const motion = latestActivity(doorbell.activities, EVENTS.MOTION);

      const items = [
        {
          label: T.connection,
          icon: online ? 'wifi' : 'wifi-off',
          value: online ? T.online : T.offline,
          color: online ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.DANGER,
        },
        {
          label: T.lastRing,
          icon: 'bell',
          value: ring ? relativeTime(ring.createdAt, language) : T.never,
          color: WIDGET_COLORS.PRIMARY,
        },
        {
          label: T.lastMotion,
          icon: 'activity',
          value: motion ? relativeTime(motion.createdAt, language) : T.never,
          color: WIDGET_COLORS.INFO,
        },
      ];
      const wifiLink = doorbell.info?.status?.wifiLink;
      if (wifiLink) {
        items.push({
          label: T.wifi,
          icon: 'radio',
          value: String(wifiLink).slice(0, 40),
          color: WIDGET_COLORS.NEUTRAL,
        });
      }
      const configurable = canConfigure(doorbell) && doorbell.settings;
      const dnd = configurable && isDoNotDisturb(doorbell.settings);
      if (configurable) {
        items.push(
          {
            label: T.chime,
            icon: 'volume-2',
            value: T.chimeLevels[chimeLevel(doorbell.settings)],
            color: WIDGET_COLORS.NEUTRAL,
          },
          {
            label: T.doNotDisturb,
            icon: dnd ? 'bell-off' : 'bell',
            value: dnd ? T.on : T.off,
            color: dnd ? WIDGET_COLORS.WARNING : WIDGET_COLORS.NEUTRAL,
          },
        );
      }

      const components = [
        { type: 'text', variant: 'heading', text: String(doorbell.name ?? 'SkyBell').slice(0, 40) },
      ];
      if (image && image.buffer.length <= MAX_WIDGET_IMAGE_BYTES) {
        components.push({ type: 'image', key: image.key, alt: T.snapshotAlt, fit: 'contain' });
      }
      components.push(
        { type: 'status', items },
        {
          type: 'button',
          label: T.refresh,
          icon: 'refresh-cw',
          style: 'secondary',
          action: { key: WIDGET_ACTIONS.REFRESH },
        },
        {
          type: 'button',
          label: T.snapshot,
          icon: 'camera',
          style: 'secondary',
          action: { key: WIDGET_ACTIONS.SNAPSHOT, params: { device: externalId } },
        },
      );
      if (configurable) {
        components.push({
          type: 'button',
          label: dnd ? T.dndOff : T.dndOn,
          icon: dnd ? 'bell' : 'bell-off',
          style: 'primary',
          action: {
            key: WIDGET_ACTIONS.DO_NOT_DISTURB,
            params: { device: externalId, enabled: !dnd },
          },
        });
      }
      // The hub nudges the widget on every change (ring, motion, settings,
      // connection): the TTL is only a safety net, and keeps "5 min ago" fresh.
      return { ttl_seconds: 60, components };
    },

    async action(context, { actionKey, params }) {
      logger.info(`onWidgetAction <- ${DOORBELL_WIDGET}.${actionKey}`);
      switch (actionKey) {
        case WIDGET_ACTIONS.REFRESH:
          await context.refresh();
          return T.refreshed;
        case WIDGET_ACTIONS.SNAPSHOT: {
          const id = requireSkybellId(context.gladys, params?.device);
          const updated = await context.requireHub().updateCameraImage(id);
          return updated ? T.snapshotUpdated : T.noSnapshot;
        }
        case WIDGET_ACTIONS.DO_NOT_DISTURB: {
          const id = requireSkybellId(context.gladys, params?.device);
          const enabled = params?.enabled === true;
          await context.requireHub().applySettings(id, doNotDisturbSettings(enabled));
          return enabled ? T.dndEnabled : T.dndDisabled;
        }
        default:
          // Throwing acks the action as failed: the message reaches the user.
          throw new Error(`Unknown widget action: ${actionKey}`);
      }
    },
  },
};

/**
 * Widget image: the raw base64 of a kept snapshot (the key changes with the
 * bytes, the core caches an image one hour by key).
 */
export async function getWidgetImage(context, imageKey) {
  const image = context.hub?.imageByKey(imageKey);
  if (!image) {
    throw new Error(`Unknown image: ${imageKey}`);
  }
  return image.buffer.toString('base64');
}

/**
 * Freshness nudge: ask the core to re-pull every widget now. Rate-limited
 * core-side (1 per 10 s per widget), dropped silently while disconnected.
 */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
