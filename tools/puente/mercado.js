// Marketplace (parte del puente): publicar cosas para vender, nuevas o usadas,
// y servicios, como el Marketplace de Facebook. Solo dentro de la app (no va a
// Discord). La app no cobra ni participa: compra, pago y entrega quedan entre
// las personas; aca solo estan las publicaciones, la conversacion (por mensaje
// directo, en la app) y la reputacion.
//
//  - Publicar: tipo (producto o servicio), titulo, descripcion, hasta 6 fotos,
//    precio en pesos, dolares o USDT (o "a convenir"), nuevo/usado y zona.
//    Solo cuentas con el email confirmado (y los admins). Duran 90 dias y se
//    renuevan con un toque.
//  - Reputacion atada a una venta de verdad: quien vende marca "Vendido a
//    @alguien", esa persona confirma que compro, y recien ahi los dos pueden
//    dejarse una opinion (👍 o 👎 y un comentario), una sola vez cada uno. Se
//    muestra todo: porcentaje, cantidades y comentarios.
//  - Guardados, denuncias (llegan al canal de admins, solo en la app) y, para
//    los admins, ocultar una publicacion.
//
// Las fotos se guardan achicadas (hasta 1280 px, WebP) en /data/uploads/puente-mercado.
//
// La compra/venta del foro viejo ("tejemanejes") quedo de archivo: el Marketplace es el unico lugar. Los avisos que se
// trajeron de ahi (origen 'foro') salen como los vencidos, y su direccion vieja lleva a la publicacion (foroWeb.js).
// A los 90 dias sin renovar (DURA), una publicacion vence: sigue a la vista pero aparte, abajo (ver=vencidas), y
// quien la publico la republica con un toque. Tres dias antes se le avisa (recordar). Cada publicacion nueva se avisa en #que-paso (MERCADO_CANAL, o el canal del foro).
// La pagina del Marketplace en la web (marketplace.circulovicioso.club) usa /web/lista y /web/item: la ve cualquiera, sin
// cuenta tambien (con la del sitio, cuenta.js, ademas "Mis publicaciones"); publicar o escribirle, en la app.
// Para Google, la pagina ya escrita (paginaWeb) y las publicaciones en el mapa del sitio (paraMapa).
// En ingles, la misma pagina en /en, con las publicaciones traducidas solas (traducciones.js; 1/1/2027). Lo que se publica y se
// edita es siempre el original.
//
//  GET  /puente/api/mercado/lista?q&tipo&estado&moneda&min&max&zona&orden&ver=mias|guardados|vencidas&desde
//  GET  /puente/api/mercado/item?id
//  POST /puente/api/mercado/foto        { imagen: data:image/...;base64 }  -> { foto }
//  POST /puente/api/mercado/publicar    { id?, tipo, estado, titulo, descripcion, precio, moneda, zona, fotos[] }
//  POST /puente/api/mercado/renovar     { id }   (si ya habia vencido, vuelve como nueva: arriba y con aviso)
//  POST /puente/api/mercado/destacar    { id }   sale primero (en el orden de siempre) 7 dias, por 30 monedas; se suma al
//                                                final (desde el 1/12/2026, plan de diciembre aprobado por el dueño)
//  POST /puente/api/mercado/borrar      { id }
//  POST /puente/api/mercado/vendido     { id, comprador (id de cuenta) | fuera: true }
//  POST /puente/api/mercado/reactivar   { id }
//  POST /puente/api/mercado/confirmar   { venta, si }
//  POST /puente/api/mercado/opinar      { venta, positiva, comentario }
//  POST /puente/api/mercado/guardar     { id, si }
//  POST /puente/api/mercado/denunciar   { id, motivo }
//  POST /puente/api/mercado/ocultar     { id, si }            (admins)
//  GET  /puente/api/mercado/reputacion?u
//  GET  /puente/api/mercado/pendientes
//  GET  /puente/api/mercado/personas?q  (para elegir a quien se le vendio)
//  GET  /puente/api/mercado/portada.jpg (sin sesion: la imagen de la vista previa del Marketplace)
//  GET  /puente/api/mercado/admin       (administradores: ventas, opiniones, publicaciones, denuncias)

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DIR = '/data/uploads/puente-mercado';
const URL_DIR = '/uploads/puente-mercado/';
const DAY = 864e5;
const DURA = 90 * DAY; // (hasta el 4/12/2026 eran 30)
const MAX_FOTOS = 6;
const MAX_BYTES = 12 * 1024 * 1024;
const MAX_ACTIVAS = 20, MAX_POR_DIA = 15;
const MONEDAS = new Set(['ARS', 'USD', 'USDT']);
const PAGE = 30;
const DESTACAR = { precio: 30, dias: 7 };
const ADMIN_CHANNEL = () => process.env.AVISO_CANAL || 'admilinks';
const NEWS_CHANNEL = () => String(process.env.MERCADO_CANAL || process.env.FORO_CANAL || 'que-paso').trim().toLowerCase();
const appLink = id => (process.env.PUBLIC_URL || '').replace(/\/+$/, '') + '/app?mercado=' + id;
// El enlace de la pagina de la web: Haven solo arma tarjetas de enlaces a otro sitio, y en la app se abre
// adentro igual (web/aviso.js). Sin la cuenta unica (cuenta.js), el de la app
const DOMINIO = () => { try { const c = require('./cuenta.js'); return c.on() ? c.dominio() : ''; } catch { return ''; } };
// La pagina del Marketplace tiene su propio dominio (marketplace.<dominio>); la de antes (<dominio>/marketplace)
// la manda ahi el Caddy principal, y sus enlaces se siguen reconociendo
const MK = () => 'https://marketplace.' + (DOMINIO() || 'circulovicioso.club');
function esPaginaMk(t) {
  if (!DOMINIO()) return false;
  if (t.hostname === 'marketplace.' + DOMINIO()) return /^\/?$/.test(t.pathname);
  return (t.hostname === DOMINIO() || t.hostname === 'www.' + DOMINIO()) && /^\/marketplace\/?$/.test(t.pathname);
}
const webLink = id => (DOMINIO() ? `${MK()}/?id=${id}` : appLink(id));
// Un enlace a una publicacion (de la app o de la web) -> su numero, o null
function idDeEnlace(enlace, chatHost) {
  try {
    const t = new URL(enlace);
    if (t.host === chatHost && /^\/app(?:\.html)?$/.test(t.pathname)) return /^\d+$/.test(t.searchParams.get('mercado') || '') ? t.searchParams.get('mercado') : null;
    if (esPaginaMk(t)) return /^\d+$/.test(t.searchParams.get('id') || '') ? t.searchParams.get('id') : null;
  } catch { /* no es una direccion */ }
  return null;
}

let db, io, log, warn, sharp = null;

