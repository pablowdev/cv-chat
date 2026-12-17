// El torneo semanal y las noches de juego (torneo.js): que sabado y que juego, anotarse y borrarse (con su devolucion),
// que partidas cuentan (entre anotados, en el horario, de al menos 2 minutos, como mucho 2 por pareja), los premios,
// el torneo que no se juega y los anuncios (prendidos salvo con server_settings puente_torneo_anuncios = '0').
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const monedas = require('../monedas.js');
const torneo = require('../torneo.js');
const db = baseDePrueba();
const PARTIDAS = '(id INTEGER PRIMARY KEY AUTOINCREMENT, j1 INTEGER, j2 INTEGER, ganador INTEGER, motivo TEXT, inicio INTEGER, fin INTEGER, compu INTEGER DEFAULT 0, amistosa INTEGER DEFAULT 0)';
db.exec(`CREATE TABLE channels (id INTEGER PRIMARY KEY, code TEXT, name TEXT, is_dm INTEGER DEFAULT 0);
  CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, channel_id INTEGER, user_id INTEGER, content TEXT, is_webhook INTEGER DEFAULT 0,
    webhook_username TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE puente_truco_partidas ${PARTIDAS};
  CREATE TABLE puente_pool_partidas ${PARTIDAS};
  CREATE TABLE puente_busco (user_id INTEGER, juego TEXT, desde INTEGER, PRIMARY KEY (user_id, juego));
  CREATE TABLE puente_busco_envios (user_id INTEGER, dia TEXT, n INTEGER, PRIMARY KEY (user_id, dia));
  INSERT INTO channels (id, code, name) VALUES (1, 'c-general', 'general'), (2, 'c-que-paso', 'que-paso');`);
for (const [i, n] of ['ana', 'beto', 'caro', 'dani', 'eze', 'fede'].entries()) cuenta(db, i + 1, n);
cuenta(db, 9, 'visita', { invitado: true });
monedas.setup({ db, log() {}, warn() {} });
torneo.setup({ db, io: null, log() {}, warn() {}, sinReloj: true });
for (const u of [1, 2, 3, 4, 5]) monedas.dar(u, 100, { tipo: 'prueba', origen: 'admin' });
const ar = (s) => Date.parse(s + '-03:00');
const saldo = (u) => monedas.saldo(u);
const partida = (tabla, j1, j2, ganador, ini, fin, extra = {}) => db.prepare(`INSERT INTO ${tabla} (j1, j2, ganador, inicio, fin, compu) VALUES (?, ?, ?, ?, ?, ?)`).run(j1, j2, ganador, ar(ini), ar(fin), extra.compu ? 1 : 0);
const avisos = () => db.prepare("SELECT content FROM messages WHERE channel_id = 2 AND webhook_username = 'Juegos' ORDER BY id").all().map((m) => m.content);

test('que sabado y que juego: Truco el 5/12, despues Pool, y asi', () => {
  assert.equal(torneo.sabadoDe(ar('2026-12-01T10:00:00')), '2026-12-05', 'el martes, el de esa semana');
  assert.equal(torneo.sabadoDe(ar('2026-12-05T22:00:00')), '2026-12-05');
  assert.equal(torneo.sabadoDe(ar('2026-12-06T10:00:00')), '2026-12-05', 'el domingo, el de ayer (con los resultados)');
  assert.equal(torneo.sabadoDe(ar('2026-12-07T00:10:00')), '2026-12-12', 'el lunes, el que viene');
  assert.equal(torneo.sabadoDe(ar('2026-11-28T10:00:00')), '2026-12-05', 'antes del primero, el primero');
  assert.deepEqual(['2026-12-05', '2026-12-12', '2026-12-19'].map(torneo.juegoDe), ['truco', 'pool', 'truco']);
});

