// Seguir a una persona en el foro: cuando publica un tema nuevo, quien la sigue recibe el aviso en la campanita (la de
// la app y la de la web), en el celular y por mail (con "Dejar de recibir estos mails"). Solo temas nuevos (no las
// respuestas), de las categorias abiertas del foro, sin los marcados NSFW; a lo sumo 3 mails por dia por persona.
// Lo pidio el dueño el 3/12/2026. Los botones "Seguir" estan en la web del foro (src/foroWeb.js).
// Y quien empieza a ser seguido recibe el aviso (campanita, celular y mail; 4/12/2026): una sola vez por cada persona
// que lo sigue (seguir, dejar de seguir y volver a seguir no avisa de nuevo) y a lo sumo 3 de esos mails por dia.
//
//  GET  /puente/api/seguir                         a quien sigue (la cookie de la cuenta o la sesion de la app)
//                                                  { seguidos: ['usuario', ...] }
//  POST /puente/api/seguir { usuario, seguir }     seguir o dejar de seguir (solo desde las paginas propias, en JSON)
//  GET|POST /puente/seguir/baja?u=ID&t=FIRMA       deja de recibir los mails (POST: el boton de baja del programa de mail)
//  POST     /puente/seguir/baja?u=ID&t=FIRMA&volver=1   los vuelve a recibir

const crypto = require('crypto');

const MAILS_POR_DIA = 3;
const SEGUIDORES_MAILS_POR_DIA = 3;
const MAX_SEGUIDOS = 2000;
let db, log, warn, publicUrl = '', h = null;

