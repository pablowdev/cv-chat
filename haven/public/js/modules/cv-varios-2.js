// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Tiempo de uso (uso.js): cada 5 segundos, si la pestaña esta a la vista y la persona la uso en los
// ultimos 2 minutos, se suma a lo que tiene abierto (un canal, los privados, un juego, el Marketplace,
// el foro...). Cada minuto se manda el total; nada de lo que se escribe o se lee. Una visita nueva es
// volver despues de 30 minutos sin usarlo.
cvTemprano('tiempo-de-uso', function () {
  if (window.__puenteUso) return;
  window.__puenteUso = true;
  const TICK = 5000, QUIETO = 120000, PAUSA = 30 * 60000;
  let ultimoInput = Date.now(), suma = {}, visitas = 0;
  const marcar = () => { ultimoInput = Date.now(); };
  // Los juegos en iframe (WORGS) avisan por aca: esos eventos no salen del iframe
  window.__puenteUsoActivo = marcar;
  for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll']) window.addEventListener(ev, marcar, { passive: true, capture: true });
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  function seccion() {
    try {
      if (window.name === 'cv-ventana') return 'dm';
      if (window.puenteForo && window.puenteForo.abierto()) return 'foro';
      if (window.puenteMercado && window.puenteMercado.abierto()) return 'mercado';
      if (window.puenteJuegos && window.puenteJuegos.abierto()) return 'j:' + (window.puenteJuegos.juego ? window.puenteJuegos.juego() : 'juegos');
      if (document.getElementById('puente-miembros')) return 'miembros';
      const app = window.app;
      const ch = app && app.currentChannel && (app.channels || []).find(c => c && c.code === app.currentChannel);
      if (ch) return ch.is_dm || ch.is_group || ch.is_self_dm ? 'dm' : 'c:' + ch.id;
    } catch { /* sigue */ }
    return 'otros';
  }
  function tick() {
    if (document.visibilityState !== 'visible' || Date.now() - ultimoInput > QUIETO || !token()) return;
    let ult = 0;
    try { ult = Number(localStorage.getItem('puente_uso_ult')) || 0; localStorage.setItem('puente_uso_ult', String(Date.now())); } catch { /* sin almacenamiento */ }
    if (Date.now() - ult > PAUSA) visitas++;
    const s = seccion();
    suma[s] = (suma[s] || 0) + TICK / 1000;
  }
  function mandar() {
    const tk = token();
    if (!tk || (!Object.keys(suma).length && !visitas)) return;
    // (desde la app de Android: cual, para la pestaña App del panel; tester-play.js)
    let app;
    try { if (window.__puentePlataforma === 'android-app') app = sessionStorage.getItem('puente_app_play') ? 'play' : 'apk'; } catch { /* sin almacenamiento */ }
    // (y si es el navegador de un celular Android: candidato a tester de la app)
    const disp = !app && /Android/i.test(navigator.userAgent) && window.__puentePlataforma === 'celular-web' ? 'android-web' : undefined;
    const body = JSON.stringify({ s: suma, v: visitas, a: app, d: disp });
    suma = {}; visitas = 0;
    try { fetch('/puente/api/uso', { method: 'POST', keepalive: true, headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body }).catch(() => {}); } catch { /* la proxima */ }
  }
  setInterval(tick, TICK);
  setInterval(mandar, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') mandar(); });
  window.addEventListener('pagehide', mandar);
});

// Cuando el navegador autocompleta un campo (Chrome, los gestores de contraseñas) manda "teclas" sin
// tecla (e.key vacio): Haven y otros lectores hacen e.key.length y tiran un error. Antes de que les
// llegue (en window, en captura, va primero) se les pone una tecla vacia; no se frena nada
cvTemprano('autocompletar', function () {
  if (window.__puenteTeclaVacia) return;
  window.__puenteTeclaVacia = true;
  const arreglar = (e) => { if (typeof e.key !== 'string') { try { Object.defineProperty(e, 'key', { value: '', configurable: true }); } catch { /* no se pudo */ } } };
  for (const t of ['keydown', 'keyup', 'keypress']) window.addEventListener(t, arreglar, true);
});

// Errores y velocidad (medidas.js): los errores de JavaScript que aparecen en CV Chat (como mucho 5 por
// apertura, sin los de extensiones del navegador) y cuanto tarda en abrir hasta tener los canales, por
// dispositivo. Y si se toco una notificacion con CV Chat abierto.
cvTemprano('medidas', function () {
  if (window.__puenteMedir || window.name === 'cv-ventana') return;
  window.__puenteMedir = true;
  // (siempre en castellano: con este nombre se juntan las medidas en Admin → Estadísticas)
  const NOMBRES = { 'android-app': 'App de Android', 'pc-app': 'App de PC', 'iphone-app': 'App de iPhone', 'celular-web': 'Navegador del celular', 'pc-web': 'Navegador de PC' };
  const dv = () => NOMBRES[window.__puentePlataforma] || (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ? 'Navegador del celular' : 'Navegador de PC');
  const medir = (x) => { try { navigator.sendBeacon('/puente/api/medir', JSON.stringify(Object.assign({ dv: dv() }, x))); } catch { /* sin beacon */ } };
  let errores = 0;
  const ignorar = /ResizeObserver loop|^Script error\.?$|chrome-extension:|moz-extension:|safari-extension:/i;
  function anotar(m, f, l) {
    m = String(m || '').slice(0, 300);
    if (!m || ignorar.test(m) || ignorar.test(String(f || '')) || ++errores > 5) return;
    medir({ t: 'error', m, f: String(f || ''), l: l || 0 });
  }
  window.addEventListener('error', (e) => { if (e && e.message) anotar(e.message, e.filename, e.lineno); });
  // De una promesa: el archivo y la linea salen de la pila. Si la pila no pasa por ningun archivo de la
  // pagina, es de algo que el navegador mete (una extension, un traductor) y no se anota
  window.addEventListener('unhandledrejection', (e) => {
    const r = e && e.reason;
    const lugar = r && r.stack ? String(r.stack).match(/(https?:\/\/[^\s)]+?):(\d+):\d+/) : null;
    if (!lugar) return;
    anotar(r && r.message ? r.message : typeof r === 'string' ? r : '', lugar[1], Number(lugar[2]) || 0);
  });
  // Cuanto tardo en abrir: desde que se pidio la pagina hasta que aparecen los canales
  const t0 = Date.now();
  (function esperar() {
    const app = window.app;
    if (app && app.channels && app.channels.length) {
      if (document.visibilityState === 'visible') medir({ t: 'carga', ms: Math.round(performance.now()) });
      return;
    }
    if (Date.now() - t0 < 60000) setTimeout(esperar, 250);
  })();
  try { if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.type === 'push-notification-click') medir({ t: 'notif' }); }); } catch { /* sin service worker */ }
});

