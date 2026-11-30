// Pruebas del markdown de la wiki: lo que escribe cualquiera no puede convertirse en HTML activo.
// Correr: node --test tools/puente/pruebas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { markdown } = require('../wiki.js')._test;

// Devuelve los atributos de cada etiqueta del HTML generado, leidos como los leeria un navegador
// (sin comillas: atributos sueltos; con comillas: hasta la comilla que cierra).
function etiquetas(html) {
  const res = [];
  const re = /<([a-z]+)((?:\s+[^\s>"'=\/]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]*))?|\s*\/)*)\s*>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = [...m[2].matchAll(/([^\s>"'=\/]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?/g)].map(a => a[1].toLowerCase());
    res.push({ tag: m[1].toLowerCase(), attrs });
  }
  return res;
}
const peligroso = html => etiquetas(html).some(e => e.attrs.some(a => a.startsWith('on')) || e.tag === 'script' || e.tag === 'iframe');
const sinEtiquetaRota = html => !/="[^"]*<a /.test(html) && !/alt="[^"]*"[^ >]/.test(html);

const ataques = [
  'mira ![x https://a.b/onerror=alert(1)// y](https://no-existe.invalid/foto.png) listo',
  '![x https://a.b/ onerror=alert(1) y](https://no-existe.invalid/f.png)',
  '[texto https://a.b/onmouseover=alert(1)//](https://ok.example/)',
  '![`code` https://x.y/onerror=alert(1)//](https://no-existe.invalid/f.png)',
  '**![a https://b.c/onerror=alert(1)//](https://d.e/f.png)**',
  '<img src=x onerror=alert(1)>',
  '[link](javascript:alert(1))',
  '![foto](javascript:alert(1))',
  '"><script>alert(1)</script>',
  '# Titulo con ![x https://a.b/onerror=alert(1)//](https://c.d/e.png)',
  '- item ![x https://a.b/onerror=alert(1)//](https://c.d/e.png)',
  '> cita ![x https://a.b/onerror=alert(1)//](https://c.d/e.png)',
];
for (const a of ataques) {
  test(`no genera HTML activo: ${a.slice(0, 50)}`, () => {
    const { html } = markdown(a);
    assert.equal(peligroso(html), false, html);
    assert.equal(sinEtiquetaRota(html), true, html);
  });
}

test('sigue andando lo normal', () => {
  const { html } = markdown('Hola **negrita** y _cursiva_ con [enlace](https://ejemplo.com) y https://suelto.com/x y `codigo` y ![foto](https://img.com/a.png)');
  assert.match(html, /<strong>negrita<\/strong>/);
  assert.match(html, /<em>cursiva<\/em>/);
  assert.match(html, /<a href="https:\/\/ejemplo\.com" target="_blank" rel="noopener nofollow">enlace<\/a>/);
  assert.match(html, /<a href="https:\/\/suelto\.com\/x" target="_blank" rel="noopener nofollow">https:\/\/suelto\.com\/x<\/a>/);
  assert.match(html, /<code>codigo<\/code>/);
  assert.match(html, /<img src="https:\/\/img\.com\/a\.png" alt="foto" loading="lazy">/);
});

test('negrita alrededor de un enlace y codigo dentro de un enlace', () => {
  const { html } = markdown('**[a](https://b.com)** y [`x`](https://c.com)');
  assert.match(html, /<strong><a href="https:\/\/b\.com"[^>]*>a<\/a><\/strong>/);
  assert.match(html, /<a href="https:\/\/c\.com"[^>]*><code>x<\/code><\/a>/);
  assert.doesNotMatch(html, /\u0001/);
});

test('un enlace interno y uno http comun', () => {
  const { html } = markdown('[aca](/wiki/otra) y [viejo](http://viejo.com)');
  assert.match(html, /<a href="\/wiki\/otra">aca<\/a>/);
  assert.match(html, /<a href="http:\/\/viejo\.com" target="_blank" rel="noopener nofollow">viejo<\/a>/);
});
