'use strict';
// Pasa el foro viejo (vBulletin) al foro de CV Chat: cada foro con temas es un foro de Haven, cada tema un tema, cada
// respuesta una respuesta del tema (y los comentarios a una respuesta, respuestas que la citan). Corre adentro del
// contenedor de Haven, con la exportacion de deploy (tools/foro/README.md):
//
//   docker exec -u node -e DIR=/data/foro-v1 -e MODO=probar haven node /tools/foro/importar.js
//
//   MODO=probar   no escribe nada: arma todo, cuenta y muestra ejemplos.
//   MODO=hacer    crea los foros (por el socket, como el admin), escribe los temas y respuestas, copia los archivos a
//                 /data/uploads/foro (sin los datos de ubicacion de las fotos, como cualquier foto que se sube) y deja
//                 todo lo original en las tablas foro_viejo_* (el texto tal cual, los me gusta, los votos, las
//                 etiquetas, las ediciones, las suscripciones y las personas): sirve para exportar, para las
//                 redirecciones de los enlaces viejos y para que cada persona reclame lo suyo.
//   MODO=deshacer borra todo lo importado (los mensajes, los foros, los archivos de /data/uploads/foro y las tablas
//                 foro_viejo_*): vuelve a como estaba antes.
//   ABRIR=1       los foros para todos (si no, privados: solo los admins los ven).
//   UNIR_EMAIL=1  ademas de las cuentas ya unidas (puente_foro), une las del mismo email confirmado en los dos lados.
//
// Se puede correr de nuevo: lo que ya esta (foro_viejo_nodos con su mensaje) no se repite.
// Quien tiene la cuenta unida queda como autor de lo suyo (con su cuenta de CV Chat). Quien es solo del foro no es una
// cuenta: sus mensajes van sin cuenta, con su nombre y su avatar del foro (como los mensajes importados de Haven),
// hasta que la habilite (foro_viejo_personas).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { convertir } = require('./bbcode.js');

const DIR = process.env.DIR || '/data/foro-v1';
const MODO = process.env.MODO || 'probar';
const ABRIR = process.env.ABRIR === '1';
const UNIR_EMAIL = process.env.UNIR_EMAIL === '1';
const PORT = process.env.PORT || 3000;
const SUBIDAS = process.env.SUBIDAS || '/data/uploads';
const URL_FORO = 'https://foro.circulovicioso.club';
const hacer = MODO === 'hacer';

const db = require('/app/node_modules/better-sqlite3')('/data/haven.db', { fileMustExist: true });
const leer = (n) => {
  const f = path.join(DIR, n);
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
};
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const fecha = (s) => (Number(s) > 0 ? new Date(Number(s) * 1000).toISOString().replace('T', ' ').slice(0, 19) : null);

// ── Lo exportado ──
const foros = leer('foros.jsonl');
const nodos = leer('nodos.jsonl');
const attach = new Map(leer('attach.jsonl').map((a) => [a.nodeid, a]));
const photo = new Map(leer('photo.jsonl').map((p) => [p.nodeid, p]));
const link = new Map(leer('link.jsonl').map((l) => [l.nodeid, l]));
const video = new Map(leer('video.jsonl').map((v) => [v.nodeid, v]));
const videoitems = leer('videoitem.jsonl');
const poll = new Map(leer('poll.jsonl').map((p) => [p.nodeid, p]));
const polloption = leer('polloption.jsonl');
const pollvote = leer('pollvote.jsonl');
const evento = new Map(leer('event.jsonl').map((e) => [e.nodeid, e]));
const megusta = leer('megusta.jsonl');
const etiquetas = leer('etiquetas.jsonl');
const suscripciones = leer('suscripciones.jsonl');
const ediciones = leer('ediciones.jsonl');
const personas = new Map(leer('personas.jsonl').map((p) => [p.userid, p]));
const archivos = new Map(leer('archivos.jsonl').map((a) => [a.filedataid, a]));

const FOROS = new Set(foros.map((f) => f.nodeid));
const porId = new Map(nodos.map((n) => [n.nodeid, n]));
const esPieza = (n) => n.tipo === 'Attach' || n.tipo === 'Photo';
const hijos = new Map();
for (const n of nodos) { if (!hijos.has(n.parentid)) hijos.set(n.parentid, []); hijos.get(n.parentid).push(n); }
const oculto = (n) => Number(n.showpublished) === 0 || Number(n.deleteuserid) > 0;
const porFecha = (a, b) => (a.publishdate - b.publishdate) || (a.nodeid - b.nodeid);

