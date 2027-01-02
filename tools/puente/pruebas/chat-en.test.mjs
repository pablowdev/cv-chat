// Los mensajes de los canales en ingles (chat-en.js; el dueño, 1/1/2027): a quien le toca, lo que va con el historial, lo que se
// pide, lo que se traduce primero y lo que no se traduce nunca. Correr: node --test tools/puente/pruebas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const chat = require('../chat-en.js'), tra = require('../traducciones.js');
const guardar = require('../../../haven/src/foroTraduccion.js');
const db = baseDePrueba();
db.exec(`CREATE TABLE channels (id INTEGER PRIMARY KEY, name TEXT, code TEXT, is_dm INTEGER DEFAULT 0, is_group INTEGER DEFAULT 0, is_forum INTEGER DEFAULT 0, is_private INTEGER DEFAULT 0, discord_channel_id TEXT, topic TEXT);
  CREATE TABLE channel_members (channel_id INTEGER, user_id INTEGER);
  CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER, content TEXT, created_at TEXT, edited_at TEXT, reply_to INTEGER, thread_id INTEGER, burn_seconds INTEGER, destruct_at TEXT);
  CREATE INDEX idx_messages_channel ON messages (channel_id, created_at);
  INSERT INTO channels (id, name, code, is_dm, is_forum, is_private) VALUES (1, 'cosas', 'aa', 0, 0, 0), (2, 'privado', 'bb', 0, 0, 1), (3, 'dm', 'cc', 1, 0, 0), (4, 'foro', 'dd', 0, 1, 0);
  INSERT INTO channel_members VALUES (1, 1), (1, 2), (3, 1), (3, 2), (4, 1);`);
