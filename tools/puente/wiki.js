// La wiki de la web (circulovicioso.club/wiki). Las paginas son las de la web
// (wiki.html, detail_wiki.html...), que web/wiki.js llena con lo que da esta API.
// Las entradas se guardan aca (puente_wiki); cada cambio es una version
// (puente_wiki_rev). Cualquiera con la cuenta unica (cuenta.js) propone un
// articulo o una edicion; queda pendiente hasta que un administrador la aprueba.
// Lo de los administradores se publica directo. Nada se borra: las entradas
// borradas y las versiones viejas quedan, y se puede volver a una anterior.
//
//  GET  /puente/api/wiki/lista        entradas (?categoria=), categorias, quien soy (con ?en=1, esta y las demas, en ingles)
//  GET  /puente/api/wiki/entrada      una entrada (?slug=), con las relacionadas y el historial
//  GET  /puente/api/wiki/version      una version vieja o pendiente (?id=)
//  POST /puente/api/wiki/proponer     articulo nuevo o edicion { slug?, titulo, categoria, contenido, imagen }
//  POST /puente/api/wiki/imagen       sube una foto (el cuerpo es la imagen) -> { url }
//  GET  /puente/api/wiki/pendientes   (administradores) las propuestas por revisar
//  POST /puente/api/wiki/revisar      (administradores) { id, accion: aprobar|rechazar, nota } (a quien la propuso le
//                                     llega a la campanita y al celular, con el motivo si se rechaza -> { ok, avisado })
//  POST /puente/api/wiki/volver       (administradores) { id }: vuelve a esa version
//  POST /puente/api/wiki/borrar       (administradores) { slug }: la saca de la wiki (se puede volver)
//  GET  /puente/api/wiki/mias         mis propuestas y como quedaron
//  GET  /puente/api/wiki/buscar       ?q= en los titulos y el texto, con un pedacito de donde aparece
//  GET  /puente/api/wiki/cambios      los ultimos cambios publicados
//  POST /puente/api/wiki/vista        { contenido } -> como queda (la vista previa del editor)

// En ingles (el dueño, 1/1/2027: "esto que hiciste quiero que funcione para todo el ecosistema de cv chat"): cada entrada tiene
// su pagina en /en/wiki/<slug>, traducida sola (traducciones.js). Lo que se escribe y se edita es siempre el original.
// Las paginas llegan ya escritas (paginaArmada): antes las dibujaba solo el navegador y Google no leia nada.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MAX_TITULO = 120, MAX_CATEGORIA = 40, MAX_CONTENIDO = 60000, MAX_FOTO = 8 * 1024 * 1024;
const POR_HORA = 15;
const FOTOS = path.join(path.dirname(process.env.PUENTE_ADJUNTOS_DIR || '/data/uploads/discord'), 'wiki');

const tra = require('./traducciones.js');

let db, log, warn, h, publicUrl, cuenta;

// Como quedo una propuesta, a quien la propuso (el dueño, 17/12/2026: "quisiera poder ponerle una razon escrita del
// porque del rechazo, para que le llegue la informacion al usuario", como los muebles de CV Hotel; y, el mismo dia, "si
// hacelo" al aviso de que se aprobo): la campanita y el celular (o el cartelito, con la app abierta). El rechazo lleva a
// "Tu cuenta" de la web, donde estan sus aportes y el motivo; la aprobacion, a la entrada
const tituloDe = (r) => String(r.titulo || '').replace(/\s+/g, ' ').trim().slice(0, 80);
const webDe = () => `https://${(cuenta || require('./cuenta.js')).dominio()}`;
function avisarRechazo(r, nota) {
  return avisarAutor(r, 'Tu propuesta para la wiki no se aprobó', `«${tituloDe(r)}» no se aprobó.${nota ? ' Motivo: ' + nota : ''}`, `${webDe()}/cuenta`);
}
function avisarAprobacion(r, slug) {
  return avisarAutor(r, 'Tu propuesta para la wiki se aprobó', `«${tituloDe(r)}» ya está en la wiki.`, slug ? `${webDe()}/wiki/${encodeURIComponent(slug)}` : `${webDe()}/wiki`);
}
function avisarAutor(r, titulo, texto, url) {
  if (!r.autor_id) return false;
  let ok = false;
  try { require('./campana.js').registrar(Number(r.autor_id), { origen: 'wiki', titulo, texto, url, clave: 'wiki-rev-' + r.id }); ok = true; } catch (err) { if (warn) warn('wiki: campana:', err.message); }
  try { require('./avisos.js').avisarUsuario(Number(r.autor_id), { title: titulo, body: texto, url, tag: 'wiki-rev-' + r.id }); } catch (err) { if (warn) warn('wiki: aviso:', err.message); }
  return ok;
}

function setup(ctx) {
  ({ db, log, warn, publicUrl, helpers: h } = ctx);
  cuenta = require('./cuenta.js');
  db.exec(`
    CREATE TABLE IF NOT EXISTS puente_wiki (
      id INTEGER PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      titulo TEXT NOT NULL,
      categoria TEXT,
      contenido TEXT NOT NULL,
      imagen TEXT,
      autor_id INTEGER,
      creada INTEGER NOT NULL,
      actualizada INTEGER NOT NULL,
      estado TEXT NOT NULL DEFAULT 'publicada',
      rev_id INTEGER
    );
    CREATE TABLE IF NOT EXISTS puente_wiki_rev (
      id INTEGER PRIMARY KEY,
      wiki_id INTEGER,
      base_rev_id INTEGER,
      titulo TEXT NOT NULL,
      categoria TEXT,
      contenido TEXT NOT NULL,
      imagen TEXT,
      autor_id INTEGER,
      creada INTEGER NOT NULL,
      estado TEXT NOT NULL DEFAULT 'pendiente',
      revisor_id INTEGER,
      revisada INTEGER,
      nota TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_puente_wiki_rev_estado ON puente_wiki_rev(estado);
    CREATE INDEX IF NOT EXISTS idx_puente_wiki_rev_wiki ON puente_wiki_rev(wiki_id);
  `);
}