function setup(ctx) {
  ({ db, log, warn, publicUrl } = ctx);
  h = ctx.helpers || {};
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS puente_seguir (
        seguidor INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        seguido INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        desde INTEGER NOT NULL,
        PRIMARY KEY (seguidor, seguido)
      );
      CREATE INDEX IF NOT EXISTS idx_puente_seguir_seguido ON puente_seguir(seguido);
      CREATE TABLE IF NOT EXISTS puente_seguir_bajas (user_id INTEGER PRIMARY KEY, cuando INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS puente_seguir_config (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS puente_seguir_avisados (seguidor INTEGER NOT NULL, seguido INTEGER NOT NULL, cuando INTEGER NOT NULL, PRIMARY KEY (seguidor, seguido));
    `);
  } catch (err) { warn('seguir: no arranco:', err.message); return; }
  // Cada tema nuevo del foro, cuando Haven lo manda a la sala de su categoria (sockets.js)
  require('./sockets.js').difusion('seguir', (room, event, payload) => {
    if (event === 'new-message' && typeof room === 'string' && room.startsWith('channel:')) {
      const p = payload;
      setImmediate(() => { try { temaNuevo(p); } catch (err) { warn('seguir:', err.message); } });
    }
    return payload;
  });
  log('seguir: listo');
}

const dominio = () => { try { return new URL(publicUrl).hostname.replace(/^chat\./, ''); } catch { return 'circulovicioso.club'; } };
const foroUrl = () => `https://foro.${dominio()}`;
const conRol = (g) => { try { const x = g ? JSON.parse(g) : null; return !!(x && Array.isArray(x.roles) && x.roles.length); } catch { return true; } };
const tituloDe = (m) => {
  if (m.title && String(m.title).trim()) return String(m.title).trim().slice(0, 160);
  const l = String(m.content || '').split('\n').map((x) => x.trim()).find((x) => x && !/^\/uploads\//.test(x)) || 'Tema nuevo';
  return l.replace(/\*\*|__|~~|\|\||`+/g, '').slice(0, 160);
};

// ── Los avisos ──
const avisados = new Set();
const mailsHoy = new Map(); // usuario:dia -> cuantos
function temaNuevo(payload) {
  const m = payload && payload.message;
  if (!m || !m.id || m.thread_id || !m.user_id || !payload.channelCode) return;
  if (avisados.has(m.id)) return;
  const ch = db.prepare('SELECT id, name, is_forum, is_dm, is_private, role_gate FROM channels WHERE code = ?').get(payload.channelCode);
  if (!ch || !ch.is_forum || ch.is_dm || ch.is_private || conRol(ch.role_gate)) return;
  const fila = db.prepare('SELECT id, title, content, nsfw, user_id, thread_id, persona_username, webhook_username FROM messages WHERE id = ?').get(m.id);
  if (!fila || fila.thread_id || fila.nsfw || fila.persona_username || fila.webhook_username || fila.user_id !== m.user_id) return;
  avisados.add(m.id);
  if (avisados.size > 5000) avisados.delete(avisados.values().next().value);
  const seguidores = db.prepare(`SELECT s.seguidor FROM puente_seguir s JOIN users u ON u.id = s.seguidor
    WHERE s.seguido = ? AND s.seguidor != ? AND IFNULL(u.is_guest, 0) = 0
      AND NOT EXISTS (SELECT 1 FROM bans b WHERE b.user_id = s.seguidor)`).all(m.user_id, m.user_id).map((r) => r.seguidor);
  if (!seguidores.length) return;
  const autor = db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(m.user_id);
  const nombre = autor ? (autor.display_name || autor.username) : 'Alguien';
  const titulo = tituloDe(fila);
  const url = `${foroUrl()}/tema/${m.id}`;
  const enApp = `${publicUrl}/app?foro=${encodeURIComponent('/tema/' + m.id)}`;
  const que = `${nombre} publicó en el foro`;
  let campana = null, avisos = null;
  try { campana = require('./campana.js'); } catch { /* sin campanita */ }
  try { avisos = require('./avisos.js'); } catch { /* sin avisos al celular */ }
  for (const uid of seguidores) {
    try { if (campana) campana.registrar(uid, { origen: 'foro', titulo: que, texto: titulo, url, clave: `seguir-${m.id}` }); } catch (err) { warn('seguir: campana:', err.message); }
    try { if (avisos) avisos.avisarUsuario(uid, { title: que, body: titulo, url: enApp, tag: `foro-seguir-${m.id}` }); } catch (err) { warn('seguir: aviso:', err.message); }
    mail(uid, nombre, titulo, url, ch.name).catch((err) => warn('seguir: mail:', err.message));
  }
  log(`seguir: ${nombre} publicó el tema #${m.id}: ${seguidores.length} ${seguidores.length === 1 ? 'aviso' : 'avisos'}`);
}

// ── El mail (con su baja) ──
function clave() {
  let r = db.prepare("SELECT valor FROM puente_seguir_config WHERE clave = 'secreto'").get();
  if (!r) {
    db.prepare("INSERT OR IGNORE INTO puente_seguir_config (clave, valor) VALUES ('secreto', ?)").run(crypto.randomBytes(32).toString('hex'));
    r = db.prepare("SELECT valor FROM puente_seguir_config WHERE clave = 'secreto'").get();
  }
  return r.valor;
}
const firma = (uid) => crypto.createHmac('sha256', clave()).update('seguir-baja:' + uid).digest('hex').slice(0, 32);
const enlaceBaja = (uid) => `${publicUrl}/puente/seguir/baja?u=${uid}&t=${firma(uid)}`;
function firmaOk(uid, t) {
  const a = Buffer.from(firma(uid)), b = Buffer.from(String(t || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const diaAR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
async function mail(uid, nombre, titulo, url, categoria) {
  if (db.prepare('SELECT 1 FROM puente_seguir_bajas WHERE user_id = ?').get(uid)) return;
  const e = db.prepare('SELECT email FROM puente_emails WHERE haven_user_id = ? AND confirmado = 1').get(uid);
  if (!e || !e.email) return;
  const k = `${uid}:${diaAR()}`;
  const n = mailsHoy.get(k) || 0;
  if (n >= MAILS_POR_DIA) return;
  mailsHoy.set(k, n + 1);
  if (mailsHoy.size > 20000) mailsHoy.clear();
  const email = require('./email.js');
  const corto = titulo.length > 80 ? titulo.slice(0, 79) + '…' : titulo;
  await email.sendMail(e.email, `${nombre} publicó en el foro: ${corto}`, `${nombre} publicó en el foro`,
    [`«${titulo}»`, `En ${categoria}.`], ['Leer en el foro', url],
    `Te llega porque seguís a ${nombre} en el foro de CV Chat.`, { baja: enlaceBaja(uid) });
}

// ── Alguien empezo a seguirte: la campanita, el celular y un mail ──
const mailsSeguidoresHoy = new Map(); // usuario:dia -> cuantos
function nuevoSeguidor(seguidorId, seguidoId) {
  // (una sola vez por cada par)
  if (!db.prepare('INSERT OR IGNORE INTO puente_seguir_avisados (seguidor, seguido, cuando) VALUES (?, ?, ?)').run(seguidorId, seguidoId, Date.now()).changes) return;
  const s = db.prepare('SELECT username, display_name FROM users WHERE id = ?').get(seguidorId);
  if (!s) return;
  const nombre = s.display_name || s.username;
  const usuario = String(s.username).toLowerCase();
  const perfil = `${foroUrl()}/u/${encodeURIComponent(usuario)}`;
  const enApp = `${publicUrl}/app?foro=${encodeURIComponent('/u/' + usuario)}`;
  const titulo = `${nombre} empezó a seguirte en el foro`;
  const texto = 'Cuando publiques un tema nuevo, le va a llegar un aviso.';
  try { require('./campana.js').registrar(seguidoId, { origen: 'foro', titulo, texto, url: perfil, clave: `seguidor-${seguidorId}` }); } catch (err) { warn('seguir: campana:', err.message); }
  try { require('./avisos.js').avisarUsuario(seguidoId, { title: titulo, body: texto, url: enApp, tag: `foro-seguidor-${seguidorId}` }); } catch (err) { warn('seguir: aviso:', err.message); }
  mailSeguidor(seguidoId, nombre, perfil).catch((err) => warn('seguir: mail de seguidor:', err.message));
  log(`seguir: #${seguidorId} empezo a seguir a #${seguidoId} (avisado)`);
}
async function mailSeguidor(uid, nombre, perfil) {
  if (db.prepare('SELECT 1 FROM puente_seguir_bajas WHERE user_id = ?').get(uid)) return;
  const e = db.prepare('SELECT email FROM puente_emails WHERE haven_user_id = ? AND confirmado = 1').get(uid);
  if (!e || !e.email) return;
  const k = `${uid}:${diaAR()}`;
  const n = mailsSeguidoresHoy.get(k) || 0;
  if (n >= SEGUIDORES_MAILS_POR_DIA) return;
  mailsSeguidoresHoy.set(k, n + 1);
  if (mailsSeguidoresHoy.size > 20000) mailsSeguidoresHoy.clear();
  await require('./email.js').sendMail(e.email, `${nombre} empezó a seguirte en el foro`, `${nombre} empezó a seguirte`,
    [`${nombre} empezó a seguirte en el foro de CV Chat.`, 'Cada vez que publiques un tema nuevo, le va a llegar un aviso.'], ['Ver su perfil', perfil],
    'Te llega porque alguien empezó a seguirte en el foro de CV Chat.', { baja: enlaceBaja(uid) });
}

// ── Seguir y dejar de seguir ──
function quien(req) {
  try { const c = require('./cuenta.js').userFromCookie(req); if (c) return { id: c.id, username: c.username }; } catch { /* sin la cuenta unica */ }
  try { const u = h.sessionUser && h.sessionUser(req); if (u) return { id: u.id, username: u.username }; } catch { /* sin sesion */ }
  return null;
}
function cors(req, res) {
  const o = req.headers.origin;
  let ok = false;
  try { ok = !!o && require('./cuenta.js').allowedOrigin(o); } catch { /* sin la cuenta unica */ }
  if (ok) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
  return ok;
}
const seguidos = (uid) => db.prepare(`SELECT LOWER(u.username) usuario FROM puente_seguir s JOIN users u ON u.id = s.seguido
  WHERE s.seguidor = ? ORDER BY s.desde DESC LIMIT ?`).all(uid, MAX_SEGUIDOS).map((r) => r.usuario);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function pagina(titulo, texto, form) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(titulo)} · CV Chat</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#1e1f22;color:#dbdee1;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:16px;box-sizing:border-box}
.c{max-width:26rem;width:100%;background:#2b2d31;border-radius:12px;padding:28px 24px;text-align:center}h1{font-size:1.35rem;color:#f2f3f5;margin:0 0 .75rem}p{line-height:1.45;margin:0 0 1.25rem}
button,a.b{display:inline-block;border:0;border-radius:8px;padding:.75rem 1.25rem;font-size:1rem;font-weight:600;cursor:pointer;text-decoration:none;margin:.25rem}
button{background:#4e5058;color:#fff}a.b{background:#5865f2;color:#fff}</style></head><body><div class="c"><h1>${esc(titulo)}</h1><p>${esc(texto)}</p>${form || ''}<a class="b" href="${esc(foroUrl())}/">Ir al foro</a></div></body></html>`;
}

async function handle(req, res, p, u) {
  const { json, readJson } = h;
  if (p === '/puente/seguir/baja') {
    const uid = Number(u.searchParams.get('u')), t = u.searchParams.get('t');
    const html = (code, body) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }); res.end(body); return true; };
    if (!(uid > 0) || !firmaOk(uid, t)) return html(400, pagina('El enlace no sirve', 'Puede estar cortado. Probá tocándolo de nuevo desde el mail.'));
    if (req.method !== 'GET' && req.method !== 'POST') return html(405, pagina('No se pudo', 'Probá de nuevo desde el mail.'));
    const accion = `/puente/seguir/baja?u=${uid}&t=${esc(t)}`;
    if (req.method === 'POST' && u.searchParams.get('volver') === '1') {
      db.prepare('DELETE FROM puente_seguir_bajas WHERE user_id = ?').run(uid);
      log(`seguir: #${uid} vuelve a recibir los mails`);
      return html(200, pagina('Listo, los vas a volver a recibir', 'Cuando alguien que seguís publique en el foro, o alguien empiece a seguirte, te llega un mail.', `<form method="post" action="${accion}"><button type="submit">Dejar de recibirlos</button></form>`));
    }
    db.prepare('INSERT OR IGNORE INTO puente_seguir_bajas (user_id, cuando) VALUES (?, ?)').run(uid, Date.now());
    log(`seguir: #${uid} no quiere mas los mails`);
    return html(200, pagina('Listo, no te mandamos más estos mails', 'Los avisos del foro (de quien seguís y de quien empieza a seguirte) siguen llegando a la campanita y al celular. Los mails de tu cuenta (códigos para entrar, recuperar la contraseña) te siguen llegando.',
      `<form method="post" action="${accion}&volver=1"><button type="submit">Volver a recibirlos</button></form>`));
  }
  if (p !== '/puente/api/seguir') return false;
  const permitido = cors(req, res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.writeHead(204); res.end(); return true;
  }
  const yo = quien(req);
  if (req.method === 'GET') {
    if (!yo) return json(res, 200, { seguidos: [], sesion: false });
    return json(res, 200, { seguidos: seguidos(yo.id), sesion: true });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'metodo' });
  // Solo desde las paginas propias (el foro, la web, el chat) y en JSON: otra pagina no lo puede mandar
  if (!/^application\/json/.test(String(req.headers['content-type'] || ''))) return json(res, 403, { error: 'no' });
  if (req.headers.origin && !permitido) return json(res, 403, { error: 'no' });
  if (!yo) return json(res, 401, { error: 'sin sesion' });
  const b = (await readJson(req, 2000)) || {};
  const nombre = String(b.usuario || '').trim();
  if (!/^[\w.-]{1,40}$/.test(nombre)) return json(res, 400, { error: 'No está esa persona.' });
  const otro = db.prepare('SELECT id, username, IFNULL(is_guest, 0) invitado FROM users WHERE LOWER(username) = LOWER(?)').get(nombre);
  if (!otro || otro.invitado) return json(res, 404, { error: 'No está esa persona.' });
  if (otro.id === yo.id) return json(res, 400, { error: 'No te podés seguir a vos.' });
  if (b.seguir === false) {
    db.prepare('DELETE FROM puente_seguir WHERE seguidor = ? AND seguido = ?').run(yo.id, otro.id);
  } else {
    const n = db.prepare('SELECT COUNT(*) n FROM puente_seguir WHERE seguidor = ?').get(yo.id).n;
    if (n >= MAX_SEGUIDOS) return json(res, 400, { error: 'Ya seguís a demasiadas personas.' });
    const nuevo = db.prepare('INSERT OR IGNORE INTO puente_seguir (seguidor, seguido, desde) VALUES (?, ?, ?)').run(yo.id, otro.id, Date.now()).changes > 0;
    // (a quien empieza a ser seguido, el aviso)
    if (nuevo) setImmediate(() => { try { nuevoSeguidor(yo.id, otro.id); } catch (err) { warn('seguir: aviso de seguidor:', err.message); } });
  }
  const sigo = !!db.prepare('SELECT 1 FROM puente_seguir WHERE seguidor = ? AND seguido = ?').get(yo.id, otro.id);
  const total = db.prepare('SELECT COUNT(*) n FROM puente_seguir WHERE seguido = ?').get(otro.id).n;
  return json(res, 200, { ok: true, usuario: String(otro.username).toLowerCase(), sigo, seguidores: total });
}

module.exports = { setup, handle, _test: { temaNuevo, nuevoSeguidor, enlaceBaja, firmaOk } };
