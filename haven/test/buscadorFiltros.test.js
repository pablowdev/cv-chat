'use strict';

// El buscador de mensajes en la compu (cv-pc.js, "buscador-pc"): elegir un filtro con algo ya escrito. "sairum" y "De un
// usuario específico" busca los mensajes de sairum; antes quedaba "sairum from:" con la lista de todo el club.
//
//   node --test test/buscadorFiltros.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const archivo = fs.readFileSync(path.join(__dirname, '..', 'public/js/modules/cv-pc.js'), 'utf8').replace(/\r\n/g, '\n');
const desde = archivo.indexOf("cvTemprano('buscador-pc'");
const fuente = archivo.slice(desde, archivo.indexOf('\n});', desde) + 4);

// Lo justo de una página para que la caja y su lista funcionen
class Nodo {
  constructor(tag) {
    this.tag = tag; this.children = []; this.style = {}; this.oye = {}; this.value = ''; this.texto = ''; this.className = '';
    const clases = () => new Set(this.className.split(' ').filter(Boolean));
    const guarda = (c) => { this.className = [...c].join(' '); };
    this.classList = {
      add: (...n) => { const c = clases(); n.forEach((x) => c.add(x)); guarda(c); }, remove: (...n) => { const c = clases(); n.forEach((x) => c.delete(x)); guarda(c); },
      contains: (n) => clases().has(n), toggle: (n, si = !clases().has(n)) => { const c = clases(); if (si) c.add(n); else c.delete(n); guarda(c); return si; },
    };
  }
  get textContent() { return this.texto + this.children.map((h) => h.textContent).join(''); }
  set textContent(t) { this.children = []; this.texto = String(t); }
  set innerHTML(t) { this.children = []; this.texto = ''; }
  get lastElementChild() { return this.children[this.children.length - 1] || null; }
  append(...n) { n.forEach((h) => { h.parentElement = this; this.children.push(h); }); }
  appendChild(h) { this.append(h); return h; }
  insertBefore(h, ref) { h.parentElement = this; this.children.splice(this.children.indexOf(ref), 0, h); }
  addEventListener(e, f) { (this.oye[e] = this.oye[e] || []).push(f); }
  avisar(e, datos = {}) { (this.oye[e] || []).forEach((f) => f({ target: this, preventDefault() {}, stopPropagation() {}, ...datos })); }
  click() { this.avisar('click'); }
  closest() { return this.parentElement; }
  contains(n) { return n === this || this.children.some((h) => h.contains(n)); }
  getBoundingClientRect() { return { left: 0, right: 300, bottom: 40 }; }
  removeAttribute() {} focus() {} blur() {} setSelectionRange() {} scrollIntoView() {}
  buscar(clase) { return (this.classList.contains(clase) ? [this] : []).concat(...this.children.map((h) => h.buscar(clase))); }
}

const GENTE = [['sairum', 'Sairum'], ['PabloR_dev'], ['PabloW'], ['WD40', 'Pablo'], ['holagus', 'agus'], ['MEGA MONO', null, true], ['admin']]
  .map(([nombre, usuario, discord]) => ({ nombre, usuario: usuario || null, avatar: null, discord: !!discord }));

function abrir({ fallan = false, en = false } = {}) {
  const buscadas = [], doc = new Nodo('document'), cuerpo = new Nodo('body'), caja = new Nodo('div'), cabeza = new Nodo('header'), input = new Nodo('input');
  cabeza.append(caja); caja.append(input);
  const app = {
    channels: [{ code: 'c1', name: 'cosas' }, { code: 'c2', name: 'compras' }, { code: 'd1', name: 'cositas', is_dm: 1 }], currentChannel: 'c1', serverSettings: {},
    _searchRun: (q) => buscadas.push(q), _searchSaveRecent() {}, _searchLoadRecent: () => [], _searchClose() {},
  };
  Object.assign(doc, {
    body: cuerpo, activeElement: input, createElement: (t) => new Nodo(t), createDocumentFragment: () => new Nodo('#fragmento'),
    createTextNode: (t) => { const n = new Nodo('#texto'); n.textContent = t; return n; }, getElementById: (id) => (id === 'search-input' ? input : null),
  });
  const ctx = {
    document: doc, app, console, URLSearchParams, innerWidth: 1400, L: (es, ing) => (en ? ing : es), matchMedia: () => ({ matches: false }),
    cvTemprano: (_n, f) => f(), cvAl() {}, addEventListener() {}, localStorage: { getItem: () => 'x', removeItem() {} }, setTimeout: (f, ms) => setTimeout(f, ms > 100 ? 1 : 0), clearTimeout,
    fetch: async (u) => {
      if (fallan) throw new Error('sin red');
      const q = decodeURIComponent(u.split('q=')[1]).toLowerCase();
      return { ok: true, json: async () => ({ personas: GENTE.filter((p) => [p.nombre, p.usuario].some((n) => n && n.toLowerCase().startsWith(q))) }) };
    },
  };
  ctx.window = ctx;
  vm.runInNewContext(fuente, ctx);
  const lista = () => cuerpo.children.find((n) => n.id === 'puente-busca');
  const espera = () => new Promise((r) => setTimeout(r, 15));
  const opciones = () => (lista().style.display === 'none' ? null : lista().buscar('puente-busca-title').map((n) => n.textContent));
  return {
    input, buscadas, opciones, espera,
    escribe: async (t) => { input.value = t; doc.avisar('input', { target: input }); await espera(); },
    elige: async (n) => { const b = lista().buscar('puente-busca-item').find((x) => x.buscar('puente-busca-title')[0].textContent === n); assert.ok(b, 'está "' + n + '": ' + opciones()); b.click(); await espera(); },
    tecla: async (key) => { doc.avisar('keydown', { target: input, key }); await espera(); },
    fichas: () => caja.buscar('puente-busca-ficha').map((n) => n.textContent),
  };
}
const DE = 'De un usuario específico', EN = 'Enviado en un canal específico', CON = 'Incluye un tipo de contenido', MENCIONA = 'Menciona a un usuario';