function setup(ctx) {
  ({ db, io, log, warn } = ctx);
  db.exec(`
    CREATE TABLE IF NOT EXISTS puente_mercado (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      tipo TEXT NOT NULL,
      condicion TEXT,
      titulo TEXT NOT NULL,
      descripcion TEXT NOT NULL DEFAULT '',
      precio REAL,
      moneda TEXT,
      zona TEXT,
      fotos TEXT NOT NULL DEFAULT '[]',
      creado INTEGER NOT NULL,
      renovado INTEGER NOT NULL,
      estado TEXT NOT NULL DEFAULT 'activa',
      oculta INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_puente_mercado_lista ON puente_mercado(estado, oculta, renovado);
    CREATE INDEX IF NOT EXISTS idx_puente_mercado_user ON puente_mercado(user_id);
    CREATE TABLE IF NOT EXISTS puente_mercado_fotos (
      nombre TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      creado INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS puente_mercado_ventas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      vendedor_id INTEGER NOT NULL,
      comprador_id INTEGER NOT NULL,
      creado INTEGER NOT NULL,
      estado TEXT NOT NULL DEFAULT 'pendiente'
    );
    CREATE INDEX IF NOT EXISTS idx_puente_mercado_ventas_c ON puente_mercado_ventas(comprador_id, estado);
    CREATE TABLE IF NOT EXISTS puente_mercado_opiniones (
      venta_id INTEGER NOT NULL,
      de_id INTEGER NOT NULL,
      para_id INTEGER NOT NULL,
      rol TEXT NOT NULL,
      positiva INTEGER NOT NULL,
      comentario TEXT,
      creado INTEGER NOT NULL,
      PRIMARY KEY (venta_id, de_id)
    );
    CREATE INDEX IF NOT EXISTS idx_puente_mercado_op_para ON puente_mercado_opiniones(para_id);
    CREATE TABLE IF NOT EXISTS puente_mercado_guardados (
      user_id INTEGER NOT NULL,
      item_id INTEGER NOT NULL,
      PRIMARY KEY (user_id, item_id)
    );
    CREATE TABLE IF NOT EXISTS puente_mercado_denuncias (
      item_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      motivo TEXT,
      creado INTEGER NOT NULL,
      PRIMARY KEY (item_id, user_id)
    );
  `);
  // (los que vinieron del foro viejo: origen 'foro', foro_nodo, foro_url y foro_autor)
  const cols = new Set(db.prepare('PRAGMA table_info(puente_mercado)').all().map(c => c.name));
  for (const [c, t] of [['origen', "TEXT NOT NULL DEFAULT 'cv'"], ['foro_nodo', 'INTEGER'], ['foro_url', 'TEXT'], ['foro_autor', 'TEXT'], ['vendida_en', 'INTEGER'], ['avisado_vence', 'INTEGER'], ['avisado_seguimiento', 'INTEGER']]) {
    if (!cols.has(c)) db.exec(`ALTER TABLE puente_mercado ADD COLUMN ${c} ${t}`);
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_puente_mercado_foro ON puente_mercado(foro_nodo) WHERE foro_nodo IS NOT NULL');
  // (destacada: hasta cuando sale primero)
  if (!cols.has('destacada_hasta')) db.exec('ALTER TABLE puente_mercado ADD COLUMN destacada_hasta INTEGER');
  try { sharp = require('./vendor/node_modules/sharp'); } catch { warn('mercado: sin sharp, no se pueden subir fotos'); }
  // Fotos subidas que nunca se publicaron: afuera al dia
  setInterval(cleanup, 6 * 3600e3).unref();
  setTimeout(cleanup, 60e3).unref();
  setInterval(recordar, 3600e3).unref();
  setTimeout(recordar, 120e3).unref();
}

// ── Ayudas ──
const now = () => Date.now();
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
const isAdmin = id => !!(db.prepare('SELECT is_admin FROM users WHERE id = ?').get(id) || {}).is_admin;
function canPublish(id) {
  if (isAdmin(id)) return true;
  try { return !!db.prepare('SELECT 1 FROM puente_emails WHERE haven_user_id = ? AND confirmado = 1').get(id); } catch { return false; }
}
const person = id => {
  const u = db.prepare("SELECT id, username, COALESCE(display_name, username) nombre, avatar FROM users WHERE id = ?").get(id);
  return u ? { id: u.id, usuario: u.username, nombre: u.nombre, avatar: u.avatar || null } : null;
};
const fotosOf = r => { try { return JSON.parse(r.fotos || '[]').filter(f => typeof f === 'string'); } catch { return []; } };
const vence = r => r.renovado + DURA;
const delForoSinCuenta = r => r.origen === 'foro' && r.foro_autor && (db.prepare('SELECT username FROM users WHERE id = ?').get(r.user_id) || {}).username === 'discord-historial';
// El aviso del foro: { url, autor, sinCuenta } (sinCuenta: quien lo publico no tiene cuenta en CV Chat)
const foroDe = r => (r.foro_url ? { url: r.foro_url, autor: r.foro_autor || null, sinCuenta: delForoSinCuenta(r) } : null);

function reputation(userId) {
  const rows = db.prepare('SELECT rol, positiva FROM puente_mercado_opiniones WHERE para_id = ?').all(userId);
  const pos = rows.filter(r => r.positiva).length, neg = rows.length - pos;
  const ventas = db.prepare("SELECT COUNT(*) n FROM puente_mercado_ventas WHERE vendedor_id = ? AND estado = 'confirmada'").get(userId).n;
  const compras = db.prepare("SELECT COUNT(*) n FROM puente_mercado_ventas WHERE comprador_id = ? AND estado = 'confirmada'").get(userId).n;
  return { positivas: pos, negativas: neg, porcentaje: rows.length ? Math.round(100 * pos / rows.length) : null, ventas, compras };
}

function card(r, me) {
  const f = fotosOf(r);
  const s = person(r.user_id);
  return {
    id: r.id, tipo: r.tipo, condicion: r.condicion, titulo: r.titulo, precio: r.precio, moneda: r.moneda, zona: r.zona,
    foto: f[0] ? URL_DIR + f[0] : null, creado: r.creado, renovado: r.renovado, vence: vence(r),
    estado: r.estado, oculta: !!r.oculta, vencida: r.estado === 'activa' && vence(r) < now(), mia: r.user_id === me,
    destacada: (r.destacada_hasta || 0) > now(), destacadaHasta: (r.destacada_hasta || 0) > now() ? r.destacada_hasta : 0,
    vendedor: delForoSinCuenta(r) ? { id: null, nombre: r.foro_autor, avatar: null } : s ? { id: s.id, nombre: s.nombre, avatar: s.avatar } : null,
    foro: r.origen === 'foro' ? foroDe(r) : null, // los temas que habia hecho en el foro quedaron de archivo
  };
}

function full(r, me) {
  const c = card(r, me);
  c.descripcion = r.descripcion;
  c.fotos = fotosOf(r).map(f => URL_DIR + f);
  if (!delForoSinCuenta(r)) {
    c.vendedor = person(r.user_id);
    if (c.vendedor) c.vendedor.reputacion = reputation(r.user_id);
  }
  c.guardada = !!db.prepare('SELECT 1 FROM puente_mercado_guardados WHERE user_id = ? AND item_id = ?').get(me, r.id);
  c.denunciada = !!db.prepare('SELECT 1 FROM puente_mercado_denuncias WHERE user_id = ? AND item_id = ?').get(me, r.id);
  if (c.mia || isAdmin(me)) c.denuncias = db.prepare('SELECT COUNT(*) n FROM puente_mercado_denuncias WHERE item_id = ?').get(r.id).n;
  const v = db.prepare("SELECT id, comprador_id, estado FROM puente_mercado_ventas WHERE item_id = ? AND estado != 'rechazada' ORDER BY id DESC LIMIT 1").get(r.id);
  if (v && (c.mia || v.comprador_id === me)) c.venta = { id: v.id, estado: v.estado, comprador: person(v.comprador_id) };
  return c;
}

// Se marca borrada (las ventas y opiniones siguen valiendo); las fotos se van
function borrarAviso(r) {
  db.prepare("UPDATE puente_mercado SET estado = 'borrada', fotos = '[]' WHERE id = ?").run(r.id);
  removeFiles(fotosOf(r));
  db.prepare('DELETE FROM puente_mercado_guardados WHERE item_id = ?').run(r.id);
}
function removeFiles(names) {
  for (const n of names) {
    if (!/^[\w-]+\.webp$/.test(n)) continue;
    fs.promises.unlink(path.join(DIR, n)).catch(() => {});
    db.prepare('DELETE FROM puente_mercado_fotos WHERE nombre = ?').run(n);
  }
}

// Tres dias antes de que venza una publicacion, se le avisa a quien la publico (notificacion, campanita
// y mail si lo tiene confirmado), una sola vez por cada vencimiento (avisado_vence: cuando vence, la fecha que se aviso;
// antes guardaba cuando se renovo, y con los 90 dias esas vuelven a tener su aviso antes de la fecha nueva)
const AVISO_ANTES = 3 * DAY;
function recordar() {
  try {
    const t = now();
    const rows = db.prepare(`SELECT m.* FROM puente_mercado m JOIN users u ON u.id = m.user_id
      WHERE m.estado = 'activa' AND m.oculta = 0 AND m.renovado + ? BETWEEN ? AND ? AND (m.avisado_vence IS NULL OR m.avisado_vence != m.renovado + ?)
        AND u.username != 'discord-historial'`).all(DURA, t, t + AVISO_ANTES, DURA);
    for (const r of rows) {
      db.prepare('UPDATE puente_mercado SET avisado_vence = ? WHERE id = ?').run(vence(r), r.id);
      const dias = Math.max(1, Math.round((vence(r) - t) / DAY));
      const cuando = dias === 1 ? 'mañana' : `en ${dias} días`;
      const fecha = new Date(vence(r)).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' });
      const url = appLink(r.id);
      const titulo = `Tu publicación "${r.titulo}" vence ${cuando}`;
      const texto = `Renovala con un toque y sigue en el Marketplace ${Math.round(DURA / DAY)} días más.`;
      try { require('./avisos.js').avisarUsuario(r.user_id, { title: titulo, body: texto, url, tag: 'puente-mercado-vence-' + r.id }); } catch (err) { warn('mercado: aviso de vencimiento:', err.message); }
      try { require('./campana.js').registrar(r.user_id, { origen: 'chat', titulo, texto, url, clave: `mercado-vence-${r.id}-${r.renovado}` }); } catch (err) { warn('mercado: campanita:', err.message); }
      try {
        const email = require('./email.js'), em = email.status(r.user_id);
        if (em.email && em.confirmado) {
          email.sendMail(em.email, titulo, 'Tu publicación está por vencer',
            [`"${r.titulo}" vence ${cuando}, el ${fecha}. Después sigue a la vista pero como vencida, más abajo y apagada.`,
              `Si todavía lo tenés, renovala con un toque desde el Marketplace y sigue ${Math.round(DURA / DAY)} días más, sin volver a escribir nada. Si ya lo vendiste, marcalo como vendido.`],
            ['Renovar mi publicación', url], 'Te llega este aviso porque publicaste algo en el Marketplace de CV Chat.')
            .catch(err => warn('mercado: mail de vencimiento:', err.message));
        }
      } catch (err) { warn('mercado: mail de vencimiento:', err.message); }
      log(`mercado: aviso de vencimiento de "${r.titulo}" (#${r.id})`);
    }
    // Recordatorio a los 7 dias de publicada: si ya la vendio, que la marque para sumar reputacion
const segRows = db.prepare(`SELECT m.* FROM puente_mercado m JOIN users u ON u.id = m.user_id
  WHERE m.estado = 'activa' AND m.oculta = 0 AND m.origen != 'foro' AND m.avisado_seguimiento IS NULL
  AND m.creado <= ? AND m.creado >= ? AND m.renovado >= ? AND u.username != 'discord-historial'`).all(t - 7 * DAY, t - 30 * DAY, t - DURA);
for (const r of segRows) {
  db.prepare('UPDATE puente_mercado SET avisado_seguimiento = ? WHERE id = ?').run(t, r.id);
const url = appLink(r.id);
const titulo = `¿Ya vendiste "${r.titulo}"?`;
const texto = 'Si se lo vendiste a alguien del club, marcalo como vendido para confirmar la venta y sumar reputación.';
try { require('./avisos.js').avisarUsuario(r.user_id, { title: titulo, body: texto, url, tag: 'puente-mercado-seg-' + r.id }); } catch (err) { warn('mercado: seguimiento:', err.message); }
try { require('./campana.js').registrar(r.user_id, { origen: 'chat', titulo, texto, url, clave: `mercado-seg-${r.id}` }); } catch (err) { warn('mercado: campanita seg:', err.message); }
log(`mercado: recordatorio 7d de "${r.titulo}" (#${r.id})`);
}
  } catch (err) { warn('mercado: avisos de vencimiento:', err.message); }
}

function cleanup() {
  try {
    const used = new Set();
    for (const r of db.prepare("SELECT fotos FROM puente_mercado WHERE estado != 'borrada'").all()) for (const f of fotosOf(r)) used.add(f);
    const old = db.prepare('SELECT nombre FROM puente_mercado_fotos WHERE creado < ?').all(now() - DAY).map(r => r.nombre).filter(n => !used.has(n));
    if (old.length) { removeFiles(old); log(`mercado: ${old.length} fotos sin publicar borradas`); }
  } catch (err) { warn('mercado: limpieza:', err.message); }
}

// Aviso a una persona (si tiene la app abierta), para que se actualice el numerito
function ping(userId) {
  try { for (const [, s] of io.sockets.sockets) if (s.user && s.user.id === userId) s.emit('puente-mercado', { pendientes: pending(userId).total }); } catch { /* sin conexiones */ }
}

// Lo que la persona tiene que hacer: confirmar compras y opinar
function pending(me) {
  const confirmar = db.prepare(`SELECT v.id venta, v.item_id, m.titulo, v.vendedor_id FROM puente_mercado_ventas v JOIN puente_mercado m ON m.id = v.item_id
    WHERE v.comprador_id = ? AND v.estado = 'pendiente' ORDER BY v.id DESC`).all(me)
    .map(r => ({ venta: r.venta, item: r.item_id, titulo: r.titulo, otro: person(r.vendedor_id) }));
  const opinar = db.prepare(`SELECT v.id venta, v.item_id, m.titulo, v.vendedor_id, v.comprador_id FROM puente_mercado_ventas v JOIN puente_mercado m ON m.id = v.item_id
    WHERE v.estado = 'confirmada' AND (v.vendedor_id = ? OR v.comprador_id = ?)
      AND NOT EXISTS (SELECT 1 FROM puente_mercado_opiniones o WHERE o.venta_id = v.id AND o.de_id = ?) ORDER BY v.id DESC`).all(me, me, me)
    .map(r => ({ venta: r.venta, item: r.item_id, titulo: r.titulo, rol: r.vendedor_id === me ? 'vendedor' : 'comprador', otro: person(r.vendedor_id === me ? r.comprador_id : r.vendedor_id) }));
  return { confirmar, opinar, total: confirmar.length + opinar.length };
}

function adminNotice(text) { notice(ADMIN_CHANNEL(), text); }
function notice(channel, text) {
  try {
    const ch = db.prepare('SELECT id, code FROM channels WHERE LOWER(name) = ? AND is_dm = 0 ORDER BY id LIMIT 1').get(String(channel).toLowerCase());
    if (!ch) return;
    const r = db.prepare('INSERT INTO messages (channel_id, user_id, content, is_webhook, webhook_username) VALUES (?, NULL, ?, 1, ?)').run(ch.id, text, 'Marketplace');
    io.to(`channel:${ch.code}`).emit('new-message', { channelCode: ch.code, message: {
      id: r.lastInsertRowid, content: text, created_at: new Date().toISOString(), username: 'Marketplace', user_id: null,
      is_webhook: 1, webhook_username: 'Marketplace', reactions: [], reply_to: null, replyContext: null, edited_at: null, thread: null } });
  } catch (err) { warn(`mercado: aviso en #${channel}:`, err.message); }
}

function validate(body, me, existing) {
  const tipo = body.tipo === 'servicio' ? 'servicio' : 'producto';
  const titulo = clean(body.titulo, 80);
  if (titulo.length < 3) return { error: 'Poné un título (al menos 3 letras).' };
  const descripcion = clean(body.descripcion, 2000);
  let precio = null, moneda = null;
  if (body.precio !== null && body.precio !== undefined && body.precio !== '') {
    precio = Number(String(body.precio).replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(precio) || precio < 0 || precio > 1e12) return { error: 'El precio no es válido.' };
    precio = Math.round(precio * 100) / 100;
    moneda = MONEDAS.has(body.moneda) ? body.moneda : 'ARS';
  }
  const condicion = tipo === 'producto' ? (body.condicion === 'nuevo' ? 'nuevo' : body.condicion === 'usado' ? 'usado' : null) : null;
  const zona = clean(body.zona, 60) || null;
  const fotos = (Array.isArray(body.fotos) ? body.fotos : []).map(String).filter(f => /^[\w-]+\.webp$/.test(f)).slice(0, MAX_FOTOS);
  const mine = new Set(existing ? fotosOf(existing) : []);
  const own = db.prepare('SELECT 1 FROM puente_mercado_fotos WHERE nombre = ? AND user_id = ?');
  for (const f of fotos) if (!mine.has(f) && !own.get(f, me)) return { error: 'Una de las fotos no es válida. Volvé a subirla.' };
  if (tipo === 'producto' && !fotos.length) return { error: 'Agregá al menos una foto.' };
  return { fields: { tipo, titulo, descripcion, precio, moneda, condicion, zona, fotos } };
}

// Cada publicacion nueva, en #que-paso: quien y que, con el enlace (se ve con su tarjeta, vistaPrevia)
function newsNotice(r, user) {
  const quien = String(user.display_name || user.username).replace(/[*_~`|]/g, '');
  notice(NEWS_CHANNEL(), `🛒 **${quien}** publicó algo nuevo en el Marketplace: [${r.titulo.replace(/[\[\]]/g, '')}](${webLink(r.id)})`);
}

// La tarjeta de un enlace a una publicacion (vincular.js, la vista previa de los enlaces)
const PRECIO = { ARS: '$', USD: 'US$', USDT: 'USDT ' };
const precioTexto = r => (r.precio == null ? 'A convenir' : PRECIO[r.moneda || 'ARS'] + Number(r.precio).toLocaleString('es-AR'));
const vencio = r => r.estado === 'activa' && vence(r) < now();

// ── En ingles ──
const tra = require('./traducciones.js');
const FONDO_EN = 'This is a classified ad (something for sale, or a service) from the Marketplace of Círculo Vicioso, an internet club from Argentina. It is written in informal Argentine Spanish. Keep brand names, model names and sizes as they are. Said of a thing, "anda" means it works ("anda joya": it works great), and "te arreglo" is an offer to repair. ' + tra.CLUB;
// Las que se ven hoy, de la mas nueva a la mas vieja, y al final las vencidas (se ven abajo, aparte) y las vendidas (se ven desde su enlace)
const fuentes = [tra.fuente('k', db => db.prepare("SELECT id, titulo AS title, descripcion AS content FROM puente_mercado WHERE estado IN ('activa', 'vendida') AND oculta = 0 ORDER BY (estado = 'activa' AND renovado >= ?) DESC, renovado DESC").all(now() - DURA).map(r => ({ ...r, content: r.content || '', fondo: FONDO_EN })))];
// Esas publicaciones (filas o tarjetas) con el titulo y la descripcion en ingles; tr: 'si', 'igual' (las escribieron en ingles) o
// 'falta' (el original)
function enIngles(rs) {
  const textos = new Map(tra.enIngles(db, 'k', rs.map(r => ({ id: r.id, title: r.titulo, content: r.descripcion === undefined ? (db.prepare('SELECT descripcion FROM puente_mercado WHERE id = ?').get(r.id) || {}).descripcion || '' : r.descripcion || '' }))).map(x => [x.id, x]));
  return rs.map(r => { const x = textos.get(r.id); return { ...r, titulo: x.title, ...(r.descripcion === undefined ? {} : { descripcion: x.content }), tr: x.tr }; });
}
const listaEn = id => { const r = db.prepare('SELECT * FROM puente_mercado WHERE id = ?').get(Number(id) || 0); return !!r && enIngles([r])[0].tr !== 'falta'; };
const DICHO_EN = { Vendido: 'Sold', 'A convenir': 'Price on request', vencida: 'expired', servicio: 'service', nuevo: 'new', usado: 'used' };
const alEn = s => DICHO_EN[s] || s;
const precioEn = r => (r.estado === 'vendida' ? 'Sold' : r.precio == null ? alEn('A convenir') : ({ ARS: 'AR$', USD: 'US$', USDT: 'USDT ' })[r.moneda || 'ARS'] + Number(r.precio).toLocaleString('en-US'));

// Lo que se dice de una publicacion en su enlace: el precio (o que ya se vendio) y, aparte, si vencio, la zona y el estado
const precioVista = r => (r.estado === 'vendida' ? 'Vendido' : precioTexto(r));
const lineaVista = r => [vencio(r) ? 'vencida' : '', r.zona, r.tipo === 'servicio' ? 'servicio' : r.condicion].filter(Boolean).join(' · ');
function vistaPrevia(id) {
  const r = db.prepare("SELECT * FROM puente_mercado WHERE id = ? AND estado != 'borrada' AND oculta = 0").get(Number(id) || 0);
  if (!r) return null;
  const f = fotosOf(r)[0];
  const linea = [precioVista(r), lineaVista(r)].filter(Boolean).join(' · ');
  return { siteName: 'Marketplace · CV Chat', accentColor: '#ee2d6f', title: r.titulo,
    description: linea + (r.descripcion ? '\n\n' + (r.descripcion.length > 200 ? r.descripcion.slice(0, 199).trimEnd() + '…' : r.descripcion) : ''),
    image: f ? (process.env.PUBLIC_URL || '').replace(/\/+$/, '') + URL_DIR + f : undefined };
}

// La pagina del Marketplace en la web (marketplace.<dominio>) ya escrita, para Google y los que no ejecutan el
// script: su Caddy la manda aca (vistas.js) y se devuelve marketplace.html con el titulo, la
// descripcion, la imagen y la direccion de esa publicacion (o del Marketplace), los datos de producto
// (schema.org) y las tarjetas o la publicacion ya puestas (web/marketplace.js las vuelve a armar igual).
// Las vencidas, vendidas, ocultas o borradas no se indexan
const escHtml = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ISO = { ARS: 'ARS', USD: 'USD' }; // USDT no es una moneda para Google: va sin precio
function paginaWeb(t, q, en = false) {
  const base = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  const sitio = MK() + (en ? '/en' : ''), L = (es, ing) => (en ? ing : es);
  const corto =(s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const meta = (k, attr, v) => { const re = new RegExp(`<meta ${attr}="${k}" content="[^"]*">`); const tag = `<meta ${attr}="${k}" content="${escHtml(v)}">`; t = re.test(t) ? t.replace(re, tag) : t.replace('</head>', tag + '\n</head>'); };
  let enLosDos = true;
  const cabeza = (titulo, desc, img, url, extra) => {
    t = t.replace(/<title>[\s\S]*?<\/title>/, `<title>${escHtml(titulo)}</title>`);
    meta('description', 'name', desc); meta('og:title', 'property', titulo); meta('og:description', 'property', desc);
    if (img) meta('og:image', 'property', img);
    // (con lo que traiga de mas el enlace, ?de= o ?v=, igual que los del chat: asi X lee la tarjeta de nuevo en vez de usar la
    // que tenia guardada)
    const mas = ['de', 'v'].filter(k => /^[\w.-]{1,40}$/.test(q.get(k) || '')).map(k => `${k}=${q.get(k)}`).join('&');
    meta('og:url', 'property', url + (mas ? (url.includes('?') ? '&' : '?') + mas : ''));
    // La direccion de esta pagina y la de la misma en el otro idioma (data-otro: el boton ES / EN, barra.js)
    const resto = url.slice(sitio.length).replace(/^\//, ''), es = MK() + '/' + resto, ing = MK() + '/en' + resto;
    const can = `<link rel="canonical" href="${escHtml(url)}">${enLosDos ? '\n' + tra.enlacesDeIdioma(es, ing) : ''}`; // (enlaces solo si estan las dos)
    t = t.replace(/<link rel="(?:canonical|alternate)" [^>]*>\n/g, '').replace('</head>', () => can + '\n</head>');
    t = t.replace(/<html lang="([a-z]+)"(?: data-otro="[^"]*")?/, (x, l) => `<html lang="${l}" data-otro="${escHtml(en ? es : ing)}"`);
    if (extra) t = t.replace('</head>', extra + '\n</head>');
  };
  const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
  const precio = en ? precioEn : precioVista;
  const id = /^\d+$/.test(q.get('id') || '') ? Number(q.get('id')) : 0;
  if (id) {
    let r = db.prepare("SELECT * FROM puente_mercado WHERE id = ? AND estado != 'borrada' AND oculta = 0").get(id);
    if (!r) { t = t.replace('</head>', '<meta name="robots" content="noindex">\n</head>'); return t; }
    const ingles = enIngles([r])[0];
    enLosDos = ingles.tr !== 'falta';
    if (en) r = ingles;
    const url = `${sitio}${en ? '' : '/'}?id=${r.id}`;
    const fotos = fotosOf(r).map(f => base + URL_DIR + f);
    // (la imagen al compartirla: su foto con el precio al lado; si no tiene foto, las ultimas publicaciones)
    const vista = articuloVista(r.id);
    const imagen = vista ? vista.imagen : vistaPortada().image;
    const vencida = vencio(r);
    const desc = corto([precio(r), r.zona, L(r.tipo === 'servicio' ? 'servicio' : r.condicion, alEn(r.tipo === 'servicio' ? 'servicio' : r.condicion))].filter(Boolean).join(' · ') + '. ' + (r.descripcion || ''), 200);
    const prod = { '@context': 'https://schema.org', '@type': r.tipo === 'servicio' ? 'Service' : 'Product', name: r.titulo, description: corto(r.descripcion || r.titulo, 600), url };
    if (fotos.length) prod.image = fotos;
    if (r.tipo !== 'servicio' && r.precio != null && ISO[r.moneda || 'ARS']) {
      prod.offers = { '@type': 'Offer', url, price: String(r.precio), priceCurrency: ISO[r.moneda || 'ARS'],
        availability: r.estado === 'vendida' ? 'https://schema.org/SoldOut' : vencida ? 'https://schema.org/Discontinued' : 'https://schema.org/InStock',
        itemCondition: r.condicion === 'nuevo' ? 'https://schema.org/NewCondition' : 'https://schema.org/UsedCondition' };
    }
    const noIndex = r.estado !== 'activa' || vencida || r.tr === 'falta' ? '<meta name="robots" content="noindex">\n' : '';
    cabeza(`${r.titulo} · ${precio(r)} - Marketplace - Círculo Vicioso Club`, desc, imagen, url, noIndex + ld(prod));
    // La publicacion, ya puesta (con el "Cargando…" escondido: el script lo usa)
    t = t.replace('<section class="caja mk-item" id="mk-item" hidden>', '<section class="caja mk-item" id="mk-item">')
      .replace(/<p class="chico" id="cargando">/, '<p class="chico" id="cargando" hidden>')
      .replace('<h1 class="titulo-2" id="mk-i-titulo"></h1>', () => `<h1 class="titulo-2" id="mk-i-titulo">${escHtml(r.titulo)}</h1>`)
      .replace('<p class="mk-item__precio" id="mk-i-precio"></p>', () => `<p class="mk-item__precio" id="mk-i-precio">${escHtml(precio(r))}</p>`)
      .replace('<p class="chico" id="mk-i-linea"></p>', `<p class="chico" id="mk-i-linea">${escHtml(r.zona || '')}</p>`)
      .replace('<div class="mk-item__texto" id="mk-i-texto"></div>', () => `<div class="mk-item__texto" id="mk-i-texto">${String(r.descripcion || '').split(/\n{2,}/).filter(p => p.trim()).map(p => `<p>${escHtml(p)}</p>`).join('')}</div>`);
    if (fotos[0]) t = t.replace('<img id="mk-i-foto" alt="">', `<img id="mk-i-foto" alt="${escHtml(r.titulo)}" src="${escHtml(fotos[0])}">`);
    return t;
  }
  // El Marketplace entero: las activas mas nuevas, con su enlace (asi Google llega a cada una)
  const l = lista(new URLSearchParams(), 0);
  if (en) l.items = enIngles(l.items);
  const url = en ? sitio : `${sitio}/`;
  const v = vistaPortada();
  // (la imagen al compartir marketplace.<dominio>: las ultimas publicaciones, con su foto y su precio, igual que el enlace del
  // chat, /app?mercado. El dueño la prefiere a una tarjeta fija, que no atrae a nadie: 22/12/2026)
  cabeza('Marketplace - Círculo Vicioso Club', en ? corto(l.items.slice(0, 5).map(c => `${c.titulo} (${precioEn(c)})`).join(' · ') || 'Buying, selling and services between members of the club.', 200) : corto(v.description, 200), v.image, url, ld({ '@context': 'https://schema.org', '@type': 'ItemList', name: L('Marketplace de Círculo Vicioso', 'Círculo Vicioso Marketplace'),
    itemListElement: l.items.map((c, i) => ({ '@type': 'ListItem', position: i + 1, url: `${sitio}${en ? '' : '/'}?id=${c.id}`, name: c.titulo })) }));
  // (la foto achicada, miniaturas.js: 320 y 640, el navegador elige; igual que en marketplace.js de la pagina)
  const fotoTarjeta = (f) => { const m = /^\/uploads\/(puente-mercado\/[\w.-]+\.(?:png|jpe?g|webp))$/i.exec(f); if (!m) return `src="${escHtml(base + f)}"`;
    const a = `${base}/puente/mini/320/${m[1]}`, b = `${base}/puente/mini/640/${m[1]}`;
    return `src="${escHtml(b)}" srcset="${escHtml(a)} 320w, ${escHtml(b)} 640w" sizes="(max-width: 480px) 92vw, 260px"`; };
  const tarjetas = l.items.map(c => `<li class="mk-card"><a href="${L('/', '/en')}?id=${c.id}"><div class="mk-card__foto">${c.foto ? `<img ${fotoTarjeta(c.foto)} alt="" loading="lazy">` : `<span>${c.tipo === 'servicio' ? L('servicio', 'service') : L('sin foto', 'no photo')}</span>`}</div>`
    + `<div class="mk-card__datos"><p class="mk-card__precio">${escHtml(en ? precioEn(c) : precioTexto(c))}</p><p class="mk-card__titulo">${escHtml(c.titulo)}</p><p class="chico">${escHtml(c.zona || '')}</p></div></a></li>`).join('');
  t = t.replace('<div class="mk" id="mk" hidden>', '<div class="mk" id="mk">')
    .replace(/<p class="chico" id="cargando">/, '<p class="chico" id="cargando" hidden>')
    .replace('<ul class="lista-limpia mk__grilla" id="mk-grilla"></ul>', () => `<ul class="lista-limpia mk__grilla" id="mk-grilla">${tarjetas}</ul>`);
  return t;
}
// La imagen del enlace de una publicacion que ve cualquiera (la dibuja vistas.js, articuloJpg): el archivo de su primera foto,
// el precio, el nombre y la linea de abajo. v cambia con cualquiera de esas cosas y con el dibujo: como va en la direccion,
// WhatsApp y X piden la imagen de nuevo. null si no tiene foto
function articuloVista(id) {
  const r = db.prepare("SELECT * FROM puente_mercado WHERE id = ? AND estado != 'borrada' AND oculta = 0").get(Number(id) || 0);
  const f = r && fotosOf(r)[0];
  if (!f) return null;
  const d = { id: r.id, foto: path.join(DIR, path.basename(f)), titulo: r.titulo, precio: precioVista(r), linea: lineaVista(r), apagada: r.estado !== 'activa' || vencio(r) };
  d.v = crypto.createHash('sha1').update(JSON.stringify([require('./vistas.js').DISENO_FOTO, path.basename(f), d.titulo, d.precio, d.linea, d.apagada])).digest('hex').slice(0, 10);
  d.imagen = `${(process.env.PUBLIC_URL || '').replace(/\/+$/, '')}/puente/vista/articulo.jpg?id=${r.id}&v=${d.v}`;
  return d;
}
// Las publicaciones para el mapa del sitio del Marketplace (vistas.js, marketplace.<dominio>/sitemap.xml): las activas
function paraMapa(en = false) {
  if (en) { const rs = enIngles(db.prepare("SELECT id, titulo, descripcion, renovado FROM puente_mercado WHERE estado = 'activa' AND oculta = 0 AND renovado >= ? ORDER BY renovado DESC LIMIT 5000").all(now() - DURA)); return rs.filter(r => r.tr !== 'falta').map(r => ({ loc: `${MK()}/en?id=${r.id}`, lastmod: new Date(r.renovado).toISOString().slice(0, 10) })); }
  const sitio = MK();
  return db.prepare("SELECT id, renovado FROM puente_mercado WHERE estado = 'activa' AND oculta = 0 AND renovado >= ? ORDER BY renovado DESC LIMIT 5000").all(now() - DURA)
    .map(r => ({ loc: `${sitio}/?id=${r.id}`, lastmod: new Date(r.renovado).toISOString().slice(0, 10) }));
}

// La portada: la vista previa de un enlace al Marketplace entero (la web sin ?id, o /app?mercado), con
// una imagen armada con las ultimas publicaciones (/puente/api/mercado/portada.jpg, tambien el og:image
// de la pagina). Las activas con foto, de la mas nueva; si faltan, las vencidas, apagadas
function esPortada(enlace, chatHost) {
  try {
    const t = new URL(enlace);
    if (t.host === chatHost && /^\/app(?:\.html)?$/.test(t.pathname)) return t.searchParams.has('mercado') && !t.searchParams.get('mercado');
    return esPaginaMk(t) && !t.searchParams.get('id');
  } catch { return false; }
}
const PORTADA = 6;
// Cambia con el dibujo, para que la direccion de la imagen sea otra y los que la guardaron la pidan de nuevo
const PORTADA_DIBUJO = 'f2';
function portadaItems() {
  const corte = now() - DURA;
  const de = (cond, n) => db.prepare(`SELECT id, titulo, precio, moneda, fotos, renovado FROM puente_mercado WHERE estado = 'activa' AND oculta = 0 AND fotos != '[]' AND ${cond} ORDER BY renovado DESC LIMIT ?`).all(corte, n);
  const activas = de('renovado >= ?', PORTADA).filter(r => fotosOf(r).length);
  const vencidas = activas.length < PORTADA ? de('renovado < ?', PORTADA - activas.length).filter(r => fotosOf(r).length).map(r => ({ ...r, vencida: true })) : [];
  return activas.concat(vencidas);
}
function vistaPortada() {
  const corte = now() - DURA;
  const n = db.prepare("SELECT COUNT(*) n FROM puente_mercado WHERE estado = 'activa' AND oculta = 0 AND renovado >= ?").get(corte).n;
  const ult = db.prepare("SELECT titulo, precio, moneda FROM puente_mercado WHERE estado = 'activa' AND oculta = 0 AND renovado >= ? ORDER BY renovado DESC LIMIT 4").all(corte);
  const v = crypto.createHash('sha1').update(PORTADA_DIBUJO + portadaItems().map(r => r.id + ':' + r.renovado + (r.vencida ? 'v' : '')).join(',')).digest('hex').slice(0, 10);
  return { siteName: 'Marketplace · CV Chat', accentColor: '#ee2d6f', title: 'Marketplace de Círculo Vicioso',
    description: (n ? `${n} ${n === 1 ? 'publicación activa' : 'publicaciones activas'}. Lo último: ` + ult.map(r => `${r.titulo} (${precioTexto(r)})`).join(' · ')
      : 'La compra, venta y servicios entre los miembros del club.'),
    image: (process.env.PUBLIC_URL || '').replace(/\/+$/, '') + '/puente/api/mercado/portada.jpg?v=' + v };
}
let portadaHecha = null; // { clave, buf }
async function portadaJpg() {
  const items = portadaItems();
  const clave = PORTADA_DIBUJO + items.map(r => r.id + ':' + r.renovado + (r.vencida ? 'v' : '')).join(',');
  if (portadaHecha && portadaHecha.clave === clave) return portadaHecha.buf;
  // Abajo queda una franja sin fotos (PIE): X pone el titulo del enlace encima de la esquina de abajo a
  // la izquierda de la imagen y tapaba los nombres de la segunda fila
  const W = 1200, H = 630, CAB = 76, PIE = 92, G = 6, TW = 396, TH = (H - CAB - PIE - G) / 2;
  const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const corto = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
  const capas = [];
  const fondo = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#211c1f"/>
    <text x="40" y="52" font-family="DejaVu Sans" font-weight="bold" font-size="38" fill="#f2eef0">Marketplace</text>
    <rect x="40" y="63" width="64" height="4" fill="#ee2d6f"/>
    <text x="${W - 40}" y="50" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" fill="#a89ca2">circulovicioso.club</text>
    <text x="${W - 40}" y="${H - PIE / 2 + 9}" text-anchor="end" font-family="DejaVu Sans" font-size="24" fill="#a89ca2">Compra, venta y servicios entre los del club</text></svg>`;
  for (let i = 0; i < PORTADA; i++) {
    const left = (i % 3) * (TW + G), top = CAB + Math.floor(i / 3) * (TH + G), r = items[i];
    let foto = null;
    if (r) try {
      foto = sharp(path.join(DIR, path.basename(fotosOf(r)[0]))).rotate().resize(TW, TH, { fit: 'cover' });
      if (r.vencida) foto = foto.grayscale().modulate({ brightness: 0.6 });
      foto = await foto.toBuffer();
    } catch { foto = null; }
    if (!foto) {
      capas.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${TW}" height="${TH}"><rect width="${TW}" height="${TH}" fill="#2b2528"/>
        <text x="${TW / 2}" y="${TH / 2 + 8}" text-anchor="middle" font-family="DejaVu Sans" font-size="22" fill="#7d7277">Tu publicación acá</text></svg>`), left, top });
      continue;
    }
    capas.push({ input: foto, left, top });
    const linea1 = r.vencida ? 'Vencida' : precioTexto(r);
    capas.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${TW}" height="${TH}">
      <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".85"/></linearGradient></defs>
      <rect y="${TH - 100}" width="${TW}" height="100" fill="url(#g)"/>
      <text x="16" y="${TH - 44}" font-family="DejaVu Sans" font-weight="bold" font-size="27" fill="${r.vencida ? '#b8adb2' : '#ffffff'}">${x(corto(linea1, 22))}</text>
      <text x="16" y="${TH - 15}" font-family="DejaVu Sans" font-size="20" fill="#e6dfe2">${x(corto(r.titulo, 32))}</text></svg>`), left, top });
  }
  const buf = await sharp(Buffer.from(fondo)).composite(capas).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  portadaHecha = { clave, buf };
  return buf;
}

function lista(q, me) {
  const ver = q.get('ver');
  const cond = [], params = [];
  if (ver === 'mias') { cond.push("m.user_id = ? AND m.estado != 'borrada'"); params.push(me); }
  else {
    // las vencidas, aparte: abajo de las activas, de la mas nueva a la mas vieja
    if (ver === 'vencidas') { cond.push("m.estado = 'activa' AND m.renovado < ?"); params.push(now() - DURA); }
    else { cond.push("m.estado = 'activa' AND m.renovado >= ?"); params.push(now() - DURA); }
    if (!isAdmin(me)) { cond.push('(m.oculta = 0 OR m.user_id = ?)'); params.push(me); }
    if (ver === 'guardados') { cond.push('m.id IN (SELECT item_id FROM puente_mercado_guardados WHERE user_id = ?)'); params.push(me); }
  }
  const vendedor = Number(q.get('u'));
  if (vendedor > 0) { cond.push('m.user_id = ?'); params.push(vendedor); }
  const text = clean(q.get('q'), 80);
  if (text) for (const w of text.split(/\s+/).slice(0, 6)) {
    const like = '%' + w.replace(/[\\%_]/g, c => '\\' + c) + '%';
    const en = q.get('en') === '1' && tra.hay(db); // (en ingles: tambien en lo traducido)
    cond.push(`(m.titulo LIKE ? ESCAPE '\\' OR m.descripcion LIKE ? ESCAPE '\\' OR m.zona LIKE ? ESCAPE '\\'${en ? " OR EXISTS (SELECT 1 FROM cv_traducciones t WHERE t.tipo = 'k' AND t.id = m.id AND t.idioma = 'en' AND (t.titulo LIKE ? ESCAPE '\\' OR t.texto LIKE ? ESCAPE '\\'))" : ''})`);
    params.push(like, like, like, ...(en ? [like, like] : []));
  }
  if (['producto', 'servicio'].includes(q.get('tipo'))) { cond.push('m.tipo = ?'); params.push(q.get('tipo')); }
  if (['nuevo', 'usado'].includes(q.get('condicion'))) { cond.push('m.condicion = ?'); params.push(q.get('condicion')); }
  const zona = clean(q.get('zona'), 60);
  if (zona) { cond.push("m.zona LIKE ? ESCAPE '\\'"); params.push('%' + zona.replace(/[\\%_]/g, c => '\\' + c) + '%'); }
  if (MONEDAS.has(q.get('moneda'))) {
    cond.push('m.moneda = ?'); params.push(q.get('moneda'));
    const min = Number(q.get('min')), max = Number(q.get('max'));
    if (q.get('min') && Number.isFinite(min)) { cond.push('m.precio >= ?'); params.push(min); }
    if (q.get('max') && Number.isFinite(max)) { cond.push('m.precio <= ?'); params.push(max); }
  }
  // (en el orden de siempre, las destacadas primero)
  const order = q.get('orden') === 'barato' ? 'm.precio IS NULL, m.precio ASC' : q.get('orden') === 'caro' ? 'm.precio IS NULL, m.precio DESC' : `(CASE WHEN m.destacada_hasta > ${now()} THEN 0 ELSE 1 END), m.renovado DESC`;
  const desde = Math.max(0, Number(q.get('desde')) || 0);
  const rows = db.prepare(`SELECT m.* FROM puente_mercado m WHERE ${cond.join(' AND ')} ORDER BY ${order}, m.id DESC LIMIT ${PAGE + 1} OFFSET ?`).all(...params, desde);
  // (las busquedas, para las estadisticas: medidas.js)
  if (text && !desde) { try { require('./medidas.js').busqueda('mercado', text, rows.length); } catch { /* sin medir */ } }
  return { items: rows.slice(0, PAGE).map(r => card(r, me)), mas: rows.length > PAGE };
}

// La pagina del Marketplace en la web (marketplace.circulovicioso.club): solo mirar, con la cuenta del sitio (la cookie,
// desde las paginas propias). Las fotos con la direccion entera, porque la pagina esta en otro lado
async function handleWeb(req, res, p, u, h) {
  const o = req.headers.origin;
  if (o && !h.allowedOrigin(o)) return h.json(res, 403, { error: 'origen' });
  if (o) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Access-Control-Allow-Credentials', 'true'); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return h.json(res, 405, { error: 'solo GET' });
  // Sin cuenta tambien se puede mirar (sesion: false): las publicaciones, como las ve cualquiera; "Mis
  // publicaciones" y escribirle, con la cuenta
  const user = h.webUser(req);
  const me = user ? user.id : 0;
  const base = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  const abs = s => (s && s.startsWith('/') ? base + s : s);
  const fix = c => { c.foto = abs(c.foto); if (c.fotos) c.fotos = c.fotos.map(abs); for (const k of ['vendedor']) if (c[k] && c[k].avatar) c[k].avatar = abs(c[k].avatar); return c; };
  if (p === '/puente/api/mercado/web/lista') {
    const q = new URLSearchParams(u.searchParams);
    if (!['mias', 'vencidas'].includes(q.get('ver')) || (!user && q.get('ver') === 'mias')) q.delete('ver'); // los guardados, en la app
    const l = lista(q, me);
    if (u.searchParams.get('en') === '1') l.items = enIngles(l.items);
    return h.json(res, 200, { items: l.items.map(fix), mas: l.mas, chat: base, sesion: !!user });
  }
  if (p === '/puente/api/mercado/web/item') {
    const r = db.prepare("SELECT * FROM puente_mercado WHERE id = ? AND estado != 'borrada'").get(Number(u.searchParams.get('id')) || 0);
    if (!r || (r.oculta && r.user_id !== me && !isAdmin(me))) return h.json(res, 404, { error: 'Esa publicación ya no está.' });
    let c = fix(full(r, me));
    if (u.searchParams.get('en') === '1') c = enIngles([c])[0];
    delete c.denuncias; delete c.denunciada; delete c.guardada;
    if (!user) delete c.venta;
    return h.json(res, 200, { item: c, chat: base, sesion: !!user });
  }
  return h.json(res, 404, { error: 'no existe' });
}

// ── Pedidos ──
async function handle(req, res, p, u, h) {
  if (!p.startsWith('/puente/api/mercado/')) return false;
  if (p.startsWith('/puente/api/mercado/web/')) return handleWeb(req, res, p, u, h);
  // La imagen de la portada, sin sesion: la piden la tarjeta del chat y los que leen el og:image de la web
  // (HEAD tambien: X y otros lectores de vistas previas preguntan primero; Node no manda el cuerpo)
  if (p === '/puente/api/mercado/portada.jpg' && (req.method === 'GET' || req.method === 'HEAD')) {
    if (!sharp) { res.writeHead(302, { Location: '/puente/icono-512.png' }); return res.end(); }
    const buf = await portadaJpg();
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=900', 'X-Content-Type-Options': 'nosniff' });
    return res.end(buf);
  }
  const user = h.sessionUser(req);
  if (!user) return h.json(res, 401, { error: 'sin sesion' });
  const me = user.id;
  const body = req.method === 'POST' ? ((await h.readJson(req, p.endsWith('/foto') ? Math.ceil(MAX_BYTES * 1.4) + 1000 : 20000)) || {}) : {};
  const item = id => db.prepare("SELECT * FROM puente_mercado WHERE id = ? AND estado != 'borrada'").get(Number(id) || 0);
  const ownItem = id => { const r = item(id); return r && r.user_id === me ? r : null; };

  if (p === '/puente/api/mercado/lista' && req.method === 'GET') {
    return h.json(res, 200, { ...lista(u.searchParams, me), pendientes: pending(me).total, puedePublicar: canPublish(me) });
  }

  if (p === '/puente/api/mercado/item' && req.method === 'GET') {
    const r = item(u.searchParams.get('id'));
    if (!r || (r.oculta && r.user_id !== me && !isAdmin(me))) return h.json(res, 404, { error: 'Esa publicación ya no está.' });
    return h.json(res, 200, { item: full(r, me), admin: isAdmin(me) });
  }

  if (p === '/puente/api/mercado/foto' && req.method === 'POST') {
    if (!canPublish(me)) return h.json(res, 403, { error: 'Para publicar tenés que confirmar tu email.' });
    if (!sharp) return h.json(res, 503, { error: 'Todavía no se pueden subir fotos en este servidor.' });
    const m = /^data:image\/(png|jpeg|webp|gif|heic|heif|avif);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.imagen || ''));
    if (!m) return h.json(res, 400, { error: 'La foto tiene que ser JPG, PNG o WebP.' });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > MAX_BYTES) return h.json(res, 400, { error: 'La foto es muy pesada (hasta 12 MB).' });
    const today = db.prepare('SELECT COUNT(*) n FROM puente_mercado_fotos WHERE user_id = ? AND creado > ?').get(me, now() - DAY).n;
    if (today >= 60 && !isAdmin(me)) return h.json(res, 429, { error: 'Subiste muchas fotos hoy. Probá mañana.' });
    let out;
    try {
      out = await sharp(buf, { limitInputPixels: 60e6 }).rotate()
        .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80, effort: 3 }).toBuffer();
    } catch { return h.json(res, 400, { error: 'No se pudo leer la foto.' }); }
    await fs.promises.mkdir(DIR, { recursive: true });
    const name = `${me}-${crypto.randomBytes(8).toString('hex')}.webp`;
    await fs.promises.writeFile(path.join(DIR, name), out);
    db.prepare('INSERT INTO puente_mercado_fotos (nombre, user_id, creado) VALUES (?, ?, ?)').run(name, me, now());
    return h.json(res, 200, { foto: name, url: URL_DIR + name });
  }

  if (p === '/puente/api/mercado/publicar' && req.method === 'POST') {
    if (!canPublish(me)) return h.json(res, 403, { error: 'Para publicar tenés que confirmar tu email.' });
    const existing = body.id ? ownItem(body.id) : null;
    if (body.id && !existing) return h.json(res, 404, { error: 'Esa publicación no es tuya o ya no está.' });
    const v = validate(body, me, existing);
    if (v.error) return h.json(res, 400, { error: v.error });
    const f = v.fields;
    if (existing) {
      const gone = fotosOf(existing).filter(x => !f.fotos.includes(x));
      db.prepare('UPDATE puente_mercado SET tipo = ?, condicion = ?, titulo = ?, descripcion = ?, precio = ?, moneda = ?, zona = ?, fotos = ? WHERE id = ?')
        .run(f.tipo, f.condicion, f.titulo, f.descripcion, f.precio, f.moneda, f.zona, JSON.stringify(f.fotos), existing.id);
      removeFiles(gone);
      return h.json(res, 200, { ok: true, id: existing.id });
    }
    if (!isAdmin(me)) {
      const act = db.prepare("SELECT COUNT(*) n FROM puente_mercado WHERE user_id = ? AND estado = 'activa' AND renovado >= ?").get(me, now() - DURA).n;
      if (act >= MAX_ACTIVAS) return h.json(res, 429, { error: `Podés tener hasta ${MAX_ACTIVAS} publicaciones activas.` });
      const day = db.prepare('SELECT COUNT(*) n FROM puente_mercado WHERE user_id = ? AND creado > ?').get(me, now() - DAY).n;
      if (day >= MAX_POR_DIA) return h.json(res, 429, { error: 'Publicaste mucho hoy. Probá mañana.' });
    }
    const t = now();
    const r = db.prepare('INSERT INTO puente_mercado (user_id, tipo, condicion, titulo, descripcion, precio, moneda, zona, fotos, creado, renovado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(me, f.tipo, f.condicion, f.titulo, f.descripcion, f.precio, f.moneda, f.zona, JSON.stringify(f.fotos), t, t);
    log(`mercado: ${user.username} publicó "${f.titulo}"`);
    newsNotice({ id: r.lastInsertRowid, titulo: f.titulo }, user);
    return h.json(res, 200, { ok: true, id: r.lastInsertRowid });
  }

  if (p === '/puente/api/mercado/renovar' && req.method === 'POST') {
    const r = ownItem(body.id);
    if (!r) return h.json(res, 404, { error: 'Esa publicación no es tuya o ya no está.' });
    const vencida = r.estado === 'activa' && vence(r) < now();
    if (vencida && !isAdmin(me)) {
      const act = db.prepare("SELECT COUNT(*) n FROM puente_mercado WHERE user_id = ? AND estado = 'activa' AND renovado >= ?").get(me, now() - DURA).n;
      if (act >= MAX_ACTIVAS) return h.json(res, 429, { error: `Podés tener hasta ${MAX_ACTIVAS} publicaciones activas.` });
    }
    db.prepare("UPDATE puente_mercado SET renovado = ?, estado = CASE WHEN estado = 'vendida' THEN estado ELSE 'activa' END WHERE id = ?").run(now(), r.id);
    // Republicada despues de vencer: como nueva, con su aviso en #que-paso
    if (vencida) { newsNotice(r, user); log(`mercado: ${user.username} republicó "${r.titulo}"`); }
    return h.json(res, 200, { ok: true, republicada: vencida });
  }

  if (p === '/puente/api/mercado/destacar' && req.method === 'POST') {
    const r = ownItem(body.id);
    if (!r) return h.json(res, 404, { error: 'Esa publicación no es tuya o ya no está.' });
    if (r.estado !== 'activa' || r.oculta || vence(r) < now()) return h.json(res, 400, { error: 'Solo se puede destacar una publicación activa.' });
    const antes = (r.destacada_hasta || 0) > now() ? r.destacada_hasta : 0, desde = antes || now(), hasta = desde + DESTACAR.dias * DAY;
    const c = require('./monedas.js').cobrar(me, DESTACAR.precio, { tipo: 'mercado-destacar', origen: 'mercado', clave: `mercado-destacar:${r.id}:${new Date(desde).toISOString().slice(0, 16)}`, detalle: `Destacar "${clean(r.titulo, 60)}" ${DESTACAR.dias} días` });
    if (!c.ok) return h.json(res, 400, { error: c.falta ? `Te faltan ${c.falta} CV Coins.` : 'No se pudo cobrar.', falta: c.falta || 0 });
    db.prepare('UPDATE puente_mercado SET destacada_hasta = ? WHERE id = ?').run(hasta, r.id);
    log(`mercado: ${user.username} destacó "${r.titulo}" hasta ${new Date(hasta).toISOString().slice(0, 10)}`);
    return h.json(res, 200, { ok: true, hasta, saldo: c.saldo });
  }

  if (p === '/puente/api/mercado/borrar' && req.method === 'POST') {
    const r = item(body.id);
    if (!r || (r.user_id !== me && !isAdmin(me))) return h.json(res, 404, { error: 'Esa publicación no es tuya o ya no está.' });
    borrarAviso(r);
    return h.json(res, 200, { ok: true });
  }

  if (p === '/puente/api/mercado/vendido' && req.method === 'POST') {
    const r = ownItem(body.id);
    if (!r) return h.json(res, 404, { error: 'Esa publicación no es tuya o ya no está.' });
    if (body.fuera) {
      db.prepare("UPDATE puente_mercado SET estado = 'vendida', vendida_en = ? WHERE id = ?").run(now(), r.id);
      return h.json(res, 200, { ok: true });
    }
    const buyer = Number(body.comprador);
    if (!(buyer > 0) || buyer === me || !person(buyer)) return h.json(res, 400, { error: 'Elegí a quién se lo vendiste.' });
    if (db.prepare("SELECT 1 FROM puente_mercado_ventas WHERE item_id = ? AND comprador_id = ? AND estado != 'rechazada'").get(r.id, buyer)) {
      return h.json(res, 409, { error: 'Ya marcaste esta venta para esa persona.' });
    }
    // Un servicio se puede vender muchas veces: sigue activo. Un producto pasa a vendido.
    if (r.tipo === 'producto') db.prepare("UPDATE puente_mercado SET estado = 'vendida', vendida_en = ? WHERE id = ?").run(now(), r.id);
    db.prepare('INSERT INTO puente_mercado_ventas (item_id, vendedor_id, comprador_id, creado) VALUES (?, ?, ?, ?)').run(r.id, me, buyer, now());
    ping(buyer);
    const vend = person(me), url = appLink(r.id);
const titV = `${vend ? vend.nombre : 'Alguien'} marcó que te vendió "${r.titulo}"`;
const txtV = 'Confirmá la compra en el Marketplace para poder dejarse una opinión.';
try { require('./avisos.js').avisarUsuario(buyer, { title: titV, body: txtV, url, tag: 'puente-mercado-venta-' + r.id }); } catch { /* sin push */ }
try { require('./campana.js').registrar(buyer, { origen: 'chat', titulo: titV, texto: txtV, url, clave: `mercado-venta-${r.id}-${buyer}` }); } catch { /* sin campana */ }
    return h.json(res, 200, { ok: true });
  }

  if (p === '/puente/api/mercado/reactivar' && req.method === 'POST') {
    const r = ownItem(body.id);
    if (!r) return h.json(res, 404, { error: 'Esa publicación no es tuya o ya no está.' });
    db.prepare("UPDATE puente_mercado SET estado = 'activa', renovado = ? WHERE id = ?").run(now(), r.id);
    return h.json(res, 200, { ok: true });
  }

  if (p === '/puente/api/mercado/confirmar' && req.method === 'POST') {
    const v = db.prepare("SELECT * FROM puente_mercado_ventas WHERE id = ? AND comprador_id = ? AND estado = 'pendiente'").get(Number(body.venta) || 0, me);
    if (!v) return h.json(res, 404, { error: 'No hay nada para confirmar.' });
    db.prepare('UPDATE puente_mercado_ventas SET estado = ? WHERE id = ?').run(body.si ? 'confirmada' : 'rechazada', v.id);
    if (!body.si) {
      // Si no la compro, el producto vuelve a estar a la venta (si no hay otra venta confirmada)
      const other = db.prepare("SELECT 1 FROM puente_mercado_ventas WHERE item_id = ? AND estado = 'confirmada'").get(v.item_id);
      if (!other) db.prepare("UPDATE puente_mercado SET estado = 'activa' WHERE id = ? AND estado = 'vendida'").run(v.item_id);
    }
    if (body.si) {
const comp = person(me), it = item(v.item_id), url = appLink(v.item_id);
const titC = `${comp ? comp.nombre : 'El comprador'} confirmó la compra${it ? ` de "${it.titulo}"` : ''}`;
const txtC = 'Ya pueden dejarse una opinión en el Marketplace.';
try { require('./avisos.js').avisarUsuario(v.vendedor_id, { title: titC, body: txtC, url, tag: 'puente-mercado-conf-' + v.id }); } catch { /* sin push */ }
try { require('./campana.js').registrar(v.vendedor_id, { origen: 'chat', titulo: titC, texto: txtC, url, clave: `mercado-conf-${v.id}` }); } catch { /* sin campana */ }
    }
    ping(v.vendedor_id); ping(me);
    return h.json(res, 200, { ok: true });
  }

  if (p === '/puente/api/mercado/opinar' && req.method === 'POST') {
    const v = db.prepare("SELECT * FROM puente_mercado_ventas WHERE id = ? AND estado = 'confirmada' AND (vendedor_id = ? OR comprador_id = ?)").get(Number(body.venta) || 0, me, me);
    if (!v) return h.json(res, 404, { error: 'Solo se puede opinar sobre una venta confirmada.' });
    if (db.prepare('SELECT 1 FROM puente_mercado_opiniones WHERE venta_id = ? AND de_id = ?').get(v.id, me)) return h.json(res, 409, { error: 'Ya dejaste tu opinión.' });
    const para = v.vendedor_id === me ? v.comprador_id : v.vendedor_id;
    const rol = v.vendedor_id === me ? 'comprador' : 'vendedor'; // el rol de quien recibe la opinion
    db.prepare('INSERT INTO puente_mercado_opiniones (venta_id, de_id, para_id, rol, positiva, comentario, creado) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(v.id, me, para, rol, body.positiva ? 1 : 0, clean(body.comentario, 300) || null, now());
    ping(me);
    return h.json(res, 200, { ok: true });
  }

  if (p === '/puente/api/mercado/guardar' && req.method === 'POST') {
    const r = item(body.id);
    if (!r) return h.json(res, 404, { error: 'Esa publicación ya no está.' });
    if (body.si) db.prepare('INSERT OR IGNORE INTO puente_mercado_guardados (user_id, item_id) VALUES (?, ?)').run(me, r.id);
    else db.prepare('DELETE FROM puente_mercado_guardados WHERE user_id = ? AND item_id = ?').run(me, r.id);
    return h.json(res, 200, { ok: true });
  }

  if (p === '/puente/api/mercado/denunciar' && req.method === 'POST') {
    const r = item(body.id);
    if (!r) return h.json(res, 404, { error: 'Esa publicación ya no está.' });
    if (r.user_id === me) return h.json(res, 400, { error: 'No podés denunciar tu propia publicación.' });
    const motivo = clean(body.motivo, 300);
    const added = db.prepare('INSERT OR IGNORE INTO puente_mercado_denuncias (item_id, user_id, motivo, creado) VALUES (?, ?, ?, ?)').run(r.id, me, motivo || null, now()).changes;
    if (added) {
      const n = db.prepare('SELECT COUNT(*) n FROM puente_mercado_denuncias WHERE item_id = ?').get(r.id).n;
      const s = person(r.user_id);
      adminNotice(`🚩 **Denuncia en el Marketplace** (${n} en total): "${r.titulo}" de ${s ? s.nombre : 'alguien'}` +
        (motivo ? `\n> ${motivo.replace(/\n/g, ' ')}` : '') + `\nRevisala desde el Marketplace (como admin podés ocultarla o borrarla).`);
    }
    return h.json(res, 200, { ok: true });
  }

  if (p === '/puente/api/mercado/ocultar' && req.method === 'POST') {
    if (!isAdmin(me)) return h.json(res, 403, { error: 'Solo administradores.' });
    const r = item(body.id);
    if (!r) return h.json(res, 404, { error: 'Esa publicación ya no está.' });
    db.prepare('UPDATE puente_mercado SET oculta = ? WHERE id = ?').run(body.si ? 1 : 0, r.id);
    log(`mercado: ${user.username} ${body.si ? 'ocultó' : 'mostró'} "${r.titulo}"`);
    return h.json(res, 200, { ok: true });
  }

  // Lo que pasa en el Marketplace, para el panel de los administradores (web/aviso.js, pestaña "Marketplace"):
  // numeros, cada venta con las opiniones, las publicaciones, las denuncias y la reputacion de cada uno
  if (p === '/puente/api/mercado/admin' && req.method === 'GET') {
    if (!isAdmin(me)) return h.json(res, 403, { error: 'Solo administradores.' });
    const t = now();
    const cuenta = (sql, ...a) => db.prepare(sql).get(...a).n;
    const opinionesDe = id => db.prepare('SELECT * FROM puente_mercado_opiniones WHERE venta_id = ? ORDER BY creado').all(id)
      .map(o => ({ de: person(o.de_id), para: person(o.para_id), rol: o.rol, positiva: !!o.positiva, comentario: o.comentario, creado: o.creado }));
    const itemCorto = r => ({ id: r.id, titulo: r.titulo, tipo: r.tipo, precio: r.precio, moneda: r.moneda, estado: r.estado });
    const ventas = db.prepare('SELECT v.*, m.titulo, m.tipo, m.precio, m.moneda, m.estado AS item_estado FROM puente_mercado_ventas v JOIN puente_mercado m ON m.id = v.item_id ORDER BY v.creado DESC').all()
      .map(v => ({ id: v.id, creado: v.creado, estado: v.estado, item: itemCorto({ ...v, id: v.item_id, estado: v.item_estado }), vendedor: person(v.vendedor_id), comprador: person(v.comprador_id), opiniones: opinionesDe(v.id) }));
    const fuera = db.prepare(`SELECT * FROM puente_mercado m WHERE m.estado = 'vendida' AND m.origen != 'foro'
      AND NOT EXISTS (SELECT 1 FROM puente_mercado_ventas v WHERE v.item_id = m.id AND v.estado != 'rechazada') ORDER BY COALESCE(m.vendida_en, m.renovado) DESC`).all()
      .map(r => ({ ...itemCorto(r), vendedor: person(r.user_id), vendidaEn: r.vendida_en || null }));
    const publicaciones = db.prepare("SELECT m.*, (SELECT COUNT(*) FROM puente_mercado_guardados g WHERE g.item_id = m.id) guardados, (SELECT COUNT(*) FROM puente_mercado_denuncias d WHERE d.item_id = m.id) denuncias FROM puente_mercado m WHERE m.origen != 'foro' ORDER BY m.creado DESC").all()
      .map(r => ({ ...itemCorto(r), condicion: r.condicion, zona: r.zona, oculta: !!r.oculta, vencida: r.estado === 'activa' && vence(r) < t, creado: r.creado, renovado: r.renovado,
        vendidaEn: r.vendida_en || null, fotos: fotosOf(r).length, guardados: r.guardados, denuncias: r.denuncias, vendedor: person(r.user_id) }));
    const denuncias = db.prepare('SELECT d.*, m.titulo, m.estado, m.oculta FROM puente_mercado_denuncias d JOIN puente_mercado m ON m.id = d.item_id ORDER BY d.creado DESC').all()
      .map(d => ({ item: { id: d.item_id, titulo: d.titulo, estado: d.estado, oculta: !!d.oculta }, de: person(d.user_id), motivo: d.motivo, creado: d.creado }));
    const ids = db.prepare(`SELECT user_id id FROM puente_mercado WHERE origen != 'foro' UNION SELECT vendedor_id FROM puente_mercado_ventas UNION SELECT comprador_id FROM puente_mercado_ventas`).all().map(r => r.id);
    const personas = ids.map(id => ({ persona: person(id), publicaciones: cuenta("SELECT COUNT(*) n FROM puente_mercado WHERE user_id = ? AND origen != 'foro'", id),
      activas: cuenta("SELECT COUNT(*) n FROM puente_mercado WHERE user_id = ? AND origen != 'foro' AND estado = 'activa' AND renovado >= ?", id, t - DURA), ...reputation(id) }))
      .filter(x => x.persona).sort((a, b) => (b.ventas + b.compras) - (a.ventas + a.compras) || b.publicaciones - a.publicaciones);
    const porEstado = e => cuenta("SELECT COUNT(*) n FROM puente_mercado WHERE origen != 'foro' AND estado = ?", e);
    const resumen = {
      activas: cuenta("SELECT COUNT(*) n FROM puente_mercado WHERE origen != 'foro' AND estado = 'activa' AND renovado >= ?", t - DURA),
      vencidas: cuenta("SELECT COUNT(*) n FROM puente_mercado WHERE origen != 'foro' AND estado = 'activa' AND renovado < ?", t - DURA),
      vendidas: porEstado('vendida'), borradas: porEstado('borrada'), ocultas: cuenta("SELECT COUNT(*) n FROM puente_mercado WHERE origen != 'foro' AND oculta = 1 AND estado != 'borrada'"),
      ventasConfirmadas: cuenta("SELECT COUNT(*) n FROM puente_mercado_ventas WHERE estado = 'confirmada'"),
      ventasPendientes: cuenta("SELECT COUNT(*) n FROM puente_mercado_ventas WHERE estado = 'pendiente'"),
      ventasRechazadas: cuenta("SELECT COUNT(*) n FROM puente_mercado_ventas WHERE estado = 'rechazada'"),
      vendidasFuera: fuera.length,
      opinionesPositivas: cuenta('SELECT COUNT(*) n FROM puente_mercado_opiniones WHERE positiva = 1'),
      opinionesNegativas: cuenta('SELECT COUNT(*) n FROM puente_mercado_opiniones WHERE positiva = 0'),
      denuncias: denuncias.length, guardados: cuenta('SELECT COUNT(*) n FROM puente_mercado_guardados'),
      personas: personas.length, delForo: cuenta("SELECT COUNT(*) n FROM puente_mercado WHERE origen = 'foro'"),
    };
    return h.json(res, 200, { resumen, ventas, fuera, publicaciones, denuncias, personas });
  }

  if (p === '/puente/api/mercado/reputacion' && req.method === 'GET') {
    const id = Number(u.searchParams.get('u'));
    const who = id > 0 && person(id);
    if (!who) return h.json(res, 404, { error: 'No existe.' });
    const opiniones = db.prepare('SELECT o.*, m.titulo FROM puente_mercado_opiniones o JOIN puente_mercado_ventas v ON v.id = o.venta_id JOIN puente_mercado m ON m.id = v.item_id WHERE o.para_id = ? ORDER BY o.creado DESC LIMIT 50').all(id)
      .map(o => ({ positiva: !!o.positiva, comentario: o.comentario, rol: o.rol, creado: o.creado, titulo: o.titulo, de: person(o.de_id) }));
    return h.json(res, 200, { persona: who, reputacion: reputation(id), opiniones });
  }

  if (p === '/puente/api/mercado/pendientes' && req.method === 'GET') return h.json(res, 200, pending(me));
  
// Publicaciones activas del usuario mencionadas en un DM (para cerrar venta directo desde el DM)
// La barra "Marcar como vendido" de un mensaje directo (cv-mercado.js): las publicaciones propias que se nombraron en
// esa conversacion y que todavia no le vendio a la otra persona. Solo para los dos de esa conversacion (9/12/2026).
// Los mensajes directos van cifrados (el servidor no los puede leer): el chat manda las publicaciones que ve en la
// conversacion ya descifrada (?ids=1,2,3); si no manda ninguna, se buscan en los ultimos mensajes sin cifrar.
if (p === '/puente/api/mercado/dm' && req.method === 'GET') {
const other = Number(u.searchParams.get('u')) || 0;
const code = clean(u.searchParams.get('code'), 32);
if (!(other > 0) || other === me || !code) return h.json(res, 200, { items: [] });
const ch = db.prepare('SELECT id FROM channels WHERE code = ? AND is_dm = 1').get(code);
if (!ch) return h.json(res, 200, { items: [] });
if (db.prepare('SELECT COUNT(*) n FROM channel_members WHERE channel_id = ? AND user_id IN (?, ?)').get(ch.id, me, other).n < 2) return h.json(res, 200, { items: [] });
const ids = new Set();
const vistos = String(u.searchParams.get('ids') || '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 20);
for (const n of vistos) ids.add(n);
if (!vistos.length) {
const msgs = db.prepare('SELECT content FROM messages WHERE channel_id = ? ORDER BY id DESC LIMIT 40').all(ch.id);
for (const m of msgs) {
for (const re of [/[?&]mercado=(\d+)/g, /marketplace\.[^\s/]+\/\?id=(\d+)/gi, /\/marketplace\?id=(\d+)/gi]) {
for (const hit of String(m.content || '').matchAll(re)) ids.add(Number(hit[1]));
}
}
}
if (!ids.size) return h.json(res, 200, { items: [] });
const out = [];
for (const id of ids) {
const r = db.prepare("SELECT * FROM puente_mercado WHERE id = ? AND user_id = ? AND estado = 'activa' AND oculta = 0 AND renovado >= ?").get(id, me, now() - DURA);
if (!r) continue;
if (db.prepare("SELECT 1 FROM puente_mercado_ventas WHERE item_id = ? AND comprador_id = ? AND estado != 'rechazada'").get(r.id, other)) continue;
out.push({ id: r.id, titulo: r.titulo, tipo: r.tipo, precio: r.precio, moneda: r.moneda });
}
return h.json(res, 200, { items: out.slice(0, 3) });
}

  if (p === '/puente/api/mercado/personas' && req.method === 'GET') {
    const q = clean(u.searchParams.get('q'), 40);
    if (q.length < 2) return h.json(res, 200, { personas: [] });
    const like = '%' + q.replace(/[\\%_]/g, c => '\\' + c) + '%';
    const rows = db.prepare(`SELECT id FROM users WHERE id != ? AND username != 'discord-historial' AND COALESCE(is_guest, 0) = 0
      AND (username LIKE ? ESCAPE '\\' OR display_name LIKE ? ESCAPE '\\') ORDER BY username COLLATE NOCASE LIMIT 10`).all(me, like, like);
    return h.json(res, 200, { personas: rows.map(r => person(r.id)) });
  }

  return h.json(res, 404, { error: 'no existe' });
}

// Para la tarjeta de perfil (logros.js): la reputacion y la medalla
// Guardar una foto (la de un aviso del foro): achicada a WebP como las que se suben aca
async function guardarFoto(buf, userId) {
  if (!sharp) throw new Error('sin sharp');
  const out = await sharp(buf, { limitInputPixels: 60e6 }).rotate()
    .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80, effort: 3 }).toBuffer();
  await fs.promises.mkdir(DIR, { recursive: true });
  const name = `${userId}-${crypto.randomBytes(8).toString('hex')}.webp`;
  await fs.promises.writeFile(path.join(DIR, name), out);
  db.prepare('INSERT INTO puente_mercado_fotos (nombre, user_id, creado) VALUES (?, ?, ?)').run(name, userId, now());
  return name;
}

function summary(userId) {
  try { return reputation(userId); } catch { return null; }
}

// Las ultimas publicaciones activas con foto (portada.js, la pantalla de entrar), para la web
function ultimas(n = 6, en = false) {
  const base = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  const l = lista(new URLSearchParams(), 0).items.filter(c => c.foto).slice(0, n);
  return (en ? enIngles(l) : l).map(c => ({ titulo: c.titulo, precio: en ? precioEn(c) : precioTexto(c), foto: base + c.foto, zona: c.zona || '', url: MK() + (en ? '/en' : '/') + '?id=' + c.id }));
}

module.exports = { MK, guardarFoto, URL_DIR, setup, handle, summary, borrarAviso, vistaPrevia, idDeEnlace, esPortada, vistaPortada, paginaWeb, articuloVista, paraMapa, ultimas, fuentes, enIngles, listaEn };
