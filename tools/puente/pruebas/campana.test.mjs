// La campanita (campana.js): las respuestas y menciones de un canal del chat llevan al mensaje en el chat; las del foro
// (desde el 5/12/2026) son avisos del foro, con el nombre del tema, que llevan al tema en la web del foro (/ir); y las
// respuestas de un tema le llegan a quien esta suscripto (quien lo escribio, salvo que lo apague), con su boton.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const campana = require('../campana.js');
const db = baseDePrueba();
db.exec(`CREATE TABLE channels (id INTEGER PRIMARY KEY, code TEXT, name TEXT, is_dm INTEGER DEFAULT 0, is_forum INTEGER DEFAULT 0);
  CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER, content TEXT, title TEXT, thread_id INTEGER, reply_to INTEGER);
  CREATE TABLE puente_autores (message_id INTEGER, discord_user_id TEXT);
  CREATE TABLE puente_vinculos (discord_user_id TEXT, haven_user_id INTEGER);
  CREATE TABLE channel_members (channel_id INTEGER, user_id INTEGER);
  CREATE TABLE user_channel_prefs (user_id INTEGER, channel_code TEXT, muted INTEGER);
  INSERT INTO channel_members (channel_id, user_id) VALUES (2, 1), (2, 2), (2, 3), (1, 1), (1, 2), (1, 3);
  INSERT INTO channels (id, code, name, is_forum) VALUES (1, 'c0000001', 'general', 0), (2, 'f0000002', 'tech', 1);
  INSERT INTO messages (id, channel_id, user_id, content, title, thread_id) VALUES
    (10, 2, 3, 'Gordos, alguien uso Qwen en local?', 'IA LOCAL', NULL),
    (11, 2, 1, 'Yo lo probe', NULL, 10),
    (20, 1, 1, 'hola a todos', NULL, NULL);`);
cuenta(db, 1, 'PabloW');
cuenta(db, 2, 'ucixge');
cuenta(db, 3, 'katango');
campana.setup({ db, io: null, log() {}, warn() {}, publicUrl: 'https://chat.ejemplo.club' });
const avisos = (uid) => db.prepare('SELECT origen, titulo, texto, url FROM puente_campana WHERE user_id = ? ORDER BY id').all(uid).map((r) => ({ ...r }));

test('una respuesta en el foro: aviso del foro con el tema, que lleva a la web del foro', () => {
  campana.deMensaje({ channelCode: 'f0000002', parentId: 10, message: { id: 12, user_id: 2, username: 'ucixge', content: 'Con una 3090 @katango', reply_to: 11, thread_id: 10 } }, true);
  assert.deepEqual(avisos(1), [{ origen: 'foro', titulo: 'ucixge te respondió en "IA LOCAL"', texto: 'Con una 3090 @katango', url: 'https://foro.ejemplo.club/ir?mensaje=12' }]);
  assert.deepEqual(avisos(3).map((a) => [a.origen, a.titulo, a.url]), [['foro', 'ucixge te mencionó en "IA LOCAL"', 'https://foro.ejemplo.club/ir?mensaje=12']]);
  assert.equal(avisos(2).length, 0, 'a quien escribio, nada');
});

test('una mencion en un tema nuevo del foro: el tema', () => {
  db.prepare('INSERT INTO messages (id, channel_id, user_id, content, title) VALUES (13, 2, 3, ?, ?)').run('Que opinan @ucixge', 'Mouses verticales');
  campana.deMensaje({ channelCode: 'f0000002', message: { id: 13, user_id: 3, username: 'katango', content: 'Que opinan @ucixge' } }, false);
  assert.deepEqual(avisos(2).map((a) => [a.origen, a.titulo, a.url]), [['foro', 'katango te mencionó en "Mouses verticales"', 'https://foro.ejemplo.club/ir?mensaje=13']]);
});

test('una respuesta en un canal del chat: como siempre, al mensaje en el chat', () => {
  campana.deMensaje({ channelCode: 'c0000001', message: { id: 21, user_id: 3, username: 'katango', content: 'hola!', reply_to: 20 } }, false);
  const a = avisos(1).at(-1);
  assert.deepEqual([a.origen, a.titulo, a.url], ['chat', 'katango te respondió en #general', 'https://chat.ejemplo.club/app?channel=c0000001&message=21']);
});