test('un nombre escrito y "De un usuario específico": busca los mensajes de esa persona', async () => {
  const p = abrir();
  await p.escribe('sairum');
  await p.elige(DE);
  assert.deepEqual(p.buscadas, ['from:sairum']);
  assert.deepEqual(p.fichas(), ['from: sairum']);
  assert.equal(p.input.value, '');
  assert.equal(p.opciones(), null, 'la lista se cierra');
});

test('también por el nombre que se muestra, sin importar las mayúsculas, y con espacios', async () => {
  const p = abrir();
  await p.escribe('SAIRUM'); await p.elige(DE);
  await p.escribe('mega mono'); await p.elige(DE);
  assert.deepEqual(p.buscadas, ['from:sairum', 'from:"MEGA MONO"'], 'elegir otra persona reemplaza a la anterior');
});

test('con varios que empiezan así, quedan para elegir; Enter elige al primero', async () => {
  const p = abrir();
  await p.escribe('pablo'); await p.elige(DE);
  assert.equal(p.input.value, 'from:pablo');
  assert.deepEqual(p.opciones(), ['PabloR_dev', 'PabloW', 'WD40', 'Buscar "pablo" de otra persona']);
  assert.deepEqual(p.buscadas, []);
  await p.elige('PabloW');
  assert.deepEqual(p.buscadas, ['from:PabloW']);
  const q = abrir();
  await q.escribe('pablo'); await q.elige(DE); await q.tecla('Enter');
  assert.deepEqual(q.buscadas, ['from:PabloR_dev']);
});

test('a medio escribir no elige sola, aunque haya una sola persona', async () => {
  const p = abrir();
  await p.escribe('hola'); await p.elige(DE);
  assert.deepEqual(p.buscadas, []);
  assert.deepEqual(p.opciones(), ['holagus', 'Buscar "hola" de otra persona']);
});

test('si era un texto y no un nombre, se vuelve con un clic: "hola" de otra persona', async () => {
  const p = abrir();
  await p.escribe('hola'); await p.elige(DE); await p.elige('Buscar "hola" de otra persona');
  assert.equal(p.input.value, 'hola from:');
  assert.equal(p.opciones().length, GENTE.length, 'la lista de todos');
  await p.escribe('hola from:sai'); assert.deepEqual(p.opciones(), ['sairum']);
  await p.elige('sairum');
  assert.deepEqual(p.buscadas, ['from:sairum hola']);
});

test('si no es el nombre de nadie, o no hay nada escrito, queda como antes', async () => {
  const p = abrir();
  await p.escribe('zzz'); await p.elige(DE);
  assert.equal(p.input.value, 'zzz from:');
  const q = abrir();
  await q.escribe(''); await q.elige(DE);
  assert.equal(q.input.value, 'from:');
  const sinRed = abrir({ fallan: true });
  await sinRed.escribe('sairum'); await sinRed.elige(DE);
  assert.equal(sinRed.input.value, 'sairum from:');
});

test('los otros filtros igual: canal, tipo de contenido y menciones', async () => {
  const p = abrir();
  await p.escribe('Cosas'); await p.elige(EN);
  await p.escribe('imagen'); await p.elige(CON);
  await p.escribe('sairum'); await p.elige(MENCIONA);
  assert.deepEqual(p.buscadas, ['in:cosas', 'in:cosas has:imagen', 'in:cosas has:imagen mentions:sairum']);
  const q = abrir();
  await q.escribe('co'); await q.elige(EN);
  assert.deepEqual(q.opciones(), ['cosas', 'compras', 'Buscar "co" en otro canal'], 'sin los mensajes directos');
});

test('si sigue escribiendo mientras llegan los nombres, no le cambia lo escrito', async () => {
  const p = abrir();
  await p.escribe('sairum');
  const listo = p.elige(DE); p.input.value = 'sairum dijo';
  await listo;
  assert.equal(p.input.value, 'sairum dijo');
  assert.deepEqual(p.buscadas, []);
});

test('en inglés, el renglón también', async () => {
  const p = abrir({ en: true });
  await p.escribe('pablo'); await p.elige('From a specific user');
  assert.equal(p.opciones().pop(), 'Search for "pablo" from someone else');
});
