// Vistas previas de los enlaces (parte del puente): la imagen (og:image, 1200x630) que se ve al compartir
// un enlace en WhatsApp, Telegram, X, Discord o CV Chat, con un pedacito de lo que hay del otro lado.
//
//  - Un canal o un mensaje de CV Chat (/app?channel=<codigo>[&message=<id>]): los ultimos mensajes del canal,
//    o los que rodean al mensaje, con nombres y fotos, como se ven en la app. Solo los canales que ve
//    cualquiera con cuenta (sin candadito, accesos.js): nunca mensajes directos, canales cerrados ni +18.
//    Un mensaje con foto (el del enlace, o lo ultimo del canal) se ve solo, con su foto grande (mensajeFotoJpg).
//    Los demas enlaces de la app siguen con el logo (vincular.js, shareTags).
//  - Un tema del foro: su tarjeta, con el titulo, quien lo escribio y el principio del texto. La pide la web del
//    foro (haven/src/foroWeb.js, /tarjeta/<tema>.jpg): ver "El foro de CV Chat" mas abajo.
//  - La web: cada pagina (su titulo y su descripcion) y la wiki: cada entrada y cada categoria tienen su
//    vista previa. Las paginas de la wiki son una sola (wiki.html, que llena web/wiki.js): el Caddy principal
//    las manda aca (/puente/vista/pagina/wiki/...) y se devuelve wiki.html con el titulo y la imagen de esa
//    entrada; si el chat no contesta, Caddy da wiki.html tal cual.
//
//  GET /puente/vista/chat.jpg?c=<codigo>[&m=<id>]
//  GET /puente/vista/web.jpg?p=<pagina>          (inicio, wiki, full-fat-search, descargar...)
//  GET /puente/vista/wiki.jpg?s=<entrada> | ?cat=<categoria>
//  GET /puente/vista/hola.jpg?u=<usuario de X>  (la invitacion para responderle a alguien en X: /app?hola=<usuario>)
//  GET /puente/vista/articulo.jpg?id=<publicacion>  (una publicacion del Marketplace, con su foto y su precio: mercado.js, articuloVista)
//  GET /puente/vista/pagina/wiki/<entrada>, /puente/vista/pagina/wiki-categorias/<categoria>, /puente/vista/pagina/marketplace
//    (y las mismas con /en adelante, en ingles: /puente/vista/pagina/en/wiki, /puente/vista/pagina/en/marketplace)
//
// Sin sesion: lo que muestran ya es publico (o, en el chat, lo eligio quien comparte el enlace). Si algo
// falla, la imagen es el logo.

const fs = require('fs');
const path = require('path');
const tra = require('./traducciones.js');

let db, log, warn, publicUrl = '', sharp = null;
const W = 1200, H = 630;
const ROSA = '#ee2d6f', FONDO = '#211c1f', FONDO_2 = '#2b2528', BLANCO = '#f2eef0', GRIS = '#a89ca2', TEXTO = '#ddd5d9';
let UPLOADS = '/data/uploads'; // (las pruebas usan otra carpeta)

function setup(ctx) {
  ({ db, log, warn, publicUrl } = ctx);
  publicUrl = String(publicUrl || '').replace(/\/+$/, '');
  if (ctx.uploads) UPLOADS = ctx.uploads;
  try { sharp = require('./vendor/node_modules/sharp'); } catch { warn('vistas: sin sharp, las vistas previas van con el logo'); }
}
const on = () => !!sharp;
const DOMINIO = () => { try { const c = require('./cuenta.js'); return c.on() ? c.dominio() : ''; } catch { return ''; } };

// ── Dibujo ──
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Los emojis de color no estan en la letra del servidor (saldrian como cuadraditos): afuera
const sinEmojis = s => String(s).replace(/\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*/gu, '')
  .replace(/[️‍\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}]/gu, '');
const corto = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };

// Un texto con renglones (Pango): hasta "renglones" renglones del ancho dado; si no entra, se acorta con "…"
// (corte: 'word' no parte las palabras largas; la que no entra se pasa del ancho, y se ve en w)
async function texto(str, { size = 24, color = TEXTO, bold = false, mono = false, width = 1000, renglones = 3, corte = 'word-char' } = {}) {
  str = sinEmojis(str).replace(/\s+/g, ' ').trim();
  if (!str) return null;
  const alto = renglones * size * 1.25 + size * 0.5;
  let n = Math.ceil(renglones * width / (size * 0.52));
  for (let i = 0; i < 6; i++) {
    const t = str.length > n ? str.slice(0, n - 1).trimEnd() + '…' : str;
    const { data, info } = await sharp({ text: { text: `<span foreground="${color}">${esc(t)}</span>`, font: `${mono ? 'DejaVu Sans Mono' : 'DejaVu Sans'}${bold ? ' Bold' : ''} ${size}`,
      width, rgba: true, dpi: 72, wrap: corte } }).png().toBuffer({ resolveWithObject: true });
    if (info.height <= alto || t.length < 8) return { buf: data, w: info.width, h: info.height, size };
    n = Math.floor(Math.min(t.length, n) * 0.85);
  }
  return null;
}
const svg = (w, h, cuerpo) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${cuerpo}</svg>`);
// Foto redonda (o la inicial sobre un color, si no hay foto)
async function avatar(archivo, nombre, s) {
  if (archivo) {
    try {
      return await sharp(archivo).rotate().resize(s, s, { fit: 'cover' }).composite([{ input: svg(s, s, `<circle cx="${s / 2}" cy="${s / 2}" r="${s / 2}"/>`), blend: 'dest-in' }]).png().toBuffer();
    } catch { /* foto rota: la inicial */ }
  }
  const colores = ['#ee2d6f', '#5865f2', '#3ba55d', '#faa61a', '#9b59b6', '#1abc9c', '#e67e22'];
  let k = 0; for (const c of String(nombre)) k = (k * 31 + c.codePointAt(0)) >>> 0;
  const ini = (sinEmojis(nombre).trim()[0] || '?').toUpperCase();
  return sharp(svg(s, s, `<circle cx="${s / 2}" cy="${s / 2}" r="${s / 2}" fill="${colores[k % colores.length]}"/>
    <text x="${s / 2}" y="${s / 2 + s * 0.17}" text-anchor="middle" font-family="DejaVu Sans" font-weight="bold" font-size="${s * 0.46}" fill="#fff">${esc(ini)}</text>`)).png().toBuffer();
}
// Un archivo de /uploads/... (solo los de aca)
function subido(rel) {
  const m = /^\/uploads\/((?:[a-z-]+\/)?[A-Za-z0-9._-]+)$/.exec(String(rel || ''));
  if (!m || m[1].includes('..')) return null;
  const f = path.join(UPLOADS, m[1]);
  return fs.existsSync(f) ? f : null;
}
// La cabecera: el titulo a la izquierda y de donde es a la derecha
function cabecera(titulo, lugar) {
  return `<rect width="${W}" height="${H}" fill="${FONDO}"/>
    <text x="40" y="56" font-family="DejaVu Sans" font-weight="bold" font-size="38" fill="${BLANCO}">${esc(corto(sinEmojis(titulo).trim(), 34))}</text>
    <rect x="40" y="70" width="64" height="4" fill="${ROSA}"/>
    <text x="${W - 40}" y="54" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" fill="${GRIS}">${esc(lugar)}</text>`;
}
const jpg = (base, capas) => sharp(base).composite(capas).jpeg({ quality: 84, mozjpeg: true }).toBuffer();

// Una tarjeta: rotulo, titulo grande, una linea, el texto y, si hay, una foto a la derecha o una lista
async function tarjeta({ lugar, rotulo, titulo, linea, cuerpo, foto, lista, autorFoto, autor }) {
  const capas = [];
  let ancho = W - 80;
  if (foto) {
    try {
      capas.push({ input: await sharp(foto).rotate().resize(400, 470, { fit: 'cover' }).toBuffer(), left: W - 440, top: 120 });
      ancho = W - 80 - 440;
    } catch { /* sin la foto */ }
  }
  let y = 120;
  if (rotulo) { const t = await texto(rotulo.toUpperCase(), { size: 20, color: ROSA, mono: true, width: ancho, renglones: 1 }); if (t) { capas.push({ input: t.buf, left: 40, top: y }); y += t.h + 14; } }
  const tt = await texto(titulo, { size: 46, color: BLANCO, bold: true, width: ancho, renglones: 2 });
  if (tt) { capas.push({ input: tt.buf, left: 40, top: y }); y += tt.h + 16; }
  if (!autor && !linea) y += 8;
  if (autor) {
    let x = 40;
    if (autorFoto !== undefined) { capas.push({ input: await avatar(autorFoto, autor, 40), left: 40, top: y - 4 }); x = 92; }
    const t = await texto(linea ? `${autor} · ${linea}` : autor, { size: 22, color: GRIS, width: ancho - (x - 40), renglones: 1 });
    if (t) { capas.push({ input: t.buf, left: x, top: y + 4 }); y += Math.max(t.h, 36) + 22; }
  } else if (linea) {
    const t = await texto(linea, { size: 22, color: GRIS, width: ancho, renglones: 1 });
    if (t) { capas.push({ input: t.buf, left: 40, top: y }); y += t.h + 22; }
  }
  const resto = Math.floor((H - 40 - y) / (26 * 1.25 + 2));
  if (lista && lista.length) {
    for (const item of lista) {
      if (y > H - 80) break;
      const t = await texto(item, { size: 26, color: TEXTO, width: ancho - 30, renglones: 1 });
      if (!t) continue;
      capas.push({ input: svg(12, 12, `<rect width="12" height="12" fill="${ROSA}"/>`), left: 40, top: y + 10 }, { input: t.buf, left: 70, top: y });
      y += t.h + 14;
    }
  } else if (cuerpo && resto > 0) {
    const t = await texto(cuerpo, { size: 26, color: TEXTO, width: ancho, renglones: Math.min(resto, 7) });
    if (t) capas.push({ input: t.buf, left: 40, top: y });
  }
  return jpg(svg(W, H, cabecera(lugar.titulo, lugar.sitio)), capas);
}

