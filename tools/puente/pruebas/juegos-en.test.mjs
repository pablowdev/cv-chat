// La pagina de CV Juegos en los dos idiomas (juegos-en.js). Correr: node --test tools/puente/pruebas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const J = createRequire(import.meta.url)('../juegos-en.js');
const html = fs.readFileSync(new URL('../web/juegos.html', import.meta.url), 'utf8').replace(/__PUENTE_APP__/g, 'CV Chat');

test('en castellano, la de siempre, con la direccion de la otra', () => {
  const t = J.pagina(html, false, 'CV Chat');
  assert.match(t, /<html lang="es" data-otro="__ORIGEN__\/en">/);
  assert.match(t, /<title>Juegos de CV Chat: jugá sin cuenta<\/title>/);
  assert.match(t, /<link rel="canonical" href="__ORIGEN__\/">\n<link rel="alternate" hreflang="es" href="__ORIGEN__\/">\n<link rel="alternate" hreflang="en" href="__ORIGEN__\/en">\n<link rel="alternate" hreflang="x-default" href="__ORIGEN__\/en">/);
});
test('en ingles no queda nada en castellano, y si cambia un texto de la pagina avisa', () => {
  const t = J.pagina(html, true, 'CV Chat');
  assert.match(t, /<html lang="en" data-otro="__ORIGEN__\/">/);
  assert.match(t, /<link rel="canonical" href="__ORIGEN__\/en">/);
  assert.equal(t.replace(/<!--[\s\S]*?-->/g, '').match(/[^<>]*(?:[áéíóúñ¿¡]|\b(?:juego|compu|gente|para)\b)[^<>]*/g), null);
  assert.throws(() => J.pagina(html.replace('Jugá ahora', 'Juga ya'), true, 'CV Chat'), /juegos-en/);
});
test('los juegos: sus nombres, su descripcion y los datos para los buscadores', () => {
  const l = [{ id: 'ajedrez', nombre: 'Ajedrez', sub: '1 contra 1' }, { id: 'pool', nombre: 'Pool', sub: '8 bolas' }, { id: 'otro', nombre: 'Otro', sub: 'Uno nuevo </script>' }];
  assert.deepEqual(l.map(J.nombre), ['Chess', 'Pool', 'Otro']);
  assert.deepEqual(l.map(J.sub), ['1v1, with or without clock', '8-ball, 1v1', 'Uno nuevo </script>']);
  assert.equal(J.y(['Truco', 'Pool', 'Chess']), 'Truco, Pool and Chess');
  assert.equal(J.nombres([{ id: 'truco', nombre: 'Truco', invitados: true }, { id: 'hotel', nombre: 'CV Hotel' }, { id: 'elasto', nombre: 'Elastomania', invitados: true }, { id: 'ajedrez', nombre: 'Ajedrez', invitados: true }]), 'Truco and Chess');
  const d = J.datos(l, true, (j) => 'https://x/' + j.id);
  assert.equal(d.split('</script>').length, 2, 'un texto no puede cerrar el guion');
  const o = JSON.parse(d.slice(d.indexOf('{'), d.lastIndexOf('</script>')));
  assert.deepEqual([o.inLanguage, o.itemListElement[0].item.name, o.itemListElement[1].item.url], ['en', 'Chess', 'https://x/pool']);
  // (los que se ofrecen solo como siempre no van en los datos, y los demas quedan numerados seguido)
  const s = J.datos([{ id: 'cs16', nombre: 'A', sub: 'a' }, l[0], { id: 'worms', nombre: 'B', sub: 'b' }, { id: 'elasto', nombre: 'C', sub: 'c' }, l[1]], false, (j) => 'https://x/' + j.id);
  assert.deepEqual(JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('</script>'))).itemListElement.map((i) => [i.position, i.item.name]), [[1, 'Ajedrez'], [2, 'Pool']]);
});

test('a cada persona, la suya: manda lo que eligio y despues su navegador, como en la portada', () => {
  const T = createRequire(import.meta.url)('../traducciones.js');
  const a = (actual, lengua, { galleta, navegador = true, ua = 'Mozilla/5.0 Chrome/140' } = {}) => {
    let va = null;
    T.alSuyo({ headers: { 'user-agent': ua, 'accept-language': lengua, 'x-forwarded-for': '181.1.1.1', ...(galleta ? { cookie: galleta } : {}) }, socket: {} }, { writeHead: (_, h) => { va = h.Location; }, end() {} },
      { actual, otra: actual === 'en' ? '/' : '/en', lista: true, navegador, q: new URLSearchParams() });
    return va;
  };
  assert.equal(a('es', 'en-US,en;q=0.9'), '/en');
  assert.equal(a('en', 'es-AR,es;q=0.9'), '/');
  assert.equal(a('es', 'es-AR,es;q=0.9'), null);
  assert.equal(a('en', 'en-US,en;q=0.9'), null, 'ya esta en la suya: no da vueltas');
  assert.equal(a('es', 'en-US', { galleta: 'cv_lang=es' }), null);
  assert.equal(a('en', 'en-US', { galleta: 'cv_lang=es' }), '/');
  assert.equal(a('es', 'en-US', { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }), null);
});
