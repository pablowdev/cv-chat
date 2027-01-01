'use strict';

// CV Chat: la web del foro (foro.<dominio>). Un feed como el de Reddit y X: todos los temas juntos, los mas nuevos
// arriba, con las categorias (cada una es uno de los canales foro) para filtrar, las fotos grandes y las pestañas
// Nuevos / Activos / Populares; cada tema se lee como un articulo (portada, titulo grande, quien lo escribio, cuanto
// lleva leerlo) con sus respuestas abajo. Arriba, la misma barra de la pagina (barra.js del chat).
//
// Las paginas se arman aca y son iguales para todos (se guardan un minuto: los buscadores piden mucho lo mismo). Lo de
// cada persona lo pone foroWeb.cliente.js en el navegador: el cuadro para publicar y el de responder, los me gusta. Para
// escribir usa una pagina del chat escondida (/foro-puente, foroPuente.cliente.js) que habla con el servidor por la
// misma conexion que la app: pasa por todos los controles de siempre (permisos, demora de las cuentas nuevas, filtros).
//
// Tambien: lo que leen los buscadores (foroBuscadores.js: los datos de cada pagina, las novedades y el aviso de lo nuevo), el
// mapa del sitio, robots.txt, el archivo de Google Search Console, la tarjeta de cada tema al compartirlo
// (vistas.js del puente), cuantas veces se leyo cada tema, y las direcciones del foro viejo (vBulletin: /node/123,
// /forum/.../123-titulo, ?p=456) y de la compra-venta vieja (tejemanejes, ahora en el Marketplace) con un 301.
//
// Todo esta dos veces: en castellano, donde siempre, y en ingles, en /en/... (el dueño, 1/1/2027: "quisiera que también
// estos posts aparezcan en inglés para la gente que entra desde lugares donde no se habla español, traducido
// automáticamente, como Reddit"). Es la misma pagina con los textos de foroTraduccion.js (los escribe foroTraductor.js); lo que
// todavia no se tradujo se ve como lo escribieron. A cada persona se la lleva a la suya (alSuyo, mas abajo); los buscadores
// leen las dos, cada una en su direccion, y cada una dice cual es la otra.
//
// Solo los foros abiertos (ni privados ni con rol), sin los temas marcados NSFW. Caddy pasa todo foro.<dominio> a
// /cvforo/... (deploy/Caddyfile); por otro dominio no se sirve nada de esto, salvo la pagina puente en el del chat.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { getDb } = require('./database');
const foro = require('./foro');
const foroVideo = require('./foroVideo');
const { votesFor } = require('./forumVotes');
const { utcStamp } = require('./socketHandlers/helpers');
const buscador = require('./foroBuscar');
const buscadores = require('./foroBuscadores');
const mercadoLibre = require('./mercadoLibre');
const traduccion = require('./foroTraduccion');
const traductor = require('./foroTraductor');

const TEMAS_POR_PAGINA = 20;
const RESPUESTAS_POR_PAGINA = 40;
const VERIFICACION = 'googleb5034ada7e99c577.html';

// ── El idioma ────────────────────────────────────────────────
// El de la pagina que se esta armando. Las paginas se arman de una, sin esperar nada en el medio: vale desde que empieza una
// hasta que termina
let idioma = 'es';
function enIdioma(cual, armar) {
  const antes = idioma;
  idioma = cual;
  try { return armar(); } finally { idioma = antes; }
}
const elOtro = () => (idioma === 'en' ? 'es' : 'en');
const enElOtro = (armar) => enIdioma(elOtro(), armar);
const L = (es, en) => (idioma === 'en' ? en : es);
// Una direccion del foro en el idioma de la pagina: en ingles, /en/topic/..., /en/search, /en/following, /en/u/... (lo mismo
// hace R en foroWeb.cliente.js)
const EN_INGLES = { tema: 'topic', buscar: 'search', siguiendo: 'following' };
const R = (dir) => (idioma === 'en' ? '/en' + dir.replace(/^\/(tema|buscar|siguiendo)(?=[/?#]|$)/, (_, x) => '/' + EN_INGLES[x]) : dir);
const NOMBRE = () => L('Foro de Círculo Vicioso', 'Círculo Vicioso Forum');
// Esos mensajes, en el idioma de la pagina (en el lugar; .tr dice como quedo cada uno: foroTraduccion.js enIngles)
const enSuIdioma = (db, filas) => (idioma === 'en' ? traduccion.enIngles(db, filas) : filas);
// Lo que todavia no esta traducido va marcado: el idioma de verdad (para el navegador y los buscadores) y un cartelito
const sinTraducir = (x) => (x.tr === 'falta' ? ' lang="es"' : '');
const CARTEL_FALTA = (x) => (x.tr === 'falta' ? '<span class="sin-tr">Not translated yet</span>' : '');

// La tarjeta de un tema (la imagen que se ve al compartirlo) la dibuja vistas.js del puente, como todas las vistas
// previas de CV Chat (el mismo modulo que ya cargo src/cvchat.js); la llave de la conexion, llave.js
const DIR_PUENTE = process.env.CV_PUENTE || '/tools/puente';
function delPuente(nombre) { try { return require(path.join(DIR_PUENTE, nombre)); } catch { return null; } }
const vistas = () => delPuente('vistas.js');
// Cambia si cambia lo que muestra la tarjeta (asi X y WhatsApp piden la nueva), tambien su diseño (DISENO_TEMA de vistas.js)
const versionTarjeta = (t, respuestas, portada) => crypto.createHash('md5')
  .update([foro.tituloDe(t), t.edited_at || '', respuestas, portada || foro.fotoDe(t.content) || '', t.avatar || '', (vistas() || {}).DISENO_TEMA || '', ...L([], ['en'])]
    .join('|')).digest('hex').slice(0, 10);
const versionTarjetaResp = (t, r) => crypto.createHash('md5')
  .update([foro.tituloDe(t), r.id, r.edited_at || '', r.content || '', r.avatar || '', (vistas() || {}).DISENO_RESP || '', ...L([], ['en'])]
    .join('|')).digest('hex').slice(0, 10);
// La portada que eligio quien escribio el tema ("Añadir una portada" en el editor grande), o null
const portadaDe = (db, id) => foro.portadas(db, [id]).get(id) || null;

// ── Direcciones ──────────────────────────────────────────────

// El chat (PUBLIC_URL: https://chat.<dominio>) y el foro (https://foro.<dominio>)
function sitios() {
  let chat = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(chat)) chat = 'https://chat.circulovicioso.club';
  const u = new URL(chat);
  const dominio = u.hostname.replace(/^chat\./, '');
  return {
    chat, chatHost: u.hostname, dominio, foroHost: 'foro.' + dominio, foro: `${u.protocol}//foro.${dominio}`,
    web: `${u.protocol}//${dominio}`, marketplace: `${u.protocol}//marketplace.${dominio}`,
  };
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function slug(s) {
  const t = String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, L(' y ', ' and ')).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
  return t || L('tema', 'topic');
}

// Una foto o un archivo: los del chat (/uploads/...) los sirve el mismo foro.<dominio> (Caddy se los pasa al chat: asi
// tambien se ven los videos, que el chat no deja mostrar desde otro dominio); otra ruta del chat, entera
const delChat = (p, s) => (!p ? null : /^https?:\/\//i.test(p) ? p : p.startsWith('/uploads/') ? p : p.startsWith('/') ? s.chat + p : null);
// Las fotos subidas al chat, achicadas al ancho en que se ven (la velocidad, 5/12/2026): /mini/<ancho>/<ruta en /uploads>,
// que hace tools/puente/miniaturas.js (las mismas del chat: se hacen una vez y quedan guardadas). Las de afuera, los GIF y
// lo que no sea foto van tal cual; si no conviene achicarla, el puente da la original
const SUBIDA = /^\/uploads\/((?!deleted-attachments\/)(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp))$/i;
const miniDe = (src, ancho) => { const m = SUBIDA.exec(String(src || '')); return m ? `/mini/${ancho}/${m[1]}` : null; };
// El src de una foto: achicada a 960 (lo mas ancho que se ve, tambien en pantallas de alta definicion) o a 640 (las de a
// dos o mas en el feed). Una sola medida y no varias (srcset): asi una foto que ya es chica se ve igual que siempre
function fotoAchicada(src, ancho = 960) {
  return `src="${esc(miniDe(src, ancho) || src)}"`;
}
// Lo que dice cada foto de un texto para quien no la ve y para los buscadores de imagenes: de que tema es. Vale mientras se
// arma ese texto (se arma de una, sin esperar nada en el medio)
let textoDeFoto = '';
function conTextoDeFoto(texto, armar) {
  textoDeFoto = texto;
  try { return armar(); } finally { textoDeFoto = ''; }
}

const fechaDe = (v) => { if (!v) return null; const d = new Date(String(v).endsWith('Z') ? v : utcStamp(v)); return isNaN(d) ? null : d; };
const ZONA = 'America/Argentina/Buenos_Aires';
const FECHA = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, day: 'numeric', month: 'long', year: 'numeric' });
const FECHA_HORA = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const PARTES = new Intl.DateTimeFormat('en-US', { timeZone: ZONA, day: 'numeric', month: 'numeric', year: 'numeric' });
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// En ingles las leen de todo el mundo: la hora universal, y lo dice ("Jan 1, 2027, 7:05 PM UTC")
const EN = {
  fecha: new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }),
  fechaHora: new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }),
  diaMes: new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric', month: 'long' }),
  corta: new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric', month: 'short' }),
  cortaConAnio: new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }),
};
const esteAnio = (d) => d.getUTCFullYear() === new Date().getUTCFullYear();
const fecha = (v) => { const d = fechaDe(v); return d ? L(FECHA, EN.fecha).format(d) : ''; };
const fechaHora = (v) => { const d = fechaDe(v); return d ? (idioma === 'en' ? EN.fechaHora.format(d) + ' UTC' : FECHA_HORA.format(d)) : ''; };
const iso = (v) => { const d = fechaDe(v); return d ? d.toISOString() : ''; };
const num = (n) => Number(n || 0).toLocaleString(L('es-AR', 'en-US'));
// Hace cuanto, corto: "recién", "15 min", "3 h", "4 d", "26 oct", "12 ene 2023" (en ingles, "just now", "Oct 26", "Jan 12, 2023")
function hace(v) {
  const d = fechaDe(v);
  if (!d) return '';
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return L('recién', 'just now');
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d`;
  if (idioma === 'en') return (esteAnio(d) ? EN.corta : EN.cortaConAnio).format(d);
  const p = Object.fromEntries(PARTES.formatToParts(d).map((x) => [x.type, x.value]));
  const hoy = Object.fromEntries(PARTES.formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.day} ${MESES[Number(p.month) - 1]}${p.year !== hoy.year ? ' ' + p.year : ''}`;
}
// La ultima edicion: "editado el 4 de diciembre a las 01:23" (con el año si no es este)
const DIA_MES = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, day: 'numeric', month: 'long' });
const HORA = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false });
function editado(v) {
  const d = fechaDe(v);
  if (!d) return '';
  if (idioma === 'en') return `edited ${(esteAnio(d) ? EN.diaMes : EN.fecha).format(d)}`;
  const p = Object.fromEntries(PARTES.formatToParts(d).map((x) => [x.type, x.value]));
  const hoy = Object.fromEntries(PARTES.formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `editado el ${p.year !== hoy.year ? FECHA.format(d) : DIA_MES.format(d)} a las ${HORA.format(d)}`;
}

// ── El texto de un mensaje (el formato del chat) ─────────────

const IMAGEN = /^(?:spoiler-img:)?\/uploads\/[\w\-./]+\.(?:jpe?g|png|gif|webp|avif|svg)$/i;
const ARCHIVO = /^\[file:([^\]\n]+)\]\((\/uploads\/[^\s|)]+)\|([^)\n]*)\)$/;
const VIDEO = /\.(?:mp4|webm|mov|m4v|ogv)$/i;
const AUDIO = /\.(?:mp3|ogg|oga|wav|flac|aac|m4a|opus|weba)$/i;

// Los emojis con nombre, :nombre:, como en el chat (el dueño, 4/12/2026: "no está mostrando los emojis en los posts del
// foro"): los propios del club (custom_emojis, en /uploads, que el foro tambien sirve), los de imagen que trae el chat
// (banderas y sistemas, en /emoji del chat: la lista de src/builtinEmojis.js) y dos smilies del foro viejo que el club no
// tiene como emoji (:cv: y :gordofuma:, sus mismas imagenes en /uploads/foro-viejo). Los del club se leen cada minuto
const { BUILTIN_EMOJI_NAMES } = require('./builtinEmojis');
const SISTEMAS = { os_windows: 'windows', os_mac: 'mac', os_ios: 'ios', os_android: 'android', os_linux: 'linux' };
const DEL_FORO_VIEJO = { cv: '/uploads/foro-viejo/cv.png', gordofuma: '/uploads/foro-viejo/gordofuma.png' };
let emojisLeidos = { en: 0, mapa: new Map() };
function emojisDelClub() {
  if (Date.now() - emojisLeidos.en < 60e3) return emojisLeidos.mapa;
  const mapa = new Map();
  try {
    for (const e of getDb().prepare('SELECT name, filename FROM custom_emojis').all()) {
      if (e.name && e.filename) mapa.set(String(e.name).toLowerCase(), '/uploads/' + e.filename);
    }
  } catch { /* sin la tabla: los del chat y los del foro viejo igual */ }
  emojisLeidos = { en: Date.now(), mapa };
  return mapa;
}
function urlEmoji(nombre, s) {
  const n = nombre.toLowerCase();
  const propio = emojisDelClub().get(n);
  if (propio) return propio;
  if (BUILTIN_EMOJI_NAMES.has(n)) {
    if (n.startsWith('flag_')) return `${s.chat}/emoji/flags/${n.slice(5)}.svg`;
    if (SISTEMAS[n]) return `${s.chat}/emoji/platforms/${SISTEMAS[n]}.svg`;
    if (n === 'us_betsy_ross') return `${s.chat}/emoji/us-betsy-ross.svg`;
    if (n === 'gadsden') return `${s.chat}/emoji/us-gadsden.svg`;
  }
  return DEL_FORO_VIEJO[n] || null;
}
// ── Las menciones (@usuario), como en el chat (el dueño, 6/12/2026: "Quisiera que se pueda taggear a los usuarios en
// posts del foro y les notifique a estos desde la campanita y notificación push") ──
// En el texto, @usuario de una cuenta del club es un enlace a su pagina del foro. El aviso (campanita y celular) lo
// manda tools/puente/campana.js cuando llega el mensaje; mientras se escribe, foroWeb.cliente.js sugiere a quien
// nombrar (/menciones). Las cuentas se leen cada minuto (sin invitados, bots ni gente echada)
const MENCION = /(^|[^\w@&\/.\-])@([A-Za-z0-9_][A-Za-z0-9_-]{1,31})/g;
let genteLeida = { en: 0, mapa: new Map() };
function genteDelClub() {
  if (Date.now() - genteLeida.en < 60e3) return genteLeida.mapa;
  const mapa = new Map();
  try {
    for (const u of getDb().prepare(`SELECT id, username, COALESCE(NULLIF(TRIM(display_name), ''), username) AS nombre, avatar FROM users
        WHERE IFNULL(is_guest, 0) = 0 AND IFNULL(is_bot, 0) = 0 AND id NOT IN (SELECT user_id FROM bans)`).all()) {
      const nombre = String(u.nombre);
      const n = buscador.normal(nombre);
      const usuario = String(u.username).toLowerCase();
      // (las palabras del nombre y del usuario, y el nombre todo junto: "@eltipo" encuentra a "El tipo Logo Writer")
      const palabras = [...new Set([...n.split(/[^\p{L}\p{N}_]+/u), n.replace(/[^\p{L}\p{N}_]+/gu, ''), usuario].filter(Boolean))];
      mapa.set(usuario, { id: u.id, username: u.username, nombre, avatar: u.avatar, usuario, palabras });
    }
  } catch { /* sin la tabla: las menciones quedan como texto */ }
  genteLeida = { en: Date.now(), mapa };
  return mapa;
}
// (en el texto ya escapado; lo que devuelve va guardado para que las marcas no lo toquen: los _ de un usuario)
function conMenciones(t, guardar) {
  if (!t.includes('@')) return t;
  return t.replace(MENCION, (m, antes, u) => {
    const limpio = u.replace(/-+$/, '');
    const g = genteDelClub().get(limpio.toLowerCase());
    if (!g) return m;
    return antes + guardar(`<a class="mencion" href="${esc(dirUsuario(g.username))}">@${esc(g.username)}</a>`) + u.slice(limpio.length);
  });
}

// (solo en el texto, nunca adentro de una etiqueta: un enlace con :algo: en la direccion queda igual)
function conEmojis(html, s) {
  if (!html || !html.includes(':')) return html;
  return html.replace(/(<[^>]*>)|:([a-zA-Z0-9_-]{1,30}):/g, (m, etiqueta, nombre) => {
    if (etiqueta) return etiqueta;
    const url = urlEmoji(nombre, s);
    return url ? `<img class="emoji" src="${esc(url)}" alt=":${esc(nombre)}:" title=":${esc(nombre)}:" loading="lazy" decoding="async">` : m;
  });
}