// ── CV Chat ──
// Los canales que ve cualquiera con cuenta (sin candadito): los unicos que se muestran afuera
function canalPublico(code) {
  if (!/^[a-f0-9]{8}$/i.test(String(code || ''))) return null;
  const ch = db.prepare('SELECT * FROM channels WHERE code = ?').get(code);
  if (!ch || ch.is_dm || ch.is_group || ch.is_self_dm || ch.is_nsfw || ch.text_enabled === 0) return null;
  // Los candaditos los guarda CV Chat (accesos.js): no hace falta Discord. Si todavia no se sabe
  // (nada guardado), solo los canales propios de CV Chat que no son privados
  let cerrados = null; try { cerrados = require('./accesos.js').canalesCerrados(); } catch { /* sin accesos */ }
  if (cerrados) { if (cerrados.has(ch.id)) return null; }
  else if (ch.is_private || ch.discord_channel_id) return null;
  return ch;
}
const autorDe = r => (r.webhook_username || r.persona_username || r.display_name || r.username || 'alguien');
// La cara de los anuncios que firma CV Chat (anuncio.js): el icono del servidor (esa direccion lo da achicado: instalable.js)
const CARA_CV = '/puente/icono-192.png';
const iconoCv = () => { try { return subido(db.prepare("SELECT value FROM server_settings WHERE key = 'server_icon'").get().value); } catch { return null; } };
function fotoDe(r) {
  if (r.persona_avatar) return subido(r.persona_avatar);
  if (r.webhook_username) {
    if (r.webhook_avatar === CARA_CV) return iconoCv();
    // Los que vienen de Discord: la copia de su foto que ya hay aca (uploads/discord/avatar-<id>-<hash>.png)
    const m = /\/avatars\/(\d+)\/([a-f0-9_]+)\.\w+/.exec(r.webhook_avatar || '');
    return m ? subido(`/uploads/discord/avatar-${m[1]}-${m[2]}.png`) : null;
  }
  return subido(r.avatar);
}
// Si no hay copia aca, la foto de Discord (su CDN), chica y con tiempo limite; guardada un rato
const DISCORD_FOTO = /^https:\/\/cdn\.discordapp\.com\/(?:avatars|embed\/avatars)\/[\w/.-]+\.(?:png|webp|jpg)(?:\?size=\d+)?$/;
const remotas = new Map();
async function fotoDeChat(r) {
  const f = fotoDe(r);
  if (f || !r.webhook_username || !DISCORD_FOTO.test(r.webhook_avatar || '')) return f;
  const c = remotas.get(r.webhook_avatar);
  if (c && Date.now() - c.at < 6 * 3600e3) return c.buf;
  let buf = null;
  try { const x = await fetch(r.webhook_avatar, { signal: AbortSignal.timeout(4000) }); if (x.ok) { const b = Buffer.from(await x.arrayBuffer()); if (b.length < 2e6) buf = b; } } catch { /* sin foto */ }
  remotas.set(r.webhook_avatar, { at: Date.now(), buf });
  if (remotas.size > 300) remotas.delete(remotas.keys().next().value);
  return buf;
}
const FOTO_RE = /^\/uploads\/(?:[a-z-]+\/)?[A-Za-z0-9._-]+\.(?:png|jpe?g|webp|gif)$/i;
// El texto del mensaje como se lee (sin el markdown, los enlaces cortos) y su foto, si es una foto
const ARCHIVO_RE = /^\[file:([^\]\n]+)\]\((\/uploads\/[^\s|)]+)\|[^)\n]*\)$/;
const VIDEO_RE = /\.(?:mp4|webm|mov|m4v)$/i;
// conRenglones: para la tarjeta de un mensaje solo adentro de la app, deja los renglones y las negritas (**)
function leer(content, conRenglones) {
  let foto = null, video = null;
  const lineas = [];
  for (let l of String(content || '').split('\n')) {
    l = l.trim();
    if (FOTO_RE.test(l)) { if (!foto) foto = l; continue; }
    // Los archivos de Haven "[file:nombre](/uploads/x|tamaño)": el video se muestra, el resto dice que hay un archivo
    const a = ARCHIVO_RE.exec(l);
    if (a) { if (VIDEO_RE.test(a[2])) { if (!video) video = a[2]; lineas.push('[video]'); } else lineas.push('[archivo]'); continue; }
    if (/^spoiler-img:/.test(l)) { lineas.push('[imagen oculta]'); continue; }
    if (/^\/uploads\//.test(l)) { lineas.push('[archivo]'); continue; }
    lineas.push(l.replace(/^>\s?/, ''));
  }
  let t = lineas.join(conRenglones ? '\n' : ' ')
    .replace(/\|\|[^|]*\|\|/g, '▮▮▮')
    .replace(/<a?:(\w+):\d+>/g, ':$1:')
    .replace(/<@!?&?\d+>/g, '@alguien').replace(/<#\d+>/g, '#canal')
    .replace(/<(https?:\/\/[^>\s]+)>/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1')
    .replace(/https?:\/\/[^\s]+/g, u => {
      if (/\.gif(\?|$)|tenor\.com|giphy\.com|klipy\.com/i.test(u)) return '[GIF]';
      if (/\.(png|jpe?g|webp)(\?|$)/i.test(u)) return '[imagen]';
      try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? '/…' : ''); } catch { return u; }
    })
    .replace(conRenglones ? /(__|~~|`)/g : /(\*\*|__|~~|`)/g, '');
  t = conRenglones ? t.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : t.replace(/\s+/g, ' ').trim();
  return { texto: t, foto, video };
}
const hora = s => {
  const d = new Date(String(s).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z'));
  if (isNaN(d)) return '';
  const ar = x => new Date(x.getTime() - 3 * 3600e3); // hora de Argentina
  const a = ar(d), hoy = ar(new Date());
  const hm = `${String(a.getUTCHours()).padStart(2, '0')}:${String(a.getUTCMinutes()).padStart(2, '0')}`;
  const dia = x => Math.floor(x.getTime() / 864e5);
  if (dia(a) === dia(hoy)) return 'hoy ' + hm;
  if (dia(a) === dia(hoy) - 1) return 'ayer ' + hm;
  return `${a.getUTCDate()}/${a.getUTCMonth() + 1}/${a.getUTCFullYear()}`;
};
// La fecha y la hora, sin "hoy" ni "ayer": para la tarjeta de un mensaje solo, que X y WhatsApp guardan varios dias
const fechaHora = s => {
  const d = new Date(String(s).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z'));
  if (isNaN(d)) return '';
  const a = new Date(d.getTime() - 3 * 3600e3); // hora de Argentina
  return `${a.getUTCDate()}/${a.getUTCMonth() + 1}/${a.getUTCFullYear()} ${String(a.getUTCHours()).padStart(2, '0')}:${String(a.getUTCMinutes()).padStart(2, '0')}`;
};
const VISIBLE = "m.nsfw = 0 AND COALESCE(m.burn_seconds, 0) = 0 AND m.destruct_at IS NULL AND m.poll_data IS NULL AND COALESCE(m.is_archived, 0) = 0";
const COLS = 'm.id, m.user_id, m.content, m.created_at, m.thread_id, m.webhook_username, m.webhook_avatar, m.persona_username, m.persona_avatar, u.username, u.display_name, u.avatar';
// Los mensajes del pedacito: los ultimos del canal, o el del enlace con algunos de antes y de despues (en su hilo, si es de un hilo)
function pedacito(ch, msgId, n = 8) {
  const q = (cond, orden, lim, ...args) => db.prepare(`SELECT ${COLS} FROM messages m LEFT JOIN users u ON u.id = m.user_id
    WHERE m.channel_id = ? AND ${VISIBLE} AND ${cond} ORDER BY m.id ${orden} LIMIT ${lim}`).all(ch.id, ...args);
  const t = msgId ? db.prepare(`SELECT ${COLS} FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.id = ? AND m.channel_id = ? AND ${VISIBLE}`).get(Number(msgId) || 0, ch.id) : null;
  if (!t) return { filas: q('m.thread_id IS NULL', 'DESC', n).reverse(), marcado: null };
  const hilo = t.thread_id ? 'm.thread_id = ' + Number(t.thread_id) : 'm.thread_id IS NULL';
  return { filas: [...q(`${hilo} AND m.id < ?`, 'DESC', n - 3, t.id).reverse(), t, ...q(`${hilo} AND m.id > ?`, 'ASC', 2, t.id)], marcado: t.id };
}
// El pedacito para mostrar adentro de la app (aviso.js): sin dibujo, los datos
// (con enIngles, los que ya estan traducidos: chat-en.js)
function pedacitoDatos(ch, msgId, enIngles = false) {
  const { filas, marcado } = pedacito(ch, msgId, msgId ? 5 : 4);
  const en = enIngles ? require('./chat-en.js').enIngles(filas.map(r => r.id)) : new Map();
  return filas.map(r => { const texto = en.get(r.id) || r.content, l = leer(texto); const larga = r.id === marcado ? leer(texto, true).texto : null; return { id: r.id, ...(larga && larga.includes('\n') ? { renglones: larga } : {}), autor: autorDe(r), foto: fotoUrl(r), texto: l.video ? l.texto.replace('[video]', '').replace(/\s+/g, ' ').trim() : l.texto, imagen: l.foto ? publicUrl + l.foto : null, video: l.video ? publicUrl + l.video : null, hora: hora(r.created_at), marcado: r.id === marcado }; });
}
// Los ultimos n mensajes de un canal publico (canalPublico), sin dibujo: la pantalla de entrar (portada.js)
// (con los emojis del club que aparecen en el texto, :cv1: -> su imagen, para dibujarlos como en el chat)
function ultimosDatos(ch, n = 6) {
  return pedacito(ch, null, n).filas.map(r => { const l = leer(r.content); return { id: r.id, autor: autorDe(r), foto: fotoUrl(r), texto: l.texto, emojis: emojisDe(l.texto), imagen: l.foto ? publicUrl + l.foto : null, hora: hora(r.created_at) }; });
}
// Los emojis propios del servidor (custom_emojis) que aparecen en un texto: { nombre: url }
function emojisDe(texto) {
  const out = {};
  const nombres = [...new Set((String(texto || '').match(/:([A-Za-z0-9_]{1,40}):/g) || []).map(x => x.slice(1, -1)))].slice(0, 30);
  if (!nombres.length) return out;
  try {
    const q = db.prepare('SELECT filename FROM custom_emojis WHERE name = ?');
    for (const n of nombres) {
      const r = q.get(n);
      if (r && /^[A-Za-z0-9._\/-]+\.(?:png|gif|webp|jpe?g)$/i.test(r.filename) && !r.filename.includes('..')) out[n] = publicUrl + '/uploads/' + r.filename;
    }
  } catch (err) { warn('vistas: emojis:', err.message); }
  return out;
}
function fotoUrl(r) {
  if (r.webhook_username && r.webhook_avatar === CARA_CV) return publicUrl + CARA_CV;
  const f = fotoDe(r);
  if (f) return publicUrl + '/uploads/' + path.relative(UPLOADS, f).split(path.sep).join('/');
  return r.webhook_username && DISCORD_FOTO.test(r.webhook_avatar || '') ? r.webhook_avatar : null;
}

// ── Un canal, o un mensaje sin foto con los de alrededor ──
// Como se ve el chat: los mensajes ocupan todo el lugar, con la letra mas grande con la que entran, y abajo queda el cuadro para
// escribir, vacio: ahi X pone el titulo del enlace, encima de la imagen, y tapaba el ultimo mensaje (el dueño, 23/12/2026).
// DISENO_CHAT entra en la direccion de la imagen (chatEnlace): al cambiar el dibujo, cambiarlo, asi WhatsApp y X piden la nueva.
const DISENO_CHAT = 'c1';
const LETRAS_CHAT = [41, 38, 35, 32, 30, 28, 26, 24];
// Cuantos mensajes entran: se prueba en este orden, [mensajes, renglones de cada uno, la letra mas chica que se acepta]
const REPARTOS = [[8, 2, 35], [7, 2, 35], [6, 2, 35], [5, 2, 32], [4, 2, 28], [3, 3, 28], [3, 2, 26], [2, 4, 26], [2, 2, 24], [1, 6, 24]];
const momento = r => new Date(r.created_at.replace(' ', 'T') + 'Z').getTime();
// Los seguidos de la misma persona (menos de 7 minutos) van juntos, sin repetir el nombre, como en la app; el del enlace, siempre con el suyo
const sigue = (p, r, marcado) => !!p && autorDe(p) === autorDe(r) && Math.abs(momento(r) - momento(p)) < 7 * 60e3 && r.id !== marcado && p.id !== marcado;
// Los mensajes con esa letra: lo que dice cada uno (ya dibujado), el tamaño de su foto, su alto y la distancia al de arriba.
// hechos guarda lo que ya se dibujo al probar otro reparto. masFoto: cuanto mas alta puede ser la foto
async function medirMensajes(filas, marcado, letra, renglones, hechos, masFoto = 0) {
  const px = n => Math.round(n * letra / 24), ancho = W - 90 - px(72);
  const una = (clave, hacer) => { if (!hechos.has(clave)) hechos.set(clave, hacer()); return hechos.get(clave); };
  return Promise.all(filas.map(async (r, i) => {
    const p = filas[i - 1], l = leer(r.content), suyo = r.id === marcado, reng = suyo ? renglones + 2 : renglones, archivo = l.foto && subido(l.foto);
    const junto = sigue(p, r, marcado);
    const t = l.texto ? await una(`${r.id}:${letra}:${reng}`, () => texto(l.texto, { size: letra, color: TEXTO, width: ancho, renglones: reng })) : null;
    const m = archivo ? await una(archivo, () => medidas(archivo).catch(() => null)) : null; // (null: foto rota)
    const b = { r, junto, suyo, t, yTexto: junto ? 0 : px(34), sep: !p ? 0 : px(junto ? 7 : 20) };
    let h = b.yTexto + (t ? apoyo(t) + px(6) : 0);
    if (m) { const e = Math.min(ancho / m.w, (px(150) + masFoto) / m.h, 2); b.foto = { archivo, w: Math.ceil(m.w * e), h: Math.ceil(m.h * e), y: h + px(4) }; h = b.foto.y + b.foto.h; }
    return { ...b, h: Math.max(h, junto ? 0 : px(55)) };
  }));
}
const altoDe = l => l.reduce((n, b) => n + b.h + b.sep, 0);
async function chatJpg(code, msgId) {
  const ch = canalPublico(code);
  if (!ch) return null;
  const { filas: todas, marcado } = pedacito(ch, msgId);
  // Los que solo tienen emojis no van: quedaria el nombre sin nada abajo
  const filas = todas.filter(r => { const l = leer(r.content); return r.id === marcado || sinEmojis(l.texto).trim() || (l.foto && subido(l.foto)); });
  if (!filas.length) return null;
  // El del enlace, o lo ultimo del canal, tiene una foto: el solo, con la foto grande (si es muy chica o esta rota, con los demas)
  const i = marcado ? filas.findIndex(r => r.id === marcado) : filas.length - 1, suya = subido(leer(filas[i].content).foto);
  if (suya) { try { const b = await mensajeFotoJpg(ch, filas[i], suya); if (b) return b; } catch (err) { warn('vistas: mensaje con foto:', err.message); } }
  // k mensajes seguidos: los ultimos, o el del enlace con uno de despues y los demas de antes
  const seguidos = k => { const fin = Math.min(filas.length, Math.max(i + (k > 2 ? 2 : 1), k)); return filas.slice(Math.max(0, fin - k), fin); };
  const ARRIBA = 100, ALTO = H - ABAJO_TEMA - ARRIBA, hechos = new Map();
  let l = [], letra = 24, probar = null;
  buscar: for (const [k, renglones, minima] of REPARTOS) for (letra of LETRAS_CHAT) {
    if (letra < minima) break;
    const f = seguidos(k);
    if (f.reduce((n, r, j) => n + (sigue(f[j - 1], r, marcado) ? 31 : 78), -20) * letra / 24 > ALTO + 10) continue; // ni con un renglon cada uno
    probar = masFoto => medirMensajes(f, marcado, letra, renglones, hechos, masFoto);
    if (altoDe(l = await probar()) <= ALTO) break buscar;
  }
  // Lo que sobra: a la foto, si hay, y si no, repartido entre los mensajes
  const fotos = l.filter(b => b.foto).length;
  if (fotos && altoDe(l) < ALTO) l = await probar(Math.floor((ALTO - altoDe(l)) / fotos));
  const px = n => Math.round(n * letra / 24), x0 = 40 + px(72), sobra = Math.max(0, ALTO - altoDe(l)), cortes = l.slice(1).filter(b => !b.junto).length;
  const aire = cortes ? Math.min(Math.floor(sobra / cortes), 40) : 0;
  let y = ARRIBA + Math.floor((sobra - aire * cortes) / 2);
  const capas = [];
  for (const [n, b] of l.entries()) {
    y += b.sep + (n && !b.junto ? aire : 0);
    if (b.suyo) capas.push({ input: svg(W, b.h + 20, `<rect width="${W}" height="${b.h + 20}" fill="#3a2a31"/><rect width="6" height="${b.h + 20}" fill="${ROSA}"/>`), left: 0, top: y - 10 });
    if (!b.junto) {
      const autor = autorDe(b.r), nom = await texto(autor, { size: letra, color: BLANCO, bold: true, width: 640, renglones: 1 }), hr = await texto(hora(b.r.created_at), { size: px(18), color: GRIS, width: 300, renglones: 1 });
      capas.push({ input: await avatar(await fotoDeChat(b.r), autor, px(52)), left: 40, top: y + px(3) });
      // (la imagen de un texto empieza donde empieza su letra mas alta: "agus" quedaria mas arriba que la hora)
      if (nom) capas.push({ input: nom.buf, left: x0, top: y + (/^[acegm-su-z\s.,_-]+$/.test(autor) ? px(4.6) : 0) });
      if (hr) capas.push({ input: hr.buf, left: x0 + (nom ? nom.w + px(14) : 0), top: y + px(5) });
    }
    if (b.t) capas.push({ input: b.t.buf, left: x0, top: y + b.yTexto });
    if (b.foto) { try { capas.push({ input: await sharp(b.foto.archivo).rotate().resize(b.foto.w, b.foto.h, { fit: 'fill' }).png().toBuffer(), left: x0, top: y + b.foto.y }); } catch { /* foto rota */ } }
    y += b.h;
  }
  // El cuadro para escribir. Lo que dice va bien apagado: el titulo de X queda justo encima
  const cuadro = `<rect x="24" y="538" width="${W - 48}" height="78" rx="22" fill="${FONDO_2}"/>
    <text x="50" y="586" font-family="DejaVu Sans" font-size="23" fill="#7d7278">Escribí un mensaje…</text>
    <circle cx="${W - 64}" cy="577" r="28" fill="${ROSA}"/><path transform="translate(${W - 79} 562) scale(1.25)" fill="#fff" d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>`;
  return jpg(svg(W, H, cabecera('# ' + ch.name, 'CV Chat · ' + (DOMINIO() || 'circulovicioso.club')) + cuadro), capas);
}
// Para la pagina de la app (vincular.js, shareTags): titulo, descripcion e imagen de un enlace a un canal o mensaje
function chatEnlace(code, msgId) {
  const ch = canalPublico(code);
  if (!ch || !sharp) return null;
  const { filas, marcado } = pedacito(ch, msgId, 4);
  if (!filas.length) return null;
  const m = filas.find(r => r.id === marcado);
  const desc = m ? `${autorDe(m)}: ${leer(m.content).texto || '[imagen]'}` : filas.slice(-3).map(r => `${autorDe(r)}: ${leer(r.content).texto || '[imagen]'}`).join(' · ');
  const ult = filas[filas.length - 1].id;
  return { title: `#${ch.name}`, desc: corto(sinEmojis(desc), 300), image: `/puente/vista/chat.jpg?c=${ch.code}${m ? '&m=' + m.id : ''}&v=${ult}${leer((m || filas[filas.length - 1]).content).foto ? DISENO_FOTO : DISENO_CHAT}` };
}

// ── La web ──
const PAGINAS = { inicio: '/', wiki: '/wiki', 'full-fat-search': '/full-fat-search', descargar: '/descargar', legal: '/legal', 'borrar-cuenta': '/borrar-cuenta', 'seguridad-infantil': '/seguridad-infantil' };
const paginaCache = new Map();
// El HTML de una pagina de la web (guardado 10 minutos). La del Marketplace no se puede leer en <dominio>/marketplace.html:
// esa direccion lleva a marketplace.<dominio>, que la arma el chat. Se le pide a ese dominio con ?plantilla=1: el chat
// contesta 502 (handle, mas abajo) y su Caddy da la pagina de la web tal cual, igual que cuando el chat no contesta.
// (Desde que tiene su dominio, el 3/11/2026, hasta el 22/12/2026 fallaba con "web 301" y salia siempre la pagina sin armar)
const direccionDe = (ruta) => (ruta === '/marketplace.html' ? require('./mercado.js').MK() + '/?plantilla=1' : `https://${DOMINIO()}${ruta}`);
async function html(ruta) {
  const c = paginaCache.get(ruta);
  if (c && Date.now() - c.at < 10 * 60e3) return c.t;
  const r = await fetch(direccionDe(ruta), { signal: AbortSignal.timeout(8000), redirect: 'manual' });
  if (!r.ok) throw new Error('web ' + r.status);
  const t = await r.text();
  paginaCache.set(ruta, { at: Date.now(), t });
  return t;
}
// La de la web en ingles (/en/..., armar.js); si no esta, la de castellano con el idioma puesto
async function plantilla(ruta, en) {
  if (!en) return html(ruta);
  try { return await html('/en' + ruta); } catch { return (await html(ruta)).replace('<html lang="es"', '<html lang="en"'); }
}
const deHtml = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const lugarWeb = () => ({ titulo: 'Círculo Vicioso', sitio: DOMINIO() || 'circulovicioso.club' });
async function webJpg(pagina) {
  const en = pagina.startsWith('en/'), p = en ? pagina.slice(3) : pagina, L = (es, ing) => (en ? ing : es);
  if (!Object.prototype.hasOwnProperty.call(PAGINAS, p) || !DOMINIO()) return null;
  const t = await html((en ? '/en' : '') + PAGINAS[p]);
  const meta = (deHtml((/<meta name="description" content="([^"]*)"/.exec(t) || [])[1]));
  const h1 = deHtml((/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(t) || [])[1]);
  const titulo = deHtml((/<title>([\s\S]*?)<\/title>/.exec(t) || [])[1]).replace(/ - Círculo Vicioso Club$/, '');
  if (p === 'wiki') {
    const ult = db.prepare("SELECT titulo, categoria FROM puente_wiki WHERE estado = 'publicada' ORDER BY actualizada DESC LIMIT 5").all();
    return tarjeta({ lugar: lugarWeb(), rotulo: 'la wiki del club', titulo: 'Wiki de Círculo Vicioso', linea: meta, lista: ult.map(r => r.titulo + (r.categoria ? ` (${r.categoria})` : '')) });
  }
  if (p === 'inicio') {
    let foto = null;
    try { const r = await fetch(`https://${DOMINIO()}/images/rabbit.png`, { signal: AbortSignal.timeout(5000) }); if (r.ok) foto = Buffer.from(await r.arrayBuffer()); } catch { /* sin el conejo */ }
    return tarjeta({ lugar: lugarWeb(), rotulo: L('el club', 'the club'), titulo: h1 || titulo, cuerpo: meta, foto, lista: en ? ['Chat, forum and games: CV Chat', 'Full Fat Search: everything said on the show', "The club's wiki and Marketplace"] : ['El chat, el foro y los juegos: CV Chat', 'Full Fat Search: lo que se dijo en el programa', 'La wiki y el Marketplace del club'] });
  }
  return tarjeta({ lugar: lugarWeb(), rotulo: titulo, titulo: h1 || titulo, cuerpo: meta });
}
// La wiki: una entrada o una categoria
const sinMarkdown = s => String(s || '').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^#+\s*/gm, '').replace(/(\*\*|__|~~|`|^>\s?)/gm, '')
  .replace(/(^|[\s("])[*_]([^*_\n]+)[*_](?=[\s)".,;:!?]|$)/g, '$1$2').replace(/\s+/g, ' ').trim();
const slugify = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
function wikiEntrada(slug) { return db.prepare("SELECT * FROM puente_wiki WHERE slug = ? AND estado = 'publicada'").get(String(slug || '')) || null; }
function wikiCategoria(cs) {
  const filas = db.prepare("SELECT slug, titulo, categoria FROM puente_wiki WHERE estado = 'publicada' AND categoria IS NOT NULL ORDER BY titulo COLLATE NOCASE").all().filter(r => slugify(r.categoria) === cs);
  return filas.length ? { nombre: filas[0].categoria, entradas: filas } : null;
}
function wikiFoto(w) {
  if (!w.imagen) return null;
  const f = path.join(path.dirname(process.env.PUENTE_ADJUNTOS_DIR || '/data/uploads/discord'), 'wiki', path.basename(String(w.imagen).split('?')[0]));
  return fs.existsSync(f) ? f : null;
}
async function wikiJpg(slug, cat) {
  if (slug) {
    const w = wikiEntrada(slug);
    if (!w) return null;
    return tarjeta({ lugar: lugarWeb(), rotulo: 'wiki' + (w.categoria ? ' · ' + w.categoria : ''), titulo: w.titulo, cuerpo: sinMarkdown(w.contenido), foto: wikiFoto(w) });
  }
  const c = wikiCategoria(cat);
  if (!c) return null;
  return tarjeta({ lugar: lugarWeb(), rotulo: 'wiki · categoría', titulo: c.nombre, linea: `${c.entradas.length} ${c.entradas.length === 1 ? 'entrada' : 'entradas'}`, lista: c.entradas.map(r => r.titulo) });
}
// wiki.html con el titulo, la descripcion y la imagen de esa entrada o categoria
async function wikiPagina(req, ruta, q) {
  const en = /^\/en(?=\/)/.test(ruta), suya = en ? ruta.slice(3) : ruta;
  // (escribir, el historial, buscar...: las dibuja el navegador, y no son para los buscadores)
  const especial = ['aportar', 'revisar', 'pendientes', 'cambios', 'todas', 'buscar', 'editar', 'historial', 'version'].some(k => q.has(k));
  const wiki = require('./wiki.js'), p = wiki.paginaArmada(suya, en, wiki.yoDe(req)) || { falta: true };
  let t = (await plantilla('/wiki.html', en)).replace(/<link rel="(?:canonical|alternate)" [^>]*>\n/g, '');
  const sitio = `https://${DOMINIO()}`, es = sitio + suya.replace(/\/$/, ''), ing = sitio + '/en' + suya.replace(/\/$/, '');
  const meta = (k, attr, v) => { const re = new RegExp(`<meta ${attr}="${k}" content="[^"]*">`); const tag = `<meta ${attr}="${k}" content="${esc(v)}">`; t = re.test(t) ? t.replace(re, () => tag) : t.replace('</head>', () => tag + '\n</head>'); };
  const aLaCabeza = x => { t = t.replace('</head>', () => x + '\n</head>'); };
  const nombre = 'Wiki - Círculo Vicioso Club';
  if (p.titulo) { t = t.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(p.titulo)} - ${nombre}</title>`); meta('og:title', 'property', `${p.titulo} - ${nombre}`); }
  if (p.desc) { meta('description', 'name', p.desc); meta('og:description', 'property', p.desc); }
  if (p.imagen) { meta('og:image', 'property', publicUrl + p.imagen); meta('og:image:width', 'property', '1200'); meta('og:image:height', 'property', '630'); }
  const hayIngles = !p.falta && (p.lista || en);
  t = t.replace(/(<html lang="[a-z]+")(?: data-otro="[^"]*")?/, (_, x) => `${x} data-otro="${esc((en ? es : ing) + (String(q) ? '?' + q : ''))}"`);
  if (p.falta || especial || (en && !p.lista)) aLaCabeza('<meta name="robots" content="noindex">');
  else {
    aLaCabeza(`<link rel="canonical" href="${esc(en ? ing : es)}">`);
    if (hayIngles) aLaCabeza(tra.enlacesDeIdioma(es, ing));
    for (const d of p.datos) aLaCabeza(`<script type="application/ld+json">${JSON.stringify(d).replace(/</g, '\\u003c')}</script>`);
  }
  if (p.cuerpo && !especial) t = t.replace(/<div id="wiki">[\s\S]*?<\/div>\n(?:<noscript>[\s\S]*?<\/noscript>)?/, () => `<div id="wiki">${p.cuerpo}</div>`);
  return { html: t, estado: p.falta && !especial ? 404 : 200, en, otra: p.falta ? null : en ? es : ing, lista: !!p.lista };
}

// ── Una foto grande a la derecha y, a la izquierda, lo que dice ──
// Un mensaje del chat con foto y una publicacion del Marketplace (las eligio el dueño, 22/12/2026). Lo que importa del texto
// termina antes de ABAJO_TEMA: abajo a la izquierda X pone el titulo del enlace, encima de la imagen. Por eso ahi no va nada (el
// dominio y "CV Chat" ya los ponen X, WhatsApp y Telegram con el enlace).
// DISENO_FOTO entra en la direccion de las dos imagenes (chatEnlace y mercado.js, articuloVista): al cambiar el dibujo,
// cambiarlo, asi WhatsApp y X piden la nueva en vez de la que tienen guardada.
const DISENO_FOTO = 'f1';
// El ancho y el alto de una foto como se ve (la sacada con el celular girado, ya derecha; de un GIF, los de un cuadro)
async function medidas(archivo) { const m = await sharp(archivo).metadata(), h = m.pageHeight || m.height; return m.orientation >= 5 ? { w: h, h: m.width } : { w: m.width, h }; }
// La foto entera: la cuadrada o la parada, de arriba a abajo contra el borde (de una muy larga, como una captura de varias
// pantallas, el principio); la ancha, con margen y las puntas redondeadas. Devuelve la capa y el ancho que queda para el texto
async function fotoGrande(archivo, minimo = 0) {
  const { w, h } = await medidas(archivo);
  if (!w || !h || Math.max(w, h) < minimo) return null;
  const r = w / h, alBorde = r <= 1.05, larga = r < 0.45;
  const { data, info } = await sharp(archivo).rotate()
    .resize(...(larga ? [Math.round(H * 0.45), H, { fit: 'cover', position: 'top' }] : alBorde ? [660, H, { fit: 'inside' }] : [720, H - 60, { fit: 'inside' }]))
    .flatten({ background: FONDO_2 }).png().toBuffer({ resolveWithObject: true });
  const left = W - info.width - (alBorde ? 0 : 30);
  const input = alBorde ? data : await sharp(data).composite([{ input: svg(info.width, info.height, `<rect width="${info.width}" height="${info.height}" rx="16"/>`), blend: 'dest-in' }]).png().toBuffer();
  return { capa: { input, left, top: Math.round((H - info.height) / 2) }, ancho: left - 72 };
}
// El texto con la letra mas grande (de los tamaños dados, de mayor a menor) con la que entra entero en ese ancho y ese alto, sin
// partir palabras; si no entra ni con la mas chica, con esa, las primeras palabras que entran y "…"
async function queEntre(str, tamanos, alto, op) {
  str = sinEmojis(str).replace(/\s+/g, ' ').trim();
  const cabe = size => Math.ceil((op.width / size) * (alto / size) * 2.5); // letras, por arriba: para no dibujar de gusto
  for (const size of tamanos) {
    if (str.length > cabe(size)) continue;
    const t = await texto(str, { ...op, size, renglones: 60, corte: 'word' });
    if (!t || (t.h <= alto && t.w <= op.width)) return t;
  }
  const size = tamanos[tamanos.length - 1], corto = str.slice(0, cabe(size)), palabras = corto.split(' ');
  let mejor = null;
  for (let a = 1, b = palabras.length; a <= b;) {
    const k = (a + b) >> 1, entero = k === palabras.length && corto === str; // (entero, pero con una palabra que hubo que partir)
    const t = await texto(entero ? str : palabras.slice(0, k).join(' ').replace(/[\s.,;:…-]+$/, '') + '…', { ...op, size, renglones: 60 });
    if (t && t.h <= alto) { mejor = t; a = k + 1; } else b = k - 1;
  }
  return mejor || texto(str, { ...op, size, renglones: Math.max(1, Math.floor(alto / (size * 1.25))) });
}
// Donde apoya el ultimo renglon (el alto de la imagen cambia si abajo hay una "p" o una "g"): asi lo que sigue queda siempre a la
// misma distancia. 0.75 y 1.164 son, en esta letra, el alto de una mayuscula y el de un renglon
const apoyo = t => Math.round((Math.round((t.h - 0.85 * t.size) / (1.164 * t.size)) * 1.164 + 0.75) * t.size);
const TOPE_FOTO = () => H - ABAJO_TEMA;
// Un mensaje con foto: el canal, quien lo escribio, cuando y lo que dice
async function mensajeFotoJpg(ch, r, archivo) {
  const foto = await fotoGrande(archivo, 320); // (un dibujito, agrandado, se veria mal)
  if (!foto) return null;
  const capas = [foto.capa], autor = autorDe(r), { ancho } = foto;
  const poner = (t, left, top) => { if (t) capas.push({ input: t.buf, left, top }); };
  poner(await queEntre('# ' + ch.name, [38, 34, 30, 26], 48, { color: BLANCO, bold: true, width: ancho }), 40, 40);
  let y = 150;
  capas.push({ input: await avatar(await fotoDeChat(r), autor, 60), left: 40, top: y });
  poner(await queEntre(autor, [28, 24, 21], 38, { color: BLANCO, bold: true, width: ancho - 78 }), 118, y + 2);
  poner(await texto(fechaHora(r.created_at), { size: 20, color: GRIS, width: ancho - 78, renglones: 1 }), 118, y + 36);
  y += 84;
  poner(await queEntre(leer(r.content).texto, [40, 35, 30, 26], TOPE_FOTO() - y, { color: TEXTO, width: ancho }), 40, y);
  return jpg(svg(W, H, `<rect width="${W}" height="${H}" fill="${FONDO}"/><rect x="40" y="96" width="64" height="4" fill="${ROSA}"/>`), capas);
}
// Una publicacion del Marketplace: el precio bien grande, el nombre y, chico, la zona y el estado. d = mercado.js, articuloVista
async function articuloJpg(d) {
  const foto = await fotoGrande(d.foto), capas = [foto.capa], { ancho } = foto;
  const poner = (t, top) => { if (t) capas.push({ input: t.buf, left: 40, top }); return t ? top + apoyo(t) : top; };
  poner(await texto('CV Marketplace', { size: 34, color: BLANCO, bold: true, width: ancho, renglones: 1 }), 40);
  let precio = null;
  for (const size of [92, 80, 70, 60, 50, 42, 36, 30]) { precio = await texto(d.precio, { size, color: d.apagada ? GRIS : ROSA, bold: true, width: 2000, renglones: 1 }); if (!precio || precio.w <= ancho) break; }
  let y = poner(precio, 132) + 42;
  const linea = d.linea ? await queEntre(d.linea, [27, 24, 21], 36, { color: GRIS, width: ancho }) : null;
  y = poner(await queEntre(d.titulo, [48, 42, 36, 32, 28], Math.min(TOPE_FOTO() - y - (linea ? linea.h + 36 : 0), 200), { color: BLANCO, bold: true, width: ancho }), y);
  poner(linea, y + 36);
  return jpg(svg(W, H, `<rect width="${W}" height="${H}" fill="${FONDO}"/><rect x="40" y="92" width="64" height="4" fill="${ROSA}"/>`), capas);
}

// ── Pedidos ──
const hechas = new Map(); // clave -> { at, buf | promesa }
const DURA = 10 * 60e3;
function guardada(clave, hacer) {
  const c = hechas.get(clave);
  if (c && Date.now() - c.at < DURA) return c.p;
  const p = hacer().catch(err => { warn('vistas:', clave, err.message); return null; });
  hechas.set(clave, { at: Date.now(), p });
  if (hechas.size > 300) hechas.delete(hechas.keys().next().value);
  return p;
}
// ── La invitacion para alguien de X (/app?hola=<usuario>): "Che @usuario, sumá PESO NETO al club" con su foto de perfil
// pasada a puntitos, en el lugar del conejo de la insignia del club. La foto es la publica de su perfil (la
// da unavatar.io); se guarda una semana en el disco para no pedirla de nuevo. Sin foto (o si no existe), la inicial
const usuarioX = (s) => (/^@?([A-Za-z0-9_]{1,15})$/.exec(String(s || '').trim()) || [])[1] || null;
const HOLA_DIR = path.join(path.dirname(UPLOADS), 'puente-hola');
async function fotoX(u) {
  const f = path.join(HOLA_DIR, u.toLowerCase() + '.img');
  try { const st = fs.statSync(f); if (Date.now() - st.mtimeMs < 7 * 24 * 3600e3) return st.size ? fs.readFileSync(f) : null; } catch { /* no estaba */ }
  let buf = null, seguro = false;
  try {
    const r = await fetch(`https://unavatar.io/x/${encodeURIComponent(u)}?fallback=false`, { signal: AbortSignal.timeout(7000) });
    if (r.ok && /^image\//.test(r.headers.get('content-type') || '')) { const b = Buffer.from(await r.arrayBuffer()); if (b.length < 3e6) buf = b; seguro = true; } else if (r.status === 404) seguro = true;
  } catch { /* no contesto: sin foto, y se prueba de nuevo la proxima */ }
  // (se guarda la foto, o que no tiene: un archivo vacio; si el servicio fallo, no se guarda nada)
  if (seguro) { try { fs.mkdirSync(HOLA_DIR, { recursive: true }); fs.writeFileSync(f, buf || Buffer.alloc(0)); } catch { /* sin disco: igual anda */ } }
  return buf;
}
// La foto en puntitos de dos colores (tramado ordenado de 8x8), agrandada sin suavizar; redonda: afuera del
// circulo, transparente
const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const umbral = (x, y) => (BAYER[(y % 8) * 8 + (x % 8)] + 0.5) * 4;
async function puntitos(foto, lado, redonda) {
  const N = 112;
  const { data } = await sharp(foto).rotate().resize(N, N, { fit: 'cover' }).flatten({ background: '#ffffff' }).grayscale().normalize().raw().toBuffer({ resolveWithObject: true });
  const claro = hex(BLANCO), oscuro = hex(FONDO), out = Buffer.alloc(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x, c = data[k] > umbral(x, y) ? claro : oscuro;
    out[k * 4] = c[0]; out[k * 4 + 1] = c[1]; out[k * 4 + 2] = c[2];
    out[k * 4 + 3] = !redonda || Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) <= N / 2 ? 255 : 0;
  }
  return sharp(out, { raw: { width: N, height: N, channels: 4 } }).resize(lado, lado, { kernel: 'nearest' }).png().toBuffer();
}
// La insignia del club (web/logo-carga.png) en puntitos. hueco: un radio (0 a 1) adentro del cual no queda nada (ahi va
// la foto: el conejo, la pastilla y las rayas del medio se van, quedan las letras y las estrellitas). suave: solo lo
// claro, de un color apagado y sin fondo (para la textura de atras)
const INSIGNIA = path.join(__dirname, 'web', 'logo-carga.png');
async function insigniaPuntos(N, lado, { hueco = 0, suave = null } = {}) {
  const { data } = await sharp(INSIGNIA).resize(N, N, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const cR = hex(ROSA), cC = hex(suave || BLANCO), cO = hex(FONDO), out = Buffer.alloc(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x, r = data[k * 4], g = data[k * 4 + 1], b = data[k * 4 + 2], a = data[k * 4 + 3];
    if (a < 128) continue;
    const dentro = Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) / (N / 2);
    const esRosa = r > 150 && g < 120 && r - g > 80;
    // (en el hueco no queda nada; la pastilla y las rayas rosas, tampoco: son parte del conejo)
    // (y los dos pedacitos del conejo que quedan afuera del hueco: el brillo de la pastilla y la punta de la pata)
    const resto = hueco && ((x / N > 0.75 && x / N < 0.93 && y / N > 0.44 && y / N < 0.58) || (x / N > 0.23 && x / N < 0.34 && y / N > 0.66 && y / N < 0.82));
    if (dentro < hueco || resto || (hueco && esRosa)) { if (!suave && dentro < 1) { out[k * 4] = cO[0]; out[k * 4 + 1] = cO[1]; out[k * 4 + 2] = cO[2]; out[k * 4 + 3] = 255; } continue; }
    const lum = 0.3 * r + 0.59 * g + 0.11 * b, l2 = lum < 70 ? 0 : lum > 200 ? 255 : (lum - 70) * 255 / 130;
    let c = null;
    if (esRosa) c = lum + 60 > umbral(x, y) ? (suave ? cC : cR) : (suave ? null : cO);
    else c = l2 > umbral(x, y) ? cC : (suave ? null : cO);
    if (!c) continue;
    out[k * 4] = c[0]; out[k * 4 + 1] = c[1]; out[k * 4 + 2] = c[2]; out[k * 4 + 3] = 255;
  }
  return sharp(out, { raw: { width: N, height: N, channels: 4 } }).resize(lado, lado, { kernel: 'nearest' }).png().toBuffer();
}
// Un texto con partes de distinto color (Pango): [[texto, color], ...] en un renglon
async function renglon(partes, size, width) {
  const t = partes.map(([x, c]) => `<span foreground="${c}">${esc(sinEmojis(x))}</span>`).join('');
  const { data, info } = await sharp({ text: { text: t, font: `DejaVu Sans Bold ${size}`, width, rgba: true, dpi: 72, wrap: 'word' } }).png().toBuffer({ resolveWithObject: true });
  return { buf: data, h: info.height };
}
const TAPA_CHAT = path.join(__dirname, 'web', 'tapas', 'chat.jpg');
async function fotoRedonda(buf, lado) {
  const mask = svg(lado, lado, `<circle cx="${lado / 2}" cy="${lado / 2}" r="${lado / 2}" fill="#fff"/>`);
  return sharp(buf).rotate().resize(lado, lado, { fit: 'cover' }).ensureAlpha()
    .composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
}
async function holaJpg(u) {
  const foto = await fotoX(u);
  const bgOscuro = '#15161b';
  const base = fs.existsSync(TAPA_CHAT)
    ? await sharp(TAPA_CHAT).resize(W, H, { fit: 'cover' }).png().toBuffer()
    : svg(W, H, `<rect width="${W}" height="${H}" fill="${bgOscuro}"/>`);
  const capas = [];
  // Cubrimos con degradé suave el lado izquierdo de chat.jpg para conservar intacto el brillo y la ventana 3D a la derecha
  capas.push({
    input: svg(W, H, `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${bgOscuro}" stop-opacity="1"/>
      <stop offset="38%" stop-color="${bgOscuro}" stop-opacity="1"/>
      <stop offset="44%" stop-color="${bgOscuro}" stop-opacity="0"/>
    </linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>`),
    left: 0, top: 0,
  });
  // Arriba a la izquierda: insignia del club × foto circular del usuario de X con anillo rosa y puntito verde
  const S = 94, yTop = 36, xLogo = 48, xAv = 188;
  try {
    const logoCirc = await sharp(INSIGNIA).resize(S, S, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    capas.push({ input: logoCirc, left: xLogo, top: yTop });
  } catch (err) { warn('vistas: hola: logo:', err.message); }
  capas.push({
    input: svg(46, S, `<text x="23" y="${Math.round(S * 0.62)}" text-anchor="middle" font-family="DejaVu Sans" font-weight="bold" font-size="30" fill="${ROSA}">×</text>`),
    left: xLogo + S, top: yTop,
  });
  let conFoto = false;
  if (foto) {
    try { capas.push({ input: await fotoRedonda(foto, S), left: xAv, top: yTop }); conFoto = true; }
    catch { /* foto rota: inicial */ }
  }
  if (!conFoto) capas.push({ input: await avatar(null, u, S), left: xAv, top: yTop });
  capas.push({
    input: svg(S + 16, S + 16, `<circle cx="${S / 2 + 8}" cy="${S / 2 + 8}" r="${S / 2 + 3}" fill="none" stroke="${ROSA}" stroke-width="4.5"/>
      <circle cx="${S - 4}" cy="${S - 4}" r="11" fill="#23a55a" stroke="${bgOscuro}" stroke-width="4"/>`),
    left: xAv - 8, top: yTop - 8,
  });
  // Saludo grande y limpio a la izquierda (todo arriba de y=525 para que X en celular no tape nada abajo)
  let y = 152;
  const tamU = u.length > 13 ? 34 : u.length > 10 ? 40 : 48;
  for (const [partes, size] of [
    [[['Che', '#ffffff']], 46],
    [[['@' + u + ',', ROSA]], tamU],
    [[['sumá ', '#ffffff'], ['PESO NETO', ROSA]], 40],
    [[['en CV Chat.', '#ffffff']], 40],
  ]) {
    try { const r = await renglon(partes, size, 455); capas.push({ input: r.buf, left: 48, top: y }); y += r.h + 6; } catch { /* sigue */ }
  }
  const cuerpo = await texto('El chat, foro, juegos y Marketplace de Círculo Vicioso.', { size: 19, color: '#a8adb8', width: 430, renglones: 2 });
  if (cuerpo) { const top = Math.min(y + 8, 438 - cuerpo.h); capas.push({ input: cuerpo.buf, left: 48, top }); y = top + cuerpo.h; }
  const yb = Math.min(y + 18, 462);
  capas.push({
    input: svg(460, 64, `<rect x="0" y="0" width="420" height="54" rx="27" fill="${ROSA}"/>
      <text x="210" y="35" text-anchor="middle" font-family="DejaVu Sans" font-weight="bold" font-size="21" fill="#ffffff">Entrá y sumá PESO NETO →</text>`),
    left: 48, top: yb,
  });
  return jpg(base, capas);
}
// para vincular.js: las etiquetas de /app?hola=<usuario>
function holaEnlace(s) {
  const u = usuarioX(s);
  return u ? { usuario: u, title: `Che @${u}, sumá PESO NETO al club`, desc: 'El chat, el foro, los juegos y el Marketplace del club, todo en un lugar. Entrá y creá tu cuenta.', image: '/puente/vista/hola.jpg?u=' + encodeURIComponent(u) + '&v=2' } : null;
}
const lugarChat = () => 'chat.' + (DOMINIO() || 'circulovicioso.club');

async function handle(req, res, p, u, h) {
  // (HEAD tambien: algunos lectores de vistas previas preguntan primero; Node no manda el cuerpo)
  if (!p.startsWith('/puente/vista/') || (req.method !== 'GET' && req.method !== 'HEAD')) return false;
  const q = u.searchParams;
  // El Marketplace de la web, ya escrito (mercado.js, paginaWeb): una publicacion (?id=) o la lista
  if (p === '/puente/vista/pagina/marketplace' || p === '/puente/vista/pagina/en/marketplace') {
    if (q.has('plantilla')) return h.send(res, 502, 'text/plain', 'La pagina tal cual, sin armar'); // (html, mas arriba)
    const mk = require('./mercado.js'), en = p.includes('/en/'), id = /^\d+$/.test(q.get('id') || '') ? q.get('id') : null;
    if (tra.alSuyo(req, res, { actual: en ? 'en' : 'es', otra: mk.MK() + (en ? '/' : '/en'), lista: !id || mk.listaEn(id), q })) return;
    let t;
    try { t = mk.paginaWeb(await plantilla('/marketplace.html', en), q, en); } catch (err) { warn('vistas: marketplace:', err.message); return h.send(res, 502, 'text/plain', 'La web no contestó'); }
    return h.send(res, 200, 'text/html', t, { 'Cache-Control': 'no-cache', Vary: 'Accept-Language, Cookie', 'Content-Language': en ? 'en' : 'es' });
  }
  // El mapa del sitio de la web (robots.txt lo nombra; el Caddy principal manda /sitemap.xml aca): las
  // paginas y la wiki (entradas y categorias). El del Marketplace (su propio dominio, marketplace.<dominio>,
  // que lo manda a /puente/vista/sitemap-marketplace.xml): la pagina y las publicaciones activas
  if (p === '/puente/vista/sitemap-marketplace.xml') {
    const mk = require('./mercado.js');
    const urls = [{ loc: mk.MK() + '/' }, { loc: mk.MK() + '/en' }];
    try { urls.push(...mk.paraMapa(), ...mk.paraMapa(true)); } catch { /* sin el Marketplace */ }
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
      + urls.map(r => `  <url><loc>${esc(r.loc)}</loc>${r.lastmod ? `<lastmod>${r.lastmod}</lastmod>` : ''}</url>`).join('\n') + '\n</urlset>\n';
    return h.send(res, 200, 'application/xml', xml, { 'Cache-Control': 'public, max-age=3600' });
  }
  if (p === '/puente/vista/sitemap.xml') {
    const sitio = 'https://' + (DOMINIO() || 'circulovicioso.club');
    // (cada una con su direccion en los dos idiomas; las de la wiki, en ingles cuando ya estan traducidas. El podcast en
    // castellano tiene su propio dominio)
    const urls = [...Object.values(PAGINAS), '/economia'].flatMap(r => [{ loc: sitio + r }, { loc: sitio + '/en' + r }]).concat({ loc: sitio + '/en/podcast' });
    try {
      for (const w of require('./wiki.js').paraMapa()) {
        const lastmod = w.cambio ? new Date(w.cambio).toISOString().slice(0, 10) : '';
        urls.push({ loc: sitio + w.ruta, lastmod }, ...(w.en ? [{ loc: sitio + '/en' + w.ruta, lastmod }] : []));
      }
    } catch (err) { warn('vistas: mapa: la wiki:', err.message); }
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
      + urls.map(r => `  <url><loc>${esc(r.loc)}</loc>${r.lastmod ? `<lastmod>${r.lastmod}</lastmod>` : ''}</url>`).join('\n') + '\n</urlset>\n';
    return h.send(res, 200, 'application/xml', xml, { 'Cache-Control': 'public, max-age=3600' });
  }
  if (p.startsWith('/puente/vista/pagina/')) {
    let r;
    try { r = await wikiPagina(req, p.slice('/puente/vista/pagina'.length), q); } catch (err) { warn('vistas: pagina:', err.message); return h.send(res, 502, 'text/plain', 'La web no contestó'); }
    if (tra.alSuyo(req, res, { actual: r.en ? 'en' : 'es', otra: r.otra, lista: r.lista, q })) return;
    return h.send(res, r.estado, 'text/html', r.html, { 'Cache-Control': 'no-cache', Vary: 'Accept-Language, Cookie', 'Content-Language': r.en ? 'en' : 'es' });
  }
  let clave, hacer;
  if (p === '/puente/vista/chat.jpg') {
    const c = String(q.get('c') || ''), m = /^\d+$/.test(q.get('m') || '') ? q.get('m') : '';
    // sin el mensaje, el pedacito cambia con cada mensaje nuevo: se guarda solo un minuto
    clave = `chat:${c}:${m}:${m ? '' : Math.floor(Date.now() / 60e3)}`; hacer = () => chatJpg(c, m);
  } else if (p === '/puente/vista/web.jpg') {
    const pg = String(q.get('p') || ''); clave = 'web:' + pg; hacer = () => webJpg(pg);
  } else if (p === '/puente/vista/wiki.jpg') {
    const s = String(q.get('s') || '').slice(0, 120), cat = String(q.get('cat') || '').slice(0, 120);
    clave = `wiki:${s}:${cat}:${q.get('v') || ''}`; hacer = () => wikiJpg(s, cat);
  } else if (p === '/puente/vista/hola.jpg') {
    const x = usuarioX(q.get('u'));
    if (!x) return h.send(res, 404, 'text/plain', 'No encontrado');
    clave = 'hola:' + x.toLowerCase(); hacer = () => holaJpg(x);
  } else if (p === '/puente/vista/articulo.jpg') {
    const d = require('./mercado.js').articuloVista(q.get('id'));
    if (!d) return h.send(res, 404, 'text/plain', 'No encontrado');
    clave = `articulo:${d.id}:${d.v}`; hacer = () => articuloJpg(d);
  } else return h.send(res, 404, 'text/plain', 'No encontrado');
  const buf = sharp ? await guardada(clave, hacer) : null;
  if (!buf) { res.writeHead(302, { Location: '/puente/logo-carga.png', 'Cache-Control': 'public, max-age=300' }); return res.end(); }
  res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=600', 'X-Content-Type-Options': 'nosniff' });
  return res.end(buf);
}

// ── El foro de CV Chat (foro.<dominio>) ──
// La tarjeta de un tema, la que se ve al compartirlo: la pide la web del foro (haven/src/foroWeb.js, /tarjeta/<tema>.jpg)
// con los datos del tema ya revisados (de un foro abierto y no NSFW). Desde el 4/12/2026 (lo eligio el dueño): la foto
// del tema (la portada o la primera) ocupa toda la tarjeta, oscurecida abajo, con el titulo bien grande encima y la
// marca chiquita arriba; sin foto, el titulo bien grande sobre el fondo del chat. El autor, la fecha, el principio del
// texto y la direccion ya no van: WhatsApp, X y Telegram los muestran abajo de la imagen, y en la tarjeta no se leian.
// Desde el 1/1/2027 (el dueño), la portada propia de un tema (d.portada) va limpia, solo con la marca: las portadas suelen
// traer sus letras y el titulo quedaba escrito encima. Una foto sacada del texto sigue con el titulo.
// d = { id, version, foro, titulo, autor, avatar, fecha, respuestas, resumen, foto, portada }
// DISENO_TEMA entra en la direccion de la imagen (foroWeb.js, versionTarjeta): al cambiar el diseño, cambiarlo, asi
// WhatsApp y X piden la tarjeta nueva en vez de la que tienen guardada.
const DISENO_TEMA = 'a4';
// Lo que queda libre abajo del titulo: X pone su propio titulo en una pastilla abajo a la izquierda de la imagen y tapaba
// la ultima linea (el dueño, 11/12/2026). En un celular esa pastilla ocupa mas o menos desde y=510 de los 630
const ABAJO_TEMA = 125;
// El titulo mas grande (de los tamaños dados, de mayor a menor) que entra entero en esos renglones; si ninguno, el mas
// chico acortado con "…"
async function tituloGrande(str, tamanos, width, renglones) {
  str = sinEmojis(str).replace(/\s+/g, ' ').trim() || '…';
  for (const size of tamanos) {
    const { data, info } = await sharp({ text: { text: `<span foreground="#ffffff">${esc(str)}</span>`, font: `DejaVu Sans Bold ${size}`,
      width, rgba: true, dpi: 72, wrap: 'word', spacing: Math.round(size * 0.12) } }).png().toBuffer({ resolveWithObject: true });
    if (info.height <= renglones * size * 1.25 + size * 0.5) return { buf: data, w: info.width, h: info.height };
  }
  return texto(str, { size: tamanos[tamanos.length - 1], color: '#ffffff', bold: true, width, renglones });
}
// La misma letra en negro y borrosa, para ponerla debajo: el titulo se lee sobre cualquier foto
async function sombraDe(t, radio = 10) {
  const pad = radio * 3;
  const negro = await sharp(t.buf).ensureAlpha().linear([0, 0, 0, 1], [0, 0, 0, 0]).png().toBuffer();
  const buf = await sharp({ create: { width: t.w + pad * 2, height: t.h + pad * 2, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: negro, left: pad, top: pad }]).blur(radio).png().toBuffer();
  return { buf, pad };
}
// La marca, chica arriba a la izquierda: la insignia del club y "Foro · Círculo Vicioso" (sobre una foto, en una
// pastilla oscura). Con d.en, las tarjetas del foro en ingles (/en/...): "Forum · Círculo Vicioso"
const nombreForo = (en) => (en ? 'Forum' : 'Foro') + ' · Círculo Vicioso';
async function marcaForo(sobreFoto, en) {
  const capas = [];
  const t = await texto(nombreForo(en), { size: 24, color: '#ffffff', bold: true, width: 600, renglones: 1 });
  let logo = null;
  try { if (fs.existsSync(INSIGNIA)) logo = await sharp(INSIGNIA).resize(46, 46).png().toBuffer(); } catch { /* sin la insignia: solo el texto */ }
  const x = sobreFoto ? 42 : 40;
  const tx = logo ? x + 58 : x + (sobreFoto ? 10 : 0);
  if (sobreFoto && t) {
    const ancho = tx - 34 + t.w + 20;
    capas.push({ input: svg(ancho, 62, `<rect width="${ancho}" height="62" rx="31" fill="#000" fill-opacity="0.55"/>`), left: 34, top: 30 });
  }
  if (logo) capas.push({ input: logo, left: x, top: 38 });
  if (t) capas.push({ input: t.buf, left: tx, top: 38 + Math.round((46 - t.h) / 2) });
  return capas;
}
const sinTitulo = (d) => (d.en ? 'Topic' : 'Tema');
function foroTemaJpg(d) {
  if (!sharp || !d || !d.id) return Promise.resolve(null);
  return guardada(`forotema:${DISENO_TEMA}:${d.id}:${d.version || ''}`, async () => {
    // (deVideo: el archivo de la tapa de su video, si el tema no tiene fotos; haven/src/foroVideo.js)
    const archivo = (d.foto && subido(d.foto)) || d.deVideo || null;
    let foto = null;
    if (archivo) {
      try { foto = await sharp(archivo).rotate().resize(W, H, { fit: 'cover', position: 'centre' }).toBuffer(); } catch { /* foto rota: sin foto */ }
    }
    if (foto && d.portada) return jpg(foto, await marcaForo(true, d.en));
    const barra = () => svg(84, 7, `<rect width="84" height="7" rx="3.5" fill="${ROSA}"/>`);
    if (foto) {
      // la foto entera, oscurecida arriba (la marca) y sobre todo abajo (el titulo). El oscuro sigue al titulo: ya esta
      // bien oscuro donde empieza el primer renglon (con una foto toda blanca, gris oscuro) y, con un titulo corto, deja
      // ver mas foto
      const t = await tituloGrande(d.titulo || sinTitulo(d), [66, 60, 54], W - 110, 3);
      const y = H - ABAJO_TEMA - (t ? t.h : 0);
      const empieza = Math.max(0.2, (y - 170) / H), arriba = Math.max(empieza + 0.05, (y - 12) / H);
      const capas = [{ input: svg(W, H, `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#000" stop-opacity="0.35"/><stop offset="${Math.min(0.2, empieza).toFixed(3)}" stop-color="#000" stop-opacity="0"/>
        <stop offset="${empieza.toFixed(3)}" stop-color="#000" stop-opacity="0"/><stop offset="${arriba.toFixed(3)}" stop-color="#000" stop-opacity="0.64"/>
        <stop offset="1" stop-color="#000" stop-opacity="0.92"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>`), left: 0, top: 0 },
        ...(await marcaForo(true, d.en))];
      if (t) {
        const s = await sombraDe(t);
        capas.push({ input: barra(), left: 52, top: y - 26 }, { input: s.buf, left: 52 - s.pad, top: y - s.pad }, { input: t.buf, left: 52, top: y });
      }
      return jpg(foto, capas);
    }
    // sin foto: el titulo bien grande sobre el fondo del chat, con un resplandor rosa arriba a la derecha
    const t = await tituloGrande(d.titulo || sinTitulo(d), [76, 70, 62], W - 110, 4);
    const capas = [...(await marcaForo(false, d.en))];
    if (t) {
      const y = Math.max(130, H - ABAJO_TEMA - t.h);
      capas.push({ input: barra(), left: 52, top: y - 26 }, { input: t.buf, left: 52, top: y });
    }
    return jpg(svg(W, H, `<defs><radialGradient id="r" cx="0.85" cy="0.1" r="0.9"><stop offset="0" stop-color="${ROSA}" stop-opacity="0.35"/>
      <stop offset="1" stop-color="${ROSA}" stop-opacity="0"/></radialGradient></defs><rect width="${W}" height="${H}" fill="#121214"/>
      <rect width="${W}" height="${H}" fill="url(#r)"/>`), capas);
  });
}


// La tarjeta de una respuesta del foro (og:image, 1200x630): el mismo lenguaje visual que foroTemaJpg
// (#121214, resplandor rosa #ee2d6f, insignia oficial del club), con cabecera y autor compactos arriba
// para dejar casi toda la tarjeta al cuerpo del mensaje hasta donde entre con "…".
// d = { id, temaId, version, foro, titulo, autor, usuario, avatar, fecha, texto, en }
const DISENO_RESP = 'r1';
async function cuerpoRespuesta(str, width, altoMax) {
  const limpio = sinEmojis(str).replace(/\s+/g, ' ').trim();
  if (!limpio) return null;
  // Si el mensaje es corto, letra mas grande; si es largo, 27px aprovechando toda la altura disponible
  const opciones = limpio.length < 140 ? [36, 32, 27] : limpio.length < 280 ? [32, 27] : [27];
  for (const size of opciones) {
    const renglones = Math.max(2, Math.floor((altoMax - size * 0.35) / (size * 1.28)));
    const t = await texto(limpio, { size, color: '#ece6e9', width, renglones });
    if (t && t.h <= altoMax + 6) return t;
  }
  return texto(limpio, { size: 27, color: '#ece6e9', width, renglones: Math.max(2, Math.floor(altoMax / 36)) });
}
function foroRespuestaJpg(d) {
  if (!sharp || !d || !d.id) return Promise.resolve(null);
  return guardada(`fororesp:${DISENO_RESP}:${d.id}:${d.version || ''}`, async () => {
    const capas = [];
    // Cabecera compacta: logo oficial + "Foro · Círculo Vicioso" a la izquierda, pastilla del hilo a la derecha
    let logo = null;
    try { if (fs.existsSync(INSIGNIA)) logo = await sharp(INSIGNIA).resize(44, 44).png().toBuffer(); } catch { /* sin insignia */ }
    const marca = await texto(nombreForo(d.en), { size: 23, color: '#ffffff', bold: true, width: 420, renglones: 1 });
    const xMarca = 44;
    if (logo) capas.push({ input: logo, left: xMarca, top: 26 });
    if (marca) capas.push({ input: marca.buf, left: logo ? xMarca + 56 : xMarca, top: 26 + Math.round((44 - marca.h) / 2) });

    // Pastilla del hilo arriba a la derecha
    const hiloTxt = corto(sinEmojis(d.titulo || sinTitulo(d)).replace(/\s+/g, ' ').trim(), 46);
    if (hiloTxt) {
      const th = await texto((d.en ? 'Topic · ' : 'Hilo · ') + hiloTxt, { size: 17, color: '#c7bdc2', width: 610, renglones: 1 });
      if (th) {
        const pw = Math.min(640, th.w + 30);
        const px = W - 44 - pw;
        capas.push(
          { input: svg(pw, 36, `<rect width="${pw}" height="36" rx="18" fill="#ffffff" fill-opacity="0.06" stroke="#ffffff" stroke-opacity="0.14"/>`), left: px, top: 30 },
          { input: th.buf, left: px + 15, top: 30 + Math.round((36 - th.h) / 2) }
        );
      }
    }

    // Fila del autor compacta + linea fina rosa
    const avTop = 86;
    const av = await avatar(subido(d.avatar), d.autor || 'alguien', 46);
    capas.push({ input: av, left: 44, top: avTop });
    const nom = await texto(d.autor || 'alguien', { size: 24, color: BLANCO, bold: true, width: 520, renglones: 1 });
    const metaStr = [d.usuario ? '@' + String(d.usuario).toLowerCase() : '', d.fecha || ''].filter(Boolean).join(' · ');
    const meta = metaStr ? await texto(metaStr, { size: 18, color: GRIS, width: 500, renglones: 1 }) : null;
    if (nom) capas.push({ input: nom.buf, left: 104, top: avTop + Math.round((46 - nom.h) / 2) - 1 });
    if (meta) capas.push({ input: meta.buf, left: 104 + (nom ? nom.w + 14 : 0), top: avTop + Math.round((46 - meta.h) / 2) + 1 });

    // Linea divisoria fina rosa (mismo acento #ee2d6f)
    capas.push({ input: svg(W - 88, 2, `<rect width="${W - 88}" height="2" fill="${ROSA}" fill-opacity="0.5"/>`), left: 44, top: 146 });

    // Cuerpo del mensaje ocupando casi toda la tarjeta (top 162 .. H - 26 = 442 px utiles)
    const l = leer(d.texto || '');
    const cuerpoStr = l.texto || (l.foto ? (d.en ? '[image]' : '[imagen]') : l.video ? '[video]' : d.titulo || '');
    const msg = await cuerpoRespuesta(cuerpoStr, W - 88, H - 162 - 24);
    if (msg) capas.push({ input: msg.buf, left: 44, top: 162 });

    return jpg(svg(W, H, `<defs><radialGradient id="r" cx="0.85" cy="0.1" r="0.9"><stop offset="0" stop-color="${ROSA}" stop-opacity="0.35"/>
      <stop offset="1" stop-color="${ROSA}" stop-opacity="0"/></radialGradient></defs><rect width="${W}" height="${H}" fill="#121214"/>
      <rect width="${W}" height="${H}" fill="url(#r)"/>`), capas);
  });
}

module.exports = { setup, on, handle, holaEnlace, chatEnlace, canalPublico, pedacitoDatos, ultimosDatos, foroTemaJpg, foroRespuestaJpg, chatJpg, mensajeFotoJpg, articuloJpg, queEntre, leer, DISENO_TEMA, DISENO_RESP, DISENO_FOTO, DISENO_CHAT };
