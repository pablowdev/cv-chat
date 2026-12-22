'use strict';

// CV Chat: el punto y el numero del icono de la app (y el "(3)" de la pestaña) avisan de lo que la persona puede encontrar
// en la lista de canales. Lo que esta en una categoria cerrada, o en un canal que solo se ve en la Guia, no los prende:
// quedaba el punto blanco sin nada para leer (el dueño, 22/12/2026)
//
//   node --test test/avisoDelIcono.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const leer = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'modules', f), 'utf8');

const CANALES = [
  { id: 1, code: 'general', name: 'general', category: 'meta' },
  { id: 2, code: 'admi', name: 'admi', category: 'Backoffice' },
  { id: 3, code: 'sub', name: 'sub', parent_channel_id: 2 },
  { id: 4, code: 'suelto', name: 'suelto' },
  { id: 5, code: 'guia', name: 'bienvenida' },
  { id: 6, code: 'foro', name: 'foro', category: 'meta', is_forum: 1 },
  { id: 7, code: 'dm-ana', is_dm: 1, category: 'Backoffice' },
];

function chat(sinLeer, cerradas = [], silenciados = []) {
  const icono = [];
  const guardado = new Map(cerradas.map((c) => ['haven_cat_collapsed_' + c, 'true']));
  const ctx = vm.createContext({
    console, t: (k) => k, URL, URLSearchParams, setTimeout, module: { exports: {} },
    localStorage: { getItem: (k) => (guardado.has(k) ? guardado.get(k) : null), setItem: (k, v) => guardado.set(k, String(v)), removeItem: (k) => guardado.delete(k) },
    navigator: { setAppBadge: (n) => { icono.push(n === undefined ? 'punto' : n); }, clearAppBadge: () => { icono.push('nada'); } },
    document: { getElementById: () => null, title: '' }, matchMedia: () => ({ matches: false }),
    puenteClub: { oculto: (code) => code === 'guia' },
  });
  ctx.window = ctx;
  const app = {};
  for (const f of ['app-channel-unread.js', 'cv-ventana.js']) {
    vm.runInContext('module.exports = {};' + leer(f).replace(/^import .*$/gm, '').replace(/^export default/m, 'module.exports =').replace(/^const (ULTIMO|guardado|normal)\b/gm, 'var $1'), ctx);
    Object.assign(app, ctx.module.exports);
  }
  Object.assign(app, { channels: CANALES, unreadCounts: { ...sinLeer }, currentChannel: 'general', serverSettings: { server_name: 'CV' }, _mutedChannels: () => silenciados });
  app._updateDesktopBadge();
  app._updateTabTitle();
  return { app, guardado, ultimo: () => icono.at(-1) ?? 'nada', titulo: () => ctx.document.title };
}

test('un canal a la vista prende el punto, y suma en la pestaña', () => {
  const c = chat({ general: 2, suelto: 1 });
  assert.equal(c.ultimo(), 'punto');
  assert.equal(c.titulo(), '(3) #general | CV');
});

test('lo que esta en una categoria cerrada no: ni el canal ni lo que cuelga de el', () => {
  for (const sin of [{ admi: 3 }, { sub: 1 }, { admi: 1, sub: 4 }]) {
    const c = chat(sin, ['backoffice']);
    assert.equal(c.ultimo(), 'nada', JSON.stringify(sin));
    assert.equal(c.titulo(), '#general | CV');
  }
  assert.equal(chat({ admi: 3 }).ultimo(), 'punto', 'con la categoria abierta, si');
  assert.equal(chat({ admi: 3, general: 1 }, ['backoffice']).titulo(), '(1) #general | CV', 'cuenta solo el que se ve');
});

test('al volver a abrir la categoria, el punto aparece', () => {
  const c = chat({ admi: 3 }, ['backoffice']);
  c.guardado.delete('haven_cat_collapsed_backoffice');
  c.app._updateDesktopBadge();
  c.app._updateTabTitle();
  assert.equal(c.ultimo(), 'punto');
  assert.equal(c.titulo(), '(3) #general | CV');
});

test('los de la Guia, los foros y los silenciados tampoco', () => {
  assert.equal(chat({ guia: 1, foro: 5 }).ultimo(), 'nada');
  assert.equal(chat({ general: 2 }, [], ['general']).ultimo(), 'nada');
});

test('un mensaje directo va siempre, con su numero', () => {
  assert.equal(chat({ 'dm-ana': 2, admi: 3 }, ['backoffice']).ultimo(), 2);
});
