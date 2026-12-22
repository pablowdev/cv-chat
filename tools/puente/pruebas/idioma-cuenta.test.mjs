// El idioma de la cuenta (idioma.js): la que se crea desde la pantalla en ingles queda en ingles, y en un navegador nuevo el
// club ya se abre asi (la cookie va con la del dispositivo, dospasos.js) y el codigo por mail llega en ese idioma (email.js)
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

process.env.PUENTE_RESEND_KEY = 're_prueba';
process.env.PUENTE_EMAIL_DE = 'CV Chat <no-responder@ejemplo.com>';
delete process.env.PUENTE_BREVO_KEY;
const asuntos = [];
globalThis.fetch = async (_url, o) => { asuntos.push(JSON.parse(o.body).subject); return { ok: true, status: 200, text: async () => '' }; };

const require = createRequire(import.meta.url);
const idioma = require('../idioma.js'), dospasos = require('../dospasos.js'), email = require('../email.js');
const db = baseDePrueba();
for (let i = 1; i <= 6; i++) cuenta(db, i, 'cuenta' + i);
const nada = () => {};
idioma.setup({ db, warn: nada });
email.setup({ db, warn: nada, log: nada, publicUrl: 'https://chat.circulovicioso.club', appName: () => 'CV Chat', setPassword: nada });
dospasos.setup({ db, warn: nada, log: nada, email, dominio: () => 'circulovicioso.club' });
const pedido = (cookie = '') => ({ headers: { host: 'chat.circulovicioso.club', cookie } });

test('una cuenta sin idioma elegido: solo la cookie del dispositivo, como siempre', () => {
  const c = dospasos.recordar(pedido(), 1);
  assert.equal(c.length, 1);
  assert.match(c[0], /^cv_disp=[\w-]{43}; Domain=circulovicioso\.club; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax$/);
});

test('la cuenta en ingles, en un navegador donde no se eligio ninguno: tambien la del idioma, para todo el club', () => {
  idioma.guardar(2, 'en');
  const c = dospasos.recordar(pedido('cv_origen=x'), 2);
  assert.equal(c.length, 2);
  assert.equal(c[1], 'cv_lang=en; Path=/; Max-Age=31536000; SameSite=Lax; Domain=.circulovicioso.club; Secure');
  assert.ok(!/HttpOnly/.test(c[1]), 'la leen las paginas');
});

test('si en ese navegador ya se eligio un idioma, vale ese', () => {
  assert.equal(dospasos.recordar(pedido('cv_lang=es'), 2).length, 1);
  assert.equal(dospasos.recordar(pedido('cv_lang=en'), 2).length, 1);
  idioma.guardar(2, 'auto');
  assert.equal(idioma.paraNavegadorNuevo(pedido(), 2), null);
});

test('el codigo para confirmar el email: en el idioma de la cuenta; sin elegir, segun el navegador y el pais', async () => {
  const pista = { ip: '', lang: 'es-AR,es;q=0.9' };
  idioma.guardar(3, 'en');
  await email.saveAndVerify(3, 'c3@ejemplo.com', pista);
  assert.match(asuntos.at(-1), /^\d{6} is your code to confirm your email on CV Chat$/);
  await email.saveAndVerify(4, 'c4@ejemplo.com', pista);
  assert.match(asuntos.at(-1), /^\d{6} es tu código para confirmar tu email en CV Chat$/);
});

test('los tres caminos para crearse la cuenta avisan que la pantalla estaba en ingles', () => {
  const PUENTE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), v = fs.readFileSync(path.join(PUENTE, 'vincular.js'), 'utf8');
  const cuerpo = (desde) => { const i = v.indexOf(desde); assert.ok(i > 0, desde); return v.slice(i, v.indexOf('\n}', i)); };
  assert.match(cuerpo('async function sesionNueva('), /naceEnIngles\(id\)[\s\S]*dospasos\.sesionNueva\(/, 'el formulario: antes de armar la respuesta');
  assert.match(cuerpo('async function registerThroughHaven('), /en=1[\s\S]*naceEnIngles\(/, 'con Discord y con la cuenta del foro viejo');
  assert.match(fs.readFileSync(path.join(PUENTE, 'web', 'login.js'), 'utf8'), /en \? \{ en: true \} : \{\}/);
});
