// Monedas (monedas.js): el saldo nunca queda negativo, nada se paga dos veces, el saldo es la suma de los movimientos,
// un error en el medio no deja nada a medias, los invitados no tienen monedas y los pedidos raros se rechazan.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const monedas = require('../monedas.js');
const db = baseDePrueba();
cuenta(db, 1, 'ana'); cuenta(db, 2, 'beto'); cuenta(db, 3, 'invitado', { invitado: true });
monedas.setup({ db, log() {}, warn() {} });
const op = (extra = {}) => ({ tipo: 'prueba', origen: 'chat', ...extra });

test('dar suma y anota el movimiento', () => {
  assert.deepEqual(monedas.dar(1, 50, op({ detalle: 'bienvenida' })), { ok: true, saldo: 50, repetido: false });
  assert.equal(monedas.saldo(1), 50);
  const [m] = monedas.movimientos(1);
  assert.equal(m.delta, 50);
  assert.equal(m.saldo, 50);
  assert.equal(m.detalle, 'bienvenida');
});

test('con la misma clave no se paga dos veces', () => {
  assert.equal(monedas.dar(2, 30, op({ clave: 'premio:2:x' })).repetido, false);
  assert.equal(monedas.dar(2, 30, op({ clave: 'premio:2:x' })).repetido, true);
  assert.equal(monedas.saldo(2), 30);
  assert.equal(monedas.movimientos(2).length, 1);
});

test('cobrar no deja el saldo negativo y dice cuanto falta', () => {
  const antes = monedas.saldo(1), movs = monedas.movimientos(1, 200).length;
  const r = monedas.cobrar(1, antes + 20, op());
  assert.equal(r.ok, false);
  assert.equal(r.falta, 20);
  assert.equal(monedas.saldo(1), antes);
  assert.equal(monedas.movimientos(1, 200).length, movs);
  assert.deepEqual(monedas.cobrar(1, antes, op()), { ok: true, saldo: 0, repetido: false });
});

test('los invitados y las cuentas que no existen no tienen monedas', () => {
  assert.equal(monedas.dar(3, 10, op()).error, 'invitado');
  assert.equal(monedas.dar(99, 10, op()).error, 'cuenta');
  assert.equal(monedas.saldo(3), 0);
});

test('se rechazan cantidades, lugares, tipos y claves raros', () => {
  for (const n of [0, -5, 1.5, 100001, NaN, '10']) assert.equal(monedas.dar(1, n, op()).error, 'cantidad', String(n));
  assert.equal(monedas.cobrar(1, -5, op()).error, 'cantidad');
  assert.equal(monedas.dar(1, 5, op({ origen: 'otro' })).error, 'origen');
  assert.equal(monedas.dar(1, 5, { origen: 'chat' }).error, 'tipo');
  assert.equal(monedas.dar(1, 5, op({ tipo: 'Con Espacios' })).error, 'tipo');
  assert.equal(monedas.dar(1, 5, op({ clave: 'con espacio' })).error, 'clave');
  assert.equal(monedas.dar('x', 5, op()).error, 'cuenta');
  assert.equal(monedas.saldo(1), 0);
});

test('el detalle se guarda sin caracteres de control y cortado', () => {
  monedas.dar(2, 1, op({ detalle: 'hola\nmundo\u0000' + 'x'.repeat(300) }));
  const [m] = monedas.movimientos(2);
  assert.ok(!/[\u0000-\u001f]/.test(m.detalle));
  assert.equal(m.detalle.length, 160);
});

test('el saldo de cada cuenta es la suma de sus movimientos', () => {
  for (let i = 0; i < 20; i++) { monedas.dar(2, 7, op()); monedas.cobrar(2, 3, op()); }
  assert.deepEqual(monedas.revisar(), []);
  assert.equal(monedas.saldo(2), db.prepare('SELECT SUM(delta) s FROM puente_monedas_mov WHERE user_id = 2').get().s);
});

test('un error en el medio no deja nada a medias', () => {
  const antes = monedas.saldo(2);
  db.exec("CREATE TRIGGER falla BEFORE INSERT ON puente_monedas_mov BEGIN SELECT RAISE(ABORT, 'falla de prueba'); END");
  const r = monedas.dar(2, 10, op());
  db.exec('DROP TRIGGER falla');
  assert.deepEqual(r, { ok: false, error: 'interno' });
  assert.equal(monedas.saldo(2), antes);
  assert.deepEqual(monedas.revisar(), []);
});

test('modo: sombra hasta el lanzamiento, despues activo', () => {
  assert.equal(monedas.modo(), 'sombra');
  db.prepare("INSERT INTO server_settings (key, value) VALUES ('puente_monedas_modo', 'activo')").run();
  assert.equal(monedas.modo(), 'activo');
});
