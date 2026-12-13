// El torneo semanal y las noches de juego (plan de diciembre, fila 20; aprobado por el dueño el 1/12/2026: por ranking).
//
// El torneo: los sabados de 21 a 23 (hora de Argentina), un juego por semana (Truco el 5/12, despues Pool, y asi).
//  - Se anota cualquiera con cuenta: 20 monedas, que van al pozo. Hasta que empieza se puede borrar y se le devuelven.
//  - Cuentan las partidas entre anotados (de a dos, sin la compu) que empiezan entre las 21 y las 23, terminan antes de
//    las 23:10 y duran al menos 2 minutos; como mucho 2 por pareja (asi dos amigos no se regalan partidas).
//  - Gana el que mas partidas gana; si empatan, el que menos perdio, y despues el que llego antes.
//  - Premios (con al menos una partida ganada): 100 mas el pozo al primero, 50 al segundo y 25 al tercero. Con menos
//    de 2 anotados, o si nadie gano una partida, no hay torneo y se devuelven las inscripciones.
// Las noches de juego: Truco los martes y Pool los jueves, a las 22. A las 21 un aviso en #que-paso y a las 21:55 a
// los que pidieron "Avisame" de ese juego (busco-partida.js), con el mismo tope por dia.
// Los anuncios (el del torneo el lunes, el recordatorio del sabado a las 20 y los resultados) y los avisos de las
// noches: el dueño aprobo los textos el 1/12/2026. Se apagan con server_settings puente_torneo_anuncios = '0'.
// A las 21 del sabado, si el torneo se juega (2 o mas anotados), un aviso al celular de cada anotado, una sola vez (el
// dueño, 12/12/2026, con su texto aprobado ese dia).
//
//  GET  /puente/api/torneo           (sesion) el torneo que se ve: { sabado, fecha, juego, nombre, icono, empieza, termina,
//                                     fase: 'inscripcion'|'jugando'|'pagado'|'cancelado', precio, premios, pozo, anotados,
//                                     yo, tabla: [{ nombre, ganadas, perdidas, yo }], podio }
//  POST /puente/api/torneo/anotarme  (sesion) cobra 20
//  POST /puente/api/torneo/borrarme  (sesion) devuelve los 20 (solo antes de que empiece)

let db = null, io = null, log = () => {}, warn = () => {};
const M = () => require('./monedas.js');
const AR = 3 * 3600e3, DIA = 864e5, MIN = 60e3;
const PRECIO = 20, QUEMA = 0.15, PREMIOS = [100, 50, 25], POR_PAREJA = 2, DURA_MIN = 2 * MIN, MINIMO = 2;
const pozoDe = (n) => { const bruto = n * PRECIO, quema = Math.floor(bruto * QUEMA); return { bruto, quema, neto: bruto - quema }; };
const PRIMERO = '2026-12-05';   // el primer torneo (Truco); despues alterna
const ORDEN = ['truco', 'pool'];
const JUEGOS = {
  truco: { nombre: 'Truco', tabla: 'puente_truco_partidas', mesas: 'puente_truco_mesas', icono: '🃏' },
  pool: { nombre: 'Pool', tabla: 'puente_pool_partidas', mesas: 'puente_pool_mesas', icono: '🎱' },
};
const NOCHES = { 2: 'truco', 4: 'pool' };   // dia de la semana (0, domingo) -> el juego de esa noche, a las 22
const CANAL = () => String(process.env.JUEGOS_CANAL || process.env.FORO_CANAL || 'que-paso').trim().toLowerCase();

