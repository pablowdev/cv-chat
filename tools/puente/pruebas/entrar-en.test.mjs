// El camino para entrar a CV Chat en ingles (entrar-en.js): a quien le toca, las paginas que salen ya traducidas (con el
// formulario igual) y que cada error que se le puede mostrar a la persona tenga el suyo en ingles
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const PUENTE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), PUBLIC = path.join(PUENTE, '..', '..', 'haven', 'public');
const entrarEn = createRequire(import.meta.url)(path.join(PUENTE, 'entrar-en.js'));
const leer = (f) => fs.readFileSync(path.join(PUENTE, f), 'utf8');

// Las etiquetas de una pagina, en orden, sin lo que cambia con el idioma (lang y placeholder)
const etiquetas = (html) => (html.replace(/<!--[\s\S]*?-->/g, '').match(/<[^>]+>/g) || []).map((t) => t.replace(/\splaceholder="[^"]*"/, '').replace(/(<html\b[^>]*\s)lang="\w+"/, '$1'));
// Lo que se lee en la pagina: sin scripts, comentarios ni etiquetas
const seLee = (html) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '').replace(/<head>[\s\S]*?<\/head>/i, (h) => (h.match(/<title\b[^>]*>[^<]*<\/title>/i) || [''])[0]);
const CASTELLANO = /[áéíóúñ¿¡]/i;

test('va en ingles si la persona lo eligio o, sin elegir, si no lee castellano: y la barra de CV sigue a la pagina', (t) => {
  const barra = leer('web/barra.js');
  const regla = barra.slice(barra.indexOf('window.__cvLang = '), barra.indexOf('})();') + 5);
  const enLaBarra = (galleta, idiomas, pagina = 'auth', foro = null, lang = 'es') => {
    const ctx = { document: { documentElement: { lang: foro || lang, hasAttribute: (a) => a === 'data-otro' && !!foro }, cookie: galleta ? 'x=1; cv_lang=' + galleta : 'x=1', body: { getAttribute: (a) => (a === 'data-haven-page' ? pagina : null) } },
      navigator: { languages: idiomas, language: idiomas[0] || '' }, location: { hostname: 'chat.circulovicioso.club' }, decodeURIComponent };
    ctx.window = ctx;
    vm.runInNewContext(regla, ctx);
    return ctx.__cvLang.actual() === 'en';
  };
  const geo = createRequire(import.meta.url)(path.join(PUENTE, 'geo.js')), deVerdad = geo.paisDe; let pais = null; geo.paisDe = () => pais; t.after(() => { geo.paisDe = deVerdad; });
  for (const [galleta, idiomas, ingles, desde] of [
    [null, ['en-US', 'en'], true], [null, ['en-GB', 'es-AR'], true, 'AR'], [null, ['es-AR', 'es', 'en'], false], [null, ['es'], false, 'US'], [null, ['ca'], false], [null, [], false], [null, [], false, 'US'],
    // (con el navegador en otro idioma, segun el pais; sin saberlo, segun si tiene el castellano entre los suyos)
    [null, ['de-DE', 'de', 'en'], true, 'DE'], [null, ['pt-BR', 'en'], true, 'BR'], [null, ['pt-BR', 'en'], false, 'AR'], [null, ['fr-FR'], true], [null, ['fr-FR', 'es'], false],
    ['es', ['en-US'], false], ['es', ['de-DE'], false, 'DE'], ['en', ['es-AR'], true, 'AR'], ['xx', ['en-US'], true],
  ]) {
    const caso = `${galleta} ${idiomas} ${desde}`; pais = desde || null;
    const headers = { ...(galleta ? { cookie: 'x=1; cv_lang=' + galleta } : {}), ...(idiomas.length ? { 'accept-language': idiomas.map((l, i) => l + (i ? `;q=0.${9 - i}` : '')).join(',') } : {}) };
    assert.equal(entrarEn.quiere({ headers, socket: {} }), ingles, 'el servidor: ' + caso);
    assert.equal(enLaBarra(galleta, idiomas, 'auth', null, ingles ? 'en' : 'es'), ingles, 'la barra: ' + caso);
  }
  assert.equal(enLaBarra(null, ['en-US'], 'app'), false, 'adentro del chat, sin elegir, sigue el castellano');
  // El foro esta en los dos idiomas, cada uno en su direccion: marca el de la pagina que se esta viendo
  assert.equal(enLaBarra('es', ['es-AR'], null, 'en'), true, 'el foro en ingles');
  assert.equal(enLaBarra('en', ['en-US'], null, 'es'), false, 'el original, en castellano');
});

test('la pantalla de entrar sale en ingles entera, con el mismo formulario', { skip: fs.existsSync(path.join(PUBLIC, 'index.html')) ? false : 'sin haven/public' }, () => {
  const es = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8'), textos = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'locales/en.json'), 'utf8'));
  const en = entrarEn.pagina(es, textos);
  assert.match(en, /<html lang="en"/);
  assert.deepEqual(etiquetas(en), etiquetas(es), 'las mismas etiquetas, ids y campos, en el mismo orden');
  for (const [clave, texto] of [['tabs.register', textos.auth.tabs.register], ['login.password_label', textos.auth.login.password_label], ['greeting', textos.auth.greeting]]) {
    assert.ok(en.includes(`data-i18n="auth.${clave}">${texto}</`), clave);
  }
  assert.match(en, /id="guest-username"[^>]*placeholder="Your name to play"/);
  assert.deepEqual(seLee(en).split(/<[^>]+>/).map((t) => t.trim()).filter((t) => CASTELLANO.test(t)), ['Español'], 'solo queda en castellano el nombre del idioma');
  assert.equal(entrarEn.pagina(es, {}).replace('lang="en"', 'lang="es"'), es, 'sin un texto en ingles queda el de la pagina');
});

