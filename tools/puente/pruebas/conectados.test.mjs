// Quien esta conectado (conectados.js), para el control de partidas en juego de antes de reiniciar: solo desde adentro
// del servidor, con cada cuenta una vez. Correr: node --test tools/puente/pruebas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const c = require('../conectados.js');

const res = () => { const r = { headers: {}, setHeader(k, v) { r.headers[k] = v; } }; return r; };
const h = { json: (_res, status, body) => ({ status, body }) };
const P = '/puente/interno/conectados';

test('solo desde adentro del servidor: los ids de quien tiene una conexion, sin repetir', async () => {
  const sockets = new Map([['a', { user: { id: 1 } }], ['b', { user: { id: 26 } }], ['c', { user: { id: 1 } }], ['d', {}]]);
  c.setup({ io: { of: () => ({ sockets }) } });
  const adentro = { method: 'GET', headers: {}, socket: { remoteAddress: '127.0.0.1' } };
  const r = await c.handle(adentro, res(), P, null, h);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.ids.sort((x, y) => x - y), [1, 26]);
  assert.equal((await c.handle({ ...adentro, socket: { remoteAddress: '::ffff:127.0.0.1' } }, res(), P, null, h)).status, 200);
  assert.equal((await c.handle({ ...adentro, headers: { 'x-forwarded-for': '1.2.3.4' } }, res(), P, null, h)).status, 404, 'lo que llega por Caddy, no');
  assert.equal((await c.handle({ ...adentro, socket: { remoteAddress: '172.18.0.3' } }, res(), P, null, h)).status, 404, 'desde otro contenedor, no');
  assert.equal((await c.handle({ ...adentro, method: 'POST' }, res(), P, null, h)).status, 405);
  assert.equal(await c.handle(adentro, res(), '/puente/otra', null, h), false, 'otra direccion: no es de aca');
  c.setup({});
  assert.equal((await c.handle(adentro, res(), P, null, h)).status, 503, 'sin el chat andando, no contesta');
});