const temas = nodos.filter((n) => n.nodeid === n.starter && FOROS.has(n.parentid)).sort(porFecha);
const temaVisible = new Set(temas.filter((t) => !oculto(t)).map((t) => t.nodeid));
const respuestas = nodos.filter((n) => n.nodeid !== n.starter && n.parentid === n.starter && !esPieza(n)).sort(porFecha);
const comentarios = nodos.filter((n) => n.nodeid !== n.starter && n.parentid !== n.starter && !esPieza(n)).sort(porFecha);

// ── Las personas: con cuenta de CV Chat (unida) o solo del foro ──
const unidas = new Map(db.prepare('SELECT foro_user_id, haven_user_id FROM puente_foro').all().map((r) => [r.foro_user_id, r.haven_user_id]));
const unidasPorEmail = new Map();
if (UNIR_EMAIL) {
  const yaUnidasCv = new Set(unidas.values());
  const porEmail = new Map();
  for (const r of db.prepare('SELECT haven_user_id, lower(trim(email)) AS email FROM puente_emails WHERE confirmado = 1').all()) if (!porEmail.has(r.email)) porEmail.set(r.email, r.haven_user_id);
  for (const p of personas.values()) {
    if (unidas.has(p.userid) || [3, 4].includes(Number(p.usergroupid))) continue;
    const uid = porEmail.get(String(p.email || '').trim().toLowerCase());
    if (uid && !yaUnidasCv.has(uid)) { unidasPorEmail.set(p.userid, uid); yaUnidasCv.add(uid); }
  }
}
const cuentaDe = (userid) => unidas.get(userid) || unidasPorEmail.get(userid) || null;
const usuariosCv = new Map(db.prepare('SELECT id, username, display_name FROM users').all().map((u) => [u.id, u]));
const nombreForo = (userid, fallback) => {
  const p = personas.get(userid);
  return (p && (p.displayname || p.username)) || fallback || 'Alguien del foro';
};

// ── Archivos ──
const extDe = (a) => String((a && a.extension) || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
const rutaArchivo = (a) => `/uploads/foro/${a.filedataid}.${extDe(a)}`;
const esImagen = (a) => /^(jpe?g|png|gif|webp|bmp)$/.test(extDe(a));
const esVideo = (a) => /^(mp4|webm|mov|m4v)$/.test(extDe(a));
const tamano = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const archivosUsados = new Set();
function lineaDeArchivo(filedataid, nombre) {
  const a = archivos.get(Number(filedataid));
  if (!a) return null;
  archivosUsados.add(a.filedataid);
  if (esImagen(a)) return rutaArchivo(a);
  const n = String(nombre || `archivo.${extDe(a)}`).replace(/[\]\n|]/g, ' ').trim();
  return `[file:${n}](${rutaArchivo(a)}|${tamano(Number(a.filesize) || 0)})`;
}
const avatarDe = (userid) => {
  const p = personas.get(userid);
  if (!p || !p.avatar_ext) return null;
  const e = String(p.avatar_ext).toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  return fs.existsSync(path.join(DIR, 'avatares', `${userid}.${e}`)) ? `/uploads/foro/avatares/${userid}.${e}` : null;
};

// ── El texto de cada mensaje ──
const ultimaEdicion = new Map();
for (const e of ediciones) if (!ultimaEdicion.has(e.nodeid) || e.dateline > ultimaEdicion.get(e.nodeid)) ultimaEdicion.set(e.nodeid, e.dateline);
const nombreCv = (uid) => { const u = usuariosCv.get(uid); return u ? u.username : null; };
function contenido(n) {
  const usados = new Set();
  const ctx = {
    usados,
    adjunto: (id) => { const a = attach.get(id) || photo.get(id); return a ? lineaDeArchivo(a.filedataid, a.filename) : null; },
    persona: (id, nom) => '@' + ((cuentaDe(id) && nombreCv(cuentaDe(id))) || nom || nombreForo(id)),
    nodo: (id, t) => {
      const dest = porId.get(id);
      const texto = t || (dest && dest.title) || 'este tema';
      return `[${texto.replace(/[[\]]/g, '')}](${URL_FORO}/node/${id})`;
    },
  };
  const partes = [];
  const texto = convertir(n.rawtext || '', ctx);
  if (texto) partes.push(texto);
  // Lo que acompaña al mensaje segun su tipo
  const l = link.get(n.nodeid);
  if (l && l.url) partes.push(/^https?:\/\//i.test(l.url) ? l.url : 'http://' + l.url);
  const v = video.get(n.nodeid);
  if (v) {
    const urls = videoitems.filter((i) => i.nodeid === n.nodeid).map((i) => i.url).filter(Boolean);
    if (!urls.length && v.url) urls.push(v.url);
    for (const u of urls) if (!texto.includes(u)) partes.push(u);
  }
  const e = evento.get(n.nodeid);
  if (e) {
    const cuando = new Date(Number(e.eventstartdate) * 1000).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'full', timeStyle: e.allday ? undefined : 'short' });
    partes.push(`📅 ${cuando}${e.location ? ` · ${e.location}` : ''}`);
  }
  // Las fotos de una galeria y los adjuntos que no estaban dentro del texto, al final y en orden
  const piezas = (hijos.get(n.nodeid) || []).filter((h) => esPieza(h) && !oculto(h)).sort((a, b) => a.nodeid - b.nodeid);
  const extra = [];
  for (const h of piezas) {
    if (usados.has(h.nodeid)) continue;
    const a = attach.get(h.nodeid);
    if (a && Number(a.visible) === 0) continue;
    const ph = photo.get(h.nodeid);
    const lin = a ? lineaDeArchivo(a.filedataid, a.filename) : ph ? lineaDeArchivo(ph.filedataid) : null;
    if (lin) { extra.push(lin); if (ph && ph.caption && ph.caption.trim()) extra.push(ph.caption.trim()); }
  }
  if (extra.length) partes.push(extra.join('\n'));
  return partes.join('\n\n').trim();
}

