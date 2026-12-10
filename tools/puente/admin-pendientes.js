// Admin → Pendientes (haven/public/js/modules/cv-miembros.js): lo que espera a un administrador, de todos lados, en un solo
// lugar (la reorganizacion de Admin que pidio el dueño, 9/12/2026). Solo cuenta y muestra: cada cosa se sigue resolviendo
// donde se resolvia (Economía, Marketplace, Juegos → CV Hotel). Las denuncias de mensajes (denuncias.js) no tenian un
// lugar: llegaban solo a #admilinks; aca se marcan como revisadas.
//   GET  /puente/api/admin/pendientes            { total, grupos: [{ clave, titulo, n, texto, ir, items? }], avisos: [...] }
//   POST /puente/api/admin/pendientes/denuncia   { id }  la denuncia de ese mensaje, revisada
// Solo administradores.

const fs = require('fs');

const DIAS_DENUNCIAS = 60, DIAS_MERCADO = 30, DIAS_ALERTAS = 3;
const RESPALDO = '/data/puente-respaldo.json';
const corto = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };

let columnasListas = false;
function tabla(db, t) { return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t); }
// (las denuncias de mensajes guardan quien y cuando las reviso: columnas nuevas, la primera vez)
function columnas(db) {
  if (columnasListas || !tabla(db, 'puente_denuncias')) return;
  const hay = new Set(db.prepare('PRAGMA table_info(puente_denuncias)').all().map((c) => c.name));
  if (!hay.has('revisada')) db.exec('ALTER TABLE puente_denuncias ADD COLUMN revisada INTEGER');
  if (!hay.has('revisada_por')) db.exec('ALTER TABLE puente_denuncias ADD COLUMN revisada_por INTEGER');
  columnasListas = true;
}

// Los errores que avisa alertas.js, con su texto
const ERRORES = {
  'Uncaught exception': 'CV Chat tuvo un error sin atrapar', 'Unhandled promise rejection': 'CV Chat tuvo un error sin atrapar',
  'Memory high': 'CV Chat estuvo usando mucha memoria', 'Fatal listen error': 'CV Chat no pudo arrancar', 'HTTP server error': 'Error en el servidor web de CV Chat',
};
function textoAlerta(clave) {
  const [tipo, ...resto] = String(clave).split(':');
  if (tipo === 'error') return ERRORES[resto[0]] || 'Error en CV Chat';
  if (tipo === 'disco' || tipo === 'disco5') return tipo === 'disco5' ? 'El disco del servidor estuvo casi lleno' : 'Quedaba poco espacio en el servidor';
  if (tipo === 'juego') return `${resto[0] || 'Un juego'} no arrancó`;
  if (tipo === 'respaldo-viejo') return 'Una noche no hubo respaldo';
  if (tipo === 'respaldo') return 'Un respaldo de la noche falló';
  return null;
}

