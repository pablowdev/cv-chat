// Los avisos de la app de Android (avisos-app.js, desde la 1.1.0): a quien le corresponde cada aviso de los mensajes del
// chat (el mismo filtro que los de web-push: avisos.quiere), la marca de CV Chat, y los avisos del puente a los
// celulares con la app (solo los que tienen clave, siempre cerrados), sin Firebase en el servidor nada.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const avisos = require('../avisos.js');
const avisosApp = require('../avisos-app.js');

const db = baseDePrueba();
db.exec(`CREATE TABLE channels (id INTEGER PRIMARY KEY, code TEXT, name TEXT, is_dm INTEGER DEFAULT 0, is_group INTEGER DEFAULT 0);
         CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER, content TEXT, reply_to INTEGER);
         CREATE TABLE channel_members (channel_id INTEGER, user_id INTEGER);
         CREATE TABLE user_channel_prefs (user_id INTEGER, channel_code TEXT, muted INTEGER);
         CREATE TABLE push_subscriptions (id INTEGER PRIMARY KEY, user_id INTEGER, endpoint TEXT, p256dh TEXT, auth TEXT, scope TEXT DEFAULT 'all');
         CREATE TABLE fcm_tokens (id INTEGER PRIMARY KEY, user_id INTEGER, token TEXT, scope TEXT DEFAULT 'all', push_p256dh TEXT, push_auth TEXT);`);
cuenta(db, 1, 'ana');
cuenta(db, 2, 'beto');
cuenta(db, 3, 'caro');
db.prepare("INSERT INTO channels (id, code, name) VALUES (10, 'general1', 'general')").run();
db.prepare("INSERT INTO channels (id, code, name, is_dm) VALUES (11, 'dmanabet', '', 1)").run();
db.prepare("INSERT INTO messages (id, channel_id, user_id, content) VALUES (100, 10, 2, 'un mensaje de beto')").run();
const token = db.prepare('INSERT INTO fcm_tokens (user_id, token, push_p256dh, push_auth) VALUES (?, ?, ?, ?)');
token.run(1, 'tok-ana', 'clave-ana', 'auth-ana');
token.run(2, 'tok-beto', 'clave-beto', 'auth-beto');
token.run(3, 'tok-caro', 'clave-caro', 'auth-caro');
token.run(3, 'tok-caro-vieja', null, null); // (sin clave: nunca recibe lo del puente)

const sockets = new Map();
avisos.setup({ db, io: { on() {}, sockets: { sockets } }, log() {}, warn() {} });

// Un Firebase de mentira: anota lo que se manda
function falso({ prendido = true, fallan = [] } = {}) {
  const f = { mandados: [], preparar: null, prendido };
  f.setFcmPreparar = (fn) => { f.preparar = fn; };
  f.isFcmEnabled = () => f.prendido;
  f.sendFcm = async (devices, title, body, data) => { f.mandados.push({ devices, title, body, data }); return { success: devices.length, failure: 0, failedTokens: fallan }; };
  return f;
}
const disp = (...t) => t.map((x) => ({ token: x }));

test('a quien le corresponde un mensaje del chat: los directos siempre; en un canal, menciones, respuestas y @everyone', () => {
  const p = (body, extra = {}) => ({ title: 'beto in #general', body, channelCode: 'general1', ...extra });
  db.prepare("INSERT INTO messages (id, channel_id, user_id, content) VALUES (101, 10, 2, 'hola @ana como va')").run();
  assert.equal(avisos.quiere(1, p('hola @ana como va')), true);
  assert.equal(avisos.quiere(3, p('hola @ana como va')), false);
  db.prepare("INSERT INTO messages (id, channel_id, user_id, content, reply_to) VALUES (102, 10, 1, 'te respondo', 100)").run();
  assert.equal(avisos.quiere(2, p('te respondo')), true);
  assert.equal(avisos.quiere(3, p('te respondo')), false);
  db.prepare("INSERT INTO messages (id, channel_id, user_id, content) VALUES (103, 10, 2, 'atentos @everyone')").run();
  assert.equal(avisos.quiere(3, p('atentos @everyone')), true);
  assert.equal(avisos.quiere(3, { title: 'beto', body: 'privado', channelCode: 'dmanabet' }), true);
  assert.equal(avisos.quiere(3, { title: 'x', body: 'sin canal' }), true);
});

