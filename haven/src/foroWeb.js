'use strict';

// CV Chat: la web publica del foro (foro.<dominio>), para leer sin cuenta y para los buscadores: la portada (los foros
// y los temas con actividad reciente), cada foro (sus temas, de a 30) y cada tema (sus respuestas, de a 40), con el
// aspecto del chat. Para escribir, "Responder en CV Chat" abre el tema en la app. Tambien el mapa del sitio, robots.txt,
// el archivo de Google Search Console, y las direcciones del foro viejo (vBulletin: /node/123, /forum/.../123-titulo,
// ?p=456) y de la compra-venta vieja (tejemanejes, ahora en el Marketplace), que llevan a lo de aca con un 301.
//
// Solo los foros abiertos (ni privados ni con rol), sin los temas marcados NSFW. Caddy pasa todo foro.<dominio> a
// /cvforo/... (deploy/Caddyfile); por otro dominio no se sirve nada de esto.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { getDb } = require('./database');
const foro = require('./foro');
const { votesFor } = require('./forumVotes');
const { utcStamp } = require('./socketHandlers/helpers');

const TEMAS_POR_PAGINA = 30;
const RESPUESTAS_POR_PAGINA = 40;
const VERIFICACION = 'googleb5034ada7e99c577.html';

// La tarjeta de un tema (la imagen que se ve al compartirlo) la dibuja vistas.js del puente, como todas las vistas
// previas de CV Chat (el mismo modulo que ya cargo src/cvchat.js)
const DIR_PUENTE = process.env.CV_PUENTE || '/tools/puente';
function vistas() { try { return require(path.join(DIR_PUENTE, 'vistas.js')); } catch { return null; } }
// Cambia si cambia lo que muestra la tarjeta (asi X y WhatsApp piden la nueva)
const versionTarjeta = (t, respuestas) => crypto.createHash('md5')
  .update([foro.tituloDe(t), t.edited_at || '', respuestas, foro.fotoDe(t.content) || '', t.avatar || ''].join('|')).digest('hex').slice(0, 10);

// ── Direcciones ──────────────────────────────────────────────

// El chat (PUBLIC_URL: https://chat.<dominio>) y el foro (https://foro.<dominio>)
function sitios() {
  let chat = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(chat)) chat = 'https://chat.circulovicioso.club';
  const u = new URL(chat);
  const dominio = u.hostname.replace(/^chat\./, '');
  return { chat, dominio, foroHost: 'foro.' + dominio, foro: `${u.protocol}//foro.${dominio}`, marketplace: `${u.protocol}//marketplace.${dominio}` };
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function slug(s) {
  const t = String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' y ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
  return t || 'tema';
}

// Una foto o un archivo: los del chat (/uploads/...) los sirve el mismo foro.<dominio> (Caddy se los pasa al chat: asi
// tambien se ven los videos, que el chat no deja mostrar desde otro dominio); otra ruta del chat, entera
const delChat = (p, s) => (!p ? null : /^https?:\/\//i.test(p) ? p : p.startsWith('/uploads/') ? p : p.startsWith('/') ? s.chat + p : null);

const fechaDe = (v) => { if (!v) return null; const d = new Date(String(v).endsWith('Z') ? v : utcStamp(v)); return isNaN(d) ? null : d; };
const FECHA = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: 'numeric', month: 'long', year: 'numeric' });
const FECHA_HORA = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fecha = (v) => { const d = fechaDe(v); return d ? FECHA.format(d) : ''; };
const fechaHora = (v) => { const d = fechaDe(v); return d ? FECHA_HORA.format(d) : ''; };
const iso = (v) => { const d = fechaDe(v); return d ? d.toISOString() : ''; };
const num = (n) => Number(n || 0).toLocaleString('es-AR');

// ── El texto de un mensaje (el formato del chat) ─────────────

const IMAGEN = /^\/uploads\/[\w\-./]+\.(?:jpe?g|png|gif|webp|avif|svg)$/i;
const ARCHIVO = /^\[file:([^\]\n]+)\]\((\/uploads\/[^\s|)]+)\|([^)\n]*)\)$/;
const VIDEO = /\.(?:mp4|webm|mov|m4v|ogv)$/i;
const AUDIO = /\.(?:mp3|ogg|oga|wav|flac|aac|m4a|opus|weba)$/i;

