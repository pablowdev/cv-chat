// La app de Android publicada en Google Play (tester-play.js, 9/12/2026): mientras esta en prueba, el boton de Android
// de la web (/puente/android) lleva a /tester y la medalla de tester se gana; cuando la pagina publica de Play contesta
// 200, queda anotado para siempre, el boton lleva a Play, /puente/api/app-play lo dice y ya nadie gana la medalla.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
// (la medalla de tester se ganaba hasta el 1/1/2027: aca, sin fecha, para que la prueba no dependa del dia en que se corre)
process.env.PUENTE_TESTER_HASTA = '2100-01-01T00:00:00Z';
const tp = require('../tester-play.js');
const PLAY = 'https://play.google.com/store/apps/details?id=club.circulovicioso.chat';
const TESTER = 'https://circulovicioso.club/tester';

const db = baseDePrueba();
cuenta(db, 1, 'PabloW');
cuenta(db, 2, 'ucixge');
cuenta(db, 3, 'katango');
db.prepare('UPDATE users SET is_admin = 1 WHERE id = 1').run();
let conexion = null;
tp.setup({ db, io: { on: (ev, fn) => { if (ev === 'connection') conexion = fn; } }, warn() {} });

// Lo que contesta handle (como lo llama vincular.js)
async function pedir(ruta) {
  const u = new URL(ruta, 'https://chat.ejemplo.club');
  const res = { cab: {}, estado: 0, cuerpo: null, setHeader(k, v) { this.cab[k.toLowerCase()] = v; }, writeHead(s, h) { this.estado = s; for (const [k, v] of Object.entries(h || {})) this.cab[k.toLowerCase()] = v; }, end() {} };
  const h = { json: (r, s, o) => { r.estado = s; r.cuerpo = o; return true; }, sessionUser: () => null, readJson: async () => ({}) };
  const r = await tp.handle({ method: 'GET', headers: {} }, res, u.pathname, u, h);
  return { r, ...res };
}
// Que alguien abra la app de Play (el aviso "puente-tester-play" de su socket)
function abrirApp(id) {
  const eventos = {};
  conexion({ user: { id, isGuest: false }, on: (ev, fn) => { eventos[ev] = fn; } });
  eventos['puente-tester-play']({ de: 'cartel' });
}
const esTester = (id) => !!db.prepare('SELECT 1 FROM puente_testers_play WHERE user_id = ?').get(id);
const fetchAntes = globalThis.fetch;

test('en prueba: el boton de Android lleva a /tester (con su ?de=) y se gana la medalla', async () => {
  assert.equal(tp.publicada(), false);
  const a = await pedir('/puente/api/app-play');
  assert.equal(a.estado, 200);
  assert.deepEqual(a.cuerpo, { publicada: false, url: TESTER });
  assert.equal(a.cab['access-control-allow-origin'], '*', 'la web lo lee desde otro dominio');
  const b = await pedir('/puente/android?de=inicio');
  assert.equal(b.estado, 302);
  assert.equal(b.cab.location, TESTER + '?de=inicio');
  assert.equal((await pedir('/puente/android?de=%3Cx%3E')).cab.location, TESTER, 'un ?de= raro no pasa');
  assert.equal(await tp.handle({ method: 'GET', headers: {} }, {}, '/puente/otra', new URL('https://x/puente/otra'), {}), false, 'lo que no es suyo, no lo toca');
  abrirApp(2);
  assert.equal(esTester(2), true);
});

test('la pagina de Play todavia da 404 (o no contesta): sigue en prueba', async () => {
  globalThis.fetch = async () => ({ status: 404 });
  await tp._test.revisarPlay();
  assert.equal(tp.publicada(), false);
  globalThis.fetch = async () => { throw new Error('sin internet'); };
  await tp._test.revisarPlay();
  assert.equal(tp.publicada(), false);
});

test('cuando Play contesta 200: queda publicada para siempre, el boton va a Play y no hay mas medallas', async () => {
  let pedidos = 0;
  globalThis.fetch = async (url, op) => { pedidos++; assert.ok(String(url).startsWith(PLAY)); assert.equal(op.redirect, 'manual'); return { status: 200 }; };
  await tp._test.revisarPlay();
  assert.equal(tp.publicada(), true);
  assert.ok(db.prepare("SELECT 1 FROM puente_play_estado WHERE clave = 'publicada' AND valor = '1'").get(), 'anotada en la base');
  await tp._test.revisarPlay();
  assert.equal(pedidos, 1, 'ya publicada, no se pregunta mas');
  assert.deepEqual((await pedir('/puente/api/app-play')).cuerpo, { publicada: true, url: PLAY });
  assert.equal((await pedir('/puente/android?de=descargar')).cab.location, PLAY);
  abrirApp(3);
  assert.equal(esTester(3), false, 'con la app publicada ya no hay testers nuevos');
  abrirApp(2);
  assert.equal(esTester(2), true, 'los que ya eran testers lo siguen siendo');
  globalThis.fetch = fetchAntes;
});

test('PUENTE_PLAY_PUBLICADA lo fuerza (para probar)', () => {
  process.env.PUENTE_PLAY_PUBLICADA = '0';
  assert.equal(tp.publicada(), false);
  process.env.PUENTE_PLAY_PUBLICADA = '1';
  assert.equal(tp.publicada(), true);
  delete process.env.PUENTE_PLAY_PUBLICADA;
  assert.equal(tp.publicada(), true);
});