for (const pagina of ['entrar.html', 'olvide.html']) {
  test(`${pagina} sale en ingles entera, con el mismo formulario`, () => {
    const es = leer('web/' + pagina), en = entrarEn.paginaPropia(es);
    assert.match(en, /<html lang="en"/);
    assert.deepEqual(etiquetas(en), etiquetas(es));
    assert.ok((es.match(/\sdata-en="/g) || []).length > 8);
    assert.deepEqual(seLee(en).split(/<[^>]+>/).map((t) => t.trim()).filter((t) => CASTELLANO.test(t)), []);
    // cada texto de la pagina tiene su par (los que no: nada, o el nombre del campo, igual en los dos idiomas)
    const sinPar = [...es.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<([a-z0-9]+)\b([^>]*)>([^<]+)</gi)].filter((m) => /\p{L}{2}/u.test(m[3]) && !/\sdata-en="/.test(m[2])).map((m) => m[3].trim());
    assert.deepEqual(sinPar.filter((t) => t !== 'Email'), []);
  });
}

test('cada error del camino para entrar tiene el suyo en ingles', () => {
  const entre = (t, desde, hasta) => { const i = t.indexOf(desde), j = t.indexOf(hasta, i + 1); assert.ok(i >= 0 && j > i, desde); return t.slice(i, j); };
  const clave = leer('clave.js'), vincular = leer('vincular.js');
  const fuentes = {
    'dospasos.js': leer('dospasos.js'),
    'clave.js': entre(clave, 'async function entrar(', '// ── Sumar la cuenta del foro viejo a la propia ──'),
    'email.js': leer('email.js'),
    'identidad.js': leer('identidad.js').split('\n').filter((l) => /^const MSG/.test(l)).join('\n').replace(/= '/g, "error: '"),
    'vincular.js, las rutas': entre(vincular, '// ── Email de recuperacion (email.js) ──', '// Solo en la copia de prueba (PUENTE_PRUEBA_ENTRAR=1)'),
    'vincular.js, los nombres': entre(vincular, 'function usernameProblem', 'function proposeUsername').replace(/return '/g, "error: '"),
    'vincular.js, crear la cuenta': entre(vincular, 'async function registerThroughHaven', 'function usuarioParaEntrar') + entre(vincular, 'function antesDeRegistrar', 'async function sesionNueva').replace(/return '/g, "error: '"),
  };
  // (sin los que no son una frase para la persona, como 'sin-email' o 'sin sesion': la pagina tiene los suyos)
  const frase = (m) => /\s/.test(m) && m !== 'sin sesion';
  let total = 0;
  for (const [de, t] of Object.entries(fuentes)) {
    const mensajes = [...new Set([...t.matchAll(/error: ('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")/g)].map((m) => m[1].slice(1, -1).replace(/\\(['"])/g, '$1')))].filter(frase);
    assert.ok(mensajes.length, de + ': encontro sus mensajes');
    for (const m of mensajes) {
      total++;
      const en = entrarEn.traducir(m);
      assert.notEqual(en, m, `${de}: falta en ingles (entrar-en.js): ${m}`);
      assert.ok(!CASTELLANO.test(en.replace('Círculo Vicioso', '')), en);
    }
  }
  assert.ok(total > 45, `${total} mensajes`);
  const historial = /const MSG_CON_HISTORIAL = \(\) => `([^`]+)`/.exec(vincular)[1].replace('${appName()}', 'CV Chat');
  assert.match(entrarEn.traducir(historial), /^That Discord's history is already in a CV Chat account\./);
  // Uno que no esta en la tabla queda como vino
  assert.equal(entrarEn.traducir('algo raro'), 'algo raro');
});

test('solo se traduce el error de lo que se contesta, y solo en esas rutas', () => {
  const salio = [];
  const json = entrarEn.conIngles((res, status, obj) => salio.push([status, obj]));
  json(null, 400, { error: 'Ese email no parece válido.', ok: false });
  json(null, 200, { ok: true, usuario: 'ana' });
  assert.deepEqual(salio, [[400, { error: "That email doesn't look valid.", ok: false }], [200, { ok: true, usuario: 'ana' }]]);
  for (const p of ['/puente/api/auth/codigo', '/puente/api/auth/codigo/reenviar', '/puente/api/email/guardar', '/puente/api/entrar/crear', '/puente/api/foro/habilitar']) assert.ok(entrarEn.RUTAS.test(p), p);
  for (const p of ['/puente/api/foro/privados', '/puente/api/cuenta/token', '/puente/api/entrarx', '/api/auth/login']) assert.ok(!entrarEn.RUTAS.test(p), p);
});