// Las encuestas, como las de Haven (y los votos de quien tiene cuenta; el resto queda en foro_viejo_votos)
function encuesta(n) {
  const p = poll.get(n.nodeid);
  if (!p) return null;
  const ops = polloption.filter((o) => o.nodeid === n.nodeid).sort((a, b) => a.polloptionid - b.polloptionid);
  if (!ops.length) return null;
  return { datos: JSON.stringify({ question: String(n.title || '').trim() || 'Encuesta', options: ops.map((o) => String(o.title || '').trim()), multiVote: Number(p.multiple) === 1, anonymous: Number(p.public) !== 1 }), ops };
}

// ── Lo que se va a escribir ──
const plan = { foros: [], temas: [], respuestas: [], comentarios: [], ocultos: [] };
const etiquetasDe = new Map();
for (const e of etiquetas) { if (!etiquetasDe.has(e.nodeid)) etiquetasDe.set(e.nodeid, []); etiquetasDe.get(e.nodeid).push(String(e.tagtext).trim()); }
const autor = (n) => {
  const uid = cuentaDe(n.userid);
  if (uid && usuariosCv.has(uid)) return { user_id: uid, nombre: null, avatar: null };
  return { user_id: null, nombre: nombreForo(n.userid, n.authorname), avatar: avatarDe(n.userid) };
};
for (const f of foros) {
  const nombre = String(f.title || '').replace(/[()]/g, '').replace(/\s+/g, ' ').trim().slice(0, 50);
  const tags = [...new Set(temas.filter((t) => t.parentid === f.nodeid).flatMap((t) => etiquetasDe.get(t.nodeid) || []))].slice(0, 25);
  plan.foros.push({ nodeid: f.nodeid, nombre, descripcion: String(f.description || '').trim().slice(0, 256), tags });
}
for (const t of temas) {
  if (oculto(t)) { plan.ocultos.push(t); continue; }
  plan.temas.push({ n: t, autor: autor(t), contenido: contenido(t), encuesta: encuesta(t), tags: (etiquetasDe.get(t.nodeid) || []).slice(0, 5) });
}
for (const r of respuestas) {
  if (oculto(r) || !temaVisible.has(r.starter)) { plan.ocultos.push(r); continue; }
  plan.respuestas.push({ n: r, autor: autor(r), contenido: contenido(r) });
}
for (const c of comentarios) {
  if (oculto(c) || !temaVisible.has(c.starter)) { plan.ocultos.push(c); continue; }
  plan.comentarios.push({ n: c, autor: autor(c), contenido: contenido(c) });
}

