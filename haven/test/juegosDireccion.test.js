'use strict';

// Un juego no se abre solo (cv-juegos.js, "juegos", y cv-app.js, "actualizar-sola"). La dirección de un enlace o de un
// aviso (/app?juegos=hanzi) quedaba pegada después de salir del juego, y cada vez que el chat se recargaba por una versión
// nueva se abría de nuevo.
//
//   node --test test/juegosDireccion.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const leer = (f) => fs.readFileSync(path.join(__dirname, '..', 'public/js/modules', f), 'utf8').replace(/\r\n/g, '\n');
const entre = (t, a, b) => { const i = t.indexOf(a), j = t.indexOf(b, i + 1); assert.ok(i >= 0 && j > i, 'no está: ' + a); return t.slice(i, j); };

const JUEGOS = leer('cv-juegos.js');
const DIRECCION = entre(JUEGOS, "  let page = null, stack = []", '  // Lo ultimo que se movio en la mesa');
const ID_ACTUAL = entre(JUEGOS, '  const idActual = () =>', '\n') + '\n';
const AL_ENTRAR = entre(JUEGOS, '    const q = new URLSearchParams(location.search);\n    const sola', '    addEventListener(');
const MESA_ID = 'a1b2c3d4e5f6';

const FICHAS = [
  { id: 'hanzi', enlace: { param: 'hanzi' }, vistas: {} },
  { id: 'truco', mesa: 'mesa', enlace: { param: 'truco' }, vistas: { mesa: 1 } },
];

/** Entra al chat con esa dirección: con todo lo de cv-juegos.js que la mira, y las pantallas de mentira. */
async function entrar(url, { tipo = 'navigate', tapada = false } = {}) {
  const oye = {};
  const w = {
    URL, URLSearchParams, fichasYa: FICHAS, location: new URL(url), pasos: [], cambios: 0,
    document: { hidden: tapada }, performance: { getEntriesByType: () => [{ type: tipo }] },
    addEventListener: (e, f) => { (oye[e] = oye[e] || []).push(f); },
    setTimeout: (f) => { w.pendiente = f; return 1; },
    fichas: async () => FICHAS, fichaDeEnlace: (p) => FICHAS.find((j) => j.enlace.param === p) || null, pilaDe: () => [['inicio']],
    MESA: /^[a-z0-9]{6,40}$/,
  };
  w.history = { state: { puenteAtras: 1 }, replaceState(estado, _, a) { w.cambios++; w.estado = estado; w.location = new URL(a, w.location.origin); } };
  vm.createContext(w);
  vm.runInContext(`${DIRECCION}${ID_ACTUAL}
    // lo que hacen go, close, ocultar y biblio con la dirección, sin dibujar nada
    const go = (v, a) => { page = {}; oculto = false; stack.push([v, a]); pasos.push([v, a]); revisarDireccion(); };
    ${AL_ENTRAR}
    globalThis.cerrar = () => { page = null; stack = []; oculto = false; revisarDireccion(); };
    globalThis.ocultarlo = () => { oculto = true; revisarDireccion(); };
    globalThis.volver = () => { oculto = false; };
    globalThis.biblioteca = () => { stack = [['inicio']]; revisarDireccion(); };
    globalThis.ir = go;`, w);
  if (w.pendiente) { w.pendiente(); await new Promise((r) => setImmediate(r)); }
  w.donde = () => w.location.pathname + w.location.search + w.location.hash;
  w.atras = (a) => { w.location = new URL(a, w.location.origin); w.pendiente = null; oye.popstate.forEach((f) => f()); if (w.pendiente) w.pendiente(); };
  return w;
}
const CLUB = 'https://chat.ejemplo.club';

test('Un enlace a un juego lo abre, y la dirección queda mientras está en la pantalla', async () => {
  const w = await entrar(CLUB + '/app?juegos=hanzi');
  assert.deepEqual(JSON.parse(JSON.stringify(w.pasos)), [['inicio', 'hanzi']]);
  assert.equal(w.donde(), '/app?juegos=hanzi');
});

test('Al cerrar el juego la dirección se limpia, y al recargar queda el chat', async () => {
  const w = await entrar(CLUB + '/app?juegos=hanzi');
  w.cerrar();
  assert.equal(w.donde(), '/app');
  const otra = await entrar(CLUB + w.donde(), { tipo: 'reload' });
  assert.equal(otra.pasos.length, 0);
});

test('También al ir al chat con el juego de fondo, a la biblioteca o a otro juego', async () => {
  for (const salir of [(w) => w.ocultarlo(), (w) => w.biblioteca(), (w) => w.ir('inicio', 'truco')]) {
    const w = await entrar(CLUB + '/app?juegos=hanzi');
    salir(w);
    assert.equal(w.donde(), '/app');
  }
});

test('Recargar con el juego en la pantalla vuelve al juego', async () => {
  const w = await entrar(CLUB + '/app?juegos=hanzi', { tipo: 'reload' });
  assert.equal(w.pasos.length, 1);
});

