// El primer dia de alguien nuevo (plan de diciembre, fila 21; el dueño eligio sin saludo del bot, 1/12/2026): la
// primera vez que entra con la cuenta recien hecha (menos de 24 horas) y el email ya confirmado, el chat lo lleva al
// canal con mas movimiento de la ultima hora y le muestra una invitacion a jugar una partida (web/aviso.js, despues
// de la Guia y del cartel del email). Una sola vez por cuenta.
//
//  GET  /puente/api/primer-dia        (sesion) { nuevo: true, canales: [code, ...] } | { nuevo: false[, esperar: true] }
//                                     (canales: los de mas mensajes de personas en la ultima hora, o en el ultimo dia si
//                                     no hubo; el navegador elige el primero que esa persona ve)
//  POST /puente/api/primer-dia/visto  (sesion) ya se mostro

let db = null, log = () => {}, warn = () => {};
const NUEVA_MS = 24 * 3600e3;

function setup(ctx) {
  ({ db, log, warn } = ctx);
  db.exec('CREATE TABLE IF NOT EXISTS puente_primer_dia (user_id INTEGER PRIMARY KEY, visto INTEGER NOT NULL)');
}

const utc = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
function canalesVivos(ahora = Date.now()) {
  // (canal por canal, con el indice de channel_id y created_at: menos de 1 ms; hasta el 10/12/2026 recorria todos los
  // mensajes, ~270 ms con el chat trabado. El CROSS JOIN deja a channels afuera. Da lo mismo)
  const q = db.prepare(`SELECT c.code FROM channels c CROSS JOIN messages m ON m.channel_id = c.id AND m.created_at >= ?
    WHERE IFNULL(c.is_dm, 0) = 0 AND IFNULL(c.is_group, 0) = 0 AND IFNULL(c.is_self_dm, 0) = 0 AND IFNULL(c.read_only, 0) = 0
      AND IFNULL(c.is_forum, 0) = 0 AND IFNULL(c.text_enabled, 1) = 1
      AND m.imported_from IS NULL AND IFNULL(m.is_webhook, 0) = 0 AND m.type = 'user'
    GROUP BY c.id ORDER BY COUNT(*) DESC, MAX(m.id) DESC LIMIT 8`);
  for (const ms of [3600e3, 24 * 3600e3]) {
    const r = q.all(utc(ahora - ms));
    if (r.length) return r.map((x) => String(x.code));
  }
  return [];
}

function estado(uid) {
  const u = db.prepare('SELECT created_at, IFNULL(is_guest, 0) g FROM users WHERE id = ?').get(Number(uid));
  if (!u || u.g) return { nuevo: false };
  const creada = Date.parse(String(u.created_at || '').replace(' ', 'T') + 'Z');
  if (!(Date.now() - creada < NUEVA_MS)) return { nuevo: false };
  if (db.prepare('SELECT 1 FROM puente_primer_dia WHERE user_id = ?').get(Number(uid))) return { nuevo: false };
  // con el email sin confirmar todavia esta su cartel: despues (si se pide confirmarlo)
  try {
    const email = require('./email.js');
    if (email.on && email.on() && process.env.PUENTE_EMAIL_CONFIRMAR !== '0' && !email.status(Number(uid)).confirmado) return { nuevo: false, esperar: true };
  } catch { /* sin email */ }
  return { nuevo: true, canales: canalesVivos() };
}

async function handle(req, res, p, u, h) {
  if (p !== '/puente/api/primer-dia' && p !== '/puente/api/primer-dia/visto') return false;
  const user = h.sessionUser(req);
  if (!user) return h.json(res, 401, { error: 'sin sesion' });
  if (res.setHeader) res.setHeader('Cache-Control', 'no-store');
  if (p === '/puente/api/primer-dia' && req.method === 'GET') return h.json(res, 200, estado(user.id));
  if (p === '/puente/api/primer-dia/visto' && req.method === 'POST') {
    db.prepare('INSERT OR IGNORE INTO puente_primer_dia (user_id, visto) VALUES (?, ?)').run(Number(user.id), Date.now());
    return h.json(res, 200, { ok: true });
  }
  return h.json(res, 405, { error: 'metodo' });
}

module.exports = { setup, handle, estado, canalesVivos };