// ── Probar: contar y mostrar ──
const contar = (lista) => ({ total: lista.length, con_cuenta: lista.filter((x) => x.autor.user_id).length, vacios: lista.filter((x) => !x.contenido).length });
console.log(`modo ${MODO}${UNIR_EMAIL ? ' (une tambien por email: ' + unidasPorEmail.size + ')' : ''}`);
console.log('foros:', plan.foros.map((f) => `${f.nombre} (${f.tags.length} etiquetas)`).join(' · '));
console.log('temas:', contar(plan.temas), '· respuestas:', contar(plan.respuestas), '· comentarios:', contar(plan.comentarios), '· ocultos (no van):', plan.ocultos.length);
console.log('encuestas:', plan.temas.filter((t) => t.encuesta).length, '· archivos usados:', archivosUsados.size, 'de', archivos.size, '· me gusta:', megusta.length, '· personas:', personas.size);
const sinTexto = [...plan.temas, ...plan.respuestas, ...plan.comentarios].filter((x) => !x.contenido);
if (sinTexto.length) console.log('SIN TEXTO:', sinTexto.slice(0, 10).map((x) => x.n.nodeid).join(','));
const restos = [...plan.temas, ...plan.respuestas, ...plan.comentarios].filter((x) => /\[\/?(b|i|u|url|quote|attach|img2?|video|list|table|size|font|color|user|node|tweet)\b[^\]]*\]/i.test(x.contenido));
console.log('con BBCode sin convertir:', restos.length, restos.slice(0, 5).map((x) => x.n.nodeid).join(','));
if (!hacer && MODO !== 'deshacer') {
  for (const id of String(process.env.VER || '').split(',').filter(Boolean).map(Number)) {
    const x = [...plan.temas, ...plan.respuestas, ...plan.comentarios].find((y) => y.n.nodeid === id);
    if (x) console.log(`\n── ${id} (${x.n.tipo}, ${x.autor.user_id ? 'cuenta ' + x.autor.user_id : x.autor.nombre})\n${x.contenido}`);
  }
  process.exit(0);
}

// ══ Hacer ══
function tablas() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS foro_viejo_foros (nodeid INTEGER PRIMARY KEY, channel_id INTEGER, titulo TEXT, descripcion TEXT, urlident TEXT);
    CREATE TABLE IF NOT EXISTS foro_viejo_nodos (
      nodeid INTEGER PRIMARY KEY, tipo TEXT, foro INTEGER, tema INTEGER, padre INTEGER, userid INTEGER, autor TEXT,
      publicado INTEGER, editado INTEGER, titulo TEXT, bbcode TEXT, urlident TEXT, vistas INTEGER, estado TEXT,
      message_id INTEGER, importado TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_foro_viejo_nodos_msg ON foro_viejo_nodos(message_id);
    CREATE TABLE IF NOT EXISTS foro_viejo_personas (
      userid INTEGER PRIMARY KEY, usuario TEXT, nombre TEXT, email TEXT, grupo TEXT, alta INTEGER, ultima_actividad INTEGER,
      mensajes INTEGER, temas INTEGER, titulo TEXT, firma TEXT, sitio TEXT, lugar TEXT, avatar TEXT, haven_user_id INTEGER,
      unida_por TEXT, habilitada TEXT);
    CREATE INDEX IF NOT EXISTS idx_foro_viejo_personas_email ON foro_viejo_personas(lower(email));
    CREATE INDEX IF NOT EXISTS idx_foro_viejo_personas_usuario ON foro_viejo_personas(lower(usuario));
    CREATE TABLE IF NOT EXISTS foro_viejo_archivos (filedataid INTEGER PRIMARY KEY, ruta TEXT, bytes INTEGER, md5 TEXT, extension TEXT, ancho INTEGER, alto INTEGER, subido INTEGER, userid INTEGER);
    CREATE TABLE IF NOT EXISTS foro_viejo_adjuntos (nodeid INTEGER PRIMARY KEY, padre INTEGER, filedataid INTEGER, nombre TEXT, epigrafe TEXT, tipo TEXT);
    CREATE TABLE IF NOT EXISTS foro_viejo_megusta (reputationid INTEGER PRIMARY KEY, nodeid INTEGER, message_id INTEGER, de_userid INTEGER, para_userid INTEGER, fecha INTEGER);
    CREATE INDEX IF NOT EXISTS idx_foro_viejo_megusta_msg ON foro_viejo_megusta(message_id);
    CREATE TABLE IF NOT EXISTS foro_viejo_votos (pollvoteid INTEGER PRIMARY KEY, nodeid INTEGER, message_id INTEGER, opcion INTEGER, userid INTEGER, fecha INTEGER);
    CREATE TABLE IF NOT EXISTS foro_viejo_etiquetas (nodeid INTEGER, etiqueta TEXT, userid INTEGER, fecha INTEGER, PRIMARY KEY (nodeid, etiqueta));
    CREATE TABLE IF NOT EXISTS foro_viejo_suscripciones (userid INTEGER, nodeid INTEGER, avisos INTEGER, PRIMARY KEY (userid, nodeid));
    CREATE TABLE IF NOT EXISTS foro_viejo_ediciones (nodeid INTEGER, userid INTEGER, usuario TEXT, fecha INTEGER, motivo TEXT);
  `);
}

// Un cliente minimo de Socket.IO, como el admin: crear los foros con lo que hace Haven al crear un canal
function conectar(u) {
  const env = require('/app/node_modules/dotenv').parse(fs.readFileSync('/data/.env'));
  const token = require('/app/node_modules/jsonwebtoken').sign({ id: u.id, username: u.username, isAdmin: true, displayName: u.display_name || u.username, pwv: u.password_version || 1 }, env.JWT_SECRET, { expiresIn: '1h' });
  const llave = (db.prepare("SELECT valor FROM puente_llave WHERE id = 1").get() || {}).valor;
  return new Promise((ok, mal) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/socket.io/?EIO=4&transport=websocket`);
    let id = 0; const acks = new Map(); const errores = [];
    const c = {
      errores,
      emitir: (ev, d) => ws.send('42' + JSON.stringify([ev, d])),
      pedir: (ev, d, ms = 8000) => new Promise((res, rej) => { const k = ++id; const t = setTimeout(() => { acks.delete(k); rej(new Error('sin respuesta a ' + ev)); }, ms); acks.set(k, (r) => { clearTimeout(t); res(r); }); ws.send('42' + k + JSON.stringify([ev, d])); }),
      cerrar: () => { try { ws.close(); } catch { /* ya */ } },
    };
    ws.onmessage = (m) => {
      const s = typeof m.data === 'string' ? m.data : '';
      if (s === '2') return ws.send('3');
      if (s.startsWith('0')) return ws.send('40' + JSON.stringify({ token, ...(llave ? { puente: llave } : {}) }));
      if (s.startsWith('40')) return ok(c);
      if (s.startsWith('44')) return mal(new Error('rechazado: ' + s.slice(2)));
      if (s.startsWith('43')) { const x = s.slice(2).match(/^(\d+)(.*)$/); if (x && acks.has(Number(x[1]))) { let d = null; try { d = JSON.parse(x[2]); } catch { /* nada */ } acks.get(Number(x[1]))(Array.isArray(d) ? d[0] : d); acks.delete(Number(x[1])); } return; }
      if (s.startsWith('42')) { try { const p = JSON.parse(s.slice(2).replace(/^\d+/, '')); if (p[0] === 'error-msg') errores.push(p[1]); } catch { /* nada */ } }
    };
    ws.onerror = () => mal(new Error('no se pudo conectar'));
  });
}

