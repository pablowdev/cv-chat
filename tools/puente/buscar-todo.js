// El buscador de todo CV (la caja de la barra de arriba, en todo el club: web/barra.js). Lo que coincide, de a pocos por
// grupo y con el enlace para ver mas:
//  - CV Foro: los temas y las respuestas (el buscador del foro, haven/src/foroWeb.js)
//  - La gente y los canales de CV Chat: solo con la sesion abierta (sin sesion, nadie ve quien esta en el club)
//  - CV Wiki y CV Marketplace: lo publicado, como lo ve cualquiera
//  - Full Fat Search: el enlace para buscarlo en los episodios
//
//   GET /puente/api/buscar-todo?q=texto   (con o sin sesion; CORS para las paginas del club; 60 por minuto por IP)
'use strict';

const LIMITE = 60;
const pedidos = new Map(); // ip -> { desde, n }
const DURA_MERCADO = 90 * 24 * 3600e3; // (las publicaciones del Marketplace duran 90 dias: mercado.js)

const comodin = (s) => '%' + String(s).replace(/[\\%_]/g, (c) => '\\' + c) + '%';
const num = (n) => Number(n || 0).toLocaleString('es-AR');
function precioDe(r) {
  if (r.precio == null || r.precio === '') return 'A convenir';
  const m = String(r.moneda || 'ARS').toUpperCase();
  return (m === 'ARS' ? '$ ' : m === 'USD' ? 'US$ ' : m + ' ') + num(r.precio);
}
function fotosDe(r) { try { const f = JSON.parse(r.fotos || '[]'); return Array.isArray(f) ? f : []; } catch { return []; } }

