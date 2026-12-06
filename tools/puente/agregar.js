// Agregar emojis y pegatinas al club, con CV Coins (el dueño, 6/12/2026). Reemplaza a las propuestas (se votaban en
// #que-paso y las aprobaba un admin) y a las pegatinas propias (las de cada uno, que solo veia quien las hacia): "Cuando
// uno crea una pegatina y la paga con sus CV Coins, debería quedar disponible para todos. No quiero que haya pegatinas
// que solamente uno mismo vea y pueda usar."
//  - Agrega quien tiene la cuenta hace 5 dias o mas (los invitados nunca): un emoji cuesta 50 CV Coins y una pegatina
//    75. Queda al momento en el panel de todos (el emoji en custom_emojis; la pegatina en stickers, paquete "Del club":
//    desde el 6/12/2026 todas las pegatinas estan en ese, sin categorias, y Starter se saco; el dueño: "No es
//    necesario dividirlas en categorías"),
//    con uploaded_by = quien lo agrego, y se avisa en #que-paso.
//  - Hasta 5 por dia y 50 en total por persona (las suyas que siguen en el club).
//  - Las monedas se gastan (no van a nadie). Si un admin lo saca (Ajustes del chat), no se devuelven.
//  - La imagen: la pagina manda la pegatina ya armada (cv-pegatinas.js, 512 x 512) o la imagen elegida; aca se vuelve a
//    leer con sharp (si no es una imagen, no entra): la pegatina queda en WebP de 512 x 512 y el emoji de 128 x 128, sin
//    metadatos (las animadas siguen animadas). La misma imagen dos veces no entra.
//  - Nombres como en el chat: [a-z0-9_-], emoji de 2 a 30 letras, pegatina de 2 a 40, sin repetir.
//
//  GET  /puente/api/agregar   (sesion) { puede, motivo?, desde?, dias, precios, saldo, hoy, maxDia, total, maxTotal }
//  POST /puente/api/agregar   { tipo: 'emoji'|'sticker', nombre, imagen: data:...;base64 }
//                             -> { ok, tipo, nombre, url, saldo }

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPLOADS = process.env.PUENTE_UPLOADS_DIR || '/data/uploads';
const STICKERS = process.env.PUENTE_STICKERS_DIR || path.join(UPLOADS, 'stickers');
const CANAL = () => String(process.env.JUEGOS_CANAL || process.env.FORO_CANAL || 'que-paso').trim().toLowerCase();
const QUIEN = 'CV Chat';
const PACK = 'Del club';
const PRECIOS = { emoji: 50, sticker: 75 };
const DIAS_MIN = 5; // (el dueño: "que tengan que haber estado por lo menos 5 días registrados en CVChat")
const MAX_DIA = 5, MAX_TOTAL = 50; // (el dueño: "50 por persona y máximo por día 5")
const LADO = { emoji: 128, sticker: 512 };
const MAX_ENTRADA = 4 * 1024 * 1024; // lo que llega (una foto del celu cabe)
const MAX_SALIDA = { emoji: 512 * 1024, sticker: 1024 * 1024 }; // lo que queda (las animadas pesan mas)
const DIA = 864e5;

let db = null, io = null, log = () => {}, warn = () => {}, sharp = null;
const monedas = () => require('./monedas.js');

function setup(ctx) {
  ({ db, io, log = () => {}, warn = () => {} } = ctx);
  db.exec(`CREATE TABLE IF NOT EXISTS puente_agregados (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      tipo TEXT NOT NULL,
      nombre TEXT NOT NULL,
      archivo TEXT NOT NULL UNIQUE,
      huella TEXT NOT NULL,
      precio INTEGER NOT NULL,
      creado INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_puente_agregados_user ON puente_agregados(user_id, creado);
    CREATE INDEX IF NOT EXISTS idx_puente_agregados_huella ON puente_agregados(huella);`);
  try { sharp = require('./vendor/node_modules/sharp'); } catch { warn('agregar: sin sharp, no se pueden agregar emojis ni pegatinas'); }
}