test('anotarse cobra 20 una sola vez; los invitados y quien no tiene monedas, no', () => {
  const t = ar('2026-12-02T12:00:00');
  assert.deepEqual(torneo.anotar(1, t), { ok: true });
  assert.equal(saldo(1), 80);
  assert.deepEqual(torneo.anotar(1, t), { ok: true, ya: true });
  assert.equal(saldo(1), 80, 'dos veces no cobra');
  assert.ok(torneo.anotar(9, t).error, 'un invitado no');
  const sin = torneo.anotar(6, t);
  assert.equal(sin.falta, 20, 'sin monedas no');
  assert.equal(torneo.estado(6, t).yo, false);
});

test('borrarse devuelve los 20; anotarse de nuevo cobra de nuevo', () => {
  const t = ar('2026-12-03T12:00:00');
  assert.deepEqual(torneo.borrar(1, t), { ok: true });
  assert.equal(saldo(1), 100);
  assert.deepEqual(torneo.anotar(1, t), { ok: true });
  assert.equal(saldo(1), 80);
  for (const u of [2, 3, 4, 5]) assert.deepEqual(torneo.anotar(u, t), { ok: true });
  const e = torneo.estado(1, t);
  assert.equal(e.anotados, 5); assert.equal(e.pozo, 85); assert.equal(e.quema, 15); assert.equal(e.pozoBruto, 100); assert.equal(e.fase, 'inscripcion'); assert.equal(e.yo, true); assert.equal(e.nombre, 'Truco');
  // La lista de anotados para la tarjeta: el nombre, la foto y quien soy yo
  db.prepare("UPDATE users SET avatar = '/uploads/beto.png' WHERE id = 2").run();
  const l = torneo.estado(1, t).lista;
  assert.deepEqual(l.map((p) => p.nombre).sort(), ['ana', 'beto', 'caro', 'dani', 'eze']);
  assert.deepEqual(l.find((p) => p.nombre === 'beto'), { uid: 2, nombre: 'beto', foto: '/uploads/beto.png', yo: false });
  assert.deepEqual(l.find((p) => p.nombre === 'caro'), { uid: 3, nombre: 'caro', foto: null, yo: false });
  assert.deepEqual(l.filter((p) => p.yo).map((p) => p.nombre), ['ana']);
  assert.equal(torneo.estado(6, t).lista.some((p) => p.yo), false, 'quien no se anoto no es "yo" en la lista');
  db.prepare('UPDATE users SET avatar = NULL WHERE id = 2').run();
});

test('desde las 21 del sabado ya no se anota ni se borra', () => {
  const t = ar('2026-12-05T21:01:00');
  assert.ok(torneo.anotar(6, t).error);
  assert.ok(torneo.borrar(1, t).error);
  assert.equal(saldo(1), 80);
  assert.equal(torneo.estado(1, t).fase, 'jugando');
});

test('la tabla: entre anotados, en el horario, de al menos 2 minutos y como mucho 2 por pareja', () => {
  const T = 'puente_truco_partidas', d = '2026-12-05T';
  partida(T, 1, 2, 1, d + '21:05:00', d + '21:20:00');   // cuenta
  partida(T, 1, 2, 1, d + '21:25:00', d + '21:40:00');   // cuenta (la segunda de la pareja)
  partida(T, 2, 1, 1, d + '21:45:00', d + '22:00:00');   // no: ya van 2 de esa pareja
  partida(T, 3, 4, 3, d + '21:10:00', d + '21:11:00');   // no: un minuto
  partida(T, 3, 4, 4, d + '21:15:00', d + '21:30:00');   // cuenta
  partida(T, 2, 3, 3, d + '22:00:00', d + '22:20:00');   // cuenta
  partida(T, 1, 6, 1, d + '21:30:00', d + '21:50:00');   // no: fede no se anoto
  partida(T, 5, 3, 5, d + '20:30:00', d + '21:10:00');   // no: empezo antes de las 21
  partida(T, 5, 4, 5, d + '22:55:00', d + '23:15:00');   // no: termino despues de las 23:10
  partida(T, 5, 4, 5, d + '21:30:00', d + '21:45:00', { compu: true });   // no: contra la compu
  partida('puente_pool_partidas', 5, 1, 5, d + '21:30:00', d + '21:45:00');   // no: es de Pool
  assert.deepEqual(torneo.tabla('2026-12-05').map((x) => [x.u, x.ganadas, x.perdidas]), [[1, 2, 0], [4, 1, 0], [3, 1, 1], [2, 0, 3]]);
});

