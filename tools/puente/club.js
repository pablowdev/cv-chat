// "Ahora en el club" (la tarjeta de arriba de la lista de canales, web/aviso.js) y "El club hoy" (lo
// que se abre al tocarla). Reemplazan a los canales contador de "SERVER STATS", que solo mostraban un
// numero en el nombre:
//  - Cuantos hay conectados y sus fotos (sin invitados ni los que eligieron aparecer invisibles)
//  - Los mensajes de hoy, cuantos hay en CV Chat y cuantos en Discord (el numero del canal contador de
//    Discord, que un bot de alla le pone en el nombre; cuando Discord quede de solo lectura, queda el
//    ultimo)
//  - Las mesas de juegos esperando rival (portada.js) y los que se sumaron hoy
//
//  GET /puente/api/club   (sesion; lo comun se arma como mucho cada 30 segundos)

const ESTADOS_OCULTOS = new Set(['invisible', 'offline']);
// (tampoco en las filas de los juegos de "Ahora en el club", ni en la cuenta de gente de cada una; 16/12/2026)
const oculto = (db, id) => { try { return ESTADOS_OCULTOS.has(String((db.prepare('SELECT status FROM users WHERE id = ?').get(Number(id)) || {}).status || '').toLowerCase()); } catch { return false; } };
let hecho = { at: 0, datos: null };

// Hoy en Argentina, como texto de la base ("2026-11-04 03:00:00" en UTC)
function desdeHoy() {
  const ar = new Date(Date.now() - 3 * 3600e3);
  return new Date(Date.UTC(ar.getUTCFullYear(), ar.getUTCMonth(), ar.getUTCDate()) + 3 * 3600e3).toISOString().replace('T', ' ').slice(0, 19);
}

// Los de Discord: el numero al final del nombre del canal contador que viene de Discord
function enDiscord(db) {
  try {
    const pre = String(process.env.PUENTE_CONTADOR_DISCORD || '').trim().toLowerCase();
    const filas = db.prepare("SELECT name FROM channels WHERE discord_channel_id IS NOT NULL AND COALESCE(is_dm, 0) = 0 AND category LIKE '%STATS%'").all();
    for (const r of filas) {
      const n = String(r.name || '');
      if (pre && !n.toLowerCase().startsWith(pre)) continue;
      const m = /(\d[\d.,]*)\s*$/.exec(n);
      if (m) { const v = parseInt(m[1].replace(/[.,]/g, ''), 10); if (v > 0) return v; }
    }
  } catch { /* sin contador */ }
  return null;
}

function cuentas(db) {
  return db.prepare("SELECT COUNT(*) n FROM users WHERE username != 'discord-historial' AND COALESCE(is_guest, 0) = 0").get().n;
}

function armar(db, io, warn) {
  const d = { conectados: 0, fotos: [], mensajesHoy: 0, cuentas: 0, discord: null, abiertas: [], nuevos: [] };
  const desde = desdeHoy();
  try {
    const ids = new Set();
    for (const s of io.of('/').sockets.values()) if (s.user && s.user.id && !s.user.isGuest) ids.add(s.user.id);
    const q = db.prepare('SELECT id, COALESCE(display_name, username) n, avatar, status, is_guest FROM users WHERE id = ?');
    const vis = [];
    for (const id of ids) {
      const u = q.get(id);
      if (!u || u.is_guest || ESTADOS_OCULTOS.has(String(u.status || '').toLowerCase())) continue;
      vis.push(u);
    }
    d.conectados = vis.length;
    // Primero los que tienen foto; van todos (El club hoy los muestra a todos, la tarjeta solo algunos)
    vis.sort((a, b) => (b.avatar ? 1 : 0) - (a.avatar ? 1 : 0));
    d.fotos = vis.slice(0, 60).map(u => ({ nombre: u.n, foto: u.avatar || null }));
  } catch (err) { warn('club: conectados:', err.message); }
  try {
    // Canal por canal, con el indice (idx_messages_channel: channel_id, created_at): menos de 1 ms. Hasta el 10/12/2026
    // la consulta recorria todo el indice (1,67 millones de mensajes): ~110 ms con el chat trabado, para todos, cada vez
    // que se rearmaba esto (cada 30 segundos con alguien entrando). El CROSS JOIN deja a channels afuera. Da lo mismo
    d.mensajesHoy = db.prepare(`SELECT COUNT(*) n FROM channels c CROSS JOIN messages m ON m.channel_id = c.id AND m.created_at >= ?
      WHERE COALESCE(c.is_dm, 0) = 0 AND COALESCE(c.is_group, 0) = 0`).get(desde).n;
  } catch (err) { warn('club: mensajes:', err.message); }
  try { d.cuentas = cuentas(db); } catch (err) { warn('club: cuentas:', err.message); }
  d.discord = enDiscord(db);
  try { d.abiertas = require('./portada.js').mesas(db).abiertas; } catch (err) { warn('club: mesas:', err.message); }
  try {
    d.nuevos = db.prepare(`SELECT COALESCE(display_name, username) n, avatar FROM users
      WHERE created_at >= ? AND username != 'discord-historial' AND COALESCE(is_guest, 0) = 0 ORDER BY id DESC LIMIT 12`).all(desde)
      .map(u => ({ nombre: u.n, foto: u.avatar || null }));
  } catch (err) { warn('club: nuevos:', err.message); }
  return d;
}

