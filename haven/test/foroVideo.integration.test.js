'use strict';

// CV Chat: un video para el foro, de punta a punta en un servidor de verdad: se sube por donde los sube la app
// (/api/upload-file) con foro=1, su tapa queda hecha y la da la web del foro; y el video, en el texto de un tema.
//
//   node --test test/foroVideo.integration.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn, spawnSync } = require('node:child_process');

const PORT = 3487;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA = path.join(os.tmpdir(), `cv-foro-video-${process.pid}-${Date.now()}`);
process.env.HAVEN_DATA_DIR = DATA;
const tools = require('../src/mediaTools');
const hay = tools.locateTools();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let server;
test.before(async () => {
  fs.mkdirSync(DATA, { recursive: true });
  server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', FORCE_HTTP: 'true', HAVEN_DATA_DIR: DATA, ADMIN_USERNAME: 'admin', CVFORO_CUALQUIER_DOMINIO: '1' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) {
    try {
      await new Promise((res, rej) => http.get(`${BASE}/api/health`, (r) => (r.statusCode === 200 ? res() : rej())).on('error', rej));
      return;
    } catch { await wait(500); }
  }
  throw new Error('server did not start');
});
test.after(() => {
  server?.kill();
  tools.stopExiftool();
  try { fs.rmSync(DATA, { recursive: true, force: true }); } catch { /* ignore */ }
});

async function subir(token, contenido, nombre, tipo, extra = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  fd.append('file', new Blob([contenido], { type: tipo }), nombre);
  const r = await fetch(`${BASE}/api/upload-file`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
  return { status: r.status, body: await r.json() };
}

test('un video para el foro: subida, tapa y como queda en el tema', async (t) => {
  const reg = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'foroconvideo1', eulaVersion: '2.0', ageVerified: true }),
  }).then((r) => r.json());
  assert.ok(reg.token, 'cuenta creada');

  await t.test('la tapa queda hecha al subirlo', { skip: !hay && 'sin ffmpeg' }, async () => {
    const f = path.join(DATA, 'muestra.mp4');
    const r = spawnSync(tools.toolPath('ffmpeg'), ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=180x320:rate=10:duration=2', '-c:v', 'mpeg4', f], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const { status, body } = await subir(reg.token, fs.readFileSync(f), 'Mi video.mp4', 'video/mp4', { scope: 'channel', foro: '1' });
    assert.equal(status, 200);
    assert.equal(body.mimetype, 'video/mp4');
    const rel = body.url.replace('/uploads/', '');
    assert.ok(fs.existsSync(path.join(DATA, 'foro-video', rel + '.jpg')), 'la tapa ya esta cuando contesta');

    const tapa = await fetch(`${BASE}/cvforo/video/${rel}.jpg`);
    assert.equal(tapa.status, 200);
    assert.equal(tapa.headers.get('content-type'), 'image/jpeg');
    assert.match(tapa.headers.get('cache-control'), /immutable/);

    // Como queda en el tema: con su tapa y su forma (parado: mas angosto), sin el nombre del archivo a la vista
    require('../src/database').initDatabase();
    const fw = require('../src/foroWeb');
    const html = fw.textoHtml(`Miren esto\n[file:Mi "video".mp4](${body.url}|1.2 MB)\ny despues`, fw.sitios());
    assert.match(html, new RegExp(`<video controls playsinline preload="none" src="${body.url}" poster="/video/${rel}\\.jpg" style="aspect-ratio:180/320;max-width:min\\(100%,315px\\)" data-nombre="Mi &quot;video&quot;\\.mp4"></video>`));
    assert.match(html, /<p>Miren esto<\/p>[\s\S]*<\/figure>[\s\S]*<p>y despues<\/p>/);

    // Si el video se borro, su tapa tampoco esta
    fs.unlinkSync(path.join(DATA, 'uploads', rel));
    assert.equal((await fetch(`${BASE}/cvforo/video/${rel}.jpg`)).status, 404);
  });

  await t.test('el limite de peso es el del chat, y lo que no es un video no tiene tapa', async () => {
    const pesado = await subir(reg.token, Buffer.alloc(26 * 1024 * 1024), 'pesado.mp4', 'video/mp4', { foro: '1' });
    assert.equal(pesado.status, 400);
    assert.match(pesado.body.error, /^File too large \(max 25 MB\)/);
    for (const no of ['no-esta.mp4', 'foto.png', '..%2f..%2fhaven.db']) assert.equal((await fetch(`${BASE}/cvforo/video/${no}.jpg`)).status, 404, no);
  });
});
