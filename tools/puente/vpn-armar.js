// Arma la tabla de redes de VPN (la usa geo.js: en Miembros, avisar que el lugar quizas no es el real) con las dos
// listas publicas de X4BNet (https://github.com/X4BNet/lists_vpn, que se rearman solas todos los dias): las redes de las
// VPN conocidas, y las de servidores (centros de datos: de ahi salen casi todas las VPN, y nadie navega desde uno).
// Corre aparte, como geo-armar.js, y deja en DIR:
//   vpn.bin    por cada tramo de IPv4: el comienzo y el final (uint32); primero los de VPN, despues los de servidores
//   vpn.json   { armado, vpn, servidores }   cuantos tramos hay de cada uno
// La primera vez se corre a mano; desde ahi geo.js la renueva una vez por semana. Solo se bajan las listas: las IP de la
// gente se buscan adentro del servidor (geo.js).
//   node vpn-armar.js [DIR] [vpn.txt servidores.txt]   (con dos archivos locales, para probar)
'use strict';
const fs = require('fs');
const path = require('path');

const LISTAS = ['vpn', 'datacenter'].map((x) => 'https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/' + x + '/ipv4.txt');
const TOPE = 8 * 1024 * 1024;

async function leer(origen) {
  if (!origen.startsWith('https:')) return fs.readFileSync(origen, 'utf8');
  const r = await fetch(origen, { headers: { 'User-Agent': 'cv-chat-geo' }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const t = await r.text();
  if (t.length > TOPE) throw new Error('la lista vino demasiado grande');
  return t;
}

// "1.2.3.0/24" por renglon -> [[comienzo, final], ...] en orden y sin pisarse. Lo que no es una red de IPv4 (o es mas
// ancha que un /8, que marcaria medio mundo) se saltea
function tramos(texto) {
  const todos = [];
  for (const l of String(texto).split('\n')) {
    const m = /^\s*(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?\s*$/.exec(l);
    if (!m) continue;
    const p = m.slice(1, 5).map(Number), largo = m[5] === undefined ? 32 : Number(m[5]);
    if (p.some((x) => x > 255) || largo < 8 || largo > 32) continue;
    const tam = 2 ** (32 - largo), ini = Math.floor((p[0] * 2 ** 24 + p[1] * 65536 + p[2] * 256 + p[3]) / tam) * tam;
    todos.push([ini, ini + tam - 1]);
  }
  todos.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [a, b] of todos) {
    const u = out[out.length - 1];
    if (u && a <= u[1] + 1) u[1] = Math.max(u[1], b); else out.push([a, b]);
  }
  return out;
}

// Las dos listas ya leidas -> los dos archivos. Una lista casi vacia, o que abarca demasiado, no pisa la que habia
function armar(dir, vpnTxt, servidoresTxt, minimo = 500) {
  const vpn = tramos(vpnTxt), servidores = tramos(servidoresTxt);
  for (const [nombre, l, max] of [['de VPN', vpn, 0.05], ['de servidores', servidores, 0.4]]) {
    if (l.length < minimo) throw new Error('la lista ' + nombre + ' vino casi vacia (' + l.length + ' redes)');
    const parte = l.reduce((n, [a, b]) => n + b - a + 1, 0) / 2 ** 32;
    if (parte > max) throw new Error('la lista ' + nombre + ' abarca demasiado (' + Math.round(parte * 100) + '% de internet)');
  }
  const b = Buffer.alloc((vpn.length + servidores.length) * 8);
  [...vpn, ...servidores].forEach(([x, y], i) => { b.writeUInt32BE(x, i * 8); b.writeUInt32BE(y, i * 8 + 4); });
  const datos = { armado: Date.now(), vpn: vpn.length, servidores: servidores.length };
  fs.mkdirSync(dir, { recursive: true });
  // vpn.json al final: geo.js compara los dos, y con uno viejo y otro nuevo no marca a nadie
  for (const [f, c] of [['vpn.bin', b], ['vpn.json', JSON.stringify(datos)]]) { fs.writeFileSync(path.join(dir, f + '.nuevo'), c); }
  for (const f of ['vpn.bin', 'vpn.json']) fs.renameSync(path.join(dir, f + '.nuevo'), path.join(dir, f));
  return datos;
}

module.exports = { tramos, armar };

if (require.main === module) {
  const dir = process.argv[2] || process.env.PUENTE_GEO_DIR || '/data/puente-geo', locales = process.argv.slice(3, 5);
  const fin = (m, codigo) => { if (process.send) process.send(m, () => process.exit(codigo)); else { console.log(JSON.stringify(m)); process.exit(codigo); } };
  Promise.all((locales.length === 2 ? locales : LISTAS).map(leer))
    .then(([v, s]) => fin({ ok: true, ...armar(dir, v, s, locales.length === 2 ? 1 : undefined) }, 0))
    .catch((err) => fin({ ok: false, error: err.message }, 1));
}