// CS 1.6 (stack aparte, cs16.js): quiénes están en la partida ahora. cs16.js ya se lo pregunta al juego cada 15 segundos
// y avisa a todos cuando alguien entra o sale: se usa lo que ya sabe. Si no lo sabe, se le pregunta desde acá, como mucho
// cada 15 segundos y solo cuando alguien mira la tarjeta.
let cs16 = { at: 0, d: null, pidiendo: null };
function filaCs16(db, e) {
  const todos = e && Array.isArray(e.conectados) ? e.conectados : [];
  const conectados = todos.filter((c) => !oculto(db, c.uid));
  const gente = Math.max(Number(e && e.webPlayers) || 0, todos.length) - (todos.length - conectados.length);
  if (!(gente > 0)) return null;
  const q = db.prepare('SELECT avatar FROM users WHERE id = ?');
  const quienes = conectados.slice(0, 30).map((c) => {
    let f = null;
    try { f = (q.get(Number(c.uid)) || {}).avatar || null; } catch { /* sin foto */ }
    return { nombre: String(c.nombre || 'Jugador'), foto: f };
  });
  // El juego cuenta a cada persona apenas se conecta y dice quién es cuando terminó de cargar el mapa: hasta ahí está
  // entrando. Solo si se puede jugar sin cuenta (CS16_ABIERTO) puede ser un invitado.
  const sinNombre = Math.max(0, gente - quienes.length), sinCuenta = process.env.CS16_ABIERTO !== '0';
  return { gente, invitados: sinCuenta ? sinNombre : 0, entrando: sinCuenta ? 0 : sinNombre, quienes, mapa: String((e && e.map) || 'de_dust2').slice(0, 32) };
}
function enCs16(db) {
  const clave = String(process.env.CS16_SECRETO || '');
  if (clave.length < 24) return Promise.resolve(null);
  let sabe = null;
  try { const juego = require('./cs16.js'); if (typeof juego.ahora === 'function') sabe = juego.ahora(); } catch { /* sin el modulo */ }
  if (sabe) return Promise.resolve(filaCs16(db, sabe));
  if (Date.now() - cs16.at < 15e3) return Promise.resolve(cs16.d);
  if (!cs16.pidiendo) {
    const interno = String(process.env.CS16_INTERNO || 'http://cs16-web:27016').replace(/\/+$/, '');
    cs16.pidiendo = fetch(interno + '/api/estado', { headers: { 'x-cvchat-clave': clave }, signal: AbortSignal.timeout(3000) })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((e) => {
        const d = filaCs16(db, e);
        cs16 = { at: Date.now(), d, pidiendo: null };
        return d;
      });
  }
  return cs16.pidiendo;
}

