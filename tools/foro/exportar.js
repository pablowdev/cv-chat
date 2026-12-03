// Exporta el foro de CV Chat entero (lo que hay hoy: lo que vino del foro viejo y lo escrito despues) a un paquete
// documentado, para llevarlo a otro sistema de foros si algun dia hace falta (como las herramientas de vBulletin):
// archivos de texto (una linea JSON por cosa), con cada mensaje en el formato del chat (Markdown) y en BBCode, las fotos
// y archivos, y un README que explica cada campo. deploy/foro/exportar/phpbb/cargar.php lo carga en un phpBB (el formato
// que casi todos los sistemas de foros saben importar). Corre adentro del contenedor de Haven:
//
//   docker exec -u node -e SALIDA=/data/foro-exportado haven node /tools/foro/exportar.js
//
// Solo lee la base del chat. Incluye los mails de las cuentas (para que en el sistema nuevo cada uno siga siendo quien
// es): el paquete es privado, como un respaldo.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('/app/node_modules/better-sqlite3');
const SALIDA = process.env.SALIDA || '/data/foro-exportado';
const SUBIDAS = process.env.SUBIDAS || '/data/uploads';
const BASE = String(process.env.PUBLIC_URL || 'https://chat.circulovicioso.club').replace(/\/+$/, '');
const db = new Database('/data/haven.db', { readonly: true, fileMustExist: true });
const tabla = (n) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n);
const fecha = (s) => (s ? new Date(String(s).endsWith('Z') ? s : String(s).replace(' ', 'T') + 'Z').toISOString() : null);
const md5 = (s) => crypto.createHash('md5').update(String(s == null ? '' : s), 'utf8').digest('hex');

// ── El texto del chat (Markdown) en BBCode ──
function enLineaBB(t) {
  return String(t)
    .replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\)/g, (m, txt, u) => `[url=${u.startsWith('/') ? BASE + u : u}]${txt}[/url]`)
    .replace(/\|\|([^|\n]+)\|\|/g, '[spoiler]$1[/spoiler]')
    .replace(/\*\*([^*\n]+)\*\*/g, '[b]$1[/b]')
    .replace(/__([^_\n]+)__/g, '[u]$1[/u]')
    .replace(/~~([^~\n]+)~~/g, '[s]$1[/s]')
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?![\w*])/g, '$1[i]$2[/i]')
    .replace(/(^|[^\w_])_([^_\n]+)_(?![\w_])/g, '$1[i]$2[/i]');
}
function aBBCode(md, nivel = 0) {
  const lineas = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (/^```/.test(l.trim())) {
      const c = [];
      for (i++; i < lineas.length && !/^```/.test(lineas[i].trim()); i++) c.push(lineas[i]);
      out.push('[code]' + c.join('\n') + '[/code]');
      continue;
    }
    if (/^\s*>/.test(l) && nivel < 6) {
      const dentro = [];
      for (; i < lineas.length && /^\s*>/.test(lineas[i]); i++) dentro.push(lineas[i].replace(/^\s*>\s?/, ''));
      i--;
      const quien = /^\*\*(.+?)\*\* escribió:\s*$/.exec(dentro[0] || '');
      if (quien) dentro.shift();
      out.push((quien ? `[quote="${quien[1].replace(/"/g, "'")}"]` : '[quote]') + aBBCode(dentro.join('\n'), nivel + 1) + '[/quote]');
      continue;
    }
    const t = l.trim();
    if (/^\/uploads\/[\w\-./]+\.(?:jpe?g|png|gif|webp|avif|svg)$/i.test(t)) { out.push(`[img]${BASE}${t}[/img]`); continue; }
    const a = /^\[file:([^\]\n]+)\]\((\/uploads\/[^\s|)]+)\|([^)\n]*)\)$/.exec(t);
    if (a) { out.push(`[url=${BASE}${a[2]}]${a[1]}[/url]`); continue; }
    if (/^\s*([-*•])\s+/.test(l) || /^\s*\d+[.)]\s+/.test(l)) {
      const num = /^\s*\d+[.)]\s+/.test(l);
      const items = [];
      for (; i < lineas.length && (num ? /^\s*\d+[.)]\s+/ : /^\s*[-*•]\s+/).test(lineas[i]); i++) items.push(lineas[i].replace(num ? /^\s*\d+[.)]\s+/ : /^\s*[-*•]\s+/, ''));
      i--;
      out.push((num ? '[list=1]' : '[list]') + items.map((x) => '[*]' + enLineaBB(x)).join('') + '[/list]');
      continue;
    }
    out.push(enLineaBB(l));
  }
  return out.join('\n');
}

