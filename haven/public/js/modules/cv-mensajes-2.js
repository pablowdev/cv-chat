// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Reacciones: cuando cambia la cantidad, el numero se mueve como en Discord. Si sube, el que estaba
// se va para arriba y el nuevo entra desde abajo; si baja, al reves. Solo cuando cambia en vivo
// (Haven redibuja la fila de reacciones del mensaje), no al cargar los mensajes. El numero queda
// como texto del boton igual que antes; el viejo es solo un dibujo (::before) mientras se mueve.
cvTemprano('numero-de-reacciones', function () {
  let t = 0;
  const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // El texto con el numero del boton (despues del emoji)
  const textoNumero = (b) => [...b.childNodes].reverse().find((n) => n.nodeType === 3 && /\d/.test(n.nodeValue));
  const cantidad = (b) => { const n = b.querySelector(':scope > .puente-rc') || textoNumero(b); const m = n && /\d+/.exec(n.textContent); return m ? +m[0] : 0; };
  function mover(b, antes) {
    const ahora = cantidad(b);
    if (ahora === antes || b.querySelector(':scope > .puente-rc')) return;
    const tx = textoNumero(b);
    if (!tx) return;
    const m = /^(\s*)(\d+)(\s*)$/.exec(tx.nodeValue);
    if (!m) return;
    const rc = document.createElement('span');
    rc.className = 'puente-rc ' + (ahora > antes ? 'puente-rc-sube' : 'puente-rc-baja');
    if (antes > 0) rc.dataset.antes = String(antes);
    const num = document.createElement('span');
    num.textContent = m[2];
    rc.appendChild(num);
    tx.nodeValue = m[1];
    tx.after(rc);
    if (m[3]) rc.after(document.createTextNode(m[3]));
    num.addEventListener('animationend', () => rc.classList.remove('puente-rc-sube', 'puente-rc-baja'), { once: true });
  }
  (function enganchar() {
    const app = window.app;
    if (!app || typeof app._updateMessageReactions !== 'function') { if (++t < 120) setTimeout(enganchar, 1000); return; }
    const original = app._updateMessageReactions;
    app._updateMessageReactions = function (messageId) {
      let antes = null;
      if (!quieto()) {
        try {
          antes = new Map();
          for (const el of document.querySelectorAll(`[data-msg-id="${messageId}"]`)) {
            const c = new Map(); antes.set(el, c);
            for (const b of el.querySelectorAll('.reactions-row .reaction-badge')) c.set(b.dataset.emoji, cantidad(b));
          }
        } catch { antes = null; }
      }
      const r = original.apply(this, arguments);
      // Haven pone la fila de reacciones pegada al texto; las vistas previas de CV Chat (citas de mensajes y temas
      // del foro) van ahi mismo, asi que la reaccion nueva quedaba arriba de la cita. Va debajo, como al abrir el canal.
      try {
        for (const el of document.querySelectorAll(`[data-msg-id="${messageId}"]`)) {
          const fila = el.querySelector('.reactions-row');
          if (!fila) continue;
          let ult = null;
          for (let n = fila.nextElementSibling; n && n.classList.contains('puente-vista-chat'); n = n.nextElementSibling) ult = n;
          if (ult) ult.after(fila);
        }
      } catch { /* queda donde la puso Haven */ }
      // Despues de que se separa el emoji del numero (splitReaction, mas arriba)
      if (antes) setTimeout(() => {
        for (const [el, c] of antes) {
          if (!el.isConnected) continue;
          for (const b of el.querySelectorAll('.reactions-row .reaction-badge')) {
            try { mover(b, c.has(b.dataset.emoji) ? c.get(b.dataset.emoji) : 0); } catch { /* queda sin animar */ }
          }
        }
      }, 0);
      return r;
    };
  })();
});