async function deshacer() {
  db.pragma('foreign_keys = ON');
  const tiene = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  if (!tiene('foro_viejo_nodos')) { console.log('no hay nada importado'); return; }
  const ids = db.prepare('SELECT DISTINCT message_id FROM foro_viejo_nodos WHERE message_id IS NOT NULL').all().map((r) => r.message_id);
  const canales = tiene('foro_viejo_foros') ? db.prepare('SELECT channel_id FROM foro_viejo_foros WHERE channel_id IS NOT NULL').all().map((r) => r.channel_id) : [];
  // Los mensajes (con sus me gusta, reacciones y votos, que se borran con ellos), primero las respuestas
  const borrar = db.prepare('DELETE FROM messages WHERE id = ?');
  db.transaction(() => { for (const id of ids.sort((a, b) => b - a)) borrar.run(id); })();
  // Los foros, como los borra un admin desde la app (Haven limpia lo suyo y avisa a los conectados)
  const admin = db.prepare('SELECT id, username, display_name, password_version FROM users WHERE is_admin = 1 ORDER BY id LIMIT 1').get();
  if (canales.length) {
    const c = await conectar(admin);
    for (const id of canales) {
      const ch = db.prepare('SELECT code FROM channels WHERE id = ?').get(id);
      if (!ch) continue;
      c.emitir('delete-channel', { code: ch.code });
      for (let i = 0; i < 40 && db.prepare('SELECT 1 FROM channels WHERE id = ?').get(id); i++) await espera(250);
      if (db.prepare('SELECT 1 FROM channels WHERE id = ?').get(id)) console.log('NO SE BORRO el foro', id, c.errores.join(' | '));
    }
    c.cerrar();
  }
  fs.rmSync(path.join(SUBIDAS, 'foro'), { recursive: true, force: true });
  for (const t of ['foro_viejo_foros', 'foro_viejo_nodos', 'foro_viejo_personas', 'foro_viejo_archivos', 'foro_viejo_adjuntos', 'foro_viejo_megusta', 'foro_viejo_votos', 'foro_viejo_etiquetas', 'foro_viejo_suscripciones', 'foro_viejo_ediciones']) db.exec(`DROP TABLE IF EXISTS ${t}`);
  console.log(`deshecho: ${ids.length} mensajes, ${canales.length} foros, los archivos y las tablas foro_viejo_*`);
}

