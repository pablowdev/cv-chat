// Los desbaneos de CV Chat con Discord (baneos.js): si desbanean en CV Chat a una cuenta vinculada que tambien esta
// baneada en Discord, el puente la desbanea alla (checkHaven). Mientras eso no pasa (Discord tarda o da error, o el
// puente recien arranca), el repaso (reconcile) la sigue viendo baneada en Discord, y no la tiene que volver a banear en
// CV Chat. Antes la volvia a banear: el dueño desbaneo una cuenta el 4/12/2026 y a los 4 minutos estaba baneada otra vez
// (Discord contestaba 400 al desbaneo del puente y el repaso, al reiniciar, la volvio a banear).
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const baneos = require('../baneos.js');

const GUILD = 'g1';
const db = baseDePrueba();
db.exec(`CREATE TABLE bans (id INTEGER PRIMARY KEY, user_id INTEGER, banned_by INTEGER, reason TEXT,
           created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
         CREATE TABLE ban_appeals (id INTEGER PRIMARY KEY, user_id INTEGER, appeal TEXT);
         CREATE TABLE puente_vinculos (haven_user_id INTEGER, discord_user_id TEXT);`);
cuenta(db, 1, 'admin', { admin: true });
cuenta(db, 2, 'musa');
cuenta(db, 3, 'otra');
db.prepare('INSERT INTO puente_vinculos (haven_user_id, discord_user_id) VALUES (2, ?)').run('500');
db.prepare('INSERT INTO puente_vinculos (haven_user_id, discord_user_id) VALUES (3, ?)').run('600');

// Discord de mentira: quien esta baneado y que contesta al sacar un baneo
const enDiscord = new Set(['500']);
let alDesbanear = { __error: 400 };
const api = async (metodo, ruta) => {
  if (metodo === 'GET' && ruta.startsWith(`/guilds/${GUILD}/bans?`)) return [...enDiscord].map((id) => ({ user: { id } }));
  const m = ruta.match(/^\/guilds\/g1\/bans\/(\d+)$/);
  if (!m) return { __error: 404 };
  if (metodo === 'DELETE') { if (!alDesbanear.__error) enDiscord.delete(m[1]); return alDesbanear; }
  if (metodo === 'PUT') { enDiscord.add(m[1]); return {}; }
  return enDiscord.has(m[1]) ? { user: { id: m[1] }, reason: '' } : { __error: 404 };
};
const intervalo = globalThis.setInterval;
globalThis.setInterval = (fn, ms) => { const t = intervalo(fn, ms); t.unref(); return t; };
baneos.setup({ db, io: null, api, log() {}, warn() {}, getGuildId: () => GUILD });
globalThis.setInterval = intervalo;
const { checkHaven, reconcile } = baneos._test;

const baneada = (id) => !!db.prepare('SELECT 1 FROM bans WHERE user_id = ?').get(id);
const anotada = (id) => !!db.prepare('SELECT 1 FROM puente_baneos WHERE haven_user_id = ?').get(id);

test('baneada en Discord: el repaso la banea en CV Chat', async () => {
  await reconcile();
  assert.equal(baneada(2), true);
  assert.equal(anotada(2), true);
});

test('desbaneada en CV Chat y Discord da error: el repaso no la vuelve a banear', async () => {
  db.prepare('DELETE FROM bans WHERE user_id = 2').run(); // el "Desbanear" del panel de admin
  await checkHaven(); // Discord contesta 400: alla sigue baneada
  assert.equal(enDiscord.has('500'), true);
  await reconcile();
  assert.equal(baneada(2), false);
  assert.equal(anotada(2), true); // queda pendiente: checkHaven lo sigue intentando
});

test('cuando Discord deja, checkHaven la desbanea alla y borra lo anotado', async () => {
  alDesbanear = {};
  await checkHaven();
  assert.equal(enDiscord.has('500'), false);
  assert.equal(anotada(2), false);
  await reconcile();
  assert.equal(baneada(2), false);
});

test('un baneo nuevo en Discord se sigue copiando a CV Chat', async () => {
  enDiscord.add('600');
  await reconcile();
  assert.equal(baneada(3), true);
  assert.equal(anotada(3), true);
});
