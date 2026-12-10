// El panel de la economía (economia-publica.js): las cuentas cierran, nada de nadie en particular (un renglón de menos de
// 5 cuentas va a "Otros"; "lo que pasó" pide 3 o más de 2 o más cuentas), lo en vivo va con 5 minutos de demora, las
// devoluciones no son monedas nuevas, Gini y la curva de Lorenz, "tu semana" y las ganancias raras.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const monedas = require('../monedas.js');
const E = require('../economia-publica.js');
const { flujo, reparto, enVivo, grupoDe } = E._test;
const db = baseDePrueba();
db.exec('ALTER TABLE users ADD COLUMN created_at TEXT');
for (let i = 1; i <= 60; i++) cuenta(db, i, 'persona' + i);
db.prepare("UPDATE users SET created_at = '2026-01-01 00:00:00'").run();
db.prepare("UPDATE users SET created_at = datetime('now') WHERE id = 60").run();
monedas.setup({ db, log() {}, warn() {} });
E.usar(db);
const ahora = Date.now();
const mov = (u, delta, tipo, origen, hace) => db.prepare('INSERT INTO puente_monedas_mov (user_id, delta, saldo, tipo, origen, t) VALUES (?, ?, 0, ?, ?, ?)').run(u, delta, tipo, origen, ahora - hace);

test('flujo: lo de un administrador no cuenta, las devoluciones descuentan lo gastado y lo de menos de 5 cuentas va a Otros', () => {
  const H = 3600e3;
  for (let u = 1; u <= 6; u++) mov(u, 10, 'dia-activo', 'chat', 2 * H);
  for (let u = 1; u <= 2; u++) mov(u, 50, 'partida-ganada', 'juegos', 2 * H); // (2 cuentas: a Otros)
  for (let u = 1; u <= 5; u++) mov(u, -20, 'torneo-inscripcion', 'juegos', 2 * H);
  mov(1, 20, 'torneo-devolucion', 'juegos', 2 * H);
  mov(1, 999, 'correccion', 'admin', 2 * H);
  const f = flujo(ahora - 3 * H, ahora);
  assert.equal(f.creadas, 60 + 100);
  assert.equal(f.gastadas, 100 - 20);
  assert.deepEqual(f.salen, [{ nombre: 'Charlando en CV Chat', n: 60 }, { nombre: 'Otros', n: 100 }]);
  assert.deepEqual(f.van, [{ nombre: 'Inscripción a torneos', n: 80 }]);
});

test('reparto: Gini, la curva de Lorenz y el 10% con más; con menos de 50 cuentas, sin partes', () => {
  const iguales = reparto(Array(100).fill(10));
  assert.equal(iguales.gini, 0);
  assert.deepEqual(iguales.lorenz[5], [0.5, 0.5]);
  assert.equal(iguales.top10, 10);
  const uno = reparto([...Array(99).fill(0), 100]);
  assert.equal(uno.gini, 0.99);
  assert.equal(uno.top10, 100);
  assert.equal(reparto(Array(20).fill(5)).lorenz, null);
});

test('en vivo: bloques de 5 minutos con 5 de demora, y lo que pasó solo con 3 o más de 2 o más cuentas', () => {
  const M = 60e3;
  for (const u of [1, 2, 3]) mov(u, -30, 'hotel-compra', 'hotel', 12 * M);
  for (let k = 0; k < 4; k++) mov(4, -40, 'color-semana', 'chat', 15 * M); // (4 de una sola cuenta: no)
  mov(5, -200, 'cvclub', 'chat', 1 * M); // (hace 1 minuto: todavía no se ve)
  const v = enVivo();
  assert.equal(v.bloques.length, 12);
  assert.ok(v.hasta <= Date.now() - 5 * M);
  assert.deepEqual(v.paso, [{ texto: 'compras en CV Hotel', n: 3 }]);
  const gastado = v.bloques.reduce((s, b) => s + b.gastadas, 0);
  assert.equal(gastado, 90 + 160);
  assert.equal(grupoDe('dia-activo')[0], 'dia');
});

test('tu semana: lo ganado por actividad, lo gastado y a cuántas cuentas superó (sin bienvenidas)', () => {
  monedas.dar(7, 100, { tipo: 'bienvenida', origen: 'sistema' });
  for (let u = 10; u <= 19; u++) mov(u, u, 'reacciones', 'chat', 3600e3);
  mov(7, 30, 'reacciones', 'chat', 3600e3);
  const s = E.tuSemana(7);
  assert.equal(s.ganado, 30);
  assert.ok(s.superaA >= 50);
  assert.equal(E.tuSemana(55).superaA, null); // (no ganó nada)
});

test('ganancias raras: mucho más que el 10% de arriba de su lugar, o una cuenta nueva que ya ganó mucho', () => {
  for (let u = 20; u <= 40; u++) mov(u, 20, 'dia-activo', 'chat', 2 * 864e5);
  mov(41, 2000, 'reacciones', 'chat', 2 * 864e5);
  mov(60, 250, 'partida-ganada', 'juegos', 864e5);
  const r = E.rarezas();
  const ids = r.map((x) => x.uid);
  assert.ok(ids.includes(41));
  assert.ok(ids.includes(60));
  assert.ok(!ids.includes(20));
});
