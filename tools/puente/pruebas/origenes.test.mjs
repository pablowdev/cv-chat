// Por donde llego cada cuenta nueva (origenes.js y web/origen.js): que no se pierda por ningun camino de registro
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const AQUI = path.dirname(fileURLToPath(import.meta.url));
process.env.PUBLIC_URL = 'https://chat.ejemplo.club';
const nada = () => {};
const db = baseDePrueba();
const cuentaUnica = require('../cuenta.js');
cuentaUnica.setup({ db, log: nada, warn: nada, publicUrl: 'https://chat.ejemplo.club' });
const O = require('../origenes.js');
O.setup({ db, log: nada, warn: (...a) => { throw new Error(a.join(' ')); } });

const NAVEGADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const galleta = (t) => 'otra=1; cv_origen=' + encodeURIComponent(JSON.stringify(t));
const de = (id) => db.prepare('SELECT * FROM puente_origenes WHERE user_id = ?').get(id);
const respuesta = () => { const h = {}; return { h, getHeader: (k) => h[k], setHeader: (k, v) => { h[k] = v; } }; };
const pagina = (host, o = {}) => {
  const res = respuesta(), u = new URL(o.url || '/puente/worms/index.html', 'http://x');
  O.alServirPagina({ method: 'GET', socket: { remoteAddress: o.ip || '9.9.9.9' }, headers: { host, accept: 'text/html,*/*', 'user-agent': o.ua || NAVEGADOR, 'sec-fetch-dest': o.dest || 'document', referer: o.ref, cookie: o.cookie } }, res, u.pathname, u);
  return [].concat(res.h['Set-Cookie'] || []);
};
const visitas = (f) => (db.prepare('SELECT SUM(n) n FROM puente_origen_visitas WHERE fuente = ?').get(f) || {}).n || 0;

test('la cuenta nueva guarda su origen al crearse, con la cookie del pedido', () => {
  cuenta(db, 1, 'ana');
  O.alCrear(1, { headers: { host: 'chat.ejemplo.club', 'user-agent': NAVEGADOR, cookie: galleta({ r: 'https://t.co/abc', l: 'ejemplo.club/', d: 'x3', t: Date.now() }) } });
  assert.equal(de(1).fuente, 'X');
  assert.equal(de(1).detalle, 'enlace "x3"');
  assert.equal(de(1).campania, 'x3');
  // una sola vez: lo que venga despues no lo cambia
  O.alCrear(1, { headers: { host: 'chat.ejemplo.club', 'user-agent': NAVEGADOR, cookie: galleta({ r: 'https://www.google.com/', l: 'x', t: Date.now() }) } });
  assert.equal(de(1).fuente, 'X');
});

test('registrarse en la pagina propia de un juego, sin cookie: queda por cual entro; en el chat, lo dice el navegador', () => {
  cuenta(db, 2, 'beto'); cuenta(db, 3, 'carla');
  O.alCrear(2, { headers: { host: 'worms.ejemplo.club', 'user-agent': NAVEGADOR } });
  assert.equal(de(2).fuente, 'Directo');
  assert.equal(de(2).aterrizaje, 'worms.ejemplo.club/');
  O.alCrear(3, { headers: { host: 'chat.ejemplo.club', 'user-agent': NAVEGADOR } });
  assert.equal(de(3), undefined);
  O.alCrear(3, { headers: { host: '127.0.0.1:3000' } });
  assert.equal(de(3), undefined);
});

test('la pagina propia de un juego anota por donde se llego, para todo el dominio', () => {
  const antes = visitas('X');
  const [c] = pagina('worms.ejemplo.club', { ref: 'https://t.co/xyz', url: '/puente/worms/index.html?de=x9' });
  assert.match(c, /^cv_origen=/);
  assert.match(c, /Domain=\.ejemplo\.club/);
  assert.equal(visitas('X'), antes + 1);
  assert.equal(db.prepare("SELECT n FROM puente_origen_enlaces WHERE enlace = 'x9'").get().n, 1);
  // la misma persona, despues, en otra pagina del club: no cuenta de nuevo ni cambia lo anotado
  const cookie = c.split(';')[0];
  assert.deepEqual(pagina('hotel.ejemplo.club', { cookie, url: '/puente/hotel/', ref: 'https://worms.ejemplo.club/' }), []);
  assert.equal(visitas('X'), antes + 1);
  // y la cuenta que se crea ahi queda con el origen verdadero
  cuenta(db, 4, 'dani');
  O.alCrear(4, { headers: { host: 'hotel.ejemplo.club', 'user-agent': NAVEGADOR, cookie } });
  assert.equal(de(4).fuente, 'X');
  assert.equal(de(4).aterrizaje, 'worms.ejemplo.club/');
});

