// Lo de CV Chat en los sockets de Haven (parte del puente). Haven lo llama (por src/cvchat.js):
//  - Lo que llega, antes de sus manejadores (paquete: el ultimo socket.use de haven/src/socketHandlers/index.js): las
//    revisiones de cada modulo (entrante), en el orden en que se anotan al arrancar el puente.
//  - Lo que manda, desde sus manejadores, cada uno en su lugar, antes de mandar: el historial de un canal
//    ('message-history') o de un hilo ('thread-messages'), las preferencias de una persona ('preferences') y lo que
//    encontro el buscador ('search-results').
// Hasta el 2/12/2026 cada modulo se enganchaba solo a cada conexion (socket.use, y reemplazando socket.emit). Hasta que
// termina setup (o si algo falla), va lo de Haven, tal cual.

const reacciones = require('./reacciones.js');
const embeds = require('./embeds.js');
const previas = require('./previas.js');
const medicion = require('./medicion.js');
const temaFijo = require('./tema-fijo.js');

let warn = (...a) => console.warn('[puente]', ...a);
let listo = false;

// Va al final del arranque del puente (puente.js, start), cuando los modulos de aca ya estan listos
function setup(ctx) {
  ({ warn } = ctx);
  listo = true;
}

// ── Quien puede conectarse ──
// Despues de lo de Haven (cuantas conexiones por minuto, las IP bloqueadas y la sesion) y antes de que la conexion se
// abra: el ultimo io.use de haven/src/socketHandlers/index.js, por src/cvchat.js. Cada modulo anota su revision al
// arrancar, donde antes ponia su io.use, y van en ese orden: la llave de la pagina de CV Chat (llave.js) y las apps
// de Haven (vincular.js). revisar(socket, next): como un io.use: next() deja pasar a la siguiente; next(error) no deja
// conectarse (el mensaje le llega a la app).
const admisiones = [];
function admision(nombre, revisar) {
  admisiones.push({ nombre, revisar });
}
function conexion(socket, next) {
  let i = 0;
  const seguir = (err) => {
    if (err) return next(err);
    if (i >= admisiones.length) return next();
    const { nombre, revisar } = admisiones[i++];
    let siguio = false;
    const siguiente = (e) => { if (siguio) return; siguio = true; seguir(e); };
    try { revisar(socket, siguiente); } catch (e) { warn(`${nombre}:`, e.message); siguiente(); }
  };
  seguir();
}

// ── Lo que llega ──
// Cada modulo anota su revision al arrancar (en su setup, donde antes ponia su socket.use), y van en ese orden:
// accesos (unirse por codigo, permisos de Discord), identidad, medidas, cvclub, leidos, solicitudes, escribiendo,
// tema fijo, buscar y puente (mensajes directos, avisos en la PC, canales y borrados). revisar(socket, paquete, next):
// como un socket.use: llama a next para que siga (a la revision siguiente y despues a Haven), o no, y el pedido no
// llega a Haven.
const entrantes = [];
function entrante(nombre, revisar) {
  entrantes.push({ nombre, revisar });
}
function paquete(socket, packet, next) {
  let i = 0;
  const seguir = () => {
    if (i >= entrantes.length) return next();
    const { nombre, revisar } = entrantes[i++];
    let siguio = false;
    const siguiente = () => { if (siguio) return; siguio = true; seguir(); };
    try { revisar(socket, packet, siguiente); } catch (err) { warn(`${nombre}:`, err.message); siguiente(); }
  };
  seguir();
}

// ── Lo que Haven manda a una sala ──
// io.to(sala).emit e io.in(sala).emit, justo antes de salir (el adaptador de Socket.IO de Haven: src/cvchat.js,
// Difusion). Cada modulo anota lo suyo al arrancar, donde antes reemplazaba io.to e io.in: campana, previas y puente.
// Corren al reves de como se anotaron, como antes (el ultimo envolvia a los anteriores): primero puente (la copia a
// Discord de lo nuevo, lo editado, lo borrado y las reacciones, y las reacciones de Discord persona por persona),
// despues previas (las vistas previas guardadas de un mensaje nuevo) y al final campana (menciones y respuestas).
// procesar(sala, evento, payload) devuelve lo que sale: el mismo objeto, u otro con lo agregado.
const difusiones = [];
function difusion(nombre, procesar) {
  difusiones.push({ nombre, procesar });
}
function alCanal(sala, evento, payload) {
  for (let i = difusiones.length - 1; i >= 0; i--) {
    const { nombre, procesar } = difusiones[i];
    try { const r = procesar(sala, evento, payload); if (r !== undefined) payload = r; } catch (err) { warn(`${nombre}:`, err.message); }
  }
  return payload;
}

