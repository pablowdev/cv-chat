// Sin el email confirmado, una cuenta puede lo mismo que un invitado (confirmados.js): a quien se le pide, que se frena por
// la conexion del chat y por la web, que sigue libre y que se le dice. Con las fichas de los juegos de mentira (cada juego
// trae la suya) y sin mandar mails.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

process.env.PUENTE_RESEND_KEY = 're_prueba';
process.env.PUENTE_EMAIL_DE = 'CV Chat <no-responder@ejemplo.com>';
process.env.PUENTE_EMAIL_OBLIGATORIO = '1';
delete process.env.PUENTE_EMAIL_CONFIRMAR;
const archivo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'confirmados-')), 'revisores.txt');
fs.writeFileSync(archivo, 'revisor\n');
process.env.PUENTE_REVISORES_ARCHIVO = archivo;

const require = createRequire(import.meta.url);
const email = require('../email.js');
const sockets = require('../sockets.js');
const registro = require('../juegos-registro.js');
const errores = require('../errores-en.js');
const confirmados = require('../confirmados.js');
const { TEXTOS, LIBRES, FRENADOS, deSocket, deWeb } = confirmados._test;

registro.lista = () => FICHAS;
const FICHAS = [
  { id: 'truco', invitados: true, eventos: { inicio: 'truco:inicio' } },
  { id: 'globalsiege', invitados: true, eventos: { inicio: 'mr:inicio' } },
  { id: 'elasto', invitados: true, eventos: { inicio: 'elasto:inicio' } },
  { id: 'worms', invitados: false, eventos: { inicio: 'worms:inicio' } },
  { id: 'hotel', invitados: false, eventos: { inicio: 'hotel:inicio' } },
  { id: 'hanzi', invitados: false, eventos: { inicio: 'hanzi:inicio' } },
  { id: 'cs16', invitados: false, eventos: { inicio: 'cs16:inicio' } },
  { id: 'bacity', invitados: false, eventos: { inicio: 'bacity:inicio' } },
];

const db = baseDePrueba();
db.exec('ALTER TABLE users ADD COLUMN is_bot INTEGER DEFAULT 0');
const CON = 1, SIN = 2, NADA = 3, INVITADO = 4, JEFE = 5, REVISOR = 6, BOT = 7;
cuenta(db, CON, 'confirmada'); cuenta(db, SIN, 'sinconfirmar'); cuenta(db, NADA, 'sinemail'); cuenta(db, INVITADO, 'invitado', { invitado: true });
cuenta(db, JEFE, 'jefe', { admin: true }); cuenta(db, REVISOR, 'Revisor'); cuenta(db, BOT, 'robot');
db.prepare('UPDATE users SET is_bot = 1 WHERE id = ?').run(BOT);
email.setup({ db, log() {}, warn() {}, publicUrl: 'https://chat.ejemplo.com', appName: () => 'CV Chat', setPassword() {} });
db.prepare('INSERT INTO puente_emails (haven_user_id, email, confirmado, origen) VALUES (?, ?, 1, ?)').run(CON, 'a@ejemplo.com', 'manual');
db.prepare('INSERT INTO puente_emails (haven_user_id, email, confirmado, origen) VALUES (?, ?, 0, ?)').run(SIN, 'b@ejemplo.com', 'manual');
const registrado = [];
confirmados.setup({ db, log: (m) => registrado.push(m), warn: (...a) => { throw new Error(a.join(' ')); } });

test('a quien le falta: una cuenta comun sin confirmar o sin email; nunca un administrador, un revisor, un bot ni un invitado', () => {
  assert.equal(confirmados.falta(SIN), true);
  assert.equal(confirmados.falta(NADA), true);
  for (const x of [CON, INVITADO, JEFE, REVISOR, BOT, 999, 0, null, undefined]) assert.equal(confirmados.falta(x), false, 'cuenta ' + x);
  assert.equal(email.emailConfirmadoParaJugar(CON), true);
  assert.equal(email.emailConfirmadoParaJugar(SIN), false, 'Elastomania lo pregunta al guardar un tiempo');
});

