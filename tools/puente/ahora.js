// Lo que pasa ahora en el club, para cruzar CV Chat y CV Foro (la unificacion):
//  - En CV Foro, el bloque "Ahora en CV Chat" (foroWeb.cliente.js): cuantos hay en el chat, los mensajes de hoy y las
//    partidas; con la sesion abierta, ademas las caras de los que estan y los canales con mas movimiento en la ultima
//    hora (de los suyos). Sin sesion, solo los numeros: nadie de afuera ve quien esta en el club
//  - En CV Chat, la tarjeta "Lo nuevo en CV Foro" arriba de la lista de canales (cv-club.js): los temas con movimiento
//  - En la portada del club (circulovicioso.club, deploy/sitio/fuente/js/portada.js): todo junto, una tarjeta viva por
//    seccion: el pedacito del chat publico (el mismo de la pantalla de entrar: vistas.js canalPublico), los temas, las
//    mesas que esperan rival y los juegos, lo ultimo del Marketplace y de la wiki
//
//   GET /puente/api/ahora   (con o sin sesion; CORS para las paginas del club; lo comun se arma como mucho cada 20 s)
//   GET /puente/api/ahora?en=1   lo mismo con los titulos en ingles, los que ya estan traducidos (la portada en ingles)
'use strict';

const OCULTOS = new Set(['invisible', 'offline']);
let comun = { at: 0, d: null }, comunEn = { de: null, d: null };

function conectados(db, io) {
  const ids = new Set();
  try { for (const s of io.of('/').sockets.values()) if (s.user && s.user.id && !s.user.isGuest) ids.add(s.user.id); } catch { /* sin conexiones */ }
  const q = db.prepare('SELECT id, COALESCE(display_name, username) n, avatar, status, is_guest FROM users WHERE id = ?');
  const vis = [];
  for (const id of ids) {
    const u = q.get(id);
    if (!u || u.is_guest || OCULTOS.has(String(u.status || '').toLowerCase())) continue;
    vis.push(u);
  }
  vis.sort((a, b) => (b.avatar ? 1 : 0) - (a.avatar ? 1 : 0));
  return vis;
}
function desdeHoy() {
  const ar = new Date(Date.now() - 3 * 3600e3);
  return new Date(Date.UTC(ar.getUTCFullYear(), ar.getUTCMonth(), ar.getUTCDate()) + 3 * 3600e3).toISOString().replace('T', ' ').slice(0, 19);
}
function armarComun(db, io, warn) {
  const d = { conectados: 0, mensajesHoy: 0, partidas: 0, miembros: 0, foro: [], vis: [], mesas: [], porJuego: {}, juegos: [], mercado: [], wiki: [], chatPublico: null };
  try { d.vis = conectados(db, io); d.conectados = d.vis.length; } catch (err) { warn('ahora: conectados:', err.message); }
  try {
    // Canal por canal, con el indice (idx_messages_channel: channel_id, created_at): menos de 1 ms. Hasta el 10/12/2026
    // recorria todo el indice (1,67 millones de mensajes): ~110 ms con el chat trabado cada vez que se rearmaba esto
    // (cada 20 segundos, con alguien en la portada, el foro o el chat). El CROSS JOIN deja a channels afuera. Da lo mismo
    d.mensajesHoy = db.prepare(`SELECT COUNT(*) n FROM channels c CROSS JOIN messages m ON m.channel_id = c.id AND m.created_at >= ?
      WHERE COALESCE(c.is_dm, 0) = 0 AND COALESCE(c.is_group, 0) = 0 AND COALESCE(c.is_forum, 0) = 0`).get(desdeHoy()).n;
  } catch (err) { warn('ahora: mensajes:', err.message); }
  try { const m = require('./portada.js').mesas(db); d.partidas = m.jugando || 0; d.mesas = (m.abiertas || []).slice(0, 4); d.porJuego = m.porJuego || {}; } catch (err) { warn('ahora: mesas:', err.message); }
  try { d.foro = require('/app/src/foroWeb.js').recientes(db, 4); } catch (err) { warn('ahora: foro:', err.message); }
  try { d.miembros = db.prepare("SELECT COUNT(*) n FROM users WHERE username != 'discord-historial' AND COALESCE(is_guest, 0) = 0").get().n; } catch (err) { warn('ahora: miembros:', err.message); }
  // Los juegos abiertos a todos, con su tapa (los mismos de juegos.<dominio>)
  try {
    const R = require('./juegos-registro.js');
    d.juegos = R.lista().filter((j) => j.enlace && R.tapaDe(j) && R.abierto(j)).sort((a, b) => (a.pagina || 1e6) - (b.pagina || 1e6) || a.orden - b.orden)
      .slice(0, 6).map((j) => ({ id: j.id, nombre: j.nombre, tapa: j.enlace.imagen, param: j.enlace.param }));
  } catch (err) { warn('ahora: juegos:', err.message); }
  try { d.mercado = require('./mercado.js').ultimas(4); } catch (err) { warn('ahora: mercado:', err.message); }
  try {
    d.wiki = require('./wiki.js').ultimas(4);
  } catch (err) { warn('ahora: wiki:', err.message); }
  // El pedacito del chat: el canal de la portada, si se puede mostrar afuera (la misma regla que la pantalla de entrar)
  try {
    const vistas = require('./vistas.js');
    const nombre = String(process.env.PORTADA_CANAL || 'circulo-vicioso');
    const sinT = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const ch = db.prepare('SELECT code, name FROM channels WHERE COALESCE(is_dm, 0) = 0').all().find((c) => sinT(c.name) === nombre);
    const pub = ch && vistas.canalPublico(ch.code);
    if (pub) {
      const filas = vistas.ultimosDatos(pub, 4).filter((r) => r.texto || r.imagen);
      if (filas.length) { d.chatPublico = { canal: pub.name, mensajes: filas.map((r) => ({ autor: r.autor, foto: r.foto, texto: sinTodos(r.texto) || '📷 Foto', hora: r.hora })) }; d.chatIds = filas.map((r) => r.id); }
    }
  } catch (err) { warn('ahora: chat:', err.message); }
  return d;
}