// ── Ayudas ──
const sqlMs = (s) => Date.parse(String(s || '').replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(s || '')) ? '' : 'Z'));
const limpio = (t) => String(t || '').replace(/[*_~`|[\]\\]/g, '');
function usuario(id) {
  try { return db.prepare('SELECT id, username, display_name, is_guest, created_at FROM users WHERE id = ?').get(id) || null; } catch (err) { warn('agregar: usuario:', err.message); return null; }
}
const nombreDe = (u) => (u ? u.display_name || u.username : 'Alguien');
// Desde cuando puede: 5 dias despues de crear la cuenta en CV Chat (0: ya puede)
function desde(u) {
  const t = sqlMs(u && u.created_at);
  if (!Number.isFinite(t)) return 0;
  return t + DIAS_MIN * DIA > Date.now() ? t + DIAS_MIN * DIA : 0;
}
// Las suyas que siguen en el club (si un admin saca una, deja lugar) y las de las ultimas 24 horas
const totalDe = (me) => db.prepare(`SELECT COUNT(*) n FROM puente_agregados a WHERE a.user_id = ? AND (
    (a.tipo = 'sticker' AND EXISTS (SELECT 1 FROM stickers s WHERE s.filename = a.archivo)) OR
    (a.tipo = 'emoji' AND EXISTS (SELECT 1 FROM custom_emojis e WHERE e.filename = a.archivo)))`).get(me).n;
const hoyDe = (me) => db.prepare('SELECT COUNT(*) n FROM puente_agregados WHERE user_id = ? AND creado > ?').get(me, Date.now() - DIA).n;

// Que imagen es, por los primeros bytes
function formato(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.slice(1, 4).toString('latin1') === 'PNG') return 'png';
  const g = buf.slice(0, 6).toString('latin1');
  if (g === 'GIF87a' || g === 'GIF89a') return 'gif';
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  return null;
}
function nombreValido(tipo, n) {
  const max = tipo === 'sticker' ? 40 : 30;
  const s = String(n || '').trim().toLowerCase();
  if (s.length < 2) return { error: 'Poné un nombre (al menos 2 letras).' };
  if (s.length > max) return { error: `El nombre puede tener hasta ${max} letras.` };
  if (!/^[a-z0-9_-]+$/.test(s)) return { error: 'El nombre solo puede tener letras sin tilde, números, _ y -.' };
  return { nombre: s };
}
const nombreOcupado = (tipo, nombre) => !!db.prepare(`SELECT 1 FROM ${tipo === 'sticker' ? 'stickers' : 'custom_emojis'} WHERE name = ?`).get(nombre);

// Si puede agregar, y lo que se muestra en la hoja
function estado(me) {
  const u = usuario(me);
  if (!u || u.is_guest) return { puede: false, motivo: 'Para agregar emojis y pegatinas necesitás una cuenta.', precios: PRECIOS };
  const base = { dias: DIAS_MIN, precios: PRECIOS, saldo: monedas().saldo(me), hoy: hoyDe(me), maxDia: MAX_DIA, total: totalDe(me), maxTotal: MAX_TOTAL };
  const d = desde(u);
  if (d) return { ...base, puede: false, desde: d, motivo: `Vas a poder agregar emojis y pegatinas cuando tengas ${DIAS_MIN} días en CV Chat.` };
  if (base.hoy >= MAX_DIA) return { ...base, puede: false, motivo: `Ya agregaste ${MAX_DIA} hoy. Mañana podés agregar más.` };
  if (base.total >= MAX_TOTAL) return { ...base, puede: false, motivo: `Ya tenés ${MAX_TOTAL} en el club: es el máximo por persona.` };
  return { ...base, puede: true };
}

// ── Avisos en #que-paso (como juegos-aviso.js) ──
function avisar(content) {
  try {
    const ch = db.prepare('SELECT id, code FROM channels WHERE LOWER(name) = ? AND is_dm = 0 ORDER BY id LIMIT 1').get(CANAL());
    if (!ch) { warn(`agregar: no esta el canal #${CANAL()}`); return; }
    const r = db.prepare('INSERT INTO messages (channel_id, user_id, content, is_webhook, webhook_username) VALUES (?, NULL, ?, 1, ?)').run(ch.id, content, QUIEN);
    io.to(`channel:${ch.code}`).emit('new-message', { channelCode: ch.code, message: {
      id: r.lastInsertRowid, content, created_at: new Date().toISOString(), username: QUIEN, user_id: null,
      is_webhook: 1, webhook_username: QUIEN, reactions: [], reply_to: null, replyContext: null, edited_at: null, thread: null } });
  } catch (err) { warn(`agregar: aviso en #${CANAL()}:`, err.message); }
}

