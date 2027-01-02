'use strict';

// El chat en ingles (el dueño, 1/1/2027: "quiero que funcione para todo el ecosistema de cv chat entero, todas las partes"): los
// mensajes de los canales, traducidos para quien usa CV Chat en ingles y no lee castellano. Los muestra
// haven/public/js/modules/cv-en-ingles.js; los escribe el mismo traductor que el foro (haven/src/foroTraductor.js), en el
// servidor.
//
//  - Con el historial de un canal o de un hilo van los que ya estan traducidos (paraHistorial, desde sockets.js): el mensaje sale
//    en ingles de entrada. payload.cvEn = { t: { id: texto en ingles }, faltan: [los que todavia no estan] }
//  - Los que faltan y estan a la vista se piden, y pasan adelante de todo lo demas:
//      GET /puente/api/chat-en?ids=1,2,3   (con la sesion del chat; hasta 60, primero los que mas importan)
//        -> { t, faltan }. Los que no estan en ninguno de los dos no hace falta traducirlos (ya estan en ingles, son una foto...)
//    Apenas uno esta listo, a quien lo espera le llega por el socket: 'cv-en' { t: { id: texto } }
//  - El traductor va dejando listo lo ultimo de los canales abiertos, asi quien entra ya lo encuentra en ingles.
//  - Las descripciones de los canales van con el primer historial: cvEn.temas = { la descripcion: en ingles }
//  - La portada en ingles (ahora.js) muestra los mensajes que ya estan (enIngles).
//
// A quien: al que tiene el chat en ingles, si en su pais no se habla castellano y su navegador tampoco lo tiene entre sus idiomas
// (hay gente de la Argentina que usa el chat en ingles: a esa no se le traduce a su propia gente). Se cambia en Configuracion.
//
// Nunca: los mensajes privados (van cifrados: el servidor no los puede leer) ni los que se borran solos.

const tra = require('./traducciones.js');

let db, io = null, warn = console.warn, cerrados = () => require('./accesos.js').canalesCerrados();
const TIPO = 'h', TEMA = 't'; // (en cv_traducciones: un mensaje, la descripcion de un canal; 'm' son los mensajes del foro)
const MAX = 60;            // cuantos por pedido
const VALE = 90e3;         // un pedido deja de apurar si nadie lo repite (el chat lo repite mientras esta a la vista)
const ULTIMOS = 20, DIAS = 7; // lo que se deja listo de cada canal abierto

function setup(ctx) { ({ db, io, warn } = ctx); if (ctx.canalesCerrados) cerrados = ctx.canalesCerrados; }

// ── Lo que ya esta ───────────────────────────────────────────

const SIRVE = "c.is_dm = 0 AND COALESCE(c.is_group, 0) = 0 AND COALESCE(c.is_forum, 0) = 0 AND COALESCE(m.burn_seconds, 0) = 0 AND m.destruct_at IS NULL";

// Esos mensajes ({ id, content }) -> { t, faltan }. Uno que el traductor no pudo queda como esta, y no se lo pide de nuevo
function estado(filas) {
  const out = { t: {}, faltan: [] };
  if (!filas.length || !tra.hay(db)) return out;
  const hechas = tra.leer(db, TIPO, filas.map((m) => m.id));
  for (const m of filas) {
    const h = hechas.get(m.id), vale = h && h.huella === tra.huellaDe({ title: '', content: m.content });
    if (vale) { if (h.de === 'es' && h.texto != null) out.t[m.id] = h.texto; } else if (tra.esCastellano(m.content)) out.faltan.push(m.id);
  }
  return out;
}

// Esos mensajes en ingles, los que ya estan: Map id -> texto
function enIngles(ids) {
  const t = ids.length ? estado(db.prepare(`SELECT m.id, m.content FROM messages m JOIN channels c ON c.id = m.channel_id WHERE m.id IN (${ids.map(() => '?').join(',')}) AND ${SIRVE}`).all(...ids)).t : {};
  return new Map(Object.entries(t).map(([id, x]) => [Number(id), x]));
}

// Los canales abiertos a todos. Los que vienen de Discord figuran todos como privados: los cerrados de verdad los sabe
// accesos.js, los del candadito. Si todavia no lo sabe, solo los que no son privados
function abiertos(d) {
  let con = null;
  try { con = cerrados(); } catch { /* todavia no */ }
  return d.prepare('SELECT id, name, topic, COALESCE(is_private, 0) AS priv FROM channels WHERE is_dm = 0 AND COALESCE(is_group, 0) = 0 AND COALESCE(is_forum, 0) = 0').all().filter((c) => (con ? !con.has(c.id) : !c.priv));
}
const descripciones = (d) => abiertos(d).filter((c) => c.topic && c.topic.trim()).map((c) => ({ id: c.id, title: '', content: c.topic, fondo: `${SOBRE} It is the short description of the channel "${c.name}".` }));
function temasEn() {
  const out = {}, todas = descripciones(db), hechas = tra.hay(db) ? tra.leer(db, TEMA, todas.map((c) => c.id)) : new Map();
  for (const c of todas) { const h = hechas.get(c.id); if (h && h.de === 'es' && h.texto != null && h.huella === tra.huellaDe(c)) out[c.content] = h.texto; }
  return out;
}

