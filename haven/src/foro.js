'use strict';

// CV Chat: el foro. Cada foro es un canal foro de Haven (is_forum): un tema es un mensaje del canal con su titulo y
// cada respuesta va en el hilo del tema. Aca se arma lo que muestra la portada del foro (los foros con sus numeros
// y los ultimos temas) y se encuentra adonde fue a parar algo del foro viejo (vBulletin) por su numero, con las
// tablas foro_viejo_* que deja tools/foro/importar.js. Solo lee.

const { utcStamp } = require('./socketHandlers/helpers');

// La ultima actividad de un tema: su respuesta mas nueva o, si no tiene, el tema (como el orden del foro de Haven)
const ACTIVIDAD = 'COALESCE((SELECT MAX(t.created_at) FROM messages t WHERE t.thread_id = m.id), m.created_at)';
const AUTOR = "COALESCE(m.persona_username, m.webhook_username, u.display_name, u.username, '[Deleted User]')";
const FOTO = 'COALESCE(m.persona_avatar, m.webhook_avatar, u.avatar)';

const fecha = (s) => (s && !String(s).endsWith('Z') ? utcStamp(s) : s);

// El titulo de un tema: el suyo o, si no tiene, su primera linea sin formato
function tituloDe(m) {
  if (m.title && String(m.title).trim()) return String(m.title).trim().slice(0, 200);
  const linea = String(m.content || '').split('\n').map((l) => l.trim()).find((l) => l && !/^\/uploads\//.test(l)) || '';
  const plano = linea.replace(/\[file:([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|__|~~|\|\||`+/g, '').replace(/\s+/g, ' ').trim();
  return plano.length > 120 ? plano.slice(0, 119) + '…' : plano;
}

// Unas lineas del tema, sin fotos ni marcas, para la lista
function resumenDe(content) {
  const s = String(content || '')
    .split('\n').filter((l) => !/^\s*\/uploads\/\S+\s*$/.test(l)).join(' ')
    .replace(/\[file:([^\]]*)\]\([^)]*\)/g, '📎 $1')
    .replace(/!?\[([^\]]*)\]\((?:https?:\/\/|\/)[^)]*\)/g, '$1')
    .replace(/^>\s?/gm, '').replace(/\*\*|__|~~|\|\||`+/g, '')
    .replace(/\s+/g, ' ').trim();
  return s.length > 180 ? s.slice(0, 179) + '…' : s;
}

// La primera foto del tema (una linea /uploads/... de una imagen), para la miniatura
function fotoDe(content) {
  const m = /(?:^|\n)\s*(\/uploads\/[^\s?#]+\.(?:jpe?g|png|gif|webp|avif))\s*(?:\n|$)/i.exec(String(content || ''));
  return m ? m[1] : null;
}

const tablaExiste = (db, nombre) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nombre);

// La portada: para cada foro (los canales que la persona puede ver), cuantos temas y respuestas tiene y lo ultimo
// que se escribio; y los temas con actividad mas reciente de todos esos foros.
function portada(db, canales, { recientes = 12 } = {}) {
  if (!canales.length) return { foros: [], recientes: [] };
  const ids = canales.map((c) => c.id);
  const ph = ids.map(() => '?').join(',');
  const temas = new Map(db.prepare(`SELECT channel_id, COUNT(*) AS n FROM messages WHERE channel_id IN (${ph}) AND thread_id IS NULL GROUP BY channel_id`).all(...ids).map((r) => [r.channel_id, r.n]));
  const respuestas = new Map(db.prepare(`SELECT channel_id, COUNT(*) AS n FROM messages WHERE channel_id IN (${ph}) AND thread_id IS NOT NULL GROUP BY channel_id`).all(...ids).map((r) => [r.channel_id, r.n]));
  const ultimoDe = db.prepare(`SELECT m.id, m.thread_id, m.created_at, ${AUTOR} AS autor FROM messages m LEFT JOIN users u ON u.id = m.user_id
    WHERE m.channel_id = ? ORDER BY m.created_at DESC, m.id DESC LIMIT 1`);
  const temaDe = db.prepare('SELECT id, title, content FROM messages WHERE id = ?');
  const foros = canales.map((c) => {
    const u = ultimoDe.get(c.id);
    let ultimo = null;
    if (u) {
      const t = temaDe.get(u.thread_id || u.id);
      ultimo = { id: u.id, tema: t ? t.id : u.id, titulo: t ? tituloDe(t) : '', autor: u.autor, fecha: fecha(u.created_at) };
    }
    return { code: c.code, nombre: c.name, descripcion: c.topic || '', temas: temas.get(c.id) || 0, respuestas: respuestas.get(c.id) || 0, ultimo };
  });
  const codigo = new Map(canales.map((c) => [c.id, c.code]));
  const filas = db.prepare(`SELECT * FROM (
      SELECT m.id, m.channel_id, m.title, m.content, m.created_at, m.nsfw, m.closed, m.tags, m.user_id, ${AUTOR} AS autor, ${FOTO} AS avatar,
             (SELECT COUNT(*) FROM messages t WHERE t.thread_id = m.id) AS respuestas, ${ACTIVIDAD} AS actividad
      FROM messages m LEFT JOIN users u ON u.id = m.user_id
      WHERE m.channel_id IN (${ph}) AND m.thread_id IS NULL)
    ORDER BY actividad DESC, id DESC LIMIT ?`).all(...ids, Math.max(1, Math.min(50, recientes)));
  const lista = filas.map((m) => ({
    id: m.id, code: codigo.get(m.channel_id), titulo: tituloDe(m), resumen: resumenDe(m.content), foto: fotoDe(m.content),
    autor: m.autor, avatar: m.avatar || null, user_id: m.user_id || null, respuestas: m.respuestas,
    nsfw: !!m.nsfw, cerrado: !!m.closed, creado: fecha(m.created_at), actividad: fecha(m.actividad),
  }));
  return { foros, recientes: lista };
}

// Adonde lleva algo del foro: un mensaje de aca (el tema o una respuesta, por su numero de mensaje), o algo del foro
// viejo por su numero (el de /node/123 o /forum/.../123-titulo; el ?p= de una respuesta) o un foro viejo por su nombre
// en la direccion. Da el foro, el tema y la respuesta de aca (un adjunto o una foto del foro viejo lleva a su mensaje
// y un foro, a su canal), o null si no esta.
function donde(db, { mensaje, nodo, foro } = {}) {
  const canalDe = db.prepare('SELECT id, code FROM channels WHERE id = ? AND is_forum = 1');
  const id = Number(mensaje);
  if (Number.isInteger(id) && id > 0) {
    const m = db.prepare('SELECT id, channel_id, thread_id FROM messages WHERE id = ?').get(id);
    const c = m && canalDe.get(m.channel_id);
    return c ? { canal: c.code, canalId: c.id, tema: m.thread_id || m.id, respuesta: m.thread_id ? m.id : null } : null;
  }
  if (!tablaExiste(db, 'foro_viejo_nodos')) return null;
  const n = Number(nodo);
  if (Number.isInteger(n) && n > 0) {
    let fila = db.prepare('SELECT nodeid, message_id FROM foro_viejo_nodos WHERE nodeid = ?').get(n);
    if (!fila && tablaExiste(db, 'foro_viejo_adjuntos')) {
      const a = db.prepare('SELECT padre FROM foro_viejo_adjuntos WHERE nodeid = ?').get(n);
      if (a) fila = db.prepare('SELECT nodeid, message_id FROM foro_viejo_nodos WHERE nodeid = ?').get(a.padre);
    }
    if (fila && fila.message_id) {
      const m = db.prepare('SELECT id, channel_id, thread_id FROM messages WHERE id = ?').get(fila.message_id);
      const c = m && canalDe.get(m.channel_id);
      if (c) return { canal: c.code, canalId: c.id, tema: m.thread_id || m.id, respuesta: m.thread_id ? m.id : null };
    }
    if (tablaExiste(db, 'foro_viejo_foros')) {
      const f = db.prepare('SELECT channel_id FROM foro_viejo_foros WHERE nodeid = ?').get(n);
      const c = f && canalDe.get(f.channel_id);
      if (c) return { canal: c.code, canalId: c.id, tema: null, respuesta: null };
    }
    return null;
  }
  // Un foro por su nombre en la direccion (/forum/.../gordoteca)
  if (typeof foro === 'string' && /^[a-z0-9-]{1,80}$/.test(foro) && tablaExiste(db, 'foro_viejo_foros')) {
    const f = db.prepare('SELECT channel_id FROM foro_viejo_foros WHERE urlident = ?').get(foro);
    const c = f && canalDe.get(f.channel_id);
    if (c) return { canal: c.code, canalId: c.id, tema: null, respuesta: null };
  }
  return null;
}

// ── Los me gusta y los votos del foro viejo de quien todavia no tiene cuenta ──
// Los de las cuentas unidas ya son me gusta y votos de verdad (forum_votes, reactions, poll_votes: los pone
// tools/foro/importar.js y los pasa la habilitacion de una cuenta). Los demas quedan en foro_viejo_megusta y
// foro_viejo_votos y se suman al mostrarlos: los me gusta de un tema, a su cuenta; los de una respuesta, como 👍 a nombre
// de esa persona (como las reacciones de Discord de src/ferryReactions.js); los votos, a su opcion de la encuesta.

// Si estan las tablas del foro viejo (se mira de nuevo cada minuto: aparecen al pasar el foro)
let tablasVistas = 0, hayTablas = false;
function conTablasViejas(db) {
  const ahora = Date.now();
  if (ahora - tablasVistas > 60000) {
    tablasVistas = ahora;
    hayTablas = tablaExiste(db, 'foro_viejo_megusta') && tablaExiste(db, 'foro_viejo_votos') && tablaExiste(db, 'foro_viejo_personas');
  }
  return hayTablas;
}

// De a 500 numeros por consulta (SQLite acepta hasta 999 parametros)
function enTandas(ids, fn) {
  const lista = [...new Set((ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  for (let i = 0; i < lista.length; i += 500) fn(lista.slice(i, i + 500));
}

// Los me gusta viejos sin cuenta: { temas } elige los de los temas (true) o los de las respuestas (false).
// -> Map(mensaje -> [{ id, nombre }])
function megustaViejos(db, ids, { temas }) {
  const out = new Map();
  if (!conTablasViejas(db)) return out;
  enTandas(ids, (parte) => {
    const filas = db.prepare(`SELECT g.message_id, g.de_userid, COALESCE(p.nombre, p.usuario) AS nombre
      FROM foro_viejo_megusta g JOIN messages m ON m.id = g.message_id LEFT JOIN foro_viejo_personas p ON p.userid = g.de_userid
      WHERE g.message_id IN (${parte.map(() => '?').join(',')}) AND m.thread_id IS ${temas ? '' : 'NOT '}NULL AND p.haven_user_id IS NULL
      ORDER BY g.fecha, g.reputationid`).all(...parte);
    for (const f of filas) {
      if (!out.has(f.message_id)) out.set(f.message_id, []);
      out.get(f.message_id).push({ id: f.de_userid, nombre: f.nombre || 'Alguien del foro' });
    }
  });
  return out;
}

// Cuantos me gusta viejos sin cuenta tiene cada tema -> Map(tema -> n) (src/forumVotes.js)
function megustaTemas(db, ids) {
  const out = new Map();
  for (const [id, lista] of megustaViejos(db, ids, { temas: true })) out.set(id, lista.length);
  return out;
}

// Los me gusta viejos sin cuenta de las respuestas, como reacciones 👍 en la lista de cada mensaje
// (src/ferryReactions.js: el historial de un canal y de un hilo, y lo que se manda al reaccionar)
function megustaEnReacciones(db, ids, reactionMap) {
  for (const [id, lista] of megustaViejos(db, ids, { temas: false })) {
    if (!reactionMap.has(id)) reactionMap.set(id, []);
    const r = reactionMap.get(id);
    for (const q of lista) r.push({ emoji: '👍', user_id: 'foro:' + q.id, username: q.nombre });
  }
  return reactionMap;
}

// Los votos viejos sin cuenta de las encuestas -> Map(mensaje -> [{ option_index, user_id, username }])
// (src/socketHandlers/messages.js: el historial y lo que se manda al votar)
function votosViejos(db, ids) {
  const out = new Map();
  if (!conTablasViejas(db)) return out;
  enTandas(ids, (parte) => {
    const filas = db.prepare(`SELECT v.message_id, v.opcion, v.userid, COALESCE(p.nombre, p.usuario) AS nombre
      FROM foro_viejo_votos v LEFT JOIN foro_viejo_personas p ON p.userid = v.userid
      WHERE v.message_id IN (${parte.map(() => '?').join(',')}) AND v.opcion IS NOT NULL AND p.haven_user_id IS NULL
      ORDER BY v.fecha, v.pollvoteid`).all(...parte);
    for (const f of filas) {
      if (!out.has(f.message_id)) out.set(f.message_id, []);
      out.get(f.message_id).push({ option_index: f.opcion, user_id: 'foro:' + f.userid, username: f.nombre || 'Alguien del foro' });
    }
  });
  return out;
}

module.exports = { portada, donde, tituloDe, resumenDe, fotoDe, ACTIVIDAD, megustaTemas, megustaEnReacciones, votosViejos };
