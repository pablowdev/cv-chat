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

// ── Las cuentas del foro viejo ──
// Quien escribio en el foro viejo y no tiene cuenta de CV Chat queda "dormido" (foro_viejo_personas sin
// haven_user_id): sus mensajes se ven con su nombre y su foto del foro y no cuenta como usuario del chat. Cuando
// vuelve con su mail del foro y lo comprueba (un codigo: tools/puente/clave.js), o confirma ese mismo mail en una
// cuenta de CV Chat (tools/puente/email.js), o lo une un administrador, se "habilita": todo lo suyo pasa a esa cuenta.

const normal = (s) => String(s || '').normalize('NFKC').trim().toLowerCase();

// Una persona dormida por su mail o su nombre del foro (usuario o nombre para mostrar), o null. Solo si hay una sola
// asi y tiene mail (para mandarle el codigo).
function durmiente(db, dato) {
  if (!tablaExiste(db, 'foro_viejo_personas')) return null;
  const d = normal(dato);
  if (!d) return null;
  const filas = d.includes('@')
    ? db.prepare("SELECT userid, usuario, nombre, email, mensajes, avatar FROM foro_viejo_personas WHERE haven_user_id IS NULL AND lower(trim(email)) = ? AND IFNULL(grupo, '') NOT LIKE '%Banned%'").all(d)
    : db.prepare("SELECT userid, usuario, nombre, email, mensajes, avatar FROM foro_viejo_personas WHERE haven_user_id IS NULL AND (lower(trim(usuario)) = ? OR lower(trim(nombre)) = ?) AND IFNULL(grupo, '') NOT LIKE '%Banned%'").all(d, d);
  if (filas.length !== 1 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(filas[0].email || '').trim())) return null;
  const p = filas[0];
  const escritos = db.prepare("SELECT COUNT(DISTINCT n.message_id) AS n FROM foro_viejo_nodos n JOIN messages m ON m.id = n.message_id WHERE n.userid = ? AND m.user_id IS NULL AND n.tipo NOT IN ('Attach', 'Photo')").get(p.userid).n;
  return { userid: p.userid, usuario: p.usuario, nombre: p.nombre || p.usuario, email: String(p.email).trim().toLowerCase(), mensajes: escritos, avatar: p.avatar || null };
}

// Pasa a la cuenta havenUserId todo lo de la persona del foro viejo: sus mensajes (con su nombre de la cuenta), sus me
// gusta y sus votos (como de verdad), su foto si la cuenta no tiene, y la deja unida (tambien en puente_foro, la union
// de siempre, para sus mensajes privados del foro). como: 'habilitada', 'mismo email', 'sumada', 'administrador'.
// Devuelve lo que paso, o { error }.
function habilitar(db, foroUserId, havenUserId, como) {
  if (!tablaExiste(db, 'foro_viejo_personas')) return { error: 'No hay foro viejo pasado.' };
  const p = db.prepare('SELECT userid, usuario, nombre, avatar, haven_user_id FROM foro_viejo_personas WHERE userid = ?').get(foroUserId);
  if (!p) return { error: 'No está esa persona del foro.' };
  if (p.haven_user_id && p.haven_user_id !== havenUserId) return { error: 'Esa cuenta del foro ya está unida a otra cuenta.' };
  const u = db.prepare('SELECT id, avatar FROM users WHERE id = ?').get(havenUserId);
  if (!u) return { error: 'No está esa cuenta.' };
  const r = { mensajes: 0, megusta: 0, votos: 0, foto: false };
  db.transaction(() => {
    db.prepare("UPDATE foro_viejo_personas SET haven_user_id = ?, unida_por = COALESCE(unida_por, ?), habilitada = COALESCE(habilitada, datetime('now')) WHERE userid = ?").run(havenUserId, como, foroUserId);
    // Sus mensajes: los que se pasaron a su nombre del foro (sin cuenta)
    r.mensajes = db.prepare(`UPDATE messages SET user_id = ?, imported_from = NULL, webhook_username = NULL, webhook_avatar = NULL
      WHERE user_id IS NULL AND id IN (SELECT message_id FROM foro_viejo_nodos WHERE userid = ? AND message_id IS NOT NULL AND tipo NOT IN ('Attach', 'Photo'))`).run(havenUserId, foroUserId).changes;
    // Sus me gusta: en un tema, el voto del foro; en una respuesta, 👍
    const tema = db.prepare('SELECT thread_id FROM messages WHERE id = ?');
    const voto = db.prepare('INSERT OR IGNORE INTO forum_votes (message_id, user_id, value, created_at) VALUES (?, ?, 1, ?)');
    const reac = db.prepare("INSERT OR IGNORE INTO reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, '👍', ?)");
    const cuando = (s) => (s ? new Date(Number(s) * 1000).toISOString().replace('T', ' ').slice(0, 19) : null);
    for (const g of db.prepare('SELECT message_id, fecha FROM foro_viejo_megusta WHERE de_userid = ? AND message_id IS NOT NULL').all(foroUserId)) {
      const m = tema.get(g.message_id);
      if (!m) continue;
      r.megusta += (m.thread_id == null ? voto : reac).run(g.message_id, havenUserId, cuando(g.fecha)).changes;
    }
    // Sus votos en las encuestas
    const pv = db.prepare('INSERT OR IGNORE INTO poll_votes (message_id, user_id, option_index, created_at) VALUES (?, ?, ?, ?)');
    for (const v of db.prepare('SELECT message_id, opcion, fecha FROM foro_viejo_votos WHERE userid = ? AND message_id IS NOT NULL AND opcion IS NOT NULL').all(foroUserId)) {
      if (db.prepare('SELECT 1 FROM messages WHERE id = ?').get(v.message_id)) r.votos += pv.run(v.message_id, havenUserId, v.opcion, cuando(v.fecha)).changes;
    }
    // Su foto del foro, si la cuenta no tiene
    if (!u.avatar && p.avatar) r.foto = db.prepare('UPDATE users SET avatar = ? WHERE id = ? AND avatar IS NULL').run(p.avatar, havenUserId).changes > 0;
    // La union de siempre (puente_foro): sus mensajes privados del foro se ven en el chat (tools/puente/foro-servicio.js)
    if (tablaExiste(db, 'puente_foro') && !db.prepare('SELECT 1 FROM puente_foro WHERE haven_user_id = ? OR foro_user_id = ?').get(havenUserId, foroUserId)) {
      db.prepare('INSERT INTO puente_foro (haven_user_id, foro_user_id, foro_username, foro_avatar) VALUES (?, ?, ?, ?)').run(havenUserId, foroUserId, p.usuario || p.nombre || '', p.avatar || null);
    }
  })();
  nombresCache = null;
  return r;
}

