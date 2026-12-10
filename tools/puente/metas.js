// Las Metas del club (idea aprobada por el dueño el 9/12/2026; el 10/12: "por ahora solo va a ser para torneos"): todos aportan CV Coins a una meta común que, cuando se
// completa, destraba algo para todos (un torneo especial, un pack de emojis, un evento...). Es la forma más sana de sacar
// CV Coins de circulación (lo aportado se gasta: no le llega a nadie) y une a la comunidad.
//  - Las arma un administrador (Admin → Economía → Metas): qué es, qué destraba, cuántas CV Coins hacen falta, hasta
//    cuándo y cuánto puede poner cada cuenta como mucho (para que sea de todos y no de uno solo).
//  - Aportar: cuentas con 5 días o más en CV Chat (como agregar.js), sin invitados; desde 10 hasta el tope por cuenta (si
//    falta menos, se toma solo lo que falta); hasta 20 aportes por hora.
//  - Cumplida: se avisa en #que-paso como CV Chat y a los administradores (Admin → Pendientes: "para entregar"); lo que
//    destraba lo entrega un administrador y la marca como entregada.
//  - Vencida sin cumplirse (o cerrada por un administrador): a cada uno se le devuelve lo que puso, con un aviso.
//  - Nadie ve cuánto puso otro: se muestra el total, cuántas cuentas aportaron y lo tuyo.
//   GET  /puente/api/metas            las abiertas y las cerradas de los últimos 30 días, con lo tuyo (con sesión)
//   POST /puente/api/metas/aportar    { meta, monto }
//   GET  /puente/api/admin/metas      todas (administradores)
//   POST /puente/api/admin/metas      { accion: 'crear', titulo, descripcion, premio, icono, objetivo, dias, tope, avisar }
//                                     { accion: 'cerrar', id } (devuelve lo aportado) · { accion: 'entregada', id }

const MIN = 60e3, DIA = 864e5;
const MINIMO = 10, DIAS_CUENTA = 5, POR_HORA = 20;
const CANAL = () => String(process.env.JUEGOS_CANAL || process.env.FORO_CANAL || 'que-paso').trim().toLowerCase();
let db = null, log = () => {}, warn = () => {};