test('ni los marcos, ni los robots, ni el chat, ni otros archivos anotan nada', () => {
  assert.deepEqual(pagina('worms.ejemplo.club', { dest: 'iframe' }), []);
  assert.deepEqual(pagina('worms.ejemplo.club', { ua: 'Mozilla/5.0 (compatible; Twitterbot/1.0)' }), []);
  assert.deepEqual(pagina('chat.ejemplo.club', {}), []);
  assert.deepEqual(pagina('worms.otrositio.com', {}), []);
  assert.deepEqual(pagina('worms.ejemplo.club', { url: '/puente/worms/worms.js' }), []);
});

test('la pagina de un juego con servidor propio (el Cstrike) cuenta su visita al preguntar quien es', () => {
  const pedido = (host, o = {}) => ({ headers: { host, 'user-agent': o.ua || NAVEGADOR, 'x-forwarded-for': o.ip || '8.8.8.8' }, socket: { remoteAddress: '1.1.1.1' } });
  const pregunta = (host, t, miembro, o) => O.alPreguntar(pedido(host, o), typeof t === 'string' ? t : JSON.stringify(t), !!miembro);
  const enlace = (e) => (db.prepare('SELECT n FROM puente_origen_enlaces WHERE enlace = ?').get(e) || {}).n || 0;
  const antes = visitas('X');
  assert.equal(pregunta('cs.ejemplo.club', { r: 'https://t.co/abc', l: 'cualquiera.com/', d: 'x8', t: Date.now() }), true);
  assert.equal(visitas('X'), antes + 1);
  assert.equal(enlace('x8'), 1);
  // quien ya tiene su cuenta: cuenta si llego por un enlace, no si entro derecho
  assert.equal(pregunta('cs.ejemplo.club', { r: 'https://t.co/abc', d: 'x8' }, true), true);
  assert.equal(enlace('x8'), 2);
  assert.equal(pregunta('cs.ejemplo.club', { r: '', d: '' }, true), false);
  assert.equal(pregunta('cs.ejemplo.club', { r: 'https://worms.ejemplo.club/', d: '' }, true), false);
  // ni desde el chat o desde afuera del club, ni robots, ni cualquier texto
  assert.equal(pregunta('chat.ejemplo.club', { d: 'x8' }), false);
  assert.equal(pregunta('cs.otrositio.com', { d: 'x8' }), false);
  assert.equal(pregunta('cs.ejemplo.club', { d: 'x8' }, false, { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }), false);
  for (const malo of ['', 'hola', '{', 'null', '[]'.repeat(2000)]) assert.equal(pregunta('cs.ejemplo.club', malo), false, malo.slice(0, 9));
  assert.equal(enlace('x8'), 2);
  // y una misma conexion no puede inflar el numero
  let n = 0; for (let i = 0; i < 400; i++) if (pregunta('cs.ejemplo.club', { d: 'x7' }, false, { ip: '7.7.7.7' })) n++;
  assert.ok(n > 0 && n < 400, 'conto ' + n);
});

test('el informe junta las visitas y las cuentas de cada enlace con etiqueta', () => {
  db.exec("CREATE TABLE IF NOT EXISTS channels (id INTEGER, code TEXT, name TEXT, is_dm INTEGER)");
  try { db.exec("ALTER TABLE users ADD COLUMN created_at TEXT"); } catch { /* ya esta */ }
  db.exec("UPDATE users SET created_at = datetime('now')");
  const r = O.resumen('30d');
  assert.deepEqual(r.enlaces.find((x) => x.enlace === 'x3'), { enlace: 'x3', visitas: 0, cuentas: 1 });
  assert.equal(r.enlaces.find((x) => x.enlace === 'x9').visitas, 1);
});

