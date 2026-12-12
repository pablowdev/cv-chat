// Las monedas del foro nuevo (monedas-fuentes.js, desde el 4/12/2026) y los articulos utiles que aprueba un
// administrador (foro-articulos.js). Las reglas del foro viejo, leidas de los canales del foro de CV Chat: tema 10 (200
// letras o una foto; 2 por dia), respuesta 3 (80 letras; 5 por dia), te respondieron 5 (personas de 7 dias o mas), me
// gusta a un tema 5 (lo mismo), tema fijado por un moderador 50; todo a las 24 h y si sigue publicado. Lo que se paso
// del foro viejo no paga. Los articulos: los temas largos entran solos a la lista, nada se paga sin que un
// administrador elija cuanto, y se paga una vez.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const monedas = require('../monedas.js');
const fuentes = require('../monedas-fuentes.js');
const articulos = require('../foro-articulos.js');
const db = baseDePrueba();
db.exec(`ALTER TABLE users ADD COLUMN created_at TEXT;
  CREATE TABLE channels (id INTEGER PRIMARY KEY, is_dm INTEGER DEFAULT 0, is_forum INTEGER DEFAULT 0);
  CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER, content TEXT, reply_to INTEGER, created_at TEXT,
    imported_from TEXT, is_webhook INTEGER DEFAULT 0, type TEXT DEFAULT 'user', thread_id INTEGER, title TEXT);
  CREATE TABLE forum_votes (message_id INTEGER, user_id INTEGER, value INTEGER, created_at TEXT, PRIMARY KEY (message_id, user_id));
  CREATE TABLE pinned_messages (id INTEGER PRIMARY KEY, message_id INTEGER UNIQUE, channel_id INTEGER, pinned_by INTEGER, pinned_at TEXT);
  INSERT INTO channels (id, is_forum) VALUES (1, 0), (10, 1), (11, 1);`);
const utc = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const T0 = Date.parse('2026-12-10T15:00:00Z'), H = 3600e3, DIA = 24 * H;
for (const [id, n] of [[1, 'admin'], [2, 'ana'], [3, 'beto'], [4, 'caro'], [5, 'nuevo']].values()) cuenta(db, id, n, { admin: id === 1 });
db.prepare('UPDATE users SET created_at = ?').run(utc(T0 - 60 * DIA));
db.prepare('UPDATE users SET created_at = ? WHERE id = 5').run(utc(T0 - DIA)); // (una cuenta de un dia)
monedas.setup({ db, log() {}, warn() {} });
fuentes.setup({ db, log() {}, warn() {}, sinReloj: true });

const largo = (n, base = 'Texto del foro con palabras ') => (base.repeat(Math.ceil(n / base.length))).slice(0, n);
let id = 100;
const msg = (o) => { id++; db.prepare('INSERT INTO messages (id, channel_id, user_id, content, created_at, thread_id, title) VALUES (?, ?, ?, ?, ?, ?, ?)')
  .run(id, o.canal || 10, o.u ?? null, o.texto, utc(o.t), o.tema || null, o.titulo || null); return id; };
const pago = (clave) => db.prepare('SELECT user_id, delta FROM puente_monedas_mov WHERE clave = ?').get(clave);
const pagos = (tipo) => db.prepare('SELECT COUNT(*) n FROM puente_monedas_mov WHERE tipo = ?').get(tipo).n;
const correr = (ms) => fuentes._liquidarForoNuevo(ms);

// lo del foro viejo, pasado con sus fechas (antes de que el foro nuevo pague): no paga nunca
const viejo = msg({ u: 2, texto: largo(3000), t: T0 - 400 * DIA, titulo: 'Un tema viejo' });
const viejoSinCuenta = msg({ u: null, texto: largo(2500), t: T0 - 300 * DIA, titulo: 'De alguien del foro viejo' });

