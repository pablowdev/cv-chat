// CV Chat: cambiar de canal sin que se note la carga.
//
// Haven vacia la lista de mensajes al cambiar de canal y la vuelve a dibujar cuando llega el historial: en un celular,
// entre un tercio y medio segundo despues, con la pantalla vacia en el medio. Aca:
//
//  - Los ultimos canales que se vieron quedan dibujados (los mismos elementos, sin copiarlos) y al volver se ponen
//    enseguida, abajo de todo, como estaban.
//  - Los canales a los que es probable que se vaya tienen su historial pedido de antemano: los de actividad mas
//    reciente al abrir la app, los que se ven en la lista al abrirla en el celular, y el que esta bajo el mouse o el
//    dedo. Al entrar a uno de esos (aunque nunca se haya entrado) se dibuja al instante con lo pedido.
//  - Cuando llega el historial de verdad, si es lo mismo que ya se ve, no se dibuja de nuevo (nada salta); si cambio,
//    Haven lo dibuja y las fotos que ya se veian pasan directo (estan en la memoria del navegador), sin parpadear: quedan
//    como ya cargadas y el cargador de fotos de Haven (app-media.js, _lazyPump) no las vuelve a pedir.
//
// Solo canales con mensajes (no foros, que se dibujan como lista de temas). Los mensajes directos van cifrados: de
// esos se guarda solo lo dibujado, nunca se piden de antemano. Pedir un historial no lo marca como leido.

const GUARDADOS = 8;                 // canales dibujados que se guardan
const VENCE_DIBUJO_MS = 15 * 60e3;   // lo dibujado de un canal, por 15 minutos
const DATOS_MAX = 40;                // historiales pedidos de antemano que se guardan
const FRESCO_MS = 60e3;              // un historial de hace menos de un minuto no se vuelve a pedir
const VENCE_DATOS_MS = 20 * 60e3;    // uno de hace mas de 20 minutos ya no se usa para dibujar
const AL_ABRIR = 8;                  // cuantos se piden al abrir la app (los de actividad mas reciente)
const EN_LA_LISTA = 12;              // cuantos de la lista, al abrirla en el celular
const SEPARACION_MS = 150;           // entre pedido y pedido
const FOTOS_AL_TOCAR = 8;            // fotos de los ultimos mensajes que se traen al ir a tocar un canal
// Al entrar con lo pedido de antemano se dibujan solo los ultimos (mas de una pantalla; dibujar 80 en un celular frena
// el toque): los anteriores llegan como siempre al subir. Si hay sin leer, desde un poco antes del primero
const AL_INSTANTE = 30;

// Lo que se ve de una tanda de mensajes: si dos tandas dan lo mismo, se ven igual. (Las reacciones de Discord llevan
// un numero de persona inventado que cambia en cada historial: no cuenta.) Lo leido solo importa si hay algo sin leer
// (la linea de "mensajes nuevos").
function firmaDe(messages, lastRead) {
  if (!Array.isArray(messages)) return '';
  const ultimo = messages.length ? messages[messages.length - 1].id : 0;
  let s = (!lastRead || lastRead >= ultimo) ? 'leido' : String(lastRead);
  for (const m of messages) {
    let largo = 0;
    try { largo = JSON.stringify(m).replace(/"user_id":-\d+,?/g, '').length; } catch { largo = -1; }
    s += '|' + (m && m.id) + ':' + largo;
  }
  return s;
}

