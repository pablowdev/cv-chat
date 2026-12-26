import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

const require = createRequire(import.meta.url);
const mod = require('./bienvenida-mail.js');
const saludar = require('./saludar.js');

function crearDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL,
      display_name TEXT,
      is_guest INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE puente_emails (
      haven_user_id INTEGER PRIMARY KEY,
      email TEXT NOT NULL,
      confirmado INTEGER NOT NULL DEFAULT 0,
      idioma TEXT
    );
    CREATE TABLE puente_resumen_bajas (
      user_id INTEGER PRIMARY KEY,
      cuando INTEGER NOT NULL
    );
    CREATE TABLE bans (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL UNIQUE
    );
    CREATE TABLE puente_email_envios (
      enviado INTEGER NOT NULL,
      tipo TEXT NOT NULL,
      clave TEXT
    );
  `);
  return db;
}

const isoDe = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);

test('bienvenida-mail: manda bienvenida diferida solo a confirmados entre 3h y 7d sin baja y sin repetir', async () => {
  const db = crearDb();
  // (quien ya escribio en el chat sale del resumen por persona: panel-estadisticas.js)
  db.exec(`
    CREATE TABLE channels (id INTEGER PRIMARY KEY, is_dm INTEGER DEFAULT 0);
    CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER, is_webhook INTEGER DEFAULT 0);
    CREATE TABLE puente_est_u (user_id INTEGER, mes TEXT, canal_id INTEGER, n INTEGER);
    CREATE TABLE puente_est_estado (clave TEXT PRIMARY KEY, valor INTEGER);
    INSERT INTO puente_est_estado VALUES ('ultimo_u', 1);
    INSERT INTO puente_est_u VALUES (8, '2026-12', 1, 3);
  `);
  saludar.setup({ db, warn: () => {} });
  const prevFlag = process.env.PUENTE_BIENVENIDA_MAIL;
  process.env.PUENTE_BIENVENIDA_MAIL = '0';
  mod.setup({ db, log: () => {}, warn: () => {}, publicUrl: 'https://chat.circulovicioso.club' });
  if (prevFlag === undefined) delete process.env.PUENTE_BIENVENIDA_MAIL; else process.env.PUENTE_BIENVENIDA_MAIL = prevFlag;

  const ahora = Date.UTC(2026, 11, 15, 15, 0, 0); // (las 12 en Argentina)
  const insU = db.prepare('INSERT INTO users (id, username, display_name, is_guest, created_at) VALUES (?, ?, ?, ?, ?)');
  const insE = db.prepare('INSERT INTO puente_emails (haven_user_id, email, confirmado, idioma) VALUES (?, ?, ?, ?)');

  // 1: confirmado hace 4h -> SI
  insU.run(1, 'juan', 'Juan', 0, isoDe(ahora - 4 * 3600e3));
  insE.run(1, 'juan@example.com', 1, 'es');
  // 2: confirmado hace 1h -> todavia no (menos de 3h)
  insU.run(2, 'reciente', 'Reciente', 0, isoDe(ahora - 1 * 3600e3));
  insE.run(2, 'reciente@example.com', 1, 'es');
  // 3: confirmado hace 10 dias -> muy viejo (>7d)
  insU.run(3, 'viejo', 'Viejo', 0, isoDe(ahora - 10 * 864e5));
  insE.run(3, 'viejo@example.com', 1, 'es');
  // 4: confirmado hace 5h pero dado de baja -> NO
  insU.run(4, 'baja', 'Baja', 0, isoDe(ahora - 5 * 3600e3));
  insE.run(4, 'baja@example.com', 1, 'es');
  db.prepare('INSERT INTO puente_resumen_bajas (user_id, cuando) VALUES (4, ?)').run(ahora - 1000);
  // 5: invitado -> NO
  insU.run(5, 'inv', 'Inv', 1, isoDe(ahora - 5 * 3600e3));
  insE.run(5, 'inv@example.com', 1, 'es');
  // 6: confirmado hace 6h en ingles -> SI (en)
  insU.run(6, 'mike', 'Mike', 0, isoDe(ahora - 6 * 3600e3));
  insE.run(6, 'mike@example.com', 1, 'en');
  // 7: confirmado hace 5h pero baneado -> NO
  insU.run(7, 'baneado', 'Baneado', 0, isoDe(ahora - 5 * 3600e3));
  insE.run(7, 'baneado@example.com', 1, 'es');
  db.prepare('INSERT INTO bans (user_id) VALUES (7)').run();
  // 8: confirmado hace 5h, pero ya escribio en el chat -> NO
  insU.run(8, 'charla', 'Charla', 0, isoDe(ahora - 5 * 3600e3));
  insE.run(8, 'charla@example.com', 1, 'es');

  const enviados = [];
  const fakeEmail = {
    on: () => true,
    hayLugarMasivo: () => true,
    idiomaDe: (uid) => (uid === 6 ? 'en' : 'es'),
    enviarRecordatorioConfirmacion: async () => ({ ok: true }),
    sendMail: async (to, asunto, titulo, parrafos, boton, pie, opts) => {
      enviados.push({ to, asunto, titulo, parrafos, boton, pie, opts });
      return true;
    },
  };

  // De noche no sale
  const r0 = await mod.revisar({ email: fakeEmail, ahora: ahora - 4 * 3600e3, pausaMs: 0 });
  assert.equal(r0.bienvenidas, 0);
  const r1 = await mod.revisar({ email: fakeEmail, ahora, pausaMs: 0, baja: (uid) => `https://chat.circulovicioso.club/puente/resumen/baja?u=${uid}&t=abc` });
  assert.equal(r1.bienvenidas, 2);
  assert.equal(r1.recordatorios, 0);
  assert.deepEqual(enviados.map((x) => x.to), ['juan@example.com', 'mike@example.com']);
  assert.equal(enviados[0].asunto, 'Juan, pasá a saludar por CV Chat');
  assert.equal(enviados[0].parrafos.length, 1);
  assert.deepEqual(enviados[0].boton, ['Ir a saludar', 'https://chat.circulovicioso.club/puente/saludar?j=cv&de=mail']);
  assert.equal(enviados[0].opts.en, false);
  assert.match(enviados[0].opts.baja, /u=1/);
  assert.equal(enviados[1].asunto, 'Mike, come say hi on CV Chat');
  assert.equal(enviados[1].opts.en, true);

  // Segunda pasada inmediata: no repite nada
  const r2 = await mod.revisar({ email: fakeEmail, ahora, pausaMs: 0 });
  assert.equal(r2.bienvenidas, 0);
});