// Una cuenta confirmo un mail: si es el de una persona dormida del foro viejo, se unen (como al pasar el foro, con
// las del mismo mail confirmado). null si no hay nadie asi.
function habilitarPorEmail(db, havenUserId, email) {
  const e = normal(email);
  if (!e.includes('@') || !tablaExiste(db, 'foro_viejo_personas')) return null;
  if (db.prepare('SELECT 1 FROM foro_viejo_personas WHERE haven_user_id = ?').get(havenUserId)) return null; // ya tiene una
  const filas = db.prepare('SELECT userid FROM foro_viejo_personas WHERE haven_user_id IS NULL AND lower(trim(email)) = ?').all(e);
  if (filas.length !== 1) return null;
  return { userid: filas[0].userid, ...habilitar(db, filas[0].userid, havenUserId, 'mismo email') };
}

// Los nombres de las personas dormidas (usuario y nombre del foro), para no dejarlos usar a otro (tools/puente/
// identidad.js): Map(nombre en minusculas -> userid del foro). Un minuto guardados.
let nombresCache = null;
function nombresDurmientes(db) {
  if (nombresCache && Date.now() - nombresCache.en < 60000) return nombresCache.mapa;
  const mapa = new Map();
  if (tablaExiste(db, 'foro_viejo_personas')) {
    for (const p of db.prepare('SELECT userid, usuario, nombre FROM foro_viejo_personas WHERE haven_user_id IS NULL').all()) {
      for (const n of [p.usuario, p.nombre]) { const k = normal(n); if (k) mapa.set(k, p.userid); }
    }
  }
  nombresCache = { en: Date.now(), mapa };
  return mapa;
}

