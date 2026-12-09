/**
 * CV Chat: las paginas de un hilo largo (src/db/messageThreads.js). Al abrirlo en una respuesta vieja (un enlace, un
 * aviso) va solo la parte alrededor de ella (threadMessagesAround), y al bajar la que sigue (threadMessagesAfter); al
 * subir, la anterior (threadMessagesPage, before). Todo en el mismo orden que el hilo entero (threadMessages: por fecha y,
 * con la misma fecha, por numero), sin repetir ni saltear respuestas entre paginas.
 */
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const { threadMessages, threadMessagesPage, threadMessagesAround, threadMessagesAfter } = require('../src/db/messageThreads');

function hilo(n) {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, display_name TEXT, avatar TEXT, avatar_shape TEXT,
      border TEXT, border_transform TEXT, animate_profile TEXT);
    CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER, content TEXT, created_at TEXT,
      reply_to INTEGER, edited_at TEXT, is_webhook INTEGER, webhook_username TEXT, webhook_avatar TEXT, imported_from TEXT,
      is_archived INTEGER, silent INTEGER, nsfw INTEGER, thread_id INTEGER, destruct_at TEXT, burn_seconds INTEGER);
  `);
  db.prepare("INSERT INTO users (id, username) VALUES (1, 'ana')").run();
  db.prepare("INSERT INTO messages (id, channel_id, user_id, content, created_at) VALUES (1, 1, 1, 'raiz', '2020-01-01 00:00:00')").run();
  const poner = db.prepare('INSERT INTO messages (id, channel_id, user_id, content, created_at, thread_id) VALUES (?, 1, 1, ?, ?, 1)');
  // Las de Discord tienen su fecha de alla: el numero no sigue a la fecha (las pares van antes), y hay fechas repetidas
  for (let i = 0; i < n; i++) {
    const id = 1000 + i * 7;
    const minuto = i % 2 ? i : Math.max(0, i - 3);
    poner.run(id, 'r' + i, `2020-01-02 ${String(Math.floor(minuto / 60)).padStart(2, '0')}:${String(minuto % 60).padStart(2, '0')}:00`);
  }
  return db;
}
const ids = (rows) => rows.map((m) => m.id);

test('alrededor de una respuesta: la mitad hasta ella y la otra mitad despues, en el orden del hilo', () => {
  const db = hilo(300);
  const todo = ids(threadMessages(db, 1));
  for (const i of [0, 1, 7, 150, 151, 280, 298, 299]) {
    const objetivo = todo[i];
    const p = threadMessagesAround(db, 1, { around: objetivo, limit: 50 });
    const desde = Math.max(0, i - 24), hasta = Math.min(todo.length, i + 26);
    assert.deepStrictEqual(ids(p.messages), todo.slice(desde, hasta), `alrededor de la ${i}`);
    assert.ok(ids(p.messages).includes(objetivo));
    assert.strictEqual(p.hasMore, desde > 0, `mas viejas, ${i}`);
    assert.strictEqual(p.hasNewer, hasta < todo.length, `mas nuevas, ${i}`);
  }
});

test('bajando y subiendo de a paginas se recorre el hilo entero, sin repetir ni saltear', () => {
  const db = hilo(237);
  const todo = ids(threadMessages(db, 1));
  const p = threadMessagesAround(db, 1, { around: todo[100], limit: 50 });
  let visto = ids(p.messages), nuevas = p.hasNewer, viejas = p.hasMore;
  while (nuevas) {
    const s = threadMessagesAfter(db, 1, { after: visto[visto.length - 1], limit: 50 });
    visto = visto.concat(ids(s.messages)); nuevas = s.hasNewer;
  }
  while (viejas) {
    const a = threadMessagesPage(db, 1, { before: visto[0], limit: 50 });
    visto = ids(a.messages).concat(visto); viejas = a.hasMore;
  }
  assert.deepStrictEqual(visto, todo);
});

test('una respuesta que no es de ese hilo: null (se abre en la ultima pagina); despues de la ultima: nada', () => {
  const db = hilo(20);
  const todo = ids(threadMessages(db, 1));
  assert.strictEqual(threadMessagesAround(db, 1, { around: 999999, limit: 50 }), null);
  assert.strictEqual(threadMessagesAround(db, 1, { around: 1, limit: 50 }), null); // (el primer mensaje no es respuesta)
  const p = threadMessagesAround(db, 1, { around: todo[5], limit: 50 });
  assert.deepStrictEqual(ids(p.messages), todo);
  assert.strictEqual(p.hasMore, false);
  assert.strictEqual(p.hasNewer, false);
  assert.deepStrictEqual(threadMessagesAfter(db, 1, { after: todo[todo.length - 1], limit: 50 }), { messages: [], hasNewer: false });
  assert.deepStrictEqual(threadMessagesAfter(db, 1, { after: 424242, limit: 50 }), { messages: [], hasNewer: false });
});