// (los avisos al celular de las respuestas en un tema: se anotan en vez de mandarse)
const alCelular = [];
require('../avisos.js').avisarUsuario = (uid, d) => { alCelular.push({ uid, ...d }); };
const esperar = () => new Promise((r) => setImmediate(r));
const res = () => ({ h: {}, setHeader(k, v) { this.h[k] = v; }, writeHead(c) { this.code = c; }, end() {} });
const ayuda = (yo, cuerpo) => ({ json: (r, code, body) => { r.code = code; r.body = body; return true; }, readJson: async () => cuerpo,
  sessionUser: () => null, webUser: () => yo, allowedOrigin: (o) => o === 'https://foro.ejemplo.club' });
const pedido = (method, origin, tipo) => ({ method, headers: { origin, 'content-type': tipo || 'application/json' } });
const TEMA = '/puente/api/campana/tema';
const dir = new URL('https://chat.ejemplo.club/puente/api/campana/tema?tema=10');

test('una respuesta en tu tema: "X respondió tu tema", a la campanita y al celular (al post)', async () => {
  // katango escribio "IA LOCAL" (10): esta suscripta sin tocar nada
  const antes1 = avisos(1).length;
  campana.deMensaje({ channelCode: 'f0000002', parentId: 10, message: { id: 14, user_id: 2, username: 'ucixge', content: 'Otra respuesta mas', thread_id: 10 } }, true);
  await esperar();
  assert.deepEqual(avisos(3).at(-1), { origen: 'foro', titulo: 'ucixge respondió tu tema "IA LOCAL"', texto: 'Otra respuesta mas', url: 'https://foro.ejemplo.club/ir?mensaje=14' });
  assert.deepEqual(alCelular.at(-1), { uid: 3, title: 'ucixge respondió tu tema "IA LOCAL"', body: 'Otra respuesta mas', url: '/app?channel=f0000002&message=14', tag: 'tema-10', canal: 'f0000002' });
  assert.equal(avisos(1).length, antes1, 'a quien no esta suscripto, nada nuevo');
  assert.equal(avisos(3).length, 2, 'la mencion del principio no se repitio como "respondió tu tema"');
});

test('quien escribio el tema y responde en el no se avisa a si mismo', async () => {
  const antes = avisos(3).length, cel = alCelular.length;
  campana.deMensaje({ channelCode: 'f0000002', parentId: 10, message: { id: 15, user_id: 3, username: 'katango', content: 'gracias!', thread_id: 10 } }, true);
  await esperar();
  assert.equal(avisos(3).length, antes);
  assert.equal(alCelular.length, cel);
});

test('una mención en una respuesta: la campanita y el celular ("te mencionó", al post), nunca a quien escribe', async () => {
  const cel = alCelular.length;
  const texto = 'Che @PabloW mirá esto (un mail como ucixge@correo.com no es mención, @nadie tampoco)';
  campana.deMensaje({ channelCode: 'f0000002', parentId: 10, message: { id: 19, user_id: 2, username: 'ucixge', content: texto, thread_id: 10 } }, true);
  await esperar();
  assert.deepEqual(avisos(1).at(-1), { origen: 'foro', titulo: 'ucixge te mencionó en "IA LOCAL"', texto, url: 'https://foro.ejemplo.club/ir?mensaje=19' });
  const nuevos = alCelular.slice(cel);
  assert.deepEqual(nuevos.find((x) => x.uid === 1), { uid: 1, title: 'ucixge te mencionó en "IA LOCAL"', body: texto, url: '/app?channel=f0000002&message=19', tag: 'mencion-19', canal: 'f0000002' });
  assert.equal(nuevos.filter((x) => x.uid === 1).length, 1, 'un solo aviso al celular');
  assert.ok(!nuevos.some((x) => x.uid === 2), 'a quien escribio, nada');
});

