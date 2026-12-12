'use strict';

// CV Chat: las tarjetas de los enlaces de Mercado Libre (src/mercadoLibre.js), sin red: fetch falso
const assert = require('node:assert/strict');
const test = require('node:test');
const { tarjeta, esMeliLa, deMeliLa, nombreDeLaPagina, precioDeLaPagina, fotoDeLaPagina } = require('../src/mercadoLibre');

const PAGINA = (og, tw, extra = '') => `<!doctype html><html><head><title>x</title>
<meta property="og:title" content="${og}"/>${tw ? `<meta name="twitter:title" content="${tw}"/>` : ''}${extra}
<meta property="og:description" content="¡Mirá lo que encontré!"/></head><body>${'x'.repeat(5000)}</body></html>`;

function conFetch(respuestas, fn) {
  const original = globalThis.fetch;
  const pedidos = [];
  globalThis.fetch = async (url, op) => {
    pedidos.push({ url: String(url), redirect: op && op.redirect });
    const r = respuestas[String(url)];
    if (!r) throw new Error('sin red: ' + url);
    return new Response(r.body ?? null, { status: r.status, headers: r.headers || {} });
  };
  return Promise.resolve().then(() => fn(pedidos)).finally(() => { globalThis.fetch = original; });
}

test('los enlaces de productos llevan el nombre de su direccion', () => {
  const a = tarjeta('https://www.mercadolibre.com.ar/disco-solido-interno-western-digital-wd-black-sn850x-1tb-negro/p/MLA21604963');
  assert.equal(a.kind, 'mercadolibre');
  assert.equal(a.title, 'Disco Solido Interno Western Digital WD Black SN850X 1TB Negro');
  assert.equal(tarjeta('https://articulo.mercadolibre.com.ar/MLA-1234567890-disipador-de-calor-disco-m2-ssd-2280-nvme-_JM').title,
    'Disipador de Calor Disco M2 SSD 2280 NVME');
  assert.equal(tarjeta('https://listado.mercadolibre.com.ar/disco-ssd'), null);
  assert.equal(tarjeta('https://meli.la/1hunncE'), null);
  assert.equal(tarjeta('https://mercadolibre.com.ar.otro.test/x/p/MLA1'), null);
});

test('que es un meli.la', () => {
  assert.equal(esMeliLa('https://meli.la/1hunncE'), true);
  assert.equal(esMeliLa('http://meli.la/1hunncE/'), true);
  assert.equal(esMeliLa('https://meli.la/'), false);
  assert.equal(esMeliLa('https://meli.la/a/b'), false);
  assert.equal(esMeliLa('https://meli.la:444/1hunncE'), false);
  assert.equal(esMeliLa('https://meli.la.otro.test/1hunncE'), false);
  assert.equal(esMeliLa('https://x.meli.la/1hunncE'), false);
  assert.equal(esMeliLa('javascript:alert(1)'), false);
});

test('el nombre de la pagina social: solo si muestra un producto (con precio)', () => {
  assert.equal(nombreDeLaPagina(PAGINA('Afeitadora Eléctrica VGR V-325 Negro y azul - $ 43.690', 'Afeitadora Eléctrica VGR V-325 Negro y azul')),
    'Afeitadora Eléctrica VGR V-325 Negro y azul');
  // sin twitter:title, el og:title sin el precio; las entidades, decodificadas
  assert.equal(nombreDeLaPagina(PAGINA('Kit &quot;Pro&quot; Kid&#39;s &amp; Co - R$ 1.234,56', '')), 'Kit "Pro" Kid\'s & Co');
  assert.equal(nombreDeLaPagina(PAGINA('Mate Imperial - U$S 100', '')), 'Mate Imperial');
  // el content antes que el property, y con comillas simples
  assert.equal(nombreDeLaPagina(`<head><meta content='Termo Stanley 1L - $ 99.999' property='og:title'></head>`), 'Termo Stanley 1L');
  // una lista o un perfil (sin precio) no es un producto
  assert.equal(nombreDeLaPagina(PAGINA('TCG Pokémon', 'TCG Pokémon')), null);
  assert.equal(nombreDeLaPagina('<html><head></head></html>'), null);
  const largo = nombreDeLaPagina(PAGINA('Palabra '.repeat(40).trim() + ' - $ 1', ''));
  assert.ok(largo.length <= 160 && largo.endsWith('…'));
});

const FOTO = 'https://http2.mlstatic.com/D_NQ_NP_781043-MLA99501107520_112025-P.webp';
test('el precio y la foto de la pagina social', () => {
  assert.equal(precioDeLaPagina(PAGINA('Afeitadora VGR - $ 43.690', 'Afeitadora VGR')), '$ 43.690');
  assert.equal(precioDeLaPagina(PAGINA('Kit Pro - R$ 1.234,56', '')), 'R$ 1.234,56');
  assert.equal(precioDeLaPagina(PAGINA('Mate - U$S 100', '')), 'U$S 100');
  assert.equal(precioDeLaPagina(PAGINA('TCG Pokémon', 'TCG Pokémon')), null);
  assert.equal(precioDeLaPagina(PAGINA('Algo - &lt;b 100', '')), null);
  const conFoto = (u, p = 'og:image') => PAGINA('X - $ 1', 'X', `<meta property="${p}" content="${u}"/>`);
  assert.equal(fotoDeLaPagina(conFoto(FOTO)), FOTO);
  assert.equal(fotoDeLaPagina(conFoto(FOTO, 'twitter:image')), FOTO);
  // solo las fotos de Mercado Libre, por https y sin nada raro
  for (const u of ['http://http2.mlstatic.com/D_1.webp', 'https://mlstatic.com.otro.test/D_1.webp', 'https://otro.test/D_1.webp',
    'https://http2.mlstatic.com:8443/D_1.webp', 'https://http2.mlstatic.com/D_1.webp?x=1', 'https://http2.mlstatic.com/D_1.svg',
    'https://u:p@http2.mlstatic.com/D_1.webp', 'javascript:alert(1)', '']) {
    assert.equal(fotoDeLaPagina(conFoto(u)), null, u);
  }
  // (una direccion con /../ queda, ya resuelta, en las fotos de Mercado Libre)
  assert.equal(fotoDeLaPagina(conFoto('https://http2.mlstatic.com/a/../D_1.webp')), 'https://http2.mlstatic.com/D_1.webp');
  assert.equal(fotoDeLaPagina(PAGINA('X - $ 1', 'X')), null);
});

