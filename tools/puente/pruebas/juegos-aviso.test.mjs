// El aviso de las partidas nuevas (juegos-aviso.js): en que canal cae, cada cuanto y que devuelve
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
process.env.PUBLIC_URL = 'https://chat.ejemplo.club';
delete process.env.JUEGOS_CANAL; delete process.env.FORO_CANAL;
mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
const db = baseDePrueba();
db.exec(`CREATE TABLE channels (id INTEGER PRIMARY KEY, code TEXT, name TEXT, is_dm INTEGER DEFAULT 0);
  CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER, user_id INTEGER, content TEXT, is_webhook INTEGER, webhook_username TEXT);
  INSERT INTO channels VALUES (1, 'aaaa0001', 'que-paso', 0), (2, 'aaaa0002', 'Do-Jueguito', 0), (3, 'aaaa0003', 'do-jueguito', 1);`);
cuenta(db, 1, 'ana'); cuenta(db, 2, 'beto'); cuenta(db, 3, 'invitado', { invitado: true });
const emitidos = [];
const io = { to: (sala) => ({ emit: (ev, d) => emitidos.push([sala, ev, d.message.id]) }) };
const A = require('../juegos-aviso.js');
const falla = (...a) => { throw new Error(a.join(' ')); };
const mesa = (o) => A.anunciar(db, io, falla, { juego: 'truco', quien: 1, texto: 'armó una partida de **Truco**', enlace: '/app?truco=1', ...o });
const filas = () => db.prepare('SELECT channel_id c, content FROM messages ORDER BY id').all();

test('los juegos de siempre siguen avisando en #que-paso', () => {
  const r = mesa();
  assert.deepEqual(r, { id: 1, codigo: 'aaaa0001', nuevo: true });
  assert.equal(filas()[0].c, 1);
  assert.equal(filas()[0].content, '🎮 **ana** armó una partida de **Truco**: [entrar a la partida](https://chat.ejemplo.club/app?truco=1)');
  assert.deepEqual(emitidos, [['channel:aaaa0001', 'new-message', 1]]);
});

test('un juego puede pedir otro canal, sin importar las mayusculas; uno que no existe cae en el de siempre', () => {
  assert.equal(mesa({ juego: 'cs16', canal: 'do-jueguito' }).codigo, 'aaaa0002');
  assert.equal(filas()[1].c, 2); // (nunca en un mensaje directo con el mismo nombre)
  assert.equal(mesa({ juego: 'otro', canal: 'no-existe' }).codigo, 'aaaa0001');
});

test('como mucho uno cada 10 minutos por persona y juego: mientras tanto devuelve el que ya esta', () => {
  const antes = filas().length;
  mock.timers.setTime(Date.now() + 9 * 60e3);
  assert.deepEqual(mesa({ juego: 'cs16', canal: 'do-jueguito' }), { id: 2, codigo: 'aaaa0002', nuevo: false });
  assert.equal(filas().length, antes);
  assert.equal(mesa({ juego: 'cs16', canal: 'do-jueguito', quien: 2 }).nuevo, true); // otra persona, si
  mock.timers.setTime(Date.now() + 61e3);
  assert.equal(mesa({ juego: 'cs16', canal: 'do-jueguito' }).nuevo, true);
  assert.equal(filas().length, antes + 2);
});

test('las de los invitados no se avisan', () => {
  const antes = filas().length;
  assert.equal(mesa({ juego: 'cs16', quien: 3, canal: 'do-jueguito' }), undefined);
  assert.equal(filas().length, antes);
});
