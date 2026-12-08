import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent, validateWidgetImage } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/integration.js';
import { DOORBELL_WIDGET, WIDGET_ACTIONS, relativeTime } from '../src/widgets.js';
import { DOORBELL_ID, EMAIL, PASSWORD, createFakeSkyBell } from './fake-skybell.js';

async function setup(config = { email: EMAIL, password: PASSWORD }) {
  const gladys = createFakeGladys({ config });
  const skybell = createFakeSkyBell();
  const integration = registerHandlers(gladys, { fetch: skybell.fetch, identityPath: null });
  await gladys.connect();
  return { gladys, skybell, integration, ids: gladys.externalIds('doorbell', DOORBELL_ID) };
}

// The ack of onWidgetGet carries the content in `data.content`.
const get = async (gladys, settings = {}, language = 'fr') => {
  const ack = await gladys.fake.widgetGet(DOORBELL_WIDGET, { settings, language, units: 'metric' });
  return { success: ack.success, data: ack.data?.content };
};

test('the doorbell content is rendered exactly as sent', async (t) => {
  const { gladys, integration } = await setup();
  t.after(integration.stop);
  const ack = await get(gladys);
  assert.equal(ack.success, true);
  const content = ack.data;
  assert.deepEqual(validateWidgetContent(content), []);
  const types = content.components.map((c) => c.type);
  assert.deepEqual(types, ['text', 'image', 'status', 'button', 'button', 'button']);
  const status = content.components.find((c) => c.type === 'status');
  assert.deepEqual(status.items[0].value, {
    en: 'Online',
    fr: 'En ligne',
    de: 'Online',
    es: 'En línea',
  });
});

test('the widget image is served, and valid', async (t) => {
  const { gladys, integration } = await setup();
  t.after(integration.stop);
  const { data } = await get(gladys);
  const image = data.components.find((c) => c.type === 'image');
  const ack = await gladys.fake.widgetGetImage(image.key);
  assert.equal(ack.success, true);
  const base64 = ack.data.image;
  assert.deepEqual(validateWidgetImage(base64), []);
});

test('the chosen doorbell is shown, an unknown one falls back to the first', async (t) => {
  const { gladys, integration, ids } = await setup();
  t.after(integration.stop);
  const chosen = await get(gladys, { device: ids.device });
  assert.equal(chosen.data.components[0].text, 'Front door');
  const unknown = await get(gladys, { device: 'ext:test-integration:doorbell:gone' });
  assert.equal(unknown.data.components[0].text, 'Front door');
});

test('without an account the widget says what to do', async (t) => {
  const { gladys, integration } = await setup({});
  t.after(integration.stop);
  const { data } = await get(gladys);
  assert.deepEqual(validateWidgetContent(data), []);
  assert.match(data.components[0].text.en, /SkyBell account/);
});

test('the do-not-disturb button toggles the setting', async (t) => {
  const { gladys, skybell, integration, ids } = await setup();
  t.after(integration.stop);
  const { data } = await get(gladys);
  const button = data.components.find(
    (c) => c.type === 'button' && c.action.key === WIDGET_ACTIONS.DO_NOT_DISTURB,
  );
  assert.deepEqual(button.action.params, { device: ids.device, enabled: true });
  const ack = await gladys.fake.widgetAction(
    DOORBELL_WIDGET,
    button.action.key,
    button.action.params,
    { settings: {} },
  );
  assert.equal(ack.success, true);
  assert.equal(ack.data.message.en, 'Do not disturb enabled');
  assert.deepEqual(skybell.cloud.patches.at(-1).patch, { do_not_disturb: 'True' });
  const after = await get(gladys);
  const toggled = after.data.components.find(
    (c) => c.type === 'button' && c.action.key === WIDGET_ACTIONS.DO_NOT_DISTURB,
  );
  assert.equal(toggled.action.params.enabled, false);
});

test('the refresh and snapshot buttons work', async (t) => {
  const { gladys, integration, ids } = await setup();
  t.after(integration.stop);
  const refresh = await gladys.fake.widgetAction(DOORBELL_WIDGET, WIDGET_ACTIONS.REFRESH, {}, {});
  assert.equal(refresh.success, true);
  const snapshot = await gladys.fake.widgetAction(
    DOORBELL_WIDGET,
    WIDGET_ACTIONS.SNAPSHOT,
    { device: ids.device },
    {},
  );
  assert.equal(snapshot.data.message.en, 'Snapshot updated');
  const unknown = await gladys.fake.widgetAction(DOORBELL_WIDGET, 'nope', {}, {});
  assert.equal(unknown.success, false);
});

test('relativeTime speaks the language of the viewer', () => {
  const now = Date.parse('2026-12-08T10:00:00Z');
  assert.equal(relativeTime('2026-12-08T09:55:00Z', 'en', now), '5 min. ago');
  // Intl separates with narrow no-break spaces in French.
  assert.equal(relativeTime('2026-12-08T09:55:00Z', 'fr', now).replace(/\s/g, ' '), 'il y a 5 min');
  assert.equal(relativeTime('2026-12-06T10:00:00Z', 'en', now), '2 days ago');
  assert.deepEqual(relativeTime('not a date', 'en', now).en, 'Never');
});
