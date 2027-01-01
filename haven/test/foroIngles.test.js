'use strict';

// CV Chat: el foro en ingles (src/foroTraduccion.js y las paginas /en/... de src/foroWeb.js): que se guarda, que se ve, a quien
// se le muestra cada idioma y que leen los buscadores.
//
//   node --test test/foroIngles.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-foro-ingles-'));
process.env.HAVEN_DATA_DIR = DATA;
process.env.CVFORO_CUALQUIER_DOMINIO = '1';
process.env.PUBLIC_URL = 'https://chat.ejemplo.club';
process.env.CV_PUENTE = path.join(DATA, 'puente');
// (el pais, del puente: 8.8.8.8 es de Estados Unidos y 181.1.1.1 de Argentina)
fs.mkdirSync(process.env.CV_PUENTE);
fs.writeFileSync(path.join(process.env.CV_PUENTE, 'geo.js'), "module.exports = { paisDe: (ip) => ({ '8.8.8.8': 'US', '181.1.1.1': 'AR', '5.5.5.5': 'DE' })[ip] || null };");

const express = require('express');
const db = require('../src/database').initDatabase();
const t = require('../src/foroTraduccion');
const foroWeb = require('../src/foroWeb');

const FORO = 'https://foro.ejemplo.club';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const GOOGLE = 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
let srv, ana, canal, foros;
const pedir = (dir, { ua = CHROME, lengua, galleta, ip } = {}) => fetch(`http://127.0.0.1:${srv.address().port}/cvforo${dir}`, {
  redirect: 'manual', headers: { 'User-Agent': ua, 'Accept-Language': lengua || '', ...(galleta ? { Cookie: galleta } : {}), ...(ip ? { 'X-Forwarded-For': ip } : {}) },
});
const pagina = async (dir, op) => {
  const r = await pedir(dir, op), html = await r.text();
  const meta = (re) => (re.exec(html) || [])[1];
  return { r, html, lang: meta(/<html lang="(\w+)"/), canonica: meta(/rel="canonical" href="([^"]+)"/), robots: meta(/name="robots" content="([^"]+)"/),
    otros: [...html.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]), ld: JSON.parse(meta(/<script type="application\/ld\+json">(.*?)<\/script>/s) || 'null') };
};
const mensaje = (o) => db.prepare('INSERT INTO messages (channel_id, user_id, title, content, thread_id, created_at, poll_data) VALUES (?, ?, ?, ?, ?, ?, ?)')
  .run(o.canal || canal, ana, o.titulo || null, o.texto, o.tema || null, o.en || '2026-12-01 10:00:00', o.encuesta ? JSON.stringify(o.encuesta) : null).lastInsertRowid;
const fila = (id) => db.prepare('SELECT id, title, content, edited_at, poll_data FROM messages WHERE id = ?').get(id);
// Como la deja el traductor
const traducir = (id, titulo, texto, encuesta) => {
  const m = fila(id), e = t.encuestaDe(m.poll_data);
  t.guardar(db, { id, huella: t.huellaDe(m), editado: m.edited_at, palabras: t.cuantasPalabras(`${m.title || ''} ${m.content}`), titulo, texto, encuesta: encuesta ? { h: e.h, ...encuesta } : null, motor: 'prueba' });
};
const LARGO = 'Ayer me compré una compu nueva y todavía no sé bien qué hacer con ella. '.repeat(5).trim();
const LARGO_EN = 'Yesterday I bought a new computer and I still don\'t know what to do with it. '.repeat(5).trim();
// (las paginas se guardan un minuto: en la prueba, un parametro que cambia la clave no hay; se vacian entre una y otra)
const alDia = () => foroWeb._olvidar();
let compu, resp, corto;

test.before(async () => {
  ana = db.prepare("INSERT INTO users (username, display_name, password_hash) VALUES ('ana', 'Ana', 'x')").run().lastInsertRowid;
  canal = db.prepare("INSERT INTO channels (name, code, created_by, is_forum, topic) VALUES ('do jueguito', 'abcd1234', ?, 1, 'videojuegos')").run(ana).lastInsertRowid;
  foros = [{ id: canal, nombre: 'do jueguito', descripcion: 'videojuegos' }];
  compu = mensaje({ titulo: 'Mi compu nueva', texto: LARGO });
  resp = mensaje({ tema: compu, texto: '¡Muy linda la compu!', en: '2026-12-01 11:00:00' });
  corto = mensaje({ titulo: 'Buenas', texto: 'Hola a todos', en: '2026-11-01 10:00:00' });
  const app = express();
  app.use('/cvforo', foroWeb.router());
  await new Promise((listo) => { srv = app.listen(0, '127.0.0.1', listo); });
});
test.after(() => { srv.close(); db.close(); try { fs.rmSync(DATA, { recursive: true, force: true }); } catch { /* queda en la carpeta temporal */ } });

