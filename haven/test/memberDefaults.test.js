'use strict';

// Defaults for new members (#5739): an admin shares a snapshot of their own
// look-and-feel settings; each member receives it once, only over settings
// they have not changed themselves.
// (CV Chat: sin el tema, los efectos y los diseños de complementos de Haven, que no existen mas desde el 4/12/2026;
// con ellos se fueron las pruebas de los valores de la cuenta y del tema por defecto)

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const Database = require('better-sqlite3');

const md = require('../src/memberDefaults');
const { checkSetting } = require('../src/serverTemplate');
const register = require('../src/socketHandlers/memberDefaults');

function freshDb() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE server_settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE user_preferences (user_id INTEGER, key TEXT, value TEXT, PRIMARY KEY (user_id, key));
  `);
  return db;
}

test('only allowlisted cosmetic settings with valid values are kept', () => {
  const s = md.cleanSettings({
    density: 'compact', zoom: 120, blur_nsfw: false, interface_icons: 'emoji',
    // Not cosmetic, or not valid: all dropped. (CV Chat: also Haven's theme, effects and layout plugins, gone)
    theme: 'matrix', effects: '["crt","matrix"]', layout: 'BraidLayout',
    e2e: 'off', push_to_talk: 'Space', input_device: 'x', notifications: 'all',
    reaction_size: 'huge', zoom2: 1, toggle_style: 'switch ',
  });
  assert.deepEqual(Object.keys(s).sort(), ['blur_nsfw', 'density', 'interface_icons', 'zoom']);
  assert.deepEqual(md.cleanSettings({ theme: 'file:Neon.theme.css', zoom: 300, hide_send: 'true', interface_icons: 'glyphs' }), {});
  assert.deepEqual(md.cleanSettings('not an object'), {});
});

test('saving keeps the version, clearing keeps it, applying to everyone raises it', () => {
  const db = freshDb();
  assert.equal(md.saveDefaults(db, { bogus: 1 }), null, 'nothing valid to save');
  md.saveDefaults(db, { density: 'compact' });
  assert.deepEqual(md.readSnapshot(db), { v: 1, s: { density: 'compact' } });
  md.saveDefaults(db, { density: 'spacious', zoom: 110 });
  assert.equal(md.readSnapshot(db).v, 1, 'a new snapshot alone does not re-send to members who got one');
  md.bumpDefaults(db, 5000);
  assert.equal(md.readSnapshot(db).v, 5000);
  md.bumpDefaults(db, 10);
  assert.equal(md.readSnapshot(db).v, 5001, 'always goes up');
  md.clearDefaults(db);
  assert.deepEqual(md.readSnapshot(db), { v: 5001, s: {} });
  assert.equal(md.bumpDefaults(db), null, 'nothing to apply once cleared');
});

test('server templates carry the settings without the version', () => {
  const stored = JSON.stringify({ v: 98765, s: { density: 'compact', zoom: 110, theme: 'matrix', junk: 1 } });
  assert.deepEqual(JSON.parse(checkSetting('member_defaults', stored)), { v: 0, s: { density: 'compact', zoom: 110 } });
  assert.equal(checkSetting('member_defaults', JSON.stringify({ v: 3, s: {} })), '');
  assert.equal(checkSetting('member_defaults', '{oops'), '');
});

function fakeSocket(user, perms = () => false) {
  const handlers = new Map();
  const sent = [];
  const settingChanges = [];
  const socket = {
    user,
    on: (ev, fn) => handlers.set(ev, fn),
    emit: (ev, data) => sent.push([ev, data]),
  };
  const db = freshDb();
  register(socket, {
    db, io: null, userHasPermission: perms,
    settingEffects: {
      emitSettingChanged: (k, v) => settingChanges.push([k, v]),
      auditSettingChange: () => {},
    },
  });
  return { handlers, sent, settingChanges, db };
}

test('only admins or manage_server holders can change the defaults, and errors deny', () => {
  const member = fakeSocket({ id: 2, isAdmin: false });
  member.handlers.get('set-member-defaults')({ settings: { density: 'compact' } });
  member.handlers.get('push-member-defaults')();
  member.handlers.get('clear-member-defaults')();
  assert.deepEqual(md.readSnapshot(member.db), { v: 0, s: {} });
  assert.equal(member.settingChanges.length, 0);

  const broken = fakeSocket({ id: 3, isAdmin: false }, () => { throw new Error('db gone'); });
  broken.handlers.get('set-member-defaults')({ settings: { density: 'compact' } });
  assert.deepEqual(md.readSnapshot(broken.db), { v: 0, s: {} }, 'a failed permission check denies');

  const manager = fakeSocket({ id: 4, isAdmin: false }, (uid, perm) => perm === 'manage_server');
  manager.handlers.get('set-member-defaults')({ settings: { density: 'compact' } });
  assert.deepEqual(md.readSnapshot(manager.db).s, { density: 'compact' });
  assert.equal(manager.settingChanges[0][0], 'member_defaults');
  assert.deepEqual(manager.settingChanges.map(([k]) => k), ['member_defaults'], 'nothing else changes (no Default Theme any more)');
});

test('the client applies through the pickers and keeps a per-account device record', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public/js/modules/app-member-defaults.js'), 'utf8');
  assert.match(src, /const RECORD_PREFIX = 'haven_member_defaults_';/);
  assert.match(src, /cur === def\.dflt \|\| \(rec && rec\.a\[def\.key\] === cur\)/);
  const app = fs.readFileSync(path.join(__dirname, '..', 'public/js/app.js'), 'utf8');
  assert.ok(app.indexOf('this._setupMemberDefaults()') > app.indexOf('this._setupToolbarIconPicker()'),
    'set up after the pickers it presses');
  // Client keys match the server allowlist.
  const clientKeys = [...src.matchAll(/^\s{4}key: '([a-z_]+)'/gm)].map(m => m[1]).sort();
  assert.deepEqual(clientKeys, Object.keys(md.SETTINGS).sort());
});
