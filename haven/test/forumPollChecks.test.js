'use strict';

/**
 * A poll in a forum is a topic too (the forum's "Editor completo" and its
 * small box both post polls): its title and text get the same checks as a
 * topic sent with send-message. @everyone / @here in the text only ping from
 * those allowed to, and auto-mod reads the title and the text, not only the
 * question and the options.
 *
 *   node --test test/forumPollChecks.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const { createHarness, wait } = require('./socketServerHarness');

const h = createHarness(3661, 'forum-poll-checks');

test.before(() => h.start());
test.after(() => h.stop());

// Emit a poll and report what came back first: the poll arriving as a new
// message from this account, or a refusal (error-msg).
function poll(sock, userId, payload) {
  return new Promise((res) => {
    const done = (out) => { clearTimeout(t); sock.off('new-message', onMsg); sock.off('error-msg', onErr); res(out); };
    const onMsg = (d) => { if (d && d.message && Number(d.message.user_id) === Number(userId) && d.message.poll) done({ posted: d.message }); };
    const onErr = (m) => done({ refused: String(m || '') });
    const t = setTimeout(() => done({}), 3000);
    sock.on('new-message', onMsg);
    sock.on('error-msg', onErr);
    sock.emit('create-poll', payload);
  });
}

test('forum polls: the title and the text get the topic checks', async (t) => {
  const admin = await h.register('admin');
  const vecino = await h.register('vecino');
  const A = await h.connect(admin.token);
  const V = await h.connect(vecino.token);

  // A forum channel that both can post in
  let list = h.next(A, 'channels-list', (chs) => Array.isArray(chs) && chs.some((c) => c.name === 'encuestas'));
  A.emit('create-channel', { name: 'encuestas' });
  const code = (await list).find((c) => c.name === 'encuestas').code;
  list = h.next(A, 'channels-list', (chs) => Array.isArray(chs) && chs.some((c) => c.code === code && c.is_forum === 1));
  A.emit('toggle-channel-permission', { code, permission: 'forum' });
  assert.ok(await list, 'the channel is a forum');
  V.emit('join-channel', { code });
  await wait(300);
  for (const s of [A, V]) s.emit('enter-channel', { code });
  await wait(300);

  await t.test('a member cannot ping everyone from the text of a poll', async () => {
    const r = await poll(V, vecino.id, { title: 'Qué jugamos', body: 'Hola @everyone y @here, voten', question: '¿Qué jugamos?', options: ['Truco', 'Pool'] });
    assert.ok(r.posted, 'the poll was posted: ' + JSON.stringify(r));
    assert.ok(!/(^|[^​])@everyone/.test(r.posted.content) && !/(^|[^​])@here/.test(r.posted.content), 'no live @everyone / @here: ' + JSON.stringify(r.posted.content));
    assert.ok(r.posted.content.includes('@​everyone') && r.posted.content.includes('@​here'), 'the words stay, without the ping');
  });

  await t.test('an admin still can', async () => {
    const r = await poll(A, admin.id, { title: 'Aviso', body: 'Atención @everyone', question: '¿Leyeron?', options: ['Sí', 'No'] });
    assert.ok(r.posted, 'posted');
    assert.ok(r.posted.content.includes('Atención @everyone'), 'the admin ping stays');
  });

  await t.test('a plain poll topic keeps its text', async () => {
    const r = await poll(V, vecino.id, { title: 'Discos', body: 'Les dejo mi **lista**:\n# Uno', question: '¿Cuál?', options: ['A', 'B', 'C'], multiVote: true });
    assert.ok(r.posted, 'posted');
    assert.strictEqual(r.posted.content, 'Les dejo mi **lista**:\n# Uno');
    assert.deepStrictEqual(r.posted.poll.options, ['A', 'B', 'C']);
    assert.strictEqual(r.posted.poll.multiVote, true);
  });

  await t.test('auto-mod reads the title and the text', async () => {
    A.emit('update-server-setting', { key: 'automod_enabled', value: 'true' });
    await wait(400);
    // (a link to a bare IP address is always blocked while auto-mod is on)
    const enTexto = await poll(V, vecino.id, { title: 'Fotos', body: 'mirá http://192.0.2.1/foto.png', question: '¿Te gusta?', options: ['Sí', 'No'] });
    assert.ok(enTexto.refused && !enTexto.posted, 'a blocked link in the text is refused: ' + JSON.stringify(enTexto));
    await wait(300);
    const enTitulo = await poll(V, vecino.id, { title: 'http://192.0.2.1/x', body: 'hola', question: '¿Sí?', options: ['Sí', 'No'] });
    assert.ok(enTitulo.refused && !enTitulo.posted, 'a blocked link in the title is refused: ' + JSON.stringify(enTitulo));
    await wait(300);
    const bien = await poll(V, vecino.id, { title: 'Todo bien', body: 'sin enlaces', question: '¿Sí?', options: ['Sí', 'No'] });
    assert.ok(bien.posted, 'a clean poll still posts: ' + JSON.stringify(bien));
  });
});