// Las fotos y archivos de un texto (/uploads/...)
function archivosDe(texto) {
  const s = new Set();
  const re = /(?:^|[\s(|])(\/uploads\/[\w\-./]+\.[A-Za-z0-9]{1,6})(?=[\s)|]|$)/gm;
  let m;
  while ((m = re.exec(String(texto || '')))) s.add(m[1]);
  return [...s];
}

// ── Lo que se exporta ──
if (!fs.existsSync(path.dirname(SALIDA))) throw new Error('no esta la carpeta de ' + SALIDA);
fs.rmSync(SALIDA, { recursive: true, force: true });
fs.mkdirSync(path.join(SALIDA, 'archivos'), { recursive: true });
const escribir = (nombre, filas) => { fs.writeFileSync(path.join(SALIDA, nombre), filas.map((f) => JSON.stringify(f)).join('\n') + (filas.length ? '\n' : '')); return filas.length; };

const foros = db.prepare('SELECT id, code, name, topic, position, forum_tags, is_private, created_at FROM channels WHERE is_forum = 1 AND is_dm = 0 ORDER BY position, id').all();
const ids = foros.map((f) => f.id);
const ph = ids.map(() => '?').join(',') || 'NULL';
const viejoForo = new Map(tabla('foro_viejo_foros') ? db.prepare('SELECT channel_id, nodeid, urlident FROM foro_viejo_foros').all().map((r) => [r.channel_id, r]) : []);
const nodoDe = new Map();
const userDeNodo = new Map();
if (tabla('foro_viejo_nodos')) for (const r of db.prepare("SELECT nodeid, message_id, userid FROM foro_viejo_nodos WHERE message_id IS NOT NULL AND tipo NOT IN ('Attach', 'Photo') ORDER BY nodeid").all()) {
  if (!nodoDe.has(r.message_id)) { nodoDe.set(r.message_id, r.nodeid); userDeNodo.set(r.message_id, r.userid); }
}
const mensajes = ids.length ? db.prepare(`SELECT m.id, m.channel_id, m.thread_id, m.reply_to, m.user_id, m.content, m.created_at, m.edited_at, m.title, m.tags, m.closed, m.nsfw, m.poll_data,
    m.webhook_username, m.webhook_avatar, m.persona_username, m.imported_from, (SELECT 1 FROM pinned_messages p WHERE p.message_id = m.id) AS fijado
  FROM messages m WHERE m.channel_id IN (${ph}) ORDER BY m.created_at, m.id`).all(...ids) : [];

// Las personas: las cuentas de CV Chat que escribieron, dieron me gusta o votaron, y las del foro viejo sin cuenta
const personas = new Map();
const persCv = db.prepare(`SELECT u.id, u.username, u.display_name, u.avatar, u.created_at, e.email FROM users u
  LEFT JOIN puente_emails e ON e.haven_user_id = u.id AND e.confirmado = 1 WHERE u.id = ?`);
