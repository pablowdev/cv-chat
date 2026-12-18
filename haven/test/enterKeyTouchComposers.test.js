'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const modules = path.join(__dirname, '..', 'public', 'js', 'modules');
let M;
test.before(async () => { M = (await import(pathToFileURL(path.join(modules, 'app-composer.js')).href)).default; });
const enterSends = (coarse, e = {}) => {
  global.window = { matchMedia: (q) => ({ matches: coarse && q === '(hover: none) and (pointer: coarse)' }) };
  try { return M._enterSends(e); } finally { delete global.window; }
};
test('a desktop or laptop keeps Enter as send', () => assert.equal(enterSends(false), true));
test('a phone or tablet makes plain Enter a new line', () => assert.equal(enterSends(true), false));
test('Ctrl+Enter and Cmd+Enter still act on a phone or tablet', () => {
  assert.equal(enterSends(true, { ctrlKey: true }), true);
  assert.equal(enterSends(true, { metaKey: true }), true);
});
// (CV Chat: sin la opcion de ocultar el boton de enviar, que nadie veia: etapa 3l)
test('the message box, thread box and message edit all ask before sending on Enter', () => {
  const count = (file) => (fs.readFileSync(path.join(modules, file), 'utf8').match(/e\.key === 'Enter' && !e\.shiftKey && this\._enterSends\(e\)/g) || []).length;
  assert.equal(count('app-composer.js'), 1);
  assert.equal(count('app-pip-panels.js'), 1);
  assert.equal(count('app-message-content.js'), 1);
});
