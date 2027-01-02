'use strict';
// Los terminos del club en ingles: estan mientras los de castellano sean los que se tradujeron (src/terminosEn.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const enIngles = require('../src/terminosEn');

const ES = 'TÉRMINOS Y CONDICIONES DE CV CHAT';

test('sin terminos, o con otros, no hay version en ingles: se muestran los de castellano', () => {
  for (const t of ['', null, undefined, ES, 'Unos términos nuevos']) assert.equal(enIngles(t), '');
});

test('los del repositorio tienen su version en ingles, con las mismas partes', (t) => {
  let es; try { es = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../deploy/terminos-cv-chat.txt'), 'utf8'); } catch { return t.skip('el archivo no esta en la imagen'); }
  const en = enIngles(es), puntos = (x) => x.match(/^\d+\. /gm), rayas = (x) => x.match(/^- /gm).length;
  assert.ok(en.startsWith('CV CHAT TERMS AND CONDITIONS\n'));
  assert.deepEqual(puntos(en), puntos(es)); assert.equal(rayas(en), rayas(es));
  assert.match(en, /the Spanish version applies/);
  assert.equal(enIngles(es.replace(/\n/g, '\r\n') + '\n'), en, 'los renglones de Windows no cambian nada');
  assert.equal(enIngles(es + ' Algo nuevo.'), '');
});