const persForo = tabla('foro_viejo_personas') ? db.prepare('SELECT userid, usuario, nombre, email, avatar, alta, haven_user_id FROM foro_viejo_personas WHERE userid = ?') : null;
const archivos = new Set();
function personaCv(id) {
  const k = 'cv-' + id;
  if (!personas.has(k)) {
    const u = persCv.get(id);
    if (!u) return null;
    if (u.avatar && u.avatar.startsWith('/uploads/')) archivos.add(u.avatar);
    const fv = tabla('foro_viejo_personas') ? db.prepare('SELECT userid FROM foro_viejo_personas WHERE haven_user_id = ?').get(id) : null;
    personas.set(k, { id: k, usuario: u.username, nombre: u.display_name || u.username, email: u.email || null, alta: fecha(u.created_at), avatar: u.avatar || null, cuenta_cv: true, foro_viejo_userid: fv ? fv.userid : null });
  }
  return k;
}
function personaForo(userid) {
  const p = persForo && persForo.get(userid);
  if (p && p.haven_user_id) return personaCv(p.haven_user_id);
  const k = 'foro-' + userid;
  if (!personas.has(k)) {
    if (p && p.avatar) archivos.add(p.avatar);
    personas.set(k, { id: k, usuario: p ? p.usuario : 'foro' + userid, nombre: p ? (p.nombre || p.usuario) : 'Alguien del foro', email: p ? p.email || null : null,
      alta: p && p.alta ? new Date(p.alta * 1000).toISOString() : null, avatar: p ? p.avatar || null : null, cuenta_cv: false, foro_viejo_userid: userid });
  }
  return k;
}
function autorDe(m) {
  if (m.user_id) return personaCv(m.user_id);
  if (userDeNodo.has(m.id)) return personaForo(userDeNodo.get(m.id));
  const nombre = m.persona_username || m.webhook_username || 'Alguien';
  const k = 'nombre-' + nombre;
  if (!personas.has(k)) personas.set(k, { id: k, usuario: nombre, nombre, email: null, alta: null, avatar: null, cuenta_cv: false, foro_viejo_userid: null });
  return k;
}

const filasForos = foros.map((f, i) => ({ id: f.id, nombre: f.name, descripcion: f.topic || '', orden: i, privado: !!f.is_private,
  etiquetas: (() => { try { return (JSON.parse(f.forum_tags || '[]') || []).map((t) => t.name).filter(Boolean); } catch { return []; } })(),
  creado: fecha(f.created_at), foro_viejo: viejoForo.has(f.id) ? { nodeid: viejoForo.get(f.id).nodeid, urlident: viejoForo.get(f.id).urlident } : null }));
const filasTemas = [];
const filasMensajes = [];
const filasEncuestas = [];
for (const m of mensajes) {
  const autor = autorDe(m);
  for (const a of archivosDe(m.content)) archivos.add(a);
  if (m.thread_id == null) {
    let etiquetas = [];
    try { etiquetas = JSON.parse(m.tags || '[]') || []; } catch { etiquetas = []; }
    filasTemas.push({ id: m.id, foro: m.channel_id, titulo: m.title || '', autor, creado: fecha(m.created_at), cerrado: !!m.closed, fijado: !!m.fijado, nsfw: !!m.nsfw, etiquetas, foro_viejo_nodeid: nodoDe.get(m.id) || null });
    if (m.poll_data) {
      try {
        const p = JSON.parse(m.poll_data);
        const votos = db.prepare('SELECT user_id, option_index FROM poll_votes WHERE message_id = ? ORDER BY id').all(m.id).map((v) => ({ persona: personaCv(v.user_id), opcion: v.option_index }));
        if (tabla('foro_viejo_votos')) for (const v of db.prepare('SELECT v.userid, v.opcion FROM foro_viejo_votos v LEFT JOIN foro_viejo_personas p ON p.userid = v.userid WHERE v.message_id = ? AND v.opcion IS NOT NULL AND p.haven_user_id IS NULL').all(m.id)) votos.push({ persona: personaForo(v.userid), opcion: v.opcion });
        filasEncuestas.push({ tema: m.id, pregunta: p.question || '', opciones: (p.options || []).map((o) => (typeof o === 'string' ? o : (o && o.text) || '')), multiple: !!p.multiVote, anonima: !!p.anonymous, votos });
      } catch { /* sin encuesta legible */ }
    }
  }
  filasMensajes.push({ id: m.id, tema: m.thread_id == null ? m.id : m.thread_id, inicio: m.thread_id == null, responde_a: m.thread_id != null && m.reply_to && m.reply_to !== m.thread_id ? m.reply_to : null,
    autor, creado: fecha(m.created_at), editado: fecha(m.edited_at), texto: m.content || '', texto_md5: md5(m.content || ''), bbcode: aBBCode(m.content), foro_viejo_nodeid: nodoDe.get(m.id) || null });
}