test('meli.la a la pagina social de un producto: su nombre, precio y foto, con el enlace como se pego', async () => {
  const social = 'https://www.mercadolibre.com.ar/social/chococuyano?matt_word=chococuyano&matt_tool=1&forceInApp=true&ref=abc';
  await conFetch({
    'https://meli.la/1hunncE': { status: 301, headers: { location: social } },
    [social]: { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGINA('Afeitadora VGR - $ 43.690', 'Afeitadora VGR', `<meta property="og:image" content="${FOTO}"/>`) },
  }, async (pedidos) => {
    const antes = Date.now();
    const { fetchedAt, ...d } = await deMeliLa('https://meli.la/1hunncE');
    assert.deepEqual(d, { kind: 'mercadolibre', title: 'Afeitadora VGR', price: '$ 43.690', description: null, image: FOTO, siteName: 'Mercado Libre', accentColor: '#ffe600', url: 'https://meli.la/1hunncE' });
    assert.ok(fetchedAt >= antes && fetchedAt <= Date.now());
    assert.deepEqual(pedidos.map((p) => p.redirect), ['manual', 'manual']);
  });
});

test('meli.la directo a un producto: el nombre de la direccion, sin pedirla', async () => {
  const producto = 'https://articulo.mercadolibre.com.ar/MLA-123456-termo-stanley-clasico-1-litro-_JM?matt_tool=1';
  await conFetch({ 'https://meli.la/2AbCdEf': { status: 302, headers: { location: producto } } }, async (pedidos) => {
    const d = await deMeliLa('https://meli.la/2AbCdEf');
    assert.equal(d.title, 'Termo Stanley Clasico 1 Litro');
    assert.equal(d.url, 'https://meli.la/2AbCdEf');
    assert.equal(d.price, undefined);
    assert.equal(d.image, null);
    assert.equal(typeof d.fetchedAt, 'number');
    assert.equal(pedidos.length, 1);
  });
});

test('meli.la que no es un producto, o que lleva a otro lado: null', async () => {
  const perfil = 'https://www.mercadolibre.com.mx/social/axeldonovan?matt_word=axeldonovan&matt_tool=1';
  const lista = 'https://www.mercadolivre.com.br/social/tw2026/lists/657f8f6f?matt_tool=1';
  await conFetch({
    'https://meli.la/1FZMRFY': { status: 301, headers: { location: perfil } },
    [perfil]: { status: 301, headers: { location: '/social/axeldonovan/lists' } },
    'https://meli.la/1BzQ4PU': { status: 301, headers: { location: lista } },
    'https://meli.la/afuera1': { status: 301, headers: { location: 'https://otro.test/social/x' } },
    'https://meli.la/vacio12': { status: 404, headers: {} },
    'https://meli.la/robot12': { status: 301, headers: { location: 'https://www.mercadolibre.com.ar/social/y' } },
    'https://www.mercadolibre.com.ar/social/y': { status: 302, headers: { location: 'https://www.mercadolibre.com.ar/gz/account-verification' } },
  }, async (pedidos) => {
    assert.equal(await deMeliLa('https://meli.la/1FZMRFY'), null);
    assert.equal(await deMeliLa('https://meli.la/1BzQ4PU'), null); // (una lista: ni se pide)
    assert.equal(await deMeliLa('https://meli.la/afuera1'), null);
    assert.equal(await deMeliLa('https://meli.la/vacio12'), null);
    assert.equal(await deMeliLa('https://meli.la/robot12'), null);
    assert.equal(await deMeliLa('https://meli.la/sinred1'), null); // (fetch falla: null, sin error)
    assert.equal(await deMeliLa('https://www.mercadolibre.com.ar/x/p/MLA1'), null); // (no es un meli.la: no se pide)
    assert.ok(!pedidos.some((p) => p.url.includes('/lists') || p.url.includes('otro.test') || p.url.includes('account-verification')));
  });
});

test('el mismo meli.la pedido dos veces a la vez se busca una sola vez', async () => {
  const social = 'https://www.mercadolibre.com.ar/social/z?ref=1';
  await conFetch({
    'https://meli.la/3XyZ123': { status: 301, headers: { location: social } },
    [social]: { status: 200, headers: { 'content-type': 'text/html' }, body: PAGINA('Mouse Logitech G203 - $ 25.000', 'Mouse Logitech G203') },
  }, async (pedidos) => {
    const [a, b] = await Promise.all([deMeliLa('https://meli.la/3XyZ123'), deMeliLa('https://meli.la/3XyZ123/')]);
    assert.equal(a.title, 'Mouse Logitech G203');
    assert.equal(b.title, 'Mouse Logitech G203');
    assert.equal(b.url, 'https://meli.la/3XyZ123/');
    assert.equal(pedidos.length, 2);
  });
});
