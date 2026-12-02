// Medicion temporal (PUENTE_MEDIR=1): cuanto tarda Haven en contestar al abrir
// un canal (get-messages -> message-history) y cuanto ocupa la respuesta.
// Escribe en /tools/tiempos.log. Solo mide, no cambia nada. La llama sockets.js
// con el historial ya armado, antes de que Haven lo mande.

const fs = require('fs');
const LOG = '/tools/tiempos.log';

let nameOf = null;

function setup({ db }) {
  if (process.env.PUENTE_MEDIR !== '1') return;
  nameOf = db.prepare('SELECT name FROM channels WHERE code = ?');
}

// pedido: lo que pidio el navegador (get-messages); inicio: cuando Haven empezo a atenderlo (process.hrtime.bigint())
function historial(payload, pedido, inicio) {
  if (!nameOf || typeof inicio !== 'bigint') return;
  const p = pedido || {};
  const ms = Number(process.hrtime.bigint() - inicio) / 1e6;
  let kb = 0;
  try { kb = Math.round(Buffer.byteLength(JSON.stringify(payload)) / 1024); } catch { /* */ }
  const ch = p.code ? (nameOf.get(p.code) || {}).name : '?';
  const kind = p.before ? 'anteriores' : p.around ? 'salto' : 'abrir';
  fs.appendFile(LOG, `${new Date().toISOString()} ${kind} #${ch}: ${ms.toFixed(0)} ms, ${(payload && payload.messages || []).length} mensajes, ${kb} KB\n`, () => {});
}

module.exports = { setup, historial };