// Los me gusta: de las cuentas (votos de los temas y 👍 de las respuestas) y los del foro viejo de quien no tiene cuenta
const filasMegusta = [];
const idsMsg = mensajes.map((m) => m.id);
for (let i = 0; i < idsMsg.length; i += 500) {
  const parte = idsMsg.slice(i, i + 500);
  const q = parte.map(() => '?').join(',');
  for (const v of db.prepare(`SELECT message_id, user_id, created_at FROM forum_votes WHERE value = 1 AND message_id IN (${q})`).all(...parte)) filasMegusta.push({ mensaje: v.message_id, persona: personaCv(v.user_id), fecha: fecha(v.created_at) });
  for (const r of db.prepare(`SELECT message_id, user_id, created_at FROM reactions WHERE emoji = '👍' AND message_id IN (${q})`).all(...parte)) filasMegusta.push({ mensaje: r.message_id, persona: personaCv(r.user_id), fecha: fecha(r.created_at) });
  if (tabla('foro_viejo_megusta')) for (const g of db.prepare(`SELECT g.message_id, g.de_userid, g.fecha FROM foro_viejo_megusta g LEFT JOIN foro_viejo_personas p ON p.userid = g.de_userid
      WHERE g.message_id IN (${q}) AND p.haven_user_id IS NULL`).all(...parte)) filasMegusta.push({ mensaje: g.message_id, persona: personaForo(g.de_userid), fecha: g.fecha ? new Date(g.fecha * 1000).toISOString() : null });
}

// Los archivos, tal cual (con su huella)
const filasArchivos = [];
for (const rel of [...archivos].sort()) {
  const origen = path.join(SUBIDAS, rel.replace(/^\/uploads\//, ''));
  if (!origen.startsWith(SUBIDAS + path.sep) || !fs.existsSync(origen)) { filasArchivos.push({ ruta: rel, falta: true }); continue; }
  const destino = path.join(SALIDA, 'archivos', rel.replace(/^\/uploads\//, ''));
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.copyFileSync(origen, destino);
  filasArchivos.push({ ruta: rel, archivo: 'archivos/' + rel.replace(/^\/uploads\//, ''), bytes: fs.statSync(destino).size, md5: crypto.createHash('md5').update(fs.readFileSync(destino)).digest('hex') });
}

const n = {
  foros: escribir('foros.jsonl', filasForos),
  temas: escribir('temas.jsonl', filasTemas),
  mensajes: escribir('mensajes.jsonl', filasMensajes),
  personas: escribir('personas.jsonl', [...personas.values()]),
  megusta: escribir('megusta.jsonl', filasMegusta),
  encuestas: escribir('encuestas.jsonl', filasEncuestas),
  archivos: escribir('archivos.jsonl', filasArchivos),
};
fs.copyFileSync(path.join(__dirname, 'EXPORTACION.md'), path.join(SALIDA, 'README.md'));
fs.writeFileSync(path.join(SALIDA, 'resumen.json'), JSON.stringify({ exportado: new Date().toISOString(), base: BASE, formato: 'cv-foro-1', cantidades: n, archivos_que_faltan: filasArchivos.filter((a) => a.falta).length }, null, 2) + '\n');
console.log('listo en', SALIDA, JSON.stringify(n), 'archivos que faltan:', filasArchivos.filter((a) => a.falta).length);
