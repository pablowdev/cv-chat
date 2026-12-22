'use strict';

/**
 * Files and media: the slider for the size of the tiles.
 *
 *   node --test test/mediaTileSize.test.js
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const gallery = fs.readFileSync(path.join(ROOT, 'public/js/modules/app-media-gallery.js'), 'utf8');
const css = require('./coreCss').readCoreCss();
const html = fs.readFileSync(path.join(ROOT, 'public/app.html'), 'utf8');

function mediaTilePx(raw) {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return 150;
  return Math.min(360, Math.max(72, n));
}

test('files and media photos have a tile size slider', () => {
  assert.equal(mediaTilePx('72'), 72);
  assert.equal(mediaTilePx('360'), 360);
  assert.equal(mediaTilePx('10'), 72);
  assert.equal(mediaTilePx('999'), 360);
  assert.equal(mediaTilePx('nope'), 150);
  assert.match(html, /id="media-gallery-tile"/);
  assert.match(gallery, /_mediaTilePx/);
  assert.match(gallery, /_applyMediaTileSize/);
  assert.match(css, /minmax\(var\(--media-tile, 150px\), 1fr\)/);
});
