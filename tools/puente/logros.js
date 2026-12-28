// Medallas, rachas, "Tu historia" y el resumen de la semana (#que-paso).
//
// Una persona es su cuenta de Haven y, si la vinculo, su cuenta de Discord:
// cuenta todo lo que escribio de los dos lados (puente_autores dice quien
// escribio cada mensaje de Discord). Los mensajes directos no entran en nada
// de lo que se muestra a otros.
//
//  - Rachas: dias seguidos escribiendo desde Haven (tabla puente_dias, al dia
//    cada 2 minutos). Los dias son de la hora de Argentina (PUENTE_ZONA_HORAS).
//  - Medallas: se calculan al pedirlas (GET /puente/api/logros/medallas?u=<id>).
//  - Tu historia: GET /puente/api/logros/historia (la de la sesion).
//  - Resumen: los lunes a las 10, de la semana anterior, en el canal de Discord
//    PUENTE_RESUMEN_CANAL ("que-paso"); llega a Haven como cualquier mensaje.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const TARJETAS_DIR = process.env.PUENTE_TARJETAS_DIR || '/data/uploads/puente-tarjetas';
const escHtml = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── Lo que se sube para compartir la historia (TARJETAS_DIR) ──
// Las tarjetas (jpg/png) y los videos (mp4/webm). Cada uno lleva al lado un <id>.json con quien lo subio. Limites
// (9/12/2026: antes la pagina subia sola un video HD de 12 a 21 MB a cada persona que la abria, sin revisar nada):
//  - los videos tienen que ser mp4 o webm de verdad (se mira el principio del archivo) y van directo al disco;
//  - cada persona sube hasta 20 tarjetas y 4 videos por dia, y de sus videos queda solo el ultimo sin publicar
//    (los publicados en #cosas quedan siempre: el mensaje los muestra);
//  - si la carpeta pasa de 1,5 GB no se acepta nada mas (y se avisa en el registro);
//  - cada hora se borran los videos sin publicar de mas de 2 dias y las tarjetas de mas de 30.
const TOPE_CARPETA = 1.5 * 1024 ** 3;
const subidasHoy = new Map();
function contarSubida(uid, tipo, max) {
  const k = `${uid}:${tipo}:${new Date().toISOString().slice(0, 10)}`;
  const n = (subidasHoy.get(k) || 0) + 1;
  if (n > max) return false;
  if (subidasHoy.size > 5000) subidasHoy.clear();
  subidasHoy.set(k, n);
  return true;
}
function tamCarpeta() {
  let t = 0;
  try { for (const f of fs.readdirSync(TARJETAS_DIR)) { try { t += fs.statSync(path.join(TARJETAS_DIR, f)).size; } catch { /* se borro */ } } } catch { /* sin carpeta */ }
  return t;
}
const metaDe = (id) => { try { return JSON.parse(fs.readFileSync(path.join(TARJETAS_DIR, `${id}.json`), 'utf8')); } catch { return null; } };
const guardarMeta = (id, m) => fs.writeFileSync(path.join(TARJETAS_DIR, `${id}.json`), JSON.stringify(m));
const borrarSubida = (id, ext) => {
  try { fs.unlinkSync(path.join(TARJETAS_DIR, `${id}.${ext}`)); } catch { /* ya no estaba */ }
  try { fs.unlinkSync(path.join(TARJETAS_DIR, `${id}.json`)); } catch { /* sin datos */ }
};
// De los videos de alguien queda solo el ultimo que no publico
function borrarVideosSinPublicar(uid) {
  let archivos = [];
  try { archivos = fs.readdirSync(TARJETAS_DIR); } catch { return; }
  for (const f of archivos) {
    const m = /^([a-f0-9]{8,12})\.json$/.exec(f);
    if (!m) continue;
    const meta = metaDe(m[1]);
    if (meta && meta.video && meta.u === uid && !meta.publicado) borrarSubida(m[1], meta.ext);
  }
}
function limpiarTarjetas() {
  let archivos = [];
  try { archivos = fs.readdirSync(TARJETAS_DIR); } catch { return; }
  const ahora = Date.now();
  // Los videos de antes de esto no tienen sus datos: los que estan en algun mensaje de #cosas quedan como publicados
  const sinDatos = archivos.filter((f) => /^[a-f0-9]{8,12}\.(mp4|webm)$/.test(f) && !archivos.includes(f.replace(/\.\w+$/, '.json')));
  if (sinDatos.length && db) {
    let enCosas = '';
    try {
      const ch = db.prepare("SELECT id FROM channels WHERE LOWER(name) = 'cosas' AND COALESCE(is_dm, 0) = 0 LIMIT 1").get();
      if (ch) enCosas = db.prepare("SELECT GROUP_CONCAT(content, ' ') t FROM messages WHERE channel_id = ? AND created_at >= '2026-12-06' AND content LIKE '%/uploads/puente-tarjetas/%'").get(ch.id).t || '';
    } catch { /* sin la tabla */ }
    for (const f of sinDatos) {
      const [id, ext] = f.split('.');
      let st = null; try { st = fs.statSync(path.join(TARJETAS_DIR, f)); } catch { continue; }
      try { guardarMeta(id, { u: null, ext, at: Math.round(st.mtimeMs), video: true, publicado: enCosas.includes(`/uploads/puente-tarjetas/${f}`) }); } catch { /* sin lugar */ }
    }
  }
  for (const f of archivos) {
    const sube = /\.subiendo$/.test(f);
    const m = /^([a-f0-9]{8,12})\.(jpg|png|mp4|webm)$/.exec(f);
    if (!m && !sube) continue;
    let st = null; try { st = fs.statSync(path.join(TARJETAS_DIR, f)); } catch { continue; }
    if (sube) { if (ahora - st.mtimeMs > 3600e3) { try { fs.unlinkSync(path.join(TARJETAS_DIR, f)); } catch { /* ya no estaba */ } } continue; }
    const video = m[2] === 'mp4' || m[2] === 'webm', meta = metaDe(m[1]);
    const vence = video ? (meta && meta.publicado ? Infinity : 2 * 864e5) : 30 * 864e5;
    if (ahora - st.mtimeMs > vence) borrarSubida(m[1], m[2]);
  }
}
// El texto que acompaña la historia en #cosas: sin menciones que avisen ni enlaces armados
function limpiarTexto(s) {
  return String(s || '')
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/@/g, '@\u200b')
    .replace(/\s+/g, ' ').trim().slice(0, 200);
}
// Un silencio de moderacion vigente (el mismo aviso que le da Haven al mandar un mensaje), o null
function silencio(uid) {
  try { const mp = require('/app/src/db/messagePosting.js'); return mp.muteNotice(mp.getActiveMute(db, uid)) || null; } catch { return null; }
}
const publicadas = new Map(); // persona -> cuando compartio su historia en #cosas (una vez cada 6 horas)
let db, api, apiFiles, log, warn, getGuildId, appName, community, publicUrl, postInHaven, locked;
const ZONE_H = Number(process.env.PUENTE_ZONA_HORAS || -3);   // Argentina
const SUMMARY_CHANNEL = String(process.env.PUENTE_RESUMEN_CANAL || 'que-paso');
const SUMMARY_DAY = 1, SUMMARY_HOUR = 10;                      // lunes 10:00
const PIONEER_UNTIL = process.env.PUENTE_PIONEROS_HASTA || '';  // fecha (AAAA-MM-DD) hasta la que se gana "Pionero"
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map();

function setup(ctx) {
  ({ db, api, apiFiles, log, warn, getGuildId, appName, community, publicUrl, postInHaven } = ctx);
  locked = ctx.lockedChannelIds || (() => new Set());
  db.exec(`
    CREATE TABLE IF NOT EXISTS puente_dias (
      haven_user_id INTEGER NOT NULL,
      dia TEXT NOT NULL,
      n INTEGER NOT NULL,
      PRIMARY KEY (haven_user_id, dia)
    );
    CREATE TABLE IF NOT EXISTS puente_recuerdos (
      dia TEXT PRIMARY KEY,
      message_id INTEGER,
      discord_message_id TEXT,
      at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_puente_recuerdos_msg ON puente_recuerdos(message_id);
    CREATE TABLE IF NOT EXISTS puente_semanas (
      semana TEXT PRIMARY KEY,
      datos TEXT NOT NULL,
      discord_message_id TEXT,
      at INTEGER NOT NULL
    );
  `);
  // La primera vez no se publica la semana anterior (puede ser de antes de usar esto)
  if (!db.prepare('SELECT 1 FROM puente_semanas LIMIT 1').get()) {
    db.prepare('INSERT OR IGNORE INTO puente_semanas (semana, datos, at) VALUES (?, ?, ?)').run(weekStartArt(Date.now() - 7 * 864e5).day, '{"omitida":true}', Date.now());
  }
  // "Un día como hoy" arranca al dia siguiente de instalarlo (no de golpe al encender)
  if (!db.prepare('SELECT 1 FROM puente_recuerdos LIMIT 1').get()) {
    db.prepare('INSERT OR IGNORE INTO puente_recuerdos (dia, message_id, at) VALUES (?, NULL, ?)').run(dayOf(Date.now()), Date.now());
  }
  setTimeout(() => { try { updateDays(); } catch (err) { warn('logros: dias:', err.message); } }, 30 * 1000);
  setTimeout(() => { anunciarHistoria2026().catch(err => warn('logros: anuncio 2026:', err.message)); }, 25 * 1000).unref();
  setInterval(() => { try { updateDays(); } catch (err) { warn('logros: dias:', err.message); } }, 2 * 60 * 1000);
  setInterval(() => { maybePostSummary().catch(err => warn('logros: resumen:', err.message)); }, 10 * 60 * 1000);
  // lo que se subio para compartir la historia: los videos sin publicar de mas de 2 dias, las tarjetas de mas de 30
  setTimeout(() => { try { limpiarTarjetas(); } catch (err) { warn('logros: limpiar historias:', err.message); } }, 90 * 1000).unref();
  setInterval(() => { try { limpiarTarjetas(); } catch (err) { warn('logros: limpiar historias:', err.message); } }, 3600 * 1000).unref();
  setInterval(() => { maybePostMemory().catch(err => warn('logros: recuerdo:', err.message)); }, 10 * 60 * 1000);
  // Rehacer recuerdos editandolos (para el admin del servidor): un archivo
  // /opt/haven/haven-data/puente-recuerdo-editar (en el contenedor /data/...) con
  // una linea por recuerdo: "AAAA-MM-DD" (edita su propio mensaje) o
  // "AAAA-MM-DD <id del mensaje de Discord>" (lo pone en ese otro mensaje del bot).
  setInterval(async () => {
    const flag = '/data/puente-recuerdo-editar';
    if (!fsMedia.existsSync(flag)) return;
    let lines = [];
    try { lines = fsMedia.readFileSync(flag, 'utf8').split('\n').map(l => l.trim()).filter(Boolean); fsMedia.unlinkSync(flag); } catch { return; }
    const ok = lines.every(l => /^\d{4}-\d{2}-\d{2}(?: \d{15,25})?$/.test(l));
    if (!ok) { warn('logros: recuerdo a editar: lineas no validas, no hago nada'); return; }
    for (const l of lines) {
      const [dia, into] = l.split(' ');
      try { log('logros: recuerdo editado:', JSON.stringify(await editMemory(dia, into))); } catch (err) { warn('logros: recuerdo editado:', err.message); }
    }
  }, 30 * 1000).unref();
}

