// El contador de miembros (estadisticas.js): con cada cuenta nueva solo cambia el nombre del canal, sin volver a mandar
// la lista de canales a todas las sesiones (con 40 conectadas trababa el chat ~1 s). Cuando un canal de Discord cambia
// de nombre, la lista va solo a quienes lo ven, de a una sesion por vuelta del hilo.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const est = require('../estadisticas.js');
const db = baseDePrueba();
db.exec(`CREATE TABLE channels (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, code TEXT, created_by INTEGER, topic TEXT, is_private INTEGER,
    read_only INTEGER, category TEXT, position INTEGER, discord_channel_id TEXT);
  CREATE TABLE channel_members (channel_id INTEGER, user_id INTEGER, PRIMARY KEY (channel_id, user_id));
  CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER);
  INSERT INTO channels (name, code, discord_channel_id) VALUES ('general', 'c-gen', '900'), ('tech', 'c-tech', '901');`);
for (let i = 1; i <= 3; i++) cuenta(db, i, 'persona' + i);

// Sesiones de mentira: a quien se le armo la lista y en que vuelta del hilo (vueltas sube en cada una)
const llamadas = [], enVuelta = [];
let vueltas = 0, girando = false;
const girar = () => { if (!girando) return; vueltas++; setImmediate(girar); };
const sesion = (id, salas) => {
  const s = { user: { id }, connected: true, rooms: new Set(salas), listeners: (ev) => (ev === 'get-channels' ? [() => { llamadas.push(id); enVuelta.push(vueltas); }] : []) };
  return s;
};
const sesiones = new Map([[1, sesion(1, ['c-gen'])], [2, sesion(2, ['c-gen', 'c-tech'])], [3, sesion(3, ['c-tech'])], [4, { user: { id: 4, isBot: true }, rooms: new Set(['c-gen']), listeners: () => [() => llamadas.push('bot')] }]]);
const emitidos = [];
const io = { of: () => ({ sockets: sesiones }), to: (sala) => ({ emit: (ev, d) => emitidos.push([sala, ev, d && d.name]) }) };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const contador = () => db.prepare("SELECT name FROM channels WHERE category LIKE '%STATS%'").get().name;

est.setup({ db, io, log() {}, warn() {} });

test('una cuenta nueva cambia el nombre del contador, sin mandar listas a nadie', async () => {
  assert.match(contador(), /-3$/);
  cuenta(db, 5, 'nueva');
  llamadas.length = 0;
  est.update();
  assert.match(contador(), /-4$/);
  assert.ok(emitidos.some(([, ev, name]) => ev === 'channel-renamed' && /-4$/.test(name)), 'el aviso de nombre nuevo va igual');
  await esperar(700);
  assert.deepEqual(llamadas, [], 'ninguna lista');
});

test('un canal de Discord renombrado: la lista solo a quienes lo ven, sin bots, de a una por vuelta', async () => {
  llamadas.length = 0; enVuelta.length = 0;
  girando = true; girar();
  est.onDiscordChannelUpdate({ id: '901', name: 'tecnologia' });
  assert.equal(db.prepare("SELECT name FROM channels WHERE code = 'c-tech'").get().name, 'tecnologia');
  await esperar(650);
  girando = false;
  assert.deepEqual([...llamadas].sort(), [2, 3], 'solo las que estan en la sala del canal, sin el bot');
  assert.notEqual(enVuelta[0], enVuelta[1], 'cada lista en otra vuelta del hilo');
  assert.equal(est._test.pendientes(), 0);
});
