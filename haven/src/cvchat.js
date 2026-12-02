'use strict';

/**
 * CV Chat adentro de este servidor.
 *
 * Lo propio de CV Chat (el puente con Discord, las cuentas, las monedas, los juegos...) esta en tools/puente del
 * repositorio cv-chat, montado en el contenedor en /tools/puente (CV_PUENTE, para otra carpeta). Hasta la unificacion
 * (etapa 2, diciembre de 2026) se enganchaba a Haven desde afuera, con NODE_OPTIONS=--require y reemplazando funciones
 * de Haven mientras cargaban. Ahora Haven lo llama directamente desde aca: cada lugar del codigo de Haven que llama a
 * CV Chat dice "CV Chat:" en un comentario.
 */

const path = require('path');

const DIR = process.env.CV_PUENTE || '/tools/puente';
const modulo = (nombre) => require(path.join(DIR, nombre));

// Arranca el puente y el resto de CV Chat, con la misma base y los mismos sockets que Haven. Va despues de la capa de
// sockets (server.js), igual que antes. Si falla, Haven sigue andando sin CV Chat: el error queda en el registro con
// "[puente] no pudo arrancar" (lo buscan deploy/desplegar.mjs y deploy/armar-imagen.mjs para volver atras solos).
let vincular = null;
function arrancar({ db, io }) {
  try {
    modulo('puente.js').start({ db, io });
  } catch (err) {
    console.error('[puente] no pudo arrancar:', err);
  }
  try { vincular = modulo('vincular.js'); } catch (err) { console.error('[puente] sin vincular.js:', err); }
}

// Lo de CV Chat que va antes que todo lo de Haven en cada pedido: /puente/*, el aviso en /app, el inicio de sesion, las
// vistas previas... (vincular.js, atender). Es lo primero que pone server.js en app. Hasta que arranca el puente (o si
// no arranco), todo sigue derecho a Haven; tambien con un vincular.js de antes del 2/12/2026, que se enganchaba solo.
function http(req, res, next) {
  if (!vincular || typeof vincular.atender !== 'function') return next();
  vincular.atender(req, res, next);
}

// El nombre de la app (el del servidor, o PUENTE_TITULO), para lo que se ve afuera del chat (la app de codigos...).
// null hasta que arranca el puente.
function nombre() {
  try { return vincular && typeof vincular.appName === 'function' ? vincular.appName() : null; } catch { return null; }
}

// La direccion completa de algo del chat (con PUBLIC_URL), o null si no esta configurada
function direccion(ruta) {
  const base = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  return base ? base + ruta : null;
}

// Notificaciones al telefono: a quien tiene una solicitud de mensaje sin aceptar (o bloqueo al que escribe) no le llega
// nada por esa conversacion (solicitudes.js). Se suman a los que Haven ya deja afuera (src/pushMutes.js).
function sinAvisoSolicitudes(db, channelId, senderUserId) {
  try { return modulo('solicitudes.js').sinAviso(db, channelId, senderUserId); } catch { return []; }
}

module.exports = { arrancar, http, nombre, direccion, sinAvisoSolicitudes, DIR };