// Lo de adentro de una linea: codigo, enlaces, negritas, cursivas, subrayado, tachado, spoilers y emojis (todo escapado)
function enLinea(texto, s) {
  const guardado = [];
  const guardar = (html) => `\u0001${guardado.push(html) - 1}\u0001`;
  let t = esc(texto);
  t = t.replace(/`([^`\n]+)`/g, (_, c) => guardar(`<code>${c}</code>`));
  t = t.replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\)/g, (m, txt, u) => {
    const dir = u.replace(/&amp;/g, '&');
    const abs = dir.startsWith('/') ? s.chat + dir : dir;
    return guardar(`<a href="${esc(abs)}" rel="nofollow ugc noopener" target="_blank">${conEmojis(marcas(txt), s)}</a>`);
  });
  t = t.replace(/(^|[\s(])(https?:\/\/[^\s<\u0001]+[^\s<\u0001.,;:!?)\]'"])/g, (m, pre, u) => {
    const dir = u.replace(/&amp;/g, '&');
    const corto = dir.length > 70 ? dir.slice(0, 67) + '…' : dir;
    return pre + guardar(`<a href="${esc(dir)}" rel="nofollow ugc noopener" target="_blank">${esc(corto)}</a>`);
  });
  t = conMenciones(t, guardar);
  t = conEmojis(marcas(t), s);
  for (let v = 0; v < 4 && t.includes('\u0001'); v++) t = t.replace(/\u0001(\d+)\u0001/g, (_, i) => guardado[Number(i)] || '');
  return t;
}
function marcas(t) {
  return t
    .replace(/\|\|([^|\n]+)\|\|/g, '<span class="spoiler" tabindex="0">$1</span>')
    // Los colores del editor: [color=#hex]...[/color] (solo un color de verdad, nada mas en el estilo)
    .replace(/\[color=(#[0-9a-f]{3}(?:[0-9a-f]{3})?)\]((?:(?!\[\/color\]).)*?)\[\/color\]/gi, '<span style="color:$1">$2</span>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<u>$1</u>')
    .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?![\w*])/g, '$1<em>$2</em>')
    .replace(/(^|[^\w_])_([^_\n]+)_(?![\w_])/g, '$1<em>$2</em>');
}

// ── Un enlace a un mensaje del chat (solo, en su linea): la cita, como en el chat ──
// Completa (quien, su foto, en que canal, cuando, el texto y la foto) si el mensaje es de un canal publico: la misma
// regla que las vistas previas al compartir un enlace del chat en WhatsApp o X (vistas.js canalPublico). Si no (un canal
// cerrado, un mensaje directo, uno borrado), solo "Un mensaje de CV Chat". Al tocarla, el mensaje en el chat.
const DISCORD_MSJ = /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/\d+\/\d+\/(\d+)\/?$/;
function enlaceAMensaje(linea, s) {
  const t = String(linea || '').trim();
  if (!/^https:\/\/\S+$/.test(t)) return null;
  const d = DISCORD_MSJ.exec(t);
  if (d) return { discord: d[1], url: t };
  let u; try { u = new URL(t); } catch { return null; }
  if (u.origin !== s.chat || !/^\/app(?:\.html)?\/?$/.test(u.pathname)) return null;
  const id = Number(u.searchParams.get('message')), code = u.searchParams.get('channel');
  return Number.isInteger(id) && id > 0 ? { id, code: /^[a-f0-9]{8}$/i.test(code || '') ? code : null, url: t } : null;
}
function citaDatos(e) {
  const db = getDb();
  let m = null;
  const SELECCION = `SELECT m.id, m.content, m.created_at, m.channel_id, c.code, c.name,
      COALESCE(m.webhook_username, m.persona_username, u.display_name, u.username, 'Alguien') AS autor, COALESCE(m.persona_avatar, m.webhook_avatar, u.avatar) AS avatar
    FROM messages m JOIN channels c ON c.id = m.channel_id LEFT JOIN users u ON u.id = m.user_id`;
  if (e.discord) m = db.prepare(`${SELECCION} WHERE m.discord_message_id = ?`).get(e.discord) || db.prepare(`${SELECCION} WHERE m.discord_message_id = ?`).get('thread-' + e.discord);
  else m = db.prepare(`${SELECCION} WHERE m.id = ?`).get(e.id);
  if (!m || (e.code && e.code !== m.code)) return null;
  const v = delPuente('vistas.js');
  const publico = !!(v && typeof v.canalPublico === 'function' && v.canalPublico(m.code));
  return { m, publico };
}
function citaHtml(e, s) {
  let d = null;
  try { d = citaDatos(e); } catch (err) { console.warn('[foro web] cita:', err.message); }
  const dir = d ? `${s.chat}/app?channel=${d.m.code}&message=${d.m.id}` : e.url;
  const pie = `<span class="cita-pie">${I.link}<span>${L('Ir al mensaje en CV Chat', 'Go to the message on CV Chat')}</span></span>`;
  if (!d || !d.publico) return `<a class="cita cita-cerrada" href="${esc(dir)}" target="_blank" rel="noopener"><span class="cita-texto">${L('Un mensaje de CV Chat', 'A message on CV Chat')}</span>${pie}</a>`;
  const foto = fotosDe(d.m.content)[0] || null;
  const texto = resumen(d.m.content, 300) || (foto ? L('📷 Foto', '📷 Photo') : '');
  return `<a class="cita" href="${esc(dir)}" target="_blank" rel="noopener">
    <span class="cita-cab">${avatarHtml(d.m.avatar, d.m.autor, s, 'cita-av')}<b>${esc(d.m.autor)}</b><span>${L('en', 'in')} #${esc(d.m.name)} · ${esc(hace(d.m.created_at))}</span></span>
    ${texto ? `<span class="cita-texto">${esc(texto)}</span>` : ''}
    ${foto ? `<img class="cita-foto" src="${esc(miniDe(foto, 960) || foto)}" alt="" loading="lazy">` : ''}
    ${pie}
  </a>`;
}
// La primera cita de un tema (para mostrarla en el feed) y el texto sin las lineas de las citas
function primeraCita(content, s) {
  for (const l of String(content || '').split('\n')) { const e = enlaceAMensaje(l, s); if (e) return e; }
  return null;
}
const sinCitas = (content, s) => String(content || '').split('\n').filter((l) => !enlaceAMensaje(l, s)).join('\n');

// Una linea que es una foto o un archivo del chat
// ── Las tarjetas de los enlaces: la vista previa que guarda el chat (tools/puente/previas.js, puente_previas) ──
// Un enlace solo en su renglon se ve como en la app: el sitio, el titulo, unas lineas y la foto. La foto pasa por el
// chat (src/mediaProxy.js, con su cache), asi quien lee el foro no le avisa a otra pagina que lo esta leyendo; cada
// direccion de foto va firmada (solo las de las tarjetas: no sirve para traer cualquier cosa).
const ENLACE_SOLO = /^https?:\/\/[^\s<>"'`]+$/i;
let claveFotos = null;
function firmaFoto(u) {
  if (!claveFotos) claveFotos = crypto.createHash('sha256').update('cvforo-fotos:' + (process.env.JWT_SECRET || process.env.SESSION_SECRET || '')).digest();
  return crypto.createHmac('sha256', claveFotos).update(String(u)).digest('hex').slice(0, 24);
}
const fotoAfuera = (u) => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(u) && u.length < 2000 ? `/previa-foto?u=${encodeURIComponent(u)}&f=${firmaFoto(u)}` : null);
function previaGuardada(url) {
  try {
    const r = getDb().prepare('SELECT datos FROM puente_previas WHERE url = ?').get(url);
    const d = r ? JSON.parse(r.datos) : null;
    return d && (d.title || d.description || d.text) ? d : null;
  } catch { return null; } // (sin la tabla todavia)
}
// Mercado Libre (mercadoLibre.js; el dueño, 11/12/2026): la bolsa amarilla, el nombre del producto que dice el enlace y
// "Ver el producto", sin pedirle nada a Mercado Libre (su pagina no se deja leer desde el servidor)
const BOLSA_ML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 8h13l-1.1 11.2a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8L5.5 8Z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/></svg>';
function tarjetaEnlace(url) {
  // (la de un meli.la la guardo el chat al pedir su vista previa: src/routes/link-preview.js)
  let ml = mercadoLibre.tarjeta(url);
  const d = ml ? null : previaGuardada(url);
  if (!ml && d && d.kind === 'mercadolibre' && d.title) ml = d;
  if (ml) {
    // (los de un meli.la, con la foto, por /previa-foto, y el precio: como en el chat, app-link-previews.js)
    const foto = typeof ml.image === 'string' && /^https:\/\/([a-z0-9-]+\.)*mlstatic\.com\//i.test(ml.image) ? fotoAfuera(ml.image) : null;
    const precio = typeof ml.price === 'string' ? ml.price.trim().slice(0, 24) : '';
    return `<a class="enlace-card ml-card${foto ? ' con-foto' : ''}" href="${esc(url)}" target="_blank" rel="noopener nofollow ugc"><span class="ml-logo">${BOLSA_ML}</span>`
      + `<span class="ml-tx"><span class="ec-sitio">Mercado Libre</span><span class="ml-titulo">${esc(ml.title)}</span>${precio ? `<span class="ml-precio">${esc(precio)}</span>` : ''}<span class="ml-ver">${L('Ver el producto en Mercado Libre ›', 'See the product on Mercado Libre ›')}</span></span>`
      + (foto ? `<span class="ml-foto">${BOLSA_ML}<img src="${esc(foto)}" alt="" loading="lazy" decoding="async"></span>` : '') + '</a>';
  }
  if (!d) return null;
  let sitio = typeof d.siteName === 'string' ? d.siteName : '';
  if (!sitio) { try { sitio = new URL(url).hostname.replace(/^www\./, ''); } catch { /* sin sitio */ } }
  const color = /^#[0-9a-f]{3,8}$/i.test(d.accentColor || '') ? d.accentColor : '';
  const foto = fotoAfuera(d.image);
  const abre = `<a class="enlace-card${d.kind === 'twitter' ? ' tw' : ''}"${color ? ` style="--c:${color}"` : ''} href="${esc(url)}" target="_blank" rel="noopener nofollow ugc">`;
  if (d.kind === 'twitter') {
    const av = fotoAfuera(d.avatar);
    return `${abre}<span class="ec-sitio">${esc(sitio)}</span>
      <span class="ec-autor">${av ? `<img class="ec-av" src="${esc(av)}" alt="" loading="lazy">` : ''}<b>${esc(d.author || '')}</b> <span>${esc(d.handle || '')}</span></span>
      ${d.text ? `<span class="ec-texto">${esc(String(d.text).slice(0, 500))}</span>` : ''}
      ${foto ? `<img class="ec-foto" src="${esc(foto)}" alt="" loading="lazy">` : ''}</a>`;
  }
  return `${abre}<span class="ec-sitio">${esc(sitio)}</span>
    ${d.title ? `<span class="ec-titulo">${esc(String(d.title).slice(0, 200))}</span>` : ''}
    ${d.description ? `<span class="ec-texto">${esc(String(d.description).slice(0, 300))}</span>` : ''}
    ${foto ? `<img class="ec-foto" src="${esc(foto)}" alt="" loading="lazy">` : ''}</a>`;
}

// Un video, con su tapa y su forma (foroVideo.js): la pagina le guarda el lugar justo y no salta al cargar. Uno parado (o
// cuadrado) queda mas angosto, para que entre entero en la pantalla. Si el navegador no lo puede mostrar,
// foroWeb.cliente.js ofrece bajarlo (con data-nombre)
function videoHtml(dir, nombre) {
  const d = foroVideo.datos(dir) || {};
  const w = d.ancho || 16, h = d.alto || 9;
  const angosto = w / h < 8 / 7 ? `;max-width:min(100%,${Math.round(560 * w / h)}px)` : '';
  return `<figure class="video"><video controls playsinline preload="${d.tapa ? 'none' : 'metadata'}" src="${esc(dir)}"${d.tapa ? ` poster="${esc(d.tapa)}"` : ''} style="aspect-ratio:${w}/${h}${angosto}" data-nombre="${esc(nombre)}"></video></figure>`;
}
function pieza(l, s) {
  const t = l.trim();
  const e = s ? enlaceAMensaje(t, s) : null;
  if (e) return citaHtml(e, s);
  // (un enlace solo en su renglon, con su vista previa guardada)
  if (ENLACE_SOLO.test(t)) { const c = tarjetaEnlace(t); if (c) return c; }
  if (IMAGEN.test(t)) {
    const spoiler = t.startsWith('spoiler-img:');
    const src = t.replace(/^spoiler-img:/, '');
    return `<figure class="foto${spoiler ? ' con-spoiler' : ''}"><a href="${esc(src)}" target="_blank" rel="noopener"><img ${fotoAchicada(src)} alt="${esc(textoDeFoto)}" loading="lazy" decoding="async"></a></figure>`;
  }
  const m = ARCHIVO.exec(t);
  if (!m) return null;
  const nombre = m[1], dir = m[2], tam = m[3];
  if (VIDEO.test(nombre)) return videoHtml(dir, nombre);
  if (AUDIO.test(nombre)) return `<figure class="audio"><audio controls preload="none" src="${esc(dir)}"></audio><figcaption>${esc(nombre)}</figcaption></figure>`;
  return `<p class="archivo"><a href="${esc(dir)}" target="_blank" rel="noopener">📎 ${esc(nombre)}</a>${tam ? ` <span class="tam">(${esc(tam)})</span>` : ''}</p>`;
}