// ── Con el historial ─────────────────────────────────────────

// auth.cvEn: 'si' (lo prendio en Configuracion), 'auto' (segun su pais y su navegador) o nada (el chat en castellano, o lo apago)
function leToca(socket) {
  if (socket.__cvEn === undefined) {
    const h = socket.handshake || {}, quiere = (h.auth || {}).cvEn;
    socket.__cvEn = quiere === 'si' || (quiere === 'auto' && !tra.leeCastellano({ headers: h.headers || {}, socket: { remoteAddress: h.address } }));
  }
  return socket.__cvEn;
}
// El historial de un canal o las respuestas de un hilo, ya armados para esa persona (puede leerlos) -> lo que va al lado, o null
function paraHistorial(socket, payload) {
  if (!leToca(socket)) return null;
  const out = delHistorial(socket, payload);
  // (con el primero, las descripciones de los canales)
  if (!socket.__cvTemas) { socket.__cvTemas = true; const temas = temasEn(); if (Object.keys(temas).length) out.temas = temas; }
  return out;
}
function delHistorial(socket, payload) {
  const mio = socket.user && socket.user.id, ms = payload.messages.filter((m) => m && Number.isInteger(m.id) && m.content && !m.burn_seconds && !m.destruct_at && m.user_id !== mio);
  const canal = ms.length ? db.prepare('SELECT c.is_dm, c.is_group, c.is_forum FROM messages m JOIN channels c ON c.id = m.channel_id WHERE m.id = ?').get(ms[0].id) : null;
  if (!canal || canal.is_dm || canal.is_group || canal.is_forum) return { t: {}, faltan: [] };
  const out = estado(ms);
  // (y a que contesta cada uno, si ya esta: la cita viene cortada, por eso va por su numero)
  const citas = [...new Set(ms.map((m) => m.replyContext && m.replyContext.id).filter((id) => Number.isInteger(id) && !out.t[id]))];
  if (citas.length && tra.hay(db)) for (const [id, h] of tra.leer(db, TIPO, citas)) if (h.de === 'es' && h.texto != null) out.t[id] = h.texto;
  return out;
}

// ── Lo que se pide ───────────────────────────────────────────

const pedidos = new Map(); // id -> { at, n } (cuando se pidio, y en que pedido: lo del ultimo va primero)
let cuantos = 0;
const esperan = new Map(); // id -> quienes, para avisarles apenas este

// Los de esa lista que la persona puede leer (en un canal suyo; un administrador, en cualquiera), con su texto
function deEllos(user, ids) {
  const admin = !!(db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id) || {}).is_admin, esta = db.prepare('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?'), puede = new Map();
  return db.prepare(`SELECT m.id, m.channel_id, m.content FROM messages m JOIN channels c ON c.id = m.channel_id WHERE m.id IN (${ids.map(() => '?').join(',')}) AND ${SIRVE}`).all(...ids)
    .filter((m) => { if (!puede.has(m.channel_id)) puede.set(m.channel_id, admin || !!esta.get(m.channel_id, user.id)); return puede.get(m.channel_id); });
}
function mirar(user, ids) {
  if (!ids.length) return { t: {}, faltan: [] };
  const orden = new Map(ids.map((id, i) => [id, i])), out = estado(deEllos(user, ids));
  out.faltan.sort((a, b) => orden.get(a) - orden.get(b));
  // (el ultimo que se anota es el primero que se traduce)
  const este = { at: Date.now(), n: ++cuantos };
  for (const id of [...out.faltan].reverse()) {
    pedidos.delete(id); pedidos.set(id, este);
    if (!esperan.has(id)) { if (esperan.size > 2000) esperan.delete(esperan.keys().next().value); esperan.set(id, new Set()); }
    esperan.get(id).add(user.id);
  }
  if (out.faltan.length) tra.apurar();
  return out;
}

async function handle(req, res, p, u, h) {
  if (p !== '/puente/api/chat-en' || req.method !== 'GET') return false;
  const user = h.sessionUser(req);
  if (!user) return h.json(res, 401, { error: 'sin sesion' });
  const ids = [...new Set(String(u.searchParams.get('ids') || '').split(',').map((x) => parseInt(x, 10)).filter((x) => x > 0))].slice(0, MAX);
  return h.json(res, 200, mirar(user, ids));
}