// Lo de adentro de una linea: codigo, enlaces, negritas, cursivas, subrayado, tachado y spoilers (todo escapado)
function enLinea(texto, s) {
  const guardado = [];
  const guardar = (html) => `\u0001${guardado.push(html) - 1}\u0001`;
  let t = esc(texto);
  t = t.replace(/`([^`\n]+)`/g, (_, c) => guardar(`<code>${c}</code>`));
  t = t.replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\)/g, (m, txt, u) => {
    const dir = u.replace(/&amp;/g, '&');
    const abs = dir.startsWith('/') ? s.chat + dir : dir;
    return guardar(`<a href="${esc(abs)}" rel="nofollow ugc noopener" target="_blank">${marcas(txt)}</a>`);
  });
  t = t.replace(/(^|[\s(])(https?:\/\/[^\s<\u0001]+[^\s<\u0001.,;:!?)\]'"])/g, (m, pre, u) => {
    const dir = u.replace(/&amp;/g, '&');
    const corto = dir.length > 70 ? dir.slice(0, 67) + '…' : dir;
    return pre + guardar(`<a href="${esc(dir)}" rel="nofollow ugc noopener" target="_blank">${esc(corto)}</a>`);
  });
  t = marcas(t);
  for (let v = 0; v < 4 && t.includes('\u0001'); v++) t = t.replace(/\u0001(\d+)\u0001/g, (_, i) => guardado[Number(i)] || '');
  return t;
}
function marcas(t) {
  return t
    .replace(/\|\|([^|\n]+)\|\|/g, '<span class="spoiler" tabindex="0">$1</span>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<u>$1</u>')
    .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?![\w*])/g, '$1<em>$2</em>')
    .replace(/(^|[^\w_])_([^_\n]+)_(?![\w_])/g, '$1<em>$2</em>');
}

// Una linea que es una foto o un archivo del chat
function pieza(l, s) {
  const t = l.trim();
  if (IMAGEN.test(t)) return `<figure class="foto"><a href="${esc(t)}" target="_blank" rel="noopener"><img src="${esc(t)}" alt="" loading="lazy" decoding="async"></a></figure>`;
  const m = ARCHIVO.exec(t);
  if (!m) return null;
  const nombre = m[1], dir = m[2], tam = m[3];
  if (VIDEO.test(nombre)) return `<figure class="video"><video controls preload="none" src="${esc(dir)}"></video><figcaption>${esc(nombre)}</figcaption></figure>`;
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

function textoHtml(content, s, nivel = 0) {
  const lineas = String(content || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').split('\n');
  const out = [];
  let parrafo = [];
  let lista = null;
  const cerrarParrafo = () => { if (parrafo.length) { out.push(`<p>${parrafo.map((l) => enLinea(l, s)).join('<br>')}</p>`); parrafo = []; } };
  const cerrarLista = () => { if (lista) { out.push(`<${lista.tag}>${lista.items.map((i) => `<li>${enLinea(i, s)}</li>`).join('')}</${lista.tag}>`); lista = null; } };
  const cerrar = () => { cerrarParrafo(); cerrarLista(); };
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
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
  const t = foro.resumenDe(content).replace(/\|\|[^|]*\|\|/g, '…');
  return t.length > largo ? t.slice(0, largo - 1) + '…' : t;
}

// ── Los datos ─────────────────────────────────────────────

// Los foros abiertos, en el orden de la lista, con su direccion (la del foro viejo si vino de ahi). Un minuto guardados.
let forosCache = null;
function forosPublicos(db) {
  if (forosCache && Date.now() - forosCache.en < 60000) return forosCache.lista;
  const filas = db.prepare(`SELECT id, code, name, topic, position, role_gate FROM channels
    WHERE is_forum = 1 AND is_dm = 0 AND COALESCE(is_private, 0) = 0 ORDER BY position, id`).all()
    .filter((c) => { try { const g = c.role_gate ? JSON.parse(c.role_gate) : null; return !(g && Array.isArray(g.roles) && g.roles.length); } catch { return false; } });
  let viejas = new Map();
  try { viejas = new Map(db.prepare('SELECT channel_id, urlident FROM foro_viejo_foros WHERE channel_id IS NOT NULL').all().map((r) => [r.channel_id, r.urlident])); } catch { /* sin el foro viejo */ }
  const usados = new Set(['tema', 'node', 'forum', 'member', 'sitemap-xml', 'robots-txt', 'estilo-css', 'fuentes', 'buscar', 'cvforo', 'tarjeta']);
  const lista = filas.map((c) => {
    let base = slug(viejas.get(c.id) || c.name);
    let k = 2, sl = base;
    while (usados.has(sl)) sl = `${base}-${k++}`;
    usados.add(sl);
    return { id: c.id, code: c.code, nombre: c.name, descripcion: c.topic || '', slug: sl };
  });
  forosCache = { en: Date.now(), lista };
  return lista;
}

const AUTOR = "COALESCE(m.persona_username, m.webhook_username, u.display_name, u.username, 'Alguien')";
const FOTO = 'COALESCE(m.persona_avatar, m.webhook_avatar, u.avatar)';

function temasDe(db, foroId, pagina) {
  const total = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE channel_id = ? AND thread_id IS NULL AND COALESCE(nsfw, 0) = 0').get(foroId).n;
  const filas = db.prepare(`SELECT * FROM (
      SELECT m.id, m.title, m.content, m.created_at, m.tags, m.closed, ${AUTOR} AS autor, ${FOTO} AS avatar,
             (SELECT COUNT(*) FROM messages t WHERE t.thread_id = m.id) AS respuestas, ${foro.ACTIVIDAD} AS actividad
      FROM messages m LEFT JOIN users u ON u.id = m.user_id
      WHERE m.channel_id = ? AND m.thread_id IS NULL AND COALESCE(m.nsfw, 0) = 0)
    ORDER BY actividad DESC, id DESC LIMIT ? OFFSET ?`).all(foroId, TEMAS_POR_PAGINA, (pagina - 1) * TEMAS_POR_PAGINA);
  return { total, filas };
}

function temaDe(db, id) {
  return db.prepare(`SELECT m.id, m.channel_id, m.title, m.content, m.created_at, m.edited_at, m.tags, m.closed, m.nsfw, m.poll_data, m.user_id,
      ${AUTOR} AS autor, ${FOTO} AS avatar, ${foro.ACTIVIDAD} AS actividad
    FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.id = ? AND m.thread_id IS NULL`).get(id);
}

function respuestasDe(db, temaId, pagina) {
  const total = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE thread_id = ?').get(temaId).n;
  const filas = db.prepare(`SELECT m.id, m.content, m.created_at, m.edited_at, m.user_id, ${AUTOR} AS autor, ${FOTO} AS avatar
    FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.thread_id = ? ORDER BY m.created_at, m.id LIMIT ? OFFSET ?`)
    .all(temaId, RESPUESTAS_POR_PAGINA, (pagina - 1) * RESPUESTAS_POR_PAGINA);
  return { total, filas };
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
  return { pregunta: p.question || '', opciones: p.options.map((o, i) => ({ texto: typeof o === 'string' ? o : (o && o.text) || '', votos: votos[i] })), total: votos.reduce((a, b) => a + b, 0) };
}

const etiquetasDe = (raw) => { try { const a = JSON.parse(raw || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []; } catch { return []; } };
const tituloDe = (t) => foro.tituloDe(t) || 'Tema';
const dirTema = (t, s) => `${s.foro}/tema/${t.id}-${slug(tituloDe(t))}`;

// ── Las paginas ───────────────────────────────────────────

const VERSION_ESTILO = String(Date.now() % 1e8);

// articulo (un tema): { publicado, modificado, autor, seccion, etiquetas }, para que al compartirlo se vea como un
// articulo; tarjeta: la imagen es la tarjeta del tema (1200x630)
function pagina(s, { titulo, descripcion, canonica, imagen, tarjeta, cuerpo, ld, alChat, sinIndice, articulo }) {
  const tituloCompleto = titulo ? `${titulo} · Foro de Círculo Vicioso` : 'Foro de Círculo Vicioso';
  const img = tarjeta || imagen || `${s.chat}/puente/tapas/chat.jpg`;
  const tituloCorto = titulo || 'Foro de Círculo Vicioso';
  const metasArticulo = articulo ? [
    articulo.publicado ? `<meta property="article:published_time" content="${esc(articulo.publicado)}">` : '',
    articulo.modificado ? `<meta property="article:modified_time" content="${esc(articulo.modificado)}">` : '',
    articulo.autor ? `<meta property="article:author" content="${esc(articulo.autor)}">` : '',
    articulo.seccion ? `<meta property="article:section" content="${esc(articulo.seccion)}">` : '',
    ...(articulo.etiquetas || []).map((e) => `<meta property="article:tag" content="${esc(e)}">`),
  ].filter(Boolean).join('\n') : '';
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(tituloCompleto)}</title>
${descripcion ? `<meta name="description" content="${esc(descripcion)}">` : ''}
${canonica ? `<link rel="canonical" href="${esc(canonica)}">` : ''}
${sinIndice ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:site_name" content="Foro de Círculo Vicioso">
<meta property="og:locale" content="es_AR">
<meta property="og:type" content="${articulo ? 'article' : 'website'}">
<meta property="og:title" content="${esc(tituloCorto)}">
${descripcion ? `<meta property="og:description" content="${esc(descripcion)}">` : ''}
${canonica ? `<meta property="og:url" content="${esc(canonica)}">` : ''}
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
<link rel="stylesheet" href="/estilo.css?v=${VERSION_ESTILO}">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body>
<header class="barra">
  <a class="marca" href="/"><img src="${esc(s.chat)}/puente/icono-192.png" alt="" width="32" height="32"><span>Foro</span><span class="sub">Círculo Vicioso</span></a>
  <a class="entrar" href="${esc(alChat || s.chat + '/app?foro')}">Entrar a CV Chat</a>
</header>
<main class="pagina">
${cuerpo}
</main>
<footer class="pie">
  <a href="/">Foro</a><span>·</span><a href="https://${esc(s.dominio)}/">Círculo Vicioso</a><span>·</span><a href="${esc(s.chat)}/app">CV Chat</a><span>·</span><a href="https://${esc(s.dominio)}/legal">Privacidad</a>
</footer>
</body>
</html>`;
}

