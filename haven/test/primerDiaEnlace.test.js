'use strict';

// El "¡Hola!" del primer dia (cv-final.js): a la cuenta nueva la lleva al canal con mas movimiento, menos a quien llego por
// el enlace de un canal o de un mensaje, que se queda donde ese enlace la dejo.
//
//   node --test test/primerDiaEnlace.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const fuente = fs.readFileSync(path.join(__dirname, '..', 'public/js/modules/cv-final.js'), 'utf8').replace(/\r\n/g, '\n');
const desde = fuente.indexOf("cvTemprano('primer-dia'"), bloque = fuente.slice(desde, fuente.indexOf('\n});', desde) + 4);

// Corre el bloque como si la cuenta nueva abriera esa direccion con el chat en `actual`; devuelve a que canal la llevo
// (null: a ninguno) y lo que dice el cartel
async function entrar(direccion, actual, canales = ['aaaa1111', 'bbbb2222'], pestania = {}) {
  const nodo = (tag) => ({ tag, hijos: [], textContent: '', className: '', setAttribute() {}, addEventListener() {}, remove() {}, append(...n) { this.hijos.push(...n); }, appendChild(n) { this.hijos.push(n); return n; } });
  const cuerpo = nodo('body'), tareas = [], pedidos = [];
  let fue = null;
  const app = { currentChannel: actual, channels: [{ code: 'aaaa1111', name: 'charla' }, { code: 'cccc3333', name: 'novedades' }], user: { username: 'ana' }, switchChannel(c) { fue = c; } };
  const ctx = {
    cvTemprano: (_n, f) => f(), L: (es) => es, URLSearchParams, JSON, Map, String, Promise, atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    location: new URL(direccion, 'https://chat.ejemplo.club'), setTimeout: (f) => { tareas.push(f); }, getComputedStyle: () => ({ visibility: 'visible' }),
    sessionStorage: { getItem: (k) => pestania[k] || null },
    localStorage: { getItem: () => 'a.' + Buffer.from('{"id":1}').toString('base64') + '.c' },
    document: { createElement: nodo, querySelectorAll: () => [], body: cuerpo, head: nodo('head') },
    fetch: (u) => { pedidos.push(u); return Promise.resolve({ ok: true, json: async () => ({ nuevo: true, canales }) }); },
  };
  ctx.window = ctx; ctx.name = ''; ctx.app = app;
  vm.runInNewContext(bloque, ctx);
  ctx.location = new URL('/app', 'https://chat.ejemplo.club'); // el chat abrio el enlace y lo saco de la direccion
  tareas.shift()();
  await new Promise((r) => setImmediate(r));
  const texto = (n) => n.textContent + ' ' + n.hijos.map(texto).join(' ');
  return { fue, dice: texto(cuerpo), pedidos };
}

test('la cuenta nueva que entra al chat va al canal con mas movimiento', async () => {
  const r = await entrar('/app', 'cccc3333');
  assert.equal(r.fue, 'aaaa1111');
  assert.match(r.dice, /Te trajimos a #charla/);
  assert.deepEqual(r.pedidos, ['/puente/api/primer-dia', '/puente/api/primer-dia/visto']);
});

test('la que llego por el enlace de un mensaje se queda ahi, con el mismo saludo', async () => {
  const r = await entrar('/app?channel=cccc3333&message=5', 'cccc3333');
  assert.equal(r.fue, null);
  assert.doesNotMatch(r.dice, /Te trajimos/);
  assert.match(r.dice, /¡Hola, ana!/);
  assert.match(r.dice, /Escribí cuando quieras/);
  assert.deepEqual(r.pedidos, ['/puente/api/primer-dia', '/puente/api/primer-dia/visto']);
});

test('si el enlace no se pudo abrir (quedo en otro canal), la lleva como a cualquiera', async () => {
  assert.equal((await entrar('/app?channel=dddd4444', 'cccc3333')).fue, 'aaaa1111');
});

test('la que viene de "Buscar rivales en CV Chat" se queda en su aviso, y no se le ofrecen otros juegos', async () => {
  const r = await entrar('/app?channel=cccc3333&message=5', 'cccc3333', undefined, { puente_rivales: '1' });
  assert.equal(r.fue, null);
  assert.match(r.dice, /¡Hola, ana!/);
  assert.match(r.dice, /Ya avisamos que buscás con quién jugar/);
  assert.doesNotMatch(r.dice, /Truco|Pool|Armá una mesa/);
  // si el enlace no abrió el canal, el saludo de siempre
  assert.match((await entrar('/app?channel=dddd4444', 'cccc3333', undefined, { puente_rivales: '1' })).dice, /Te trajimos a #charla/);
});
