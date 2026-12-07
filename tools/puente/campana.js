// La campanita de la barra de la web (barra.js): las respuestas, citas y menciones del foro
// (foro-servicio.js las anota) y las de CV Chat (te mencionaron con @usuario o te respondieron un
// mensaje, en un canal; los mensajes directos tienen su boton aparte). Se guardan en puente_campana
// (puente_campana: las ultimas 100 por persona) y se marcan como vistas al abrir la campanita.
//
//  GET  /puente/api/cuenta/avisos        (cuenta.js) { sinLeer, avisos: [...] }
//  POST /puente/api/cuenta/avisos/leer   todas vistas
// La misma campanita adentro de la app (web/aviso.js, al lado del nombre del servidor), con la
// sesion de la app en vez de la de la web; y cuando llega un aviso nuevo, el numerito se
// actualiza en el momento en las conexiones abiertas de esa persona ("puente-campana").
//  GET  /puente/api/campana        { sinLeer, avisos: [...] }
//  POST /puente/api/campana/leer   todas vistas
// Los temas del foro (el dueño, 5/12/2026: "agregá el aviso de 'X respondió tu tema'... una opción para desuscribirse...
// por default debería suscribirte a los temas creados por vos mismo"): cada respuesta en un tema le llega a quien esta
// suscripto (quien lo escribio, salvo que lo apague, y quien se suscribio con el boton del tema), a la campanita y al
// celular. La pagina del tema (haven/src/foroWeb.cliente.js) lo pide y lo cambia con la cookie de la cuenta:
//  GET  /puente/api/campana/tema?tema=<id>        { sesion, suscripto, autor }
//  POST /puente/api/campana/tema { tema, activa }  (solo desde las paginas propias, en JSON) { ok, suscripto, autor }
// Las menciones del foro (el dueño, 6/12/2026: "que se pueda taggear a los usuarios en posts del foro y les notifique a
// estos desde la campanita y notificación push"): @usuario en un tema o una respuesta va a la campanita de esa persona;
// en una respuesta, tambien al celular (avisarMencion; el de un tema nuevo ya lo manda Haven). La web del foro sugiere a
// quien nombrar mientras se escribe y muestra la mencion como enlace (haven/src/foroWeb.js y foroWeb.cliente.js)

const MAX_POR_PERSONA = 100;
let db, log, warn, io = null, publicUrl = '';

