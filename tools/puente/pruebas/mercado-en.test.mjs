// El Marketplace en ingles (mercado.js y traducciones.js; el dueño, 1/1/2027): su pagina en /en, con las publicaciones
// traducidas y los precios a la inglesa, y lo que pide la pagina con su script. Lo guardado es siempre el original.
// Correr: node --test tools/puente/pruebas/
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
const guardar = require('../../../haven/src/foroTraduccion.js');
const db = baseDePrueba();
cuenta(db, 1, 'ana');
mercado.setup({ db, io: null, log() {}, warn() {} });
const ahora = Date.now(), DIA = 864e5, MK = mercado.MK();
const publicar = (titulo, descripcion, precio, mas = {}) => Number(db.prepare(`INSERT INTO puente_mercado (user_id, tipo, condicion, titulo, descripcion, precio, moneda, zona, fotos, creado, renovado, estado, oculta)
  VALUES (1, ?, ?, ?, ?, ?, 'ARS', 'CABA', ?, ?, ?, ?, ?)`).run(mas.tipo || 'producto', mas.tipo ? null : 'usado', titulo, descripcion, precio, JSON.stringify(mas.fotos || ['1-aaaabbbbccccdddd.webp']), ahora - (mas.hace || 0), ahora - (mas.hace || 0), mas.estado || 'activa', mas.oculta || 0).lastInsertRowid);
