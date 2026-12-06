// Pegatinas propias: "Convertir en pegatina" en el menu de una imagen del chat, como en WhatsApp (el dueño lo pidio y
// aprobo las fotos el 6/12/2026). Cada persona hace pegatinas con una imagen del chat (o una suya, con "+ Nueva" en
// Pegatinas) y le quedan en Pegatinas -> "Mis pegatinas" para mandarlas cuando quiera. Son solo suyas: las del club son
// las de siempre (tabla stickers). Mandada, se ve en el chat como cualquier pegatina: el mensaje es la direccion
// /uploads/stickers/<archivo>, igual que las del club (cv-pegatinas.js).
//
// La pegatina la arma la pagina (512 x 512, recortada o entera, con o sin borde blanco) y llega como PNG; aca se vuelve a
// leer con sharp (si no es una imagen, no entra) y queda en WebP de 512 x 512, con fondo transparente y sin metadatos,
// en /data/uploads/stickers/propia-<azar>.webp (Haven no borra nada de esa carpeta). La misma imagen dos veces es la
// misma pegatina (sube arriba de todo).
// Quitar una de "Mis pegatinas" no borra el archivo: donde ya se mando se sigue viendo.
//
//  GET  /puente/api/pegatinas                       las mias, la ultima primero                   (sesion)
//  POST /puente/api/pegatinas         { imagen }    data:image/png;base64,...  -> { pegatina }     (sesion, no invitados,
//                                                   cuenta de 5 dias o mas)
//  POST /puente/api/pegatinas/quitar  { id }        sale de "Mis pegatinas"                         (sesion)

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPLOADS = process.env.PUENTE_UPLOADS_DIR || '/data/uploads';
const DIR = process.env.PUENTE_STICKERS_DIR || path.join(UPLOADS, 'stickers');
const URL_DIR = '/uploads/stickers/';
const LADO = 512;
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL = 50, MAX_POR_DIA = 5; // (el dueño, 6/12/2026: "50 por persona y máximo por día 5")
const DIA = 864e5;
const DIAS_MIN = 5; // (el dueño, 6/12/2026: "que tengan que haber estado por lo menos 5 días registrados en CVChat")

let db = null, warn = () => {}, sharp = null;

function setup(ctx) {
  ({ db, warn } = ctx);
  db.exec(`
    CREATE TABLE IF NOT EXISTS puente_pegatinas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      archivo TEXT NOT NULL UNIQUE,
      huella TEXT NOT NULL,
      creada INTEGER NOT NULL,
      quitada INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_puente_pegatinas_user ON puente_pegatinas(user_id, quitada, creada);
  `);
  // (orden: cuando se hizo o se volvio a hacer, para mostrarla primera; creada no cambia: es la del tope del dia)
  if (!db.prepare('PRAGMA table_info(puente_pegatinas)').all().some((c) => c.name === 'orden')) db.exec('ALTER TABLE puente_pegatinas ADD COLUMN orden INTEGER');
  try { sharp = require('./vendor/node_modules/sharp'); } catch { warn('pegatinas: sin sharp, no se pueden hacer pegatinas'); }
}

const vista = (r) => ({ id: r.id, url: URL_DIR + r.archivo, creada: r.creada });
const mias = (me) => db.prepare('SELECT id, archivo, creada FROM puente_pegatinas WHERE user_id = ? AND quitada IS NULL ORDER BY COALESCE(orden, creada) DESC, id DESC LIMIT ?')
  .all(me, MAX_TOTAL).map(vista);
// Desde cuando puede hacer pegatinas: 5 dias despues de crear la cuenta en CV Chat (0: ya puede)
function desde(me) {
  try {
    const c = String((db.prepare('SELECT created_at FROM users WHERE id = ?').get(me) || {}).created_at || '');
    const t = Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(c) ? c : c.replace(' ', 'T') + 'Z'); // (Haven: "2026-12-06 17:10:37", en UTC)
    if (!Number.isFinite(t)) return 0;
    return t + DIAS_MIN * DIA > Date.now() ? t + DIAS_MIN * DIA : 0;
  } catch { return 0; }
}
const esInvitado = (me) => { try { return !!(db.prepare('SELECT is_guest FROM users WHERE id = ?').get(me) || {}).is_guest; } catch { return false; } };

