// Las cuentas de revision de las tiendas (revisores.js): solo las de la lista, nunca un administrador, sin archivo no
// hay ninguna, y la lista se vuelve a leer cuando cambia.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const archivo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'revisores-')), 'puente-revisores.txt');
process.env.PUENTE_REVISORES_ARCHIVO = archivo;
const require = createRequire(import.meta.url);
const revisores = require('../revisores.js');
const db = baseDePrueba();
cuenta(db, 1, 'RevisorPlay');
cuenta(db, 2, 'jefe');
db.prepare('UPDATE users SET is_admin = 1 WHERE id = 2').run();
cuenta(db, 3, 'comun');

const escribir = (texto, ms) => { fs.writeFileSync(archivo, texto); const t = new Date(ms); fs.utimesSync(archivo, t, t); };

test('sin el archivo no hay cuentas de revision', () => {
  assert.equal(revisores.esRevisor(db, 1), false);
  assert.equal(revisores.esRevisor(db, 3), false);
});

test('una cuenta comun de la lista si (sin importar mayusculas ni comentarios)', () => {
  escribir('# cuentas de revision\nrevisorplay\n\n', 1_700_000_000_000);
  assert.equal(revisores.esRevisor(db, 1), true);
  assert.equal(revisores.esRevisor(db, 3), false);
  assert.equal(revisores.esRevisor(db, 99), false);
});

test('un administrador nunca, aunque este en la lista', () => {
  escribir('revisorplay\njefe\n', 1_700_000_100_000);
  assert.equal(revisores.esRevisor(db, 2), false);
  assert.equal(revisores.esRevisor(db, 1), true);
});

test('la lista se vuelve a leer cuando cambia, y sin archivo vuelve a no haber ninguna', () => {
  escribir('comun\n', 1_700_000_200_000);
  assert.equal(revisores.esRevisor(db, 3), true);
  assert.equal(revisores.esRevisor(db, 1), false);
  fs.unlinkSync(archivo);
  assert.equal(revisores.esRevisor(db, 3), false);
});

test('sin base o con un id raro no rompe', () => {
  escribir('revisorplay\n', 1_700_000_300_000);
  assert.equal(revisores.esRevisor(null, 1), false);
  assert.equal(revisores.esRevisor(db, 'x'), false);
});
