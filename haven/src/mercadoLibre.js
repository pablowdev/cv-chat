// CV Chat: los enlaces de Mercado Libre (el dueño, 11/12/2026). Su pagina no se deja leer desde el servidor (lo manda a
// una verificacion contra robots) y su API pide una clave, asi que la vista previa se arma con lo que dice el mismo
// enlace: el nombre del producto va en la direccion. Sin pedirle nada a Mercado Libre. La usan el chat
// (tools/puente/previas.js: la tarjeta de los mensajes) y el foro (foroWeb.js: tarjetaEnlace). Los meli.la (mas abajo)
// son la excepcion: el nombre sale de la pagina a la que llevan, que si se deja leer.
'use strict';

// Las siglas y unidades que en la direccion van en minuscula ("wd-black-sn850x-1tb")
const SIGLAS = new Set(['wd', 'ssd', 'hdd', 'nvme', 'usb', 'sata', 'rgb', 'led', 'ram', 'pc', 'tv', 'cpu', 'gpu', 'hd',
  'fhd', 'uhd', 'ps4', 'ps5', 'ddr3', 'ddr4', 'ddr5', 'm2', 'ups', 'lcd', 'oled', 'ips', 'gb', 'tb', 'mb', 'hdmi', 'vga',
  'nfc', 'gps', 'lte', 'ac', 'dc', 'xl', 'xxl']);
const MENORES = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'o', 'con', 'sin', 'para', 'por', 'en', 'a', 'al', 'x']);
const UNIDADES = { gb: 'GB', tb: 'TB', mb: 'MB', gbps: 'Gbps', mbps: 'Mbps', hz: 'Hz', khz: 'kHz', mhz: 'MHz', ghz: 'GHz',
  w: 'W', mah: 'mAh', mm: 'mm', cm: 'cm', m: 'm', kg: 'kg', g: 'g', v: 'V', ml: 'ml', l: 'L' };

const esDeMercadoLibre = (host) => /(^|\.)mercadoli(b|v)re\.com(\.[a-z]{2})?$/i.test(host);

// "disco-solido-interno-western-digital-wd-black-sn850x-1tb-negro" -> "Disco Solido Interno Western Digital WD Black
// SN850X 1TB Negro" (sin tildes: la direccion no las tiene)
function nombreDe(slug) {
  const palabras = String(slug).split('-').map((p) => { try { return decodeURIComponent(p); } catch { return p; } })
    .map((p) => p.trim()).filter((p) => p && /^[\p{L}\p{N}.+]+$/u.test(p));
  if (palabras.length < 2) return null;
  const nombre = palabras.map((p, i) => {
    const q = p.toLowerCase();
    const un = /^(\d+(?:[.,]\d+)?)([a-z]+)$/.exec(q);
    if (un && UNIDADES[un[2]]) return un[1] + UNIDADES[un[2]];
    if (SIGLAS.has(q) || (/\d/.test(q) && /[a-z]/.test(q))) return q.toUpperCase();
    if (i > 0 && MENORES.has(q)) return q;
    return q.charAt(0).toUpperCase() + q.slice(1);
  }).join(' ');
  return nombre.length > 160 ? nombre.slice(0, 157).replace(/\s+\S*$/, '') + '…' : nombre;
}

// La vista previa de un enlace de un producto de Mercado Libre, o null si no es uno:
//  - www.mercadolibre.com.ar/<nombre>/p/MLA123 (catalogo) y /<nombre>/up/MLAU123
//  - articulo.mercadolibre.com.ar/MLA-123-<nombre>-_JM (publicacion)
function tarjeta(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !esDeMercadoLibre(u.hostname)) return null;
  const catalogo = /^\/([^/]+)\/(?:p|up)\/[a-z]{3}u?\d+/i.exec(u.pathname);
  const publicacion = /^\/[a-z]{3}-?\d+-(.+?)(?:-_jm)?\/?$/i.exec(u.pathname);
  const slug = catalogo ? catalogo[1] : publicacion ? publicacion[1] : '';
  const title = slug ? nombreDe(slug) : null;
  if (!title) return null;
  return { kind: 'mercadolibre', title, description: null, image: null, siteName: 'Mercado Libre', accentColor: '#ffe600', url: u.href };
}

