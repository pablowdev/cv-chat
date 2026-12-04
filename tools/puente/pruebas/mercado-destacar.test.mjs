// Destacar una publicacion del Marketplace (mercado.js, desde el 1/12/2026): 30 monedas, 7 dias, sale primero en el
// orden de siempre (no en "mas barato" ni "mas caro"); se suma al final; solo la propia y activa; sin monedas no.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const monedas = require('../monedas.js');
const mercado = require('../mercado.js');
const db = baseDePrueba();
cuenta(db, 1, 'ana'); cuenta(db, 2, 'beto');
monedas.setup({ db, log() {}, warn() {} });
mercado.setup({ db, io: null, log() {}, warn() {} });
const DIA = 864e5, ahora = Date.now();
const publicar = (u, titulo, precio, hace) => db.prepare(`INSERT INTO puente_mercado (user_id, tipo, titulo, descripcion, precio, moneda, zona, fotos, creado, renovado)
  VALUES (?, 'producto', ?, '', ?, 'ARS', 'CABA', '[]', ?, ?)`).run(u, titulo, precio, ahora - hace, ahora - hace).lastInsertRowid;
const vieja = publicar(1, 'Bici vieja', 100, 5 * DIA), nueva = publicar(2, 'Mesa nueva', 50, DIA), vencida = publicar(1, 'Silla', 10, 100 * DIA); // (mas de 90 dias sin renovar: vencida)
async function pedir(uid, metodo, ruta, cuerpo) {
  let salida = null;
  const h = { sessionUser: () => ({ id: uid, username: 'u' + uid }), readJson: async () => cuerpo, json: (res, code, body) => { salida = { code, body }; return true; } };
  await mercado.handle({ method: metodo }, {}, ruta.split('?')[0], new URL('http://x' + ruta), h);
  return salida;
}
const titulos = async (q = '') => (await pedir(1, 'GET', '/puente/api/mercado/lista' + q)).body.items.map((i) => i.titulo);

test('sin monedas no se destaca; con 30, si: sale primero 7 dias', async () => {
  assert.deepEqual(await titulos(), ['Mesa nueva', 'Bici vieja'], 'antes: la mas nueva primero');
  assert.equal((await pedir(1, 'POST', '/puente/api/mercado/destacar', { id: vieja })).code, 400, 'sin monedas no');
  monedas.dar(1, 100, { tipo: 'prueba', origen: 'admin' });
  const r = await pedir(1, 'POST', '/puente/api/mercado/destacar', { id: vieja });
  assert.equal(r.code, 200);
  assert.equal(r.body.saldo, 70);
  assert.ok(Math.abs(r.body.hasta - (Date.now() + 7 * DIA)) < 60e3);
  assert.deepEqual(await titulos(), ['Bici vieja', 'Mesa nueva'], 'la destacada primero');
  const tarjeta = (await pedir(2, 'GET', '/puente/api/mercado/lista')).body.items.find((i) => i.titulo === 'Bici vieja');
  assert.equal(tarjeta.destacada, true, 'los demas la ven destacada');
  assert.deepEqual(await titulos('?orden=barato'), ['Mesa nueva', 'Bici vieja'], 'ordenado por precio, no cambia');
});

test('destacar de nuevo suma 7 dias al final', async () => {
  const antes = db.prepare('SELECT destacada_hasta h FROM puente_mercado WHERE id = ?').get(vieja).h;
  const r = await pedir(1, 'POST', '/puente/api/mercado/destacar', { id: vieja });
  assert.equal(r.body.hasta, antes + 7 * DIA);
  assert.equal(monedas.saldo(1), 40);
});

test('solo la propia, y activa', async () => {
  assert.equal((await pedir(2, 'POST', '/puente/api/mercado/destacar', { id: vieja })).code, 404, 'la de otro no');
  assert.equal((await pedir(1, 'POST', '/puente/api/mercado/destacar', { id: vencida })).code, 400, 'una vencida no');
  assert.equal(monedas.saldo(1), 40, 'no se cobro nada');
});

test('cuando pasan los 7 dias deja de salir primero', async () => {
  db.prepare('UPDATE puente_mercado SET destacada_hasta = ? WHERE id = ?').run(Date.now() - 1000, vieja);
  assert.deepEqual(await titulos(), ['Mesa nueva', 'Bici vieja']);
});