// Una tabla de markdown (| a | b |)
function tabla(filas, s) {
  const celdas = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const sep = filas.length > 1 && /^\s*\|?\s*:?-{2,}/.test(filas[1]);
  const cab = sep ? celdas(filas[0]) : null;
  const cuerpo = (sep ? filas.slice(2) : filas).map(celdas);
  return `<div class="tabla"><table>${cab ? `<thead><tr>${cab.map((c) => `<th>${enLinea(c, s)}</th>`).join('')}</tr></thead>` : ''}<tbody>${cuerpo.map((f) => `<tr>${f.map((c) => `<td>${enLinea(c, s)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// titulos: en el articulo, una linea "# Algo" o sola en negrita es un subtitulo
function textoHtml(content, s, nivel = 0, titulos = false) {
  const lineas = String(content || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').split('\n');
  const out = [];
  let parrafo = [];
  let lista = null;
  const cerrarParrafo = () => { if (parrafo.length) { out.push(`<p>${parrafo.map((l) => enLinea(l, s)).join('<br>')}</p>`); parrafo = []; } };
  const cerrarLista = () => { if (lista) { out.push(`<${lista.tag}>${lista.items.map((i) => `<li>${enLinea(i, s)}</li>`).join('')}</${lista.tag}>`); lista = null; } };
  const cerrar = () => { cerrarParrafo(); cerrarLista(); };
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    // (lo que quedo del foro viejo como enlace a una imagen vacia de relleno, "core/image/gif;base64,...": no lleva a nada)
    if (/^\s*https?:\/\/[^\s/]+\/core\/image\/gif;base64,\S*\s*$/i.test(l)) continue;
    if (/^```/.test(l.trim())) {
      cerrar();
      const codigo = [];
      for (i++; i < lineas.length && !/^```/.test(lineas[i].trim()); i++) codigo.push(lineas[i]);
      out.push(`<pre><code>${esc(codigo.join('\n'))}</code></pre>`);
      continue;
    }
    if (/^\s*>/.test(l) && nivel < 6) {
      cerrar();
      const dentro = [];
      for (; i < lineas.length && /^\s*>/.test(lineas[i]); i++) dentro.push(lineas[i].replace(/^\s*>\s?/, ''));
      i--;
      out.push(`<blockquote>${textoHtml(dentro.join('\n'), s, nivel + 1)}</blockquote>`);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      cerrar();
      const filas = [];
      for (; i < lineas.length && /^\s*\|.*\|\s*$/.test(lineas[i]); i++) filas.push(lineas[i]);
      i--;
      out.push(tabla(filas, s));
      continue;
    }
    const p = pieza(l, s);
    if (p) { cerrar(); out.push(p); continue; }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)) { cerrar(); out.push('<hr>'); continue; }
    let m;
    // Un titulo de markdown (# Algo), o una linea sola en negrita ("**¿Cuándo?**"), como subtitulo del articulo
    // Los tamaños del editor (foroEditor.cliente.js): # titulo, ## subtitulo, ### encabezado, -# letra chica
    if ((m = /^\s*(#{1,3})\s+(.+)$/.exec(l)) && titulos && nivel === 0) { cerrar(); const h = m[1].length + 1; out.push(`<h${h}>${enLinea(m[2], s)}</h${h}>`); continue; }
    if ((m = /^\s*-#\s+(.+)$/.exec(l))) { cerrar(); out.push(`<p class="chico">${enLinea(m[1], s)}</p>`); continue; }
    if ((m = /^\s*\*\*([^*\n]{1,90})\*\*:?\s*$/.exec(l)) && titulos && nivel === 0 && !parrafo.length) { cerrar(); out.push(`<h2>${enLinea(m[1].replace(/:\s*$/, ''), s)}</h2>`); continue; }
    if ((m = /^\s*([-*•])\s+(.+)$/.exec(l)) || (m = /^\s*(\d+)[.)]\s+(.+)$/.exec(l))) {
      cerrarParrafo();
      const tag = /\d/.test(m[1]) ? 'ol' : 'ul';
      if (!lista || lista.tag !== tag) { cerrarLista(); lista = { tag, items: [] }; }
      lista.items.push(m[2]);
      continue;
    }
    if (!l.trim()) { cerrar(); continue; }
    cerrarLista();
    parrafo.push(l);
  }
  cerrar();
  return out.join('\n');
}

// Unas lineas del texto, sin formato, para la descripcion de la pagina
function resumen(content, largo = 160) {
  const t = foro.resumenDe(content).replace(/\|\|[^|]*\|\|/g, '…').replace(/\[\/?color(?:=#[0-9a-f]{3,6})?\]/gi, '');
  return t.length > largo ? t.slice(0, largo - 1) + '…' : t;
}
// Todas las fotos de un mensaje (las lineas /uploads/... de una imagen), en orden
function fotosDe(content) {
  const out = [];
  for (const l of String(content || '').split('\n')) {
    const t = l.trim();
    if (IMAGEN.test(t) && !t.startsWith('spoiler-img:')) out.push(t);
  }
  return out;
}
// Los videos de un mensaje, en orden, y el mensaje sin ellos (en el feed se ven abajo del texto)
const esVideo = (l) => { const m = ARCHIVO.exec(l.trim()); return m && VIDEO.test(m[1]) ? { nombre: m[1], dir: m[2] } : null; };
const videosDe = (content) => String(content || '').split('\n').map(esVideo).filter(Boolean);
const sinVideos = (content) => String(content || '').split('\n').filter((l) => !esVideo(l)).join('\n');
// La tapa del primer video, si ya esta hecha: la foto de un tema que no tiene ninguna (al compartirlo) -> { dir, archivo }
function tapaDeVideo(content) {
  const v = videosDe(content)[0];
  const archivo = v && foroVideo.tapaLista(v.dir);
  return archivo ? { dir: foroVideo.datos(v.dir).tapa, archivo } : null;
}
// Cuantos minutos lleva leerlo (200 palabras por minuto)
function minutosDeLectura(content) {
  const palabras = String(content || '').split('\n').filter((l) => !IMAGEN.test(l.trim())).join(' ').split(/\s+/).filter((w) => /\w/.test(w)).length;
  return Math.max(1, Math.round(palabras / 200));
}

// ── Los datos ─────────────────────────────────────────────

// Los colores de las categorias, en el orden de la lista (los de la maqueta aprobada)
const PALETA = ['#ee2d6f', '#a78bfa', '#3ba55d', '#f0b232', '#00a8fc', '#7983f5', '#ed4245', '#f47b67', '#57d38c', '#e67e22', '#1abc9c'];

// Los foros abiertos (las categorias), en el orden de la lista, con su direccion (la del foro viejo si vino de ahi) y
// su color. Un minuto guardados.
const forosCache = {}; // (uno por idioma)
const RESERVADAS = ['tema', 'node', 'forum', 'member', 'u', 'siguiendo','sitemap-xml', 'robots-txt', 'estilo-css', 'foro-js', 'fuentes', 'buscar', 'cvforo', 'tarjeta', 'fuente', 'vista', 'previa-foto', 'editor-js', 'me-gusta', 'mios', 'ir',
  'menciones', 'rss-xml', 'en', 'topic', 'search', 'following'];
function forosPublicos(db) {
  const g = forosCache[idioma];
  if (g && Date.now() - g.en < 60000) return g.lista;
  // (en ingles, los mismos, con el nombre y la descripcion traducidos: la direccion y el color no cambian)
  const lista = idioma === 'en' ? enIngles(db, enIdioma('es', () => forosPublicos(db))) : leerForos(db);
  forosCache[idioma] = { en: Date.now(), lista };
  return lista;
}
function enIngles(db, foros) {
  const nombres = traduccion.categoriasEnIngles(db, foros);
  return foros.map((f) => ({ ...f, ...nombres.get(f.id) }));
}
function leerForos(db) {
  const filas = db.prepare(`SELECT id, code, name, topic, position, role_gate FROM channels
    WHERE is_forum = 1 AND is_dm = 0 AND COALESCE(is_private, 0) = 0 ORDER BY position, id`).all()
    .filter((c) => { try { const g = c.role_gate ? JSON.parse(c.role_gate) : null; return !(g && Array.isArray(g.roles) && g.roles.length); } catch { return false; } });
  let viejas = new Map();
  try { viejas = new Map(db.prepare('SELECT channel_id, urlident FROM foro_viejo_foros WHERE channel_id IS NOT NULL').all().map((r) => [r.channel_id, r.urlident])); } catch { /* sin el foro viejo */ }
  const usados = new Set(RESERVADAS);
  return filas.map((c, i) => {
    const base = slug(viejas.get(c.id) || c.name);
    let k = 2, sl = base;
    while (usados.has(sl)) sl = `${base}-${k++}`;
    usados.add(sl);
    return { id: c.id, code: c.code, nombre: c.name, descripcion: c.topic || '', slug: sl, color: PALETA[i % PALETA.length] };
  });
}

const AUTOR = "COALESCE(m.persona_username, m.webhook_username, u.display_name, u.username, 'Alguien')";
const FOTO = 'COALESCE(m.persona_avatar, m.webhook_avatar, u.avatar)';
// El usuario (para el @ y su pagina): solo si lo escribio esa cuenta (no un personaje ni alguien del foro viejo)
const USUARIO = 'CASE WHEN m.persona_username IS NULL AND m.webhook_username IS NULL THEN u.username END';
const RESPUESTAS = '(SELECT COUNT(*) FROM messages t WHERE t.thread_id = m.id)';
const VOTOS = '(SELECT COUNT(*) FROM forum_votes v WHERE v.message_id = m.id AND v.value = 1)';

// Los temas para el feed: de esos foros (o de esa persona), en ese orden, de a TEMAS_POR_PAGINA
const ORDENES = {
  nuevos: 'created_at DESC, id DESC',
  activos: 'actividad DESC, id DESC',
  populares: 'puntaje DESC, actividad DESC, id DESC',
};
// autores: los de una persona (su pagina) o de las que sigue alguien ("Siguiendo")
function temasFeed(db, foros, { orden = 'nuevos', pagina = 1, autores = null } = {}) {
  const ids = foros.map((f) => f.id);
  if (!ids.length || (autores && !autores.length)) return { total: 0, filas: [] };
  const ph = ids.map(() => '?').join(',');
  // (el + adelante: que la base no use el indice de webhook_username del puente para "IS NULL", que vale para casi todos
  // los mensajes: recorria el millon y medio y "Siguiendo" tardaba 0,7 s cada vez; asi va por el de las categorias)
  const deQuien = autores ? ` AND m.user_id IN (${autores.map(() => '?').join(',')}) AND +m.persona_username IS NULL AND +m.webhook_username IS NULL` : '';
  const args = autores ? [...ids, ...autores] : ids;
  // Populares: lo mas comentado y con mas me gusta de los ultimos cuatro meses (si hay poco, de siempre)
  let ventana = '';
  if (orden === 'populares') {
    const recientes = db.prepare(`SELECT COUNT(*) AS n FROM messages m WHERE m.channel_id IN (${ph}) AND m.thread_id IS NULL AND COALESCE(m.nsfw, 0) = 0${deQuien}
      AND ${foro.ACTIVIDAD} >= datetime('now', '-120 days')`).get(...args).n;
    if (recientes >= 10) ventana = " WHERE actividad >= datetime('now', '-120 days')";
  }
  const total = db.prepare(`SELECT COUNT(*) AS n FROM (SELECT ${foro.ACTIVIDAD} AS actividad FROM messages m
    WHERE m.channel_id IN (${ph}) AND m.thread_id IS NULL AND COALESCE(m.nsfw, 0) = 0${deQuien})${ventana}`).get(...args).n;
  const filas = db.prepare(`SELECT * FROM (
      SELECT m.id, m.channel_id, m.title, m.content, m.created_at, m.closed, m.user_id, ${AUTOR} AS autor, ${FOTO} AS avatar,
             ${USUARIO} AS usuario, ${RESPUESTAS} AS respuestas, ${foro.ACTIVIDAD} AS actividad
             ${orden === 'populares' ? `, ${RESPUESTAS} + 2 * ${VOTOS} AS puntaje` : ''}
      FROM messages m LEFT JOIN users u ON u.id = m.user_id
      WHERE m.channel_id IN (${ph}) AND m.thread_id IS NULL AND COALESCE(m.nsfw, 0) = 0${deQuien})${ventana}
    ORDER BY ${ORDENES[orden] || ORDENES.nuevos} LIMIT ? OFFSET ?`).all(...args, TEMAS_POR_PAGINA, (pagina - 1) * TEMAS_POR_PAGINA);
  return { total, filas: enSuIdioma(db, filas) };
}

// Los mas comentados de esos foros (el bloque de la derecha)
function masComentados(db, foros, cuantos = 5) {
  const ids = foros.map((f) => f.id);
  if (!ids.length) return [];
  return enSuIdioma(db, db.prepare(`SELECT * FROM (SELECT m.id, m.channel_id, m.title, m.content, ${RESPUESTAS} AS respuestas FROM messages m
      WHERE m.channel_id IN (${ids.map(() => '?').join(',')}) AND m.thread_id IS NULL AND COALESCE(m.nsfw, 0) = 0)
    ORDER BY respuestas DESC, id DESC LIMIT ?`).all(...ids, cuantos));
}

// Para seguir: quienes mas temas escribieron en el ultimo año (con cuenta), para el bloque de la derecha
function paraSeguir(db, foros, cuantos = 6) {
  const ids = foros.map((f) => f.id);
  if (!ids.length) return [];
  try {
    return db.prepare(`SELECT u.id, u.username, COALESCE(u.display_name, u.username) AS nombre, u.avatar, COUNT(*) AS temas FROM messages m
        JOIN users u ON u.id = m.user_id
      WHERE m.channel_id IN (${ids.map(() => '?').join(',')}) AND m.thread_id IS NULL AND COALESCE(m.nsfw, 0) = 0
        AND +m.persona_username IS NULL AND +m.webhook_username IS NULL AND IFNULL(u.is_guest, 0) = 0
        AND m.created_at >= datetime('now', '-365 days')
      GROUP BY u.id ORDER BY temas DESC, MAX(m.id) DESC LIMIT ?`).all(...ids, cuantos);
  } catch { return []; }
}
// A quienes sigue esta persona (seguir.js del puente)
function seguidosDe(db, userId) {
  try { return db.prepare('SELECT seguido FROM puente_seguir WHERE seguidor = ? LIMIT 2000').all(userId).map((r) => r.seguido); } catch { return []; }
}
// Cuantos siguen a esta persona
function seguidoresDe(db, userId) {
  try { return db.prepare('SELECT COUNT(*) AS n FROM puente_seguir WHERE seguido = ?').get(userId).n; } catch { return 0; }
}
// Quien es, por la cookie de la cuenta (cuenta.js del puente, la misma de la barra)
function quienEs(req) {
  try { const c = delPuente('cuenta.js'); return c && typeof c.userFromCookie === 'function' ? c.userFromCookie(req) : null; } catch { return null; }
}

// Los temas fijados de esos foros (la linea de arriba del feed), el ultimo primero
// El perfil unico (la pagina de cada persona): su portada (el banner del chat o los dos colores de su tarjeta) y lo que
// tiene publicado en CV Marketplace (lo que ve cualquiera en el Marketplace)
const HEX = /^#[0-9a-f]{6}$/i;
function portadaDePerfil(db, uid) {
  try {
    const r = db.prepare('SELECT banner, tema1, tema2 FROM puente_perfil WHERE haven_user_id = ?').get(uid);
    if (!r) return null;
    if (r.banner && /^\/uploads\/puente-banners\/[\w.-]+$/.test(r.banner)) return { foto: r.banner };
    if (HEX.test(r.tema1 || '') && HEX.test(r.tema2 || '')) return { colores: [r.tema1, r.tema2] };
  } catch { /* sin la tabla */ }
  return null;
}
function ventasDe(db, uid) {
  try {
    const DURA = 90 * 24 * 3600e3;
    return db.prepare(`SELECT id, titulo, precio, moneda, fotos FROM puente_mercado WHERE user_id = ? AND estado = 'activa' AND renovado >= ? AND COALESCE(oculta, 0) = 0
      ORDER BY renovado DESC LIMIT 4`).all(uid, Date.now() - DURA).map((r) => {
      let f = null; try { f = (JSON.parse(r.fotos || '[]') || [])[0] || null; } catch { /* sin fotos */ }
      const precio = r.precio == null ? L('A convenir', 'Price on request') : (String(r.moneda || 'ARS').toUpperCase() === 'USD' ? 'US$ ' : L('$ ', 'AR$ ')) + num(r.precio);
      return { id: r.id, titulo: r.titulo, precio, foto: f ? '/uploads/puente-mercado/' + f : null };
    });
  } catch { return []; }
}
// Cuales de estos temas estan fijados (para los botones de moderar)
function fijadosDe(db, ids) {
  if (!ids.length) return new Set();
  try { return new Set(db.prepare(`SELECT message_id FROM pinned_messages WHERE message_id IN (${ids.map(() => '?').join(',')})`).all(...ids).map((r) => r.message_id)); } catch { return new Set(); }
}
function fijados(db, foros) {
  const ids = foros.map((f) => f.id);
  if (!ids.length) return [];
  try {
    return enSuIdioma(db, db.prepare(`SELECT m.id, m.channel_id, m.title, m.content, ${RESPUESTAS} AS respuestas FROM pinned_messages p
      JOIN messages m ON m.id = p.message_id
      WHERE m.channel_id IN (${ids.map(() => '?').join(',')}) AND m.thread_id IS NULL AND COALESCE(m.nsfw, 0) = 0
      ORDER BY p.pinned_at DESC, p.id DESC LIMIT 10`).all(...ids));
  } catch { return []; }
}

function temaDe(db, id) {
  const t = db.prepare(`SELECT m.id, m.channel_id, m.title, m.content, m.created_at, m.edited_at, m.tags, m.closed, m.nsfw, m.poll_data, m.user_id,
      ${AUTOR} AS autor, ${FOTO} AS avatar, ${USUARIO} AS usuario, ${foro.ACTIVIDAD} AS actividad
    FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.id = ? AND m.thread_id IS NULL`).get(id);
  return t ? enSuIdioma(db, [t])[0] : t;
}

function respuestasDe(db, temaId, pagina) {
  const total = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE thread_id = ?').get(temaId).n;
  const filas = db.prepare(`SELECT m.id, m.content, m.created_at, m.edited_at, m.user_id, m.reply_to, ${AUTOR} AS autor, ${FOTO} AS avatar, ${USUARIO} AS usuario
    FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.thread_id = ? ORDER BY m.created_at, m.id LIMIT ? OFFSET ?`)
    .all(temaId, RESPUESTAS_POR_PAGINA, (pagina - 1) * RESPUESTAS_POR_PAGINA);
  return { total, filas: enSuIdioma(db, filas) };
}

// A quien le responde cada respuesta de una pagina ("Responder" en una respuesta: reply_to), para la cita de arriba de
// su texto (el dueño, 10/12/2026: "debería verse una cita de ese mensaje para que se entienda que le estoy
// respondiendo"): el autor, el principio del texto y la pagina del tema donde esta. No va si responde al tema mismo
// (es una respuesta comun) ni si el mensaje es de otro tema; si ya no esta o no se muestra, va cerrada (sin el texto)
function citasDe(db, temaId, filas) {
  const out = new Map();
  const ids = [...new Set(filas.map((r) => r.reply_to).filter((x) => Number.isInteger(x) && x > 0 && x !== temaId))];
  if (!ids.length) return out;
  const enPagina = new Set(filas.map((r) => r.id));
  const citadas = new Map(enSuIdioma(db, db.prepare(`SELECT m.id, m.thread_id, m.title, m.content, m.created_at, ${AUTOR} AS autor, ${FOTO} AS avatar, ${USUARIO} AS usuario,
      (COALESCE(m.nsfw, 0) = 0 AND COALESCE(m.burn_seconds, 0) = 0 AND m.destruct_at IS NULL AND COALESCE(m.is_archived, 0) = 0) AS visible
    FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.id IN (${ids.map(() => '?').join(',')})`).all(...ids)).map((q) => [q.id, q]));
  const antes = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE thread_id = ? AND (created_at < ? OR (created_at = ? AND id < ?))');
  for (const id of ids) {
    const q = citadas.get(id);
    if (q && q.thread_id !== temaId) continue;
    if (!q || !q.visible) { out.set(id, { cerrada: true }); continue; }
    // (la pagina: 0 si esta en esta misma)
    const pagina = enPagina.has(id) ? 0 : Math.floor(antes.get(temaId, q.created_at, q.created_at, id).n / RESPUESTAS_POR_PAGINA) + 1;
    out.set(id, { id, autor: q.autor, avatar: q.avatar, pagina, texto: resumen(q.content, 220) || (fotosDe(q.content).length ? L('📷 Foto', '📷 Photo') : '') });
  }
  return out;
}

function respuestaDe(db, temaId, respId) {
  if (!respId) return null;
  const r = db.prepare(`SELECT m.id, m.content, m.created_at, m.edited_at, m.user_id, ${AUTOR} AS autor, ${FOTO} AS avatar, ${USUARIO} AS usuario
    FROM messages m LEFT JOIN users u ON u.id = m.user_id
    WHERE m.id = ? AND m.thread_id = ? AND COALESCE(m.nsfw, 0) = 0 AND COALESCE(m.burn_seconds, 0) = 0 AND m.destruct_at IS NULL AND COALESCE(m.is_archived, 0) = 0`)
    .get(respId, temaId);
  return r ? enSuIdioma(db, [r])[0] : null;
}

// Las reacciones de cada mensaje (con los me gusta del foro viejo de quien no tiene cuenta), por emoji
function reaccionesDe(db, ids) {
  const out = new Map();
  if (!ids.length) return out;
  const sumar = (id, emoji, n) => { if (!out.has(id)) out.set(id, new Map()); const m = out.get(id); m.set(emoji, (m.get(emoji) || 0) + n); };
  for (const r of db.prepare(`SELECT message_id, emoji, COUNT(*) AS n FROM reactions WHERE message_id IN (${ids.map(() => '?').join(',')}) GROUP BY message_id, emoji`).all(...ids)) sumar(r.message_id, r.emoji, r.n);
  try {
    const viejas = foro.megustaEnReacciones(db, ids, new Map());
    for (const [id, lista] of viejas) for (const r of lista) sumar(id, r.emoji, 1);
  } catch { /* sin el foro viejo */ }
  return out;
}

function encuestaDe(db, tema) {
  if (!tema.poll_data) return null;
  let p;
  try { p = JSON.parse(tema.poll_data); } catch { return null; }
  if (!p || !Array.isArray(p.options)) return null;
  const votos = p.options.map(() => 0);
  for (const v of db.prepare('SELECT option_index, COUNT(*) AS n FROM poll_votes WHERE message_id = ? GROUP BY option_index').all(tema.id)) if (votos[v.option_index] != null) votos[v.option_index] += v.n;
  try { for (const v of foro.votosViejos(db, [tema.id]).get(tema.id) || []) if (votos[v.option_index] != null) votos[v.option_index]++; } catch { /* sin el foro viejo */ }
  const e = idioma === 'en' ? traduccion.encuestaEnIngles(db, tema.id, p) : traduccion.encuestaDe(p);
  return { pregunta: e.pregunta, multi: !!p.multiVote, opciones: e.opciones.map((texto, i) => ({ texto, votos: votos[i] })), total: votos.reduce((a, b) => a + b, 0) };
}

const tituloDe = (t) => foro.tituloDe(t) || L('Tema', 'Topic');
const dirTema = (t) => R(`/tema/${t.id}-${slug(tituloDe(t))}`);
// Los temas que ya estan en ingles (foroTraduccion.js listos), un minuto guardados: Map(tema -> { en, leer }). Una lista (el
// inicio, una categoria, lo de una persona) esta en ingles cuando lo estan casi todos sus temas
let listosLeidos = { en: 0, mapa: new Map() };
function temasEnIngles(db) {
  if (Date.now() - listosLeidos.en >= 60e3) listosLeidos = { en: Date.now(), mapa: traduccion.listos(db) };
  return listosLeidos.mapa;
}
const listaEnIngles = (db, ids) => { const m = temasEnIngles(db); return ids.length > 0 && ids.filter((id) => m.has(id)).length >= ids.length * 0.7; };

// ── Cuantas veces se leyo cada tema ─────────────────────────
// Una por persona (su direccion) cada seis horas; sin contar a los buscadores ni a los que arman vistas previas.
const ROBOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|twitter|embedly|quora|pinterest|vkshare|skype|slack|headless|curl|wget|python|go-http|java\/|libwww|httpclient|axios|node-fetch|lighthouse|google(?:-|other)|feedfetcher|mediapartners|chatgpt|claude-|perplexity|meta-external/i;
let tablaLecturas = false;
function lecturasLista(db) {
  if (tablaLecturas) return true;
  try {
    db.exec('CREATE TABLE IF NOT EXISTS foro_lecturas (message_id INTEGER PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0, ultima INTEGER)');
    tablaLecturas = true;
  } catch (err) { console.warn('[foro web] lecturas:', err.message); }
  return tablaLecturas;
}
const vistosHace = new Map();
function contarLectura(db, req, temaId) {
  if (req.method !== 'GET' || ROBOT.test(String(req.headers['user-agent'] || '')) || !lecturasLista(db)) return;
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
  const clave = crypto.createHash('sha1').update(ip + '|' + temaId).digest('base64');
  const ahora = Date.now();
  if (vistosHace.has(clave) && ahora - vistosHace.get(clave) < 6 * 3600e3) return;
  vistosHace.set(clave, ahora);
  if (vistosHace.size > 50000) for (const [k, t] of vistosHace) { if (ahora - t > 6 * 3600e3 || vistosHace.size > 40000) vistosHace.delete(k); else break; }
  try {
    db.prepare('INSERT INTO foro_lecturas (message_id, n, ultima) VALUES (?, 1, ?) ON CONFLICT(message_id) DO UPDATE SET n = n + 1, ultima = excluded.ultima').run(temaId, ahora);
  } catch (err) { console.warn('[foro web] lectura:', err.message); }
}
function lecturasDe(db, ids) {
  const out = new Map();
  if (!ids.length || !lecturasLista(db)) return out;
  try { for (const r of db.prepare(`SELECT message_id, n FROM foro_lecturas WHERE message_id IN (${ids.map(() => '?').join(',')})`).all(...ids)) out.set(r.message_id, r.n); } catch { /* sin la tabla */ }
  return out;
}

// ── Los dibujos ───────────────────────────────────────────

// Iconos de trazo, como los de X
const I = {
  com: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  mg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v10H4V10zm3 10h7.2a2 2 0 0 0 2-1.6l1.4-7A2 2 0 0 0 18.6 9H14l.8-3.8A1.6 1.6 0 0 0 13.2 3h-.2L9 9.3V20z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  ojo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  comp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 13v5.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  casa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z" fill="currentColor"/></svg>',
  yo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm-8 9c0-4 3.6-7 8-7s8 3 8 7v.5H4z" fill="currentColor"/></svg>',
  gente: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm7.5 1a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM2 20c0-3.6 3.1-6 7-6s7 2.4 7 6v1H2zm15.4-6.2c2.7.3 4.6 2.2 4.6 4.7V21h-4v-1c0-2.4-.9-4.6-2.4-6.1z" fill="currentColor"/></svg>',
  mas: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  flecha: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  candado: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z" fill="currentColor"/></svg>',
  lupa: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="m15.5 15.5 5 5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  globo: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3 12h18M12 3c2.6 2.5 4 5.6 4 9s-1.4 6.5-4 9c-2.6-2.5-4-5.6-4-9s1.4-6.5 4-9z" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  lapiz: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  // (los avisos de un tema: suscripto y sin suscribir)
  campana: '<svg class="si" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 16.2v-5a6 6 0 0 0-12 0v5l-1.7 2.2h15.4zM10 20.6a2.1 2.1 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  campanaNo: '<svg class="no" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 16.2v-5a6 6 0 0 0-12 0v5l-1.7 2.2h15.4zM10 20.6a2.1 2.1 0 0 0 4 0M4 4l16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

function avatarHtml(avatar, autor, s, clase = 'av', extra = '') {
  const src = delChat(avatar, s);
  if (src) return `<img class="${clase}"${extra} src="${esc(miniDe(src, /perfil-av/.test(clase) ? 320 : 160) || src)}" alt="" loading="lazy" width="40" height="40">`;
  const paleta = ['#5865f2', '#ee2d6f', '#3ba55d', '#e67e22', '#1abc9c', '#a78bfa'];
  const k = [...String(autor || '?')].reduce((a, c) => a + c.codePointAt(0), 0);
  return `<span class="${clase} letra"${extra} style="background:${paleta[k % paleta.length]}" aria-hidden="true">${esc(String(autor || '?').trim().charAt(0).toUpperCase() || '?')}</span>`;
}

// Todos los que dieron me gusta a un tema (la ventanita que se abre al mantener apretado el 👍): las cuentas, de la mas
// reciente a la mas vieja, y despues los del foro viejo que no tienen cuenta
function quienesGustan(db, id, max = 500) {
  const out = [];
  try {
    for (const r of db.prepare(`SELECT u.username, COALESCE(u.display_name, u.username) AS nombre, u.avatar
      FROM forum_votes v JOIN users u ON u.id = v.user_id WHERE v.value = 1 AND v.message_id = ?
      ORDER BY v.created_at DESC, v.rowid DESC LIMIT ?`).all(id, max)) out.push({ nombre: r.nombre, usuario: r.username, avatar: r.avatar });
  } catch (err) { console.warn('[foro web] quienes gustan:', err.message); }
  try {
    for (const q of (foro.megustaViejos(db, [id], { temas: true }).get(id) || []).slice().reverse()) if (out.length < max) out.push({ nombre: q.nombre, usuario: null, avatar: null });
  } catch (err) { console.warn('[foro web] me gusta viejos:', err.message); }
  return out;
}

// ── Los me gusta con las caritas apiladas de quienes los dieron ──
// Map(tema -> [{ nombre, avatar, usuario }]): las cuentas, de la mas reciente a la mas vieja, y despues los del foro
// viejo que no tienen cuenta (sin foto: la inicial)
function carasMg(db, ids) {
  const out = new Map();
  if (!ids.length) return out;
  const poner = (id, x) => { if (!out.has(id)) out.set(id, []); const l = out.get(id); if (l.length < 12) l.push(x); };
  try {
    for (const r of db.prepare(`SELECT v.message_id, u.username, COALESCE(u.display_name, u.username) AS nombre, u.avatar
      FROM forum_votes v JOIN users u ON u.id = v.user_id WHERE v.value = 1 AND v.message_id IN (${ids.map(() => '?').join(',')})
      ORDER BY v.created_at DESC, v.rowid DESC`).all(...ids)) poner(r.message_id, { nombre: r.nombre, avatar: r.avatar, usuario: r.username });
  } catch (err) { console.warn('[foro web] caras de los me gusta:', err.message); }
  try {
    for (const [id, lista] of foro.megustaViejos(db, ids, { temas: true })) for (const q of lista.slice().reverse()) poner(id, { nombre: q.nombre, avatar: null, usuario: null });
  } catch (err) { console.warn('[foro web] me gusta viejos:', err.message); }
  return out;
}
const MAX_CARAS = 3;
function carasHtml(lista, s) {
  const l = (lista || []).slice(0, MAX_CARAS);
  return `<span class="caras"${l.length ? '' : ' hidden'} aria-hidden="true">${l.map((x) => avatarHtml(x.avatar, x.nombre, s, 'cara',
    x.usuario ? ` data-u="${esc(String(x.usuario).toLowerCase())}"` : '')).join('')}</span>`;
}
// El cartelito al pasar el mouse: "Les gusta a Ana, Beto y 3 más"
function tituloMg(lista, n) {
  const nombres = (lista || []).slice(0, 3).map((x) => x.nombre);
  if (!n || !nombres.length) return L('Me gusta', 'Like');
  const resto = Math.max(0, n - nombres.length), y = L(' y ', ' and ');
  const quienes = resto > 0 ? `${nombres.join(', ')}${y}${num(resto)} ${L('más', 'more')}`
    : nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')}${y}${nombres[nombres.length - 1]}` : nombres[0];
  return L(`${n === 1 ? 'Le gusta' : 'Les gusta'} a ${quienes}`, `Liked by ${quienes}`);
}
// El boton de me gusta de un tema (en el feed y en el tema)
const botonMg = (id, n, lista, s) => `<button class="acc mg" type="button" data-megusta="${id}" data-n="${n}" title="${esc(tituloMg(lista, n))}">${I.mg}<span class="n">${num(n)}</span>${carasHtml(lista, s)}</button>`;
const dirUsuario = (usuario) => R(`/u/${encodeURIComponent(String(usuario).toLowerCase())}`);
// El nombre (y su foto) llevan a sus publicaciones, si es una cuenta
// (la foto sola no dice de quien es: el enlace lleva su nombre, para los buscadores y los lectores de pantalla)
const quienEnlace = (t, html) => (t.usuario ? `<a href="${esc(dirUsuario(t.usuario))}"${/<b>/.test(html) ? '' : ` aria-label="${esc(t.autor)}"`}>${html}</a>` : html);
const categoria = (f, etiqueta = 'a') => (f ? `<${etiqueta} class="cat" style="--c:${f.color}"${etiqueta === 'a' ? ` href="${esc(R('/' + f.slug))}"` : ''}>${esc(f.nombre)}</${etiqueta}>` : '');

// Las fotos de una publicacion en el feed: una grande, o de a dos, tres o cuatro, con "+N" si hay mas
function fotosHtml(fotos, dir, tit) {
  if (!fotos.length) return '';
  const n = fotos.length;
  const muestra = fotos.slice(0, 4);
  const resto = n - muestra.length;
  // (data-fotos: todas, tambien las del "+N", para verlas en grande deslizando de costado: foroWeb.cliente.js, 6/12/2026)
  return `<a class="post-fotos n${Math.min(n, 4)}" href="${esc(dir)}" aria-label="${L('Ver las fotos', 'See the photos')}" data-fotos="${esc(JSON.stringify(fotos))}">${muestra.map((f, i) =>
    `<span class="pf"><img ${fotoAchicada(f, n > 1 ? 640 : 960)} alt="${esc(tit)}" loading="lazy" decoding="async">${i === muestra.length - 1 && resto > 0 ? `<span class="mas">+${resto}</span>` : ''}</span>`).join('')}</a>`;
}

function postHtml(t, f, s, { votos, lecturas, caras, portadas, fijos }) {
  const tit = tituloDe(t);
  const dir = dirTema(t);
  const fotos = fotosDe(t.content);
  const portada = portadas && portadas.get(t.id);
  const video = portada ? null : videosDe(t.content)[0];
  const cita = primeraCita(t.content, s);
  const cuerpo = cita ? sinCitas(t.content, s) : t.content;
  const texto = resumen(video ? sinVideos(cuerpo) : cuerpo, 280);
  const mg = (votos.get(t.id) || {}).likes || 0;
  const lec = lecturas.get(t.id) || 0;
  const url = s.foro + dir;
  return `<article class="post" data-tema="${t.id}"${f ? ` data-canal="${esc(f.code)}"` : ''}${fijos && fijos.has(t.id) ? ' data-fijado="1"' : ''}${t.closed ? ' data-cerrado="1"' : ''}>
  <header class="post-cab">${quienEnlace(t, avatarHtml(t.avatar, t.autor, s))}<div class="quien">${quienEnlace(t, `<b>${esc(t.autor)}</b>`)}${t.usuario ? `<span class="h">@${esc(String(t.usuario).toLowerCase())}</span>` : ''}<span class="h">·</span><a class="h" href="${esc(dir)}"><time datetime="${esc(iso(t.created_at))}" title="${esc(fechaHora(t.created_at))}">${esc(hace(t.created_at))}</time></a></div>${categoria(f)}</header>
  <a class="post-link" href="${esc(dir)}"${sinTraducir(t)}><h2 class="post-titulo">${t.closed ? `<span class="cerrado" title="${L('Tema cerrado', 'Closed topic')}">${I.candado}</span>` : ''}${esc(tit)}</h2>${texto && texto !== tit ? `<p class="post-texto">${conEmojis(esc(texto), s)}</p>` : ''}</a>${CARTEL_FALTA(t)}
  ${cita ? citaHtml(cita, s) : ''}
  ${video ? `<div class="post-video">${videoHtml(video.dir, video.nombre)}</div>` : ''}
  ${portada ? `<a class="post-portada" href="${esc(dir)}" aria-label="${L('Leer', 'Read')}"><img ${fotoAchicada(portada)} alt="${esc(tit)}" loading="lazy" decoding="async"></a>` : fotosHtml(fotos, dir, tit)}
  <footer class="acciones">
    <a class="acc" href="${esc(dir)}#respuestas" title="${L('Respuestas', 'Replies')}">${I.com}<span>${num(t.respuestas)}</span></a>
    ${botonMg(t.id, mg, caras && caras.get(t.id), s)}
    ${lec ? `<span class="acc lect" title="${L('Lecturas', 'Views')}">${I.ojo}<span>${num(lec)}</span></span>` : ''}
    <button class="acc comp" type="button" data-compartir="${esc(url)}" data-titulo="${esc(tit)}" title="${L('Compartir', 'Share')}">${I.comp}<span>${L('Compartir', 'Share')}</span></button>
  </footer>
</article>`;
}

function paginas(actual, total, dir, extra = '') {
  if (total <= 1) return '';
  const enlace = (n, txt, rel) => `<a href="${esc(dir)}${n > 1 || extra ? `?${[extra, n > 1 ? `pagina=${n}` : ''].filter(Boolean).join('&')}` : ''}"${rel ? ` rel="${rel}"` : ''}>${txt}</a>`;
  const partes = [];
  if (actual > 1) partes.push(enlace(actual - 1, L('‹ Anterior', '‹ Previous'), 'prev'));
  const desde = Math.max(1, actual - 2), hasta = Math.min(total, actual + 2);
  if (desde > 1) partes.push(enlace(1, '1'), desde > 2 ? '<span>…</span>' : '');
  for (let n = desde; n <= hasta; n++) partes.push(n === actual ? `<span class="actual">${n}</span>` : enlace(n, String(n)));
  if (hasta < total) partes.push(hasta < total - 1 ? '<span>…</span>' : '', enlace(total, String(total)));
  if (actual < total) partes.push(enlace(actual + 1, L('Siguiente ›', 'Next ›'), 'next'));
  return `<nav class="paginas" aria-label="${L('Páginas', 'Pages')}">${partes.join('')}</nav>`;
}

// ── Las paginas ───────────────────────────────────────────

// Cambian al cambiar el estilo o lo del navegador (los archivos van con esa huella en ?v=)
const ARCHIVOS = {
  estilo: path.join(__dirname, 'foroWeb.css'),
  cliente: path.join(__dirname, 'foroWeb.cliente.js'),
  puente: path.join(__dirname, 'foroPuente.cliente.js'),
  editor: path.join(__dirname, 'foroEditor.cliente.js'),
};
const huellas = {};
function leer(cual) {
  const st = fs.statSync(ARCHIVOS[cual]);
  const k = `${st.size}:${st.mtimeMs}`;
  if (!huellas[cual] || huellas[cual].k !== k) {
    const body = fs.readFileSync(ARCHIVOS[cual], 'utf8');
    huellas[cual] = { k, body, v: crypto.createHash('md5').update(body).digest('hex').slice(0, 10) };
  }
  return huellas[cual];
}

// La politica de la pagina: la barra (barra.js y barra.css del chat), la ventanita de mensajes y la pagina puente (el
// chat), y que la pueda mostrar CV Chat adentro (el boton del foro)
function politica(s) {
  return [
    "default-src 'self'", `script-src 'self' ${s.chat}`, `style-src 'self' 'unsafe-inline' ${s.chat}`, "img-src 'self' data: blob: https:",
    `connect-src 'self' ${s.chat}`, `frame-src ${s.chat} https://www.youtube.com https://www.youtube-nocookie.com`, `font-src 'self' ${s.chat} data:`,
    "media-src 'self' blob: https:", "object-src 'none'", "base-uri 'self'", `form-action 'self' ${s.chat}`, `frame-ancestors 'self' ${s.chat}`,
  ].join('; ');
}

// Cuanto puede pesar un archivo, en MB: el mismo limite del chat (Configuracion del servidor)
function topeMb() {
  try { return parseInt(getDb().prepare("SELECT value FROM server_settings WHERE key = 'max_upload_mb'").get()?.value, 10) || 25; } catch { return 25; }
}

// canonica: la direccion de la pagina para los buscadores (una sola por contenido); compartida: la de la vista previa, si es
// otra (el enlace a una respuesta es la misma pagina del tema, pero al compartirlo se ve la respuesta)
// articulo (un tema): { publicado, modificado, autor, seccion }, para que al compartirlo se vea como un articulo;
// tarjeta: la imagen es la tarjeta del tema (1200x630). datos: lo que necesita foroWeb.cliente.js
// otra: la direccion de esta misma pagina en el otro idioma (adonde lleva el ES · EN de la barra); conOtra: si ademas ya esta
// en los dos idiomas de verdad, y entonces cada una les dice a los buscadores cual es la otra (hreflang)
// La tarjeta del foro (la imagen al compartir el inicio, una categoria o la pagina de alguien; el dueño, 4/12/2026: "la
// card del foro dice cv chat. deberia ser algo mas del foro"): tools/puente/web/tapas/foro.jpg, propia del servidor como
// las de los juegos y la del chat. Lleva su version (tamaño y fecha) para que WhatsApp y X pidan la nueva si cambia.
// Si no esta, la del chat
function tarjetaDelForo(s) {
  try {
    const st = fs.statSync(path.join(DIR_PUENTE, 'web', 'tapas', 'foro.jpg'));
    return `${s.chat}/puente/tapas/foro.jpg?v=${st.size.toString(36)}${Math.round(st.mtimeMs).toString(36)}`;
  } catch { return null; }
}
function pagina(s, { titulo, descripcion, canonica, compartida, imagen, tarjeta, cuerpo, ld, sinIndice, articulo, datos, clase, otra, conOtra }) {
  const tituloCompleto = titulo ? `${titulo} · ${NOMBRE()}` : NOMBRE();
  const otraEntera = otra || enElOtro(() => R('/'));
  const deIdioma = { [idioma]: canonica, [elOtro()]: s.foro + otraEntera };
  if (!tarjeta && !imagen) tarjeta = tarjetaDelForo(s);
  const img = tarjeta || imagen || `${s.chat}/puente/tapas/chat.jpg`;
  const tituloCorto = titulo || NOMBRE();
  const metasArticulo = articulo ? [
    articulo.publicado ? `<meta property="article:published_time" content="${esc(articulo.publicado)}">` : '',
    articulo.modificado ? `<meta property="article:modified_time" content="${esc(articulo.modificado)}">` : '',
    articulo.autor ? `<meta property="article:author" content="${esc(articulo.autor)}">` : '',
    articulo.seccion ? `<meta property="article:section" content="${esc(articulo.seccion)}">` : '',
  ].filter(Boolean).join('\n') : '';
  // (el editor grande se baja recien cuando se abre: foroEditor.cliente.js)
  const config = { chat: s.chat, foro: s.foro, editor: `/editor.js?v=${leer('editor').v}`, maxMb: topeMb(), otro: otraEntera, ...datos };
  return `<!doctype html>
<html lang="${idioma}" data-otro="${esc(otraEntera)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content">
<title>${esc(tituloCompleto)}</title>
${descripcion ? `<meta name="description" content="${esc(descripcion)}">` : ''}
${canonica ? `<link rel="canonical" href="${esc(canonica)}">` : ''}
${conOtra && canonica && !sinIndice ? [['es', deIdioma.es], ['en', deIdioma.en], ['x-default', deIdioma.en]].map(([l, d]) => `<link rel="alternate" hreflang="${l}" href="${esc(d)}">`).join('\n') : ''}
<meta name="robots" content="${sinIndice ? 'noindex' : 'max-image-preview:large'}">
<link rel="alternate" type="application/rss+xml" title="${NOMBRE()}" href="${R('/rss.xml')}">
<meta property="og:site_name" content="${NOMBRE()}">
<meta property="og:locale" content="${L('es_AR', 'en_US')}">
<meta property="og:type" content="${articulo ? 'article' : 'website'}">
<meta property="og:title" content="${esc(tituloCorto)}">
${descripcion ? `<meta property="og:description" content="${esc(descripcion)}">` : ''}
${compartida || canonica ? `<meta property="og:url" content="${esc(compartida || canonica)}">` : ''}
<meta property="og:image" content="${esc(img)}">
${tarjeta ? '<meta property="og:image:type" content="image/jpeg">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">' : ''}
<meta property="og:image:alt" content="${esc(tituloCorto)}">
${metasArticulo}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(tituloCorto)}">
${descripcion ? `<meta name="twitter:description" content="${esc(descripcion)}">` : ''}
<meta name="twitter:image" content="${esc(img)}">
<meta name="theme-color" content="#1a1a1e">
<link rel="icon" href="${esc(s.chat)}/puente/icono-192.png" type="image/png">
<link rel="preload" href="${esc(s.chat)}/puente/letras/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${esc(s.chat)}/puente/barra.css">
<link rel="stylesheet" href="/estilo.css?v=${leer('estilo').v}">
<script src="${esc(s.chat)}/puente/barra.js" defer></script>
<script src="/foro.js?v=${leer('cliente').v}" defer></script>
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body class="${esc(clase || '')}" data-foro="${esc(JSON.stringify(config))}">
<div id="cvf">${cuerpo}</div>
</body>
</html>`;
}

// El buscador (la caja; foroWeb.cliente.js le pone las sugerencias mientras se escribe). En la PC va arriba de la
// columna de la derecha, como en X; en pantallas medianas (sin esa columna), arriba de la de la izquierda; en el celu,
// la lupa de la fila de categorias (o de arriba de un tema) lo abre en toda la pantalla
function buscadorHtml(q = '', clase = '') {
  return `<form class="buscador${clase ? ' ' + clase : ''}" action="${R('/buscar')}" method="get" role="search" data-buscador>
    <label class="bus-campo">${I.lupa}<input type="search" name="q" value="${esc(q)}" placeholder="${L('Buscar en el foro', 'Search the forum')}" autocomplete="off" enterkeyhint="search" maxlength="120" aria-label="${L('Buscar en el foro', 'Search the forum')}"></label>
    <div class="bus-sug" hidden></div>
  </form>`;
}

// La foto de una persona para los buscadores, con su direccion entera
const fotoDePerfil = (avatar, s) => { const f = delChat(avatar, s); return f && f.startsWith('/') ? s.foro + f : f; };

// La columna de la izquierda: Inicio, Mis publicaciones (con la sesion) y las categorias
function navHtml(foros, actual, { inicio = false, siguiendo = false, buscando = false } = {}) {
  return `<aside class="nav" aria-label="${L('Secciones', 'Sections')}">
    ${buscando ? '' : buscadorHtml('', 'en-nav')}
    <a class="item${inicio ? ' activo' : ''}" href="${R('/')}">${I.casa}<span>${L('Inicio', 'Home')}</span></a>
    <a class="item solo-sesion${siguiendo ? ' activo' : ''}" href="${R('/siguiendo')}" data-siguiendo${siguiendo ? '' : ' hidden'}>${I.gente}<span>${L('Siguiendo', 'Following')}</span></a>
    <a class="item solo-sesion" href="${R('/')}" data-mias hidden>${I.yo}<span>${L('Mis publicaciones', 'My posts')}</span></a>
    <h3>${L('Categorías', 'Categories')}</h3>
    ${foros.map((f) => `<a class="cat-item${actual && actual.id === f.id ? ' activo' : ''}" style="--c:${f.color}" href="${esc(R('/' + f.slug))}"><span class="dot"></span><span>${esc(f.nombre)}</span></a>`).join('')}
    <button class="crear" type="button" data-crear>${L('Crear publicación', 'Create post')}</button>
  </aside>`;
}
// En el celu, las categorias son una fila de chips arriba del feed
// ("Todas" se ve elegida solo en el inicio: en Siguiendo o en la pagina de una persona es la forma de volver al inicio)
function chipsHtml(foros, actual, inicio = !actual) {
  return `<nav class="chips-m" aria-label="${L('Categorías', 'Categories')}"><a class="chip chip-bus" href="${R('/buscar')}" data-buscar-cel aria-label="${L('Buscar en el foro', 'Search the forum')}">${I.lupa}</a><a class="chip${inicio ? ' activa' : ''}" href="${R('/')}">${L('Todas', 'All')}</a>${foros.map((f) =>
    `<a class="chip${actual && actual.id === f.id ? ' activa' : ''}" style="--c:${f.color}" href="${esc(R('/' + f.slug))}"><i></i>${esc(f.nombre)}</a>`).join('')}</nav>`;
}
// El boton Seguir (de una persona con cuenta): foroWeb.cliente.js lo esconde si es uno mismo y pone "Siguiendo"
const botonSeguir = (usuario, clase = '') => (usuario ? `<button class="btn-seguir${clase ? ' ' + clase : ''}" type="button" data-seguir="${esc(String(usuario).toLowerCase())}">${L('Seguir', 'Follow')}</button>` : '');
function derechaHtml(db, foros, porId, s, { buscando = false } = {}) {
  const top = masComentados(db, foros);
  const gente = paraSeguir(db, foros);
  // (arriba, "Ahora en CV Chat": quien esta en el chat y sus canales con movimiento; lo llena foroWeb.cliente.js)
  return `<aside class="der">
    ${buscando ? '' : buscadorHtml('', 'en-der')}
    <div class="bloque ahora-chat" data-ahora-chat hidden></div>
    ${top.length ? `<div class="bloque"><h3>${L('Los más comentados', 'Most discussed')}</h3>${top.map((t) => {
      const f = porId.get(t.channel_id);
      return `<a class="trend" href="${esc(dirTema(t))}">${f ? `<div class="trend-c" style="--c:${f.color}">${esc(f.nombre)}</div>` : ''}<div class="trend-t"${sinTraducir(t)}>${esc(tituloDe(t))}</div><div class="trend-n">${cuantosDe(t.respuestas, 'respuestas')}</div></a>`;
    }).join('')}</div>` : ''}
    ${gente.length ? `<div class="bloque" data-para-seguir><h3>${L('Para seguir', 'Who to follow')}</h3>${gente.map((g) => `<div class="persona" data-persona="${esc(String(g.username).toLowerCase())}">
      <a href="${esc(dirUsuario(g.username))}" aria-label="${esc(g.nombre)}">${avatarHtml(g.avatar, g.nombre, s)}</a>
      <a class="persona-t" href="${esc(dirUsuario(g.username))}"><b>${esc(g.nombre)}</b><span>${cuantosDe(g.temas, 'temas')}</span></a>
      ${botonSeguir(g.username)}
    </div>`).join('')}</div>` : ''}
    ${pieDer(s)}
  </aside>`;
}
const pieDer = (s) => `<div class="pie-der"><a href="${R('/')}">${L('Foro', 'Forum')}</a> · <a href="${esc(s.web)}/">Círculo Vicioso</a> · <a href="${esc(s.chat)}/app">CV Chat</a> · <a href="${esc(s.web)}/legal">${L('Privacidad', 'Privacy')}</a></div>`;
// La cabecera del perfil unico (la pagina de cada persona): la portada, la foto, el nombre, sus numeros, Seguir y (con la
// sesion, foroWeb.cliente.js) "Mandar mensaje", sus medallas y sus partidas; y lo que vende en CV Marketplace
function perfilHtml(db, s, autor, nombre, total, seguidores) {
  const usuario = String(autor.username).toLowerCase();
  const tapa = portadaDePerfil(db, autor.id);
  const fondo = tapa && tapa.foto ? ` style="background-image:url('${esc(miniDe(tapa.foto, 960) || tapa.foto)}')"` : tapa && tapa.colores ? ` style="background:linear-gradient(135deg,${tapa.colores[0]},${tapa.colores[1]})"` : '';
  const ventas = ventasDe(db, autor.id);
  return `<header class="feed-cab perfil" data-perfil="${esc(usuario)}" data-perfil-id="${autor.id}">
    <div class="perfil-tapa${tapa ? '' : ' sin-tapa'}"${fondo}></div>
    <div class="perfil-cuerpo">
      ${avatarHtml(autor.avatar, nombre, s, 'av perfil-av')}
      <div class="perfil-fila">
        <div class="persona-datos"><h1>${esc(nombre)}</h1><p>@${esc(usuario)} · ${num(total)} ${total === 1 ? L('publicación', 'post') : L('publicaciones', 'posts')} · <span data-seguidores="${esc(usuario)}">${num(seguidores)}</span> ${seguidores === 1 ? L('seguidor', 'follower') : L('seguidores', 'followers')}</p></div>
        <div class="perfil-botones"><a class="btn-gris perfil-dm" href="${esc(s.chat)}/app?dm=${autor.id}" data-perfil-dm hidden>${L('Mandar mensaje', 'Send message')}</a>${botonSeguir(autor.username)}</div>
      </div>
      <div class="perfil-extra" data-perfil-extra hidden></div>
      ${ventas.length ? `<div class="perfil-mk"><h2>${L('En', 'On')} CV Marketplace</h2><div class="perfil-mk-grilla">${ventas.map((v) => `<a class="perfil-mk-it" href="${esc(s.marketplace)}/?id=${v.id}">${v.foto ? `<img src="${esc(miniDe(v.foto, 320) || v.foto)}" alt="" loading="lazy">` : '<span class="perfil-mk-sin"></span>'}<b>${esc(v.precio)}</b><span>${esc(v.titulo)}</span></a>`).join('')}</div></div>` : ''}
    </div>
  </header>`;
}
function fijadoHtml(lista, porId) {
  if (!lista.length) return '';
  const [p, ...otros] = lista;
  const linea = (t) => `<a class="fij-txt" href="${esc(dirTema(t))}"><b${sinTraducir(t)}>${esc(tituloDe(t))}</b><span class="n">· ${cuantosDe(t.respuestas, 'respuestas')}</span></a>`;
  return `<div class="fijado" data-fijados="${lista.map((t) => t.id).join(',')}">
    <span class="pin" aria-hidden="true">📌</span>${linea(p)}
    ${otros.length ? `<button class="mas1" type="button" data-fijados-mas aria-expanded="false" title="${L('Ver los otros fijados', 'See the other pinned topics')}">+${otros.length}</button>` : ''}
    <button class="x" type="button" data-fijados-cerrar title="${L('Ocultar', 'Hide')}" aria-label="${L('Ocultar los fijados', 'Hide the pinned topics')}">✕</button>
    ${otros.length ? `<div class="fij-otros" hidden>${otros.map((t) => `<div class="fij-otro"><span class="pin" aria-hidden="true">📌</span>${linea(t)}</div>`).join('')}</div>` : ''}
  </div>`;
}

const ORDEN = { activos: () => L('Activos', 'Active'), nuevos: () => L('Nuevos', 'New'), populares: () => L('Populares', 'Popular') };
const botonMas = () => `<button class="fab" type="button" data-crear aria-label="${L('Crear publicación', 'Create post')}">${I.mas}</button>`;

// El feed: todos los foros, uno (una categoria), lo de una persona o lo de las personas que sigue alguien
// (siguiendo: { autores }, la pagina "Siguiendo", que no se guarda: es de cada uno)
function feedHtml(db, s, { foroActual = null, autor = null, siguiendo = null, orden = 'nuevos', pagina: pag = 1 }) {
  const foros = forosPublicos(db);
  const porId = new Map(foros.map((f) => [f.id, f]));
  const de = foroActual ? [foroActual] : foros;
  const autores = autor ? [autor.id] : siguiendo ? siguiendo.autores : null;
  const { total, filas } = temasFeed(db, de, { orden, pagina: pag, autores });
  const paginasN = Math.max(1, Math.ceil(total / TEMAS_POR_PAGINA));
  if (pag > paginasN) return null;
  const ids = filas.map((t) => t.id);
  const votos = votesFor(db, 0, ids);
  const lecturas = lecturasDe(db, ids);
  const caras = carasMg(db, ids);
  const portadas = foro.portadas(db, ids);
  const fijos = fijadosDe(db, ids);
  const posts = filas.map((t) => postHtml(t, porId.get(t.channel_id), s, { votos, lecturas, caras, portadas, fijos })).join('\n');
  const dirDe = () => (foroActual ? R('/' + foroActual.slug) : autor ? dirUsuario(autor.username) : R(siguiendo ? '/siguiendo' : '/'));
  const dir = dirDe();
  // (el orden sin ?orden= en la direccion: los activos en el feed y en las categorias, los nuevos en la pagina de una persona
  // y en Siguiendo; el mismo de ordenDe)
  const porDefecto = autor || siguiendo ? 'nuevos' : 'activos';
  const pestana = (o, txt) => `<a class="${orden === o ? 'activa' : ''}" href="${esc(dir)}${o === porDefecto ? '' : `?orden=${o}`}"${orden === o ? ' aria-current="page"' : ''}>${txt}</a>`;
  const nombreAutor = autor ? (autor.display_name || autor.username) : '';
  const seguidores = autor ? seguidoresDe(db, autor.id) : 0;
  const cabecera = foroActual
    ? `<header class="feed-cab"><h1><span class="dot" style="--c:${foroActual.color}"></span>${esc(foroActual.nombre)}</h1>${foroActual.descripcion ? `<p>${esc(foroActual.descripcion)}</p>` : ''}</header>`
    : autor ? perfilHtml(db, s, autor, nombreAutor, total, seguidores)
      // (sin titulo ni explicacion a la vista, como el inicio: las pestañas quedan en el mismo lugar; el dueño, 12/12/2026)
      : siguiendo ? `<h1 class="oculto">${L('Siguiendo', 'Following')}</h1>`
        : `<h1 class="oculto">${NOMBRE()}</h1>`;
  const vacio = autor ? L('Todavía no publicó nada en el foro.', 'No posts in the forum yet.')
    : siguiendo ? (siguiendo.autores.length ? L('Las personas que seguís todavía no publicaron nada.', 'The people you follow haven\'t posted anything yet.')
      : L('Todavía no seguís a nadie. Tocá "Seguir" en un tema o en la página de una persona.', 'You don\'t follow anyone yet. Tap "Follow" on a topic or on someone\'s page.'))
      : L('Todavía no hay temas acá. ¡Escribí el primero!', 'No topics here yet. Write the first one!');
  const titulo = foroActual ? foroActual.nombre : autor ? L(`Publicaciones de ${nombreAutor}`, `Posts by ${nombreAutor}`) : siguiendo ? L('Siguiendo', 'Following') : null;
  const extra = orden !== porDefecto ? `orden=${orden}` : '';
  const trasDir = extra || pag > 1 ? `?${[extra, pag > 1 ? `pagina=${pag}` : ''].filter(Boolean).join('&')}` : '';
  const conOtra = !siguiendo && listaEnIngles(db, ids);
  return pagina(s, {
    titulo: titulo ? titulo + (pag > 1 ? ` (${L('página', 'page')} ${pag})` : '') : (pag > 1 ? `${L('Página', 'Page')} ${pag}` : null),
    descripcion: foroActual ? (foroActual.descripcion || L(`Los temas de ${foroActual.nombre} en el foro de Círculo Vicioso.`, `Topics about ${foroActual.nombre} on the Círculo Vicioso forum.`))
      : autor ? L(`Lo que publicó ${nombreAutor} en el foro de Círculo Vicioso.`, `What ${nombreAutor} posted on the Círculo Vicioso forum.`)
        : L('El foro del club Círculo Vicioso: temas largos, recomendaciones, tecnología, política, música, juegos y más.',
          'The forum of Círculo Vicioso, a club from Argentina: long reads, recommendations, tech, politics, music, games and more, in English.'),
    canonica: s.foro + dir + trasDir, otra: enElOtro(dirDe) + trasDir, conOtra,
    ld: foroActual ? buscadores.migas([[NOMBRE(), s.foro + R('/')], [foroActual.nombre]])
      : autor ? buscadores.datosPerfil({ nombre: nombreAutor, usuario: String(autor.username).toLowerCase(), url: s.foro + dir, foto: fotoDePerfil(autor.avatar, s), temas: total, seguidores }, idioma)
        : siguiendo ? null : { '@context': 'https://schema.org', '@type': 'WebSite', name: NOMBRE(), alternateName: 'CV Foro', url: s.foro + R('/'), inLanguage: idioma },
    // (los otros ordenes son los mismos temas, y la pagina de quien no publico nada no tiene que leer: fuera del buscador; en
    // ingles, tampoco una lista que todavia esta casi toda en castellano)
    sinIndice: !!siguiendo || !!extra || (!!autor && !total) || (idioma === 'en' && !conOtra),
    datos: {
      vista: 'feed', categoria: foroActual ? foroActual.code : null, autor: autor ? String(autor.username).toLowerCase() : null, siguiendo: !!siguiendo,
      foros: foros.map((f) => ({ code: f.code, nombre: f.nombre, slug: f.slug, color: f.color })),
    },
    clase: 'es-feed',
    cuerpo: `<div class="lay">
  ${navHtml(foros, foroActual, { inicio: !foroActual && !autor && !siguiendo, siguiendo: !!siguiendo })}
  <main class="centro">
    ${chipsHtml(foros, foroActual, !foroActual && !autor && !siguiendo)}
    ${!autor && !siguiendo ? '<a class="ahora-chat-m" data-ahora-chat-m hidden></a>' : ''}
    ${cabecera}
    ${autor ? '' : '<div class="compositor" id="compositor" data-compositor></div>'}
    ${siguiendo
      // (en Siguiendo, las mismas pestañas del inicio: las otras vuelven al foro de todos, en ese orden)
      ? `<nav class="pestanas" aria-label="${L('Orden', 'Sort')}"><a href="${R('/')}">${ORDEN.activos()}</a><a href="${R('/')}?orden=nuevos">${ORDEN.nuevos()}</a><a href="${R('/')}?orden=populares">${ORDEN.populares()}</a><a class="activa" href="${R('/siguiendo')}" aria-current="page">${L('Siguiendo', 'Following')}</a></nav>`
      // (en el feed y en las categorias, primero los activos: arriba lo que tuvo la ultima respuesta; el dueño, 12/12/2026)
      : `<nav class="pestanas" aria-label="${L('Orden', 'Sort')}">${(autor ? ['nuevos', 'activos', 'populares'] : ['activos', 'nuevos', 'populares']).map((o) => pestana(o, ORDEN[o]())).join('')}${!autor ? `<a class="solo-sesion" href="${R('/siguiendo')}" data-siguiendo hidden>${L('Siguiendo', 'Following')}</a>` : ''}</nav>`}
    ${!autor && !siguiendo && pag === 1 ? fijadoHtml(fijados(db, de), porId) : ''}
    ${posts || `<p class="vacio">${vacio}</p>`}
    ${paginas(pag, paginasN, dir, extra)}
  </main>
  ${derechaHtml(db, foros, porId, s)}
</div>
${autor ? '' : botonMas()}`,
  });
}

// ── La busqueda (/buscar; lo que se encuentra lo da foroBuscar.js) ──
const RESULTADOS_POR_PAGINA = 20;
const TIPOS_BUSCA = ['temas', 'respuestas', 'personas'];
// Los temas o las respuestas de esos ids, con quien los escribio (como en el feed)
function filasPorIds(db, ids) {
  if (!ids.length) return new Map();
  return new Map(enSuIdioma(db, db.prepare(`SELECT m.id, m.thread_id, m.channel_id, m.title, m.content, m.created_at, m.closed, m.user_id,
      ${AUTOR} AS autor, ${FOTO} AS avatar, ${USUARIO} AS usuario, ${RESPUESTAS} AS respuestas
    FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.id IN (${ids.map(() => '?').join(',')})`).all(...ids)).map((r) => [r.id, r]));
}
// La direccion de una respuesta: la pagina del tema donde esta y su marca (#r<id>)
function dirRespuesta(db, t, id) {
  const antes = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE thread_id = ? AND (created_at < (SELECT created_at FROM messages WHERE id = ?) OR (created_at = (SELECT created_at FROM messages WHERE id = ?) AND id < ?))').get(t.id, id, id, id).n;
  const pag = Math.floor(antes / RESPUESTAS_POR_PAGINA) + 1;
  return `${dirTema(t)}${pag > 1 ? `?pagina=${pag}` : ''}#r${id}`;
}
const CUANTOS = {
  es: { temas: ['tema', 'temas'], respuestas: ['respuesta', 'respuestas'], personas: ['persona', 'personas'], mensajes: ['mensaje', 'mensajes'], lecturas: ['lectura', 'lecturas'], votos: ['voto', 'votos'], seguidores: ['seguidor', 'seguidores'] },
  en: { temas: ['topic', 'topics'], respuestas: ['reply', 'replies'], personas: ['person', 'people'], mensajes: ['message', 'messages'], lecturas: ['view', 'views'], votos: ['vote', 'votes'], seguidores: ['follower', 'followers'] },
};
const deTipo = (n, tipo) => CUANTOS[idioma][tipo][n === 1 ? 0 : 1];
const cuantosDe = (n, tipo) => `${num(n)} ${deTipo(n, tipo)}`;

// La pagina de lo encontrado: la caja grande, las pestañas Temas, Respuestas y Personas (con cuantos hay), la
// categoria y el orden; de a RESULTADOS_POR_PAGINA (foroWeb.cliente.js trae las siguientes al bajar, como en el feed)
function buscarHtml(db, s, { q = '', tipo = 'temas', cat = '', orden = 'relevancia', pagina: pag = 1 }) {
  const foros = forosPublicos(db);
  const porId = new Map(foros.map((f) => [f.id, f]));
  const f = cat ? foros.find((x) => x.slug === cat) || null : null;
  const canales = (f ? [f] : foros).map((x) => x.id);
  const enc = q ? buscador.encontrar(q, canales, orden, idioma) : { ws: [], temas: [], respuestas: [] };
  const ws = enc.ws;
  const gente = ws.length ? buscador.personas(db, canales, ws) : [];
  const totales = { temas: enc.temas.length, respuestas: enc.respuestas.length, personas: gente.length };
  const lista = tipo === 'personas' ? gente : enc[tipo];
  const paginasN = Math.max(1, Math.ceil(lista.length / RESULTADOS_POR_PAGINA));
  if (pag > paginasN) return null;
  const parte = lista.slice((pag - 1) * RESULTADOS_POR_PAGINA, pag * RESULTADOS_POR_PAGINA);
  const params = (o = {}) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    const t = o.tipo || tipo, c = o.cat !== undefined ? o.cat : (f ? f.slug : ''), or = o.orden || orden;
    if (t !== 'temas') p.set('tipo', t);
    if (c) p.set('cat', c);
    if (or !== 'relevancia') p.set('orden', or);
    return p.toString();
  };
  const dirCon = (o) => R('/buscar') + (params(o) ? '?' + params(o) : '');

  let items = '';
  if (tipo === 'temas' && parte.length) {
    const filas = filasPorIds(db, parte.map((x) => x.d.id));
    const votos = votesFor(db, 0, parte.map((x) => x.d.id));
    items = parte.map(({ d }) => {
      const t = filas.get(d.id);
      if (!t) return '';
      const fo = porId.get(d.canal);
      const frag = buscador.fragmento(d, ws);
      return `<article class="res" data-res="t${d.id}">
  <div class="res-cab">${quienEnlace(t, avatarHtml(t.avatar, t.autor, s, 'av'))}<span class="quien">${quienEnlace(t, `<b>${esc(t.autor)}</b>`)}<span class="h">· <time datetime="${esc(iso(t.created_at))}" title="${esc(fechaHora(t.created_at))}">${esc(hace(t.created_at))}</time></span></span>${categoria(fo)}</div>
  <a class="res-t" href="${esc(dirTema(t))}">${buscador.tituloMarcado(d, ws) || esc(tituloDe(t))}</a>
  ${frag ? `<a class="res-x" href="${esc(dirTema(t))}">${conEmojis(frag, s)}</a>` : ''}
  <div class="res-pie"><span title="${L('Respuestas', 'Replies')}">${I.com}${num(t.respuestas)}</span><span title="${L('Me gusta', 'Likes')}">${I.mg}${num((votos.get(d.id) || {}).likes || 0)}</span></div>
</article>`;
    }).join('\n');
  } else if (tipo === 'respuestas' && parte.length) {
    const filas = filasPorIds(db, parte.map((x) => x.d.id));
    const temas = filasPorIds(db, [...new Set(parte.map((x) => x.d.tema))]);
    items = parte.map(({ d }) => {
      const r = filas.get(d.id), t = temas.get(d.tema);
      if (!r || !t) return '';
      const fo = porId.get(d.canal);
      return `<article class="res res-resp" data-res="r${d.id}">
  <div class="res-cab">${quienEnlace(r, avatarHtml(r.avatar, r.autor, s, 'av'))}<span class="quien">${quienEnlace(r, `<b>${esc(r.autor)}</b>`)}<span class="h">${L('respondió', 'replied')} · <time datetime="${esc(iso(r.created_at))}" title="${esc(fechaHora(r.created_at))}">${esc(hace(r.created_at))}</time></span></span>${categoria(fo)}</div>
  <div class="res-en">${L('en', 'in')} <a class="res-tema" href="${esc(dirTema(t))}">${esc(tituloDe(t))}</a></div>
  <a class="res-x" href="${esc(dirRespuesta(db, t, d.id))}">${conEmojis(buscador.fragmento(d, ws), s)}</a>
</article>`;
    }).join('\n');
  } else if (tipo === 'personas' && parte.length) {
    items = parte.map((g) => {
      const u = String(g.username).toLowerCase();
      return `<article class="res res-persona" data-res="u${g.id}"><div class="persona" data-persona="${esc(u)}">
  <a href="${esc(dirUsuario(g.username))}" aria-label="${esc(g.nombre)}">${avatarHtml(g.avatar, g.nombre, s, 'av grande')}</a>
  <a class="persona-t" href="${esc(dirUsuario(g.username))}"><b>${buscador.marcar(g.nombre, buscador.normal(g.nombre), ws)}</b><span>@${esc(u)} · ${cuantosDe(g.temas, 'temas')} · ${cuantosDe(g.mensajes, 'mensajes')}</span></a>
  ${botonSeguir(g.username)}
</div></article>`;
    }).join('\n');
  }

  const pestana = (t, txt) => `<a class="${tipo === t ? 'activa' : ''}" href="${esc(dirCon({ tipo: t }))}"${tipo === t ? ' aria-current="page"' : ''}>${txt}<span class="cuenta">${num(totales[t])}</span></a>`;
  const filtros = q && ws.length && tipo !== 'personas' ? `<form class="busca-filtros" action="${R('/buscar')}" method="get" data-filtros>
    <input type="hidden" name="q" value="${esc(q)}">${tipo !== 'temas' ? `<input type="hidden" name="tipo" value="${esc(tipo)}">` : ''}${orden !== 'relevancia' ? `<input type="hidden" name="orden" value="${esc(orden)}">` : ''}
    <select class="chip-sel" name="cat" aria-label="${L('Categoría', 'Category')}"><option value="">${L('Todas las categorías', 'All categories')}</option>${foros.map((x) => `<option value="${esc(x.slug)}"${f && x.id === f.id ? ' selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>
    <noscript><button class="btn-pub" type="submit">${L('Filtrar', 'Filter')}</button></noscript>
    <span class="orden-b" role="group" aria-label="${L('Orden', 'Sort')}"><a class="${orden === 'relevancia' ? 'activa' : ''}" href="${esc(dirCon({ orden: 'relevancia' }))}">${L('Más relevantes', 'Most relevant')}</a><a class="${orden === 'nuevos' ? 'activa' : ''}" href="${esc(dirCon({ orden: 'nuevos' }))}">${L('Más nuevos', 'Newest')}</a></span>
  </form>` : '';
  const en = f ? ` ${L('en', 'in')} ${esc(f.nombre)}` : '', con = L(`con «${esc(q)}»`, `with “${esc(q)}”`);
  let vacio = '';
  if (!q) vacio = `<p class="vacio">${L('Escribí qué querés buscar: busca en los títulos y los textos de los temas, en las respuestas y en las personas del foro.', 'Type what you are looking for: it searches the titles and texts of the topics, the replies and the people on the forum.')}</p>`;
  else if (!ws.length) vacio = `<p class="vacio">${L('Escribí al menos una palabra de dos letras.', 'Type at least one word of two letters.')}</p>`;
  else if (!items) {
    const otro = TIPOS_BUSCA.find((x) => x !== tipo && totales[x]);
    vacio = `<p class="vacio">${L('No hay', 'There are no')} ${deTipo(0, tipo)} ${con}${en}.${otro ? ` ${L('Hay', 'But there are')} ${cuantosDe(totales[otro], otro)}: <a class="lnk" href="${esc(dirCon({ tipo: otro }))}">${L('ver', 'see them')}</a>.` : ''}${f ? ` <a class="lnk" href="${esc(dirCon({ cat: '' }))}">${L('Buscar en todas las categorías', 'Search all categories')}</a>.` : ''}</p>`;
  }
  return pagina(s, {
    titulo: q ? `${L('Buscar', 'Search')}: ${q}` + (pag > 1 ? ` (${L('página', 'page')} ${pag})` : '') : L('Buscar', 'Search'),
    descripcion: L('Buscar en el foro de Círculo Vicioso.', 'Search the Círculo Vicioso forum.'),
    sinIndice: true, otra: enElOtro(() => dirCon({})) + (pag > 1 ? `${params() ? '&' : '?'}pagina=${pag}` : ''),
    datos: { vista: 'buscar', q, foros: foros.map((x) => ({ code: x.code, nombre: x.nombre, slug: x.slug, color: x.color })) },
    clase: 'es-buscar',
    cuerpo: `<div class="lay">
  ${navHtml(foros, f, { buscando: true })}
  <main class="centro">
    <header class="busca-cab"><h1 class="oculto">${L('Buscar en el foro', 'Search the forum')}</h1>${buscadorHtml(q, 'grande')}</header>
    ${q && ws.length ? `<nav class="pestanas" aria-label="${L('Qué buscar', 'What to search')}">${pestana('temas', L('Temas', 'Topics'))}${pestana('respuestas', L('Respuestas', 'Replies'))}${pestana('personas', L('Personas', 'People'))}</nav>` : ''}
    ${filtros}
    ${items ? `<p class="busca-n">${cuantosDe(lista.length, tipo)} ${con}${en}</p>` : ''}
    ${items || vacio}
    ${paginas(pag, paginasN, R('/buscar'), params())}
  </main>
  ${derechaHtml(db, foros, porId, s, { buscando: true })}
</div>
${botonMas()}`,
  });
}

// Lo que se sugiere mientras se escribe: los temas (con lo buscado en el titulo primero), las personas y las
// categorias; el HTML ya armado y escapado (los titulos con lo encontrado marcado)
function sugerenciasDe(db, s, foros, q) {
  const ws = buscador.palabras(q, idioma);
  if (!ws.length) return { q, temas: [], personas: [], categorias: [], total: 0 };
  const porId = new Map(foros.map((f) => [f.id, f]));
  const canales = foros.map((f) => f.id);
  const enc = buscador.encontrar(q, canales, 'relevancia', idioma);
  // (primero los que lo tienen en el titulo; si son pocos, hasta 3 con lo buscado en el texto, con un pedacito de ahi)
  const conTitulo = enc.temas.filter(({ d }) => buscador.enTitulo(d, ws));
  const enTexto = conTitulo.length >= 6 ? [] : enc.temas.filter(({ d }) => !buscador.enTitulo(d, ws)).slice(0, Math.min(3, 6 - conTitulo.length));
  const temas = [...conTitulo.slice(0, 6), ...enTexto].map(({ d }) => {
    const f = porId.get(d.canal);
    return {
      html: buscador.tituloMarcado(d, ws) || esc(d.titulo || L('Tema', 'Topic')), url: R(`/tema/${d.id}-${slug(d.titulo)}`), cat: f ? f.nombre : '', color: f ? f.color : '',
      x: buscador.enTitulo(d, ws) ? '' : buscador.fragmento(d, ws, 90),
    };
  });
  const personas = buscador.personas(db, canales, ws).slice(0, 3).map((g) => ({
    html: buscador.marcar(g.nombre, buscador.normal(g.nombre), ws), usuario: String(g.username).toLowerCase(), url: dirUsuario(g.username), av: avatarHtml(g.avatar, g.nombre, s, 'av'),
  }));
  const categorias = foros.filter((f) => { const n = buscador.normal(f.nombre); return ws.every((w) => n.includes(w)); })
    .slice(0, 3).map((f) => ({ nombre: f.nombre, url: R('/' + f.slug), color: f.color }));
  return { q, temas, personas, categorias, total: enc.temas.length + enc.respuestas.length };
}

// A quien nombrar con @ mientras se escribe (/menciones): las cuentas del club (genteDelClub), sin quien escribe.
// Primero la gente del tema (quien lo escribio y quien respondio, lo ultimo primero), despues a quien sigue, despues el
// resto; en cada grupo, quien tiene el usuario igual o que empieza con lo escrito, y despues quien escribio hace menos
// en CV Chat. Sin nada escrito despues de la @: la gente del tema, a quien sigue y quien anda escribiendo
const MENCIONES_MAX = 8;
let actividadLeida = { en: 0, mapa: new Map() };
function actividadDeLaGente(db) {
  if (Date.now() - actividadLeida.en < 10 * 60e3) return actividadLeida.mapa;
  const mapa = new Map();
  try {
    // (los ultimos 60.000 mensajes, por su numero: una pasada corta, cada 10 minutos)
    const ult = Number((db.prepare('SELECT MAX(id) AS m FROM messages').get() || {}).m) || 0;
    for (const r of db.prepare('SELECT user_id, MAX(id) AS u FROM messages WHERE id > ? AND user_id IS NOT NULL GROUP BY user_id').all(ult - 60000)) mapa.set(r.user_id, r.u);
  } catch { /* sin ese orden */ }
  actividadLeida = { en: Date.now(), mapa };
  return mapa;
}
function mencionables(db, s, yoId, q, tema) {
  const w = buscador.normal(String(q || '').replace(/^@+/, '').trim()).replace(/[^\p{L}\p{N}_-]+/gu, '').slice(0, 32);
  const act = actividadDeLaGente(db);
  const delTema = new Map(); // id -> lugar (0: quien escribio el tema)
  if (tema > 0) {
    try {
      const t = db.prepare('SELECT id, user_id FROM messages WHERE id = ? AND thread_id IS NULL').get(tema);
      if (t) {
        if (t.user_id) delTema.set(t.user_id, 0);
        for (const r of db.prepare('SELECT user_id, MAX(id) AS u FROM messages WHERE thread_id = ? AND user_id IS NOT NULL GROUP BY user_id ORDER BY u DESC LIMIT 60').all(t.id)) {
          if (!delTema.has(r.user_id)) delTema.set(r.user_id, delTema.size);
        }
      }
    } catch { /* sin la gente del tema */ }
  }
  const sigo = new Set(seguidosDe(db, yoId));
  const grupo = (g) => (delTema.has(g.id) ? 0 : sigo.has(g.id) ? 1 : 2);
  // 3: el usuario justo; 2: el usuario empieza asi; 1: una palabra del nombre
  const cuanto = (g) => (!w ? 0 : g.usuario === w ? 3 : g.usuario.startsWith(w) ? 2 : g.palabras.some((p) => p.startsWith(w)) ? 1 : -1);
  const lista = [];
  for (const g of genteDelClub().values()) {
    if (g.id === yoId) continue;
    const c = cuanto(g);
    if (c < 0) continue;
    if (!w && grupo(g) === 2 && !act.has(g.id)) continue;
    lista.push({ g, c, gr: grupo(g) });
  }
  lista.sort((a, b) => a.gr - b.gr || b.c - a.c || (a.gr === 0 ? delTema.get(a.g.id) - delTema.get(b.g.id) : 0)
    || (act.get(b.g.id) || 0) - (act.get(a.g.id) || 0) || a.g.nombre.localeCompare(b.g.nombre, 'es'));
  return lista.slice(0, MENCIONES_MAX).map(({ g }) => ({ usuario: g.username, nombre: g.nombre, av: avatarHtml(g.avatar, g.nombre, s, 'av') }));
}

// El indice del articulo: los titulos del texto (los h2, h3 y h4 de textoHtml) con un id para ir a cada uno
function conIndice(html) {
  const indice = [];
  let n = 0;
  const out = html.replace(/<h([234])>([\s\S]*?)<\/h\1>/g, (m, nivel, adentro) => {
    const id = 's' + (++n);
    const texto = adentro.replace(/<[^>]+>/g, '').trim();
    if (texto) indice.push({ id, nivel: Number(nivel), texto });
    return `<h${nivel} id="${id}">${adentro}</h${nivel}>`;
  });
  return { html: out, indice };
}
// Un tema en una lista de la columna de la derecha: el titulo y cuantas respuestas tiene
const temaCorto = (x) => `<a class="trend" href="${esc(dirTema(x))}"><div class="trend-t"${sinTraducir(x)}>${esc(tituloDe(x))}</div><div class="trend-n">${cuantosDe(x.respuestas, 'respuestas')}</div></a>`;
// La columna de la derecha de un tema (el dueño, 4/12/2026: "se siente muy desaprovechado ese espacio"): el indice del
// articulo (si tiene dos titulos o mas, y marca por donde se va leyendo), quien lo escribio (con Seguir y otros temas
// suyos) y mas de la categoria
function derechaTemaHtml(db, s, t, f, foros, indice) {
  const bloques = [];
  if (indice.length >= 2) {
    bloques.push(`<nav class="bloque indice" aria-label="${L('En este artículo', 'In this article')}"><h3>${L('En este artículo', 'In this article')}</h3>${indice.map((x) =>
      `<a class="ind-${x.nivel}" href="#${x.id}" data-indice="${x.id}">${x.texto}</a>`).join('')}</nav>`);
  }
  if (t.user_id && t.usuario) {
    const usuario = String(t.usuario).toLowerCase();
    const suyos = temasFeed(db, foros, { orden: 'nuevos', autores: [t.user_id] });
    const otros = suyos.filas.filter((x) => x.id !== t.id).slice(0, 3);
    const seg = seguidoresDe(db, t.user_id);
    bloques.push(`<div class="bloque autor-b">
      <div class="persona autor-p">
        <a href="${esc(dirUsuario(t.usuario))}" aria-label="${esc(t.autor)}">${avatarHtml(t.avatar, t.autor, s, 'av grande')}</a>
        <a class="persona-t" href="${esc(dirUsuario(t.usuario))}"><b>${esc(t.autor)}</b><span>@${esc(usuario)}</span></a>
      </div>
      <div class="autor-n">${cuantosDe(suyos.total, 'temas')} · <span data-seguidores="${esc(usuario)}">${num(seg)}</span> ${deTipo(seg, 'seguidores')}</div>
      ${botonSeguir(t.usuario, 'ancho')}
      ${otros.length ? `<div class="autor-mas">${L('Más de', 'More from')} ${esc(t.autor)}</div>${otros.map(temaCorto).join('')}` : ''}
    </div>`);
  }
  const mas = temasFeed(db, [f], { orden: 'activos' }).filas.filter((x) => x.id !== t.id).slice(0, 5);
  if (mas.length) bloques.push(`<div class="bloque"><h3>${L('Más en', 'More in')} ${esc(f.nombre)}</h3>${mas.map(temaCorto).join('')}</div>`);
  return `<aside class="der der-tema">
    ${buscadorHtml('', 'en-der')}
    ${bloques.join('\n    ')}
    ${pieDer(s)}
  </aside>`;
}

function temaHtml(db, s, t, f, pag, respId = 0) {
  const { total, filas } = respuestasDe(db, t.id, pag);
  const paginasN = Math.max(1, Math.ceil(total / RESPUESTAS_POR_PAGINA));
  if (pag > paginasN) return null;
  const tit = tituloDe(t);
  const dir = dirTema(t);
  const url = s.foro + dir;
  const mgTema = ((votesFor(db, 0, [t.id]).get(t.id)) || {}).likes || 0;
  const carasTema = carasMg(db, [t.id]).get(t.id) || [];
  const lecturas = lecturasDe(db, [t.id]).get(t.id) || 0;
  const reacciones = reaccionesDe(db, filas.map((r) => r.id));
  const encuesta = encuestaDe(db, t);
  // Las fotos quedan donde las puso quien escribio (4/12: antes la primera salia del texto y se veia arriba, de portada);
  // la primera es la imagen de la vista previa cuando se comparte
  const tapa = portadaDe(db, t.id);
  const deVideo = tapa || foro.fotoDe(t.content) ? null : tapaDeVideo(t.content);
  const portada = tapa || fotosDe(t.content)[0] || (deVideo && deVideo.dir) || null;
  const contenido = t.content;
  const { html: textoArt, indice } = pag === 1 ? conIndice(conTextoDeFoto(tit, () => textoHtml(contenido, s, 0, true))) : { html: '', indice: [] };
  const foros = forosPublicos(db);
  const reaccionesHtml = (r) => {
    const id = r.id;
    const m = reacciones.get(id);
    const mg = m ? m.get('👍') || 0 : 0;
    const otras = m ? [...m.entries()].filter(([e]) => e !== '👍') : [];
    return `<div class="resp-mini">
      <button class="acc mg chico" type="button" data-reaccion="${id}" data-n="${mg}" title="${L('Me gusta', 'Like')}">${I.mg}<span class="n">${num(mg)}</span></button>
      ${otras.map(([e, n]) => `<span class="reaccion">${esc(e)} <b>${num(n)}</b></span>`).join('')}
      <button class="acc chico" type="button" data-citar="${id}" data-autor="${esc(rAutor(id))}">${L('Responder', 'Reply')}</button>
      <button class="acc chico" type="button" data-compartir="${esc(url + (pag > 1 ? `?pagina=${pag}&r=${id}` : `?r=${id}`) + `#r${id}`)}" data-titulo="${esc(`${r.autor} ${L('en', 'in')} ${tit}`)}" title="${L('Compartir', 'Share')}" aria-label="${L('Compartir', 'Share')}">${I.comp}</button>
      ${r.user_id ? `<button class="acc chico editar" type="button" data-editar="${id}" data-uid="${r.user_id}" hidden>${L('Editar', 'Edit')}</button>` : ''}
    </div>`;
  };
  // "editado el 4 de diciembre a las 01:23" (la ultima vez)
  const editadoHtml = (v, antes = '') => (v ? `<span class="editado" title="${L('Última edición', 'Last edited')}: ${esc(fechaHora(v))}">${antes}${esc(editado(v))}</span>` : '');
  const autores = new Map(filas.map((r) => [r.id, r.autor]));
  function rAutor(id) { return autores.get(id) || ''; }
  // La cita del mensaje al que responde (si responde a otra respuesta): tocandola se va a ese mensaje, marcado
  const citas = citasDe(db, t.id, filas);
  const citaHtml = (r) => {
    const c = r.reply_to ? citas.get(r.reply_to) : null;
    if (!c) return '';
    if (c.cerrada) return `<div class="cita cita-r cita-cerrada"><span class="cita-texto">${L('Respondía a un mensaje que ya no se ve', 'Replied to a message that is no longer visible')}</span></div>`;
    const href = c.pagina ? `${dir}${c.pagina > 1 ? `?pagina=${c.pagina}` : ''}#r${c.id}` : `#r${c.id}`;
    return `<a class="cita cita-r" href="${esc(href)}">
        <span class="cita-cab"><span>${L('Respondiendo a', 'Replying to')}</span>${avatarHtml(c.avatar, c.autor, s, 'cita-av')}<b>${esc(c.autor)}</b></span>
        ${c.texto ? `<span class="cita-texto">${esc(c.texto)}</span>` : ''}
      </a>`;
  };
  const respuesta = (r) => `<article class="resp" id="r${r.id}" data-msg="${r.id}">
    ${quienEnlace(r, avatarHtml(r.avatar, r.autor, s))}
    <div class="resp-c">
      <div class="resp-cab">${quienEnlace(r, `<b>${esc(r.autor)}</b>`)}${r.usuario ? `<span class="h">@${esc(String(r.usuario).toLowerCase())}</span>` : ''}<a class="h" href="#r${r.id}"><time datetime="${esc(iso(r.created_at))}" title="${esc(fechaHora(r.created_at))}">${esc(hace(r.created_at))}</time></a>${r.edited_at ? `<span class="h">· ${editadoHtml(r.edited_at)}</span>` : ''}</div>
      ${citaHtml(r)}${CARTEL_FALTA(r)}<div class="resp-t texto"${sinTraducir(r)}>${conTextoDeFoto(L(`Foto de ${r.autor} en «${tit}»`, `Photo by ${r.autor} in “${tit}”`), () => textoHtml(r.content, s))}</div>
      ${reaccionesHtml(r)}
    </div>
  </article>`;
  const encuestaHtml = encuesta ? `<div class="encuesta" data-encuesta="${t.id}" data-canal="${esc(f.code)}" data-multi="${encuesta.multi ? '1' : '0'}"><div class="encuesta-pregunta">📊 ${esc(encuesta.pregunta)}</div>${encuesta.opciones.map((o, idx) => {
    const pct = encuesta.total ? Math.round((o.votos / encuesta.total) * 100) : 0;
    return `<button type="button" class="opcion" data-op="${idx}"><span class="barra-opcion" style="width:${pct}%"></span><span class="opcion-texto">${esc(o.texto)}</span><span class="opcion-votos">${num(o.votos)} (${pct}%)</span></button>`;
  }).join('')}<div class="encuesta-total">${cuantosDe(encuesta.total, 'votos')}${encuesta.multi ? L(' · varias opciones', ' · multiple choice') : ''}</div></div>` : '';
  const desc = resumen(t.content, 160) || tit;
  // Lo que leen los buscadores: el tema y las respuestas de esta pagina, enteros, y el camino hasta aca (foroBuscadores.js)
  const escrito = (x) => ({ autor: x.autor, perfil: x.usuario ? s.foro + dirUsuario(x.usuario) : null, creado: iso(x.created_at), editado: x.edited_at ? iso(x.edited_at) : null,
    texto: sinVideos(x.content), fotos: fotosDe(x.content), videos: videosDe(x.content) });
  const dirForo = s.foro + R('/' + f.slug), masPag = pag > 1 ? `?pagina=${pag}` : '', estaPagina = url + masPag;
  // Esta misma pagina en el otro idioma. En ingles sale en los buscadores cuando ya esta traducida y tiene algo para leer
  const otra = enElOtro(() => dirTema(temaDe(db, t.id))), conOtra = !!(temasEnIngles(db).get(t.id) || {}).leer;
  const traducido = [t, ...filas].some((x) => x.tr === 'si');
  const aviso = traducido ? `<p class="traducido">${I.globo}<span>Auto-translated from Spanish · <a href="${esc(otra)}${masPag ? masPag + '&' : '?'}original=1" hreflang="es" rel="nofollow">See original</a></span></p>` : '';
  const delTema = escrito(t);
  const ld = [
    buscadores.datosTema(s, {
      tema: { ...delTema, fotos: [...new Set([tapa, ...delTema.fotos].filter(Boolean))], titulo: tit, tituloPropio: !!String(t.title || '').trim(), url, megusta: mgTema, lecturas, total },
      respuestas: filas.map((r) => ({ ...escrito(r), url: `${estaPagina}#r${r.id}`, megusta: (reacciones.get(r.id) || new Map()).get('👍') || 0 })),
      foro: { nombre: f.nombre, url: dirForo }, primera: pag === 1, idioma, original: t.tr === 'si' ? s.foro + otra : null,
    }),
    buscadores.migas([[NOMBRE(), s.foro + R('/')], [f.nombre, dirForo], [tit]]),
  ];
  // Los avisos de las respuestas (campana.js): escondido hasta saber si quien mira esta suscripto (foroWeb.cliente.js)
  const botonAvisos = `<button class="acc avisos" type="button" data-avisos="${t.id}" aria-pressed="false" hidden>${I.campana}${I.campanaNo}<span>${L('Suscribirme', 'Subscribe')}</span></button>`;
  const acciones = (clase) => `<div class="${clase}">
    <a class="acc" href="#respuestas" title="${L('Respuestas', 'Replies')}">${I.com}<span>${num(total)}</span></a>
    ${botonMg(t.id, mgTema, carasTema, s)}
    ${clase === 'barra-acc' && t.user_id ? `<button class="acc editar" type="button" data-editar="${t.id}" data-uid="${t.user_id}" data-tema="1" hidden>${I.lapiz}<span>${L('Editar', 'Edit')}</span></button>` : ''}
    <button class="acc comp" type="button" data-compartir="${esc(url)}" data-titulo="${esc(tit)}" title="${L('Compartir', 'Share')}">${I.comp}<span>${L('Compartir', 'Share')}</span></button>
    ${clase === 'barra-acc' ? botonAvisos : ''}
  </div>`;
  const nombreUsuario = t.usuario ? `<a href="${esc(dirUsuario(t.usuario))}">@${esc(String(t.usuario).toLowerCase())}</a> · ` : '';
  const respDest = respId ? respuestaDe(db, t.id, respId) : null;
  const ogTit = respDest ? L(`${respDest.autor} en «${tit}»`, `${respDest.autor} in “${tit}”`) : tit + (pag > 1 ? ` (${L('página', 'page')} ${pag})` : '');
  const ogDesc = respDest ? (resumen(respDest.content, 200) || tit) : desc;
  const ogUrl = respDest ? `${estaPagina}${pag > 1 ? '&' : '?'}r=${respDest.id}` : estaPagina;
  const ogTarjeta = respDest
    ? `${s.foro}${R('/tarjeta/')}${t.id}-r${respDest.id}.jpg?v=${versionTarjetaResp(t, respDest)}`
    : `${s.foro}${R('/tarjeta/')}${t.id}.jpg?v=${versionTarjeta(t, total, tapa || (deVideo && deVideo.dir))}`;
  return pagina(s, {
    titulo: ogTit,
    descripcion: ogDesc,
    canonica: estaPagina, compartida: ogUrl, otra: otra + masPag, conOtra, sinIndice: idioma === 'en' && !conOtra,
    imagen: respDest ? null : (portada ? s.foro + portada : null),
    tarjeta: ogTarjeta,
    articulo: { publicado: iso(respDest ? respDest.created_at : t.created_at), modificado: iso(respDest ? (respDest.edited_at || respDest.created_at) : (t.edited_at || t.actividad)), autor: respDest ? respDest.autor : t.autor, seccion: f.nombre },
    ld,
    datos: { vista: 'tema', tema: t.id, dir, titulo: tit, respuestas: total, porPagina: RESPUESTAS_POR_PAGINA, cerrado: !!t.closed, categoria: f.code,
      fijado: fijadosDe(db, [t.id]).has(t.id), foros: foros.map((x) => ({ code: x.code, nombre: x.nombre })) },
    clase: 'es-tema',
    cuerpo: `<div class="lay-tema">
${navHtml(foros, f)}
<main class="art">
  <div class="art-barra"><a class="volver" href="${esc(R('/' + f.slug))}">${I.flecha}<span>${esc(f.nombre)}</span></a><a class="bus-art" href="${R('/buscar')}" data-buscar-cel aria-label="${L('Buscar en el foro', 'Search the forum')}">${I.lupa}</a></div>
  ${pag === 1 ? `${tapa ? `<figure class="portada"><a href="${esc(tapa)}" target="_blank" rel="noopener"><img ${fotoAchicada(tapa)} alt="${esc(tit)}" fetchpriority="high"></a></figure>` : ''}
  <div class="art-cat">${categoria(f)}</div>
  <h1 class="art-titulo"${sinTraducir(t)}>${t.closed ? `<span class="cerrado" title="${L('Tema cerrado', 'Closed topic')}">${I.candado}</span>` : ''}${esc(tit)}</h1>
  <div class="byline">
    <div class="by1">${quienEnlace(t, avatarHtml(t.avatar, t.autor, s, 'by-av'))}${quienEnlace(t, `<b>${esc(t.autor)}</b>`)}${botonSeguir(t.usuario, 'chico')}</div>
    <div class="by2">${nombreUsuario}<time datetime="${esc(iso(t.created_at))}">${esc(fecha(t.created_at))}</time> · ${minutosDeLectura(contenido)} ${L('min de lectura', 'min read')}${lecturas ? ` · ${cuantosDe(lecturas, 'lecturas')}` : ''}${t.edited_at ? ` · ${editadoHtml(t.edited_at)}` : ''}</div>
  </div>
  ${aviso}${acciones('barra-acc')}
  ${CARTEL_FALTA(t)}<div class="art-texto texto"${sinTraducir(t)}>${textoArt}</div>
  ${encuestaHtml}
  ${acciones('fin-art')}` : `<h1 class="art-titulo chico"><a href="${esc(dir)}"${sinTraducir(t)}>${esc(tit)}</a></h1>${aviso}`}
  <section class="respuestas" id="respuestas">
    <h2>${cuantosDe(total, 'respuestas')}</h2>
    <div class="responder" id="responder" data-responder></div>
    ${paginas(pag, paginasN, dir)}
    ${filas.map(respuesta).join('\n')}
    ${paginas(pag, paginasN, dir)}
    <span id="final"></span>
  </section>
</main>
${derechaTemaHtml(db, s, t, f, foros, indice)}
</div>
<nav class="barra-celu" aria-label="${L('Acciones', 'Actions')}">
  <a class="acc" href="#respuestas">${I.com}<span>${num(total)}</span></a>
  ${botonMg(t.id, mgTema, carasTema, s)}
  <button class="acc comp" type="button" data-compartir="${esc(url)}" data-titulo="${esc(tit)}">${I.comp}<span>${L('Compartir', 'Share')}</span></button>
  ${botonAvisos}
</nav>`,
  });
}

function noEsta(s) {
  return pagina(s, {
    titulo: L('No está', 'Not found'),
    sinIndice: true,
    datos: { vista: 'nada' },
    cuerpo: `<main class="art nada"><h1 class="art-titulo">${L('Eso no está', 'That isn\'t here')}</h1><p class="bajada">${L('Puede que se haya borrado o que la dirección esté mal.', 'It may have been deleted, or the address may be wrong.')}</p><p><a class="btn-pub" href="${R('/')}">${L('Ir al foro', 'Go to the forum')}</a></p></main>`,
  });
}

function mapaDelSitio(db, s) {
  const foros = forosPublicos(db);
  const ultima = foros.length ? db.prepare(`SELECT MAX(created_at) AS m FROM messages WHERE channel_id IN (${foros.map(() => '?').join(',')})`).get(...foros.map((f) => f.id)).m : null;
  const una = (dir, cuando) => `<url><loc>${esc(s.foro + dir)}</loc>${cuando ? `<lastmod>${esc(iso(cuando))}</lastmod>` : ''}</url>`;
  const urls = [una('/', ultima)], enIngles = [], listos = temasEnIngles(db);
  for (const f of foros) {
    const ult = db.prepare('SELECT MAX(created_at) AS m FROM messages WHERE channel_id = ?').get(f.id).m;
    urls.push(una('/' + f.slug, ult));
    const temas = db.prepare(`SELECT m.id, m.title, m.content, ${foro.ACTIVIDAD} AS actividad FROM messages m
        WHERE m.channel_id = ? AND m.thread_id IS NULL AND COALESCE(m.nsfw, 0) = 0`).all(f.id);
    for (const t of temas) urls.push(una(dirTema(t), t.actividad));
    // En ingles, lo que ya esta traducido y tiene algo para leer. Cambia cuando cambia el tema y tambien cuando se traduce
    enIdioma('en', () => {
      if (listaEnIngles(db, temasFeed(db, [f], { orden: 'activos' }).filas.map((t) => t.id))) enIngles.push(una(R('/' + f.slug), ult));
      for (const t of enSuIdioma(db, temas.filter((x) => (listos.get(x.id) || {}).leer))) {
        const a = fechaDe(t.actividad), en = new Date(listos.get(t.id).en);
        enIngles.push(una(dirTema(t), (a && a > en ? a : en).toISOString()));
      }
    });
  }
  if (listaEnIngles(db, temasFeed(db, foros, { orden: 'activos' }).filas.map((t) => t.id))) urls.push(una('/en/', ultima));
  urls.push(...enIngles);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

// Las novedades (/rss.xml): los ultimos temas
function novedades(db, s) {
  const foros = forosPublicos(db), porId = new Map(foros.map((f) => [f.id, f]));
  return buscadores.rss({
    titulo: NOMBRE(), descripcion: L('Los temas nuevos del foro del club Círculo Vicioso.', 'The newest topics on the forum of the Círculo Vicioso club.'), url: s.foro + R('/'), propia: s.foro + R('/rss.xml'), idioma: L('es-ar', 'en'),
    temas: temasFeed(db, foros, { orden: 'nuevos' }).filas.map((t) => ({
      titulo: tituloDe(t), url: s.foro + dirTema(t), autor: t.autor, foro: porId.get(t.channel_id).nombre, creado: fechaDe(t.created_at), resumen: resumen(t.content, 300),
    })),
  });
}
// Las paginas que cambiaron en los foros abiertos despues de esa marca (todas, si es null), para avisarles a los buscadores
// (foroBuscadores.js), y la marca nueva: un tema cambia si lo escriben, lo editan o le responden; en ingles, cuando se traduce
const CUANDO = "MAX(datetime(m.created_at), COALESCE(datetime(m.edited_at), ''))";
function cambiosDesde(db, s, desde) {
  const foros = forosPublicos(db), porId = new Map(foros.map((f) => [f.id, f]));
  if (!foros.length) return { urls: [], hasta: desde || '' };
  const ids = foros.map((f) => f.id), en = `m.channel_id IN (${ids.map(() => '?').join(',')})`;
  const hasta = db.prepare(`SELECT MAX(${CUANDO}) AS u FROM messages m WHERE ${en}`).get(...ids).u || desde || '';
  const temas = db.prepare(`SELECT DISTINCT COALESCE(m.thread_id, m.id) AS id FROM messages m WHERE ${en} AND ${CUANDO} > ?`).all(...ids, desde || '')
    .map((x) => temaDe(db, x.id)).filter((t) => t && !t.nsfw && porId.has(t.channel_id));
  const listas = (ts) => (ts.length ? ['/', ...new Set(ts.map((t) => '/' + porId.get(t.channel_id).slug))].map(R) : []);
  const urls = [...listas(temas), ...temas.map(dirTema)];
  const listos = traduccion.listos(db), marca = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  let ultima = '';
  enIdioma('en', () => {
    const traducidos = [];
    for (const [id, x] of listos) {
      if (marca(x.en) > ultima) ultima = marca(x.en);
      const t = x.leer && marca(x.en) > (desde || '') ? temaDe(db, id) : null;
      if (t && !t.nsfw && porId.has(t.channel_id)) traducidos.push(t);
    }
    urls.push(...listas(traducidos), ...traducidos.map(dirTema));
  });
  return { urls: urls.map((d) => s.foro + d), hasta: ultima > hasta ? ultima : hasta };
}

// ── Las direcciones viejas ──────────────────────────────────

// Adonde va una direccion del foro viejo (vBulletin), o null
function destinoViejo(db, s, req) {
  const p = req.path;
  const q = req.query || {};
  let pedido = null;
  if (/^\d+$/.test(String(q.p || ''))) pedido = { nodo: Number(q.p) };
  let m = /^\/node\/(\d+)/.exec(p);
  if (!pedido && m) pedido = { nodo: Number(m[1]) };
  m = /^\/forum(?:\/(.*))?$/.exec(p);
  if (!pedido && m) {
    const partes = String(m[1] || '').split('/').filter((x) => x && !/^page\d+$/.test(x));
    for (let i = partes.length - 1; i >= 0 && !pedido; i--) { const n = /^(\d+)(?:-|$)/.exec(partes[i]); if (n) pedido = { nodo: Number(n[1]) }; }
    if (!pedido) {
      const ultimo = (partes[partes.length - 1] || '').toLowerCase();
      if (!ultimo) return '/';
      pedido = { foro: ultimo };
    }
  }
  if (!pedido) return null;
  // La compra-venta vieja: su publicacion del Marketplace
  if (pedido.nodo) {
    try {
      const item = db.prepare('SELECT id, estado FROM puente_mercado WHERE foro_nodo = ? ORDER BY id LIMIT 1').get(pedido.nodo);
      if (item) return item.estado === 'borrada' ? `${s.marketplace}/` : `${s.marketplace}/?id=${item.id}`;
    } catch { /* sin el Marketplace */ }
  }
  return dirDeDonde(db, foro.donde(db, pedido));
}

// La direccion de lo que encontro foro.donde ({ canal, tema, respuesta }): el tema (en la pagina de la respuesta, con
// su marca) o el foro; si no se ve en la web (no esta, es NSFW, el foro no es publico), el inicio del foro
function dirDeDonde(db, d) {
  const foros = forosPublicos(db);
  if (d) {
    const f = foros.find((x) => x.code === d.canal);
    if (f && d.tema) {
      const t = temaDe(db, d.tema);
      if (t && !t.nsfw) {
        let pag = 1;
        if (d.respuesta) {
          const antes = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE thread_id = ? AND (created_at < (SELECT created_at FROM messages WHERE id = ?) OR (created_at = (SELECT created_at FROM messages WHERE id = ?) AND id < ?))').get(d.tema, d.respuesta, d.respuesta, d.respuesta).n;
          pag = Math.floor(antes / RESPUESTAS_POR_PAGINA) + 1;
        }
        return `${dirTema(t)}${pag > 1 ? `?pagina=${pag}` : ''}${d.respuesta ? `#r${d.respuesta}` : ''}`;
      }
    }
    if (f) return R('/' + f.slug);
  }
  // Lo que no se paso (blogs, grupos, perfiles, mensajes privados) o ya no esta: el foro
  return R('/');
}

// ── El router ────────────────────────────────────────────

// Las paginas, guardadas un minuto (los buscadores piden mucho lo mismo)
const guardadas = new Map();
function guardada(clave, fn) {
  const g = guardadas.get(clave);
  if (g && Date.now() - g.en < 60000) return g.html;
  const html = fn();
  if (guardadas.size > 800) guardadas.delete(guardadas.keys().next().value);
  guardadas.set(clave, { en: Date.now(), html });
  return html;
}

function router() {
  const r = express.Router();
  // La letra Inter, la misma del chat (public/fonts, adentro de la imagen; hasta el 4/12/2026 se leia de themes/, donde
  // el compose montaba los archivos del tema viejo)
  const fuentes = path.join(__dirname, '..', 'public', 'fonts');

  // Solo en foro.<dominio> (por otro, sigue lo de Haven)
  r.use((req, res, next) => {
    const s = sitios();
    if (req.hostname !== s.foroHost && process.env.CVFORO_CUALQUIER_DOMINIO !== '1') return next('router');
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).set('Allow', 'GET, HEAD').end();
    req.cvforo = s;
    next();
  });

  r.get('/estilo.css', (req, res) => {
    res.type('text/css').set('Cache-Control', req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300').send(leer('estilo').body);
  });
  r.get('/foro.js', (req, res) => {
    res.type('application/javascript').set('Cache-Control', req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300').send(leer('cliente').body);
  });
  r.get('/editor.js', (req, res) => {
    res.type('application/javascript').set('Cache-Control', req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300').send(leer('editor').body);
  });
  // La foto de la tarjeta de un enlace (tarjetaEnlace), por el chat y con su firma
  r.get('/previa-foto', async (req, res) => {
    const u = typeof req.query.u === 'string' ? req.query.u : '';
    const f = typeof req.query.f === 'string' ? req.query.f : '';
    const bien = firmaFoto(u);
    if (!u || f.length !== bien.length || !crypto.timingSafeEqual(Buffer.from(f), Buffer.from(bien))) return res.status(404).end();
    try {
      const mp = require('./mediaProxy');
      const hit = mp.get(u) || await mp.fetchAndCache(u);
      if (!hit || !hit.path) return res.status(404).end();
      res.set({ 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
      res.type(hit.type || 'application/octet-stream').sendFile(hit.path, (err) => { if (err && !res.headersSent) res.status(404).end(); });
    } catch { if (!res.headersSent) res.status(404).end(); }
  });
  r.get('/fuentes/:archivo', (req, res, next) => {
    if (!/^inter-latin(?:-ext)?-wght-normal\.woff2$/.test(req.params.archivo)) return next();
    res.set('Cache-Control', 'public, max-age=31536000, immutable').sendFile(path.join(fuentes, req.params.archivo), (err) => { if (err && !res.headersSent) res.status(404).end(); });
  });
  // Las fotos achicadas (la velocidad): /mini/<ancho>/<ruta en /uploads>, las mismas que el chat da en /puente/mini
  // (tools/puente/miniaturas.js: si no conviene achicarla, la original)
  r.get(/^\/mini\/\d{3}\/.+$/, (req, res) => {
    const m = delPuente('miniaturas.js');
    if (!m || typeof m.serve !== 'function') return res.status(404).end();
    Promise.resolve(m.serve(req, res, '/puente' + req.path)).catch((err) => { console.warn('[foro web] mini:', err.message); if (!res.headersSent) res.status(404).end(); });
  });
  // La tapa de un video (foroVideo.js): /video/<ruta en /uploads>.jpg
  foroVideo.arrancar();
  r.get(/^\/video\/(.+)\.jpg$/, (req, res) => {
    foroVideo.servirTapa(res, req.params[0]).catch((err) => { console.warn('[foro web] tapa de video:', err.message); if (!res.headersSent) res.status(404).end(); });
  });
  r.get('/robots.txt', (req, res) => {
    res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(`User-agent: *\nAllow: /\n\nSitemap: ${req.cvforo.foro}/sitemap.xml\n`);
  });
  r.get('/' + VERIFICACION, (req, res) => res.type('text/html').send('google-site-verification: ' + VERIFICACION));
  r.get('/favicon.ico', (req, res) => res.redirect(301, `${req.cvforo.chat}/puente/icono-192.png`));

  const db = () => getDb();
  // Las paginas: la politica propia (la de Haven no deja la barra ni la ventanita) y, recien publicado, sin guardar
  const enviar = (req, res, html, estado = 200) => {
    res.removeHeader('X-Frame-Options');
    res.set({ 'Content-Security-Policy': politica(req.cvforo), 'Content-Language': idioma });
    res.vary('Accept-Language, Cookie'); // (a otra persona, con otro idioma, le puede tocar la otra version)
    res.status(estado).type('html').set('Cache-Control', estado === 200 && !req.query.nuevo ? 'public, max-age=60' : 'no-store').send(html);
  };
  const numeroPagina = (req) => { const n = parseInt(String(req.query.pagina || '1'), 10); return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : 1; };
  // (el feed de todos y el de cada categoria: por defecto los activos, el dueño 12/12/2026; la pagina de una persona y
  // Siguiendo: por defecto los nuevos)
  const ordenDe = (req, porDefecto = 'nuevos') => (['nuevos', 'activos', 'populares'].includes(req.query.orden) ? req.query.orden : porDefecto);
  const fresco = (req, clave, fn) => (req.query.nuevo ? fn() : guardada(`${idioma}:${clave}`, fn));

  // El idioma de quien pide (foroTraduccion.js idiomaPara): 'es', 'en' o null (la pagina que pidio, tal cual)
  const ipDe = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
  const elegido = (req) => { const m = /(?:^|;\s*)cv_lang=([a-z]{2})/i.exec(String(req.headers.cookie || '')); return m ? m[1].toLowerCase() : null; };
  const idiomaDe = (req) => {
    if (ROBOT.test(String(req.headers['user-agent'] || ''))) return null;
    return traduccion.idiomaPara({
      elegido: elegido(req), acepta: req.headers['accept-language'], conCuenta: () => !!quienEs(req),
      pais: () => { try { return delPuente('geo.js').paisDe(ipDe(req)); } catch { return null; } },
    });
  };
  // A cada persona, el foro en su idioma, como en Reddit: si la pagina que pidio esta en el otro, a la misma en el suyo (dir:
  // su direccion, que se arma en ese idioma). Nunca a los buscadores ni a los que arman vistas previas (ROBOT): leen las dos
  // versiones, cada una en su direccion. Tampoco a quien pidio ver el original, ni recien publicado. A la version en ingles,
  // solo si ya esta traducida (lista): mientras tanto, la de siempre, salvo que haya elegido el ingles. -> si la mando
  const alSuyo = (req, res, dir, lista) => {
    if (req.query.nuevo || req.query.original) return false;
    const suyo = idiomaDe(req);
    if (!suyo || suyo === idioma || (suyo === 'en' && elegido(req) !== 'en' && !lista())) return false;
    const i = req.originalUrl.indexOf('?');
    res.set('Cache-Control', 'private, no-store').vary('Accept-Language, Cookie');
    res.redirect(302, enElOtro(dir) + (i < 0 ? '' : req.originalUrl.slice(i)));
    return true;
  };
  // (una lista ya esta si lo estan los primeros temas de esas categorias)
  const enIngles = (base, foros) => guardada('en ingles:' + foros.map((f) => f.id), () => listaEnIngles(base, temasFeed(base, foros, { orden: 'activos' }).filas.map((t) => t.id)));
  const portadaLista = () => enIngles(db(), forosPublicos(db()));

  // (/core/xmlsitemap.php es el mapa del foro viejo, el que tiene anotado Google Search Console: el mismo de ahora)
  r.get(['/sitemap.xml', '/core/xmlsitemap.php'], (req, res) => {
    try {
      const xml = guardada('mapa', () => mapaDelSitio(db(), req.cvforo));
      res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(xml);
    } catch (err) { console.warn('[foro web] mapa:', err.message); res.status(500).end(); }
  });
  // El aviso de lo nuevo a los buscadores (foroBuscadores.js) y el archivo con la clave que lo prueba
  if (process.env.CVFORO_CUALQUIER_DOMINIO !== '1') {
    buscadores.arrancar(db, sitios, (desde) => cambiosDesde(db(), sitios(), desde));
    // (y el que escribe el foro en ingles, que trabaja cuando no hay nadie jugando)
    traductor.arrancar(db, () => forosPublicos(db()), () => { const c = delPuente('club.js'); return !!c && typeof c.hayJugando === 'function' && c.hayJugando(db()); });
  }
  r.get(/^\/([a-f0-9]{32})\.txt$/, (req, res, next) => {
    if (req.params[0] !== buscadores.clave(db())) return next();
    res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(req.params[0]);
  });

  // La busqueda (foroBuscar.js): la pagina de lo encontrado y las sugerencias mientras se escribe. Con un limite por
  // direccion (que nadie la use de mas); el indice se pone al dia antes de buscar
  const pedidosBusca = new Map();
  const demasiadas = (req, max, pedidos = pedidosBusca) => {
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
    const ahora = Date.now();
    const l = (pedidos.get(ip) || []).filter((t) => ahora - t < 60000);
    l.push(ahora);
    if (pedidos.size > 5000) pedidos.clear();
    pedidos.set(ip, l);
    return l.length > max;
  };
  // A quien nombrar con @ mientras se escribe (mencionables): solo con la sesion de la cuenta (la lista de la gente no
  // queda a la vista de cualquiera) y con su propio limite por direccion
  const pedidosMenciones = new Map();
  r.get('/menciones', (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const yo = quienEs(req);
    if (!yo) return res.status(401).json({ error: 'sin sesion' });
    if (demasiadas(req, 240, pedidosMenciones)) return res.status(429).json({ error: 'Esperá un momento.' });
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 40) : '';
      res.json({ personas: mencionables(db(), req.cvforo, Number(yo.id), q, Number(req.query.tema) || 0) });
    } catch (err) { console.warn('[foro web] menciones:', err.message); res.status(500).json({ error: 'No se pudo.' }); }
  });
  // El texto tal cual de un tema o una respuesta (para editarlo desde la web: foroWeb.cliente.js). Solo de lo que se ve
  // en la web (las categorias publicas), y es lo mismo que ya muestra la pagina; quien puede cambiarlo lo decide el chat
  r.get('/fuente/:id', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const id = /^\d{1,12}$/.test(req.params.id) ? Number(req.params.id) : 0;
    try {
      const base = db();
      const m = id && base.prepare('SELECT id, channel_id, thread_id, user_id, title, tags, content FROM messages WHERE id = ?').get(id);
      const t = m && (m.thread_id ? temaDe(base, m.thread_id) : temaDe(base, m.id));
      const f = t && forosPublicos(base).find((x) => x.id === t.channel_id);
      if (!m || !t || !f || t.nsfw || m.channel_id !== t.channel_id) return res.status(404).json({ error: 'No está.' });
      let etiquetas = [];
      try { const a = JSON.parse(m.tags || '[]'); if (Array.isArray(a)) etiquetas = a.filter((x) => typeof x === 'string'); } catch { /* sin etiquetas */ }
      res.json(m.thread_id
        ? { id: m.id, tema: false, canal: f.code, uid: m.user_id, texto: m.content || '' }
        : { id: m.id, tema: true, canal: f.code, uid: m.user_id, titulo: m.title ? String(m.title).trim() : '', tituloDerivado: tituloDe(t), etiquetas, texto: m.content || '', portada: portadaDe(base, m.id) || '' });
    } catch (err) { console.warn('[foro web] fuente:', err.message); res.status(500).json({ error: 'No se pudo.' }); }
  });

  // El foro viejo: /node/123, /forum/..., ?p=456; y lo que no se paso (perfiles, blogs, grupos, privados)
  r.get(/^\/(?:node|forum|member|blog|blogs|social-groups|privatemessage|album|search|core|activity)(?:\/.*)?$/, (req, res) => {
    try {
      // (una busqueda del foro viejo, /search?q=...: la del foro nuevo)
      if (/^\/search(?:\/|$)/.test(req.path) && typeof req.query.q === 'string' && req.query.q.trim()) return res.redirect(301, '/buscar?q=' + encodeURIComponent(req.query.q.trim().slice(0, 120)));
      const d = destinoViejo(db(), req.cvforo, req) || '/';
      res.redirect(301, d);
    } catch (err) { console.warn('[foro web] direccion vieja:', err.message); res.redirect(302, '/'); }
  });

  // Un mensaje (?mensaje=<numero>: el tema, o la respuesta en su pagina) o un foro (?canal=<codigo>) por lo que sabe el
  // chat: el chat abre asi los foros (cv-foro.js _foroWebIr; desde el 5/12/2026 el foro de la app no se ve)
  // (a la direccion en castellano: la pagina misma manda a cada uno a la suya)
  r.get('/ir', (req, res) => enIdioma(elegido(req) === 'en' ? 'en' : 'es', () => {
    let dir = R('/');
    try {
      const base = db();
      const id = /^\d{1,15}$/.test(String(req.query.mensaje || '')) ? Number(req.query.mensaje) : 0;
      const code = /^[a-f0-9]{8}$/i.test(String(req.query.canal || '')) ? String(req.query.canal) : '';
      if (id) dir = dirDeDonde(base, foro.donde(base, { mensaje: id }));
      else if (code) { const f = forosPublicos(base).find((x) => x.code === code); if (f) dir = R('/' + f.slug); }
    } catch (err) { console.warn('[foro web] ir:', err.message); }
    res.set('Cache-Control', 'no-store');
    res.redirect(302, dir);
  }));

  // ── Las paginas, una vez por idioma: en castellano, donde siempre, y en ingles, en /en/ ──
  const armar = (cual) => {
    const q = express.Router();
    // (cada una se arma entera en su idioma; despues de un await hay que volver a decirlo)
    const get = (dir, fn) => q.get(dir, (req, res, next) => enIdioma(cual, () => fn(req, res, next)));
    const ruta = (dir) => enIdioma(cual, () => R(dir)).replace(/^\/en(?=\/)/, '');

    // Lo que se va a ver de un renglon que es solo un enlace (el editor lo muestra mientras se escribe): la cita de un
    // mensaje del chat o la tarjeta del enlace; vacio si todavia no hay vista previa guardada (el editor la pide y vuelve)
    get('/vista', (req, res) => {
      res.set('Cache-Control', 'no-store');
      const u = typeof req.query.u === 'string' ? req.query.u.trim().slice(0, 2000) : '';
      if (!ENLACE_SOLO.test(u)) return res.json({ html: '' });
      try {
        const s = req.cvforo;
        const html = pieza(u, s) || '';
        res.json({ html, cita: !!(s && enlaceAMensaje(u, s)) });
      } catch (err) { console.warn('[foro web] vista:', err.message); res.json({ html: '' }); }
    });
    get('/rss.xml', (req, res) => {
      try {
        const xml = guardada(`${idioma}:novedades`, () => novedades(db(), req.cvforo));
        res.type('application/rss+xml').set('Cache-Control', 'public, max-age=600').send(xml);
      } catch (err) { console.warn('[foro web] novedades:', err.message); res.status(500).end(); }
    });
    get('/', (req, res) => {
      if (cual === 'es' && req.query.p) { const d = destinoViejo(db(), req.cvforo, req); if (d) return res.redirect(301, d); }
      if (alSuyo(req, res, () => R('/'), portadaLista)) return;
      try {
        const orden = ordenDe(req, 'activos'), pag = numeroPagina(req);
        const html = fresco(req, `feed:${orden}:${pag}`, () => feedHtml(db(), req.cvforo, { orden, pagina: pag }));
        if (!html) return enviar(req, res, noEsta(req.cvforo), 404);
        enviar(req, res, html);
      } catch (err) { console.warn('[foro web] portada:', err.message); res.status(500).end(); }
    });

    const textoBuscado = (req) => (typeof req.query.q === 'string' ? req.query.q.replace(/\s+/g, ' ').trim().slice(0, 120) : '');
    get(ruta('/buscar') + '/sugerencias', async (req, res) => {
      res.set('Cache-Control', 'no-store');
      if (demasiadas(req, 120)) return res.status(429).json({ error: L('Muchas búsquedas seguidas. Esperá un momento.', 'Too many searches in a row. Wait a moment.') });
      try {
        const base = db();
        const foros = forosPublicos(base);
        await buscador.alDia(base, foros, cual);
        enIdioma(cual, () => res.json(sugerenciasDe(base, req.cvforo, foros, textoBuscado(req))));
      } catch (err) { console.warn('[foro web] sugerencias:', err.message); res.status(500).json({ error: 'No se pudo buscar.' }); }
    });
    get(ruta('/buscar'), async (req, res) => {
      const s = req.cvforo;
      if (demasiadas(req, 60)) {
        res.set('Retry-After', '30');
        return enviar(req, res, pagina(s, { titulo: L('Buscar', 'Search'), sinIndice: true, cuerpo: `<p class="vacio">${L('Muchas búsquedas seguidas. Esperá un momento y probá de nuevo.', 'Too many searches in a row. Wait a moment and try again.')}</p>` }), 429);
      }
      if (alSuyo(req, res, () => R('/buscar'), portadaLista)) return;
      const tipo = TIPOS_BUSCA.includes(req.query.tipo) ? req.query.tipo : 'temas';
      const orden = req.query.orden === 'nuevos' ? 'nuevos' : 'relevancia';
      const cat = typeof req.query.cat === 'string' ? req.query.cat.slice(0, 80) : '';
      try {
        const base = db();
        await buscador.alDia(base, forosPublicos(base), cual);
        enIdioma(cual, () => {
          const html = buscarHtml(base, s, { q: textoBuscado(req), tipo, cat, orden, pagina: numeroPagina(req) });
          enviar(req, res, html || noEsta(s), html ? 200 : 404);
        });
      } catch (err) { console.warn('[foro web] buscar:', err.message); res.status(500).end(); }
    });

    // Quienes dieron me gusta a un tema (la ventanita del 👍): las filas ya armadas, con su foto y su perfil
    get('/me-gusta/:id', (req, res) => {
      res.set('Cache-Control', 'no-store');
      const id = /^\d{1,12}$/.test(req.params.id) ? Number(req.params.id) : 0;
      try {
        const base = db();
        const t = id && temaDe(base, id);
        const f = t && forosPublicos(base).find((x) => x.id === t.channel_id);
        if (!t || !f || t.nsfw) return res.status(404).json({ error: 'No está.' });
        const s = req.cvforo;
        const lista = quienesGustan(base, id);
        const filas = lista.map((x) => {
          const cara = avatarHtml(x.avatar, x.nombre, s, 'av');
          const quien = `<span class="gu-t"><b>${esc(x.nombre)}</b>${x.usuario ? `<span>@${esc(String(x.usuario).toLowerCase())}</span>` : `<span>${L('del foro viejo', 'from the old forum')}</span>`}</span>`;
          return x.usuario ? `<a class="gu-fila" href="${esc(dirUsuario(x.usuario))}">${cara}${quien}</a>` : `<div class="gu-fila">${cara}${quien}</div>`;
        });
        res.json({ total: lista.length, html: filas.join('') });
      } catch (err) { console.warn('[foro web] me gusta:', err.message); res.status(500).json({ error: 'No se pudo.' }); }
    });

    // Lo de quien mira, de lo que se ve en una pagina (foroWeb.cliente.js, con la sesion; 4/12): sus me gusta apretados, y
    // los numeros, las caritas y el cartelito al dia (las paginas se guardan un minuto: asi no queda apretado con el
    // numero de antes). Solo de los temas y las respuestas que se ven en la web (las categorias publicas)
    get('/mios', (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      const lista = (q) => [...new Set(String(q || '').split(',').map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))].slice(0, 200);
      const ph = (l) => l.map(() => '?').join(',');
      try {
        const base = db();
        const s = req.cvforo;
        const yo = quienEs(req);
        const publicos = new Set(forosPublicos(base).map((f) => f.id));
        const visible = (m) => publicos.has(m.channel_id) && !m.nsfw;
        let temas = lista(req.query.temas), resps = lista(req.query.respuestas);
        if (temas.length) temas = base.prepare(`SELECT id, channel_id, COALESCE(nsfw, 0) AS nsfw FROM messages
          WHERE thread_id IS NULL AND id IN (${ph(temas)})`).all(...temas).filter(visible).map((m) => m.id);
        if (resps.length) resps = base.prepare(`SELECT r.id, t.channel_id, COALESCE(t.nsfw, 0) AS nsfw FROM messages r
          JOIN messages t ON t.id = r.thread_id AND t.thread_id IS NULL AND t.channel_id = r.channel_id
          WHERE r.id IN (${ph(resps)})`).all(...resps).filter(visible).map((m) => m.id);
        const out = { sesion: !!yo, temas: {}, respuestas: {} };
        if (temas.length) {
          const votos = votesFor(base, yo ? yo.id : 0, temas);
          const caras = carasMg(base, temas);
          for (const id of temas) {
            const v = votos.get(id) || { likes: 0, mine: 0 };
            const n = v.likes || 0, l = caras.get(id) || [];
            out.temas[id] = { n, mio: v.mine === 1, caras: carasHtml(l, s), titulo: tituloMg(l, n) };
          }
        }
        if (resps.length) {
          const reacciones = reaccionesDe(base, resps);
          const mias = new Set(yo ? base.prepare(`SELECT message_id FROM reactions WHERE user_id = ? AND emoji = '👍'
            AND message_id IN (${ph(resps)})`).all(yo.id, ...resps).map((x) => x.message_id) : []);
          for (const id of resps) { const m = reacciones.get(id); out.respuestas[id] = { n: (m && m.get('👍')) || 0, mio: mias.has(id) }; }
        }
        // Las encuestas de esos temas: los votos al dia (la pagina se guarda un minuto) y los propios, marcados (la pagina es
        // igual para todos: sin esto, al volver no se veia que opcion se habia votado)
        out.encuestas = {};
        if (temas.length) {
          for (const t of base.prepare(`SELECT id, poll_data FROM messages WHERE id IN (${ph(temas)}) AND poll_data IS NOT NULL`).all(...temas)) {
            const e = encuestaDe(base, t);
            if (!e) continue;
            const propios = yo ? base.prepare('SELECT option_index FROM poll_votes WHERE message_id = ? AND user_id = ?').all(t.id, yo.id).map((x) => x.option_index) : [];
            out.encuestas[t.id] = { votos: e.opciones.map((o) => o.votos), total: e.total, mios: propios };
          }
        }
        res.json(out);
      } catch (err) { console.warn('[foro web] mios:', err.message); res.status(500).json({ error: 'No se pudo.' }); }
    });

    get(ruta('/tema') + '/:cual', (req, res) => {
      const m = /^(\d+)(?:-(.*))?$/.exec(req.params.cual);
      const s = req.cvforo;
      if (!m) return enviar(req, res, noEsta(s), 404);
      try {
        const base = db();
        const t = temaDe(base, Number(m[1]));
        const f = t && forosPublicos(base).find((x) => x.id === t.channel_id);
        if (!t || !f || t.nsfw) return enviar(req, res, noEsta(s), 404);
        if (alSuyo(req, res, () => dirTema(temaDe(base, t.id)), () => temasEnIngles(base).has(t.id))) return;
        const sl = slug(tituloDe(t));
        const pag = numeroPagina(req);
        const respId = /^\d{1,12}$/.test(String(req.query.r || '')) ? Number(req.query.r) : 0;
        if (m[2] !== sl) {
          // (recien publicado o editado: el mismo ?nuevo, sin guardar la redireccion; si se cambia el titulo, el nombre de
          // la direccion cambia, y una redireccion guardada para siempre podia dar vueltas si despues se volvia al titulo de antes)
          const nuevo = req.query.nuevo ? String(req.query.nuevo).replace(/[^0-9a-z]/gi, '').slice(0, 20) || '1' : '';
          const q = [pag > 1 ? `pagina=${pag}` : '', respId ? `r=${respId}` : '', nuevo ? `nuevo=${nuevo}` : ''].filter(Boolean).join('&');
          if (nuevo) { res.set('Cache-Control', 'no-store'); return res.redirect(302, `${dirTema(t)}?${q}`); }
          res.set('Cache-Control', 'public, max-age=3600');
          return res.redirect(301, `${dirTema(t)}${q ? '?' + q : ''}`);
        }
        contarLectura(base, req, t.id);
        const html = fresco(req, `tema:${t.id}:${pag}${respId ? ':r' + respId : ''}`, () => temaHtml(base, s, t, f, pag, respId));
        if (!html) return enviar(req, res, noEsta(s), 404);
        enviar(req, res, html);
      } catch (err) { console.warn('[foro web] tema:', err.message); res.status(500).end(); }
    });

    // Lo que publican las personas que sigue quien entro (por la cookie de la cuenta): es de cada uno, no se guarda
    get(ruta('/siguiendo'), (req, res) => {
      const s = req.cvforo;
      if (alSuyo(req, res, () => R('/siguiendo'), portadaLista)) return;
      try {
        const base = db();
        const yo = quienEs(req);
        const orden = ordenDe(req), pag = numeroPagina(req);
        const html = feedHtml(base, s, { siguiendo: { autores: yo ? seguidosDe(base, yo.id) : [] }, orden, pagina: pag });
        if (!html) return enviar(req, res, noEsta(s), 404);
        res.removeHeader('X-Frame-Options');
        res.set('Content-Security-Policy', politica(s));
        res.status(200).type('html').set('Cache-Control', 'private, no-store').send(html);
      } catch (err) { console.warn('[foro web] siguiendo:', err.message); res.status(500).end(); }
    });

    // Lo que publico una persona (por su usuario)
    get('/u/:usuario', (req, res) => {
      const s = req.cvforo;
      try {
        const base = db();
        const u = /^[\w.-]{1,40}$/.test(req.params.usuario)
          ? base.prepare('SELECT id, username, display_name, avatar FROM users WHERE LOWER(username) = LOWER(?)').get(req.params.usuario) : null;
        if (!u) return enviar(req, res, noEsta(s), 404);
        if (alSuyo(req, res, () => dirUsuario(u.username), portadaLista)) return;
        const orden = ordenDe(req), pag = numeroPagina(req);
        const html = fresco(req, `u:${u.id}:${orden}:${pag}`, () => feedHtml(base, s, { autor: u, orden, pagina: pag }));
        if (!html) return enviar(req, res, noEsta(s), 404);
        enviar(req, res, html);
      } catch (err) { console.warn('[foro web] persona:', err.message); res.status(500).end(); }
    });

    // La tarjeta de un tema o de una respuesta (og:image): la dibuja vistas.js; si algo falla, la del chat
    get('/tarjeta/:cual', async (req, res) => {
      const s = req.cvforo;
      const porDefecto = () => res.redirect(302, `${s.chat}/puente/tapas/chat.jpg`);
      const m = /^(\d+)(?:-r(\d+))?\.jpg$/.exec(req.params.cual);
      if (!m) return porDefecto();
      try {
        const base = db();
        const t = temaDe(base, Number(m[1]));
        const f = t && forosPublicos(base).find((x) => x.id === t.channel_id);
        const v = vistas();
        if (!t || !f || t.nsfw || !v) return porDefecto();
        let buf = null;
        if (m[2]) {
          const resp = respuestaDe(base, t.id, Number(m[2]));
          if (!resp || typeof v.foroRespuestaJpg !== 'function') return porDefecto();
          buf = await v.foroRespuestaJpg({
            id: resp.id, temaId: t.id, version: versionTarjetaResp(t, resp), foro: f.nombre, titulo: tituloDe(t),
            autor: resp.autor, usuario: resp.usuario, avatar: resp.avatar, fecha: fecha(resp.created_at), texto: resp.content, en: idioma === 'en',
          });
        } else {
          if (typeof v.foroTemaJpg !== 'function') return porDefecto();
          const total = base.prepare('SELECT COUNT(*) AS n FROM messages WHERE thread_id = ?').get(t.id).n;
          const tapa = portadaDe(base, t.id), foto = tapa || foro.fotoDe(t.content), deVideo = foto ? null : tapaDeVideo(t.content);
          buf = await v.foroTemaJpg({
            id: t.id, version: versionTarjeta(t, total, tapa || (deVideo && deVideo.dir)), foro: f.nombre, titulo: tituloDe(t), autor: t.autor, avatar: t.avatar,
            fecha: fecha(t.created_at), respuestas: total, resumen: resumen(t.content, 240), foto, portada: !!tapa, deVideo: deVideo && deVideo.archivo, en: idioma === 'en',
          });
        }
        if (!buf) return porDefecto();
        res.type('image/jpeg').set('Cache-Control', 'public, max-age=86400').send(buf);
      } catch (err) { console.warn('[foro web] tarjeta:', err.message); porDefecto(); }
    });

    // Una categoria (un foro): el feed solo con lo suyo
    get('/:foro', (req, res) => {
      const s = req.cvforo;
      try {
        const base = db();
        const f = forosPublicos(base).find((x) => x.slug === req.params.foro);
        if (!f) return enviar(req, res, noEsta(s), 404);
        if (alSuyo(req, res, () => R('/' + f.slug), () => enIngles(base, [f]))) return;
        const orden = ordenDe(req, 'activos'), pag = numeroPagina(req);
        const html = fresco(req, `foro:${f.id}:${orden}:${pag}`, () => feedHtml(base, s, { foroActual: f, orden, pagina: pag }));
        if (!html) return enviar(req, res, noEsta(s), 404);
        enviar(req, res, html);
      } catch (err) { console.warn('[foro web] foro:', err.message); res.status(500).end(); }
    });

    q.use((req, res) => enIdioma(cual, () => enviar(req, res, noEsta(req.cvforo), 404)));
    return q;
  };
  // (/en, sin la barra del final, y quien le puso /en a una direccion en castellano: a la buena)
  r.get('/en', (req, res, next) => (/\/en$/.test(req.originalUrl.split('?')[0]) ? res.redirect(301, '/en/') : next()));
  r.get(/^\/en\/(tema|buscar|siguiendo)(?=\/|$)/, (req, res) => res.redirect(301, enIdioma('en', () => R(req.originalUrl.replace(/^.*?\/en(?=\/)/, '')))));
  r.use('/en', armar('en'));
  r.use(armar('es'));
  return r;
}

// ── La pagina puente (en el dominio del chat) ──────────────────
// Una pagina chiquita del chat que el foro abre escondida para publicar, responder y dar me gusta con la cuenta de CV
// Chat: entra con la cookie de la cuenta (/puente/api/cuenta/token, solo desde el chat) y habla con el servidor por la
// misma conexion que la app (con la llave de CV Chat, llave.js). Solo la puede mostrar el foro.
function puenteRouter() {
  const r = express.Router();
  r.use((req, res, next) => {
    const s = sitios();
    if (req.hostname === s.foroHost) return next('router');
    req.cvforo = s;
    next();
  });
  r.get('/foro-puente', (req, res) => {
    const s = req.cvforo;
    res.removeHeader('X-Frame-Options');
    // (el foro, solo o adentro de CV Chat: el navegador pide que todos los de arriba esten en la lista)
    res.set({
      'Content-Security-Policy': `default-src 'none'; script-src 'self'; connect-src 'self' wss: ws:; frame-ancestors ${s.foro} ${s.chat}; base-uri 'none'; form-action 'none'`,
      'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex',
    });
    res.type('html').send(`<!doctype html><html lang="${req.query.idioma === 'en' ? 'en' : 'es'}"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Foro · CV Chat</title>
<script src="/foro-puente.js?v=${leer('puente').v}"></script>
<script src="/socket.io/socket.io.js"></script>
</head><body></body></html>`);
  });
  r.get('/foro-puente.js', (req, res) => {
    const s = req.cvforo;
    const llave = delPuente('llave.js');
    const conLlave = (llave && typeof llave.script === 'function' ? llave.script() : '') || '';
    res.type('application/javascript').set('Cache-Control', 'no-store')
      .send(`${conLlave}\nwindow.__cvForo=${JSON.stringify(s.foro)};\n${leer('puente').body}`);
  });
  return r;
}

// ── Para el puente ──────────────────────────────────────────
// La busqueda del chat ("/foro <texto>" en el cuadro de escribir: public/js/modules/cv-foro-dms.js, por
// /puente/api/foro/buscar de foro-lector.js; el dueño, 4/12/2026: "hacé que /foro use el buscador nuevo"): los temas
// donde esta lo buscado, primero por lo encontrado en el tema y despues por lo de sus respuestas (cada tema una vez; si
// fue en una respuesta, el enlace lleva a esa respuesta). Misma forma que daba el foro viejo:
// { id, tema, canal, autor, fecha (ms), respuestas, url, texto }
async function buscarParaChat(db, q, cuantos = 12) {
  const foros = forosPublicos(db);
  await buscador.alDia(db, foros);
  const enc = buscador.encontrar(q, foros.map((f) => f.id));
  if (!enc.ws.length) return [];
  const porId = new Map(foros.map((f) => [f.id, f]));
  const elegidos = [], vistos = new Set();
  for (const { d } of [...enc.temas, ...enc.respuestas]) {
    if (vistos.has(d.tema)) continue;
    vistos.add(d.tema);
    elegidos.push(d);
    if (elegidos.length >= cuantos) break;
  }
  const filas = filasPorIds(db, elegidos.map((d) => d.tema));
  const s = sitios();
  return elegidos.map((d) => {
    const t = filas.get(d.tema);
    if (!t) return null;
    const f = porId.get(t.channel_id);
    const fe = fechaDe(t.created_at);
    return {
      id: d.id, tema: tituloDe(t), canal: f ? f.nombre : '', autor: t.autor, fecha: fe ? fe.getTime() : null, respuestas: t.respuestas,
      url: s.foro + (d.esTema ? dirTema(t) : dirRespuesta(db, t, d.id)), texto: buscador.fragmentoPlano(d, enc.ws, 200),
    };
  }).filter(Boolean);
}

// Los temas con movimiento mas reciente de los foros abiertos (como la pestaña Activos, sin los +18), para lo que se
// muestra afuera del foro: la pantalla de entrar del chat (portada.js) y el mail del domingo (resumen-semanal.js).
// Misma forma que tenian los del foro viejo: { tema, canal, autor, respuestas, url, ultimo (ms) }
function recientes(db, cuantos = 5) {
  const foros = forosPublicos(db), porId = new Map(foros.map((f) => [f.id, f])), s = sitios();
  const ultResp = db.prepare(`SELECT m.id, ${AUTOR} AS autor FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.thread_id = ? ORDER BY m.created_at DESC, m.id DESC LIMIT 1`);
  return temasFeed(db, foros, { orden: 'activos' }).filas.slice(0, Math.min(10, Math.max(1, cuantos))).map((t) => {
    const d = fechaDe(t.actividad);
    const cr = fechaDe(t.created_at);
    let ultimoAutor = t.autor, ultimaId = 0;
    if (Number(t.respuestas) > 0) {
      try {
        const row = ultResp.get(t.id);
        if (row && row.autor) ultimoAutor = row.autor;
        if (row) ultimaId = Number(row.id) || 0;
      } catch { /* sigue con el autor del tema */ }
    }
    return {
      tema: tituloDe(t),
      canal: (porId.get(t.channel_id) || {}).nombre || '',
      autor: t.autor,
      ultimoAutor,
      respuestas: t.respuestas,
      url: s.foro + dirTema(t),
      // la ultima respuesta (la fila "CV Foro" de la app lleva directo ahi: /ir la abre en su pagina, marcada)
      ultima: ultimaId ? `${s.foro}/ir?mensaje=${ultimaId}` : null,
      ultimo: d ? d.getTime() : null,
      creado: cr ? cr.getTime() : null,
    };
  });
}

module.exports = { router, puenteRouter, textoHtml, slug, destinoViejo, sitios, recientes, buscarParaChat, cambiosDesde,
  _olvidar: () => { guardadas.clear(); listosLeidos = { en: 0, mapa: new Map() }; for (const k of Object.keys(forosCache)) delete forosCache[k]; } }; // (para las pruebas)