const monedas = () => require('./monedas.js');
const limpio = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
// (sin lo que rompe un mensaje del chat ni menciones que avisen a alguien)
const paraChat = (s) => String(s || '').replace(/[*_~`|[\]]/g, '').replace(/@/g, '@\u200b');
const num = (n) => Number(n || 0).toLocaleString('es-AR');
const sqlMs = (s) => { const t = String(s || ''); const ms = Date.parse(t.includes('T') || /[zZ]$/.test(t) ? t : t.replace(' ', 'T') + 'Z'); return Number.isFinite(ms) ? ms : null; };

function setup(ctx) {
  ({ db, log, warn } = ctx);
  db.exec(`CREATE TABLE IF NOT EXISTS puente_metas (
      id INTEGER PRIMARY KEY AUTOINCREMENT, titulo TEXT NOT NULL, descripcion TEXT NOT NULL DEFAULT '', premio TEXT NOT NULL DEFAULT '',
      icono TEXT NOT NULL DEFAULT '🏆', objetivo INTEGER NOT NULL, tope INTEGER NOT NULL, desde INTEGER NOT NULL, hasta INTEGER NOT NULL,
      estado TEXT NOT NULL DEFAULT 'abierta', juntado INTEGER NOT NULL DEFAULT 0, creada_por INTEGER, cumplida_en INTEGER,
      entregada_en INTEGER, entregada_por INTEGER, cerrada_en INTEGER);
    CREATE TABLE IF NOT EXISTS puente_metas_aportes (
      id INTEGER PRIMARY KEY AUTOINCREMENT, meta_id INTEGER NOT NULL, user_id INTEGER NOT NULL, monto INTEGER NOT NULL, t INTEGER NOT NULL,
      devuelto INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS puente_metas_aportes_meta ON puente_metas_aportes(meta_id, user_id);`);
  const t = setInterval(vencer, 10 * MIN); if (t.unref) t.unref();
  const t2 = setTimeout(vencer, 2 * MIN); if (t2.unref) t2.unref();
}

const meta = (id) => db.prepare('SELECT * FROM puente_metas WHERE id = ?').get(Number(id) || 0);
const personas = (id) => db.prepare('SELECT COUNT(DISTINCT user_id) AS n FROM puente_metas_aportes WHERE meta_id = ?').get(id).n;
const puso = (id, uid) => db.prepare('SELECT COALESCE(SUM(monto), 0) AS n FROM puente_metas_aportes WHERE meta_id = ? AND user_id = ? AND devuelto = 0').get(id, uid).n;
function vista(m, uid) {
  return { id: m.id, titulo: m.titulo, descripcion: m.descripcion, premio: m.premio, icono: m.icono, objetivo: m.objetivo, juntado: m.juntado,
    personas: personas(m.id), desde: m.desde, hasta: m.hasta, estado: m.estado, cumplida: m.cumplida_en || null, entregada: !!m.entregada_en,
    tope: m.tope, minimo: MINIMO, tuyo: uid ? puso(m.id, uid) : 0 };
}
// Las de una cuenta (o todas, para Admin): las abiertas y las cerradas en los últimos 30 días
function lista(uid, todas) {
  const filas = todas ? db.prepare('SELECT * FROM puente_metas ORDER BY id DESC LIMIT 100').all()
    : db.prepare(`SELECT * FROM puente_metas WHERE estado = 'abierta' OR COALESCE(cumplida_en, cerrada_en, hasta) > ? ORDER BY (estado = 'abierta') DESC, id DESC`).all(Date.now() - 30 * DIA);
  return filas.map((m) => vista(m, uid));
}

// Si puede aportar: { puede, motivo? }
function puede(uid) {
  const u = db.prepare('SELECT COALESCE(is_guest, 0) AS g, created_at FROM users WHERE id = ?').get(uid);
  if (!u || u.g) return { puede: false, motivo: 'Para aportar hace falta una cuenta.' };
  const creada = sqlMs(u.created_at);
  if (creada && creada + DIAS_CUENTA * DIA > Date.now()) return { puede: false, motivo: `Vas a poder aportar cuando tengas ${DIAS_CUENTA} días en CV Chat.` };
  return { puede: true };
}

let cobrarAporte = null;
function aportar(uid, id, monto) {
  const p = puede(uid);
  if (!p.puede) return { ok: false, error: p.motivo };
  monto = Math.floor(Number(monto));
  if (!Number.isFinite(monto) || monto <= 0) return { ok: false, error: 'Elegí cuánto aportar.' };
  const hora = db.prepare('SELECT COUNT(*) AS n FROM puente_metas_aportes WHERE user_id = ? AND t > ?').get(uid, Date.now() - 60 * MIN).n;
  if (hora >= POR_HORA) return { ok: false, error: 'Aportaste muchas veces seguidas: probá en un rato.' };
  if (!cobrarAporte) {
    cobrarAporte = db.transaction((u, mid, n0) => {
      const m = meta(mid);
      if (!m || m.estado !== 'abierta' || m.hasta <= Date.now()) return { ok: false, error: 'Esa meta ya no está abierta.' };
      const falta = m.objetivo - m.juntado, queda = m.tope - puso(m.id, u);
      if (queda <= 0) return { ok: false, error: `Ya pusiste lo máximo por cuenta en esta meta (${num(m.tope)} CV Coins).` };
      const n = Math.min(n0, falta, queda);
      if (n < MINIMO && n < falta && n < queda) return { ok: false, error: `Lo mínimo es ${MINIMO} CV Coins.` };
      const r = db.prepare('INSERT INTO puente_metas_aportes (meta_id, user_id, monto, t) VALUES (?, ?, ?, ?)').run(m.id, u, n, Date.now());
      const c = monedas().cobrar(u, n, { tipo: 'meta-aporte', origen: 'sistema', detalle: limpio(m.titulo, 80), clave: 'meta-aporte:' + Number(r.lastInsertRowid) });
      if (!c.ok) throw Object.assign(new Error('cobro'), { respuesta: { ok: false, error: c.error === 'No te alcanzan las CV Coins.' ? c.error : 'No se pudo cobrar. Probá de nuevo.' } });
      const juntado = m.juntado + n, cumplida = juntado >= m.objetivo;
      db.prepare('UPDATE puente_metas SET juntado = ?, estado = ?, cumplida_en = ? WHERE id = ?').run(juntado, cumplida ? 'cumplida' : 'abierta', cumplida ? Date.now() : null, m.id);
      return { ok: true, puesto: n, saldo: c.saldo, cumplida };
    });
  }
  let r;
  try { r = cobrarAporte(uid, Number(id), monto); } catch (err) { if (err.respuesta) return err.respuesta; warn('metas: aportar:', err.message); return { ok: false, error: 'No se pudo. Probá de nuevo.' }; }
  if (r.ok && r.cumplida) { try { alCumplirse(meta(id)); } catch (err) { warn('metas: cumplida:', err.message); } }
  return r;
}

function avisarAdmins(titulo, texto) {
  try {
    const avisos = require('./avisos.js');
    for (const a of db.prepare('SELECT id FROM users WHERE is_admin = 1').all()) avisos.avisarUsuario(a.id, { title: titulo, body: texto, url: '/app', tag: 'puente-metas' });
  } catch (err) { warn('metas: avisar:', err.message); }
}
function anunciar(texto) {
  try { require('./anuncio.js').publicar(CANAL(), texto); } catch (err) { warn('metas: anuncio:', err.message); }
}
function alCumplirse(m) {
  if (!m) return;
  const n = personas(m.id);
  log(`metas: cumplida la ${m.id} (${m.titulo}): ${m.juntado} CV Coins de ${n} cuentas`);
  anunciar(`${m.icono} **¡Meta del club cumplida: ${paraChat(m.titulo)}!**\nEntre ${num(n)} ${n === 1 ? 'cuenta' : 'cuentas'} juntaron ${num(m.objetivo)} CV Coins.` +
    (m.premio ? ` Destraba: ${paraChat(m.premio)}.` : '') + ' ¡Gracias a todos los que aportaron!');
  avisarAdmins('🏆 Meta del club cumplida', `${m.titulo}: hay que entregar lo que destraba (Admin → Pendientes).`);
}

// Devolver lo aportado (vencida o cerrada): a cada uno lo suyo, una vez, con un aviso en la campanita
function devolver(m, estado) {
  const aportes = db.prepare('SELECT user_id, SUM(monto) AS n, GROUP_CONCAT(id) AS ids FROM puente_metas_aportes WHERE meta_id = ? AND devuelto = 0 GROUP BY user_id').all(m.id);
  let total = 0;
  for (const a of aportes) {
    const r = monedas().dar(a.user_id, a.n, { tipo: 'meta-devolucion', origen: 'sistema', detalle: limpio(m.titulo, 80), clave: 'meta-devolucion:' + m.id + ':' + a.user_id });
    if (!r.ok) { warn(`metas: no pude devolver ${a.n} a Haven #${a.user_id}: ${r.error}`); continue; }
    db.prepare(`UPDATE puente_metas_aportes SET devuelto = 1 WHERE meta_id = ? AND user_id = ?`).run(m.id, a.user_id);
    total += a.n;
    try {
      require('./campana.js').registrar(a.user_id, { origen: 'chat', titulo: `${m.icono} La meta "${m.titulo}" ${estado === 'vencida' ? 'no se completó' : 'se cerró'}`,
        texto: `Te devolvimos las ${num(a.n)} CV Coins que aportaste.`, url: '/puente/economia', clave: 'meta-devolucion:' + m.id });
    } catch { /* sin campanita */ }
  }
  db.prepare('UPDATE puente_metas SET estado = ?, cerrada_en = ? WHERE id = ?').run(estado, Date.now(), m.id);
  log(`metas: ${estado} la ${m.id} (${m.titulo}): devueltas ${total} CV Coins a ${aportes.length} cuentas`);
}
function vencer() {
  try {
    for (const m of db.prepare("SELECT * FROM puente_metas WHERE estado = 'abierta' AND hasta <= ?").all(Date.now())) devolver(m, 'vencida');
  } catch (err) { warn('metas: vencer:', err.message); }
}

function crear(admin, b) {
  const titulo = limpio(b.titulo, 80), descripcion = limpio(b.descripcion, 400), premio = limpio(b.premio, 160);
  const icono = limpio(b.icono, 8) || '🏆';
  const objetivo = Math.floor(Number(b.objetivo)), dias = Math.floor(Number(b.dias));
  if (titulo.length < 3) return { ok: false, error: 'Falta el nombre de la meta.' };
  if (!(objetivo >= 100 && objetivo <= 100000)) return { ok: false, error: 'Lo que hace falta juntar va de 100 a 100.000 CV Coins.' };
  if (!(dias >= 1 && dias <= 60)) return { ok: false, error: 'La meta dura de 1 a 60 días.' };
  let tope = Math.floor(Number(b.tope));
  if (!(tope >= MINIMO)) tope = Math.max(50, Math.ceil(objetivo / 4));
  tope = Math.min(tope, objetivo);
  const ahora = Date.now();
  const r = db.prepare('INSERT INTO puente_metas (titulo, descripcion, premio, icono, objetivo, tope, desde, hasta, creada_por) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(titulo, descripcion, premio, icono, objetivo, tope, ahora, ahora + dias * DIA, admin);
  const id = Number(r.lastInsertRowid);
  log(`metas: nueva la ${id} (${titulo}): ${objetivo} CV Coins en ${dias} días, tope ${tope} por cuenta, por Haven #${admin}`);
  if (b.avisar !== false) {
    anunciar(`${icono} **Nueva meta del club: ${paraChat(titulo)}**\n` + (descripcion ? paraChat(descripcion) + '\n' : '') +
      (premio ? `Si entre todos juntamos ${num(objetivo)} CV Coins, destraba: ${paraChat(premio)}.` : `Hay que juntar ${num(objetivo)} CV Coins entre todos.`) +
      ` Tenemos ${dias} ${dias === 1 ? 'día' : 'días'}. Se aporta desde tus CV Coins, en la economía del club: ${String(process.env.PUBLIC_URL || '').replace(/\/+$/, '')}/puente/economia`);
  }
  return { ok: true, id };
}

async function handle(req, res, p, u, { db: base, sessionUser, json, readJson }) {
  if (p !== '/puente/api/metas' && p !== '/puente/api/metas/aportar' && p !== '/puente/api/admin/metas') return false;
  if (!db && base) db = base;
  const user = sessionUser(req);
  if (!user) return json(res, 401, { error: 'sin sesion' });
  res.setHeader('Cache-Control', 'no-store');
  if (p === '/puente/api/metas') {
    if (req.method !== 'GET') return json(res, 405, { error: 'metodo' });
    return json(res, 200, { metas: lista(user.id, false), ...puede(user.id) });
  }
  if (p === '/puente/api/metas/aportar') {
    if (req.method !== 'POST') return json(res, 405, { error: 'metodo' });
    const b = (await readJson(req)) || {};
    const r = aportar(user.id, b.meta, b.monto);
    return json(res, r.ok ? 200 : 400, r.ok ? { ...r, meta: vista(meta(b.meta), user.id) } : r);
  }
  const yo = db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id);
  if (!yo || !yo.is_admin) return json(res, 403, { error: 'solo administradores' });
  if (req.method === 'GET') return json(res, 200, { metas: lista(0, true) });
  if (req.method !== 'POST') return json(res, 405, { error: 'metodo' });
  const b = (await readJson(req)) || {};
  let r;
  if (b.accion === 'crear') r = crear(user.id, b);
  else if (b.accion === 'cerrar') { const m = meta(b.id); r = m && m.estado === 'abierta' ? (devolver(m, 'cerrada'), { ok: true }) : { ok: false, error: 'Esa meta no está abierta.' }; }
  else if (b.accion === 'entregada') {
    const m = meta(b.id);
    if (!m || m.estado !== 'cumplida') r = { ok: false, error: 'Esa meta no está cumplida.' };
    else { db.prepare('UPDATE puente_metas SET entregada_en = ?, entregada_por = ? WHERE id = ?').run(Date.now(), user.id, m.id); r = { ok: true }; }
  } else r = { ok: false, error: 'accion' };
  return json(res, r.ok ? 200 : 400, r.ok ? { ...r, metas: lista(0, true) } : r);
}

// Para Admin → Pendientes: las cumplidas que falta entregar
function paraEntregar() {
  if (!db) return [];
  try { return db.prepare("SELECT id, titulo, premio, icono, cumplida_en FROM puente_metas WHERE estado = 'cumplida' AND entregada_en IS NULL ORDER BY cumplida_en").all(); } catch { return []; }
}

module.exports = { setup, handle, paraEntregar, _test: { aportar, crear, devolver, vencer, lista, puede, MINIMO } };
