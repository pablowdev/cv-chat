'use strict';

// CV Chat: lo que leen los buscadores en la web del foro (src/foroBuscadores.js y las paginas de src/foroWeb.js): los datos
// de un tema, de una categoria y de una persona, la direccion unica de cada pagina, el mapa del sitio (tambien en la
// direccion del foro viejo, la que tiene anotada Google), las novedades y el aviso de lo que cambio.
//
//   node --test test/foroBuscadores.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-foro-buscadores-'));
process.env.HAVEN_DATA_DIR = DATA;
process.env.CVFORO_CUALQUIER_DOMINIO = '1';
process.env.PUBLIC_URL = 'https://chat.ejemplo.club';
process.env.CV_PUENTE = path.join(DATA, 'puente');

const express = require('express');
const db = require('../src/database').initDatabase();
const buscadores = require('../src/foroBuscadores');
const foroWeb = require('../src/foroWeb');

const FORO = 'https://foro.ejemplo.club';
let srv, ana, beto, canal;
const pedir = (dir) => fetch(`http://127.0.0.1:${srv.address().port}/cvforo${dir}`, { redirect: 'manual' });
const pagina = async (dir) => {
  const html = await (await pedir(dir)).text();
  const ld = JSON.parse((/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html) || [])[1] || 'null');
  return { html, ld, canonica: (/rel="canonical" href="([^"]+)"/.exec(html) || [])[1], robots: (/name="robots" content="([^"]+)"/.exec(html) || [])[1] };
};
const mensaje = (o) => db.prepare(`INSERT INTO messages (channel_id, user_id, title, content, thread_id, created_at, edited_at)
  VALUES (?, ?, ?, ?, ?, ?, ?)`).run(canal, o.de, o.titulo || null, o.texto, o.tema || null, o.en || '2026-12-01 10:00:00', o.editado || null).lastInsertRowid;

test.before(async () => {
  const cuenta = (u, n) => db.prepare("INSERT INTO users (username, display_name, password_hash) VALUES (?, ?, 'x')").run(u, n).lastInsertRowid;
  ana = cuenta('ana', 'Ana'); beto = cuenta('beto', 'Beto');
  canal = db.prepare("INSERT INTO channels (name, code, created_by, is_forum, topic) VALUES ('tech', 'abcd1234', ?, 1, 'Compus y más')").run(ana).lastInsertRowid;
  const app = express();
  app.use('/cvforo', foroWeb.router());
  await new Promise((listo) => { srv = app.listen(0, '127.0.0.1', listo); });
});
test.after(() => {
  srv.close();
  db.close();
  try { fs.rmSync(DATA, { recursive: true, force: true }); } catch { /* queda en la carpeta temporal */ }
});

test('un tema lleva todo lo que pide Google: los textos enteros, en orden, y quien escribio cada cosa', async () => {
  const largo = 'Una palabra y otra. '.repeat(80).trim();
  const id = mensaje({ de: ana, titulo: 'Mi compu nueva', texto: `**${largo}**\n\n/uploads/foto.png\n\n||el final es malo||`, editado: '2026-12-03 10:00:00' });
  const r1 = mensaje({ de: beto, tema: id, texto: 'Muy linda\n/uploads/otra.jpg', en: '2026-12-01 11:00:00' });
  const r2 = mensaje({ de: ana, tema: id, texto: '¡Gracias!', en: '2026-12-01 12:00:00' });
  db.prepare("INSERT INTO reactions (message_id, user_id, emoji) VALUES (?, ?, '👍')").run(r1, ana);
  db.prepare('INSERT INTO forum_votes (message_id, user_id, value) VALUES (?, ?, 1)').run(id, beto);

  const { html, ld, canonica, robots } = await pagina(`/tema/${id}-mi-compu-nueva`);
  const url = `${FORO}/tema/${id}-mi-compu-nueva`;
  const [tema, camino] = ld;
  assert.equal(tema['@type'], 'DiscussionForumPosting');
  assert.deepEqual([tema.headline, tema.url, tema.inLanguage, tema.commentCount], ['Mi compu nueva', url, 'es', 2]);
  assert.ok(tema.text.startsWith(largo), 'el texto va entero y sin formato');
  assert.ok(!tema.text.includes('malo'), 'lo tapado sigue tapado');
  assert.equal(tema.image, `${FORO}/uploads/foto.png`);
  assert.deepEqual(tema.author, { '@type': 'Person', name: 'Ana', url: `${FORO}/u/ana` });
  assert.deepEqual([tema.datePublished, tema.dateModified], ['2026-12-01T10:00:00.000Z', '2026-12-03T10:00:00.000Z']);
  assert.deepEqual(tema.isPartOf, { '@type': 'WebPage', name: 'tech', url: `${FORO}/tech` });
  const cuantos = Object.fromEntries(tema.interactionStatistic.map((x) => [x.interactionType.split('/').pop(), x.userInteractionCount]));
  assert.deepEqual([cuantos.LikeAction, cuantos.CommentAction], [1, 2]);
  assert.deepEqual(tema.comment.map((c) => [c.author.name, c.text, c.url, c.dateModified]),
    [['Beto', 'Muy linda', `${url}#r${r1}`, undefined], ['Ana', '¡Gracias!', `${url}#r${r2}`, undefined]]);
  assert.equal(tema.comment[0].interactionStatistic.userInteractionCount, 1);
  assert.deepEqual(camino.itemListElement.map((x) => [x.name, x.item]), [['Foro de Círculo Vicioso', `${FORO}/`], ['tech', `${FORO}/tech`], ['Mi compu nueva', undefined]]);
  assert.deepEqual([canonica, robots], [url, 'max-image-preview:large']);
  assert.match(html, /<img [^>]*foto\.png[^>]* alt="Mi compu nueva"/);
  assert.match(html, /<img [^>]*otra\.jpg[^>]* alt="Foto de Beto en «Mi compu nueva»"/);

  // El enlace a una respuesta es la misma pagina: para los buscadores, la del tema; al compartirlo, la de la respuesta
  const resp = await pagina(`/tema/${id}-mi-compu-nueva?r=${r1}`);
  assert.equal(resp.canonica, url);
  assert.ok(resp.html.includes(`<meta property="og:url" content="${url}?r=${r1}">`));
});