function avatarHtml(avatar, autor, s, clase = 'av') {
  const src = delChat(avatar, s);
  if (src) return `<img class="${clase}" src="${esc(src)}" alt="" loading="lazy" width="40" height="40">`;
  return `<span class="${clase} av-letra" aria-hidden="true">${esc(String(autor || '?').charAt(0).toUpperCase())}</span>`;
}

function paginas(actual, total, dir) {
  if (total <= 1) return '';
  const enlace = (n, txt, rel) => `<a href="${esc(dir)}${n > 1 ? `?pagina=${n}` : ''}"${rel ? ` rel="${rel}"` : ''}>${txt}</a>`;
  const partes = [];
  if (actual > 1) partes.push(enlace(actual - 1, '‹ Anterior', 'prev'));
  const desde = Math.max(1, actual - 2), hasta = Math.min(total, actual + 2);
  if (desde > 1) partes.push(enlace(1, '1'), desde > 2 ? '<span>…</span>' : '');
  for (let n = desde; n <= hasta; n++) partes.push(n === actual ? `<span class="actual">${n}</span>` : enlace(n, String(n)));
  if (hasta < total) partes.push(hasta < total - 1 ? '<span>…</span>' : '', enlace(total, String(total)));
  if (actual < total) partes.push(enlace(actual + 1, 'Siguiente ›', 'next'));
  return `<nav class="paginas" aria-label="Páginas">${partes.join('')}</nav>`;
}

