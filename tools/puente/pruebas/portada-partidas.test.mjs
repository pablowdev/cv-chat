// Las partidas que se estan jugando, para la portada de la web y la pantalla de entrar (portada.js, mesas): cuentan las
// que tuvieron una jugada en los ultimos 30 minutos, no las que quedaron sin terminar. Con un juego de mentira; sin red
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const registro = require('../juegos-registro.js');
registro.conChat = () => [{ ficha: { id: 'dados', nombre: 'Dados' }, chat: { mesas: 'puente_dados_mesas', detalle: () => 'a 3' } }];
const { mesas } = require('../portada.js');

const db = baseDePrueba();
db.exec('CREATE TABLE puente_dados_mesas (id TEXT PRIMARY KEY, estado TEXT, actualizado TEXT)');
const HACE = (min) => Date.now() - min * 60e3;
const mesa = (id, estado, ultima, mas = {}) => db.prepare('INSERT INTO puente_dados_mesas VALUES (?, ?, ?)')
  .run(id, JSON.stringify({ id, estado, creado: ultima, jugadores: [1, -1], log: [{ t: ultima }], ...mas }), '');

test('sin partidas, ninguna', () => {
  const m = mesas(db);
  assert.equal(m.jugando, 0);
  assert.deepEqual(m.porJuego, { dados: { jugando: 0, esperando: 0 } });
});

test('cuenta solo las que se movieron en los ultimos 30 minutos, y da lo mismo que por juego', () => {
  mesa('a', 'jugando', HACE(2));
  mesa('b', 'jugando', HACE(29));
  mesa('c', 'jugando', HACE(31));            // la dejaron hace un rato
  mesa('d', 'jugando', HACE(60 * 24 * 30));  // quedo sin terminar hace un mes
  mesa('e', 'terminada', HACE(1));
  mesa('f', 'esperando', HACE(1), { publica: true, creador: 1 });
  const m = mesas(db);
  assert.equal(m.jugando, 2);
  assert.deepEqual(m.porJuego, { dados: { jugando: 2, esperando: 1 } });
  assert.equal(m.enJuego.length, 2);
});

test('una partida larga que se sigue jugando cuenta, aunque haya empezado hace mucho', () => {
  mesa('g', 'jugando', HACE(5), { creado: HACE(60 * 24 * 3) });
  assert.equal(mesas(db).jugando, 3);
});