test('Si la página se recargó sola, tapada, queda el chat y la dirección se limpia', async () => {
  for (const url of ['/app?juegos=hanzi', '/app?juegos', '/app?truco=' + MESA_ID]) {
    const w = await entrar(CLUB + url, { tipo: 'reload', tapada: true });
    assert.equal(w.pasos.length, 0, url);
    assert.equal(w.donde(), '/app', url);
  }
});

test('Un enlace abierto en una pestaña de atrás abre el juego igual', async () => {
  const w = await entrar(CLUB + '/app?juegos=hanzi', { tapada: true });
  assert.equal(w.pasos.length, 1);
});

test('Una mesa: se entra, vale mientras se está en ese juego y después se limpia', async () => {
  const w = await entrar(CLUB + '/app?truco=' + MESA_ID);
  assert.deepEqual(JSON.parse(JSON.stringify(w.pasos)), [['mesa', MESA_ID]]);
  assert.equal(w.donde(), '/app?truco=' + MESA_ID);
  w.cerrar();
  assert.equal(w.donde(), '/app');
});

test('Lo demás de la dirección no se toca, ni el estado del historial', async () => {
  const w = await entrar(CLUB + '/app?juegos=truco&mesa=' + MESA_ID + '&de=mail#abajo');
  assert.deepEqual(JSON.parse(JSON.stringify(w.pasos)), [['mesa', MESA_ID]]);
  w.cerrar();
  assert.equal(w.donde(), '/app?de=mail#abajo');
  assert.deepEqual(JSON.parse(JSON.stringify(w.estado)), { puenteAtras: 1 });
  w.cerrar();
  assert.equal(w.cambios, 1); // (limpia una sola vez)
});

test('En el celular, si "atrás" trae la dirección de antes, se limpia de nuevo', async () => {
  const w = await entrar(CLUB + '/app?juegos=hanzi');
  w.cerrar();
  w.atras('/app?juegos=hanzi');
  assert.equal(w.donde(), '/app');
});

test('Sin un juego en la dirección no se toca nada', async () => {
  const w = await entrar(CLUB + '/app?channel=abc&message=5');
  w.ir('inicio', 'truco'); w.cerrar();
  assert.equal(w.donde(), '/app?channel=abc&message=5');
  assert.equal(w.cambios, 0);
});

test('close, ocultar, biblio y go revisan la dirección', () => {
  for (const f of ['function close() {', 'function ocultar() {', 'function biblio() {', 'function go(view, arg) {']) {
    const cuerpo = JUEGOS.slice(JUEGOS.indexOf('  ' + f), JUEGOS.indexOf('  ' + f) + 900).split(/\n  (?:function|\/\/) /)[0];
    assert.match(cuerpo, /revisarDireccion\(\)/, f);
  }
});

// ── La versión nueva ──
/** El bloque que recarga solo, con un reloj y una página de mentira. */
async function actualizar({ juego = false, tapada = false } = {}) {
  const fuente = leer('cv-app.js'), oye = {}, cada = [];
  let ahora = 1e12, js = 'a';
  const w = {
    recargas: 0, juego, app: { voice: { inVoice: false } }, console,
    location: { reload: () => { w.recargas++; } }, setTimeout: () => 0, setInterval: (f) => { cada.push(f); return 0; }, addEventListener: () => {},
    Date: class extends Date { static now() { return ahora; } },
    fetch: async () => ({ ok: true, json: async () => ({ css: 'x', js }) }),
    document: { hidden: tapada, getElementById: (id) => (id === 'puente-juegos' && w.juego ? {} : null), querySelectorAll: () => [], addEventListener: (e, f) => { (oye[e] = oye[e] || []).push(f); } },
    cvTemprano: (n, f) => { if (n === 'actualizar-sola') f(); },
  };
  w.window = w;
  vm.createContext(w);
  vm.runInContext(entre(fuente, "cvTemprano('actualizar-sola'", '\n});') + '\n});', w);
  const respira = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
  await respira();
  w.pasar = async (seg) => { ahora += seg * 1000; cada.forEach((f) => f()); await respira(); };
  w.tapar = async (si) => { w.document.hidden = si; oye.visibilitychange.forEach((f) => f()); await respira(); };
  w.publicar = () => { js = 'b'; };
  return w;
}

test('Con la ventana cerrada y sin juegos, la versión nueva entra enseguida', async () => {
  const w = await actualizar();
  w.publicar(); await w.tapar(true); await w.pasar(1);
  assert.equal(w.recargas, 1);
});

test('Con un juego abierto espera 10 minutos: quien vuelve antes sigue en su partida', async () => {
  const w = await actualizar({ juego: true });
  w.publicar(); await w.tapar(true); await w.pasar(60); await w.pasar(500);
  assert.equal(w.recargas, 0);
  await w.tapar(false); await w.pasar(3600);
  assert.equal(w.recargas, 0); // (a la vista y jugando, nunca)
  await w.tapar(true); await w.pasar(590);
  assert.equal(w.recargas, 0); // (cuenta desde que se tapó la última vez)
  await w.pasar(20);
  assert.equal(w.recargas, 1);
});
