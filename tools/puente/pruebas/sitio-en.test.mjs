// La web en los dos idiomas (deploy/sitio/fuente: armar.js, ingles.js y paginas/en; el dueño, 1/1/2027): cada pagina sale en
// castellano y, en /en/, en ingles, con su direccion, el aviso a los buscadores de cual es la otra y el salto a la del idioma
// de quien entra. Correr: node --test tools/puente/pruebas/
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const FUENTE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'deploy', 'sitio', 'fuente');
const hay = fs.existsSync(FUENTE), o = { skip: hay ? false : 'sin la web (fuera del repositorio)' };
const require = createRequire(import.meta.url);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-sitio-en-'));
if (hay) execFileSync(process.execPath, [path.join(FUENTE, 'armar.js'), dir], { stdio: 'ignore' });
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const PAGINAS = hay ? require(path.join(FUENTE, 'paginas', 'paginas.js')) : {};
const leer = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const uno = (t, re) => (re.exec(t) || [])[1];
// El texto que se ve (y el de los campos y las fotos), sin el programa ni los dibujos
const textos = (t) => { const h = t.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, ''); return [...h.split(/<[^>]+>/), ...[...h.matchAll(/\s(?:placeholder|aria-label|alt|title)="([^"]+)"/g)].map((m) => m[1])].map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean); };
// (los nombres propios que llevan acento)
const PROPIOS = /Círculo Vicioso|Neuquén/g;

test('cada pagina esta en los dos idiomas, con su direccion y la de la otra', o, () => {
  for (const [f, p] of Object.entries(PAGINAS)) {
    // (el 404 sale en cualquier direccion: uno solo, con los dos idiomas)
    if (f === '404.html') { const t = leer(f); assert.match(t, /^<!DOCTYPE html>\n<html lang="es">\n/); assert.equal((t.match(/<section [^>]*class="caja no-esta"/g) || []).length, 2); assert.match(t, /<section hidden class="caja no-esta">[\s\S]*Go to the home page/); assert.ok(!fs.existsSync(path.join(dir, 'en', f))); continue; }
    const es = leer(f), en = leer('en/' + f);
    assert.match(es, /^<!DOCTYPE html>\n<html lang="es"/, f); assert.match(en, /^<!DOCTYPE html>\n<html lang="en"/, f);
    const aEn = uno(es, /^<html lang="es" data-otro="([^"]+)"/m), aEs = uno(en, /^<html lang="en" data-otro="([^"]+)"/m);
    assert.match(aEn, /^https:\/\/[a-z.]+\/en(\/|$)/, f); assert.ok(!/\/en(\/|$)/.test(aEs), f);
    for (const t of [es, en]) {
      const suya = t === es ? aEs : aEn, c = uno(t, /<link rel="canonical" href="([^"]+)">/);
      if (!p.canonica) { assert.equal(c, undefined, f); continue; }
      assert.equal(c, suya, f);
      for (const [l, d] of [['es', aEs], ['en', aEn], ['x-default', aEn]]) assert.ok(t.includes(`<link rel="alternate" hreflang="${l}" href="${d}">`), `${f} ${l}`);
    }
  }
});