async function crear(me, imagen) {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(imagen || ''));
  if (!m) return { codigo: 400, error: 'La pegatina tiene que ser una imagen.' };
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > MAX_BYTES) return { codigo: 400, error: 'La imagen es muy pesada.' };
  const ahora = Date.now();
  let out;
  try {
    out = await sharp(buf, { limitInputPixels: 30e6 })
      .resize(LADO, LADO, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 86, alphaQuality: 90, effort: 4 })
      .toBuffer();
  } catch { return { codigo: 400, error: 'No se pudo leer la imagen.' }; }
  const huella = crypto.createHash('sha256').update(out).digest('hex');
  const ya = db.prepare('SELECT id, archivo FROM puente_pegatinas WHERE user_id = ? AND huella = ? AND quitada IS NULL').get(me, huella);
  if (ya) {
    db.prepare('UPDATE puente_pegatinas SET orden = ? WHERE id = ?').run(ahora, ya.id);
    return { pegatina: vista({ id: ya.id, archivo: ya.archivo, creada: ahora }), repetida: true };
  }
  // (los topes, solo para una nueva: la que ya tenia no cuenta)
  const hoy = db.prepare('SELECT COUNT(*) n FROM puente_pegatinas WHERE user_id = ? AND creada > ?').get(me, ahora - DIA).n;
  if (hoy >= MAX_POR_DIA) return { codigo: 429, error: `Ya hiciste ${MAX_POR_DIA} pegatinas hoy. Mañana podés hacer más.` };
  const total = db.prepare('SELECT COUNT(*) n FROM puente_pegatinas WHERE user_id = ? AND quitada IS NULL').get(me).n;
  if (total >= MAX_TOTAL) return { codigo: 429, error: `Ya tenés ${MAX_TOTAL} pegatinas. Quitá alguna (mantenela apretada) para hacer otra.` };
  await fs.promises.mkdir(DIR, { recursive: true });
  const archivo = `propia-${crypto.randomBytes(8).toString('hex')}.webp`;
  await fs.promises.writeFile(path.join(DIR, archivo), out, { flag: 'wx' });
  const id = db.prepare('INSERT INTO puente_pegatinas (user_id, archivo, huella, creada, orden) VALUES (?, ?, ?, ?, ?)').run(me, archivo, huella, ahora, ahora).lastInsertRowid;
  return { pegatina: vista({ id: Number(id), archivo, creada: ahora }) };
}

async function handle(req, res, p, u, h) {
  if (p !== '/puente/api/pegatinas' && p !== '/puente/api/pegatinas/quitar') return false;
  const user = h.sessionUser(req);
  if (!user) return h.json(res, 401, { error: 'sin sesion' });
  const me = user.id;
  try {
    if (p === '/puente/api/pegatinas' && req.method === 'GET') return h.json(res, 200, { pegatinas: mias(me), max: MAX_TOTAL, desde: desde(me) || null, dias: DIAS_MIN });
    if (p === '/puente/api/pegatinas' && req.method === 'POST') {
      if (esInvitado(me)) return h.json(res, 403, { error: 'Para tener tus pegatinas necesitás una cuenta.' });
      const d = desde(me);
      if (d) return h.json(res, 403, { error: `Vas a poder hacer pegatinas cuando tengas ${DIAS_MIN} días en CV Chat.`, desde: d, dias: DIAS_MIN });
      if (!sharp) return h.json(res, 503, { error: 'Todavía no se pueden hacer pegatinas.' });
      const body = (await h.readJson(req, Math.ceil(MAX_BYTES * 1.4) + 1000)) || {};
      const r = await crear(me, body.imagen);
      if (r.error) return h.json(res, r.codigo, { error: r.error });
      return h.json(res, 200, r);
    }
    if (p === '/puente/api/pegatinas/quitar' && req.method === 'POST') {
      const body = (await h.readJson(req, 2000)) || {};
      db.prepare('UPDATE puente_pegatinas SET quitada = ? WHERE id = ? AND user_id = ? AND quitada IS NULL').run(Date.now(), Number(body.id) || 0, me);
      return h.json(res, 200, { ok: true });
    }
    return h.json(res, 405, { error: 'metodo' });
  } catch (err) { warn('pegatinas:', err.message); return h.json(res, 500, { error: 'No se pudo. Probá de nuevo en un rato.' }); }
}

module.exports = { setup, handle };