const bici = publicar('Bicicleta "todo terreno"', 'Casi sin uso, la vendo porque me mudo', 95000, { hace: DIA }), clases = publicar('Clases de batería', 'Doy clases a domicilio', null, { tipo: 'servicio', hace: 2 * DIA });
publicar('Escondida', 'no se ve', 10, { oculta: 1 });
const vieja = publicar('Vieja', 'hace mucho que está acá', 10, { hace: 100 * DIA }), vendida = publicar('Ya vendida', 'se vendió el lunes', 10, { estado: 'vendida' });

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-sitio-'));
execFileSync(process.execPath, [new URL('../../../deploy/sitio/fuente/armar.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), dir], { stdio: 'ignore' });
const es = fs.readFileSync(path.join(dir, 'marketplace.html'), 'utf8'), en = fs.readFileSync(path.join(dir, 'en', 'marketplace.html'), 'utf8');
fs.rmSync(dir, { recursive: true, force: true });
const armada = (q, ingles) => mercado.paginaWeb(ingles ? en : es, new URLSearchParams(q), ingles);
const enlace = (t, que) => (new RegExp(`<link rel="${que}" href="([^"]*)">`).exec(t) || [])[1];
const fuente = mercado.fuentes[0];
const traducir = (id, titulo, texto) => { const x = fuente.preparar(db, { id }); guardar.guardar(db, { tipo: 'k', id, de: 'es', huella: x.huella, titulo, texto, palabras: x.palabras }); };
const pedir = async (ruta) => {
  let r = null;
  await mercado.handle({ method: 'GET', headers: {} }, { setHeader() {} }, ruta.split('?')[0], new URL('https://x' + ruta), { webUser: () => null, allowedOrigin: () => true, json: (_, s, d) => { r = { s, d }; } });
  return r;
};

test('para traducir van las que se ven, con lo que el modelo tiene que saber', () => {
  assert.deepEqual(fuente.pendientes(db).map((x) => x.id), [bici, clases, vendida, vieja], 'primero las de hoy; la escondida, no');
  const x = fuente.preparar(db, { id: bici });
  assert.equal(x.title, 'Bicicleta "todo terreno"');
  assert.match(x.fondo, /classified ad.*Marketplace of Círculo Vicioso/);
});

test('sin traducir, la pagina en ingles muestra el original, lo dice y no se ofrece a los buscadores', () => {
  const t = armada('id=' + bici, true);
  assert.match(t, /<meta name="robots" content="noindex">/);
  assert.ok(!t.includes('hreflang'));
  assert.equal(enlace(t, 'canonical'), `${MK}/en?id=${bici}`);
  assert.ok(!armada('id=' + bici, false).includes('hreflang'), 'en castellano no se anuncia la que falta');
  assert.equal(mercado.listaEn(bici), false);
  assert.deepEqual(mercado.paraMapa(true), []);
});

test('traducida: el titulo, el texto, el precio y las direcciones de las dos', () => {
  traducir(bici, 'Mountain "all-terrain" bike', 'Almost unused, selling it because I am moving');
  const t = armada('id=' + bici, true), c = armada('id=' + bici, false);
  assert.ok(t.startsWith('<!DOCTYPE html>\n<html lang="en" data-otro="' + MK + '/?id=' + bici + '"'));
  assert.ok(t.includes('<h1 class="titulo-2" id="mk-i-titulo">Mountain &quot;all-terrain&quot; bike</h1>'));
  assert.ok(t.includes('id="mk-i-precio">AR$95,000</p>') && t.includes('Almost unused') && !t.includes('Casi sin uso') && !t.includes('noindex'));
  assert.match(t, /<meta name="description" content="AR\$95,000 · CABA · used\. /);
  for (const [x, yo] of [[t, '/en?id='], [c, '/?id=']]) {
    assert.equal(enlace(x, 'canonical'), MK + yo + bici);
    assert.equal(x.split('<link rel="canonical"').length, 2, 'una sola');
    assert.ok(x.includes(`hreflang="es" href="${MK}/?id=${bici}"`) && x.includes(`hreflang="en" href="${MK}/en?id=${bici}"`) && x.includes(`hreflang="x-default" href="${MK}/en?id=${bici}"`));
    assert.equal(x.split('hreflang="en"').length, 2, 'las de la lista, no');
  }
  assert.ok(c.includes('Bicicleta &quot;todo terreno&quot;') && c.includes('$95.000'), 'la de castellano, como siempre');
  assert.deepEqual(mercado.paraMapa(true).map((x) => x.loc), [`${MK}/en?id=${bici}`]);
  assert.deepEqual(fuente.pendientes(db).map((x) => x.id), [clases, vendida, vieja]);
});

test('la lista en ingles', () => {
  const t = armada('', true);
  assert.equal(enlace(t, 'canonical'), MK + '/en');
  assert.ok(t.includes(`<a href="/en?id=${bici}">`) && t.includes('Mountain &quot;all-terrain&quot; bike') && t.includes('AR$95,000'));
  assert.ok(t.includes('Price on request') && !t.includes('A convenir'));
  assert.match(t, /"name":"Círculo Vicioso Marketplace"/);
  assert.ok(!t.includes('Escondida') && !t.includes('Ya vendida'));
  assert.ok(armada('', false).includes(`<a href="/?id=${bici}">`));
});

test('lo que pide la pagina: en ingles con ?en=1, y se busca tambien en lo traducido', async () => {
  const l = await pedir('/puente/api/mercado/web/lista?en=1');
  assert.deepEqual(l.d.items.map((x) => [x.id, x.titulo, x.tr]), [[bici, 'Mountain "all-terrain" bike', 'si'], [clases, 'Clases de batería', 'falta']]);
  assert.equal(l.d.items[0].descripcion, undefined);
  assert.deepEqual((await pedir('/puente/api/mercado/web/lista?en=1&q=unused')).d.items.map((x) => x.id), [bici]);
  assert.deepEqual((await pedir('/puente/api/mercado/web/lista?en=1&q=mudo')).d.items.map((x) => x.id), [bici], 'en el original tambien');
  assert.deepEqual((await pedir('/puente/api/mercado/web/lista?q=unused')).d.items, [], 'en castellano, solo en el original');
  const i = (await pedir(`/puente/api/mercado/web/item?en=1&id=${bici}`)).d.item;
  assert.deepEqual([i.titulo, i.descripcion, i.tr], ['Mountain "all-terrain" bike', 'Almost unused, selling it because I am moving', 'si']);
  assert.equal((await pedir(`/puente/api/mercado/web/item?id=${bici}`)).d.item.tr, undefined);
  assert.equal(mercado.ultimas(1, true)[0].url, `${MK}/en?id=${bici}`);
  assert.equal(mercado.ultimas(1)[0].titulo, 'Bicicleta "todo terreno"');
});

test('las vencidas, abajo y aparte, tambien en ingles; a los buscadores siguen sin ofrecerse', async () => {
  traducir(vieja, 'Old thing', 'It has been here for ages');
  assert.deepEqual((await pedir('/puente/api/mercado/web/lista?en=1&ver=vencidas')).d.items.map((x) => [x.id, x.titulo, x.tr]), [[vieja, 'Old thing', 'si']]);
  assert.deepEqual((await pedir('/puente/api/mercado/web/lista?ver=vencidas')).d.items.map((x) => x.titulo), ['Vieja']);
  assert.match(armada('id=' + vieja, true), /noindex/);
  assert.ok(!mercado.paraMapa(true).some((x) => x.loc.endsWith('=' + vieja)));
});

test('si la editan, vuelve a faltar', () => {
  db.prepare("UPDATE puente_mercado SET descripcion = 'Con una rueda pinchada' WHERE id = ?").run(bici);
  assert.ok(fuente.pendientes(db).some((x) => x.id === bici));
  assert.match(armada('id=' + bici, true), /noindex/);
});

test('a quien entra con el navegador en ingles se lo lleva a la pagina en ingles, y la arma con la plantilla en ingles', async () => {
  const vistas = require('../vistas.js');
  vistas.setup({ db, log() {}, warn() {}, publicUrl: process.env.PUBLIC_URL });
  const ver = async (ruta, cabezas = {}) => {
    const u = new URL('http://x' + ruta); let salida = null;
    await vistas.handle({ method: 'GET', headers: { 'user-agent': 'Mozilla/5.0 Chrome/140', ...cabezas }, socket: {} }, { writeHead(s, h) { salida = { code: s, a: h.Location }; }, end() {} }, u.pathname, u, { send: (res, code, tipo, cuerpo, h) => { salida = { code, cuerpo, h }; return true; } });
    return salida;
  };
  const antes = globalThis.fetch, pedidos = [];
  globalThis.fetch = async (d) => { pedidos.push(String(d)); return { ok: true, status: 200, text: async () => (String(d).includes('/en/') ? en : es) }; };
  const INGLES = { 'accept-language': 'en-US,en;q=0.9' }, CASTELLANO = { 'accept-language': 'es-AR' };
  try {
    traducir(clases, 'Drum lessons', 'I teach at your place');
    assert.deepEqual(await ver('/puente/vista/pagina/marketplace?id=' + clases, INGLES), { code: 302, a: `${MK}/en?id=${clases}` });
    assert.equal((await ver('/puente/vista/pagina/marketplace?id=' + bici, INGLES)).code, 200, 'la que no esta traducida queda en castellano');
    assert.deepEqual(await ver('/puente/vista/pagina/en/marketplace?id=' + clases, CASTELLANO), { code: 302, a: `${MK}/?id=${clases}` });
    const r = await ver('/puente/vista/pagina/en/marketplace?id=' + clases, INGLES);
    assert.equal(r.code, 200); assert.ok(r.cuerpo.includes('Drum lessons') && r.cuerpo.includes('Price on request') && r.cuerpo.includes('<html lang="en"')); assert.equal(r.h['Content-Language'], 'en');
    assert.ok(pedidos.some((d) => d.endsWith('/en/marketplace.html')));
    const mapa = (await ver('/puente/vista/sitemap-marketplace.xml')).cuerpo;
    assert.ok(mapa.includes(`<loc>${MK}/en</loc>`) && mapa.includes(`<loc>${MK}/en?id=${clases}</loc>`) && !mapa.includes(`<loc>${MK}/en?id=${bici}</loc>`));
  } finally { globalThis.fetch = antes; }
});

test('la portada en ingles (/puente/api/ahora?en=1): los titulos traducidos, y sin el parametro los de siempre', async () => {
  const ahoraJs = require('../ahora.js');
  const ver = async (ruta) => { let r = null; await ahoraJs.handle({ method: 'GET', headers: {} }, { setHeader() {} }, '/puente/api/ahora', new URL('https://x' + ruta), { db, io: { of: () => ({ sockets: new Map() }) }, warn() {}, publicUrl: process.env.PUBLIC_URL, json: (_, s, d) => { r = d; } }); return r.mercado; };
  const es_ = await ver('/puente/api/ahora'), en_ = await ver('/puente/api/ahora?en=1');
  const una = (l) => l.find((x) => x.url.includes('id=' + clases));
  assert.equal(una(es_).titulo, 'Clases de batería'); assert.equal(una(es_).url, `${MK}/?id=${clases}`);
  assert.equal(una(en_).titulo, 'Drum lessons'); assert.equal(una(en_).url, `${MK}/en?id=${clases}`);
  assert.equal(en_.find((x) => x.url.includes('id=' + bici)).titulo, 'Bicicleta "todo terreno"', 'la que falta, como es');
});
