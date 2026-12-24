// La tarjeta de un enlace a un canal, o a un mensaje sin foto (vistas.js, chatJpg). El dueño, 23/12/2026: quedaba un hueco vacio
// arriba y el titulo que pone X tapaba el ultimo mensaje. Se dibujan de verdad canales de todas las formas y se mira que los
// mensajes ocupen el lugar y que abajo, donde X pone el titulo, no haya nada escrito. Hace falta sharp (tools/puente/vendor, solo
// en el servidor): sin el se saltea. En la copia de prueba:
//   node --test /tools/puente/pruebas/tarjeta-canal.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { baseDePrueba } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
let sharp = null; try { sharp = require('../vendor/node_modules/sharp'); } catch { /* sin sharp */ }
const skip = sharp ? false : 'sin sharp (tools/puente/vendor)';
const vistas = require('../vistas.js');
require('../accesos.js').canalesCerrados = () => new Set([99]);

const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-tarjeta-canal-'));
const db = baseDePrueba();
db.exec(`CREATE TABLE channels (id INTEGER PRIMARY KEY, code TEXT, name TEXT, is_dm INTEGER DEFAULT 0, is_group INTEGER DEFAULT 0, is_self_dm INTEGER DEFAULT 0,
           is_nsfw INTEGER DEFAULT 0, text_enabled INTEGER DEFAULT 1, is_private INTEGER DEFAULT 0, discord_channel_id TEXT);
         CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER, content TEXT, created_at TEXT, thread_id INTEGER, webhook_username TEXT, webhook_avatar TEXT,
           persona_username TEXT, persona_avatar TEXT, nsfw INTEGER DEFAULT 0, burn_seconds INTEGER, destruct_at TEXT, poll_data TEXT, is_archived INTEGER DEFAULT 0);`);
['ana', 'Beto', 'ELPROFESORLOCOVICIOSO_1987_OFICIAL', 'Dani'].forEach((n, i) => db.prepare('INSERT INTO users (id, username) VALUES (?, ?)').run(i + 1, n));
vistas.setup({ db, log() {}, warn() {}, publicUrl: 'https://chat.ejemplo.club', uploads });

// Un canal nuevo con esos mensajes: [quien, texto, minutos despues del anterior]
let canales = 0, mensajes = 0;
function canal(filas, nombre = 'cosas') {
  const id = ++canales, code = id.toString(16).padStart(8, '0'); let t = Date.UTC(2026, 11, 20, 12, 0);
  db.prepare('INSERT INTO channels (id, code, name) VALUES (?, ?, ?)').run(id, code, nombre);
  const ids = filas.map(([u, texto, min = 20]) => { t += min * 60e3; db.prepare('INSERT INTO messages (id, channel_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)').run(++mensajes, id, u, texto, new Date(t).toISOString().slice(0, 19).replace('T', ' ')); return mensajes; });
  return { code, ids };
}
const LARGO = 'Vendo todo lo que ves porque me mudo y no entra nada en el departamento nuevo que es chiquitísimo '.repeat(9);

// La imagen, renglon por renglon: el punto mas claro de cada uno, sin la parte de la derecha (donde esta la flecha de mandar)
async function mirar(buf) {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, (await sharp(buf).metadata()).format], [1200, 630, 'jpeg']);
  const claro = Array.from({ length: 630 }, (_, y) => { let m = 0; for (let x = 0; x < 1050; x++) { const p = (y * 1200 + x) * 3; m = Math.max(m, Math.min(data[p], data[p + 1], data[p + 2])); } return m; });
  // con algo escrito (los nombres y los textos son de 0xd5 para arriba; "Escribí un mensaje…", 0x72 y un poco mas por el JPG)
  const escrito = claro.map((v, y) => (v > 0xa0 ? y : -1)).filter((y) => y >= 0), msj = escrito.filter((y) => y > 90);
  assert.ok(escrito.every((y) => y <= 508), 'abajo, donde X pone el titulo, no hay nada escrito: ' + escrito[escrito.length - 1]);
  let hueco = 0; for (let i = 1; i < msj.length; i++) hueco = Math.max(hueco, msj[i] - msj[i - 1]);
  const px = (x, y) => [...data.subarray((y * 1200 + x) * 3, (y * 1200 + x) * 3 + 3)];
  return { arriba: msj[0], abajo: msj[msj.length - 1], hueco, px };
}
const lleno = (r, que) => assert.ok(r.arriba < 135 && r.abajo > 455 && r.hueco < 75, `${que}: ocupa todo el lugar (de ${r.arriba} a ${r.abajo}, hueco ${r.hueco})`);

const FORMAS = {
  'mensajes cortos': [[1, 'Nada'], [2, 'Lo sospeché'], [4, '¿Qué pasó?'], [1, 'jaja'], [2, 'Chau']],
  'mensajes largos': [[1, LARGO], [2, LARGO], [4, LARGO], [1, LARGO], [2, LARGO]],
  'uno largo y los demas cortos': [[1, 'Hola'], [2, 'Hola'], [4, LARGO], [1, 'Hola'], [2, 'Hola']],
  'el ultimo largo': [[1, 'Hola'], [2, 'Hola'], [4, 'Hola'], [1, 'Hola'], [3, LARGO]],
  'la misma persona, seguidos': [[1, 'Hola'], [1, 'una cosa', 1], [1, 'otra', 1], [1, 'y otra más', 1], [1, LARGO, 1], [1, 'listo', 1]],
  'tres mensajes': [[1, 'Hola'], [2, 'Hola, ¿qué tal?'], [4, 'Todo bien']],
  'palabras larguisimas': [[1, 'a'.repeat(300)], [2, 'https://ejemplo.club/' + 'x'.repeat(200)], [4, 'ja'.repeat(150)], [1, 'ja'.repeat(80)]],
};
for (const [que, filas] of Object.entries(FORMAS)) test('un canal con ' + que, { skip }, async () => lleno(await mirar(await vistas.chatJpg(canal(filas).code)), que));