(async () => {
  if (MODO === 'deshacer') { await deshacer(); process.exit(0); }
  tablas();
  const admin = db.prepare('SELECT id, username, display_name, password_version FROM users WHERE is_admin = 1 ORDER BY id LIMIT 1').get();
  if (!admin) throw new Error('no hay admin');

  // 1. Los archivos (los que se usan) y los avatares, en /data/uploads/foro
  const dirArch = path.join(SUBIDAS, 'foro'), dirAv = path.join(SUBIDAS, 'foro', 'avatares');
  fs.mkdirSync(dirAv, { recursive: true });
  const insArch = db.prepare('INSERT OR REPLACE INTO foro_viejo_archivos (filedataid, ruta, bytes, md5, extension, ancho, alto, subido, userid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  let copiados = 0;
  for (const a of archivos.values()) {
    const origen = path.join(DIR, 'archivos', `${a.filedataid}.${String(a.extension).toLowerCase().replace(/\//g, '')}`);
    const destino = path.join(dirArch, `${a.filedataid}.${extDe(a)}`);
    if (!fs.existsSync(destino)) {
      const b = fs.readFileSync(origen);
      if (crypto.createHash('md5').update(b).digest('hex') !== a.filehash) throw new Error('archivo distinto al original: ' + a.filedataid);
      fs.writeFileSync(destino, b);
      if (esImagen(a) || esVideo(a)) { try { execFileSync('exiftool', ['-q', '-q', '-gps:all=', '-overwrite_original', destino], { stdio: 'ignore' }); } catch { /* sin datos de ubicacion o formato sin EXIF */ } }
      copiados++;
    }
    insArch.run(a.filedataid, rutaArchivo(a), Number(a.filesize) || 0, a.filehash, extDe(a), a.width || null, a.height || null, a.dateline || null, a.userid || null);
  }
  let avatares = 0;
  for (const p of personas.values()) {
    const ruta = avatarDe(p.userid);
    if (!ruta) continue;
    const destino = path.join(SUBIDAS, ruta.replace(/^\/uploads\//, ''));
    if (!fs.existsSync(destino)) { fs.copyFileSync(path.join(DIR, 'avatares', path.basename(destino)), destino); avatares++; }
  }
  console.log(`archivos copiados: ${copiados} (y ${archivos.size - copiados} ya estaban) · avatares: ${avatares}`);

  // 2. Las personas
  const insP = db.prepare(`INSERT INTO foro_viejo_personas (userid, usuario, nombre, email, grupo, alta, ultima_actividad, mensajes, temas, titulo, firma, sitio, lugar, avatar, haven_user_id, unida_por)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(userid) DO UPDATE SET avatar = excluded.avatar, haven_user_id = COALESCE(foro_viejo_personas.haven_user_id, excluded.haven_user_id), unida_por = COALESCE(foro_viejo_personas.unida_por, excluded.unida_por)`);
  db.transaction(() => {
    for (const p of personas.values()) {
      const uid = cuentaDe(p.userid);
      insP.run(p.userid, p.username, p.displayname || null, p.email || null, p.usergrupo || null, p.joindate || null, p.lastactivity || null, p.posts || 0, p.startedtopics || 0,
        p.customtitle ? p.usertitle : null, p.firma || null, p.homepage || null, p.location || null, avatarDe(p.userid), uid,
        unidas.has(p.userid) ? 'cuenta unida' : unidasPorEmail.has(p.userid) ? 'mismo email' : null);
    }
  })();

  // 3. Los foros: los crea el admin por el socket (como desde la app) y se anotan
  const c = await conectar(admin);
  const ya = new Map(db.prepare('SELECT nodeid, channel_id FROM foro_viejo_foros WHERE channel_id IS NOT NULL').all().map((r) => [r.nodeid, r.channel_id]));
  const canalDe = new Map();
  for (const f of plan.foros) {
    let id = ya.get(f.nodeid);
    if (!id || !db.prepare('SELECT 1 FROM channels WHERE id = ?').get(id)) {
      const antes = (db.prepare('SELECT IFNULL(MAX(id), 0) AS m FROM channels').get() || {}).m;
      c.emitir('create-channel', { name: f.nombre, isForum: true, isPrivate: !ABRIR, addAllMembers: ABRIR, topic: f.descripcion });
      for (let i = 0; i < 40 && !id; i++) { await espera(250); id = (db.prepare('SELECT id FROM channels WHERE id > ? AND name = ? AND is_forum = 1 ORDER BY id DESC LIMIT 1').get(antes, f.nombre) || {}).id; }
      if (!id) throw new Error(`no se creo el foro ${f.nombre}: ${c.errores.join(' | ')}`);
      const origen = foros.find((x) => x.nodeid === f.nodeid);
      db.prepare('INSERT OR REPLACE INTO foro_viejo_foros (nodeid, channel_id, titulo, descripcion, urlident) VALUES (?, ?, ?, ?, ?)').run(f.nodeid, id, origen.title, origen.description, origen.urlident);
    }
    const code = db.prepare('SELECT code FROM channels WHERE id = ?').get(id).code;
    if (f.tags.length) { c.emitir('set-forum-tags', { code, tags: f.tags.map((name) => ({ name })) }); await espera(200); }
    try { await c.pedir('set-forum-votes', { code, mode: 'likes' }); } catch (e) { console.log('votos', f.nombre, e.message); }
    // Que no se borre solo, sin voz, transmisiones ni musica (como los canales del chat) y en el orden del foro viejo
    db.prepare('UPDATE channels SET cleanup_exempt = 1, voice_enabled = 0, streams_enabled = 0, music_enabled = 0, position = ? WHERE id = ?').run(plan.foros.indexOf(f), id);
    canalDe.set(f.nodeid, id);
  }
  c.cerrar();
  console.log('foros listos:', [...canalDe.values()].join(','));

  // 4. Temas, respuestas y comentarios (cada mensaje con su nodo del foro viejo)
  const msgDe = new Map(db.prepare('SELECT nodeid, message_id FROM foro_viejo_nodos WHERE message_id IS NOT NULL').all().map((r) => [r.nodeid, r.message_id]));
  // Con cuenta: un mensaje comun de esa cuenta (Haven muestra a un importado con el nombre guardado, no con el de la
  // cuenta). Sin cuenta: importado del foro, con su nombre y avatar. Lo de donde vino queda en foro_viejo_nodos.
  const insMsg = db.prepare(`INSERT INTO messages (channel_id, user_id, content, created_at, webhook_username, webhook_avatar, is_webhook, imported_from, reply_to, thread_id, title, tags, edited_at, poll_data)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`);
  const insNodo = db.prepare(`INSERT OR REPLACE INTO foro_viejo_nodos (nodeid, tipo, foro, tema, padre, userid, autor, publicado, editado, titulo, bbcode, urlident, vistas, estado, message_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const foroDe = (n) => (porId.get(n.starter) || {}).parentid;
  const guardarNodo = (n, msgId, estado) => insNodo.run(n.nodeid, n.tipo, foroDe(n), n.starter, n.parentid, n.userid, n.authorname, n.publishdate, ultimaEdicion.get(n.nodeid) || null,
    n.title || null, n.rawtext == null ? null : n.rawtext, n.urlident || null, n.vistas == null ? null : Number(n.vistas), estado, msgId);
  let escritos = 0;
  const escribir = (x, { thread = null, reply = null } = {}) => {
    const n = x.n;
    if (msgDe.has(n.nodeid)) return msgDe.get(n.nodeid);
    const canal = canalDe.get(foroDe(n));
    const edit = ultimaEdicion.get(n.nodeid);
    const r = insMsg.run(canal, x.autor.user_id, x.contenido || '…', fecha(n.publishdate), x.autor.nombre, x.autor.avatar, x.autor.user_id ? null : 'foro', reply, thread,
      thread ? null : (n.title ? convertirTitulo(n.title) : null), thread ? null : (x.tags && x.tags.length ? JSON.stringify(x.tags) : null),
      edit ? fecha(edit) : null, x.encuesta ? x.encuesta.datos : null);
    const id = Number(r.lastInsertRowid);
    msgDe.set(n.nodeid, id);
    guardarNodo(n, id, 'importado');
    escritos++;
    return id;
  };
  const convertirTitulo = (t) => require('./bbcode.js').decodificar(String(t)).replace(/\s+/g, ' ').trim().slice(0, 120);
  db.transaction(() => {
    for (const t of plan.temas) escribir(t);
    for (const r of plan.respuestas) escribir(r, { thread: msgDe.get(r.n.starter) });
    for (const c2 of plan.comentarios) escribir(c2, { thread: msgDe.get(c2.n.starter), reply: msgDe.get(c2.n.parentid) || null });
    for (const o of plan.ocultos) if (!msgDe.has(o.nodeid)) guardarNodo(o, null, 'oculto en el foro');
    // los adjuntos y fotos (que viven adentro de cada mensaje), para exportar
    const insAdj = db.prepare('INSERT OR REPLACE INTO foro_viejo_adjuntos (nodeid, padre, filedataid, nombre, epigrafe, tipo) VALUES (?, ?, ?, ?, ?, ?)');
    for (const n of nodos.filter(esPieza)) {
      const a = attach.get(n.nodeid), ph = photo.get(n.nodeid);
      insAdj.run(n.nodeid, n.parentid, (a || ph || {}).filedataid || null, a ? a.filename : null, (a && a.caption) || (ph && ph.caption) || null, n.tipo);
      guardarNodo(n, msgDe.get(n.parentid) || null, oculto(n) ? 'oculto en el foro' : 'adentro de su mensaje');
    }
  })();
  console.log('mensajes escritos:', escritos);

  // 5. Me gusta (con cuenta: los de Haven; todos, en foro_viejo_megusta), votos, etiquetas, ediciones y suscripciones
  const insMg = db.prepare('INSERT OR REPLACE INTO foro_viejo_megusta (reputationid, nodeid, message_id, de_userid, para_userid, fecha) VALUES (?, ?, ?, ?, ?, ?)');
  const insVotoTema = db.prepare('INSERT OR IGNORE INTO forum_votes (message_id, user_id, value, created_at) VALUES (?, ?, 1, ?)');
  const insReac = db.prepare("INSERT OR IGNORE INTO reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, '👍', ?)");
  const insVoto = db.prepare('INSERT OR REPLACE INTO foro_viejo_votos (pollvoteid, nodeid, message_id, opcion, userid, fecha) VALUES (?, ?, ?, ?, ?, ?)');
  const insVotoCv = db.prepare('INSERT OR IGNORE INTO poll_votes (message_id, user_id, option_index, created_at) VALUES (?, ?, ?, ?)');
  const insEt = db.prepare('INSERT OR REPLACE INTO foro_viejo_etiquetas (nodeid, etiqueta, userid, fecha) VALUES (?, ?, ?, ?)');
  const insEd = db.prepare('INSERT INTO foro_viejo_ediciones (nodeid, userid, usuario, fecha, motivo) VALUES (?, ?, ?, ?, ?)');
  const insSus = db.prepare('INSERT OR REPLACE INTO foro_viejo_suscripciones (userid, nodeid, avisos) VALUES (?, ?, ?)');
  const cuenta = { megusta: 0, megustaCv: 0, votos: 0, votosCv: 0 };
  db.transaction(() => {
    for (const m of megusta) {
      const msg = msgDe.get(m.nodeid) || null;
      insMg.run(m.reputationid, m.nodeid, msg, m.whoadded, m.userid, m.dateline);
      cuenta.megusta++;
      const uid = cuentaDe(m.whoadded);
      if (!msg || !uid || !usuariosCv.has(uid)) continue;
      const n = porId.get(m.nodeid);
      (n && n.nodeid === n.starter ? insVotoTema : insReac).run(msg, uid, fecha(m.dateline));
      cuenta.megustaCv++;
    }
    for (const t of plan.temas.filter((x) => x.encuesta)) {
      const msg = msgDe.get(t.n.nodeid);
      const idx = new Map(t.encuesta.ops.map((o, i) => [o.polloptionid, i]));
      for (const v of pollvote.filter((p) => p.nodeid === t.n.nodeid)) {
        insVoto.run(v.pollvoteid, v.nodeid, msg, idx.has(v.polloptionid) ? idx.get(v.polloptionid) : null, v.userid, v.votedate);
        cuenta.votos++;
        const uid = cuentaDe(v.userid);
        if (uid && usuariosCv.has(uid) && idx.has(v.polloptionid)) { insVotoCv.run(msg, uid, idx.get(v.polloptionid), fecha(v.votedate)); cuenta.votosCv++; }
      }
    }
    for (const e of etiquetas) insEt.run(e.nodeid, String(e.tagtext).trim(), e.userid, e.dateline);
    if (!db.prepare('SELECT 1 FROM foro_viejo_ediciones LIMIT 1').get()) for (const e of ediciones) insEd.run(e.nodeid, e.userid, e.username, e.dateline, e.reason || null);
    for (const s of suscripciones) insSus.run(s.userid, s.discussionid, s.emailupdate);
  })();
  console.log(`me gusta: ${cuenta.megusta} (${cuenta.megustaCv} de cuentas de CV Chat) · votos: ${cuenta.votos} (${cuenta.votosCv} de cuentas)`);
  process.exit(0);
})().catch((err) => { console.error('ERROR', err.message); process.exit(1); });
