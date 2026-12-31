'use strict';

// CV Chat: los videos del foro (el dueño, 31/12/2026: queria adjuntar uno en un tema y no se podia). Se suben como
// cualquier archivo del chat (/api/upload-file: su mismo limite de peso y sus mismos controles) y en el mensaje quedan
// igual que ahi: [file:nombre.mp4](/uploads/x.mp4|12.3 MB). Aca se hace la tapa, un cuadro del video: lo que se ve antes
// de darle play y en la tarjeta al compartir el tema. Con ella se sabe tambien su forma (parado o acostado), asi la
// pagina le guarda el lugar justo. Se hace una sola vez, con ffmpeg y poca prioridad (mediaTools.js), y queda en
// /data/foro-video. Si no se puede (sin ffmpeg, un video raro), el video se ve igual, sin tapa.

const fs = require('fs');
const path = require('path');
const tools = require('./mediaTools');
const { DATA_DIR, UPLOADS_DIR } = require('./paths');

const CARPETA = path.join(DATA_DIR, 'foro-video');
const REL = /^(?!deleted-attachments\/)(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(?:mp4|webm|mov|m4v|ogv)$/i;
const LADO = 1280; // el lado mas largo de la tapa
// Lo que se sube puede ser cualquier cosa con nombre de video: ffmpeg solo abre videos de verdad (MP4/MOV, WEBM y OGV) y
// solo ese archivo. Sin esto, una lista de reproduccion disfrazada le haria leer otros archivos
const SOLO_VIDEO = ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,ogg'];

// "/uploads/x.mp4" -> "x.mp4", si es un video de los subidos; si no, null
function relDe(dir) {
  const m = /^\/uploads\/(.+)$/.exec(String(dir || ''));
  return m && REL.test(m[1]) ? m[1] : null;
}
const archivoTapa = (rel) => path.join(CARPETA, rel + '.jpg');

// El ancho y el alto de un JPG, de su cabecera
function medidaJpg(archivo) {
  let fd;
  try {
    fd = fs.openSync(archivo, 'r');
    const b = Buffer.alloc(16384);
    const n = fs.readSync(fd, b, 0, b.length, 0);
    if (n < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return null;
    for (let p = 2; p + 9 < n;) {
      if (b[p] !== 0xFF) return null;
      const marca = b[p + 1];
      if (marca >= 0xC0 && marca <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(marca)) {
        const alto = b.readUInt16BE(p + 5), ancho = b.readUInt16BE(p + 7);
        return ancho && alto ? { ancho, alto } : null;
      }
      p += 2 + b.readUInt16BE(p + 2);
    }
    return null;
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

// Lo que necesita la pagina para mostrar un video: la direccion de su tapa ('' si no se pudo hacer) y su forma (0 si
// todavia no se sabe)
const medidas = new Map();
function datos(dir) {
  const rel = relDe(dir);
  if (!rel) return null;
  let m = medidas.get(rel);
  if (!m) {
    m = medidaJpg(archivoTapa(rel));
    if (m) { if (medidas.size > 2000) medidas.clear(); medidas.set(rel, m); }
  }
  return { tapa: fallidas.has(rel) ? '' : `/video/${rel}.jpg`, ancho: m ? m.ancho : 0, alto: m ? m.alto : 0 };
}
// El archivo de la tapa, si ya esta hecha (para la tarjeta al compartir)
function tapaLista(dir) {
  const rel = relDe(dir);
  return rel && fs.existsSync(archivoTapa(rel)) ? archivoTapa(rel) : null;
}

async function hacer(origen, salida) {
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  const tmp = `${salida}.${process.pid}.tmp.jpg`;
  const achicar = `scale='min(${LADO},iw)':'min(${LADO},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;
  try {
    // El cuadro que mejor lo representa de los primeros segundos (muchos videos arrancan en negro); si no, el primero
    for (const [desde, filtro] of [['0.5', `${achicar},thumbnail=50`], ['0', achicar]]) {
      const r = await tools.run('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-threads', '2', ...SOLO_VIDEO, '-ss', desde, '-i', origen,
        '-map', '0:V:0', '-vf', `${filtro},format=yuvj420p`, '-frames:v', '1', '-q:v', '4', tmp], { timeoutMs: 20000 });
      if (r.code === 0 && medidaJpg(tmp)) { fs.renameSync(tmp, salida); return true; }
    }
    return false;
  } finally { try { fs.unlinkSync(tmp); } catch { /* ya es la tapa, o no llego a hacerse */ } }
}

// Hace la tapa de un video subido, si no la tiene. Da su archivo, o null si no se puede. De a un video por vez
const haciendo = new Map();
const fallidas = new Set(); // (con las que no se pudo no se insiste hasta que se reinicie el chat)
let turno = Promise.resolve();
function preparar(rel) {
  if (!relDe('/uploads/' + rel)) return Promise.resolve(null);
  const salida = archivoTapa(rel), origen = path.join(UPLOADS_DIR, rel);
  if (fs.existsSync(salida)) return Promise.resolve(salida);
  if (!tools.toolsReady() || fallidas.has(rel) || !fs.existsSync(origen)) return Promise.resolve(null);
  if (haciendo.has(rel)) return haciendo.get(rel);
  const p = turno.then(() => hacer(origen, salida))
    .catch((err) => { console.warn('[foro video] tapa:', err.message); return false; })
    .then((bien) => { if (!bien) fallidas.add(rel); return bien ? salida : null; })
    .finally(() => haciendo.delete(rel));
  turno = p;
  haciendo.set(rel, p);
  return p;
}

// GET /video/<ruta en /uploads>.jpg: la tapa (la primera vez se hace). Si el video se borro, tampoco esta su tapa
async function servirTapa(res, rel) {
  const falta = (cache) => res.status(404).set('Cache-Control', cache).end();
  if (!relDe('/uploads/' + rel) || !fs.existsSync(path.join(UPLOADS_DIR, rel))) return falta('no-store');
  const f = await preparar(rel);
  if (!f) return falta('public, max-age=300');
  res.set('Cache-Control', 'public, max-age=31536000, immutable').type('image/jpeg').sendFile(f, (err) => { if (err && !res.headersSent) falta('no-store'); });
}

// Las tapas de los videos que ya no estan, fuera. (las de hace un rato, no: puede estar haciendose)
function limpiar(carpeta = CARPETA, antes = '') {
  let hay;
  try { hay = fs.readdirSync(carpeta, { withFileTypes: true }); } catch { return; }
  for (const e of hay) {
    const f = path.join(carpeta, e.name);
    if (e.isDirectory()) { limpiar(f, antes + e.name + '/'); continue; }
    try {
      if (!fs.existsSync(path.join(UPLOADS_DIR, antes + e.name.replace(/\.jpg$/, ''))) && Date.now() - fs.statSync(f).mtimeMs > 3600e3) fs.unlinkSync(f);
    } catch { /* la proxima */ }
  }
}
// (la web del foro lo arranca: un rato despues de prender y una vez por dia)
function arrancar() {
  setTimeout(limpiar, 5 * 60e3).unref();
  setInterval(limpiar, 24 * 3600e3).unref();
}

module.exports = { relDe, medidaJpg, datos, tapaLista, preparar, servirTapa, limpiar, arrancar, CARPETA };