function datos(db) {
  const grupos = [], avisos = [];
  const ahora = Date.now();
  const grupo = (g) => { try { const x = g(); if (x && x.n > 0) grupos.push(x); } catch (err) { avisos.push({ tipo: 'error', texto: 'No se pudo contar una parte de lo pendiente: ' + corto(err.message, 120) }); } };

  // Denuncias de mensajes sin revisar (las de los ultimos 60 dias)
  grupo(() => {
    if (!tabla(db, 'puente_denuncias')) return null;
    columnas(db);
    let MOTIVOS = {}; try { MOTIVOS = require('./denuncias.js').MOTIVOS || {}; } catch { /* sin denuncias */ }
    const filas = db.prepare(`SELECT d.id, d.mensaje_id, d.motivo, d.detalle, d.texto, d.creado,
        COALESCE(a.display_name, a.username) AS autor, COALESCE(r.display_name, r.username) AS denunciante,
        c.code, c.name AS canal, COALESCE(c.is_dm, 0) AS is_dm, m.content, m.thread_id
      FROM puente_denuncias d LEFT JOIN users a ON a.id = d.autor_id LEFT JOIN users r ON r.id = d.denunciante_id
      LEFT JOIN channels c ON c.id = d.canal_id LEFT JOIN messages m ON m.id = d.mensaje_id
      WHERE d.revisada IS NULL AND d.creado >= ? ORDER BY d.creado DESC LIMIT 50`).all(ahora - DIAS_DENUNCIAS * 864e5);
    return {
      clave: 'denuncias', titulo: 'Denuncias de mensajes', n: filas.length, color: 'rojo',
      texto: 'Las que la gente mandó desde el menú de un mensaje. Revisalas y tocá «Listo».',
      items: filas.map((f) => ({
        id: f.id, mensaje: f.mensaje_id, canal: f.is_dm ? null : f.canal, code: f.is_dm ? null : f.code, hilo: f.thread_id || null,
        motivo: MOTIVOS[f.motivo] || f.motivo, detalle: corto(f.detalle, 300) || null, autor: f.autor || 'Alguien', denunciante: f.denunciante || 'Alguien',
        // (un mensaje privado esta cifrado: va lo que mando quien denuncio, si lo mando; uno borrado, lo mismo)
        texto: corto(f.is_dm ? (f.texto || '(mensaje privado cifrado)') : (f.content != null ? f.content : (f.texto || '(el mensaje ya no está)')), 280),
        creado: f.creado,
      })),
    };
  });
  // Articulos del foro para aprobar (foro-articulos.js)
  grupo(() => {
    if (!tabla(db, 'puente_foro_articulos')) return null;
    const n = db.prepare("SELECT COUNT(*) AS n FROM puente_foro_articulos WHERE estado = 'pendiente'").get().n;
    return { clave: 'articulos', titulo: 'Artículos del foro para aprobar', n, color: 'verde', texto: 'Se aprueban (o no) en Economía → Artículos. Nunca se pagan solos.', ir: { vista: 'economia' } };
  });
  // El premio de Curveball que espera aprobacion (monedas-fuentes.js)
  grupo(() => {
    let p = null;
    try { p = require('./monedas-fuentes.js').curveballPendiente(); } catch { return null; } // (sin las fuentes de monedas)
    if (!p) return null;
    return { clave: 'curveball', titulo: 'Premio de Curveball', n: 1, color: 'verde', texto: `${p.nombre || 'Alguien'} hizo el récord del mes (${p.puntaje}): ¿se le pagan 🪙 ${p.premio}? Se decide en Economía.`, ir: { vista: 'economia' } };
  });
  // Ventas del Marketplace con CV Coins que no se pagaron solas (monedas-mercado.js)
  grupo(() => {
    if (!tabla(db, 'puente_monedas_mercado')) return null;
    const n = db.prepare("SELECT COUNT(*) AS n FROM puente_monedas_mercado WHERE estado = 'revisar'").get().n;
    return { clave: 'mercado-monedas', titulo: 'Ventas del Marketplace para revisar', n, color: 'verde', texto: 'Saltó alguna señal y no se pagaron solas: «Pagar igual» o «No pagar» en Marketplace.', ir: { vista: 'marketplace' } };
  });
  // Publicaciones del Marketplace denunciadas (las que siguen publicadas, de los ultimos 30 dias)
  grupo(() => {
    if (!tabla(db, 'puente_mercado_denuncias') || !tabla(db, 'puente_mercado')) return null;
    const n = db.prepare(`SELECT COUNT(DISTINCT d.item_id) AS n FROM puente_mercado_denuncias d JOIN puente_mercado i ON i.id = d.item_id
      WHERE d.creado >= ? AND i.estado = 'activa'`).get(ahora - DIAS_MERCADO * 864e5).n;
    return { clave: 'mercado-denuncias', titulo: 'Publicaciones del Marketplace denunciadas', n, color: 'rojo', texto: 'Se ven en Marketplace → Denuncias.', ir: { vista: 'marketplace' } };
  });
  // CV Hotel: muebles propuestos para revisar y denuncias sin resolver (los mismos numeros que su Admin)
  grupo(() => {
    if (!tabla(db, 'puente_hotel_propuestas')) return null;
    const n = db.prepare("SELECT COUNT(*) AS n FROM puente_hotel_propuestas WHERE estado = 'votacion'").get().n;
    return { clave: 'hotel-propuestas', titulo: 'Muebles propuestos en CV Hotel', n, color: 'verde', texto: 'Para revisar en Juegos → Hotel → Propuestas.', ir: { juego: 'hotel' } };
  });
  grupo(() => {
    if (!tabla(db, 'puente_hotel_denuncias')) return null;
    const n = db.prepare('SELECT COUNT(*) AS n FROM puente_hotel_denuncias WHERE resuelta IS NULL').get().n;
    return { clave: 'hotel-denuncias', titulo: 'Denuncias en CV Hotel', n, color: 'rojo', texto: 'Sin resolver, en Juegos → Hotel → Denuncias.', ir: { juego: 'hotel' } };
  });

  // Las Metas del club cumplidas que falta entregar (metas.js)
  grupo(() => {
    const l = require('./metas.js').paraEntregar();
    return { clave: 'metas', titulo: 'Metas del club para entregar', n: l.length, color: 'verde',
      texto: 'Se cumplieron: entregá lo que destraban y marcalas como entregadas en Economía → Metas.', ir: { vista: 'economia' },
      lineas: l.map((m) => `${m.icono} ${m.titulo}` + (m.premio ? ` — ${m.premio}` : '')) };
  });
  // Ganancias raras de los ultimos 7 dias (economia-publica.js): solo para mirar, nunca se quita nada
  grupo(() => {
    const E = require('./economia-publica.js'); E.usar(db);
    const l = E.rarezas();
    return { clave: 'rarezas', titulo: 'Ganancias raras (7 días)', n: l.length, color: 'rojo',
      texto: 'Cuentas que ganaron mucho más de lo normal. No se quita nada: si algo no cierra, mirá sus movimientos en Economía.', ir: { vista: 'economia' },
      lineas: l.map((x) => `${x.nombre}${x.username && x.username !== x.nombre ? ' (@' + x.username + ')' : ''}: ${x.motivo}`) };
  });

  // Avisos (no se cuentan en el total): el respaldo de la noche y las alertas de los ultimos dias (alertas.js)
  try {
    const r = JSON.parse(fs.readFileSync(RESPALDO, 'utf8'));
    if (r && r.ok === false) avisos.push({ tipo: 'respaldo', texto: 'El respaldo de la noche falló: ' + corto(r.error || 'mirá /var/log/haven/backup.log en el servidor', 200) });
    else if (r && r.fecha && ahora - Date.parse(r.fecha) > 36 * 3600e3) avisos.push({ tipo: 'respaldo', texto: 'No hay respaldo desde hace más de un día y medio.' });
  } catch { /* sin estado del respaldo */ }
  try {
    if (tabla(db, 'puente_alertas')) {
      for (const a of db.prepare("SELECT clave, cuando FROM puente_alertas WHERE cuando >= ? AND clave != 'inicio' ORDER BY cuando DESC LIMIT 10").all(ahora - DIAS_ALERTAS * 864e5)) {
        const texto = textoAlerta(a.clave);
        if (texto) avisos.push({ tipo: 'alerta', texto, cuando: a.cuando });
      }
    }
  } catch { /* sin alertas */ }

  return { total: grupos.reduce((s, g) => s + g.n, 0), grupos, avisos };
}

async function handle(req, res, p, u, { db, sessionUser, json, readJson }) {
  if (p !== '/puente/api/admin/pendientes' && p !== '/puente/api/admin/pendientes/denuncia') return false;
  const user = sessionUser(req);
  if (!user) return json(res, 401, { error: 'sin sesion' });
  const yo = db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id);
  if (!yo || !yo.is_admin) return json(res, 403, { error: 'solo administradores' });
  res.setHeader('Cache-Control', 'no-store');
  if (p === '/puente/api/admin/pendientes') {
    if (req.method !== 'GET') return json(res, 405, { error: 'metodo' });
    return json(res, 200, datos(db));
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'metodo' });
  const b = (await readJson(req)) || {};
  const id = Number(b.id);
  if (!Number.isInteger(id) || id <= 0) return json(res, 400, { error: 'Falta la denuncia.' });
  columnas(db);
  const r = db.prepare('UPDATE puente_denuncias SET revisada = ?, revisada_por = ? WHERE id = ? AND revisada IS NULL').run(Date.now(), user.id, id);
  return json(res, 200, { ok: true, cambio: r.changes > 0 });
}

module.exports = { handle, _test: { datos, textoAlerta } };