// Lo que se escribe queda como se escribio, como en Discord: una linea de solo guiones o guiones
// bajos (Haven la volvia una raya casi invisible y el mensaje parecia vacio) y los asteriscos
// sueltos, separados por espacios (Haven los tomaba como negrita o cursiva y se comia varios:
// "**********" quedaba mas corto). Se cambian por unos caracteres que Haven no toca y se
// devuelven al final. (puente-texto-tal-cual)
cvTemprano('guiones', function () {
  let t = 0;
  const AST = '\uE000', GUION = '\uE001', BAJO = '\uE002';
  const proteger = (str) => str
    .replace(/^([ \t]*)(-{3,}|_{3,})([ \t]*)$/gm, (m, a, r, b) => a + (r[0] === '-' ? GUION : BAJO).repeat(r.length) + b)
    .replace(/(^|\s)(\*+)(?=\s|$)/g, (m, a, r) => a + AST.repeat(r.length));
  const devolver = (html) => html.replace(/\uE000/g, '*').replace(/\uE001/g, '-').replace(/\uE002/g, '_');
  (function enganchar() {
    const app = window.app;
    if (!app || typeof app._formatContent !== 'function') { if (++t < 120) setTimeout(enganchar, 500); return; }
    const original = app._formatContent;
    app._formatContent = function (str) {
      if (typeof str !== 'string' || /[\uE000-\uE002]/.test(str) || !/[-_*]/.test(str)) return original.apply(this, arguments);
      const p = proteger(str);
      if (p === str) return original.apply(this, arguments);
      // (desde Haven 4.31 hay un segundo parametro, { e2e }: va igual)
      const out = original.call(this, p, ...Array.prototype.slice.call(arguments, 1));
      return typeof out === 'string' ? devolver(out) : out;
    };
  })();
});

// Editar un mensaje en el celu como en Discord: el texto pasa al mismo cuadro de escribir, arriba
// aparece "Editando mensaje" con una X para cancelar, el mensaje se marca en el chat y el cambio se
// guarda con el mismo boton de enviar. Por dentro sigue siendo la edicion de Haven (la abre en el
// mensaje, escondida, y al enviar le pasa el texto y aprieta su Guardar), asi que guarda igual que
// siempre: mensajes cifrados, fotos que van juntas, borrar si queda vacio. Lo que se estaba
// escribiendo antes vuelve al terminar. Solo en el chat principal; en hilos y en la ventanita de
// mensajes directos sigue como estaba. (puente-editando)
cvTemprano('editar-celu', function () {
  if (!matchMedia('(pointer: coarse)').matches) return;
  let t = 0, ed = null;
  const root = document.documentElement;
  function barra() {
    let b = document.getElementById('puente-editando');
    if (b) return b;
    const rb = document.getElementById('reply-bar');
    if (!rb) return null;
    b = document.createElement('div');
    b.id = 'puente-editando';
    b.className = 'reply-bar puente-editando-bar';
    b.style.display = 'none';
    b.innerHTML = '<span class="reply-bar-text">Editando mensaje</span><button type="button" class="reply-bar-close puente-editando-x" aria-label="Cancelar la edición" title="Cancelar">&times;</button>';
    b.querySelector('button').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); cancelar(); });
    rb.after(b);
    return b;
  }
  const input = () => document.getElementById('message-input');
  function poner(v) {
    const i = input();
    if (!i) return;
    i.value = v;
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }
  // Se termino (guardada, cancelada, el mensaje se redibujo o se cambio de canal)
  function terminar(restaurar) {
    if (!ed) return;
    const e = ed; ed = null;
    try { e.obs.disconnect(); } catch { /* nada */ }
    e.msgEl.classList.remove('puente-editando-msg');
    root.classList.remove('puente-editando');
    const b = document.getElementById('puente-editando');
    if (b) b.style.display = 'none';
    if (restaurar && window.app && window.app.currentChannel === e.canal) poner(e.borrador);
  }
  function cancelar() {
    if (!ed) return;
    const e = ed;
    const btn = e.msgEl.querySelector('.edit-cancel-btn');
    terminar(true);
    if (btn) btn.click();
  }
  function guardar() {
    const e = ed;
    const ta = e.msgEl.querySelector('textarea.edit-textarea');
    const btn = e.msgEl.querySelector('.edit-save-btn');
    const i = input();
    if (!ta || !btn || !i) { terminar(true); return; }
    ta.value = i.value;
    terminar(true);
    btn.click();
  }
  (function enganchar() {
    const app = window.app;
    if (!app || typeof app._startEditMessage !== 'function' || typeof app._sendMessage !== 'function' || !input() || !document.getElementById('reply-bar')) { if (++t < 120) setTimeout(enganchar, 1000); return; }
    const empezar = app._startEditMessage;
    app._startEditMessage = function (msgEl) {
      const enChat = msgEl && msgEl.closest && msgEl.closest('#messages');
      if (!enChat || msgEl.classList.contains('editing')) return empezar.apply(this, arguments);
      if (ed) cancelar();
      const contentEl = msgEl.querySelector('.message-content');
      const antes = contentEl ? contentEl.innerHTML : '';
      const r = empezar.apply(this, arguments);
      const ta = msgEl.querySelector('textarea.edit-textarea');
      if (!ta || !msgEl.classList.contains('editing') || !barra()) return r; // Haven no la abrio (mensaje protegido)
      // Mientras tanto el mensaje se sigue viendo como era (Haven lo vuelve a dibujar al terminar)
      const vista = document.createElement('div');
      vista.className = 'puente-editando-vista';
      vista.innerHTML = antes;
      contentEl.insertBefore(vista, contentEl.firstChild);
      if (this._activeEditTextarea === ta) this._activeEditTextarea = null; // los emojis van al cuadro de abajo
      const i = input();
      ed = { msgEl, canal: this.currentChannel, borrador: i.value, obs: new MutationObserver(() => { if (ed && (!msgEl.isConnected || !msgEl.classList.contains('editing'))) terminar(false); }) };
      ed.obs.observe(msgEl, { attributes: true, attributeFilter: ['class'] });
      ed.obs.observe(msgEl.parentNode || document.body, { childList: true });
      msgEl.classList.add('puente-editando-msg');
      root.classList.add('puente-editando');
      document.getElementById('puente-editando').style.display = '';
      poner(ta.value);
      try { ta.blur(); } catch { /* nada */ }
      i.focus();
      try { i.setSelectionRange(i.value.length, i.value.length); } catch { /* nada */ }
      // El mensaje que se edita queda a la vista (la barra de arriba del cuadro achica el chat)
      const verlo = () => {
        const sc = document.getElementById('messages');
        if (!sc || !msgEl.isConnected) return;
        const r1 = msgEl.getBoundingClientRect(), r2 = sc.getBoundingClientRect();
        if (r1.bottom > r2.bottom) sc.scrollTop += r1.bottom - r2.bottom + 8;
        else if (r1.top < r2.top) sc.scrollTop -= r2.top - r1.top + 8;
      };
      requestAnimationFrame(verlo); setTimeout(verlo, 350); // y otra vez cuando sube el teclado
      return r;
    };
    const enviar = app._sendMessage;
    app._sendMessage = function () {
      if (ed) {
        if (ed.msgEl.isConnected && ed.msgEl.classList.contains('editing') && this.currentChannel === ed.canal) { guardar(); return; }
        terminar(false);
      }
      return enviar.apply(this, arguments);
    };
    // Otro canal: la edicion se deja (como en Discord), sin pisar lo que haya en el cuadro del otro canal
    // (momento 'antes-de-cambiar', cv-base.js)
    cvAl('antes-de-cambiar', () => {
      if (ed) { const e = ed; terminar(false); const btn = e.msgEl.querySelector('.edit-cancel-btn'); if (btn) btn.click(); if (input()) poner(e.borrador); }
    });
  })();
});