test('el fixture de quien esta anotado: cuantas jugo con cada uno, quien esta jugando y los desafios', () => {
  const t = ar('2026-12-05T22:30:00');
  db.exec('CREATE TABLE IF NOT EXISTS puente_truco_mesas (id TEXT PRIMARY KEY, estado TEXT NOT NULL, actualizado INTEGER NOT NULL)');
  const mesa = (id, g) => db.prepare('INSERT OR REPLACE INTO puente_truco_mesas (id, estado, actualizado) VALUES (?, ?, ?)').run(id, JSON.stringify(g), Date.now());
  mesa('d1', { estado: 'esperando', jugadores: [2], invitado: 1 });
  mesa('d2', { estado: 'esperando', jugadores: [1], invitado: 4 });
  mesa('j1', { estado: 'jugando', jugadores: [3, 5] });
  const fx = torneo.estado(1, t).fixture;
  const de = (u) => fx.find((x) => x.uid === u);
  assert.deepEqual(fx.map((x) => x.uid).sort(), [2, 3, 4, 5], 'los otros anotados, sin mi');
  assert.equal(de(2).jugadas, 2, 'con beto ya jugo las 2 que cuentan');
  assert.equal(de(3).jugadas, 0);
  assert.equal(de(2).teDesafio, 'd1');
  assert.equal(de(4).tuDesafio, 'd2');
  assert.equal(de(3).jugando, true); assert.equal(de(5).jugando, true); assert.equal(de(4).jugando, false);
  assert.equal(torneo.estado(6, t).fixture, null, 'quien no se anoto no tiene fixture');
  assert.equal(torneo.estado(1, ar('2026-12-04T12:00:00')).fixture, null, 'antes de las 21 no hay fixture');
  db.exec('DELETE FROM puente_truco_mesas');
});

test('al cerrar se pagan los premios: 100 mas el pozo (con 15% de quema), 50 y 25, una sola vez', () => {
  assert.equal(torneo.cerrar('2026-12-05', ar('2026-12-05T23:05:00')), null, 'antes de las 23:10 no');
  const r = torneo.cerrar('2026-12-05', ar('2026-12-05T23:11:00'));
assert.equal(r.pozo, 85); assert.equal(r.quema, 15);
  assert.deepEqual(r.podio.map((x) => [x.u, x.premio]), [[1, 185], [4, 50], [3, 25]]);
  assert.deepEqual([1, 2, 3, 4, 5].map(saldo), [265, 80, 105, 130, 80]);
  assert.equal(torneo.cerrar('2026-12-05', ar('2026-12-05T23:20:00')), null, 'dos veces no');
  const e = torneo.estado(2, ar('2026-12-06T10:00:00'));
  assert.equal(e.fase, 'pagado');
  assert.deepEqual(e.podio.map((x) => x.nombre), ['ana', 'dani', 'caro']);
  assert.deepEqual(monedas.revisar(), []);
});

test('con menos de 2 anotados no hay torneo y se devuelve la inscripcion', () => {
  assert.deepEqual(torneo.anotar(2, ar('2026-12-08T10:00:00')), { ok: true });
  assert.equal(saldo(2), 60);
  const r = torneo.cerrar('2026-12-12', ar('2026-12-12T23:11:00'));
  assert.equal(r.cancelado, true);
  assert.equal(saldo(2), 80);
  assert.equal(torneo.estado(2, ar('2026-12-13T10:00:00')).fase, 'cancelado');
});

