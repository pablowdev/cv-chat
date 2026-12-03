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
const crypto = require('crypto');
const { Adapter } = require('socket.io-adapter');

const DIR = process.env.CV_PUENTE || '/tools/puente';
const modulo = (nombre) => require(path.join(DIR, nombre));

// Arranca el puente y el resto de CV Chat, con la misma base y los mismos sockets que Haven. Va despues de la capa de
// sockets (server.js), igual que antes. Si falla, Haven sigue andando sin CV Chat: el error queda en el registro con
// "[puente] no pudo arrancar" (lo buscan deploy/desplegar.mjs y deploy/armar-imagen.mjs para volver atras solos).
// (sockets.js va antes que el puente: lo que manda a las salas mientras arranca ya pasa por lo que se va anotando)
let vincular = null, sockets = null;
function arrancar({ db, io }) {
  try { sockets = modulo('sockets.js'); } catch (err) { console.error('[puente] sin sockets.js:', err); }
  try {
    modulo('puente.js').start({ db, io });
  } catch (err) {
    console.error('[puente] no pudo arrancar:', err);
  }
  try { vincular = modulo('vincular.js'); } catch (err) { console.error('[puente] sin vincular.js:', err); }
}

// Lo que se manda a una sala (io.to(sala).emit, io.in(sala).emit), justo antes de salir, pasa por lo de CV Chat
// (tools/puente/sockets.js, alCanal): la copia a Discord de los mensajes nuevos, las ediciones, los borrados y las
// reacciones; las reacciones de Discord persona por persona; las vistas previas guardadas de un mensaje nuevo, y la
// campana. Es el adaptador de Socket.IO que server.js le da al servidor de sockets (todo envio a una sala pasa por su
// broadcast). Solo los de una sala y sin excepciones (io.to(sala) / io.in(sala)), como antes. Hasta que arranca el
// puente (o si algo falla), sale tal cual.
class Difusion extends Adapter {
  broadcast(packet, opts) {
    if (sockets && typeof sockets.alCanal === 'function' && packet && packet.type === 2 && Array.isArray(packet.data)
      && typeof packet.data[0] === 'string' && opts && opts.rooms && opts.rooms.size === 1 && !(opts.except && opts.except.size)) {
      try {
        const [sala] = opts.rooms;
        const sale = sockets.alCanal(sala, packet.data[0], packet.data[1]);
        if (sale !== undefined && sale !== packet.data[1]) packet.data = [packet.data[0], sale, ...packet.data.slice(2)];
      } catch (err) { console.warn('[puente] envio a una sala:', err.message); }
    }
    return super.broadcast(packet, opts);
  }
}

// Lo de CV Chat que va antes que todo lo de Haven en cada pedido: /puente/*, el manifiesto y los iconos de la app...
// (vincular.js, atender). Es lo primero que pone server.js en app. Hasta que arranca el puente (o si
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