test('bienvenida-mail: manda recordatorios #1 (3h+) y #2 (36h+ y 24h despues del #1) a sin confirmar y frena con cupo', async () => {
  const db = crearDb();
  const prevFlag = process.env.PUENTE_BIENVENIDA_MAIL;
  process.env.PUENTE_BIENVENIDA_MAIL = '0';
  mod.setup({ db, log: () => {}, warn: () => {}, publicUrl: 'https://chat.circulovicioso.club' });
  if (prevFlag === undefined) delete process.env.PUENTE_BIENVENIDA_MAIL; else process.env.PUENTE_BIENVENIDA_MAIL = prevFlag;

  const t0 = Date.UTC(2026, 11, 15, 12, 0, 0);
  const insU = db.prepare('INSERT INTO users (id, username, display_name, is_guest, created_at) VALUES (?, ?, ?, ?, ?)');
  const insE = db.prepare('INSERT INTO puente_emails (haven_user_id, email, confirmado) VALUES (?, ?, ?)');

  // 10: sin confirmar hace 4h -> recordatorio #1
  insU.run(10, 'ana', 'Ana', 0, isoDe(t0 - 4 * 3600e3));
  insE.run(10, 'ana@example.com', 0);
  // 11: sin confirmar hace 1h -> todavia no
  insU.run(11, 'nuevo', 'Nuevo', 0, isoDe(t0 - 1 * 3600e3));
  insE.run(11, 'nuevo@example.com', 0);
  // 12: sin confirmar hace 20 dias -> fuera de ventana (>14d)
  insU.run(12, 'antiguo', 'Antiguo', 0, isoDe(t0 - 20 * 864e5));
  insE.run(12, 'antiguo@example.com', 0);
  // 14: sin confirmar hace 4h pero baneado -> nunca
  insU.run(14, 'baneado', 'Baneado', 0, isoDe(t0 - 4 * 3600e3));
  insE.run(14, 'baneado@example.com', 0);
  db.prepare('INSERT INTO bans (user_id) VALUES (14)').run();

  const llamados = [];
  let cupo = true;
  const fakeEmail = {
    on: () => true,
    hayLugarMasivo: () => cupo,
    idiomaDe: () => 'es',
    enviarRecordatorioConfirmacion: async (uid, intento) => {
      llamados.push({ uid, intento });
      return { ok: true };
    },
    sendMail: async () => true,
  };

  // Pasada 1: llega el #1 a Ana
  const r1 = await mod.revisar({ email: fakeEmail, ahora: t0, pausaMs: 0, foro: [] });
  assert.equal(r1.recordatorios, 1);
  assert.deepEqual(llamados, [{ uid: 10, intento: 1 }]);

  // 20 horas despues: todavia no paso 24h desde #1 (ni 36h desde registro) -> no manda #2
  const r2 = await mod.revisar({ email: fakeEmail, ahora: t0 + 20 * 3600e3, pausaMs: 0, foro: [] });
  assert.equal(r2.recordatorios, 1); // (el que si llega es #1 para user 11!)
  assert.deepEqual(llamados, [{ uid: 10, intento: 1 }, { uid: 11, intento: 1 }]);

  // 34 horas despues (Ana lleva 38h desde registro y 34h desde #1): llega el #2 a Ana
  const r3 = await mod.revisar({ email: fakeEmail, ahora: t0 + 34 * 3600e3, pausaMs: 0, foro: [] });
  assert.equal(r3.recordatorios, 1);
  assert.deepEqual(llamados[2], { uid: 10, intento: 2 });

  // Si no hay cupo masivo, no manda nada
  cupo = false;
  const r4 = await mod.revisar({ email: fakeEmail, ahora: t0 + 60 * 3600e3, pausaMs: 0, foro: [] });
  assert.equal(r4.recordatorios, 0);
  assert.equal(r4.bienvenidas, 0);
});
