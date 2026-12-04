// Los canales de Discord al desbanear (accesos.js): una cuenta vinculada que banearon en Discord se queda sin sus
// canales de Discord; al desbanearla (en Discord, o en CV Chat, que la desbanea alla) tiene que volver a ver lo de
// @everyone, como cualquier cuenta que no esta en el servidor de Discord, o lo suyo si volvio. Antes de esto el
// desbaneo no se miraba y la cuenta quedaba sin los canales de Discord (el dueño, 4/12/2026: "todos los miembros
// registrados tienen que ver todos los canales").
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
process.env.PUENTE_ACCESO = 'vinculados';
process.env.PUENTE_SIN_VINCULAR_VEN = 'publicos';
// sockets.js (las guardias de lo que llega por el socket) no hace falta aca
require.cache[require.resolve('../sockets.js')] = { id: 'sockets', filename: require.resolve('../sockets.js'), loaded: true, exports: { entrante() {} } };
const accesos = require('../accesos.js');

const GUILD = 'g1';
const VIEW = 1n << 10n;
const SEND = 1n << 11n;
const db = baseDePrueba();
db.exec(`CREATE TABLE channels (id INTEGER PRIMARY KEY, name TEXT, code TEXT, is_dm INTEGER DEFAULT 0, is_private INTEGER DEFAULT 0,
           discord_channel_id TEXT);
         CREATE TABLE channel_members (channel_id INTEGER, user_id INTEGER, PRIMARY KEY (channel_id, user_id));
         CREATE TABLE puente_vinculos (haven_user_id INTEGER, discord_user_id TEXT);
         CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER);
         CREATE TABLE reactions (id INTEGER PRIMARY KEY, message_id INTEGER, user_id INTEGER, emoji TEXT);
         CREATE TABLE puente_emails (haven_user_id INTEGER PRIMARY KEY, email TEXT, confirmado INTEGER DEFAULT 0);`);
cuenta(db, 1, 'musa');
db.prepare('INSERT INTO puente_vinculos (haven_user_id, discord_user_id) VALUES (1, ?)').run('500');
// 10 y 11 los ve @everyone; 12 no (de administracion)
const canales = { d10: [], d11: [], d12: [{ id: GUILD, type: 0, allow: '0', deny: String(VIEW) }] };
for (const [id, n] of [[10, 'd10'], [11, 'd11'], [12, 'd12']]) db.prepare('INSERT INTO channels (id, name, code, discord_channel_id) VALUES (?, ?, ?, ?)').run(id, n, 'c' + id, n);

// Discord de mentira: la cuenta no esta en el servidor (404) y el baneo se puede poner y sacar
let baneado = true;
const api = async (metodo, ruta) => {
  if (ruta === `/guilds/${GUILD}/members/500`) return { __error: 404 };
  if (ruta === `/guilds/${GUILD}/bans/500`) return baneado ? { user: { id: '500' }, reason: 'x' } : { __error: 404 };
  return { __error: 404 };
};
const io = { on() {}, of: () => ({ sockets: new Map() }) };
const intervalo = globalThis.setInterval;
globalThis.setInterval = (fn, ms) => { const t = intervalo(fn, ms); t.unref(); return t; };
accesos.setup({ db, io, api, log() {}, warn() {}, getGuildId: () => GUILD, channelInfo: (id) => (canales[id] ? { id, type: 0, permission_overwrites: canales[id] } : null) });
globalThis.setInterval = intervalo;
accesos.onDispatch('GUILD_CREATE', { id: GUILD, owner_id: '999', roles: [{ id: GUILD, permissions: String(VIEW | SEND) }] });

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const suyos = () => db.prepare('SELECT channel_id FROM channel_members WHERE user_id = 1 ORDER BY channel_id').all().map((r) => r.channel_id);

test('baneada en Discord: sin canales de Discord', async () => {
  accesos.onDispatch('GUILD_BAN_ADD', { user: { id: '500' } });
  await esperar(50);
  assert.deepEqual(suyos(), []);
});

test('desbaneada en Discord: vuelve a ver lo de @everyone (sin el de administracion)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  baneado = false;
  accesos.onDispatch('GUILD_BAN_REMOVE', { user: { id: '500' } });
  t.mock.timers.tick(10000);
  t.mock.timers.reset();
  await esperar(50);
  assert.deepEqual(suyos(), [10, 11]);
});