const diaAR = (t) => new Date(t - AR).toISOString().slice(0, 10);
const aLas = (dia, hh, mm = 0) => Date.parse(`${dia}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00-03:00`);
const sumarDias = (dia, n) => new Date(Date.parse(dia + 'T12:00:00Z') + n * DIA).toISOString().slice(0, 10);
const diaSemana = (dia) => new Date(dia + 'T12:00:00Z').getUTCDay();
const fecha = (dia) => { const [, m, d] = dia.split('-').map(Number); return `${d}/${m}`; };
// el sabado del torneo que se ve: de lunes a sabado, el de esa semana; el domingo, el de ayer (con los resultados)
function sabadoDe(ahora) {
  const hoy = diaAR(ahora), d = diaSemana(hoy);
  const s = d === 0 ? sumarDias(hoy, -1) : sumarDias(hoy, 6 - d);
  return s < PRIMERO ? PRIMERO : s;
}
const juegoDe = (sabado) => ORDEN[(((Math.round((Date.parse(sabado) - Date.parse(PRIMERO)) / (7 * DIA))) % ORDEN.length) + ORDEN.length) % ORDEN.length];
const horario = (sabado) => ({ empieza: aLas(sabado, 21), termina: aLas(sabado, 23), cierre: aLas(sabado, 23, 10) });

function setup(ctx) {
  ({ db, io, log, warn } = ctx);
  db.exec(`CREATE TABLE IF NOT EXISTS puente_torneos (sabado TEXT PRIMARY KEY, juego TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'abierto',
      resultado TEXT, avisos TEXT NOT NULL DEFAULT '{}', actualizado INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS puente_torneo_anotados (sabado TEXT NOT NULL, user_id INTEGER NOT NULL, t INTEGER NOT NULL, clave TEXT NOT NULL,
      PRIMARY KEY (sabado, user_id));
    CREATE TABLE IF NOT EXISTS puente_torneo_noches (dia TEXT PRIMARY KEY, avisos TEXT NOT NULL DEFAULT '{}');`);
  if (ctx.sinReloj) return;
  setTimeout(() => ciclo().catch((err) => warn('torneo:', err.message)), 30e3).unref?.();
  setInterval(() => ciclo().catch((err) => warn('torneo:', err.message)), MIN).unref?.();
}

function fila(sabado) {
  let f = db.prepare('SELECT * FROM puente_torneos WHERE sabado = ?').get(sabado);
  if (!f) {
    db.prepare('INSERT OR IGNORE INTO puente_torneos (sabado, juego, actualizado) VALUES (?, ?, ?)').run(sabado, juegoDe(sabado), Date.now());
    f = db.prepare('SELECT * FROM puente_torneos WHERE sabado = ?').get(sabado);
  }
  return f;
}
const anotados = (sabado) => db.prepare('SELECT user_id u, clave FROM puente_torneo_anotados WHERE sabado = ? ORDER BY t').all(sabado);
const nombreDe = (u) => { const r = db.prepare('SELECT COALESCE(display_name, username) n FROM users WHERE id = ?').get(Number(u)); return r ? String(r.n) : '#' + u; };
const esCuenta = (u) => { const r = db.prepare('SELECT IFNULL(is_guest, 0) g FROM users WHERE id = ?').get(Number(u)); return !!r && !r.g; };
// Quien esta anotado, para la tarjeta del torneo: las caras y los nombres (el dueño eligio mostrarlos el 5/12/2026)
const personaDe = (u, uid) => {
  const r = db.prepare('SELECT COALESCE(display_name, username) n, avatar FROM users WHERE id = ?').get(Number(u));
  return r ? { uid: Number(u), nombre: String(r.n), foto: r.avatar || null, yo: Number(u) === Number(uid) } : null;
};

