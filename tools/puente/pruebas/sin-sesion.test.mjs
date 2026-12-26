// Quien abre el chat sin la sesion del club: derecho a la pantalla de entrar, sin bajar el chat (sin-sesion.js), y se
// guarda a donde iba para volver con la cuenta (web/afuera.js), con las mismas claves que usa el chat.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const PUENTE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), PUBLIC = path.join(PUENTE, '..', '..', 'haven', 'public');
const sinSesion = createRequire(import.meta.url)(path.join(PUENTE, 'sin-sesion.js'));
const hayChat = { skip: fs.existsSync(path.join(PUBLIC, 'app.html')) ? false : 'sin haven/public' };
const pedido = (url, cookie) => ({ url, headers: cookie ? { cookie } : {} });
const COOKIE = 'cv_origen=x; cv_cuenta=' + 'a'.repeat(43);

test('sin la cookie de la cuenta, los dos scripts van antes que todo lo demas de la pagina del chat', hayChat, () => {
  const html = fs.readFileSync(path.join(PUBLIC, 'app.html'), 'utf8');
  for (const url of ['/app', '/app?channel=c6401620&message=1675327', '/app?app=play&v=1.1.6', '/app?invite=abc']) {
    const p = sinSesion.pagina(pedido(url), html);
    assert.equal(p.replace(sinSesion.SCRIPTS, ''), html, 'lo demas, igual');
    assert.equal(p.slice(0, p.indexOf('src="/puente/origen.js"')).match(/<(script|link|style)\b/g).length, 1, 'nada antes que origen.js');
    assert.match(p, /src="\/puente\/origen\.js"><\/script><script src="\/puente\/afuera\.js"><\/script>/, 'primero se anota de donde llego');
  }
});

test('con la cookie de la cuenta, y en la ventanita de mensajes, la pagina queda igual', () => {
  const html = '<html><head><meta charset="UTF-8"><title>x</title></head></html>';
  assert.equal(sinSesion.pagina(pedido('/app?channel=c6401620', COOKIE), html), html);
  assert.equal(sinSesion.pagina(pedido('/app?ventana=1&tema=oscuro'), html), html);
  assert.notEqual(sinSesion.pagina(pedido('/app?ventana=10'), html), html);
  assert.notEqual(sinSesion.pagina(pedido('/app', 'cv_cuenta='), html), html, 'la cookie vacia (al salir) no cuenta');
  assert.notEqual(sinSesion.pagina(pedido('/app', 'otra_cv_cuenta=' + 'a'.repeat(43)), html), html);
});

// Corre web/afuera.js como si se abriera esa direccion: a donde manda, que guarda y si pregunto por la sesion de la web
function abrir(url, { token, guardado = {}, ref = '', ua = 'Mozilla/5.0 (Linux; Android 14)', nombre = '', marco = false, sinAlmacen = false, mesas = ['truco', 'pool'], web = false } = {}) {
  const u = new URL(url, 'https://chat.ejemplo.club'), local = token ? { haven_token: token } : {}, sesion = { ...guardado }, r = { va: null, pregunto: false };
  const almacen = (o) => ({ getItem: (k) => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, removeItem: (k) => { delete o[k]; } });
  const ctx = {
    location: { href: u.href, search: u.search, origin: u.origin, hostname: u.hostname, replace: (a) => { r.va ??= a; } }, document: { referrer: ref },
    navigator: { userAgent: ua }, name: nombre, sessionStorage: almacen(sesion), URLSearchParams, JSON, encodeURIComponent,
    XMLHttpRequest: class { open() { r.pregunto = true; } send() { this.status = web ? 200 : 401; this.responseText = web ? JSON.stringify({ token: 'nuevo', user: { id: 1 } }) : ''; } },
  };
  Object.defineProperty(ctx, 'localStorage', { get: () => { if (sinAlmacen) throw new Error('bloqueado'); return almacen(local); } });
  ctx.window = ctx; ctx.top = marco ? {} : ctx;
  vm.runInNewContext(fs.readFileSync(path.join(PUENTE, 'web', 'afuera.js'), 'utf8').replace('/*__PUENTE_JUEGOS__*/null', JSON.stringify({ mesas, invitados: {} })), ctx);
  return { ...r, sesion };
}

