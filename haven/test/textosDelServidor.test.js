'use strict';

/**
 * CV Chat: el servidor manda sus avisos en ingles y el chat los muestra en castellano con una lista
 * (public/js/modules/cv-del-servidor-es.js). Esta prueba busca en el servidor los avisos que ve una persona y falla si
 * alguno no esta en la lista: ahi se agrega un renglon con el texto en ingles y su castellano.
 *
 *   node --test test/textosDelServidor.test.js
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');

const MODULOS = path.join(__dirname, '..', 'public/js/modules');
const traer = (f) => import(pathToFileURL(path.join(MODULOS, f)).href);
let TEXTOS, traducir;
test.before(async () => {
  ({ TEXTOS } = await traer('cv-del-servidor-es.js'));
  const m = await traer('cv-del-servidor.js');
  m.preparar(TEXTOS); traducir = m.traducir;
});

// Lo que solo leen los bots (los archivos webhook*, bot*, y en server.js las direcciones /api/webhooks…): queda en ingles
const DE_LOS_BOTS = new Set(['userId required (integer)', 'channelCode required']);
const DE_BOTS = /[\\/](webhook|bot|foro|fcm)[^\\/]*\.js$/i;
function renglonesDeBots(codigo) {
  const son = new Set();
  let adentro = false;
  codigo.split('\n').forEach((l, i) => {
    const ruta = /^app\.(?:get|post|put|patch|delete)\(\s*['"`]([^'"`]+)/.exec(l);
    if (ruta) adentro = /webhook|\/bot/i.test(ruta[1]);
    else if (/^(?:async )?function |^const /.test(l)) adentro = /bot|webhook/i.test(l);
    if (adentro) son.add(i + 1);
  });
  return son;
}

function archivos(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? archivos(p) : /\.js$/.test(e.name) && !DE_BOTS.test(p) ? [p] : [];
  });
}

// El texto tal como lo recibe el chat: cada ${…} con un valor de muestra, los plurales (… === 1 ? '' : 's') en plural, y
// lo que sigue con un detalle pegado ('Backup failed: ' + err.message) tambien con su muestra
const muestra = (s) => s.replace(/\$\{[^{}]*\? *(?:'' *: *'s'|'s' *: *'') *\}/g, 's').replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, '7')
  .replace(/\\(['"`\\])/g, '$1').replace(/: $/, ': 7');

function delServidor() {
  const casos = new Map();
  const RES = [
    /emit\('error-msg',\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g,
    /emit\('toast',\s*\{\s*message:\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g,
    /[{,]\s*error:\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g,
  ];
  for (const f of [path.join(__dirname, '..', 'server.js'), ...archivos(path.join(__dirname, '..', 'src'))]) {
    const codigo = fs.readFileSync(f, 'utf8');
    const bots = path.basename(f) === 'server.js' ? renglonesDeBots(codigo) : new Set();
    for (const re of RES) for (const m of codigo.matchAll(re)) {
      const s = muestra(m[2]);
      const renglon = codigo.slice(0, m.index).split('\n').length;
      if (!s || /^[\w-]+$/.test(s) || !/[a-z]{3}/i.test(s) || /[áéíóúñ¿¡]/i.test(s) || bots.has(renglon) || DE_LOS_BOTS.has(s)) continue; // codigos, y los que ya son de CV Chat
      casos.set(s, `${path.basename(f)}:${renglon}`);
    }
  }
  return casos;
}

test('cada aviso del servidor tiene su castellano', () => {
  const casos = delServidor();
  assert.ok(casos.size > 550, `la busqueda encontro muy pocos avisos (${casos.size}): revisar las expresiones de esta prueba`);
  const faltan = [...casos].filter(([s]) => traducir(s) === s).map(([s, donde]) => `${donde}  ${s}`);
  assert.deepEqual(faltan, [], 'faltan en public/js/modules/cv-del-servidor-es.js');
});

test('la lista no repite textos y respeta los huecos', () => {
  const vistos = new Set();
  for (const [en, es] of TEXTOS) {
    assert.ok(en && es && en !== es, en);
    assert.ok(!vistos.has(en), `repetido: ${en}`);
    vistos.add(en);
    const huecos = new Set(en.match(/\{\d\}/g) || []);
    for (const h of es.match(/\{\d(?::t)?\}/g) || []) assert.ok(huecos.has(h.replace(':t', '')), `${es}: ${h} no esta en el ingles`);
  }
});

test('los huecos, los plurales y lo que no esta en la lista', () => {
  assert.equal(traducir("You don't have permission to pin messages"), 'No tenés permiso para fijar mensajes');
  assert.equal(traducir('Message too long (max 2000 characters)'), 'El mensaje es muy largo (máximo 2000 caracteres)');
  assert.equal(traducir('You are in a timeout for 1 more minute'), 'Estás en silencio por 1 minuto más');
  assert.equal(traducir('You are in a timeout for 12 more minutes'), 'Estás en silencio por 12 minutos más');
  assert.equal(traducir('Kicked Ana and removed 3 messages'), 'Expulsaste a Ana y se borraron 3 mensajes');
  assert.equal(traducir('Kicked Ana'), 'Expulsaste a Ana');
  assert.equal(traducir('Screen sharing disabled for this channel'), 'Compartir pantalla: desactivado en este canal');
  assert.equal(traducir('Avatar must be under 5 MB'), 'La foto de perfil tiene que pesar menos de 5 MB');
  assert.equal(traducir('Hola, ¿cómo va?'), 'Hola, ¿cómo va?');
  assert.equal(traducir(undefined), undefined);
});

// Partes del chat reconocen estos avisos por su comienzo en ingles (app-socket.js): si cambian en el servidor, dejan de andar
test('los avisos que el chat lee por su texto siguen igual en el servidor', () => {
  const mensajes = fs.readFileSync(path.join(__dirname, '..', 'src/socketHandlers/messages.js'), 'utf8');
  assert.match(mensajes, /You are in a timeout for \$\{/);
  assert.match(mensajes, /Slow mode: wait \$\{/);
  assert.match(mensajes, /Message too long \(max \$\{/);
});
