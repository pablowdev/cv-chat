// Las cuentas que nunca confirman el email (parte del puente)
//
// APAGADO hasta que el dueño apruebe la lista y el mail: sin 'activo' en server_settings.puente_sin_confirmar no manda ni
// borra nada (se enciende y se apaga sin reiniciar; PUENTE_SIN_CONFIRMAR=0 lo apaga siempre).
//
// Una cuenta comun, sin el email confirmado, VACIA y que nadie usa:
//   - a los 25 dias sin uso: un ultimo mail con el dia en que se va a borrar y el boton para confirmar (y quedarsela)
//   - ese dia (30 sin uso, y al menos 5 desde el mail) se borra, y el nombre queda libre
// Si en el medio la usan se empieza a contar de nuevo, y si confirman ya no entra nunca mas aca.
//
// La que tiene algo (un mensaje, CV Coins, Discord vinculado, una partida, un mueble, lo que sea) no se borra nunca: sigue
// limitada (confirmados.js) hasta que confirme. "Vacia" es que no tenga una sola fila en NINGUNA tabla, salvo en las de
// RUTINA (lo que el club anota solo de cualquier cuenta). Una tabla nueva cuenta como algo propio hasta que se la anote.
//
// Las que nunca pusieron un email (de antes de que fuera obligatorio) no tienen adonde avisarles: a los 30 dias se borran.
// Nunca se tocan las de los administradores, los revisores de las tiendas, los bots, los invitados ni las baneadas.
'use strict';

const DIA = 864e5, AR = 3 * 36e5;
const AVISA = 25, BORRA = 30, PLAZO = 5; // dias
const TOPE_MAILS = 40, TOPE_BORRAR = 30; // por dia; si hay mas para borrar, algo anda mal: no se borra ninguna
const CLAVE = 'puente_sin_confirmar';
const MOTIVO = 'No confirmó el email en 30 días';

let db = null, io = null, log = () => {}, warn = () => {};
let corriendo = false;
const hecho = {}; // en que dia se termino cada cosa (los mails y el borrado): lo pesado, una vez por dia
const respiro = () => new Promise((ok) => setImmediate(ok)); // (que el chat atienda lo suyo entre una cuenta y otra)

function encendido() {
  if (!db || String(process.env.PUENTE_SIN_CONFIRMAR || '').trim() === '0') return false;
  try { return (db.prepare('SELECT value FROM server_settings WHERE key = ?').get(CLAVE) || {}).value === 'activo'; } catch { return false; }
}

// ── Las tablas ──
// Lo que el club anota solo de cualquier cuenta: no cuenta como algo propio
const RUTINA = new Set(`
  users server_settings deleted_users channel_members user_roles eula_acceptances read_positions thread_reads user_ips
  user_preferences user_channel_prefs sound_preferences user_signing_keys account_recovery_codes push_subscriptions fcm_tokens
  foro_unidos foro_lecturas
  puente_accesos puente_permisos puente_campana puente_dispositivos puente_emails puente_email_codigos puente_email_cambios
  puente_email_envios puente_sesiones puente_sin_clave puente_idioma puente_origenes puente_presencia puente_primer_dia
  puente_uso puente_app_uso puente_activos puente_funciones puente_bienvenida_mail puente_sin_confirmar puente_android_web
  puente_busco_envios puente_resumen_envios puente_resumen_bajas puente_invitaciones_play puente_recordatorio_play
  puente_play_ronda3 puente_pedidos_opinion puente_capa2_minutos
  puente_hotel_jugadores puente_hotel_visitas
`.trim().split(/\s+/));
// De estas, solo estas columnas: el foro viejo numeraba las cuentas de otra manera, en el hotel visitar no es tener, y de las
// invitaciones cuenta haber traido a alguien, no haber venido por una
const SOLO = { puente_hotel_anfitrion: ['dueno'], foro_viejo_personas: ['haven_user_id'], puente_invitaciones: ['invita_id'] };
const AJENA = /^(sqlite_|messages|media_|foro_viejo_(?!personas$))/; // (los mensajes se miran aparte: todos juntos, de una sola pasada)
// Como se llaman las columnas con el numero de una cuenta (ademas de las que apuntan a users)
const COLUMNA = /^(u|haven|dueno|creador|autor|blancas|negras|j1|j2|ganador|de|para|por|seguidor|seguido|jugador|receptor|(haven_user|user|creador|autor|de|para|otro|vendedor|comprador|bloqueado|denunciante|objetivo|quien|peer|invita|invitado|recipient|requester|revisor|jugador|usuario|cuenta|miembro)_id)$|_(by|por)$/;