// ── Para el traductor ────────────────────────────────────────

const SOBRE = 'This is from the chat of Círculo Vicioso, an internet club from Argentina. It is written in informal Argentine Spanish, with slang, typos and jokes; members call each other "gordo" or "gordos" (dude, guys).';
const urgentes = () => { const corte = Date.now() - VALE; for (const [id, p] of pedidos) if (p.at < corte) pedidos.delete(id); return [...pedidos].reverse(); };
// Lo ultimo de los canales abiertos a todos que todavia no esta (o se edito), del mas nuevo al mas viejo. Canal por canal, con el
// indice de siempre (channel_id, created_at): un par de milisegundos en total
function ultimos(d) {
  const desde = new Date(Date.now() - DIAS * 86400e3).toISOString().replace('T', ' ').slice(0, 19);
  const q = d.prepare(`SELECT m.id FROM (SELECT id, edited_at, burn_seconds, destruct_at FROM messages WHERE channel_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT ${ULTIMOS}) m
    LEFT JOIN cv_traducciones t ON t.tipo = '${TIPO}' AND t.id = m.id AND t.idioma = 'en'
    WHERE COALESCE(m.burn_seconds, 0) = 0 AND m.destruct_at IS NULL AND (t.id IS NULL OR COALESCE(t.editado, '') <> COALESCE(m.edited_at, ''))`);
  return abiertos(d).flatMap((c) => q.all(c.id, desde).map((r) => r.id)).sort((a, b) => b - a);
}
const fuentes = [{
  tipo: TIPO,
  // (si se espera algo; con el numero de un pedido, si hay uno mas nuevo)
  urge: (n = 0) => urgentes().some(([, p]) => p.n > n),
  pendientes(d) {
    const ya = urgentes(), otros = ultimos(d).filter((id) => !pedidos.has(id));
    return [...ya.map(([id, p]) => ({ tipo: TIPO, id, tema: 0, urge: p.n })), ...otros.map((id) => ({ tipo: TIPO, id, tema: 0, despues: true }))];
  },
  preparar(d, { id }) {
    pedidos.delete(id); // (si no sale, no insiste)
    const m = d.prepare(`SELECT m.id, m.content, m.edited_at, m.reply_to, m.channel_id, m.thread_id, m.created_at FROM messages m JOIN channels c ON c.id = m.channel_id WHERE m.id = ? AND ${SIRVE}`).get(id);
    if (!m) return null;
    // Con que se entiende: el mensaje al que responde o, si no responde a ninguno, el de antes en el canal (hasta 15 minutos antes).
    // "Feliz año loco" solo salia "Happy year, dude"; con el de antes, "Happy New Year, dude"
    const a = m.reply_to ? d.prepare('SELECT content FROM messages WHERE id = ?').get(m.reply_to) : null;
    const b = a ? null : d.prepare(`SELECT m.content FROM messages m JOIN channels c ON c.id = m.channel_id WHERE m.channel_id = ? AND m.id < ? AND m.thread_id IS ? AND m.created_at >= datetime(?, '-15 minutes') AND ${SIRVE} ORDER BY m.id DESC LIMIT 1`).get(m.channel_id, id, m.thread_id, m.created_at);
    const con = a && a.content ? ` It is a reply to: "${tra.resumido(a.content, 100)}"` : b && tra.resumido(b.content || '', 100) ? ` The message before it: "${tra.resumido(b.content, 100)}"` : '';
    return tra.paraTraducir(d, TIPO, { id, title: '', content: m.content || '', editado: m.edited_at || null, fondo: SOBRE + con });
  },
  // Apenas esta: a quienes lo tienen a la vista
  hecho({ id }, r) {
    const quienes = esperan.get(id);
    esperan.delete(id);
    if (!quienes || !io || !r || r.texto == null) return;
    for (const s of io.of('/').sockets.values()) if (s.user && quienes.has(s.user.id)) s.emit('cv-en', { t: { [id]: r.texto } });
  },
  // (lo que ya no esta, o ahora se borra solo, se va tambien de las traducciones)
  vigentes: (d) => d.prepare(`SELECT t.id FROM cv_traducciones t JOIN messages m ON m.id = t.id JOIN channels c ON c.id = m.channel_id WHERE t.tipo = '${TIPO}' AND ${SIRVE}`).all().map((r) => r.id),
}, tra.fuente(TEMA, descripciones)];

module.exports = { setup, handle, paraHistorial, leToca, enIngles, fuentes, TIPO, _test: { mirar, pedidos, esperan, ultimos } };
