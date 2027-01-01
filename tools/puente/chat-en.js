'use strict';

// El chat en ingles (el dueño, 1/1/2027: "quiero que funcione para todo el ecosistema de cv chat entero, todas las partes"): los
// mensajes de los canales, traducidos para quien usa CV Chat en ingles. Los pide y los muestra haven/public/js/modules/
// cv-en-ingles.js; los escribe el mismo traductor que el foro (haven/src/foroTraductor.js), en el servidor.
//
//   GET /puente/api/chat-en?ids=1,2,3   (con la sesion del chat; hasta 60, primero los que mas importan)
//     -> { t: { id: texto en ingles }, faltan: [los que todavia no estan] }. Los que no estan en ninguno de los dos no hace falta
//        traducirlos (ya estan en ingles, son una foto...) o no son para esa persona
//
// Lo que alguien tiene a la vista se traduce en el momento, antes que nada. Ademas, el traductor va dejando listo lo ultimo de
// los canales abiertos, asi quien entra ya lo encuentra en ingles.
//
// Nunca: los mensajes privados (van cifrados: el servidor no los puede leer) ni los que se borran solos.

const tra = require('./traducciones.js');

let db, warn = console.warn;
const TIPO = 'h';          // (en cv_traducciones; 'm' son los del foro)
const MAX = 60;            // cuantos por pedido
const VALE = 90e3;         // un pedido deja de apurar si nadie lo repite (el chat lo repite mientras esta a la vista)
const ULTIMOS = 40, DIAS = 7; // lo que se deja listo de cada canal abierto

function setup(ctx) { ({ db, warn } = ctx); }

// ── Lo que se pide ───────────────────────────────────────────

const pedidos = new Map(); // id -> cuando se pidio (el orden es el de llegada: lo ultimo que se pidio va primero)
const SIRVE = "c.is_dm = 0 AND COALESCE(c.is_group, 0) = 0 AND COALESCE(c.is_forum, 0) = 0 AND COALESCE(m.burn_seconds, 0) = 0 AND m.destruct_at IS NULL";

// Los de esa lista que la persona puede leer (en un canal suyo; un administrador, en cualquiera), con su texto
function deEllos(user, ids) {
  const admin = !!(db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id) || {}).is_admin, esta = db.prepare('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?'), puede = new Map();
  return db.prepare(`SELECT m.id, m.channel_id, m.content FROM messages m JOIN channels c ON c.id = m.channel_id WHERE m.id IN (${ids.map(() => '?').join(',')}) AND ${SIRVE}`).all(...ids)
    .filter((m) => { if (!puede.has(m.channel_id)) puede.set(m.channel_id, admin || !!esta.get(m.channel_id, user.id)); return puede.get(m.channel_id); });
}
function mirar(user, ids) {
  const out = { t: {}, faltan: [] };
  if (!ids.length || !tra.hay(db)) return out;
  const filas = new Map(tra.enIngles(db, TIPO, deEllos(user, ids).map((m) => ({ id: m.id, title: '', content: m.content || '' }))).map((f) => [f.id, f]));
  for (const id of ids) {
    const f = filas.get(id);
    if (f && f.tr === 'si') out.t[id] = f.content;
    else if (f && f.tr === 'falta' && !noSalio(id)) out.faltan.push(id);
  }
  // (el ultimo que se anota es el primero que se traduce)
  const ahora = Date.now();
  for (const id of [...out.faltan].reverse()) { pedidos.delete(id); pedidos.set(id, ahora); }
  if (out.faltan.length) tra.apurar();
  return out;
}
// (uno que el traductor no pudo: queda como esta, y no se lo vuelve a pedir)
const noSalio = (id) => { const r = db.prepare(`SELECT texto, de FROM cv_traducciones WHERE tipo = '${TIPO}' AND id = ? AND idioma = 'en'`).get(id); return !!r && r.de === 'es' && r.texto == null; };

async function handle(req, res, p, u, h) {
  if (p !== '/puente/api/chat-en' || req.method !== 'GET') return false;
  const user = h.sessionUser(req);
  if (!user) return h.json(res, 401, { error: 'sin sesion' });
  const ids = [...new Set(String(u.searchParams.get('ids') || '').split(',').map((x) => parseInt(x, 10)).filter((x) => x > 0))].slice(0, MAX);
  return h.json(res, 200, mirar(user, ids));
}
