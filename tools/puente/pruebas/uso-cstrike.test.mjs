// El tiempo jugado al Cstrike (uso.js, jugado()): lo cuenta el servidor con lo que dice el juego, tambien el de quien
// juega desde su propia pagina. No se cuenta dos veces, no cambia los pagos de CV Coins, y la fila de "Ahora en el club"
// sigue como estaba (club.js).
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const uso = require('../uso.js');
const monedas = require('../monedas.js');
const fuentes = require('../monedas-fuentes.js');
const club = require('../club.js');
const db = baseDePrueba();
db.exec(`ALTER TABLE users ADD COLUMN status TEXT DEFAULT 'online';
  CREATE TABLE puente_activos (dia TEXT NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY (dia, user_id)) WITHOUT ROWID;
  CREATE TABLE channels (id INTEGER PRIMARY KEY, is_dm INTEGER DEFAULT 0);
  CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER, content TEXT, reply_to INTEGER, created_at TEXT,
    imported_from TEXT, is_webhook INTEGER DEFAULT 0, type TEXT DEFAULT 'user');`);
for (const [i, n] of ['ana', 'beto', 'caro'].entries()) cuenta(db, i + 1, n);
const fallas = [];
uso.setup({ db, warn: (...a) => fallas.push(a.join(' ')) });
const hoy = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const seg = (u, s = 'j:cs16') => (db.prepare('SELECT seg FROM puente_uso WHERE dia = ? AND user_id = ? AND seccion = ?').get(hoy, u, s) || {}).seg || 0;

test('suma a cada cuenta lo que le dicen, y sale en las estadisticas', () => {
  uso.jugado('cs16', [1, 2], 15); uso.jugado('cs16', new Set([1]), 15);
  assert.equal(seg(1), 30); assert.equal(seg(2), 15);
  assert.equal(uso.entre(hoy, hoy).porSeccion.get('j:cs16'), 45);
});

test('lo que no es un tiempo o un juego no se anota', () => {
  for (const [j, s] of [['cs16', 0], ['cs16', -5], ['cs16', 'x'], ['cs16', NaN], ['CS 16', 15], ['', 15]]) uso.jugado(j, [3], s);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM puente_uso WHERE user_id = 3').get().n, 0);
  uso.jugado('cs16', [3], 99999); // (como mucho lo de un envio)
  assert.equal(seg(3), 150);
  assert.deepEqual(fallas, []);
});

test('el navegador no lo cuenta de nuevo: "j:cs16" que mande el chat se ignora', async () => {
  const antes = seg(1); let resp = null;
  await uso.handle({ method: 'POST' }, {}, '/puente/api/uso', null, { sessionUser: () => ({ id: 1 }), readJson: async () => ({ s: { 'j:cs16': 60, 'j:truco': 20 } }), json: (_r, c, d) => { resp = [c, d]; } });
  assert.deepEqual(resp, [200, { ok: true }]);
  assert.equal(seg(1), antes); assert.equal(seg(1, 'j:truco'), 20);
});

test('los pagos no cambian: jugar mucho al Cstrike no da el dia activo', async () => {
  monedas.setup({ db, log() {}, warn() {} }); fuentes.setup({ db, log() {}, warn() {}, sinReloj: true });
  const DIA = '2026-12-02', ini = Date.parse(DIA + 'T00:00:00Z') + 3 * 3600e3;
  await fuentes.ciclo(ini + 12 * 3600e3);
  const poner = db.prepare('INSERT INTO puente_uso (dia, user_id, seccion, seg) VALUES (?, ?, ?, ?)');
  poner.run(DIA, 1, 'j:cs16', 7200); poner.run(DIA, 1, 'dm', 300); // 2 horas de Cstrike y 5 minutos de chat: no
  poner.run(DIA, 2, 'j:cs16', 60); poner.run(DIA, 2, 'dm', 600);   // 10 minutos de chat: si, como siempre
  await fuentes.ciclo(ini + 24.5 * 3600e3);
  const pago = (u) => db.prepare('SELECT delta FROM puente_monedas_mov WHERE clave = ?').get(`dia:${u}:${DIA}`);
  assert.equal(pago(1), undefined); assert.equal(pago(2)?.delta, 10);
});

test('la fila de "Ahora en el club": quienes estan, los sin cuenta reconocida aparte y sin los que eligieron no aparecer', () => {
  db.prepare("UPDATE users SET status = 'invisible' WHERE id = 3").run(); db.prepare("UPDATE users SET avatar = '/a.png' WHERE id = 1").run();
  const c = (uid, nombre) => ({ uid, nombre });
  assert.equal(club._filaCs16(db, { map: 'de_dust2', webPlayers: 0, conectados: [] }), null);
  assert.equal(club._filaCs16(db, null), null);
  assert.equal(club._filaCs16(db, { webPlayers: 1, conectados: [c(3, 'caro')] }), null); // sola y sin aparecer: no hay fila
  const e = { map: 'cs_militia', webPlayers: 4, conectados: [c(1, 'ana'), c(2, 'beto'), c(3, 'caro')] }, quienes = [{ nombre: 'ana', foto: '/a.png' }, { nombre: 'beto', foto: null }];
  const antes = process.env.CS16_ABIERTO;
  try {
    // Solo con cuenta: el que todavia no tiene nombre no es un invitado, esta entrando (el juego dice quien es al terminar de cargar)
    process.env.CS16_ABIERTO = '0';
    assert.deepEqual(club._filaCs16(db, e), { gente: 3, invitados: 0, entrando: 1, quienes, mapa: 'cs_militia' });
    assert.deepEqual(club._filaCs16(db, { map: 'cs_assault', webPlayers: 1, conectados: [] }), { gente: 1, invitados: 0, entrando: 1, quienes: [], mapa: 'cs_assault' });
    process.env.CS16_ABIERTO = '1';
    assert.deepEqual(club._filaCs16(db, e), { gente: 3, invitados: 1, entrando: 0, quienes, mapa: 'cs_militia' });
  } finally { if (antes === undefined) delete process.env.CS16_ABIERTO; else process.env.CS16_ABIERTO = antes; }
});
