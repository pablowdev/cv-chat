// /puente/arranque.js (arranque.js): lo primero que corre en las paginas del chat, con la llave de la conexion en vivo
// (llave.js). Su nombre viejo, /puente/tema-fijo.js, lo siguen cargando paginas de otros dominios (CV Worms y CV Hotel)
// para traer la llave antes de socket.io: el 18/12/2026, al salir tema-fijo.js (etapa 3l), esa direccion dejo de
// servirse unas horas y esas paginas no podian conectarse al chat.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { baseDePrueba } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
process.env.PUENTE_TEMA_FIJO = '1';
const llave = require('../llave.js');
const arranque = require('../arranque.js');

test('se sirve con su nombre y con el viejo, /puente/tema-fijo.js (CV Worms y CV Hotel)', () => {
  assert.ok(arranque.RUTAS.includes('/puente/arranque.js'));
  assert.ok(arranque.RUTAS.includes('/puente/tema-fijo.js'));
  const vincular = readFileSync(new URL('../vincular.js', import.meta.url), 'utf8');
  assert.ok(vincular.includes("arranque.RUTAS.includes(p) && req.method === 'GET'"), 'vincular.js las atiende a las dos');
});

test('trae la llave de la conexion en vivo', () => {
  const db = baseDePrueba();
  llave.setup({ db, io: {}, log() {}, appName: () => 'CV Chat', publicUrl: 'https://chat.ejemplo.club' });
  const { valor } = db.prepare('SELECT valor FROM puente_llave WHERE id = 1').get();
  assert.ok(arranque.script().includes(JSON.stringify(valor)));
});