// ── meli.la, el acortador de Mercado Libre (lo que comparte su app; el dueño, 11/12/2026) ──
// El enlace no dice el producto. meli.la contesta con una redireccion a la pagina "social" del que lo compartio
// (/social/<nombre>?...&ref=...), que si se deja leer y lo nombra en sus etiquetas: twitter:title, y og:title con el
// precio al final, y la foto en og:image. O a la direccion del producto: el nombre sale de ahi (tarjeta), sin pedirla. Una lista o un perfil
// no es un producto: null, y la vista previa sigue como la de cualquier pagina. Lo usa src/routes/link-preview.js (con
// su limite y su regla de dominios); lo que contesta queda guardado (tools/puente/previas.js): una vez por enlace.
const MELI_LA = /^\/[A-Za-z0-9]{4,16}\/?$/;
function esMeliLa(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && u.hostname.toLowerCase() === 'meli.la' && !u.port && MELI_LA.test(u.pathname);
  } catch { return false; }
}

const ENTIDADES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
const entidades = (s) => String(s).replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6});/gi, (m, e) => {
  if (e[0] !== '#') return ENTIDADES[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  try { return String.fromCodePoint(n); } catch { return m; }
});
// El contenido de <meta property|name="<nombre>" content="..."> (en cualquier orden, comillas dobles o simples)
function etiqueta(html, nombre) {
  const tag = new RegExp(`<meta\\b[^>]{0,600}?\\b(?:property|name)\\s*=\\s*["']${nombre}["'][^>]{0,1200}>`, 'i').exec(html);
  const c = tag && /\bcontent\s*=\s*(?:"([^"]{0,1000})"|'([^']{0,1000})')/i.exec(tag[0]);
  return c ? entidades(c[1] !== undefined ? c[1] : c[2]).replace(/\s+/g, ' ').trim() : '';
}
// " - $ 43.690", " - R$ 1.234,56", " - U$S 100", " - S/ 99": el precio al final del og:title de un producto
const PRECIO = /\s+[-–]\s+[^\s\d]{1,4}\s?\d[\d.,]*\s*$/;
// El nombre del producto de la pagina social, o null si no muestra un producto (sin precio en el titulo)
function nombreDeLaPagina(html) {
  const og = etiqueta(html, 'og:title');
  if (!og || !PRECIO.test(og)) return null;
  const tw = etiqueta(html, 'twitter:title');
  const nombre = (tw && tw.length < og.length && og.startsWith(tw) ? tw : og.replace(PRECIO, '')).trim();
  if (nombre.length < 2) return null;
  return nombre.length > 160 ? nombre.slice(0, 157).replace(/\s+\S*$/, '') + '…' : nombre;
}
// El precio que muestra (el final del og:title: "$ 43.690"), o null
function precioDeLaPagina(html) {
  const m = PRECIO.exec(etiqueta(html, 'og:title'));
  const p = m ? m[0].replace(/^\s+[-–]\s+/, '').replace(/\s+/g, ' ').trim() : '';
  return /^[^\s\d<>"'&]{1,4} ?\d[\d.,]{0,14}$/.test(p) ? p : null;
}
// La foto del producto (og:image), solo si es una de las fotos de Mercado Libre (https://http2.mlstatic.com/...), o
// null. El chat y el foro la muestran por el proxy de fotos (src/mediaProxy.js): nadie la pide a Mercado Libre desde
// su navegador
const FOTO_ML = /^\/[\w\-./]{1,300}\.(?:webp|jpe?g|png)$/i;
function fotoDeLaPagina(html) {
  let u;
  try { u = new URL(etiqueta(html, 'og:image') || etiqueta(html, 'twitter:image')); } catch { return null; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password || u.search || u.hash) return null;
  return /(^|\.)mlstatic\.com$/i.test(u.hostname) && FOTO_ML.test(u.pathname) && !u.pathname.includes('..') ? u.href : null;
}

// El principio de la pagina: hasta </head> (ahi estan las etiquetas) o max bytes
async function principio(resp, max) {
  const lector = resp.body.getReader();
  const dec = new TextDecoder();
  let html = '', n = 0;
  try {
    while (n < max) {
      const { done, value } = await lector.read();
      if (done) break;
      n += value.length;
      const antes = html.length;
      html += dec.decode(value, { stream: true });
      if (html.slice(Math.max(0, antes - 8)).toLowerCase().includes('</head')) break;
    }
  } finally { lector.cancel().catch(() => {}); }
  return html;
}

const UA = 'Mozilla/5.0 (compatible; HavenBot/2.1; +https://github.com/ancsemi/Haven)';
async function resolverMeliLa(corto, ua, ms) {
  // 1) a donde lleva (sin seguir la redireccion)
  const r1 = await fetch(corto, { redirect: 'manual', signal: AbortSignal.timeout(ms), headers: { 'User-Agent': ua } });
  if (r1.body) r1.body.cancel().catch(() => {});
  const loc = r1.status >= 300 && r1.status < 400 ? r1.headers.get('location') : null;
  if (!loc) return null;
  let destino;
  try { destino = new URL(loc, corto); } catch { return null; }
  if (destino.protocol !== 'https:' || destino.port || !esDeMercadoLibre(destino.hostname)) return null;
  const directa = tarjeta(destino.href);
  if (directa) return directa;
  // 2) la pagina del que lo compartio: sus etiquetas, sin seguir otra redireccion (la de un perfil lleva a sus listas)
  if (!/^\/social\/[A-Za-z0-9_.-]{1,60}\/?$/.test(destino.pathname)) return null;
  const r2 = await fetch(destino.href, { redirect: 'manual', signal: AbortSignal.timeout(ms), headers: { 'User-Agent': ua, Accept: 'text/html' } });
  if (r2.status !== 200 || !/text\/html/i.test(r2.headers.get('content-type') || '')) {
    if (r2.body) r2.body.cancel().catch(() => {});
    return null;
  }
  const html = await principio(r2, 256 * 1024);
  const nombre = nombreDeLaPagina(html);
  if (!nombre) return null;
  return { kind: 'mercadolibre', title: nombre, price: precioDeLaPagina(html), description: null, image: fotoDeLaPagina(html), siteName: 'Mercado Libre', accentColor: '#ffe600', url: destino.href };
}
// La tarjeta de un meli.la (la misma de los productos, con url: el enlace como se pego, la foto y el precio si los
// muestra, y fetchedAt: cuando se miro), o null. Nunca falla; si el mismo enlace ya se esta buscando (el que escribe lo
// pide antes de mandarlo), espera a ese. tools/puente/previas.js vuelve a mirar el precio una vez por dia
const enCurso = new Map();
function deMeliLa(url, { ua = UA, ms = 6000 } = {}) {
  if (!esMeliLa(url)) return Promise.resolve(null);
  const u = new URL(url);
  const corto = 'https://meli.la' + u.pathname.replace(/\/$/, '');
  if (!enCurso.has(corto)) {
    const p = resolverMeliLa(corto, ua, ms).catch(() => null);
    enCurso.set(corto, p);
    p.finally(() => enCurso.delete(corto));
  }
  return enCurso.get(corto).then((d) => (d ? { ...d, url: u.href, fetchedAt: Date.now() } : null));
}

module.exports = { tarjeta, nombreDe, esMeliLa, deMeliLa, nombreDeLaPagina, precioDeLaPagina, fotoDeLaPagina };