test('un canal con un solo mensaje, y uno con dos: con la letra grande, sin nada tapado', { skip }, async () => {
  for (const filas of [[[1, 'Hola']], [[1, 'Hola'], [2, 'Chau']]]) { const r = await mirar(await vistas.chatJpg(canal(filas).code)); assert.ok(r.arriba >= 95 && r.abajo > r.arriba + 60); }
});

test('el mensaje del enlace va siempre, marcado, sea el primero, el ultimo o uno del medio', { skip }, async () => {
  for (const texto of ['Un mensaje cualquiera', LARGO]) {
    const c = canal([[1, 'Hola'], [2, 'Hola'], [4, 'Hola'], [1, 'Hola'], [2, 'Hola'], [4, 'Hola'], [1, 'Hola']].map((f, i) => ([0, 3, 6].includes(i) ? [f[0], texto] : f)));
    for (const i of [0, 3, 6]) {
      const r = await mirar(await vistas.chatJpg(c.code, String(c.ids[i])));
      lleno(r, 'el enlace a un mensaje'); let banda = 0; for (let y = 90; y < 530; y++) { const [R, G, B] = r.px(12, y); if (Math.abs(R - 0x3a) < 9 && Math.abs(G - 0x2a) < 9 && Math.abs(B - 0x31) < 9) banda++; }
      assert.ok(banda > 60, 'la banda del mensaje marcado: ' + banda);
    }
  }
});

test('lo ultimo es una foto: esa foto, grande; una foto mas vieja va chica, entre los mensajes', { skip }, async () => {
  await sharp({ create: { width: 900, height: 900, channels: 3, background: { r: 0, g: 160, b: 90 } } }).png().toFile(path.join(uploads, 'foto.png'));
  const verde = ([r, g, b]) => r < 40 && Math.abs(g - 160) < 26 && Math.abs(b - 90) < 26;
  const a = canal([[1, 'Hola'], [2, 'Hola'], [4, 'mirá\n/uploads/foto.png']]), b = canal([[1, 'Hola'], [2, 'mirá\n/uploads/foto.png'], [4, 'qué bueno']]), rota = canal([[1, 'Hola'], [2, 'Hola'], [4, 'mirá\n/uploads/rota.png']]);
  fs.writeFileSync(path.join(uploads, 'rota.png'), 'esto no es una foto');
  const grande = await sharp(await vistas.chatJpg(a.code)).removeAlpha().raw().toBuffer(); const p = (x, y) => [...grande.subarray((y * 1200 + x) * 3, (y * 1200 + x) * 3 + 3)];
  assert.ok(verde(p(1100, 20)) && verde(p(1100, 600)), 'la foto, de arriba a abajo');
  const r = await mirar(await vistas.chatJpg(b.code)); let alto = 0; for (let y = 95; y < 508; y++) if (verde(r.px(180, y))) alto++;
  assert.ok(alto > 130 && alto < 330, 'la foto, entre los mensajes: ' + alto); assert.ok(r.abajo > 455, 'y el de abajo, abajo');
  await mirar(await vistas.chatJpg(rota.code)); // rota: igual sale la tarjeta
  assert.match(vistas.chatEnlace(a.code, null).image, new RegExp(`v=\\d+${vistas.DISENO_FOTO}$`)); assert.match(vistas.chatEnlace(b.code, null).image, new RegExp(`v=\\d+${vistas.DISENO_CHAT}$`));
  assert.match(vistas.chatEnlace(b.code, String(b.ids[1])).image, new RegExp(`&m=${b.ids[1]}&v=\\d+${vistas.DISENO_FOTO}$`));
});

test('los mensajes que son solo emojis no van: quedaria el nombre sin nada abajo', { skip }, async () => {
  const con = canal([[1, 'Hola'], [2, 'Hola, ¿qué tal?'], [4, 'Todo bien'], [1, 'Me alegro'], [2, '😂😂'], [4, '🔥']]), sin = canal([[1, 'Hola'], [2, 'Hola, ¿qué tal?'], [4, 'Todo bien'], [1, 'Me alegro']]);
  assert.deepEqual(await vistas.chatJpg(con.code), await vistas.chatJpg(sin.code));
  assert.equal(await vistas.chatJpg(canal([[2, '😂😂']]).code), null, 'nada para mostrar: va el logo');
});

test('un canal cerrado, uno que no existe o uno sin mensajes: nada', { skip }, async () => {
  db.prepare("INSERT INTO channels (id, code, name) VALUES (99, 'ffffffff', 'secreto')").run(); db.prepare("INSERT INTO messages (id, channel_id, user_id, content, created_at) VALUES (9999, 99, 1, 'secreto', '2026-12-20 12:00:00')").run();
  for (const c of ['ffffffff', 'eeeeeeee', canal([]).code]) { assert.equal(await vistas.chatJpg(c), null); assert.equal(vistas.chatEnlace(c, null), null); }
});
