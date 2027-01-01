// La wiki en ingles (wiki.js y traducciones.js; el dueño, 1/1/2027): cada entrada con su pagina en los dos idiomas, ya
// escrita (Google no corre el programa de la pagina), la traduccion que se guarda y a cada persona la de su idioma.
// Correr: node --test tools/puente/pruebas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';
const require = createRequire(import.meta.url);
const wiki = require('../wiki.js');
const tra = require('../traducciones.js');
const guardar = require('../../../haven/src/foroTraduccion.js');

const db = baseDePrueba();
cuenta(db, 5, 'ana');
wiki.setup({ db, log() {}, warn() {}, h: {}, publicUrl: 'https://chat.ejemplo.club' }, db);
const poner = (slug, titulo, contenido, categoria, autor = 5) => db.prepare('INSERT INTO puente_wiki (slug, titulo, categoria, contenido, autor_id, creada, actualizada, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  .run(slug, titulo, categoria, contenido, autor, Date.UTC(2026, 10, 1), Date.UTC(2026, 11, 2), 'publicada');
poner('el-hongo', 'El hongo', '# De dónde salió\nUn **hongo** muy grande con <b>risas</b>\n# Qué dicen\nQue no se come', 'Lore');
poner('la-silla', 'La silla', 'Una silla que nadie usa', 'Lore', null);
const fuente = (tipo) => wiki.fuentes.find((f) => f.tipo === tipo);

test('la pagina llega escrita, con su titulo, el texto, la ficha y los datos para los buscadores', () => {
  const p = wiki.paginaArmada('/wiki/el-hongo', false, null);
  assert.equal(p.titulo, 'El hongo');
  assert.equal(p.falta, false);
  assert.match(p.cuerpo, /<h1 class="titulo wk-art__titulo">El hongo<\/h1>/);
  assert.match(p.cuerpo, /De dónde salió/);
  assert.match(p.cuerpo, /<strong>hongo<\/strong>/);
  assert.ok(!p.cuerpo.includes('<b>risas'), 'lo que escribe la gente va escapado');
  assert.match(p.cuerpo, /href="\/wiki-categorias\/lore"/);
  assert.match(p.cuerpo, /href="\/wiki\/la-silla"/, 'las otras de su categoría');
  assert.match(p.cuerpo, /Iniciá sesión/);
  assert.ok(!wiki.paginaArmada('/wiki/el-hongo', false, { id: 5 }).cuerpo.includes('Iniciá sesión'), 'a quien ya entró, no');
  assert.equal(p.datos[0]['@type'], 'Article');
  assert.equal(p.datos[0].inLanguage, 'es');
  assert.equal(p.datos[0].author.name, 'ana');
  assert.equal(p.datos[1].itemListElement.length, 3);
  assert.equal(wiki.paginaArmada('/wiki/no-esta', false, null).falta, true);
  assert.equal(wiki.paginaArmada('/otra-cosa', false, null), null);
});

test('lo que falta traducir, lo traducido y lo que cambia despues', () => {
  const w = fuente('w'), f = fuente('f');
  assert.deepEqual(w.pendientes(db).map((x) => x.id).sort(), [1, 2]);
  assert.equal(f.pendientes(db).length, 1, 'la categoría, una sola vez');
  const x = w.preparar(db, { id: 1 });
  assert.equal(x.title, 'El hongo');
  assert.match(x.fondo, /wiki of Círculo Vicioso.*category "Lore"/);
  // Sin traducir, la pagina en ingles lo dice y no se ofrece a los buscadores
  let p = wiki.paginaArmada('/wiki/el-hongo', true, null);
  assert.equal(p.lista, false);
  assert.match(p.cuerpo, /Not translated yet/);
  guardar.guardar(db, { tipo: 'w', id: 1, de: 'es', huella: x.huella, titulo: 'The mushroom', texto: '# Where it came from\nA very big **mushroom**\n# What they say\nThat you can’t eat it', palabras: 12 });
  p = wiki.paginaArmada('/wiki/el-hongo', true, null);
  assert.equal(p.lista, true);
  assert.equal(p.titulo, 'The mushroom');
  assert.match(p.cuerpo, /Auto-translated from Spanish · <a href="\/wiki\/el-hongo\?original=1"/);
  assert.match(p.cuerpo, /Where it came from/);
  assert.match(p.cuerpo, /href="\/en\/wiki\/la-silla"/);
  assert.ok(!/Escrita por|Aportar|Categoría/.test(p.cuerpo), 'nada de la interfaz queda en castellano');
  assert.equal(p.datos[0].inLanguage, 'en');
  assert.equal(p.datos[0].mainEntityOfPage, 'https://' + require('../cuenta.js').dominio() + '/en/wiki/el-hongo');
  assert.deepEqual(w.pendientes(db).map((y) => y.id), [2]);
  // La lista esta en ingles cuando lo estan todas
  assert.equal(wiki.paginaArmada('/wiki', true, null).lista, false);
  const y = w.preparar(db, { id: 2 });
  guardar.guardar(db, { tipo: 'w', id: 2, de: 'es', huella: y.huella, titulo: 'The chair', texto: 'A chair nobody uses', palabras: 5 });
  assert.equal(wiki.paginaArmada('/wiki', true, null).lista, true);
  assert.deepEqual(wiki.paraMapa().map((r) => [r.ruta, r.en]), [['/wiki/el-hongo', true], ['/wiki/la-silla', true], ['/wiki-categorias/lore', true]]);
  // Si la editan, vuelve a faltar
  db.prepare("UPDATE puente_wiki SET contenido = 'Una silla rota' WHERE id = 2").run();
  assert.deepEqual(w.pendientes(db).map((z) => z.id), [2]);
  assert.equal(wiki.paginaArmada('/wiki/la-silla', true, null).lista, false);
});

test('a cada persona, la de su idioma; a los buscadores, la que pidieron', () => {
  const pedir = (cabezas, o) => {
    let dio = null;
    const res = { writeHead: (c, h) => { dio = [c, h.Location]; }, end() {} };
    const hubo = tra.alSuyo({ headers: { 'user-agent': 'Mozilla/5.0 Chrome/130', ...cabezas }, socket: {} }, res, { otra: 'https://x/en/wiki/a', actual: 'es', lista: true, q: new URLSearchParams(), ...o });
    return hubo ? dio : null;
  };
  const en = { 'accept-language': 'en-US,en;q=0.9' }, es = { 'accept-language': 'es-AR,es;q=0.9' };
  assert.deepEqual(pedir(en), [302, 'https://x/en/wiki/a']);
  assert.equal(pedir(es), null);
  assert.equal(pedir({ ...en, cookie: 'cv_lang=es' }), null, 'eligió castellano');
  assert.deepEqual(pedir({ ...es, cookie: 'cv_lang=en' }), [302, 'https://x/en/wiki/a'], 'eligió inglés');
  assert.equal(pedir({ ...en, 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' }), null);
  assert.equal(pedir(en, { q: new URLSearchParams('original=1') }), null);
  assert.equal(pedir(en, { lista: false }), null, 'sin traducir, no la mandan');
  assert.deepEqual(pedir(en, { q: new URLSearchParams('editar=1') }), [302, 'https://x/en/wiki/a?editar=1']);
});
