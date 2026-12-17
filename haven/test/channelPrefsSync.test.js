'use strict';

/**
 * Muted channels between devices: each device keeps its own list and the
 * server keeps one per member (routes/channel-prefs.js). On opening the chat
 * (app-utilities.js _bootstrapChannelPrefs) the server wins for the channels
 * it knows, so a channel unmuted on one device is not muted again by another
 * device that still had it in its list. Message requests are never saved.
 *
 *   node --test test/channelPrefsSync.test.js
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'public/js/modules/app-utilities.js'), 'utf8');

function loadApp({ saved = [], server = { muted: [] }, requests = [] } = {}) {
  const store = new Map([['haven_token', 'tok'], ['haven_muted_channels', JSON.stringify(saved)]]);
  const sent = [];
  const sandbox = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    },
    fetch: async (url, opts = {}) => {
      sent.push({ url, method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : null });
      if (url === '/api/user/channel-prefs') return { ok: true, json: async () => server };
      return { ok: true, json: async () => ({ ok: true }) };
    },
    window: { puenteSolicitudes: { ocultas: () => new Set(requests) }, addEventListener: () => {} },
    document: { documentElement: { lang: 'es' }, querySelectorAll: () => [], addEventListener: () => {} },
    navigator: { languages: ['es'] },
    Intl, Date, Number, Math, JSON, String, Array, Object, RegExp, Error,
    setTimeout, clearTimeout,
    t: (key) => key,
    console,
  };
  const context = vm.createContext({ module: { exports: {} }, exports: {}, ...sandbox });
  vm.runInContext(SOURCE.replace(/^export default/m, 'module.exports ='), context, { filename: 'app-utilities.js' });
  const app = Object.create(context.module.exports);
  return {
    app,
    saved: () => JSON.parse(store.get('haven_muted_channels')).sort(),
    puts: () => sent.filter((s) => s.method === 'PUT').map((s) => ({ url: s.url, codes: [...s.body.codes].sort() })),
  };
}

test('a channel unmuted on another device is unmuted here too and not pushed back', async () => {
  const { app, saved, puts } = loadApp({ saved: ['general', 'juegos'], server: { muted: ['general'], unmuted: ['juegos'] } });
  await app._bootstrapChannelPrefs();
  assert.deepEqual(saved(), ['general']);
  assert.deepEqual(puts(), []);
});

test('a channel muted on another device is muted here too', async () => {
  const { app, saved, puts } = loadApp({ saved: [], server: { muted: ['general'], unmuted: [] } });
  await app._bootstrapChannelPrefs();
  assert.deepEqual(saved(), ['general']);
  assert.deepEqual(puts(), []);
});

test('channels only this device knows are pushed up with the rest', async () => {
  const { app, saved, puts } = loadApp({ saved: ['general', 'viejo'], server: { muted: ['general'], unmuted: ['juegos'] } });
  await app._bootstrapChannelPrefs();
  assert.deepEqual(saved(), ['general', 'viejo']);
  assert.deepEqual(puts(), [{ url: '/api/user/channel-prefs/muted', codes: ['general', 'viejo'] }]);
});

test('an answer without the unmuted list works as before', async () => {
  const { app, saved, puts } = loadApp({ saved: ['general', 'viejo'], server: { muted: ['general'] } });
  await app._bootstrapChannelPrefs();
  assert.deepEqual(saved(), ['general', 'viejo']);
  assert.deepEqual(puts(), [{ url: '/api/user/channel-prefs/muted', codes: ['general', 'viejo'] }]);
});

test('message requests stay muted for the chat but are never saved nor sent', async () => {
  const { app, saved, puts } = loadApp({ saved: ['general'], server: { muted: ['general', 'pedido'], unmuted: [] }, requests: ['pedido'] });
  await app._bootstrapChannelPrefs();
  assert.deepEqual(saved(), ['general']);
  assert.deepEqual(puts(), []);
  assert.deepEqual([...app._mutedChannels()].sort(), ['general', 'pedido']);
});