// Manda la pagina de inicio de sesion ('inicio', /) o la del chat ('app', /app) con lo de CV Chat (vincular.js, pagina):
// login.js o aviso.js, el logo, la pantalla de carga, las tarjetas para compartir... server.js arma la de Haven y la
// manda por aca, con su tipo (Content-Type) y su Cache-Control ya puestos.
// - Se puede abrir adentro de las paginas propias (la ventanita de mensajes de la web, del foro y de CV Hotel) y de
//   ninguna otra: la politica de marcos de CV Chat (vincular.js, marcos), sin X-Frame-Options.
// - La huella (ETag) es la de la pagina ya armada: el navegador que ya tiene exactamente esta recibe un 304 de pocos
//   bytes en vez de los ~450 KB de cada apertura. Solo cuenta la huella (no la fecha: la pagina cambia sin que cambie
//   el archivo).
// Hasta que arranca el puente (o si algo falla), va la de Haven tal cual, con sus encabezados.
function enviarPagina(req, res, cual, html) {
  let armada = null;
  if (vincular && typeof vincular.pagina === 'function') {
    try { armada = vincular.pagina(req, html, cual); } catch (err) { console.warn(`[puente] la pagina (${cual}):`, err.message); }
  }
  if (typeof armada !== 'string') return res.send(Buffer.from(html, 'utf8'));
  try {
    const politica = res.getHeader('Content-Security-Policy');
    if (typeof politica === 'string') res.setHeader('Content-Security-Policy', vincular.marcos(politica));
    res.removeHeader('X-Frame-Options');
  } catch (err) { console.warn(`[puente] la pagina (${cual}), marcos:`, err.message); }
  const cuerpo = Buffer.from(armada, 'utf8');
  const etag = '"' + crypto.createHash('sha1').update(cuerpo).digest('base64url').slice(0, 27) + '"';
  res.setHeader('ETag', etag);
  if (String(req.headers['if-none-match'] || '').split(/\s*,\s*/).some((t) => t.replace(/^W\//, '') === etag)) {
    res.statusCode = 304;
    return res.end();
  }
  res.setHeader('Content-Length', cuerpo.length);
  res.end(cuerpo);
}

// La vista previa de un enlace (src/routes/link-preview.js), con la sesion ya revisada y antes que lo de Haven: las
// tarjetas propias de CV Chat (el Marketplace, el foro, los tuits), las que ya estan guardadas, y los enlaces a mensajes,
// que no llevan tarjeta (vincular.js). Devuelve true si ya se contesto, o el enlace con el que sigue Haven (los de
// fxtwitter y parecidos, como el de x.com). Hasta que arranca el puente (o si algo falla), sigue Haven con el enlace
// como llego.
async function vistaPrevia(req, res, url) {
  if (!vincular || typeof vincular.vistaPrevia !== 'function') return url;
  try {
    const r = await vincular.vistaPrevia(req, res, url);
    return r === true || (typeof r === 'string' && r) ? r : url;
  } catch (err) {
    console.warn('[puente] vista previa:', err.message);
    return res.headersSent ? true : url;
  }
}

// Lo que contesta Haven por un enlace (url: como se pidio) queda guardado para la proxima vez (vincular.js, previas.js)
function vistaPreviaGuardar(url, data) {
  if (!vincular || typeof vincular.vistaPreviaGuardar !== 'function') return;
  try { vincular.vistaPreviaGuardar(url, data); } catch (err) { console.warn('[puente] vista previa (guardar):', err.message); }
}

// Quien puede conectarse (el ultimo io.use de src/socketHandlers/index.js, despues de la sesion): lo que revisa CV
// Chat (tools/puente/sockets.js): la llave de la pagina de CV Chat (las apps de Haven y otras no entran). next(error)
// no deja conectarse. Hasta que arranca el puente, entra como en Haven.
function conexion(socket, next) {
  if (!sockets || typeof sockets.conexion !== 'function') return next();
  sockets.conexion(socket, next);
}

// Lo que llega por el socket, despues de lo de Haven y antes de sus manejadores (el ultimo socket.use de
// src/socketHandlers/index.js): lo que revisa CV Chat (tools/puente/sockets.js), como los permisos de los canales de
// Discord, los nombres reservados, las solicitudes de mensajes o el buscador. Llama a next para que siga a Haven, o no,
// y el pedido no llega. Hasta que arranca el puente, todo sigue derecho a Haven.
function paquete(socket, packet, next) {
  if (!sockets || typeof sockets.paquete !== 'function') return next();
  sockets.paquete(socket, packet, next);
}

// Lo que encontro el buscador (src/socketHandlers/messages.js, search-messages), antes de mandarlo: CV Chat lo anota
// para sus estadisticas (sockets.js). No cambia lo que se manda.
function resultadosBusqueda(socket, payload) {
  if (!sockets || typeof sockets.resultadosBusqueda !== 'function') return;
  try { sockets.resultadosBusqueda(socket, payload); } catch (err) { console.warn('[puente] buscador:', err.message); }
}

// El historial de un canal ('message-history', src/socketHandlers/messages.js) o de un hilo ('thread-messages'), antes
// de mandarlo, con lo de CV Chat (tools/puente/sockets.js): las reacciones de Discord persona por persona, sus embeds y
// las vistas previas ya guardadas de los enlaces. extra (el de un canal): el pedido y cuando se empezo a atender, para
// medirlo. Hasta que arranca el puente (o si algo falla), va el de Haven tal cual.
function historial(evento, payload, extra) {
  if (!sockets || typeof sockets.historial !== 'function') return payload;
  try { return sockets.historial(evento, payload, extra) || payload; } catch (err) { console.warn('[puente] historial:', err.message); return payload; }
}

// Las preferencias de una persona ('preferences', src/socketHandlers/users.js), antes de mandarlas: sin las que fija
// el tema de CV Chat (sockets.js). Hasta que arranca el puente, las de Haven tal cual.
function preferencias(payload) {
  if (!sockets || typeof sockets.preferencias !== 'function') return payload;
  try { return sockets.preferencias(payload) || payload; } catch (err) { console.warn('[puente] preferencias:', err.message); return payload; }
}

// Un invitado que se fue (src/socketHandlers/index.js: 5 segundos despues de su ultima conexion, si no volvio): CV Chat
// le da un rato para volver, y lo borra si no vuelve (tools/puente/invitados.js). true si CV Chat se ocupa; false (todavia
// no arranco, o algo fallo): lo borra Haven, como siempre.
function invitadoSeFue(id) {
  try { return modulo('invitados.js').seFue(id) === true; } catch (err) {
    if (err.code !== 'MODULE_NOT_FOUND') console.warn('[puente] invitados:', err.message);
    return false;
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

module.exports = { arrancar, http, antesDeEntrar, antesDeRegistrar, sesionNueva, enviarPagina, vistaPrevia, vistaPreviaGuardar, conexion, paquete, resultadosBusqueda, historial, preferencias, Difusion, invitadoSeFue, nombre, direccion, sinAvisoSolicitudes, DIR };
