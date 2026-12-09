// El perfil unico de cada persona (la unificacion, el dueño, 5/12/2026): su pagina es la del foro (foro.<dominio>/u/<usuario>,
// haven/src/foroWeb.js, la misma para todos), y lo que en el chat se ve solo con la sesion (sus medallas, sus partidas
// y desde cuando esta) lo pide esa pagina aca, con la cuenta del club (la cookie) o la sesion del chat. Sin sesion, nada:
// lo de cada uno no se muestra a cualquiera, como en el chat.
//
//   GET /puente/api/perfil-completo?usuario=<usuario>   (CORS para las paginas del club)
//     -> { id, usuario, desde, medallas: [{ emoji, nombre, detalle }], racha, juegos: { juegos, total }, yo }
'use strict';

async function handle(req, res, p, u, h) {
  if (p !== '/puente/api/perfil-completo') return false;
  const o = req.headers.origin;
  if (o && !h.allowedOrigin(o)) return h.json(res, 403, { error: 'origen' });
  if (o) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Access-Control-Allow-Credentials', 'true'); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return h.json(res, 405, { error: 'solo GET' });
  const yo = (h.webUser && h.webUser(req)) || (h.sessionUser && h.sessionUser(req)) || null;
  if (!yo) return h.json(res, 401, { error: 'sin sesion' });
  const usuario = String(u.searchParams.get('usuario') || '').trim().slice(0, 40);
  if (!usuario) return h.json(res, 400, { error: 'falta usuario' });
  const quien = h.db.prepare(`SELECT id, username, created_at FROM users WHERE LOWER(username) = LOWER(?) AND COALESCE(is_guest, 0) = 0
    AND username != 'discord-historial'`).get(usuario);
  if (!quien) return h.json(res, 404, { error: 'No está.' });
  const out = { id: quien.id, usuario: String(quien.username).toLowerCase(), desde: quien.created_at || null, medallas: [], racha: 0, juegos: { juegos: [], total: 0 }, yo: yo.id === quien.id };
  try {
    // (las medallas recorren todos sus mensajes: en el hilo aparte de logros.js, sin frenar el chat)
    const logros = require('./logros.js'), l = logros._test;
    out.medallas = ((await logros.medallasAsync(quien.id)) || []).map((m) => ({ emoji: m.emoji, nombre: m.nombre, detalle: m.detalle }));
    const s = l.streaks(quien.id);
    out.racha = s && s.actual >= 2 ? s.actual : 0;
  } catch (err) { if (h.warn) h.warn('perfil completo: medallas:', err.message); }
  try {
    const j = require('./perfil-juegos.js').de(quien.id);
    out.juegos = { juegos: j.juegos.map(({ id, nombre, partidas, ganadas }) => ({ id, nombre, partidas, ganadas })), total: j.total };
  } catch (err) { if (h.warn) h.warn('perfil completo: juegos:', err.message); }
  return h.json(res, 200, out);
}

module.exports = { handle };
