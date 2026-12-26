// «Pasá a saludar» (saludar.js y bienvenida-mail.js): a quién se le ofrece (cuentas con el email confirmado que nunca
// escribieron en el chat), por qué juego vino cada persona, a dónde lleva el botón y el mail de bienvenida.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

process.env.PUENTE_RESEND_KEY = 're_prueba'; process.env.PUENTE_EMAIL_DE = 'CV Chat <no@ejemplo.com>'; process.env.PUENTE_EMAIL_OBLIGATORIO = '1';
process.env.PUENTE_BIENVENIDA_MAIL = '0'; // (sin los relojes: acá se llama a mano)
const require = createRequire(import.meta.url);
const saludar = require('../saludar.js'), mail = require('../bienvenida-mail.js'), email = require('../email.js');
const db = baseDePrueba();
db.exec(`ALTER TABLE users ADD COLUMN created_at TEXT; ALTER TABLE users ADD COLUMN is_bot INTEGER DEFAULT 0;
  CREATE TABLE IF NOT EXISTS bans (user_id INTEGER);
  CREATE TABLE channels (id INTEGER PRIMARY KEY, code TEXT, name TEXT, is_dm INTEGER DEFAULT 0);
  CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER, content TEXT, is_webhook INTEGER DEFAULT 0);
  CREATE TABLE puente_est_u (user_id INTEGER NOT NULL, mes TEXT NOT NULL, canal_id INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (user_id, mes, canal_id)) WITHOUT ROWID;
  CREATE TABLE puente_est_estado (clave TEXT PRIMARY KEY, valor INTEGER NOT NULL);
  CREATE TABLE puente_origenes (user_id INTEGER PRIMARY KEY, aterrizaje TEXT);
  CREATE TABLE puente_uso (dia TEXT, user_id INTEGER, seccion TEXT, seg INTEGER);
  CREATE TABLE puente_contadores (dia TEXT NOT NULL, clave TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (dia, clave)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS puente_resumen_bajas (user_id INTEGER PRIMARY KEY);
  INSERT INTO channels (id, code, name, is_dm) VALUES (1, 'aaaa1111', 'cosas', 0), (2, 'bbbb2222', 'dm', 1);`);
const mudo = { db, log() {}, warn(...a) { throw new Error(a.join(' ')); } };
email.setup({ ...mudo, publicUrl: 'https://chat.ejemplo.club', appName: () => 'CV Chat', setPassword: () => {} });
require('../confirmados.js').setup(mudo);
saludar.setup(mudo);
mail.setup({ ...mudo, publicUrl: 'https://chat.ejemplo.club/' });
const HORA = 3600e3, MEDIODIA = Date.UTC(2026, 11, 26, 15, 0, 0); // las 12 de Argentina
const utc = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
function nueva(id, nombre, { confirmado = 1, hace = 5 * HORA, aterrizaje = null } = {}) {
  cuenta(db, id, nombre);
  db.prepare('UPDATE users SET created_at = ? WHERE id = ?').run(utc(MEDIODIA - hace), id);
  db.prepare('INSERT INTO puente_emails (haven_user_id, email, confirmado) VALUES (?, ?, ?)').run(id, nombre + '@ejemplo.com', confirmado);
  if (aterrizaje) db.prepare('INSERT INTO puente_origenes (user_id, aterrizaje) VALUES (?, ?)').run(id, aterrizaje);
}
nueva(1, 'Tute', { aterrizaje: 'cs.ejemplo.club/' }); nueva(2, 'Lola', { aterrizaje: 'worms.ejemplo.club/' }); nueva(3, 'Beto', { aterrizaje: 'foro.ejemplo.club/tema/1' });
nueva(4, 'Caro', { confirmado: 0, aterrizaje: 'cs.ejemplo.club/' }); nueva(5, 'Dani');
cuenta(db, 6, 'visita', { invitado: true });