test('los avisos de Haven pasan por el mismo filtro y salen con la marca de CV Chat', () => {
  const f = falso();
  avisosApp.setup({ db, fcm: f, avisos });
  assert.equal(typeof f.preparar, 'function', 'se engancha en fcm.js');
  const r = f.preparar(disp('tok-ana', 'tok-caro', 'tok-desconocido'), { title: 'beto in #general', body: 'hola @ana como va', channelCode: 'general1', tag: 'haven-general1' });
  assert.deepEqual(r.devices.map((d) => d.token), ['tok-ana', 'tok-desconocido']);
  assert.equal(r.payload.title, 'beto en #general');
  assert.equal(r.payload.icon, avisosApp.ICON);
  assert.equal(r.payload.url, '/app');
  assert.equal(r.payload.tag, 'haven-general1');
});

test('lo del puente ya viene filtrado: no se filtra de nuevo y no se manda la marca interna', () => {
  const f = falso();
  avisosApp.setup({ db, fcm: f, avisos });
  const r = f.preparar(disp('tok-ana', 'tok-caro'), { title: 'Algo del foro', body: 'texto', url: '/app?foro=1', __puente: 1, vacio: null });
  assert.deepEqual(r.devices.map((d) => d.token), ['tok-ana', 'tok-caro']);
  assert.equal(r.payload.__puente, undefined);
  assert.equal('vacio' in r.payload, false);
  assert.equal(r.payload.url, '/app?foro=1');
});

