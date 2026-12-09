// El regulador de las CV Coins (regulador.js): que mira, que decide y que paga. Las primeras 2 semanas solo mira; despues,
// si se crea mucho mas de lo que se gasta, baja 10% lo que paga el lugar que mas crea (nunca por debajo del 60%); dos
// semanas sanas seguidas, lo sube. Nunca toca bienvenidas, primeros pasos, premios ni devoluciones.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba, cuenta } from './base-de-prueba.mjs';

const require = createRequire(import.meta.url);
const monedas = require('../monedas.js');
const regulador = require('../regulador.js');
const { pensar, decidir, efectivo, exento, estado, REGLAS, LUGARES } = regulador._test;
const db = baseDePrueba();
for (let i = 1; i <= 6; i++) cuenta(db, i, 'persona' + i);
monedas.setup({ db, log() {}, warn() {} }); // (arranca tambien el regulador)

const todo100 = () => Object.fromEntries(LUGARES.map((l) => [l, 1]));
// Unos numeros de 4 semanas: creadas por lugar y gastadas en total, sobre un total en circulacion
function numeros(porLugar, gastadas, total) {
  const creadas = Object.values(porLugar).reduce((s, x) => s + x, 0);
  const pl = Object.fromEntries(LUGARES.map((l) => [l, porLugar[l] || 0]));
  const semC = creadas / 4, semG = gastadas / 4, crece = ((semC - semG) / total) * 100, gasto = creadas ? (gastadas / creadas) * 100 : 100;
  return { creadas, gastadas, semC, semG, total, crece, gasto, porLugar: pl,
    partes: Object.fromEntries(LUGARES.map((l) => [l, creadas ? (pl[l] / creadas) * 100 : 0])), sano: crece <= REGLAS.creceMax || gasto >= REGLAS.gastoMin };
}

test('lo que no toca nunca: bienvenidas, primeros pasos, conversiones, premios, devoluciones, regalias y ventas de Capa 2', () => {
  for (const t of ['bienvenida', 'primer-paso', 'conversion-hotel', 'conversion-capa2', 'correccion', 'torneo-premio', 'torneo-devolucion',
    'club-devolucion', 'hotel-devolucion', 'podio', 'ranking-primero', 'cs16-semana', 'hanzi-semana', 'hotel-aprobacion', 'foro-articulo',
    'foro-destacado', 'hotel-regalia', 'capa2-venta']) assert.equal(exento(t), true, t);
  for (const t of ['dia-activo', 'reacciones', 'semanal', 'racha', 'partida-ganada', 'compu', 'capa2-renta', 'capa2-taxi', 'tiempo-hotel',
    'foro-tema', 'mercado-publicacion', 'hanzi-mision']) assert.equal(exento(t), false, t);
});

test('sano si el total crece 3% o menos por semana, o si se gasta al menos la mitad', () => {
  assert.equal(numeros({ chat: 4000 }, 3000, 60000).sano, true);   // crece 1,7%
  assert.equal(numeros({ chat: 40000 }, 21000, 60000).sano, true); // crece mas, pero se gasta el 52%
  assert.equal(numeros({ chat: 40000 }, 4000, 60000).sano, false); // crece 15% y se gasta el 10%
});

test('no sano: baja 10% el lugar que mas crea, y nunca por debajo del 60%', () => {
  const med = numeros({ chat: 30000, capa2: 8000, juegos: 2000 }, 4000, 60000);
  let p = pensar(med, todo100(), 0);
  assert.equal(p.decision, 'bajar');
  assert.deepEqual(p.lugares, ['chat']);
  assert.equal(p.mult.chat, 0.9);
  assert.equal(p.mult.capa2, 1);
  assert.match(p.motivo, /charlando \(75%\): pasa al 90%/);
  let mult = p.mult;
  for (let i = 0; i < 6; i++) mult = pensar(med, mult, 0).mult;
  assert.equal(mult.chat, 0.6);
  // en el piso: si otro lugar crea mas de un cuarto, le toca a ese; si no, nada, y lo dice
  p = pensar(numeros({ chat: 20000, capa2: 15000 }, 2000, 60000), { ...todo100(), chat: 0.6 }, 0);
  assert.deepEqual(p.lugares, ['capa2']);
  assert.equal(p.mult.capa2, 0.9);
  p = pensar(med, { ...todo100(), chat: 0.6 }, 0);
  assert.equal(p.decision, 'nada');
  assert.match(p.motivo, /ya está en el piso \(60%\): faltan cosas en qué gastar/);
});

