// Las vistas previas de los enlaces, al instante (parte del puente). Haven las pide una por una
// recien cuando dibuja el mensaje (/api/link-preview, de a 3 a la vez) y las recuerda solo media
// hora en memoria: pasado ese rato, o despues de reiniciar, cada una volvia a buscarse en la pagina
// del enlace y la tarjeta aparecia un segundo despues que el mensaje. Ahora:
//
//  - Lo que contesta /api/link-preview se guarda en la base (puente_previas): 3 dias las tarjetas,
//    6 horas cuando no hay nada para mostrar, 1 hora las del foro (cambian con las respuestas), un
//    año las de Mercado Libre de los meli.la (el nombre no cambia y el foro las lee de aca; el precio se
//    vuelve a mirar una vez por dia: refrescar). Se contesta desde ahi sin preguntarle a Haven.
//  - Los mensajes que llegan (al abrir un canal o un hilo, y los nuevos) traen las tarjetas que ya
//    estan guardadas (puentePrevias): web/aviso.js las pone en la memoria de Haven antes de que
//    dibuje el mensaje, asi salen junto con el.
//  - Un enlace nuevo en un mensaje se busca en seguida (para los que lo vean despues). El que lo
//    escribe la pide mientras escribe (web/aviso.js), asi casi siempre ya esta cuando lo manda.
// Las del Marketplace no se guardan (muestran las ultimas publicaciones).

const http = require('http');

const DIA = 864e5;
const TTL = 3 * DIA, TTL_VACIA = 6 * 3600e3, TTL_FORO = 3600e3, TTL_ML = 365 * DIA;
const MAX_FILAS = 20000;
const URL_RE = /https?:\/\/[^\s<>()"'`]+/g;
let db = null, warn = () => {}, generateToken = null;
let qGet = null, qSet = null;
const buscando = new Set();

function setup(ctx) {
  ({ db, warn } = ctx);
  if (ctx.mercadoLibre) ml = ctx.mercadoLibre; // (las pruebas: el del repo)
  db.exec('CREATE TABLE IF NOT EXISTS puente_previas (url TEXT PRIMARY KEY, datos TEXT NOT NULL, vence INTEGER NOT NULL)');
  qGet = db.prepare('SELECT datos, vence FROM puente_previas WHERE url = ?');
  qSet = db.prepare('INSERT OR REPLACE INTO puente_previas (url, datos, vence) VALUES (?, ?, ?)');
  try { ({ generateToken } = require('/app/src/auth')); } catch (err) { warn('previas: sin auth de Haven:', err.message); }
  // Las vencidas se borran de vez en cuando (y si hay demasiadas, las mas viejas)
  const limpiar = () => {
    try {
      db.prepare('DELETE FROM puente_previas WHERE vence < ?').run(Date.now());
      const n = db.prepare('SELECT COUNT(*) n FROM puente_previas').get().n;
      if (n > MAX_FILAS) db.prepare('DELETE FROM puente_previas WHERE url IN (SELECT url FROM puente_previas ORDER BY vence LIMIT ?)').run(n - MAX_FILAS);
    } catch (err) { warn('previas: limpieza:', err.message); }
  };
  setTimeout(limpiar, 60e3).unref();
  setInterval(limpiar, 6 * 3600e3).unref();
  if (ctx.io) escuchar(ctx.io);
}

const vacia = (d) => !d || (!d.title && !d.description && !d.text);
const permitida = (url) => { try { return require('/app/src/automod').previewAllowed(url); } catch { return true; } };
// Los productos de Mercado Libre: con el nombre que dice el mismo enlace (/app/src/mercadoLibre.js; el dueño, 11/12/2026).
// Su pagina no se deja leer desde el servidor (lo de antes, "Mercado Libre" a secas, queda tapado) y asi nunca se le pide
let ml = null;
try { ml = require('/app/src/mercadoLibre'); } catch { /* una imagen sin ese archivo: como antes */ }
function guardada(url) {
  if (ml && ml.tarjeta) { try { const d = ml.tarjeta(url); if (d) return d; } catch { /* sigue como siempre */ } }
  if (!qGet) return null;
  try {
    const r = qGet.get(url);
    if (!r || r.vence < Date.now()) return null;
    return JSON.parse(r.datos);
  } catch { return null; }
}
function guardar(url, d) {
  if (!qSet || !url || url.length > 2000) return;
  let ttl = vacia(d) ? TTL_VACIA : d.kind === 'mercadolibre' ? TTL_ML : TTL;
  try { if (/^foro\./i.test(new URL(url).hostname)) ttl = Math.min(ttl, TTL_FORO); } catch { return; }
  try { qSet.run(url, JSON.stringify(d), Date.now() + ttl); } catch (err) { warn('previas:', err.message); }
}

// El precio de un producto de un meli.la cambia: una vez por dia se vuelve a mirar (fetchedAt, mercadoLibre.deMeliLa),
// despues de contestar con la guardada (la nueva queda para la proxima). Si no se puede, queda la de antes y se prueba
// al otro dia. Las guardadas antes de la foto y el precio (sin fetchedAt) se completan la primera vez que se ven
const refrescando = new Set();
function refrescar(url, d) {
  if (!ml || typeof ml.deMeliLa !== 'function' || !d || d.kind !== 'mercadolibre' || !ml.esMeliLa(url)) return;
  if ((d.fetchedAt && !d.price) || d.fetchedAt > Date.now() - DIA || refrescando.has(url) || refrescando.size >= 3) return;
  refrescando.add(url);
  ml.deMeliLa(url).then((n) => guardar(url, { ...(n || d), fetchedAt: Date.now() }))
    .catch((err) => warn('previas: meli.la:', err.message)).finally(() => refrescando.delete(url));
}

// /api/link-preview?url=... (haven/src/routes/link-preview.js, por vincular.js, vistaPrevia): si esta guardada (y
// vigente), se contesta desde aca y true. Si no, false, y sigue como siempre
function servir(res, url, user) {
  if (!url || !user) return false;
  const d = guardada(url);
  if (d && permitida(url)) {
    refrescar(url, d);
    const body = Buffer.from(JSON.stringify(d));
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
    res.end(body);
    return true;
  }
  return false;
}
// Lo que se contesta (la tarjeta, o que no hay nada para mostrar) queda guardado para la proxima vez. url: el enlace
// como se pidio
function contestada(url, d) {
  if (d && typeof d === 'object' && !d.error) guardar(url, d);
}

// Los enlaces de un texto, como los arma el navegador (a.href), que es como los busca Haven
function enlaces(texto) {
  const out = new Set();
  for (let m of String(texto || '').match(URL_RE) || []) {
    m = m.replace(/[.,;:!?*_~|>\]]+$/, '');
    try { out.add(new URL(m).href); } catch { /* no es una direccion */ }
    if (out.size >= 10) break;
  }
  return [...out];
}
function previasDe(mensajes) {
  const out = {};
  let n = 0;
  for (const m of mensajes) {
    if (!m || typeof m.content !== 'string' || m.content.indexOf('http') < 0) continue;
    for (const u of enlaces(m.content)) {
      if (u in out) continue;
      const d = guardada(u);
      if (d && permitida(u)) { out[u] = d; refrescar(u, d); if (++n >= 120) return out; }
    }
  }
  return n ? out : null;
}

