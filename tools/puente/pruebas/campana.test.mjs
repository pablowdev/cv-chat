// La campanita (campana.js): las respuestas y menciones de un canal del chat llevan al mensaje en el chat; las del foro
// (desde el 5/12/2026) son avisos del foro, con el nombre del tema, que llevan al tema en la web del foro (/ir).
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const campana = require('../campana.js');
const db = baseDePrueba();
db.exec(`CREATE TABLE channels (id INTEGER PRIMARY KEY, code TEXT, name TEXT, is_dm INTEGER DEFAULT 0, is_forum INTEGER DEFAULT 0);
  CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER, content TEXT, title TEXT, thread_id INTEGER, reply_to INTEGER);
  CREATE TABLE puente_autores (message_id INTEGER, discord_user_id TEXT);
  CREATE TABLE puente_vinculos (discord_user_id TEXT, haven_user_id INTEGER);
  INSERT INTO channels (id, code, name, is_forum) VALUES (1, 'c0000001', 'general', 0), (2, 'f0000002', 'tech', 1);
  INSERT INTO messages (id, channel_id, user_id, content, title, thread_id) VALUES
    (10, 2, 3, 'Gordos, alguien uso Qwen en local?', 'IA LOCAL', NULL),
    (11, 2, 1, 'Yo lo probe', NULL, 10),
    (20, 1, 1, 'hola a todos', NULL, NULL);`);
cuenta(db, 1, 'PabloW');
cuenta(db, 2, 'ucixge');
cuenta(db, 3, 'katango');
campana.setup({ db, io: null, log() {}, warn() {}, publicUrl: 'https://chat.ejemplo.club' });
const avisos = (uid) => db.prepare('SELECT origen, titulo, texto, url FROM puente_campana WHERE user_id = ? ORDER BY id').all(uid).map((r) => ({ ...r }));

test('una respuesta en el foro: aviso del foro con el tema, que lleva a la web del foro', () => {
  campana.deMensaje({ channelCode: 'f0000002', parentId: 10, message: { id: 12, user_id: 2, username: 'ucixge', content: 'Con una 3090 @katango', reply_to: 11, thread_id: 10 } }, true);
  assert.deepEqual(avisos(1), [{ origen: 'foro', titulo: 'ucixge te respondió en "IA LOCAL"', texto: 'Con una 3090 @katango', url: 'https://foro.ejemplo.club/ir?mensaje=12' }]);
  assert.deepEqual(avisos(3).map((a) => [a.origen, a.titulo, a.url]), [['foro', 'ucixge te mencionó en "IA LOCAL"', 'https://foro.ejemplo.club/ir?mensaje=12']]);
  assert.equal(avisos(2).length, 0, 'a quien escribio, nada');
});

test('una mencion en un tema nuevo del foro: el tema', () => {
  db.prepare('INSERT INTO messages (id, channel_id, user_id, content, title) VALUES (13, 2, 3, ?, ?)').run('Que opinan @ucixge', 'Mouses verticales');
  campana.deMensaje({ channelCode: 'f0000002', message: { id: 13, user_id: 3, username: 'katango', content: 'Que opinan @ucixge' } }, false);
  assert.deepEqual(avisos(2).map((a) => [a.origen, a.titulo, a.url]), [['foro', 'katango te mencionó en "Mouses verticales"', 'https://foro.ejemplo.club/ir?mensaje=13']]);
});

test('una respuesta en un canal del chat: como siempre, al mensaje en el chat', () => {
  campana.deMensaje({ channelCode: 'c0000001', message: { id: 21, user_id: 3, username: 'katango', content: 'hola!', reply_to: 20 } }, false);
  const a = avisos(1).at(-1);
  assert.deepEqual([a.origen, a.titulo, a.url], ['chat', 'katango te respondió en #general', 'https://chat.ejemplo.club/app?channel=c0000001&message=21']);
});
