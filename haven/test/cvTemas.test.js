'use strict';

// CV Chat: los temas de CV Chat (js/cv-temas.js + css/cv-temas.css, desde el 4/12/2026).
// Un tema solo puede cambiar colores: los temas de Haven cambiaban reglas de todo tipo y desarmaban la app.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const leer = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sinComentarios = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

// Corre js/cv-temas.js con un documento de mentira
function correr(guardado = {}, { sinAlmacenamiento = false, socket = null } = {}) {
  const atributos = new Map();
  const eventos = [];
  const datos = new Map(Object.entries(guardado));
  const localStorage = {
    getItem(k) { if (sinAlmacenamiento) throw new Error('bloqueado'); return datos.has(k) ? datos.get(k) : null; },
    setItem(k, v) { if (sinAlmacenamiento) throw new Error('bloqueado'); datos.set(k, String(v)); },
  };
  const document = {
    documentElement: { setAttribute(n, v) { atributos.set(n, String(v)); } },
    dispatchEvent(e) { eventos.push(e); },
  };
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  const window = { app: socket ? { socket } : undefined };
  vm.runInNewContext(leer('public/js/cv-temas.js'), { window, document, localStorage, CustomEvent });
  return { atributos, eventos, datos, cvTemas: window.cvTemas };
}

function listaDeTemas() {
  return correr().cvTemas.lista();
}

// Los bloques de css/cv-temas.css: [{ selector, cuerpo }]
function bloques() {
  const css = sinComentarios(leer('public/css/cv-temas.css'));
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) out.push({ selector: m[1].trim(), cuerpo: m[2] });
  const resto = css.replace(re, '').trim();
  assert.equal(resto, '', 'css/cv-temas.css tiene algo que no es un bloque de tema (@media, @import, reglas anidadas...)');
  return out;
}

