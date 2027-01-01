'use strict';

// CV Chat: los videos del foro (src/foroVideo.js): cuales son, la forma de cada uno (la de su tapa) y como se hace la
// tapa. Las que usan ffmpeg se saltean donde no esta.
//
//   node --test test/foroVideo.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-foro-video-'));
process.env.HAVEN_DATA_DIR = DATA;
const { UPLOADS_DIR } = require('../src/paths');
const tools = require('../src/mediaTools');
const fv = require('../src/foroVideo');
const foro = require('../src/foro');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

test.after(() => {
  tools.stopExiftool();
  fs.rmSync(DATA, { recursive: true, force: true });
});

// La cabecera de un JPG de esa medida (con otro segmento antes del que la trae, como los de verdad)
function jpg(ancho, alto) {
  const app0 = Buffer.from([0xFF, 0xE0, 0, 16, 0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const sof = Buffer.from([0xFF, 0xC0, 0, 17, 8, alto >> 8, alto & 255, ancho >> 8, ancho & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return Buffer.concat([Buffer.from([0xFF, 0xD8]), app0, sof, Buffer.from([0xFF, 0xD9])]);
}
const guardar = (archivo, buf) => { fs.mkdirSync(path.dirname(archivo), { recursive: true }); fs.writeFileSync(archivo, buf); return archivo; };

test('solo cuentan los videos subidos al club', () => {
  assert.equal(fv.relDe('/uploads/1-ab.mp4'), '1-ab.mp4');
  assert.equal(fv.relDe('/uploads/2026/1-ab.MOV'), '2026/1-ab.MOV');
  for (const no of ['/uploads/1-ab.jpg', '/uploads/1-ab.mp4.exe', '/uploads/../haven.db.mp4', '/uploads/a/../../x.mp4', '/uploads/deleted-attachments/x.mp4',
    '/uploads/.x.mp4', '/uploads/a b.mp4', '/uploads//x.mp4', 'https://otro.sitio/uploads/x.mp4', '/x.mp4', '', null]) {
    assert.equal(fv.relDe(no), null, String(no));
  }
});

test('la medida sale de la cabecera de la tapa', () => {
  assert.deepEqual(fv.medidaJpg(guardar(path.join(DATA, 'a.jpg'), jpg(1280, 720))), { ancho: 1280, alto: 720 });
  assert.deepEqual(fv.medidaJpg(guardar(path.join(DATA, 'b.jpg'), jpg(360, 640))), { ancho: 360, alto: 640 });
  assert.equal(fv.medidaJpg(guardar(path.join(DATA, 'c.jpg'), Buffer.from('no es una foto'))), null);
  assert.equal(fv.medidaJpg(guardar(path.join(DATA, 'd.jpg'), jpg(1280, 720).subarray(0, 24))), null, 'cortada');
  assert.equal(fv.medidaJpg(path.join(DATA, 'no-esta.jpg')), null);
});

test('un video sin tapa se muestra igual, y cuando la tiene se sabe su forma', () => {
  assert.equal(fv.datos('/uploads/foto.jpg'), null);
  assert.deepEqual(fv.datos('/uploads/v1.mp4'), { tapa: '/video/v1.mp4.jpg', ancho: 0, alto: 0 });
  assert.equal(fv.tapaLista('/uploads/v1.mp4'), null);
  const tapa = guardar(path.join(fv.CARPETA, 'v1.mp4.jpg'), jpg(720, 1280));
  assert.deepEqual(fv.datos('/uploads/v1.mp4'), { tapa: '/video/v1.mp4.jpg', ancho: 720, alto: 1280 });
  assert.equal(fv.tapaLista('/uploads/v1.mp4'), tapa);
});

test('a los buscadores, el video les va con su tapa y lo que dice el mensaje', () => {
  const { datosTema } = require('../src/foroBuscadores');
  guardar(path.join(fv.CARPETA, 'v2.mp4.jpg'), jpg(1280, 720));
  const de = (texto) => datosTema({ foro: 'https://foro.prueba' }, { tema: { titulo: 'Un paseo', tituloPropio: true, url: 'https://foro.prueba/tema/1', total: 0, megusta: 0, lecturas: 0,
    autor: 'Ana', creado: '2027-01-01T12:00:00Z', texto, videos: [{ dir: '/uploads/v2.mp4', nombre: 'v2.mp4' }] }, foro: { nombre: 'tech', url: 'https://foro.prueba/tech' }, respuestas: [] }).video;
  assert.deepEqual(de('Miren **esto**'), { '@type': 'VideoObject', name: 'Un paseo', description: 'Miren esto', thumbnailUrl: 'https://foro.prueba/video/v2.mp4.jpg', uploadDate: '2027-01-01T12:00:00Z', contentUrl: 'https://foro.prueba/uploads/v2.mp4' });
  assert.equal(de('').description, 'Un paseo', 'sin texto, el título');
  assert.ok(de('palabra '.repeat(200)).description.length <= 301);
});

test('en un resumen, un video dice que es un video y otro archivo su nombre', () => {
  assert.equal(foro.resumenDe('[file:VID_1234.mp4](/uploads/1-ab.mp4|12.3 MB)'), '🎬 Video');
  assert.equal(foro.resumenDe('[file:apuntes.pdf](/uploads/1-ab.pdf|1.0 MB)'), '📎 apuntes.pdf');
});

test('las tapas de los videos que ya no estan se limpian solas', () => {
  const vieja = new Date(Date.now() - 2 * 3600e3);
  const tapa = (n) => { const f = guardar(path.join(fv.CARPETA, n), jpg(320, 180)); fs.utimesSync(f, vieja, vieja); return f; };
  guardar(path.join(UPLOADS_DIR, 'esta.mp4'), Buffer.from('x'));
  const esta = tapa('esta.mp4.jpg'), noEsta = tapa('no-esta.mp4.jpg'), enCarpeta = tapa('2026/no-esta.mp4.jpg');
  const reciente = guardar(path.join(fv.CARPETA, 'reciente.mp4.jpg'), jpg(320, 180));
  fv.limpiar();
  assert.deepEqual([esta, noEsta, enCarpeta, reciente].map((f) => fs.existsSync(f)), [true, false, false, true]);
});

const hay = tools.locateTools();
const sinTools = { skip: !hay && 'sin ffmpeg' };
function video(nombre, args) {
  const f = path.join(UPLOADS_DIR, nombre);
  const r = spawnSync(tools.toolPath('ffmpeg'), ['-loglevel', 'error', '-y', ...args, f], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return f;
}
const enProceso = () => fs.readdirSync(fv.CARPETA).filter((n) => n.includes('.tmp'));

test('la tapa: con la forma del video, sin cuadros negros y una sola vez', sinTools, async () => {
  // Acostado, y arranca en negro: la tapa no es el cuadro negro
  video('acostado.mp4', ['-f', 'lavfi', '-i', 'color=black:size=320x180:rate=10:duration=1', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=10:duration=4',
    '-filter_complex', '[0][1]concat=n=2:v=1', '-c:v', 'mpeg4']);
  const [a, b] = await Promise.all([fv.preparar('acostado.mp4'), fv.preparar('acostado.mp4')]);
  assert.equal(a, path.join(fv.CARPETA, 'acostado.mp4.jpg'));
  assert.equal(b, a);
  assert.deepEqual(fv.medidaJpg(a), { ancho: 320, alto: 180 });
  assert.ok(fs.statSync(a).size > 4000, 'con algo para ver: un cuadro negro pesa mucho menos');
  const hecha = fs.statSync(a).mtimeMs;
  assert.equal(await fv.preparar('acostado.mp4'), a);
  assert.equal(fs.statSync(a).mtimeMs, hecha, 'no se hace de nuevo');

  // Grabado con el celular parado: el video viene acostado con la marca de girarlo, y la tapa sale parada
  video('de-costado.mp4', ['-f', 'lavfi', '-i', 'testsrc=size=1920x1080:rate=5:duration=1', '-c:v', 'mpeg4']);
  video('parado.mp4', ['-display_rotation', '90', '-i', path.join(UPLOADS_DIR, 'de-costado.mp4'), '-c', 'copy']);
  assert.deepEqual(fv.medidaJpg(await fv.preparar('parado.mp4')), { ancho: 720, alto: 1280 });
  assert.deepEqual(enProceso(), []);
});

test('un archivo que no es un video queda sin tapa y sin restos', sinTools, async () => {
  guardar(path.join(UPLOADS_DIR, 'roto.mp4'), Buffer.from('esto no es un video'));
  assert.equal(await fv.preparar('roto.mp4'), null);
  assert.equal(fv.datos('/uploads/roto.mp4').tapa, '', 'la pagina ya no la pide');
  assert.equal(await fv.preparar('no-esta.mp4'), null);
  assert.equal(await fv.preparar('../haven.db'), null);
  assert.deepEqual(enProceso(), []);
});

test('una lista de reproduccion con nombre de video no hace leer otro archivo', sinTools, async () => {
  video('privado.mp4', ['-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=10:duration=1', '-c:v', 'mpeg4']);
  guardar(path.join(UPLOADS_DIR, 'lista.mp4'), Buffer.from('ffconcat version 1.0\nfile privado.mp4\n'));
  assert.equal(await fv.preparar('lista.mp4'), null);
  assert.ok(await fv.preparar('privado.mp4'), 'el video de verdad si tiene su tapa');
});
