// Pruebas de md() (haven/public/js/modules/cv-imagenes.js; antes estaba en aviso.js) (el formato de las vistas previas de enlaces: descripcion y campos que vienen
// de paginas de afuera). Lo que trae una pagina no puede convertirse en HTML activo.
// Correr: node --test tools/puente/pruebas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../../haven/public/js/modules/cv-imagenes.js', import.meta.url), 'utf8');
function sacarFuncion(nombre) {
  const ini = src.indexOf(`function ${nombre}(`);
  if (ini < 0) throw new Error(`no esta ${nombre}`);
  let i = src.indexOf('{', ini), prof = 0;
  for (; i < src.length; i++) { if (src[i] === '{') prof++; else if (src[i] === '}' && --prof === 0) break; }
  return src.slice(ini, i + 1);
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const md = new Function('esc', `${sacarFuncion('md')}; return md;`)(esc);

function etiquetas(html) {
  const res = [];
  const re = /<([a-z]+)((?:\s+[^\s>"'=\/]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]*))?|\s*\/)*)\s*>/gi;
  let m;
  while ((m = re.exec(html))) res.push({ tag: m[1].toLowerCase(), attrs: [...m[2].matchAll(/([^\s>"'=\/]+)(?:=(?:"[^"]*"|'[^']*'|[^\s>]*))?/g)].map(a => a[1].toLowerCase()) });
  return res;
}
const peligroso = html => etiquetas(html).some(e => e.attrs.some(a => a.startsWith('on')) || ['script', 'iframe', 'img', 'svg'].includes(e.tag));
const comillaRota = html => /href="[^"]*<a /.test(html);

const ataques = [
  '[t](https://y.com/(https://z.com/onmouseover=location=&#39;javascript:alert&#39;//)',
  'mira [t](https://y.com/(https://z.com/onmouseover=alert`1`//) y',
  '(https://a.b/onmouseover=alert(1)//',
  '[https://x.com/onfocus=alert(1)//](https://ok.com/)',
  '<img src=x onerror=alert(1)>',
  '\\"><img src=x onerror=alert(1)>',
  '[x](javascript:alert(1))',
  '> cita (https://a.b/c(https://d.e/onmouseover=alert(1)//)',
];
for (const a of ataques) {
  test(`no genera HTML activo: ${a.slice(0, 50)}`, () => {
    const html = md(a);
    assert.equal(peligroso(html), false, html);
    assert.equal(comillaRota(html), false, html);
  });
}

test('sigue andando lo normal', () => {
  const html = md('Hola **negrita**, *cursiva*, __subrayado__, ~~tachado~~, `codigo`, [enlace](https://ej.com/a) y https://suelto.com/x\n> una cita');
  assert.match(html, /<strong>negrita<\/strong>/);
  assert.match(html, /<em>cursiva<\/em>/);
  assert.match(html, /<u>subrayado<\/u>/);
  assert.match(html, /<s>tachado<\/s>/);
  assert.match(html, /<code>codigo<\/code>/);
  assert.match(html, /<a href="https:\/\/ej\.com\/a" target="_blank" rel="noopener noreferrer" data-embed-deferred="puente">enlace<\/a>/);
  assert.match(html, /<a href="https:\/\/suelto\.com\/x" target="_blank" rel="noopener noreferrer" data-embed-deferred="puente">https:\/\/suelto\.com\/x<\/a>/);
  assert.match(html, /<span class="pe-quote">una cita<\/span>/);
});

test('negrita en el texto de un enlace y escapes con barra', () => {
  const html = md('[**fuerte**](https://ej.com) y \\*no cursiva\\*');
  assert.match(html, /<a href="https:\/\/ej\.com"[^>]*><strong>fuerte<\/strong><\/a>/);
  assert.match(html, /\*no cursiva\*/);
  assert.doesNotMatch(html, /[\u0000-\u0002]/);
});