test('un tema de CV Chat solo trae variables de color y color-scheme', () => {
  for (const { selector, cuerpo } of bloques()) {
    assert.match(selector, /^:root\[data-cv-tema="[a-z0-9-]{1,30}"\]$/, `selector no permitido: ${selector}`);
    for (const decl of cuerpo.split(';').map((d) => d.trim()).filter(Boolean)) {
      const prop = decl.split(':')[0].trim();
      assert.ok(/^--[a-z0-9-]+$/.test(prop) || prop === 'color-scheme', `${selector}: "${prop}" no es una variable de color`);
      assert.doesNotMatch(decl, /!important|url\(|@import|expression\(/i, `${selector}: ${decl}`);
    }
  }
});

test('cada tema de la lista tiene su bloque, y cada bloque su tema', () => {
  const ids = listaDeTemas().map((t) => t.id);
  assert.equal(ids[0], 'oscuro', 'el primero es el aspecto de siempre');
  assert.equal(new Set(ids).size, ids.length, 'ids repetidos');
  const conBloque = bloques().map((b) => /"([^"]+)"/.exec(b.selector)[1]);
  assert.equal(new Set(conBloque).size, conBloque.length, 'dos bloques para el mismo tema');
  for (const id of ids) {
    assert.match(id, /^[a-z0-9-]{1,30}$/, 'el servidor solo guarda ids asi (src/socketHandlers/users.js)');
    if (id !== 'oscuro') assert.ok(conBloque.includes(id), `el tema "${id}" no tiene bloque en css/cv-temas.css`);
  }
  for (const id of conBloque) assert.ok(ids.includes(id) && id !== 'oscuro', `bloque sin tema en la lista: ${id}`);
  for (const t of listaDeTemas()) assert.ok(t.esquema === 'dark' || t.esquema === 'light', `${t.id}: esquema ${t.esquema}`);
  // la muestra que se ve en Configuracion -> Tema: tres colores (fondo, superficie y acento)
  for (const t of listaDeTemas()) assert.ok(Array.isArray(t.muestra) && t.muestra.length === 3 && t.muestra.every((c) => /^#[0-9a-f]{6}$/i.test(c)), `${t.id}: muestra`);
});

test('el tema se pone antes de pintar, en las dos paginas', () => {
  for (const pagina of ['public/app.html', 'public/index.html']) {
    const html = leer(pagina);
    const head = html.slice(0, html.indexOf('</head>'));
    assert.match(head, /<script src="\/js\/cv-temas\.js\?v=[^"]+"><\/script>/, `${pagina}: cv-temas.js va en el <head>`);
    assert.ok(html.indexOf('/js/theme-init.js') < html.indexOf('/js/cv-temas.js'), `${pagina}: despues de theme-init.js`);
    assert.ok(html.indexOf('/css/cv-chat.css') < html.indexOf('/css/cv-temas.css'), `${pagina}: los colores del tema despues del aspecto`);
    assert.doesNotMatch(html, /theme-compat\.js|\/js\/theme\.js|plugin-loader\.js|theme-gallery\.js/, `${pagina}: quedan los temas de Haven`);
  }
});

test('arranca con el de siempre y vuelve a el si lo guardado no existe', () => {
  for (const guardado of [{}, { cv_tema: 'no-existe' }]) {
    const { atributos, cvTemas } = correr(guardado);
    assert.equal(atributos.get('data-cv-tema'), 'oscuro');
    assert.equal(atributos.get('data-color-scheme'), 'dark');
    assert.equal(cvTemas.actual(), 'oscuro');
  }
  // sin almacenamiento (navegacion privada, bloqueado): igual arranca
  assert.equal(correr({}, { sinAlmacenamiento: true }).cvTemas.actual(), 'oscuro');
});

test('elegir un tema: se ve, se guarda y va a la cuenta; uno que no existe no hace nada', () => {
  const enviados = [];
  const socket = { connected: true, emit: (ev, data) => enviados.push([ev, data]) };
  const { atributos, eventos, datos, cvTemas } = correr({}, { socket });
  assert.equal(cvTemas.poner('no-existe'), false);
  assert.equal(enviados.length, 0);
  assert.equal(cvTemas.poner('oscuro'), true);
  assert.equal(atributos.get('data-cv-tema'), 'oscuro');
  assert.equal(datos.get('cv_tema'), 'oscuro');
  // (JSON: el objeto se arma en otro contexto de vm, con otro Object)
  assert.deepEqual(JSON.parse(JSON.stringify(enviados)), [['set-preference', { key: 'cv_tema', value: 'oscuro' }]]);
  assert.equal(eventos.at(-1).type, 'cv:tema');
  // lo que llega de la cuenta: solo si es un tema que existe
  cvTemas.desdeServidor('no-existe');
  assert.equal(cvTemas.actual(), 'oscuro');
});

test('el servidor guarda el tema de cada uno y no los de Haven', () => {
  const users = leer('src/socketHandlers/users.js');
  assert.match(users, /'cv_tema',/);
  assert.match(users, /if \(key === 'cv_tema' && !\/\^\[a-z0-9-\]\{1,30\}\$\/\.test\(value\)\) return;/);
  const permitidas = users.slice(users.indexOf('allowedKeys'), users.indexOf(']', users.indexOf('allowedKeys'))).replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(permitidas, /'theme'|'effects'/);
  assert.match(leer('public/js/modules/app-socket-events.js'), /if \(prefs\.cv_tema && window\.cvTemas\) window\.cvTemas\.desdeServidor\(prefs\.cv_tema\);/);
});

test('los colores del aspecto son variables definidas, y un tema solo cambia variables que existen', () => {
  const css = sinComentarios(leer('public/css/cv-chat.css'));
  const raiz = /:root\s*\{([^}]*--cv-[^}]*)\}/.exec(css);
  assert.ok(raiz, 'cv-chat.css tiene el bloque :root con las variables --cv-');
  const definidas = new Set([...raiz[1].matchAll(/(--cv-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  assert.ok(definidas.size > 100, 'las variables de los colores');
  // cada var(--cv-...) del aspecto tiene su valor (si no, ese color se perderia sin aviso)
  for (const m of css.matchAll(/var\((--cv-[a-z0-9-]+)\)/g)) assert.ok(definidas.has(m[1]), `cv-chat.css usa ${m[1]} sin definirla`);
  // un tema no inventa variables --cv- que nadie usa (un error de tipeo no cambiaria nada)
  for (const { selector, cuerpo } of bloques()) {
    for (const m of cuerpo.matchAll(/(--cv-[a-z0-9-]+)\s*:/g)) assert.ok(definidas.has(m[1]), `${selector}: ${m[1]} no existe en cv-chat.css`);
  }
});