function portadaHtml(db, s) {
  const foros = forosPublicos(db);
  const datos = foro.portada(db, foros.map((f) => ({ id: f.id, code: f.code, name: f.nombre, topic: f.descripcion })), { recientes: 15 });
  const porCodigo = new Map(foros.map((f) => [f.code, f]));
  const filasForos = datos.foros.map((d) => {
    const f = porCodigo.get(d.code);
    const ult = d.ultimo;
    return `<a class="foro" href="/${esc(f.slug)}">
      <span class="foro-icono" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-6.6L7 21.4V18H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Zm1 4.5v1.8h10V8.5H7Zm0 3.6v1.8h7v-1.8H7Z"/></svg></span>
      <span class="foro-texto">
        <span class="foro-nombre">${esc(f.nombre)}</span>
        ${f.descripcion ? `<span class="foro-desc">${esc(f.descripcion)}</span>` : ''}
        ${ult ? `<span class="foro-ultimo">${esc(ult.titulo)} · ${esc(ult.autor)} · ${esc(fecha(ult.fecha))}</span>` : ''}
      </span>
      <span class="foro-nums"><span><b>${num(d.temas)}</b> temas</span><span><b>${num(d.respuestas)}</b> respuestas</span></span>
    </a>`;
  }).join('');
  const recientes = datos.recientes.filter((r) => !r.nsfw && porCodigo.has(r.code)).map((r) => `<a class="tema" href="${esc(`/tema/${r.id}-${slug(r.titulo)}`)}">
      ${avatarHtml(r.avatar, r.autor, s)}
      <span class="tema-texto">
        <span class="tema-titulo">${esc(r.titulo)}</span>
        <span class="tema-meta"><span class="tema-foro"># ${esc(porCodigo.get(r.code).nombre)}</span> · ${esc(r.autor)} · 💬 ${num(r.respuestas)} · ${esc(fecha(r.actividad))}</span>
      </span>
      ${r.foto ? `<img class="miniatura" src="${esc(r.foto)}" alt="" loading="lazy">` : ''}
    </a>`).join('');
  return pagina(s, {
    titulo: null,
    descripcion: 'El foro del club Círculo Vicioso: temas largos, recomendaciones, tecnología, política, música, juegos y más.',
    canonica: s.foro + '/',
    cuerpo: `<h1 class="titulo">Foro</h1>
<p class="bajada">Los temas del club, para leer con calma. Para escribir, entrá a CV Chat.</p>
<section><h2 class="seccion">Foros</h2><div class="lista">${filasForos || '<p class="vacio">Todavía no hay foros.</p>'}</div></section>
${recientes ? `<section><h2 class="seccion">Temas con actividad reciente</h2><div class="lista">${recientes}</div></section>` : ''}`,
    ld: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Foro de Círculo Vicioso', url: s.foro + '/' },
  });
}

