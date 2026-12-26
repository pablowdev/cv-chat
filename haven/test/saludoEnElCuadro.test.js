'use strict';

// «Saludar en CV Chat» (cv-saludo.js): quien llega de la sala de un juego o del mail de bienvenida encuentra un saludo ya
// escrito en el cuadro, en el canal del enlace, y una línea que lo explica; no se manda solo ni pisa lo que ya escribió.
//
//   node --test test/saludoEnElCuadro.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const JS = path.join(__dirname, '..', 'public/js');
const leer = (f) => fs.readFileSync(path.join(JS, f), 'utf8').replace(/\r\n/g, '\n');
const fuente = leer('modules/cv-saludo.js').replace('export function', 'function');
const SALUDO = '¡Hola! Recién llego al club, vine por el CV Strike 👋';

// Abre esa dirección con el chat en `actual`; devuelve con qué mirar y mover lo que pasa
function abrir(direccion, { token = 'a.b.c', actual = 'aaaa1111', pestania = {}, escrito = '', en = false } = {}) {
  const sesion = { ...pestania }, tareas = [], relojes = [], eventos = [];
  const nodo = (tag) => ({ tag, hijos: [], textContent: '', setAttribute() {}, addEventListener(e, f) { this['al_' + e] = f; }, append(...n) { this.hijos.push(...n); }, remove() { ctx.tira = null; } });
  const cuadro = { value: escrito, dispatchEvent: (e) => eventos.push(e.type) };
  const area = { getClientRects: () => [1], before: (n) => { ctx.tira = n; } };
  const almacen = (o) => ({ getItem: (k) => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, removeItem: (k) => { delete o[k]; } });
  const ctx = {
    tira: null, name: '', URLSearchParams,
    app: { currentChannel: actual }, Event: class { constructor(t) { this.type = t; } },
    cvTemprano: (_n, f) => f(), L: (es, ing) => (en ? ing : es), location: new URL(direccion, 'https://chat.ejemplo.club'),
    sessionStorage: almacen(sesion), localStorage: almacen(token ? { haven_token: token } : {}),
    setTimeout: (f) => { tareas.push(f); }, setInterval: (f) => { relojes.push(f); return 1; }, clearInterval: () => {},
    document: { createElement: nodo, head: { appendChild() {} }, getElementById: (id) => ({ 'message-input': cuadro, 'message-input-area': area, messages: { childElementCount: 3 }, 'puente-email-modal': ctx.cartel })[id] || null },
  };
  ctx.window = ctx;
  vm.runInNewContext(fuente, ctx);
  return { ctx, cuadro, sesion, eventos, pasa: () => relojes.forEach((f) => f()), espera: () => tareas.splice(0).forEach((f) => f()), tira: () => ctx.tira };
}

test('el saludo queda escrito, con la línea que lo explica; al mandarlo, la línea se va', () => {
  const p = abrir('/app?channel=aaaa1111&saludo=cs16');
  assert.equal(p.cuadro.value, SALUDO);
  assert.deepEqual(p.eventos, ['input']);
  assert.match(p.tira().hijos[0].textContent, /^Te dejamos un saludo escrito/);
  p.pasa();
  assert.ok(p.tira(), 'sigue mientras no lo manda');
  assert.equal(p.sesion.puente_saludo, 'cs16', 'si se recarga la página, vuelve');
  p.cuadro.value = '';
  p.pasa();
  assert.equal(p.tira(), null);
  assert.deepEqual(p.sesion, {});
});

test('con la ✕ se va la línea y queda lo escrito', () => {
  const p = abrir('/app?channel=aaaa1111&saludo=cs16');
  p.tira().hijos[1].al_click();
  assert.equal(p.tira(), null); assert.equal(p.cuadro.value, SALUDO); assert.deepEqual(p.sesion, {});
});