// La tabla del torneo de ese sabado (en vivo o la final)
function contadas(sabado) {
  const f = fila(sabado), J = JUEGOS[f.juego], h = horario(sabado);
  const st = new Map(anotados(sabado).map((a) => [Number(a.u), { u: Number(a.u), ganadas: 0, perdidas: 0, ultima: 0 }]));
  let filas = [];
  try {
    filas = db.prepare(`SELECT id, j1, j2, ganador, inicio, fin FROM ${J.tabla} WHERE inicio >= ? AND inicio < ? AND fin > 0 AND fin <= ?
      AND IFNULL(compu, 0) = 0 ORDER BY fin, id`).all(h.empieza, h.termina, h.cierre);
  } catch { /* (sin ese juego en este servidor) */ }
  const pares = new Map();
  for (const p of filas) {
    const a = Number(p.j1), b = Number(p.j2), g = Number(p.ganador);
    if (!st.has(a) || !st.has(b) || a === b || (g !== a && g !== b) || Number(p.fin) - Number(p.inicio) < DURA_MIN) continue;
    const k = a < b ? a + '-' + b : b + '-' + a, n = pares.get(k) || 0;
    if (n >= POR_PAREJA) continue;
    pares.set(k, n + 1);
    const w = st.get(g), l = st.get(g === a ? b : a);
    w.ganadas++; w.ultima = Number(p.fin); l.perdidas++;
  }
  return { st, pares };
}
function tabla(sabado) {
  return [...contadas(sabado).st.values()].filter((x) => x.ganadas + x.perdidas > 0)
    .sort((x, y) => y.ganadas - x.ganadas || x.perdidas - y.perdidas || x.ultima - y.ultima);
}

// "Tu fixture" mientras se juega (el dueño, 5/12/2026: no se entendia como jugar el torneo): cada uno de los otros anotados,
// si esta en linea o jugando, cuantas partidas que cuentan jugaron entre los dos (como mucho POR_PAREJA) y la mesa de
// desafio que haya entre ellos (de el para mi: Entrar; mia para el: Ir a la mesa). Solo para quien esta anotado
function fixture(sabado, uid) {
  const f = fila(sabado), J = JUEGOS[f.juego], yo = Number(uid);
  const anot = anotados(sabado).map((a) => Number(a.u));
  if (!anot.includes(yo)) return null;
  const { pares } = contadas(sabado);
  const conectados = new Set();
  try { if (io && io.sockets && io.sockets.sockets) for (const [, so] of io.sockets.sockets) if (so.user && so.user.id) conectados.add(Number(so.user.id)); } catch { /* sin conexiones */ }
  const jugando = new Set(), deEl = new Map(), mio = new Map(), ahora = Date.now();
  let filas = [];
  try { filas = db.prepare(`SELECT id, estado, actualizado FROM ${J.mesas} WHERE actualizado > ?`).all(ahora - 6 * 3600e3); } catch { /* sin ese juego */ }
  for (const r of filas) {
    let g = null; try { g = JSON.parse(r.estado); } catch { continue; }
    const js = (g.jugadores || []).map(Number);
    // (jugando: una partida con movimiento en los ultimos 20 minutos, como el control de antes de reiniciar)
    if (g.estado === 'jugando' && ahora - Number(r.actualizado) < 20 * 60e3) js.forEach((x) => jugando.add(x));
    if (g.estado === 'esperando' && g.invitado && js.length === 1) {
      if (Number(g.invitado) === yo) deEl.set(js[0], String(r.id));
      if (js[0] === yo) mio.set(Number(g.invitado), String(r.id));
    }
  }
  return anot.filter((u) => u !== yo).map((u) => {
    const p = personaDe(u, yo);
    if (!p) return null;
    const k = u < yo ? u + '-' + yo : yo + '-' + u;
    return { uid: u, nombre: p.nombre, foto: p.foto, jugadas: pares.get(k) || 0, enLinea: conectados.has(u), jugando: jugando.has(u),
      teDesafio: deEl.get(u) || null, tuDesafio: mio.get(u) || null };
  }).filter(Boolean);
}