// El enlace de cada canal: un botoncito arriba a la derecha (como el del Marketplace) que copia la
// direccion del canal (/app?channel=<codigo>, con su vista previa: vistas.js); en el celular abre
// "Compartir". Solo en los canales, no en los mensajes directos ni los grupos.
cvTemprano('enlace-del-canal', function () {
  if (window.name === 'cv-ventana') return;
  const mobile = () => matchMedia('(max-width: 768px)').matches;
  const byId = (id) => document.getElementById(id);
  const toast = (t, k) => { try { window.app && window.app._showToast && window.app._showToast(t, k || 'info'); } catch { /* sin aviso */ } };
  const ENLACE = 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7a5 5 0 0 0 0 10h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1ZM8 13h8v-2H8v2Zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4a5 5 0 0 0 0-10Z';
  const st = document.createElement('style');
  st.textContent = '#puente-enlace-canal{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;width:2rem;height:2rem;margin:0 .25rem;padding:0;border:0;border-radius:50%;background:transparent;color:#b5bac1;cursor:pointer}'
    + '#puente-enlace-canal:hover{color:#fff;background:#2e2d32}#puente-enlace-canal[hidden]{display:none!important}'
    + '@media (max-width:768px){#puente-enlace-canal{width:2.75rem;height:2.75rem;margin:0}#puente-enlace-canal:active{background:#2e2d32}}';
  document.head.appendChild(st);
  const canal = () => {
    const app = window.app;
    const ch = app && app.currentChannel && (app.channels || []).find(c => c && c.code === app.currentChannel);
    return ch && !ch.is_dm && !ch.is_group && !ch.is_self_dm ? ch : null;
  };
  function copiar() {
    const ch = canal();
    if (!ch) return;
    const url = location.origin + '/app?channel=' + encodeURIComponent(ch.code);
    if (navigator.share && mobile()) { navigator.share({ title: '#' + ch.name, url }).catch(() => {}); return; }
    const listo = () => toast(L('Enlace de #' + ch.name + ' copiado: pegalo donde quieras', `#${ch.name} link copied: paste it anywhere you like`), 'success');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(listo, () => cvCopiarAMano(url));
    else cvCopiarAMano(url);
  }
  function poner() {
    const cab = document.querySelector('header.channel-header');
    if (!cab) return;
    let b = byId('puente-enlace-canal');
    if (!b) {
      b = document.createElement('button');
      b.id = 'puente-enlace-canal'; b.type = 'button';
      b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="' + ENLACE + '"/></svg>';
      b.addEventListener('click', (e) => { e.stopPropagation(); copiar(); });
    }
    b.title = mobile() ? L('Compartir el canal', 'Share the channel') : L('Copiar el enlace del canal', 'Copy the channel link'); b.setAttribute('aria-label', b.title);
    // En el celular, al lado de la lupa; en la PC, antes del buscador
    // (en la PC, antes del boton de Miembros, que va justo antes del buscador: asi ninguno se mueve en cada vuelta)
    const antes = mobile() ? (byId('puente-lupa') || byId('mobile-users-btn')) : (byId('puente-cab-miembros') || byId('search-container'));
    if (antes && antes.parentElement === cab) { if (b.nextSibling !== antes) cab.insertBefore(b, antes); }
    else if (b.parentElement !== cab) cab.appendChild(b);
    b.hidden = !canal();
    if (!mobile()) ponerMiembros(cab);
  }
  // En la PC, el boton de Miembros en la cabecera, entre el enlace y el buscador (el dueño, 5/12/2026: la flechita de
  // Haven flotaba encima del buscador y de la columna de la derecha; ahora no se ve). Abre y cierra la columna como ella
  const MIEMBROS = 'M16 11a3 3 0 1 0-3-3 3 3 0 0 0 3 3Zm-8 0a3 3 0 1 0-3-3 3 3 0 0 0 3 3Zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5C15 14.17 10.33 13 8 13Zm8 0c-.29 0-.62.02-.97.05A4.22 4.22 0 0 1 17 16.5V19h6v-2.5c0-2.33-4.67-3.5-7-3.5Z';
  function ponerMiembros(cab) {
    let m = byId('puente-cab-miembros');
    if (!m) {
      m = document.createElement('button'); m.id = 'puente-cab-miembros'; m.type = 'button';
      m.title = L('Miembros', 'Members'); m.setAttribute('aria-label', L('Mostrar u ocultar los miembros', 'Show or hide the members'));
      m.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="' + MIEMBROS + '"/></svg>';
      m.addEventListener('click', (e) => { e.stopPropagation(); const t = byId('sidebar-toggle-btn'); if (t) t.click(); });
    }
    const busca = byId('search-container');
    if (busca && busca.parentElement === cab) { if (m.nextSibling !== busca) cab.insertBefore(m, busca); }
    else if (m.parentElement !== cab) cab.appendChild(m);
  }
  setInterval(poner, 1500);
  addEventListener('resize', poner);
});