test('en que idioma esta escrito: ni las fotos, ni los enlaces, ni los emojis cuentan', () => {
  assert.equal(t.idiomaDe('Hola, ¿cómo andan?'), 'es');
  assert.equal(t.idiomaDe('The best games of the year, and what we think of them'), 'en');
  assert.equal(t.idiomaDe('/uploads/foto.png\nhttps://the.com/of-the-and :rai: @the'), 'nada');
  assert.equal(t.idiomaDe('jajajaja'), 'es');
  assert.equal(t.cuantasPalabras('Hola **gente** https://a.com/b :rai:'), 2);
});

test('a quien le toca cada idioma', () => {
  const de = (acepta, pais, mas = {}) => t.idiomaPara({ elegido: null, acepta, conCuenta: () => false, pais: () => pais, ...mas });
  assert.equal(de('en-US,en;q=0.9', 'US'), 'en');
  assert.equal(de('de-DE,de;q=0.9,en;q=0.8', 'DE'), 'en');
  assert.equal(de('pt-BR,pt;q=0.9', 'BR'), 'en');
  assert.equal(de('es-AR,es;q=0.9', 'US'), 'es', 'un argentino de viaje');
  assert.equal(de('en-US,en;q=0.9', 'AR'), 'es', 'vive donde se habla castellano');
  assert.equal(de('en-US,en;q=0.9,es;q=0.5', null), 'es', 'no se sabe el país, pero lee castellano');
  assert.equal(de('en-US', null), 'en');
  assert.equal(de('en-US', 'US', { conCuenta: () => true }), 'es', 'con cuenta, como siempre');
  assert.equal(de('en-US', 'US', { elegido: 'es' }), 'es', 'manda lo que eligió');
  assert.equal(de('es-AR', 'AR', { elegido: 'en', conCuenta: () => true }), 'en');
  assert.equal(de('', 'US'), null, 'un buscador no dice su idioma');
  assert.equal(de('*', 'US'), null);
});

test('la lista de lo que falta: lo mas leido primero, cada tema con sus respuestas, y lo hecho no vuelve', () => {
  db.exec('CREATE TABLE IF NOT EXISTS foro_lecturas (message_id INTEGER PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0, ultima INTEGER)');
  db.prepare('INSERT INTO foro_lecturas (message_id, n) VALUES (?, 50), (?, 3)').run(corto, compu);
  assert.deepEqual(t.pendientes(db, foros), [{ tipo: 'c', id: canal, tema: 0 }, { tipo: 'm', id: corto, tema: corto }, { tipo: 'm', id: compu, tema: compu }, { tipo: 'm', id: resp, tema: compu }]);
  const x = t.preparar(db, foros, { tipo: 'm', id: resp, tema: compu });
  assert.equal(x.del.title, 'Mi compu nueva');
  assert.equal(x.foro, 'do jueguito');
  // Uno que ya esta en ingles queda anotado y no se traduce
  const ya = mensaje({ tema: compu, texto: 'This is the best computer of the year, and it was not that expensive' });
  assert.equal(t.preparar(db, foros, { tipo: 'm', id: ya, tema: compu }), null);
  assert.ok(!t.pendientes(db, foros).some((p) => p.id === ya));
  db.prepare('DELETE FROM messages WHERE id = ?').run(ya);
  assert.equal(t.limpiar(db, foros), 1, 'la de un mensaje borrado se va');
});

test('sin traducir todavia: nadie cae en ingles, y los buscadores no ven esas paginas', async () => {
  alDia();
  const en = { lengua: 'en-US,en;q=0.9', ip: '8.8.8.8' };
  for (const dir of ['/', '/do-jueguito', `/tema/${compu}-mi-compu-nueva`, '/u/ana']) assert.equal((await pedir(dir, en)).status, 200, dir);
  // (pero quien eligio el ingles en la barra lo ve: los menus en ingles, y lo que falta, avisado)
  const r = await pedir(`/tema/${compu}-mi-compu-nueva`, { galleta: 'cv_lang=en' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), `/en/topic/${compu}-mi-compu-nueva`);
  const p = await pagina(`/en/topic/${compu}-mi-compu-nueva`);
  assert.equal(p.lang, 'en');
  assert.match(p.robots, /noindex/);
  assert.match(p.html, /Not translated yet/);
  assert.deepEqual(p.otros, []);
  const es = await pagina(`/tema/${compu}-mi-compu-nueva`);
  assert.deepEqual(es.otros, []);
  assert.ok(!(await (await pedir('/sitemap.xml')).text()).includes('/en/'));
});