function anotar(uid, ahora = Date.now()) {
  if (!esCuenta(uid)) return { error: 'El torneo es para cuentas del club.' };
  const s = sabadoDe(ahora), f = fila(s);
  if (f.estado !== 'abierto' || ahora >= horario(s).empieza) return { error: 'Ya no se puede anotar: el torneo de esta semana ya empezó.' };
  const clave = `torneo-inscripcion:${s}:${uid}:${ahora}`;
  // primero el lugar (si ya estaba, nada) y despues el cobro; si no alcanza, se saca
  if (!db.prepare('INSERT OR IGNORE INTO puente_torneo_anotados (sabado, user_id, t, clave) VALUES (?, ?, ?, ?)').run(s, Number(uid), ahora, clave).changes) return { ok: true, ya: true };
  const r = M().cobrar(Number(uid), PRECIO, { tipo: 'torneo-inscripcion', origen: 'juegos', clave, detalle: `Torneo de ${JUEGOS[f.juego].nombre} del ${fecha(s)}` });
  if (!r.ok) {
    db.prepare('DELETE FROM puente_torneo_anotados WHERE sabado = ? AND user_id = ? AND clave = ?').run(s, Number(uid), clave);
    return { error: r.falta ? `Te faltan ${r.falta} CV Coins.` : 'No se pudo cobrar.', falta: r.falta || 0 };
  }
  log(`torneo: se anoto ${nombreDe(uid)} (#${uid}) al de ${f.juego} del ${s}`);
  return { ok: true };
}

function borrar(uid, ahora = Date.now()) {
  const s = sabadoDe(ahora), f = fila(s);
  const a = db.prepare('SELECT clave FROM puente_torneo_anotados WHERE sabado = ? AND user_id = ?').get(s, Number(uid));
  if (!a) return { ok: true };
  if (f.estado !== 'abierto' || ahora >= horario(s).empieza) return { error: 'El torneo ya empezó: no se puede borrar.' };
  db.prepare('DELETE FROM puente_torneo_anotados WHERE sabado = ? AND user_id = ?').run(s, Number(uid));
  M().dar(Number(uid), PRECIO, { tipo: 'torneo-devolucion', origen: 'juegos', clave: 'torneo-devolucion:' + a.clave, detalle: `Te borraste del torneo del ${fecha(s)}` });
  log(`torneo: se borro #${uid} del de ${s}`);
  return { ok: true };
}

// Al terminar (23:10): se paga, o se devuelve todo si no hubo torneo
function cerrar(sabado, ahora = Date.now()) {
  const f = fila(sabado);
  if (f.estado !== 'abierto' || ahora < horario(sabado).cierre) return null;
  const anot = anotados(sabado), pz = pozoDe(anot.length), pozo = pz.neto;
  const podio = tabla(sabado).filter((x) => x.ganadas > 0).slice(0, PREMIOS.length);
  let resultado;
  if (anot.length < MINIMO || !podio.length) {
    for (const a of anot) M().dar(Number(a.u), PRECIO, { tipo: 'torneo-devolucion', origen: 'juegos', clave: 'torneo-devolucion:' + a.clave, detalle: `El torneo del ${fecha(sabado)} no se jugó` });
    resultado = { cancelado: true, anotados: anot.length };
    db.prepare("UPDATE puente_torneos SET estado = 'cancelado', resultado = ?, actualizado = ? WHERE sabado = ?").run(JSON.stringify(resultado), ahora, sabado);
    log(`torneo: el del ${sabado} no se jugo (${anot.length} anotados): se devolvieron las inscripciones`);
  } else {
    const lugares = podio.map((x, i) => {
      const premio = PREMIOS[i] + (i === 0 ? pozo : 0);
      M().dar(x.u, premio, { tipo: 'torneo-premio', origen: 'juegos', clave: `torneo-premio:${sabado}:${i + 1}`, detalle: `${i + 1}° en el torneo de ${JUEGOS[f.juego].nombre} del ${fecha(sabado)}` });
      return { u: x.u, nombre: nombreDe(x.u), ganadas: x.ganadas, perdidas: x.perdidas, premio };
    });
    resultado = { podio: lugares, anotados: anot.length, pozo , quema: pz.quema, pozoBruto: pz.bruto};
    db.prepare("UPDATE puente_torneos SET estado = 'pagado', resultado = ?, actualizado = ? WHERE sabado = ?").run(JSON.stringify(resultado), ahora, sabado);
    log(`torneo: el del ${sabado} lo gano ${lugares[0].nombre} (${anot.length} anotados, pozo ${pozo}, quema ${pz.quema})`);
  }
  return resultado;
}