// Las tarjetas de los enlaces, al instante (previas.js): las que el servidor ya tiene llegan junto
// con los mensajes y se ponen en la memoria de Haven antes de que los dibuje, asi la tarjeta sale
// con el mensaje (antes Haven las pedia despues, de a una). Con su imagen ya bajada, para los
// mensajes de abajo. Y el enlace que se esta escribiendo se pide antes de mandarlo.
cvTemprano('tarjetas-al-instante', function () {
  const EVENTOS = new Set(['message-history', 'thread-messages', 'new-message', 'new-thread-message']);
  const URL_RE = /https?:\/\/[^\s<>()"'`]+/g;
  const imagenes = new Set();
  function precargar(app, d) {
    for (const src of [d.image, d.avatar]) {
      if (typeof src !== 'string' || !src || imagenes.has(src)) continue;
      imagenes.add(src);
      try { const p = typeof app._proxyMediaUrl === 'function' ? app._proxyMediaUrl(src) : src; if (p) new Image().src = p; } catch { /* sin imagen */ }
    }
  }
  // conFotos: tambien se bajan sus imagenes (no en los historiales que se piden de antemano, de canales que no se estan
  // viendo: cv-cambio-rapido.js; ahi sus imagenes recien al entrar)
  function poner(app, previas, conFotos = true) {
    if (!previas || typeof previas !== 'object') return;
    if (!app._linkPreviewCache) app._linkPreviewCache = new Map();
    const ahora = Date.now();
    const todas = Object.entries(previas);
    todas.forEach(([url, data], i) => {
      if (!data || typeof data !== 'object' || typeof url !== 'string') return;
      app._linkPreviewCache.set(url, { data, ts: ahora });
      if (conFotos && i >= todas.length - 8 && !(!data.title && !data.description && !data.text)) precargar(app, data); // las de los ultimos mensajes, que son los que se ven
    });
  }
  function enganchar() {
    const app = window.app, s = app && app.socket;
    if (!s || s.__puentePrevias || typeof s.onevent !== 'function') return;
    s.__puentePrevias = true;
    const orig = s.onevent;
    s.onevent = function (packet) {
      try {
        const d = packet && packet.data, p = d && EVENTOS.has(d[0]) && d[1];
        const ajeno = !!(p && d[0] === 'message-history' && p.channelCode && app.currentChannel && p.channelCode !== app.currentChannel);
        if (p && p.puentePrevias) poner(app, p.puentePrevias, !ajeno);
        if (p && (p.puenteEmbeds || p.puenteSinEmbed) && window.puenteEmbedsDatos) window.puenteEmbedsDatos(p.puenteEmbeds, p.puenteSinEmbed); // los de Discord (embeds.js)
      } catch (err) { console.warn('[puente] previas:', err); }
      return orig.apply(this, arguments);
    };
  }
  // Lo que se escribe: cada enlace se pide una vez, medio segundo despues de dejar de escribir
  const pedidos = new Set();
  let timer = null;
  function pedir(texto) {
    const app = window.app;
    if (!app || typeof app._linkPreviewData !== 'function') return;
    for (let u of String(texto || '').match(URL_RE) || []) {
      u = u.replace(/[.,;:!?*_~|>\]]+$/, '');
      try { u = new URL(u).href; } catch { continue; }
      if (pedidos.has(u) || u.startsWith(location.origin) || /\.(jpe?g|png|gif|webp)(\?|$)/i.test(u)) continue;
      if (typeof app._extractYouTubeVideoId === 'function' && app._extractYouTubeVideoId(u)) continue;
      if (pedidos.size > 300) pedidos.clear();
      pedidos.add(u);
      app._linkPreviewData(u).then((d) => { if (d) precargar(app, d); }).catch(() => {});
    }
  }
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLTextAreaElement) || !t.matches('#message-input, #thread-input') || t.value.indexOf('http') < 0) return;
    clearTimeout(timer);
    timer = setTimeout(() => pedir(t.value), 500);
  }, true);
  enganchar();
  setInterval(enganchar, 1000);
});

