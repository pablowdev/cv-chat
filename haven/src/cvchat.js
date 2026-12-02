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

// Iniciar sesion (src/auth.js, /login, antes que lo de Haven): el usuario como esta guardado, sin espacios de mas, sin
// importar mayusculas (si hay una sola cuenta asi) o por su email confirmado (vincular.js). Si no aparece, queda lo
// escrito y Haven contesta lo de siempre.
function antesDeEntrar(req, res, next) {
  if (vincular && typeof vincular.usuarioParaEntrar === 'function' && req.body && typeof req.body.username === 'string') {
    try { req.body.username = vincular.usuarioParaEntrar(req.body.username); } catch (err) { console.warn('[puente] iniciar sesion (usuario):', err.message); }
  }
  next();
}

// Crearse una cuenta (src/auth.js, /register, antes que lo de Haven): el email es obligatorio y no se puede usar el
// nombre de otra persona (vincular.js). Lo que no va, con su error y sin llegar a Haven.
function antesDeRegistrar(req, res, next) {
  let problema = null;
  if (vincular && typeof vincular.antesDeRegistrar === 'function') {
    try { problema = vincular.antesDeRegistrar(req); } catch (err) { console.warn('[puente] crear la cuenta:', err.message); }
  }
  if (problema) return res.status(400).set('Cache-Control', 'no-store').json({ error: problema });
  next();
}

// Una sesion nueva (src/auth.js): 'entrar' (usuario y contraseña), 'app' (el codigo de la app de codigos) o 'registro'
// (la cuenta nueva). Devuelve lo que se contesta: en un dispositivo nuevo, en vez de la sesion, el paso del codigo que
// llega por email; si no, la sesion, con el dispositivo recordado y, en la cuenta nueva, su email guardado (vincular.js,
// dospasos.js). Si algo falla, va la sesion como la armo Haven.
async function sesionNueva(req, res, como, cuerpo) {
  if (!vincular || typeof vincular.sesionNueva !== 'function') return cuerpo;
  try {
    return (await vincular.sesionNueva(req, res, como, cuerpo)) || cuerpo;
  } catch (err) {
    console.warn('[puente] dos pasos:', err.message);
    return cuerpo;
  }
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

module.exports = { arrancar, http, antesDeEntrar, antesDeRegistrar, sesionNueva, nombre, direccion, sinAvisoSolicitudes, DIR };