function columnas() {
  const l = [];
  for (const { name: t } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all()) {
    if (RUTINA.has(t) || AJENA.test(t)) continue;
    const q = '"' + t.replace(/"/g, '""') + '"';
    const apuntan = new Set(db.pragma(`foreign_key_list(${q})`).filter((f) => f.table === 'users').map((f) => f.from));
    for (const { name: c } of db.pragma(`table_info(${q})`)) {
      if (SOLO[t] ? SOLO[t].includes(c) : apuntan.has(c) || COLUMNA.test(c)) l.push([t, c, `SELECT 1 FROM ${q} WHERE "${c}" = CAST(? AS INTEGER) LIMIT 1`]);
    }
  }
  return l;
}
// Donde tiene algo propio ('' si esta vacia). Sin mirar los mensajes: eso, en conMensajes
function tieneAlgo(id, cols = columnas()) {
  for (const [t, c, sql] of cols) if (db.prepare(sql).get(id)) return `${t}.${c}`;
  // un mensaje directo, aunque lo haya escrito la otra persona
  if (db.prepare('SELECT 1 FROM channel_members m JOIN channels c ON c.id = m.channel_id WHERE m.user_id = ? AND c.is_dm = 1 LIMIT 1').get(id)) return 'mensaje directo';
  // una sala en CV Hotel
  try { if (db.prepare("SELECT 1 FROM puente_hotel_salas WHERE CAST(json_extract(datos, '$.meta.dueno.id') AS INTEGER) = CAST(? AS INTEGER) LIMIT 1").get(id)) return 'sala del hotel'; } catch { /* sin el hotel */ }
  return '';
}
// (messages.user_id no tiene indice: recorrerla lleva unos 0,2 s; por eso todas las cuentas en una sola pasada)
function conMensajes(ids) {
  if (!ids.length) return new Set();
  return new Set(db.prepare(`SELECT DISTINCT user_id u FROM messages WHERE user_id IN (${ids.map(Number).join(',')})`).all().map((r) => r.u));
}

// ── ¿Cuando se uso por ultima vez? ──
const USOS = [['puente_uso', 'user_id', 'dia'], ['puente_app_uso', 'user_id', 'dia'], ['puente_activos', 'user_id', 'dia'], ['puente_funciones', 'user_id', 'dia'],
  ['puente_presencia', 'haven_user_id', 'visto'], ['puente_sesiones', 'haven_user_id', 'vista'], ['puente_dispositivos', 'user_id', 'visto'],
  ['user_ips', 'user_id', 'last_seen'], ['puente_hotel_visitas', 'user_id', 'dia'], ['puente_android_web', 'user_id', 'ultimo']];
// Un dia suelto (AAAA-MM-DD, de Argentina) vale hasta que termina ese dia; el resto, en milisegundos, segundos o texto UTC
function momento(v) {
  if (v == null || v === '') return 0;
  if (/^\d{4}-\d\d-\d\d$/.test(v)) return Date.parse(v + 'T23:59:59-03:00') || 0;
  const n = Number(v);
  if (Number.isFinite(n)) return n > 1e12 ? n : n * 1000;
  return Date.parse(String(v).replace(' ', 'T') + (/Z$|[+-]\d\d:?\d\d$/.test(String(v)) ? '' : 'Z')) || 0;
}
function ultimoUso(id, creada) {
  let t = momento(creada);
  for (const [tabla, quien, cuando] of USOS) {
    try { for (const r of db.prepare(`SELECT MAX(${cuando}) v FROM ${tabla} WHERE ${quien} = ?`).all(id)) t = Math.max(t, momento(r.v)); } catch { /* sin esa tabla */ }
  }
  return t;
}

const diaAR = (ms) => new Date(ms - AR).toISOString().slice(0, 10);
const horaAR = (ms) => new Date(ms - AR).getUTCHours();

// ── Las cuentas ──
// Un email que ya es de otra cuenta (confirmada): el boton del mail no le serviria, asi que es como no tener
const deOtra = (email, id) => !!db.prepare('SELECT 1 FROM puente_emails WHERE email = ? AND confirmado = 1 AND haven_user_id != ?').get(email, id);

// Las comunes sin confirmar, con lo que hace falta para decidir. avisable: tiene un email propio a donde avisarle. algo: donde tiene algo propio. borra: el dia en que se borra
// (el que se le dijo en el mail; si no se le aviso, el que le tocaria si se le avisa hoy). toca: 'avisar', 'borrar' o ''
async function lista(ahora = Date.now()) {
  const limite = Math.floor((ahora - AVISA * DIA) / 1000);
  const filas = db.prepare(`
    SELECT u.id, u.username usuario, COALESCE(NULLIF(u.display_name, ''), u.username) nombre, u.created_at creada, IFNULL(e.email, '') email
    FROM users u LEFT JOIN puente_emails e ON e.haven_user_id = u.id
    WHERE IFNULL(u.is_guest, 0) = 0 AND IFNULL(u.is_admin, 0) = 0 AND IFNULL(u.is_bot, 0) = 0 AND u.username != 'discord-historial'
      AND IFNULL(e.confirmado, 0) = 0 AND NOT EXISTS (SELECT 1 FROM bans b WHERE b.user_id = u.id)
      AND CAST(strftime('%s', u.created_at) AS INTEGER) <= ?
    ORDER BY u.id`).all(limite).filter((u) => !require('./revisores.js').esRevisor(db, u.id));
  const cols = columnas(), avisos = new Map(db.prepare('SELECT user_id, avisado, borra FROM puente_sin_confirmar').all().map((r) => [r.user_id, r]));
  for (const u of filas) {
    u.avisable = !!u.email && !deOtra(u.email, u.id);
    u.uso = ultimoUso(u.id, u.creada);
    u.quieta = (ahora - u.uso) / DIA;
    u.algo = u.quieta < AVISA ? '' : tieneAlgo(u.id, cols); // (a la que se uso hace poco no le toca nada: ni se mira)
    await respiro();
  }
  const escribieron = conMensajes(filas.filter((u) => !u.algo && u.quieta >= AVISA).map((u) => u.id));
  for (const u of filas) {
    if (!u.algo && escribieron.has(u.id)) u.algo = 'messages.user_id';
    const a = avisos.get(u.id);
    u.aviso = a && u.uso <= a.avisado ? a : null; // (la usaron despues del mail: ese aviso ya no vale)
    u.borra = u.aviso ? u.aviso.borra : diaAR(Math.max(u.avisable ? ahora + PLAZO * DIA : ahora, u.uso + BORRA * DIA));
    if (u.algo || u.quieta < AVISA) u.toca = '';
    else if (u.avisable && !u.aviso) u.toca = 'avisar';
    else u.toca = u.quieta >= BORRA && diaAR(ahora) >= u.borra ? 'borrar' : '';
  }
  return filas;
}

// Se mira todo de nuevo justo antes, en la misma transaccion. Las filas de rutina se van con la cuenta, igual que cuando la
// borra un administrador (socketHandlers/moderation.js), y queda anotada en la lista de cuentas eliminadas del admin
function borrar(id, ahora = Date.now()) {
  if (!encendido()) return false;
  if (io) for (const [, s] of io.of('/').sockets) if (s.user && Number(s.user.id) === Number(id)) return false;
  return db.transaction(() => {
    const u = db.prepare(`SELECT u.id, u.username, u.display_name, u.created_at FROM users u LEFT JOIN puente_emails e ON e.haven_user_id = u.id
      WHERE u.id = ? AND IFNULL(u.is_guest, 0) = 0 AND IFNULL(u.is_admin, 0) = 0 AND IFNULL(u.is_bot, 0) = 0 AND IFNULL(e.confirmado, 0) = 0`).get(id);
    if (!u || require('./revisores.js').esRevisor(db, id) || ahora - ultimoUso(id, u.created_at) < BORRA * DIA || tieneAlgo(id) || conMensajes([id]).size) return false;
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    db.prepare('INSERT INTO deleted_users (username, display_name, reason, deleted_by) VALUES (?, ?, ?, NULL)').run(u.username, u.display_name, MOTIVO);
    db.prepare('DELETE FROM puente_sin_confirmar WHERE user_id = ?').run(id);
    return true;
  })();
}

// Los mails, de 11 a 20; el borrado, de 5 a 8 de la mañana (cada cuenta traba el chat unas decimas de segundo: van de a una)
async function revisar(o = {}) {
  const r = { avisadas: 0, borradas: 0 };
  if (corriendo || !encendido()) return r;
  const ahora = o.ahora ?? Date.now(), hoy = diaAR(ahora), hora = horaAR(ahora);
  const mails = hora >= 11 && hora < 20 && hecho.mails !== hoy, borrado = hora >= 5 && hora < 8 && hecho.borrado !== hoy;
  if (!mails && !borrado) return r;
  corriendo = true;
  const pausa = (ms) => new Promise((ok) => setTimeout(ok, o.pausa ?? ms));
  try {
    const todas = await lista(ahora), email = o.email || require('./email.js');
    if (mails && email.on()) {
      const van = todas.filter((x) => x.toca === 'avisar').slice(0, TOPE_MAILS);
      let fallas = 0, quedan = false;
      for (const u of van) {
        if (!encendido() || !email.hayLugarMasivo()) { quedan = true; break; }
        const m = await email.enviarUltimoAviso(u.id, u.borra);
        if (m && m.skip) continue;
        if (!m || !m.ok) { quedan = true; if (++fallas >= 3) { warn('sin-confirmar: tres mails seguidos fallaron, se sigue despues'); break; } continue; }
        fallas = 0;
        db.prepare('INSERT INTO puente_sin_confirmar (user_id, avisado, borra) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET avisado = excluded.avisado, borra = excluded.borra').run(u.id, ahora, u.borra);
        db.prepare('INSERT INTO puente_email_envios (enviado, tipo, clave) VALUES (?, ?, ?)').run(ahora, 'ultimo-aviso', String(u.id));
        r.avisadas++;
        await pausa(1500);
      }
      if (!quedan) hecho.mails = hoy;
    }
    if (borrado) {
      const van = todas.filter((x) => x.toca === 'borrar');
      if (van.length > TOPE_BORRAR) warn(`sin-confirmar: hay ${van.length} cuentas para borrar en un dia (el tope es ${TOPE_BORRAR}): no se borra ninguna, hay que mirar por que`);
      else for (const u of van) {
        try { if (borrar(u.id, ahora)) { r.borradas++; log(`sin-confirmar: se borro Haven #${u.id} (${u.usuario}): vacia, sin uso y sin confirmar el email`); } } catch (err) { warn(`sin-confirmar: no se pudo borrar Haven #${u.id}:`, err.message); }
        await pausa(15e3);
      }
      hecho.borrado = hoy;
    }
    if (r.avisadas) log(`sin-confirmar: ${r.avisadas} ultimo${r.avisadas === 1 ? '' : 's'} aviso${r.avisadas === 1 ? '' : 's'} por mail`);
    return r;
  } finally { corriendo = false; }
}

function setup(ctx) {
  ({ db, io = null, log, warn } = ctx);
  db.exec('CREATE TABLE IF NOT EXISTS puente_sin_confirmar (user_id INTEGER PRIMARY KEY, avisado INTEGER NOT NULL, borra TEXT NOT NULL)');
  if (ctx.sinReloj) return;
  setInterval(() => revisar().catch((err) => warn('sin-confirmar:', err.message)), 30 * 60e3).unref();
  setTimeout(() => revisar().catch((err) => warn('sin-confirmar:', err.message)), 5 * 60e3).unref();
  log(`sin-confirmar: ${encendido() ? 'encendido (ultimo mail a los 25 dias, borrado a los 30)' : 'apagado'}`);
}

module.exports = { setup, encendido, lista, revisar, _test: { RUTINA, hecho, columnas, tieneAlgo, conMensajes, momento, ultimoUso, borrar, diaAR, CLAVE, MOTIVO, usar: (d) => { db = d; } } };
