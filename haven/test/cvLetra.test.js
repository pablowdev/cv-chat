'use strict';

// La letra del telefono mas grande (Android: Pantalla → Tamaño de la letra) en una pantalla angosta: el menu del chat
// salia cortado ("CV" en lugar de "CV Chat"; el dueño, 26/12/2026). public/js/modules/cv-letra.js la mide y la deja en
// --cv-letra, y css/cv-chat.css la usa para que las partes apretadas crezcan solo hasta donde entran.
//
//   node --test test/cvLetra.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const lee = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8').replace(/\r\n/g, '\n');

// Una pagina con lo justo: el renglon invisible mide lo que diga `alto`
function pagina(alto) {
  const m = { alto, puestas: [], avisa: null, renglones: 0 };
  const document = {
    createElement: () => ({ setAttribute() {}, get offsetHeight() { return m.alto; } }),
    body: { appendChild(r) { m.renglones++; m.renglon = r; } },
    documentElement: { style: { setProperty(n, v) { assert.equal(n, '--cv-letra'); m.puestas.push(v); } } },
  };
  class ResizeObserver { constructor(f) { m.avisa = f; } observe(r) { assert.equal(r, m.renglon); } }
  vm.runInNewContext(lee('js/modules/cv-letra.js'), { cvTemprano: (_, f) => f(), document, window: { ResizeObserver }, ResizeObserver, Math, String });
  return m;
}

test('con la letra normal no toca nada', () => {
  const m = pagina(100);
  assert.equal(m.renglones, 1);
  assert.equal(m.renglon.className, 'cv-mide-letra');
  assert.deepEqual(m.puestas, []);
});

test('con la letra del telefono mas grande, dice cuanto', () => {
  assert.deepEqual(pagina(115).puestas, ['1.15']);
  assert.deepEqual(pagina(130).puestas, ['1.3']);
  assert.deepEqual(pagina(85).puestas, ['0.85']);
});

test('si la cambia con el chat abierto se vuelve a medir, y una medida rara no rompe nada', () => {
  const m = pagina(0); // (todavia sin dibujar)
  assert.deepEqual(m.puestas, []);
  m.alto = 115; m.avisa(); m.avisa();
  m.alto = 0; m.avisa();
  m.alto = 100; m.avisa();
  m.alto = 9000; m.avisa();
  assert.deepEqual(m.puestas, ['1.15', '1', '3']);
});

test('los estilos: cada letra con tope se agranda y se compensa, y en un telefono comun queda como siempre', () => {
  const css = lee('css/cv-chat.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /\.cv-mide-letra \{[^}]*font-size: 100px; line-height: 1;[^}]*\}/);
  const letras = css.match(/font-size: calc\((?:min|clamp)\([^;]*;/g).filter((x) => x.includes('--cv-letra'));
  assert.ok(letras.length >= 15, `solo ${letras.length}`);
  for (const l of letras) assert.match(l, /\/ var\(--cv-letra, 1\)\)(?: !important)?;$/, l); // (sin dividir creceria dos veces)
  const topes = letras.map((l) => /min\(([\d.]+)rem \* var\(--cv-letra, 1\), ([\d.]+)vw\)/.exec(l)).filter(Boolean);
  assert.ok(topes.length >= 14, `solo ${topes.length}`);
  // 393 px de ancho (el telefono mas comun) con la letra normal: manda la letra de siempre, no el tope
  for (const [todo, rem, vw] of topes) assert.ok(rem * 16 <= vw * 3.93 + 0.01, `${todo}: ${rem * 16}px y el tope es ${(vw * 3.93).toFixed(1)}px`);
});

// La app de Android no mira scrollbar-width: sin ::-webkit-scrollbar queda una raya gris debajo de los botones
test('las filas que se deslizan de costado esconden la barra tambien en la app de Android', () => {
  const css = lee('css/cv-chat.css').replace(/\/\*[\s\S]*?\*\//g, ''), limpio = (x) => x.trim().replace(/\s+/g, ' ');
  const conRegla = new Set([...css.matchAll(/([^{};]+)\{\s*display:\s*none;?\s*\}/g)].flatMap((m) => m[1].split(',')).map(limpio).filter((x) => x.endsWith('::-webkit-scrollbar')).map((x) => x.replace('::-webkit-scrollbar', '')));
  const filas = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].filter((m) => /scrollbar-width:\s*none/.test(m[2]) && /overflow-x:\s*auto/.test(m[2])).flatMap((m) => m[1].split(',').map(limpio));
  assert.ok(filas.length >= 8, `solo ${filas.length}`);
  for (const s of filas) assert.ok(conRegla.has(s), `${s}: falta ::-webkit-scrollbar { display: none }`);
});

// La ayuda del cuadro de escribir (cv-perfiles.js, "placeholder"): "Mensaje #canal" entero, o "Mensaje" solo
test('el cuadro de escribir: si "Mensaje #canal" no entra, dice "Mensaje"', () => {
  const archivo = lee('js/modules/cv-perfiles.js');
  const desde = archivo.indexOf("cvTemprano('placeholder'"), fuente = archivo.slice(desde, archivo.indexOf('\n});', desde) + 4);
  const probar = (ancho, lugar, porLetra) => {
    const input = { placeholder: '', clientWidth: lugar + 36, disabled: false };
    const window = { innerWidth: ancho, addEventListener() {}, t: (k) => (k === 'app.messages.placeholder_to' ? 'Mensaje {{to}}' : k),
      app: { switchChannel() {}, _showToast() {}, currentChannel: 'a', channels: [{ code: 'a', name: 'círculo-vicioso' }] } };
    const document = { getElementById: () => input, body: { appendChild() {} }, createElement: () => ({ style: {}, setAttribute() {}, textContent: '', get offsetWidth() { return this.textContent.length * porLetra; } }) };
    vm.runInNewContext(fuente, { window, document, cvTemprano: (_, f) => f(), cvAl() {}, setTimeout() {}, L: (es) => es, parseFloat, getComputedStyle: () => ({ paddingLeft: '18px', paddingRight: '18px', fontFamily: 'Inter' }) });
    return input.placeholder;
  };
  assert.equal(probar(411, 185, 7.5), 'Mensaje #círculo-vicioso');
  assert.equal(probar(345, 120, 8.7), 'Mensaje');
  assert.equal(probar(1440, 120, 8.7), 'Mensaje #círculo-vicioso'); // (en la compu no se mide)
  assert.equal(probar(345, -36, 8.7), 'Mensaje #círculo-vicioso'); // (todavia no se ve)
});