test('se apaga con lo mismo que el cartel del chat', () => {
  process.env.PUENTE_EMAIL_CONFIRMAR = '0';
  assert.equal(confirmados.falta(SIN), false);
  delete process.env.PUENTE_EMAIL_CONFIRMAR;
  process.env.PUENTE_EMAIL_OBLIGATORIO = '0';
  assert.equal(confirmados.falta(SIN), false);
  process.env.PUENTE_EMAIL_OBLIGATORIO = '1';
  assert.equal(confirmados.falta(SIN), true);
});

test('cada pedido que atiende el chat esta anotado: libre o frenado (uno nuevo hay que pensarlo)', () => {
  const dir = fileURLToPath(new URL('../../../haven/src/socketHandlers/', import.meta.url));
  const todos = new Set();
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/\b(?:socket|s)\.on\(\s*(['"`])([^'"`]+)\1/g)) todos.add(m[2]);
  }
  assert.ok(todos.size > 200, 'encuentra los pedidos del chat: ' + todos.size);
  assert.deepEqual([...todos].filter((e) => !LIBRES.has(e) && !FRENADOS.has(e)), [], 'sin anotar en confirmados.js (LIBRES o FRENADOS)');
  assert.deepEqual([...LIBRES].filter((e) => FRENADOS.has(e)), [], 'en las dos listas');
  assert.deepEqual([...LIBRES, ...FRENADOS].filter((e) => !todos.has(e)), [], 'anotados que el chat ya no atiende');
});

test('por la conexion: escribir, votar, reaccionar, los mensajes directos y la voz no; leer y lo propio si', () => {
  for (const e of ['send-message', 'send-thread-message', 'create-poll', 'vote-poll', 'vote-topic', 'add-reaction', 'schedule-message', 'start-dm', 'start-group-dm', 'voice-join', 'busco:poner', 'algo-nuevo']) assert.equal(deSocket(e), 'usar', e);
  for (const e of ['get-messages', 'join-channel', 'mark-read', 'typing', 'delete-message', 'self-delete-account', 'set-bio', 'busco:leer', 'puente-llave-pedir', 'puente-no-leidos']) assert.equal(deSocket(e), null, e);
});

test('por la conexion: los juegos abiertos como un invitado; de los que son solo para usuarios, mirar la sala e irse', () => {
  for (const e of ['truco:crear', 'truco:accion', 'mr:unirse', 'elasto:inicio', 'worms:inicio', 'worms:salir', 'hotel:inicio', 'cs16:inicio', 'hanzi:inicio']) assert.equal(deSocket(e), null, e);
  for (const e of ['worms:crear', 'worms:rapida', 'worms:unirse', 'worms:chat', 'worms:invitar_chat', 'hotel:hola', 'hotel:entrar']) assert.equal(deSocket(e), 'jugar', e);
});

// un pedido por la conexion, por el camino de verdad (sockets.js): si sigue, y lo que se le contesta
function pedir(uid, evento, datos = {}, { ack = true, cookie = '' } = {}) {
  const salio = []; let respuesta, siguio = false;
  const socket = { user: uid ? { id: uid } : null, handshake: { headers: { cookie } }, emit: (e, d) => salio.push([e, d]) };
  sockets.paquete(socket, ack ? [evento, datos, (r) => { respuesta = r; }] : [evento, datos], () => { siguio = true; });
  return { siguio, respuesta, salio };
}

test('lo frenado no llega al chat y se contesta por que; lo demas sigue', () => {
  const r = pedir(SIN, 'send-message', { code: 'x', content: 'hola' });
  assert.equal(r.siguio, false);
  assert.deepEqual(r.respuesta, { error: TEXTOS.usar, requiereEmail: true });
  assert.deepEqual(r.salio, [['error-msg', TEXTOS.usar]]);
  assert.equal(pedir(NADA, 'start-dm').respuesta.error, TEXTOS.usarSin, 'quien no puso un email');
  for (const uid of [CON, INVITADO, JEFE, REVISOR, BOT, null]) assert.equal(pedir(uid, 'send-message').siguio, true, 'cuenta ' + uid);
  for (const e of ['get-messages', 'truco:crear', 'worms:inicio']) assert.equal(pedir(SIN, e).siguio, true, e);
});

test('Worms lo muestra con su propio aviso, una sola vez; el hotel, con la respuesta', () => {
  assert.deepEqual(pedir(SIN, 'worms:crear', {}, { ack: false }).salio, [['worms:aviso', { texto: TEXTOS.worms }]]);
  const r = pedir(SIN, 'worms:invitar_chat');
  assert.equal(r.respuesta.error, TEXTOS.worms); assert.deepEqual(r.salio, []);
  const h = pedir(SIN, 'hotel:hola');
  assert.equal(h.siguio, false); assert.equal(h.respuesta.error, TEXTOS.jugar); assert.deepEqual(h.salio, []);
});

test('queda en el registro del servidor una vez por hora cada cosa, sin el nombre ni el email', () => {
  registrado.length = 0; confirmados._test.anotados.clear();
  pedir(SIN, 'worms:rapida'); pedir(SIN, 'worms:rapida'); pedir(SIN, 'worms:unirse');
  assert.equal(registrado.length, 2);
  assert.ok(registrado.every((m) => m.includes('#' + SIN) && !m.includes('ejemplo.com') && !m.includes('sinconfirmar')));
});

test('por la web: que se frena y que no', () => {
  const A = '/puente/api/';
  const frenados = [
    ['POST', 'cs16/entrada', 'jugar'], ['POST', 'bacity/entrada', 'jugar'], ['POST', 'hanzi/entrada', 'jugar'], ['GET', 'hanzi/perfil', 'jugar'], ['POST', 'hanzi/eventos', 'jugar'],
    ['GET', 'worms/preview', 'jugar'], ['GET', 'worms/estado', 'jugar'], ['POST', 'hotel/propuestas', 'jugar'],
    ['POST', 'agregar', 'usar'], ['POST', 'cvclub/regalar', 'usar'], ['POST', 'cvclub/pagar', 'usar'], ['POST', 'metas/aportar', 'usar'], ['POST', 'torneo/anotarme', 'usar'],
    ['POST', 'mercado/publicar', 'usar'], ['POST', 'mercado/foto', 'usar'], ['POST', 'wiki/proponer', 'usar'], ['POST', 'wiki/imagen', 'usar'], ['POST', 'seguir', 'usar'], ['POST', 'opinion', 'usar'],
    ['POST', 'logros/compartir', 'usar'], ['POST', 'dm/solicitudes/responder', 'usar'], ['POST', 'dm/solicitudes/mercado', 'usar'], ['POST', 'guardados', 'usar'], ['POST', 'perfil/banner', 'usar'],
    ['GET', 'actividad/miembros', 'usar'], ['POST', 'algo-nuevo', 'usar'], ['DELETE', 'algo-nuevo', 'usar'],
  ];
  for (const [m, r, que] of frenados) assert.equal(deWeb(m, A + r), que, `${m} ${r}`);
  const libres = [
    ['POST', 'email/codigo'], ['POST', 'email/guardar'], ['POST', 'email/reenviar'], ['POST', 'auth/codigo'], ['POST', 'auth/codigo/pedir'], ['POST', 'clave/poner'], ['POST', 'entrar/crear'], ['POST', 'recuperar/iniciar'],
    ['POST', 'cuenta/sesion'], ['POST', 'cuenta/token'], ['POST', 'cuenta/salir'], ['POST', 'cuenta/canje'], ['POST', 'cuenta/conectar'], ['GET', 'cuenta/yo'], ['POST', 'iniciar'], ['POST', 'desvincular'],
    ['POST', 'idioma'], ['POST', 'uso'], ['POST', 'medir'], ['POST', 'presencia'], ['POST', 'origen/reclamar'], ['POST', 'invitacion/reclamar'], ['POST', 'invitado/cuenta'], ['POST', 'primer-dia/visto'],
    ['POST', 'campana/leer'], ['POST', 'denunciar'], ['POST', 'mercado/denunciar'], ['POST', 'dm/bloquear'], ['POST', 'dm/huerfanos/ocultar'], ['POST', 'torneo/borrarme'],
    ['POST', 'hotel/mail'], ['GET', 'hotel/catalogo'], ['GET', 'hanzi/audio/x.mp3'], ['GET', 'hanzi/ranking'], ['POST', 'elasto/tiempo'], ['GET', 'elasto/ranking'], ['POST', 'truco/algo'],
    ['GET', 'mercado/lista'], ['GET', 'wiki/entrada'], ['GET', 'torneo'], ['GET', 'permisos'], ['OPTIONS', 'agregar'], ['OPTIONS', 'cs16/entrada'],
  ];
  for (const [m, r] of libres) assert.equal(deWeb(m, A + r), null, `${m} ${r}`);
  // (una parecida a una libre no pasa por libre)
  for (const r of ['emailx', 'cuentas', 'mercado/denunciarx', 'autenticar']) assert.equal(deWeb('POST', A + r), 'usar', r);
});

test('por la web: subir archivos no (escrito como sea); las paginas y lo demas del chat si', () => {
  for (const r of ['/api/upload', '/api/upload-file', '/API/Upload', '/api/upload-avatar', '/api/upload/']) assert.equal(deWeb('POST', r), 'usar', r);
  for (const [m, r] of [['GET', '/api/uploads-x'], ['POST', '/api/auth/login'], ['POST', '/api/push/subscribe'], ['POST', '/api/remove-avatar'], ['GET', '/app'], ['GET', '/puente/worms/index.html'], ['POST', '/puente/cuenta/autorizar']]) assert.equal(deWeb(m, r), null, `${m} ${r}`);
});

test('la respuesta de la web: solo a quien le falta, y sin preguntar quien es si no hace falta', () => {
  const req = (method) => ({ method, headers: {} });
  assert.deepEqual(confirmados.frenoWeb(req('POST'), '/puente/api/cs16/entrada', () => ({ id: SIN })), { error: TEXTOS.jugar, requiereEmail: true });
  assert.deepEqual(confirmados.frenoWeb(req('POST'), '/puente/api/agregar', () => ({ id: NADA })), { error: TEXTOS.usarSin, requiereEmail: true });
  for (const id of [CON, INVITADO, JEFE, REVISOR]) assert.equal(confirmados.frenoWeb(req('POST'), '/puente/api/cs16/entrada', () => ({ id })), null);
  assert.equal(confirmados.frenoWeb(req('POST'), '/puente/api/cs16/entrada', () => null), null, 'sin sesion: lo contesta cada uno');
  assert.equal(confirmados.frenoWeb(req('GET'), '/puente/api/mercado/lista', () => { throw new Error('no hacia falta'); }), null);
});

test('los textos: en ingles tambien, y sin las palabras con las que la pagina de Cstrike cierra la sesion', () => {
  for (const [k, t] of Object.entries(TEXTOS)) {
    assert.ok(!/sesi|cuenta|Abrí el juego/i.test(t), `${k}: Cstrike cerraria la sesion`);
    const en = errores.traducir(t);
    assert.notEqual(en, t, k + ' sin ingles');
    assert.ok(!/sesi|cuenta|Abrí el juego/i.test(en), `${k} en ingles`);
  }
  assert.equal(pedir(SIN, 'send-message', {}, { cookie: 'cv_lang=en' }).respuesta.error, errores.traducir(TEXTOS.usar));
});

test('las paginas de los juegos lo reciben: CORS y el directo de Worms', () => {
  const lee = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  assert.ok(lee('vincular.js').includes('if (freno) { cuenta.cors(req, res); json(res, 403, freno);'), 'con CORS para los subdominios del club');
  assert.ok(/permiso-stream[\s\S]{0,700}confirmados\.js'\)\.falta\(user\.id\)/.test(lee('cuenta.js')), 'el directo de Worms');
  assert.equal(typeof require('../cuenta.js').cors, 'function');
  // va antes que las demas revisiones de lo que llega
  const p = lee('puente.js');
  assert.ok(p.indexOf("require('./confirmados.js').setup(") > 0 && p.indexOf("require('./confirmados.js').setup(") < p.indexOf('accesos.setup('));
});
