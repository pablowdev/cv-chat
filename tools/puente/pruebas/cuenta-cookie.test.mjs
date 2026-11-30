// Las cookies de "vincular" (Discord, foro): empezado en el chat quedan solo en el chat; empezado en la pagina
// "Mi cuenta" de la web (<dominio>) van para todo el dominio, porque la vuelta llega siempre al chat.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cuenta = require('../cuenta.js');
const stmt = { run: () => ({ changes: 0 }), get: () => undefined, all: () => [] };
cuenta.setup({ db: { exec() {}, prepare: () => stmt }, log() {}, warn() {}, publicUrl: 'https://chat.ejemplo.com', helpers: {} });
const req = host => ({ headers: { host } });

test('el dominio sale de PUBLIC_URL', () => assert.equal(cuenta.dominio(), 'ejemplo.com'));
test('empezado en el chat: la cookie queda en el chat', () => assert.equal(cuenta.dominioCookie(req('chat.ejemplo.com')), ''));
test('empezado en la web: va para todo el dominio', () => {
  assert.equal(cuenta.dominioCookie(req('ejemplo.com')), '; Domain=ejemplo.com');
  assert.equal(cuenta.dominioCookie(req('ejemplo.com:443')), '; Domain=ejemplo.com');
});
test('para borrar, tambien desde el chat', () => assert.equal(cuenta.dominioCookie(req('chat.ejemplo.com'), true), '; Domain=ejemplo.com'));
test('otro dominio o sin host: nunca Domain', () => {
  for (const h of ['otro.com', 'malejemplo.com', 'ejemplo.com.otro.com', '10.0.0.1', '']) {
    assert.equal(cuenta.dominioCookie(req(h), true), '', h);
  }
  assert.equal(cuenta.dominioCookie(null, true), '');
});
