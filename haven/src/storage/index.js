'use strict';

// Where uploads/ lives. Every write, move and delete of a file under
// /uploads/... goes through here, so the media_objects index never drifts
// from the uploads folder.
//
// All `rel` arguments are the path after "/uploads/", with forward slashes.

const fs = require('fs');
const path = require('path');
const { UPLOADS_DIR } = require('../paths');
const { LocalStorage } = require('./local');
const { DELETED_PREFIX, isSafeUploadRelPath, isContainedRelPath } = require('./paths');

let driver = null;

function getStorage() {
  if (!driver) driver = new LocalStorage(UPLOADS_DIR);
  return driver;
}

function indexDb() {
  try {
    return require('../database').getDb();
  } catch {
    return null; // no database yet (scripts, early start): the index is rebuilt by reconcile
  }
}

function index(fn) {
  const db = indexDb();
  if (!db) return;
  try { fn(db); } catch (err) {
    // The index is rebuilt by reconcile; a failed write here must not fail the
    // move it describes.
    console.warn('[storage] media index write failed:', err.message);
  }
}

/** A cleaned local file becomes `rel` in storage. Throws when it cannot. */
async function admit(rel, localPath, { contentType } = {}) {
  if (!isContainedRelPath(rel)) throw new Error(`unsafe upload path: ${rel}`);
  const { size } = await getStorage().put(rel, localPath, { contentType });
  index(db => db.prepare(`INSERT INTO media_objects (rel_path, bytes, content_type, state)
                          VALUES (?, ?, ?, 'live')
                          ON CONFLICT(rel_path) DO UPDATE SET bytes = excluded.bytes,
                            content_type = excluded.content_type, state = 'live',
                            created_at = CURRENT_TIMESTAMP, deleted_at = NULL`)
    .run(rel, size, contentType || null));
  return { size };
}

/**
 * A route's checked upload (req.file from privacyPass.diskStorage) goes into
 * storage as `name`, the route's final name for it in the same staging
 * folder. Returns the rel path. On failure the staged copy is removed and the
 * error thrown, so the route answers 500 and nothing is left behind.
 */
async function admitUpload(file, name = file.filename) {
  const staged = path.join(path.dirname(file.path), name);
  const rel = file.relDir ? `${file.relDir}/${name}` : name;
  try {
    await admit(rel, staged, { contentType: file.mimetype });
  } catch (err) {
    console.error(`[uploads] Could not store ${rel}:`, err.message);
    try { fs.unlinkSync(staged); } catch { /* never written, or already gone */ }
    throw err;
  }
  return rel;
}

/** Moves `rel` into deleted-attachments/, where it waits out the retention window. Never throws. */
async function softDelete(rel) {
  if (!isContainedRelPath(rel) || rel.startsWith(DELETED_PREFIX)) return false;
  try {
    const moved = await getStorage().softDelete(rel);
    if (moved) index(db => db.prepare("UPDATE media_objects SET state = 'deleted', deleted_at = CURRENT_TIMESTAMP WHERE rel_path = ?").run(rel));
    return moved;
  } catch (err) {
    // Anything here leaves the file live after its message was deleted, so say so.
    console.warn(`[uploads] Could not move ${rel} to deleted-attachments:`, err.message);
    return false;
  }
}

/** Gone for good, never held for recovery. Never throws. */
async function remove(rel) {
  if (!isContainedRelPath(rel)) return;
  try {
    await getStorage().remove(rel);
    index(db => db.prepare("DELETE FROM media_objects WHERE rel_path = ? AND state = 'live'").run(rel));
  } catch (err) {
    console.warn(`[uploads] Could not remove ${rel}:`, err.message);
  }
}

/** Removes the deleted-attachments/ copy of `rel` for good. Throws, so a purge can count failures. */
async function purge(rel) {
  await getStorage().remove(DELETED_PREFIX + rel);
  index(db => db.prepare("DELETE FROM media_objects WHERE rel_path = ? AND state = 'deleted'").run(rel));
}

/** Brings `rel` back from deleted-attachments/. */
async function restore(rel) {
  if (!isContainedRelPath(rel)) return false;
  const back = await getStorage().restore(rel);
  if (back) index(db => db.prepare("UPDATE media_objects SET state = 'live', deleted_at = NULL WHERE rel_path = ?").run(rel));
  return back;
}

/** Before the server takes requests: the uploads folder must be usable. Throws
 *  with a message fit for the console when it is not. The media index is built
 *  afterwards (keepIndexed), so a big or slow disk never holds up the start. */
async function prepare() {
  const s = getStorage();
  try { await s.ping(); } catch (err) {
    throw new Error(`[storage] Cannot use ${s.root}: ${err.message}`);
  }
}

async function buildIndex(db, s = getStorage()) {
  if (db.prepare("SELECT 1 FROM server_settings WHERE key = 'media_index_built'").get()) return;
  console.log('[storage] Listing existing uploads (one time)…');
  const { reconcile } = require('./reconcile');
  const r = await reconcile(db, s);
  db.prepare("INSERT OR REPLACE INTO server_settings (key, value) VALUES ('media_index_built', '1')").run();
  console.log(`[storage] Indexed ${r.objects} existing upload(s)`);
}

/**
 * After the server is listening: the one-time index build, then a fresh
 * reconcile once a day on the uploads folder, so a file put there or removed
 * behind the chat's back is counted, trimmed and purged like the rest. Never
 * throws.
 */
function keepIndexed(db) {
  const run = async (first) => {
    try {
      if (first) await buildIndex(db);
      else {
        const r = await require('./reconcile').reconcile(db, getStorage());
        if (r.added || r.fixed || r.dropped) console.log(`[storage] Daily check of uploads: ${r.added} added, ${r.fixed} corrected, ${r.dropped} gone`);
      }
    } catch (err) {
      console.warn('[storage] Could not index uploads:', err.message);
    }
  };
  setImmediate(() => run(true));
  setInterval(() => run(false), 24 * 60 * 60 * 1000).unref();
}

// The privacy sweep rewrites and holds back files where they lie; these keep
// the index in step with it.
function noteSize(rel, bytes) {
  index(db => db.prepare('UPDATE media_objects SET bytes = ? WHERE rel_path = ?').run(bytes, rel));
}
function noteHeld(rel) {
  index(db => db.prepare('DELETE FROM media_objects WHERE rel_path = ?').run(rel));
}
function noteBack(rel, bytes, state = 'live') {
  index(db => db.prepare(`INSERT INTO media_objects (rel_path, bytes, state, deleted_at)
                          VALUES (?, ?, ?, CASE WHEN ? = 'deleted' THEN CURRENT_TIMESTAMP END)
                          ON CONFLICT(rel_path) DO UPDATE SET bytes = excluded.bytes, state = excluded.state`)
    .run(rel, bytes, state, state));
}

module.exports = {
  getStorage, prepare, buildIndex, keepIndexed, admit, admitUpload, softDelete, remove, purge, restore,
  noteSize, noteHeld, noteBack,
  head: (rel) => getStorage().head(rel),
  getStream: (rel, opts) => getStorage().getStream(rel, opts),
  list: (prefix) => getStorage().list(prefix),
  DELETED_PREFIX, isSafeUploadRelPath, isContainedRelPath,
};
