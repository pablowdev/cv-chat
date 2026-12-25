// Las cuentas que nunca confirman el email (sin-confirmar.js): apagado no hace nada; encendido, el ultimo mail a los 25 dias
// sin uso y el borrado a los 30, solo de las vacias. Con una base en memoria y sin mandar mails de verdad.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { baseDePrueba } from './base-de-prueba.mjs';

process.env.PUENTE_RESEND_KEY = 're_prueba';
process.env.PUENTE_EMAIL_DE = 'CV Chat <no-responder@ejemplo.com>';
process.env.PUENTE_PRUEBA = '1';
const archivo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sin-confirmar-')), 'revisores.txt');
fs.writeFileSync(archivo, 'revisor\n');
process.env.PUENTE_REVISORES_ARCHIVO = archivo;

const require = createRequire(import.meta.url);
const email = require('../email.js');
const mod = require('../sin-confirmar.js');
const { RUTINA, hecho, borrar, momento, tieneAlgo, diaAR } = mod._test;

const DIA = 864e5, H = 36e5;
const HOY = Date.parse('2026-12-26T15:00:00Z'); // las 12 en Argentina
const TEMPRANO = (dia) => Date.parse(dia + 'T09:00:00Z'); // las 6 en Argentina
const utc = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

let db, enviados, falla, avisos, sockets;
globalThis.fetch = async (url, o) => { if (falla) return { ok: false, status: 500, text: async () => 'no', json: async () => ({}) }; enviados.push(JSON.parse(o.body)); return { ok: true, status: 200, text: async () => '{}', json: async () => ({ id: 'x' }) }; };

