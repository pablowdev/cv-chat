// Las paginas sueltas (entrar con Discord, vincular, y "Mi cuenta" de la web): cada elemento que buscan sus scripts por
// su id esta en su html (si no, la pagina se corta al cargar), y no hay botones sin nadie que los escuche
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PAGINAS = [
  ['tools/puente/web/entrar.html', 'tools/puente/web/entrar.js'],
  ['tools/puente/web/olvide.html', 'tools/puente/web/olvide.js'],
  ['tools/puente/web/vincular.html', 'tools/puente/web/vincular.js'],
  ['deploy/sitio/fuente/paginas/cuenta.html', 'deploy/sitio/fuente/js/cuenta.js'],
];

for (const [html, js] of PAGINAS) {
  const hay = fs.existsSync(path.join(RAIZ, html)) && fs.existsSync(path.join(RAIZ, js));
  test(`${path.basename(html)}: lo que busca ${path.basename(js)} esta en la pagina`, { skip: hay ? false : 'sin los archivos (fuera del repositorio)' }, () => {
    const h = fs.readFileSync(path.join(RAIZ, html), 'utf8'), s = fs.readFileSync(path.join(RAIZ, js), 'utf8');
    const estan = new Set([...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    const buscados = [...new Set([...s.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]))];
    assert.ok(buscados.length > 5, 'encontro los ids que busca el script');
    assert.deepEqual(buscados.filter((id) => !estan.has(id)), []);
    const botones = [...h.matchAll(/<button\b[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(botones.filter((id) => !s.includes(`'${id}'`)), []);
  });
}
