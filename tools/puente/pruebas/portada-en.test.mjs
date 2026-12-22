// La portada de la web en ingles: cada texto fijo de la pagina (tambien el de los campos y las fotos) tiene su ingles en la
// barra de CV (web/barra.js, MAPA), que es la que la traduce. Los textos en vivo los pone portada.js, ya en su idioma
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PUENTE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), PORTADA = path.join(PUENTE, '..', '..', 'deploy', 'sitio', 'fuente', 'paginas', 'inicio.html');
// (los que se escriben igual en los dos idiomas)
const NOMBRES = new Set(['CV', 'Chat', 'Hotel', 'Marketplace', 'Podcast', 'Wiki', 'Android', 'Windows', 'Círculo Vicioso']);

test('cada texto fijo de la portada tiene su ingles', { skip: fs.existsSync(PORTADA) ? false : 'sin la web (fuera del repositorio)' }, () => {
  const barra = fs.readFileSync(path.join(PUENTE, 'web', 'barra.js'), 'utf8'), i = barra.lastIndexOf('var MAPA = ');
  const mapa = JSON.parse(barra.slice(i + 'var MAPA = '.length, barra.indexOf('};', i) + 1));
  const html = fs.readFileSync(PORTADA, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, '');
  const textos = [...html.split(/<[^>]+>/), ...[...html.matchAll(/\s(?:placeholder|aria-label|alt|title)="([^"]+)"/g)].map((m) => m[1])]
    .map((t) => t.replace(/&middot;/g, '·').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()).filter((t) => /\p{L}{2}/u.test(t));
  assert.ok(textos.length > 30);
  assert.deepEqual([...new Set(textos)].filter((t) => !mapa[t] && !NOMBRES.has(t)), []);
});