beforeEach(() => {
  enviados = []; falla = false; avisos = []; sockets = new Map(); hecho.mails = hecho.borrado = undefined;
  db = baseDePrueba();
  db.exec(`ALTER TABLE users ADD COLUMN is_bot INTEGER DEFAULT 0; ALTER TABLE users ADD COLUMN created_at TEXT;
    CREATE TABLE bans (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE deleted_users (id INTEGER PRIMARY KEY, username TEXT, display_name TEXT, reason TEXT, deleted_by INTEGER REFERENCES users(id));
    CREATE TABLE channels (id INTEGER PRIMARY KEY, is_dm INTEGER DEFAULT 0, created_by INTEGER REFERENCES users(id));
    CREATE TABLE channel_members (channel_id INTEGER, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, content TEXT);
    CREATE TABLE user_ips (user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, ip TEXT, last_seen TEXT);
    CREATE TABLE puente_uso (dia TEXT, user_id INTEGER, seccion TEXT);
    CREATE TABLE puente_monedas (user_id INTEGER PRIMARY KEY, saldo INTEGER);
    CREATE TABLE puente_vinculos (discord_user_id TEXT, haven_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE puente_pool_partidas (id INTEGER PRIMARY KEY, j1 INTEGER, j2 INTEGER, ganador INTEGER);
    CREATE TABLE puente_hotel_anfitrion (dueno INTEGER, visitante INTEGER);
    CREATE TABLE puente_hotel_salas (slug TEXT PRIMARY KEY, id INTEGER, datos TEXT);
    CREATE TABLE puente_hotel_jugadores (user_id INTEGER PRIMARY KEY, datos TEXT);
    CREATE TABLE foro_viejo_nodos (nodeid INTEGER, userid INTEGER);`);
  const warn = (...a) => avisos.push(a.join(' '));
  email.setup({ db, log() {}, warn, publicUrl: 'https://chat.ejemplo.com', appName: () => 'CV Chat', setPassword() {} });
  db.exec("ALTER TABLE puente_emails ADD COLUMN idioma TEXT"); // (en el club ya esta: email.js la agrega una sola vez)
  mod.setup({ db, io: { of: () => ({ sockets }) }, log() {}, warn, sinReloj: true });
});
const encender = (v = 'activo') => db.prepare('INSERT OR REPLACE INTO server_settings (key, value) VALUES (?, ?)').run('puente_sin_confirmar', v);
// una cuenta creada hace tantos dias; con: { mail (null: nunca puso), confirmado, admin, invitado, bot, nombre }
function crear(id, dias, con = {}) {
  db.prepare('INSERT INTO users (id, username, display_name, is_admin, is_guest, is_bot, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, con.usuario || 'cuenta' + id, con.nombre || null, con.admin ? 1 : 0, con.invitado ? 1 : 0, con.bot ? 1 : 0, utc(HOY - dias * DIA));
  if (con.mail !== null) db.prepare('INSERT INTO puente_emails (haven_user_id, email, confirmado, origen) VALUES (?, ?, ?, ?)').run(id, con.mail || `c${id}@ejemplo.com`, con.confirmado ? 1 : 0, 'manual');
}
const toca = async (ahora = HOY) => Object.fromEntries((await mod.lista(ahora)).map((u) => [u.id, u.toca]));
const existe = (id) => !!db.prepare('SELECT 1 FROM users WHERE id = ?').get(id);

test('apagado (como sale) no manda ni borra nada, a ninguna hora', async () => {
  crear(10, 90); crear(11, 90, { mail: null });
  for (const v of [null, '', 'si', '1']) { if (v !== null) encender(v); for (const h of [HOY, TEMPRANO('2026-12-27')]) assert.deepEqual(await mod.revisar({ ahora: h, pausa: 0 }), { avisadas: 0, borradas: 0 }); }
  assert.equal(borrar(11, HOY), false);
  encender(); process.env.PUENTE_SIN_CONFIRMAR = '0'; assert.equal(mod.encendido(), false); assert.equal(borrar(11, HOY), false); delete process.env.PUENTE_SIN_CONFIRMAR;
  assert.equal(enviados.length, 0); assert.ok(existe(10) && existe(11));
});

test('a quien: solo cuentas comunes, sin confirmar, de 25 dias o mas', async () => {
  crear(10, 26); crear(11, 24); crear(12, 90, { confirmado: true }); crear(13, 90, { admin: true }); crear(14, 90, { invitado: true }); crear(15, 90, { bot: true });
  crear(16, 90, { usuario: 'revisor' }); crear(17, 90, { usuario: 'discord-historial' }); crear(18, 90); db.prepare('INSERT INTO bans (user_id) VALUES (18)').run();
  assert.deepEqual(await toca(), { 10: 'avisar' });
});

test('el mail sale a los 25 dias sin uso, una sola vez, con el dia en que se borra', async () => {
  encender(); crear(10, 26, { nombre: 'Pepe', usuario: 'pepe_10' }); crear(11, 60); crear(12, 20);
  assert.deepEqual(await mod.revisar({ ahora: HOY, pausa: 0 }), { avisadas: 2, borradas: 0 });
  // creada hace 26 dias: se borra a los 30 (hoy + 5, que son los dias que se le dan)
  const a = enviados.find((m) => [].concat(m.to).includes('c10@ejemplo.com'));
  assert.equal(a.subject, 'Tu cuenta en CV Chat se borra el 31 de diciembre');
  for (const x of ['¡Hola Pepe!', 'pepe_10', 'antes del 31 de diciembre', 'Quedarme con mi cuenta', '/puente/email/confirmar?t=']) assert.ok(a.text.includes(x), x);
  assert.deepEqual(db.prepare('SELECT user_id, borra FROM puente_sin_confirmar ORDER BY 1').all().map((r) => [r.user_id, r.borra]), [[10, '2026-12-31'], [11, '2026-12-31']]);
  hecho.mails = undefined; assert.deepEqual(await mod.revisar({ ahora: HOY + H, pausa: 0 }), { avisadas: 0, borradas: 0 }); assert.equal(enviados.length, 2);
  // el enlace del mail confirma, y la cuenta ya no entra mas
  assert.ok(email.confirm(/confirmar\?t=([0-9a-f]+)/.exec(a.text)[1]).ok); assert.deepEqual(await toca(HOY + 40 * DIA), { 11: 'borrar', 12: 'avisar' });
});

test('recien pasados los 25 dias, el dia del mail es el de los 30', async () => {
  encender(); crear(10, 25.2); await mod.revisar({ ahora: HOY, pausa: 0 });
  assert.equal(db.prepare('SELECT borra FROM puente_sin_confirmar').get().borra, '2026-12-31');
  assert.equal(diaAR(HOY - 25.2 * DIA + 30 * DIA), '2026-12-31');
});

test('en ingles para quien lo usa en ingles', async () => {
  encender(); crear(10, 40, { nombre: 'Joe' }); db.prepare("UPDATE puente_emails SET idioma = 'en' WHERE haven_user_id = 10").run();
  await mod.revisar({ ahora: HOY, pausa: 0 });
  assert.equal(enviados[0].subject, 'Your CV Chat account will be deleted on December 31');
  for (const x of ['Hi Joe!', 'before December 31', 'Keep my account']) assert.ok(enviados[0].text.includes(x), x);
  assert.ok(!/ se borra|cuenta10 en|diciembre/.test(enviados[0].text));
});

test('se borra el dia que decia el mail (no antes), de madrugada, y queda anotada; el nombre queda libre', async () => {
  encender(); crear(10, 60); db.prepare('INSERT INTO channel_members VALUES (1, 10)').run(); db.prepare("INSERT INTO puente_uso VALUES ('2026-10-30', 10, 'chat')").run();
  await mod.revisar({ ahora: HOY, pausa: 0 });
  for (const h of [TEMPRANO('2026-12-30'), HOY + 5 * DIA]) { assert.equal((await mod.revisar({ ahora: h, pausa: 0 })).borradas, 0); assert.ok(existe(10)); }
  hecho.borrado = undefined; assert.equal((await mod.revisar({ ahora: TEMPRANO('2026-12-31'), pausa: 0 })).borradas, 1);
  assert.equal(existe(10), false);
  assert.deepEqual({ ...db.prepare('SELECT username, reason, deleted_by FROM deleted_users').get() }, { username: 'cuenta10', reason: 'No confirmó el email en 30 días', deleted_by: null });
  for (const t of ['puente_emails', 'channel_members', 'puente_sin_confirmar']) assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n, 0, t);
  crear(20, 0, { usuario: 'cuenta10', mail: 'c10@ejemplo.com' });
});

