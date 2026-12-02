// Pasar el historial de Discord a la cuenta (historial-mover.js): con pocos mensajes en el momento; con muchos, en
// tandas en segundo plano devolviendo el hilo entre una y otra (antes trababa el chat), siguiendo despues de un
// reinicio, sin tocar lo que no es del historial importado y dejando de mover si la cuenta ya no esta.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const mover = require('../historial-mover.js');
const db = baseDePrueba();
db.exec(`CREATE TABLE messages (id INTEGER PRIMARY KEY, user_id INTEGER, content TEXT, imported_from TEXT, webhook_username TEXT);
  CREATE TABLE puente_autores (message_id INTEGER PRIMARY KEY, discord_user_id TEXT NOT NULL);
  CREATE INDEX idx_autores ON puente_autores(discord_user_id);`);
cuenta(db, 1, 'discord-historial');
cuenta(db, 2, 'ana');
cuenta(db, 3, 'beto');
cuenta(db, 4, 'caro');
const avisos = [];
mover.setup({ db, log: (m) => avisos.push(m), warn: (...a) => avisos.push('WARN ' + a.join(' ')), sinReloj: true, enElMomento: 5, tanda: 3 });

let sig = 100;
function historial(discord, n, extra = {}) {
  for (let i = 0; i < n; i++) {
    const id = sig++;
    db.prepare('INSERT INTO messages (id, user_id, content, imported_from, webhook_username) VALUES (?, 1, ?, ?, ?)')
      .run(id, 'hola ' + id, extra.noImportado && i === 0 ? null : 'discord', 'Nombre ' + discord);
    db.prepare('INSERT INTO puente_autores (message_id, discord_user_id) VALUES (?, ?)').run(id, discord);
  }
}
const deCuenta = (u) => db.prepare('SELECT COUNT(*) n FROM messages WHERE user_id = ? AND imported_from IS NULL AND webhook_username IS NULL').get(u).n;
const pendientes = () => db.prepare('SELECT COUNT(*) n FROM puente_historial_pendiente').get().n;

test('con pocos mensajes, en el momento', () => {
  historial('d-ana', 4);
  assert.equal(mover.mover(2, 'd-ana'), 4);
  assert.equal(deCuenta(2), 4);
  assert.equal(pendientes(), 0, 'nada queda anotado');
});

test('con muchos, en tandas: queda anotado, pasa todo y entre tanda y tanda el hilo queda libre', async () => {
  historial('d-beto', 11);
  assert.equal(mover.mover(3, 'd-beto'), 11, 'devuelve cuantos van a pasar');
  assert.equal(pendientes(), 1);
  assert.ok(deCuenta(3) < 11, 'no pasa todo junto');
  let corrio = 0;
  const latido = setInterval(() => corrio++, 0);
  await mover.seguir();
  clearInterval(latido);
  assert.equal(deCuenta(3), 11);
  assert.equal(pendientes(), 0);
  assert.ok(corrio > 0, 'algo mas corrio mientras pasaba');
  assert.ok(avisos.some((a) => /11 mensajes de Discord d-beto pasados a Haven #3/.test(a)));
});

test('despues de un reinicio sigue desde donde iba, y lo que no es del historial importado no se toca', async () => {
  historial('d-caro', 9, { noImportado: true });
  const primero = db.prepare("SELECT MIN(message_id) m FROM puente_autores WHERE discord_user_id = 'd-caro'").get().m;
  // Como si se hubiera cortado despues de la primera tanda (los 3 primeros ya pasados)
  db.prepare("UPDATE messages SET user_id = 4, imported_from = NULL, webhook_username = NULL WHERE id IN (?, ?, ?) AND imported_from = 'discord'").run(primero, primero + 1, primero + 2);
  db.prepare("INSERT INTO puente_historial_pendiente (discord_user_id, haven_user_id, desde, creado) VALUES ('d-caro', 4, ?, 1)").run(primero + 2);
  await mover.seguir();
  assert.equal(db.prepare("SELECT COUNT(*) n FROM messages WHERE user_id = 4").get().n, 8, 'los 8 importados son de la cuenta');
  assert.equal(db.prepare('SELECT user_id u FROM messages WHERE id = ?').get(primero).u, 1, 'el que no venia del historial importado queda como estaba');
  assert.equal(pendientes(), 0);
});

test('si la cuenta ya no esta, deja de mover sin errores', async () => {
  cuenta(db, 5, 'dani');
  historial('d-dani', 8);
  mover.mover(5, 'd-dani');
  db.prepare('DELETE FROM users WHERE id = 5').run();
  await mover.seguir();
  assert.equal(pendientes(), 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM messages WHERE user_id = 5').get().n, 0);
  assert.ok(avisos.some((a) => /WARN historial: la cuenta Haven #5 ya no esta/.test(a)));
});

test('olvidar deja de pasar lo de ese Discord', async () => {
  cuenta(db, 6, 'eze');
  historial('d-eze', 7);
  mover.mover(6, 'd-eze');
  mover.olvidar('d-eze');
  await mover.seguir();
  assert.equal(pendientes(), 0);
  assert.equal(deCuenta(6), 0);
});
