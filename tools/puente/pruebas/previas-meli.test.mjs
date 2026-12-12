// Las tarjetas de los meli.la guardadas en puente_previas (previas.js): el precio se vuelve a mirar una vez por dia,
// despues de contestar con la guardada; si no se puede, queda la de antes. Sin red: fetch falso
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const previas = require('../previas.js');
const mercadoLibre = require('../../../haven/src/mercadoLibre.js');

const DIA = 864e5;
const db = baseDePrueba();
previas.setup({ db, warn: () => {}, mercadoLibre });

const FOTO = 'https://http2.mlstatic.com/D_NQ_NP_781043-MLA99501107520_112025-P.webp';
const PAGINA = (precio) => `<html><head><meta property="og:title" content="Afeitadora VGR - ${precio}"/>
<meta name="twitter:title" content="Afeitadora VGR"/><meta property="og:image" content="${FOTO}"/></head><body></body></html>`;

let precio = '$ 43.690', pedidos = 0, sinRed = false;
const original = globalThis.fetch;
globalThis.fetch = async (url) => {
  pedidos++;
  if (sinRed) throw new Error('sin red');
  const u = String(url);
  if (u.startsWith('https://meli.la/')) return new Response(null, { status: 301, headers: { location: 'https://www.mercadolibre.com.ar/social/z?ref=' + u.slice(16) } });
  if (u.startsWith('https://www.mercadolibre.com.ar/social/z')) return new Response(PAGINA(precio), { status: 200, headers: { 'content-type': 'text/html' } });
  throw new Error('sin red: ' + u);
};
test.after(() => { globalThis.fetch = original; });

const guardar = (url, d, vence = Date.now() + 365 * DIA) => db.prepare('INSERT OR REPLACE INTO puente_previas (url, datos, vence) VALUES (?, ?, ?)').run(url, JSON.stringify(d), vence);
const fila = (url) => { const r = db.prepare('SELECT datos, vence FROM puente_previas WHERE url = ?').get(url); return r && { ...JSON.parse(r.datos), vence: r.vence }; };
function pedir(url) {
  const res = { writeHead() {}, end(b) { this.cuerpo = JSON.parse(String(b)); } };
  const servida = previas.servir(res, url, { id: 1 });
  return servida ? res.cuerpo : null;
}
async function hasta(fn) {
  for (let i = 0; i < 200; i++) { if (fn()) return; await new Promise((r) => setTimeout(r, 5)); }
  throw new Error('no paso');
}
const tarjeta = (url, o) => ({ kind: 'mercadolibre', title: 'Afeitadora VGR', description: null, image: FOTO, siteName: 'Mercado Libre', accentColor: '#ffe600', url, ...o });

test('una tarjeta de mas de un dia: se contesta la guardada y despues se guarda la nueva, por un año', async () => {
  const url = 'https://meli.la/1hunncE';
  guardar(url, tarjeta(url, { price: '$ 40.000', fetchedAt: Date.now() - 2 * DIA }));
  pedidos = 0;
  assert.equal(pedir(url).price, '$ 40.000');
  await hasta(() => fila(url).price === '$ 43.690');
  const f = fila(url);
  assert.equal(f.image, FOTO);
  assert.equal(f.url, url);
  assert.ok(f.fetchedAt > Date.now() - 60e3);
  assert.ok(f.vence > Date.now() + 364 * DIA);
  assert.equal(pedidos, 2);
  // ya mirada hoy: no se vuelve a pedir
  assert.equal(pedir(url).price, '$ 43.690');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(pedidos, 2);
});

test('si no se puede mirar, queda la de antes y se prueba al otro dia', async () => {
  const url = 'https://meli.la/2AbCdEf';
  guardar(url, tarjeta(url, { price: '$ 40.000', fetchedAt: Date.now() - 2 * DIA }));
  sinRed = true; pedidos = 0;
  try {
    assert.equal(pedir(url).price, '$ 40.000');
    await hasta(() => fila(url).fetchedAt > Date.now() - 60e3);
    assert.equal(fila(url).price, '$ 40.000');
    assert.equal(fila(url).title, 'Afeitadora VGR');
    assert.equal(pedir(url).price, '$ 40.000');
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(pedidos, 1);
  } finally { sinRed = false; }
});

test('las guardadas antes de la foto y el precio se completan la primera vez que se ven (tambien en un historial)', async () => {
  const url = 'https://meli.la/3XyZ123';
  guardar(url, { kind: 'mercadolibre', title: 'Afeitadora VGR', description: null, image: null, siteName: 'Mercado Libre', accentColor: '#ffe600', url });
  precio = '$ 45.000'; pedidos = 0;
  const p = previas.previasDe([{ content: 'Miren esto ' + url }]);
  assert.equal(p[url].title, 'Afeitadora VGR');
  await hasta(() => fila(url).price === '$ 45.000');
  assert.equal(fila(url).image, FOTO);
  assert.equal(pedidos, 2);
});

test('sin precio ya mirada, de otro sitio o un enlace comun de Mercado Libre: no se pide nada', async () => {
  pedidos = 0;
  const directa = 'https://meli.la/4AbCdEf';
  guardar(directa, { kind: 'mercadolibre', title: 'Termo Stanley', description: null, image: null, siteName: 'Mercado Libre', accentColor: '#ffe600', url: directa, fetchedAt: Date.now() - 30 * DIA });
  assert.equal(pedir(directa).title, 'Termo Stanley');
  const otra = 'https://otro.test/nota';
  guardar(otra, { title: 'Una nota', description: 'x', fetchedAt: 1 }, Date.now() + DIA);
  assert.equal(pedir(otra).title, 'Una nota');
  assert.equal(pedir('https://www.mercadolibre.com.ar/termo-stanley-clasico-1-litro/p/MLA123').title, 'Termo Stanley Clasico 1 Litro');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(pedidos, 0);
});
