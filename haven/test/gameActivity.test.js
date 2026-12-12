'use strict';

// "Jugando a..." de los juegos que se abren dentro del chat (set-game-activity): se muestra, se borra al salir, un
// juego desconocido no muestra nada, y lo esconden el interruptor de compartir juegos y el estado Invisible.

const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { createActivity } = require('../src/activity');

function setup() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, status TEXT);
           CREATE TABLE user_preferences (user_id INTEGER, key TEXT, value TEXT);
           INSERT INTO users (id, status) VALUES (1, 'online'), (2, 'invisible');`);
  const changed = [];
  const activity = createActivity({ db, getOnlineUserIds: () => [1, 2], onChange: (id) => changed.push(id) });
  return { db, activity, changed };
}

test('a game opened in the chat shows as playing, and leaving it clears it', () => {
  const { activity, changed } = setup();
  assert.equal(activity.setHavenGame(1, 'flappy'), true);
  const shown = activity.getPublicActivity(1);
  assert.equal(shown.playing.source, 'haven-game');
  assert.equal(shown.playing.image, null);
  assert.ok(shown.playing.name);
  assert.deepEqual(changed, [1]);
  assert.equal(activity.setHavenGame(1, ''), false);
  assert.equal(activity.getPublicActivity(1), null);
  assert.deepEqual(changed, [1, 1]);
});

test('a game the chat does not know shows nothing', () => {
  const { activity, changed } = setup();
  assert.equal(activity.setHavenGame(1, 'not-a-game'), false);
  assert.equal(activity.getPublicActivity(1), null);
  assert.deepEqual(changed, []);
});

test('the sharing switch and Invisible hide game activity', () => {
  const { db, activity } = setup();
  activity.setHavenGame(2, 'flappy');
  assert.equal(activity.getPublicActivity(2), null);
  activity.setHavenGame(1, 'flappy');
  db.prepare("INSERT INTO user_preferences VALUES (1, 'share_game_activity', 'false')").run();
  assert.equal(activity.getPublicActivity(1), null);
});