test('en ingles no queda nada en castellano', o, () => {
  for (const f of Object.keys(PAGINAS)) {
    const en = f === '404.html' ? /<section hidden [\s\S]*?<\/section>/.exec(leer(f))[0] : leer('en/' + f);
    const mal = [uno(en, /<title>([^<]*)/), uno(en, /<meta name="description" content="([^"]*)"/), ...textos(en)].filter((x) => x && (/[áéíóúñ¿¡]/i.test(x.replace(PROPIOS, '')) || /(?<![\w/])(el|los|las|para|con|una|que|tu|del)(?![\w])/i.test(x)));
    assert.deepEqual(mal, [], f);
    // (los enlaces de la web van a las paginas en ingles)
    assert.deepEqual([...en.matchAll(/href="\/(?!en\/|css\/|js\/|images\/|fonts\/)([^"]*)"/g)].map((m) => m[1]).filter((x) => !/original=1/.test(x)), [], f);
    assert.doesNotMatch(en.replace(/<head>[\s\S]*?<\/head>/, ''), /href="https:\/\/(?:foro|juegos|marketplace)\.circulovicioso\.club\/"/, f + ': y los de los otros sitios, tambien');
  }
});

test('las paginas largas dicen lo mismo en los dos: las mismas partes y los mismos enlaces', o, () => {
  for (const f of fs.readdirSync(path.join(FUENTE, 'paginas', 'en'))) {
    const es = fs.readFileSync(path.join(FUENTE, 'paginas', f), 'utf8'), en = fs.readFileSync(path.join(FUENTE, 'paginas', 'en', f), 'utf8');
    for (const t of ['h1', 'h2', 'h3', 'li', 'p', 'section', 'script']) assert.equal(en.split(new RegExp(`<${t}[\\s>]`)).length, es.split(new RegExp(`<${t}[\\s>]`)).length, `${f}: <${t}>`);
    const de = (t, re) => [...t.matchAll(re)].map((m) => m[1]).sort();
    assert.deepEqual(de(en, /\sid="([^"]+)"/g), de(es, /\sid="([^"]+)"/g), f);
    // (el aviso de que vale la de castellano lleva ademas a esa)
    assert.deepEqual(de(en, /\shref="([^"]+)"/g).filter((x) => !x.includes('original=1')).map((x) => x.replace(/^(https:\/\/[a-z.]+)?\/en\//, '$1/')).sort(), de(es, /\shref="([^"]+)"/g), f);
  }
});

test('a cada persona, la pagina en su idioma (y a los buscadores, la que pidieron)', o, () => {
  const guion = uno(leer('index.html'), /<meta charset="utf-8">\n<script>([\s\S]*?)<\/script>/);
  const entrar = ({ lang = 'es', idioma = 'es-AR', galleta = '', huso = 'America/New_York', agente = 'Mozilla/5.0 Chrome/140', busca = '' }) => {
    let fue = null;
    const h = { lang, getAttribute: () => 'https://x/la-otra' };
    vm.runInNewContext(guion, { document: { documentElement: h, cookie: galleta }, navigator: { languages: [idioma], language: idioma, userAgent: agente }, location: { search: busca, hash: '#a', replace: (u) => { fue = u; } }, Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: huso }) }) } });
    return fue;
  };
  assert.equal(entrar({}), null);
  assert.equal(entrar({ idioma: 'en-US', busca: '?a=1' }), 'https://x/la-otra?a=1#a');
  assert.equal(entrar({ idioma: 'de-DE', huso: 'Europe/Berlin' }), 'https://x/la-otra#a', 'un país donde no se habla castellano');
  assert.equal(entrar({ idioma: 'pt-BR', huso: 'America/Argentina/Buenos_Aires' }), null, 'uno donde sí');
  assert.equal(entrar({ idioma: 'ca-ES', huso: 'Europe/Madrid' }), null);
  assert.equal(entrar({ idioma: 'en-US', galleta: 'a=1; cv_lang=es' }), null, 'lo que eligió manda');
  assert.equal(entrar({ idioma: 'es-AR', galleta: 'cv_lang=en' }), 'https://x/la-otra#a');
  assert.equal(entrar({ lang: 'en', idioma: 'es-AR' }), 'https://x/la-otra#a');
  assert.equal(entrar({ lang: 'en', idioma: 'es-AR', agente: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }), null);
  assert.equal(entrar({ idioma: 'en-US', busca: '?original=1' }), null);
});

test('los buscadores no guardan la cuenta', o, () => {
  assert.match(leer('robots.txt'), /Disallow: \/cuenta\nDisallow: \/en\/cuenta\n/);
});