const sinTodos = (s) => String(s || '').replace(/(^|\s)@(everyone|here)\b[ \t]*/gi, '$1').trim();

// Lo comun con los titulos en ingles: lo que todavia no esta traducido queda como es (uno por vuelta de lo comun)
function armarEn(d, db, warn) {
  const out = { ...d };
  const probar = (que, f) => { try { f(); } catch (err) { warn(`ahora: en ingles: ${que}:`, err.message); } };
  probar('foro', () => { out.foro = require('/app/src/foroWeb.js').recientes(db, 4, 'en'); });
  probar('mercado', () => { out.mercado = require('./mercado.js').ultimas(4, true); });
  probar('wiki', () => { out.wiki = require('./wiki.js').ultimas(4, true); });
  // (el pedacito del chat: los mensajes que ya estan)
  probar('chat', () => {
    if (!d.chatPublico) return;
    const en = require('./chat-en.js').enIngles(d.chatIds), { leer } = require('./vistas.js');
    out.chatPublico = { ...d.chatPublico, mensajes: d.chatPublico.mensajes.map((m, i) => ({ ...m, texto: m.texto === '📷 Foto' ? '📷 Photo' : sinTodos(leer(en.get(d.chatIds[i]) || '').texto) || m.texto })) };
  });
  return out;
}

async function handle(req, res, p, u, h) {
  if (p !== '/puente/api/ahora') return false;
  const o = req.headers.origin;
  if (o && !h.allowedOrigin(o)) return h.json(res, 403, { error: 'origen' });
  if (o) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Access-Control-Allow-Credentials', 'true'); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return h.json(res, 405, { error: 'solo GET' });
  if (!comun.d || Date.now() - comun.at > 20e3) comun = { at: Date.now(), d: armarComun(h.db, h.io, h.warn) };
  let c = comun.d;
  if (u.searchParams.get('en') === '1') {
    if (comunEn.de !== c) comunEn = { de: c, d: armarEn(c, h.db, h.warn) };
    c = comunEn.d;
  }
  const CHAT = String(h.publicUrl || '').replace(/\/+$/, '');
  const abs = (s) => (s && String(s).startsWith('/') ? CHAT + s : s || null);
  const out = { conectados: c.conectados, mensajesHoy: c.mensajesHoy, partidas: c.partidas, miembros: c.miembros, foro: c.foro, chat: CHAT, sesion: false,
    mesas: c.mesas, porJuego: c.porJuego, juegos: c.juegos.map((j) => ({ ...j, tapa: abs(j.tapa) })), mercado: c.mercado, wiki: c.wiki, chatPublico: c.chatPublico };
  const yo = (h.webUser && h.webUser(req)) || (h.sessionUser && h.sessionUser(req)) || null;
  if (yo) {
    out.sesion = true;
    out.caras = c.vis.slice(0, 8).map((v) => ({ nombre: v.n, foto: abs(v.avatar) }));
    // Los canales con mas mensajes en la ultima hora, de los que esta (sin directos ni el foro)
    try {
      const desde = new Date(Date.now() - 3600e3).toISOString().replace('T', ' ').slice(0, 19);
      out.canales = h.db.prepare(`SELECT c.code, c.name, COUNT(*) AS n FROM messages m JOIN channels c ON c.id = m.channel_id
        JOIN channel_members cm ON cm.channel_id = c.id AND cm.user_id = ?
        WHERE m.created_at >= ? AND COALESCE(c.is_dm, 0) = 0 AND COALESCE(c.is_group, 0) = 0 AND COALESCE(c.is_forum, 0) = 0
        GROUP BY c.id ORDER BY n DESC LIMIT 3`).all(yo.id, desde).map((r) => ({ nombre: r.name, n: r.n, url: CHAT + '/app?channel=' + encodeURIComponent(r.code) }));
    } catch (err) { h.warn('ahora: canales:', err.message); out.canales = []; }
  }
  return h.json(res, 200, out);
}

module.exports = { handle };
