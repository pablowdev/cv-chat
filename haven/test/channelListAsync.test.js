'use strict';

// A password login followed by the real get-channels Socket.IO handler, and the private-room, role-gate, DM and
// unread fields of the channel list.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setImmediate: nextTurn } = require('node:timers/promises');

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'haven-channel-list-async-'));
process.env.HAVEN_DATA_DIR = DATA;
process.env.JWT_SECRET = 'channel-list-async-secret';
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const database = require('../src/database');
const createPermissions = require('../src/socketHandlers/permissions');
const createChannelLists = require('../src/socketHandlers/channelList');
const registerChannels = require('../src/socketHandlers/channels');
const db = database.initDatabase();
const sqliteAsync = db.async;
require('../src/forumUnread').ensureTable(db);
db.exec('DELETE FROM channel_members; DELETE FROM messages; DELETE FROM channels;');
const password = 'channeltest12345';
const hash = bcrypt.hashSync(password, 4);
const users = {};
for (const [name, admin, guest] of [['admin', 1, 0], ['alice', 0, 0], ['bob', 0, 0], ['moderator', 0, 0], ['healer', 0, 0], ['guest', 0, 1]]) {
  users[name] = db.prepare('INSERT INTO users (username, password_hash, is_admin, is_guest) VALUES (?, ?, ?, ?)').run(name, hash, admin, guest).lastInsertRowid;
}
db.prepare('UPDATE users SET display_name = ?, avatar_shape = ? WHERE id = ?').run('Bobby', 'hex', users.bob);
const makeRole = (name, permissions) => {
  const id = db.prepare("INSERT INTO roles (name, scope, level) VALUES (?, 'server', 40)").run(name).lastInsertRowid;
  for (const permission of permissions) db.prepare('INSERT INTO role_permissions (role_id, permission, allowed) VALUES (?, ?, 1)').run(id, permission);
  return id;
};
const gatedRole = makeRole('Gated', []);
const seeAllRole = makeRole('See all', ['view_all_channels']);
const scopedRole = makeRole('Room manager', ['manage_channel_settings', 'kick_user', 'read_only_override']);
db.prepare('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)').run(users.moderator, seeAllRole);
const channels = {};
let code = 0x10000000;
function channel(name, opts = {}) {
  const id = db.prepare(`
    INSERT INTO channels (name, code, created_by, is_dm, is_group, is_private, code_visibility, read_only, is_forum, role_gate, parent_channel_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(name, (++code).toString(16), users.bob, opts.dm || 0, opts.group || 0, opts.private || 0,
    opts.private ? 'private' : 'public', opts.readOnly || 0, opts.forum || 0,
    opts.gate ? JSON.stringify({ mode: 'all', roles: [gatedRole] }) : null, opts.parent || null).lastInsertRowid;
  channels[name] = id;
  return id;
}
const general = channel('general');
// Upstream's channel-type link must survive both sync and async room lists.
db.prepare('UPDATE channels SET type_id = ? WHERE id = ?').run(2, general);
const privateRoom = channel('private', { private: 1 });
const gated = channel('gated', { gate: true, private: 1 });
const readOnly = channel('read-only', { readOnly: 1 });
const child = channel('child', { parent: privateRoom });
const forum = channel('forum', { forum: 1 });
const dm = channel('dm', { dm: 1 });
const self = channel('self', { dm: 1 });
const group = channel('group', { dm: 1, group: 1 });
const otherDm = channel('other-dm', { dm: 1 });
const member = db.prepare('INSERT INTO channel_members (channel_id, user_id, joined_at) VALUES (?, ?, ?)');
for (const id of [general, privateRoom, gated, readOnly, child, forum, dm, self, group]) member.run(id, users.alice, '2026-01-02 10:00:00');
for (const id of [dm, group, otherDm]) member.run(id, users.bob, '2026-01-02 10:00:00');
member.run(otherDm, users.moderator, '2026-01-02 10:00:00');
member.run(general, users.moderator, '2026-01-02 10:00:00');
db.prepare('INSERT INTO dm_group_invites (channel_id, user_id, invited_by) VALUES (?, ?, ?)').run(group, users.guest, users.alice);
db.prepare('INSERT INTO user_roles (user_id, role_id, channel_id) VALUES (?, ?, ?)').run(users.alice, scopedRole, privateRoom);
db.prepare('INSERT INTO user_roles (user_id, role_id, channel_id) VALUES (?, ?, ?)').run(users.alice, scopedRole, readOnly);
db.prepare('INSERT INTO user_role_perms (user_id, role_id, permission, allowed, channel_id) VALUES (?, ?, ?, 0, ?)').run(users.alice, scopedRole, 'manage_sub_channels', privateRoom);
db.prepare("INSERT OR REPLACE INTO server_settings (key, value) VALUES ('default_join_channels', ?)").run(JSON.stringify([general]));
const post = db.prepare('INSERT INTO messages (channel_id, user_id, content, type, thread_id, created_at) VALUES (?, ?, ?, ?, ?, ?)');
const first = post.run(general, users.bob, 'read', 'user', null, '2026-01-03 00:00:00').lastInsertRowid;
post.run(general, null, 'imported', 'user', null, '2026-01-03 00:01:00');
post.run(general, users.alice, 'own', 'user', null, '2026-01-03 00:02:00');
post.run(general, users.bob, 'notice', 'notice', null, '2026-01-03 00:03:00');
post.run(general, users.bob, 'reply', 'user', first, '2026-01-03 00:04:00');
post.run(group, users.bob, 'before joining', 'user', null, '2026-01-01 00:00:00');
post.run(group, users.bob, 'after joining', 'user', null, '2026-01-03 00:00:00');
const topic = post.run(forum, users.bob, 'topic', 'user', null, '2026-01-03 00:00:00').lastInsertRowid;
post.run(forum, users.bob, 'reply', 'user', topic, '2026-01-03 00:01:00');
db.prepare('INSERT INTO read_positions (user_id, channel_id, last_read_message_id) VALUES (?, ?, ?)').run(users.alice, general, first);
const permissions = createPermissions(db);
const lists = createChannelLists({ db, userHasPermission: permissions.userHasPermission, roleGateAllows: permissions.roleGateAllows });

const intervals = [];
const nativeSetInterval = global.setInterval;
const intervalMock = test.mock.method(global, 'setInterval', (...args) => {
  const timer = nativeSetInterval(...args);
  intervals.push(timer);
  return timer;
});
let auth;
try { auth = require('../src/auth'); }
finally { intervalMock.mock.restore(); }
const app = express();
app.use(express.json());
app.use('/api/auth', auth.router);
let server, sockets, base;
const clients = [];
test.before(async () => {
  server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  base = `http://127.0.0.1:${server.address().port}`;
  sockets = new Server(server);
  sockets.use(async (socket, next) => {
    const user = await auth.verifyTokenAsync(socket.handshake.auth.token);
    if (!user) return next(new Error('Invalid token'));
    socket.user = user;
    next();
  });
  sockets.on('connection', socket => registerChannels(socket, {
    io: sockets, db, state: { channelUsers: new Map(), voiceUsers: new Map(), activeMusic: new Map(), musicQueues: new Map() },
    ...permissions, ...lists,
  }));
});
test.after(async () => {
  for (const client of clients) client.disconnect();
  if (sockets) await new Promise(resolve => sockets.close(resolve));
  for (const timer of intervals) clearInterval(timer);
  db.close();
  fs.rmSync(DATA, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

async function signIn(username = 'alice') {
  const res = await fetch(base + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, eulaVersion: '2.0', ageVerified: true }),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(res.status, 200);
  return res.json();
}
async function openSocket(token) {
  const client = connect(base, { auth: { token }, transports: ['websocket'], forceNew: true, reconnection: false });
  clients.push(client);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Socket connection timed out')), 10000);
    client.once('connect', () => { clearTimeout(timer); resolve(); });
    client.once('connect_error', err => { clearTimeout(timer); reject(err); });
  });
  return client;
}
async function requestList(client) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error('Channel list timed out')); }, 10000);
    const success = value => { cleanup(); resolve(value); };
    const failure = value => { cleanup(); reject(new Error(value)); };
    const cleanup = () => { clearTimeout(timer); client.off('channels-list', success); client.off('error-msg', failure); };
    client.once('channels-list', success);
    client.once('error-msg', failure);
    client.emit('get-channels');
  });
}
const plain = value => JSON.parse(JSON.stringify(value));

