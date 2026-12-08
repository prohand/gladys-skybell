// -----------------------------------------------------------------------------
// A fake SkyBell cloud for the tests: a `fetch` replacement answering the
// requests of src/skybell/client.js from an in-memory account. No network.
// -----------------------------------------------------------------------------

export const EMAIL = 'me@example.com';
export const PASSWORD = 'secret-password';
export const DOORBELL_ID = '5a1b2c3d4e5f60718293a4b5';

// A real 1×1 JPEG, followed by a label after its end marker: every snapshot
// of the fake cloud is a valid, distinct image.
const TINY_JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRof' +
    'Hh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwh' +
    'MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAAR' +
    'CAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAA' +
    'AgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkK' +
    'FhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWG' +
    'h4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl' +
    '5ufo6erx8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCwooor8/P3E//Z',
  'base64',
);

export function jpeg(label) {
  return Buffer.concat([TINY_JPEG, Buffer.from(label)]);
}

export function createFakeSkyBell() {
  const cloud = {
    password: PASSWORD,
    loginCount: 0,
    unreachable: false,
    requests: [],
    patches: [],
    tokens: new Set(),
    devices: [
      {
        id: DOORBELL_ID,
        name: 'Front door',
        type: 'skybell hd',
        status: 'up',
        acl: 'owner',
      },
    ],
    info: {
      [DOORBELL_ID]: {
        mac: 'aa:bb:cc:dd:ee:ff',
        serialNo: 'SB123',
        essid: 'Home',
        status: { wifiLink: 'good' },
      },
    },
    settings: {
      [DOORBELL_ID]: {
        do_not_disturb: 'false',
        do_not_ring: 'false',
        chime_level: '2',
        motion_policy: 'call',
        led_intensity: '50',
        green_r: '0',
        green_g: '128',
        green_b: '255',
      },
    },
    avatars: {
      [DOORBELL_ID]: {
        createdAt: '2026-12-08T08:00:00.000Z',
        url: 'https://media.example/avatar-1.jpg',
      },
    },
    activities: {
      [DOORBELL_ID]: [
        {
          id: 'act-old-button',
          event: 'device:sensor:button',
          createdAt: '2026-12-07T10:00:00.000Z',
          mediaSmall: 'https://media.example/old-button.jpg',
        },
      ],
    },
    media: {
      'https://media.example/avatar-1.jpg': jpeg('avatar-1'),
      'https://media.example/avatar-2.jpg': jpeg('avatar-2'),
      'https://media.example/old-button.jpg': jpeg('old-button'),
      'https://media.example/ring-1.jpg': jpeg('ring-1'),
      'https://media.example/motion-1.jpg': jpeg('motion-1'),
    },

    /** Simulate a new activity, newest first like the cloud. */
    addActivity(event, id, createdAt, mediaSmall) {
      cloud.activities[DOORBELL_ID].unshift({ id, event, createdAt, mediaSmall });
    },
  };

  const json = (status, body) =>
    new Response(body === undefined ? '' : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });

  async function fetch(input, init = {}) {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    cloud.requests.push({ method, url: url.href, headers: init.headers ?? {} });
    if (cloud.unreachable) {
      throw new TypeError('fetch failed');
    }
    if (url.hostname === 'media.example') {
      const bytes = cloud.media[url.href];
      return bytes ? new Response(bytes, { status: 200 }) : new Response('', { status: 404 });
    }
    const path = url.pathname.replace('/api/v3/', '');
    if (path === 'login/' && method === 'POST') {
      const body = JSON.parse(init.body);
      if (body.username !== EMAIL || body.password !== cloud.password) {
        return json(400, { message: 'Invalid credentials' });
      }
      cloud.loginCount += 1;
      const token = `token-${cloud.loginCount}`;
      cloud.tokens.add(token);
      return json(200, { access_token: token });
    }
    const auth = init.headers?.authorization ?? '';
    if (!cloud.tokens.has(auth.replace('Bearer ', ''))) {
      return json(401, { message: 'Unauthorized' });
    }
    if (path === 'devices/') {
      return json(200, cloud.devices);
    }
    const match = path.match(/^devices\/([^/]+)\/(info|settings|avatar|activities)\/$/);
    if (!match) {
      return json(404, { message: 'Not found' });
    }
    const [, id, resource] = match;
    if (!cloud.devices.some((device) => device.id === id)) {
      return json(404, { message: 'Not found' });
    }
    if (resource === 'settings' && method === 'PATCH') {
      const patch = JSON.parse(init.body);
      cloud.patches.push({ id, patch });
      for (const [key, value] of Object.entries(patch)) {
        cloud.settings[id][key] = typeof value === 'string' ? value.toLowerCase() : String(value);
      }
      return json(200, cloud.settings[id]);
    }
    const sources = {
      info: cloud.info,
      settings: cloud.settings,
      avatar: cloud.avatars,
      activities: cloud.activities,
    };
    return json(200, sources[resource][id]);
  }

  return { cloud, fetch };
}