cuenta(db, 1, 'ana'); cuenta(db, 2, 'beto'); cuenta(db, 3, 'jefa', { admin: true });
const hace = (min) => new Date(Date.now() - min * 60e3).toISOString().replace('T', ' ').slice(0, 19);
const mensaje = (id, canal, texto, mas = {}) => db.prepare('INSERT INTO messages (id, channel_id, user_id, content, created_at, edited_at, reply_to, burn_seconds, destruct_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .run(id, canal, mas.de || 2, texto, hace(mas.hace ?? 1000 - id), mas.editado || null, mas.a || null, mas.quema || null, mas.vence || null);
mensaje(10, 1, 'hola gente, ¿cómo andan todos por acá?'); mensaje(11, 1, 'hello everyone, how are you all doing today?'); mensaje(12, 1, 'todo bien por suerte, ¿y vos cómo estás?', { a: 10 });
mensaje(13, 1, 'https://ejemplo.club/foto.png'); mensaje(14, 1, 'esto se borra solo cuando lo leen', { quema: 30 }); mensaje(15, 1, 'y esto se borra mañana a la tarde', { vence: '2027-01-02T00:00:00Z' });
mensaje(20, 2, 'esto es de un canal privado, no lo cuenten'); mensaje(30, 3, 'esto es un mensaje directo entre nosotros'); mensaje(40, 4, 'un tema del foro que no es de un canal');

const llegaron = [];
const conexion = (id, auth, headers = {}, address = '') => ({ user: { id }, handshake: { auth, headers, address }, emit: (e, d) => llegaron.push([id, e, d]) });
const sockets = new Map(); const io = { of: () => ({ sockets }) };
let cerrados = null;
chat.setup({ db, io, warn() {}, canalesCerrados: () => cerrados });
guardar.leer(db, 'h', [0]); // (crea la tabla, como el foro al arrancar)
const fuente = chat.fuentes[0], { mirar, pedidos, esperan } = chat._test;
const traducir = (id, texto) => { const x = fuente.preparar(db, { id }); guardar.guardar(db, { ...x, de: 'es', titulo: '', texto }); fuente.hecho(x, { texto }); return x; };
const fila = (id, mas = {}) => { const m = db.prepare('SELECT * FROM messages WHERE id = ?').get(id); return { ...m, ...mas }; };
// (sin foroTraductor.js andando: apurar no hace nada)
const limpio = () => { pedidos.clear(); esperan.clear(); llegaron.length = 0; };

test('a quien le toca: el chat en ingles, sin castellano en su navegador', () => {
  const toca = (auth, headers) => chat.leToca(conexion(1, auth, headers));
  assert.equal(toca({}, { 'accept-language': 'en-US,en;q=0.9' }), false, 'el chat en castellano, o lo apago');
  assert.equal(toca({ cvEn: 'auto' }, { 'accept-language': 'en-US,en;q=0.9' }), true);
  assert.equal(toca({ cvEn: 'auto' }, { 'accept-language': 'en-US,en;q=0.9,es;q=0.5' }), false, 'lee castellano');
  assert.equal(toca({ cvEn: 'auto' }, { 'accept-language': 'ca,en;q=0.5' }), false);
  assert.equal(toca({ cvEn: 'si' }, { 'accept-language': 'es-AR' }), true, 'lo que elige vale siempre');
});

test('el pais: desde uno donde se habla castellano no se traduce', () => {
  const si = (pais) => guardar.leeCastellano({ headers: { 'accept-language': 'en' }, socket: { remoteAddress: 'x' } }, () => pais);
  assert.deepEqual(['AR', 'MX', 'ES', 'US', 'DE', null].map(si), [true, true, true, false, false, false]);
});

test('lo que se pide: los de sus canales que estan en castellano, y nunca uno privado ni de los que se borran', () => {
  limpio();
  assert.deepEqual(mirar({ id: 1 }, [15, 14, 13, 12, 11, 10, 20, 30, 40, 999]), { t: {}, faltan: [12, 10] });
  assert.deepEqual([...pedidos.keys()], [10, 12], 'el que se pidio primero queda ultimo: es el primero que se traduce');
  const van = fuente.pendientes(db).filter((x) => x.urge);
  assert.deepEqual(van.map((x) => x.id), [12, 10]);
  assert.ok(fuente.urge() && !fuente.urge(van[0].urge), 'son del mismo pedido: ninguno es mas nuevo');
  mirar({ id: 3 }, [20]);
  assert.deepEqual(fuente.pendientes(db).filter((x) => x.urge).map((x) => x.id), [20, 12, 10], 'lo ultimo que se mira, primero');
  assert.ok(fuente.urge(van[0].urge));
  limpio();
  assert.ok(!fuente.urge());
  assert.deepEqual(mirar({ id: 2 }, [20]), { t: {}, faltan: [] }, 'no esta en ese canal');
  assert.deepEqual(mirar({ id: 3 }, [20]), { t: {}, faltan: [20] }, 'un administrador lo ve');
  limpio();
});

test('lo que se deja listo: lo ultimo de los canales abiertos, del mas nuevo al mas viejo', () => {
  limpio();
  const ids = fuente.pendientes(db).map((x) => x.id);
  assert.deepEqual(ids, [13, 12, 11, 10], 'ni el privado, ni el directo, ni el foro, ni los que se borran');
  assert.ok(fuente.pendientes(db).every((x) => x.despues && !x.urge));
  // (los canales que vienen de Discord figuran privados, pero los ve todo el mundo: manda la lista de los que tienen candadito)
  cerrados = new Set([1]);
  assert.deepEqual(fuente.pendientes(db).map((x) => x.id), [20]);
  cerrados = null;
});

test('para el modelo: el texto, de donde es y a que contesta', () => {
  const x = fuente.preparar(db, { id: 12 });
  assert.equal(x.tipo, 'h'); assert.equal(x.content, 'todo bien por suerte, ¿y vos cómo estás?');
  assert.match(x.fondo, /from the chat of Círculo Vicioso.*It is a reply to: "hola gente, ¿cómo andan todos por acá\?"/);
  assert.ok(!/reply to/.test(fuente.preparar(db, { id: 10 }).fondo));
  assert.equal(fuente.preparar(db, { id: 11 }), null, 'ya esta en ingles: queda anotado');
  assert.equal(fuente.preparar(db, { id: 13 }), null, 'sin palabras');
  assert.equal(fuente.preparar(db, { id: 30 }), null, 'uno directo, nunca');
  assert.equal(fuente.preparar(db, { id: 14 }), null);
  assert.deepEqual(fuente.pendientes(db).map((y) => y.id), [12, 10], 'los que no hacia falta no vuelven');
});

test('uno suelto: con el de antes en ese canal, si es de recien y no es de los que se borran', () => {
  const fondo = (id) => fuente.preparar(db, { id }).fondo;
  mensaje(16, 1, '¿ya empezó el año nuevo por allá?', { hace: 500 }); mensaje(17, 1, 'feliz año loco, qué alegría verlos', { hace: 498 });
  assert.match(fondo(17), /The message before it: "¿ya empezó el año nuevo por allá\?"/);
  mensaje(18, 1, 'esto se borra solo también, che', { hace: 497, quema: 30 }); mensaje(19, 1, 'y a vos también te deseo lo mejor', { hace: 496 });
  assert.match(fondo(19), /before it: "feliz año loco, qué alegría verlos"/); assert.ok(!fondo(19).includes('se borra solo'));
  mensaje(21, 1, 'buen día gente, ¿cómo están todos hoy?', { hace: 100 });
  assert.ok(!/before it/.test(fondo(21)), 'el de antes es de hace mucho');
  db.prepare('DELETE FROM messages WHERE id IN (16, 17, 18, 19, 21)').run(); limpio();
});

test('apenas esta, le llega a quien lo espera (y a nadie mas), y queda para los demas', () => {
  limpio();
  sockets.clear(); for (const id of [1, 2, 3]) sockets.set('s' + id, conexion(id, {}));
  mirar({ id: 1 }, [10]);
  traducir(10, 'hi everyone, how is everybody doing?');
  assert.deepEqual(llegaron, [[1, 'cv-en', { t: { 10: 'hi everyone, how is everybody doing?' } }]]);
  assert.equal(pedidos.size, 0); assert.equal(esperan.size, 0);
  assert.deepEqual(mirar({ id: 2 }, [10, 12]), { t: { 10: 'hi everyone, how is everybody doing?' }, faltan: [12] });
  limpio();
});

test('con el historial: lo traducido, lo que falta y las citas; lo propio no', () => {
  const s = conexion(1, { cvEn: 'si' }), p = (...ms) => ({ messages: ms });
  assert.equal(chat.paraHistorial(conexion(1, {}), p(fila(10))), null, 'con el chat en castellano no va nada');
  assert.deepEqual(chat.paraHistorial(s, p(fila(10), fila(11), fila(12), fila(13), fila(14))), { t: { 10: 'hi everyone, how is everybody doing?' }, faltan: [12] });
  assert.deepEqual(chat.paraHistorial(s, p(fila(12, { user_id: 1 }))), { t: {}, faltan: [] }, 'lo que escribio uno mismo queda como esta');
  assert.deepEqual(chat.paraHistorial(s, p(fila(12, { replyContext: { id: 10, content: 'hola gen' } }))), { t: { 10: 'hi everyone, how is everybody doing?' }, faltan: [12] }, 'la cita, aunque venga cortada');
  assert.deepEqual(chat.paraHistorial(s, p(fila(30))), { t: {}, faltan: [] }, 'los mensajes directos, nunca');
  assert.deepEqual(chat.paraHistorial(s, p()), { t: {}, faltan: [] });
});

test('uno editado se traduce de nuevo; uno que no salio queda como esta y no se insiste', () => {
  db.prepare("UPDATE messages SET content = 'hola gente, ¿cómo anda todo el mundo hoy?', edited_at = '2027-01-01 20:00:00' WHERE id = 10").run();
  assert.deepEqual(mirar({ id: 1 }, [10]), { t: {}, faltan: [10] });
  assert.ok(fuente.pendientes(db).some((x) => x.id === 10));
  const x = fuente.preparar(db, { id: 10 });
  guardar.guardar(db, { ...x, de: 'es', texto: null });
  assert.deepEqual(mirar({ id: 1 }, [10]), { t: {}, faltan: [] });
  // (lo editaron sin cambiar el texto: no se traduce otra vez)
  db.prepare("UPDATE messages SET edited_at = '2027-01-01 21:00:00' WHERE id = 10").run();
  assert.ok(chat._test.ultimos(db).includes(10));
  assert.equal(fuente.preparar(db, { id: 10 }), null);
  assert.ok(!chat._test.ultimos(db).includes(10));
});

test('lo que se borro, o ahora se borra solo, se va de las traducciones', () => {
  traducir(12, 'all good luckily, and how are you?');
  assert.ok(fuente.vigentes(db).includes(12));
  db.prepare("UPDATE messages SET destruct_at = '2027-02-01' WHERE id = 12").run();
  assert.ok(!fuente.vigentes(db).includes(12));
  db.prepare('DELETE FROM messages WHERE id = 10').run();
  assert.ok(!fuente.vigentes(db).includes(10));
});

test('las descripciones de los canales: con el primer historial, y solo de los abiertos', () => {
  db.prepare("UPDATE channels SET topic = 'hablen de lo que quieran, con respeto' WHERE id IN (1, 2)").run();
  const temas = chat.fuentes.find((f) => f.tipo === 't'), s = () => conexion(1, { cvEn: 'si' });
  assert.deepEqual(temas.pendientes(db).map((x) => x.id), [1]);
  const x = temas.preparar(db, { id: 1 });
  assert.match(x.fondo, /short description of the channel "cosas"/);
  assert.equal(chat.paraHistorial(s(), { messages: [] }).temas, undefined, 'todavia no esta');
  guardar.guardar(db, { ...x, de: 'es', titulo: '', texto: 'talk about whatever you like, respectfully' });
  const uno = s();
  assert.deepEqual(chat.paraHistorial(uno, { messages: [] }), { t: {}, faltan: [], temas: { 'hablen de lo que quieran, con respeto': 'talk about whatever you like, respectfully' } });
  assert.equal(chat.paraHistorial(uno, { messages: [] }).temas, undefined, 'una sola vez');
  db.prepare("UPDATE channels SET topic = 'otra cosa, recién cambiada por alguien' WHERE id = 1").run();
  assert.equal(chat.paraHistorial(s(), { messages: [] }).temas, undefined, 'si cambio, la original hasta que este');
});

test('para la portada: los mensajes que ya estan', () => {
  mensaje(50, 1, 'un mensaje para la portada del club'); mensaje(51, 1, 'otro que todavía no está traducido');
  traducir(50, 'a message for the club home page');
  assert.deepEqual([...chat.enIngles([50, 51, 30])], [[50, 'a message for the club home page']]);
  assert.equal(chat.enIngles([]).size, 0);
});

test('la pantalla de entrar: lo que ya esta, en ingles; lo demas, como es', () => {
  const { armarEn } = require('../portada.js');
  const d = { conectados: 3, foro: [], mercado: [], chat: { canal: 'cosas', mensajes: [{ autor: 'Ana', texto: 'un mensaje para la portada del club', hora: 'hoy' }, { autor: 'Beto', texto: 'otro que todavía no está traducido', hora: 'hoy' }] } };
  Object.defineProperty(d, 'chatIds', { value: [50, 51] });
  const en = armarEn(d, db, () => {});
  assert.deepEqual(en.chat.mensajes.map((m) => m.texto), ['a message for the club home page', 'otro que todavía no está traducido']);
  assert.equal(d.chat.mensajes[0].texto, 'un mensaje para la portada del club', 'la de castellano no cambia');
  assert.ok(!JSON.stringify(en).includes('chatIds') && !JSON.stringify(d).includes('chatIds'), 'los numeros de los mensajes no salen');
  assert.equal(en.conectados, 3);
});

test('la direccion: con sesion, numeros y hasta 60', async () => {
  const pedir = async (ids, user) => { let r = null; await chat.handle({ method: 'GET', headers: {} }, {}, '/puente/api/chat-en', new URL('https://x/puente/api/chat-en?ids=' + ids), { sessionUser: () => user, json: (_, s, d) => { r = [s, d]; } }); return r; };
  assert.equal((await pedir('11', null))[0], 401);
  assert.deepEqual(await pedir('11,abc,-4,11', { id: 1 }), [200, { t: {}, faltan: [] }]);
  for (let i = 0; i < 80; i++) mensaje(200 + i, 1, 'mensaje número ' + i + ' para la lista de hoy', { hace: 5 });
  const r = await pedir(Array.from({ length: 80 }, (_, i) => 200 + i).join(','), { id: 1 });
  assert.equal(r[1].faltan.length, 60);
  assert.equal(await chat.handle({ method: 'GET', headers: {} }, {}, '/puente/api/otra', null, {}), false);
});

test('esta en la lista del traductor', () => assert.ok(tra.fuentes().some((f) => f.tipo === 'h' && f.hecho)));
