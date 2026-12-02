// Lo de CV Chat en lo que Haven manda por el socket (parte del puente). Haven lo llama desde sus manejadores
// (haven/src/socketHandlers, por src/cvchat.js), cada uno en su lugar, antes de mandar:
//  - el historial de un canal ('message-history') o de un hilo ('thread-messages');
//  - las preferencias de una persona ('preferences').
// Hasta el 2/12/2026 cada modulo reemplazaba socket.emit en cada conexion. Hasta que termina setup (o si algo falla),
// va lo que armo Haven, tal cual.

const reacciones = require('./reacciones.js');
const embeds = require('./embeds.js');
const previas = require('./previas.js');
const medicion = require('./medicion.js');
const temaFijo = require('./tema-fijo.js');

let warn = () => {};
let listo = false;

// Va al final del arranque del puente (puente.js, start), cuando los modulos de aca ya estan listos
function setup(ctx) {
  ({ warn } = ctx);
  listo = true;
}

// El historial de un canal o de un hilo, antes de mandarlo. En este orden:
//  1. las reacciones de Discord, persona por persona (reacciones.js; un objeto nuevo por mensaje: el de Haven queda
//     igual);
//  2. los embeds de Discord ya guardados, y los mensajes con enlaces que no van a tener (embeds.js);
//  3. (con PUENTE_MEDIR=1, cuanto tardo y cuanto ocupa el de un canal: medicion.js);
//  4. las vistas previas ya guardadas de sus enlaces (previas.js).
// web/aviso.js dibuja los embeds y las vistas previas junto con cada mensaje. extra (solo el de un canal): el pedido
// de Haven (get-messages) y cuando empezo a atenderlo (process.hrtime.bigint()).
function historial(evento, payload, extra) {
  if (!listo || !payload || typeof payload !== 'object' || !Array.isArray(payload.messages)) return payload;
  try {
    payload = { ...payload, messages: payload.messages.map(m => (m && Array.isArray(m.reactions) && m.reactions.length
      ? { ...m, reactions: reacciones.expandReactions(m.id, m.reactions) } : m)) };
  } catch (err) { warn('reacciones:', err.message); }
  if (!payload.puenteEmbeds) {
    try { const h = embeds.paraHistorial(payload.messages); if (h) payload = { ...payload, ...h }; } catch (err) { warn('embeds:', err.message); }
  }
  if (evento === 'message-history' && extra) {
    try { medicion.historial(payload, extra.pedido, extra.inicio); } catch { /* solo mide */ }
  }
  if (!payload.puentePrevias) {
    try { const p = previas.previasDe(payload.messages); if (p) payload = { ...payload, puentePrevias: p }; } catch (err) { warn('previas:', err.message); }
  }
  return payload;
}

// Las preferencias de una persona, antes de mandarlas: sin las que fija el tema (tema-fijo.js)
function preferencias(payload) {
  if (!listo || !payload || typeof payload !== 'object') return payload;
  try { return temaFijo.preferencias(payload); } catch (err) { warn('tema fijo:', err.message); return payload; }
}

module.exports = { setup, historial, preferencias };