// Mensajes directos ordenados como en Discord: arriba la conversacion con el ultimo mensaje,
// mandado o recibido. Haven tiene ese orden ("recientes") pero viene apagado y sin datos (nunca
// sabe cuando fue el ultimo mensaje): la fecha la da leidos.js al conectarse y despues se pone al
// dia con cada mensaje que llega. Si alguien eligio orden alfabetico en Haven, se respeta.
// (puente-dm-recientes)
cvTemprano('dms-ordenados', function () {
  let t = 0, timer = null;
  const modo = () => { try { return localStorage.getItem('haven_dm_sort_mode'); } catch { return null; } };
  const recientes = () => { try { if (modo() !== 'alpha') localStorage.setItem('haven_dm_sort_mode', 'recent'); } catch { /* sin almacenamiento */ } };
  const dms = () => (window.app && Array.isArray(window.app.channels) ? window.app.channels.filter((c) => c && c.is_dm) : []);
  // Primero el que tiene el ultimo mensaje (lo que mira Haven para ordenar)
  const primero = () => dms().reduce((a, c) => (!a || (c.last_activity || 0) > (a.last_activity || 0) ? c : a), null);
  const MEMORIA = 'puente_dm_ultimos';
  let memoria = {};
  try { memoria = JSON.parse(localStorage.getItem(MEMORIA) || '{}') || {}; } catch { memoria = {}; }
  let guardarT = null;
  const anotar = (code, ms) => {
    if (!code || !ms || (memoria[code] || 0) >= ms) return;
    memoria[code] = ms;
    clearTimeout(guardarT);
    guardarT = setTimeout(() => { try { localStorage.setItem(MEMORIA, JSON.stringify(memoria)); } catch { /* sin almacenamiento */ } }, 1000);
  };
  // Lo que ya se sabe, antes de que Haven dibuje
  const completar = () => { for (const c of dms()) { const m = memoria[c.code]; if (m && m > (c.last_activity || 0)) c.last_activity = m; else if (c.last_activity) anotar(c.code, c.last_activity); } };
  const redibujar = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { try { recientes(); window.app._renderChannels(); } catch (err) { console.warn('[puente] orden de los MD:', err); } }, 150);
  };
  function pedir() {
    const app = window.app, so = app && app.socket;
    if (!so || !so.connected) return;
    so.emit('puente-dm-recientes', {}, (r) => {
      if (!r || !r.dms) return;
      let cambio = false;
      for (const c of dms()) {
        const v = r.dms[c.code];
        if (v) anotar(c.code, v);
        if (v && v > (c.last_activity || 0)) { c.last_activity = v; cambio = true; }
      }
      if (cambio) redibujar();
      setTimeout(() => { const l = document.getElementById('dm-list'); if (l) l.classList.add('puente-ordenada'); }, cambio ? 200 : 0);
    });
  }
  (function enganchar() {
    const app = window.app, so = app && app.socket;
    if (!so || typeof app._renderChannels !== 'function' || !Array.isArray(app.channels)) { if (++t < 120) setTimeout(enganchar, 1000); return; }
    recientes();
    // Cada vez que Haven redibuja la lista, ordena por recientes (salvo que se haya elegido alfabetico)
    const dibujar = app._renderChannels;
    // Si Haven volvio a traer la lista de canales, las fechas se perdieron: se piden de nuevo
    let pedido = 0;
    app._renderChannels = function () {
      recientes();
      completar();
      const l = dms();
      if (l.length && !l.some((c) => c.last_activity) && Date.now() - pedido > 5000) { pedido = Date.now(); setTimeout(pedir, 300); }
      return dibujar.apply(this, arguments);
    };
    // Con lo recordado, ya en el orden bueno (sin esperar a las fechas del servidor); la lista se muestra
    // recien ordenada (vincular.js la tiene oculta hasta ahi, o hasta 3 s)
    const mostrar = () => { const l = document.getElementById('dm-list'); if (l) l.classList.add('puente-ordenada'); };
    if (Object.keys(memoria).length && dms().length) { completar(); try { app._renderChannels(); } catch (err) { console.warn('[puente] orden de los MD:', err); } mostrar(); }
    so.on('new-message', (d) => {
      const c = d && dms().find((x) => x.code === d.channelCode);
      if (!c || (d.message && d.message.thread_id)) return;
      const antes = primero();
      c.last_activity = Date.now();
      anotar(c.code, c.last_activity);
      if (antes !== c) redibujar();
    });
    so.on('dm-opened', (d) => {
      const c = d && dms().find((x) => x.code === d.code);
      if (c && !c.last_activity) { c.last_activity = Date.now(); anotar(c.code, c.last_activity); redibujar(); }
    });
    so.on('connect', () => setTimeout(pedir, 1500));
    setTimeout(pedir, 1500);
  })();
});