test('los anuncios salen una vez cada uno, y con el interruptor en 0, ninguno', async () => {
  db.prepare("INSERT INTO server_settings (key, value) VALUES ('puente_torneo_anuncios', '0')").run();
  await torneo.ciclo(ar('2026-12-14T12:30:00'));
  assert.deepEqual(avisos(), [], 'apagados: nada');
  db.prepare("UPDATE server_settings SET value = '1' WHERE key = 'puente_torneo_anuncios'").run();
  await torneo.ciclo(ar('2026-12-14T12:31:00'));
  await torneo.ciclo(ar('2026-12-14T12:32:00'));
  assert.equal(avisos().length, 1, 'el del lunes, una vez');
  assert.match(avisos()[0], /Torneo del fin de semana: Truco\.\*\* El sábado 19\/12 y el domingo 20\/12, a la hora que quieras, hasta el domingo a las 23\./);
  await torneo.ciclo(ar('2026-12-15T21:05:00'));   // martes: noche de Truco
  assert.match(avisos()[1], /noche de Truco/);
  await torneo.ciclo(ar('2026-12-15T21:56:00'));
  assert.ok(JSON.parse(db.prepare("SELECT avisos FROM puente_torneo_noches WHERE dia = '2026-12-15'").get().avisos).aviso > 0, 'el aviso a los que pidieron "Avisame"');
  await torneo.ciclo(ar('2026-12-17T21:05:00'));   // jueves: noche de Pool
  assert.match(avisos()[2], /noche de Pool/);
  await torneo.ciclo(ar('2026-12-19T09:59:00'));
  assert.equal(avisos().length, 3, 'el sabado antes de las 10, nada');
  await torneo.ciclo(ar('2026-12-19T10:01:00'));   // sabado a las 10: que empezo
  assert.match(avisos()[3], /Empezó el torneo de Truco: se juega hoy y mañana, a la hora que quieras, hasta el domingo a las 23\. Van 0 anotados/);
  await torneo.ciclo(ar('2026-12-20T20:05:00'));
  assert.equal(avisos().length, 4, 'sin anotados, el domingo a las 20 no hay "ultimas horas"');
  await torneo.ciclo(ar('2026-12-20T23:05:00'));
  assert.equal(avisos().length, 4, 'antes del cierre (23:10 del domingo) nada');
  await torneo.ciclo(ar('2026-12-20T23:12:00'));   // sin anotados: no se jugo
  assert.match(avisos()[4], /Truco de este fin de semana no se jugó.*El fin de semana que viene: Pool\./);
  await torneo.ciclo(ar('2026-12-20T23:20:00'));
  assert.equal(avisos().length, 5, 'nada repetido');
});

test('el de dos dias (desde el 19/12): del sabado a las 0 al domingo a las 23, y el lunes a la mañana los resultados', () => {
  assert.deepEqual(torneo.horario('2026-12-12'), { empieza: ar('2026-12-12T21:00:00'), termina: ar('2026-12-12T23:00:00'), cierre: ar('2026-12-12T23:10:00'), anotarHasta: ar('2026-12-12T21:00:00'), dosDias: false }, 'los de antes, como se jugaron');
  assert.deepEqual(torneo.horario('2026-12-26'), { empieza: ar('2026-12-26T00:00:00'), termina: ar('2026-12-27T23:00:00'), cierre: ar('2026-12-27T23:10:00'), anotarHasta: ar('2026-12-27T23:00:00'), dosDias: true });
  assert.equal(torneo.sabadoDe(ar('2026-12-20T15:00:00')), '2026-12-19', 'el domingo, el que se esta jugando');
  assert.equal(torneo.sabadoDe(ar('2026-12-21T11:59:00')), '2026-12-19', 'el lunes a la mañana, el que termino (con los resultados)');
  assert.equal(torneo.sabadoDe(ar('2026-12-21T12:00:00')), '2026-12-26', 'desde el lunes a las 12, el que viene');
  assert.equal(torneo.sabadoDe(ar('2026-12-14T10:00:00')), '2026-12-19', 'el lunes despues de uno de los de antes, como antes');
  assert.equal(torneo.estado(1, ar('2026-12-21T10:00:00')).fase, 'cancelado');
  assert.equal(torneo.estado(1, ar('2026-12-21T10:00:00')).puedeAnotarse, false);
});