// ── El navegador (web/origen.js), en paginas de mentira ──
function navegar(url, { ref = '', cookies = {}, ls = {} } = {}) {
  const u = new URL(url), pedidos = [], tareas = [], oyentes = {};
  const doc = {
    currentScript: { src: 'https://chat.ejemplo.club/puente/origen.js?v=1' }, referrer: ref, visibilityState: 'visible',
    documentElement: { scrollHeight: 2000 }, body: { scrollHeight: 2000 }, addEventListener: nada,
    get cookie() { return Object.entries(cookies).map(([k, v]) => 'cv_origen=' + v.valor).join('; '); },
    set cookie(s) {
      const valor = /^cv_origen=([^;]*)/.exec(s)[1], dom = (/domain=([^;]*)/.exec(s) || [])[1] || u.hostname;
      if (/max-age=0/.test(s)) delete cookies[dom]; else cookies[dom] = { valor };
    },
  };
  const ctx = {
    location: u, document: doc, navigator: { userAgent: NAVEGADOR, sendBeacon: (a, b) => { pedidos.push([a, JSON.parse(b)]); return true; } },
    localStorage: { getItem: (k) => ls[k] || null, setItem: (k, v) => { ls[k] = String(v); } }, name: '', innerHeight: 800, scrollY: 0,
    addEventListener: (k, f) => { oyentes[k] = f; }, setTimeout: (f, ms) => { tareas.push([ms, f]); }, URL, URLSearchParams, Date, Math, JSON, String, Number, decodeURIComponent, encodeURIComponent,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    fetch: (a, o) => { pedidos.push([a, JSON.parse(o.body)]); return Promise.resolve({ ok: true }); },
  };
  ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(AQUI, '..', 'web', 'origen.js'), 'utf8'), ctx);
  return { cookies, pedidos, correr: (ms) => { for (const [m, f] of tareas.splice(0)) if (m <= ms) f(); }, ls };
}
const TOKEN = 'a.' + Buffer.from(JSON.stringify({ id: 77 })).toString('base64') + '.c';

test('en la pantalla de entrar, la cuenta nueva reclama con lo anotado (no vacio)', () => {
  const ls = {};
  const n = navegar('https://chat.ejemplo.club/?de=x3', { ref: 'https://t.co/a', ls });
  n.correr(1500); // (mide cuanto se leyo: antes pisaba la funcion que lee la cookie)
  ls.haven_token = TOKEN;
  const m = navegar('https://chat.ejemplo.club/', { cookies: n.cookies, ls });
  const r = m.pedidos.find(([a]) => /reclamar/.test(a));
  assert.equal(r[1].d, 'x3');
  assert.equal(r[1].r, 'https://t.co/a');
});

test('entrar por juegos. o marketplace. deja la cookie en todo el dominio; la vieja, que quedaba ahi, se pasa', () => {
  const n = navegar('https://juegos.ejemplo.club/', { ref: 'https://t.co/a' });
  assert.deepEqual(Object.keys(n.cookies), ['.ejemplo.club']);
  const vieja = { valor: encodeURIComponent(JSON.stringify({ r: 'https://www.google.com/', l: 'juegos.ejemplo.club/', d: '', t: 5 })) };
  const o = navegar('https://juegos.ejemplo.club/', { cookies: { '.juegos.ejemplo.club': vieja } });
  assert.deepEqual(Object.keys(o.cookies), ['.ejemplo.club']);
  assert.equal(JSON.parse(decodeURIComponent(o.cookies['.ejemplo.club'].valor)).r, 'https://www.google.com/');
});

test('ninguna pagina busca un archivo del puente por su direccion exacta (llevan ?v= desde el 19/12/2026)', () => {
  const RAIZ = path.join(AQUI, '..', '..', '..');
  const lista = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? lista(path.join(d, x.name)) : /\.js$/.test(x.name) ? [path.join(d, x.name)] : []));
  const malos = [path.join(RAIZ, 'tools/puente/web'), path.join(RAIZ, 'haven/public/js')].flatMap(lista)
    .filter((f) => /\[(?:href|src)=\\?["']\/(?:puente|js|css)\//.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(RAIZ, f));
  assert.deepEqual(malos, []);
});
