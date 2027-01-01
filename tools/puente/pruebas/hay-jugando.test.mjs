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