// Telefonos plegables (Galaxy Z Fold y otros): si se abre CV Chat con la pantalla grande y despues
// se cierra el telefono, Chrome a veces se queda con el ancho de la pantalla grande y achica todo
// para que entre (se ve la version de PC en chiquito). Cuando la pagina quedo mas ancha que la
// pantalla, o achicada, se le vuelve a pasar a Chrome el ancho de la pantalla para que la acomode,
// como si se abriera de nuevo. Una ventana nunca es mas ancha que la pantalla, y CV Chat no deja
// alejar el zoom, asi que en cualquier otro caso no hace nada. (puente-plegable)
cvTemprano('plegables', function () {
  if (!/Android/i.test(navigator.userAgent)) return;
  const meta = document.querySelector('meta[name="viewport"]');
  if (!meta) return;
  const base = meta.getAttribute('content') || 'width=device-width, initial-scale=1';
  let ocupado = false, ultimo = 0;
  function revisar() {
    if (ocupado || document.hidden) return;
    const vv = window.visualViewport;
    const pantalla = Math.round((screen && screen.width) || 0);
    const ancha = pantalla > 0 && window.innerWidth > pantalla + 8;
    const achicada = !!vv && vv.scale > 0 && vv.scale < 0.95;
    if (!ancha && !achicada) return;
    if (Date.now() - ultimo < 1000) return; // una vez por segundo como mucho
    ultimo = Date.now();
    ocupado = true;
    const ancho = pantalla > 0 ? pantalla : 'device-width';
    meta.setAttribute('content', base.replace(/width=device-width/, 'width=' + ancho).replace(/initial-scale=[\d.]+/, 'initial-scale=1') +
      (/minimum-scale/.test(base) ? '' : ', minimum-scale=1'));
    requestAnimationFrame(() => requestAnimationFrame(() => {
      meta.setAttribute('content', base);
      ocupado = false;
      setTimeout(revisar, 400);
    }));
  }
  const luego = (ms) => () => setTimeout(revisar, ms);
  addEventListener('resize', luego(150));
  if (window.visualViewport) visualViewport.addEventListener('resize', luego(150));
  if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', luego(300));
  document.addEventListener('visibilitychange', luego(300));
  setInterval(revisar, 2000); // por si Chrome no avisa del cambio
  setTimeout(revisar, 1000);
});