test('si la usan despues del mail, se empieza a contar de nuevo', async () => {
  encender(); crear(10, 60); await mod.revisar({ ahora: HOY, pausa: 0 });
  db.prepare("INSERT INTO user_ips VALUES (10, 'x', ?)").run(utc(HOY + 2 * DIA));
  assert.deepEqual(await toca(TEMPRANO('2026-12-31')), { 10: '' }); assert.equal(borrar(10, TEMPRANO('2026-12-31')), false);
  assert.deepEqual(await toca(HOY + 26 * DIA), { 10: '' }); assert.deepEqual(await toca(HOY + 28 * DIA), { 10: 'avisar' });
  hecho.mails = undefined; await mod.revisar({ ahora: HOY + 28 * DIA, pausa: 0 }); assert.equal(enviados.length, 2);
  assert.equal(db.prepare('SELECT borra FROM puente_sin_confirmar').get().borra, diaAR(HOY + 33 * DIA));
});

test('la que nunca puso un email: sin mail, a los 30 dias', async () => {
  encender(); crear(10, 28, { mail: null }); crear(11, 31, { mail: null });
  assert.deepEqual(await toca(), { 10: '', 11: 'borrar' });
  assert.equal((await mod.revisar({ ahora: HOY, pausa: 0 })).avisadas, 0);
  assert.equal((await mod.revisar({ ahora: TEMPRANO('2026-12-27'), pausa: 0 })).borradas, 1); assert.ok(existe(10) && !existe(11));
});

test('la que puso un email que ya es de otra cuenta: como si no tuviera (el boton del mail no le serviria)', async () => {
  encender(); crear(1, 90, { mail: 'uno@ejemplo.com', confirmado: 1 }); crear(2, 27, { mail: 'uno@ejemplo.com' }); crear(3, 40, { mail: 'uno@ejemplo.com' }); crear(4, 27);
  assert.deepEqual(await toca(), { 2: '', 3: 'borrar', 4: 'avisar' });
  await mod.revisar({ ahora: HOY, pausa: 0 });
  assert.deepEqual(enviados.map((m) => [].concat(m.to)[0]), ['c4@ejemplo.com']);
  await mod.revisar({ ahora: TEMPRANO('2026-12-27'), pausa: 0 });
  assert.deepEqual(db.prepare('SELECT id FROM users ORDER BY id').all().map((r) => r.id), [1, 2, 4]);
});

test('la que tiene algo propio no se avisa ni se borra nunca', async () => {
  encender();
  const cosas = { mensaje: 'INSERT INTO messages (channel_id, user_id) VALUES (1, 10)', monedas: 'INSERT INTO puente_monedas VALUES (10, 0)', discord: "INSERT INTO puente_vinculos VALUES ('9', 10)",
    partida: 'INSERT INTO puente_pool_partidas (j1, j2) VALUES (77, 10)', canal: 'INSERT INTO channels (id, created_by) VALUES (5, 10)', visitas: 'INSERT INTO puente_hotel_anfitrion VALUES (10, 77)',
    sala: `INSERT INTO puente_hotel_salas VALUES ('a', 1, '{"meta":{"dueno":{"id":"10","nombre":"x"}}}')`, directo: 'INSERT INTO channels (id, is_dm) VALUES (6, 1); INSERT INTO channel_members VALUES (6, 10)',
    'una tabla nueva': 'CREATE TABLE puente_algo_nuevo (id INTEGER, autor_id INTEGER); INSERT INTO puente_algo_nuevo VALUES (1, 10)', 'una tabla nueva que apunta a users': 'CREATE TABLE cosa (x INTEGER REFERENCES users(id)); INSERT INTO cosa VALUES (10)' };
  for (const [que, sql] of Object.entries(cosas)) {
    db.exec('SAVEPOINT p'); crear(10, 90, { mail: null }); assert.deepEqual(await toca(), { 10: 'borrar' }, 'vacia');
    db.exec(sql); assert.deepEqual(await toca(), { 10: '' }, que); assert.equal(borrar(10, HOY), false, que); assert.ok(existe(10), que); db.exec('ROLLBACK TO p; RELEASE p');
  }
});

