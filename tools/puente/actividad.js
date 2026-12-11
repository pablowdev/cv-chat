// "Actividad" para todos (el boton arriba de los canales, web/aviso.js):
//  - Lo ultimo: los mensajes mas nuevos de los canales de la persona, del mas nuevo al mas viejo.
//  - Lo mejor de la semana: los mensajes con mas reacciones de los ultimos 7 dias, por canal, solo
//    de los canales que la persona puede ver.
//  - Ranking del mes: quien escribio mas y quien recibio mas reacciones, entre las cuentas de CV
//    Chat, solo en los canales abiertos (los que ve cualquiera), asi no deja ver nada de los cerrados.
//  - "Tu resumen" usa lo de "Tu historia" (logros.js), no esta aca.
//
//  GET /puente/api/actividad/ultimos?antes=ID    (sesion; 40 por vez)
//  GET /puente/api/actividad/destacados          (sesion)
//  GET /puente/api/actividad/ranking?mes=YYYY-MM (sesion; el mes actual si no se dice)
//  GET /puente/api/actividad/canal?code=         (sesion; hora pico del canal, si esta en el)
//  GET /puente/api/actividad/perfil?u=ID         (sesion; para la tarjeta de perfil)
//  GET /puente/api/actividad/anio?anio=YYYY      (sesion; "Tu año en CV Chat")
//  GET /puente/api/actividad/miembros            (sesion, sin invitados; la lista de miembros para todos, cv-gente.js)
// Los mensajes por persona y mes salen del resumen de panel-estadisticas.js (puente_est_u).

const AR = 3 * 3600 * 1000; // Argentina, UTC-3
const CACHE_MS = 10 * 60 * 1000;
let db = null, warn = () => {}, publicUrl = '';
const cache = new Map();

function setup(ctx) { ({ db, warn } = ctx); publicUrl = String(process.env.PUBLIC_URL || '').replace(/\/+$/, ''); }

