// Entrar con Discord desde la pagina de un juego (cs., worms.; 25/12/2026): a que juegos se puede volver, que la vuelta
// lleve un codigo de un solo uso que solo cambia esa pagina, y que recuperar la contraseña tambien vuelva al juego
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const PUENTE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (f) => fs.readFileSync(path.join(PUENTE, f), 'utf8');
const nada = () => {};
const db = baseDePrueba();
db.exec('CREATE TABLE IF NOT EXISTS bans (user_id INTEGER)');
const C = require('../cuenta.js');
const paginas = []; // lo que mando cada pagina armada en el servidor
C.setup({
  db, log: nada, warn: (...a) => { throw new Error(a.join(' ')); }, publicUrl: 'https://chat.ejemplo.club',
  helpers: {
    json: (res, estado, d) => { res.estado = estado; res.d = d; return true; },
    send: (res, estado, tipo, cuerpo, cabeceras) => { res.estado = estado; res.cabeceras = cabeceras || {}; paginas.push(String(cuerpo)); return true; },
    readJson: async (req) => req.cuerpo,
    sessionUser: () => null,
    sessionFor: (id) => ({ token: 'sesion-de-' + id, user: { id } }),
    discord: { on: () => true, info: () => null, start: () => '', unlink: nada },
  },
});
cuenta(db, 1, 'ana'); cuenta(db, 2, 'beto');
async function canjear(codigo, origin) {
  const res = { setHeader: nada };
  await C.handle({ method: 'POST', headers: { origin, 'content-type': 'application/json' }, cuerpo: { codigo } }, res, '/puente/api/cuenta/canje', new URL('https://chat.ejemplo.club/puente/api/cuenta/canje'));
  return res;
}

test('solo se vuelve a la pagina de un juego del club, y a una direccion de esa pagina', () => {
  assert.deepEqual(C.juego('cs16', '/'), { app: 'cs16', volver: '/' });
  assert.deepEqual(C.juego('worms', '/?mesa=abc'), { app: 'worms', volver: '/?mesa=abc' });
  for (const app of [null, '', 'otro', 'constructor', '__proto__', 'toString']) assert.equal(C.juego(app, '/'), null, String(app));
  for (const v of [null, undefined, '', '//malo.com', 'https://malo.com/', '/\\malo.com', '/#cvcodigo=x', 'javascript:alert(1)']) assert.equal(C.juego('cs16', v).volver, '/', String(v));
  assert.equal(C.aJuego(C.juego('cs16', '/'), '#cverror=cancelado'), 'https://cs.ejemplo.club/#cverror=cancelado');
  assert.equal(C.aJuego(C.juego('worms', '//malo.com')), 'https://worms.ejemplo.club/');
});