test('lo de rutina no cuenta: visitar el hotel, el muñeco, los canales, el foro viejo (que numeraba distinto), haber venido invitada', async () => {
  crear(10, 90, { mail: null });
  db.exec(`INSERT INTO puente_hotel_anfitrion VALUES (77, 10); INSERT INTO puente_hotel_jugadores VALUES (10, '{}'); INSERT INTO foro_viejo_nodos VALUES (1, 10); INSERT INTO channels (id, is_dm) VALUES (6, 0); INSERT INTO channel_members VALUES (6, 10);
    CREATE TABLE puente_invitaciones (invitado_id INTEGER, invita_id INTEGER); INSERT INTO puente_invitaciones VALUES (10, 77);`);
  assert.equal(tieneAlgo(10), ''); assert.deepEqual(await toca(), { 10: 'borrar' });
  assert.equal(tieneAlgo(77), 'puente_hotel_anfitrion.dueno');
});

test('no se borra a quien esta conectado, ni si confirmo recien, ni mas de 30 en un dia', async () => {
  encender(); crear(10, 90, { mail: null });
  sockets.set('a', { user: { id: 10 } }); assert.equal(borrar(10, HOY), false); sockets.clear();
  db.prepare("INSERT INTO puente_emails (haven_user_id, email, confirmado, origen) VALUES (10, 'x@ejemplo.com', 1, 'manual')").run(); assert.equal(borrar(10, HOY), false);
  for (let i = 100; i < 131; i++) crear(i, 90, { mail: null });
  assert.equal((await mod.revisar({ ahora: TEMPRANO('2026-12-27'), pausa: 0 })).borradas, 0);
  assert.ok(avisos.some((a) => /31 cuentas para borrar/.test(a))); assert.ok(existe(100) && existe(130));
});

test('si el mail falla no se anota (y no se borra); se vuelve a probar en la proxima vuelta', async () => {
  encender(); crear(10, 60); falla = true;
  assert.equal((await mod.revisar({ ahora: HOY, pausa: 0 })).avisadas, 0); assert.equal(db.prepare('SELECT COUNT(*) n FROM puente_sin_confirmar').get().n, 0);
  assert.equal((await mod.revisar({ ahora: TEMPRANO('2026-12-31'), pausa: 0 })).borradas, 0); assert.ok(existe(10));
  falla = false; assert.equal((await mod.revisar({ ahora: HOY + H, pausa: 0 })).avisadas, 1);
});

test('el segundo recordatorio dice que es el ultimo solo si esto esta apagado', async () => {
  crear(10, 3);
  await email.enviarRecordatorioConfirmacion(10, 2); assert.match(enviados[0].subject, /^Último aviso/); assert.match(enviados[0].text, /último recordatorio/);
  encender(); await email.enviarRecordatorioConfirmacion(10, 2);
  assert.equal(enviados[1].subject, 'Te falta confirmar tu email en CV Chat'); assert.ok(!/último|última/i.test(enviados[1].text));
  db.prepare("UPDATE puente_emails SET idioma = 'en' WHERE haven_user_id = 10").run(); await email.enviarRecordatorioConfirmacion(10, 2); assert.ok(!/\blast\b|\bfinal\b/i.test(enviados[2].subject + enviados[2].text));
});

test('las fechas: dias de Argentina, milisegundos, segundos y texto UTC', () => {
  assert.equal(momento('2026-12-25'), Date.parse('2026-12-26T02:59:59Z')); assert.equal(momento(1766000000), 1766000000e3); assert.equal(momento(1766000000123), 1766000000123);
  assert.equal(momento('2026-12-25 10:00:00'), Date.parse('2026-12-25T10:00:00Z')); assert.equal(momento('2026-12-25T10:00:00.000Z'), Date.parse('2026-12-25T10:00:00Z')); assert.equal(momento(null), 0); assert.equal(momento(''), 0);
  assert.ok(RUTINA.has('puente_uso') && !RUTINA.has('puente_monedas'));
});