function foroHtml(db, s, f, pag) {
  const { total, filas } = temasDe(db, f.id, pag);
  const paginasN = Math.max(1, Math.ceil(total / TEMAS_POR_PAGINA));
  if (pag > paginasN) return null;
  const votos = votesFor(db, 0, filas.map((t) => t.id));
  const temas = filas.map((t) => {
    const tit = tituloDe(t);
    const foto = foro.fotoDe(t.content);
    const etiquetas = etiquetasDe(t.tags);
    const mg = (votos.get(t.id) || {}).likes || 0;
    return `<a class="tema" href="${esc(`/tema/${t.id}-${slug(tit)}`)}">
      ${avatarHtml(t.avatar, t.autor, s)}
      <span class="tema-texto">
        ${etiquetas.length ? `<span class="etiquetas">${etiquetas.map((e) => `<span class="etiqueta">${esc(e)}</span>`).join('')}</span>` : ''}
        <span class="tema-titulo">${t.closed ? '🔒 ' : ''}${esc(tit)}</span>
        <span class="tema-resumen">${esc(resumen(t.content, 180))}</span>
        <span class="tema-meta">${esc(t.autor)} · 💬 ${num(t.respuestas)}${mg ? ` · 👍 ${num(mg)}` : ''} · ${esc(fecha(t.actividad))}</span>
      </span>
      ${foto ? `<img class="miniatura" src="${esc(foto)}" alt="" loading="lazy">` : ''}
    </a>`;
  }).join('');
  const dir = `/${f.slug}`;
  return pagina(s, {
    titulo: f.nombre + (pag > 1 ? ` (página ${pag})` : ''),
    descripcion: f.descripcion || `Los temas de ${f.nombre} en el foro de Círculo Vicioso.`,
    canonica: s.foro + dir + (pag > 1 ? `?pagina=${pag}` : ''),
    alChat: `${s.chat}/app?foro`,
    cuerpo: `<nav class="migas"><a href="/">Foro</a> › <span>${esc(f.nombre)}</span></nav>
<h1 class="titulo"># ${esc(f.nombre)}</h1>
${f.descripcion ? `<p class="bajada">${esc(f.descripcion)}</p>` : ''}
<div class="lista">${temas || '<p class="vacio">Todavía no hay temas.</p>'}</div>
${paginas(pag, paginasN, dir)}`,
  });
}