let tema1, tema2, tema3, temaCorto, temaFoto, resp1, respCorta, respNueva, respPropia, borrado, articulo;
test('la primera vez solo anota desde donde; lo del foro viejo no se anota', () => {
  correr(T0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM puente_monedas_foro').get().n, 0);
  // lo nuevo
  tema1 = msg({ u: 2, texto: largo(250), t: T0 + H, titulo: 'Tema 1' });
  tema2 = msg({ u: 2, texto: largo(250), t: T0 + 2 * H, titulo: 'Tema 2' });
  tema3 = msg({ u: 2, texto: largo(250), t: T0 + 3 * H, titulo: 'Tema 3 (el tercero del dia: no paga)' });
  temaCorto = msg({ u: 3, texto: 'corto', t: T0 + H, titulo: 'Corto' });
  temaFoto = msg({ u: 4, texto: 'mirá\n/uploads/foto-1.jpg', t: T0 + H, titulo: 'Con foto' });
  resp1 = msg({ u: 3, texto: largo(100), t: T0 + 4 * H, tema: tema1 });
  respCorta = msg({ u: 4, texto: 'ok, gracias', t: T0 + 4 * H, tema: tema1 });
  respNueva = msg({ u: 5, texto: largo(100), t: T0 + 4 * H, tema: tema1 });
  respPropia = msg({ u: 2, texto: largo(100), t: T0 + 5 * H, tema: tema1 });
  borrado = msg({ u: 3, texto: largo(300), t: T0 + 5 * H, titulo: 'Se borra antes de las 24 h' });
  articulo = msg({ u: 4, texto: '## Una guia\n' + largo(2600), t: T0 + 6 * H, titulo: 'Guía larga', canal: 11 });
  msg({ u: 3, texto: largo(300), t: T0 + 5 * H, canal: 1 }); // (un mensaje del chat: no es del foro)
  db.prepare('INSERT INTO forum_votes VALUES (?, ?, 1, ?)').run(tema1, 3, utc(T0 + 6 * H)); // le gusta a beto (cuenta vieja)
  db.prepare('INSERT INTO forum_votes VALUES (?, ?, 1, ?)').run(tema1, 5, utc(T0 + 6 * H)); // a una cuenta de un dia: no paga
  db.prepare('INSERT INTO forum_votes VALUES (?, ?, 1, ?)').run(tema1, 2, utc(T0 + 6 * H)); // el autor: no paga
  db.prepare('INSERT INTO forum_votes VALUES (?, ?, 1, ?)').run(tema2, 4, utc(T0 + 6 * H)); // lo saca antes de las 24 h
  db.prepare('INSERT INTO forum_votes VALUES (?, ?, 1, ?)').run(viejo, 3, utc(T0 + 6 * H));  // a un tema viejo: paga (es de ahora)
  db.prepare('INSERT INTO pinned_messages (message_id, channel_id, pinned_by, pinned_at) VALUES (?, 10, 1, ?)').run(tema2, utc(T0 + 7 * H));
  db.prepare('INSERT INTO pinned_messages (message_id, channel_id, pinned_by, pinned_at) VALUES (?, 10, 3, ?)').run(temaCorto, utc(T0 + 7 * H)); // (fijado por su autor)
  correr(T0 + 8 * H);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM puente_monedas_foro WHERE tipo = 'post'").get().n, 11);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM puente_monedas_foro WHERE id IN (?, ?)").get('h:' + viejo, 'h:' + viejoSinCuenta).n, 0);
  assert.equal(pagos('foro-tema') + pagos('foro-respuesta'), 0, 'antes de las 24 h no se paga');
  assert.equal(pago('foro-destacado:h' + tema2)?.delta, 50, 'fijado por un moderador: enseguida');
  assert.equal(pago('foro-destacado:h' + temaCorto), undefined, 'fijado por su autor: no');
});

test('a las 24 h se paga lo que sigue publicado, con los topes', () => {
  db.prepare('DELETE FROM messages WHERE id = ?').run(borrado);
  db.prepare('DELETE FROM forum_votes WHERE message_id = ? AND user_id = 4').run(tema2);
  correr(T0 + 31 * H);
  assert.equal(pago('foro-tema:h' + tema1)?.delta, 10);
  assert.equal(pago('foro-tema:h' + tema2)?.delta, 10);
  assert.equal(pago('foro-tema:h' + tema3), undefined, 'el tercer tema del dia no paga');
  assert.equal(pago('foro-tema:h' + temaCorto), undefined, 'corto y sin foto: no');
  assert.equal(pago('foro-tema:h' + temaFoto)?.delta, 10, 'corto pero con foto: si');
  assert.equal(pago('foro-tema:h' + borrado), undefined, 'borrado antes de las 24 h: no');
  assert.equal(pago('foro-respuesta:h' + resp1)?.delta, 3);
  assert.equal(pago('foro-respuesta:h' + respCorta), undefined, 'respuesta de menos de 80 letras: no');
  assert.equal(pago('foro-respuesta:h' + respPropia)?.delta, 3, 'responder en su propio tema tambien es una respuesta');
  // te respondieron: beto (cuenta vieja) si; la cuenta de un dia no; el autor no
  assert.equal(pago(`foro-respondido:h${tema1}:3`)?.user_id, 2);
  assert.equal(pago(`foro-respondido:h${tema1}:4`)?.user_id, 2, 'una respuesta corta igual cuenta para quien abrio el tema');
  assert.equal(pago(`foro-respondido:h${tema1}:5`), undefined);
  assert.equal(pago(`foro-respondido:h${tema1}:2`), undefined);
  // me gusta a los temas
  const lunes = db.prepare("SELECT clave FROM puente_monedas_mov WHERE tipo = 'foro-megusta' AND user_id = 2").all().map((r) => r.clave);
  assert.equal(lunes.length, 1, 'a ana: beto le dio me gusta a dos temas suyos esa semana, y cuenta una vez (personas distintas)');
  assert.equal(pagos('foro-megusta'), 1, 'ni la cuenta de un dia, ni el propio, ni el que se saco');
});