// ── El chat y el foro son de todos ──
// Cada cuenta (no los invitados ni los bots) entra sola, una vez, a todos los canales abiertos (publicos, sin rol y con
// el canal de arriba abierto): las categorias del foro y los canales propios publicos (#bienvenida y #monedas, que se
// ven en la Guia, y el de SERVER STATS), tambien a los que se agreguen despues; si un admin la saca de alguno, no
// se la vuelve a meter (foro_unidos; salir por su cuenta no se puede desde el 4/12/2026). Lo llama la lista de
// canales de cada persona (src/socketHandlers/channelList.js) y el alta de una cuenta (src/auth.js provisionNewUser),
// asi vale para todas las formas de crear una cuenta. Los canales que vienen de
// Discord son privados y los da tools/puente/accesos.js. (Hasta el 4/12/2026 eran solo las categorias del foro:
// #monedas la veian 3 personas y #bienvenida 131)
let unidosLista = false;
function unirAlForo(db, userId) {
  try {
    if (!unidosLista) {
      db.exec('CREATE TABLE IF NOT EXISTS foro_unidos (user_id INTEGER NOT NULL, channel_id INTEGER NOT NULL, PRIMARY KEY (user_id, channel_id))');
      unidosLista = true;
    }
    const u = db.prepare('SELECT is_guest, is_bot FROM users WHERE id = ?').get(userId);
    if (!u || u.is_guest || u.is_bot) return 0;
    const faltan = db.prepare(`SELECT c.id, c.role_gate FROM channels c WHERE c.is_dm = 0 AND COALESCE(c.is_private, 0) = 0
      AND (c.code_visibility IS NULL OR c.code_visibility != 'private')
      AND (c.parent_channel_id IS NULL OR c.parent_channel_id IN (SELECT p.id FROM channels p WHERE COALESCE(p.is_private, 0) = 0
        AND (p.code_visibility IS NULL OR p.code_visibility != 'private')))
      AND NOT EXISTS (SELECT 1 FROM foro_unidos f WHERE f.user_id = ? AND f.channel_id = c.id)`).all(userId)
      .filter((c) => { try { const g = c.role_gate ? JSON.parse(c.role_gate) : null; return !(g && Array.isArray(g.roles) && g.roles.length); } catch { return false; } });
    if (!faltan.length) return 0;
    const unir = db.prepare('INSERT OR IGNORE INTO channel_members (channel_id, user_id) VALUES (?, ?)');
    const anotar = db.prepare('INSERT OR IGNORE INTO foro_unidos (user_id, channel_id) VALUES (?, ?)');
    let n = 0;
    db.transaction(() => { for (const c of faltan) { n += unir.run(c.id, userId).changes; anotar.run(userId, c.id); } })();
    return n;
  } catch (err) {
    console.warn('[foro] unir a las categorias:', err.message);
    return 0;
  }
}

// La portada de un tema: la elige quien lo escribe ("Añadir una portada" en el editor grande de la web, foroEditor.cliente.js)
// y se ve arriba del tema, en su tarjeta del feed y en la vista previa cuando se comparte (src/foroWeb.js). Es una foto
// subida al chat, guardada aparte del texto (foro_portadas), asi el tema se sigue viendo bien en la app.
const PORTADA = /^\/uploads\/[\w\-./]+\.(?:jpe?g|png|gif|webp|avif)$/i;
function portadaValida(url) {
  if (typeof url !== 'string' || !PORTADA.test(url) || url.includes('..')) return false;
  try {
    const { UPLOADS_DIR } = require('./paths');
    return require('fs').statSync(require('path').join(UPLOADS_DIR, url.slice('/uploads/'.length))).isFile();
  } catch { return false; }
}
const tablaPortadas = (db) => db.exec('CREATE TABLE IF NOT EXISTS foro_portadas (message_id INTEGER PRIMARY KEY, url TEXT NOT NULL, en INTEGER)');
function ponerPortada(db, temaId, url) {
  tablaPortadas(db);
  if (url) db.prepare('INSERT INTO foro_portadas (message_id, url, en) VALUES (?, ?, ?) ON CONFLICT(message_id) DO UPDATE SET url = excluded.url, en = excluded.en').run(temaId, url, Date.now());
  else db.prepare('DELETE FROM foro_portadas WHERE message_id = ?').run(temaId);
}
// Map(tema -> url de su portada)
function portadas(db, ids) {
  const out = new Map();
  if (!ids || !ids.length) return out;
  try {
    if (!tablaExiste(db, 'foro_portadas')) return out;
    for (const r of db.prepare(`SELECT message_id, url FROM foro_portadas WHERE message_id IN (${ids.map(() => '?').join(',')})`).all(...ids)) out.set(r.message_id, r.url);
  } catch (err) { console.warn('[foro] portadas:', err.message); }
  return out;
}

module.exports = { portada, donde, tituloDe, resumenDe, fotoDe, ACTIVIDAD, megustaTemas, megustaViejos, megustaEnReacciones, votosViejos, durmiente, habilitar, habilitarPorEmail, nombresDurmientes, unirAlForo, portadaValida, ponerPortada, portadas };