// Aviso único (campanita + push) a todos los usuarios reales para que vean su Historia 2026
async function anunciarHistoria2026() {
  const clave = 'puente_anuncio_historia_2026';
  if (db.prepare('SELECT 1 FROM server_settings WHERE key = ?').get(clave)) return;
  db.prepare('INSERT OR REPLACE INTO server_settings (key, value) VALUES (?, ?)').run(clave, String(Date.now()));
  const campana = require('./campana.js');
  const avisos = require('./avisos.js');
  const base = String((typeof publicUrl === 'function' ? publicUrl() : publicUrl) || '').replace(/\/+$/, '');
  const urlWeb = `${base}/historia2026`;
  const titulo = '✨ ¡Ya está lista tu Historia 2026!';
  const cuerpo = 'Mirá tu año en Círculo Vicioso: mensajes, canales top, CV Coins, juegos y compartilo en redes.';
  const usuarios = db.prepare("SELECT id FROM users WHERE COALESCE(is_guest, 0) = 0 AND username != 'discord-historial'").all();
  let camp = 0, push = 0;
  for (let i = 0; i < usuarios.length; i++) {
    const uid = usuarios[i].id;
    try {
      campana.registrar(uid, { origen: 'chat', titulo, texto: cuerpo, url: urlWeb, clave: 'historia-2026' });
      camp++;
    } catch (err) { warn('logros: campana 2026:', err.message); }
    try {
      avisos.avisarUsuario(uid, { title: titulo, body: 'Mirá tu resumen del año en Círculo Vicioso y compartilo en redes.', url: '/historia2026', tag: 'historia-2026' });
      push++;
    } catch (err) { warn('logros: push 2026:', err.message); }
    if ((i + 1) % 20 === 0) await new Promise(r => setTimeout(r, 250));
  }
  log(`logros: anuncio Historia 2026 enviado (campana=${camp}, push=${push}, total=${usuarios.length})`);
}


// ── Fechas ───────────────────────────────────────────────────────────────
const parseTs = s => Date.parse(String(s).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z'));
const sqlTs = ms => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const local = ms => new Date(ms + ZONE_H * 3600e3);              // en UTC = hora local
const dayOf = ms => local(ms).toISOString().slice(0, 10);
const SQL_DAY = `date(created_at, '${ZONE_H >= 0 ? '+' : ''}${ZONE_H} hours')`;
// Lunes 00:00 (hora local) de la semana de ms
function weekStartArt(ms) {
  const l = local(ms);
  const back = (l.getUTCDay() + 6) % 7;
  const startLocal = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate() - back);
  return { day: new Date(startLocal).toISOString().slice(0, 10), ms: startLocal - ZONE_H * 3600e3 };
}
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const num = n => Number(n).toLocaleString('es-AR');

// ── Quien es quien ───────────────────────────────────────────────────────
const ghost = () => { const g = db.prepare("SELECT id FROM users WHERE username = 'discord-historial'").get(); return g ? g.id : -1; };
const linkOf = havenId => db.prepare('SELECT discord_user_id FROM puente_vinculos WHERE haven_user_id = ?').get(havenId);
const userRow = id => db.prepare('SELECT id, username, COALESCE(display_name, username) nombre, avatar, created_at, is_admin FROM users WHERE id = ?').get(id);
// Mensajes escritos desde Haven (ni importados ni traidos de Discord)
const FROM_HAVEN = `m.imported_from IS NULL AND COALESCE(m.is_webhook, 0) = 0 AND NOT EXISTS (SELECT 1 FROM puente_autores pa WHERE pa.message_id = m.id)`;

// ── Rachas ───────────────────────────────────────────────────────────────
function updateDays() {
  const key = 'puente_dias_ultimo';
  const last = Number((db.prepare('SELECT value FROM server_settings WHERE key = ?').get(key) || {}).value || 0);
  const max = (db.prepare('SELECT MAX(id) id FROM messages').get() || {}).id || 0;
  if (max <= last) return;
  const rows = db.prepare(`SELECT m.user_id u, ${SQL_DAY.replace('created_at', 'm.created_at')} dia, COUNT(*) n FROM messages m
    WHERE m.id > ? AND m.id <= ? AND m.user_id IS NOT NULL AND m.user_id != ? AND ${FROM_HAVEN} GROUP BY 1, 2`).all(last, max, ghost());
  const up = db.prepare('INSERT INTO puente_dias (haven_user_id, dia, n) VALUES (?, ?, ?) ON CONFLICT(haven_user_id, dia) DO UPDATE SET n = n + excluded.n');
  db.transaction(() => {
    for (const r of rows) if (r.dia) up.run(r.u, r.dia, r.n);
    db.prepare('INSERT OR REPLACE INTO server_settings (key, value) VALUES (?, ?)').run(key, String(max));
  })();
}

function streaks(havenId) {
  const days = db.prepare('SELECT dia FROM puente_dias WHERE haven_user_id = ? ORDER BY dia').all(havenId).map(r => r.dia);
  let best = 0, run = 0, prev = null;
  for (const d of days) {
    run = prev && Date.parse(d) - Date.parse(prev) === 864e5 ? run + 1 : 1;
    best = Math.max(best, run); prev = d;
  }
  const today = dayOf(Date.now()), yesterday = dayOf(Date.now() - 864e5);
  const current = prev === today || prev === yesterday ? run : 0;
  return { actual: current, mejor: best, dias: days.length, hoy: prev === today };
}

// ── Mensajes de una persona ──────────────────────────────────────────────
function personMessages(havenId, yr = null) {
  const l = linkOf(havenId);
  const cols = 'm.id, m.channel_id, m.created_at, m.content, m.reply_to';
  // De un año: solo los de ese año (con un dia de margen de cada lado por la hora de Argentina; despues se filtra
  // exacto). yr ya viene validado (un entero entre 2020 y 2035)
  const rango = Number.isInteger(yr) ? ` AND m.created_at >= '${yr - 1}-12-31' AND m.created_at < '${yr + 1}-01-02'` : '';
  const discord = l ? db.prepare(`SELECT ${cols}, 0 h FROM puente_autores pa JOIN messages m ON m.id = pa.message_id WHERE pa.discord_user_id = ?${rango}`).all(String(l.discord_user_id)) : [];
  const haven = db.prepare(`SELECT ${cols}, 1 h FROM messages m WHERE m.user_id = ? AND ${FROM_HAVEN}${rango}`).all(havenId);
  return { link: l, rows: discord.concat(haven) };
}

const channelMap = () => {
  const m = new Map();
  for (const c of db.prepare('SELECT id, name, code, is_dm, is_forum, discord_channel_id, parent_channel_id FROM channels').all()) m.set(c.id, c);
  return m;
};
// Canales que cualquiera puede ver: ni mensajes directos ni privados
function publicChannel(c, lockedIds) { return c && !c.is_dm && !lockedIds.has(c.id); }

// Cuantos mensajes tiene cada persona (para el puesto), cada hora
let rankCache = null;
function ranking() {
  if (rankCache && Date.now() - rankCache.at < 3600e3) return rankCache;
  const counts = new Map();
  for (const r of db.prepare('SELECT discord_user_id d, COUNT(*) n FROM puente_autores GROUP BY 1').all()) counts.set('d' + r.d, r.n);
  const links = new Map(db.prepare('SELECT haven_user_id h, discord_user_id d FROM puente_vinculos').all().map(r => [r.h, r.d]));
  // (los escritos desde Haven, de puente_dias: los mismos que contaba recorrer los 1,6 millones de mensajes, en 1 ms)
  for (const r of db.prepare('SELECT haven_user_id u, SUM(n) n FROM puente_dias WHERE haven_user_id != ? GROUP BY 1').all(ghost())) {
    const k = links.has(r.u) ? 'd' + links.get(r.u) : 'h' + r.u;
    counts.set(k, (counts.get(k) || 0) + r.n);
  }
  const sorted = [...counts.values()].sort((a, b) => b - a);
  rankCache = { at: Date.now(), sorted, counts, total: sorted.length };
  return rankCache;
}
const placeOf = (n, r = ranking()) => { let lo = 0; while (lo < r.sorted.length && r.sorted[lo] > n) lo++; return { puesto: lo + 1, de: r.total }; };
// El puesto de un año ("#5 de las 600 personas que escribieron en 2026"): como ranking(), con los mensajes de ese año. Solo
// en el hilo aparte (recorre los ~70.000 mensajes del año, unos 150 ms); queda guardado 6 horas
const rankAnio = new Map();
function rankingAnio(yr) {
  const hit = rankAnio.get(yr);
  if (hit && Date.now() - hit.at < 6 * 3600e3) return hit;
  const counts = new Map();
  const desde = `${yr}-01-01 03:00:00`, hasta = `${yr + 1}-01-01 03:00:00`; // (el año de Argentina, en UTC)
  // (CROSS JOIN: primero los mensajes del año y despues su autor de Discord; al reves recorre 1,5 millones)
  for (const r of db.prepare('SELECT pa.discord_user_id d, COUNT(*) n FROM messages m CROSS JOIN puente_autores pa ON pa.message_id = m.id WHERE m.created_at >= ? AND m.created_at < ? GROUP BY 1').all(desde, hasta)) counts.set('d' + r.d, r.n);
  const links = new Map(db.prepare('SELECT haven_user_id h, discord_user_id d FROM puente_vinculos').all().map(r => [r.h, r.d]));
  for (const r of db.prepare('SELECT haven_user_id u, SUM(n) n FROM puente_dias WHERE dia >= ? AND dia <= ? AND haven_user_id != ? GROUP BY 1').all(`${yr}-01-01`, `${yr}-12-31`, ghost())) {
    const k = links.has(r.u) ? 'd' + links.get(r.u) : 'h' + r.u;
    counts.set(k, (counts.get(k) || 0) + r.n);
  }
  const sorted = [...counts.values()].sort((a, b) => b - a);
  const out = { at: Date.now(), sorted, counts, total: sorted.length };
  rankAnio.set(yr, out);
  return out;
}

// Emojis personalizados de Haven: nombre -> imagen, y el id de Discord de los importados -> nombre
let customCache = null;
function customEmojis() {
  if (customCache && Date.now() - customCache.at < CACHE_MS) return customCache;
  const url = new Map(db.prepare('SELECT name, filename FROM custom_emojis').all().map(r => [r.name, '/uploads/' + r.filename]));
  let byDiscord = new Map();
  try { byDiscord = new Map(db.prepare('SELECT discord_id, name FROM puente_emojis').all().map(r => [String(r.discord_id), r.name])); } catch { /* sin la tabla */ }
  customCache = { at: Date.now(), url, byDiscord };
  return customCache;
}