function temaHtml(db, s, t, f, pag) {
  const { total, filas } = respuestasDe(db, t.id, pag);
  const paginasN = Math.max(1, Math.ceil(total / RESPUESTAS_POR_PAGINA));
  if (pag > paginasN) return null;
  const tit = tituloDe(t);
  const dir = `/tema/${t.id}-${slug(tit)}`;
  const mgTema = ((votesFor(db, 0, [t.id]).get(t.id)) || {}).likes || 0;
  const reacciones = reaccionesDe(db, filas.map((r) => r.id));
  const encuesta = encuestaDe(db, t);
  const etiquetas = etiquetasDe(t.tags);
  const reaccionesHtml = (id) => {
    const m = reacciones.get(id);
    if (!m || !m.size) return '';
    return `<div class="reacciones">${[...m.entries()].map(([e, n]) => `<span class="reaccion">${esc(e)} <b>${num(n)}</b></span>`).join('')}</div>`;
  };
  const mensaje = (m, extra = '') => `<article class="mensaje" id="r${m.id}">
    ${avatarHtml(m.avatar, m.autor, s)}
    <div class="mensaje-cuerpo">
      <div class="mensaje-cab"><span class="autor">${esc(m.autor)}</span><a class="cuando" href="#r${m.id}"><time datetime="${esc(iso(m.created_at))}">${esc(fechaHora(m.created_at))}</time></a>${m.edited_at ? '<span class="editado">(editado)</span>' : ''}</div>
      <div class="texto">${textoHtml(m.content, s)}</div>
      ${extra}
    </div>
  </article>`;
  const encuestaHtml = encuesta ? `<div class="encuesta"><div class="encuesta-pregunta">${esc(encuesta.pregunta)}</div>${encuesta.opciones.map((o) => {
    const pct = encuesta.total ? Math.round((o.votos / encuesta.total) * 100) : 0;
    return `<div class="opcion"><span class="barra-opcion" style="width:${pct}%"></span><span class="opcion-texto">${esc(o.texto)}</span><span class="opcion-votos">${num(o.votos)} (${pct}%)</span></div>`;
  }).join('')}<div class="encuesta-total">${num(encuesta.total)} votos</div></div>` : '';
  const primero = pag === 1 ? mensaje(t, `${encuestaHtml}${mgTema ? `<div class="reacciones"><span class="reaccion">👍 <b>${num(mgTema)}</b></span></div>` : ''}`) : '';
  const alChat = `${s.chat}/app?foro=${encodeURIComponent('/tema/' + t.id)}`;
  const desc = resumen(t.content, 160) || tit;
  const ld = {
    '@context': 'https://schema.org', '@type': 'DiscussionForumPosting', headline: tit, url: s.foro + dir,
    datePublished: iso(t.created_at), dateModified: iso(t.actividad), author: { '@type': 'Person', name: t.autor },
    text: resumen(t.content, 500), commentCount: total, isPartOf: { '@type': 'WebPage', name: f.nombre, url: `${s.foro}/${f.slug}` },
    interactionStatistic: [{ '@type': 'InteractionCounter', interactionType: 'https://schema.org/LikeAction', userInteractionCount: mgTema },
      { '@type': 'InteractionCounter', interactionType: 'https://schema.org/CommentAction', userInteractionCount: total }],
  };
  const foto = foro.fotoDe(t.content);
  if (foto) ld.image = s.foro + foto;
  return pagina(s, {
    titulo: tit + (pag > 1 ? ` (página ${pag})` : ''),
    descripcion: desc,
    canonica: s.foro + dir + (pag > 1 ? `?pagina=${pag}` : ''),
    imagen: foto ? s.foro + foto : null,
    tarjeta: `${s.foro}/tarjeta/${t.id}.jpg?v=${versionTarjeta(t, total)}`,
    articulo: { publicado: iso(t.created_at), modificado: iso(t.edited_at || t.actividad), autor: t.autor, seccion: f.nombre, etiquetas },
    alChat,
    ld,
    cuerpo: `<nav class="migas"><a href="/">Foro</a> › <a href="/${esc(f.slug)}">${esc(f.nombre)}</a></nav>
<h1 class="titulo">${t.closed ? '🔒 ' : ''}${esc(tit)}</h1>
${etiquetas.length ? `<div class="etiquetas">${etiquetas.map((e) => `<span class="etiqueta">${esc(e)}</span>`).join('')}</div>` : ''}
<p class="bajada">${num(total)} ${total === 1 ? 'respuesta' : 'respuestas'} · desde el ${esc(fecha(t.created_at))}</p>
${paginas(pag, paginasN, dir)}
<div class="hilo">
${primero}
${pag === 1 && filas.length ? '<div class="separador"><span>Respuestas</span></div>' : ''}
${filas.map((r) => mensaje(r, reaccionesHtml(r.id))).join('\n')}
</div>
${paginas(pag, paginasN, dir)}
<p class="responder"><a class="boton" href="${esc(alChat)}">Responder en CV Chat</a></p>`,
  });
}