test('el de dos dias: anotarse con el torneo empezado, borrarse sin partidas y las partidas que cuentan', () => {
  const T = 'puente_pool_partidas', sa = '2026-12-26T', dom = '2026-12-27T';
  db.exec('CREATE TABLE IF NOT EXISTS puente_pool_mesas (id TEXT PRIMARY KEY, estado TEXT NOT NULL, actualizado INTEGER NOT NULL)');
  assert.deepEqual(torneo.anotar(3, ar('2026-12-21T12:30:00')), { ok: true }, 'desde el lunes a las 12, al que viene');
  const antes = torneo.estado(3, ar('2026-12-25T20:00:00'));
  assert.equal(antes.fase, 'inscripcion'); assert.equal(antes.dosDias, true); assert.equal(antes.fecha, '26/12'); assert.equal(antes.domingo, '27/12'); assert.equal(antes.nombre, 'Pool');
  assert.equal(antes.puedeBorrarse, true);
  assert.deepEqual(torneo.anotar(1, ar(sa + '12:00:00')), { ok: true }, 'con el torneo empezado tambien se anota');
  assert.equal(torneo.estado(1, ar(sa + '12:00:00')).fase, 'jugando');
  const s1 = saldo(1);
  assert.equal(torneo.estado(1, ar(sa + '13:00:00')).puedeBorrarse, true, 'sin partidas se puede borrar');
  assert.deepEqual(torneo.borrar(1, ar(sa + '13:00:00')), { ok: true });
  assert.equal(saldo(1), s1 + 20, 'y se le devuelven');
  partida(T, 3, 4, 3, sa + '14:00:00', sa + '14:10:00');   // no: dani todavia no estaba anotado
  assert.equal(torneo.estado(4, ar(sa + '15:00:00')).puedeAnotarse, true);
  assert.deepEqual(torneo.anotar(4, ar(sa + '15:00:00')), { ok: true });
  partida(T, 3, 4, 4, sa + '16:00:00', sa + '16:10:00');   // cuenta (la primera de la pareja)
  assert.equal(torneo.estado(4, ar(sa + '17:00:00')).puedeBorrarse, false);
  assert.match(torneo.borrar(4, ar(sa + '17:00:00')).error, /Ya jugaste/, 'con una partida que cuenta, no se borra');
  partida(T, 3, 5, 3, sa + '17:00:00', sa + '17:10:00');   // no: eze todavia no estaba anotado
  assert.deepEqual(torneo.anotar(5, ar(sa + '18:00:00')), { ok: true });
  db.prepare('INSERT OR REPLACE INTO puente_pool_mesas (id, estado, actualizado) VALUES (?, ?, ?)').run('p1', JSON.stringify({ estado: 'jugando', jugadores: [5, 3] }), Date.now());
  assert.match(torneo.borrar(5, ar(sa + '18:35:00')).error, /Estás jugando/, 'jugando una partida, no se borra');
  db.exec('DELETE FROM puente_pool_mesas');
  partida(T, 3, 5, 5, sa + '18:30:00', sa + '18:40:00');   // cuenta
  partida(T, 3, 4, 3, dom + '22:58:00', dom + '23:05:00');   // cuenta (empezo antes de las 23 del domingo y termino antes del cierre)
  partida(T, 4, 5, 5, dom + '23:01:00', dom + '23:08:00');   // no: empezo despues de las 23 del domingo
  assert.match(torneo.anotar(6, ar(dom + '23:00:00')).error, /ya terminó/, 'a las 23 del domingo ya no se anota');
  assert.deepEqual(torneo.tabla('2026-12-26').map((x) => [x.u, x.ganadas, x.perdidas]), [[5, 1, 0], [4, 1, 1], [3, 1, 2]]);
  assert.deepEqual(monedas.revisar(), []);
});