test('un aviso del puente va a los celulares con la app de esa persona (solo los que tienen clave)', async () => {
  const f = falso({ fallan: ['tok-caro'] });
  avisosApp.setup({ db, fcm: f, avisos });
  await avisosApp.aUsuario(db, 3, { title: '🎮 Te toca', body: 'jugá', url: '/app?juegos=truco', tag: 'truco-1', __puente: 1 });
  assert.equal(f.mandados.length, 1);
  const m = f.mandados[0];
  assert.deepEqual(m.devices, [{ token: 'tok-caro', p256dh: 'clave-caro', auth: 'auth-caro' }]);
  assert.equal(m.title, '🎮 Te toca');
  assert.equal(m.body, 'jugá');
  assert.equal(m.data.url, '/app?juegos=truco');
  assert.equal(m.data.tag, 'truco-1');
  assert.equal(m.data.__puente, 1, 'marcado como del puente: el filtro no lo vuelve a mirar');
  // (el token que Firebase dice que no existe mas se borra)
  assert.equal(db.prepare("SELECT COUNT(*) n FROM fcm_tokens WHERE token = 'tok-caro'").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM fcm_tokens WHERE token = 'tok-caro-vieja'").get().n, 1);
});

test('sin Firebase en el servidor (o sin celulares con la app) no sale nada', async () => {
  const f = falso({ prendido: false });
  avisosApp.setup({ db, fcm: f, avisos });
  assert.equal(avisosApp.aUsuario(db, 1, { title: 't', body: 'b' }), null);
  f.prendido = true;
  assert.equal(avisosApp.aUsuario(db, 99, { title: 't', body: 'b' }), null);
  assert.equal(f.mandados.length, 0);
});

test('avisarUsuario (foro, juegos, la campanita...) tambien llega a la app, salvo con el chat abierto delante', async () => {
  const f = falso();
  avisosApp.setup({ db, fcm: f, avisos });
  avisos.avisarUsuario(1, { title: 'Te respondieron en el foro', body: 'hola', url: '/app?foro=1', tag: 'foro-1' });
  await new Promise((r) => setImmediate(r));
  assert.equal(f.mandados.length, 1);
  assert.equal(f.mandados[0].title, 'Te respondieron en el foro');
  sockets.set('s1', { user: { id: 1 }, hasFocus: true, emit() {} });
  avisos.avisarUsuario(1, { title: 'Otra', body: 'hola' });
  await new Promise((r) => setImmediate(r));
  assert.equal(f.mandados.length, 1, 'con la app delante se ve el cartelito, sin aviso');
  sockets.delete('s1');
});

test('un aviso de un foro lleva al post que te respondieron: la app sin channelCode (abre la direccion), la web con los dos', () => {
  db.exec('ALTER TABLE channels ADD COLUMN is_forum INTEGER DEFAULT 0');
  db.prepare("INSERT INTO channels (id, code, name, is_forum) VALUES (20, 'f0f0f0f0', 'tech', 1)").run();
  db.prepare("INSERT INTO messages (id, channel_id, user_id, content) VALUES (200, 20, 1, 'Yo lo probe en casa')").run();
  db.prepare("INSERT INTO messages (id, channel_id, user_id, content, reply_to) VALUES (201, 20, 2, 'Con una 3090 anda joya', 200)").run();
  const f = falso();
  avisosApp.setup({ db, fcm: f, avisos });
  // (lo que manda Haven: el canal y el texto)
  const r = f.preparar(disp('tok-ana', 'tok-beto'), { title: 'beto in #tech', body: 'Con una 3090 anda joya', channelCode: 'f0f0f0f0', tag: 'haven-f0f0f0f0' });
  assert.deepEqual(r.devices.map((d) => d.token), ['tok-ana'], 'el filtro de siempre: a quien le respondieron');
  assert.equal(r.payload.url, '/app?channel=f0f0f0f0&message=201');
  assert.equal('channelCode' in r.payload, false, 'sin el canal: la app abre la direccion y no la categoria');
  assert.equal(r.payload.tag, 'haven-f0f0f0f0', 'el mismo grupo de avisos (se cierran al leer el canal)');
  assert.equal(r.payload.title, 'beto en #tech');
  // web-push: el canal sigue (la pagina abierta lo usa si no entiende la direccion) y va la direccion
  const web = avisos.alPost({ title: 'beto en #tech', body: 'Con una 3090 anda joya', channelCode: 'f0f0f0f0', url: '/app' });
  assert.deepEqual([web.channelCode, web.url], ['f0f0f0f0', '/app?channel=f0f0f0f0&message=201']);
  // la primera respuesta de un tema, cortada a 120 como la manda Haven
  db.prepare("INSERT INTO messages (id, channel_id, user_id, content) VALUES (202, 20, 3, ?)").run('x'.repeat(200));
  assert.equal(avisos.alPost({ body: 'Started a thread on your message: ' + 'x'.repeat(117) + '...', channelCode: 'f0f0f0f0' }).url, '/app?channel=f0f0f0f0&message=202');
  // un canal del chat, como siempre; y un texto que no esta: la categoria, como antes
  assert.equal(avisosApp.marcar({ title: 'beto in #general', body: 'un mensaje de beto', channelCode: 'general1' }).channelCode, 'general1');
  assert.equal(avisos.alPost({ body: 'otra cosa', channelCode: 'f0f0f0f0' }).url, undefined);
});

test('un mensaje directo: el nombre de quien escribio (no "en #DM") y los textos fijos en castellano', () => {
  db.prepare("INSERT INTO channels (id, code, name, is_dm, is_group) VALUES (30, 'dm0dm0dm', 'DM', 1, 0), (31, 'gr0gr0gr', 'DM', 1, 1)").run();
  const f = falso();
  avisosApp.setup({ db, fcm: f, avisos });
  // (cifrado: el servidor no ve el texto y manda "Sent a message")
  let r = f.preparar(disp('tok-ana'), { title: 'beto in #DM', body: 'Sent a message', channelCode: 'dm0dm0dm', tag: 'haven-dm0dm0dm' });
  assert.equal(r.payload.title, 'beto');
  assert.equal(r.payload.body, 'Te mandó un mensaje');
  assert.equal(r.payload.channelCode, 'dm0dm0dm', 'el directo: la app lo abre por el canal');
  r = f.preparar(disp('tok-ana'), { title: 'beto in #DM', body: 'hola', channelCode: 'gr0gr0gr' });
  assert.equal(r.payload.title, 'beto en el grupo');
  assert.equal(avisos.enCastellano({ title: 'beto in #general', body: '🔥 Sent a burn message', channelCode: 'general1' }).title, 'beto en #general');
  assert.equal(avisos.enCastellano({ body: '🔥 Sent a self-destructing message' }).body, '🔥 Te mandó un mensaje que se borra solo');
  assert.equal(avisos.enCastellano({ body: 'Started a thread on your message: hola' }).body, 'Abrió un hilo en tu mensaje: hola');
  assert.equal(avisos.enCastellano({ title: 'Algo del foro', body: 'Sent a message igual' }).body, 'Sent a message igual', 'solo el texto exacto');
});
