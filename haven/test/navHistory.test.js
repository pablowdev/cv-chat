'use strict';

// Back and forward (the mouse's side buttons): what is open on top closes first, then the places passed through.
// CV Chat: on a PC the search box is always in view, and it used to count as something open: back never went anywhere.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');

let Nav;
test.before(async () => {
  Nav = (await import(pathToFileURL(path.join(__dirname, '..', 'public', 'js', 'modules', 'app-nav-history.js')).href)).default;
});

// The page: what is in view, by the selectors that name it.
function setup({ search = null, open = [], ownWindow = false } = {}) {
  const keys = [];
  const matches = (sel) => {
    if (sel === '#search-container') return !!search;
    if (sel === '#search-container:not(.puente-busca-caja)') return !!search && !search.includes('puente-busca-caja');
    if (sel.startsWith('#search-container.')) return !!search && search.includes(sel.split('.')[1]);
    return open.includes(sel);
  };
  global.document = {
    querySelectorAll: (list) => list.split(',').map((s) => s.trim()).filter(matches).map(() => ({ getClientRects: () => [{}] })),
    getElementById: () => null,
    activeElement: { dispatchEvent: (e) => keys.push(e.key) },
  };
  global.KeyboardEvent = class { constructor(type, o) { this.type = type; this.key = o.key; } };
  const closed = [];
  global.window = { cvCerrarEncima: (soloVer) => { if (ownWindow && !soloVer) closed.push('own'); return ownWindow; } };
  const went = [];
  const app = Object.assign(Object.create(null), Nav, {
    currentChannel: 'b', channels: [{ code: 'a' }, { code: 'b' }, { code: 'c' }],
    _navPlaces: [{ channel: 'a', thread: null }, { channel: 'b', thread: null }, { channel: 'c', thread: null }], _navIndex: 1, _navBusy: 0, _navTimer: null, _navRun: 0,
    async switchChannel(code) { went.push(code); this.currentChannel = code; }, _closeThread() { went.push('close'); },
  });
  return { app, keys, went, closed };
}
test.afterEach(() => { delete global.document; delete global.window; delete global.KeyboardEvent; });

test('on a PC the search box that is always in view does not hold back', () => {
  const { app, keys, went } = setup({ search: ['puente-busca-caja'] });
  app._navBack();
  assert.deepEqual([went, keys], [['a'], []]);
  const other = setup({ search: ['puente-busca-caja'] });
  other.app._navForward();
  assert.deepEqual(other.went, ['c']);
});

test('while someone types in it, back leaves the search first', () => {
  const { app, keys, went } = setup({ search: ['puente-busca-caja', 'enfocada'] });
  app._navBack();
  assert.deepEqual([went, keys], [[], ['Escape']]);
});

test('on a phone the search box counts whenever it is open', () => {
  const { app, keys, went } = setup({ search: [] });
  app._navBack();
  assert.deepEqual([went, keys], [[], ['Escape']]);
});

test('a window closes before moving, and forward waits for it', () => {
  const { app, keys, went } = setup({ open: ['.modal-overlay'] });
  app._navForward();
  assert.deepEqual(went, []);
  app._navBack();
  assert.deepEqual([went, keys], [[], ['Escape']]);
});

test('a window that closed when pressed outside of it was the step: nothing else moves', () => {
  const { app, went } = setup({ search: ['puente-busca-caja'] });
  app._navWasOnTop = true;
  app._navFromMouse(3);
  assert.deepEqual(went, []);
  app._navFromMouse(3);
  assert.deepEqual(went, ['a']);
});

test('CV Chat: its own windows close the same way', () => {
  const { app, keys, went, closed } = setup({ search: ['puente-busca-caja'], ownWindow: true });
  app._navForward();
  assert.deepEqual([went, closed], [[], []]);
  app._navBack();
  assert.deepEqual([went, keys, closed], [[], [], ['own']]);
});