// Un enlace nuevo se pide en seguida, por dentro, como si lo pidiera el que lo escribio
function buscar(mensaje) {
  if (!generateToken || !mensaje || !mensaje.user_id || typeof mensaje.content !== 'string') return;
  const nuevos = enlaces(mensaje.content).filter(u => !buscando.has(u) && !guardada(u) && !/\.(jpe?g|png|gif|webp)(\?|$)/i.test(u)).slice(0, 4);
  if (!nuevos.length) return;
  let token;
  try {
    const u = db.prepare('SELECT id, username, display_name, is_admin FROM users WHERE id = ?').get(mensaje.user_id);
    if (!u) return;
    token = generateToken({ id: u.id, username: u.username, isAdmin: !!u.is_admin, displayName: u.display_name || u.username });
  } catch { return; }
  for (const url of nuevos) {
    buscando.add(url);
    const r = http.get({ host: '127.0.0.1', port: process.env.PORT || 3000, path: '/api/link-preview?url=' + encodeURIComponent(url), headers: { Authorization: 'Bearer ' + token }, timeout: 15000 }, (resp) => { resp.resume(); resp.on('end', () => buscando.delete(url)); });
    r.on('error', () => buscando.delete(url));
    r.on('timeout', () => { r.destroy(); buscando.delete(url); });
  }
}

function escuchar(io) {
  // (el historial de un canal o de un hilo, a uno solo: previasDe, que llama sockets.js antes de que Haven lo mande)
  // Los mensajes nuevos, a todo el canal, cuando Haven (o el puente) los manda a la sala (sockets.js, alCanal)
  require('./sockets.js').difusion('previas', (room, event, payload) => {
    if ((event === 'new-message' || event === 'new-thread-message') && payload && payload.message && !payload.puentePrevias) {
      try {
        const p = previasDe([payload.message]);
        if (p) payload = { ...payload, puentePrevias: p };
        const m = payload.message;
        setImmediate(() => { try { buscar(m); } catch (err) { warn('previas:', err.message); } });
      } catch (err) { warn('previas:', err.message); }
    }
    return payload;
  });
}

module.exports = { setup, servir, contestada, enlaces, previasDe };
