'use strict';

// The privacy sweep keeps its progress in server_settings under 'privacy_sweep'.
// If that key ever changed, the next start would go over every upload again and
// move the ones it cannot clean out of uploads/ (into unprocessed/held), so they
// would disappear from the chat.
//
//   node --test test/privacySweepState.test.js

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-privacy-sweep-'));
process.env.HAVEN_DATA_DIR = DATA;

const Database = require('better-sqlite3');
const privacy = require('../src/privacyPass');

test.after(() => { fs.rmSync(DATA, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

test('the sweep records that it is done under privacy_sweep, and only there', async () => {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE server_settings (key TEXT PRIMARY KEY, value TEXT)');
  db.exec('CREATE TABLE media_objects (rel_path TEXT PRIMARY KEY, bytes INTEGER, state TEXT, deleted_at DATETIME)');
  privacy.start(db);
  const saved = () => db.prepare("SELECT value FROM server_settings WHERE key = 'privacy_sweep'").get();
  for (let i = 0; i < 200 && !saved(); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(saved(), 'the sweep saved its state');
  assert.equal(JSON.parse(saved().value).done, true);
  assert.deepEqual(db.prepare('SELECT key FROM server_settings ORDER BY key').all().map((r) => r.key), ['privacy_sweep']);
});