test('sin titulo propio no se inventa uno, y en la segunda pagina de un tema no va su texto', async () => {
  const id = mensaje({ de: ana, texto: 'Solo una linea' });
  assert.equal((await pagina(`/tema/${id}-solo-una-linea`)).ld[0].headline, undefined);
  for (let i = 0; i < 41; i++) mensaje({ de: beto, tema: id, texto: `Respuesta ${i}`, en: `2026-12-02 10:00:${String(i).padStart(2, '0')}` });
  const { ld, canonica } = await pagina(`/tema/${id}-solo-una-linea?pagina=2`);
  const url = `${FORO}/tema/${id}-solo-una-linea`;
  assert.deepEqual([ld[0].url, ld[0].text, ld[0].commentCount, canonica], [url, undefined, 41, `${url}?pagina=2`]);
  assert.deepEqual(ld[0].comment.map((c) => [c.text, c.url.startsWith(`${url}?pagina=2#r`)]), [['Respuesta 40', true]]);
});

test('las categorias, las personas y los otros ordenes', async () => {
  const cat = await pagina('/tech');
  assert.deepEqual(cat.ld.itemListElement.map((x) => x.name), ['Foro de Círculo Vicioso', 'tech']);
  assert.equal(cat.robots, 'max-image-preview:large');
  assert.equal((await pagina('/tech?orden=nuevos')).robots, 'noindex');
  const a = await pagina('/u/ana');
  assert.deepEqual([a.ld['@type'], a.ld.mainEntity.name, a.ld.mainEntity.url, a.robots], ['ProfilePage', 'Ana', `${FORO}/u/ana`, 'max-image-preview:large']);
  assert.equal((await pagina('/u/beto')).robots, 'noindex', 'no publico ningun tema');
});

test('el mapa del sitio, tambien en la direccion del foro viejo, y las novedades', async () => {
  const id = mensaje({ de: ana, titulo: 'Perros & <gatos>', texto: 'Hola', en: '2026-12-20 10:00:00' });
  const [nuevo, viejo] = await Promise.all(['/sitemap.xml', '/core/xmlsitemap.php'].map(async (d) => { const r = await pedir(d); return [r.status, r.headers.get('content-type'), await r.text()]; }));
  assert.deepEqual([nuevo[0], viejo[0]], [200, 200]);
  assert.equal(viejo[2], nuevo[2]);
  assert.match(nuevo[1], /xml/);
  assert.ok(nuevo[2].includes(`<url><loc>${FORO}/</loc><lastmod>2026-12-20T10:00:00.000Z</lastmod></url>`));
  assert.ok(nuevo[2].includes(`<loc>${FORO}/tema/${id}-perros-y-gatos</loc>`));
  assert.equal((await pedir('/core/otra-cosa')).status, 301, 'lo demas del foro viejo sigue llevando al nuevo');

  const rss = await (await pedir('/rss.xml')).text();
  assert.ok(rss.includes('<title>Perros &amp; &lt;gatos&gt;</title>'));
  assert.ok(rss.indexOf('Perros') < rss.indexOf('Mi compu nueva'), 'lo mas nuevo primero');
});

test('el aviso de lo nuevo: la primera vez todo, despues solo lo que cambio; si falla, lo manda la proxima', async () => {
  const s = foroWeb.sitios();
  const mandado = [];
  let estado = 200;
  const servicio = async (url, o) => { mandado.push(JSON.parse(o.body)); return { status: estado }; };
  const avisar = () => buscadores.avisar(db, s, (desde) => foroWeb.cambiosDesde(db, s, desde), servicio);
  const temas = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE thread_id IS NULL').get().n;

  assert.equal(await avisar(), temas + 2, 'todos los temas, el inicio y la categoria');
  const { host, key, keyLocation, urlList } = mandado[0];
  assert.deepEqual([host, keyLocation], ['foro.ejemplo.club', `${FORO}/${key}.txt`]);
  assert.ok(urlList.every((u) => u.startsWith(FORO + '/')));
  assert.equal(await (await pedir(`/${key}.txt`)).text(), key, 'el archivo que prueba que el sitio es nuestro');
  assert.equal((await pedir(`/${'0'.repeat(32)}.txt`)).status, 404);

  assert.equal(await avisar(), 0);
  assert.equal(mandado.length, 1, 'sin cambios no se manda nada');

  const id = mensaje({ de: beto, titulo: 'Recién hecho', texto: 'Hola', en: '2026-12-25 10:00:00' });
  estado = 503;
  await assert.rejects(avisar(), /503/);
  estado = 202;
  assert.equal(await avisar(), 3);
  assert.deepEqual(mandado.at(-1).urlList, [`${FORO}/`, `${FORO}/tech`, `${FORO}/tema/${id}-recien-hecho`]);

  db.prepare("UPDATE messages SET nsfw = 1, edited_at = '2026-12-26 10:00:00' WHERE id = ?").run(id);
  assert.equal(await avisar(), 0, 'un tema +18 no se avisa');
});