test('sqlite login and room-list flow', async (t) => {
  const driver = sqliteAsync;
  db.async = driver;
  t.after(() => { db.async = sqliteAsync; });

  await t.test('the list keeps every visibility, unread and DM field', async () => {
    for (const name of ['alice', 'admin', 'moderator', 'guest', 'healer']) {
      assert.ok(Array.isArray(lists.getEnrichedChannels(users[name], name === 'admin')), name);
    }
    const aliceList = lists.getEnrichedChannels(users.alice, false);
    const byName = Object.fromEntries(aliceList.map(ch => [ch.name, ch]));
    assert.equal(byName.general.type_id, 2);
    assert.equal(byName.general.unreadCount, 1, 'imported messages count; own, notices and thread replies do not');
    assert.equal(byName.group.unreadCount, 1, 'pre-membership history stays excluded');
    assert.equal(byName.forum.forumUnread, 1);
    assert.equal(byName.gated, undefined);
    assert.equal(byName['other-dm'], undefined);
    assert.equal(byName.private.canManageSettings, true);
    assert.equal(byName.child.canManageSettings, true);
    assert.equal(byName.private.canManageSubs, false);
    assert.equal(byName['read-only'].canOverrideReadOnly, true);
    assert.equal(byName.dm.dm_target.avatarShape, 'hex');
    assert.equal(byName.self.is_self_dm, 1);
    assert.equal(byName.group.group_pending[0].id, users.guest);
    assert.equal(byName.dm.display_code, null);
    assert.equal(byName.dm.code_visibility, undefined);
  });

  await t.test('a password login leads to a real Socket.IO room list and room membership', async (t) => {
    const expected = plain(lists.getEnrichedChannels(users.alice, false));
    const login = await signIn();
    const client = await openSocket(login.token);
    try {
      assert.deepEqual(await requestList(client), expected);
      const socket = sockets.sockets.sockets.get(client.id);
      for (const ch of expected) assert.ok(socket.rooms.has('channel:' + ch.code));
    } finally { client.disconnect(); }
  });

  await t.test('repeated list requests preserve existing membership flags and avoid duplicate memberships', async () => {
    // Moderator auto-joins must preserve a hand-added row's flag.
    const row = await driver.prepare('SELECT auto_all_channels FROM channel_members WHERE channel_id = ? AND user_id = ?').get(general, users.moderator);
    for (let i = 0; i < 4; i++) lists.getEnrichedChannels(users.moderator, false);
    assert.deepEqual(await driver.prepare('SELECT auto_all_channels FROM channel_members WHERE channel_id = ? AND user_id = ?').get(general, users.moderator), row);
    await driver.prepare('DELETE FROM channel_members WHERE user_id = ?').run(users.healer);
    const repaired = Array.from({ length: 4 }, () => lists.getEnrichedChannels(users.healer, false));
    assert.ok(repaired.every(chans => chans.some(ch => ch.id === general)));
    const memberships = await driver.prepare('SELECT channel_id FROM channel_members WHERE user_id = ?').all(users.healer);
    assert.equal(new Set(memberships.map(row => row.channel_id)).size, memberships.length);
    assert.deepEqual(memberships, [{ channel_id: general }]);
  });
});