test('nada se paga dos veces aunque corra de nuevo', () => {
  const antes = db.prepare('SELECT COUNT(*) n FROM puente_monedas_mov').get().n;
  correr(T0 + 40 * H);
  correr(T0 + 50 * H);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM puente_monedas_mov').get().n, antes);
  assert.deepEqual(monedas.revisar(), []);
});

test('primer paso del foro: el primer tema que cobra paga 15 una vez; quien ya lo cobro por unir la cuenta vieja, no de nuevo', () => {
  // (caro ya lo habia cobrado al unir su cuenta del foro viejo, antes del 12/12/2026)
  monedas.dar(4, 15, { tipo: 'primer-paso', origen: 'sistema', clave: 'paso:foro:4', detalle: 'Uniste tu cuenta del foro' });
  fuentes._liquidarPasoForo();
  assert.equal(pago('paso:foro:2')?.delta, 15, 'ana: su primer tema cobro');
  assert.equal(pago('paso:foro:3'), undefined, 'beto: ningun tema cobro (uno corto y uno borrado)');
  assert.equal(pago('paso:foro:5'), undefined, 'la cuenta nueva solo respondio');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM puente_monedas_mov WHERE clave = 'paso:foro:4'").get().n, 1, 'caro: el de antes, una sola vez');
  const antes = db.prepare('SELECT COUNT(*) n FROM puente_monedas_mov').get().n;
  fuentes._liquidarPasoForo();
  assert.equal(db.prepare('SELECT COUNT(*) n FROM puente_monedas_mov').get().n, antes, 'corriendo de nuevo no paga mas');
  assert.deepEqual(monedas.revisar(), []);
});

test('articulos: el tema largo entra solo a la lista y nada se paga sin aprobar', () => {
  const l = articulos.lista(T0 + 50 * H);
  assert.deepEqual(l.articulos.map((a) => a.id), [articulo], 'solo el largo y nuevo (el viejo no entra solo)');
  assert.equal(l.pendientes, 1);
  assert.equal(pagos('foro-articulo'), 0);
});

test('articulos: aprobar paga el monto elegido una vez, y avisa el estado', () => {
  assert.equal(articulos.accion(1, { accion: 'aprobar', id: articulo, monto: 123 }).status, 400, 'un monto que no esta');
  const r = articulos.accion(1, { accion: 'aprobar', id: articulo, monto: 500 });
  assert.equal(r.pagado, 500);
  assert.equal(pago('foro-articulo:h' + articulo)?.delta, 500);
  assert.equal(pago('foro-articulo:h' + articulo)?.user_id, 4);
  assert.equal(articulos.accion(1, { accion: 'aprobar', id: articulo, monto: 1000 }).status, 409, 'lo pagado no se cambia');
  assert.equal(articulos.accion(1, { accion: 'no', id: articulo }).status, 409);
  assert.equal(pagos('foro-articulo'), 1);
  assert.equal(articulos.lista().articulos.find((a) => a.id === articulo).estado, 'aprobado');
});

test('articulos: sumar uno con su link, decir que no y reconsiderar', () => {
  assert.equal(articulos.accion(1, { accion: 'agregar', tema: 'https://foro.ejemplo/tema/999999-no-esta' }).status, 404);
  assert.equal(articulos.accion(1, { accion: 'agregar', tema: `https://foro.ejemplo/tema/${resp1}-una-respuesta` }).status, 404, 'una respuesta no es un tema');
  assert.equal(articulos.accion(1, { accion: 'agregar', tema: `https://foro.ejemplo/tema/${viejo}-un-tema-viejo` }).ya, false);
  assert.equal(articulos.accion(1, { accion: 'agregar', tema: String(viejo) }).ya, true);
  assert.equal(articulos.accion(1, { accion: 'no', id: viejo }).id, viejo);
  assert.equal(articulos.accion(1, { accion: 'aprobar', id: viejo, monto: 300 }).status, 409, 'rechazado: primero se reconsidera');
  articulos.accion(1, { accion: 'reconsiderar', id: viejo });
  assert.equal(articulos.accion(1, { accion: 'aprobar', id: viejo, monto: 300 }).pagado, 300);
  assert.equal(pago('foro-articulo:h' + viejo)?.user_id, 2);
});

test('articulos: a quien no tiene cuenta no se le puede pagar', () => {
  articulos.accion(1, { accion: 'agregar', tema: String(viejoSinCuenta) });
  assert.equal(articulos.accion(1, { accion: 'aprobar', id: viejoSinCuenta, monto: 300 }).status, 409);
  assert.equal(pago('foro-articulo:h' + viejoSinCuenta), undefined);
  assert.deepEqual(monedas.revisar(), []);
});

test('las letras no cuentan citas, fotos, links solos ni el formato', () => {
  assert.equal(articulos.letras('> una cita larga que no cuenta\n/uploads/a.jpg\nhttps://x.com/y\n---\n## **Hola**'), 4);
});