test('si el resumen de mensajes todavía no se armó, no se sabe: no se le ofrece a nadie', () => {
  assert.equal(saludar.yaEscribio(1), null);
  assert.equal(saludar.leToca(1), false);
  db.prepare("INSERT INTO puente_est_estado (clave, valor) VALUES ('ultimo_u', 100)").run();
  assert.equal(saludar.yaEscribio(1), false);
});

test('a las cuentas confirmadas que nunca escribieron; no a los invitados ni a quien le falta confirmar', () => {
  assert.equal(saludar.leToca(1), true);
  assert.equal(saludar.leToca(4), false, 'le falta confirmar el email');
  assert.equal(saludar.leToca(6), false, 'un invitado');
  assert.equal(saludar.leToca(999), false, 'no existe');
  for (const nada of [undefined, null, 'x', 0]) assert.equal(saludar.leToca(nada), false);
});

test('apenas escribe en un canal, no más; un privado o un aviso de un bot no cuentan', () => {
  db.prepare('INSERT INTO messages (id, channel_id, user_id) VALUES (101, 2, 3)').run(); // un privado
  db.prepare('INSERT INTO messages (id, channel_id, user_id, is_webhook) VALUES (102, 1, 3, 1)').run();
  assert.equal(saludar.leToca(3), true);
  db.prepare('INSERT INTO messages (id, channel_id, user_id) VALUES (103, 1, 3)').run(); // recién: el resumen no lo sumó
  assert.equal(saludar.leToca(3), false);
  db.prepare("INSERT INTO puente_est_u (user_id, mes, canal_id, n) VALUES (5, '2026-11', 1, 2)").run();
  assert.equal(saludar.leToca(5), false, 'escribió hace tiempo');
});

test('por qué juego vino: la página donde se hizo la cuenta; si no, el que más jugó', () => {
  assert.equal(saludar.juegoDe(1), 'cs16'); assert.equal(saludar.juegoDe(2), 'worms'); assert.equal(saludar.juegoDe(3), '');
  db.exec("INSERT INTO puente_uso VALUES ('2026-12-25', 3, 'j:juegos', 900), ('2026-12-25', 3, 'j:pool', 60), ('2026-12-26', 3, 'j:truco', 40), ('2026-12-26', 3, 'j:truco', 50), ('2026-12-26', 1, 'j:pool', 900), ('2026-12-26', 3, 'c:1', 999)");
  assert.equal(saludar.juegoDe(3), 'truco', 'la lista de juegos no es un juego');
  assert.equal(saludar.juegoDe(1), 'cs16', 'vale por cuál entró');
});

function pedir(url, method = 'GET') {
  const u = new URL(url, 'https://chat.ejemplo.club'), r = { code: 0 };
  r.atendio = saludar.handle({ method }, { writeHead: (c, h) => { r.code = c; r.va = h.Location; r.cache = h['Cache-Control']; }, end() {} }, u.pathname, u);
  return r;
}
test('el botón abre el chat en #cosas con el saludo de ese juego, y se cuenta', () => {
  assert.deepEqual(pedir('/puente/saludar?j=cs16'), { code: 303, va: '/app?channel=aaaa1111&saludo=cs16', cache: 'no-store', atendio: true });
  assert.equal(pedir('/puente/saludar?j=worms&de=mail').va, '/app?channel=aaaa1111&saludo=worms');
  for (const raro of ['', '?j=', '?j=//otro.com', '?j=constructor', '?j=__proto__']) assert.equal(pedir('/puente/saludar' + raro).va, '/app?channel=aaaa1111&saludo=cv', raro);
  pedir('/puente/saludar?j=cs16', 'HEAD');
  assert.deepEqual(db.prepare('SELECT clave, n FROM puente_contadores ORDER BY clave').all().map((f) => f.clave + ' ' + f.n), ['saludar:cs16:sala 1', 'saludar:cv:sala 5', 'saludar:worms:mail 1']);
  assert.equal(pedir('/puente/saludar?j=cs16', 'POST').atendio, false);
  assert.equal(pedir('/puente/saludarx').atendio, false);
  db.prepare("UPDATE channels SET name = 'otras' WHERE id = 1").run();
  assert.equal(pedir('/puente/saludar?j=cs16').va, '/app', 'sin el canal, al chat');
  db.prepare("UPDATE channels SET name = 'cosas' WHERE id = 1").run();
});

