// Las tarjetas con la foto grande (vistas.js): la de una publicacion del Marketplace y la de un mensaje del chat. Se dibujan de
// verdad con fotos de todas las formas y textos largos, y se mira que nada se encime con la foto ni baje hasta donde X pone el
// titulo. Hace falta sharp (tools/puente/vendor, solo en el servidor): sin el se saltea. En la copia de prueba:
//   node --test /tools/puente/pruebas/tarjetas-foto.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let sharp = null; try { sharp = require('../vendor/node_modules/sharp'); } catch { /* sin sharp */ }
const skip = sharp ? false : 'sin sharp (tools/puente/vendor)';
const vistas = require('../vistas.js');
vistas.setup({ db: { prepare: () => ({ get: () => null, all: () => [] }) }, log() {}, warn() {}, publicUrl: 'https://chat.ejemplo.club' });
const W = 1200, H = 630, FONDO = [0x21, 0x1c, 0x1f], VERDE = { r: 0, g: 160, b: 90 };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-tarjetas-'));
const FORMAS = { cuadrada: [900, 900], ancha: [1600, 900], casiCuadrada: [1000, 940], parada: [900, 1600], larguisima: [400, 3200], panoramica: [3000, 500], chica: [200, 150] };
async function foto(n, extra = (s) => s) { const [width, height] = FORMAS[n], f = path.join(dir, n + '.png'); if (!fs.existsSync(f)) await extra(sharp({ create: { width, height, channels: 3, background: VERDE } })).png().toFile(f); return f; }
const parecido = (d, i, c, m = 26) => Math.abs(d[i] - c[0]) < m && Math.abs(d[i + 1] - c[1]) < m && Math.abs(d[i + 2] - c[2]) < m;

// Donde empieza la foto (la primera columna con mucho verde) y que hay a su izquierda
async function mirar(buf) {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, (await sharp(buf).metadata()).format], [W, H, 'jpeg']);
  const px = (x, y) => (y * W + x) * 3, verde = [VERDE.r, VERDE.g, VERDE.b];
  let izq = 0; while (izq < W && !parecido(data, px(izq, H / 2), verde)) izq++;
  assert.ok(izq < W - 150, 'la foto se ve, y no es una rayita: empieza en ' + izq);
  const limpio = (x0, x1, y0, y1, que) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) assert.ok(parecido(data, px(x, y), FONDO), `${que}: hay algo en ${x},${y}`); };
  limpio(izq - 24, izq - 6, 0, H, 'pegado a la foto');
  limpio(0, 34, 0, H, 'el margen');
  return { izq, limpio };
}
const LARGO = 'Vendo todo lo que ves en la foto porque me mudo y no entra nada en el departamento nuevo que es chiquitísimo '.repeat(9);

for (const n of Object.keys(FORMAS)) {
  test('una publicacion con foto ' + n, { skip }, async () => {
    for (const d of [{ titulo: 'Gopro Hero 10 Black - Sin uso', precio: '$400.000', linea: 'CABA · nuevo' },
      { titulo: 'DEPARTAMENTO AMOBLADO EXTRAORDINARIAMENTE GRANDE EN SAN CARLOS DE BARILOCHE AHORA', precio: 'USDT 1.234.567.890', linea: 'vencida · Villa General Belgrano, Provincia de Córdoba · usado', apagada: true },
      { titulo: '🔥🔥', precio: 'A convenir', linea: '' }]) {
      const { izq, limpio } = await mirar(await vistas.articuloJpg({ ...d, foto: await foto(n) }));
      limpio(0, izq - 6, 510, H, 'abajo, donde X pone el titulo');
    }
  });
  test('un mensaje con foto ' + n, { skip }, async () => {
    for (const [canal, autor, texto] of [['que-paso', 'CV Chat', 'Ya somos 571. ¡Gracias por estar!'], ['metal y música inferior de los domingos', 'ELPROFESORLOCOVICIOSO_1987_OFICIAL', LARGO], ['tech', 'ana', '']]) {
      const buf = await vistas.mensajeFotoJpg({ name: canal }, { username: autor, content: texto + '\n/uploads/x.png', created_at: '2026-12-22 02:21:00' }, await foto(n));
      if (n === 'chica') { assert.equal(buf, null, 'agrandada se veria mal: va la tarjeta de siempre'); continue; }
      const { izq, limpio } = await mirar(buf);
      limpio(0, izq - 6, 510, H, 'abajo, donde X pone el titulo');
    }
  });
}