test('los avisos del de dos dias: el sabado a las 10 que empezo; el domingo a las 20, las ultimas horas a quien le falta jugar', async () => {
  const avisosMod = require('../avisos.js');
  const antes = avisosMod.avisarUsuario;
  const enviados = [];
  avisosMod.avisarUsuario = (id, d) => { enviados.push([id, d]); };
  try {
    // el de Pool del 26/12: caro (3), dani (4) y eze (5)
    await torneo.ciclo(ar('2026-12-26T09:59:00'));
    assert.deepEqual(enviados, [], 'antes de las 10, nada');
    await torneo.ciclo(ar('2026-12-26T10:01:00'));
    assert.match(avisos().at(-1), /Empezó el torneo de Pool: .* Van 3 anotados y el pozo es de 🪙 51\./);
    await torneo.ciclo(ar('2026-12-26T10:02:00'));
    assert.deepEqual(enviados.map(([id]) => id), [3, 4, 5]);
    assert.deepEqual(enviados[0][1], { title: '🎱 ¡Empezó el torneo de Pool!', body: 'Tenés hasta el domingo a las 23 para jugar tus partidas. Tocá para entrar.', url: '/app?juegos=pool', tag: 'puente-torneo-2026-12-26' });
    await torneo.ciclo(ar('2026-12-26T10:30:00'));
    assert.equal(enviados.length, 3, 'una sola vez');
    await torneo.ciclo(ar('2026-12-27T20:01:00'));
    assert.match(avisos().at(-1), /Últimas horas del torneo de Pool: se juega hasta las 23\. Van 3 anotados/);
    await torneo.ciclo(ar('2026-12-27T20:02:00'));
    assert.deepEqual(enviados.slice(3).map(([id]) => id), [3, 4, 5], 'a los tres les queda alguna pareja por jugar');
    assert.deepEqual(enviados[3][1], { title: '🎱 Últimas horas del torneo de Pool', body: 'Se juega hasta las 23. Tocá para jugar las partidas que te faltan.', url: '/app?juegos=pool', tag: 'puente-torneo-2026-12-26' });
    await torneo.ciclo(ar('2026-12-27T20:30:00'));
    assert.equal(enviados.length, 6, 'una sola vez');
    await torneo.ciclo(ar('2026-12-27T23:12:00'));
    assert.match(avisos().at(-1), /Terminó el torneo de Pool\.\*\* 🥇 eze \(1 ganada, 🪙 151\) · 🥈 dani \(1 ganada, 🪙 50\) · 🥉 caro \(1 ganada, 🪙 25\).*El fin de semana que viene: Truco\./);
    // el de Truco del 2/1: ana y beto ya jugaron entre ellos las 2 que cuentan, asi que el de las ultimas horas no les llega
    assert.deepEqual(torneo.anotar(1, ar('2026-12-28T12:30:00')), { ok: true });
    assert.deepEqual(torneo.anotar(2, ar('2026-12-28T12:31:00')), { ok: true });
    partida('puente_truco_partidas', 1, 2, 1, '2027-01-02T11:00:00', '2027-01-02T11:20:00');
    partida('puente_truco_partidas', 1, 2, 2, '2027-01-02T12:00:00', '2027-01-02T12:20:00');
    const n = enviados.length;
    await torneo.ciclo(ar('2027-01-03T20:01:00'));
    assert.match(avisos().at(-1), /Últimas horas del torneo de Truco/);
    await torneo.ciclo(ar('2027-01-03T20:02:00'));
    assert.equal(enviados.length, n, 'sin partidas por jugar, sin aviso');
    assert.ok(JSON.parse(db.prepare("SELECT avisos FROM puente_torneos WHERE sabado = '2027-01-02'").get().avisos).ultimasAviso > 0);
  } finally { avisosMod.avisarUsuario = antes; }
});
