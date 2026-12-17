// Como quedo una propuesta de la wiki (wiki.js avisarRechazo y avisarAprobacion; el dueño, 17/12/2026): a quien la
// propuso, a la campanita y al celular; el rechazo con el motivo y a "Tu cuenta" de la web, la aprobacion a la entrada. Correr: node --test tools/puente/pruebas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const campana = require('../campana.js');
const avisos = require('../avisos.js');
const wiki = require('../wiki.js');

test('rechazar le avisa a quien la propuso, con el motivo; sin motivo, solo que no se aprobó; sin autor, nada', () => {
  const reg = [], push = [];
  const antesReg = campana.registrar, antesPush = avisos.avisarUsuario;
  campana.registrar = (uid, d) => { reg.push([uid, d]); };
  avisos.avisarUsuario = (uid, d) => { push.push([uid, d]); };
  try {
    assert.equal(wiki._test.avisarRechazo({ id: 7, autor_id: 5, titulo: 'GIF de pappos' }, 'Ya hay una entrada parecida.'), true);
    assert.equal(reg.length, 1);
    assert.equal(reg[0][0], 5);
    assert.equal(reg[0][1].origen, 'wiki');
    assert.equal(reg[0][1].titulo, 'Tu propuesta para la wiki no se aprobó');
    assert.equal(reg[0][1].texto, '«GIF de pappos» no se aprobó. Motivo: Ya hay una entrada parecida.');
    assert.match(reg[0][1].url, /^https:\/\/[^/]*\/cuenta$/);
    assert.equal(reg[0][1].clave, 'wiki-rev-7', 'una sola vez por propuesta');
    assert.deepEqual(push, [[5, { title: 'Tu propuesta para la wiki no se aprobó', body: '«GIF de pappos» no se aprobó. Motivo: Ya hay una entrada parecida.', url: reg[0][1].url, tag: 'wiki-rev-7' }]]);
    wiki._test.avisarRechazo({ id: 8, autor_id: 5, titulo: '  Otra   entrada ' }, null);
    assert.equal(reg[1][1].texto, '«Otra entrada» no se aprobó.');
    assert.equal(wiki._test.avisarRechazo({ id: 9, autor_id: null, titulo: 'De la wiki de antes' }, 'x'), false);
    assert.equal(reg.length, 2);
    assert.equal(push.length, 2);
  } finally { campana.registrar = antesReg; avisos.avisarUsuario = antesPush; }
});

test('aprobar le avisa a quien la propuso y lleva a la entrada', () => {
  const reg = [], push = [];
  const antesReg = campana.registrar, antesPush = avisos.avisarUsuario;
  campana.registrar = (uid, d) => { reg.push([uid, d]); };
  avisos.avisarUsuario = (uid, d) => { push.push([uid, d]); };
  try {
    assert.equal(wiki._test.avisarAprobacion({ id: 12, autor_id: 5, titulo: 'GIF de pappos' }, 'gif-de-pappos'), true);
    assert.equal(reg[0][0], 5);
    assert.equal(reg[0][1].origen, 'wiki');
    assert.equal(reg[0][1].titulo, 'Tu propuesta para la wiki se aprobó');
    assert.equal(reg[0][1].texto, '«GIF de pappos» ya está en la wiki.');
    assert.match(reg[0][1].url, /^https:\/\/[^/]*\/wiki\/gif-de-pappos$/);
    assert.equal(reg[0][1].clave, 'wiki-rev-12');
    assert.deepEqual(push[0], [5, { title: 'Tu propuesta para la wiki se aprobó', body: '«GIF de pappos» ya está en la wiki.', url: reg[0][1].url, tag: 'wiki-rev-12' }]);
    assert.equal(wiki._test.avisarAprobacion({ id: 13, autor_id: null, titulo: 'De la wiki de antes' }, 'x'), false, 'sin autor, nada');
    assert.equal(reg.length, 1);
  } finally { campana.registrar = antesReg; avisos.avisarUsuario = antesPush; }
});