export default {

// Al abrir la app, los mensajes del canal con que se va a entrar: el ultimo que se vio, si era un canal comun (cv-ventana.js
// lo abre; un mensaje directo o un foro no se piden de antemano). Lo llama app.js apenas crea la conexion, asi es lo
// primero que sale al conectar, sin esperar la lista de canales; lo recibe _setupCambioRapido (el dueño, 10/12/2026:
// "quiero que sea más rápido")
_cvPedirPrimero() {
  try {
    if (window.__cvCambioRapidoApagado || this.currentChannel || !this.socket) return;
    const q = new URLSearchParams(location.search);
    if (q.get('channel') || q.get('invite')) return;
    const ultimo = localStorage.getItem('puente_ultimo_canal');
    if (!ultimo || ultimo !== localStorage.getItem('puente_ultimo_canal_comun') || !/^[\w-]{4,40}$/.test(ultimo)) return;
    // (cvTemprano: si ya no se puede entrar a ese canal, el servidor no avisa nada; el chat abre otro, cv-ventana.js)
    this.socket.emit('get-messages', { code: ultimo, cvTemprano: 1 });
    this._cvPrimero = { code: ultimo, en: Date.now() };
    // Y sus miembros, enseguida (despues, el servidor se queda un rato armando quien esta conectado en cada canal y llegaban
    // tarde): asi estan antes de abrir el canal y los mensajes se dibujan una sola vez. Si no, Haven los dibujaba de nuevo
    // enteros cuando llegaban los miembros, para poner bien las menciones (app-socket-events.js, #5273): un cuarto de
    // segundo mas con el logo y la lista corrida al abrir la app (19/12/2026). Los recibe _setupCambioRapido
    // ('cambio:pedido')
    this.socket.emit('get-channel-members', { code: ultimo });
  } catch { /* sin pedir de antemano */ }
},

// Los historiales livianos (app.js manda auth.cvReacciones y auth.cvMismo; tools/puente/sockets.js historial). Se
// envuelve onevent de la conexion recien creada, asi esto es lo primero que corre con cada paquete, antes que cualquier
// parte del chat (10/12/2026):
// - Las reacciones llegan compactas (reacciones.compactarReacciones): en cvr, por tramos del mismo emoji y en el mismo
//   orden, [emoji, [user_id, username], ..., "username de Discord sin cuenta", ...]. Aca vuelven a ser las de siempre, en
//   reactions ([{ emoji, user_id, username }]; las de Discord sin cuenta con un numero inventado y discord: true, como
//   las armaba el servidor).
// - Cuando el servidor iba a mandar el mismo historial que ya mando (la ultima pagina de un canal, con lo mismo
//   adentro: al abrir la app, lo pedido de antemano y lo que pide el chat despues; o un canal pedido de antemano),
//   manda solo { channelCode, cvMismo: <huella>, lastReadMessageId, pinnedCount }. Aca se pone el que ya llego (se
//   guarda cada uno con su huella, cvHuella) con esos dos datos al dia, y sigue como si hubiera llegado entero. Si no
//   esta (no deberia pasar), se pide entero otra vez (cvCompleto) y ese paquete no sigue.
_cvHistorialesLivianos() {
  const s = this.socket;
  if (!s || s.__cvLiviano || typeof s.onevent !== 'function') return;
  s.__cvLiviano = true;
  const guardados = new Map(); // canal -> { h, texto } (el ultimo historial entero de cada uno, tal como llego)
  const GUARDADOS = 12;        // (el servidor recuerda menos: 10)
  let falso = 0;
  const armar = (cvr) => {
    const out = [];
    for (const tramo of cvr) {
      if (!Array.isArray(tramo) || typeof tramo[0] !== 'string') continue;
      const emoji = tramo[0];
      for (let i = 1; i < tramo.length; i++) {
        const e = tramo[i];
        if (typeof e === 'string') out.push({ emoji, user_id: -(++falso), username: e, discord: true });
        else if (Array.isArray(e)) out.push({ emoji, user_id: e[0], username: e[1] });
      }
    }
    if (falso > 1e9) falso = 0;
    return out;
  };
  const orig = s.onevent;
  const envoltura = function (packet) {
    try {
      const d = packet && packet.data;
      let p = d && (d[0] === 'message-history' || d[0] === 'thread-messages') && d[1];
      // "Es el mismo que ya tenes": el guardado, con lo leido y los fijados al dia
      if (p && d[0] === 'message-history' && typeof p.cvMismo === 'string') {
        const code = String(p.channelCode || '');
        const g = guardados.get(code);
        if (!g || g.h !== p.cvMismo) {
          try { s.emit('get-messages', { code, cvCompleto: 1 }); } catch { /* sin pedir */ }
          return undefined; // (llega entero enseguida)
        }
        const lleno = JSON.parse(g.texto);
        lleno.lastReadMessageId = p.lastReadMessageId;
        if (p.pinnedCount !== undefined) lleno.pinnedCount = p.pinnedCount;
        guardados.delete(code); guardados.set(code, g); // (el mas reciente, al final)
        s.__cvMismos = (s.__cvMismos || 0) + 1; // (cuantos se ahorraron, para medir)
        d[1] = p = lleno;
        // Si otra parte envolvio onevent despues (cv-varios-2.js: las vistas previas que vienen con el historial), ya vio
        // solo el aviso: se manda otra vez desde arriba, ahora entero, para que lo vean todas
        if (s.onevent !== envoltura) return s.onevent(packet);
      } else if (p && d[0] === 'message-history' && typeof p.cvHuella === 'string' && p.channelCode) {
        // Uno entero con su huella: se guarda tal como llego (antes de armar las reacciones)
        const code = String(p.channelCode);
        // (para medir: los que llegaron enteros; el que se vuelve a mandar desde arriba, arriba, tiene la misma huella)
        if ((guardados.get(code) || {}).h !== p.cvHuella) s.__cvEnteros = (s.__cvEnteros || 0) + 1;
        guardados.delete(code);
        guardados.set(code, { h: p.cvHuella, texto: JSON.stringify(p) });
        while (guardados.size > GUARDADOS) guardados.delete(guardados.keys().next().value);
      }
      if (p && Array.isArray(p.messages)) {
        for (const m of p.messages) {
          if (!m || !Array.isArray(m.cvr)) continue;
          let r = [];
          try { r = armar(m.cvr); } catch (err) { console.warn('[CV Chat] reacciones:', err); }
          delete m.cvr;
          m.reactions = r;
        }
      }
    } catch (err) { console.warn('[CV Chat] historiales livianos:', err); }
    return orig.apply(this, arguments);
  };
  s.onevent = envoltura;
},

_setupCambioRapido() {
  if (typeof this.cvAl !== 'function') return;
  const dibujados = new Map(); // codigo -> { frag, en, fotos: Map<direccion, { w, h }>, firma }
  const datos = new Map();     // codigo -> { messages, lastRead, en, firma, sucio }
  const pidiendo = new Map();  // codigo -> cuando se pidio
  if (this._cvPrimero) pidiendo.set(this._cvPrimero.code, this._cvPrimero.en); // (lo pedido al crear la conexion, arriba)
  const cola = [];
  const precargadas = new Set(); // direcciones de fotos ya traidas (completas)
  const caja = () => document.getElementById('messages');
  const canal = (code) => (this.channels || []).find((c) => c && c.code === code);
  const sirve = (code) => { const ch = canal(code); return !!ch && !ch.is_forum; };
  const sePide = (code) => { const ch = canal(code); return !!ch && !ch.is_forum && !ch.is_dm && !!ch.latestMessageId; };
  const absoluta = (u) => { try { return new URL(u, location.href).href; } catch { return u; } };

  // ── Lo que se ve ahora (de lo guardado o de lo pedido): { code, firma } ──
  this._cvVisible = null;

  // ── Pedir de antemano ──
  const fresco = (code) => { const d = datos.get(code); return !!d && !d.sucio && Date.now() - d.en < FRESCO_MS; };
  const encolar = (code, primero) => {
    if (!code || !sePide(code) || code === this.currentChannel || fresco(code) || pidiendo.has(code) || cola.includes(code)) return;
    if (primero) cola.unshift(code); else cola.push(code);
    bombear();
  };
  let bombeando = false;
  const bombear = () => {
    if (bombeando) return;
    bombeando = true;
    const siguiente = () => {
      // (lo pedido hace mas de 8 segundos sin respuesta: se olvida)
      for (const [c, t] of pidiendo) if (Date.now() - t > 8000) pidiendo.delete(c);
      const code = cola.shift();
      if (!code || !this.socket || !this.socket.connected) { bombeando = false; return; }
      if (sePide(code) && code !== this.currentChannel && !fresco(code) && !pidiendo.has(code)) {
        pidiendo.set(code, Date.now());
        try { this.socket.emit('get-messages', this._getMessagesParams ? this._getMessagesParams(code) : { code }); } catch { pidiendo.delete(code); }
      }
      setTimeout(siguiente, SEPARACION_MS);
    };
    siguiente();
  };
  const guardarDatos = (code, messages, lastRead, previas) => {
    if (!sePide(code) || !Array.isArray(messages)) return;
    const antes = datos.get(code);
    if (!previas && antes) previas = antes.previas;
    datos.delete(code);
    // (la firma se calcula recien cuando hace falta: lo pedido de antemano casi no usa el procesador)
    let firma = null;
    datos.set(code, { messages, lastRead, previas: previas || null, en: Date.now(), sucio: false, get firma() { if (firma === null) firma = firmaDe(messages, lastRead); return firma; } });
    while (datos.size > DATOS_MAX) datos.delete(datos.keys().next().value);
  };
  // Traer las fotos de los ultimos mensajes (solo cuando se va a tocar un canal: no gasta datos de mas)
  const traerUna = (direccion) => {
    const u = absoluta(direccion);
    if (!u || precargadas.has(u)) return;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { precargadas.add(u); if (precargadas.size > 400) precargadas.delete(precargadas.values().next().value); };
    img.src = u;
  };
  const traerFotos = (code) => {
    const d = datos.get(code);
    if (!d) return;
    const re = /(?:^|\s)(\/uploads\/[^\s?#]+\.(?:jpe?g|png|gif|webp|avif))(?=\s|$)/gi;
    for (const m of d.messages.slice(-FOTOS_AL_TOCAR)) {
      if (!m || typeof m.content !== 'string') continue;
      let x;
      while ((x = re.exec(m.content))) traerUna(x[1]);
    }
    // Las de las tarjetas de los enlaces de los ultimos mensajes (las que el servidor ya tenia: previas.js)
    if (d.previas && typeof d.previas === 'object') {
      for (const p of Object.values(d.previas).slice(-FOTOS_AL_TOCAR)) {
        for (const src of [p && p.image, p && p.avatar]) {
          if (typeof src !== 'string' || !src) continue;
          try { traerUna(typeof this._proxyMediaUrl === 'function' ? this._proxyMediaUrl(src) : src); } catch { /* sin foto */ }
        }
      }
    }
  };

  // Lo pedido al conectar (el canal con que se entra), si llego antes que la lista de canales: se guarda al abrirlo
  let temprano = null;
  let miembrosTempranos = null; // (los del canal pedido al conectar, _cvPedirPrimero: { code, members })
  const enganchar = () => {
    if (!this.socket || typeof this.socket.on !== 'function') { setTimeout(enganchar, 500); return; }
    // Los miembros del canal pedido al conectar, antes de abrir ningun canal (Haven solo toma los del canal abierto)
    this.socket.on('channel-members', (d) => {
      if (!d || this.currentChannel || !this._cvPrimero || d.channelCode !== this._cvPrimero.code || !Array.isArray(d.members)) return;
      miembrosTempranos = { code: d.channelCode, members: d.members };
    });
    // Los historiales pedidos de antemano (Haven los ignora: no son del canal abierto)
    this.socket.on('message-history', (d) => {
      if (!d || !d.channelCode || !pidiendo.has(d.channelCode)) return;
      pidiendo.delete(d.channelCode);
      if (!(this.channels || []).length) { temprano = { code: d.channelCode, messages: d.messages, lastRead: d.lastReadMessageId, previas: d.puentePrevias }; return; }
      guardarDatos(d.channelCode, d.messages, d.lastReadMessageId, d.puentePrevias);
    });
    // (lo pedido al crear la conexion, _cvPedirPrimero, llega antes que la lista de canales: queda en "temprano" y al abrir
    // ese canal se dibujan enseguida los ultimos, 'cambio:pedido'; lo que pide Haven despues, si es lo mismo, no se vuelve
    // a dibujar)
    // Algo nuevo en un canal guardado: lo guardado sirve igual para dibujar enseguida, pero se vuelve a pedir
    for (const ev of ['new-message', 'message-edited', 'message-deleted', 'reactions-updated', 'message-pinned', 'message-unpinned',
      'messages-moved', 'messages-purged', 'channel-messages-cleared', 'messages-threaded', 'messages-unthreaded']) {
      this.socket.on(ev, (d) => { const c = d && (d.channelCode || d.code); const x = c && datos.get(c); if (x) x.sucio = true; });
    }
  };
  enganchar();

  // Al abrir la app: los de actividad mas reciente
  let abiertos = false;
  const empezo = Date.now();
  const alAbrir = () => {
    if (abiertos) return;
    if (!this.socket || !this.socket.connected || !(this.channels || []).length) { setTimeout(alAbrir, 1000); return; }
    // (primero el canal que se ve: mientras no estan dibujados sus mensajes, pedir otros compite con el, en un celular
    // con poca señal sobre todo; 10/12/2026. Un foro se dibuja como lista de temas. Como mucho se espera 20 segundos)
    const ch = (this.channels || []).find((c) => c.code === this.currentChannel);
    const visto = !this.currentChannel || (ch && ch.is_forum) || !!document.querySelector('#messages [data-msg-id]');
    if (!visto && Date.now() - empezo < 20000) { setTimeout(alAbrir, 500); return; }
    abiertos = true;
    setTimeout(() => {
      const lista = (this.channels || []).filter((c) => sePide(c.code)).sort((a, b) => (b.latestMessageId || 0) - (a.latestMessageId || 0)).slice(0, AL_ABRIR);
      for (const c of lista) encolar(c.code);
    }, 2500);
  };
  setTimeout(alAbrir, 1500);
  // Celular: al abrir la lista de canales, los que se ven en ella
  const body = document.getElementById('app-body');
  if (body) {
    let abierta = body.classList.contains('mobile-sidebar-open');
    new MutationObserver(() => {
      const ahora = body.classList.contains('mobile-sidebar-open');
      if (ahora && !abierta) {
        // (primero los que tienen mensajes sin leer, que son los que mas se tocan; despues en el orden de la lista)
        const sinLeer = (c) => ((this.unreadCounts && this.unreadCounts[c]) || 0) > 0;
        const codes = [...document.querySelectorAll('#channel-list .channel-item[data-code]')].map((el) => el.dataset.code);
        const orden = [...codes.filter(sinLeer), ...codes.filter((c) => !sinLeer(c))].slice(0, EN_LA_LISTA);
        for (const c of orden) encolar(c);
      }
      abierta = ahora;
    }).observe(body, { attributes: true, attributeFilter: ['class'] });
  }
  // El canal bajo el mouse (PC) o el dedo (celular): primero en la cola, y sus fotos
  const intencion = (e) => {
    const it = e.target instanceof Element && e.target.closest('.channel-item[data-code]');
    if (!it) return;
    const code = it.dataset.code;
    encolar(code, true);
    if (datos.has(code)) traerFotos(code);
  };
  document.addEventListener('mouseover', intencion, { passive: true });
  document.addEventListener('pointerdown', intencion, { passive: true, capture: true });
  document.addEventListener('touchstart', intencion, { passive: true, capture: true });

  // (para probar o por si algo falla: window.__cvCambioRapidoApagado = true deja todo como en Haven; y lo que hay
  // guardado, para mirarlo desde la consola)
  const apagado = () => { try { return !!window.__cvCambioRapidoApagado; } catch { return false; } };
  window.__cvCambioRapido = () => ({
    datos: [...datos.entries()].map(([c, d]) => ({ canal: (canal(c) || {}).name || c, mensajes: d.messages.length, hace: Math.round((Date.now() - d.en) / 1000), sucio: d.sucio })),
    dibujados: [...dibujados.keys()].map((c) => (canal(c) || {}).name || c), pidiendo: [...pidiendo.keys()], cola: cola.slice(),
  });

  // ── Cambiar de canal (momentos 'cambio:vaciar' y 'cambio:pedido' de _cambiarCanal, app-channels.js) ──
  // Antes de que Haven vacie la lista: lo dibujado del canal que se deja se guarda (los mismos elementos)
  this.cvAl('cambio:vaciar', (antes, code, box) => {
    if (apagado()) return;
    if (box && antes && code && antes !== code && sirve(antes) && !box.classList.contains('forum-view')
        && box.querySelector('.message, .message-compact')) {
      try {
        const fotos = new Map();
        box.querySelectorAll('img[data-lazy="loaded"]').forEach((i) => {
          const u = i.dataset.lazySrc || i.getAttribute('src');
          if (u && !u.startsWith('data:') && !u.startsWith('blob:')) fotos.set(u, { w: i.dataset.lazyW, h: i.dataset.lazyH });
        });
        // Lo dibujado corresponde a la ultima tanda que dibujo Haven si tiene exactamente esos mensajes (si llegaron
        // otros mientras se miraba, no se sabe: se dibuja de nuevo al volver)
        const ultimos = this._lastRenderedMessages;
        const ids = [...box.querySelectorAll('[data-msg-id]')].map((el) => Number(el.dataset.msgId)).filter(Boolean);
        const mismos = Array.isArray(ultimos) && ultimos.length === new Set(ids).size && ultimos.every((m) => ids.includes(Number(m.id)));
        let firma = mismos ? firmaDe(ultimos, this._lastRenderedReadId) : null;
        let parte = null;
        // (si se dibujaron solo los ultimos de la tanda guardada, vale la firma de la tanda entera)
        const d = datos.get(antes);
        if (mismos && d && Array.isArray(d.messages) && ultimos.length < d.messages.length
            && d.messages.slice(-ultimos.length).every((m, i) => m && ultimos[i] && m.id === ultimos[i].id)) {
          firma = d.firma;
          parte = ultimos;
        }
        const frag = document.createDocumentFragment();
        while (box.firstChild) frag.appendChild(box.firstChild);
        dibujados.delete(antes);
        dibujados.set(antes, { frag, en: Date.now(), fotos, firma, parte });
        while (dibujados.size > GUARDADOS) dibujados.delete(dibujados.keys().next().value);
      } catch (err) {
        console.warn('[CV Chat] cambio rapido: no se guardo el canal', err);
      }
    }
    this._cvVisible = null;
  });
  // El ultimo canal comun que se abrio (para pedirlo al conectar la proxima vez, arriba: un mensaje directo o un foro no
  // se piden de antemano)
  this.cvAl('antes-de-cambiar', (code) => {
    try { if (code && sePide(code)) localStorage.setItem('puente_ultimo_canal_comun', String(code)); } catch { /* sin almacenamiento */ }
  });
  // Haven ya vacio la lista y pidio el canal: lo dibujado de este canal, o si no lo pedido de antemano, enseguida
  this.cvAl('cambio:pedido', (code, box) => {
    if (temprano) { const x = temprano; temprano = null; if (x.code === code) guardarDatos(x.code, x.messages, x.lastRead, x.previas); }
    // (los miembros pedidos al conectar, si son de este canal y todavia no hay: se dibuja con ellos y cuando llegan los de
    // abrir el canal, Haven no dibuja todo de nuevo)
    if (miembrosTempranos) {
      const mt = miembrosTempranos; miembrosTempranos = null;
      if (mt.code === code && (!this.channelMembers || !this.channelMembers.length)) this.channelMembers = mt.members;
    }
    if (apagado()) return;
    if (this.currentChannel === code && box && !box.firstChild) {
      const g = dibujados.get(code);
      if (g) dibujados.delete(code);
      const d = datos.get(code);
      try {
        if (g && Date.now() - g.en < VENCE_DIBUJO_MS) {
          // (si el que se dejo era un foro, la lista todavia tiene su aspecto; al dibujar, _drawMessages se lo saca)
          box.classList.remove('forum-view', 'forum-gallery', 'forum-feed');
          box.appendChild(g.frag);
          this._cvFotosGuardadas = g.fotos;
          box.scrollTop = box.scrollHeight;
          this._cvVisible = { code, firma: g.firma, dibujados: g.parte || null };
        } else if (d && Date.now() - d.en < VENCE_DATOS_MS && sePide(code)) {
          // Los ultimos AL_INSTANTE (o desde un poco antes del primero sin leer, para que se vea la linea de "nuevos")
          const ms = d.messages;
          let desde = Math.max(0, ms.length - AL_INSTANTE);
          if (d.lastRead) {
            const primero = ms.findIndex((m) => m && m.id > d.lastRead);
            if (primero >= 0) desde = Math.min(desde, Math.max(0, primero - 5));
          }
          const dibujados = desde > 0 ? ms.slice(desde) : ms;
          // (tal cual: sin pasar por los momentos de _renderMessages, que son para lo que llega del servidor)
          this._renderMessagesDibujar(dibujados, d.lastRead);
          this._cvVisible = { code, firma: d.firma, dibujados: desde > 0 ? dibujados : null };
        }
      } catch (err) {
        console.warn('[CV Chat] cambio rapido: no se mostro lo guardado', err);
      }
    }
  });

  // ── Dibujar una tanda (momentos '_renderMessages' y '_renderMessages:listo', app-messages.js) ──
  let fotosDespues; // lo que se le pasa a llevarFotos despues de dibujar (undefined: nada)
  this.cvAl('_renderMessages', (messages, lastReadMessageId) => {
    fotosDespues = undefined;
    if (apagado()) return;
    const code = this.currentChannel;
    const visto = this._cvVisible;
    // Una tanda nueva del servidor (el historial del canal abierto; no un salto a un mensaje, ni Haven dibujando otra
    // vez la misma tanda, como cuando llegan los miembros y pinta las menciones: eso se dibuja siempre). Se guarda, y si
    // es lo mismo que ya se ve, no se vuelve a dibujar
    const nueva = Array.isArray(messages) && messages !== this._lastRenderedMessages && !this._jumpTargetId;
    if (nueva) {
      const firma = firmaDe(messages, lastReadMessageId);
      guardarDatos(code, messages, lastReadMessageId);
      if (visto && visto.code === code && visto.firma && visto.firma === firma && caja() && caja().firstChild) {
        // Si se dibujaron solo los ultimos: Haven sigue desde el primero dibujado al subir (pide los anteriores)
        if (visto.dibujados && visto.dibujados.length) {
          this._lastRenderedMessages = visto.dibujados;
          this._lastRenderedReadId = lastReadMessageId;
          this._oldestMsgId = visto.dibujados[0].id;
          this._noMoreHistory = false;
          this._cvFotosGuardadas = null;
          return false; // (no se dibuja)
        }
        this._lastRenderedMessages = messages;
        this._lastRenderedReadId = lastReadMessageId;
        this._cvFotosGuardadas = null;
        return false; // (no se dibuja)
      }
      this._cvVisible = { code, firma };
    } else if (this._jumpTargetId) {
      this._cvVisible = null;
    }
    fotosDespues = this._cvFotosGuardadas || null;
    this._cvFotosGuardadas = null;
  });
  this.cvAl('_renderMessages:listo', () => {
    if (fotosDespues === undefined) return;
    const f = fotosDespues;
    fotosDespues = undefined;
    llevarFotos(f);
  });

  // Despues de dibujar: las fotos que ya se veian (o que se trajeron antes) quedan puestas y como cargadas
  const llevarFotos = (fotos) => {
    try {
      const box = caja();
      if (!box) return;
      box.querySelectorAll('img[data-lazy-src]').forEach((i) => {
        if (i.dataset.lazy) return; // (lo maneja el cargador de Haven)
        const u = i.dataset.lazySrc;
        const f = fotos && fotos.get(u);
        if (!f && !precargadas.has(absoluta(u))) return;
        i.dataset.lazy = 'loaded';
        if (f && f.w) i.dataset.lazyW = f.w;
        if (f && f.h) i.dataset.lazyH = f.h;
        i.src = u;
      });
    } catch (err) {
      console.warn('[CV Chat] cambio rapido: fotos', err);
    }
  };
},

};
