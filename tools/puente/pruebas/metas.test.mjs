// Las Metas del club (metas.js): aportar gasta CV Coins (con mínimo, tope por cuenta y solo lo que falta), una meta se
// cumple al llegar, y si vence o se cierra cada uno recupera lo suyo, una sola vez. Cuentas de menos de 5 días e
// invitados no aportan. Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const monedas = require('../monedas.js');
const metas = require('../metas.js');
const { aportar, crear, devolver, vencer, lista, puede, MINIMO } = metas._test;
const db = baseDePrueba();
db.exec('ALTER TABLE users ADD COLUMN created_at TEXT');
const vieja = '2026-01-01 00:00:00';
for (let i = 1; i <= 6; i++) cuenta(db, i, 'persona' + i);
cuenta(db, 7, 'nueva'); cuenta(db, 8, 'invitado', { invitado: true }); cuenta(db, 9, 'admin', { admin: true });
db.prepare('UPDATE users SET created_at = ?').run(vieja);
db.prepare("UPDATE users SET created_at = datetime('now') WHERE id = 7").run();
monedas.setup({ db, log() {}, warn() {} }); // (arranca tambien las metas)
const op = { tipo: 'prueba', origen: 'chat' };
for (let i = 1; i <= 7; i++) monedas.dar(i, 1000, op);

test('crear: con nombre, de 100 a 100.000 y de 1 a 60 días; el tope por cuenta, un cuarto si no se dice', () => {
  assert.equal(crear(9, { titulo: 'x', objetivo: 500, dias: 7 }).ok, false);
  assert.equal(crear(9, { titulo: 'Torneo', objetivo: 50, dias: 7 }).ok, false);
  assert.equal(crear(9, { titulo: 'Torneo', objetivo: 500, dias: 90 }).ok, false);
  const r = crear(9, { titulo: 'Copa del club', premio: 'un torneo especial', objetivo: 1000, dias: 7, avisar: false });
  assert.equal(r.ok, true);
  const m = lista(0, true).find((x) => x.id === r.id);
  assert.equal(m.tope, 250);
  assert.equal(m.estado, 'abierta');
});

test('aportar: gasta lo aportado, con mínimo y tope por cuenta; nadie ve lo de otro', () => {
  const id = lista(0, true)[0].id;
  assert.equal(aportar(1, id, 5).ok, false); // (menos del mínimo)
  const antes = monedas.saldo(1);
  assert.deepEqual({ ...aportar(1, id, 100), saldo: undefined }, { ok: true, puesto: 100, saldo: undefined, cumplida: false });
  assert.equal(monedas.saldo(1), antes - 100);
  const r = aportar(1, id, 500); // (le quedan 150 de tope)
  assert.equal(r.puesto, 150);
  assert.match(aportar(1, id, 10).error, /lo máximo por cuenta/);
  const mia = lista(2, false).find((x) => x.id === id);
  assert.equal(mia.tuyo, 0);
  assert.equal(mia.juntado, 250);
  assert.equal(mia.personas, 1);
});

test('sin CV Coins suficientes no queda nada a medias', () => {
  const id = lista(0, true)[0].id;
  monedas.cobrar(6, monedas.saldo(6) - 20, op);
  const r = aportar(6, id, 100);
  assert.equal(r.ok, false);
  assert.match(r.error, /No te alcanzan/);
  assert.equal(monedas.saldo(6), 20);
  assert.equal(lista(6, false).find((x) => x.id === id).tuyo, 0);
});

test('cuentas de menos de 5 días e invitados no aportan', () => {
  assert.equal(puede(7).puede, false);
  assert.equal(puede(8).puede, false);
  assert.equal(puede(2).puede, true);
});

test('al llegar se cumple: se toma solo lo que falta y ya no se puede aportar', () => {
  const id = lista(0, true)[0].id;
  for (const u of [2, 3, 4]) assert.equal(aportar(u, id, 250).ok, true);
  const r = aportar(5, id, 250); // (faltan 0... ya estaba en 1000)
  assert.equal(r.ok, false);
  const m = lista(0, true).find((x) => x.id === id);
  assert.equal(m.juntado, 1000);
  assert.equal(m.estado, 'cumplida');
  assert.equal(metas.paraEntregar().length, 1);
  assert.deepEqual(monedas.revisar(), []);
});

test('vencida o cerrada: a cada uno se le devuelve lo suyo, una vez', () => {
  const r = crear(9, { titulo: 'Pack de emojis', objetivo: 800, dias: 3, avisar: false });
  aportar(2, r.id, 100); aportar(2, r.id, 50); aportar(3, r.id, 80);
  const s2 = monedas.saldo(2), s3 = monedas.saldo(3);
  db.prepare('UPDATE puente_metas SET hasta = ? WHERE id = ?').run(Date.now() - 1000, r.id);
  vencer();
  assert.equal(monedas.saldo(2), s2 + 150);
  assert.equal(monedas.saldo(3), s3 + 80);
  assert.equal(lista(0, true).find((x) => x.id === r.id).estado, 'vencida');
  vencer(); // (una sola vez)
  assert.equal(monedas.saldo(2), s2 + 150);
  const c = crear(9, { titulo: 'Otra', objetivo: 300, dias: 3, avisar: false });
  aportar(4, c.id, 60);
  const s4 = monedas.saldo(4);
  devolver(lista(0, true).find((x) => x.id === c.id) && db.prepare('SELECT * FROM puente_metas WHERE id = ?').get(c.id), 'cerrada');
  assert.equal(monedas.saldo(4), s4 + 60);
  assert.deepEqual(monedas.revisar(), []);
});

test('lo aportado cuenta como gastado y la devolución no es plata nueva (el regulador no la toca)', () => {
  const R = require('../regulador.js');
  assert.equal(R.exento('meta-devolucion'), true);
  assert.equal(MINIMO, 10);
});
