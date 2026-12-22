// El foro viejo en "Mi cuenta" de la web (foro.js y cuenta.js): quien ya tiene lo suyo en su cuenta, y que la web y el
// foro sigan sabiendo quien es cada uno con la misma sesion (sacando el codigo del foro viejo, 22/12/2026)
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
process.env.FORO_URL = 'https://foro.ejemplo.club/';
const nada = () => {};
const db = baseDePrueba();
db.exec('ALTER TABLE users ADD COLUMN totp_enabled INTEGER DEFAULT 0; CREATE TABLE bans (user_id INTEGER)');
const foro = require('../foro.js');
let anotado = '';
foro.setup({ db, log: (t) => { anotado = t; } });
const C = require('../cuenta.js');
let desvinculados = [];
C.setup({
  db, log: nada, warn: (...a) => { throw new Error(a.join(' ')); }, publicUrl: 'https://chat.ejemplo.club',
  helpers: {
    json: (res, estado, d) => { res.estado = estado; res.d = d; return true; },
    send: (res, estado, tipo, cuerpo, cabeceras) => { res.estado = estado; res.cabeceras = cabeceras || {}; return true; },
    readJson: async (req) => req.cuerpo,
    sessionUser: () => null,
    discord: { on: () => true, info: () => null, start: (id, volver) => `https://discord.ejemplo/?volver=${volver}`, unlink: (id) => { desvinculados.push(id); } },
    foro,
  },
});
const respuesta = () => { const h = {}; return { h, getHeader: (k) => h[k], setHeader: (k, v) => { h[k] = v; } }; };
// Un pedido a la cuenta unica con la sesion de alguien, desde una pagina propia
async function pedir(id, metodo, ruta, o = {}) {
  let cookie = '';
  if (id) { const r = respuesta(); C.open({ headers: {} }, r, id); cookie = r.h['Set-Cookie'][0].split(';')[0]; }
  const res = respuesta(), u = new URL(ruta, 'https://chat.ejemplo.club');
  await C.handle({ method: metodo, headers: { cookie, origin: o.origen || 'https://ejemplo.club', 'content-type': 'application/json' }, cuerpo: o.cuerpo }, res, u.pathname, u);
  return res;
}

cuenta(db, 1, 'ana'); cuenta(db, 2, 'beto'); cuenta(db, 3, 'carla'); cuenta(db, 4, 'dani');
db.prepare('INSERT INTO puente_foro (haven_user_id, foro_user_id, foro_username) VALUES (?, ?, ?)').run(1, 10, 'AnaForo');
db.prepare('INSERT INTO puente_foro (haven_user_id, foro_user_id, foro_username) VALUES (?, ?, ?)').run(4, 40, 'DaniForo');

test('en una instalacion sin foro viejo no falla: solo cuenta la union de siempre', () => {
  assert.deepEqual(foro.info(1), { usuario: 'AnaForo', nombre: 'AnaForo' });
  assert.equal(foro.info(3), null);
});

test('la cuenta del foro viejo de cada uno: unida a mano, sumada por su mail, o ninguna', () => {
  db.exec('CREATE TABLE foro_viejo_personas (userid INTEGER PRIMARY KEY, usuario TEXT, nombre TEXT, email TEXT, avatar TEXT, haven_user_id INTEGER)');
  const persona = db.prepare('INSERT INTO foro_viejo_personas (userid, usuario, nombre, haven_user_id) VALUES (?, ?, ?, ?)');
  persona.run(10, 'AnaForo', 'Ana del Foro', 1);
  persona.run(20, 'BetoForo', null, 2);
  persona.run(30, 'otra', 'Otra persona', null);
  assert.deepEqual(foro.info(1), { usuario: 'AnaForo', nombre: 'Ana del Foro' });
  assert.deepEqual(foro.info(2), { usuario: 'BetoForo', nombre: 'BetoForo' }); // (sin fila en puente_foro)
  assert.equal(foro.info(3), null);
  assert.deepEqual(foro.info(4), { usuario: 'DaniForo', nombre: 'DaniForo' }); // (sin fila en foro_viejo_personas)
});

test('al arrancar dice "listo" con el nombre de siempre (desplegar.mjs compara los modulos de antes y despues)', () => {
  assert.match(anotado, /^cuentas del foro: listo/);
});

test('"Mi cuenta": lo del foro viejo si lo tiene; Discord es lo unico que se conecta', async () => {
  const ana = await pedir(1, 'GET', '/puente/api/cuenta/perfil');
  assert.equal(ana.estado, 200);
  assert.deepEqual(ana.d.foro, { usuario: 'AnaForo', nombre: 'Ana del Foro' });
  assert.deepEqual(ana.d.disponible, { discord: true });
  const carla = await pedir(3, 'GET', '/puente/api/cuenta/perfil');
  assert.equal(carla.d.foro, null);
});

test('conectar o desconectar "foro" ya no existe; Discord sigue', async () => {
  for (const que of ['conectar', 'desconectar']) {
    assert.equal((await pedir(1, 'POST', '/puente/api/cuenta/' + que, { cuerpo: { con: 'foro' } })).estado, 400, que);
  }
  assert.equal(db.prepare('SELECT COUNT(*) n FROM puente_foro WHERE haven_user_id = 1').get().n, 1); // la union sigue
  const c = await pedir(1, 'POST', '/puente/api/cuenta/conectar', { cuerpo: { con: 'discord', volver: 'https://ejemplo.club/cuenta' } });
  assert.equal(c.d.url, 'https://discord.ejemplo/?volver=https://ejemplo.club/cuenta');
  assert.equal((await pedir(1, 'POST', '/puente/api/cuenta/desconectar', { cuerpo: { con: 'discord' } })).d.ok, true);
  assert.deepEqual(desvinculados, [1]);
});

test('el foro (FORO_URL) sigue preguntando quien es con la cookie de la cuenta; una pagina ajena no', async () => {
  assert.ok(C.origins().includes('https://foro.ejemplo.club'));
  const p = await pedir(2, 'GET', '/puente/api/cuenta/perfil', { origen: 'https://foro.ejemplo.club' });
  assert.equal(p.h['Access-Control-Allow-Origin'], 'https://foro.ejemplo.club');
  assert.equal(p.d.usuario, 'beto');
  const ajena = await pedir(2, 'GET', '/puente/api/cuenta/perfil', { origen: 'https://otro.club' });
  assert.equal(ajena.h['Access-Control-Allow-Origin'], undefined);
});

test('salir vuelve directo a la pagina propia, sin pasar por la salida del foro viejo', async () => {
  const r = await pedir(3, 'GET', '/puente/cuenta/salir?volver=' + encodeURIComponent('https://foro.ejemplo.club/tema/5'));
  assert.equal(r.estado, 302);
  assert.equal(r.cabeceras.Location, 'https://foro.ejemplo.club/tema/5');
  const mala = await pedir(3, 'GET', '/puente/cuenta/salir?volver=' + encodeURIComponent('https://otro.club/'));
  assert.equal(mala.cabeceras.Location, 'https://chat.ejemplo.club/');
});