// Lo que se estaba escribiendo en cada canal (puente-borradores): al irse a otro canal y volver, sigue
// en el cuadro, como en Discord. Se guarda en este navegador (tambien si se cierra la app), por cuenta;
// se borra al mandarlo. Mientras se edita un mensaje, el cuadro tiene ese mensaje: no es un borrador.
// Las fotos y archivos que se estaban por mandar (pegados o elegidos) tambien quedan en su canal: Haven
// vaciaba la cola al cambiar de canal. Esos quedan mientras la app esta abierta (no se guardan en el navegador)
cvTemprano('borradores', function () {
  const MAX = 60, DIAS = 14;
  const quien = () => { try { return String(JSON.parse(localStorage.getItem('haven_user') || '{}').id || ''); } catch { return ''; } };
  const clave = () => 'puente_borradores_' + quien();
  let todos = null;
  function leer() {
    if (todos) return todos;
    try { todos = JSON.parse(localStorage.getItem(clave()) || '{}') || {}; } catch { todos = {}; }
    const vence = Date.now() - DIAS * 864e5;
    for (const k of Object.keys(todos)) if (!todos[k] || !todos[k].t || todos[k].at < vence) delete todos[k];
    return todos;
  }
  function escribir() {
    const b = leer(), ks = Object.keys(b);
    if (ks.length > MAX) ks.sort((x, y) => b[x].at - b[y].at).slice(0, ks.length - MAX).forEach(k => delete b[k]);
    try { localStorage.setItem(clave(), JSON.stringify(b)); } catch { /* sin lugar: queda en memoria */ }
  }
  const caja = () => document.getElementById('message-input');
  const adjuntos = new Map(); // canal -> { imagenes, archivos } que quedaron sin mandar
  const editando = () => !!document.querySelector('#messages .editing[data-msg-id], #messages [data-msg-id].editing');
  function anotar(canal, texto) {
    if (!canal || editando()) return;
    // (lo que escribió el chat y nadie tocó, cv-saludo.js, tampoco es un borrador)
    const b = leer(), t = texto === window.app?._textoPuesto ? '' : String(texto || '');
    if (t.trim()) b[canal] = { t: t.slice(0, 4000), at: Date.now() };
    else if (b[canal]) delete b[canal];
    else return;
    escribir();
  }
  const ahora = () => { const app = window.app, i = caja(); if (app && i) anotar(app.currentChannel, i.value); };
  // Poner el texto en el cuadro sin avisar "escribiendo..." al canal
  function poner(app, i, texto) {
    if (i.value === texto) return;
    app.lastTypingEmit = Date.now();
    i.value = texto;
    i.dispatchEvent(new Event('input', { bubbles: true }));
    try { i.setSelectionRange(texto.length, texto.length); } catch { /* nada */ }
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app.switchChannel !== 'function' || !caja() || !app.socket) { if (++tries < 120) setTimeout(wait, 500); return; }
    let escrito = 0;
    document.addEventListener('input', (e) => {
      if (e.target !== caja() || !e.isTrusted) return;
      escrito = Date.now();
      anotar(app.currentChannel, e.target.value);
    }, true);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') ahora(); });
    addEventListener('pagehide', ahora);
    // Lo mande: ya no es un borrador
    app.socket.on('new-message', (d) => {
      const i = caja(), m = d && d.message;
      if (!i || !m || !app.user || m.user_id !== app.user.id || d.channelCode !== app.currentChannel) return;
      anotar(d.channelCode, i.value);
    });
    // Al cambiar de canal (momentos de cv-base.js): antes, lo del canal que se deja (el texto y lo que se iba a mandar);
    // despues, lo del canal nuevo
    let saliendo = null; // { antes, cola }
    cvAl('antes-de-cambiar', function (code) {
      const antes = this.currentChannel, i = caja();
      if (i && antes && antes !== code) anotar(antes, i.value);
      const cola = antes && antes !== code ? { imagenes: [...(this._imageQueue || [])], archivos: [...(this._fileQueue || [])] } : null;
      saliendo = { antes, cola };
    });
    cvAl('cambio', function (code, anterior, r) {
      const { antes, cola } = saliendo || { antes: anterior, cola: null };
      saliendo = null;
      if (!code || antes === code) return;
      // (Haven vacia la de imagenes al empezar a cambiar, antes de esperar nada)
      try {
        if (cola) { if (cola.imagenes.length || cola.archivos.length) adjuntos.set(antes, cola); else adjuntos.delete(antes); }
        const vuelve = adjuntos.get(code);
        adjuntos.delete(code);
        this._imageQueue = vuelve ? vuelve.imagenes : [];
        this._fileQueue = vuelve ? vuelve.archivos : [];
        this._activeAttachment = vuelve ? [...vuelve.imagenes, ...vuelve.archivos].pop() || null : null;
        if (cola || vuelve) this._renderImageQueue();
      } catch (err) { console.warn('[puente] adjuntos:', err); }
      const desde = Date.now();
      // El del canal nuevo (o vacio), despues de lo que haga Haven al cambiar; si ya se empezo a escribir, no se pisa
      const restaurar = () => {
        const x = caja();
        if (!x || this.currentChannel !== code || escrito > desde || editando()) return;
        const b = leer()[code];
        poner(this, x, b ? b.t : '');
      };
      setTimeout(restaurar, 0);
      Promise.resolve(r).finally(() => setTimeout(restaurar, 50));
    });
    // Al abrir la app, el del canal que queda abierto
    setTimeout(() => {
      const i = caja(), b = app.currentChannel && leer()[app.currentChannel];
      if (i && b && !i.value && escrito === 0) poner(app, i, b.t);
    }, 1500);
  })();
  // ── Franja azul "N mensajes nuevos desde las HH:MM" (como la de Discord) ──
  // Aparece arriba del canal cuando Haven pone la linea "Mensajes nuevos" al abrirlo. Tocarla lleva a esa
  // linea; la X la cierra; se va sola al bajar hasta el final o al cambiar de canal. (Haven ya marca leido
  // el canal al abrirlo, asi que cerrarla no tiene que avisar nada al servidor.)
  (function franjaNuevos() {
    let franja = null, divisor = null, bajo = false;
    const fecha = (s) => {
      if (!s) return null;
      let t = String(s);
      if (/^\d{4}-\d\d-\d\d \d/.test(t)) t = t.replace(' ', 'T');
      if (!/[zZ]|[+-]\d\d:?\d\d$/.test(t)) t += 'Z';
      const d = new Date(t);
      return isNaN(d) ? null : d;
    };
    const hora = (d) => d.toLocaleTimeString(L('es-AR', 'en-GB'), { hour: '2-digit', minute: '2-digit', hour12: false });
    function desde(d) {
      if (!d) return '';
      const hoy = new Date(), ayer = new Date(); ayer.setDate(hoy.getDate() - 1);
      const mismo = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
      if (mismo(d, hoy)) return L(' desde las ' + hora(d), ` since ${hora(d)}`);
      if (mismo(d, ayer)) return L(' desde ayer a las ' + hora(d), ` since yesterday at ${hora(d)}`);
      return L(' desde el ' + d.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' }) + ' a las ' + hora(d), ` since ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'numeric' })} at ${hora(d)}`);
    }
    function sacar() { if (franja) franja.remove(); franja = null; divisor = null; bajo = false; }
    function poner(div) {
      sacar();
      const lista = document.getElementById('messages');
      const area = lista && lista.parentElement;
      if (!area) return;
      const msgs = [];
      for (let x = div.nextElementSibling; x; x = x.nextElementSibling) {
        if (x.dataset && x.dataset.msgId && x.dataset.type !== 'welcome' && x.dataset.type !== 'notice') msgs.push(x);
      }
      if (!msgs.length) return;
      const n = msgs.length;
      divisor = div;
      franja = document.createElement('div');
      franja.id = 'puente-franja-nuevos';
      const ir = document.createElement('button');
      ir.type = 'button'; ir.className = 'puente-franja-ir';
      ir.textContent = n + (n === 1 ? L(' mensaje nuevo', ' new message') : L(' mensajes nuevos', ' new messages')) + desde(fecha(msgs[0].dataset.time));
      ir.addEventListener('click', () => { if (divisor && divisor.isConnected) divisor.scrollIntoView({ block: 'start', behavior: cvDesplazamiento() }); });
      const x = document.createElement('button');
      x.type = 'button'; x.className = 'puente-franja-x'; x.setAttribute('aria-label', L('Cerrar', 'Close'));
      x.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z"/></svg>';
      x.addEventListener('click', sacar);
      franja.append(ir, x);
      area.appendChild(franja);
    }
    (function esperar(n) {
      const lista = document.getElementById('messages');
      if (!lista) { if (n < 240) setTimeout(() => esperar(n + 1), 500); return; }
      // (una linea que ya se mostro no la vuelve a poner: la que vuelve con lo guardado de un canal que ya se vio,
      // cv-cambio-rapido.js, es de mensajes que ya se leyeron)
      const vistas = new WeakSet();
      new MutationObserver(() => {
        const div = document.getElementById('new-messages-divider');
        if (div && div !== divisor) { if (!vistas.has(div)) { vistas.add(div); setTimeout(() => { if (div.isConnected) poner(div); }, 50); } }
        else if (!div && franja) sacar();
      }).observe(lista, { childList: true });
      // Se va sola cuando bajas hasta el ultimo mensaje (despues de haberte movido: si entra todo en pantalla, queda)
      const alFinal = () => lista.scrollHeight - lista.scrollTop - lista.clientHeight < 40;
      lista.addEventListener('scroll', () => {
        if (!franja) return;
        if (!alFinal()) bajo = true;
        else if (bajo) sacar();
      }, { passive: true });
      // ...y si ya estas en el ultimo mensaje y queres seguir bajando (con el dedo, la ruedita o las teclas), tambien:
      // ahi la lista ya no se mueve y no hay scroll que lo avise (antes habia que subir y volver a bajar)
      lista.addEventListener('wheel', (e) => { if (franja && e.deltaY > 0 && alFinal()) sacar(); }, { passive: true });
      let dedoY = null;
      lista.addEventListener('touchstart', (e) => { dedoY = e.touches.length === 1 ? e.touches[0].clientY : null; }, { passive: true });
      lista.addEventListener('touchmove', (e) => {
        if (!franja || dedoY === null || e.touches.length !== 1) return;
        if (dedoY - e.touches[0].clientY > 24 && alFinal()) { dedoY = null; sacar(); }
      }, { passive: true });
      lista.addEventListener('touchend', () => { dedoY = null; }, { passive: true });
      lista.addEventListener('touchcancel', () => { dedoY = null; }, { passive: true });
      document.addEventListener('keydown', (e) => {
        if (!franja || (e.key !== 'End' && e.key !== 'PageDown')) return;
        const t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        if (alFinal()) sacar();
      }, true);
    })(0);
  })();
});
