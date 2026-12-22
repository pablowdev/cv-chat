'use strict';

// CV Chat: la Guía del club en ingles (public/js/modules/cv-guia-en.js). Cada mensaje sale traducido solo mientras diga lo
// mismo que cuando se tradujo: editarlo no puede dejar a la vista algo que ya no es cierto
//
//   node --test test/guiaEnIngles.test.js

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const MODULOS = path.join(__dirname, '..', 'public', 'js', 'modules');
const archivo = fs.readFileSync(path.join(MODULOS, 'cv-guia-en.js'), 'utf8');
const traer = () => import('data:text/javascript,' + encodeURIComponent(archivo));

test('un mensaje de la Guía sale en ingles solo si no lo editaron desde la traduccion', async () => {
  const { TEXTOS, enIngles, huella } = await traer();
  const id = Number(Object.keys(TEXTOS)[0]);
  TEXTOS[id].huella = huella('Hola\ngente');
  const m = { id, content: 'Hola\ngente', reactions: [1] };
  const en = enIngles(m);
  assert.equal(en.content, TEXTOS[id].texto);
  assert.deepEqual(en.reactions, [1], 'lo demas del mensaje queda igual');
  assert.equal(m.content, 'Hola\ngente', 'no toca el original');
  assert.equal(enIngles({ ...m, content: 'Hola\r\ngente \n' }).content, TEXTOS[id].texto, 'los espacios del final no cuentan');
  const editado = { ...m, content: 'Hola\nGente' };
  assert.equal(enIngles(editado), editado);
  const otro = { id: 5, content: 'Hola\ngente' };
  assert.equal(enIngles(otro), otro);
});

test('las traducciones estan completas y con su huella', async () => {
  const { TEXTOS } = await traer();
  for (const [id, t] of Object.entries(TEXTOS)) {
    assert.match(t.huella, /^\d+-[0-9a-z]+$/, id);
    const [letras] = t.huella.split('-').map(Number);
    assert.ok(t.texto.length > letras * 0.8, id + ': parece cortada');
    assert.equal((t.texto.match(/\*\*/g) || []).length % 2, 0, id + ': negritas sin cerrar');
    assert.ok(!/[ñ¿¡]/i.test(t.texto), id + ': quedo castellano');
  }
});

test('el chat pide la version de hoy del archivo', () => {
  const club = fs.readFileSync(path.join(MODULOS, 'cv-club.js'), 'utf8');
  const pedida = club.match(/import\('\.\/cv-guia-en\.js\?v=cv([0-9a-f]{6})'\)/);
  assert.ok(pedida);
  assert.equal(pedida[1], crypto.createHash('sha256').update(archivo).digest('hex').slice(0, 6), 'cambio cv-guia-en.js: poner su version nueva en cv-club.js');
});
