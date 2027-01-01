'use strict';

// CV Chat: lo que leen los buscadores en la web del foro (el dueño, 1/1/2027: "quiero que el foro funcione muy bien para
// ser encontrado por búsquedas de Google"). Las paginas las arma foroWeb.js; aca esta lo que no se ve en la pantalla:
//   - los datos de cada pagina (JSON-LD) como los pide Google para un foro: el texto entero del tema y de las respuestas
//     que se ven, quien escribio cada cosa, los me gusta, las lecturas, las fotos y los videos; el camino (Foro > categoria >
//     tema) y los de la pagina de cada persona
//   - las novedades (/rss.xml), que los buscadores y los lectores de noticias miran seguido
//   - el aviso de lo nuevo a los buscadores que lo aceptan (IndexNow: Bing, y con el DuckDuckGo y otros). Google no lo usa:
//     mira el mapa del sitio (/sitemap.xml)

const crypto = require('crypto');
const buscador = require('./foroBuscar');
const foroVideo = require('./foroVideo');

const ESQUEMA = 'https://schema.org';
const escXml = (s) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

// ── Los datos de las paginas ─────────────────────────────────

// El texto entero de un mensaje, sin formato. Lo que va tapado (||asi||) sigue tapado: no tiene que salir en un buscador
const textoEntero = (content) => buscador.planoDe(String(content || '').replace(/\|\|[^|\n]+\|\|/g, '…')) || undefined;
const corto = (t, n) => (t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, '') + '…');
const contador = (accion, n) => ({ '@type': 'InteractionCounter', interactionType: `${ESQUEMA}/${accion}`, userInteractionCount: Number(n) || 0 });
const lista = (l) => (l.length > 1 ? l : l[0]); // (uno solo va sin corchetes; ninguno, no va)

// m: { autor, perfil (su pagina, o null), creado, editado (o null), texto, fotos, videos ([{ dir, nombre }]) }
function partes(s, m, nombreVideo) {
  const texto = textoEntero(m.texto);
  const videos = (m.videos || []).filter((v) => foroVideo.tapaLista(v.dir)).map((v) => ({
    '@type': 'VideoObject', name: nombreVideo, description: texto ? corto(texto, 300) : nombreVideo, thumbnailUrl: s.foro + foroVideo.datos(v.dir).tapa, uploadDate: m.creado, contentUrl: s.foro + v.dir,
  }));
  return {
    author: { '@type': 'Person', name: m.autor, url: m.perfil || undefined },
    datePublished: m.creado, dateModified: m.editado || undefined,
    text: texto, image: lista((m.fotos || []).map((x) => s.foro + x)), video: lista(videos),
  };
}

// Un tema con las respuestas de esa pagina. tema: lo de partes() y { titulo, tituloPropio, url (la primera pagina),
// megusta, lecturas, total (de respuestas) }; respuestas: lo de partes() y { url, megusta }; foro: { nombre, url }
function datosTema(s, { tema, foro, respuestas, primera = true, idioma = 'es', original = null }) {
  const p = partes(s, tema, tema.titulo);
  // (en las paginas siguientes no va el texto del tema: ahi no se ve; Google lo toma de la primera)
  if (!primera) { delete p.text; delete p.image; delete p.video; }
  return {
    '@context': ESQUEMA, '@type': 'DiscussionForumPosting',
    headline: tema.tituloPropio ? tema.titulo : undefined, url: tema.url, mainEntityOfPage: tema.url, inLanguage: idioma,
    ...p,
    translationOfWork: original ? { '@type': 'DiscussionForumPosting', url: original, inLanguage: 'es' } : undefined,
    isPartOf: { '@type': 'WebPage', name: foro.nombre, url: foro.url },
    commentCount: tema.total,
    interactionStatistic: [contador('LikeAction', tema.megusta), contador('CommentAction', tema.total),
      ...(tema.lecturas ? [contador('ViewAction', tema.lecturas)] : [])],
    comment: respuestas.length ? respuestas.map((r) => ({
      '@type': 'Comment', url: r.url, ...partes(s, r, tema.titulo),
      interactionStatistic: r.megusta ? contador('LikeAction', r.megusta) : undefined,
    })).filter((c) => c.text || c.image || c.video) : undefined,
  };
}

// El camino hasta la pagina (Foro > categoria > tema): pasos = [[nombre, direccion], ...]
const migas = (pasos) => ({
  '@context': ESQUEMA, '@type': 'BreadcrumbList',
  itemListElement: pasos.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item: item || undefined })),
});

