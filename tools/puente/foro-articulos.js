// Los articulos utiles del foro (el dueño, 4/12/2026: "quisiera pagar mas para los que quieran escribir articulos
// utiles para incentivarlo. que sean pagos importantes superiores a todo lo demas. pero que yo tengo que aprobarlas
// antes de que se paguen, para que no se pague cualquier cosa").
//
//  - Un tema del foro nuevo con 2000 letras o mas (sin citas, fotos, links solos ni formato) entra solo a la lista de
//    Admin → Economía → Artículos del foro (lo busca monedas-fuentes.js cada 10 minutos, de los ultimos 14 dias). Un
//    administrador tambien puede sumar cualquier tema del foro con su link (uno corto, o uno viejo).
//  - Nada se paga solo: el administrador elige cuanto (300, 500 o 1000: mas que cualquier otro premio del club) o dice
//    que no. Se paga enseguida, una vez por tema (la clave foro-articulo:h<id>), a quien escribio el tema, que recibe
//    un aviso en la campanita y en el celular. Lo pagado no se quita; un "no" se puede reconsiderar.
//  - Si quien lo escribio todavia no tiene cuenta (alguien del foro viejo que no volvio), no se puede pagar.
'use strict';
const M = require('./monedas.js');

let db = null, log = () => {}, warn = () => {};
const REG = { largo: 2000, montos: [300, 500, 1000], dias: 14 };
const DIA = 864e5;
const textoUTC = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const publicUrl = () => String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const dominio = () => { try { return new URL(publicUrl()).hostname.replace(/^chat\./, ''); } catch { return 'circulovicioso.club'; } };
const foroUrl = () => `https://foro.${dominio()}`;

