// La entrada de un juego que tiene su propia direccion (elastomania.circulovicioso.club, hanzi., worms.), para los buscadores
// y para compartirla: en castellano en / y en ingles en /?lang=en, cada una con su titulo, su texto y su tarjeta, y diciendo
// cual es la otra (canonical y hreflang). Es lo mismo que ya hacia CV Hotel (hotel.js, vistaPrevia). Adentro del chat, que es
// otra direccion, la pagina sale como siempre.
//   portada(req, html, { sub, nombre, imagen, es: { titulo, texto }, en: { titulo, texto } }) -> el html
// (sin en: el juego todavia no esta en ingles, asi que a los buscadores va solo la portada en castellano)
// La pagina del juego decide el idioma asi (su i18n): el que dice la direccion; si no, el elegido; si no, el del navegador. Los
// buscadores no dicen el suyo y arman la pagina con un navegador en ingles: por eso va data-idioma-base, para que / les quede en
// castellano.
'use strict';

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Estos se ofrecen a los buscadores como siempre, solo en castellano y sin sus datos (lo decidio el dueño, 2/1/2027). La gente ve la
// entrada en su idioma igual: /?lang=en anda, con noindex
const SOLO_CASTELLANO = new Set(['cs', 'worms', 'elastomania']);
// Lo que se reemplaza de la cabecera de la pagina
const VIEJAS = /[ \t]*<(?:title>[^<]*<\/title>|meta\s+(?:name="(?:description|twitter:[^"]*)"|property="og:[^"]*")[^>]*>|link\s+rel="canonical"[^>]*>)[ \t]*\r?\n?/gi;

function portada(req, html, t) {
  const cab = (req && req.headers) || {}, host = String(cab.host || '').toLowerCase().replace(/:\d+$/, '');
  if (!host.startsWith(t.sub + '.') || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return html;
  let q; try { q = new URL(req.url, 'http://x').searchParams; } catch { q = new URLSearchParams(); }
  const pide = q.get('lang'), lang = pide === 'es' || (pide === 'en' && t.en) ? pide : cab['accept-language'] ? '' : 'es';
  const callado = SOLO_CASTELLANO.has(t.sub), x = t[lang || 'es'], base = 'https://' + host, dir = { es: base + '/', en: base + '/?lang=en' }, url = dir[lang === 'en' ? 'en' : 'es'];
  // (og:url lleva la etiqueta del enlace, ?de=x4: si no, X muestra la tarjeta que ya tenia guardada. La canonica va sin ella)
  const de = q.get('de') || '', compartida = /^[\w.-]{1,40}$/.test(de) ? url + (url.includes('?') ? '&' : '?') + 'de=' + de : url;
  const imagen = /^https?:/.test(t.imagen) ? t.imagen : base + t.imagen;
  const datos = { '@context': 'https://schema.org', '@type': ['VideoGame', 'WebApplication'], name: t.nombre, url, description: x.texto, image: imagen, inLanguage: t.en ? ['es', 'en'] : ['es'],
    gamePlatform: 'Web browser', applicationCategory: 'GameApplication', operatingSystem: 'Any', offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
    publisher: { '@type': 'Organization', name: 'Círculo Vicioso', url: 'https://' + host.slice(t.sub.length + 1) + '/' } };
  const nueva = [
    `<title>${esc(x.titulo)}</title>`, `<meta name="description" content="${esc(x.texto)}">`, callado && lang === 'en' ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(url)}">`,
    ...(t.en && !callado ? [['es', dir.es], ['en', dir.en], ['x-default', dir.en]] : []).map(([l, u]) => `<link rel="alternate" hreflang="${l}" href="${esc(u)}">`),
    '<meta property="og:type" content="website">', `<meta property="og:site_name" content="${esc(t.nombre)}">`, `<meta property="og:locale" content="${lang === 'en' ? 'en_US' : 'es_AR'}">`,
    `<meta property="og:title" content="${esc(x.titulo)}">`, `<meta property="og:description" content="${esc(x.texto)}">`, `<meta property="og:url" content="${esc(compartida)}">`,
    `<meta property="og:image" content="${esc(imagen)}">`, '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">', '<meta name="twitter:card" content="summary_large_image">',
    ...(callado ? [] : [`<script type="application/ld+json">${JSON.stringify(datos).replace(/</g, '\\u003c')}</script>`]),
  ].join('\n');
  return html.replace(VIEJAS, '').replace(/<html\b[^>]*>/i, `<html lang="${lang || 'es'}"${lang ? ` data-idioma-base="${lang}"` : ''}>`).replace(/<\/head>/i, () => nueva + '\n</head>');
}

module.exports = { portada };