test('el enlace de un canal o de un mensaje: a entrar, y queda guardado a donde iba', () => {
  assert.deepEqual(abrir('/app?channel=c6401620&message=1675327'), { va: '/', pregunto: false, sesion: { haven_pending_channel: 'c6401620', haven_pending_message: '1675327' } });
  assert.deepEqual(abrir('/app?channel=C6401620', { guardado: { haven_pending_message: '9' } }).sesion, { haven_pending_channel: 'C6401620' }, 'el mensaje de un enlace anterior no queda');
  assert.deepEqual(abrir('/app?channel=../x&message=5').sesion, {}, 'un canal que no es un codigo no se guarda');
  assert.deepEqual(abrir('/app?channel=c6401620&message=5e3').sesion, { haven_pending_channel: 'c6401620' });
});

test('una invitacion, la cuenta del foro viejo y el chat sin nada', () => {
  assert.deepEqual(abrir('/app?invite=AbC-1'), { va: '/', pregunto: false, sesion: { haven_pending_invite: 'AbC-1' } });
  assert.deepEqual(abrir('/app?foro-viejo=1').sesion, { puente_volver: 'https://chat.ejemplo.club/app?foro-viejo=1' });
  assert.deepEqual(abrir('/app'), { va: '/', pregunto: false, sesion: {} });
});

test('de la sala de un juego a saludar o a buscar rivales: entra con la sesion del juego en esa misma carga; sin sesion, a entrar, y el saludo queda guardado', () => {
  for (const url of ['/app?channel=c6401620&saludo=cs16', '/app?channel=c6401620&message=5&rivales=1']) assert.deepEqual(abrir(url, { web: true }), { va: null, pregunto: true, sesion: {} }, url);
  assert.deepEqual(abrir('/app?channel=c6401620&saludo=cs16'), { va: '/', pregunto: true, sesion: { haven_pending_channel: 'c6401620', puente_saludo: 'cs16' } });
  assert.deepEqual(abrir('/app?channel=c6401620&saludo=<b>').sesion, { haven_pending_channel: 'c6401620', puente_saludo: 'cv' });
  assert.deepEqual(abrir('/app?channel=c6401620&message=5&rivales=1'), { va: '/', pregunto: true, sesion: { haven_pending_channel: 'c6401620', haven_pending_message: '5' } });
  assert.deepEqual(abrir('/app?channel=c6401620&saludo=cs16', { token: 'a.b.c' }), { va: null, pregunto: false, sesion: {} });
});

test('la app de Android queda anotada (sin la direccion con app=play, al volver no se sabria); la de Windows se ve en el navegador', () => {
  assert.deepEqual(abrir('/app?app=play&v=1.1.6'), { va: '/', pregunto: false, sesion: { puente_app_play: '1' } });
  assert.deepEqual(abrir('/app?app=android&v=1.0.3').sesion, { puente_app_android: '1.0.3' });
  assert.deepEqual(abrir('/app?app=android').sesion, { puente_app_android: '1.0.0' });
  assert.deepEqual(abrir('/app', { ref: 'android-app://club.circulovicioso.chat/' }).sesion, { puente_app_android: '1.0.0' });
  assert.deepEqual(abrir('/app', { ref: 'android-app://club.circulovicioso.chat/', guardado: { puente_app_android: '1.0.4' } }).sesion, { puente_app_android: '1.0.4' });
  assert.deepEqual(abrir('/app', { ref: 'android-app://club.circulovicioso.chat/', guardado: { puente_app_play: '1' } }).sesion, { puente_app_play: '1' });
  assert.deepEqual(abrir('/app?app=play', { ua: 'Mozilla/5.0 CVChat/1.0.7' }), { va: '/', pregunto: false, sesion: {} });
});

test('con la sesion del chat, adentro de otra pagina, en la ventanita o sin almacenamiento: sigue el chat, como siempre', () => {
  const igual = { va: null, pregunto: false, sesion: {} };
  assert.deepEqual(abrir('/app?channel=c6401620&message=5', { token: 'a.b.c' }), igual);
  assert.deepEqual(abrir('/app?channel=c6401620', { marco: true }), igual);
  assert.deepEqual(abrir('/app?channel=c6401620', { nombre: 'cv-ventana' }), igual);
  assert.deepEqual(abrir('/app?channel=c6401620', { sinAlmacen: true }), igual);
});

