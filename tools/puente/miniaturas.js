// Imagenes livianas en el chat, como Discord.
//
// Haven muestra las fotos subidas (y las que llegan de Discord) con su tamaño
// original: muchas pesan varios MB y tardan en verse, sobre todo en el celular.
// Aca se sirve una version reducida para el chat:
//   GET /puente/mini/960/<ruta dentro de /uploads>  ->  WebP de hasta 960 px de ancho
// Se genera una sola vez (con sharp, en tools/puente/vendor) y queda guardada en
// /data/puente-mini. Las imagenes nuevas se preparan apenas llegan (warm), asi
// la primera persona que las ve tampoco espera. Al abrir la imagen (o
// descargarla) se usa la original: eso lo resuelve web/aviso.js.
//
// Si algo falla (sin sharp, imagen rara, disco), se sirve la original: nunca
// queda una imagen sin verse. Los GIF y las imagenes chicas van tal cual.
//
// Las paginas del club (la velocidad, 5/12/2026) piden ademas medidas mas chicas: 160 (las caras),
// 320 (fotitos: el Marketplace, la portada) y 640 (las fotos del foro), cada una con su propio
// "ya es liviana" (CHICA). Las del chat (480 y 960) siguen igual que siempre.
// Y las fotos propias del servidor (tools/puente/web: las tapas de los juegos y el logo de la
// pantalla de carga) se achican igual con web()/serveWeb(): /puente/tapas/<juego>.jpg?w=<ancho> y
// /puente/logo-carga.png?w=<ancho> (vincular.js); sin ?w, la original (las vistas previas de los
// enlaces usan la original).
//
// Instalar sharp (una vez, en el servidor; con la misma imagen de Haven):
//   docker run --rm -v /opt/haven/tools/puente/vendor:/v -w /v --entrypoint sh <imagen de haven> \n//     -c "npm init -y && npm install sharp@0.34"

const fs = require('fs');
const path = require('path');

const UPLOADS = process.env.PUENTE_UPLOADS_DIR || '/data/uploads';
const CACHE = process.env.PUENTE_MINI_DIR || '/data/puente-mini';
const WIDTHS = new Set([160, 320, 480, 640, 960]);
const SMALL_BYTES = 150 * 1024;     // mas chicas que esto: la original (ya es liviana)
// (las medidas chicas de las paginas del club: lo que ya es liviano para ese tamaño; las del chat, SMALL_BYTES)
const CHICA = { 160: 6 * 1024, 320: 20 * 1024, 640: 50 * 1024 };
const chicaPara = (width) => CHICA[width] || SMALL_BYTES;
const MAX_SOURCE_BYTES = 40 * 1024 * 1024;
const CONCURRENCY = 2;
const REL_RE = /^(?!deleted-attachments\/)(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(png|jpe?g|webp)$/i;
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

let sharp = null;
try { sharp = require('./vendor/node_modules/sharp'); sharp.concurrency(1); sharp.cache(false); } catch { /* sin sharp: siempre la original */ }
let log = () => {}, warn = () => {};

function setup(ctx) {
  ({ log = log, warn = warn } = ctx || {});
  if (!sharp) warn('miniaturas: no encuentro sharp (tools/puente/vendor); las imagenes van con su tamaño original');
  else log('miniaturas: imagenes livianas en el chat');
}

const inflight = new Map(); // archivo de salida -> Promise
const queue = [];
let active = 0;
function runQueued(fn) {
  return new Promise((resolve, reject) => {
    queue.push({ fn, resolve, reject });
    pump();
  });
}
function pump() {
  while (active < CONCURRENCY && queue.length) {
    const job = queue.shift();
    active++;
    job.fn().then(job.resolve, job.reject).finally(() => { active--; pump(); });
  }
}

// Genera (una sola vez) la reducida; devuelve su ruta, o null si conviene la original
function ensure(rel, width) {
  if (!sharp || !REL_RE.test(rel) || rel.includes('..') || !WIDTHS.has(width)) return Promise.resolve(null);
  const src = path.join(UPLOADS, rel);
  if (!src.startsWith(UPLOADS + path.sep)) return Promise.resolve(null);
  const out = path.join(CACHE, String(width), rel + '.webp');
  if (fs.existsSync(out)) return Promise.resolve(out);
  if (inflight.has(out)) return inflight.get(out);
  const p = runQueued(async () => {
    let st;
    try { st = fs.statSync(src); } catch { return null; }
    const chica = chicaPara(width);
    if (!st.isFile() || st.size <= chica || st.size > MAX_SOURCE_BYTES) return null;
    const img = sharp(src, { failOn: 'none', limitInputPixels: 100e6 });
    const meta = await img.metadata();
    if ((meta.pages || 1) > 1) return null; // animada: la original
    if (meta.width && meta.width <= width && st.size <= chica * 3) return null;
    const buf = await img.rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80, effort: 3 }).toBuffer();
    if (buf.length >= st.size) return null; // no gana nada
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const tmp = out + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, out);
    return out;
  }).catch(err => { warn('miniaturas:', rel, err.message); return null; })
    .finally(() => inflight.delete(out));
  inflight.set(out, p);
  return p;
}