function estado(uid, ahora = Date.now()) {
  const s = sabadoDe(ahora), f = fila(s), h = horario(s), J = JUEGOS[f.juego], anot = anotados(s);
  const fase = f.estado !== 'abierto' ? f.estado : ahora < h.empieza ? 'inscripcion' : 'jugando';
  let podio = null;
  try { const r = JSON.parse(f.resultado || 'null'); podio = r && r.podio ? r.podio.map((x) => ({ nombre: x.nombre, ganadas: x.ganadas, premio: x.premio })) : null; } catch { /* sin resultado */ }
  const pz = pozoDe(anot.length);
  return { sabado: s, fecha: fecha(s), juego: f.juego, nombre: J.nombre, icono: J.icono, empieza: h.empieza, termina: h.termina, fase,
    precio: PRECIO, premios: PREMIOS, porPareja: POR_PAREJA, pozo: pz.neto, pozoBruto: pz.bruto, quema: pz.quema, quemaPct: Math.round(QUEMA * 100), anotados: anot.length,
    lista: anot.map((a) => personaDe(a.u, uid)).filter(Boolean),
    yo: anot.some((a) => Number(a.u) === Number(uid)),
    tabla: tabla(s).slice(0, 10).map((x) => ({ uid: x.u, nombre: nombreDe(x.u), ganadas: x.ganadas, perdidas: x.perdidas, yo: x.u === Number(uid) })),
    fixture: fase === 'jugando' ? fixture(s, uid) : null,
    podio, proximo: JUEGOS[juegoDe(sumarDias(s, 7))].nombre };
}