function setup(ctx) {
  ({ db, log, warn, publicUrl } = ctx);
  io = ctx.io || null;
  // Si algo de esto falla, el resto del puente arranca igual
  try { preparar(); } catch (err) { warn('campana: no arranco:', err.message); return; }
  escuchar(ctx.io);
}
function preparar() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS puente_campana (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      origen TEXT NOT NULL,
      titulo TEXT NOT NULL,
      texto TEXT,
      url TEXT,
      clave TEXT,
      fecha INTEGER NOT NULL,
      leido INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_puente_campana_user ON puente_campana(user_id, id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_puente_campana_clave ON puente_campana(user_id, clave) WHERE clave IS NOT NULL;
    -- Quien toco el boton de un tema: activa 1 suscripto, 0 no. Sin fila: suscripto solo quien escribio el tema
    CREATE TABLE IF NOT EXISTS puente_foro_avisos (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      tema INTEGER NOT NULL,
      activa INTEGER NOT NULL,
      fecha INTEGER NOT NULL,
      PRIMARY KEY (user_id, tema)
    );
    CREATE INDEX IF NOT EXISTS idx_puente_foro_avisos_tema ON puente_foro_avisos(tema);
  `);
}

function registrar(userId, { origen, titulo, texto, url, clave }) {
  try {
    db.prepare('INSERT OR IGNORE INTO puente_campana (user_id, origen, titulo, texto, url, clave, fecha) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(userId, origen, String(titulo).slice(0, 160), texto ? String(texto).slice(0, 240) : null, url || null, clave || null, Date.now());
    const sobran = db.prepare('SELECT id FROM puente_campana WHERE user_id = ? ORDER BY id DESC LIMIT -1 OFFSET ?').all(userId, MAX_POR_PERSONA);
    if (sobran.length) db.prepare(`DELETE FROM puente_campana WHERE id IN (${sobran.map(() => '?').join(',')})`).run(...sobran.map(r => r.id));
    avisar(userId);
  } catch (err) { warn('campana:', err.message); }
}
// El numerito, en el momento, en la app abierta de esa persona
function avisar(userId) {
  if (!io) return;
  try {
    const n = sinLeer(userId);
    for (const s of io.of('/').sockets.values()) if (s.user && s.user.id === userId) s.emit('puente-campana', { sinLeer: n });
  } catch { /* sin conexiones */ }
}

// Adentro de la app: la misma campanita con la sesion de la app
async function handle(req, res, p, u, h) {
  if (p === '/puente/api/campana/tema') return temaHttp(req, res, u, h);
  if (p !== '/puente/api/campana' && p !== '/puente/api/campana/leer') return false;
  const user = h.sessionUser(req);
  if (!user) return h.json(res, 401, { error: 'sin sesion' });
  if (p === '/puente/api/campana' && req.method === 'GET') return h.json(res, 200, { sinLeer: sinLeer(user.id), avisos: lista(user.id) });
  if (p === '/puente/api/campana/leer' && req.method === 'POST') { leer(user.id); avisar(user.id); return h.json(res, 200, { ok: true }); }
  return h.json(res, 405, { error: 'metodo' });
}
const sinLeer = userId => { try { return db.prepare('SELECT COUNT(*) n FROM puente_campana WHERE user_id = ? AND leido = 0').get(userId).n; } catch { return 0; } };
const lista = userId => db.prepare('SELECT id, origen, titulo, texto, url, fecha, leido FROM puente_campana WHERE user_id = ? ORDER BY id DESC LIMIT 40').all(userId)
  .map(r => ({ ...r, leido: !!r.leido }));
const leer = userId => db.prepare('UPDATE puente_campana SET leido = 1 WHERE user_id = ? AND leido = 0').run(userId);

// ── Lo de CV Chat: cada mensaje nuevo de un canal (el de Haven o el que trae el puente de Discord) ──
const plano = t => String(t || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '[foto]').replace(/[*`~>#|]+/g, '').replace(/\s+/g, ' ').trim();
function deMensaje(payload, enHilo) {
  const m = payload && payload.message;
  if (!m || !m.id || !payload.channelCode) return;
  const ch = db.prepare('SELECT id, name, code, is_dm, is_forum FROM channels WHERE code = ?').get(payload.channelCode);
  if (!ch || ch.is_dm) return;
  const autorId = m.user_id || null;
  const autor = m.username || 'Alguien';
  const para = new Map(); // id -> que
  // Respuesta a un mensaje tuyo (o de tu cuenta de Discord unida, si lo trajo el puente)
  if (m.reply_to) {
    const p = db.prepare('SELECT m.user_id, pa.discord_user_id d FROM messages m LEFT JOIN puente_autores pa ON pa.message_id = m.id WHERE m.id = ?').get(m.reply_to);
    let uid = p && p.user_id;
    if (p && p.d) { const l = db.prepare('SELECT haven_user_id FROM puente_vinculos WHERE discord_user_id = ?').get(String(p.d)); uid = l ? l.haven_user_id : null; }
    if (uid) para.set(uid, 'te respondió');
  }
  // @usuario (como lo marca la web del foro: haven/src/foroWeb.js MENCION; un usuario viejo tiene un guion)
  for (const x of String(m.content || '').matchAll(/(^|[^\w@])@([A-Za-z0-9_][A-Za-z0-9_-]{1,31})/g)) {
    const u = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(x[2].replace(/-+$/, ''));
    if (u && !para.has(u.id)) para.set(u.id, 'te mencionó');
  }
  const texto = plano(m.content);
  // Un foro (desde el 5/12/2026): un aviso del foro, con el nombre del tema, que lleva al tema en la web del foro (/ir
  // de haven/src/foroWeb.js: el tema, o la respuesta en su pagina). Antes decia "en #tech" y llevaba al foro de la app
  if (ch.is_forum) {
    const raiz = db.prepare('SELECT id, user_id, title FROM messages WHERE id = ?').get((enHilo && payload.parentId) || m.thread_id || m.id);
    const tema = raiz && raiz.title ? plano(raiz.title).slice(0, 80) : '';
    const url = `${foroUrl()}/ir?mensaje=${m.id}`;
    for (const [uid, que] of para) {
      if (uid === autorId) continue;
      registrar(uid, { origen: 'foro', titulo: `${autor} ${que} ${tema ? `en "${tema}"` : 'en el foro'}`, texto, url, clave: `chat-${m.id}` });
    }
    // Una respuesta en un tema: a quien esta suscripto (quien lo escribio, salvo que lo apague, y quien se suscribio),
    // si no le llego ya un aviso por esta misma respuesta (te respondio, te menciono). El celular, despues: no demora
    // a Haven, que esta mandando el mensaje a la sala
    if (enHilo && raiz && Number(raiz.id) !== Number(m.id)) {
      const otros = [...suscriptos(raiz.id, raiz.user_id)].filter(uid => uid !== autorId && !para.has(uid));
      if (otros.length) setImmediate(() => avisarTema(otros, { ch, m, raiz, tema, autor, autorId, texto, url }));
      // Quien quedo nombrado con @ en una respuesta: tambien al celular (el dueño, 6/12/2026: "les notifique a estos desde
      // la campanita y notificación push"). Haven, en un hilo, solo le avisa al celular a quien lo abrio y a quien le
      // responden; un tema nuevo ya le llega por Haven a quien nombra (avisos.js quiere)
      const nombrados = [...para].filter(([uid, que]) => que === 'te mencionó' && uid !== autorId).map(([uid]) => uid);
      if (nombrados.length) setImmediate(() => avisarMencion(nombrados, { ch, m, raiz, tema, autor, autorId, texto }));
    }
    return;
  }
  if (!para.size) return;
  const url = `${publicUrl}/app?channel=${ch.code}&message=${m.id}${enHilo && payload.parentId ? '&thread=' + payload.parentId : ''}`;
  for (const [uid, que] of para) {
    if (uid === autorId) continue;
    registrar(uid, { origen: 'chat', titulo: `${autor} ${que} en #${ch.name}`, texto, url, clave: `chat-${m.id}` });
  }
}
// La web del foro (foro.<dominio del chat>)
const foroUrl = () => { try { return 'https://foro.' + new URL(publicUrl).hostname.replace(/^chat\./, ''); } catch { return 'https://foro.circulovicioso.club'; } };

// ── Los temas del foro: quien esta suscripto a las respuestas ──
// Una fila por persona y tema que toco el boton; sin fila, solo quien escribio el tema
function suscripto(uid, tema, autorId) {
  const f = db.prepare('SELECT activa FROM puente_foro_avisos WHERE user_id = ? AND tema = ?').get(uid, tema);
  return f ? !!f.activa : Number(uid) === Number(autorId);
}
function suscriptos(tema, autorId) {
  const filas = db.prepare('SELECT user_id, activa FROM puente_foro_avisos WHERE tema = ?').all(tema);
  const out = new Set(filas.filter(f => f.activa).map(f => Number(f.user_id)));
  if (autorId && !filas.some(f => Number(f.user_id) === Number(autorId) && !f.activa)) out.add(Number(autorId));
  return out;
}

// Los avisos de una respuesta: la campanita siempre; el celular (o el cartelito, con la app abierta: avisos.js
// avisarUsuario), con los mismos silencios que Haven (src/pushMutes.js: no molestar, la persona silenciada, el
// servidor silenciado) y el canal silenciado. Solo a quien sigue viendo ese foro
let pushMutes;
function silencios(ch, autorId, texto, autorTema) {
  if (pushMutes === undefined) {
    pushMutes = null;
    for (const ruta of ['/app/src/pushMutes.js', '../../haven/src/pushMutes.js']) { try { pushMutes = require(ruta); break; } catch { /* la otra */ } }
  }
  const quietos = new Set();
  try { if (pushMutes) for (const id of pushMutes.quietRecipients(db, { channelId: ch.id, senderUserId: autorId, messageContent: texto, replyToUserId: autorTema })) quietos.add(Number(id)); } catch (err) { warn('campana: silencios:', err.message); }
  try { for (const r of db.prepare('SELECT user_id FROM user_channel_prefs WHERE channel_code = ? AND muted = 1').all(ch.code)) quietos.add(Number(r.user_id)); } catch { /* sin la tabla */ }
  return quietos;
}
function avisarTema(uids, { ch, m, raiz, tema, autor, autorId, texto, url }) {
  const miembro = db.prepare('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?');
  const quietos = silencios(ch, autorId, m.content, raiz.user_id);
  let n = 0;
  for (const uid of uids) {
    try {
      if (!miembro.get(ch.id, uid)) continue;
      const titulo = Number(uid) === Number(raiz.user_id)
        ? `${autor} respondió tu tema${tema ? ` "${tema}"` : ''}`
        : `${autor} respondió en ${tema ? `"${tema}"` : 'un tema que seguís'}`;
      registrar(uid, { origen: 'foro', titulo, texto, url, clave: `tema-${m.id}` });
      n++;
      if (quietos.has(Number(uid))) continue;
      // (va al post: la app abre la direccion; tag por tema: en el celular queda el ultimo de cada tema)
      require('./avisos.js').avisarUsuario(uid, { title: titulo, body: texto, url: `/app?channel=${ch.code}&message=${m.id}`, tag: `tema-${raiz.id}`, canal: ch.code });
    } catch (err) { warn('campana: aviso del tema:', err.message); }
  }
  if (n) log(`campana: respuesta en el tema #${raiz.id}: ${n} aviso${n === 1 ? '' : 's'}`);
}
// Quien quedo nombrado con @ en una respuesta de un tema: el celular (o el cartelito, con la app abierta), con los mismos
// silencios que los avisos del tema (si silencio el foro, la persona o todo el servidor sin excepcion de menciones, nada).
// La campanita ya la anoto deMensaje. Solo a quien sigue viendo ese foro
function avisarMencion(uids, { ch, m, raiz, tema, autor, autorId, texto }) {
  const miembro = db.prepare('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?');
  const quietos = silencios(ch, autorId, m.content, raiz.user_id);
  const titulo = `${autor} te mencionó ${tema ? `en "${tema}"` : 'en el foro'}`;
  let n = 0;
  for (const uid of uids) {
    try {
      if (!miembro.get(ch.id, uid) || quietos.has(Number(uid))) continue;
      require('./avisos.js').avisarUsuario(uid, { title: titulo, body: texto, url: `/app?channel=${ch.code}&message=${m.id}`, tag: `mencion-${m.id}`, canal: ch.code });
      n++;
    } catch (err) { warn('campana: aviso de la mención:', err.message); }
  }
  if (n) log(`campana: menciones en el tema #${raiz.id}: ${n} aviso${n === 1 ? '' : 's'}`);
}

// El boton del tema: si esta suscripto, y suscribirse o no (con la cookie de la cuenta, desde el foro; o la sesion de la
// app). Como /puente/api/seguir (seguir.js): el cambio solo desde las paginas propias y en JSON
function temaDe(id, uid) {
  if (!Number.isInteger(id) || id <= 0) return null;
  const t = db.prepare(`SELECT m.id, m.user_id, m.channel_id FROM messages m JOIN channels c ON c.id = m.channel_id
    WHERE m.id = ? AND m.thread_id IS NULL AND c.is_forum = 1 AND COALESCE(c.is_dm, 0) = 0`).get(id);
  if (!t || !db.prepare('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?').get(t.channel_id, uid)) return null;
  return t;
}
async function temaHttp(req, res, u, h) {
  const o = req.headers.origin;
  let permitido = false;
  try { permitido = !!o && typeof h.allowedOrigin === 'function' && h.allowedOrigin(o); } catch { permitido = false; }
  if (permitido) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.writeHead(204); res.end(); return true;
  }
  let yo = null;
  try { yo = (typeof h.webUser === 'function' && h.webUser(req)) || h.sessionUser(req) || null; } catch { yo = null; }
  if (req.method === 'GET') {
    if (!yo) return h.json(res, 200, { sesion: false });
    const t = temaDe(Number(u.searchParams.get('tema')), yo.id);
    if (!t) return h.json(res, 404, { error: 'No está ese tema.' });
    return h.json(res, 200, { sesion: true, suscripto: suscripto(yo.id, t.id, t.user_id), autor: Number(t.user_id) === Number(yo.id) });
  }
  if (req.method !== 'POST') return h.json(res, 405, { error: 'metodo' });
  if (!/^application\/json/.test(String(req.headers['content-type'] || ''))) return h.json(res, 403, { error: 'no' });
  if (o && !permitido) return h.json(res, 403, { error: 'no' });
  if (!yo) return h.json(res, 401, { error: 'sin sesion' });
  const b = (await h.readJson(req, 1000)) || {};
  const t = temaDe(Number(b.tema), yo.id);
  if (!t) return h.json(res, 404, { error: 'No está ese tema.' });
  if (typeof b.activa !== 'boolean') return h.json(res, 400, { error: 'Falta si te suscribís o no.' });
  db.prepare(`INSERT INTO puente_foro_avisos (user_id, tema, activa, fecha) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, tema) DO UPDATE SET activa = excluded.activa, fecha = excluded.fecha`).run(yo.id, t.id, b.activa ? 1 : 0, Date.now());
  return h.json(res, 200, { ok: true, suscripto: suscripto(yo.id, t.id, t.user_id), autor: Number(t.user_id) === Number(yo.id) });
}
// Los mensajes nuevos de cada canal, cuando Haven (o el puente) los manda a la sala (sockets.js, alCanal)
function escuchar(io) {
  if (!io) return;
  require('./sockets.js').difusion('campana', (room, event, payload) => {
    if (typeof room === 'string' && room.startsWith('channel:') && (event === 'new-message' || event === 'new-thread-message')) {
      try { deMensaje(payload, event === 'new-thread-message'); } catch (err) { warn('campana:', err.message); }
    }
    return payload;
  });
}

module.exports = { setup, registrar, sinLeer, lista, leer, handle, deMensaje, suscripto, suscriptos };
