// CV Club (cvclub.js): pagar cobra 200 y da 30 dias (o los suma al final), sin monedas no se cobra nada, se renueva solo
// si alcanza y si no se apaga (la forma del avatar vuelve al circulo y queda guardada), los avisos de 3 y de 10 dias
// salen una sola vez y el mes gratis se da una sola vez.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const monedas = require('../monedas.js');
const cvclub = require('../cvclub.js');
const DIA = 864e5;
const db = baseDePrueba();
cuenta(db, 1, 'ana'); cuenta(db, 2, 'beto'); cuenta(db, 3, 'invitado', { invitado: true });
cuenta(db, 4, 'caro', { forma: 'square' }); cuenta(db, 5, 'dani'); cuenta(db, 6, 'eva');
monedas.setup({ db, log() {}, warn() {} });
// (los relojes de setup: el primer repaso a los 90 segundos y despues cada 10 minutos)
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
cvclub.setup({ db, io: null, log() {}, warn() {} });

const op = { tipo: 'prueba', origen: 'admin' };
const fila = (id) => db.prepare('SELECT * FROM puente_cvclub WHERE user_id = ?').get(id);
const cerca = (a, b) => Math.abs(a - b) < 60e3;
async function pedir(uid, metodo, ruta, cuerpo) {
  let salida = null;
  const h = { sessionUser: () => (uid ? { id: uid } : null), json: (res, code, body) => { salida = { code, body }; return true; }, readJson: async () => cuerpo };
  await cvclub.handle({ method: metodo }, { setHeader() {} }, ruta, null, h);
  return salida;
}

test('el mes gratis: a quien ya usaba el estilo, una sola vez', () => {
  const f = fila(4);
  assert.equal(f.gratis, 1);
  assert.equal(f.auto, 0);
  assert.ok(cerca(f.hasta, Date.now() + 30 * DIA));
  assert.equal(cvclub.estado(4).gratis, true);
  cvclub.setup({ db, io: null, log() {}, warn() {} });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM puente_cvclub').get().n, 1);
  assert.equal(fila(4).hasta, f.hasta);
});

test('pagar cobra 200 y da 30 dias; pagar de nuevo los suma al final', async () => {
  monedas.dar(1, 500, op);
  const a = await pedir(1, 'POST', '/puente/api/cvclub/pagar');
  assert.equal(a.code, 200);
  assert.equal(a.body.saldo, 300);
  assert.ok(cvclub.activo(1));
  assert.ok(cerca(fila(1).hasta, Date.now() + 30 * DIA));
  const hasta = fila(1).hasta;
  const b = await pedir(1, 'POST', '/puente/api/cvclub/pagar');
  assert.equal(b.body.saldo, 100);
  assert.equal(fila(1).hasta, hasta + 30 * DIA);
});

test('sin monedas no se cobra nada', async () => {
  const hasta = fila(1).hasta;
  const r = await pedir(1, 'POST', '/puente/api/cvclub/pagar');
  assert.equal(r.code, 400);
  assert.equal(r.body.falta, 100);
  assert.equal(monedas.saldo(1), 100);
  assert.equal(fila(1).hasta, hasta);
});

test('sin sesion no; los invitados tampoco', async () => {
  assert.equal((await pedir(null, 'GET', '/puente/api/cvclub')).code, 401);
  const r = await pedir(3, 'POST', '/puente/api/cvclub/pagar');
  assert.equal(r.code, 400);
  assert.equal(fila(3), undefined);
});

test('la renovacion automatica se puede apagar (si ya lo tenes)', async () => {
  assert.equal((await pedir(1, 'POST', '/puente/api/cvclub/auto', { auto: false })).body.auto, false);
  assert.equal(fila(1).auto, 0);
  assert.equal((await pedir(5, 'POST', '/puente/api/cvclub/auto', { auto: false })).code, 400);
});

test('al vencerse, se renueva solo si alcanza', () => {
  monedas.dar(2, 250, op);
  db.prepare('INSERT INTO puente_cvclub (user_id, hasta, auto, desde, gratis, actualizado) VALUES (2, ?, 1, ?, 0, ?)').run(Date.now() - 3600e3, Date.now() - 31 * DIA, Date.now());
  cvclub._revisar();
  assert.equal(monedas.saldo(2), 50);
  assert.ok(cvclub.activo(2));
  assert.ok(cerca(fila(2).hasta, Date.now() + 30 * DIA));
});

test('si no alcanza, se apaga y la forma del avatar vuelve al circulo (y queda guardada)', () => {
  db.prepare("UPDATE users SET avatar_shape = 'hexagon' WHERE id = 5").run();
  db.prepare('INSERT INTO puente_cvclub (user_id, hasta, auto, desde, gratis, actualizado) VALUES (5, ?, 1, ?, 0, ?)').run(Date.now() - 3600e3, Date.now() - 31 * DIA, Date.now());
  cvclub._revisar();
  assert.equal(cvclub.activo(5), false);
  assert.equal(fila(5).forma, 'hexagon');
  assert.equal(db.prepare('SELECT avatar_shape s FROM users WHERE id = 5').get().s, 'circle');
  assert.ok(fila(5).hasta < Date.now() - 7 * DIA);
  assert.deepEqual(cvclub.insignias(5), []);
  assert.equal(cvclub.insignias(2)[0][0], 'cvclub');
});