function sendFile(res, file, type, cache = 'public, max-age=31536000, immutable') {
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(file).on('error', () => res.end()).pipe(res);
}

// Las fotos propias del servidor (tools/puente/web, no van al repositorio): las tapas de los juegos y el logo de
// la pantalla de carga. Pueden cambiar (se reemplaza el archivo): la achicada lleva en el nombre el tamaño y la
// fecha de la original, asi una nueva se hace de nuevo. Devuelve su ruta, o null si va la original
const WEB = path.join(__dirname, 'web');
const WEB_RE = /^(?:tapas\/[a-z0-9-]{2,24}\.jpg|logo-carga\.png)$/;
const WEB_WIDTHS = new Set([160, 320, 480, 640]);
function web(rel, width) {
  if (!sharp || !WEB_RE.test(rel) || !WEB_WIDTHS.has(width)) return Promise.resolve(null);
  const src = path.join(WEB, rel);
  let so; try { so = fs.statSync(src); } catch { return Promise.resolve(null); }
  if (!so.isFile() || so.size > MAX_SOURCE_BYTES) return Promise.resolve(null);
  const ver = so.size.toString(36) + Math.round(so.mtimeMs).toString(36);
  const out = path.join(CACHE, 'web', String(width), rel.replace(/\.(?:jpg|png)$/, '') + '.' + ver + '.webp');
  if (fs.existsSync(out)) return Promise.resolve(out);
  if (inflight.has(out)) return inflight.get(out);
  const p = runQueued(async () => {
    const buf = await sharp(src, { failOn: 'none', limitInputPixels: 100e6 }).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80, effort: 4 }).toBuffer();
    if (buf.length >= so.size) return null; // no gana nada
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const tmp = out + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, out);
    return out;
  }).catch(err => { warn('miniaturas:', rel, err.message); return null; })
    .finally(() => inflight.delete(out));
  inflight.set(out, p);
  return p;
}
// Contesta la achicada de una foto propia (con la misma cache que la original); false si no se puede (y el que
// llama da la original)
async function serveWeb(req, res, rel, width, cache) {
  const out = await web(rel, width);
  if (!out) return false;
  sendFile(res, out, 'image/webp', cache);
  return true;
}

// GET /puente/mini/<ancho>/<ruta>
async function serve(req, res, pathname) {
  const m = /^\/puente\/mini\/(\d+)\/(.+)$/.exec(pathname);
  let rel = null, width = 0;
  if (m) { width = Number(m[1]); try { rel = decodeURIComponent(m[2]); } catch { rel = null; } }
  if (!rel || !REL_RE.test(rel) || rel.includes('..')) { res.writeHead(404); res.end(); return; }
  const src = path.join(UPLOADS, rel);
  if (!src.startsWith(UPLOADS + path.sep) || !fs.existsSync(src)) { res.writeHead(404); res.end(); return; }
  const out = await ensure(rel, WIDTHS.has(width) ? width : 960);
  if (out) return sendFile(res, out, 'image/webp');
  // La original, con la misma cache que /uploads
  return sendFile(res, src, TYPES[rel.split('.').pop().toLowerCase()] || 'application/octet-stream');
}

// Preparar las de un mensaje nuevo, en segundo plano
function warmFromContent(content) {
  if (!sharp || typeof content !== 'string' || !content.includes('/uploads/')) return;
  for (const mm of content.matchAll(/(?:^|[\s(])\/uploads\/([^\s)|]+)/g)) {
    if (REL_RE.test(mm[1])) ensure(mm[1], 960);
  }
}

module.exports = { setup, serve, ensure, warmFromContent, web, serveWeb };