// ── Texto ──
const slugify = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'entrada';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const limpio = (s, max) => String(s || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
function urlSegura(u, imagen) {
  u = String(u || '').trim();
  if (/^https:\/\//i.test(u)) return u;
  if (!imagen && /^http:\/\//i.test(u)) return u;
  if (!imagen && /^(\/|#)/.test(u) && !u.startsWith('//')) return u;
  return null;
}

// Markdown (lo de siempre: titulos, negrita, cursiva, listas, citas, enlaces, fotos, codigo).
// Todo se escapa primero: no pasa HTML de nadie.
function inline(t) {
  // Lo ya convertido en HTML (codigo, fotos, enlaces) se guarda aparte con un marcador, asi los pasos
  // siguientes (enlaces sueltos, negrita) no pueden meterse adentro de una etiqueta ni romper sus comillas.
  const guardado = [];
  const guardar = html => `\u0001${guardado.push(html) - 1}\u0001`;
  const sinMarcas = x => x.replace(/\u0001\d+\u0001/g, '');
  const enfasis = x => x.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>').replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  t = esc(String(t).replace(/\u0001/g, ''));
  t = t.replace(/`([^`\n]+)`/g, (_, c) => guardar(`<code>${c}</code>`));
  t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, u) => { const s = urlSegura(u.replace(/&amp;/g, '&'), true); return s ? guardar(`<img src="${esc(s)}" alt="${sinMarcas(alt)}" loading="lazy">`) : m; });
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, txt, u) => { const s = urlSegura(u.replace(/&amp;/g, '&'), false); return s ? guardar(`<a href="${esc(s)}"${/^https?:/.test(s) ? ' target="_blank" rel="noopener nofollow"' : ''}>${enfasis(txt)}</a>`) : m; });
  t = t.replace(/(^|[\s(])(https?:\/\/[^\s<\u0001]+[^\s<\u0001.,;:!?)\]'"])/g, (m, pre, u) => pre + guardar(`<a href="${u}" target="_blank" rel="noopener nofollow">${u}</a>`));
  t = enfasis(t);
  for (let vuelta = 0; vuelta < 4 && t.includes('\u0001'); vuelta++) t = t.replace(/\u0001(\d+)\u0001/g, (_, i) => guardado[Number(i)] || '');
  return t;
}
function markdown(md) {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const out = []; const toc = []; const ids = new Set();
  let para = [], list = null, quote = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map(i => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; } };
  const flushQuote = () => { if (quote.length) { out.push(`<blockquote>${quote.map(inline).join('<br>')}</blockquote>`); quote = []; } };
  const flush = () => { flushPara(); flushList(); flushQuote(); };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^```/.test(l)) {
      flush(); const code = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) code.push(lines[i]);
      out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`); continue;
    }
    let m;
    if ((m = l.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/))) {
      flush();
      const n = Math.min(4, m[1].length + 1); // # es h2: el h1 es el titulo de la entrada
      let id = slugify(m[2]); let k = 2; while (ids.has(id)) id = `${slugify(m[2])}-${k++}`; ids.add(id);
      out.push(`<h${n} id="${id}">${inline(m[2])}</h${n}>`); toc.push({ nivel: n, texto: m[2].replace(/[*_`]/g, ''), id });
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)) { flush(); out.push('<hr>'); continue; }
    if ((m = l.match(/^>\s?(.*)$/))) { flushPara(); flushList(); quote.push(m[1]); continue; }
    if ((m = l.match(/^\s*([-*+])\s+(.+)$/)) || (m = l.match(/^\s*(\d+)[.)]\s+(.+)$/))) {
      flushPara(); flushQuote();
      const tag = /\d/.test(m[1]) ? 'ol' : 'ul';
      if (!list || list.tag !== tag) { flushList(); list = { tag, items: [] }; }
      list.items.push(m[2]); continue;
    }
    if (!l.trim()) { flush(); continue; }
    flushList(); flushQuote(); para.push(l);
  }
  flush();
  return { html: out.join('\n'), toc };
}
const resumen = md => String(md || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#*_`>~-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220);

// ── Quien es ──
const nombreDe = id => { if (!id) return null; const u = db.prepare('SELECT username, display_name FROM users WHERE id = ?').get(id); return u ? (u.display_name || u.username) : null; };
function yoDe(req) {
  const u = cuenta.userFromCookie(req);
  return u ? { id: u.id, usuario: u.username, nombre: u.display_name || u.username, admin: !!u.is_admin } : null;
}
// La web pregunta con la cookie de la cuenta unica: solo desde las paginas propias, y los cambios con JSON
function corsWiki(req, res) {
  const o = req.headers.origin;
  const ok = !o || cuenta.allowedOrigin(o);
  if (o && ok) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Access-Control-Allow-Credentials', 'true'); res.setHeader('Vary', 'Origin'); }
  return ok;
}
const absoluta = p => (!p ? null : /^https?:\/\//.test(p) ? p : `${publicUrl}${p}`);

// ── En ingles ──
const SOBRE = 'This is from the wiki of Círculo Vicioso, an internet club from Argentina with a podcast, a chat and a forum. It is written in informal Argentine Spanish, with slang and jokes. Members of the club call each other "gordo" or "gordos" (dude, guys): it is not about weight.';
const publicadas = d => d.prepare("SELECT id, titulo, contenido, categoria FROM puente_wiki WHERE estado = 'publicada' ORDER BY actualizada DESC").all();
const fuentes = [
  tra.fuente('w', d => publicadas(d).map(w => ({ id: w.id, title: w.titulo, content: w.contenido, fondo: `${SOBRE} It is an article${w.categoria ? ` of the category "${w.categoria}"` : ''}.` }))),
  tra.fuente(tra.FRASE, d => tra.frases(publicadas(d).map(w => w.categoria), `${SOBRE} It is the name of a category.`)),
];
// Una entrada con el titulo y el texto en ingles. tr: 'si' (traducida), 'igual' (la escribieron en ingles) o 'falta' (el original)
function enIngles(w) {
  const [f] = tra.enIngles(db, 'w', [{ id: w.id, title: w.titulo, content: w.contenido }]);
  return { ...w, titulo: f.title, contenido: f.content, tr: f.tr };
}

function entradaPublica(w, conHtml, en) {
  const t = en ? enIngles(w) : w;
  const r = { slug: w.slug, titulo: t.titulo, categoria: en ? tra.frase(db, w.categoria) : w.categoria, categoriaSlug: w.categoria ? slugify(w.categoria) : null,
    imagen: absoluta(w.imagen), autor: nombreDe(w.autor_id) || (en ? 'the archive' : 'el archivo'), creada: w.creada, actualizada: w.actualizada };
  if (conHtml) { const md = markdown(t.contenido); r.contenido = w.contenido; r.html = md.html; r.toc = md.toc; } else r.resumen = resumen(t.contenido);
  if (en && conHtml) { r.tr = t.tr; r.original = { titulo: w.titulo, categoria: w.categoria }; } // (para editar: el original)
  return r;
}
// Lo ultimo de la wiki, para la portada de la web (ahora.js)
const ultimas = (n = 4, en = false) => db.prepare("SELECT * FROM puente_wiki WHERE estado = 'publicada' ORDER BY actualizada DESC LIMIT ?").all(n)
  .map(w => entradaPublica(w, false, en)).map(e => ({ slug: e.slug, titulo: e.titulo, categoria: e.categoria }));
function categorias(en) {
  const rows = db.prepare("SELECT categoria, COUNT(*) n FROM puente_wiki WHERE estado = 'publicada' AND categoria IS NOT NULL AND categoria != '' GROUP BY categoria ORDER BY categoria COLLATE NOCASE").all();
  return rows.map(r => ({ nombre: en ? tra.frase(db, r.categoria) : r.categoria, slug: slugify(r.categoria), n: r.n }));
}
// Los que escribieron en una entrada, y las otras de su categoria
const editoresDe = w => [...new Set(db.prepare("SELECT autor_id FROM puente_wiki_rev WHERE wiki_id = ? AND estado = 'aprobada'").all(w.id).map(r => nombreDe(r.autor_id)).filter(Boolean))];
const relacionadas = (w, en) => (!w.categoria ? [] : db.prepare("SELECT id, slug, titulo, contenido FROM puente_wiki WHERE estado = 'publicada' AND categoria = ? AND id != ? ORDER BY titulo COLLATE NOCASE LIMIT 12").all(w.categoria, w.id)
  .map(r => ({ slug: r.slug, titulo: en ? enIngles(r).titulo : r.titulo })));
const pendientesN = () => db.prepare("SELECT COUNT(*) n FROM puente_wiki_rev WHERE estado = 'pendiente'").get().n;

function slugLibre(titulo, exceptoId) {
  const base = slugify(titulo); let s = base, k = 2;
  for (;;) { const r = db.prepare('SELECT id FROM puente_wiki WHERE slug = ?').get(s); if (!r || r.id === exceptoId) return s; s = `${base}-${k++}`; }
}

// Aplica una version: la entrada queda como esa version
function aplicar(rev, revisorId) {
  const now = Date.now();
  return db.transaction(() => {
    let wikiId = rev.wiki_id;
    if (wikiId) {
      db.prepare('UPDATE puente_wiki SET titulo = ?, categoria = ?, contenido = ?, imagen = ?, actualizada = ?, estado = \'publicada\', rev_id = ? WHERE id = ?')
        .run(rev.titulo, rev.categoria, rev.contenido, rev.imagen, now, rev.id, wikiId);
    } else {
      wikiId = db.prepare('INSERT INTO puente_wiki (slug, titulo, categoria, contenido, imagen, autor_id, creada, actualizada, rev_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(slugLibre(rev.titulo), rev.titulo, rev.categoria, rev.contenido, rev.imagen, rev.autor_id, now, now, rev.id).lastInsertRowid;
      db.prepare('UPDATE puente_wiki_rev SET wiki_id = ? WHERE id = ?').run(wikiId, rev.id);
    }
    db.prepare("UPDATE puente_wiki_rev SET estado = 'aprobada', revisor_id = ?, revisada = ? WHERE id = ?").run(revisorId, now, rev.id);
    return db.prepare('SELECT slug FROM puente_wiki WHERE id = ?').get(wikiId).slug;
  })();
}

async function leerCuerpo(req, max) {
  return new Promise(resolve => {
    let size = 0; const parts = [];
    req.on('data', c => { size += c.length; if (size > max) { req.destroy(); resolve(null); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', () => resolve(null));
  });
}
const tipoFoto = b => (b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'png'
  : b.slice(0, 4).toString() === 'GIF8' ? 'gif' : (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') ? 'webp' : null);

// ── La pagina ya escrita ─────────────────────────────────────

// Lo que se ve apenas se entra, antes de que web/wiki.js la cambie por la suya (igual, y con los botones), y lo que leen los
// buscadores. Los textos son los mismos que alla. La pone en su lugar vistas.js (wikiPagina)
const TXT = {
  es: { buscar: 'Buscar…', buscarEn: 'Buscar en la wiki', azar: 'Una al azar', sesion: 'Iniciá sesión', paraAportar: ' para aportar a la wiki.', escribir: 'Aportar un artículo', verTodas: 'Ver todas', aportes: 'Aportes de', deCat: 'categoría: ',
    portada: 'Portada', todas: 'Todas las entradas', cambios: 'Cambios recientes', aportar: '+ Aportar un artículo', categorias: 'categorías', leer: 'Leer', editar: 'Editar', historial: 'Historial', entrada: 'Entrada',
    nombre: 'La wiki del Círculo', bajada: 'La enciclopedia del club: el lore, los efectos, los personajes y todo lo que hay que saber. La escribe la comunidad.',
    cuantas: n => (n === 1 ? '1 artículo' : n + ' artículos'), cats: n => (n === 1 ? '1 categoría' : n + ' categorías'), categoria: 'Categoría', escrita: 'Escrita por', actualizada: 'Actualizada',
    contenido: 'contenido', tambien: c => 'también en ' + c + ': ', deCategoria: (c, l) => `Las entradas de ${c} en la wiki de Círculo Vicioso: ${l}`, falta: '¿Falta algo o hay un error? ', sugeri: 'Sugerí una edición' },
  en: { buscar: 'Search…', buscarEn: 'Search the wiki', azar: 'Random article', sesion: 'Sign in', paraAportar: ' to contribute to the wiki.', escribir: 'Contribute an article', verTodas: 'View all', aportes: 'With edits by', deCat: 'category: ',
    portada: 'Home', todas: 'All articles', cambios: 'Recent changes', aportar: '+ Contribute an article', categorias: 'categories', leer: 'Read', editar: 'Edit', historial: 'History', entrada: 'Article',
    nombre: 'The Círculo Wiki', bajada: 'The club encyclopedia: lore, sound effects, characters, and everything you need to know. Written by the community.',
    cuantas: n => (n === 1 ? '1 article' : n + ' articles'), cats: n => (n === 1 ? '1 category' : n + ' categories'), categoria: 'Category', escrita: 'Written by', actualizada: 'Updated',
    contenido: 'contents', tambien: c => 'also in ' + c + ': ', deCategoria: (c, l) => `The articles about ${c} in the Círculo Vicioso wiki: ${l}`, falta: 'Something missing or wrong? ', sugeri: 'Suggest an edit' },
};
const fechaDe = (t, en) => new Date(t).toLocaleDateString(en ? 'en-US' : 'es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });
const enlace = (href, texto, clase) => `<a${clase ? ` class="${clase}"` : ''} href="${esc(href)}">${esc(texto)}</a>`;
const AVISO_TRADUCIDA = slug => `<p class="wk-traducida">Auto-translated from Spanish · <a href="/wiki/${encodeURIComponent(slug)}?original=1" hreflang="es" rel="nofollow">See original</a></p>`;
const AVISO_FALTA = '<p class="wk-traducida">Not translated yet: this is the original, in Spanish</p>';

function tarjetaHtml(e, b) {
  return `<a class="wk-tarjeta" href="${b}/wiki/${encodeURIComponent(e.slug)}">${e.imagen ? `<img src="${esc(e.imagen)}" alt="" loading="lazy">` : `<span class="wk-tarjeta__sin" aria-hidden="true">${esc(e.titulo.charAt(0))}</span>`}`
    + `<span class="wk-tarjeta__texto"><span class="wk-tarjeta__titulo">${esc(e.titulo)}</span>${e.categoria ? `<span class="rotulo">${esc(e.categoria)}</span>` : ''}${e.resumen ? `<span class="wk-tarjeta__resumen">${esc(e.resumen)}</span>` : ''}</span></a>`;
}
// ruta: /wiki, /wiki/<slug> o /wiki-categorias/<slug>, sin el /en; yo: quien la pide (yoDe), o null -> { titulo, desc, cuerpo,
// imagen, datos, lista, falta }: lista: si la version en ingles ya se puede mostrar; falta: no hay nada con ese nombre.
// null: no es de la wiki
function paginaArmada(ruta, en, yo) {
  const L = TXT[en ? 'en' : 'es'], b = en ? '/en' : '', sitio = webDe(), cats = categorias(en);
  const armar = principal => `<div class="wk"><aside class="wk-lado" aria-label="Wiki"><form class="wk-buscar" role="search" action="${b}/wiki"><input class="input" type="search" name="buscar" placeholder="${L.buscar}" aria-label="${L.buscarEn}"><button class="btn btn--degrade" type="submit" aria-label="${L.buscarEn}">→</button></form>`
    + `<nav class="wk-nav">${enlace(b + '/wiki', L.portada)}${enlace(b + '/wiki?todas=1', L.todas)}${enlace(b + '/wiki?cambios=1', L.cambios)}${enlace('#', L.azar)}${enlace(b + '/wiki?aportar=1', L.aportar, 'wk-nav__aportar')}</nav>`
    + (cats.length ? `<div class="wk-cats"><p class="rotulo">${L.categorias}</p><ul class="lista-limpia">${cats.map(c => `<li>${enlace(`${b}/wiki-categorias/${c.slug}`, c.nombre)}<span class="chico"> ${c.n}</span></li>`).join('')}</ul></div>` : '')
    + `${yo ? '' : `<p class="chico wk-lado__sesion"><a href="${esc(publicUrl)}/?volver=${esc(encodeURIComponent(sitio + b + ruta))}" rel="nofollow">${L.sesion}</a>${L.paraAportar}</p>`}</aside><div class="wk-principal">${principal}</div></div>`;
  const cabecera = (rotulo, t, bajada) => `<header class="wk-cab"><p class="rotulo">${esc(rotulo)}</p><h1 class="titulo">${esc(t)}</h1>${bajada ? `<p class="wk-cab__bajada">${esc(bajada)}</p>` : ''}</header>`;
  const grilla = l => `<div class="wk-grilla">${l.map(e => tarjetaHtml(e, b)).join('')}</div>`;
  const migas = (...l) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: l.map(([name, dir], i) => ({ '@type': 'ListItem', position: i + 1, name, item: sitio + b + dir })) });
  const todas = () => db.prepare("SELECT * FROM puente_wiki WHERE estado = 'publicada' ORDER BY titulo COLLATE NOCASE").all();
  // (una lista esta en ingles si lo estan todas sus entradas: son pocas)
  const listas = l => l.every(w => enIngles(w).tr !== 'falta');
  let m;
  if (/^\/wiki\/?$/.test(ruta)) {
    const filas = todas(), entradas = filas.map(w => entradaPublica(w, false, en));
    const bloques = cats.map(c => `<section class="wk-bloque"><h2 class="wk-bloque__t">${enlace(`${b}/wiki-categorias/${c.slug}`, c.nombre)}<span class="chico"> ${c.n}</span></h2>${grilla(entradas.filter(e => e.categoriaSlug === c.slug).slice(0, 6))}</section>`).join('');
    return { titulo: '', desc: L.bajada, imagen: null, datos: [migas(['Wiki', '/wiki'])], lista: listas(filas), falta: false,
      cuerpo: armar(`<section class="caja wk-portada"><div class="caja__cuerpo">${cabecera('wiki', L.nombre, L.bajada)}<p class="wk-portada__n">${L.cuantas(filas.length)}${cats.length ? ' · ' + L.cats(cats.length) : ''}</p><div class="wk-portada__acciones">${enlace(b + '/wiki?aportar=1', L.escribir, 'btn btn--degrade')}${enlace(b + '/wiki?todas=1', L.verTodas, 'btn')}</div></div></section>${bloques}`) };
  }
  if ((m = /^\/wiki-categorias\/([^/]+)\/?$/.exec(ruta))) {
    const cs = decodeURIComponent(m[1]), c = cats.find(x => x.slug === cs);
    if (!c) return { falta: true };
    const filas = todas().filter(w => w.categoria && slugify(w.categoria) === cs), entradas = filas.map(w => entradaPublica(w, false, en));
    return { titulo: c.nombre, desc: L.deCategoria(c.nombre, entradas.map(e => e.titulo).join(', ')), imagen: `/puente/vista/wiki.jpg?cat=${encodeURIComponent(cs)}&v=${filas.length}`,
      datos: [migas(['Wiki', '/wiki'], [c.nombre, '/wiki-categorias/' + cs])], lista: listas(filas), falta: false, cuerpo: armar(cabecera(L.categoria.toLowerCase(), c.nombre, L.cuantas(filas.length)) + grilla(entradas)) };
  }
  if (!(m = /^\/wiki\/([^/]+)\/?$/.exec(ruta))) return null;
  const w = db.prepare("SELECT * FROM puente_wiki WHERE slug = ? AND estado = 'publicada'").get(decodeURIComponent(m[1]));
  if (!w) return { falta: true };
  const e = entradaPublica(w, true, en), tr = enIngles(w).tr, dir = `${b}/wiki/${encodeURIComponent(w.slug)}`;
  const pestana = (t, href, actual) => `<a class="wk-pest${actual ? ' is-actual' : ''}"${actual ? ' aria-current="page"' : ''} href="${esc(href)}">${t}</a>`;
  const cat = e.categoria ? enlace(`${b}/wiki-categorias/${e.categoriaSlug}`, e.categoria) : '';
  const rel = relacionadas(w, en), otros = editoresDe(w).filter(n => n !== e.autor);
  const ficha = `<aside class="wk-ficha">${e.imagen ? `<img src="${esc(e.imagen)}" alt="${esc(e.titulo)}">` : ''}<p class="wk-ficha__t">${esc(e.titulo)}</p><dl>${cat ? `<dt>${L.categoria}</dt><dd>${cat}</dd>` : ''}<dt>${L.escrita}</dt><dd>${esc(e.autor)}</dd>${otros.length ? `<dt>${L.aportes}</dt><dd>${esc(otros.join(', '))}</dd>` : ''}<dt>${L.actualizada}</dt><dd>${fechaDe(w.actualizada, en)}</dd></dl></aside>`;
  const indice = e.toc.length >= 2 ? `<nav class="wk-indice" aria-label="${L.contenido}"><p class="rotulo">${L.contenido}</p><ol>${e.toc.map(x => `<li class="wk-indice__h${x.nivel}"><a href="#${esc(x.id)}">${esc(x.texto)}</a></li>`).join('')}</ol></nav>` : '';
  const cuerpo = `<article class="caja wk-art"><nav class="wk-pestanas" aria-label="${L.entrada}">${pestana(L.leer, dir, true)}${pestana(L.editar, dir + '?editar=1')}${pestana(L.historial, dir + '?historial=1')}</nav><div class="caja__cuerpo wk-art__cuerpo">`
    + `<p class="rotulo wk-miga">${enlace(b + '/wiki', 'wiki')}${cat ? ' › ' + cat : ''}</p><h1 class="titulo wk-art__titulo">${esc(e.titulo)}</h1>${!en || tr === 'igual' ? '' : tr === 'si' ? AVISO_TRADUCIDA(w.slug) : AVISO_FALTA}`
    + `<div class="wk-art__contenido">${ficha}${indice}<div class="wk-texto"${en && tr === 'falta' ? ' lang="es"' : ''}>${e.html}</div></div>`
    + `<footer class="wk-art__pie">${cat ? `<p><span class="rotulo">${L.deCat}</span>${enlace(`${b}/wiki-categorias/${e.categoriaSlug}`, e.categoria, 'wk-chip')}</p>` : ''}${rel.length ? `<p><span class="rotulo">${esc(L.tambien(e.categoria))}</span>${rel.map(r => enlace(`${b}/wiki/${encodeURIComponent(r.slug)}`, r.titulo)).join(' · ')}</p>` : ''}<p class="chico">${L.falta}${enlace(dir + '?editar=1', L.sugeri)}.</p></footer></div></article>`;
  const articulo = { '@context': 'https://schema.org', '@type': 'Article', headline: e.titulo.slice(0, 110), description: e.html ? resumen(en ? enIngles(w).contenido : w.contenido) : '', inLanguage: en && tr !== 'falta' ? 'en' : 'es',
    datePublished: new Date(w.creada).toISOString(), dateModified: new Date(w.actualizada).toISOString(), mainEntityOfPage: sitio + dir, articleSection: e.categoria || undefined, image: e.imagen ? [e.imagen] : undefined,
    author: { '@type': w.autor_id ? 'Person' : 'Organization', name: e.autor }, publisher: { '@type': 'Organization', name: 'Círculo Vicioso', url: sitio + '/' } };
  return { titulo: e.titulo, desc: resumen(en ? enIngles(w).contenido : w.contenido), imagen: `/puente/vista/wiki.jpg?s=${encodeURIComponent(w.slug)}&v=${w.actualizada}`,
    datos: [articulo, migas(['Wiki', '/wiki'], ...(e.categoria ? [[e.categoria, '/wiki-categorias/' + e.categoriaSlug]] : []), [e.titulo, '/wiki/' + encodeURIComponent(w.slug)])], lista: tr !== 'falta', falta: false, cuerpo: armar(cuerpo) };
}
// Las direcciones para el mapa del sitio: [{ ruta, cambio (ms), en: si la version en ingles ya esta }]
function paraMapa() {
  const filas = db.prepare("SELECT * FROM puente_wiki WHERE estado = 'publicada' ORDER BY id").all().map(w => ({ w, en: enIngles(w).tr !== 'falta' }));
  const cats = [...new Set(filas.map(f => f.w.categoria).filter(Boolean))];
  return [...filas.map(f => ({ ruta: '/wiki/' + encodeURIComponent(f.w.slug), cambio: f.w.actualizada, en: f.en })),
    ...cats.map(c => { const de = filas.filter(f => f.w.categoria === c); return { ruta: '/wiki-categorias/' + encodeURIComponent(slugify(c)), cambio: Math.max(...de.map(f => f.w.actualizada)), en: de.every(f => f.en) }; })];
}

async function handle(req, res, p, u) {
  const { json, send, readJson } = h;
  if (!p.startsWith('/puente/api/wiki/')) return false;
  if (!corsWiki(req, res)) return json(res, 403, { error: 'no' });
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return send(res, 204, 'text/plain', '');
  }
  const yo = yoDe(req), en = u.searchParams.get('en') === '1';
  // Los cambios: con sesion, y en JSON (o la foto) para que otra pagina no los pueda mandar
  if (req.method === 'POST') {
    if (!yo) return json(res, 401, { error: 'Iniciá sesión para aportar a la wiki.' });
    const ct = String(req.headers['content-type'] || '');
    if (p === '/puente/api/wiki/imagen' ? !/^image\//.test(ct) : !/^application\/json/.test(ct)) return json(res, 415, { error: 'no' });
  }

  if (p === '/puente/api/wiki/lista' && req.method === 'GET') {
    const cat = u.searchParams.get('categoria');
    let rows = db.prepare("SELECT * FROM puente_wiki WHERE estado = 'publicada' ORDER BY titulo COLLATE NOCASE").all();
    let categoria = null;
    if (cat) { rows = rows.filter(w => w.categoria && slugify(w.categoria) === cat); categoria = (categorias(en).find(c => c.slug === cat) || {}).nombre || null; }
    return json(res, 200, { entradas: rows.map(w => entradaPublica(w, false, en)), categorias: categorias(en), categoria,
      yo, pendientes: yo && yo.admin ? pendientesN() : 0, chat: publicUrl });
  }

  if (p === '/puente/api/wiki/entrada' && req.method === 'GET') {
    const w = db.prepare('SELECT * FROM puente_wiki WHERE slug = ?').get(u.searchParams.get('slug') || '');
    if (!w || (w.estado !== 'publicada' && !(yo && yo.admin))) return json(res, 404, { error: 'No hay ninguna entrada con ese nombre.', yo, chat: publicUrl });
    const rel = relacionadas(w, en);
    const hist = db.prepare("SELECT id, autor_id, creada, revisada, estado FROM puente_wiki_rev WHERE wiki_id = ? AND (estado = 'aprobada' OR (estado = 'pendiente' AND (autor_id = ? OR ?))) ORDER BY id DESC LIMIT 50")
      .all(w.id, yo ? yo.id : -1, yo && yo.admin ? 1 : 0)
      .map(r => ({ id: r.id, autor: nombreDe(r.autor_id) || (en ? 'the archive' : 'el archivo'), fecha: r.revisada || r.creada, estado: r.estado, actual: r.id === w.rev_id }));
    const editores = editoresDe(w);
    return json(res, 200, { entrada: { ...entradaPublica(w, true, en), borrada: w.estado !== 'publicada', editores }, relacionadas: rel, historial: hist, categorias: categorias(en),
      yo, pendientes: yo && yo.admin ? pendientesN() : 0, chat: publicUrl });
  }

  if (p === '/puente/api/wiki/version' && req.method === 'GET') {
    const r = db.prepare('SELECT * FROM puente_wiki_rev WHERE id = ?').get(Number(u.searchParams.get('id')) || 0);
    if (!r || (r.estado !== 'aprobada' && !(yo && (yo.admin || yo.id === r.autor_id)))) return json(res, 404, { error: 'No encontrada.' });
    const w = r.wiki_id ? db.prepare('SELECT slug, contenido, titulo, categoria FROM puente_wiki WHERE id = ?').get(r.wiki_id) : null;
    return json(res, 200, { version: { id: r.id, titulo: r.titulo, categoria: r.categoria, contenido: r.contenido, html: markdown(r.contenido).html, imagen: absoluta(r.imagen),
      autor: nombreDe(r.autor_id) || 'el archivo', fecha: r.revisada || r.creada, estado: r.estado, nota: r.nota, slug: w && w.slug, actual: w ? { titulo: w.titulo, categoria: w.categoria, contenido: w.contenido } : null } });
  }

  if (p === '/puente/api/wiki/imagen' && req.method === 'POST') {
    const buf = await leerCuerpo(req, MAX_FOTO);
    if (!buf || !buf.length) return json(res, 413, { error: 'La foto es muy grande (hasta 8 MB).' });
    const ext = tipoFoto(buf);
    if (!ext) return json(res, 415, { error: 'Eso no es una foto (JPG, PNG, GIF o WebP).' });
    try {
      fs.mkdirSync(FOTOS, { recursive: true });
      const file = `${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 24)}.${ext}`;
      const dest = path.join(FOTOS, file);
      if (!fs.existsSync(dest)) { fs.writeFileSync(dest + '.part', buf); fs.renameSync(dest + '.part', dest); }
      return json(res, 200, { url: `${publicUrl}/uploads/wiki/${file}` });
    } catch (err) { warn('wiki: foto:', err.message); return json(res, 500, { error: 'No se pudo guardar la foto.' }); }
  }

  if (p === '/puente/api/wiki/proponer' && req.method === 'POST') {
    const body = await readJson(req, MAX_CONTENIDO * 4) || {};
    const titulo = limpio(body.titulo, MAX_TITULO).replace(/\s+/g, ' ');
    const categoria = limpio(body.categoria, MAX_CATEGORIA).replace(/\s+/g, ' ') || null;
    const contenido = limpio(body.contenido, MAX_CONTENIDO);
    const imagen = body.imagen ? urlSegura(body.imagen, true) : null;
    if (titulo.length < 2) return json(res, 400, { error: 'Poné un título.' });
    if (contenido.length < 10) return json(res, 400, { error: 'Escribí el contenido de la entrada.' });
    if (body.imagen && !imagen) return json(res, 400, { error: 'La foto no es válida.' });
    if (!yo.admin && db.prepare('SELECT COUNT(*) n FROM puente_wiki_rev WHERE autor_id = ? AND creada > ?').get(yo.id, Date.now() - 3600e3).n >= POR_HORA)
      return json(res, 429, { error: 'Mandaste muchas propuestas en poco tiempo. Esperá un rato.' });
    let w = null;
    if (body.slug) {
      w = db.prepare('SELECT * FROM puente_wiki WHERE slug = ?').get(String(body.slug));
      if (!w) return json(res, 404, { error: 'Esa entrada ya no existe.' });
      if (w.titulo === titulo && (w.categoria || null) === categoria && w.contenido === contenido && (w.imagen || null) === (imagen || null))
        return json(res, 400, { error: 'No cambiaste nada.' });
    } else if (db.prepare("SELECT 1 FROM puente_wiki WHERE estado = 'publicada' AND slug = ?").get(slugify(titulo))) {
      return json(res, 409, { error: 'Ya hay una entrada con ese título: proponé una edición de esa.', slug: slugify(titulo) });
    }
    const id = db.prepare('INSERT INTO puente_wiki_rev (wiki_id, base_rev_id, titulo, categoria, contenido, imagen, autor_id, creada) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(w ? w.id : null, w ? w.rev_id : null, titulo, categoria, contenido, imagen, yo.id, Date.now()).lastInsertRowid;
    if (yo.admin) {
      const slug = aplicar(db.prepare('SELECT * FROM puente_wiki_rev WHERE id = ?').get(id), yo.id);
      log(`wiki: ${yo.usuario} publico "${titulo}"`);
      return json(res, 200, { ok: true, estado: 'publicada', slug });
    }
    log(`wiki: ${yo.usuario} propuso ${w ? 'una edicion de' : 'la entrada'} "${titulo}" (#${id})`);
    try { h.avisarAdmins && h.avisarAdmins(`📚 ${yo.nombre} propuso ${w ? `una edición de "${w.titulo}"` : `una entrada nueva: "${titulo}"`} en la wiki. Revisala en https://${cuenta.dominio()}/wiki?pendientes=1`); } catch (err) { warn('wiki: aviso:', err.message); }
    return json(res, 200, { ok: true, estado: 'pendiente' });
  }

  if (p === '/puente/api/wiki/buscar' && req.method === 'GET') {
    const t = limpio(u.searchParams.get('q'), 80).toLowerCase();
    if (t.length < 2) return json(res, 200, { resultados: [] });
    // Sin tildes ni mayusculas (la misma cantidad de letras: los pedacitos se cortan en el mismo lugar)
    const norm = x => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const nt = norm(t);
    const rows = db.prepare("SELECT * FROM puente_wiki WHERE estado = 'publicada'").all();
    const out = [];
    for (const original of rows) {
      const w = en ? enIngles(original) : original;
      const enTitulo = norm(w.titulo).includes(nt) || norm(original.titulo).includes(nt);
      const plano = w.contenido.normalize('NFC').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#*_`>~]+/g, ' ').replace(/\s+/g, ' ');
      const i = norm(plano).indexOf(nt);
      if (!enTitulo && i < 0) continue;
      const desde = Math.max(0, i - 70);
      out.push({ ...entradaPublica(original, false, en), puntaje: (enTitulo ? 2 : 0) + (i >= 0 ? 1 : 0),
        pedazo: i >= 0 ? (desde > 0 ? '…' : '') + plano.slice(desde, i + nt.length + 110) + (i + nt.length + 110 < plano.length ? '…' : '') : null });
    }
    out.sort((a, b) => b.puntaje - a.puntaje || a.titulo.localeCompare(b.titulo, 'es'));
    try { require('./medidas.js').busqueda('wiki', t, out.length); } catch { /* sin medir */ }
    return json(res, 200, { resultados: out.slice(0, 50) });
  }

  if (p === '/puente/api/wiki/cambios' && req.method === 'GET') {
    const rows = db.prepare("SELECT r.id, r.autor_id, r.creada, r.revisada, r.base_rev_id, r.nota, w.id AS wid, w.slug, w.titulo, w.contenido, w.estado FROM puente_wiki_rev r JOIN puente_wiki w ON w.id = r.wiki_id WHERE r.estado = 'aprobada' ORDER BY COALESCE(r.revisada, r.creada) DESC LIMIT 40").all();
    return json(res, 200, { cambios: rows.filter(r => r.estado === 'publicada').map(r => ({ id: r.id, slug: r.slug, titulo: en ? enIngles({ id: r.wid, titulo: r.titulo, contenido: r.contenido }).titulo : r.titulo, autor: nombreDe(r.autor_id) || (en ? 'the archive' : 'el archivo'),
      fecha: r.revisada || r.creada, nueva: !r.base_rev_id, nota: r.nota })) });
  }

  if (p === '/puente/api/wiki/vista' && req.method === 'POST') {
    const body = await readJson(req, MAX_CONTENIDO * 4) || {};
    return json(res, 200, markdown(limpio(body.contenido, MAX_CONTENIDO)));
  }

  if (p === '/puente/api/wiki/mias' && req.method === 'GET') {
    if (!yo) return json(res, 401, { error: 'sin sesion' });
    const rows = db.prepare('SELECT r.id, r.titulo, r.estado, r.creada, r.revisada, r.nota, w.slug FROM puente_wiki_rev r LEFT JOIN puente_wiki w ON w.id = r.wiki_id WHERE r.autor_id = ? ORDER BY r.id DESC LIMIT 30').all(yo.id);
    return json(res, 200, { propuestas: rows });
  }

  // ── Administradores ──
  if (p === '/puente/api/wiki/pendientes' || p === '/puente/api/wiki/revisar' || p === '/puente/api/wiki/volver' || p === '/puente/api/wiki/borrar') {
    if (!yo || !yo.admin) return json(res, 403, { error: 'Solo los administradores.' });
  }
  if (p === '/puente/api/wiki/pendientes' && req.method === 'GET') {
    const rows = db.prepare("SELECT r.*, w.slug, w.titulo AS w_titulo, w.categoria AS w_categoria, w.contenido AS w_contenido, w.imagen AS w_imagen, w.rev_id AS w_rev FROM puente_wiki_rev r LEFT JOIN puente_wiki w ON w.id = r.wiki_id WHERE r.estado = 'pendiente' ORDER BY r.id").all();
    return json(res, 200, { pendientes: rows.map(r => ({ id: r.id, autor: nombreDe(r.autor_id), creada: r.creada, nueva: !r.wiki_id, slug: r.slug,
      titulo: r.titulo, categoria: r.categoria, contenido: r.contenido, html: markdown(r.contenido).html, imagen: absoluta(r.imagen),
      desactualizada: !!(r.wiki_id && r.base_rev_id !== r.w_rev),
      antes: r.wiki_id ? { titulo: r.w_titulo, categoria: r.w_categoria, contenido: r.w_contenido, imagen: absoluta(r.w_imagen) } : null })) });
  }
  if (p === '/puente/api/wiki/revisar' && req.method === 'POST') {
    const body = await readJson(req) || {};
    const r = db.prepare("SELECT * FROM puente_wiki_rev WHERE id = ? AND estado = 'pendiente'").get(Number(body.id) || 0);
    if (!r) return json(res, 404, { error: 'Esa propuesta ya se revisó.' });
    if (body.accion === 'aprobar') {
      if (!r.wiki_id && db.prepare("SELECT 1 FROM puente_wiki WHERE estado = 'publicada' AND slug = ?").get(slugify(r.titulo))) return json(res, 409, { error: 'Ya hay una entrada con ese título.' });
      const slug = aplicar(r, yo.id);
      log(`wiki: ${yo.usuario} aprobo "${r.titulo}" (#${r.id})`);
      return json(res, 200, { ok: true, slug, avisado: Number(r.autor_id) !== Number(yo.id) && avisarAprobacion(r, slug) });
    }
    if (body.accion === 'rechazar') {
      const nota = limpio(body.nota, 500).replace(/\s+/g, ' ') || null;
      db.prepare("UPDATE puente_wiki_rev SET estado = 'rechazada', revisor_id = ?, revisada = ?, nota = ? WHERE id = ?").run(yo.id, Date.now(), nota, r.id);
      log(`wiki: ${yo.usuario} rechazo "${r.titulo}" (#${r.id})`);
      return json(res, 200, { ok: true, avisado: avisarRechazo(r, nota) });
    }
    return json(res, 400, { error: 'accion' });
  }
  if (p === '/puente/api/wiki/volver' && req.method === 'POST') {
    const body = await readJson(req) || {};
    const r = db.prepare("SELECT * FROM puente_wiki_rev WHERE id = ? AND estado = 'aprobada' AND wiki_id IS NOT NULL").get(Number(body.id) || 0);
    if (!r) return json(res, 404, { error: 'No encontrada.' });
    // Una version nueva igual a esa (asi queda en el historial quien volvio)
    const id = db.prepare('INSERT INTO puente_wiki_rev (wiki_id, base_rev_id, titulo, categoria, contenido, imagen, autor_id, creada, nota) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(r.wiki_id, r.id, r.titulo, r.categoria, r.contenido, r.imagen, yo.id, Date.now(), `vuelve a la versión del ${new Date(r.revisada || r.creada).toISOString().slice(0, 10)}`).lastInsertRowid;
    const slug = aplicar(db.prepare('SELECT * FROM puente_wiki_rev WHERE id = ?').get(id), yo.id);
    log(`wiki: ${yo.usuario} volvio "${r.titulo}" a la version #${r.id}`);
    return json(res, 200, { ok: true, slug });
  }
  if (p === '/puente/api/wiki/borrar' && req.method === 'POST') {
    const body = await readJson(req) || {};
    const w = db.prepare('SELECT id, titulo, estado FROM puente_wiki WHERE slug = ?').get(String(body.slug || ''));
    if (!w) return json(res, 404, { error: 'No encontrada.' });
    const estado = body.volver ? 'publicada' : 'borrada';
    db.prepare('UPDATE puente_wiki SET estado = ? WHERE id = ?').run(estado, w.id);
    log(`wiki: ${yo.usuario} ${body.volver ? 'devolvio' : 'saco'} "${w.titulo}"`);
    return json(res, 200, { ok: true, estado });
  }

  return json(res, 404, { error: 'No encontrado' });
}

// Para cargar las entradas de antes (la wiki de Webflow): sin autor, con su fecha
function importar(e) {
  if (db.prepare('SELECT 1 FROM puente_wiki WHERE slug = ?').get(e.slug)) return false;
  const t = e.fecha || Date.now();
  db.transaction(() => {
    const rev = db.prepare("INSERT INTO puente_wiki_rev (titulo, categoria, contenido, imagen, autor_id, creada, estado, revisada, nota) VALUES (?, ?, ?, ?, NULL, ?, 'aprobada', ?, ?)")
      .run(e.titulo, e.categoria || null, e.contenido, e.imagen || null, t, t, e.nota || 'de la wiki de antes').lastInsertRowid;
    const id = db.prepare('INSERT INTO puente_wiki (slug, titulo, categoria, contenido, imagen, autor_id, creada, actualizada, rev_id) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)')
      .run(e.slug, e.titulo, e.categoria || null, e.contenido, e.imagen || null, t, t, rev).lastInsertRowid;
    db.prepare('UPDATE puente_wiki_rev SET wiki_id = ? WHERE id = ?').run(id, rev);
  })();
  return true;
}

module.exports = { setup, handle, importar, fuentes, ultimas, paginaArmada, paraMapa, yoDe, _test: { markdown, slugify, avisarRechazo, avisarAprobacion } };