test('el aviso de 3 dias sale una sola vez', () => {
  db.prepare('UPDATE puente_cvclub SET hasta = ?, avisado = NULL WHERE user_id = 1').run(Date.now() + 2 * DIA);
  cvclub._revisar();
  const avisado = fila(1).avisado;
  assert.ok(avisado > 0);
  cvclub._revisar();
  assert.equal(fila(1).avisado, avisado);
});

test('a los del mes gratis, el aviso de 10 dias sale una sola vez', () => {
  db.prepare('UPDATE puente_cvclub SET hasta = ?, avisado10 = NULL WHERE user_id = 4').run(Date.now() + 8 * DIA);
  mock.timers.tick(90e3);
  const avisado = fila(4).avisado10;
  assert.ok(avisado > 0);
  mock.timers.tick(10 * 60e3);
  assert.equal(fila(4).avisado10, avisado);
  mock.timers.reset();
});

// El color del nombre por una semana (desde el 1/12/2026): 40 monedas, 7 dias, solo el color (solido)
const perfil = require('../perfil.js');
perfil.setup({ db, io: null, log() {}, warn() {} });
async function estilo(uid, cuerpo) {
  let salida = null;
  const h = { sessionUser: () => ({ id: uid, username: 'u' + uid }), json: (res, code, body) => { salida = { code, body }; return true; }, readJson: async () => cuerpo };
  await perfil.handle({ method: 'POST' }, {}, '/puente/api/perfil/estilo', null, h);
  return salida;
}

test('el color por una semana: cobra 40, dura 7 dias y se suma al final; sin monedas no', async () => {
  assert.equal((await pedir(6, 'POST', '/puente/api/cvclub/color')).code, 400, 'sin monedas no');
  assert.equal(cvclub.colorActivo(6), false);
  monedas.dar(6, 100, op);
  const a = await pedir(6, 'POST', '/puente/api/cvclub/color');
  assert.equal(a.code, 200);
  assert.equal(a.body.saldo, 60);
  assert.ok(cvclub.colorActivo(6));
  assert.ok(cerca(a.body.color.hasta, Date.now() + 7 * DIA));
  const b = await pedir(6, 'POST', '/puente/api/cvclub/color');
  assert.equal(b.body.saldo, 20);
  assert.equal(b.body.color.hasta, a.body.color.hasta + 7 * DIA);
  assert.equal(cvclub.activo(6), false, 'no es CV Club');
});

test('con el color por una semana se guarda y se ve solo el color; lo demas sigue siendo de CV Club', async () => {
  assert.equal((await estilo(6, { color: '#ff8800', color2: '#00ff88' })).code, 403, 'el degradé no');
  assert.equal((await estilo(6, { color: null, fuente: 'pixel' })).code, 403, 'la fuente no');
  assert.equal((await estilo(6, { color: '#ff8800', color2: null, fuente: null, tema1: null, tema2: null })).code, 200);
  assert.deepEqual({ ...perfil.all()[6] }, { c: '#ff8800' });
  assert.equal((await estilo(5, { color: '#ff8800' })).code, 403, 'sin la semana paga, no');
});

test('al terminar la semana, el color deja de verse', () => {
  db.prepare('UPDATE puente_color_semana SET hasta = ? WHERE user_id = 6').run(Date.now() - 1000);
  cvclub._revisar();
  assert.equal(cvclub.colorActivo(6), false);
  assert.equal(perfil.all()[6], undefined);
  assert.ok(db.prepare('SELECT fin FROM puente_color_semana WHERE user_id = 6').get().fin > 0);
});

test('regalar CV Club o color semanal cobra al remitente y acredita al destinatario', async () => {
  monedas.dar(1, 300, op);
  assert.equal((await pedir(1, 'POST', '/puente/api/cvclub/regalar', { para: 1, que: 'cvclub' })).code, 400, 'a uno mismo no');
  assert.equal((await pedir(1, 'POST', '/puente/api/cvclub/regalar', { para: 3, que: 'cvclub' })).code, 400, 'a un invitado no');
  const r1 = await pedir(1, 'POST', '/puente/api/cvclub/regalar', { para: 5, que: 'cvclub' });
  assert.equal(r1.code, 200);
  assert.equal(cvclub.activo(5), true);
  assert.equal(fila(5).auto, 0, 'el regalo no prende renovacion automatica');
  const r2 = await pedir(1, 'POST', '/puente/api/cvclub/regalar', { para: 6, que: 'color' });
  assert.equal(r2.code, 200);
  assert.equal(cvclub.colorActivo(6), true);
  });