test('la vuelta lleva un codigo que sirve una sola vez, y solo en la pagina de ese juego', async () => {
  const ir = new URL(C.pase(1, C.juego('worms', '/?mesa=abc')));
  assert.equal(ir.origin + ir.pathname + ir.search, 'https://worms.ejemplo.club/?mesa=abc');
  assert.match(ir.hash, /^#cvcodigo=[A-Za-z0-9_-]{20,100}$/); // (lo que esperan las paginas de los juegos)
  const codigo = ir.hash.slice('#cvcodigo='.length);
  assert.equal((await canjear(codigo, 'https://cs.ejemplo.club')).estado, 403);
  assert.equal((await canjear(codigo, 'https://malo.com')).estado, 403);
  const bien = await canjear(codigo, 'https://worms.ejemplo.club');
  assert.equal(bien.estado, 200);
  assert.equal(bien.d.token, 'sesion-de-1');
  assert.equal((await canjear(codigo, 'https://worms.ejemplo.club')).estado, 404);
});

test('una cuenta suspendida no entra aunque tenga el codigo', async () => {
  const codigo = C.pase(2, C.juego('cs16', '/')).split('#cvcodigo=')[1];
  db.prepare('INSERT INTO bans (user_id) VALUES (2)').run();
  assert.equal((await canjear(codigo, 'https://cs.ejemplo.club')).estado, 404);
});

// La pagina de recuperar la contraseña, sin navegador: que enlaces deja
function olvide(busqueda, guardado = {}) {
  const el = (href, texto) => ({ href, textContent: texto, hidden: false, addEventListener: nada, focus: nada, classList: { toggle: nada }, querySelector: () => ({}) });
  const ir = el('/', 'Iniciar sesión'), otra = el('/', 'Volver a iniciar sesión'), resto = {};
  const guarda = { ...guardado };
  const ctx = {
    document: { readyState: 'complete', documentElement: { lang: 'es' }, addEventListener: nada, getElementById: (id) => (id === 'ir' ? ir : (resto[id] ||= el('', ''))), querySelectorAll: () => [ir, otra] },
    location: { search: busqueda, hostname: 'chat.ejemplo.club', pathname: '/puente/olvide' }, history: { replaceState: nada }, URLSearchParams,
    localStorage: { getItem: (k) => (k in guarda ? guarda[k] : null), setItem: (k, v) => { guarda[k] = String(v); }, removeItem: (k) => { delete guarda[k]; } },
    fetch: () => new Promise(nada), setTimeout: nada, console,
  };
  ctx.window = ctx;
  vm.runInNewContext(leer('web/olvide.js'), ctx);
  return { ir, otra, guarda };
}

test('recuperar la contraseña desde un juego vuelve a ese juego, tambien desde el enlace del mail', () => {
  const a = olvide('?app=cs16');
  assert.equal(a.otra.href, 'https://cs.ejemplo.club/');
  assert.equal(a.otra.textContent, 'Volver a CV Strike');
  const b = olvide('?t=abc', a.guarda); // (el enlace del mail abre la pagina de nuevo, sin decir de donde vino)
  assert.equal(b.ir.href, 'https://cs.ejemplo.club/');
  assert.equal(olvide('?app=worms').otra.href, 'https://worms.ejemplo.club/');
});

test('desde el chat queda como siempre', () => {
  for (const q of ['', '?app=otro', '?app=constructor']) {
    const r = olvide(q);
    assert.equal(r.otra.href, '/', q);
    assert.equal(r.otra.textContent, 'Volver a iniciar sesión', q);
  }
  const viejo = JSON.stringify({ app: 'cs16', t: Date.now() - 3 * 3600e3 });
  assert.equal(olvide('?t=abc', { puente_olvide_juego: viejo }).ir.href, '/'); // (lo de hace horas ya no cuenta)
});

test('las direcciones de esa pagina son las mismas que las de los juegos del servidor', () => {
  const juegos = vm.runInNewContext('(' + /const JUEGOS = (\{.*\});/.exec(leer('web/olvide.js'))[1] + ')');
  for (const [app, [sub]] of Object.entries(juegos)) assert.equal(C.aJuego(C.juego(app, '/')), `https://${sub}.ejemplo.club/`);
});

test('quien viene de un juego y ya tiene cuenta puede volver a ese juego: con su nombre y su direccion', () => {
  assert.deepEqual(C.fichaJuego(C.juego('cs16', '/?de=x8')), { nombre: 'CV Strike', url: 'https://cs.ejemplo.club/?de=x8' });
  assert.equal(new URL(C.fichaJuego(C.juego('worms', '/')).url).origin, 'https://worms.ejemplo.club');
  // (la pagina de crear la cuenta los usa tal cual: el enlace de abajo y el boton de volver)
  const web = leer('web/entrar.js');
  assert.match(web, /\$\('ir'\)\.href = d\.juego\.url/);
  assert.match(leer('vincular.js'), /sg\.juego \? \{ juego: cuenta\.fichaJuego\(sg\.juego\) \}/);
});

test('la pregunta «¿Entrar al juego con tu cuenta?» sale en el idioma de la persona', async () => {
  const cabeceras = {};
  C.open({ headers: {} }, { getHeader: (k) => cabeceras[k], setHeader: (k, v) => { cabeceras[k] = v; } }, 1);
  const sesion = String([].concat(cabeceras['Set-Cookie']).find((c) => c.startsWith('cv_cuenta='))).split(';')[0];
  const pedir = async (extra) => {
    const u = new URL('https://chat.ejemplo.club/puente/cuenta/autorizar?app=cs16&volver=/');
    paginas.length = 0;
    await C.handle({ method: 'GET', headers: { ...extra, cookie: [sesion, extra.cookie].filter(Boolean).join('; ') } }, { setHeader: nada, getHeader: nada }, u.pathname, u);
    return paginas[0];
  };
  const es = await pedir({});
  assert.match(es, /<html lang="es">/); assert.match(es, /Entrar a CV Strike/); assert.match(es, /Sí, entrar/);
  const en = await pedir({ cookie: 'cv_lang=en' });
  assert.match(en, /<html lang="en">/); assert.match(en, /Sign in to CV Strike/); assert.match(en, /Yes, sign in/);
  assert.doesNotMatch(en, /Vas a entrar|Sí, entrar|No, volver/);
  assert.match(await pedir({ 'accept-language': 'en-US,en;q=0.9,es;q=0.8' }), /Sign in to CV Strike/);
  assert.match(await pedir({ 'accept-language': 'es-AR,es;q=0.9,en;q=0.8' }), /Entrar a CV Strike/);
});

test('la pagina de un juego puede guardar el idioma elegido en la cuenta, y nada mas de la cuenta', async () => {
  assert.equal(C.esJuego('https://cs.ejemplo.club'), true);
  assert.equal(C.esJuego('https://worms.ejemplo.club'), true);
  for (const o of ['https://foro.ejemplo.club', 'https://cs.otro.club', 'http://cs.ejemplo.club', 'null', '', undefined]) assert.equal(C.esJuego(o), false, String(o));
  for (const o of ['https://cs.ejemplo.club', 'https://worms.ejemplo.club']) assert.equal(C.allowedOrigin(o), false, 'ni la cuenta, ni las monedas, ni la campana');
  const v = leer('vincular.js');
  assert.equal(v.split('cuenta.esJuego(').length, 2, 'se usa en un solo lugar');
  assert.match(v, /require\('\.\/idioma\.js'\)\.handle\([^\n]*cuenta\.allowedOrigin\(o\) \|\| cuenta\.esJuego\(o\)/);
  const cabeceras = {}, res = { setHeader: (k, x) => { cabeceras[k] = x; }, writeHead: nada, end: nada };
  await require('../idioma.js').handle({ method: 'OPTIONS', headers: { origin: 'https://cs.ejemplo.club' } }, res, '/puente/api/idioma', null, { allowedOrigin: (o) => C.allowedOrigin(o) || C.esJuego(o) });
  assert.equal(cabeceras['Access-Control-Allow-Origin'], 'https://cs.ejemplo.club');
});
