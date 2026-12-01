// Confirmar el email (email.js), que hace falta para usar CV Chat: el codigo de 6 numeros del mail confirma solo el
// email al que se mando, vence, tiene 5 intentos y se usa una vez; el enlace del mail sirve una sola vez; un email
// confirmado en otra cuenta no se puede usar; hay un tope de mails por hora; y los ultimos lugares del dia quedan para
// los codigos. Sin mandar mails de verdad (fetch es de mentira).
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

process.env.PUENTE_RESEND_KEY = 're_prueba';
process.env.PUENTE_EMAIL_DE = 'CV Chat <no-responder@ejemplo.com>';
process.env.PUENTE_PRUEBA = '1';
delete process.env.PUENTE_BREVO_KEY;
const enviados = [];
globalThis.fetch = async (url, o) => { enviados.push({ url: String(url), cuerpo: JSON.parse(o.body) }); return { ok: true, status: 200, text: async () => '' }; };

const require = createRequire(import.meta.url);
const email = require('../email.js');
const db = baseDePrueba();
for (let i = 1; i <= 8; i++) cuenta(db, i, 'cuenta' + i);
const codigos = [];
email.setup({
  db, warn() {}, publicUrl: 'https://chat.ejemplo.com', appName: () => 'CV Chat', setPassword: () => {},
  log: (m) => { const x = /codigo para confirmar el de Haven #(\d+): (\d{6})/.exec(m); if (x) codigos.push({ uid: Number(x[1]), codigo: x[2] }); },
});
const ultimo = (uid) => codigos.filter((c) => c.uid === uid).pop().codigo;
const otro = (c) => String((Number(c) + 1) % 1e6).padStart(6, '0');

test('guardar el email manda el codigo en el asunto y queda sin confirmar', async () => {
  assert.deepEqual(await email.saveAndVerify(1, '  Ana@Ejemplo.com '), { ok: true, confirmado: false });
  assert.deepEqual(email.status(1), { email: 'ana@ejemplo.com', confirmado: false });
  const m = enviados.at(-1);
  assert.match(m.url, /api\.resend\.com/);
  assert.deepEqual(m.cuerpo.to, ['ana@ejemplo.com']);
  assert.ok(m.cuerpo.subject.startsWith(ultimo(1)));
});

test('el codigo correcto confirma el email y se borra', () => {
  assert.equal(email.confirmarConCodigo(1, ' ' + ultimo(1) + ' ').ok, true);
  assert.equal(email.status(1).confirmado, true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM puente_email_codigos WHERE haven_user_id = 1').get().n, 0);
});

test('un codigo equivocado no; despues de 5 intentos, ni el correcto (hasta pedir otro)', async () => {
  await email.saveAndVerify(2, 'beto@ejemplo.com');
  const bueno = ultimo(2);
  for (let i = 0; i < 5; i++) assert.match(email.confirmarConCodigo(2, otro(bueno)).error, /no es/);
  assert.match(email.confirmarConCodigo(2, bueno).error, /Demasiados intentos/);
  assert.equal(email.status(2).confirmado, false);
  await email.resend(2);
  assert.equal(email.confirmarConCodigo(2, ultimo(2)).ok, true);
});

test('si se pide para otro email, el codigo viejo ya no sirve', async () => {
  await email.saveAndVerify(3, 'a@ejemplo.com');
  const viejo = ultimo(3);
  await email.saveAndVerify(3, 'b@ejemplo.com');
  assert.ok(email.confirmarConCodigo(3, viejo).error);
  assert.equal(email.confirmarConCodigo(3, ultimo(3)).email, 'b@ejemplo.com');
});

test('si el email cambio por otro camino, el codigo no lo confirma', async () => {
  await email.saveAndVerify(4, 'x@ejemplo.com');
  db.prepare("UPDATE puente_emails SET email = 'y@ejemplo.com' WHERE haven_user_id = 4").run();
  assert.match(email.confirmarConCodigo(4, ultimo(4)).error, /venció/);
  assert.equal(email.status(4).confirmado, false);
});

test('un codigo vencido no sirve', async () => {
  await email.saveAndVerify(5, 'vence@ejemplo.com');
  db.prepare('UPDATE puente_email_codigos SET vence = ? WHERE haven_user_id = 5').run(Date.now() - 1);
  assert.match(email.confirmarConCodigo(5, ultimo(5)).error, /venció/);
});

test('un email confirmado en otra cuenta no se puede usar; uno invalido tampoco', async () => {
  assert.match((await email.saveAndVerify(6, 'ANA@ejemplo.com')).error, /otra cuenta/);
  assert.match((await email.saveAndVerify(6, 'no-es-un-email')).error, /válido/);
  assert.equal(email.status(6).email, null);
});

test('el enlace del mail confirma una sola vez', async () => {
  await email.saveAndVerify(7, 'eva@ejemplo.com');
  const token = /confirmar\?t=([0-9a-f]+)/.exec(enviados.at(-1).cuerpo.text)[1];
  assert.equal(email.confirm(token).ok, true);
  assert.ok(email.confirm(token).error);
  assert.equal(email.status(7).confirmado, true);
});

test('mas de 4 mails de confirmacion por hora: frena', async () => {
  for (let i = 0; i < 4; i++) assert.equal((await email.saveAndVerify(8, `f${i}@ejemplo.com`)).ok, true);
  assert.match((await email.saveAndVerify(8, 'f9@ejemplo.com')).error, /varios mails/);
});

test('los ultimos lugares del dia quedan para los codigos', async () => {
  const ahora = Date.now();
  for (let i = 0; i < 80; i++) db.prepare("INSERT INTO puente_email_salidos (enviado, via) VALUES (?, 'resend')").run(ahora);
  const mail = (opts) => email.sendMail('z@ejemplo.com', 'asunto', 'titulo', ['hola'], ['Ir', 'https://chat.ejemplo.com'], 'pie', opts);
  assert.equal(await mail({}), false);
  assert.equal(await mail({ codigo: true }), true);
});