function noEsta(s) {
  return pagina(s, {
    titulo: 'No está',
    sinIndice: true,
    cuerpo: `<h1 class="titulo">Eso no está</h1><p class="bajada">Puede que se haya borrado o que la dirección esté mal.</p><p><a class="boton" href="/">Ir al foro</a></p>`,
  });
}

function mapaDelSitio(db, s) {
  const foros = forosPublicos(db);
  const urls = [`<url><loc>${esc(s.foro)}/</loc></url>`];
  for (const f of foros) {
    const ult = db.prepare('SELECT MAX(created_at) AS m FROM messages WHERE channel_id = ?').get(f.id).m;
    urls.push(`<url><loc>${esc(`${s.foro}/${f.slug}`)}</loc>${ult ? `<lastmod>${esc(iso(ult))}</lastmod>` : ''}</url>`);
    for (const t of db.prepare(`SELECT m.id, m.title, m.content, ${foro.ACTIVIDAD} AS actividad FROM messages m
        WHERE m.channel_id = ? AND m.thread_id IS NULL AND COALESCE(m.nsfw, 0) = 0`).all(f.id)) {
      urls.push(`<url><loc>${esc(dirTema(t, s))}</loc><lastmod>${esc(iso(t.actividad))}</lastmod></url>`);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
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
  const d = foro.donde(db, pedido);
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
        return `/tema/${t.id}-${slug(tituloDe(t))}${pag > 1 ? `?pagina=${pag}` : ''}${d.respuesta ? `#r${d.respuesta}` : ''}`;
      }
    }
    if (f) return `/${f.slug}`;
  }
  // Lo que no se paso (blogs, grupos, perfiles, mensajes privados) o ya no esta: el foro
  return '/';
}

// ── El router ────────────────────────────────────────────

// Las paginas, guardadas un minuto (los buscadores piden mucho lo mismo)
const guardadas = new Map();
function guardada(clave, fn) {
  const g = guardadas.get(clave);
  if (g && Date.now() - g.en < 60000) return g.html;
  const html = fn();
  if (guardadas.size > 400) guardadas.delete(guardadas.keys().next().value);
  guardadas.set(clave, { en: Date.now(), html });
  return html;
}

