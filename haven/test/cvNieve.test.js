'use strict';
// La nieve de las fiestas (public/js/modules/cv-nieve.js): la fecha, el dibujo del monton y el obrero que dibuja los copos.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let N;
before(async () => {
  globalThis.cvTemprano = globalThis.cvTemprano || (() => {}); // (la parte que necesita la pagina no corre aca)
  await import(pathToFileURL(path.join(__dirname, '..', 'public', 'js', 'modules', 'cv-nieve.js')).href);
  N = globalThis.cvNieve;
});

test('nieva del 24 de diciembre al 1 de enero, todos los años', () => {
  for (const a of [2026, 2027, 2030]) {
    assert.equal(N.enFecha(new Date(a, 11, 23, 23, 59, 59)), false);
    assert.equal(N.enFecha(new Date(a, 11, 24, 0, 0, 0)), true);
    assert.equal(N.enFecha(new Date(a, 11, 31, 12)), true);
    assert.equal(N.enFecha(new Date(a + 1, 0, 1, 23, 59, 59)), true);
    assert.equal(N.enFecha(new Date(a + 1, 0, 2, 0, 0, 0)), false);
    assert.equal(N.enFecha(new Date(a + 1, 5, 24)), false);
    // diciembre y el 1 de enero son la misma temporada; la del año siguiente es otra
    assert.equal(N.temporada(new Date(a, 11, 24)), N.temporada(new Date(a + 1, 0, 1)));
    assert.notEqual(N.temporada(new Date(a, 11, 24)), N.temporada(new Date(a + 1, 11, 24)));
  }
});

test('el monton: un contorno valido, bajito y del ancho de la caja', () => {
  for (const [w, r] of [[120, 24], [336, 24], [388, 24], [804, 8], [1700, 8]]) {
    let antes = 0;
    for (const cuanto of [0.03, 0.4, 1]) {
      const d = N.monton(w, r, cuanto);
      assert.match(d, /^M[-0-9. QLZ]+Z$/);
      const n = d.match(/-?\d+\.\d+/g).map(Number), xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1);
      assert.ok(Math.min(...xs) >= 0 && Math.max(...xs) <= w, 'no se sale por los costados');
      const alto = -Math.min(...ys);
      assert.ok(alto > antes && alto < 9, `alto ${alto}`);
      antes = alto;
    }
  }
});

test('el obrero se arregla solo: dibuja, frena, sigue y cambia de tamaño', () => {
  let ahora = 1000, tareas = [], dibujados = 0, borrados = 0, avisos = [];
  const hoja = () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, translate() {}, scale() {}, save() {}, restore() {}, rotate() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    setTransform(...m) { assert.ok(m.every(Number.isFinite)); }, clearRect() { borrados++; }, drawImage(i, x, y, a, b) { assert.ok(i && [x, y, a, b].every(Number.isFinite)); dibujados++; } });
  class OffscreenCanvas { constructor(w, h) { this.width = w; this.height = h; this.x = hoja(); } getContext() { return this.x; } }
  const mundo = { Math, OffscreenCanvas, performance: { now: () => ahora }, setTimeout: (f) => { tareas.push(f); return tareas.length; }, clearTimeout: () => { tareas = []; }, postMessage: (m) => avisos.push(m) };
  vm.createContext(mundo);
  vm.runInContext(`(${N.obrero})()`, mundo); // (como llega al hilo: solo su texto, sin nada de afuera)
  const correr = (n, ms) => { for (let i = 0; i < n && tareas.length; i++) { ahora += ms; tareas.shift()(); } };

  const lienzo = new OffscreenCanvas(1, 1);
  mundo.onmessage({ data: { lienzo, ancho: 412, alto: 915, escala: 1.5, cuantos: 24, cayendo: true } });
  assert.deepEqual([lienzo.width, lienzo.height], [618, 1373]);
  assert.equal(dibujados, 0, 'no dibuja hasta que le digan');
  mundo.onmessage({ data: { anda: true } });
  correr(100, 33);
  assert.equal(dibujados, 24 * 101);
  mundo.onmessage({ data: { anda: false } });
  const quieto = dibujados;
  correr(10, 33);
  assert.equal(dibujados, quieto, 'frenado no dibuja');
  mundo.onmessage({ data: { ancho: 915, alto: 412, escala: 1.5, cuantos: 24 } });
  mundo.onmessage({ data: { anda: true } });
  assert.deepEqual([lienzo.width, lienzo.height], [1373, 618]);
  assert.ok(dibujados > quieto && borrados > 100);
  assert.deepEqual(avisos, []);
  correr(200, 120); // (un aparato al que le cuesta: 8 cuadros por segundo)
  assert.deepEqual(avisos, ['cuesta']);
  assert.equal(tareas.length, 0, 'y no dibuja mas');
});