test('traducido: la pagina en ingles, entera, con su direccion, y cada una nombra a la otra', async () => {
  traducir(compu, 'My new computer', LARGO_EN);
  traducir(resp, null, 'What a nice computer!');
  traducir(corto, 'Hi there', 'Hello everyone');
  t.guardar(db, { tipo: 'c', id: canal, huella: t.huellaCanal(foros[0]), titulo: 'gaming', texto: 'video games', motor: 'a mano' });
  alDia();
  const url = `${FORO}/en/topic/${compu}-my-new-computer`, original = `${FORO}/tema/${compu}-mi-compu-nueva`;
  const p = await pagina(`/en/topic/${compu}-my-new-computer`);
  assert.equal(p.r.status, 200);
  assert.equal(p.r.headers.get('content-language'), 'en');
  assert.match(p.r.headers.get('vary'), /Accept-Language/);
  assert.equal(p.lang, 'en');
  assert.equal(p.canonica, url);
  assert.ok(!/noindex/.test(p.robots || ''));
  assert.deepEqual(p.otros, [['es', original], ['en', url], ['x-default', url]]);
  assert.match(p.html, /Yesterday I bought a new computer/);
  assert.match(p.html, /What a nice computer!/);
  assert.match(p.html, /Auto-translated from Spanish/);
  assert.ok(p.html.includes(`/tema/${compu}-mi-compu-nueva?original=1`), 'y el original, a un toque');
  assert.ok(!/Ayer me compré|Muy linda|Not translated yet/.test(p.html));
  assert.match(p.html, />\s*gaming\s*</);
  const post = p.ld.find((x) => x['@type'] === 'DiscussionForumPosting');
  assert.equal(post.inLanguage, 'en');
  assert.equal(post.headline, 'My new computer');
  assert.equal(post.url, url);
  assert.match(post.comment[0].text, /nice computer/);
  const es = await pagina(`/tema/${compu}-mi-compu-nueva`);
  assert.equal(es.lang, 'es');
  assert.equal(es.canonica, original);
  assert.deepEqual(es.otros, [['es', original], ['en', url], ['x-default', url]]);
  assert.match(es.html, /Ayer me compré/);
});

test('cada persona en su idioma; Google y los que arman vistas previas, la pagina que pidieron', async () => {
  const dirEs = `/tema/${compu}-mi-compu-nueva`, dirEn = `/en/topic/${compu}-my-new-computer`;
  const a = async (dir, op) => { const r = await pedir(dir, op); return r.status === 302 ? r.headers.get('location') : r.status; };
  const gringo = { lengua: 'en-US,en;q=0.9', ip: '8.8.8.8' }, aleman = { lengua: 'de-DE,de;q=0.9', ip: '5.5.5.5' };
  assert.equal(await a(dirEs, gringo), dirEn);
  assert.equal(await a(dirEs + '?pagina=1&r=' + resp, aleman), `${dirEn}?pagina=1&r=${resp}`);
  assert.equal(await a('/', gringo), '/en/');
  assert.equal(await a('/do-jueguito', gringo), '/en/do-jueguito');
  assert.equal(await a('/u/ana', gringo), '/en/u/ana');
  assert.equal(await a('/buscar?q=compu', gringo), '/en/search?q=compu');
  assert.equal(await a(dirEn, { lengua: 'es-AR,es;q=0.9', ip: '181.1.1.1' }), dirEs);
  assert.equal(await a(dirEn, { lengua: 'en-US,en;q=0.9', ip: '181.1.1.1' }), dirEs);
  assert.equal(await a(dirEn, { ...gringo, galleta: 'cv_lang=es' }), dirEs);
  // El original, recien publicado, los buscadores: lo que pidieron
  assert.equal(await a(dirEs + '?original=1', gringo), 200);
  assert.equal(await a(dirEs + '?nuevo=1', gringo), 200);
  for (const dir of [dirEs, dirEn]) {
    assert.equal(await a(dir, { ua: GOOGLE, ip: '8.8.8.8' }), 200);
    assert.equal(await a(dir, { ua: 'Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)', lengua: 'en-US', ip: '8.8.8.8' }), 200);
    assert.equal(await a(dir, { ua: 'WhatsApp/2.23', ip: '8.8.8.8' }), 200);
    assert.equal(await a(dir, { ip: '8.8.8.8' }), 200, 'sin decir su idioma');
  }
  assert.equal((await pedir(dirEs, gringo)).headers.get('cache-control'), 'private, no-store');
  // Y las direcciones mezcladas
  assert.equal((await pedir('/en')).headers.get('location'), '/en/');
  assert.equal((await pedir(`/en/tema/${compu}`)).headers.get('location'), `/en/topic/${compu}`);
  assert.equal((await pedir(`/en/topic/${compu}-mi-compu-nueva`)).headers.get('location'), dirEn);
});

