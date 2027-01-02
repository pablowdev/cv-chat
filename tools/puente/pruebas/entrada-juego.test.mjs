// La entrada de un juego en su propia direccion, para los buscadores (entrada-juego.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { portada } = createRequire(import.meta.url)('../entrada-juego.js');

const PAGINA = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<base href="/puente/dados/">
<meta name="viewport" content="width=device-width">
<meta name="description" content="la de antes">
<meta property="og:title" content="la de antes">
<meta property="og:image" content="https://x/y.jpg" />
<meta name="twitter:card" content="summary">
<title>Dados · Círculo Vicioso</title>
<link rel="stylesheet" href="dados.css?v=6">
</head>
<body><div id="juego"></div></body>
</html>`;
const T = { sub: 'dados', nombre: 'Dados', imagen: '/puente/tapas/dados.jpg?v=1', es: { titulo: 'Dados: jugá gratis', texto: 'Tirá los "dados" & ganá.' }, en: { titulo: 'Dice: play free', texto: 'Roll the "dice" & win.' } };
const pide = (url, mas = {}) => ({ url, headers: { host: 'dados.ejemplo.club', 'accept-language': 'es-AR,es;q=0.9', ...mas } });

test('adentro del chat, la pagina como siempre', () => {
  assert.equal(portada(pide('/puente/dados/index.html', { host: 'chat.ejemplo.club' }), PAGINA, T), PAGINA);
  assert.equal(portada(pide('/', { host: 'dados.ejemplo.club"><script>' }), PAGINA, T), PAGINA);
});

test('a una persona, sin idioma en la direccion: la cabecera en castellano, y el idioma lo decide la pagina', () => {
  const h = portada(pide('/puente/dados/index.html'), PAGINA, T);
  assert.match(h, /<html lang="es">/);
  assert.match(h, /<title>Dados: jugá gratis<\/title>/);
  assert.match(h, /<link rel="canonical" href="https:\/\/dados\.ejemplo\.club\/">/);
  assert.ok(!h.includes('la de antes') && !h.includes('https://x/y.jpg'), 'lo de antes, afuera');
  assert.equal((h.match(/<title>/g) || []).length, 1);
  assert.match(h, /content="Tirá los &quot;dados&quot; &amp; ganá\."/);
  assert.ok(h.includes('<base href="/puente/dados/">') && h.includes('dados.css?v=6') && h.includes('<div id="juego"></div>'), 'lo demas queda');
});

test('a un buscador (no dice su idioma), / en castellano', () => {
  const h = portada({ url: '/puente/dados/index.html', headers: { host: 'dados.ejemplo.club' } }, PAGINA, T);
  assert.match(h, /<html lang="es" data-idioma-base="es">/);
});

test('en ingles, con su direccion y cual es la otra', () => {
  const h = portada(pide('/puente/dados/index.html?lang=en'), PAGINA, T);
  assert.match(h, /<html lang="en" data-idioma-base="en">/);
  assert.match(h, /<title>Dice: play free<\/title>/);
  assert.match(h, /rel="canonical" href="https:\/\/dados\.ejemplo\.club\/\?lang=en"/);
  assert.deepEqual([...h.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]), [['es', 'https://dados.ejemplo.club/'], ['en', 'https://dados.ejemplo.club/?lang=en'], ['x-default', 'https://dados.ejemplo.club/?lang=en']]);
  const d = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(h)[1]);
  assert.equal(d.name, 'Dados'); assert.equal(d.image, 'https://dados.ejemplo.club/puente/tapas/dados.jpg?v=1'); assert.equal(d.publisher.url, 'https://ejemplo.club/');
});

test('un juego que no esta en ingles: una sola direccion, en castellano', () => {
  const { en: _sin, ...solo } = T, h = portada(pide('/puente/dados/index.html?lang=en'), PAGINA, solo);
  assert.match(h, /<html lang="es">/); assert.match(h, /<title>Dados: jugá gratis<\/title>/);
  assert.match(h, /rel="canonical" href="https:\/\/dados\.ejemplo\.club\/"/); assert.ok(!h.includes('hreflang'));
  assert.deepEqual(JSON.parse(/ld\+json">(.*?)<\/script>/.exec(h)[1]).inLanguage, ['es']);
});

test('los que van solo en castellano: la gente ve la entrada en su idioma, y a los buscadores no se les ofrece la otra ni los datos', () => {
  for (const sub of ['cs', 'worms', 'elastomania']) {
    const t = { ...T, sub }, host = sub + '.ejemplo.club', buscador = (url) => portada({ url, headers: { host } }, PAGINA, t);
    const es = buscador('/');
    assert.match(es, /<html lang="es" data-idioma-base="es">/); assert.match(es, /<title>Dados: jugá gratis<\/title>/);
    assert.ok(es.includes(`rel="canonical" href="https://${host}/"`) && !/hreflang|ld\+json|noindex/.test(es), sub);
    const en = buscador('/?lang=en');
    assert.match(en, /<html lang="en" data-idioma-base="en">/); assert.match(en, /<title>Dice: play free<\/title>/);
    assert.ok(en.includes('<meta name="robots" content="noindex">') && !/hreflang|ld\+json|canonical/.test(en), sub);
    assert.match(portada(pide('/', { host, 'accept-language': 'en-US' }), PAGINA, t), /<html lang="es">/, 'a la gente, el idioma lo decide la pagina');
  }
});

test('la etiqueta del enlace va en og:url, nunca en la canonica', () => {
  const h = portada(pide('/puente/dados/index.html?lang=en&de=x4'), PAGINA, T);
  assert.match(h, /og:url" content="https:\/\/dados\.ejemplo\.club\/\?lang=en&amp;de=x4"/);
  assert.match(h, /rel="canonical" href="https:\/\/dados\.ejemplo\.club\/\?lang=en"/);
  assert.match(portada(pide('/puente/dados/index.html?de="><b>'), PAGINA, T), /og:url" content="https:\/\/dados\.ejemplo\.club\/"/);
});