function router() {
  const r = express.Router();
  const estilo = fs.readFileSync(path.join(__dirname, 'foroWeb.css'), 'utf8');
  const fuentes = path.join(__dirname, '..', 'themes');

  // Solo en foro.<dominio> (por otro, sigue lo de Haven)
  r.use((req, res, next) => {
    const s = sitios();
    if (req.hostname !== s.foroHost && process.env.CVFORO_CUALQUIER_DOMINIO !== '1') return next('router');
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).set('Allow', 'GET, HEAD').end();
    req.cvforo = s;
    next();
  });

  r.get('/estilo.css', (req, res) => {
    res.type('text/css').set('Cache-Control', 'public, max-age=86400').send(estilo);
  });
  r.get('/fuentes/:archivo', (req, res, next) => {
    if (!/^inter-latin(?:-ext)?-wght-normal\.woff2$/.test(req.params.archivo)) return next();
    res.set('Cache-Control', 'public, max-age=31536000, immutable').sendFile(path.join(fuentes, req.params.archivo), (err) => { if (err && !res.headersSent) res.status(404).end(); });
  });
  r.get('/robots.txt', (req, res) => {
    res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(`User-agent: *\nAllow: /\n\nSitemap: ${req.cvforo.foro}/sitemap.xml\n`);
  });
  r.get('/' + VERIFICACION, (req, res) => res.type('text/html').send('google-site-verification: ' + VERIFICACION));
  r.get('/favicon.ico', (req, res) => res.redirect(301, `${req.cvforo.chat}/puente/icono-192.png`));

  const db = () => getDb();
  const enviar = (res, html, estado = 200) => res.status(estado).type('html').set('Cache-Control', estado === 200 ? 'public, max-age=60' : 'no-store').send(html);
  const numeroPagina = (req) => { const n = parseInt(String(req.query.pagina || '1'), 10); return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : 1; };

  r.get('/sitemap.xml', (req, res) => {
    try {
      const xml = guardada('mapa', () => mapaDelSitio(db(), req.cvforo));
      res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(xml);
    } catch (err) { console.warn('[foro web] mapa:', err.message); res.status(500).end(); }
  });

  r.get('/', (req, res) => {
    if (req.query.p) { const d = destinoViejo(db(), req.cvforo, req); if (d) return res.redirect(301, d); }
    try { enviar(res, guardada('portada', () => portadaHtml(db(), req.cvforo))); } catch (err) { console.warn('[foro web] portada:', err.message); res.status(500).end(); }
  });

  r.get('/tema/:cual', (req, res) => {
    const m = /^(\d+)(?:-(.*))?$/.exec(req.params.cual);
    const s = req.cvforo;
    if (!m) return enviar(res, noEsta(s), 404);
    try {
      const base = db();
      const t = temaDe(base, Number(m[1]));
      const f = t && forosPublicos(base).find((x) => x.id === t.channel_id);
      if (!t || !f || t.nsfw) return enviar(res, noEsta(s), 404);
      const sl = slug(tituloDe(t));
      const pag = numeroPagina(req);
      if (m[2] !== sl) return res.redirect(301, `/tema/${t.id}-${sl}${pag > 1 ? `?pagina=${pag}` : ''}`);
      const html = guardada(`tema:${t.id}:${pag}`, () => temaHtml(base, s, t, f, pag));
      if (!html) return enviar(res, noEsta(s), 404);
      enviar(res, html);
    } catch (err) { console.warn('[foro web] tema:', err.message); res.status(500).end(); }
  });

  // La tarjeta de un tema (og:image): la dibuja vistas.js; si algo falla, la del chat
  r.get('/tarjeta/:cual', async (req, res) => {
    const s = req.cvforo;
    const porDefecto = () => res.redirect(302, `${s.chat}/puente/tapas/chat.jpg`);
    const m = /^(\d+)\.jpg$/.exec(req.params.cual);
    if (!m) return porDefecto();
    try {
      const base = db();
      const t = temaDe(base, Number(m[1]));
      const f = t && forosPublicos(base).find((x) => x.id === t.channel_id);
      const v = vistas();
      if (!t || !f || t.nsfw || !v || typeof v.foroTemaJpg !== 'function') return porDefecto();
      const total = base.prepare('SELECT COUNT(*) AS n FROM messages WHERE thread_id = ?').get(t.id).n;
      const buf = await v.foroTemaJpg({
        id: t.id, version: versionTarjeta(t, total), foro: f.nombre, titulo: tituloDe(t), autor: t.autor, avatar: t.avatar,
        fecha: fecha(t.created_at), respuestas: total, resumen: resumen(t.content, 240), foto: foro.fotoDe(t.content),
      });
      if (!buf) return porDefecto();
      res.type('image/jpeg').set('Cache-Control', 'public, max-age=86400').send(buf);
    } catch (err) { console.warn('[foro web] tarjeta:', err.message); porDefecto(); }
  });

  // El foro viejo: /node/123, /forum/..., ?p=456; y lo que no se paso (perfiles, blogs, grupos, privados)
  r.get(/^\/(?:node|forum|member|blog|blogs|social-groups|privatemessage|album|search|core|activity)(?:\/.*)?$/, (req, res) => {
    try {
      const d = destinoViejo(db(), req.cvforo, req) || '/';
      res.redirect(301, d);
    } catch (err) { console.warn('[foro web] direccion vieja:', err.message); res.redirect(302, '/'); }
  });

  r.get('/:foro', (req, res) => {
    const s = req.cvforo;
    try {
      const base = db();
      const f = forosPublicos(base).find((x) => x.slug === req.params.foro);
      if (!f) return enviar(res, noEsta(s), 404);
      const pag = numeroPagina(req);
      const html = guardada(`foro:${f.id}:${pag}`, () => foroHtml(base, s, f, pag));
      if (!html) return enviar(res, noEsta(s), 404);
      enviar(res, html);
    } catch (err) { console.warn('[foro web] foro:', err.message); res.status(500).end(); }
  });

  r.use((req, res) => enviar(res, noEsta(req.cvforo), 404));
  return r;
}

module.exports = { router, textoHtml, slug, destinoViejo, sitios };