test('en otro canal, la línea se va; el saludo sin tocar no queda como borrador, y lo que la persona escribió, sí', () => {
  const p = abrir('/app?channel=aaaa1111&saludo=cs16');
  assert.equal(p.ctx.app._textoPuesto, SALUDO);
  p.ctx.app.currentChannel = 'bbbb2222'; p.cuadro.value = ''; p.pasa(); // (el chat ya puso lo del otro canal)
  assert.equal(p.tira(), null); assert.deepEqual(p.sesion, {});
  // app-drafts.js
  const guarda = {}, app = Object.assign({}, new Function(leer('modules/app-drafts.js').replace('export default', 'return'))(), { _drafts: guarda, _textoPuesto: SALUDO });
  app._draftKeep('aaaa1111', SALUDO); assert.deepEqual(guarda, {});
  app._draftKeep('aaaa1111', SALUDO + ' soy Tute'); assert.deepEqual(guarda, { aaaa1111: SALUDO + ' soy Tute' });
  app._draftKeep('aaaa1111', SALUDO); assert.deepEqual(guarda, {});
  delete app._textoPuesto; app._draftKeep('aaaa1111', 'buenas'); app._draftKeep('bbbb2222', undefined); assert.deepEqual(guarda, { aaaa1111: 'buenas' });
  // y el de los borradores con adjuntos (cv-varios-2.js)
  assert.match(leer('modules/cv-varios-2.js'), /t = texto === window\.app\?\._textoPuesto \? '' : String\(texto \|\| ''\);\n    if \(t\.trim\(\)\) b\[canal\]/);
});

test('mientras falta confirmar el email espera todo lo que haga falta; si el canal no se abre, no insiste', () => {
  const p = abrir('/app?channel=aaaa1111&saludo=cs16', { actual: null });
  p.ctx.cartel = {};
  for (let i = 0; i < 2000; i++) p.espera();
  p.ctx.cartel = null; p.ctx.app.currentChannel = 'aaaa1111'; p.espera();
  assert.equal(p.cuadro.value, SALUDO);
  const q = abrir('/app?channel=aaaa1111&saludo=cs16', { actual: null });
  for (let i = 0; i < 300; i++) q.espera();
  q.ctx.app.currentChannel = 'aaaa1111'; q.espera();
  assert.equal(q.cuadro.value, ''); assert.deepEqual(q.sesion, {});
});

test('no pisa lo que ya estaba escribiendo, y espera a que se abra el canal del enlace', () => {
  const p = abrir('/app?channel=aaaa1111&saludo=cs16', { escrito: 'che' });
  assert.equal(p.cuadro.value, 'che'); assert.equal(p.tira(), null); assert.deepEqual(p.sesion, {});
  const q = abrir('/app?channel=aaaa1111&saludo=cs16', { actual: 'bbbb2222' });
  assert.equal(q.cuadro.value, '');
  q.ctx.app.currentChannel = 'aaaa1111'; q.espera();
  assert.equal(q.cuadro.value, SALUDO);
});

test('sin la sesión, el saludo espera en la pestaña y aparece al volver con el canal', () => {
  const p = abrir('/app?channel=aaaa1111&saludo=cs16', { token: '' });
  assert.equal(p.cuadro.value, ''); assert.deepEqual(p.sesion, { puente_saludo: 'cs16' });
  const q = abrir('/app?channel=aaaa1111', { pestania: p.sesion });
  assert.equal(q.cuadro.value, SALUDO);
  // (y recargando la página, que ya no trae el canal en la dirección, esté o no el saludo guardado en el cuadro)
  for (const escrito of ['', SALUDO]) { const r = abrir('/app', { pestania: q.sesion, escrito }); assert.equal(r.cuadro.value, SALUDO); assert.ok(r.tira()); }
});

test('sin saludo no hace nada; un juego que no está en la lista, el saludo a secas; y en inglés', () => {
  const p = abrir('/app?channel=aaaa1111');
  assert.equal(p.cuadro.value, ''); assert.deepEqual(p.sesion, {}); assert.equal(p.tira(), null);
  for (const raro of ['cv', '<b>', 'constructor', '']) assert.equal(abrir('/app?channel=aaaa1111&saludo=' + encodeURIComponent(raro)).cuadro.value, '¡Hola! Recién llego al club 👋', raro);
  assert.equal(abrir('/app?channel=aaaa1111&saludo=worms', { en: true }).cuadro.value, 'Hi! I just joined the club, I came for Worms 👋');
});

test('a quien viene a saludar no se le abren encima la Guía, el «¡Hola!» del primer día ni lo de Discord', () => {
  for (const f of ['cv-club.js', 'cv-final.js', 'cv-inicio.js']) assert.match(leer('modules/' + f), /sessionStorage\.getItem\('puente_saludo'\)/, f);
  const app = leer('app.js'), en = (m) => app.indexOf(`./modules/${m}.js?v=`);
  assert.ok(en('cv-inicio') < en('cv-saludo') && en('cv-saludo') < en('cv-club') && en('cv-saludo') < en('cv-final'), 'el orden en que corren');
});
