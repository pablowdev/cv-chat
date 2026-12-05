'use strict';
// CV Chat: los avisos por Firebase (fcm.js) sin el relay de afuera de Haven y con el gancho con que CV Chat los filtra
// y les pone su marca antes de cerrarlos (tools/puente/avisos-app.js).
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const fcm = require('../src/fcm');
const b = s => Buffer.from(s, 'base64url');
const hkdf = (salt, ikm, info, len) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));
function openPush(sealed, uaPrivate, uaPublic, auth) {
  const salt = sealed.subarray(0, 16);
  const asPublic = sealed.subarray(21, 86);
  const body = sealed.subarray(86);
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(uaPrivate);
  const ikm = hkdf(auth, ecdh.computeSecret(asPublic), Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]), 32);
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(body.subarray(body.length - 16));
  const out = Buffer.concat([d.update(body.subarray(0, body.length - 16)), d.final()]);
  let end = out.length;
  while (end > 0 && out[end - 1] === 0) end--;
  return out.subarray(0, end - 1);
}
function device(token) {
  const ecdh = crypto.createECDH('prime256v1');
  const pub = ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return { token, p256dh: pub.toString('base64url'), auth: auth.toString('base64url'), priv: ecdh.getPrivateKey(), pub, authRaw: auth };
}
async function relayCalls(run) {
  const calls = [];
  const original = global.fetch;
  global.fetch = async (url, init) => {
    calls.push(JSON.parse(init.body));
    return { ok: true, json: async () => ({ success: calls.at(-1).tokens.length, failure: 0, failedTokens: [] }) };
  };
  try {
    const result = await run();
    return { calls, result };
  } finally {
    global.fetch = original;
  }
}

test('without a service account or a relay of its own, FCM stays off (nothing goes to the outside relay)', async () => {
  delete process.env.FCM_RELAY_URL;
  delete process.env.FIREBASE_SERVICE_ACCOUNT;
  assert.deepEqual(fcm.initFcm('/nonexistent-haven-data'), { mode: 'disabled' });
  assert.equal(fcm.isFcmEnabled(), false);
  const { calls, result } = await relayCalls(() => fcm.sendFcm([device('phone-a')], 'sam in #room', 'hi', { channelCode: 'JOIN' }));
  assert.equal(calls.length, 0);
  assert.equal(result.success, 0);
});

test('the CV Chat hook filters devices and rewrites the push before it is sealed', async () => {
  process.env.FCM_RELAY_URL = 'https://relay.invalid/sendPush';
  process.env.FCM_PUSH_KEY = 'test';
  fcm.initFcm('/nonexistent-haven-data');
  fcm.setFcmHideContent(false);
  const a = device('phone-a');
  const c = device('phone-c');
  const seen = [];
  fcm.setFcmPreparar((devices, p) => {
    seen.push({ tokens: devices.map(d => d.token), p });
    return { devices: devices.filter(d => d.token !== 'phone-c'), payload: { ...p, title: p.title.replace(' in #', ' en #'), icon: '/puente/icono.png', nada: null } };
  });
  try {
    const { calls } = await relayCalls(() => fcm.sendFcm([a, c], 'sam in #room', 'hola @ana', { channelCode: 'JOIN', tag: 'haven-JOIN' }));
    assert.deepEqual(seen[0].tokens, ['phone-a', 'phone-c']);
    assert.deepEqual(seen[0].p, { channelCode: 'JOIN', tag: 'haven-JOIN', title: 'sam in #room', body: 'hola @ana' });
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].tokens, ['phone-a']);
    const plain = JSON.parse(openPush(b(calls[0].sealed['phone-a']), a.priv, a.pub, a.authRaw));
    assert.deepEqual(plain, { title: 'sam en #room', body: 'hola @ana', channelCode: 'JOIN', tag: 'haven-JOIN', icon: '/puente/icono.png' });
  } finally {
    fcm.setFcmPreparar(null);
  }
});

test('the hook can drop a push (null), and if it fails the push goes out as it came', async () => {
  const a = device('phone-a');
  fcm.setFcmPreparar(() => null);
  try {
    const { calls } = await relayCalls(() => fcm.sendFcm([a], 'sam in #room', 'hi', { channelCode: 'JOIN' }));
    assert.equal(calls.length, 0);
    fcm.setFcmPreparar(() => { throw new Error('roto'); });
    const err = console.error;
    console.error = () => {};
    let r;
    try { r = await relayCalls(() => fcm.sendFcm([a], 'sam in #room', 'hi', { channelCode: 'JOIN' })); } finally { console.error = err; }
    assert.equal(r.calls.length, 1);
    const plain = JSON.parse(openPush(b(r.calls[0].sealed['phone-a']), a.priv, a.pub, a.authRaw));
    assert.equal(plain.title, 'sam in #room');
  } finally {
    fcm.setFcmPreparar(null);
    delete process.env.FCM_RELAY_URL;
  }
});