test('sano dos semanas seguidas: lo que estaba bajo sube 10%, hasta el 100%', () => {
  const sano = numeros({ chat: 4000 }, 3500, 60000);
  const bajo = { ...todo100(), chat: 0.7, capa2: 0.95 };
  let p = pensar(sano, bajo, 0);
  assert.equal(p.decision, 'nada');
  assert.equal(p.sanas, 1);
  p = pensar(sano, bajo, p.sanas);
  assert.equal(p.decision, 'subir');
  assert.equal(p.mult.chat, 0.8);
  assert.equal(p.mult.capa2, 1);
  assert.equal(p.sanas, 0);
  // y si estaba todo al 100%, nada
  assert.equal(pensar(sano, todo100(), 5).decision, 'nada');
});

test('las primeras 2 semanas solo mira: paga todo y anota lo que haria', () => {
  assert.equal(efectivo(), 'mirando');
  estado().mult.chat = 0.8; // (aunque tuviera algo bajo, mirando no se aplica)
  assert.deepEqual(monedas.dar(1, 10, { tipo: 'dia-activo', origen: 'chat' }), { ok: true, saldo: 10, repetido: false });
  estado().mult.chat = 1;
  // muchas creadas y casi nada gastado: la decision queda anotada sin cambiar nada
  for (let i = 0; i < 40; i++) monedas.dar(2, 500, { tipo: 'reacciones', origen: 'chat' });
  const r = decidir(Date.now() + 1000);
  assert.equal(r.ef, 'mirando');
  assert.equal(r.decision, 'bajar');
  assert.match(r.motivo, /^Mirando \(todavía no cambia nada\): /);
  assert.equal(estado().mult.chat, 1);
  const fila = db.prepare('SELECT estado, decision FROM puente_regulador_semanas ORDER BY t DESC LIMIT 1').get();
  assert.deepEqual({ ...fila }, { estado: 'mirando', decision: 'bajar:chat' });
});

test('ajustando: aplica la decision y lo que paga cada lugar; nunca bienvenidas, premios ni devoluciones', () => {
  estado().inicio = Date.now() - 15 * 864e5;
  assert.equal(efectivo(), 'ajustando');
  const r = decidir(Date.now() + 2000);
  assert.equal(r.decision, 'bajar');
  assert.equal(estado().mult.chat, 0.9);
  const antes = monedas.saldo(3);
  monedas.dar(3, 10, { tipo: 'dia-activo', origen: 'chat' });
  assert.equal(monedas.saldo(3) - antes, 9);
  monedas.dar(3, 100, { tipo: 'bienvenida', origen: 'sistema' });
  monedas.dar(3, 100, { tipo: 'torneo-premio', origen: 'juegos' });
  monedas.dar(3, 20, { tipo: 'torneo-devolucion', origen: 'juegos' });
  monedas.dar(3, 1, { tipo: 'reacciones', origen: 'chat' }); // (1 por 0,9 sigue siendo 1)
  monedas.dar(3, 50, { tipo: 'partida-ganada', origen: 'juegos' }); // (juegos sigue al 100%)
  assert.equal(monedas.saldo(3) - antes, 9 + 100 + 100 + 20 + 1 + 50);
  // el saldo sigue siendo la suma de los movimientos
  assert.deepEqual(monedas.revisar(), []);
});

test('apagado: todo al 100%, y al prenderlo vuelve lo que estaba', () => {
  estado().modo = 'apagado';
  assert.equal(efectivo(), 'apagado');
  const antes = monedas.saldo(4);
  monedas.dar(4, 10, { tipo: 'dia-activo', origen: 'chat' });
  assert.equal(monedas.saldo(4) - antes, 10);
  estado().modo = 'prendido';
  monedas.dar(4, 10, { tipo: 'dia-activo', origen: 'chat' });
  assert.equal(monedas.saldo(4) - antes, 19);
});

test('la pagina publica: como esta, sin numeros de nadie', () => {
  const p = regulador.publico();
  assert.equal(p.estado, 'ajustando');
  assert.deepEqual(p.bajos, [{ lugar: 'chat', donde: 'charlando', pct: 90 }]);
  assert.ok(p.ultima && /charlando/.test(p.ultima.motivo));
});
