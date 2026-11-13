import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const handlers = {};
const deleted = [];
const cached = { status: 200, body: 'old client bundle' };
const network = { status: 200, body: 'current client bundle', clone() { return this; } };
const context = {
  URL, console,
  self: {
    location: { origin: 'https://ayogya.test' },
    addEventListener(name, handler) { handlers[name] = handler; },
    skipWaiting() {},
    clients: { claim() {} },
  },
  caches: {
    keys: async () => ['ayogya-v2', 'unrelated-app'],
    delete: async (key) => { deleted.push(key); },
    match: async () => cached,
    open: async () => ({ put: async () => {}, addAll: async () => {} }),
  },
  fetch: async () => network,
};
vm.runInNewContext(fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), context);

async function request(path, headers = {}) {
  let response;
  handlers.fetch({
    request: {
      method: 'GET', mode: 'cors', url: `https://ayogya.test${path}`,
      headers: new Headers(headers),
    },
    respondWith(value) { response = value; },
    waitUntil() {},
  });
  return response === undefined ? network : await response;
}

for (const path of ['/_next/static/chunks/app/app/page.js', '/_next/webpack-hmr', '/app?_rsc=123', '/api/auth/me', '/agent/token']) {
  assert.equal(await request(path), network, `${path} must never return a stale cached response`);
}
assert.equal(await request('/app', { RSC: '1' }), network, 'RSC requests must bypass the cache');
assert.equal(await request('/aayogya-logo.png'), cached, 'Public logos remain cacheable');

let activation;
handlers.activate({ waitUntil(value) { activation = value; } });
await activation;
assert.ok(deleted.includes('ayogya-v2'), 'Retire the stale application cache');
assert.ok(!deleted.includes('unrelated-app'), 'Preserve caches belonging to other apps');
console.log('PASS: service worker bypasses runtime code/data and removes only old Ayogya caches');