test('el mail nombra el juego de cada persona y no dice nada más que la invitación', () => {
  const { armarBienvenida } = mail._test;
  const cs = armarBienvenida({ nombre: 'Tute' }, 'cs16', false);
  assert.equal(cs.asunto, 'Tute, pasá a saludar por CV Chat');
  assert.deepEqual(cs.parrafos, ['¡Hola, Tute! La cuenta que te hiciste para jugar al Counter-Strike también sirve para CV Chat, donde la gente del club charla todos los días: juegos, música, política, memes y lo que venga.']);
  assert.deepEqual(cs.boton, ['Ir a saludar', 'https://chat.ejemplo.club/puente/saludar?j=cs16&de=mail']);
  assert.match(armarBienvenida({ nombre: 'Lola' }, 'worms', false).parrafos[0], /para jugar al Worms también sirve/);
  assert.match(armarBienvenida({ nombre: 'Eva' }, 'hotel', false).parrafos[0], /para entrar a CV Hotel también sirve/);
  assert.match(armarBienvenida({ nombre: 'Beto' }, '', false).parrafos[0], /^¡Hola, Beto! Con tu cuenta ya podés escribir en CV Chat, donde/);
  const en = armarBienvenida({ nombre: 'Mike' }, 'cs16', true);
  assert.match(en.parrafos[0], /^Hi, Mike! The account you made to play Counter-Strike also works on CV Chat, where/);
  assert.match(armarBienvenida({ nombre: 'Mike' }, '', true).parrafos[0], /^Hi, Mike! Your account lets you talk on CV Chat, where/);
  assert.equal(armarBienvenida({ nombre: '' }, '', false).asunto, 'Pasá a saludar por CV Chat');
  for (const id of Object.keys(saludar._test.JUEGOS)) for (const ing of [false, true]) assert.doesNotMatch(JSON.stringify(armarBienvenida({ nombre: 'X' }, id, ing)), /undefined|null|\d+ (personas|people)/);
});

test('el mail automático: de día, una vez, y no a quien ya escribió en el chat', async () => {
  const fueron = [];
  const falso = { on: () => true, hayLugarMasivo: () => true, idiomaDe: (id) => (id === 2 ? 'en' : 'es'), enviarRecordatorioConfirmacion: async () => ({ skip: true }),
    sendMail: async (to, asunto, titulo, parrafos, boton, pie, o) => { fueron.push([to, asunto, !!o.en, o.baja]); return true; } };
  const pasa = (ahora) => mail.revisar({ email: falso, ahora, pausaMs: 0, baja: (id) => 'baja' + id });
  assert.equal((await pasa(MEDIODIA + 14 * HORA)).bienvenidas, 0, 'a las 2 de la mañana no');
  assert.equal((await pasa(MEDIODIA)).bienvenidas, 2);
  assert.deepEqual(fueron, [['Tute@ejemplo.com', 'Tute, pasá a saludar por CV Chat', false, 'baja1'], ['Lola@ejemplo.com', 'Lola, come say hi on CV Chat', true, 'baja2']]);
  assert.equal((await pasa(MEDIODIA + 60e3)).bienvenidas, 0);
  assert.deepEqual(db.prepare("SELECT user_id FROM puente_bienvenida_mail WHERE tipo = 'bienvenida' ORDER BY user_id").all().map((f) => f.user_id), [1, 2, 3, 5], 'los que ya escribieron quedan como hechos');
});