// Lo que encontro el buscador del chat, antes de mandarlo: se anota para la busqueda que se pidio (medidas.js)
function resultadosBusqueda(socket, payload) {
  try { require('./medidas.js').resultados(socket, payload); } catch (err) { warn('medidas:', err.message); }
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
  // 5. Al final, para las apps que las entienden (app.js manda auth.cvReacciones; extra.socket): las reacciones compactas
  // (reacciones.compactarReacciones), en cvr en vez de reactions. cv-cambio-rapido.js las vuelve a armar igual antes de
  // que las vea el chat. Las demas, como siempre
  const sk = extra && extra.socket;
  if (sk && sk.handshake && sk.handshake.auth && sk.handshake.auth.cvReacciones === 1) {
    try {
      payload = { ...payload, messages: payload.messages.map((m) => {
        if (!m || !Array.isArray(m.reactions) || !m.reactions.length) return m;
        const cvr = reacciones.compactarReacciones(m.reactions);
        if (!cvr) return m;
        const { reactions, ...resto } = m; // eslint-disable-line no-unused-vars
        return { ...resto, cvr };
      }) };
    } catch (err) { warn('reacciones compactas:', err.message); }
  }
  // 6. El mismo historial que esa app ya tiene (app.js manda auth.cvMismo): la ultima pagina de un canal, pedida como
  // siempre, con lo mismo adentro. En vez de mandarlo otra vez va { channelCode, cvMismo: <huella>, lastReadMessageId,
  // pinnedCount } y la app pone el que ya tiene (cv-cambio-rapido.js _cvHistorialesLivianos). Pasa al abrir la app (lo
  // pedido de antemano y lo que pide el chat despues son el mismo: ~33 KB comprimidos menos) y al volver a un canal
  // pedido de antemano. Los enteros van con su huella (cvHuella); cvCompleto: la app no lo tenia, va entero. Se recuerdan
  // los ultimos 10 canales de cada conexion (la app guarda 12)
  const pe = extra && extra.pedido;
  if (evento === 'message-history' && sk && sk.handshake && sk.handshake.auth && sk.handshake.auth.cvMismo === 1 && payload.channelCode
    && pe && typeof pe === 'object' && pe.before == null && pe.after == null && pe.around == null && pe.limit == null && pe.sort == null && pe.tags == null) {
    try {
      const { lastReadMessageId, pinnedCount, cvHuella, ...resto } = payload; // eslint-disable-line no-unused-vars
      const h = require('crypto').createHash('sha1').update(JSON.stringify(resto)).digest('base64url').slice(0, 22);
      const mapa = sk.__cvHistoriales || (sk.__cvHistoriales = new Map());
      const code = String(payload.channelCode);
      const ya = mapa.get(code) === h;
      mapa.delete(code);
      mapa.set(code, h);
      while (mapa.size > 10) mapa.delete(mapa.keys().next().value);
      if (ya && !pe.cvCompleto) return { channelCode: code, cvMismo: h, lastReadMessageId, ...(pinnedCount !== undefined ? { pinnedCount } : {}) };
      payload = { ...payload, cvHuella: h };
    } catch (err) { warn('historial mismo:', err.message); }
  }
  return payload;
}

// Las preferencias de una persona, antes de mandarlas: sin las que fija el tema (tema-fijo.js)
function preferencias(payload) {
  if (!listo || !payload || typeof payload !== 'object') return payload;
  try { return temaFijo.preferencias(payload); } catch (err) { warn('tema fijo:', err.message); return payload; }
}

module.exports = { setup, admision, conexion, entrante, paquete, difusion, alCanal, resultadosBusqueda, historial, preferencias };