// BACITY (corre en su propio servidor, puente/bacity.js en su repositorio): quienes andan por la ciudad ahora. Se le
// pregunta como mucho cada 15 segundos y solo cuando alguien mira la tarjeta. Sin la clave del juego, nada.
let ciudad = { at: 0, d: null, pidiendo: null };
function enLaCiudad(db) {
  const clave = String(process.env.BACITY_SECRETO || '');
  if (clave.length < 24) return Promise.resolve(null);
  if (Date.now() - ciudad.at < 15e3) return Promise.resolve(ciudad.d);
  if (!ciudad.pidiendo) {
    const interno = String(process.env.BACITY_INTERNO || 'http://bacity:8787/bacity').replace(/\/+$/, '');
    ciudad.pidiendo = fetch(interno + '/interno/estado', { headers: { 'x-bacity-clave': clave }, signal: AbortSignal.timeout(3000) })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((e) => {
        let d = null;
        if (e && (e.jugadores | 0) > 0) {
          const q = db.prepare('SELECT avatar FROM users WHERE COALESCE(display_name, username) = ? AND COALESCE(is_guest, 0) = 0 ORDER BY id LIMIT 1');
          const nombres = (Array.isArray(e.nombres) ? e.nombres : []).slice(0, 30).map(String);
          d = { gente: e.jugadores | 0, invitados: e.invitados | 0, quienes: nombres.map((n) => { let f = null; try { f = (q.get(n) || {}).avatar || null; } catch { /* sin foto */ } return { nombre: n, foto: f }; }) };
        }
        ciudad = { at: Date.now(), d, pidiendo: null };
        return d;
      });
  }
  return ciudad.pidiendo;
}
// Si hay alguien en algun juego ahora. Lo pregunta el que traduce el foro (haven/src/foroTraductor.js): trabaja solo cuando no
// hay nadie, para que a quien juega no le falte procesador. Un juego que no esta o no contesta no cuenta. Las partidas de
// mesa (Truco, Pool, Ajedrez...) cuentan hasta 6 minutos despues de la ultima jugada: una que quedo abierta y sin nadie no
// frena la traduccion media hora
async function hayJugando(db) {
  const si = (fn) => { try { return !!fn(); } catch { return false; } };
  // (los juegos cerrados le cuentan solo a quien puede entrar: se pregunta como administrador)
  const admin = (db.prepare('SELECT id FROM users WHERE is_admin = 1 ORDER BY id LIMIT 1').get() || {}).id || 0;
  if (si(() => require('./portada.js').mesas(db, false, 6 * 60e3).jugando)) return true;
  for (const m of ['./worms.js', './elasto.js', './hotel.js']) if (si(() => require(m).ahora(admin).gente > 0)) return true;
  if (si(() => [...require('./curveball.js')._estado().online._salas().values()].some((g) => g && g.estado === 'jugando'))) return true;
  const [cs, ciudad] = await Promise.all([enCs16(db), enLaCiudad(db)].map((p) => Promise.resolve(p).catch(() => null)));
  return !!(cs || ciudad);
}

// El nombre que se ve, de la ficha instalada del juego (asi un cambio de nombre no queda duplicado aca)
function nombreDeJuego(id, siNo) {
  try { const j = require('./juegos-registro.js').lista().find((x) => x.id === id); if (j && j.nombre) return String(j.nombre); } catch { /* sin registro */ }
  return siNo;
}
// Y su enlace (/app?juegos=<param>): el de la ficha, o el id
function paramDeJuego(id) {
  try { const j = require('./juegos-registro.js').lista().find((x) => x.id === id); if (j && j.enlace && j.enlace.param) return String(j.enlace.param); } catch { /* sin registro */ }
  return id;
}
// Quien puede entrar a la ciudad: todos con BACITY_ABIERTO=1; si no, los administradores (como puente/bacity.js)
function veCiudad(db, id) {
  if (process.env.BACITY_ABIERTO === '1') return true;
  try { return !!(db.prepare('SELECT is_admin FROM users WHERE id = ?').get(id) || {}).is_admin; } catch { return false; }
}
// CS 1.6: con CS16_ABIERTO=0 (solo registrados), los invitados no ven la fila
// en vivo; en Juegos igual les aparece la tarjeta con el aviso para registrarse.
function veCs16(db, id) {
  if (process.env.CS16_ABIERTO !== '0') return true;
  try { return !(db.prepare('SELECT COALESCE(is_guest, 0) g FROM users WHERE id = ?').get(id) || {}).g; } catch { return false; }
}