// La pagina de una persona: { nombre, usuario, url, foto, temas, seguidores }
const datosPerfil = (p, idioma = 'es') => ({
  '@context': ESQUEMA, '@type': 'ProfilePage', url: p.url, inLanguage: idioma,
  mainEntity: {
    '@type': 'Person', name: p.nombre, alternateName: '@' + p.usuario, identifier: p.usuario, url: p.url, image: p.foto || undefined,
    interactionStatistic: contador('FollowAction', p.seguidores),
    agentInteractionStatistic: contador('WriteAction', p.temas),
  },
});

// ── Las novedades (/rss.xml) ─────────────────────────────────

// temas: [{ titulo, url, autor, foro, creado (fecha), resumen }], del mas nuevo al mas viejo
function rss({ titulo, descripcion, url, propia, idioma, temas }) {
  const rfc = (d) => new Date(d).toUTCString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel>
<title>${escXml(titulo)}</title>
<link>${escXml(url)}</link>
<description>${escXml(descripcion)}</description>
<language>${escXml(idioma)}</language>
<atom:link href="${escXml(propia)}" rel="self" type="application/rss+xml"/>
${temas.length ? `<lastBuildDate>${rfc(temas[0].creado)}</lastBuildDate>\n` : ''}${temas.map((t) => `<item>
<title>${escXml(t.titulo)}</title>
<link>${escXml(t.url)}</link>
<guid isPermaLink="true">${escXml(t.url)}</guid>
<pubDate>${rfc(t.creado)}</pubDate>
<dc:creator>${escXml(t.autor)}</dc:creator>
<category>${escXml(t.foro)}</category>
<description>${escXml(t.resumen)}</description>
</item>`).join('\n')}
</channel>
</rss>
`;
}

// ── El aviso de lo nuevo (IndexNow) ──────────────────────────
// Cada diez minutos mira si cambio algo en los foros abiertos y manda esas direcciones (solo las direcciones, que ya son
// publicas). La primera vez, todas. Para mostrar que el sitio es de uno, el servicio pide /<clave>.txt: la clave se hace
// sola y queda en la base. Si falla, lo mismo va en la vuelta siguiente. CV_BUSCADORES=0 lo apaga
const SERVICIO = 'https://api.indexnow.org/indexnow';
const CADA = 10 * 60e3;

const tabla = (db) => db.exec('CREATE TABLE IF NOT EXISTS foro_buscadores (que TEXT PRIMARY KEY, valor TEXT NOT NULL)');
const dato = (db, que) => { const r = db.prepare('SELECT valor FROM foro_buscadores WHERE que = ?').get(que); return r ? r.valor : null; };
const anotar = (db, que, valor) => db.prepare('INSERT INTO foro_buscadores (que, valor) VALUES (?, ?) ON CONFLICT(que) DO UPDATE SET valor = excluded.valor').run(que, valor);

function clave(db) {
  tabla(db);
  let c = dato(db, 'clave');
  if (!c) { c = crypto.randomBytes(16).toString('hex'); anotar(db, 'clave', c); }
  return c;
}

// cambios(desde) -> { urls, hasta }: lo que cambio despues de esa marca (todo, si es null) y la marca nueva.
// Da cuantas direcciones aviso
async function avisar(db, s, cambios, pedir = fetch) {
  const key = clave(db);
  const { urls, hasta } = cambios(dato(db, 'avisado'));
  if (!urls.length) return 0;
  const r = await pedir(SERVICIO, {
    method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ host: new URL(s.foro).hostname, key, keyLocation: `${s.foro}/${key}.txt`, urlList: urls.slice(0, 10000) }),
  });
  if (r.status !== 200 && r.status !== 202) throw new Error('IndexNow contesto ' + r.status);
  anotar(db, 'avisado', hasta);
  return urls.length;
}

let reloj = null;
function arrancar(db, sitio, cambios) {
  if (reloj || process.env.CV_BUSCADORES === '0') return;
  let fallo = false;
  const vuelta = async () => {
    try {
      const n = await avisar(db(), sitio(), cambios);
      if (n) console.log(`[foro web] buscadores: ${n} direcciones avisadas`);
      fallo = false;
    } catch (err) {
      if (!fallo) console.warn('[foro web] buscadores:', err.message); // (una vez, no en cada vuelta)
      fallo = true;
    }
  };
  setTimeout(vuelta, 3 * 60e3).unref();
  reloj = setInterval(vuelta, CADA);
  reloj.unref();
}

module.exports = { datosTema, migas, datosPerfil, rss, clave, avisar, arrancar, textoEntero, escXml };