// Las letras de un tema o respuesta, sin las citas, las fotos, los links solos, las rayas ni el formato
// (tambien las usa monedas-fuentes.js para los temas y respuestas que pagan)
function letras(content) {
  return String(content || '').split('\n')
    .filter((l) => !/^\s*>/.test(l) && !/^\s*(?:spoiler-img:)?\/uploads\/\S+\s*$/.test(l) && !/^\s*https?:\/\/\S+\s*$/.test(l)
      && !/^\s*\[file:[^\]]*\]\([^)]*\)\s*$/.test(l) && !/^\s*-{3,}\s*$/.test(l))
    .map((l) => l.replace(/^\s*(?:-#|#{1,3})\s+/, '').replace(/\[\/?color(?:=#[0-9a-f]{3,6})?\]/gi, '').replace(/\*\*|__|~~|\|\||`+/g, ''))
    .join(' ').replace(/\s+/g, ' ').trim().length;
}

function setup(ctx) {
  ({ db } = ctx);
  if (ctx.log) log = ctx.log;
  if (ctx.warn) warn = ctx.warn;
  db.exec(`CREATE TABLE IF NOT EXISTS puente_foro_articulos (
    message_id INTEGER PRIMARY KEY, user_id INTEGER, titulo TEXT, letras INTEGER NOT NULL DEFAULT 0,
    estado TEXT NOT NULL DEFAULT 'pendiente', monto INTEGER, origen TEXT NOT NULL DEFAULT 'solo',
    alta INTEGER NOT NULL, resuelto_por INTEGER, resuelto_en INTEGER)`);
}

const foros = () => db.prepare('SELECT id FROM channels WHERE is_forum = 1').all().map((r) => Number(r.id));
// Un tema del foro (no una respuesta), o nada
function tema(id) {
  const fs = foros();
  if (!fs.length || !Number.isInteger(id) || id <= 0) return null;
  return db.prepare(`SELECT id, user_id, title, content, created_at FROM messages WHERE id = ? AND thread_id IS NULL AND channel_id IN (${fs.join(',')})`).get(id) || null;
}
const tituloDe = (m) => {
  const t = String((m && m.title) || '').trim();
  if (t) return t.slice(0, 200);
  const l = String((m && m.content) || '').split('\n').map((x) => x.trim()).find((x) => x && !/^\/uploads\//.test(x)) || 'Tema del foro';
  return l.replace(/^#+\s*/, '').slice(0, 120);
};
const anotar = (m, origen) => db.prepare(`INSERT OR IGNORE INTO puente_foro_articulos (message_id, user_id, titulo, letras, estado, origen, alta)
  VALUES (?, ?, ?, ?, 'pendiente', ?, ?)`).run(m.id, m.user_id || null, tituloDe(m), letras(m.content), origen, Date.now()).changes;

// Los temas largos del foro nuevo (desde el mensaje desdeId, de los ultimos 14 dias) que todavia no estan en la lista
function candidatos(ahora, desdeId) {
  const fs = foros();
  if (!fs.length) return 0;
  let n = 0;
  for (const m of db.prepare(`SELECT id, user_id, title, content FROM messages WHERE id > ? AND thread_id IS NULL AND channel_id IN (${fs.join(',')})
      AND created_at >= ? AND user_id IS NOT NULL AND id NOT IN (SELECT message_id FROM puente_foro_articulos)`).all(Number(desdeId) || 0, textoUTC(ahora - REG.dias * DIA))) {
    if (letras(m.content) >= REG.largo && anotar(m, 'solo')) { n++; log(`articulos: el tema #${m.id} entro a la lista para aprobar`); }
  }
  return n;
}

// ── Admin → Economía → Artículos del foro ──
const persona = (u) => {
  const r = u ? db.prepare('SELECT username, COALESCE(display_name, username) n, IFNULL(is_guest, 0) g FROM users WHERE id = ?').get(Number(u)) : null;
  return r ? { id: Number(u), nombre: r.n, usuario: r.username, cuenta: !r.g } : null;
};
function lista(ahora = Date.now()) {
  const filas = db.prepare(`SELECT * FROM puente_foro_articulos WHERE estado = 'pendiente' OR COALESCE(resuelto_en, 0) >= ?
    ORDER BY CASE estado WHEN 'pendiente' THEN 0 ELSE 1 END, COALESCE(resuelto_en, alta) DESC LIMIT 200`).all(ahora - 60 * DIA);
  const respuestas = db.prepare('SELECT COUNT(*) n FROM messages WHERE thread_id = ?');
  // (los minutos de lectura como los muestra el foro: 200 palabras por minuto, sin las lineas de las fotos)
  const minutos = (c) => Math.max(1, Math.round(String(c || '').split('\n').filter((l) => !/^\s*(?:spoiler-img:)?\/uploads\//.test(l)).join(' ')
    .split(/\s+/).filter((w) => /\w/.test(w)).length / 200));
  const articulos = filas.map((r) => {
    const m = tema(Number(r.message_id));
    const autor = persona(m ? m.user_id : r.user_id);
    const n = m ? letras(m.content) : r.letras;
    return {
      id: Number(r.message_id), titulo: m ? tituloDe(m) : r.titulo, url: `${foroUrl()}/tema/${r.message_id}`, existe: !!m,
      autor, letras: n, minutos: m ? minutos(m.content) : null, respuestas: m ? respuestas.get(m.id).n : 0,
      creado: m && m.created_at ? Date.parse(String(m.created_at).replace(' ', 'T') + 'Z') || null : null,
      estado: r.estado, monto: r.monto, origen: r.origen, alta: r.alta,
      resueltoPor: r.resuelto_por ? (persona(r.resuelto_por) || {}).nombre || null : null, resueltoEn: r.resuelto_en,
    };
  });
  const ini = Date.parse(new Date(ahora - 3 * 3600e3).toISOString().slice(0, 7) + '-01T03:00:00Z');
  const mes = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(delta), 0) monedas FROM puente_monedas_mov WHERE tipo = 'foro-articulo' AND delta > 0 AND t >= ?").get(ini);
  return { montos: REG.montos, largo: REG.largo, pendientes: articulos.filter((a) => a.estado === 'pendiente').length, mes, articulos };
}

// Lo que hace un administrador: agregar un tema, aprobarlo (con cuanto), decir que no o reconsiderarlo
function accion(adminId, b) {
  if (b.accion === 'agregar') {
    const s = String(b.tema || '').trim();
    const x = /\/tema\/(\d+)/.exec(s) || /^#?(\d+)$/.exec(s);
    const m = x ? tema(Number(x[1])) : null;
    if (!m) return { status: 404, error: 'Ese link no es de un tema del foro.' };
    const nuevo = anotar(m, 'admin');
    return { id: m.id, ya: !nuevo };
  }
  const id = Number(b.id);
  const r = Number.isInteger(id) ? db.prepare('SELECT * FROM puente_foro_articulos WHERE message_id = ?').get(id) : null;
  if (!r) return { status: 404, error: 'Ese tema no está en la lista.' };
  if (r.estado === 'aprobado') return { status: 409, error: 'Ya se pagó: lo pagado no se quita.' };
  if (b.accion === 'no') {
    if (r.estado !== 'pendiente') return { status: 409, error: 'Ya estaba resuelto.' };
    db.prepare("UPDATE puente_foro_articulos SET estado = 'no', resuelto_por = ?, resuelto_en = ? WHERE message_id = ?").run(adminId, Date.now(), id);
    return { id };
  }
  if (b.accion === 'reconsiderar') {
    if (r.estado !== 'no') return { status: 409, error: 'No estaba rechazado.' };
    db.prepare("UPDATE puente_foro_articulos SET estado = 'pendiente', resuelto_por = NULL, resuelto_en = NULL WHERE message_id = ?").run(id);
    return { id };
  }
  if (b.accion !== 'aprobar') return { status: 400, error: 'accion' };
  const monto = Number(b.monto);
  if (!REG.montos.includes(monto)) return { status: 400, error: 'Ese monto no está entre los posibles.' };
  if (r.estado !== 'pendiente') return { status: 409, error: 'Primero volvelo a la lista.' };
  const m = tema(id);
  if (!m) return { status: 410, error: 'El tema ya no está en el foro.' };
  const autor = persona(m.user_id);
  if (!autor || !autor.cuenta) return { status: 409, error: 'Quien lo escribió todavía no tiene cuenta en CV Chat: no se le puede pagar.' };
  const titulo = tituloDe(m);
  const pago = M.dar(autor.id, monto, { tipo: 'foro-articulo', origen: 'foro', clave: 'foro-articulo:h' + id, detalle: 'Artículo premiado en el foro: ' + titulo });
  if (!pago || !pago.ok) return { status: 500, error: 'No se pudo pagar' + (pago && pago.error ? ' (' + pago.error + ')' : '') + '.' };
  db.prepare("UPDATE puente_foro_articulos SET estado = 'aprobado', monto = ?, user_id = ?, titulo = ?, resuelto_por = ?, resuelto_en = ? WHERE message_id = ?")
    .run(monto, autor.id, titulo, adminId, Date.now(), id);
  if (!pago.repetido) avisar(autor.id, id, titulo, monto);
  log(`articulos: el tema #${id} de #${autor.id} se aprobo con ${monto} monedas (admin #${adminId})`);
  return { id, pagado: monto };
}
function avisar(uid, id, titulo, monto) {
  const t = `Tu artículo ganó ${monto.toLocaleString('es-AR')} CV Coins`;
  const texto = `«${titulo}» quedó como artículo útil del foro.`;
  const url = `${foroUrl()}/tema/${id}`;
  const enApp = `${publicUrl()}/app?foro=${encodeURIComponent('/tema/' + id)}`;
  try { require('./campana.js').registrar(uid, { origen: 'foro', titulo: t, texto, url, clave: `articulo-${id}` }); } catch (err) { warn('articulos: campana:', err.message); }
  try { require('./avisos.js').avisarUsuario(uid, { title: t, body: texto, url: enApp, tag: `foro-articulo-${id}` }); } catch (err) { warn('articulos: aviso:', err.message); }
}

async function handle(req, res, p, u, h) {
  if (p !== '/puente/api/admin/foro-articulos') return false;
  const user = h.sessionUser(req);
  if (!user) return h.json(res, 401, { error: 'sin sesion' });
  const yo = db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id);
  if (!yo || !yo.is_admin) return h.json(res, 403, { error: 'solo administradores' });
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return h.json(res, 200, lista());
  if (req.method !== 'POST') return h.json(res, 405, { error: 'metodo' });
  const r = accion(user.id, (await h.readJson(req)) || {});
  if (r.error) return h.json(res, r.status || 400, { error: r.error });
  return h.json(res, 200, { ok: true, ...r, ...lista() });
}

module.exports = { setup, candidatos, letras, lista, accion, handle, REG };
