// El dia activo (monedas-fuentes.js, desde el 1/12/2026): 10 monedas a quien ese dia mando 1 mensaje valido o uso
// CV Chat 10 minutos (sumando todo lo que uso); un mensaje que no vale, los privados y los invitados no cuentan, y no se
// paga dos veces.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const monedas = require('../monedas.js');
const fuentes = require('../monedas-fuentes.js');
const db = baseDePrueba();
db.exec(`CREATE TABLE channels (id INTEGER PRIMARY KEY, is_dm INTEGER DEFAULT 0);
  CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER, content TEXT, reply_to INTEGER, created_at TEXT,
    imported_from TEXT, is_webhook INTEGER DEFAULT 0, type TEXT DEFAULT 'user');
  CREATE TABLE puente_uso (dia TEXT NOT NULL, user_id INTEGER NOT NULL, seccion TEXT NOT NULL, seg INTEGER NOT NULL DEFAULT 0,
    visitas INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (dia, user_id, seccion)) WITHOUT ROWID;
  INSERT INTO channels (id, is_dm) VALUES (1, 0), (2, 1);`);
for (const [i, n] of ['ana', 'beto', 'caro', 'dani', 'eze'].entries()) cuenta(db, i + 1, n);
cuenta(db, 6, 'invitado', { invitado: true });
monedas.setup({ db, log() {}, warn() {} });
fuentes.setup({ db, log() {}, warn() {}, sinReloj: true });

const DIA = '2026-12-01', inicio = Date.parse(DIA + 'T00:00:00Z') + 3 * 3600e3; // (las 0 de Argentina)
const utc = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
let id = 0;
const mensaje = (u, texto, canal = 1) => { id++; db.prepare('INSERT INTO messages (id, channel_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)').run(id, canal, u, texto, utc(inicio + 13 * 3600e3 + id * 10e3)); };
const uso = (u, seccion, seg) => db.prepare('INSERT INTO puente_uso (dia, user_id, seccion, seg) VALUES (?, ?, ?, ?)').run(DIA, u, seccion, seg);
const pago = (u) => db.prepare('SELECT delta FROM puente_monedas_mov WHERE clave = ?').get(`dia:${u}:${DIA}`);

test('el dia activo paga 10 con 1 mensaje o con 10 minutos de uso', async () => {
  await fuentes.ciclo(inicio + 12 * 3600e3); // (el primer ciclo solo anota desde cuando)
  mensaje(1, 'hola a todos');                 // 1 mensaje valido
  mensaje(2, 'ok');                           // no vale (corto)...
  uso(2, 'j:hotel', 300); uso(2, 'c:general', 300); // ...pero usó 10 minutos, en dos lugares
  uso(3, 'c:general', 600);                   // 10 minutos en un canal
  uso(4, 'c:general', 300); uso(4, 'j:truco', 290); // 9 minutos y 50 segundos: no
  mensaje(5, 'un mensaje privado', 2);        // los privados no cuentan
  mensaje(6, 'soy un invitado'); uso(6, 'c:general', 900); // los invitados no cobran
  await fuentes.ciclo(inicio + 24.5 * 3600e3); // (el dia ya termino: se liquida)
  for (const u of [1, 2, 3]) assert.equal(pago(u)?.delta, 10, 'cuenta ' + u);
  for (const u of [4, 5, 6]) assert.equal(pago(u), undefined, 'cuenta ' + u);
});

test('no se paga dos veces aunque el ciclo corra de nuevo', async () => {
  await fuentes.ciclo(inicio + 25 * 3600e3);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM puente_monedas_mov WHERE tipo = 'dia-activo'").get().n, 3);
  assert.deepEqual(monedas.revisar(), []);
});
