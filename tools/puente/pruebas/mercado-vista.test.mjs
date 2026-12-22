// La vista previa de los enlaces al Marketplace de la web (marketplace.<dominio>): la portada muestra las ultimas
// publicaciones y el enlace de una publicacion, su foto, su nombre y su precio. Se prueba con la pagina de verdad (la que
// arma deploy/sitio/fuente/armar.js): si alguien cambia el HTML de la pagina y el chat ya no la puede completar, falla aca.
// (Del 3/11 al 22/12/2026 el chat no podia leer la pagina, "web 301", y salia siempre sin armar.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
process.env.PUBLIC_URL = 'https://chat.ejemplo.club';
const mercado = require('../mercado.js');
const vistas = require('../vistas.js');
const db = baseDePrueba();
cuenta(db, 1, 'ana');
mercado.setup({ db, io: null, log() {}, warn() {} });
vistas.setup({ db, log() {}, warn() {}, publicUrl: process.env.PUBLIC_URL });
const DIA = 864e5, ahora = Date.now();
const publicar = (titulo, precio, fotos, hace, mas = {}) => db.prepare(`INSERT INTO puente_mercado (user_id, tipo, titulo, descripcion, precio, moneda, zona, fotos, creado, renovado, estado, oculta)
  VALUES (1, 'producto', ?, 'Casi sin uso', ?, 'ARS', 'CABA', ?, ?, ?, ?, ?)`).run(titulo, precio, JSON.stringify(fotos), ahora - hace, ahora - hace, mas.estado || 'activa', mas.oculta || 0).lastInsertRowid;
const bici = publicar('Bici "todo terreno"', 95000, ['1-aaaabbbbccccdddd.webp', '1-otra.webp'], DIA), sinFoto = publicar('Clases de batería', null, [], 2 * DIA);
const oculta = publicar('Escondida', 10, ['1-eeee.webp'], DIA, { oculta: 1 }), borrada = publicar('Borrada', 10, ['1-ffff.webp'], DIA, { estado: 'borrada' });

// La pagina, recien armada
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-sitio-'));
execFileSync(process.execPath, [new URL('../../../deploy/sitio/fuente/armar.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), dir], { stdio: 'ignore' });
const plantilla = fs.readFileSync(path.join(dir, 'marketplace.html'), 'utf8');
fs.rmSync(dir, { recursive: true, force: true });
const meta = (t, k) => (new RegExp(`<meta (?:property|name)="${k}" content="([^"]*)">`).exec(t) || [])[1];
const armada = (q = '') => mercado.paginaWeb(plantilla, new URLSearchParams(q));

test('la portada: la imagen de las ultimas publicaciones, y cada una ya puesta en la pagina', () => {
  const t = armada();
  assert.match(meta(t, 'og:image'), /^https:\/\/chat\.ejemplo\.club\/puente\/api\/mercado\/portada\.jpg\?v=[0-9a-f]{10}$/);
  assert.match(meta(t, 'og:description'), /^2 publicaciones activas\. Lo último: /);
  assert.ok(t.includes('<div class="mk" id="mk">'), 'la lista, a la vista');
  assert.match(t, new RegExp(`<ul class="lista-limpia mk__grilla" id="mk-grilla"><li class="mk-card"><a href="/\\?id=${bici}">`));
  assert.ok(t.includes('Bici &quot;todo terreno&quot;') && !t.includes('Escondida') && !t.includes('Borrada'));
  const antes = meta(t, 'og:image'); publicar('Mate', 5000, ['1-9999.webp'], 0);
  assert.notEqual(meta(armada(), 'og:image'), antes, 'con una publicacion nueva cambia la direccion: X y WhatsApp la vuelven a pedir');
});

test('sin que la arme el chat, la pagina tambien muestra las ultimas publicaciones', () => {
  assert.match(meta(plantilla, 'og:image'), /\/puente\/api\/mercado\/portada\.jpg\?v=\w+$/);
});

test('una publicacion: su foto, su nombre y su precio', () => {
  const t = armada('id=' + bici);
  assert.equal(meta(t, 'og:image'), `https://chat.ejemplo.club/puente/vista/articulo.jpg?id=${bici}&amp;v=ccccddddwebp`);
  assert.equal(meta(t, 'og:title'), 'Bici &quot;todo terreno&quot; · $95.000 - Marketplace - Círculo Vicioso Club');
  assert.ok(t.includes('<h1 class="titulo-2" id="mk-i-titulo">Bici &quot;todo terreno&quot;</h1>') && t.includes('id="mk-i-precio">$95.000</p>'));
  assert.ok(t.includes('<section class="caja mk-item" id="mk-item">') && t.includes('<div class="mk" id="mk" hidden>'));
  assert.match(meta(armada('id=' + sinFoto), 'og:image'), /portada\.jpg\?v=/, 'sin foto, las ultimas publicaciones');
});

test('el enlace con etiqueta (?de=x4) es otra direccion para X; la de Google no cambia', () => {
  const t = armada('de=x4');
  assert.equal(meta(t, 'og:url'), mercado.MK() + '/?de=x4');
  assert.ok(t.includes(`<link rel="canonical" href="${mercado.MK()}/">`));
  assert.equal(meta(armada(`id=${bici}&de=x5`), 'og:url'), `${mercado.MK()}/?id=${bici}&amp;de=x5`);
  assert.equal(meta(armada('de="><script>'), 'og:url'), mercado.MK() + '/');
});

test('la foto de una oculta, una borrada o una que no existe no se da', () => {
  assert.match(String(mercado.fotoVista(bici)), /1-aaaabbbbccccdddd\.webp$/);
  for (const id of [oculta, borrada, sinFoto, 99999, 'x', null]) assert.equal(mercado.fotoVista(id), null, String(id));
});

async function pedir(ruta) {
  const u = new URL('http://x' + ruta); let salida = null;
  await vistas.handle({ method: 'GET' }, { writeHead() {}, end() {} }, u.pathname, u, { send: (res, code, tipo, cuerpo) => { salida = { code, tipo, cuerpo }; return true; } });
  return salida;
}
test('el chat le pide la pagina sin armar al dominio del Marketplace, y no da vueltas', async () => {
  const pedidos = [], antes = globalThis.fetch;
  globalThis.fetch = async (d) => { pedidos.push(String(d)); return { ok: true, status: 200, text: async () => plantilla }; };
  try {
    assert.equal((await pedir('/puente/vista/pagina/marketplace?plantilla=1')).code, 502, 'su Caddy da entonces la de la web');
    assert.deepEqual(pedidos, [], 'para la plantilla no pide nada');
    const r = await pedir('/puente/vista/pagina/marketplace?id=' + bici);
    assert.deepEqual(pedidos, [mercado.MK() + '/?plantilla=1']);
    assert.equal(r.code, 200); assert.match(r.cuerpo, /articulo\.jpg\?id=/);
    assert.equal((await pedir('/puente/vista/articulo.jpg?id=' + oculta)).code, 404);
  } finally { globalThis.fetch = antes; }
});