async function handle(req, res, p, u, h) {
  if (p !== '/puente/api/buscar-todo') return false;
  const o = req.headers.origin;
  if (o && !h.allowedOrigin(o)) return h.json(res, 403, { error: 'origen' });
  if (o) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Access-Control-Allow-Credentials', 'true'); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return h.json(res, 405, { error: 'solo GET' });
  // (un limite por IP, como el buscador del foro)
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const ahora = Date.now();
  const c = pedidos.get(ip);
  if (!c || ahora - c.desde > 60e3) pedidos.set(ip, { desde: ahora, n: 1 });
  else if (++c.n > LIMITE) return h.json(res, 429, { error: 'Muchas búsquedas seguidas. Probá en un ratito.' });
  if (pedidos.size > 5000) for (const [k, v] of pedidos) if (ahora - v.desde > 60e3) pedidos.delete(k);

  const q = String(u.searchParams.get('q') || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (q.length < 2) return h.json(res, 200, { q, grupos: [] });
  const db = h.db;
  const yo = (h.webUser && h.webUser(req)) || (h.sessionUser && h.sessionUser(req)) || null;
  const CHAT = String(h.publicUrl || '').replace(/\/+$/, '');
  const DOM = new URL(CHAT).hostname.replace(/^chat\./, '');
  const WEB = 'https://' + DOM, FORO = 'https://foro.' + DOM, MK = 'https://marketplace.' + DOM;
  const abs = (s) => (s && String(s).startsWith('/') ? CHAT + s : s || null);
  const like = comodin(q);
  const grupos = [];

  // CV Foro
  try {
    const r = await require('/app/src/foroWeb.js').buscarParaChat(db, q, 5);
    if (r.length) {
      grupos.push({
        id: 'foro', titulo: 'CV Foro', mas: FORO + '/buscar?q=' + encodeURIComponent(q), masTexto: 'Ver todo en CV Foro',
        items: r.map((t) => ({ t: t.tema, s: [t.canal, t.autor, t.respuestas ? `${num(t.respuestas)} ${t.respuestas === 1 ? 'respuesta' : 'respuestas'}` : ''].filter(Boolean).join(' · '), url: t.url })),
      });
    }
  } catch (err) { if (h.warn) h.warn('buscar-todo: foro:', err.message); }

  if (yo) {
    // La gente del club (con cuenta: sin invitados, bots ni baneados), primero los que empiezan con lo buscado
    try {
      const filas = db.prepare(`SELECT u.username, COALESCE(u.display_name, u.username) AS nombre, u.avatar FROM users u
        WHERE COALESCE(u.is_guest, 0) = 0 AND COALESCE(u.is_bot, 0) = 0 AND u.username != 'discord-historial'
          AND NOT EXISTS (SELECT 1 FROM bans b WHERE b.user_id = u.id)
          AND (u.display_name LIKE ? ESCAPE '\\' OR u.username LIKE ? ESCAPE '\\')
        ORDER BY (COALESCE(u.display_name, u.username) LIKE ? ESCAPE '\\') DESC, LENGTH(COALESCE(u.display_name, u.username)) LIMIT 5`)
        .all(like, like, String(q).replace(/[\\%_]/g, (x) => '\\' + x) + '%');
      if (filas.length) grupos.push({ id: 'personas', titulo: 'Personas', items: filas.map((f) => ({ t: f.nombre, s: '@' + String(f.username).toLowerCase(), img: abs(f.avatar), url: FORO + '/u/' + encodeURIComponent(String(f.username).toLowerCase()) })) });
    } catch (err) { if (h.warn) h.warn('buscar-todo: personas:', err.message); }
    // Los canales de CV Chat en los que esta (sin los del foro, que ya estan arriba, ni los directos)
    try {
      const filas = db.prepare(`SELECT c.code, c.name, COALESCE(c.topic, '') AS topic FROM channels c JOIN channel_members m ON m.channel_id = c.id AND m.user_id = ?
        WHERE COALESCE(c.is_dm, 0) = 0 AND COALESCE(c.is_forum, 0) = 0 AND c.name LIKE ? ESCAPE '\\' ORDER BY LENGTH(c.name) LIMIT 4`).all(yo.id, like);
      if (filas.length) grupos.push({ id: 'chat', titulo: 'CV Chat', items: filas.map((f) => ({ t: '# ' + f.name, s: f.topic ? String(f.topic).slice(0, 90) : 'Canal de CV Chat', url: CHAT + '/app?channel=' + encodeURIComponent(f.code) })) });
    } catch (err) { if (h.warn) h.warn('buscar-todo: canales:', err.message); }
  }

  // CV Wiki (lo publicado)
  try {
    const filas = db.prepare(`SELECT slug, titulo, categoria, imagen FROM puente_wiki WHERE estado = 'publicada'
      AND (titulo LIKE ? ESCAPE '\\' OR contenido LIKE ? ESCAPE '\\') ORDER BY (titulo LIKE ? ESCAPE '\\') DESC, actualizada DESC LIMIT 4`).all(like, like, like);
    if (filas.length) grupos.push({ id: 'wiki', titulo: 'CV Wiki', items: filas.map((f) => ({ t: f.titulo, s: f.categoria || 'Wiki del club', img: abs(f.imagen), url: WEB + '/wiki/' + encodeURIComponent(f.slug) })) });
  } catch (err) { if (h.warn) h.warn('buscar-todo: wiki:', err.message); }

  // CV Marketplace (las activas que ve cualquiera)
  try {
    const dir = require('./mercado.js').URL_DIR || '';
    const filas = db.prepare(`SELECT id, titulo, precio, moneda, zona, fotos FROM puente_mercado WHERE estado = 'activa' AND renovado >= ? AND COALESCE(oculta, 0) = 0
      AND (titulo LIKE ? ESCAPE '\\' OR descripcion LIKE ? ESCAPE '\\') ORDER BY (titulo LIKE ? ESCAPE '\\') DESC, renovado DESC LIMIT 4`).all(ahora - DURA_MERCADO, like, like, like);
    if (filas.length) {
      grupos.push({
        id: 'market', titulo: 'CV Marketplace', mas: MK + '/?q=' + encodeURIComponent(q), masTexto: 'Ver todo en CV Marketplace',
        items: filas.map((f) => { const ft = fotosDe(f)[0]; return { t: f.titulo, s: [precioDe(f), f.zona].filter(Boolean).join(' · '), img: ft ? abs(dir + ft) : null, url: MK + '/?id=' + f.id }; }),
      });
    }
  } catch (err) { if (h.warn) h.warn('buscar-todo: mercado:', err.message); }

  // Full Fat Search: en los episodios (su propia busqueda)
  grupos.push({ id: 'ffs', titulo: 'CV Podcast', items: [{ t: `Buscar "${q}" en los episodios`, s: 'Full Fat Search: lo que se dijo en el programa, con el momento del video', url: WEB + '/full-fat-search?q=' + encodeURIComponent(q) }] });

  return h.json(res, 200, { q, grupos });
}

module.exports = { handle };
