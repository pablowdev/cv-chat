// La primera conexion de una cuenta nueva (accesos.js): los canales que vinieron de Discord le quedan en el momento, antes
// de que el chat pida la lista. Con esa primera lista se abre el enlace con el que llego (/app?channel=...): hasta el
// 25/12/2026 los canales llegaban un segundo despues y quien venia de un enlace veia "no disponible".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
process.env.PUENTE_ACCESO = 'vinculados';
process.env.PUENTE_SIN_VINCULAR_VEN = 'publicos';
require.cache[require.resolve('../sockets.js')] = { id: 'sockets', filename: require.resolve('../sockets.js'), loaded: true, exports: { entrante() {} } };
const accesos = require('../accesos.js');

const GUILD = 'g1', VIEW = 1n << 10n, SEND = 1n << 11n;
const db = baseDePrueba();
db.exec(`CREATE TABLE channels (id INTEGER PRIMARY KEY, name TEXT, code TEXT, is_dm INTEGER DEFAULT 0, is_private INTEGER DEFAULT 0, discord_channel_id TEXT);
         CREATE TABLE channel_members (channel_id INTEGER, user_id INTEGER, PRIMARY KEY (channel_id, user_id));
         CREATE TABLE puente_vinculos (haven_user_id INTEGER, discord_user_id TEXT);
         CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER);
         CREATE TABLE reactions (id INTEGER PRIMARY KEY, message_id INTEGER, user_id INTEGER, emoji TEXT);`);
// 10 y 11 los ve cualquiera; 12, no (de administracion)
const canales = { d10: [], d11: [], d12: [{ id: GUILD, type: 0, allow: '0', deny: String(VIEW) }] };
for (const [id, n] of [[10, 'd10'], [11, 'd11'], [12, 'd12']]) db.prepare('INSERT INTO channels (id, name, code, discord_channel_id) VALUES (?, ?, ?, ?)').run(id, n, 'c' + id, n);
cuenta(db, 1, 'nueva'); cuenta(db, 2, 'invitada', { invitado: true }); cuenta(db, 3, 'la-admin', { admin: true }); cuenta(db, 4, 'vieja');

let conectar = null;
const io = { on: (ev, f) => { if (ev === 'connection') conectar = f; }, of: () => ({ sockets: new Map() }) };
const intervalo = globalThis.setInterval;
globalThis.setInterval = (fn, ms) => { const t = intervalo(fn, ms); t.unref(); return t; };
const avisos = [];
accesos.setup({ db, io, api: async () => ({ __error: 404 }), log() {}, warn: (...a) => avisos.push(a.join(' ')), getGuildId: () => GUILD, channelInfo: (id) => (canales[id] ? { id, type: 0, permission_overwrites: canales[id] } : null) });
globalThis.setInterval = intervalo;
const suyos = (id) => db.prepare('SELECT channel_id FROM channel_members WHERE user_id = ? ORDER BY channel_id').all(id).map((r) => r.channel_id);

test('una cuenta nueva ya tiene los canales cuando termina de conectarse; despues, como siempre, un segundo mas tarde', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  accesos.onDispatch('GUILD_CREATE', { id: GUILD, owner_id: '999', roles: [{ id: GUILD, permissions: String(VIEW | SEND) }] });
  conectar({ user: { id: 1 } });
  assert.deepEqual(suyos(1), [10, 11]); // (nunca el de administracion)
  // la segunda vez no se adelanta: si perdio un canal, lo que ya se sabe de ella se revisa como hasta ahora
  db.prepare("INSERT INTO channels (id, name, code, discord_channel_id) VALUES (13, 'd13', 'c13', 'd13')").run(); canales.d13 = [];
  conectar({ user: { id: 1 } });
  assert.deepEqual(suyos(1), [10, 11]);
  t.mock.timers.tick(1000);
  assert.deepEqual(suyos(1), [10, 11, 13]);
});

test('los invitados y los administradores, igual que antes', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  conectar({ user: { id: 2 } });
  conectar({ user: { id: 3, isAdmin: true } });
  conectar({}); // (sin cuenta)
  t.mock.timers.tick(1500);
  assert.deepEqual(suyos(2), []);
  assert.deepEqual(suyos(3), []);
  assert.deepEqual(avisos, []);
});