// La de un tema del foro: su portada propia va limpia (suele traer sus letras), solo con la marca arriba a la izquierda; una foto
// del texto se oscurece y lleva el titulo encima; y si la portada ya no esta, el titulo sobre el fondo del chat
test('un tema del foro: la portada propia sale limpia; una foto del texto, con el titulo', { skip }, async () => {
  vistas.setup({ db: { prepare: () => ({ get: () => null, all: () => [] }) }, log() {}, warn() {}, publicUrl: 'https://chat.ejemplo.club', uploads: dir });
  const tema = async (n, mas) => {
    const buf = await vistas.foroTemaJpg({ id: 7, version: n + JSON.stringify(mas), titulo: 'Un título que no tiene que salir encima', foto: '/uploads/' + n + '.png', ...mas });
    const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [W, H]);
    return (x, y) => parecido(data, (y * W + x) * 3, [VERDE.r, VERDE.g, VERDE.b]);
  };
  for (const n of Object.keys(FORMAS)) {
    await foto(n);
    const verde = await tema(n, { portada: true });
    let marca = 0;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      if (x >= 28 && x < 460 && y >= 24 && y < 98) marca += verde(x, y) ? 0 : 1;
      else assert.ok(verde(x, y), n + ': hay algo encima de la portada en ' + x + ',' + y);
    }
    assert.ok(marca > 2000, n + ': la marca esta: ' + marca);
    const conTitulo = await tema(n, { portada: false });
    assert.ok(!conTitulo(600, 620) && !conTitulo(60, 620), n + ': abajo esta oscurecida');
  }
  const sinArchivo = await tema('ya-no-esta', { portada: true });
  assert.ok(!sinArchivo(600, 300), 'sin la portada: el fondo del chat, con el titulo');
});

test('el texto: la letra mas grande que entra, sin partir palabras; si no entra, se corta en una palabra', { skip }, async () => {
  const op = { color: '#ffffff', bold: true, width: 368 };
  const [corto, medio, largo] = [await vistas.queEntre('Mate', [48, 42, 36], 200, op), await vistas.queEntre('SE ALQUILAN DEPARTAMENTOS EN MIRAMAR', [48, 42, 36, 32, 28], 200, op), await vistas.queEntre(LARGO, [40, 26], 260, op)];
  assert.equal(corto.size, 48); assert.ok(medio.size < 42 && medio.w <= 368, 'DEPARTAMENTOS entra entera: ' + medio.size); assert.equal(largo.size, 26); assert.ok(largo.h <= 260);
  // una palabra larguisima, que no entra ni con la letra mas chica: se parte, pero no dice "…" si esta entera
  const una = 'Supercalifragilisticoespialidoso', a = await vistas.queEntre(una, [40, 30], 200, op), b = await vistas.queEntre(una + '…', [40, 30], 200, op);
  assert.ok(a.w <= 368 && a.h <= 200); assert.notDeepEqual(a.buf, b.buf);
  assert.equal(await vistas.queEntre('🔥', [40, 30], 200, op), null);
});

test('una foto rota no rompe nada: el que llama usa la tarjeta de siempre', { skip }, async () => {
  const f = path.join(dir, 'rota.png'); fs.writeFileSync(f, 'esto no es una foto');
  await assert.rejects(vistas.mensajeFotoJpg({ name: 'tech' }, { username: 'ana', content: '', created_at: '2026-12-22 02:21:00' }, f));
});

test('la imagen marcada como oculta no se muestra, ni su direccion', () => {
  const l = vistas.leer('mirá esto\nspoiler-img:/uploads/123-abc.png');
  assert.equal(l.foto, null); assert.equal(l.texto, 'mirá esto [imagen oculta]');
  assert.equal(vistas.leer('/uploads/123-abc.png').foto, '/uploads/123-abc.png');
});

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
