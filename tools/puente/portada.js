// La pantalla de entrar para los que todavia no tienen cuenta (web/login.js): lo que esta pasando en el club,
// para que den ganas de quedarse. Sin sesion: solo lo que ya es publico.
//
//  - Cuantos hay conectados (sin los invitados), cuantos mensajes hubo hoy y cuantas partidas se estan jugando
//  - Un pedacito de #círculo-vicioso: los ultimos mensajes, con nombres y fotos, como la vista previa de un
//    enlace (vistas.js: solo si el canal lo ve cualquiera con cuenta; nunca directos, cerrados ni +18)
//  - Las mesas de juegos abiertas esperando rival (las publicas), para entrar a jugar
//  - Las ultimas publicaciones del Marketplace (con foto) y los temas del foro con movimiento mas reciente
//
//  GET /puente/api/portada[?en=1]   (sin sesion; guardada 30 segundos para que muchas visitas no lleguen a la base)

const CANAL = () => String(process.env.PORTADA_CANAL || 'circulo-vicioso');
const sinTildes = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Los juegos con mesas para mostrar: los que dicen como se lee una mesa abierta ("detalle" en el "chat" de su modulo de
// servidor, juegos-registro.js). El enlace a una mesa es /app?<id del juego>=<mesa>.
const JUEGOS = () => require('./juegos-registro.js').conChat().filter(x => x.chat.mesas && typeof x.chat.detalle === 'function')
  .map(({ ficha, chat }) => ({ tabla: chat.mesas, juego: ficha.id, nombre: ficha.nombre, param: ficha.id, detalle: chat.detalle, leToca: chat.leToca }));

let hecha = { at: 0, datos: null, pidiendo: null }, hechaEn = { de: null, datos: null };

function nombre(db, id) {
  const u = id > 0 ? db.prepare('SELECT COALESCE(display_name, username) n, is_guest FROM users WHERE id = ?').get(id) : null;
  return u && !u.is_guest ? u.n : null;
}

// Cualquiera que juega, para "X y Z están jugando": la gente del club e invitados con su nombre (el invitado
// que ya se fue, "un invitado") y la compu
function quienJuega(db, id) {
  if (!(id > 0)) return 'la compu';
  const u = db.prepare('SELECT COALESCE(display_name, username) n FROM users WHERE id = ?').get(id);
  return u && u.n ? u.n : 'un invitado';
}

// Las mesas: en juego (cuantas, con una jugada en los ultimos 30 minutos), las abiertas esperando rival (cuales) y las que se estan jugando ahora
// entre gente del club (enJuego, para la tarjeta "Ahora en el club" de club.js: con movimiento en los
// ultimos 30 minutos, de dos o mas personas con cuenta, sin las de la compu sola ni las de invitados)
// conIds: con los ids de los que juegan (uids), para que club.js no le ofrezca a nadie sus propias partidas
// A quien le toca en una partida en juego (para el 'Te toca' de la tarjeta del club; solo con conIds, nunca sale afuera;
// "leToca" del juego, si lo tiene)
function leToca(j, g) { try { return typeof j.leToca === 'function' ? j.leToca(g) : null; } catch { return null; } }
// porJuego: cada juego, cuantas partidas se jugaron en los ultimos 30 minutos y cuantas mesas publicas esperan rival
// (para la pagina de los juegos, juegos.js)
// (reciente: hasta cuanto despues de la ultima jugada cuenta una partida como que se esta jugando)
function mesas(db, conIds, reciente = 30 * 60e3) {
  let jugando = 0;
  const abiertas = [], enJuego = [], porJuego = {};
  let juegos = [];
  try { juegos = JUEGOS(); } catch { /* sin el registro */ }
  for (const j of juegos) {
    let filas = [];
    try { filas = db.prepare(`SELECT estado, actualizado FROM ${j.tabla}`).all(); } catch { continue; }
    const pj = porJuego[j.juego] = { jugando: 0, esperando: 0 };
    for (const r of filas) {
      let g; try { g = JSON.parse(r.estado); } catch { continue; }
      if (g.estado === 'esperando' && g.publica) pj.esperando++;
      // (la ultima jugada de verdad: el chat, los zumbidos y el barrido no cuentan; chat-partida.js)
      const ultima = g.estado === 'jugando' ? require('./chat-partida.js').ultimaJugada(g) : 0;
      // (las que quedaron sin terminar, como una contra la compu de hace un mes, no se estan jugando)
      if (g.estado === 'jugando' && Date.now() - ultima < reciente) {
        jugando++; pj.jugando++;
        // (todas: con invitados y con la compu tambien; en GlobalSiege, los ejercitos de la compu cuentan una vez)
        const todos = g.jugadores || (g.asientos || []).map(a => (a && a.uid) || -1);
        const ids = todos.filter(x => x > 0);
        const nombres = todos.map(x => quienJuega(db, x)).filter((n, k, l) => n !== 'la compu' || l.indexOf(n) === k);
        if (ids.length >= 1) enJuego.push({ juego: j.juego, nombre: j.nombre, quienes: nombres, at: ultima, enlace: `/app?${j.param}=${encodeURIComponent(g.id)}`, ...(conIds ? { uids: ids, toca: leToca(j, g) } : {}) });
      }
      if (g.estado !== 'esperando' || !g.publica) continue;
      const quien = nombre(db, g.creador || (g.jugadores && g.jugadores[0]) || (g.asientos && g.asientos[0] && g.asientos[0].uid));
      if (!quien) continue; // (las de los invitados no se muestran)
      const uids = (g.jugadores || (g.asientos || []).map(a => a && a.uid)).filter(x => x > 0);
      abiertas.push({ juego: j.juego, nombre: j.nombre, detalle: j.detalle(g), quien, enlace: `/app?${j.param}=${encodeURIComponent(g.id)}`, creado: g.creado || 0, ...(conIds ? { uids } : {}) });
    }
  }
  abiertas.sort((a, b) => b.creado - a.creado);
  enJuego.sort((a, b) => b.at - a.at);
  // (con ids: todas, para que club.js saque las de cada uno antes de quedarse con 4)
  const n = conIds ? 50 : 4;
  return { jugando, abiertas: abiertas.slice(0, n).map(({ creado, ...x }) => x), enJuego: enJuego.slice(0, n).map(({ at, ...x }) => x), porJuego };
}

// Capa 2: cuanta gente hay en la ciudad (la ultima muestra de capa2-admin.js, si es de los ultimos 3 minutos)
function enLaCiudad(db) {
  try {
    const r = db.prepare('SELECT minuto, jugadores FROM puente_capa2_minutos ORDER BY minuto DESC LIMIT 1').get();
    return r && Date.now() / 60e3 - r.minuto < 3 ? Math.max(0, r.jugadores | 0) : null;
  } catch { return null; }
}

// Los anuncios para todos: sin el "@everyone" (o "@here") del principio, que afuera no dice nada
const sinTodos = (t) => String(t || '').replace(/(^|\s)@(everyone|here)\b[ \t]*/gi, '$1').trim();

async function armar(db, io, warn) {
  const datos = { conectados: 0, mensajesHoy: 0, partidas: 0, chat: null, abiertas: [], porJuego: {}, mercado: [], foro: [] };
  // Conectados ahora (personas, sin invitados)
  try {
    const ids = new Set();
    for (const s of io.of('/').sockets.values()) if (s.user && s.user.id && !s.user.isGuest) ids.add(s.user.id);
    datos.conectados = ids.size;
  } catch { /* sin conexiones */ }
  // Mensajes de hoy (hora de Argentina) en los canales, sin los directos
  try {
    const ar = new Date(Date.now() - 3 * 3600e3);
    const desde = new Date(Date.UTC(ar.getUTCFullYear(), ar.getUTCMonth(), ar.getUTCDate()) + 3 * 3600e3).toISOString().replace('T', ' ').slice(0, 19);
    // (canal por canal, con el indice: menos de 1 ms; hasta el 10/12/2026 recorria todos los mensajes, ~110 ms con el
    // chat trabado. Como en club.js y ahora.js. Da lo mismo)
    datos.mensajesHoy = db.prepare(`SELECT COUNT(*) n FROM channels c CROSS JOIN messages m ON m.channel_id = c.id AND m.created_at >= ?
      WHERE COALESCE(c.is_dm, 0) = 0 AND COALESCE(c.is_group, 0) = 0`).get(desde).n;
  } catch (err) { warn('portada: mensajes:', err.message); }
  // Las mesas
  try { const m = mesas(db); datos.partidas = m.jugando; datos.abiertas = m.abiertas; datos.porJuego = m.porJuego; } catch (err) { warn('portada: mesas:', err.message); }
  { const c = enLaCiudad(db); if (c !== null) datos.porJuego.bacity = { ciudad: c }; }
  // El pedacito del chat
  try {
    const vistas = require('./vistas.js');
    const ch = db.prepare('SELECT code, name FROM channels WHERE COALESCE(is_dm, 0) = 0').all().find(c => sinTildes(c.name) === CANAL());
    const pub = ch && vistas.canalPublico(ch.code);
    if (pub) {
      const filas = vistas.ultimosDatos(pub, 6).filter(r => r.texto || r.imagen);
      if (filas.length) {
        datos.chat = { canal: pub.name, mensajes: filas.map(r => ({ autor: r.autor, foto: r.foto, texto: sinTodos(r.texto), emojis: r.emojis, imagen: r.imagen, hora: r.hora })) };
        Object.defineProperty(datos, 'chatIds', { value: filas.map(r => r.id) }); // (para armarEn; no sale en la respuesta)
      }
    }
  } catch (err) { warn('portada: chat:', err.message); }
  // El Marketplace y el foro
  try { datos.mercado = require('./mercado.js').ultimas(6); } catch (err) { warn('portada: mercado:', err.message); }
  try {
    datos.foro = delForo(db, 'es');
  } catch (err) { warn('portada: foro:', err.message); }
  return datos;
}

// Lo mismo con ?en=1: los textos que ya estan traducidos, en ingles; los demas, como son
function armarEn(d, db, warn) {
  const out = { ...d }, probar = (que, f) => { try { f(); } catch (err) { warn(`portada: en ingles: ${que}:`, err.message); } };
  probar('chat', () => {
    if (!d.chat || !d.chatIds) return;
    const en = require('./chat-en.js').enIngles(d.chatIds), { leer } = require('./vistas.js');
    out.chat = { ...d.chat, mensajes: d.chat.mensajes.map((m, i) => ({ ...m, texto: sinTodos(leer(en.get(d.chatIds[i]) || '').texto) || m.texto })) };
  });
  probar('mercado', () => { out.mercado = require('./mercado.js').ultimas(6, true); });
  probar('foro', () => { out.foro = delForo(db, 'en'); });
  return out;
}
// (los del foro nuevo: haven/src/foroWeb.js; antes, del foro viejo)
const delForo = (db, cual) => require('/app/src/foroWeb.js').recientes(db, 5, cual).map(t => ({ tema: t.tema, canal: t.canal, autor: t.autor, respuestas: t.respuestas, url: t.url, ultimo: t.ultimo }));

async function handle(req, res, p, u, { json, db, io, warn }) {
  if (p !== '/puente/api/portada') return false;
  if (req.method !== 'GET') return json(res, 405, { error: 'solo GET' });
  res.setHeader('Cache-Control', 'public, max-age=30');
  if (!hecha.datos || Date.now() - hecha.at > 30e3) {
    if (!hecha.pidiendo) hecha.pidiendo = armar(db, io, warn).then(d => { hecha = { at: Date.now(), datos: d, pidiendo: null }; return d; })
      .catch(err => { hecha.pidiendo = null; throw err; });
    try { await hecha.pidiendo; } catch (err) { warn('portada:', err.message); if (!hecha.datos) return json(res, 503, { error: 'no' }); }
  }
  if (u && u.searchParams.get('en') === '1') {
    if (hechaEn.de !== hecha.datos) hechaEn = { de: hecha.datos, datos: armarEn(hecha.datos, db, warn) };
    return json(res, 200, hechaEn.datos);
  }
  return json(res, 200, hecha.datos);
}

module.exports = { handle, mesas, armarEn }; // (mesas: tambien lo usa club.js)
