// CV Chat: los enlaces de Mercado Libre (el dueño, 11/12/2026). Su pagina no se deja leer desde el servidor (lo manda a
// una verificacion contra robots) y su API pide una clave, asi que la vista previa se arma con lo que dice el mismo
// enlace: el nombre del producto va en la direccion. Sin pedirle nada a Mercado Libre. La usan el chat
// (tools/puente/previas.js: la tarjeta de los mensajes) y el foro (foroWeb.js: tarjetaEnlace).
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

module.exports = { tarjeta, nombreDe };