// ── Agregar ──
async function agregar(me, body) {
  const e = estado(me);
  if (!e.puede) return { status: 403, error: e.motivo, desde: e.desde || null };
  if (!sharp) return { status: 503, error: 'Todavía no se pueden agregar emojis ni pegatinas.' };
  const tipo = body && body.tipo === 'sticker' ? 'sticker' : body && body.tipo === 'emoji' ? 'emoji' : null;
  if (!tipo) return { status: 400, error: 'Elegí si es un emoji o una pegatina.' };
  const n = nombreValido(tipo, body.nombre);
  if (n.error) return { status: 400, error: n.error };
  const nombre = n.nombre;
  if (nombreOcupado(tipo, nombre)) return { status: 409, error: `Ya hay ${tipo === 'sticker' ? 'una pegatina' : 'un emoji'} con ese nombre. Probá con otro.` };
  const m = /^data:[\w.+/-]*;base64,([A-Za-z0-9+/=\s]+)$/.exec(String(body.imagen || ''));
  if (!m) return { status: 400, error: 'Elegí la imagen.' };
  const buf = Buffer.from(m[1], 'base64');
  if (!buf.length || buf.length > MAX_ENTRADA) return { status: 400, error: 'La imagen es muy pesada.' };
  if (!formato(buf)) return { status: 400, error: 'La imagen tiene que ser PNG, GIF, WebP o JPG.' };
  // la imagen de nuevo, del tamaño del chat y sin metadatos (las animadas siguen animadas)
  let out;
  try {
    out = await sharp(buf, { animated: true, limitInputPixels: 40e6 })
      .resize(LADO[tipo], LADO[tipo], { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: tipo === 'sticker' ? 86 : 90, alphaQuality: 90, effort: 4 })
      .toBuffer();
  } catch { return { status: 400, error: 'No se pudo leer la imagen.' }; }
  if (out.length > MAX_SALIDA[tipo]) return { status: 400, error: 'La imagen es muy pesada (probá con una más chica o más corta).' };
  const huella = crypto.createHash('sha256').update(out).digest('hex');
  if (db.prepare('SELECT 1 FROM puente_agregados WHERE huella = ?').get(huella)) return { status: 409, error: 'Esa imagen ya está en el club.' };
  const archivo = `${tipo === 'sticker' ? 'sticker' : 'emoji'}-${nombre}-${crypto.randomBytes(4).toString('hex')}.webp`;
  const destino = path.join(tipo === 'sticker' ? STICKERS : UPLOADS, archivo);
  const precio = PRECIOS[tipo];
  // primero se cobra (si no alcanza, no se guarda nada)
  const cobro = monedas().cobrar(me, precio, { tipo: tipo === 'sticker' ? 'club-pegatina' : 'club-emoji', origen: 'chat', detalle: (tipo === 'sticker' ? 'Pegatina ' : 'Emoji :') + nombre + (tipo === 'sticker' ? '' : ':'), clave: 'club:' + archivo });
  if (!cobro.ok) return { status: 402, error: cobro.falta ? `Te faltan ${cobro.falta} CV Coins.` : 'No se pudo cobrar.' };
  const devolver = (por) => {
    try { monedas().dar(me, precio, { tipo: 'club-devolucion', origen: 'chat', detalle: 'No se pudo agregar ' + nombre, clave: 'club-devolucion:' + archivo }); } catch (err) { warn('agregar: devolver:', err.message); }
    try { fs.unlinkSync(destino); } catch { /* no estaba */ }
    warn(`agregar: no se pudo agregar "${nombre}" de #${me} (${por}); se devolvieron ${precio}`);
  };
  try {
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, out, { flag: 'wx' });
  } catch (err) { devolver(err.message); return { status: 500, error: 'No se pudo guardar la imagen. No se te cobró.' }; }
  try {
    db.transaction(() => {
      if (nombreOcupado(tipo, nombre)) throw new Error('nombre ocupado');
      if (tipo === 'sticker') db.prepare('INSERT INTO stickers (name, pack_name, filename, uploaded_by) VALUES (?, ?, ?, ?)').run(nombre, PACK, archivo, me);
      else db.prepare('INSERT INTO custom_emojis (name, filename, uploaded_by) VALUES (?, ?, ?)').run(nombre, archivo, me);
      db.prepare('INSERT INTO puente_agregados (user_id, tipo, nombre, archivo, huella, precio, creado) VALUES (?, ?, ?, ?, ?, ?, ?)').run(me, tipo, nombre, archivo, huella, precio, Date.now());
    })();
  } catch (err) {
    devolver(err.message);
    return err.message === 'nombre ocupado'
      ? { status: 409, error: `Ya hay ${tipo === 'sticker' ? 'una pegatina' : 'un emoji'} con ese nombre. Probá con otro. No se te cobró.` }
      : { status: 500, error: 'No se pudo agregar. No se te cobró.' };
  }
  try { io.emit('library-updated', { kind: tipo === 'sticker' ? 'stickers' : 'emojis' }); } catch { /* lo ven al recargar */ }
  const quien = limpio(nombreDe(usuario(me)));
  const url = (tipo === 'sticker' ? '/uploads/stickers/' : '/uploads/') + archivo;
  avisar(tipo === 'sticker'
    ? `🎉 **${quien}** agregó la pegatina **${nombre}** al club. Ya está en Pegatinas.\n${url}`
    : `🎉 **${quien}** agregó el emoji :${nombre}: al club. Para usarlo escribí \`:${nombre}:\`.`);
  log(`agregar: ${tipo} "${nombre}" de #${me} por ${precio}`);
  return { status: 200, ok: true, tipo, nombre, url, saldo: cobro.saldo };
}

// ── HTTP ──
async function handle(req, res, p, u, h) {
  if (p !== '/puente/api/agregar') return false;
  if (!db) return h.json(res, 503, { error: 'No disponible.' });
  const user = h.sessionUser(req);
  if (!user) return h.json(res, 401, { error: 'sin sesion' });
  try {
    if (req.method === 'GET') return h.json(res, 200, estado(user.id));
    if (req.method !== 'POST') return h.json(res, 405, { error: 'metodo' });
    const body = await h.readJson(req, Math.ceil(MAX_ENTRADA * 1.37) + 4096);
    if (!body) return h.json(res, 413, { error: 'La imagen es muy pesada.' });
    const r = await agregar(user.id, body);
    return h.json(res, r.status, r.error ? { error: r.error, desde: r.desde || undefined } : { ok: true, tipo: r.tipo, nombre: r.nombre, url: r.url, saldo: r.saldo });
  } catch (err) {
    warn('agregar:', err.message);
    return h.json(res, 500, { error: 'No se pudo.' });
  }
}

module.exports = { setup, handle, formato };