async function handle(req, res, p, u, { sessionUser, json, db, io, warn }) {
  if (p !== '/puente/api/club') return false;
  if (req.method !== 'GET') return json(res, 405, { error: 'solo GET' });
  const user = sessionUser(req);
  if (!user) return json(res, 401, { error: 'sin sesion' });
  if (!hecho.datos || Date.now() - hecho.at > 30e3) {
    try { hecho = { at: Date.now(), datos: armar(db, io, warn) }; } catch (err) { warn('club:', err.message); if (!hecho.datos) return json(res, 503, { error: 'no' }); }
  }
  res.setHeader('Cache-Control', 'no-store');
  // las mesas, siempre al dia (son pocas filas): el resto se guarda 30 segundos
  let m = null;
  try { m = require('./portada.js').mesas(db, true); } catch (err) { warn('club: mesas:', err.message); }
  // sin las partidas de uno mismo (no se ofrece mirar ni entrar a la propia) y sin los ids de nadie
  const ajenas = (l) => l.filter(x => !(x.uids || []).includes(user.id)).slice(0, 4).map(({ uids, toca, ...x }) => x);
  // las propias van aparte: la tarjeta las muestra primero, con "Volver" (la que se esta jugando y la que espera rival)
  const propias = (l) => l.filter(x => (x.uids || []).includes(user.id)).slice(0, 4).map(({ uids, toca, ...x }) => ({ ...x, teToca: toca === user.id }));
  let bacity = null;
  try { if (veCiudad(db, user.id)) { const c = await enLaCiudad(db); if (c) bacity = { juego: 'bacity', nombre: nombreDeJuego('bacity', 'BACITY'), enlace: '/app?juegos=' + paramDeJuego('bacity'), ...c }; } } catch (err) { warn('club: bacity:', err.message); }
  // CV Hotel (corre adentro del chat, hotel.js de su repositorio): quienes estan en las salas, solo si esta cuenta puede entrar
  let hotel = null;
  try {
    let H = null; try { H = require('./hotel.js'); } catch { /* sin hotel */ }
    const a = H && typeof H.ahora === 'function' ? H.ahora(user.id) : null;
    const ocultosH = a ? (a.ids || []).filter((id) => oculto(db, id)).length : 0;
    if (a && a.gente - ocultosH > 0) {
      const q = db.prepare('SELECT COALESCE(display_name, username) n, avatar FROM users WHERE id = ?');
      const quienes = (a.ids || []).filter((id) => !oculto(db, id)).map((id) => q.get(id)).filter(Boolean).map((x) => ({ nombre: x.n, foto: x.avatar || null }));
      hotel = { juego: 'hotel', nombre: 'CV Hotel', enlace: '/app?juegos=cvhotel', gente: a.gente - ocultosH, invitados: 0, quienes };
    }
  } catch (err) { warn('club: hotel:', err.message); }
  // CS 1.6 (su stack): quiénes están en la sala ahora, si esta cuenta puede entrar
  let cs16Ahora = null;
  try {
    if (veCs16(db, user.id)) {
      const c = await enCs16(db);
      if (c) cs16Ahora = { juego: 'cs16', nombre: nombreDeJuego('cs16', 'CV Strike'), enlace: '/app?juegos=' + paramDeJuego('cs16'), ...c };
    }
  } catch (err) { warn('club: cs16:', err.message); }
  // Worms Armageddon (worms.js): quiénes están en sala o jugando ahora
  let wormsAhora = null;
  try {
    let W = null; try { W = require('./worms.js'); } catch { /* sin worms */ }
    const a = W && typeof W.ahora === 'function' ? W.ahora(user.id) : null;
    const ocultosW = a ? (a.ids || []).filter((id) => oculto(db, id)).length : 0;
    if (a && a.gente - ocultosW > 0) {
      const q = db.prepare('SELECT COALESCE(display_name, username) n, avatar FROM users WHERE id = ?');
      const quienes = (a.ids || []).filter((id) => !oculto(db, id)).slice(0, 30).map((id) => q.get(id)).filter(Boolean).map((x) => ({ nombre: x.n, foto: x.avatar || null }));
      wormsAhora = { juego: 'worms', nombre: nombreDeJuego('worms', 'Worms Armageddon'), enlace: '/app?juegos=' + paramDeJuego('worms'), gente: a.gente - ocultosW, invitados: a.invitados | 0, quienes };
    }
  } catch (err) { warn('club: worms:', err.message); }
  // Elastomania (elasto.js): quiénes están jugando ahora (cuentas registradas e invitados)
  let elastoAhora = null;
  try {
    let E = null; try { E = require('./elasto.js'); } catch { /* sin elasto */ }
    const a = E && typeof E.ahora === 'function' ? E.ahora(user.id) : null;
    const ocultosE = a ? (a.ids || []).filter((id) => oculto(db, id)).length : 0;
    if (a && a.gente - ocultosE > 0) {
      const q = db.prepare('SELECT COALESCE(display_name, username) n, avatar FROM users WHERE id = ?');
      const quienes = (a.ids || []).filter((id) => !oculto(db, id)).slice(0, 30).map((id) => q.get(id)).filter(Boolean).map((x) => ({ nombre: x.n, foto: x.avatar || null }));
      elastoAhora = { juego: 'elasto', nombre: nombreDeJuego('elasto', 'Elastomania'), enlace: '/app?juegos=' + paramDeJuego('elasto'), gente: a.gente - ocultosE, invitados: a.invitados | 0, quienes };
    }
  } catch (err) { warn('club: elasto:', err.message); }
  // Curveball (curveball.js): salas online activas en memoria + envíos individuales recientes (últimos 3 min)
  let curveballAhora = null;
  try {
    let CB = null; try { CB = require('./curveball.js'); } catch { /* sin curveball */ }
    const est = CB && typeof CB._estado === 'function' ? CB._estado() : null;
    const puedeCb = est && !est.apagado && (est.abierto || !!(db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id) || {}).is_admin);
    if (puedeCb) {
      const vistos = new Set();
      const ids = [];
      let invitados = 0;
      const salas = est.online && typeof est.online._salas === 'function' ? est.online._salas() : null;
      if (salas && typeof salas.forEach === 'function') {
        salas.forEach((g) => {
          if (!g || (g.estado !== 'esperando' && g.estado !== 'jugando')) return;
          for (const jid of (g.jugadores || [])) {
            const id = Number(jid);
            if (!Number.isInteger(id) || id <= 0 || vistos.has(id)) continue;
            vistos.add(id);
            const u = db.prepare('SELECT is_guest FROM users WHERE id = ?').get(id);
            if (u && Number(u.is_guest) === 1) invitados++;
            else if (!oculto(db, id)) ids.push(id);
          }
        });
      }
      try {
        const rec = db.prepare('SELECT DISTINCT user_id FROM puente_curveball_envios WHERE t > ? LIMIT 30').all(Date.now() - 3 * 60e3);
        for (const r of rec) {
          const id = Number(r.user_id);
          if (!Number.isInteger(id) || id <= 0 || vistos.has(id)) continue;
          vistos.add(id);
          const u = db.prepare('SELECT is_guest FROM users WHERE id = ?').get(id);
          if (u && Number(u.is_guest) === 1) invitados++;
          else if (!oculto(db, id)) ids.push(id);
        }
      } catch { /* sin tabla */ }
      const gente = ids.length + invitados;
      if (gente > 0) {
        const q = db.prepare('SELECT COALESCE(display_name, username) n, avatar FROM users WHERE id = ?');
        const quienes = ids.slice(0, 30).map((id) => q.get(id)).filter(Boolean).map((x) => ({ nombre: x.n, foto: x.avatar || null }));
        curveballAhora = { juego: 'curveball', nombre: nombreDeJuego('curveball', 'Curveball'), enlace: '/app?juegos=' + paramDeJuego('curveball'), gente, invitados, quienes };
      }
    }
  } catch (err) { warn('club: curveball:', err.message); }
  // Hanzi Quest (hanzi.js): sesiones abiertas con actividad en los últimos 5 minutos
  let hanziAhora = null;
  try {
    let HZ = null; try { HZ = require('./hanzi.js'); } catch { /* sin hanzi */ }
    const abiertoHz = HZ && typeof HZ.abierto === 'function' ? HZ.abierto() : true;
    const puedeHz = abiertoHz || !!(db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id) || {}).is_admin;
    if (HZ && puedeHz) {
      const ahoraTs = Date.now();
      const filas = db.prepare("SELECT DISTINCT user_id FROM puente_hanzi_sesiones WHERE estado = 'abierta' AND ultimo > ? AND expira > ? LIMIT 30").all(ahoraTs - 5 * 60e3, ahoraTs);
      if (filas.length > 0) {
        const q = db.prepare('SELECT COALESCE(display_name, username) n, avatar, is_guest FROM users WHERE id = ?');
        const quienes = [];
        let invitados = 0;
        for (const f of filas) {
          const u = q.get(Number(f.user_id));
          if (!u) continue;
          if (Number(u.is_guest) === 1) invitados++;
          else if (!oculto(db, f.user_id)) quienes.push({ nombre: u.n, foto: u.avatar || null });
        }
        const gente = quienes.length + invitados;
        if (gente > 0) {
          hanziAhora = { juego: 'hanzi', nombre: nombreDeJuego('hanzi', 'Hanzi Quest'), enlace: '/app?juegos=' + paramDeJuego('hanzi'), gente, invitados, quienes };
        }
      }
    }
  } catch (err) { warn('club: hanzi:', err.message); }
  return json(res, 200, { ...(m ? { ...hecho.datos, abiertas: ajenas(m.abiertas), enJuego: ajenas(m.enJuego), mias: [...propias(m.enJuego), ...propias(m.abiertas)].slice(0, 4) } : hecho.datos), bacity, hotel, cs16: cs16Ahora, worms: wormsAhora, elasto: elastoAhora, curveball: curveballAhora, hanzi: hanziAhora });
}

module.exports = { handle, hayJugando, enDiscord, cuentas, enLaCiudad, veCiudad, _filaCs16: filaCs16 };
