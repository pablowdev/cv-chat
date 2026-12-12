'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('drawing the typing line works when typing was never set up', async () => {
  const source = read('public/js/modules/app-typing.js').replace('export default {', 'globalThis.methods = {');
  const context = { document: { getElementById: () => ({ textContent: 'x' }) }, clearTimeout() {}, setTimeout() {}, t: k => k };
  vm.runInNewContext(source, context);
  assert.doesNotThrow(() => Object.assign({ currentChannel: 'abc' }, context.methods)._typingRender());
});
