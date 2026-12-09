// El hilo aparte de logros.js: lo pesado de "Tu historia" y de las medallas, que es recorrer todos los mensajes de una
// persona (hasta 100.000 en las cuentas de Discord mas viejas). Hecho en el hilo del chat tardaba hasta 1,3 s y frenaba
// a todos mientras tanto (9/12/2026). Aca corre el mismo codigo de logros.js con su propia conexion de SOLO LECTURA
// (la base esta en WAL: leer desde aca no frena a nadie ni escribe nada).
//
// Pedido (postMessage): { id, uid, anio, tipo: 'historia' | 'base', locked: [ids de canales privados] }
// Respuesta: { id, ok: true, datos } o { id, ok: false, error }
'use strict';
const { parentPort, workerData } = require('node:worker_threads');

let Database;
try { Database = require('better-sqlite3'); } catch { Database = require(require.resolve('better-sqlite3', { paths: ['/app'] })); }
const db = new Database(workerData.archivo, { readonly: true, fileMustExist: true });
db.pragma('busy_timeout = 5000');
const logros = require('./logros.js');
logros._paraCalcular({ db, ...workerData.cfg });

parentPort.on('message', (m) => {
  try {
    const locked = new Set(Array.isArray(m.locked) ? m.locked : []);
    const datos = m.tipo === 'base' ? logros._base(m.uid, locked) : logros._agregados(m.uid, m.anio, locked);
    parentPort.postMessage({ id: m.id, ok: true, datos });
  } catch (err) {
    parentPort.postMessage({ id: m.id, ok: false, error: String((err && err.message) || err) });
  }
});
