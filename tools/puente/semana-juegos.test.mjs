// Los juegos en el resumen de la semana (semana-juegos.js) y el mensaje entero que arma logros.js
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

const require = createRequire(import.meta.url);
const S = require('./semana-juegos.js');

const LUNES = Date.parse('2026-12-07T03:00:00Z'), SIGUE = LUNES + 7 * 864e5; // la semana del 7 al 13, de Argentina
const HORA = 3600;

function base() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, display_name TEXT, is_guest INTEGER DEFAULT 0, status TEXT);
    CREATE TABLE puente_uso (dia TEXT, user_id INTEGER, seccion TEXT, seg INTEGER, visitas INTEGER DEFAULT 0);
    CREATE TABLE puente_torneos (sabado TEXT PRIMARY KEY, juego TEXT, estado TEXT, resultado TEXT);
    CREATE TABLE puente_elasto_tiempos (user_id INTEGER, nivel TEXT, tiempo_cs INTEGER, actualizado INTEGER);
    INSERT INTO users VALUES (1,'ana','Ana',0,'online'),(2,'beto','',0,'away'),(3,'caro','Caro',0,'online'),(4,'dani','Dani',0,'invisible'),
      (5,'eva','Eva',0,'online'),(6,'fede','Fede',0,'online'),(7,'invitado7','Invitado',1,'online');
  `);
  return db;
}
const juega = (db, dia, uid, juego, seg) => db.prepare('INSERT INTO puente_uso (dia, user_id, seccion, seg) VALUES (?, ?, ?, ?)').run(dia, uid, 'j:' + juego, seg);
const ficha = (id, nombre) => ({ id, nombre, estadisticas: [{ id, nombre }] });
const FICHAS = [ficha('pool', 'Pool'), ficha('truco', 'Truco'), ficha('elasto', 'Elastomania'), ficha('cs16', 'CV Strike'), ficha('hanzi', 'Hanzi Quest')];
const registro = (porJuego = {}, cerrados = ['hanzi']) => ({
  lista: () => FICHAS, abierto: (j) => !cerrados.includes(j.id),
  conChat: () => Object.entries(porJuego).map(([id, leer]) => ({ ficha: FICHAS.find((f) => f.id === id), chat: { partidas: leer ? { leer } : null } })),
});
const partidas = (n, humanos, fin = LUNES + 5 * HORA * 1000) => Array.from({ length: n }, () => ({ fin, humanos }));

test('una semana con juegos: cada linea con lo suyo', () => {
  const db = base();
  juega(db, '2026-12-07', 1, 'cs16', HORA); juega(db, '2026-12-08', 1, 'cs16', HORA); juega(db, '2026-12-09', 2, 'cs16', HORA); juega(db, '2026-12-13', 3, 'cs16', HORA);
  juega(db, '2026-12-10', 5, 'pool', 2 * HORA); juega(db, '2026-12-10', 6, 'pool', HORA); juega(db, '2026-12-10', 1, 'elasto', 90);
  db.prepare('INSERT INTO puente_torneos VALUES (?, ?, ?, ?)').run('2026-12-12', 'pool', 'pagado', JSON.stringify({ podio: [{ u: 5, nombre: 'Eva de antes' }, { u: 6, nombre: 'Fede' }] }));
  const t = db.prepare('INSERT INTO puente_elasto_tiempos VALUES (?, ?, ?, ?)');
  t.run(1, 'n1', 900, LUNES + 1000); t.run(1, 'n2', 800, LUNES + 2000); t.run(3, 'n3', 700, SIGUE - 1); t.run(6, 'n3', 950, LUNES);
  const d = S.datos(db, LUNES, SIGUE, registro({ pool: () => [...partidas(4, [5, 6]), ...partidas(1, [6])], truco: () => partidas(3, [1]) }));
  assert.deepEqual(S.renglones(d), [
    '👾 **5 personas jugaron 7 horas** entre todas',
    '📊 **Los juegos con más gente:** CV Strike (3) · Pool (2) · Elastomania (1)',
    '🕹️ **Los que más partidas jugaron:** 🥇 Fede (5) · 🥈 Eva (4) · 🥉 Ana (3)',
    '🏆 **Torneo de Pool:** ganó Eva',
    '🏍️ **Récords nuevos en Elastomania:** Ana (2 niveles) · Caro (1)',
  ]);
});

test('no cuentan los invitados, los invisibles por su nombre, los juegos cerrados, la sala, menos de un minuto ni otras semanas', () => {
  const db = base();
  for (const u of [1, 2, 3, 4, 5]) juega(db, '2026-12-08', u, 'pool', HORA); // (4 aparece invisible: suma, sin nombrarse)
  juega(db, '2026-12-08', 7, 'pool', HORA); juega(db, '2026-12-08', 99, 'pool', HORA); // un invitado y una cuenta que ya no esta
  juega(db, '2026-12-08', 6, 'juegos', HORA); juega(db, '2026-12-08', 6, 'hanzi', HORA); juega(db, '2026-12-08', 6, 'truco', 59);
  juega(db, '2026-12-06', 6, 'truco', HORA); juega(db, '2026-12-14', 6, 'truco', HORA);
  const t = db.prepare('INSERT INTO puente_elasto_tiempos VALUES (?, ?, ?, ?)');
  t.run(4, 'n1', 100, LUNES + 1); t.run(1, 'n1', 200, LUNES + 2); // el record es de quien aparece invisible: no pasa al segundo
  t.run(99, 'n2', 100, LUNES + 1); t.run(3, 'n2', 200, LUNES + 2); // el de una cuenta borrada, si
  t.run(1, 'n3', 100, LUNES - 1); t.run(2, 'n4', 100, SIGUE);
  const d = S.datos(db, LUNES, SIGUE, registro({ pool: () => [...partidas(9, [4]), ...partidas(9, [7]), ...partidas(9, [99]), ...partidas(9, [2], LUNES - 1), ...partidas(9, [2], SIGUE), ...partidas(3, [2]), ...partidas(2, [1])], hanzi: () => partidas(9, [1]) }));
  assert.equal(d.personas, 5); assert.equal(d.horas, 5);
  assert.deepEqual(d.juegos, [{ nombre: 'Pool', n: 5 }]);
  assert.deepEqual(d.partidas, [{ nombre: 'beto', n: 3 }]);
  assert.deepEqual(d.records.quienes, [{ nombre: 'Caro', n: 1 }]);
  assert.equal(d.torneo, null);
  assert.deepEqual(S.renglones(d), ['👾 **5 personas jugaron 5 horas** entre todas', '🕹️ **Los que más partidas jugaron:** 🥇 beto (3)', '🏍️ **Récords nuevos en Elastomania:** Caro (1 nivel)']);
});

test('con casi nadie jugando no dice nada, y un juego que falla o sin su tabla no tira a los demas', () => {
  const db = base();
  for (const u of [1, 2, 3, 5]) juega(db, '2026-12-08', u, 'pool', HORA);
  assert.deepEqual(S.renglones(S.datos(db, LUNES, SIGUE, registro())), []);
  assert.deepEqual(S.renglones(null), []);
  juega(db, '2026-12-08', 6, 'pool', 60);
  db.exec('DROP TABLE puente_torneos; DROP TABLE puente_elasto_tiempos');
  const d = S.datos(db, LUNES, SIGUE, registro({ truco: () => { throw new Error('sin tabla'); }, elasto: null, pool: () => partidas(3, [1]) }));
  assert.deepEqual(S.renglones(d), ['👾 **5 personas jugaron 4 horas** entre todas', '🕹️ **Los que más partidas jugaron:** 🥇 Ana (3)']);
});

test('el mensaje entero: sin el porcentaje, con los juegos antes de los enlaces y sin pasarse de 2000', () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const L = require('./logros.js');
  const vacia = { exec() {}, prepare: () => ({ get: () => ({}), all: () => [], run() {} }) };
  L.setup({ db: vacia, log() {}, warn() {}, getGuildId: () => null, appName: () => 'CV Chat', community: () => 'Círculo Vicioso', publicUrl: 'https://chat.example/' });
  const juegos = { personas: 30, horas: 12, juegos: [{ nombre: 'CV Strike', n: 14 }, { nombre: 'Pool', n: 7 }], partidas: [{ nombre: 'Ana', n: 9 }], torneo: { juego: 'Pool', nombre: 'Eva' }, records: { juego: 'Elastomania', quienes: [{ nombre: 'Caro', n: 6 }] } };
  const s = { desde: LUNES, total: 1234, canales: [{ c: { name: 'cosas' }, n: 100 }], podio: [{ nombre: 'Ana', n: 80 }], destacado: null, rachas: [], nuevos: ['Gabi'], reclutadores: [], juegos };
  const pie = ['', '👉 ¿Todavía no estás en CV Chat? Entrá y creá tu cuenta en un clic: <https://chat.example>', '📖 Mirá tu historia en Círculo Vicioso: <https://chat.example/puente/historia>'];
  assert.deepEqual(L._test.summaryText(s).split('\n'), [
    '📰 **Qué pasó en Círculo Vicioso** · semana del 7 al 13 de diciembre', '',
    '💬 **1.234 mensajes**', '📈 **Los canales que más se movieron:** #cosas (100)', '🗣️ **Los que más hablaron:** 🥇 Ana (80)', '🆕 **Se sumaron a CV Chat:** Gabi. ¡Bienvenidos!', '',
    '👾 **30 personas jugaron 12 horas** entre todas', '📊 **Los juegos con más gente:** CV Strike (14) · Pool (7)', '🕹️ **Los que más partidas jugaron:** 🥇 Ana (9)', '🏆 **Torneo de Pool:** ganó Eva', '🏍️ **Récords nuevos en Elastomania:** Caro (6 niveles)', ...pie]);
  // sin juegos queda como antes, sin un renglon vacio de mas
  assert.ok(L._test.summaryText({ ...s, juegos: null }).endsWith('¡Bienvenidos!\n' + pie.join('\n')));
  // si no entra, se van las ultimas lineas de los juegos y quedan los enlaces
  const conLargo = (n) => L._test.summaryText({ ...s, nuevos: ['Gabi' + 'x'.repeat(n - L._test.summaryText(s).length)] });
  assert.equal(conLargo(2000).length, 2000);
  assert.ok(conLargo(2000).includes('Récords nuevos'));
  const largo = conLargo(2001);
  assert.ok(largo.length < 2000 && largo.endsWith(pie.join('\n')), String(largo.length));
  assert.ok(largo.includes('ganó Eva') && !largo.includes('Récords nuevos'));
  mock.timers.reset();
});
