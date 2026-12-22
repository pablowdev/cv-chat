// Los nombres reservados (identidad.js): el historial de Discord se arma en tandas, devolviendo el hilo entre una y
// otra (antes era una consulta de ~1 s que trababa el chat cada 30 minutos), da lo mismo que la consulta de antes
// (MAX del nombre por persona, en el orden de SQLite) y con eso nadie se pone el nombre de otro.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const identidad = require('../identidad.js');
const db = baseDePrueba();
db.exec(`CREATE TABLE puente_vinculos (haven_user_id INTEGER, discord_user_id TEXT, discord_username TEXT, discord_global_name TEXT);
  CREATE TABLE messages (id INTEGER PRIMARY KEY, user_id INTEGER, webhook_username TEXT);
  CREATE TABLE puente_autores (message_id INTEGER PRIMARY KEY, discord_user_id TEXT NOT NULL);
  CREATE TABLE puente_bots (discord_user_id TEXT PRIMARY KEY);`);
cuenta(db, 1, 'ana');
cuenta(db, 2, 'beto');
cuenta(db, 3, 'discord-historial');
// [id del mensaje, id de Discord, nombre]: nombres que cambiaron (queda el mayor, como MAX), mensajes sin nombre,
// y uno con emoji contra uno con una letra alta del plano basico (JS y SQLite los ordenan distinto)
const historial = [
  [1, '100', 'Lucho'], [2, '100', 'Lucho'], [3, '200', 'Zeta'], [4, '200', 'Alfa'], [5, '300', null],
  [6, '300', 'Ñandú'], [7, '300', 'Nandu'], [8, '400', 'Emoji 😀'], [9, '400', 'Emoji ﬀ'], [10, '500', null],
  [11, '600', 'Marta'], [13, '600', 'Marta B'],
];
for (const [id, d, n] of historial) {
  db.prepare('INSERT INTO messages (id, user_id, webhook_username) VALUES (?, 3, ?)').run(id, n);
  db.prepare('INSERT INTO puente_autores (message_id, discord_user_id) VALUES (?, ?)').run(id, d);
}
db.prepare("INSERT INTO puente_autores (message_id, discord_user_id) VALUES (12, '700')").run(); // sin mensaje: no cuenta
const avisos = [];
identidad.setup({ db, io: { on() {} }, api: null, log() {}, warn: (...a) => avisos.push(a.join(' ')), getGuildId: () => null, tandaHistorial: 2 });

const comoAntes = () => new Map(db.prepare(`SELECT pa.discord_user_id d, MAX(m.webhook_username) n FROM puente_autores pa JOIN messages m ON m.id = pa.message_id
  WHERE m.webhook_username IS NOT NULL GROUP BY pa.discord_user_id`).all().map((r) => [String(r.d), r.n]));

test('el historial en tandas da lo mismo que la consulta de antes', async () => {
  await identidad._test.armarHistorial();
  assert.deepEqual(identidad._test.historial(), comoAntes());
  assert.equal(identidad._test.historial().get('400'), 'Emoji 😀', 'el orden de SQLite, no el de JS');
  assert.equal(identidad._test.historial().has('700'), false, 'un autor sin mensaje no cuenta');
  assert.deepEqual(avisos, []);
});

test('entre tanda y tanda el hilo queda libre', async () => {
  let corrio = false;
  const p = identidad._test.armarHistorial();
  assert.equal(identidad._test.armarHistorial(), p, 'dos pedidos juntos arman una sola vez');
  setImmediate(() => { corrio = true; });
  await p;
  assert.ok(corrio, 'algo mas corrio mientras se armaba');
});

test('nadie se pone el nombre de otro, y el propio si', async () => {
  await identidad._test.armarHistorial();
  identidad._test.build();
  const MSG = /es de otra persona/;
  assert.match(identidad.problem(2, 'Lucho'), MSG, 'un nombre del historial de Discord');
  assert.match(identidad.problem(2, 'L.u.c.h.0'), MSG, 'con signos y numeros por letras');
  assert.match(identidad.problem(2, 'Ana'), MSG, 'el de otra cuenta');
  assert.equal(identidad.problem(1, 'ana'), null, 'el propio');
  assert.equal(identidad.problem(2, 'Libre'), null, 'uno que no es de nadie');
  assert.match(identidad.problem(2, 'Zeta'), MSG, 'otro nombre del historial de Discord');
  assert.equal(identidad.problem(2, 'Alfa'), null, 'del historial queda un nombre por persona, como antes');
});

test('un mensaje nuevo del historial entra en la proxima vuelta', async () => {
  db.prepare("INSERT INTO messages (id, user_id, webhook_username) VALUES (20, 3, 'Zoilo')").run();
  db.prepare("INSERT INTO puente_autores (message_id, discord_user_id) VALUES (20, '800')").run();
  await identidad._test.armarHistorial();
  identidad._test.build();
  assert.deepEqual(identidad._test.historial(), comoAntes());
  assert.match(identidad.problem(2, 'Zoilo'), /es de otra persona/);
});