test('el Marketplace, los juegos, las mesas y la invitacion de X van a donde iban, y entran con la sesion de la web si hay', () => {
  for (const [url, va] of [['/app?mercado', 'https://marketplace.ejemplo.club/'], ['/app?mercado=12', 'https://marketplace.ejemplo.club/?id=12'], ['/app?juegos', 'https://juegos.ejemplo.club/'],
    ['/app?hola=ana&invita=beto', '/?invita=beto'], ['/app?hola=ana', '/'], ['/app?truco=m1', '/?jugar=truco&volver=' + encodeURIComponent('https://chat.ejemplo.club/app?truco=m1')],
    ['/app?juegos=worgs', '/?jugar=juegos&volver=' + encodeURIComponent('https://chat.ejemplo.club/app?juegos=worgs')]]) {
    assert.deepEqual(abrir(url), { va, pregunto: true, sesion: {} }, url);
  }
});

test('las claves son las mismas que guarda y lee el chat', hayChat, () => {
  const leer = (f) => fs.readFileSync(path.join(PUBLIC, 'js', f), 'utf8');
  const guarda = leer('modules/cv-inicio.js') + leer('modules/cv-app.js') + leer('app.js'), afuera = fs.readFileSync(path.join(PUENTE, 'web', 'afuera.js'), 'utf8');
  for (const k of ['haven_pending_channel', 'haven_pending_message', 'haven_pending_invite', 'puente_volver', 'puente_app_play', 'puente_app_android']) {
    assert.ok(guarda.includes(`'${k}'`), 'el chat: ' + k);
    assert.ok(afuera.includes(`'${k}'`), 'afuera.js: ' + k);
  }
  for (const k of ['haven_pending_channel', 'haven_pending_message', 'haven_pending_invite']) assert.ok(leer('auth.js').includes(`'${k}'`), 'la pantalla de entrar: ' + k);
});

// El principio de web/instalar.js: a donde iba (un juego, una mesa, el Marketplace) mientras inicia sesion
function volver(url, { token, guardado = {} } = {}) {
  const u = new URL(url, 'https://chat.ejemplo.club'), local = token ? { haven_token: token } : {}, sesion = { ...guardado }; let direccion = null;
  const almacen = (o) => ({ getItem: (k) => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, removeItem: (k) => { delete o[k]; } });
  const fuente = fs.readFileSync(path.join(PUENTE, 'web', 'instalar.js'), 'utf8').replace(/\r\n/g, '\n');
  vm.runInNewContext(fuente.slice(0, fuente.indexOf('\n})();') + 6), { location: { pathname: u.pathname, search: u.search, hash: '' }, history: { state: null, replaceState: (s, x, d) => { direccion = d; } },
    localStorage: almacen(local), sessionStorage: almacen(sesion), URLSearchParams });
  return { direccion, sesion };
}

test('el juego al que iba vuelve despues de iniciar sesion, una sola vez', () => {
  const { sesion } = volver('/app?juegos=cs16');
  assert.deepEqual(sesion, { puente_ir: 'juegos=cs16' });
  assert.deepEqual(volver('/app', { guardado: sesion }), { direccion: null, sesion }, 'todavia sin sesion: se guarda');
  assert.deepEqual(volver('/app', { token: 't', guardado: sesion }), { direccion: '/app?juegos=cs16', sesion: {} });
});

test('si despues abre el enlace de un canal o de un mensaje, vale ese y no el juego de antes', () => {
  const guardado = { puente_ir: 'juegos=cs16' };
  for (const url of ['/app?channel=c6401620&message=5&rivales=1', '/app?channel=c6401620', '/app?invite=abc']) for (const token of ['t', undefined]) assert.deepEqual(volver(url, { token, guardado }), { direccion: null, sesion: {} }, url);
});

test('con la sesion de la web el juego se abre en esa misma carga: no queda guardado para la proxima', () => {
  const r = abrir('/app?juegos=cs16', { web: true, guardado: volver('/app?juegos=cs16').sesion });
  assert.deepEqual([r.va, r.pregunto, r.sesion], [null, true, {}]);
});