// En la PC (el navegador o la app de la PC, en Windows, Mac o Linux): nunca el cartel del sistema,
// con su ruido. Alcanza con los sonidos de CV Chat. Sin carteles de mensajes ni de llamadas, y sin
// notificaciones del servidor: la suscripcion de esta PC se borra y no se vuelve a pedir (el
// servidor tampoco la acepta, puente.js). En el celular, todo sigue igual.
// (puente-sin-avisos-pc)
cvTemprano('notificaciones-pc', function () {
  const ua = navigator.userAgent;
  const tablet = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1; // iPad que dice ser Mac
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua) || tablet) return;
  // Ningun cartel del sistema: ni los de Haven (mensajes, llamadas) ni los de nadie
  if (window.Notification) {
    const N = window.Notification;
    const Mudo = function () { return { close() {}, addEventListener() {}, removeEventListener() {} }; };
    Object.defineProperty(Mudo, 'permission', { get: () => N.permission });
    Mudo.requestPermission = () => Promise.resolve(N.permission);
    try { window.Notification = Mudo; } catch { /* sigue con lo de abajo */ }
  }
  // Sin la seccion de notificaciones push en Ajustes
  const st = document.createElement('style');
  st.textContent = '#section-push{display:none!important}';
  document.head.appendChild(st);
  let t = 0;
  function borrar() {
    const app = window.app, so = app && app.socket;
    if (!so || !so.connected || !navigator.serviceWorker) return;
    navigator.serviceWorker.getRegistration()
      .then((r) => (r ? r.pushManager.getSubscription() : null))
      .then((sub) => {
        if (!sub) return;
        so.emit('push-unsubscribe', { endpoint: sub.endpoint });
        sub.unsubscribe().catch(() => {});
        if (app._pushSubscription) app._pushSubscription = null;
      })
      .catch(() => {});
  }
  (function enganchar() {
    const app = window.app, so = app && app.socket;
    if (!so || typeof app._fireNativeNotification !== 'function') { if (++t < 120) setTimeout(enganchar, 1000); return; }
    app._fireNativeNotification = function () {}; // el sonido ya sono antes (notifications.play)
    app._subscribePush = async function () {
      const tg = document.getElementById('push-notif-enabled'); if (tg) tg.checked = false;
    };
    if (window.havenDesktop && typeof window.havenDesktop.notify === 'function') { try { window.havenDesktop.notify = () => {}; } catch { /* solo lectura */ } }
    so.on('connect', () => setTimeout(borrar, 1500));
    setTimeout(borrar, 1500);
  })();
});

// Cuenta unica (cuenta.js): la sesion del chat vale tambien para la web y el foro
// (una cookie de todo el dominio). Si se entro desde la web o el foro (?volver= en
// el inicio, login.js), se vuelve ahi. "Salir" sale tambien de la web y del foro.
cvTemprano('cuenta-unica', function () {
  const ss = {
    get: k => { try { return sessionStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* */ } },
    del: k => { try { sessionStorage.removeItem(k); } catch { /* */ } },
  };
  let tok = null;
  try { tok = localStorage.getItem('haven_token'); } catch { return; }
  if (!tok) return;
  // Se salio desde la web o el foro despues de entrar al chat: sale tambien del chat
  const salio = document.cookie.match(/(?:^|;\s*)cv_salio=(\d+)/);
  if (salio) {
    let iat = 0;
    try { iat = JSON.parse(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).iat || 0; } catch { /* sin fecha */ }
    if (iat && iat < Number(salio[1])) {
      ['haven_token', 'haven_user', 'haven_sync_key'].forEach(k => { try { localStorage.removeItem(k); } catch { /* */ } });
      location.replace('/');
      return;
    }
  }
  const volver = ss.get('puente_volver');
  fetch('/puente/api/cuenta/sesion', { method: 'POST', headers: { Authorization: 'Bearer ' + tok } }).catch(() => {}).then(() => {
    if (volver) { ss.del('puente_volver'); location.replace(volver); }
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('#logout-btn')) ss.set('puente_salio', '1');
  }, true);
});