// Los archivos de Haven: "[file:nombre](/uploads/x|tamaño)"
const FILE_LINK_RE = /\[file:([^\]\n]+)\]\(((?:spoiler-img:)?\/uploads\/[^\s|)]+)(?:\|[^)\n]*)?\)/g;
function excerpt(s, n = 140) {
  let t = String(s || '').replace(FILE_LINK_RE, '📎').replace(/!\[[^\]]*\]\([^)]*\)/g, '🖼️').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/(^|\s)\/uploads\/\S+/g, '$1🖼️').replace(/<a?:(\w+):\d+>/g, ':$1:').replace(/\s+/g, ' ').trim();
  if (t.length > n) t = t.slice(0, n - 1).trimEnd() + '…';
  return t.replace(/@(everyone|here)/gi, '@​$1'); // citado, nunca avisa a todos
}
function messageUrl(m, channels) {
  const c = channels.get(m.channel_id);
  if (!c) return null;
  const base = (publicUrl || '').replace(/\/+$/, '');
  return `${base}/app?channel=${encodeURIComponent(c.code)}&message=${m.id}`;
}

// ── Tu historia ──────────────────────────────────────────────────────────
// Lo que sale de recorrer los mensajes de una persona, de un año o de siempre. Es lo pesado (hasta 100.000 mensajes
// en las cuentas de Discord mas viejas): corre en el hilo aparte (logros-calculo.js, con su conexion de solo lectura),
// nunca en el del chat. lockedIds: los canales privados (los manda el hilo del chat con cada pedido).
function agregadosDe(havenId, yr, lockedIds) {
  const u = userRow(havenId);
  if (!u) return null;
  const { link, rows } = personMessages(havenId, yr);
  const channels = channelMap();
  const pubAll = rows.filter(m => publicChannel(channels.get(m.channel_id), lockedIds)).sort((a, b) => a.id - b.id);
  const pub = yr ? pubAll.filter(m => { const ms = parseTs(m.created_at); return Number.isFinite(ms) && local(ms).getUTCFullYear() === yr; }) : pubAll;
  const byTime = pub.slice().sort((a, b) => parseTs(a.created_at) - parseTs(b.created_at));
  const perChannel = new Map(), perYear = new Map(), hours = new Array(24).fill(0), weekdays = new Array(7).fill(0), emojis = new Map();
  const custom = customEmojis();
  let words = 0, fromHaven = 0, foroPosts = 0;
  const dias = new Set(), porMes = new Map(), porDia = new Map();
  const topDe = (map) => { let k = null, n = 0; for (const [kk, nn] of map) if (nn > n) { k = kk; n = nn; } return k === null ? null : { k, n }; };
  for (const m of pub) {
    const ms = parseTs(m.created_at);
    if (!Number.isFinite(ms)) continue;
    const l = local(ms);
    hours[l.getUTCHours()]++; weekdays[l.getUTCDay()]++;
    perYear.set(l.getUTCFullYear(), (perYear.get(l.getUTCFullYear()) || 0) + 1);
    const dia = l.toISOString().slice(0, 10);
    dias.add(dia);
    porDia.set(dia, (porDia.get(dia) || 0) + 1);
    porMes.set(l.getUTCMonth(), (porMes.get(l.getUTCMonth()) || 0) + 1);
    const c = channels.get(m.channel_id);
    // Los hilos cuentan para su canal
    perChannel.set(c.id, (perChannel.get(c.id) || 0) + 1);
    if (c.is_forum) foroPosts++;
    if (m.h) fromHaven++;
    const text = String(m.content || '');
    words += (text.replace(/!?\[[^\]]*\]\([^)]*\)/g, '').match(/[\p{L}\p{N}]+/gu) || []).length;
    for (const e of text.match(/\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*/gu) || []) emojis.set(e, (emojis.get(e) || 0) + 1);
    // Los personalizados (:nombre:, o <:nombre:id> en mensajes viejos de Discord)
    for (const x of text.matchAll(/<a?:\w+:(\d+)>|:([\w~-]+):/g)) {
      const name = x[1] ? custom.byDiscord.get(x[1]) : x[2];
      if (name && custom.url.has(name)) emojis.set(':' + name, (emojis.get(':' + name) || 0) + 1);
    }
  }
  const top = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
  const first = byTime[0];
  // A quien le respondio mas
  const replyIds = pub.filter(m => m.reply_to).map(m => m.reply_to);
  const repliedTo = new Map();
  for (let i = 0; i < replyIds.length; i += 500) {
    const chunk = replyIds.slice(i, i + 500);
    for (const p of db.prepare(`SELECT p.user_id, p.webhook_username, pa.discord_user_id d FROM messages p LEFT JOIN puente_autores pa ON pa.message_id = p.id WHERE p.id IN (${chunk.map(() => '?').join(',')})`).all(...chunk)) {
      if (link && p.d === String(link.discord_user_id)) continue;
      if (!p.d && p.user_id === havenId) continue;
      const name = nameOf(p);
      if (name) repliedTo.set(name, (repliedTo.get(name) || 0) + 1);
    }
  }
  // Reacciones que recibieron sus mensajes, y el mas reaccionado
  let reactions = 0, best = null;
  const ids = pub.map(m => m.id);
  for (let i = 0; i < ids.length; i += 900) {
    const chunk = ids.slice(i, i + 900);
    const rs = db.prepare(`SELECT message_id id, COUNT(*) n FROM reactions WHERE message_id IN (${chunk.map(() => '?').join(',')}) GROUP BY 1`).all(...chunk);
    for (const r of rs) { reactions += r.n; if (!best || r.n > best.n) best = r; }
  }
  const bestMsg = best ? pub.find(m => m.id === best.id) : null;
  const out = {
    nombre: u.nombre, usuario: u.username, avatar: u.avatar || null, vinculado: !!link,
    desde: first ? first.created_at : null,
    primero: first ? { texto: excerpt(first.content, 200), canal: (channels.get(first.channel_id) || {}).name, url: messageUrl(first, channels), fecha: first.created_at } : null,
    mensajes: pub.length, desdeApp: fromHaven, palabras: words,
    // (el puesto: de ese año si es la historia de un año; si no, de siempre)
    ...(yr ? placeOf(rankingAnio(yr).counts.get(link ? 'd' + link.discord_user_id : 'h' + havenId) || pub.length, rankingAnio(yr))
      : placeOf(ranking().counts.get(link ? 'd' + link.discord_user_id : 'h' + havenId) || pub.length)),
    // el mes y el dia en que mas escribio (de la historia de un año)
    mesTop: yr ? topDe(porMes) : null, diaTop: yr ? topDe(porDia) : null,
    canales: top(perChannel, 3).map(([id, n]) => ({ nombre: channels.get(id).name, n })),
    anios: [...perYear.entries()].sort((a, b) => a[0] - b[0]).map(([anio, n]) => ({ anio, n })),
    horas: hours, dias: weekdays,
    emojis: top(emojis, 3).map(([e, n]) => (e.startsWith(':') ? { nombre: e.slice(1), url: custom.url.get(e.slice(1)), n } : { e, n })),
    respuestas: top(repliedTo, 3).map(([nombre, n]) => ({ nombre, n })),
    reacciones: reactions,
    masReaccionado: bestMsg ? { texto: excerpt(bestMsg.content, 160), n: best.n, canal: (channels.get(bestMsg.channel_id) || {}).name, url: messageUrl(bestMsg, channels) } : null,
    diasActivos: dias.size, foroPosts,
    resumenAnio: yr ? resumenDelAnio(havenId, yr) : null,
  };
  // Las imagenes de los emojis personalizados que aparecen en las citas
  out.personalizados = {};
  for (const t of [out.primero && out.primero.texto, out.masReaccionado && out.masReaccionado.texto]) {
    for (const x of String(t || '').matchAll(/:([\w~-]+):/g)) if (custom.url.has(x[1])) out.personalizados[x[1]] = custom.url.get(x[1]);
  }
  return out;
}

// Lo del año que no son mensajes: juegos, monedas (tambien en el hilo aparte; son lecturas)
function resumenDelAnio(havenId, yr) {
  const ini = Date.parse(`${yr}-01-01T00:00:00-03:00`), fin = Date.parse(`${yr + 1}-01-01T00:00:00-03:00`);
  let partidas = 0, ganadas = 0, monedasGanadas = 0, monedasGastadas = 0, monedasMovs = 0, monedasSaldo = 0, monedasTopOrigen = null;
  const juegos = [];
  const addJuego = (slug, nombre, tapa, n, g, ms) => {
    if (!n && !ms) return;
    partidas += n; ganadas += g;
    juegos.push({ slug, nombre, tapa, partidas: n, ganadas: g, minutos: Math.max(1, Math.round(ms / 60000)) });
  };
  for (const [tbl, slug, nombre, tapa, c1, c2] of [
    ['puente_truco_partidas', 'truco', 'Truco', 'truco', 'j1', 'j2'],
    ['puente_pool_partidas', 'pool', 'Pool', 'pool', 'j1', 'j2'],
    ['puente_funball_partidas', 'funball', 'Funball', 'funball', 'j1', 'j2'],
    ['puente_curveball_partidas', 'curveball', 'Curveball', 'curveball', 'j1', 'j2'],
    ['puente_ajedrez_partidas', 'ajedrez', 'Ajedrez', 'ajedrez', 'blancas', 'negras'],
  ]) {
    try {
      const r = db.prepare(`SELECT COUNT(*) n, SUM(CASE WHEN ganador = ? THEN 1 ELSE 0 END) g, COALESCE(SUM(CASE WHEN inicio > 0 AND fin > inicio AND (fin - inicio) < 14400000 THEN (fin - inicio) ELSE 300000 END), 0) ms FROM ${tbl} WHERE (${c1} = ? OR ${c2} = ?) AND fin >= ? AND fin < ?`).get(havenId, havenId, havenId, ini, fin);
      addJuego(slug, nombre, tapa, Number(r && r.n) || 0, Number(r && r.g) || 0, Number(r && r.ms) || 0);
    } catch { /* sin tabla */ }
  }
  for (const [tbl, slug, nombre, tapa] of [
    ['puente_mr_partidas', 'globalsiege', 'GlobalSiege', 'globalsiege'],
    ['puente_worgs_partidas', 'worgs', 'Worgs', 'worgs'],
  ]) {
    try {
      const rows = db.prepare(`SELECT jugadores, ganador, inicio, fin FROM ${tbl} WHERE fin >= ? AND fin < ?`).all(ini, fin);
      let n = 0, g = 0, ms = 0;
      const tok = String(havenId);
      for (const rw of rows) {
        const js = String(rw.jugadores || '');
        if (!new RegExp(`(?:^|[^0-9])${tok}(?:[^0-9]|$)`).test(js)) continue;
        n++; if (Number(rw.ganador) === havenId) g++;
        const d = (rw.inicio > 0 && rw.fin > rw.inicio && (rw.fin - rw.inicio) < 14400000) ? (rw.fin - rw.inicio) : 420000;
        ms += d;
      }
      addJuego(slug, nombre, tapa, n, g, ms);
    } catch { /* sin tabla */ }
  }
  try {
    const r = db.prepare('SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN ultimo > inicio AND (ultimo - inicio) < 14400000 THEN (ultimo - inicio) ELSE 180000 END), 0) ms FROM puente_hanzi_sesiones WHERE user_id = ? AND inicio >= ? AND inicio < ?').get(havenId, ini, fin);
    addJuego('hanzi', 'Hanzi Quest', 'hanzi', Number(r && r.n) || 0, 0, Number(r && r.ms) || 0);
  } catch { /* sin tabla */ }
  juegos.sort((a, b) => (b.minutos - a.minutos) || (b.partidas - a.partidas));
  const minutosJuegos = juegos.reduce((a, j) => a + j.minutos, 0);
  try {
    const r = db.prepare('SELECT COALESCE(SUM(CASE WHEN delta > 0 THEN delta ELSE 0 END), 0) g, COALESCE(SUM(CASE WHEN delta < 0 THEN -delta ELSE 0 END), 0) s, COUNT(*) n FROM puente_monedas_mov WHERE user_id = ? AND t >= ? AND t < ?').get(havenId, ini, fin);
    monedasGanadas = Number(r && r.g) || 0;
    monedasGastadas = Number(r && r.s) || 0;
    monedasMovs = Number(r && r.n) || 0;
    const topO = db.prepare('SELECT origen, SUM(delta) s FROM puente_monedas_mov WHERE user_id = ? AND delta > 0 AND t >= ? AND t < ? GROUP BY origen ORDER BY s DESC LIMIT 1').get(havenId, ini, fin);
    if (topO && topO.origen) monedasTopOrigen = { origen: topO.origen, total: Number(topO.s) || 0 };
    const sal = db.prepare('SELECT saldo FROM puente_monedas WHERE user_id = ?').get(havenId);
    monedasSaldo = Number(sal && sal.saldo) || 0;
  } catch { /* sin tabla */ }
  return { anio: yr, partidas, ganadas, juegos, minutosJuegos, monedasGanadas, monedasGastadas, monedasMovs, monedasSaldo, monedasTopOrigen };
}

