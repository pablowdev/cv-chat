// Si hay alguien en algun juego (club.js hayJugando): el que traduce el foro trabaja solo cuando no hay nadie.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba } from './base-de-prueba.mjs';

process.env.CS16_SECRETO = 'clave-de-prueba-de-mas-de-24-letras';
process.env.BACITY_SECRETO = 'otra-clave-de-prueba-de-mas-de-24';
const require = createRequire(import.meta.url);
const club = require('../club.js');
const db = baseDePrueba();
let cstrike = { webPlayers: 0, conectados: [] }, ciudad = { jugadores: 0 };
globalThis.fetch = async (u) => { const r = String(u).includes('/interno/estado') ? ciudad : cstrike; if (!r) throw new Error('no contesta'); return { ok: true, json: async () => r }; };
mock.timers.enable({ apis: ['Date'], now: Date.now() });
const pasaUnRato = () => mock.timers.tick(20e3); // (lo que dicen los juegos se guarda 15 segundos)

test('nadie en ningun juego', async () => { assert.equal(await club.hayJugando(db), false); });
test('alguien entrando al CV Strike ya cuenta, aunque todavia no se sepa quien es', async () => {
  pasaUnRato(); cstrike = { webPlayers: 1, conectados: [] };
  assert.equal(await club.hayJugando(db), true);
});
test('un juego caido no cuenta, y el otro se sigue mirando', async () => {
  pasaUnRato(); cstrike = null;
  assert.equal(await club.hayJugando(db), false);
  pasaUnRato(); ciudad = { jugadores: 2, nombres: [] };
  assert.equal(await club.hayJugando(db), true);
});
test('una partida de mesa cuenta hasta 6 minutos despues de la ultima jugada', async () => {
  pasaUnRato(); cstrike = { webPlayers: 0, conectados: [] }; ciudad = { jugadores: 0 };
  // (un juego de mentira: los de verdad viven en sus repos)
  require('../juegos-registro.js').conChat = () => [{ ficha: { id: 'dados', nombre: 'Dados' }, chat: { mesas: 'puente_dados_mesas', detalle: () => '' } }];
  db.exec('CREATE TABLE puente_dados_mesas (id TEXT PRIMARY KEY, estado TEXT, actualizado INTEGER)');
  const ahora = Date.now(), jugando = () => require('../portada.js').mesas(db).porJuego.dados.jugando;
  db.prepare('INSERT INTO puente_dados_mesas VALUES (?, ?, ?)').run('m1', JSON.stringify({ id: 'm1', estado: 'jugando', jugadores: [1, 2], inicio: ahora, log: [{ t: ahora }] }), ahora);
  assert.equal(await club.hayJugando(db), true);
  mock.timers.tick(7 * 60e3);
  assert.equal(await club.hayJugando(db), false);
  assert.equal(jugando(), 1); // (en la portada y en "Ahora en el club" sigue figurando la media hora de siempre)
  mock.timers.tick(24 * 60e3);
  assert.equal(jugando(), 0);
});
