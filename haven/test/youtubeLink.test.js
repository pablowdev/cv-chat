'use strict';

/**
 * The server's link previews for YouTube (#5745): which links are a video,
 * and where their title and thumbnail come from.
 *
 *   node --test test/youtubeLink.test.js
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { youTubeVideoId } = require('../src/youtubeLink');

const routeSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'link-preview.js'), 'utf8');

const VIDEO = 'https://www.youtube.com/watch?v=oDfMotCtS6M';

test('the server reads YouTube links and asks oEmbed for their title and thumbnail', () => {
  assert.equal(youTubeVideoId(VIDEO), 'oDfMotCtS6M');
  assert.equal(youTubeVideoId('https://youtu.be/oDfMotCtS6M?t=30'), 'oDfMotCtS6M');
  assert.equal(youTubeVideoId('https://m.youtube.com/shorts/oDfMotCtS6M'), 'oDfMotCtS6M');
  assert.equal(youTubeVideoId('https://music.youtube.com/watch?v=oDfMotCtS6M&list=x'), 'oDfMotCtS6M');
  assert.equal(youTubeVideoId('https://www.youtube.com/live/oDfMotCtS6M'), 'oDfMotCtS6M');
  assert.equal(youTubeVideoId('https://example.com/watch?v=oDfMotCtS6M'), null);
  assert.equal(youTubeVideoId('https://www.youtube.com/watch?v=short'), null);
  assert.equal(youTubeVideoId('not a link'), null);
  assert.match(routeSrc, /https:\/\/www\.youtube\.com\/oembed\?url=/);
});