// Para las medallas: cuantos mensajes escribio (sin los directos), el primero y a que hora escribe. Tambien en el hilo
// aparte; sin el contenido de los mensajes (no hace falta)
function baseDe(havenId) {
  const u = userRow(havenId);
  if (!u || u.username === 'discord-historial') return null;
  const l = linkOf(havenId);
  const discord = l ? db.prepare('SELECT m.channel_id, m.created_at FROM puente_autores pa JOIN messages m ON m.id = pa.message_id WHERE pa.discord_user_id = ?').all(String(l.discord_user_id)) : [];
  const haven = db.prepare(`SELECT m.channel_id, m.created_at FROM messages m WHERE m.user_id = ? AND ${FROM_HAVEN}`).all(havenId);
  const channels = channelMap();
  const hours = new Array(24).fill(0);
  let total = 0, first = null;
  for (const m of discord.concat(haven)) {
    const c = channels.get(m.channel_id);
    if (!c || c.is_dm) continue;
    total++;
    const ms = parseTs(m.created_at);
    if (!Number.isFinite(ms)) continue;
    hours[local(ms).getUTCHours()]++;
    if (first === null || ms < first) first = ms;
  }
  return { total, first: first === null ? null : new Date(first).toISOString(), hours };
}

// "Tu historia" (GET /puente/api/logros/historia, la de la sesion): lo pesado en el hilo aparte; aca, lo liviano
// (la racha y las medallas, que preguntan a otros modulos del puente)
async function historiaAsync(havenId, anio = null) {
  const yr = Number.isInteger(anio) && anio >= 2020 && anio <= 2035 ? anio : null;
  const ck = (yr ? `h${yr}_` : 'h') + havenId;
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const ag = await calcular(havenId, yr, 'historia');
  if (!ag) return null;
  let resumenAnio = null;
  if (yr && ag.resumenAnio) {
    const mad = ag.horas.slice(0, 6).reduce((a, b) => a + b, 0), total = ag.mensajes, ra = ag.resumenAnio;
    const arquetipo = ra.partidas >= 10 ? { emoji: '🃏', titulo: `Jugador de ${yr}` }
      : ag.foroPosts >= 5 ? { emoji: '📝', titulo: `Pluma del Foro ${yr}` }
      : total > 0 && mad / total >= 0.3 ? { emoji: '🦉', titulo: `Búho de ${yr}` }
      : ag.diasActivos >= 30 ? { emoji: '🔥', titulo: `Presencia Fija ${yr}` }
      : { emoji: '✨', titulo: `Parte del Club ${yr}` };
    resumenAnio = { ...ra, diasActivos: ag.diasActivos, foroPosts: ag.foroPosts, arquetipo };
  }
  const { diasActivos, foroPosts, resumenAnio: _ra, ...resto } = ag;
  void diasActivos; void foroPosts; void _ra;
  const data = {
    anio: yr, resumenAnio, ...resto, app: appName(), comunidad: community(),
    racha: streaks(havenId),
    medallas: medallas(havenId, { total: ag.mensajes, first: ag.desde ? { created_at: ag.desde } : null, hours: ag.horas }),
  };
  guardarEnCache(ck, data);
  return data;
}

// Las medallas de alguien (GET /puente/api/logros/medallas?u=, el perfil completo): lo pesado en el hilo aparte
async function medallasAsync(havenId) {
  const key = 'm' + havenId, hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const u = userRow(havenId);
  if (!u || u.username === 'discord-historial') return [];
  const b = await calcular(havenId, null, 'base');
  if (!b) return [];
  const data = medallas(havenId, { total: b.total, first: b.first ? { created_at: b.first } : null, hours: b.hours });
  guardarEnCache(key, data);
  return data;
}
function guardarEnCache(k, data) {
  cache.set(k, { at: Date.now(), data });
  if (cache.size > 3000) for (const [kk, v] of cache) { if (Date.now() - v.at >= CACHE_MS || cache.size > 2500) cache.delete(kk); else break; }
}

// ── El hilo aparte (logros-calculo.js) ──────────────────────────────────────
// Uno solo, con una cola (dos pedidos iguales esperan el mismo calculo); se apaga solo tras 5 minutos sin pedidos. Si no
// anda, el pedido falla (el usuario ve "probá en un rato"): nunca se calcula en el hilo del chat, que frenaria a todos.
const { Worker } = require('node:worker_threads');
let hilo = null, hiloSeq = 0, hiloApagar = null;
const enCurso = new Map();
const urlBase = () => String((typeof publicUrl === 'function' ? publicUrl() : publicUrl) || '').replace(/\/+$/, '');
function nuevoHilo() {
  const w = new Worker(path.join(__dirname, 'logros-calculo.js'), {
    workerData: { archivo: db.name, cfg: { app: appName(), comunidad: community(), url: urlBase() } },
    resourceLimits: { maxOldGenerationSizeMb: 384 },
  });
  w.pend = new Map();
  const caer = (err) => {
    for (const q of w.pend.values()) { clearTimeout(q.t); q.mal(err || new Error('el cálculo se cortó')); }
    w.pend.clear();
    if (hilo === w) hilo = null;
  };
  w.on('message', (m) => {
    const q = w.pend.get(m.id);
    if (!q) return;
    w.pend.delete(m.id); clearTimeout(q.t);
    if (m.ok) q.ok(m.datos); else q.mal(new Error(m.error || 'error'));
  });
  w.on('error', (err) => { warn('logros: hilo de cálculo:', err.message); caer(err); });
  w.on('exit', () => caer());
  w.unref();
  return w;
}
function calcular(uid, anio, tipo) {
  const clave = `${tipo}:${uid}:${anio || ''}`;
  if (enCurso.has(clave)) return enCurso.get(clave);
  const p = new Promise((ok, mal) => {
    if (!hilo) { try { hilo = nuevoHilo(); } catch (err) { return mal(err); } }
    const w = hilo, id = ++hiloSeq;
    const t = setTimeout(() => { w.pend.delete(id); mal(new Error('el cálculo tardó demasiado')); }, 60e3);
    w.pend.set(id, { ok, mal, t });
    w.postMessage({ id, uid, anio, tipo, locked: [...locked()] });
    clearTimeout(hiloApagar);
    hiloApagar = setTimeout(() => { if (hilo && !hilo.pend.size) { const v = hilo; hilo = null; v.terminate().catch(() => {}); } }, 5 * 60e3);
    hiloApagar.unref();
  });
  const fin = p.finally(() => enCurso.delete(clave));
  enCurso.set(clave, fin);
  return fin;
}

// Para logros-calculo.js: el mismo codigo con la conexion de solo lectura del hilo, sin arrancar nada de setup()
function _paraCalcular(cfg) {
  db = cfg.db;
  const app = String(cfg.app || 'CV Chat'), com = String(cfg.comunidad || 'Círculo Vicioso');
  appName = () => app; community = () => com; publicUrl = String(cfg.url || '');
  log = () => {}; warn = () => {};
  locked = () => new Set();
}
const _agregados = (uid, anio, lockedIds) => agregadosDe(Number(uid), Number.isInteger(anio) ? anio : null, lockedIds || new Set());
const _base = (uid) => baseDe(Number(uid));

function nameOf(p) {
  if (p.d) {
    const l = db.prepare('SELECT u.display_name, u.username FROM puente_vinculos v JOIN users u ON u.id = v.haven_user_id WHERE v.discord_user_id = ?').get(p.d);
    if (l) return l.display_name || l.username;
    return p.webhook_username || null;
  }
  if (p.user_id && p.user_id !== ghost()) { const u = userRow(p.user_id); return u ? u.nombre : null; }
  return p.webhook_username || null;
}

