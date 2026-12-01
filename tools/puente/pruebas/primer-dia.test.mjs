// El primer dia de alguien nuevo (primer-dia.js): solo cuentas de menos de 24 horas, no invitados, una sola vez,
// despues de confirmar el email; los canales, por movimiento de la ultima hora (sin privados, foros ni de solo lectura).
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const primer = require('../primer-dia.js');
const db = baseDePrueba();
db.exec(`ALTER TABLE users ADD COLUMN created_at TEXT;
  CREATE TABLE channels (id INTEGER PRIMARY KEY, code TEXT, name TEXT, is_dm INTEGER DEFAULT 0, is_group INTEGER DEFAULT 0, is_self_dm INTEGER DEFAULT 0,
    read_only INTEGER DEFAULT 0, is_forum INTEGER DEFAULT 0, text_enabled INTEGER DEFAULT 1);
  CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER, content TEXT, created_at TEXT, imported_from TEXT,
    is_webhook INTEGER DEFAULT 0, type TEXT DEFAULT 'user');
  INSERT INTO channels (id, code, name, is_dm, read_only, is_forum) VALUES (1, 'c-general', 'general', 0, 0, 0), (2, 'c-politica', 'politica', 0, 0, 0),
    (3, 'c-dm', 'dm', 1, 0, 0), (4, 'c-anuncios', 'anuncios', 0, 1, 0), (5, 'c-foro', 'foro', 0, 0, 1);`);
const utc = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const ahora = Date.now();
cuenta(db, 1, 'nueva'); cuenta(db, 2, 'vieja'); cuenta(db, 3, 'visita', { invitado: true });
db.prepare('UPDATE users SET created_at = ? WHERE id IN (1, 3)').run(utc(ahora - 2 * 3600e3));
db.prepare('UPDATE users SET created_at = ? WHERE id = 2').run(utc(ahora - 3 * 864e5));
let id = 0;
const msj = (canal, hace, n = 1, extra = {}) => { for (let i = 0; i < n; i++) db.prepare('INSERT INTO messages (id, channel_id, user_id, content, created_at, imported_from, is_webhook) VALUES (?, ?, 2, ?, ?, ?, ?)').run(++id, canal, 'hola', utc(ahora - hace), extra.importado || null, extra.webhook ? 1 : 0); };
primer.setup({ db, log() {}, warn() {} });
async function pedir(uid, metodo, ruta) {
  let salida = null;
  const h = { sessionUser: () => (uid ? { id: uid } : null), json: (res, code, body) => { salida = { code, body }; return true; } };
  await primer.handle({ method: metodo }, { setHeader() {} }, ruta, null, h);
  return salida;
}

test('los canales: los de mas movimiento de la ultima hora, sin privados, foros ni de solo lectura', () => {
  assert.deepEqual(primer.canalesVivos(), [], 'sin mensajes, ninguno');
  msj(1, 20 * 3600e3, 5);             // general: mucho, pero ayer
  assert.deepEqual(primer.canalesVivos(), ['c-general'], 'sin nada en la ultima hora, el del ultimo dia');
  msj(2, 10 * 60e3, 3); msj(1, 30 * 60e3, 1);
  msj(3, 5 * 60e3, 9); msj(4, 5 * 60e3, 9); msj(5, 5 * 60e3, 9);   // privado, solo lectura y foro: no
  msj(1, 5 * 60e3, 9, { importado: 'discord' }); msj(1, 5 * 60e3, 9, { webhook: true });   // importados y bots: no
  assert.deepEqual(primer.canalesVivos(), ['c-politica', 'c-general']);
});

test('una cuenta nueva con el email confirmado: nuevo, una sola vez', async () => {
  const a = await pedir(1, 'GET', '/puente/api/primer-dia');
  assert.equal(a.code, 200);
  assert.deepEqual(a.body, { nuevo: true, canales: ['c-politica', 'c-general'] });
  assert.equal((await pedir(1, 'POST', '/puente/api/primer-dia/visto')).code, 200);
  assert.deepEqual((await pedir(1, 'GET', '/puente/api/primer-dia')).body, { nuevo: false });
});

test('una cuenta vieja, un invitado o sin sesion: no', async () => {
  assert.deepEqual((await pedir(2, 'GET', '/puente/api/primer-dia')).body, { nuevo: false });
  assert.deepEqual((await pedir(3, 'GET', '/puente/api/primer-dia')).body, { nuevo: false });
  assert.equal((await pedir(null, 'GET', '/puente/api/primer-dia')).code, 401);
});

test('con el email sin confirmar, espera', async () => {
  process.env.PUENTE_RESEND_KEY = 're_prueba'; process.env.PUENTE_EMAIL_DE = 'CV Chat <no@ejemplo.com>';
  const email = require('../email.js');
  email.setup({ db, log() {}, warn() {}, publicUrl: 'https://chat.ejemplo.com', appName: () => 'CV Chat', setPassword: () => {} });
  cuenta(db, 4, 'otra');
  db.prepare('UPDATE users SET created_at = ? WHERE id = 4').run(utc(ahora - 3600e3));
  db.prepare("INSERT INTO puente_emails (haven_user_id, email, confirmado) VALUES (4, 'otra@ejemplo.com', 0)").run();
  assert.deepEqual((await pedir(4, 'GET', '/puente/api/primer-dia')).body, { nuevo: false, esperar: true });
  db.prepare('UPDATE puente_emails SET confirmado = 1 WHERE haven_user_id = 4').run();
  assert.equal((await pedir(4, 'GET', '/puente/api/primer-dia')).body.nuevo, true);
});
