// Idioma preferido del usuario para todo el ecosistema de Círculo Vicioso (Fase 0 i18n).
// Guarda la elección explícita en `puente_idioma`, sincroniza `puente_emails.idioma` y emite la
// cookie compartida `cv_lang` en `.circulovicioso.club` para que chat, foro, web y todos los juegos
// lean el mismo idioma al instante.
//
//   GET  /puente/api/idioma -> { ok, idioma, preferencia, explicito, soportados }
//   POST /puente/api/idioma { idioma: 'es'|'en'|'auto' } -> guarda y setea cookie compartida

const SOPORTADOS = ['es', 'en'];
const BASE = 'es';
const COOKIE = 'cv_lang';

let db = null, warn = () => {};

function setup(ctx) {
  ({ db, warn } = ctx);
  db.exec(`
    CREATE TABLE IF NOT EXISTS puente_idioma (
      user_id INTEGER PRIMARY KEY,
      idioma TEXT NOT NULL,
      actualizado TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

function normalizar(v) {
  const s = String(v || '').trim().toLowerCase().split('-')[0];
  return SOPORTADOS.includes(s) ? s : null;
}

function leerCookie(req) {
  const raw = String((req && req.headers && req.headers.cookie) || '');
  const m = raw.match(/(?:^|;\s*)cv_lang=([^;]+)/);
  if (!m) return null;
  try { return normalizar(decodeURIComponent(m[1])); } catch { return normalizar(m[1]); }
}

function deHeader(req) {
  const raw = String((req && req.headers && req.headers['accept-language']) || '');
  for (const parte of raw.split(',')) {
    const code = normalizar(parte.split(';')[0]);
    if (code) return code;
  }
  return null;
}

function explicitoDe(userId) {
  if (!db || !userId) return null;
  try {
    const r = db.prepare('SELECT idioma FROM puente_idioma WHERE user_id = ?').get(Number(userId));
    return r ? normalizar(r.idioma) : null;
  } catch { return null; }
}

function guardar(userId, preferencia) {
  if (!db || !userId) return;
  const uid = Number(userId);
  if (preferencia === 'auto') {
    db.prepare('DELETE FROM puente_idioma WHERE user_id = ?').run(uid);
    return;
  }
  const code = normalizar(preferencia);
  if (!code) return;
  db.prepare(`
    INSERT INTO puente_idioma (user_id, idioma, actualizado)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET idioma = excluded.idioma, actualizado = CURRENT_TIMESTAMP
  `).run(uid, code);
  // Mantener sincronizada la columna de mails si ya existe la fila
  try {
    db.prepare('UPDATE puente_emails SET idioma = ? WHERE haven_user_id = ?').run(code, uid);
  } catch { /* puente_emails puede no tener la columna todavia */ }
}

function obtener(userId, req) {
  const exp = explicitoDe(userId);
  if (exp) return { idioma: exp, preferencia: exp, explicito: true };
  const ck = leerCookie(req);
  if (ck) return { idioma: ck, preferencia: ck, explicito: true };
  const hdr = deHeader(req);
  if (hdr) return { idioma: hdr, preferencia: 'auto', explicito: false };
  return { idioma: BASE, preferencia: 'auto', explicito: false };
}

function hostDe(req) {
  const raw = String((req && req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || '').split(',')[0].trim().toLowerCase();
  return raw.replace(/:\d+$/, '');
}

function cookieHeader(req, preferencia) {
  const host = hostDe(req);
  const esProd = host === 'circulovicioso.club' || host.endsWith('.circulovicioso.club');
  const dom = esProd ? '; Domain=.circulovicioso.club; Secure' : '';
  if (preferencia === 'auto') {
    return `${COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${dom}`;
  }
  const code = normalizar(preferencia) || BASE;
  return `${COOKIE}=${code}; Path=/; Max-Age=31536000; SameSite=Lax${dom}`;
}

// La cookie del idioma de la cuenta, para un navegador donde todavia no se eligio ninguno: quien tiene el club en ingles
// lo ve asi tambien en un dispositivo nuevo. null si ese navegador ya tiene uno elegido (vale ese) o si la cuenta no tiene
function paraNavegadorNuevo(req, userId) {
  const suyo = leerCookie(req) ? null : explicitoDe(userId);
  return suyo ? cookieHeader(req, suyo) : null;
}

function corsHeaders(req, res, allowedOrigin) {
  const origin = req && req.headers && req.headers.origin;
  if (origin && typeof allowedOrigin === 'function' && allowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Vary', 'Origin');
  }
}

async function handle(req, res, p, _u, h) {
  if (p !== '/puente/api/idioma') return false;
  corsHeaders(req, res, h.allowedOrigin);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return true; }

  const user = (typeof h.sessionUser === 'function' && h.sessionUser(req))
    || (typeof h.webUser === 'function' && h.webUser(req))
    || null;
  const uid = user && user.id ? Number(user.id) : null;

  if (req.method === 'GET') {
    const info = obtener(uid, req);
    // Si la cuenta tiene preferencia explicita distinta de la cookie, refrescar cookie compartida
    if (uid && info.explicito && leerCookie(req) !== info.idioma) {
      res.setHeader('Set-Cookie', cookieHeader(req, info.idioma));
    }
    h.json(res, 200, { ok: true, ...info, soportados: SOPORTADOS });
    return true;
  }

  if (req.method === 'POST') {
    let body = {};
    try { body = await h.readJson(req); } catch { body = {}; }
    const raw = String((body && body.idioma) || '').trim().toLowerCase();
    const pref = raw === 'auto' ? 'auto' : normalizar(raw);
    if (!pref) {
      h.json(res, 400, { ok: false, error: 'idioma_invalido', soportados: SOPORTADOS });
      return true;
    }
    if (uid) {
      try { guardar(uid, pref); } catch (err) { warn('idioma: guardar:', err.message); }
    }
    res.setHeader('Set-Cookie', cookieHeader(req, pref));
    const resuelto = pref === 'auto' ? (deHeader(req) || BASE) : pref;
    h.json(res, 200, { ok: true, idioma: resuelto, preferencia: pref, explicito: pref !== 'auto', soportados: SOPORTADOS });
    return true;
  }

  h.json(res, 405, { ok: false, error: 'metodo' });
  return true;
}

module.exports = { setup, handle, obtener, explicitoDe, guardar, leerCookie, cookieHeader, paraNavegadorNuevo, normalizar, SOPORTADOS, BASE };