const sqlFecha = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' '); // como Haven: UTC 'YYYY-MM-DD HH:MM:SS'
const ghost = () => (db.prepare("SELECT id FROM users WHERE username = 'discord-historial'").get() || { id: -1 }).id;
// Canales abiertos: los propios de Haven que no son privados y los de Discord que ve @everyone
function abiertos() {
  let cerrados = new Set();
  try { cerrados = require('./accesos.js').lockedChannelIds(); } catch { /* sin accesos */ }
  return new Set(db.prepare('SELECT id FROM channels WHERE is_dm = 0 AND IFNULL(is_private, 0) = 0').all().map(c => c.id)
    .concat(db.prepare('SELECT id FROM channels WHERE is_dm = 0 AND discord_channel_id IS NOT NULL').all().map(c => c.id))
    .filter(id => !cerrados.has(id)));
}
const plano = (t) => String(t || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '[foto]').replace(/^\s*\S*\/uploads\/\S+\s*$/gm, '[archivo]')
  .replace(/\[file:[^\]]*\]\([^)]*\)/g, '[archivo]').replace(/<a?:(\w+):\d+>/g, ':$1:').replace(/[*_~`>|]+/g, '').replace(/\s+/g, ' ').trim();
function persona(m) {
  if (m.user_id && m.user_id !== ghost()) {
    const u = db.prepare('SELECT id, username, display_name, avatar FROM users WHERE id = ?').get(m.user_id);
    if (u) return { id: u.id, nombre: u.display_name || u.username, avatar: u.avatar || null };
  }
  return { id: null, nombre: m.persona_username || m.webhook_username || 'Alguien de Discord', avatar: m.webhook_avatar || null };
}
function emojisDe(ids) {
  const out = new Map();
  if (!ids.length) return out;
  for (const r of db.prepare(`SELECT message_id, emoji, COUNT(*) n FROM reactions WHERE message_id IN (${ids.map(() => '?').join(',')}) GROUP BY message_id, emoji ORDER BY n DESC`).all(...ids)) {
    if (!out.has(r.message_id)) out.set(r.message_id, []);
    if (out.get(r.message_id).length < 4) out.get(r.message_id).push({ emoji: r.emoji, n: r.n });
  }
  return out;
}
function personalizados() {
  try { return new Map(db.prepare('SELECT name, filename FROM custom_emojis').all().map(r => [r.name, '/uploads/' + r.filename])); } catch { return new Map(); }
}

// Los mas reaccionados de la semana (para todos; despues se filtra por persona)
function destacadosTodos() {
  const c = cache.get('dest');
  if (c && Date.now() - c.at < CACHE_MS) return c.datos;
  const desde = sqlFecha(Date.now() - 7 * 864e5);
  // (los mensajes de la semana canal por canal, con el indice de channel_id y created_at, y sus reacciones: ~1 ms. Hasta el
  // 10/12/2026 recorria todos los mensajes, ~240 ms con el chat trabado. El m.id desempata como antes. Da lo mismo)
  const filas = db.prepare(`SELECT m.id, m.channel_id, m.user_id, m.content, m.webhook_username, m.persona_username, m.webhook_avatar, m.created_at, m.thread_id, COUNT(*) n
                            FROM channels c CROSS JOIN messages m ON m.channel_id = c.id AND m.created_at >= ?
                            CROSS JOIN reactions r ON r.message_id = m.id AND r.created_at >= ?
                            WHERE IFNULL(m.is_webhook, 0) = 0
                            GROUP BY m.id ORDER BY n DESC, m.id LIMIT 300`).all(desde, desde);
  cache.set('dest', { at: Date.now(), datos: filas });
  return filas;
}
function destacados(userId) {
  const mios = new Set(db.prepare('SELECT m.channel_id FROM channel_members m JOIN channels c ON c.id = m.channel_id WHERE m.user_id = ? AND c.is_dm = 0').all(userId).map(r => r.channel_id));
  // #circulo-vicioso queda afuera: ahi van mas que nada anuncios
  const anuncios = (n) => String(n || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() === 'circulo-vicioso';
  const canales = new Map(db.prepare('SELECT id, name, code FROM channels WHERE is_dm = 0').all().filter(c => !anuncios(c.name)).map(c => [c.id, c]));
  const porCanal = new Map();
  for (const m of destacadosTodos()) {
    if (!mios.has(m.channel_id) || !canales.has(m.channel_id)) continue;
    if (!porCanal.has(m.channel_id)) porCanal.set(m.channel_id, []);
    const l = porCanal.get(m.channel_id);
    if (l.length < 3) l.push(m);
  }
  const elegidos = [...porCanal.entries()].sort((a, b) => b[1][0].n - a[1][0].n).slice(0, 8);
  const em = emojisDe(elegidos.flatMap(([, l]) => l.map(m => m.id)));
  const pers = personalizados();
  const usados = {};
  const out = elegidos.map(([id, l]) => ({
    canal: canales.get(id).name, code: canales.get(id).code,
    mensajes: l.map(m => {
      const reacciones = em.get(m.id) || [];
      for (const r of reacciones) { const k = /^:([\w~-]+):$/.exec(r.emoji); if (k && pers.has(k[1])) usados[k[1]] = pers.get(k[1]); }
      // La primera foto del mensaje (se muestra en chiquito); si el mensaje era solo eso, sin texto
      const foto = (/(\/uploads\/[^\s)"']+\.(?:png|jpe?g|gif|webp))/i.exec(String(m.content || '')) || [])[1] || null;
      let texto = plano(m.content).slice(0, 220);
      if (foto) texto = texto.replace(/\s*\[(foto|archivo)\]/g, '').trim(); // la foto ya se muestra abajo
      for (const k of texto.matchAll(/:([\w~-]+):/g)) if (pers.has(k[1])) usados[k[1]] = pers.get(k[1]);
      return {
        id: m.id, autor: persona(m), texto, foto, n: m.n, reacciones,
        fecha: m.created_at.replace(' ', 'T') + 'Z',
        url: `${publicUrl}/app?channel=${canales.get(id).code}&message=${m.id}${m.thread_id ? '&thread=' + m.thread_id : ''}`,
      };
    }),
  }));
  return { canales: out, personalizados: usados };
}

// Lo ultimo que se escribio en los canales de la persona (sin los mensajes directos, los avisos
// automaticos, los que se autodestruyen ni los marcados como sensibles), del mas nuevo al mas viejo.
// "antes" = id del ultimo que ya tiene, para traer los anteriores
const POR_PAGINA = 40;
function ultimos(userId, antes) {
  const mios = db.prepare('SELECT m.channel_id id FROM channel_members m JOIN channels c ON c.id = m.channel_id WHERE m.user_id = ? AND c.is_dm = 0').all(userId).map(r => r.id);
  if (!mios.length) return { mensajes: [], personalizados: {}, mas: false };
  const canales = new Map(db.prepare(`SELECT id, name, code FROM channels WHERE id IN (${mios.join(',')})`).all().map(c => [c.id, c]));
  const filas = db.prepare(`SELECT id, channel_id, user_id, content, webhook_username, persona_username, webhook_avatar, created_at, thread_id
                            FROM messages
                            WHERE channel_id IN (${mios.join(',')}) AND id < ?
                              AND IFNULL(is_webhook, 0) = 0 AND IFNULL(type, 'user') = 'user'
                              AND IFNULL(burn_seconds, 0) = 0 AND destruct_at IS NULL AND IFNULL(nsfw, 0) = 0
                            ORDER BY id DESC LIMIT ?`).all(Number(antes) > 0 ? Number(antes) : Number.MAX_SAFE_INTEGER, POR_PAGINA + 1);
  const mas = filas.length > POR_PAGINA;
  const pers = personalizados();
  const usados = {};
  const mensajes = filas.slice(0, POR_PAGINA).map(m => {
    const c = canales.get(m.channel_id);
    const foto = (/(\/uploads\/[^\s)"']+\.(?:png|jpe?g|gif|webp))/i.exec(String(m.content || '')) || [])[1] || null;
    let texto = plano(m.content).slice(0, 220);
    if (foto) texto = texto.replace(/\s*\[(foto|archivo)\]/g, '').trim(); // la foto ya se muestra abajo
    for (const k of texto.matchAll(/:([\w~-]+):/g)) if (pers.has(k[1])) usados[k[1]] = pers.get(k[1]);
    return {
      id: m.id, canal: c.name, code: c.code, autor: persona(m), texto, foto,
      fecha: m.created_at.replace(' ', 'T') + 'Z',
      url: `${publicUrl}/app?channel=${c.code}&message=${m.id}${m.thread_id ? '&thread=' + m.thread_id : ''}`,
    };
  });
  return { mensajes, personalizados: usados, mas };
}

// Ranking del mes: mensajes (del resumen por persona y mes) y reacciones recibidas
function ranking(mes, userId) {
  const key = 'rank' + mes;
  let datos = (cache.get(key) || {}).datos;
  if (!datos || Date.now() - cache.get(key).at > CACHE_MS) {
    const pub = [...abiertos()];
    const g = ghost();
    const enPub = pub.length ? `(${pub.join(',')})` : '(-1)';
    const mensajes = db.prepare(`SELECT user_id, SUM(n) n FROM puente_est_u WHERE mes = ? AND canal_id IN ${enPub} AND user_id != ? GROUP BY user_id ORDER BY n DESC LIMIT 100`).all(mes, g);
    // Reacciones recibidas en el mes, a mensajes del mes (sin contar las propias)
    const [a, m] = mes.split('-').map(Number);
    const ini = sqlFecha(Date.UTC(a, m - 1, 1) + AR), fin = sqlFecha(Date.UTC(a, m, 1) + AR);
    const reacciones = db.prepare(`SELECT msg.user_id, COUNT(*) n FROM reactions r JOIN messages msg ON msg.id = r.message_id
                                   WHERE r.created_at >= ? AND r.created_at < ? AND msg.created_at >= ? AND msg.created_at < ?
                                     AND msg.channel_id IN ${enPub} AND msg.user_id IS NOT NULL AND msg.user_id != ? AND r.user_id != msg.user_id
                                   GROUP BY msg.user_id ORDER BY n DESC LIMIT 100`).all(ini, fin, ini, fin, g);
    datos = { mensajes, reacciones };
    cache.set(key, { at: Date.now(), datos });
  }
  const gente = (l) => {
    const top = l.slice(0, 10).map((r, i) => {
      const u = db.prepare('SELECT id, username, display_name, avatar FROM users WHERE id = ?').get(r.user_id);
      return u ? { puesto: i + 1, id: u.id, nombre: u.display_name || u.username, usuario: u.username, avatar: u.avatar || null, n: r.n, yo: u.id === userId } : null;
    }).filter(Boolean);
    const i = l.findIndex(r => r.user_id === userId);
    return { top, yo: i >= 0 ? { puesto: i + 1, n: l[i].n, de: l.length } : null };
  };
  return { mes, mensajes: gente(datos.mensajes), reacciones: gente(datos.reacciones) };
}

// Hora pico de un canal (ultimos 28 dias, hora de Argentina): las dos horas seguidas con mas mensajes.
// Solo para quien esta en el canal, y solo si hay movimiento suficiente para que diga algo
function canal(code, userId) {
  const c = db.prepare('SELECT id FROM channels WHERE code = ? AND is_dm = 0').get(String(code || ''));
  if (!c || !db.prepare('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?').get(c.id, userId)) return { pico: null };
  const key = 'canal' + c.id;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.datos;
  const desde = new Date(Date.now() - AR - 28 * 864e5).toISOString().slice(0, 10);
  const horas = Array(24).fill(0);
  for (const r of db.prepare("SELECT hora, SUM(n) n FROM puente_est WHERE canal_id = ? AND dia >= ? AND origen != 'dm' GROUP BY hora").all(c.id, desde)) horas[r.hora] = r.n;
  const total = horas.reduce((a, b) => a + b, 0);
  let mejor = 0, h0 = 0;
  for (let h = 0; h < 24; h++) { const s = horas[h] + horas[(h + 1) % 24]; if (s > mejor) { mejor = s; h0 = h; } }
  const datos = total >= 30 ? { pico: [h0, (h0 + 2) % 24], total } : { pico: null, total };
  cache.set(key, { at: Date.now(), datos });
  return datos;
}

// Para la tarjeta de perfil: mensajes en los canales abiertos, su canal favorito y el puesto del mes
function perfil(uid) {
  const u = db.prepare('SELECT id, username FROM users WHERE id = ?').get(Number(uid) || 0);
  if (!u || u.username === 'discord-historial') return null;
  const pub = [...abiertos()];
  if (!pub.length) return null;
  const filas = db.prepare(`SELECT canal_id, SUM(n) n FROM puente_est_u WHERE user_id = ? AND canal_id IN (${pub.join(',')}) GROUP BY canal_id ORDER BY n DESC`).all(u.id);
  const mensajes = filas.reduce((a, r) => a + r.n, 0);
  const fav = filas[0] && db.prepare('SELECT name FROM channels WHERE id = ?').get(filas[0].canal_id);
  const mes = new Date(Date.now() - AR).toISOString().slice(0, 7);
  const r = ranking(mes, u.id);
  return { mensajes, canal: fav ? fav.name : null, puestoMes: r.mensajes.yo ? r.mensajes.yo.puesto : null };
}

// "Tu año en CV Chat": el año de la persona en los canales abiertos
function anio(uid, a) {
  const key = 'anio' + uid + '-' + a;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60 * 60 * 1000) return hit.datos;
  const pub = [...abiertos()];
  const enPub = pub.length ? `(${pub.join(',')})` : '(-1)';
  const g = ghost();
  const porMes = db.prepare(`SELECT mes, SUM(n) n FROM puente_est_u WHERE user_id = ? AND mes LIKE ? AND canal_id IN ${enPub} GROUP BY mes`).all(uid, a + '-%');
  const mensajes = porMes.reduce((s, r) => s + r.n, 0);
  const meses = Array(12).fill(0); for (const r of porMes) meses[Number(r.mes.slice(5, 7)) - 1] = r.n;
  const mejorMes = mensajes ? meses.indexOf(Math.max(...meses)) : null;
  const canales = db.prepare(`SELECT c.name, SUM(e.n) n FROM puente_est_u e JOIN channels c ON c.id = e.canal_id WHERE e.user_id = ? AND e.mes LIKE ? AND e.canal_id IN ${enPub} GROUP BY e.canal_id ORDER BY n DESC LIMIT 3`).all(uid, a + '-%');
  // Puesto entre todos en el año
  const kt = 'anioTodos' + a;
  if (!cache.get(kt) || Date.now() - cache.get(kt).at > CACHE_MS) cache.set(kt, { at: Date.now(), datos: db.prepare(`SELECT user_id, SUM(n) n FROM puente_est_u WHERE mes LIKE ? AND canal_id IN ${enPub} AND user_id != ? GROUP BY user_id ORDER BY n DESC`).all(a + '-%', g) });
  const todos = cache.get(kt).datos;
  const i = todos.findIndex(r => r.user_id === uid);
  // Reacciones que recibieron sus mensajes del año (sin las propias)
  const ini = sqlFecha(Date.UTC(a, 0, 1) + AR), fin = sqlFecha(Date.UTC(a + 1, 0, 1) + AR);
  let reacciones = 0;
  try {
    reacciones = db.prepare(`SELECT COUNT(*) n FROM reactions r JOIN messages m ON m.id = r.message_id
                             WHERE m.user_id = ? AND m.created_at >= ? AND m.created_at < ? AND r.created_at >= ? AND r.user_id != m.user_id AND m.channel_id IN ${enPub}`).get(uid, ini, fin, ini).n;
  } catch { /* sin reacciones */ }
  let dias = 0;
  try { dias = db.prepare('SELECT COUNT(*) n FROM puente_dias WHERE haven_user_id = ? AND dia LIKE ?').get(uid, a + '-%').n; } catch { /* sin dias */ }
  const datos = { anio: a, mensajes, meses, mejorMes, canales, puesto: i >= 0 ? i + 1 : null, de: todos.length, reacciones, dias };
  cache.set(key, { at: Date.now(), datos });
  return datos;
}

// La lista de miembros para todos (el numero de miembros de arriba del menu, cv-gente.js; el dueño eligio la "A" el
// 11/12/2026): solo lo que ya muestra el perfil de cada uno. El nombre, la foto, desde cuando tiene la cuenta, si es
// admin y sus mensajes en los canales abiertos (los mismos de la tarjeta de perfil, perfil()). Sin invitados ni
// baneados, sin emails ni ultima conexion. Unos minutos guardada: son unos cientos de cuentas
function miembros() {
  const c = cache.get('miembros');
  if (c && Date.now() - c.at < 5 * 60 * 1000) return c.datos;
  const pub = [...abiertos()];
  const mensajes = new Map(pub.length ? db.prepare(`SELECT user_id, SUM(n) n FROM puente_est_u WHERE canal_id IN (${pub.join(',')}) GROUP BY user_id`).all().map(r => [r.user_id, r.n]) : []);
  let baneados = new Set();
  try { baneados = new Set(db.prepare('SELECT user_id FROM bans').all().map(r => r.user_id)); } catch { /* sin baneos */ }
  const utc = s => (!s ? null : s.endsWith('Z') ? s : s.replace(' ', 'T') + 'Z');
  const lista = db.prepare(`SELECT id, username, display_name, avatar, created_at, is_admin FROM users
                            WHERE username != 'discord-historial' AND IFNULL(is_guest, 0) = 0`).all()
    .filter(x => !baneados.has(x.id))
    .map(x => ({ id: x.id, nombre: x.display_name || x.username, usuario: x.username, avatar: x.avatar || null, desde: utc(x.created_at), admin: !!x.is_admin, mensajes: mensajes.get(x.id) || 0 }));
  const datos = { miembros: lista };
  cache.set('miembros', { at: Date.now(), datos });
  return datos;
}

async function handle(req, res, p, u, h) {
  if (p === '/puente/api/actividad/miembros') {
    if (req.method !== 'GET') return h.json(res, 405, { error: 'metodo' });
    const user = h.sessionUser(req);
    if (!user) return h.json(res, 401, { error: 'sin sesion' });
    const yo = db.prepare('SELECT is_guest FROM users WHERE id = ?').get(user.id);
    if (!yo || yo.is_guest) return h.json(res, 403, { error: 'Con una cuenta del club ves la lista de miembros.' });
    try { return h.json(res, 200, miembros()); } catch (err) { warn('actividad:', err.message); return h.json(res, 500, { error: 'No se pudo cargar.' }); }
  }
  if (p === '/puente/api/actividad/canal' || p === '/puente/api/actividad/perfil' || p === '/puente/api/actividad/anio' || p === '/puente/api/actividad/ultimos') {
    if (req.method !== 'GET') return h.json(res, 405, { error: 'metodo' });
    const user = h.sessionUser(req);
    if (!user) return h.json(res, 401, { error: 'sin sesion' });
    try {
      if (p === '/puente/api/actividad/ultimos') return h.json(res, 200, ultimos(user.id, u.searchParams.get('antes')));
      if (p === '/puente/api/actividad/canal') return h.json(res, 200, canal(u.searchParams.get('code'), user.id));
      if (p === '/puente/api/actividad/perfil') return h.json(res, 200, perfil(u.searchParams.get('u')) || {});
      const hoy = new Date(Date.now() - AR).getUTCFullYear();
      const a = Number(u.searchParams.get('anio')) || hoy;
      return h.json(res, 200, anio(user.id, Math.min(hoy, Math.max(2020, a))));
    } catch (err) { warn('actividad:', err.message); return h.json(res, 500, { error: 'No se pudo cargar.' }); }
  }
  if (p !== '/puente/api/actividad/destacados' && p !== '/puente/api/actividad/ranking') return false;
  if (req.method !== 'GET') return h.json(res, 405, { error: 'metodo' });
  const user = h.sessionUser(req);
  if (!user) return h.json(res, 401, { error: 'sin sesion' });
  try {
    if (p === '/puente/api/actividad/destacados') return h.json(res, 200, destacados(user.id));
    const hoy = new Date(Date.now() - AR).toISOString().slice(0, 7);
    const pedido = String(u.searchParams.get('mes') || '');
    const mes = /^\d{4}-\d{2}$/.test(pedido) && pedido <= hoy ? pedido : hoy;
    return h.json(res, 200, ranking(mes, user.id));
  } catch (err) {
    warn('actividad:', err.message);
    return h.json(res, 500, { error: 'No se pudo cargar.' });
  }
}

// plano, persona y personalizados tambien los usa guardados.js
module.exports = { setup, handle, plano, persona, personalizados, destacados };
