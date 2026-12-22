// Los errores del puente en ingles (errores-en.js): solo para quien tiene el club en ingles, y ninguno de los que puede ver
// una persona se queda sin el suyo
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const PUENTE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { traducir, salida, paraSocket, EN } = createRequire(import.meta.url)(path.join(PUENTE, 'errores-en.js'));
const res = (cookie) => ({ req: { headers: { cookie } } });

test('solo cambia para quien tiene el club en ingles, y solo el error y el motivo', () => {
  const r = { ok: false, error: 'Agregá al menos una foto.', nombre: 'Elegí la imagen.' };
  for (const c of ['', 'x=1', 'cv_lang=es', 'cv_lang=xx']) assert.equal(salida(res(c), r), r, c);
  assert.deepEqual(salida(res('x=1; cv_lang=en'), r), { ok: false, error: 'Add at least one photo.', nombre: 'Elegí la imagen.' });
  assert.equal(r.error, 'Agregá al menos una foto.', 'no toca lo que le pasan');
  assert.deepEqual(salida(res('cv_lang=en'), { puede: false, motivo: 'Ya agregaste 5 hoy. Mañana podés agregar más.' }), { puede: false, motivo: 'You already added 5 today. You can add more tomorrow.' });
  for (const x of [null, [], { ok: true }, { error: true }, 'hola']) assert.equal(salida(res('cv_lang=en'), x), x);
  assert.equal(salida({}, r), r, 'una respuesta sin pedido (pruebas) sale como estaba');
});

test('lo que avisa por la conexion del chat sigue el idioma de esa conexion', () => {
  const con = (cookie) => ({ handshake: { headers: { cookie } } }), es = 'No tenés permiso para enviar mensajes en este canal.';
  assert.equal(paraSocket(con('x=1; cv_lang=en'), es), "You don't have permission to send messages in this channel.");
  for (const s of [con('cv_lang=es'), con(undefined), { handshake: {} }, {}, null]) assert.equal(paraSocket(s, es), es);
  assert.equal(paraSocket(con('cv_lang=en'), 'Hasta que acepte tu solicitud podés mandar 3 mensajes. Esperá a que te conteste.'), 'Until they accept your request you can send 3 messages. Wait for their reply.');
  assert.equal(paraSocket(con('cv_lang=en'), 'Tu nombre se cambió: "Ana" es de otra persona, que vinculó su Discord.'), 'Your name was changed: "Ana" belongs to someone else, who linked their Discord.');
  // cada texto que esos modulos mandan por ahi tiene el suyo
  const src = (m) => fs.readFileSync(path.join(PUENTE, m + '.js'), 'utf8'), faltan = [];
  const todos = [...src('accesos').matchAll(/^ {2}(?:send|thread|react|attach): '([^']+)'/gm), ...src('accesos').matchAll(/if \(!ok\) return '([^']+)'/g), ...src('identidad').matchAll(/^const MSG(?:_FORO)? = '([^']+)'/gm), ...src('solicitudes').matchAll(/error = ['`]([^'`]+)['`]/g)].map((m) => m[1].replace(/\$\{[^}]*\}/g, '5'));
  assert.equal(todos.length, 10, todos.join('\n'));
  for (const t of todos) if (traducir(t) === t) faltan.push(t);
  assert.deepEqual(faltan, []);
});

test('los que llevan un numero', () => {
  assert.equal(traducir('Te faltan 1.250 CV Coins.'), 'You need 1.250 more CV Coins.');
  assert.equal(traducir('Ya hay una pegatina con ese nombre. Probá con otro. No se te cobró.'), "There is already a sticker with that name. Try another one. You weren't charged.");
  assert.equal(traducir('Ya hay un emoji con ese nombre. Probá con otro.'), 'There is already an emoji with that name. Try another one.');
  assert.equal(traducir('Podés tener hasta 20 publicaciones activas.'), 'You can have up to 20 active listings.');
  assert.equal(traducir('Ese email no parece válido.'), "That email doesn't look valid.", 'los de crear la cuenta (entrar-en.js)');
  assert.equal(traducir('Algo que no está en la tabla.'), 'Algo que no está en la tabla.');
});

// Los modulos que le contestan a una persona. (Lo de los administradores y lo que ninguna pantalla muestra, en NO_SE_VEN)
const MODULOS = ['agregar', 'busco-partida', 'buscar-todo', 'campana', 'clave', 'cvclub', 'desafio', 'email', 'embeds', 'guardados', 'invitados', 'logros', 'mercado', 'metas', 'monedas', 'opiniones', 'perfil', 'seguir', 'solicitudes', 'torneo', 'wiki'];
const NO_SE_VEN = new Set(['solo GET', 'falta', 'todavia no esta listo', 'Falta si te suscribís o no.', 'muy grande', 'imagen muy grande', 'imagen invalida', 'video muy grande', 'video invalido', 'videoId invalido', 'video no encontrado', 'canal #cosas no encontrado',
  'Esa meta no está cumplida.', 'Falta el nombre de la meta.', 'Lo que hace falta juntar va de 100 a 100.000 CV Coins.', 'La meta dura de 1 a 60 días.', 'No existe esa opinión.', 'Escribí la respuesta.', 'Esa propuesta ya se revisó.', 'cobro', 'ya',
  // (arreglar un 'Un día como hoy' ya publicado: logros.js, de los administradores)
  'no hay recuerdo de ese dia', 'ese recuerdo no tiene mensaje en Discord', 'no hay canal del resumen', 'Discord no dejó editarlo: ', 'el mensaje original ya no está', 'no encuentro el canal del mensaje']);
const textos = (src) => [...src.matchAll(/\b(?:error|motivo): *(?:[^,'`}\n]*\? *)?(?:'((?:[^'\\]|\\.)*)'|`([^`]*)`)(?: *: *'((?:[^'\\]|\\.)*)')?/g)]
  .flatMap((m) => [m[1], m[2] && m[2].replace(/\$\{tipo === 'sticker' \? 'una pegatina' : 'un emoji'\}/, 'un emoji').replace(/\$\{[^}]*\}/g, '20'), m[3]]).filter(Boolean).map((s) => s.replace(/\\'/g, "'"));

test('cada error que puede ver una persona tiene el suyo en ingles', () => {
  const faltan = [];
  let vistos = 0;
  for (const m of MODULOS) for (const t of textos(fs.readFileSync(path.join(PUENTE, m + '.js'), 'utf8'))) {
    if (!/[a-záéíóúñ]{3}/i.test(t) || !/ |^No\b/.test(t) || NO_SE_VEN.has(t)) continue;
    vistos++;
    if (traducir(t) === t) faltan.push(m + ': ' + t);
  }
  assert.ok(vistos > 120, 'encuentra los textos: ' + vistos);
  assert.deepEqual(faltan, []);
});

test('ningun texto en ingles quedo con castellano adentro ni vacio', () => {
  for (const [es, en] of Object.entries(EN)) assert.ok(en && !/[áéíóúñ¿¡]/i.test(en.replaceAll('Círculo Vicioso', '')) && en !== es, es);
});