test('el boton del tema: ver, desuscribirse (sin avisos desde ahi) y los pedidos que no valen', async () => {
  let r = res(); await campana.handle(pedido('GET', 'https://foro.ejemplo.club'), r, TEMA, dir, ayuda({ id: 3 }));
  assert.deepEqual(r.body, { sesion: true, suscripto: true, autor: true });
  assert.equal(r.h['Access-Control-Allow-Origin'], 'https://foro.ejemplo.club');
  r = res(); await campana.handle(pedido('GET', 'https://foro.ejemplo.club'), r, TEMA, dir, ayuda(null));
  assert.deepEqual(r.body, { sesion: false });
  r = res(); await campana.handle(pedido('POST', 'https://foro.ejemplo.club'), r, TEMA, dir, ayuda({ id: 3 }, { tema: 10, activa: false }));
  assert.deepEqual(r.body, { ok: true, suscripto: false, autor: true });
  const antes = avisos(3).length, cel = alCelular.length;
  campana.deMensaje({ channelCode: 'f0000002', parentId: 10, message: { id: 16, user_id: 2, username: 'ucixge', content: 'y otra', thread_id: 10 } }, true);
  await esperar();
  assert.equal(avisos(3).length, antes, 'desuscripta: sin campanita');
  assert.equal(alCelular.length, cel, 'desuscripta: sin celular');
  // otra pagina no lo puede cambiar, sin JSON tampoco, sin sesion no
  r = res(); await campana.handle(pedido('POST', 'https://malo.example'), r, TEMA, dir, ayuda({ id: 3 }, { tema: 10, activa: true }));
  assert.equal(r.code, 403);
  r = res(); await campana.handle(pedido('POST', 'https://foro.ejemplo.club', 'text/plain'), r, TEMA, dir, ayuda({ id: 3 }, { tema: 10, activa: true }));
  assert.equal(r.code, 403);
  r = res(); await campana.handle(pedido('POST', 'https://foro.ejemplo.club'), r, TEMA, dir, ayuda(null, { tema: 10, activa: true }));
  assert.equal(r.code, 401);
  // un mensaje del chat o una respuesta no son temas
  r = res(); await campana.handle(pedido('POST', 'https://foro.ejemplo.club'), r, TEMA, dir, ayuda({ id: 3 }, { tema: 20, activa: true }));
  assert.equal(r.code, 404);
  r = res(); await campana.handle(pedido('POST', 'https://foro.ejemplo.club'), r, TEMA, dir, ayuda({ id: 3 }, { tema: 11, activa: true }));
  assert.equal(r.code, 404);
  assert.equal(campana.suscripto(3, 10, 3), false, 'sigue desuscripta');
});

test('suscribirse a un tema ajeno: "X respondió en ..."; con el foro silenciado, solo la campanita', async () => {
  let r = res(); await campana.handle(pedido('POST', 'https://foro.ejemplo.club'), r, TEMA, dir, ayuda({ id: 1 }, { tema: 10, activa: true }));
  assert.deepEqual(r.body, { ok: true, suscripto: true, autor: false });
  campana.deMensaje({ channelCode: 'f0000002', parentId: 10, message: { id: 17, user_id: 2, username: 'ucixge', content: 'mas data', thread_id: 10 } }, true);
  await esperar();
  assert.equal(avisos(1).at(-1).titulo, 'ucixge respondió en "IA LOCAL"');
  assert.equal(alCelular.at(-1).uid, 1);
  db.prepare("INSERT INTO user_channel_prefs (user_id, channel_code, muted) VALUES (1, 'f0000002', 1)").run();
  const cel = alCelular.length;
  campana.deMensaje({ channelCode: 'f0000002', parentId: 10, message: { id: 18, user_id: 2, username: 'ucixge', content: 'ultima', thread_id: 10 } }, true);
  await esperar();
  assert.equal(avisos(1).at(-1).url, 'https://foro.ejemplo.club/ir?mensaje=18');
  assert.equal(alCelular.length, cel, 'foro silenciado: sin celular');
  assert.deepEqual([...campana.suscriptos(10, 3)], [1]);
});
