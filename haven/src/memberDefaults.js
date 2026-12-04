'use strict';

// Defaults for new members (#5739). An admin shares a snapshot of their own
// look-and-feel settings, and each member starts from it once. Only cosmetic
// settings are allowed here: nothing about security, privacy, notifications,
// audio devices, keys or the account itself.
//
// Stored as the server setting `member_defaults`: {"v": <number>, "s": {...}}.
// `v` only goes up when the admin asks to apply the defaults to everyone
// again; each member's browser keeps a record of the last version it received.
//
// CV Chat: sin el tema, los efectos y los diseños de los complementos de Haven, que no existen mas desde el 4/12/2026
// (eran los unicos de la cuenta; los que quedan son todos del dispositivo y los aplica la app,
// public/js/modules/app-member-defaults.js).

const SETTING_KEY = 'member_defaults';

const oneOf = (...values) => (v) => values.includes(v);
const bool = (v) => typeof v === 'boolean';

// Device settings live in the browser and the client writes them.
const SETTINGS = {
  density: { scope: 'device', check: oneOf('compact', 'cozy', 'spacious') },
  zoom: { scope: 'device', check: (v) => Number.isInteger(v) && v >= 70 && v <= 150 },
  text_size: { scope: 'device', check: (v) => Number.isInteger(v) && v >= 80 && v <= 200 },
  reaction_size: { scope: 'device', check: oneOf('small', 'normal', 'large', 'x-large') },
  interface_icons: { scope: 'device', check: oneOf('mono', 'emoji') },
  role_display: { scope: 'device', check: oneOf('colored-name', 'dot') },
  image_mode: { scope: 'device', check: oneOf('thumbnail', 'full') },
  embed_size: { scope: 'device', check: oneOf('off', 'small', 'medium', 'full') },
  animate_pfp: { scope: 'device', check: oneOf('always', 'hover', 'never') },
  animate_chat: { scope: 'device', check: oneOf('always', 'hover', 'never') },
  toggle_style: { scope: 'device', check: oneOf('switch', 'box') },
  channel_scroll: { scope: 'device', check: oneOf('separate', 'combined') },
  compact_composer: { scope: 'device', check: bool },
  hide_send: { scope: 'device', check: bool },
  blur_nsfw: { scope: 'device', check: bool },
  hover_profile_card: { scope: 'device', check: bool },
  emote_words: { scope: 'device', check: bool },
};

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// Keeps the allowed keys with valid values and drops everything else.
function cleanSettings(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [key, def] of Object.entries(SETTINGS)) {
    if (Object.prototype.hasOwnProperty.call(raw, key) && def.check(raw[key])) out[key] = raw[key];
  }
  return out;
}

const cleanVersion = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);

// Parses the stored setting. Anything malformed reads as "no defaults".
function parseStored(text) {
  if (typeof text !== 'string' || !text || text.length > 8000) return { v: 0, s: {} };
  try {
    const o = JSON.parse(text);
    return isObj(o) ? { v: cleanVersion(o.v), s: cleanSettings(o.s) } : { v: 0, s: {} };
  } catch { return { v: 0, s: {} }; } // corrupt row: treated as no defaults
}

// Server templates carry the settings only. The version belongs to the
// server they were made on, so an import starts at 0: members who never
// received defaults get them, everyone else waits for "apply to everyone".
// No defaults travel as ''.
function templateValue(text) {
  const { s } = parseStored(text);
  return Object.keys(s).length ? JSON.stringify({ v: 0, s }) : '';
}

function readSnapshot(db) {
  const row = db.prepare('SELECT value FROM server_settings WHERE key = ?').get(SETTING_KEY);
  return parseStored(row?.value);
}

function writeSnapshot(db, snapshot) {
  const value = JSON.stringify({ v: cleanVersion(snapshot.v), s: cleanSettings(snapshot.s) });
  db.prepare('INSERT OR REPLACE INTO server_settings (key, value) VALUES (?, ?)').run(SETTING_KEY, value);
  return value;
}

// The admin's "use my current settings": keeps the version, so members who
// already received an earlier set are left alone until the admin applies
// to everyone.
function saveDefaults(db, settings) {
  const cur = readSnapshot(db);
  const s = cleanSettings(settings);
  if (!Object.keys(s).length) return null;
  return writeSnapshot(db, { v: cur.v || 1, s });
}

function clearDefaults(db) {
  const cur = readSnapshot(db);
  return writeSnapshot(db, { v: cur.v, s: {} });
}

// "Apply once to everyone now": a version above every record any member holds.
function bumpDefaults(db, now = Date.now()) {
  const cur = readSnapshot(db);
  if (!Object.keys(cur.s).length) return null;
  return writeSnapshot(db, { v: Math.max(now, cur.v + 1), s: cur.s });
}

module.exports = {
  SETTING_KEY, SETTINGS,
  cleanSettings, parseStored, templateValue, readSnapshot,
  saveDefaults, clearDefaults, bumpDefaults,
};