test('lo ultimo del foro para la portada del club: cada uno con su titulo y su direccion', () => {
  const ver = (cual) => foroWeb.recientes(db, 4, cual).map((x) => [x.tema, x.canal, x.url]);
  assert.deepEqual(ver('es'), [['Mi compu nueva', 'do jueguito', `${FORO}/tema/${compu}-mi-compu-nueva`], ['Buenas', 'do jueguito', `${FORO}/tema/${corto}-buenas`]]);
  assert.deepEqual(ver('en'), [['My new computer', 'gaming', `${FORO}/en/topic/${compu}-my-new-computer`], ['Hi there', 'gaming', `${FORO}/en/topic/${corto}-hi-there`]]);
  assert.deepEqual(ver(), ver('es'), 'y despues, otra vez en castellano');
});

test('el mapa, las novedades y la busqueda, en los dos idiomas', async () => {
  const mapa = await (await pedir('/sitemap.xml')).text();
  for (const x of ['/en/', '/en/do-jueguito', `/en/topic/${compu}-my-new-computer`, `/tema/${compu}-mi-compu-nueva`]) assert.ok(mapa.includes(`<loc>${FORO}${x}</loc>`), x);
  assert.ok(!mapa.includes('my-new-computer</loc><lastmod></lastmod>'));
  assert.ok(!mapa.includes('hi-there'), 'una pagina casi vacia no va a los buscadores');
  assert.match((await pagina(`/en/topic/${corto}-hi-there`)).robots, /noindex/);
  const es = await (await pedir('/rss.xml')).text(), en = await (await pedir('/en/rss.xml')).text();
  assert.match(es, /Mi compu nueva/); assert.ok(!/My new computer/.test(es));
  assert.match(en, /My new computer/); assert.match(en, /<language>en<\/language>/);
  assert.match((await pagina('/en/search?q=computer')).html, /<mark>computer/i);
  assert.match((await pagina('/buscar?q=compu')).html, /Mi /);
  const nada = await pagina('/en/search?q=zzzz');
  assert.ok(!/<mark>/.test(nada.html));
  assert.ok(!/No encontr|Buscar/.test(nada.html));
});

test('si se edita, lo de antes deja de verse en ingles en el momento', async () => {
  db.prepare("UPDATE messages SET content = 'Mejor lo borro, disculpen', edited_at = '2026-12-30 10:00:00' WHERE id = ?").run(resp);
  alDia();
  const { html } = await pagina(`/en/topic/${compu}-my-new-computer`);
  assert.ok(!/nice computer/.test(html));
  assert.match(html, /Mejor lo borro/);
  assert.match(html, /Not translated yet/);
  assert.ok(t.pendientes(db, foros).some((p) => p.id === resp), 'y vuelve a la lista');
});

test('una encuesta se ve en ingles con sus votos, y si cambia, la original', async () => {
  const id = mensaje({ titulo: 'Encuesta de hoy', texto: LARGO, encuesta: { question: '¿Cuál te gusta?', options: ['La roja', 'La azul'] } });
  db.prepare('INSERT INTO poll_votes (message_id, user_id, option_index) VALUES (?, ?, 1)').run(id, ana);
  traducir(id, 'Poll of the day', LARGO_EN, { pregunta: 'Which one do you like?', opciones: ['The red one', 'The blue one'] });
  alDia();
  const { html } = await pagina(`/en/topic/${id}-poll-of-the-day`);
  assert.match(html, /Which one do you like\?/); assert.match(html, /The blue one/); assert.ok(!/La azul/.test(html));
  assert.match((await pagina(`/tema/${id}-encuesta-de-hoy`)).html, /La azul/);
  assert.equal(t.encuestaEnIngles(db, id, { question: 'Otra', options: ['a', 'b'] }).pregunta, 'Otra');
});
