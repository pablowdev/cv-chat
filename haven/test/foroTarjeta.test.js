'use strict';

// CV Chat: que le llega al dibujo de la tarjeta de un tema del foro (tools/puente/vistas.js, foroTemaJpg): la portada propia
// va marcada, para que salga limpia; una foto del texto no, y sale con el titulo encima. El dibujo en si se prueba en
// tools/puente/pruebas/tarjetas-foto.test.mjs.
//
//   node --test test/foroTarjeta.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-foro-tarjeta-'));
process.env.HAVEN_DATA_DIR = DATA;
process.env.CVFORO_CUALQUIER_DOMINIO = '1';
process.env.CV_PUENTE = path.join(DATA, 'puente');
fs.mkdirSync(process.env.CV_PUENTE);
fs.writeFileSync(path.join(process.env.CV_PUENTE, 'vistas.js'),
  "module.exports = { DISENO_TEMA: 'prueba', foroTemaJpg: async (d) => Buffer.from(JSON.stringify(d)) };\n");

const express = require('express');
const db = require('../src/database').initDatabase();
const foro = require('../src/foro');

let srv;
test.before(async () => {
  const app = express();
  app.use('/cvforo', require('../src/foroWeb').router());
  await new Promise((listo) => { srv = app.listen(0, '127.0.0.1', listo); });
});
test.after(() => {
  srv.close();
  db.close();
  try { fs.rmSync(DATA, { recursive: true, force: true }); } catch { /* queda en la carpeta temporal */ }
});

test('la portada propia va marcada para salir limpia; una foto del texto o nada, no', async () => {
  const ana = db.prepare("INSERT INTO users (username, password_hash) VALUES ('ana', 'x')").run().lastInsertRowid;
  const canal = db.prepare("INSERT INTO channels (name, code, created_by, is_forum) VALUES ('tech', 'abcd1234', ?, 1)").run(ana).lastInsertRowid;
  const tema = (titulo, texto) => db.prepare('INSERT INTO messages (channel_id, user_id, title, content) VALUES (?, ?, ?, ?)').run(canal, ana, titulo, texto).lastInsertRowid;
  const datos = async (id) => (await fetch(`http://127.0.0.1:${srv.address().port}/cvforo/tarjeta/${id}.jpg`)).json();

  const conPortada = tema('Con portada', 'Hola\n/uploads/del-texto.png');
  foro.ponerPortada(db, conPortada, '/uploads/portada.png');
  const a = await datos(conPortada);
  assert.deepEqual([a.titulo, a.foto, a.portada], ['Con portada', '/uploads/portada.png', true]);

  const b = await datos(tema('Con una foto en el texto', 'Hola\n/uploads/del-texto.png'));
  assert.deepEqual([b.foto, b.portada], ['/uploads/del-texto.png', false]);

  const c = await datos(tema('Solo texto', 'Hola'));
  assert.deepEqual([c.foto, c.portada], [null, false]);
});