// ── Medallas ─────────────────────────────────────────────────────────────
// Cada una: { id, emoji, nombre, detalle }
function medallas(havenId, pre) {
  const key = 'm' + havenId;
  const hit = cache.get(key);
  if (!pre && hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const u = userRow(havenId);
  if (!u || u.username === 'discord-historial') return [];
  let total, first, hours;
  if (pre) ({ total, first, hours } = pre);
  else {
    const { rows } = personMessages(havenId);
    const channels = channelMap();
    const pub = rows.filter(m => { const c = channels.get(m.channel_id); return c && !c.is_dm; });
    total = pub.length; hours = new Array(24).fill(0); first = null;
    for (const m of pub) {
      const ms = parseTs(m.created_at);
      if (!Number.isFinite(ms)) continue;
      hours[local(ms).getUTCHours()]++;
      if (!first || ms < parseTs(first.created_at)) first = m;
    }
  }
  const s = streaks(havenId);
  const list = [];
  const add = (id, emoji, nombre, detalle) => list.push({ id, emoji, nombre, detalle });
  const pioneerUntil = PIONEER_UNTIL || firstMonthEnd();
  if (pioneerUntil && String(u.created_at).slice(0, 10) <= pioneerUntil) add('pionero', '🌱', 'Pionero', `Se sumó a ${appName()} en su primer mes`);
  if (linkOf(havenId)) add('puente', '🔗', 'Discord', 'Vinculó su cuenta de Discord');
  if (s.mejor >= 30) add('racha30', '⚡', 'Racha de 30 días', `${s.mejor} días seguidos escribiendo en ${appName()}`);
  else if (s.mejor >= 7) add('racha7', '🔥', 'Racha de 7 días', `${s.mejor} días seguidos escribiendo en ${appName()}`);
  if (total >= 10000) add('leyenda', '🗿', 'Leyenda', `${num(total)} mensajes`);
  else if (total >= 1000) add('mil', '💬', 'Mil mensajes', `${num(total)} mensajes`);
  if (first) {
    const y = local(parseTs(first.created_at)).getUTCFullYear();
    if (Date.now() - parseTs(first.created_at) > 2 * 365 * 864e5) add('veterano', '🏛️', `Desde ${y}`, `Escribe en ${community()} desde ${y}`);
  }
  const night = hours[3] + hours[4] + hours[5];
  if (night >= 200) add('buho', '🦉', 'Búho', `${num(night)} mensajes entre las 3 y las 6 de la mañana`);
  const weeks = destacado(havenId);
  if (weeks) add('destacado', '⭐', 'Destacado de la semana', weeks === 1 ? `Estuvo en el podio de #${SUMMARY_CHANNEL}` : `Estuvo ${weeks} veces en el podio de #${SUMMARY_CHANNEL}`);
  let inv = 0;
  try { inv = require('./invitaciones.js').count(havenId).invitados; } catch { /* sin invitaciones */ }
  // Marketplace (mercado.js): la reputacion, y la medalla con 5 ventas sin ninguna opinion mala
  let rep = null;
  try { rep = require('./mercado.js').summary(havenId); } catch { /* sin marketplace */ }
  if (rep && rep.ventas >= 5 && rep.negativas === 0 && rep.positivas >= 5) add('mercado-confiable', '🏪', 'Vendedor confiable', `${rep.ventas} ventas en el Marketplace, todas con buena opinión`);
  if (rep && rep.porcentaje !== null) add('mercado-rep', '⭐', `${rep.porcentaje}% · ${rep.positivas + rep.negativas}`,
    `Marketplace: ${rep.positivas} 👍 · ${rep.negativas} 👎 (${rep.ventas} ${rep.ventas === 1 ? 'venta' : 'ventas'}, ${rep.compras} ${rep.compras === 1 ? 'compra' : 'compras'})`);
  // Juegos (truco.js): 10 partidas de truco ganadas contra otras personas
  let tr = null;
  try { tr = require('./truco.js').stats(havenId); } catch { /* sin juegos */ }
  if (tr && tr.ganadas >= 10) add('truquero', '🃏', 'Viejo truquero', `Ganó ${tr.ganadas} partidas de truco en ${appName()}`);
  // Las de cada juego con modulo propio (CV Hotel: Anfitrión, Mueblero, Huésped fiel): el que exporta
  // insignias(havenId) -> [[id, emoji, nombre, detalle], ...]. Un juego que falla no tira a los demas
  try {
    const path = require('path');
    for (const m of require('./juegos-registro.js').servidores()) {
      let x = null;
      try { x = require(path.join(__dirname, m)); } catch { continue; }
      if (!x || typeof x.insignias !== 'function') continue;
      try { for (const i of x.insignias(havenId) || []) if (Array.isArray(i) && i.length === 4 && /^[a-z0-9-]{2,30}$/.test(String(i[0]))) add(String(i[0]), String(i[1]).slice(0, 8), String(i[2]).slice(0, 40), String(i[3]).slice(0, 140)); } catch (err) { warn('logros: insignias de ' + m + ':', err.message); }
    }
  } catch { /* sin el registro de juegos */ }
  // La que cruza juegos (perfil-juegos.js): Todoterreno
  try { for (const i of require('./perfil-juegos.js').insignias(havenId)) add(...i); } catch { /* sin juegos */ }
  // Tester de la app de Android en Google Play (tester-play.js)
  try { for (const i of require('./tester-play.js').insignias(havenId)) add(...i); } catch { /* sin tabla */ }
  try { for (const i of require('./cvclub.js').insignias(havenId)) add(...i); } catch { /* sin CV Club */ }
  // La mudanza (mudanza-plan.js): Fundador y Campeón de la Copa
  try { for (const m of require('./mudanza-plan.js').insignias(havenId)) add(...m); } catch { /* sin mudanza */ }
  if (inv >= 1) add('reclutador', '🤝', inv >= 25 ? 'Reclutador ×25' : inv >= 10 ? 'Reclutador ×10' : inv >= 3 ? 'Reclutador ×3' : 'Reclutador',
    `Trajo ${inv === 1 ? 'a 1 persona' : `a ${inv} personas`} a ${appName()}`);
  if (!pre) cache.set(key, { at: Date.now(), data: list });
  return list;
}
// Cuando se creo la primera cuenta de verdad, mas un mes
function firstMonthEnd() {
  const r = db.prepare("SELECT MIN(created_at) a FROM users WHERE username != 'discord-historial'").get();
  if (!r || !r.a) return '';
  const d = new Date(parseTs(r.a)); d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
}
function destacado(havenId) {
  const l = linkOf(havenId);
  const k = l ? 'd' + l.discord_user_id : 'h' + havenId;
  let n = 0;
  for (const r of db.prepare('SELECT datos FROM puente_semanas').all()) {
    try { if ((JSON.parse(r.datos).podio || []).includes(k)) n++; } catch { /* fila vieja */ }
  }
  return n;
}

// ── Resumen de la semana ─────────────────────────────────────────────────
function weekSummary(startMs) {
  const endMs = startMs + 7 * 864e5;
  const channels = channelMap(), lockedIds = locked(), g = ghost();
  const links = new Map(db.prepare('SELECT haven_user_id h, discord_user_id d FROM puente_vinculos').all().map(r => [r.h, String(r.d)]));
  const pubIds = [...channels.values()].filter(c => publicChannel(c, lockedIds)).map(c => c.id);
  const rows = [];
  const q = db.prepare(`SELECT m.id, m.channel_id, m.user_id, m.webhook_username, m.content, pa.discord_user_id d
    FROM messages m LEFT JOIN puente_autores pa ON pa.message_id = m.id WHERE m.channel_id = ? AND m.created_at >= ? AND m.created_at < ?`);
  for (const id of pubIds) rows.push(...q.all(id, sqlTs(startMs), sqlTs(endMs)));
  const people = new Map(), perChannel = new Map();
  let total = 0;
  for (const m of rows) {
    if (/^🧵 \*\*/.test(m.content || '') && m.user_id === g) continue; // inicio de hilo armado por el puente
    const k = m.d ? 'd' + m.d : (m.user_id && m.user_id !== g ? (links.has(m.user_id) ? 'd' + links.get(m.user_id) : 'h' + m.user_id) : null);
    if (!k) continue; // de un bot o un webhook
    total++;
    const p = people.get(k) || { n: 0, sample: m };
    p.n++; people.set(k, p);
    const c = channels.get(m.channel_id);
    perChannel.set(c.id, (perChannel.get(c.id) || 0) + 1);
  }
  const top = (map, n) => [...map.entries()].sort((a, b) => (b[1].n || b[1]) - (a[1].n || a[1])).slice(0, n);
  const podium = top(people, 5).map(([k, p]) => ({ k, nombre: nameOf({ d: p.sample.d || (k.startsWith('d') ? k.slice(1) : null), user_id: p.sample.user_id, webhook_username: p.sample.webhook_username }), n: p.n }));
  // El mensaje con mas reacciones (sin #círculo-vicioso: ahi van los anuncios del club, que no compiten)
  let best = null;
  const sinTilde = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const NO_DESTACAR = new Set(['circulo-vicioso']);
  const fuera = (c) => !!c && (NO_DESTACAR.has(sinTilde(c.name)) || (c.parent_channel_id && fuera(channels.get(c.parent_channel_id))));
  const ids = rows.filter(m => !fuera(channels.get(m.channel_id))).map(m => m.id);
  for (let i = 0; i < ids.length; i += 900) {
    const chunk = ids.slice(i, i + 900);
    const r = db.prepare(`SELECT message_id id, COUNT(*) n FROM reactions WHERE message_id IN (${chunk.map(() => '?').join(',')}) GROUP BY 1 ORDER BY n DESC LIMIT 1`).get(...chunk);
    if (r && (!best || r.n > best.n)) best = r;
  }
  let destacadoMsg = null;
  if (best && best.n >= 3) {
    const m = rows.find(x => x.id === best.id);
    const c = channels.get(m.channel_id);
    const out = db.prepare('SELECT discord_message_id FROM puente_salientes WHERE haven_message_id = ?').get(m.id);
    const did = (db.prepare('SELECT discord_message_id FROM messages WHERE id = ?').get(m.id) || {}).discord_message_id;
    const discordId = out ? out.discord_message_id : (did && /^\d+$/.test(did) ? did : null);
    destacadoMsg = { texto: excerpt(m.content, 160), n: best.n, nombre: nameOf(m), canal: c, discordId };
  }
  // Rachas que siguen vivas (hoy o ayer)
  const rachas = db.prepare('SELECT DISTINCT haven_user_id h FROM puente_dias WHERE dia >= ?').all(dayOf(Date.now() - 864e5))
    .map(r => ({ h: r.h, s: streaks(r.h) })).filter(r => r.s.actual >= 3).sort((a, b) => b.s.actual - a.s.actual).slice(0, 3)
    .map(r => ({ nombre: (userRow(r.h) || {}).nombre, dias: r.s.actual }));
  const nuevos = db.prepare(`SELECT COALESCE(u.display_name, u.username) n FROM puente_vinculos v JOIN users u ON u.id = v.haven_user_id
    WHERE v.linked_at >= ? AND v.linked_at < ? ORDER BY v.linked_at`).all(sqlTs(startMs), sqlTs(endMs)).map(r => r.n);
  let reclutadores = [];
  try { reclutadores = require('./invitaciones.js').weekTop(sqlTs(startMs), sqlTs(endMs)); } catch { /* sin invitaciones */ }
  // Los juegos (semana-juegos.js). Si algo falla, el resumen sale igual, sin ellos
  let juegos = null;
  try { juegos = require('./semana-juegos.js').datos(db, startMs, endMs); } catch (err) { warn('logros: los juegos de la semana:', err.message); }
  return {
    desde: startMs, total, reclutadores, juegos,
    canales: top(perChannel, 3).map(([id, n]) => ({ c: channels.get(id), n })),
    podio: podium, destacado: destacadoMsg, rachas, nuevos,
  };
}

function summaryText(s) {
  const a = local(s.desde), b = local(s.desde + 6 * 864e5);
  const range = a.getUTCMonth() === b.getUTCMonth()
    ? `del ${a.getUTCDate()} al ${b.getUTCDate()} de ${MESES[b.getUTCMonth()]}`
    : `del ${a.getUTCDate()} de ${MESES[a.getUTCMonth()]} al ${b.getUTCDate()} de ${MESES[b.getUTCMonth()]}`;
  const ch = c => (c.discord_channel_id ? `<#${c.discord_channel_id}>` : '#' + c.name);
  const medal = ['🥇', '🥈', '🥉', '4.', '5.'];
  const lines = [`📰 **Qué pasó en ${community()}** · semana ${range}`, ''];
  lines.push(`💬 **${num(s.total)} mensajes**`);
  if (s.canales.length) lines.push(`📈 **Los canales que más se movieron:** ${s.canales.map(x => `${ch(x.c)} (${num(x.n)})`).join(' · ')}`);
  if (s.podio.length) lines.push(`🗣️ **Los que más hablaron:** ${s.podio.map((p, i) => `${medal[i]} ${p.nombre} (${num(p.n)})`).join(' · ')}`);
  if (s.destacado) {
    const d = s.destacado;
    const g = getGuildId();
    const linkTxt = d.discordId && d.canal.discord_channel_id && g ? ` · [ver mensaje](https://discord.com/channels/${g}/${d.canal.discord_channel_id}/${d.discordId})` : '';
    lines.push(`⭐ **El mensaje con más reacciones** (${d.n}), de ${d.nombre} en ${ch(d.canal)}${linkTxt}`);
    if (d.texto) lines.push('> ' + toDiscordEmojis(d.texto).replace(/\n/g, ' '));
  }
  if (s.rachas.length) lines.push(`🔥 **Rachas en ${appName()}:** ${s.rachas.map(r => `${r.nombre} (${r.dias} días seguidos)`).join(' · ')}`);
  if (s.reclutadores && s.reclutadores.length) lines.push(`🤝 **Reclutadores de la semana:** ${s.reclutadores.map(r => `${r.nombre} (${r.n})`).join(' · ')}`);
  if (s.nuevos.length) lines.push(`🆕 **Se sumaron a ${appName()}:** ${s.nuevos.slice(0, 12).join(', ')}${s.nuevos.length > 12 ? ` y ${s.nuevos.length - 12} más` : ''}. ¡Bienvenidos!`);
  const base = (publicUrl || '').replace(/\/+$/, '');
  const pie = base ? ['', `👉 ¿Todavía no estás en ${appName()}? Entrá y creá tu cuenta en un clic: <${base}>`,
    `📖 Mirá tu historia en ${community()}: <${base}/puente/historia>`] : [];
  let juegos = [];
  try { juegos = require('./semana-juegos.js').renglones(s.juegos); } catch { /* sin los juegos */ }
  // Discord corta en 2000: si no entra todo, se van las ultimas lineas de los juegos, no los enlaces del final
  const armar = () => [...lines, ...(juegos.length ? ['', ...juegos] : []), ...pie].join('\n');
  let text = armar();
  while (text.length > 2000 && juegos.length) { juegos.pop(); text = armar(); }
  if (text.length > 2000) text = text.slice(0, 1999) + '…';
  return text;
}

async function summaryChannelId() {
  const g = getGuildId();
  if (!g) return null;
  const all = await api('GET', `/guilds/${g}/channels`);
  if (!Array.isArray(all)) return null;
  const c = all.find(x => x.type === 0 && x.name === SUMMARY_CHANNEL);
  return c ? c.id : null;
}

// ── Un día como hoy ──────────────────────────────────────────────────────
// Todos los dias a las RECUERDO_HOUR, en el canal del resumen: el mensaje con
// mas reacciones de esta fecha en años anteriores (de canales que ve
// cualquiera, ni +18), con el enlace a la conversacion en la app. Nunca se
// repite un mensaje (tabla puente_recuerdos).
const RECUERDO_HOUR = 12;
const RECUERDO_YEARS = 8;

function memoryPick(nowMs) {
  const channels = channelMap(), lockedIds = locked();
  const nsfw = new Set(db.prepare('SELECT id FROM channels WHERE COALESCE(is_nsfw, 0) = 1').all().map(r => r.id));
  const pub = [...channels.values()].filter(c => publicChannel(c, lockedIds) && !nsfw.has(c.id) && !(c.parent_channel_id && nsfw.has(c.parent_channel_id)));
  const used = db.prepare('SELECT 1 FROM puente_recuerdos WHERE message_id = ?');
  const today = local(nowMs);
  const q = db.prepare(`SELECT m.id, m.channel_id, m.user_id, m.webhook_username, m.content, m.created_at, pa.discord_user_id d
    FROM messages m LEFT JOIN puente_autores pa ON pa.message_id = m.id WHERE m.channel_id = ? AND m.created_at >= ? AND m.created_at < ?`);
  const g = ghost();
  let best = null;
  for (let k = 1; k <= RECUERDO_YEARS; k++) {
    const startLocal = Date.UTC(today.getUTCFullYear() - k, today.getUTCMonth(), today.getUTCDate());
    const from = sqlTs(startLocal - ZONE_H * 3600e3), to = sqlTs(startLocal - ZONE_H * 3600e3 + 864e5);
    const rows = [];
    for (const c of pub) rows.push(...q.all(c.id, from, to));
    const ok = rows.filter(m => {
      const t = excerpt(m.content, 400);
      // Charla de verdad: ni anuncios a todos, ni solo un enlace o una imagen, ni muy corto
      if (/@(everyone|here)/i.test(m.content || '')) return false;
      if (t.split('🖼️').join('').split('📎').join('').replace(/https?:\/\/\S+/g, '').trim().length < 15) return false;
      if (/^🧵 \*\*/.test(m.content || '') && m.user_id === g) return false; // inicio de hilo armado por el puente
      return !used.get(m.id);
    });
    for (let i = 0; i < ok.length; i += 900) {
      const chunk = ok.slice(i, i + 900).map(m => m.id);
      const r = db.prepare(`SELECT message_id id, COUNT(*) n FROM reactions WHERE message_id IN (${chunk.map(() => '?').join(',')}) GROUP BY 1 ORDER BY n DESC LIMIT 1`).get(...chunk);
      if (r && (!best || r.n > best.n)) best = { n: r.n, years: k, m: ok.find(x => x.id === r.id) };
    }
  }
  if (!best || best.n < 2) return null; // un recuerdo que nadie reacciono no vale la pena
  return memoryOf(best.m, best.years, best.n, channels);
}

// El recuerdo de un mensaje: canal, quien, texto, imagenes y enlace a la app
function memoryOf(m, years, n, channels = channelMap()) {
  const c = channels.get(m.channel_id);
  if (!c) return null;
  const best = { years, n };
  const base = (publicUrl || '').replace(/\/+$/, '');
  // Los archivos de Haven: un video dice "🎬 Video" y otro archivo, su nombre (no el codigo "[file:...](...)")
  const content = String(m.content || '').replace(FILE_LINK_RE, (_, name, p) => /\.(?:mp4|webm|mov|m4v)$/i.test(p) ? '🎬 Video' : '📎 ' + name);
  const fotos = mediaOf(content);
  // Sin las imagenes en grande: el recorte del chat que arma el enlace ya las muestra en chico.
  // Del texto se sacan (sin el 🖼️ que las reemplazaba)
  const texto = fotos.files.length || fotos.links.length
    ? excerpt(content.replace(MEDIA_RE, ' ').replace(EXT_IMG_RE, ' '), 300) : excerpt(content, 300);
  return {
    id: m.id, years: best.years, n: best.n, canal: c, nombre: nameOf(m) || 'Alguien',
    texto, media: { files: [], links: [] }, fecha: m.created_at,
    url: `${base}/app?channel=${encodeURIComponent(c.code)}&message=${m.id}`,
  };
}

// Las fotos, GIFs y videos del mensaje original, para que el recuerdo los muestre
// (sin ellos perdia la gracia): los subidos a la app van adjuntos (asi se ven
// igual en Discord y en la app, y los marcados como spoiler siguen tapados); los
// de afuera (GIPHY, Tenor, una imagen de otra pagina) como enlace, que Discord y
// la app muestran como imagen. Hasta 4 y unos 9 MB entre todos.
const fsMedia = require('fs'), pathMedia = require('path');
const MEDIA_RE = /(?:!\[[^\]]*\]\()?((?:spoiler-img:)?\/uploads\/[^\s)|]+?\.(?:png|jpe?g|gif|webp|mp4|webm|mov))(?:\|[^)\s]*)?\)?/gi;
const EXT_IMG_RE = /https?:\/\/(?:[^\s<>]*(?:giphy\.com|tenor\.com)[^\s<>]*|[^\s<>]+\.(?:png|jpe?g|gif|webp)(?:\?[^\s<>]*)?)/gi;
const MEDIA_MAX = 4, MEDIA_BYTES = 9 * 1024 * 1024;
function mediaOf(content) {
  const files = [], links = [];
  let total = 0;
  for (const m of String(content || '').matchAll(MEDIA_RE)) {
    if (files.length + links.length >= MEDIA_MAX) break;
    const spoiler = m[1].startsWith('spoiler-img:');
    const rel = m[1].replace(/^spoiler-img:/, '').replace(/^\/uploads\//, '');
    if (rel.includes('..')) continue;
    const file = pathMedia.join('/data/uploads', rel);
    let size = 0;
    try { size = fsMedia.statSync(file).size; } catch { continue; }
    if (total + size > MEDIA_BYTES) { if (publicUrl) links.push(publicUrl.replace(/\/+$/, '') + '/uploads/' + rel); continue; }
    total += size;
    files.push({ file, name: (spoiler ? 'SPOILER_' : '') + pathMedia.basename(rel) });
  }
  for (const m of String(content || '').matchAll(EXT_IMG_RE)) {
    if (files.length + links.length >= MEDIA_MAX) break;
    if (!links.includes(m[0])) links.push(m[0]);
  }
  return { files, links };
}

// :nombre: de Haven -> el emoji de Discord (<:nombre:id>) si vino de Discord, para que alla se vea la imagen
function toDiscordEmojis(text) {
  let map = new Map();
  try { map = new Map(db.prepare('SELECT name, discord_name, discord_id, animated FROM puente_emojis').all().map(r => [r.name, r])); } catch { return text; }
  return String(text).replace(/:([\w~-]+):/g, (all, n) => { const e = map.get(n); return e ? `<${e.animated ? 'a' : ''}:${e.discord_name}:${e.discord_id}>` : all; });
}

function memoryText(r) {
  const d = local(parseTs(r.fecha));
  const ch = r.canal.discord_channel_id ? `<#${r.canal.discord_channel_id}>` : '#' + r.canal.name;
  const hace = r.years === 1 ? 'hace 1 año' : `hace ${r.years} años`;
  const lines = [
    `📅 **Un día como hoy, ${hace}** (${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}), en ${ch}:`,
    '',
    `**${r.nombre}:**`,
    ...toDiscordEmojis(r.texto).split('\n').map(l => '> ' + l),
    '',
    ...(r.media && r.media.links.length ? ['', ...r.media.links] : []),
    '',
    `⭐ ${r.n} reacciones · 💬 Mirá la conversación completa en ${appName()}: <${r.url}>`,
  ];
  let text = lines.join('\n');
  if (text.length > 2000) text = text.slice(0, 1999) + '…';
  return text;
}

let remembering = false;
async function maybePostMemory(force) {
  if (remembering || !getGuildId()) return;
  const now = Date.now();
  const day = dayOf(now);
  if (!force && local(now).getUTCHours() < RECUERDO_HOUR) return;
  if (!force && db.prepare('SELECT 1 FROM puente_recuerdos WHERE dia = ?').get(day)) return;
  remembering = true;
  try {
    const r = memoryPick(now);
    if (!r) { db.prepare('INSERT OR IGNORE INTO puente_recuerdos (dia, message_id, at) VALUES (?, NULL, ?)').run(day, now); return; }
    const sent = await publishMemory(r);
    if (!sent) return;
    db.prepare('INSERT OR REPLACE INTO puente_recuerdos (dia, message_id, discord_message_id, at) VALUES (?, ?, ?, ?)').run(day, r.id, sent.id, now);
    log(`logros: "Un día como hoy" publicado (mensaje de hace ${r.years} años, ${r.n} reacciones)`);
  } finally { remembering = false; }
}

// Publica un recuerdo en Discord (con sus imagenes) y en la app. Devuelve el mensaje de Discord.
async function publishMemory(r) {
  const channelId = await summaryChannelId();
  if (!channelId) { warn(`logros: no hay un canal #${SUMMARY_CHANNEL} en Discord: el recuerdo no se publica`); return null; }
  // Sin "flags: 4" (sin vistas previas) cuando lleva imagenes de afuera: asi Discord las muestra.
  // El enlace a la app va entre < >, que no arma vista previa.
  const payload = { content: memoryText(r), allowed_mentions: { parse: [] } };
  if (!r.media.links.length) payload.flags = 4;
  const files = [];
  for (const f of r.media.files) { try { files.push({ data: fsMedia.readFileSync(f.file), name: f.name }); } catch { /* ya no esta */ } }
  let sent = files.length && apiFiles ? await apiFiles('POST', `/channels/${channelId}/messages`, payload, files) : await api('POST', `/channels/${channelId}/messages`, payload);
  if (files.length && (!sent || sent.__error)) {
    warn('logros: no pude adjuntar las imagenes del recuerdo, va sin ellas:', sent && sent.__error);
    sent = await api('POST', `/channels/${channelId}/messages`, payload);
  }
  if (!sent || sent.__error) { warn('logros: Discord no dejo publicar el recuerdo:', sent && sent.__error); return null; }
  try { await postInHaven(sent); } catch (err) { warn('logros: recuerdo en Haven:', err.message); }
  return sent;
}

// Rehace el recuerdo de un dia EDITANDO un mensaje del bot que ya esta en
// Discord (por defecto, el suyo): asi no cambia de lugar ni pierde las
// reacciones. Le pone el texto y las imagenes de ahora; la app se actualiza sola
// (llega como edicion). intoId: otro mensaje de recuerdo del bot, para ordenarlos.
async function editMemory(dia, intoId) {
  const row = db.prepare('SELECT dia, message_id, discord_message_id FROM puente_recuerdos WHERE dia = ? AND message_id IS NOT NULL').get(dia);
  if (!row) return { error: 'no hay recuerdo de ese dia' };
  const target = intoId || row.discord_message_id;
  if (!target) return { error: 'ese recuerdo no tiene mensaje en Discord' };
  const r = memoryFor(row);
  if (r.error) return r;
  const channelId = await summaryChannelId();
  if (!channelId) return { error: 'no hay canal del resumen' };
  // Las imagenes reemplazan a las que tenia el mensaje (attachments: las nuevas)
  const files = [];
  for (const f of r.media.files) { try { files.push({ data: fsMedia.readFileSync(f.file), name: f.name }); } catch { /* ya no esta */ } }
  const payload = { content: memoryText(r), allowed_mentions: { parse: [] }, flags: r.media.links.length ? 0 : 4,
    attachments: files.map((f, i) => ({ id: i, filename: f.name })) };
  const url = `/channels/${channelId}/messages/${target}`;
  const res = files.length && apiFiles ? await apiFiles('PATCH', url, payload, files) : await api('PATCH', url, payload);
  if (!res || res.__error) return { error: 'Discord no dejó editarlo: ' + (res && res.__error) };
  db.prepare('UPDATE puente_recuerdos SET discord_message_id = ? WHERE dia = ?').run(target, row.dia);
  log(`logros: "Un día como hoy" del ${row.dia} editado (${files.length} adjuntos)`);
  return { ok: true, dia: row.dia, mensaje: target, adjuntos: files.length };
}

// El recuerdo armado de nuevo a partir de la fila de puente_recuerdos
function memoryFor(row) {
  const m = db.prepare(`SELECT m.id, m.channel_id, m.user_id, m.webhook_username, m.content, m.created_at, pa.discord_user_id d
    FROM messages m LEFT JOIN puente_autores pa ON pa.message_id = m.id WHERE m.id = ?`).get(row.message_id);
  if (!m) return { error: 'el mensaje original ya no está' };
  const n = db.prepare('SELECT COUNT(*) n FROM reactions WHERE message_id = ?').get(m.id).n;
  const when = local(parseTs(row.dia + ' 12:00:00') || Date.now());
  const years = Math.max(1, when.getUTCFullYear() - local(parseTs(m.created_at)).getUTCFullYear());
  const r = memoryOf(m, years, n);
  return r || { error: 'no encuentro el canal del mensaje' };
}

let posting = false;
async function maybePostSummary(force) {
  if (posting || !getGuildId()) return;
  const now = Date.now();
  const thisWeek = weekStartArt(now);
  const due = thisWeek.ms + (SUMMARY_HOUR - ZONE_H) * 3600e3; // lunes a las 10 (hora local)
  if (!force && now < due) return;
  const prev = weekStartArt(thisWeek.ms - 864e5);
  if (!force && db.prepare('SELECT 1 FROM puente_semanas WHERE semana = ?').get(prev.day)) return;
  posting = true;
  try {
    const channelId = await summaryChannelId();
    if (!channelId) { warn(`logros: no hay un canal #${SUMMARY_CHANNEL} en Discord: el resumen no se publica`); return; }
    const s = weekSummary(prev.ms);
    const text = summaryText(s);
    const sent = await api('POST', `/channels/${channelId}/messages`, { content: text, allowed_mentions: { parse: [] }, flags: 4 }); // flags 4: sin vistas previas
    if (!sent || sent.__error) { warn('logros: Discord no dejo publicar el resumen:', sent && sent.__error); return; }
    db.prepare('INSERT OR REPLACE INTO puente_semanas (semana, datos, discord_message_id, at) VALUES (?, ?, ?, ?)')
      .run(prev.day, JSON.stringify({ total: s.total, podio: s.podio.slice(0, 3).map(p => p.k) }), sent.id, Date.now());
    try { await postInHaven(sent); } catch (err) { warn('logros: resumen en Haven:', err.message); }
    cache.clear();
    log(`logros: resumen de la semana del ${prev.day} publicado en #${SUMMARY_CHANNEL}`);
  } finally { posting = false; }
}

// ── Rutas ────────────────────────────────────────────────────────────────
async function handle(req, res, p, u, h) {
  if (p === '/puente/api/logros/historia' && req.method === 'GET') {
    const user = h.sessionUser(req);
    if (!user) return h.json(res, 401, { error: 'sin sesion' });
    const anio = Number(u && u.searchParams.get('anio')) || null;
    try { return h.json(res, 200, await historiaAsync(user.id, anio)); }
    catch (err) { warn('logros: historia:', err.message); return h.json(res, 503, { error: 'No se pudo armar tu historia ahora. Probá de nuevo en un rato.' }); }
  }
  if (p === '/puente/api/logros/medallas' && req.method === 'GET') {
    const user = h.sessionUser(req);
    if (!user) return h.json(res, 401, { error: 'sin sesion' });
    const id = Number(u.searchParams.get('u'));
    if (!Number.isInteger(id) || id <= 0) return h.json(res, 400, { error: 'u' });
    const target = userRow(id);
    if (!target || target.username === 'discord-historial') return h.json(res, 200, { medallas: [], racha: null });
    const s = streaks(id);
    let lista = [];
    try { lista = await medallasAsync(id); } catch (err) { warn('logros: medallas:', err.message); }
    return h.json(res, 200, { medallas: lista, racha: s.actual >= 2 ? s.actual : 0 });
  }
  if (p === '/historia2026' && (req.method === 'GET' || req.method === 'HEAD')) {
    res.writeHead(302, { Location: '/puente/historia?anio=2026' });
    res.end();
    return true;
  }
  if (p === '/puente/api/logros/compartir' && req.method === 'POST') {
    const user = h.sessionUser(req);
    if (!user) return h.json(res, 401, { error: 'sin sesion' });
    let raw = '', lim = 0;
    for await (const chunk of req) {
      lim += chunk.length;
      if (lim > 3 * 1024 * 1024) return h.json(res, 413, { error: 'imagen muy grande' });
      raw += chunk.toString('utf8');
    }
    let body;
    try { body = JSON.parse(raw || '{}'); } catch { return h.json(res, 400, { error: 'json' }); }
    const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.img || body.png || ''));
    if (!m) return h.json(res, 400, { error: 'imagen invalida' });
    if (!contarSubida(user.id, 'tarjeta', 20)) return h.json(res, 429, { error: 'Ya compartiste muchas tarjetas hoy. Probá mañana.' });
    if (tamCarpeta() > TOPE_CARPETA) { warn('logros: la carpeta de las historias pasó de 1,5 GB: no acepto más'); return h.json(res, 507, { error: 'No hay lugar ahora. Probá más tarde.' }); }
    const ext = m[1] === 'jpeg' ? 'jpg' : 'png';
    const buf = Buffer.from(m[2], 'base64');
    const esPng = ext === 'png' && buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
    const esJpg = ext === 'jpg' && buf[0] === 0xff && buf[1] === 0xd8;
    if (buf.length < 100 || buf.length > 2.5 * 1024 * 1024 || (!esPng && !esJpg)) {
      return h.json(res, 400, { error: 'imagen invalida' });
    }
    fs.mkdirSync(TARJETAS_DIR, { recursive: true });
    const id = crypto.randomBytes(4).toString('hex');
    const titulo = String(body.titulo || `Mi 2026 en ${community()}`).slice(0, 140);
    const desc = String(body.descripcion || `Mirá mi Resumen 2026 en ${community()}.`).slice(0, 240);
    fs.writeFileSync(path.join(TARJETAS_DIR, `${id}.${ext}`), buf);
    // (las viejas las borra limpiarTarjetas, cada hora)
    fs.writeFileSync(path.join(TARJETAS_DIR, `${id}.json`), JSON.stringify({ titulo, desc, ext, at: Date.now(), u: user.id }));
    const base = String((typeof publicUrl === 'function' ? publicUrl() : publicUrl) || '').replace(/\/+$/, '');
    return h.json(res, 200, { ok: true, id, url: `${base}/h/${id}`, shortHome: `${base}/historia2026`, img: `${base}/h/${id}.${ext}` });
  }
  if (p === '/puente/api/logros/video' && req.method === 'POST') {
    // El video de la historia, solo cuando la persona lo pide (para #cosas, o para bajarlo donde el navegador no puede
    // guardarlo directo). Va directo al disco (sin juntarlo en memoria) y tiene que ser un mp4 o webm de verdad
    const user = h.sessionUser(req);
    if (!user) return h.json(res, 401, { error: 'sin sesion' });
    const quien = db.prepare('SELECT is_guest FROM users WHERE id = ?').get(user.id);
    if (!quien || quien.is_guest) return h.json(res, 403, { error: 'Solo con cuenta.' });
    if (!contarSubida(user.id, 'video', 4)) return h.json(res, 429, { error: 'Ya subiste muchos videos hoy. Probá mañana.' });
    if (tamCarpeta() > TOPE_CARPETA) { warn('logros: la carpeta de las historias pasó de 1,5 GB: no acepto más'); return h.json(res, 507, { error: 'No hay lugar para más videos ahora. Probá más tarde.' }); }
    fs.mkdirSync(TARJETAS_DIR, { recursive: true });
    const id = crypto.randomBytes(5).toString('hex');
    const tmp = path.join(TARJETAS_DIR, `${id}.subiendo`);
    const out = fs.createWriteStream(tmp, { flags: 'wx' });
    let tam = 0, cabeza = Buffer.alloc(0), grande = false, cortado = false;
    try {
      for await (const chunk of req) {
        tam += chunk.length;
        if (tam > 22 * 1024 * 1024) { grande = true; break; }
        if (cabeza.length < 16) cabeza = Buffer.concat([cabeza, chunk.subarray(0, 16 - cabeza.length)]);
        if (!out.write(chunk)) await new Promise((ok) => out.once('drain', ok));
      }
    } catch { cortado = true; /* se corto la subida */ }
    await new Promise((ok) => out.end(ok));
    const ext = cabeza.length >= 12 && cabeza.toString('latin1', 4, 8) === 'ftyp' ? 'mp4'
      : cabeza.length >= 4 && cabeza.readUInt32BE(0) === 0x1a45dfa3 ? 'webm' : null;
    if (grande || cortado || tam < 1024 || !ext) {
      try { fs.unlinkSync(tmp); } catch { /* ya no estaba */ }
      return h.json(res, grande ? 413 : 400, { error: grande ? 'video muy grande' : 'video invalido' });
    }
    borrarVideosSinPublicar(user.id);
    fs.renameSync(tmp, path.join(TARJETAS_DIR, `${id}.${ext}`));
    guardarMeta(id, { u: user.id, ext, at: Date.now(), video: true, publicado: false });
    const base = urlBase();
    return h.json(res, 200, { ok: true, id, ext, url: `${base}/h/${id}.${ext}`, dlUrl: `${base}/h/${id}.${ext}?dl=1` });
  }
  // Compartir la historia en #cosas: un mensaje de la persona con su video. Con las mismas reglas que cualquier mensaje
  // (como los programados de Haven): de su cuenta (no invitado), miembro de #cosas, sin ban ni silencio, con el canal
  // abierto a escribir y a archivos; solo su propio video recien subido, una vez por video y como mucho cada 6 horas.
  // El texto, sin menciones que avisen ni enlaces armados.
  if (p === '/puente/api/logros/publicar-chat' && req.method === 'POST') {
    const user = h.sessionUser(req);
    if (!user) return h.json(res, 401, { error: 'sin sesion' });
    let raw = '', lim = 0;
    for await (const chunk of req) {
      lim += chunk.length;
      if (lim > 16 * 1024) return h.json(res, 413, { error: 'muy grande' });
      raw += chunk.toString('utf8');
    }
    let body;
    try { body = JSON.parse(raw || '{}'); } catch { return h.json(res, 400, { error: 'json' }); }
    const vidId = String(body.videoId || '');
    if (!/^[a-f0-9]{8,12}$/.test(vidId)) return h.json(res, 400, { error: 'videoId invalido' });
    const meta = metaDe(vidId);
    if (!meta || !meta.video || meta.u !== user.id) return h.json(res, 403, { error: 'Ese video no es tuyo.' });
    if (meta.publicado) return h.json(res, 409, { error: 'Ese video ya está en #cosas.' });
    const fp = path.join(TARJETAS_DIR, `${vidId}.${meta.ext}`);
    if (!fs.existsSync(fp)) return h.json(res, 404, { error: 'video no encontrado' });
    const ch = db.prepare("SELECT id, code, name, read_only, text_enabled, media_enabled FROM channels WHERE LOWER(name) = 'cosas' AND COALESCE(is_dm, 0) = 0 LIMIT 1").get();
    if (!ch) return h.json(res, 404, { error: 'canal #cosas no encontrado' });
    const uRow = db.prepare('SELECT id, username, display_name, avatar, avatar_shape, border, animate_profile, is_admin, is_guest FROM users WHERE id = ?').get(user.id);
    if (!uRow || uRow.is_guest) return h.json(res, 403, { error: 'Solo con cuenta.' });
    if (!db.prepare('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?').get(ch.id, uRow.id)) return h.json(res, 403, { error: 'No estás en #cosas.' });
    const mute = silencio(uRow.id);
    if (mute) return h.json(res, 403, { error: mute });
    if (!uRow.is_admin && (ch.read_only === 1 || ch.text_enabled === 0 || ch.media_enabled === 0)) return h.json(res, 403, { error: 'En #cosas no se puede publicar esto ahora.' });
    if (Date.now() - (publicadas.get(uRow.id) || 0) < 6 * 3600e3) return h.json(res, 429, { error: 'Ya compartiste tu historia hace poco.' });
    publicadas.set(uRow.id, Date.now());
    const st = fs.statSync(fp);
    const sizeTxt = st.size >= 1048576 ? (st.size / 1048576).toFixed(1) + ' MB' : Math.round(st.size / 1024) + ' KB';
    const base = urlBase();
    const texto = limpiarTexto(body.texto) || `Mirá mi #CVChat2026 en ${community()} 🐰⭕`;
    const content = `${texto}\n${base}/historia2026\n[file:mi-2026-circulo-vicioso.${meta.ext}](/uploads/puente-tarjetas/${vidId}.${meta.ext}|${sizeTxt})`;
    let info;
    try { info = db.prepare('INSERT INTO messages (channel_id, user_id, content) VALUES (?, ?, ?)').run(ch.id, uRow.id, content); }
    catch (err) { publicadas.delete(uRow.id); warn('logros: publicar historia:', err.message); return h.json(res, 500, { error: 'No se pudo publicar. Probá de nuevo.' }); }
    try { guardarMeta(vidId, { ...meta, publicado: true, mensaje: Number(info.lastInsertRowid) }); } catch (err) { warn('logros: datos del video:', err.message); }
    if (h.io) {
      h.io.to(`channel:${ch.code}`).emit('new-message', {
        channelCode: ch.code,
        message: {
          id: info.lastInsertRowid, content, created_at: new Date().toISOString(),
          username: uRow.display_name || uRow.username, user_id: uRow.id,
          avatar: uRow.avatar || null, avatar_shape: uRow.avatar_shape || 'circle',
          border: uRow.border || null, animateProfile: uRow.animate_profile || 'trigger',
          reply_to: null, replyContext: null, reactions: [], edited_at: null, thread: null,
        },
      });
    }
    log(`logros: ${uRow.username} compartió su Historia 2026 con video en #${ch.name} (msg ${info.lastInsertRowid})`);
    return h.json(res, 200, { ok: true, channel: ch.name, channelCode: ch.code, messageId: info.lastInsertRowid, url: `/app?channel=${ch.code}&message=${info.lastInsertRowid}` });
  }
  const mImg = /^\/(?:h|puente\/api\/logros\/t)\/([a-f0-9]{8,12})\.(jpg|png|mp4|webm)$/.exec(p);
  if (mImg && (req.method === 'GET' || req.method === 'HEAD')) {
    const fp = path.join(TARJETAS_DIR, `${mImg[1]}.${mImg[2]}`);
    if (!fs.existsSync(fp)) { res.writeHead(404); res.end('No encontrado'); return true; }
    const st = fs.statSync(fp);
    const ctype = mImg[2] === 'jpg' ? 'image/jpeg' : mImg[2] === 'png' ? 'image/png' : mImg[2] === 'mp4' ? 'video/mp4' : 'video/webm';
    const hdrs = { 'Content-Type': ctype, 'Content-Length': st.size, 'Cache-Control': 'public, max-age=86400' };
    if (u.searchParams.get('dl') === '1') hdrs['Content-Disposition'] = `attachment; filename="mi-2026-circulo-vicioso.${mImg[2]}"`;
    res.writeHead(200, hdrs);
    if (req.method === 'HEAD') { res.end(); return true; }
    fs.createReadStream(fp).pipe(res);
    return true;
  }
  const mPag = /^\/(?:h|puente\/api\/logros\/t)\/([a-f0-9]{8,12})$/.exec(p);
  if (mPag && (req.method === 'GET' || req.method === 'HEAD')) {
    const id = mPag[1];
    let meta = { titulo: `Mi 2026 en ${community()}`, desc: `Mirá mi Resumen 2026 en ${community()}.`, ext: 'jpg' };
    try { meta = { ...meta, ...JSON.parse(fs.readFileSync(path.join(TARJETAS_DIR, `${id}.json`), 'utf8')) }; } catch { /* default */ }
    const ext = fs.existsSync(path.join(TARJETAS_DIR, `${id}.jpg`)) ? 'jpg' : (fs.existsSync(path.join(TARJETAS_DIR, `${id}.png`)) ? 'png' : null);
    if (!ext) { res.writeHead(404); res.end('No encontrado'); return true; }
    const base = String((typeof publicUrl === 'function' ? publicUrl() : publicUrl) || '').replace(/\/+$/, '');
    const url = `${base}/h/${id}`, img = `${base}/h/${id}.${ext}`, mime = ext === 'jpg' ? 'image/jpeg' : 'image/png';
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(meta.titulo)}</title>
<meta property="og:type" content="website"><meta property="og:site_name" content="${escHtml(community())}">
<meta property="og:title" content="${escHtml(meta.titulo)}"><meta property="og:description" content="${escHtml(meta.desc)}">
<meta property="og:url" content="${escHtml(url)}"><meta property="og:image" content="${escHtml(img)}"><meta property="og:image:secure_url" content="${escHtml(img)}"><meta property="og:image:type" content="${mime}">
<meta property="og:image:width" content="1080"><meta property="og:image:height" content="1920">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escHtml(meta.titulo)}">
<meta name="twitter:description" content="${escHtml(meta.desc)}"><meta name="twitter:image" content="${escHtml(img)}">
<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:20px;background:#0d0e14;color:#f2f3f5;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box}img{max-width:min(380px,92vw);max-height:78vh;border-radius:18px;box-shadow:0 16px 50px rgba(0,0,0,.6)}a{padding:12px 22px;border-radius:999px;background:#ee2d6f;color:#fff;font-weight:700;text-decoration:none}</style>
</head><body><img src="${escHtml(img)}" alt="${escHtml(meta.titulo)}"><a href="${escHtml(base)}/historia2026">Armá tu Resumen 2026 en ${escHtml(community())}</a></body></html>`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
    res.end(req.method === 'HEAD' ? undefined : html);
    return true;
  }
  return false;
}

module.exports = { setup, handle, historiaAsync, medallasAsync, _paraCalcular, _agregados, _base,
  _test: { updateDays, streaks, agregadosDe, baseDe, medallas, weekSummary, summaryText, weekStartArt, maybePostSummary, memoryPick, memoryText, maybePostMemory } };