// ── Los anuncios en #que-paso (como juegos-aviso.js: un mensaje del canal a nombre de "Juegos") ──
// (prendidos salvo que server_settings puente_torneo_anuncios diga '0')
const anunciosOn = () => { try { const r = db.prepare("SELECT value FROM server_settings WHERE key = 'puente_torneo_anuncios'").get(); return !(r && r.value === '0'); } catch { return true; } };
function publicar(content) {
  const ch = db.prepare('SELECT id, code FROM channels WHERE LOWER(name) = ? AND is_dm = 0 ORDER BY id LIMIT 1').get(CANAL());
  if (!ch) return false;
  const r = db.prepare('INSERT INTO messages (channel_id, user_id, content, is_webhook, webhook_username) VALUES (?, NULL, ?, 1, ?)').run(ch.id, content, 'Juegos');
  if (io) io.to(`channel:${ch.code}`).emit('new-message', { channelCode: ch.code, message: {
    id: r.lastInsertRowid, content, created_at: new Date().toISOString(), username: 'Juegos', user_id: null,
    is_webhook: 1, webhook_username: 'Juegos', reactions: [], reply_to: null, replyContext: null, edited_at: null, thread: null } });
  return true;
}
const base = () => String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const textos = {
  lunes: (s, J) => `🏆 **Torneo del sábado: ${J.nombre}.** El sábado ${fecha(s)} de 21 a 23. Anotate en Juegos por 🪙 ${PRECIO} (${Math.round((1 - QUEMA) * 100)}% va al pozo y ${Math.round(QUEMA * 100)}% se quema). Gana el que más partidas le gane a otros anotados. Premios: 🪙 ${PREMIOS[0]} más el pozo al primero, 🪙 ${PREMIOS[1]} al segundo y 🪙 ${PREMIOS[2]} al tercero. [Anotarme](${base()}/app?juegos)`,
  sabado: (s, J, n, pozo) => `🏆 Hoy a las 21 empieza el torneo de ${J.nombre}: van ${n} anotado${n === 1 ? '' : 's'} y el pozo es de 🪙 ${pozo}. Todavía te podés anotar en Juegos. [Anotarme](${base()}/app?juegos)`,
  resultado: (s, J, r, proximo) => (r.cancelado
    ? `🏆 El torneo de ${J.nombre} de hoy no se jugó: hacían falta al menos ${MINIMO} anotados con partidas. Se devolvieron las inscripciones. El sábado que viene: ${proximo}.`
    : `🏆 **Terminó el torneo de ${J.nombre}.** ${r.podio.map((x, i) => `${['🥇', '🥈', '🥉'][i]} ${String(x.nombre).replace(/[*_~\`|[\]]/g, '')} (${x.ganadas} ganada${x.ganadas === 1 ? '' : 's'}, 🪙 ${x.premio})`).join(' · ')}. ¡Gracias a los ${r.anotados} que jugaron! El sábado que viene: ${proximo}.`),
  noche: (J, juego) => `${J.icono} **Hoy a las 22, noche de ${J.nombre}.** Entrá a Juegos, armá una mesa o sumate a una. [Jugar](${base()}/app?juegos=${juego})`,
};
// anota que ya salio un aviso (avisos: lo que ya estaba anotado; que: cual salio)
function marcar(t, k, v, avisos, que) { db.prepare(`UPDATE ${t} SET avisos = ? WHERE ${k} = ?`).run(JSON.stringify({ ...avisos, [que]: Date.now() }), v); }

// A los que pidieron "Avisame" de ese juego (busco-partida.js), con el mismo tope por dia, menos a los que ya juegan
function avisarNoche(juego, J) {
  let n = 0;
  try {
    const dia = diaAR(Date.now());
    const destinos = db.prepare('SELECT b.user_id id FROM puente_busco b JOIN users u ON u.id = b.user_id WHERE b.juego = ? AND IFNULL(u.is_guest, 0) = 0').all(juego).map((r) => r.id);
    const cuenta = db.prepare('SELECT n FROM puente_busco_envios WHERE user_id = ? AND dia = ?');
    const sumar = db.prepare('INSERT INTO puente_busco_envios (user_id, dia, n) VALUES (?, ?, 1) ON CONFLICT(user_id, dia) DO UPDATE SET n = n + 1');
    let ocupados = new Set();
    try { ocupados = require('./busco-partida.js')._test.jugando(juego); } catch { /* sin saber quien juega */ }
    const avisos = require('./avisos.js');
    for (const id of destinos) {
      if (ocupados.has(id) || ((cuenta.get(id, dia) || {}).n || 0) >= 4) continue;
      sumar.run(id, dia);
      avisos.avisarUsuario(id, { title: `${J.icono} Noche de ${J.nombre} a las 22`, body: `En un rato se juntan a jugar ${J.nombre}. Tocá para entrar.`, url: `/app?juegos=${juego}`, tag: 'puente-noche-' + juego });
      n++;
    }
  } catch (err) { warn('torneo: noche:', err.message); }
  return n;
}

// A los anotados, cuando empieza el torneo: un aviso al celular de cada uno (avisos.js)
function avisarAnotados(s, J, juego) {
  let n = 0;
  try {
    const avisos = require('./avisos.js');
    for (const a of anotados(s)) {
      avisos.avisarUsuario(a.u, { title: `${J.icono} ¡Empezó el torneo de ${J.nombre}!`, body: 'Tenés hasta las 23 para jugar tus partidas. Tocá para entrar.', url: `/app?juegos=${juego}`, tag: 'puente-torneo-' + s });
      n++;
    }
  } catch (err) { warn('torneo: empieza:', err.message); }
  return n;
}

async function ciclo(ahora = Date.now()) {
  // el torneo de esta semana (y alguno anterior que haya quedado sin cerrar, por ejemplo con el servidor apagado)
  for (const r of db.prepare("SELECT sabado FROM puente_torneos WHERE estado = 'abierto' AND sabado < ?").all(sabadoDe(ahora))) cerrar(r.sabado, ahora);
  const s = sabadoDe(ahora), f = fila(s), h = horario(s), J = JUEGOS[f.juego];
  const r = cerrar(s, ahora);
  if (!anunciosOn()) return;
  const av = JSON.parse(db.prepare('SELECT avisos FROM puente_torneos WHERE sabado = ?').get(s).avisos || '{}');
  const anot = anotados(s).length;
  if (!av.lunes && ahora >= aLas(sumarDias(s, -5), 12) && ahora < h.empieza - 2 * 3600e3) { if (publicar(textos.lunes(s, J))) marcar('puente_torneos', 'sabado', s, av, 'lunes'); }
  else if (!av.sabado && ahora >= aLas(s, 20) && ahora < h.empieza) { if (publicar(textos.sabado(s, J, anot, pozoDe(anot).neto))) marcar('puente_torneos', 'sabado', s, av, 'sabado'); }
  else if (!av.empieza && anot >= 2 && ahora >= h.empieza && ahora < h.empieza + 30 * 60e3) { const n = avisarAnotados(s, J, f.juego); marcar('puente_torneos', 'sabado', s, av, 'empieza'); if (n) log(`torneo: ${n} aviso${n === 1 ? '' : 's'} de que empezo`); }
  const fin = db.prepare('SELECT estado, resultado FROM puente_torneos WHERE sabado = ?').get(s);
  if (!av.resultado && fin.estado !== 'abierto' && ahora < h.cierre + 3 * 3600e3) {
    const res = r || JSON.parse(fin.resultado || '{}');
    if (publicar(textos.resultado(s, J, res, JUEGOS[juegoDe(sumarDias(s, 7))].nombre))) marcar('puente_torneos', 'sabado', s, JSON.parse(db.prepare('SELECT avisos FROM puente_torneos WHERE sabado = ?').get(s).avisos || '{}'), 'resultado');
  }
  // las noches de juego (martes Truco, jueves Pool, a las 22)
  const hoy = diaAR(ahora), juego = NOCHES[diaSemana(hoy)];
  if (!juego) return;
  const JN = JUEGOS[juego];
  db.prepare('INSERT OR IGNORE INTO puente_torneo_noches (dia) VALUES (?)').run(hoy);
  const an = JSON.parse(db.prepare('SELECT avisos FROM puente_torneo_noches WHERE dia = ?').get(hoy).avisos || '{}');
  if (!an.anuncio && ahora >= aLas(hoy, 21) && ahora < aLas(hoy, 22)) { if (publicar(textos.noche(JN, juego))) marcar('puente_torneo_noches', 'dia', hoy, an, 'anuncio'); }
  else if (!an.aviso && ahora >= aLas(hoy, 21, 55) && ahora < aLas(hoy, 22, 15)) { const n = avisarNoche(juego, JN); marcar('puente_torneo_noches', 'dia', hoy, an, 'aviso'); if (n) log(`torneo: noche de ${juego}: ${n} avisos`); }
}

async function handle(req, res, p, u, h) {
  if (!p.startsWith('/puente/api/torneo')) return false;
  const user = h.sessionUser(req);
  if (!user) return h.json(res, 401, { error: 'sin sesion' });
  if (res.setHeader) res.setHeader('Cache-Control', 'no-store');
  if (p === '/puente/api/torneo' && req.method === 'GET') return h.json(res, 200, estado(user.id));
  if (p === '/puente/api/torneo/anotarme' && req.method === 'POST') { const r = anotar(user.id); return r.ok ? h.json(res, 200, { ok: true, ...estado(user.id) }) : h.json(res, 400, r); }
  if (p === '/puente/api/torneo/borrarme' && req.method === 'POST') { const r = borrar(user.id); return r.ok ? h.json(res, 200, { ok: true, ...estado(user.id) }) : h.json(res, 400, r); }
  return h.json(res, 404, { error: 'no existe' });
}

module.exports = { setup, handle, ciclo, estado, anotar, borrar, cerrar, tabla, sabadoDe, juegoDe, textos, PRECIO, QUEMA, PREMIOS, pozoDe };
