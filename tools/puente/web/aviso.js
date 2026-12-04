// Pantallas tactiles: Enter del teclado del celular hace un salto de linea, como
// en la app de Discord; el mensaje se manda con el boton de enviar. Vale para el
// cuadro de escribir, los hilos, los mensajes directos y al editar un mensaje.
// Si esta abierta una lista de sugerencias (@, #, :, /) con una marcada, Enter la elige.
// (puente-enter-salto)
(function () {
  'use strict';
  if (!matchMedia('(pointer: coarse)').matches) return;
  const BOXES = '#message-input, #thread-input, #dm-pip-input, textarea.edit-textarea';
  const LISTS = ['mention-dropdown', 'channel-dropdown', 'emoji-dropdown', 'slash-dropdown', 'persona-dropdown', 'ferry-dropdown'];
  const listOpen = () => LISTS.some(id => { const d = document.getElementById(id); return d && d.style.display !== 'none' && d.getClientRects().length > 0 && !!d.querySelector('.active'); });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const t = e.target;
    if (!(t instanceof HTMLTextAreaElement) || !t.matches(BOXES)) return;
    if (listOpen()) return;
    // Que no lo vea Haven (que lo manda): el navegador escribe el salto de linea solo
    e.stopImmediatePropagation();
  }, true);
})();

// El buscador de GIFs decia siempre "Buscar en GIPHY..." (texto fijo de Haven),
// aunque los GIFs salgan de KLIPY. Ahora dice el mismo que la linea de abajo
// ("Powered by KLIPY"), que Haven actualiza con cada busqueda. (puente-gif-texto)
(function () {
  'use strict';
  const LABELS = { klipy: 'KLIPY', giphy: 'GIPHY', tenor: 'Tenor' };
  function setPlaceholder(text) {
    const input = document.getElementById('gif-search-input');
    if (!input) return;
    input.removeAttribute('data-i18n-placeholder'); // si no, Haven le vuelve a poner el texto fijo
    input.placeholder = text;
  }
  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._setGifFooter !== 'function' || !document.getElementById('gif-search-input')) { if (++tries < 120) setTimeout(wait, 500); return; }
    setPlaceholder('Buscar GIFs...');
    const orig = app._setGifFooter;
    app._setGifFooter = function (provider) {
      const r = orig.apply(this, arguments);
      try { if (LABELS[provider]) setPlaceholder('Buscar en ' + LABELS[provider] + '...'); } catch { /* queda el texto anterior */ }
      return r;
    };
  })();
})();

// Enlaces a mensajes, como en Discord (puente-enlaces-mensajes):
//  - "Copiar enlace del mensaje" en el menu del mensaje (PC y celular), en todos
//    los canales (el de Haven solo aparece en los publicos). Es el enlace de
//    Haven (/app?channel=...&message=...), mas &thread= si esta en un hilo.
//  - Tocar un enlace a un mensaje o canal, de CV Chat o de Discord, lo abre aca
//    mismo, en el mensaje (tambien dentro de un hilo), sin recargar. Nunca abre
//    Discord: si el mensaje no esta en CV Chat (o no lo podes ver), lo avisa.
//  - Esos enlaces se ven como "#canal › mensaje", como en Discord.
//  - Al entrar con un enlace de un mensaje de un hilo, se abre el hilo.
//  Al pasar a Discord, el puente cambia los enlaces de CV Chat por los de alla.
(function () {
  'use strict';
  const DISCORD = /^https?:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/(\d+|@me)\/(\d+)(?:\/(\d+))?\/?$/i;
  const cache = new Map();
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };

  // Que enlace es: { key, q } para preguntarle al servidor, o null
  function parse(href) {
    let u;
    try { u = new URL(href, location.href); } catch { return null; }
    const d = DISCORD.exec(u.origin + u.pathname);
    if (d) return d[3] ? { key: 'd' + d[3], q: 'discord=' + d[3] + '&canal=' + d[2], discord: true } : { key: 'c' + d[2], q: 'canal=' + d[2], discord: true };
    if (u.origin === location.origin && /^\/app(?:\.html)?$/.test(u.pathname)) {
      const m = u.searchParams.get('message'), c = u.searchParams.get('channel');
      if (m && /^\d+$/.test(m)) return { key: 'm' + m, q: 'id=' + m };
      if (c && /^[a-f0-9]{8}$/i.test(c)) return { key: 'k' + c, q: 'codigo=' + c };
    }
    return null;
  }

  // A donde lleva: { data } si esta, { missing: true } si no esta (o no lo podes
  // ver), { failed: true } si el servidor no contesto. Solo se recuerdan las dos
  // primeras: un fallo (por ejemplo, mientras se reinicia el servidor) se vuelve a
  // intentar la proxima vez.
  function resolve(p) {
    if (cache.has(p.key)) return cache.get(p.key);
    const tk = token();
    if (!tk) return Promise.resolve({ failed: true });
    const pr = fetch('/puente/api/mensaje?' + p.q, { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => (r.ok ? r.json().then(data => ({ data })) : r.status === 404 ? { missing: true } : { failed: true }))
      .catch(() => ({ failed: true }))
      .then(res => { if (res.failed) cache.delete(p.key); return res; });
    cache.set(p.key, pr);
    return pr;
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function flash(el) {
    el.scrollIntoView({ block: 'center' });
    el.classList.add('highlight-flash');
    setTimeout(() => el.classList.remove('highlight-flash'), 2000);
  }

  // Cambiar de canal y esperar a que Haven dibuje sus mensajes. Antes se esperaba un tiempo fijo:
  // si el canal tardaba mas en llegar (en el celular, seguido), se dibujaba despues del salto y
  // dejaba todo abajo de todo, lejos del mensaje
  function switchAndWait(app, code) {
    return new Promise((done) => {
      const s = app.socket;
      let over = false, timer = null;
      const finish = () => { if (over) return; over = true; clearTimeout(timer); if (s) s.off('message-history', onHistory); setTimeout(done, 150); };
      const onHistory = (d) => { if (d && d.channelCode === code && !d.around) finish(); };
      if (s) s.on('message-history', onHistory);
      timer = setTimeout(finish, 8000);
      app.switchChannel(code);
    });
  }
  // Saltar al mensaje y fijarse que haya quedado a la vista: si no estaba dibujado, Haven trae los de
  // alrededor y lo marca; si algo lo volvio a mandar abajo, se lo vuelve a buscar
  async function jump(app, id) {
    app._jumpToMessage(id);
    let el = null;
    for (let i = 0; i < 40 && !el; i++) { await sleep(150); el = document.querySelector('#messages [data-msg-id="' + id + '"]'); }
    if (!el) return;
    await sleep(500);
    el = document.querySelector('#messages [data-msg-id="' + id + '"]');
    const box = document.getElementById('messages');
    if (!el || !box) return;
    const a = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (a.bottom > b.top + 20 && a.top < b.bottom - 20) return;
    app._coupledToBottom = false;
    flash(el);
  }

  // Ir al canal y al mensaje (o al hilo y a su mensaje)
  async function open(app, r) {
    if (!r || !r.codigo) return;
    // En el celular, el panel de los canales tapa el chat (al tocar una notificacion o un enlace desde ahi)
    try { if (document.getElementById('app-body')?.classList.contains('mobile-sidebar-open')) app._closeMobilePanels?.(); } catch { /* sigue */ }
    if (app.currentChannel !== r.codigo) await switchAndWait(app, r.codigo);
    if (r.hilo) {
      app._jumpToMessage(r.hilo);
      // (si va a una respuesta, el hilo entero: llegan de a 50 y puede estar mas atras; Haven la muestra y la marca)
      if (r.mensaje && String(r.mensaje) !== String(r.hilo)) app._threadJumpTarget = Number(r.mensaje);
      if (typeof app._openThread === 'function') app._openThread(r.hilo);
      for (let i = 0; i < 40; i++) {
        const el = document.querySelector('#thread-panel [data-msg-id="' + r.mensaje + '"]');
        if (el) { flash(el); return; }
        await sleep(100);
      }
    } else if (r.mensaje) await jump(app, r.mensaje);
  }

  function messageLink(app, msgEl) {
    const id = msgEl && msgEl.dataset.msgId;
    if (!id || !app.currentChannel) return null;
    const inThread = msgEl.closest('#thread-panel');
    const root = inThread && app._activeThreadParent && String(app._activeThreadParent) !== String(id) ? app._activeThreadParent : null;
    return location.origin + '/app?channel=' + app.currentChannel + '&message=' + id + (root ? '&thread=' + root : '');
  }
  function copyLink(app, msgEl) {
    const url = messageLink(app, msgEl);
    if (!url) return;
    const done = () => { if (app._showToast) app._showToast('Enlace del mensaje copiado', 'success'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => { if (app._copyTextFallback) app._copyTextFallback(url, done); });
    else if (app._copyTextFallback) app._copyTextFallback(url, done);
  }
  // abrir(url): ir a un mensaje de la app sin recargar (lo usa la ventana de "Tu historia")
  // Si el mensaje ya no esta (lo borraron), se abre el canal igual y se avisa
  function openUrl(href) {
    const p = parse(href); if (!p) return false;
    resolve(p).then(res => {
      const app = window.app;
      if (!app) return;
      if (res.data) { open(app, res.data); return; }
      let code = null;
      try { code = new URL(href, location.href).searchParams.get('channel'); } catch { /* sin canal */ }
      const known = code && (app.channels || []).some(c => c && c.code === code);
      if (known) open(app, { codigo: code });
      if (app._showToast) app._showToast(res.failed ? 'No se pudo abrir el mensaje. Probá de nuevo en un momento.' : 'Ese mensaje ya no está: lo borraron' + (known ? '' : ', o no tenés acceso a ese canal'), 'error');
    });
    return true;
  }
  window.puenteEnlaces = { copiar: copyLink, abrir: openUrl };

  // El enlace pasa a ser el de CV Chat (asi tampoco lleva a Discord al abrirlo en
  // otra pestaña) y, si se veia la direccion tal cual, dice "#canal › mensaje"
  // En Discord un enlace entre < > se muestra sin vista previa; Haven dejaba los
  // signos a la vista ("<https://...>"): se sacan, como se ve en Discord
  function unbracket(a) {
    if (a.dataset.puenteSinSignos) return;
    a.dataset.puenteSinSignos = '1';
    const prev = a.previousSibling, next = a.nextSibling;
    if (!prev || prev.nodeType !== 3 || !prev.nodeValue.endsWith('<')) return;
    const raw = a.getAttribute('href') || '';
    if (/(>|%3E)$/i.test(raw)) {
      a.setAttribute('href', raw.replace(/(>|%3E)$/i, ''));
      if (/(>|%3E)$/i.test(a.textContent)) a.textContent = a.textContent.replace(/(>|%3E)$/i, '');
    } else if (next && next.nodeType === 3 && next.nodeValue.startsWith('>')) next.nodeValue = next.nodeValue.slice(1);
    // (Haven a veces ya se comio el ">" del final y deja solo el "<")
    else if (next && !(next.nodeType === 3 && /^\s/.test(next.nodeValue)) && next.nodeName !== 'BR') return;
    prev.nodeValue = prev.nodeValue.slice(0, -1);
  }

  // Debajo del mensaje, un pedacito del canal (o de alrededor del mensaje), como la vista previa de
  // cualquier enlace: uno por mensaje, solo en el chat y en los hilos. Tocarlo lleva ahi
  const vistas = new Map();
  function vista(a, p, r) {
    const cont = a.closest('.message-content, .thread-msg-content');
    if (!cont || !cont.closest('#messages, #thread-panel, #puente-guia') || cont.dataset.puenteVista) return;
    cont.dataset.puenteVista = '1';
    const tk = token();
    if (!tk) return;
    if (!vistas.has(p.key)) {
      vistas.set(p.key, fetch('/puente/api/mensaje?' + p.q + '&vista=1', { headers: { Authorization: 'Bearer ' + tk } })
        .then(x => (x.ok ? x.json() : null)).catch(() => null)
        .then(d => { if (!d) vistas.delete(p.key); return d; }));
    }
    vistas.get(p.key).then(d => {
      if (!d || !d.vista || !d.vista.length || !cont.isConnected || (cont.nextElementSibling && cont.nextElementSibling.classList.contains('puente-vista-chat'))) return;
      const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
      const box = el('div', 'puente-vista-chat');
      box.setAttribute('role', 'link'); box.tabIndex = 0; box.title = 'Abrir en CV Chat';
      box.append(el('div', 'puente-vista-cab', '#' + r.canal));
      // El enlace a un mensaje muestra solo ese mensaje, entero (el de un canal, sus ultimos mensajes)
      const solo = d.vista.some(m => m.marcado);
      if (solo) box.classList.add('puente-vista-solo');
      // Los emojis del club (:cv1:) como en el chat
      const conEmojis = (t, e = el('div', 'puente-vista-texto')) => {
        const lista = (window.app && Array.isArray(window.app.customEmojis)) ? window.app.customEmojis : [];
        const re = /<a?:([a-zA-Z0-9_-]+):[0-9]+>|:([a-zA-Z0-9_-]+):/g;
        let k = 0, x;
        while ((x = re.exec(t))) {
          const ce = lista.find(c => c.name === (x[1] || x[2]));
          if (!ce) continue;
          if (x.index > k) e.append(document.createTextNode(t.slice(k, x.index)));
          const i = el('img', 'custom-emoji puente-vista-emoji'); i.src = ce.url; i.alt = ':' + ce.name + ':'; i.title = i.alt; e.append(i);
          k = x.index + x[0].length;
        }
        if (k < t.length) e.append(document.createTextNode(t.slice(k)));
        return e;
      };
      // El mensaje solo, si es de varios renglones: como en el chat, con sus renglones y sus **negritas**
      const conFormato = (t) => {
        const e = el('div', 'puente-vista-texto');
        String(t).split('\n').forEach((renglon, i) => {
          if (i) e.append(document.createElement('br'));
          renglon.split(/\*\*(.+?)\*\*/g).forEach((pedazo, k) => { if (pedazo) conEmojis(pedazo, k % 2 ? e.appendChild(el('b')) : e); });
        });
        return e;
      };
      for (const m of (solo ? d.vista.filter(m => m.marcado) : d.vista)) {
        const fila = el('div', 'puente-vista-fila' + (m.marcado ? ' marcado' : ''));
        if (m.foto) { const i = el('img', 'puente-vista-foto'); i.src = m.foto; i.alt = ''; i.loading = 'lazy'; fila.append(i); }
        else fila.append(el('span', 'puente-vista-foto', (m.autor || '?').trim().charAt(0).toUpperCase()));
        const der = el('div', 'puente-vista-der');
        const cab = el('div', 'puente-vista-quien');
        cab.append(el('b', '', m.autor), el('span', '', ' ' + (m.hora || '')));
        der.append(cab);
        if (solo && m.renglones) der.append(conFormato(m.renglones));
        else if (m.texto) der.append(conEmojis(m.texto));
        if (m.imagen) { const i = el('img', 'puente-vista-imagen'); i.src = m.imagen; i.alt = ''; i.loading = 'lazy'; der.append(i); }
        // Un video: su primer cuadro con el ▶ (tocarlo lleva al mensaje, donde se mira)
        else if (m.video && /^https?:\/\//.test(m.video)) {
          const w = el('div', 'puente-vista-video');
          w.style.cssText = 'position:relative;display:inline-block;max-width:100%;margin-top:.25rem;border-radius:.25rem;overflow:hidden;background:#000;line-height:0';
          const v = document.createElement('video');
          v.src = m.video + '#t=0.1'; v.preload = 'metadata'; v.muted = true; v.playsInline = true;
          v.style.cssText = 'display:block;max-width:100%;max-height:12rem;pointer-events:none';
          const p = el('span', '', '▶');
          p.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:2.5rem;height:2.5rem;border-radius:50%;background:rgba(0,0,0,.6);color:#fff;font-size:1.1rem;line-height:2.5rem;text-align:center;padding-left:.15rem;box-sizing:border-box';
          w.append(v, p); der.append(w);
        }
        fila.append(der);
        box.append(fila);
      }
      const ir = (e) => { e.preventDefault(); e.stopPropagation(); if (window.app) open(window.app, r); };
      box.addEventListener('click', ir);
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter') ir(e); });
      cont.after(box);
      if (solo) sinCita(cont);
    });
  }

  // "Un día como hoy" (logros.js) trae el mensaje citado para Discord; en CV Chat ya se ve en la vista previa
  // de abajo, asi que la cita (quien lo dijo y el texto) no se muestra: queda el titulo y las reacciones
  function sinCita(cont) {
    const t = cont.textContent || '';
    if (!t.trim().startsWith('📅') || !t.includes('Un día como hoy') || !t.includes('⭐')) return;
    const cita = cont.querySelector('blockquote.chat-blockquote');
    if (!cita) return;
    const nodos = [...cont.childNodes];
    const iCita = nodos.indexOf(cita);
    const iFin = nodos.findIndex(n => n.nodeType === 3 && n.nodeValue.includes('⭐'));
    const iBr = nodos.findIndex(n => n.nodeName === 'BR');
    if (iCita < 0 || iFin < iCita || iBr < 0 || iBr > iCita) return;
    // lo que hay entre el titulo y las reacciones: si no es solo la cita, su autor y renglones vacios
    // (por ejemplo, enlaces a imagenes), se deja
    const medio = nodos.slice(iBr + 1, iFin);
    const vacio = (n) => n.nodeName === 'BR' || (n.nodeType === 3 && !n.nodeValue.trim());
    const autor = nodos.slice(iBr + 1, iCita).filter(n => !vacio(n));
    const soloCita = medio.every(n => vacio(n) || n === cita || autor.includes(n)) && autor.length <= 1;
    const quien = autor.length === 1 && autor[0].nodeName === 'STRONG' ? autor : [];
    // (si hay mas cosas, por ejemplo enlaces a imagenes: sale la cita con su autor y los renglones vacios hasta lo que sigue)
    const kSig = nodos.findIndex((n, k) => k > iCita && !vacio(n));
    const otra = quien.length || iCita === iBr + 1 ? nodos.slice(iBr + 1, kSig) : [cita];
    for (const n of soloCita ? medio : otra) {
      if (n.nodeType === 1) n.style.display = 'none';
      else if (n.nodeType === 3) n.nodeValue = '';
    }
  }

  function label(a) {
    unbracket(a);
    if (a.dataset.puenteEnlace) return;
    const p = parse(a.href);
    if (!p) return;
    const text = a.textContent.trim();
    const showsUrl = !!text && (text === a.href || text === a.getAttribute('href') || /^https?:\/\//.test(text));
    a.dataset.puenteEnlace = '1';
    resolve(p).then(res => {
      const r = res.data;
      if (!r || !a.isConnected) { if (res.failed) delete a.dataset.puenteEnlace; return; }
      if (p.discord) {
        a.dataset.discord = a.href;
        a.href = location.origin + '/app?channel=' + r.codigo + (r.mensaje ? '&message=' + r.mensaje : '') + (r.hilo ? '&thread=' + r.hilo : '');
      }
      if (r.canal) vista(a, p, r);
      if (!showsUrl) return;
      a.title = 'Abrir en CV Chat';
      a.classList.add('puente-enlace-msj');
      a.textContent = (r.canal ? '#' + r.canal : 'Mensaje directo') + (r.mensaje ? ' › mensaje' : '');
    });
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    const box = document.getElementById('messages');
    if (!app || typeof app._jumpToMessage !== 'function' || typeof app.switchChannel !== 'function' || !box) { if (++tries < 120) setTimeout(wait, 500); return; }

    // Clic en un enlace a un mensaje: abrirlo aca mismo
    document.addEventListener('click', (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element && e.target.closest('a[href]');
      if (!a || !a.closest('#messages, #thread-panel, #search-panel, #pinned-panel, .puente-sr, .message-content')) return;
      const p = parse(a.href);
      if (!p) return;
      e.preventDefault();
      e.stopPropagation();
      resolve(p).then(res => {
        if (res.data) { open(app, res.data); return; }
        if (!app._showToast) return;
        if (res.failed) app._showToast('No se pudo abrir el enlace. Probá de nuevo en un momento.', 'error');
        else app._showToast(p.discord ? 'Ese mensaje no está en CV Chat, o no tenés acceso a ese canal' : 'Ese mensaje no existe, o no tenés acceso a ese canal', 'error');
      });
    }, true);

    // Las etiquetas "#canal › mensaje", en lo que se va mostrando
    const scan = (root) => { for (const a of root.querySelectorAll('.message-content a[href], .thread-msg-content a[href], a.chat-link[href]')) label(a); };
    scan(document);
    new MutationObserver(muts => {
      for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches && n.matches('a[href]')) label(n); else scan(n); }
    }).observe(document.body, { childList: true, subtree: true });

    // Entrar con el enlace de un mensaje de un hilo: Haven abre el canal; aca, el hilo
    const sp = new URLSearchParams(location.search);
    const th = sp.get('thread'), msg = sp.get('message');
    if (th && msg && /^\d+$/.test(th) && /^\d+$/.test(msg)) {
      resolve({ key: 'm' + msg, q: 'id=' + msg }).then(async res => {
        const r = res.data;
        if (!r) return;
        for (let i = 0; i < 60 && app.currentChannel !== r.codigo; i++) await sleep(250); // que Haven cambie de canal
        await sleep(700);
        open(app, r);
      });
    }
  })();
})();

// Nombre para mostrar como en Discord (puente-nombre-libre): de 1 a 32
// caracteres, cualquiera (emojis, puntos, simbolos). El servidor ya los acepta
// (tools/puente/cargar.js); aca, el formulario de "Editar perfil", que los
// rechazaba antes de mandarlos (solo letras, numeros, espacios y "_", hasta 20).
(function () {
  'use strict';
  const MAX = 32;
  const check = (raw) => {
    const value = String(raw || '').normalize('NFC').replace(/\p{Cc}/gu, '').trim();
    const n = [...value].length;
    return n >= 1 && n <= MAX ? { value } : { error: 'El nombre tiene que tener entre 1 y 32 caracteres' };
  };
  function fixForm() {
    const input = document.getElementById('rename-input');
    if (input) input.maxLength = MAX;
    const desc = document.querySelector('[data-i18n="modals.edit_profile.display_name_desc"]');
    if (desc) desc.textContent = 'Cualquier nombre de hasta 32 caracteres.';
  }
  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._saveRename !== 'function' || !document.getElementById('rename-input')) { if (++tries < 120) setTimeout(wait, 500); return; }
    fixForm();
    document.addEventListener('focusin', (e) => { if (e.target && e.target.id === 'rename-input') fixForm(); });
    const orig = app._saveRename;
    app._saveRename = function (...args) {
      const input = document.getElementById('rename-input');
      const raw = input ? input.value : '';
      const c = check(raw);
      if (c.error) { if (this._showToast) this._showToast(c.error, 'error'); return; }
      if (c.value !== (this.user.displayName || this.user.username)) this.socket.emit('rename-user', { username: c.value });
      // El resto del perfil (biografia, cumpleaños, avatar, grupos) lo guarda Haven
      // como siempre. Su control del nombre (el de antes) se saltea: en su lugar va
      // un nombre que lo pasa, y el aviso de cambio de nombre no sale de nuevo.
      const sock = this.socket, emit = sock.emit;
      sock.emit = function (ev, ...a) { return ev === 'rename-user' ? sock : emit.call(sock, ev, ...a); };
      if (input) input.value = 'ok';
      try { return orig.apply(this, args); } finally { sock.emit = emit; if (input) input.value = raw; }
    };
  })();
})();

// Sin el cartel de Haven sobre los "Codigos de recuperacion de cuenta": sale al
// entrar a quien nunca los genero, habla de "claves de cifrado E2E" y tapa la
// bienvenida. Aca se recupera la cuenta por email o con Discord; los codigos
// siguen en Configuracion para quien los quiera.
(function () {
  'use strict';
  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._showRecoveryNotice !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    app._recoveryNoticeShown = true;
    app._showRecoveryNotice = function () {};
  })();
})();

// Imagenes livianas en el chat, como Discord (puente-imagenes-livianas): las
// fotos subidas se ven en una version reducida (tools/puente/miniaturas.js) y al
// abrirlas, descargarlas o copiar su enlace se usa la original. Como pesan
// mucho menos, se cargan mas a la vez.
(function () {
  'use strict';
  const UP = /^\/uploads\/((?!deleted-attachments\/|stickers\/)(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp))$/i;
  const MINI = /\/puente\/mini\/\d+\/([^?#]+)/;
  function toMini(v) {
    if (!v || v.startsWith('data:')) return null;
    let u;
    try { u = new URL(v, location.href); } catch { return null; }
    if (u.origin !== location.origin || u.search) return null;
    const m = UP.exec(u.pathname);
    return m ? '/puente/mini/960/' + m[1] : null;
  }
  function toOriginal(v) {
    const m = typeof v === 'string' && MINI.exec(v);
    return m ? location.origin + '/uploads/' + m[1] : v;
  }
  function swap(img) {
    if (img.dataset.puenteMiniFallo) return;
    const attr = img.hasAttribute('data-lazy-src') ? 'data-lazy-src' : 'src';
    const mini = toMini(img.getAttribute(attr));
    if (!mini) return;
    img.setAttribute(attr, mini);
    if (!img.dataset.puenteMini) {
      img.dataset.puenteMini = '1';
      // Si la reducida no carga: la original, y no se vuelve a cambiar
      img.addEventListener('error', () => {
        const s = img.getAttribute('src') || '';
        if (!s.includes('/puente/mini/')) return;
        img.dataset.puenteMiniFallo = '1';
        img.setAttribute('src', toOriginal(s));
      });
    }
  }
  const scan = (root) => { if (root.matches && root.matches('img.chat-image')) swap(root); if (root.querySelectorAll) root.querySelectorAll('img.chat-image').forEach(swap); };
  scan(document);
  new MutationObserver(muts => {
    for (const m of muts) {
      if (m.type === 'attributes') { if (m.target.matches('img.chat-image')) swap(m.target); }
      else for (const n of m.addedNodes) if (n.nodeType === 1) scan(n);
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'data-lazy-src'] });

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._lazyRealSrc !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    // Abrir, descargar y copiar: la original
    const real = app._lazyRealSrc;
    app._lazyRealSrc = function (img) { return toOriginal(real.call(this, img)); };
    (function more(n) {
      if (app._lazyMedia) { app._lazyMedia.MAX_PARALLEL = 6; return; }
      if (n < 60) setTimeout(() => more(n + 1), 500);
    })(0);
  })();
})();

// Vistas previas de enlaces como en Discord, y al instante (puente-embeds): el
// embed que armo Discord para cada enlace lo guarda el puente
// (tools/puente/embeds.js) y aca se dibuja igual que en Discord: franja de color,
// sitio, autor con su foto, titulo, texto, imagen o video, y el pie con logo y
// fecha. Donde no hay embed de Discord (mensajes directos, canales que no se
// sincronizan) queda la vista previa de Haven.
(function () {
  'use strict';
  const known = new Map(); // id del mensaje -> [embeds]  (sin entrada: lo maneja Haven)
  const asked = new Set();
  const sinDiscord = new Set(); // mensajes que no estan en Discord: la vista previa de Haven, sin esperar
  // Lo que viene con el historial (embeds.js), antes de que Haven lo dibuje (lo pone la parte de las previas)
  // (para la tarjeta de los enlaces a juegos: un mensaje con la lista vacia es uno al que le quitaron la vista previa)
  window.puenteVistaQuitada = (id) => { const l = known.get(String(id)); return Array.isArray(l) && l.length === 0; };
  window.puenteEmbedsDatos = (embeds, sin) => {
    if (embeds && typeof embeds === 'object') for (const [id, list] of Object.entries(embeds)) if (Array.isArray(list)) known.set(String(id), list);
    if (Array.isArray(sin)) for (const id of sin) { sinDiscord.add(String(id)); if (sinDiscord.size > 5000) sinDiscord.clear(); }
  };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const okUrl = u => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : null);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // Enlaces que tendrian vista previa (como decide Haven)
  function previewLinks(msgEl) {
    return [...msgEl.querySelectorAll('.message-content a[href], .thread-msg-content a[href]')].filter(a => {
      if (a.closest('.puente-embeds')) return false; // los de adentro de la tarjeta
      const u = a.href;
      if (!/^https?:/i.test(u) || u.startsWith(location.origin)) return false;
      if (/\.(jpg|jpeg|png|gif|webp)(\?.*)?$/i.test(u)) return false;
      if (/^https:\/\/(media\d*\.giphy\.com|media\.tenor\.com|c\.tenor\.com)\//i.test(u)) return false;
      if (/^https?:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\//i.test(u)) return false; // enlace a un mensaje
      if (a.dataset.embedDeferred === 'foro') return false; // un tema del foro: su conversacion (abajo)
      return true;
    });
  }

  // Un enlace a un tema o una respuesta del foro: en lugar de la vista previa (la de Discord repetia el
  // texto, escrito y en la imagen), el tema con su conversacion, como el pedacito de un canal: el primer
  // mensaje y las ultimas respuestas (foro-lector.js). Uno por mensaje, en el chat y en los hilos. Si no
  // se puede (un tema que no es publico, el foro que no contesta), queda la vista previa de siempre
  const FORO_TEMA = /^https?:\/\/foro\.[^/]+\/(?:node\/\d+|forum\/.+\/\d+-[^/?#]*)\/?(?:[?#].*)?$/i;
  const sinHash = u => String(u || '').split('#')[0].replace(/\/+$/, '');
  const foroDatos = new Map(); // enlace -> promesa con la conversacion (null si no hay)
  function foroEnlace(msgEl) {
    if (msgEl.dataset.foroSin === '1' || !msgEl.closest('#messages, #thread-panel')) return null;
    return [...msgEl.querySelectorAll('.message-content a[href], .thread-msg-content a[href]')].find(a => !a.closest('.puente-embeds, .puente-vista-chat') && FORO_TEMA.test(a.href)) || null;
  }
  const deForo = (msgEl, e) => !!(msgEl.dataset.foroUrl && e && e.url && sinHash(e.url) === msgEl.dataset.foroUrl);
  const cuando = (ms) => {
    const d = new Date(ms); if (isNaN(d)) return '';
    const hoy = new Date(), ayer = new Date(Date.now() - 864e5);
    const hm = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === hoy.toDateString()) return 'hoy ' + hm;
    if (d.toDateString() === ayer.toDateString()) return 'ayer ' + hm;
    return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric', year: 'numeric' });
  };
  // Marca el enlace (Haven no busca su vista previa) y dibuja la conversacion; devuelve true si lo tomo
  function foroVista(app, msgEl) {
    const a = foroEnlace(msgEl);
    if (!a) return false;
    const url = sinHash(a.href);
    msgEl.dataset.foroUrl = url;
    a.dataset.embedDeferred = 'foro';
    const cont = a.closest('.message-content, .thread-msg-content');
    if (!cont || (cont.nextElementSibling && cont.nextElementSibling.classList.contains('puente-vista-foro'))) return true;
    const tk = token();
    if (!foroDatos.has(url)) {
      foroDatos.set(url, !tk ? Promise.resolve(null) : fetch('/puente/api/foro/vista?url=' + encodeURIComponent(a.href), { headers: { Authorization: 'Bearer ' + tk } })
        .then(r => (r.ok ? r.json() : r.status === 404 ? { no: true } : null)).catch(() => null)
        .then(d => { if (!d) foroDatos.delete(url); return d && !d.no && Array.isArray(d.filas) && d.filas.length ? d : null; }));
    }
    foroDatos.get(url).then(d => {
      if (!msgEl.isConnected) return;
      if (!d) {
        // Sin la conversacion: la vista previa de siempre
        msgEl.dataset.foroSin = '1'; delete msgEl.dataset.foroUrl;
        if (a.dataset.embedDeferred === 'foro') delete a.dataset.embedDeferred;
        const list = known.get(msgEl.dataset.msgId);
        if (list) { defer(msgEl, true); render(app, msgEl, list); } else try { app._fetchLinkPreviews(msgEl); } catch { /* sin vista previa */ }
        return;
      }
      if (cont.nextElementSibling && cont.nextElementSibling.classList.contains('puente-vista-foro')) return;
      const box = el('div', 'puente-vista-chat puente-vista-foro');
      box.setAttribute('role', 'link'); box.tabIndex = 0; box.title = 'Abrir el tema';
      box.append(el('div', 'puente-vista-cab', 'Foro · ' + d.canal), el('div', 'puente-vista-tema', d.tema));
      for (const m of d.filas) {
        const fila = el('div', 'puente-vista-fila' + (m.marcado ? ' marcado' : ''));
        if (okUrl(m.foto)) { const i = el('img', 'puente-vista-foto'); i.src = m.foto; i.alt = ''; i.loading = 'lazy'; fila.append(i); }
        else fila.append(el('span', 'puente-vista-foto', (m.autor || '?').trim().charAt(0).toUpperCase()));
        const der = el('div', 'puente-vista-der');
        const cab = el('div', 'puente-vista-quien');
        cab.append(el('b', '', m.autor), el('span', '', ' ' + cuando(m.fecha)));
        der.append(cab);
        if (m.texto) der.append(el('div', 'puente-vista-texto', m.texto));
        fila.append(der);
        box.append(fila);
      }
      if (d.respuestas) box.append(el('div', 'puente-vista-pie', d.respuestas + (d.respuestas === 1 ? ' respuesta' : ' respuestas') + ' · Ver el tema'));
      // Tocarlo abre el tema adentro de CV Chat (como el boton del foro); si no se puede, como el enlace
      const ir = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (window.puenteForo) { try { const u = new URL(a.href); window.puenteForo.abrir(u.pathname + u.search + u.hash); return; } catch { /* como el enlace */ } }
        a.click();
      };
      box.addEventListener('click', ir);
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter') ir(e); });
      cont.after(box);
    });
    return true;
  }
  const msgsIn = (root) => {
    const list = root.matches && root.matches('[data-msg-id]') ? [root] : [...root.querySelectorAll('[data-msg-id]')];
    return list.filter(m => /^\d+$/.test(m.dataset.msgId || '') && previewLinks(m).length);
  };

  async function load(ids) {
    const want = ids.filter(id => !known.has(id) && !asked.has(id));
    if (!want.length) return;
    want.forEach(id => asked.add(id));
    const tk = token();
    if (!tk) return;
    for (let i = 0; i < want.length; i += 100) {
      try {
        const r = await fetch('/puente/api/embeds?ids=' + want.slice(i, i + 100).join(','), { headers: { Authorization: 'Bearer ' + tk } });
        if (!r.ok) { want.forEach(id => asked.delete(id)); return; }
        const data = await r.json();
        for (const [id, list] of Object.entries(data)) if (Array.isArray(list)) known.set(id, list);
      } catch { want.forEach(id => asked.delete(id)); return; }
    }
  }

  // ── Texto con el formato de Discord (negrita, cursiva, citas, enlaces...) ──
  function md(raw) {
    const keep = [];
    let s = String(raw || '').replace(/[\u0000-\u0002]/g, '').replace(/\\([\\`*_{}[\]()#+\-.!~|>:@<='"])/g, (m, c) => { keep.push(c); return '\u0000' + (keep.length - 1) + '\u0000'; });
    s = esc(s);
    const code = [];
    s = s.replace(/`([^`\n]+)`/g, (m, c) => { code.push(c); return '\u0001' + (code.length - 1) + '\u0001'; });
    // Los enlaces ya armados se guardan aparte (marcador \u0002): asi el paso de las direcciones sueltas y la
    // negrita no se meten adentro de un atributo (una direccion dentro de otra rompia las comillas del href).
    const hechos = [];
    const guardar = html => '\u0002' + (hechos.push(html) - 1) + '\u0002';
    const enf = x => x.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_\n]+)__/g, '<u>$1</u>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>').replace(/(^|[^\w_])_([^_\n]+)_(?!\w)/g, '$1<em>$2</em>')
      .replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)\u0002]+)\)/g, (m, t, u) => guardar(`<a href="${u}" target="_blank" rel="noopener noreferrer" data-embed-deferred="puente">${enf(t)}</a>`));
    s = s.replace(/(^|[\s(>])(https?:\/\/[^\s<)\u0002]+)/g, (m, p, u) => p + guardar(`<a href="${u}" target="_blank" rel="noopener noreferrer" data-embed-deferred="puente">${u}</a>`));
    s = enf(s);
    // Citas: lineas que empiezan con "> "
    s = s.split('\n').map(l => (/^&gt; ?/.test(l) ? '<span class="pe-quote">' + l.replace(/^&gt; ?/, '') + '</span>' : l)).join('\n');
    s = s.replace(/\n/g, '<br>').replace(/<\/span><br><span class="pe-quote">/g, '<br>');
    for (let v = 0; v < 4 && s.includes('\u0002'); v++) s = s.replace(/\u0002(\d+)\u0002/g, (m, i) => hechos[Number(i)] || '');
    s = s.replace(/\u0001(\d+)\u0001/g, (m, i) => '<code>' + code[i] + '</code>');
    return s.replace(/\u0000(\d+)\u0000/g, (m, i) => esc(keep[i]));
  }

  function when(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const hm = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((today - day) / 86400000);
    if (diff === 0) return 'Hoy a las ' + hm;
    if (diff === 1) return 'Ayer a las ' + hm;
    return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + hm;
  }
  // Las imagenes del proxy de Discord, al tamaño que se ve (como hace Discord)
  function sized(u, w, h, maxW, maxH) {
    const src = okUrl(u);
    if (!src) return null;
    if (!/^https:\/\/(images-ext-\d+|media)\.discordapp\.net\//.test(src) || !w || !h) return src;
    const k = Math.min(1, maxW / w, maxH / h), dpr = Math.min(2, window.devicePixelRatio || 1);
    return src + (src.includes('?') ? '&' : '?') + 'format=webp&width=' + Math.round(w * k * dpr) + '&height=' + Math.round(h * k * dpr);
  }
  function link(cls, text, href) {
    const h = okUrl(href);
    const a = el(h ? 'a' : 'span', cls, text);
    if (h) { a.href = h; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.dataset.embedDeferred = 'puente'; } // sin vista previa de Haven
    return a;
  }
  function image(app, m, cls, maxW, maxH) {
    const img = el('img', cls);
    img.src = sized(m.url, m.w, m.h, maxW, maxH);
    img.alt = '';
    img.loading = 'lazy';
    if (m.w && m.h) { const k = Math.min(1, maxW / m.w, maxH / m.h); img.width = Math.round(m.w * k); img.height = Math.round(m.h * k); }
    img.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (app._openLightbox) app._openLightbox(okUrl(m.url), img); });
    return img;
  }
  // Video: la miniatura con el boton de play; al tocarla, el video (YouTube adentro, o el archivo)
  function video(app, e) {
    const thumb = e.thumbnail || e.image;
    const box = el('div', 'pe-video');
    const ratio = (e.video.w && e.video.h) ? e.video.h / e.video.w : (thumb && thumb.w && thumb.h ? thumb.h / thumb.w : 9 / 16);
    box.style.aspectRatio = String(1 / ratio);
    // Los verticales, como en Discord: hasta 20rem de alto (mas angostos, con la misma proporcion)
    if (ratio > 1) box.style.width = 'min(25rem, 100%, ' + (20 / ratio).toFixed(2) + 'rem)';
    if (thumb) { const t = el('img', 'pe-video-thumb'); t.src = sized(thumb.url, thumb.w, thumb.h, 400, 300); t.alt = ''; t.loading = 'lazy'; box.appendChild(t); }
    const play = el('button', 'pe-play'); play.type = 'button'; play.title = 'Reproducir';
    play.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l10.5-6.5z"/></svg>';
    box.appendChild(play);
    box.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const yt = okUrl(e.video.url) && /youtube(-nocookie)?\.com\/embed\//.test(e.video.url) ? e.video.url : null;
      box.textContent = '';
      if (yt) {
        const f = el('iframe'); f.src = yt + (yt.includes('?') ? '&' : '?') + 'autoplay=1&rel=0';
        f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin';
        box.appendChild(f);
      } else {
        const v = el('video'); v.src = okUrl(e.video.proxy) || okUrl(e.video.url); v.controls = true; v.autoplay = true; v.playsInline = true;
        // Pantalla completa a mano (en un video angosto el navegador la esconde en los tres puntitos)
        const grande = el('button', 'pe-grande'); grande.type = 'button'; grande.title = 'Pantalla completa';
        grande.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M4 4h6v2H6v4H4V4Zm10 0h6v6h-2V6h-4V4ZM4 14h2v4h4v2H4v-6Zm14 0h2v6h-6v-2h4v-4Z"/></svg>';
        // Donde no hay pantalla completa (la app de Android): el video ocupa toda la ventana, y el mismo boton lo cierra
        const fijo = (si) => { box.classList.toggle('pe-fijo', si); grande.title = si ? 'Achicar' : 'Pantalla completa'; };
        grande.addEventListener('click', (ev) => {
          ev.preventDefault(); ev.stopPropagation();
          if (box.classList.contains('pe-fijo')) { fijo(false); return; }
          const sinNativa = () => (v.webkitEnterFullscreen ? v.webkitEnterFullscreen() : fijo(true));
          try {
            if (v.requestFullscreen && document.fullscreenEnabled !== false) v.requestFullscreen().catch(sinNativa);
            else sinNativa();
          } catch { fijo(true); }
        });
        document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && box.classList.contains('pe-fijo')) fijo(false); });
        box.append(v, grande);
      }
    }, { once: true });
    return box;
  }
  function gifv(e) {
    const v = el('video', 'pe-gifv');
    v.src = okUrl(e.video.proxy) || okUrl(e.video.url); v.autoplay = true; v.loop = true; v.muted = true; v.playsInline = true;
    if (e.video.w && e.video.h) { const k = Math.min(1, 400 / e.video.w, 300 / e.video.h); v.width = Math.round(e.video.w * k); v.height = Math.round(e.video.h * k); }
    return v;
  }

  function card(app, e, extraImages) {
    // Un enlace a una imagen o un gif sueltos: como en Discord, solo la imagen
    if (e.type === 'gifv' && e.video) { const w = el('div', 'puente-embed-media'); w.appendChild(gifv(e)); return w; }
    if (e.type === 'image' && (e.thumbnail || e.image)) { const w = el('div', 'puente-embed-media'); w.appendChild(image(app, e.image || e.thumbnail, 'pe-solo', 400, 300)); return w; }
    const c = el('article', 'puente-embed');
    if (Number.isInteger(e.color)) c.style.setProperty('--pe-color', '#' + e.color.toString(16).padStart(6, '0'));
    const body = el('div', 'pe-body');
    if (e.provider) body.appendChild(link('pe-provider', e.provider.name, e.provider.url));
    if (e.author) {
      const a = el('div', 'pe-author');
      if (okUrl(e.author.icon)) { const i = el('img', 'pe-author-icon'); i.src = sized(e.author.icon, 64, 64, 24, 24); i.alt = ''; a.appendChild(i); }
      a.appendChild(link('pe-author-name', e.author.name, e.author.url));
      body.appendChild(a);
    }
    if (e.title) body.appendChild(link('pe-title', e.title, e.url));
    if (e.description) { const d = el('div', 'pe-desc'); d.innerHTML = md(e.description); body.appendChild(d); }
    if (e.fields && e.fields.length) {
      const fs = el('div', 'pe-fields');
      for (const f of e.fields) { const x = el('div', 'pe-field' + (f.inline ? ' inline' : '')); const n = el('div', 'pe-field-name'); n.innerHTML = md(f.name); const v = el('div', 'pe-field-value'); v.innerHTML = md(f.value); x.append(n, v); fs.appendChild(x); }
      body.appendChild(fs);
    }
    const bigThumb = e.thumbnail && (e.type === 'article' || e.type === 'link') && (e.thumbnail.w || 0) >= 300;
    if (e.type === 'video' && e.video) body.appendChild(video(app, e));
    else if (e.image || bigThumb) {
      const imgs = [e.image || e.thumbnail, ...(extraImages || [])];
      const g = el('div', 'pe-images' + (imgs.length > 1 ? ' pe-grid-' + Math.min(imgs.length, 4) : ''));
      imgs.slice(0, 4).forEach(m => g.appendChild(image(app, m, 'pe-image', imgs.length > 1 ? 200 : 400, imgs.length > 1 ? 200 : 300)));
      body.appendChild(g);
    } else if (e.thumbnail) {
      c.classList.add('pe-has-thumb');
      const t = image(app, e.thumbnail, 'pe-thumb', 80, 80);
      c.appendChild(t);
    }
    if (e.footer || e.timestamp) {
      const f = el('div', 'pe-footer');
      if (e.footer && okUrl(e.footer.icon)) { const i = el('img', 'pe-footer-icon'); i.src = sized(e.footer.icon, 64, 64, 20, 20); i.alt = ''; f.appendChild(i); }
      f.appendChild(el('span', '', [e.footer && e.footer.text, e.timestamp && when(e.timestamp)].filter(Boolean).join(' • ')));
      body.appendChild(f);
    }
    c.insertBefore(body, c.firstChild);
    if (e.type !== 'video') conVideo(app, c, e);
    return c;
  }

  // Los tuits con video: Discord guarda solo la foto, asi que el video se busca aparte (la vista previa de
  // tuits del puente, vincular.js) y va en la tarjeta en lugar de la foto, para verlo aca mismo
  const TUIT = /^https?:\/\/(?:(?:www\.|mobile\.)?(?:twitter|x)\.com|(?:[a-z0-9-]+\.)?(?:fxtwitter|fixupx|vxtwitter|fixvx|faggotx)\.com)\/[A-Za-z0-9_]{1,20}\/status(?:es)?\/\d+/i;
  const tuits = new Map(); // enlace -> promesa con la vista previa
  function conVideo(app, c, e) {
    const u = okUrl(e.url);
    if (!u || !TUIT.test(u)) return;
    const tk = token();
    if (!tk) return;
    if (!tuits.has(u)) {
      tuits.set(u, fetch('/api/link-preview?url=' + encodeURIComponent(u), { headers: { Authorization: 'Bearer ' + tk } })
        .then(r => (r.ok ? r.json() : null)).catch(() => null)
        .then(d => { if (!d) tuits.delete(u); return d; }));
    }
    tuits.get(u).then(d => {
      if (!d || !okUrl(d.video) || !c.isConnected || c.querySelector('.pe-video')) return;
      const v = video(app, { video: { url: d.video, w: d.videoW, h: d.videoH }, thumbnail: okUrl(d.image) ? { url: d.image, w: d.videoW, h: d.videoH } : null });
      c.querySelectorAll('.pe-thumb, .pe-images').forEach(n => n.remove());
      c.classList.remove('pe-has-thumb');
      const body = c.querySelector('.pe-body'), pie = body && body.querySelector('.pe-footer');
      if (body) body.insertBefore(v, pie || null);
    });
  }

  function render(app, msgEl, list) {
    const content = msgEl.querySelector('.message-content, .thread-msg-content');
    if (!content) return;
    content.querySelectorAll(':scope .link-preview, :scope > .puente-embeds').forEach(n => n.remove());
    // (una lista vacia es una vista previa quitada con la ✕: la tarjeta de los enlaces a juegos tampoco va)
    if (!list.length) msgEl.dataset.sinVista = '1'; else delete msgEl.dataset.sinVista;
    list = list.filter(e => !deForo(msgEl, e)); // (el tema del foro ya tiene su conversacion)
    if (!list.length) return;
    const box = el('div', 'puente-embeds');
    // Varias imagenes del mismo enlace (un tweet con 4 fotos): una tarjeta con la grilla, como Discord
    for (let i = 0; i < list.length; i++) {
      const e = list[i], extra = [];
      while (list[i + 1] && e.url && list[i + 1].url === e.url && list[i + 1].image && !list[i + 1].title && !list[i + 1].description) { extra.push(list[i + 1].image); i++; }
      try { box.appendChild(card(app, e, extra)); } catch (err) { console.warn('[puente] embed:', err); }
    }
    content.appendChild(box);
  }

  // Haven no dibuja su vista previa en los enlaces de los mensajes que tienen embed de Discord
  function defer(msgEl, on) {
    for (const a of previewLinks(msgEl)) {
      if (on && !a.dataset.embedDeferred) a.dataset.embedDeferred = 'puente';
      else if (!on && a.dataset.embedDeferred === 'puente') delete a.dataset.embedDeferred;
    }
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._fetchLinkPreviews !== 'function' || !app.socket) { if (++tries < 120) setTimeout(wait, 500); return; }
    const orig = app._fetchLinkPreviews;
    app._fetchLinkPreviews = function (containerEl, ...rest) {
      const self = this;
      let msgs = [];
      // Los enlaces a temas del foro: su conversacion, antes de que Haven elija sus vistas previas
      try {
        if (containerEl) for (const m of (containerEl.matches && containerEl.matches('[data-msg-id]') ? [containerEl] : containerEl.querySelectorAll('[data-msg-id]'))) foroVista(self, m);
      } catch (err) { console.warn('[puente] foro:', err); }
      try { msgs = containerEl ? msgsIn(containerEl) : []; } catch { msgs = []; }
      if (!msgs.length) return orig.call(self, containerEl, ...rest);
      // Lo que ya se sabe (vino con el historial, o de antes) se dibuja ya, con el mensaje; solo se
      // espera por los que faltan, y los demas no esperan por ellos
      const pend = [];
      for (const m of msgs) {
        const id = m.dataset.msgId, list = known.get(id);
        if (list) { defer(m, true); render(self, m, list); }
        else if (sinDiscord.has(id)) defer(m, false); // sin embed de Discord: la vista previa de Haven
        else { defer(m, true); pend.push(m); }
      }
      orig.call(self, containerEl, ...rest);
      if (!pend.length) return;
      load(pend.map(m => m.dataset.msgId)).finally(() => {
        for (const m of pend) {
          const list = known.get(m.dataset.msgId);
          if (list) render(self, m, list);
          else { defer(m, false); orig.call(self, m); }
        }
      });
    };
    // El embed de Discord llega un instante despues del mensaje: se reemplaza al vuelo
    app.socket.on('puente-embeds', (d) => {
      if (!d || !d.messageId || !Array.isArray(d.embeds)) return;
      const id = String(d.messageId);
      // Discord no armo nada (pasa con los enlaces a X): la vista previa de Haven, como en los que no estan en Discord
      if (d.haven) {
        known.delete(id); sinDiscord.add(id);
        document.querySelectorAll('[data-msg-id="' + id + '"]').forEach(m => {
          m.querySelectorAll('.puente-embeds').forEach(n => n.remove());
          defer(m, false);
          if (!m.querySelector('.link-preview')) { try { app._fetchLinkPreviews(m); } catch (err) { console.warn('[puente] vista previa:', err); } }
        });
        return;
      }
      known.set(id, d.embeds);
      // (igual que al abrir el canal: solo si el mensaje tiene un enlace de afuera; un enlace al mismo chat ya tiene su tarjeta)
      document.querySelectorAll('[data-msg-id="' + id + '"]').forEach(m => { if (!previewLinks(m).length) return; defer(m, true); render(app, m, d.embeds); });
    });
    // Al abrir la app Haven puede pedir sus vistas previas antes de que esto este listo, y llegan
    // despues de la de Discord: en un mensaje que ya tiene la de Discord, la de Haven no queda
    const sobra = (lp) => { const m = lp.closest('[data-msg-id]'); if (m && m.querySelector('.puente-embeds')) lp.remove(); };
    new MutationObserver((muts) => {
      for (const mu of muts) for (const n of mu.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.classList.contains('link-preview')) sobra(n);
        else if (n.firstElementChild) n.querySelectorAll('.link-preview').forEach(sobra);
      }
    }).observe(document.body, { childList: true, subtree: true });
  })();
})();

// Pantallas tactiles: mantener apretada una reaccion muestra quien reacciono,
// como en la app de Discord: una hoja desde abajo con una pestaña por emoji (con
// su cantidad) y la lista de personas, con avatar. Incluye a quienes
// reaccionaron desde Discord. En la propia hay una ✕ para sacarla.
// (Antes, mantener apretado abria el menu del mensaje.)
(function () {
  'use strict';
  if (!matchMedia('(pointer: coarse)').matches) return;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };

  function close() {
    document.getElementById('puente-who-sheet')?.remove();
    document.getElementById('puente-who-backdrop')?.remove();
  }

  // La lista completa (con las fotos) se pide apenas se apoya el dedo en la reaccion: para cuando
  // se abre la ventana (medio segundo despues) ya llego, y las fotos ya estan bajadas. Se guarda
  // un minuto por mensaje; si cambian sus reacciones, se vuelve a pedir.
  const guardadas = new Map(); // mensaje -> { at, promesa, datos }
  const fotos = new Set();
  function precargar(datos) {
    for (const r of datos) for (const u of r.users || []) {
      if (!u.avatar || fotos.has(u.avatar)) continue;
      fotos.add(u.avatar);
      const im = new Image(); im.decoding = 'async'; im.src = u.avatar;
    }
  }
  function pedir(msgId) {
    const g = guardadas.get(msgId);
    if (g && Date.now() - g.at < 60000) return g.promesa;
    const tk = token();
    if (!tk) return Promise.resolve(null);
    const e = { at: Date.now(), datos: null, promesa: null };
    e.promesa = fetch('/puente/api/reacciones?mensaje=' + msgId, { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { const l = d && Array.isArray(d.reacciones) ? d.reacciones : null; if (l) { e.datos = l; precargar(l); } else guardadas.delete(msgId); return l; })
      .catch(() => { guardadas.delete(msgId); return null; });
    guardadas.set(msgId, e);
    return e.promesa;
  }
  const idDe = (badge) => { const m = badge.closest('.message, .message-compact'); return m && parseInt(m.dataset.msgId, 10); };
  document.addEventListener('pointerdown', (e) => {
    const b = e.target instanceof Element && e.target.closest('.reaction-badge');
    const id = b && idDe(b);
    if (id) pedir(id);
  }, { capture: true, passive: true });
  // Mientras llega: la foto de los que ya conoce la app (los de la lista de miembros)
  function fotoConocida(app, nombre) {
    const n = String(nombre || '').toLowerCase();
    for (const l of [app._lastOnlineUsers, app.channelMembers, app.users]) {
      if (!Array.isArray(l)) continue;
      const u = l.find(x => x && [x.displayName, x.display_name, x.username].some(v => v && String(v).toLowerCase() === n));
      if (u && (u.avatar || u.avatarUrl)) return u.avatar || u.avatarUrl;
    }
    return null;
  }

  function emojiNode(app, emoji, cls) {
    const m = /^:([a-zA-Z0-9_-]+):$/.exec(emoji || '');
    const ce = m && Array.isArray(app.customEmojis) ? app.customEmojis.find(e => e.name === m[1]) : null;
    if (ce) { const img = el('img', cls); img.src = ce.url; img.alt = emoji; return img; }
    return el('span', cls, emoji);
  }

  function open(app, badge) {
    close();
    const msgEl = badge.closest('.message, .message-compact');
    const msgId = msgEl && parseInt(msgEl.dataset.msgId, 10);
    if (!msgId) return;
    const back = el('div');
    back.id = 'puente-who-backdrop';
    back.addEventListener('click', close);
    const sheet = el('div', 'puente-who-sheet');
    sheet.id = 'puente-who-sheet';
    haptic();
    sheet.appendChild(el('div', 'puente-sheet-handle'));
    const tabs = el('div', 'puente-who-tabs');
    const list = el('div', 'puente-who-list');
    sheet.append(tabs, list);
    document.body.append(back, sheet);

    // Mientras llega la lista completa, lo que ya se sabe (los nombres de Haven)
    const fromBadges = [...msgEl.querySelectorAll('.reaction-badge')].map(b => {
      let users = [];
      try { users = JSON.parse(b.dataset.users || '[]'); } catch { /* sin datos */ }
      return { emoji: b.dataset.emoji, users: users.map(n => ({ name: n, avatar: fotoConocida(app, n) })) };
    });
    const ya = guardadas.get(msgId);
    let data = ya && ya.datos && Date.now() - ya.at < 60000 ? ya.datos : fromBadges;
    let current = badge.dataset.emoji;

    function render() {
      tabs.textContent = '';
      for (const r of data) {
        const t = el('button', 'puente-who-tab' + (r.emoji === current ? ' active' : ''));
        t.type = 'button';
        t.append(emojiNode(app, r.emoji, 'puente-who-emoji'), el('span', 'puente-who-count', String(r.users.length)));
        t.addEventListener('click', () => { current = r.emoji; render(); });
        tabs.appendChild(t);
      }
      list.textContent = '';
      const r = data.find(x => x.emoji === current) || data[0];
      if (!r) return;
      const head = el('div', 'puente-who-head');
      head.appendChild(emojiNode(app, r.emoji, 'puente-who-emoji'));
      head.appendChild(el('span', '', r.emoji.startsWith(':') ? r.emoji : ''));
      list.appendChild(head);
      for (const u of r.users) {
        const row = el('div', 'puente-who-row');
        const av = el('div', 'puente-who-avatar');
        if (u.avatar) { const img = el('img'); img.src = u.avatar; img.alt = ''; av.appendChild(img); }
        else av.textContent = (u.name || '?').trim().charAt(0).toUpperCase();
        row.append(av, el('span', 'puente-who-name', u.name || '?'));
        if (u.discord) row.appendChild(el('span', 'puente-who-tag', 'DISCORD'));
        if (u.propio) {
          const x = el('button', 'puente-who-remove', '✕');
          x.type = 'button';
          x.setAttribute('aria-label', 'Sacar mi reacción');
          x.addEventListener('click', () => { app.socket.emit('remove-reaction', { messageId: msgId, emoji: r.emoji }); close(); });
          row.appendChild(x);
        }
        list.appendChild(row);
      }
    }
    render();

    if (data === fromBadges) {
      pedir(msgId).then(l => { if (l && document.getElementById('puente-who-sheet') === sheet) { data = l; render(); } });
    }

    // Manija: hacia arriba se agranda, hacia abajo se cierra
    sheetDrag(sheet, { close, scroller: list });
  }

  (function olvidar() {
    const so = window.app && window.app.socket;
    if (!so) { setTimeout(olvidar, 1000); return; }
    so.on('reactions-updated', (d) => { if (d && d.messageId != null) guardadas.delete(parseInt(d.messageId, 10)); });
  })();

  // Al soltar despues de mantener apretado, que no cuente como toque (pondria o sacaria la reaccion)
  let ignoreClickUntil = 0;
  document.addEventListener('click', (e) => {
    if (Date.now() < ignoreClickUntil && e.target instanceof Element && e.target.closest('.reaction-badge')) {
      e.preventDefault(); e.stopPropagation();
    }
  }, true);

  // Mantener apretado = el "contextmenu" del navegador: antes que el menu del mensaje
  document.addEventListener('contextmenu', (e) => {
    const badge = e.target instanceof Element && e.target.closest('.reaction-badge');
    if (!badge || !window.app) return;
    e.preventDefault();
    e.stopPropagation();
    ignoreClickUntil = Date.now() + 800;
    if (navigator.vibrate) navigator.vibrate(15);
    try { open(window.app, badge); } catch (err) { console.warn('[puente] quien reacciono:', err); }
  }, true);
})();

// Canales donde Discord no te deja escribir (por ejemplo los de anuncios): el
// cuadro de escribir queda desactivado con el aviso de Discord, en vez de dejar
// escribir y que despues el servidor rechace el mensaje. Los permisos los
// calcula el puente con tus roles de Discord (/puente/api/permisos).
(function () {
  'use strict';
  const MSG = 'No tenés permiso para enviar mensajes en este canal.';
  const cache = new Map(); // codigo -> { at, perms }
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };

  function applyPerms(perms) {
    const area = document.getElementById('message-input-area');
    const input = document.getElementById('message-input');
    if (!area || !input) return;
    const blocked = perms && perms.enviar === false;
    area.classList.toggle('puente-sin-permiso', !!blocked);
    if (blocked) {
      if (!input.dataset.puentePlaceholder) input.dataset.puentePlaceholder = input.placeholder;
      input.value = '';
      input.placeholder = (perms && perms.motivo) || MSG;
      input.disabled = true;
    } else if (input.disabled && input.dataset.puentePlaceholder !== undefined) {
      input.disabled = false;
      input.placeholder = input.dataset.puentePlaceholder;
      delete input.dataset.puentePlaceholder;
    }
  }

  async function check(code) {
    if (!code || !/^[a-f0-9]{8}$/i.test(code)) { applyPerms(null); return; }
    const hit = cache.get(code);
    if (hit && Date.now() - hit.at < 60000) { applyPerms(hit.perms); return; }
    const tk = token();
    if (!tk) return;
    try {
      const r = await fetch('/puente/api/permisos?canal=' + encodeURIComponent(code), { headers: { Authorization: 'Bearer ' + tk } });
      if (!r.ok) return;
      const perms = await r.json();
      cache.set(code, { at: Date.now(), perms });
      if (window.app && window.app.currentChannel === code) applyPerms(perms);
    } catch { /* sin conexion: no se cambia nada */ }
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app.switchChannel !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    const orig = app.switchChannel;
    app.switchChannel = function (code, ...rest) {
      applyPerms(null); // mientras se consulta, como estaba
      const r = orig.call(this, code, ...rest);
      Promise.resolve(r).finally(() => check(this.currentChannel));
      return r;
    };
    if (app.currentChannel) check(app.currentChannel);
  })();
})();

// Reacciones de mensajes viejos que vinieron de Discord: Haven las tenia todas a
// nombre del usuario "Discord" (una sola por emoji). Cuando un mensaje con
// reacciones aparece en pantalla, se le pide al puente que consulte a Discord
// quien reacciono; el numero de cada reaccion se corrige solo para todos.
(function () {
  'use strict';
  const asked = new Set();
  let pending = new Set(), timer = null;
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };

  function flush() {
    timer = null;
    const ids = [...pending].slice(0, 60);
    ids.forEach(id => pending.delete(id));
    if (pending.size) timer = setTimeout(flush, 1500);
    const tk = token();
    if (!ids.length || !tk) return;
    fetch('/puente/api/reacciones/revisar?mensajes=' + ids.join(','), { headers: { Authorization: 'Bearer ' + tk } }).catch(() => {});
  }

  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const id = parseInt(e.target.dataset.msgId, 10);
      if (!id || asked.has(id)) continue;
      asked.add(id);
      pending.add(id);
    }
    if (pending.size && !timer) timer = setTimeout(flush, 600);
  }) : null;

  function watch(root) {
    if (!io || !root || !root.querySelectorAll) return;
    const msgs = root.matches && root.matches('.message, .message-compact') ? [root] : [];
    root.querySelectorAll('.message, .message-compact').forEach(m => msgs.push(m));
    for (const m of msgs) {
      if (m.dataset.puenteRevisar || !m.querySelector('.reaction-badge')) continue;
      m.dataset.puenteRevisar = '1';
      io.observe(m);
    }
  }

  function start() {
    new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) watch(n.closest ? (n.closest('.message, .message-compact') || n) : n);
    }).observe(document.body, { childList: true, subtree: true });
    watch(document);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

// Celular: el menu lateral como el de la app de Discord. Una columna a la
// izquierda con el boton de mensajes directos y el icono del servidor (lo que
// se ve a la derecha cambia entre los canales y los mensajes directos), el
// nombre del servidor con la cantidad de miembros, y abajo la tarjeta del
// usuario con su avatar y el engranaje de ajustes. El tema (solo en pantallas
// chicas) se encarga del resto del aspecto.
(function () {
  'use strict';
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const CHAT_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.48 3 2 6.94 2 11.8c0 2.4 1.1 4.57 2.88 6.16-.17 1.2-.7 2.36-1.6 3.27a.5.5 0 0 0 .4.86c1.9-.1 3.5-.8 4.66-1.62 1.13.33 2.35.52 3.66.52 5.52 0 10-3.94 10-8.8S17.52 3 12 3Z"/></svg>';

  const KEY_DM = 'puente_ultimo_dm', KEY_CANAL = 'puente_ultimo_canal_servidor';
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  const findCh = (code) => (window.app && Array.isArray(window.app.channels) ? window.app.channels.find(c => c && c.code === code) : null);
  const isDm = (ch) => !!(ch && ch.is_dm);

  // Pantalla de mensajes directos (si todavia no abriste ninguna conversacion):
  // la lista de conversaciones con su avatar, como "Amigos" en Discord
  function dmHome(show) {
    let box = document.getElementById('puente-dm-home');
    if (!show) { if (box) box.remove(); return; }
    const main = document.querySelector('[data-haven-region="main"]');
    if (!main) return;
    if (!box) { box = el('div', 'puente-dm-home'); box.id = 'puente-dm-home'; main.appendChild(box); }
    box.textContent = '';
    box.appendChild(el('div', 'puente-dm-home-title', 'Mensajes directos'));
    // Las solicitudes de mensajes (solicitudes, mas abajo en este archivo): la misma fila de la lista
    const sol = document.querySelector('#dm-list .puente-sol-fila-lista');
    if (sol) { const f = sol.cloneNode(true); f.addEventListener('click', () => sol.click()); box.appendChild(f); }
    const items = [...document.querySelectorAll('#dm-list .dm-item:not(.puente-dm-vacio):not(.puente-dm-oculto):not(.puente-dm-solicitud), #dm-list .puente-dm-foro')];
    if (!items.length) { box.appendChild(el('div', 'puente-dm-home-empty', 'Todavía no tenés mensajes directos. Para empezar uno, tocá el nombre de una persona y elegí "Mensaje".')); return; }
    for (const item of items) {
      const row = el('button', 'puente-dm-home-row');
      row.type = 'button';
      const av = item.querySelector('.puente-dm-avatar');
      row.appendChild(av ? av.cloneNode(true) : el('span', 'puente-dm-avatar', '?'));
      row.appendChild(el('span', 'puente-dm-home-name', ((item.querySelector('.channel-name') || {}).textContent || '').trim()));
      row.appendChild(el('span', 'puente-dm-home-chat', '💬'));
      row.addEventListener('click', () => { if (!item.dataset.code) item.click(); else if (window.app) window.app.switchChannel(item.dataset.code); });
      box.appendChild(row);
    }
  }

  // La pantalla "Mensajes directos" es una copia de la lista de la izquierda: cuando esa lista
  // cambia (se ocultan las conversaciones vacias, se agregan las del foro), se vuelve a armar.
  let dmHomeCuando = 0;
  document.addEventListener('puente-dm-lista', () => {
    clearTimeout(dmHomeCuando);
    dmHomeCuando = setTimeout(() => { if (document.getElementById('puente-dm-home')) dmHome(true); }, 80);
  });

  function goTo(dms) {
    const app = window.app;
    if (!app || typeof app.switchChannel !== 'function') return;
    const want = store(dms ? KEY_DM : KEY_CANAL);
    const ch = want && findCh(want);
    if (ch && isDm(ch) === dms) { dmHome(false); if (app.currentChannel !== want) app.switchChannel(want); return; }
    if (dms) { dmHome(true); return; }
    dmHome(false);
    // Sin canal guardado y viendo un mensaje directo: el primer canal de la lista
    const first = document.querySelector('#channel-list .channel-item[data-code]');
    if (first && isDm(findCh(app.currentChannel))) app.switchChannel(first.dataset.code);
  }

  // Recordar el ultimo canal y la ultima conversacion privada, y que la lista de
  // la izquierda siga a lo que se esta viendo (abrir un mensaje directo desde un
  // perfil muestra la lista de mensajes directos, como en Discord)
  function followChannels(showDms) {
    let tries = 0;
    (function wait() {
      const app = window.app;
      if (!app || typeof app.switchChannel !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
      const note = (code) => {
        const ch = findCh(code);
        if (!ch) return;
        store(isDm(ch) ? KEY_DM : KEY_CANAL, code);
        dmHome(false);
        showDms(isDm(ch));
      };
      const orig = app.switchChannel;
      app.switchChannel = function (code, ...rest) {
        const r = orig.call(this, code, ...rest);
        try { note(code); } catch (err) { console.warn('[puente] canal:', err); }
        return r;
      };
      if (app.currentChannel) note(app.currentChannel);
    })();
  }

  function build() {
    const sb = document.querySelector('[data-haven-region="navigation-sidebar"]');
    if (!sb || document.getElementById('puente-rail')) return !!sb;
    const rail = el('nav', 'puente-rail');
    rail.id = 'puente-rail';
    const dm = el('button', 'puente-rail-btn puente-rail-dm');
    dm.type = 'button';
    dm.title = 'Mensajes directos';
    dm.innerHTML = CHAT_ICON;
    const dmBadge = el('span', 'puente-rail-badge');
    dm.appendChild(dmBadge);
    const srv = el('button', 'puente-rail-btn puente-rail-server active');
    srv.type = 'button';
    srv.title = (document.querySelector('.brand-text') || {}).textContent || 'Servidor';
    const img = el('img');
    img.src = '/puente/icono-192.png';
    img.alt = '';
    img.onerror = () => { img.remove(); srv.textContent = (srv.title || 'S').charAt(0); };
    srv.appendChild(img);
    rail.append(dm, el('div', 'puente-rail-sep'), srv);
    sb.insertBefore(rail, sb.firstChild);
    // El icono propio de los mensajes (/puente/icono-mensajes.webp, no va al repositorio); si no esta, el dibujo
    const iconoPropio = (b) => { const im = el('img', 'puente-ico-img'); im.alt = ''; im.draggable = false; im.addEventListener('load', () => { b.querySelector('svg')?.remove(); b.classList.add('con-icono'); b.prepend(im); }); im.src = '/puente/icono-mensajes.webp?v=1'; };
    iconoPropio(dm);

    // En la PC, el mismo boton arriba de todo en la columna de servidores de Haven
    const bar = document.getElementById('server-bar');
    const home = document.getElementById('home-server');
    let pcDm = null, pcBadge = null;
    if (bar && home) {
      pcDm = el('div', 'server-icon puente-pc-dm');
      pcDm.title = 'Mensajes directos';
      pcDm.innerHTML = CHAT_ICON;
      pcBadge = el('span', 'puente-rail-badge');
      pcDm.appendChild(pcBadge);
      iconoPropio(pcDm);
      bar.insertBefore(pcDm, home);
      bar.insertBefore(el('div', 'server-separator puente-pc-sep'), home);
    }

    const showDms = (on) => {
      // (en el foro de CV Chat, sin los mensajes a la vista, el marcado es el foro: cv-foro.js)
      const foro = !on && !!(window.app && window.app._foroSeccion);
      sb.classList.toggle('puente-ver-dms', on);
      dm.classList.toggle('active', on);
      srv.classList.toggle('active', !on && !foro);
      if (pcDm) pcDm.classList.toggle('active', on);
      if (home) home.classList.toggle('puente-inactivo', on || foro);
      document.querySelectorAll('.puente-fo-btn').forEach(b => b.classList.toggle('active', foro));
      const list = document.getElementById('dm-list');
      if (on && list && list.style.display === 'none') document.getElementById('dm-toggle-header')?.click();
    };
    dm.addEventListener('click', () => showDms(true));
    srv.addEventListener('click', () => {
      showDms(false);
      // Viendo un mensaje directo: atras de la lista de canales, el ultimo canal donde estabas (como en la PC).
      // Cambiar de canal en el celular cierra la lista: se vuelve a abrir, para que se vean los canales
      const app = window.app;
      if (!app || !isDm(findCh(app.currentChannel))) return;
      goTo(false);
      const body = document.getElementById('app-body');
      const abrir = () => { if (body && !body.classList.contains('mobile-sidebar-open')) document.getElementById('mobile-menu-btn')?.click(); };
      setTimeout(abrir, 60); setTimeout(abrir, 400);
    });
    // En la PC, como Discord de escritorio, cambia toda la pantalla: los mensajes
    // directos abren la ultima conversacion privada (o una pantalla con todas) y
    // el servidor vuelve al ultimo canal donde estabas
    if (pcDm) pcDm.addEventListener('click', () => { showDms(true); goTo(true); });
    if (home) home.addEventListener('click', () => { showDms(false); goTo(false); });
    followChannels(showDms);

    // Mensajes directos sin leer: el numero tambien en el boton de la columna
    const src = document.getElementById('dm-unread-badge');
    const sync = () => {
      const n = src && src.style.display !== 'none' ? src.textContent.trim() : '';
      for (const b of [dmBadge, pcBadge]) {
        if (!b) continue;
        b.textContent = n;
        b.style.display = n && n !== '0' ? '' : 'none';
      }
    };
    if (src) new MutationObserver(sync).observe(src, { attributes: true, childList: true, characterData: true, subtree: true });
    sync();

    // Ajustes: el engranaje pasa a la tarjeta del usuario, como en Discord
    const gear = document.getElementById('mobile-settings-btn');
    const account = document.querySelector('[data-haven-region="account"]');
    if (gear && account) { gear.classList.add('puente-account-gear'); account.appendChild(gear); document.documentElement.classList.add('puente-gear-cuenta'); }
    return true;
  }

  // Nombre del servidor con "N miembros" y el avatar propio en la tarjeta de abajo
  async function details() {
    const tk = token();
    if (!tk) return false;
    const r = await fetch('/puente/api/estado', { headers: { Authorization: 'Bearer ' + tk } }).catch(() => null);
    if (!r || !r.ok) return false;
    const st = await r.json().catch(() => null);
    if (!st) return false;
    const brand = document.querySelector('[data-haven-region="navigation-sidebar"] .sidebar-header .brand');
    // Debajo del nombre del servidor (en el celular): cuantos miembros hay en CV Chat, de un vistazo
    if (brand && typeof st.miembros === 'number' && !document.getElementById('puente-server-info')) {
      const info = el('div', 'puente-server-info');
      info.append(el('b', '', st.miembros.toLocaleString('es-AR')), ' miembros en CV Chat');
      info.id = 'puente-server-info';
      brand.insertAdjacentElement('afterend', info);
    }
    const account = document.querySelector('[data-haven-region="account"]');
    if (account && !account.querySelector('.puente-account-avatar')) {
      const av = el('div', 'puente-account-avatar');
      if (st.avatar) { const i = el('img'); i.src = st.avatar; i.alt = ''; av.appendChild(i); }
      else av.textContent = String(st.haven || '?').charAt(0).toUpperCase();
      account.insertBefore(av, account.firstChild);
    }
    return true;
  }

  // Al guardar una foto de perfil nueva Haven solo cambia la vista previa del editor: aca se cambia
  // tambien la de la tarjeta de abajo y la de los mensajes propios ya cargados, sin recargar
  function fotoNueva(url) {
    const account = document.querySelector('[data-haven-region="account"]');
    const av = account && account.querySelector('.puente-account-avatar');
    if (av) {
      av.textContent = '';
      if (url) { const i = el('img'); i.src = url; i.alt = ''; av.appendChild(i); }
      else av.textContent = String((window.app && window.app.user && window.app.user.username) || '?').charAt(0).toUpperCase();
    }
    const me = window.app && window.app.user && window.app.user.id;
    if (me == null) return;
    document.querySelectorAll(`.message[data-user-id="${CSS.escape(String(me))}"]`).forEach(m => {
      const img = m.querySelector('img.message-avatar-img');
      const letra = m.querySelector('div.message-avatar');
      if (url && img) { img.src = url; img.style.display = ''; if (letra) letra.style.display = 'none'; }
      else if (url && letra) {
        const i = document.createElement('img');
        i.className = letra.className.replace(/\bdiscord-import-avatar\b/, '') + ' message-avatar-img';
        i.src = url; i.alt = letra.textContent; i.loading = 'lazy';
        letra.insertAdjacentElement('beforebegin', i);
        letra.style.display = 'none';
      } else if (!url && letra) { if (img) img.style.display = 'none'; letra.style.display = ''; }
    });
  }
  let triesFoto = 0;
  (function vigilarFoto() {
    const app = window.app;
    if (!app || typeof app._commitAvatarSettings !== 'function') { if (++triesFoto < 120) setTimeout(vigilarFoto, 1000); return; }
    const orig = app._commitAvatarSettings;
    app._commitAvatarSettings = async function (...args) {
      const antes = this.user && this.user.avatar;
      const r = await orig.apply(this, args);
      try { const ahora = this.user && this.user.avatar; if (ahora !== antes) fotoNueva(ahora || null); } catch (err) { console.warn('[puente] foto:', err); }
      return r;
    };
  })();

  let tries = 0;
  (function wait() {
    const ok = build();
    if (!ok && ++tries < 120) { setTimeout(wait, 500); return; }
    let t2 = 0;
    (async function again() { if (!(await details()) && ++t2 < 60) setTimeout(again, 5000); })();
  })();
})();

// La columna de la izquierda, siempre en el mismo orden: mensajes directos, separador, el logo del servidor (el chat),
// Foro, Juegos y Marketplace (el dueño, 3/12/2026; antes Marketplace, Juegos y Foro), y despues los atajos. Desde Haven
// 4.31 el logo se pone justo antes del primer separador de la columna (_placeHomeServer, cada vez que Haven la
// redibuja), y ese es el nuestro: segun que cargaba primero, Marketplace y Juegos quedaban arriba del logo (1/12/2026).
// Cada vez que algo cambia en la columna (la de la PC o la del celular), se vuelve a este orden.
const PUENTE_ORDEN_COLUMNA = ['puente-fo-btn', 'puente-jg-btn', 'puente-mk-btn'];
(function () {
  'use strict';
  const ponerDespues = (caja, desde) => {
    let antes = desde;
    for (const cls of PUENTE_ORDEN_COLUMNA) {
      const b = [...caja.children].find((x) => x.classList.contains(cls));
      if (!b) continue;
      if (antes.nextElementSibling !== b) antes.after(b);
      antes = b;
    }
  };
  function ordenar() {
    const bar = document.getElementById('server-bar'), home = document.getElementById('home-server');
    if (bar && home && home.parentNode === bar) {
      const hijo = (cls) => [...bar.children].find((x) => x.classList.contains(cls));
      const dm = hijo('puente-pc-dm'), sep = hijo('puente-pc-sep');
      if (sep && home.previousElementSibling !== sep) bar.insertBefore(sep, home);
      if (dm && sep && sep.previousElementSibling !== dm) bar.insertBefore(dm, sep);
      ponerDespues(bar, home);
    }
    const rail = document.getElementById('puente-rail');
    const srv = rail && [...rail.children].find((x) => x.classList.contains('puente-rail-server'));
    if (srv) ponerDespues(rail, srv);
  }
  let pendiente = false;
  const obs = new MutationObserver(() => {
    if (pendiente) return;
    pendiente = true;
    queueMicrotask(() => { pendiente = false; try { ordenar(); } catch (err) { console.warn('[puente] columna:', err); } });
  });
  // La de la PC (#server-bar, de Haven) y la del celular (#puente-rail, la arma aviso.js mas tarde): cada una cuando aparece
  for (const id of ['server-bar', 'puente-rail']) {
    let t = 0;
    (function wait() {
      const caja = document.getElementById(id);
      if (!caja) { if (++t < 120) setTimeout(wait, 500); return; }
      obs.observe(caja, { childList: true });
      try { ordenar(); } catch (err) { console.warn('[puente] columna:', err); }
    })();
  }
})();

// Celular: los mensajes directos como en la app de Discord. Arriba "Mensajes"
// (en vez del nombre del servidor) con un boton + para empezar una conversacion,
// y cada conversacion con el avatar de la otra persona, su nombre y hace cuanto
// fue la ultima actividad. Al tocar una, se abre en pantalla completa (en vez de
// la ventanita flotante de Haven), como en Discord.
(function () {
  'use strict';
  const mobile = () => window.innerWidth <= 768;
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const avatars = new Map(); // id de usuario -> { avatar, nombre }
  let asking = false;

  function ago(ts) {
    const t = typeof ts === 'number' ? ts : Date.parse(ts);
    if (!t) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + ' min';
    if (s < 86400) return Math.round(s / 3600) + ' h';
    if (s < 30 * 86400) return Math.round(s / 86400) + ' d';
    if (s < 365 * 86400) return Math.round(s / (30 * 86400)) + ' mes';
    return Math.round(s / (365 * 86400)) + ' a';
  }

  function loadAvatars(ids) {
    const missing = ids.filter(id => !avatars.has(id));
    const tk = token();
    if (!missing.length || !tk || asking) return;
    asking = true;
    fetch('/puente/api/avatares?ids=' + missing.join(','), { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d) { for (const id of missing) avatars.set(id, d[id] || { avatar: null }); decorate(); } })
      .catch(() => {}).finally(() => { asking = false; });
  }

  function decorate() {
    const app = window.app;
    const list = document.getElementById('dm-list');
    if (!app || !list || !Array.isArray(app.channels)) return;
    const ids = [];
    for (const item of list.querySelectorAll('.dm-item')) {
      const ch = app.channels.find(c => c && c.code === item.dataset.code);
      if (!ch) continue;
      const huerfano = !!(window.__puenteDmHuerfanos && window.__puenteDmHuerfanos.has(ch.code));
      const target = huerfano ? null : ch.dm_target;
      if (target && target.id) ids.push(target.id);
      let av = item.querySelector('.puente-dm-avatar');
      if (!av) {
        av = el('span', 'puente-dm-avatar');
        item.insertBefore(av, item.firstChild);
      }
      if (huerfano) {
        // Cuenta eliminada: no hay foto que mostrar (la del propio usuario confunde).
        const foto = av.querySelector('img'); if (foto) foto.remove();
        av.classList.add('puente-dm-avatar-huerfano');
        av.textContent = '?';
      } else {
        av.classList.remove('puente-dm-avatar-huerfano');
        const info = target && avatars.get(target.id);
        if (info && info.avatar && !av.querySelector('img')) { av.textContent = ''; const i = el('img'); i.src = info.avatar; i.alt = ''; av.appendChild(i); }
        else if (!av.querySelector('img')) av.textContent = ch.is_group ? '👥' : ((item.querySelector('.channel-name') || {}).textContent || '?').trim().charAt(0).toUpperCase();
      }
      let time = item.querySelector('.puente-dm-time');
      const when = ch.last_activity ? ago(ch.last_activity) : '';
      if (when) {
        if (!time) { time = el('span', 'puente-dm-time'); item.appendChild(time); }
        time.textContent = when;
      }
    }
    if (ids.length) loadAvatars([...new Set(ids)]);
  }

  function header(app) {
    const pane = document.getElementById('dm-pane');
    if (!pane || document.getElementById('puente-dm-new')) return;
    const plus = el('button', 'puente-dm-new', '+');
    plus.id = 'puente-dm-new';
    plus.type = 'button';
    plus.title = 'Nuevo mensaje';
    plus.addEventListener('click', (e) => { e.stopPropagation(); document.getElementById('new-group-dm-btn')?.click(); });
    const head = document.getElementById('dm-toggle-header');
    if (head) {
      head.appendChild(plus);
      // Titulo corto como en Discord ("Mensajes"); el de Haven queda para la PC
      const label = head.querySelector('.section-label-text');
      if (label) { const short = el('span', 'puente-dm-title', 'Mensajes'); label.insertAdjacentElement('afterend', short); }
    }
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    const list = document.getElementById('dm-list');
    if (!app || !list) { if (++tries < 120) setTimeout(wait, 500); return; }
    header(app);
    new MutationObserver(() => decorate()).observe(list, { childList: true });
    // Cuando llega la lista de DMs huerfanos (mas abajo en este archivo), se saca la foto propia.
    document.addEventListener('puente-dm-huerfanos', () => decorate());
    decorate();
    setInterval(decorate, 60000); // "hace cuanto" al dia
    // Tocar una conversacion en el celular: pantalla completa, como Discord.
    // Haven ya sabe hacerlo con su ajuste "abrir mensajes directos en pantalla
    // completa": se activa solo durante ese toque y Haven hace el resto (en la PC
    // queda la ventanita flotante, como siempre).
    const KEY = 'haven_dm_fullscreen_default';
    list.addEventListener('click', (e) => {
      if (!mobile()) return;
      const item = e.target instanceof Element && e.target.closest('.dm-item');
      if (!item || e.target.closest('.dm-more-btn')) return;
      let before = null;
      try { before = localStorage.getItem(KEY); localStorage.setItem(KEY, 'true'); } catch { return; }
      setTimeout(() => {
        try { if (before === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, before); } catch { /* sin almacenamiento */ }
        // Por las dudas: si quedo abierto el panel, cerrarlo
        try { if (document.getElementById('app-body')?.classList.contains('mobile-sidebar-open')) app._closeMobilePanels?.(); } catch { /* nada */ }
      }, 0);
    }, true);
  })();
})();

// Sin "pestañeo" al entrar: cuando llegan las preferencias, Haven vuelve a
// aplicar el tema y para eso saca el que ya esta cargado y lo descarga de nuevo.
// Mientras tanto la pagina queda sin tema un instante (se ve el banner y la
// lista se rearma). Si el tema pedido ya esta cargado, se deja como esta; si de
// verdad cambia, el anterior queda puesto hasta que termina de cargar el nuevo.
(function () {
  'use strict';
  const orig = window.applyPublishedThemeBase;
  if (typeof orig !== 'function') return;
  const href = (l) => (l.getAttribute('href') || '').split('?')[0];
  window.applyPublishedThemeBase = function (file, persist = true, meta = null) {
    try {
      const want = '/themes/' + encodeURIComponent(file);
      const links = [...document.querySelectorAll('link[id^="haven-theme-"]')];
      const current = links.find(l => href(l) === want && l.sheet);
      if (current) {
        document.documentElement.setAttribute('data-theme', 'haven');
        if (persist) { try { localStorage.setItem('haven_theme', 'file:' + file); } catch { /* sin almacenamiento */ } }
        document.querySelectorAll('.theme-btn').forEach(b => b.classList.toggle('active', b.dataset.theme === 'file:' + file));
        return current;
      }
      // Otro tema: los de antes quedan (con otro id, asi Haven no los saca) hasta que cargue el nuevo
      links.forEach((l, i) => { l.id = 'puente-tema-saliendo-' + i; });
      const link = orig.call(this, file, persist, meta);
      const drop = () => links.forEach(l => l.remove());
      if (link) { link.addEventListener('load', drop, { once: true }); link.addEventListener('error', drop, { once: true }); setTimeout(drop, 10000); }
      else drop();
      return link;
    } catch (err) {
      return orig.call(this, file, persist, meta);
    }
  };
})();

// Pantallas tactiles: el perfil de una persona (tocar su nombre o su foto) como
// en la app de Discord: una hoja que sube desde abajo, con el fondo oscuro
// detras. Tocar afuera solo cierra el perfil (antes el toque seguia de largo y
// abria lo que hubiera debajo, por ejemplo los emojis). Se cierra tambien
// deslizandola hacia abajo. Es el perfil de Haven, con su contenido y botones.
(function () {
  'use strict';
  if (!matchMedia('(pointer: coarse)').matches) return;

  function removeBackdrop() { document.getElementById('puente-profile-backdrop')?.remove(); }

  function toSheet(app) {
    const p = document.getElementById('profile-popup');
    if (!p || p.classList.contains('profile-popup-hover') || p.classList.contains('puente-profile-sheet')) return;
    p.classList.add('puente-profile-sheet');
    haptic();
    // El usuario tecnico que representa a la gente de Discord sin vincular: no se le escribe
    if ((p.querySelector('.profile-popup-username') || {}).textContent === '@discord-historial') p.querySelector('.profile-dm-btn')?.remove();
    ['left', 'top', 'right', 'bottom'].forEach(k => p.style.removeProperty(k));
    const handle = document.createElement('div');
    handle.className = 'puente-sheet-handle puente-profile-handle';
    p.insertBefore(handle, p.firstChild);
    if (!document.getElementById('puente-profile-backdrop')) {
      const back = document.createElement('div');
      back.id = 'puente-profile-backdrop';
      // El toque se queda aca: no llega a lo que esta debajo
      const swallow = (e) => { e.preventDefault(); e.stopPropagation(); };
      back.addEventListener('touchstart', swallow, { passive: false });
      back.addEventListener('click', (e) => { swallow(e); app._closeProfilePopup(); });
      back.addEventListener('touchend', (e) => { swallow(e); app._closeProfilePopup(); }, { passive: false });
      document.body.appendChild(back);
    }
    // Deslizar hacia arriba agranda el perfil (hasta casi toda la pantalla);
    // hacia abajo lo baja y, si se baja bastante, se cierra
    sheetDrag(p, { close: () => app._closeProfilePopup() });
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._showProfilePopup !== 'function' || typeof app._closeProfilePopup !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    const show = app._showProfilePopup;
    app._showProfilePopup = function (...a) {
      const r = show.apply(this, a);
      try { toSheet(this); } catch (err) { console.warn('[puente] perfil:', err); }
      return r;
    };
    const close = app._closeProfilePopup;
    app._closeProfilePopup = function (...a) { removeBackdrop(); return close.apply(this, a); };
    // Haven reacomoda el perfil cuando cambia el tamano de la ventana: en la hoja no
    const pos = app._positionProfilePopup;
    if (typeof pos === 'function') {
      app._positionProfilePopup = function (popup, ...a) {
        if (popup && popup.classList && popup.classList.contains('puente-profile-sheet')) return;
        return pos.call(this, popup, ...a);
      };
    }
  })();
})();

// Cuadro de escribir como en Discord: el texto de ayuda dice "Mensaje #canal" o
// "Mensaje @persona" (Discord: "Message #canal"). Y sin el aviso "Abriendo DM
// con…" al abrir un mensaje directo (la conversacion se abre al instante).
(function () {
  'use strict';
  const MSG_PERM = 'No tenés permiso para enviar mensajes en este canal.';
  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app.switchChannel !== 'function' || typeof app._showToast !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }

    const toast = app._showToast;
    app._showToast = function (message, ...rest) {
      if (typeof message === 'string' && /^(Abriendo DM con|Opening DM with)\b/i.test(message)) return;
      return toast.call(this, message, ...rest);
    };

    const placeholder = () => {
      const input = document.getElementById('message-input');
      if (!input || input.disabled || input.placeholder === MSG_PERM) return;
      const ch = (app.channels || []).find(c => c && c.code === app.currentChannel);
      if (!ch) return;
      const label = ch.is_dm && !ch.is_group
        ? '@' + ((ch.dm_target && (app._getNickname ? app._getNickname(ch.dm_target.id, ch.dm_target.username) : ch.dm_target.username)) || '')
        : ch.is_group ? (app._groupName ? app._groupName(ch) : ch.name) : '#' + ch.name;
      input.placeholder = 'Mensaje ' + label;
    };
    const orig = app.switchChannel;
    app.switchChannel = function (...a) {
      const r = orig.apply(this, a);
      setTimeout(placeholder, 0); setTimeout(placeholder, 600);
      return r;
    };
    placeholder();
  })();
})();

// Pantallas tactiles: el menu de un usuario (el engranaje del perfil, o
// mantener apretado su nombre) como hoja desde abajo, con el mismo diseño que
// el menu de un mensaje: el nombre arriba, las opciones agrupadas en filas
// grandes y las peligrosas en rojo. "Invitar al canal" se despliega en el
// lugar en vez de abrir otra ventanita al costado. Son las opciones de Haven,
// con sus mismos permisos; solo cambia como se muestran.
(function () {
  'use strict';
  if (!matchMedia('(pointer: coarse)').matches) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

  function removeBackdrop() { document.getElementById('puente-user-backdrop')?.remove(); }

  // "👤 Ver perfil" -> icono y texto separados, para alinearlos
  function splitIcon(btn) {
    const first = btn.firstChild;
    if (!first || first.nodeType !== 3) return;
    const m = /^\s*(\S+)\s+([\s\S]*)$/.exec(first.nodeValue);
    if (!m || /[a-z0-9]/i.test(m[1])) return;
    btn.replaceChild(document.createTextNode(m[2]), first);
    btn.insertBefore(el('span', 'puente-sheet-icon', m[1]), btn.firstChild);
  }

  function toSheet(app, menu) {
    menu.classList.add('puente-user-sheet');
    haptic();
    menu.style.left = ''; menu.style.top = '';
    const kids = [...menu.children];
    menu.textContent = '';
    menu.appendChild(el('div', 'puente-sheet-handle'));
    let group = null;
    const newGroup = () => { group = el('div', 'puente-sheet-group'); menu.appendChild(group); };
    for (const k of kids) {
      if (k.classList.contains('user-ctx-header')) { k.classList.add('puente-user-title'); menu.appendChild(k); continue; }
      if (k.classList.contains('user-ctx-divider')) { group = null; continue; }
      if (!group) newGroup();
      if (k.tagName === 'BUTTON') { splitIcon(k); group.appendChild(k); continue; }
      if (k.classList.contains('user-ctx-submenu-wrapper')) {
        const trigger = k.querySelector('.user-ctx-submenu-trigger');
        const sub = k.querySelector('.user-ctx-submenu');
        if (trigger) {
          splitIcon(trigger);
          trigger.addEventListener('click', (ev) => { ev.stopPropagation(); k.classList.toggle('puente-abierto'); });
        }
        if (sub) sub.removeAttribute('style');
        group.appendChild(k);
        continue;
      }
      group.appendChild(k);
    }
    for (const g of [...menu.querySelectorAll('.puente-sheet-group')]) if (!g.children.length) g.remove();

    if (!document.getElementById('puente-user-backdrop')) {
      const back = el('div');
      back.id = 'puente-user-backdrop';
      back.addEventListener('click', (e) => { e.stopPropagation(); app._hideUserContextMenu(); });
      document.body.appendChild(back);
    }
    // Manija: hacia arriba se agranda, hacia abajo se cierra
    sheetDrag(menu, { close: () => app._hideUserContextMenu() });
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._placeUserContextMenu !== 'function' || typeof app._hideUserContextMenu !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    const place = app._placeUserContextMenu;
    app._placeUserContextMenu = function (menu, e, ...rest) {
      const r = place.call(this, menu, e, ...rest);
      try { toSheet(this, menu); } catch (err) { console.warn('[puente] menu de usuario:', err); }
      return r;
    };
    const hide = app._hideUserContextMenu;
    app._hideUserContextMenu = function (...a) { removeBackdrop(); return hide.apply(this, a); };
  })();
})();

// PC: al hacer clic en tu nombre o avatar (abajo a la izquierda) se abre tu
// tarjeta, como en Discord de escritorio: avatar grande, nombre, tu estado
// personalizado, "Editar perfil" y el estado (en linea, ausente, no molestar,
// invisible). Usa las mismas opciones de Haven (el lapiz y el selector de
// estado del puntito verde, que quedan ocultos).
(function () {
  'use strict';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const STATES = [['online', 'En línea'], ['away', 'Ausente'], ['dnd', 'No molestar'], ['invisible', 'Invisible']];
  const pc = () => window.innerWidth > 768;

  function close() {
    document.getElementById('puente-yo')?.remove();
    document.removeEventListener('mousedown', outside, true);
    document.removeEventListener('keydown', onKey, true);
  }
  function outside(e) {
    const card = document.getElementById('puente-yo');
    // (el clic en tu nombre o avatar ya lo abre o lo cierra)
    if (card && !card.contains(e.target) && !(e.target instanceof Element && e.target.closest('[data-haven-region="account"] .user-names, .puente-account-avatar'))) close();
  }
  function onKey(e) { if (e.key === 'Escape') close(); }

  function setStatus(status) {
    const opt = document.querySelector('#status-picker .status-option[data-status="' + status + '"]');
    if (opt) opt.click();
  }
  function setText(text) {
    const input = document.getElementById('status-text-input');
    if (!input) return;
    input.value = text;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const picker = document.getElementById('status-picker');
    if (picker) picker.style.display = 'none';
  }

  function open(app, account) {
    close();
    const card = el('div', 'puente-yo');
    card.id = 'puente-yo';
    card.appendChild(el('div', 'puente-yo-banner'));

    const av = el('div', 'puente-yo-avatar');
    const img = account.querySelector('.puente-account-avatar img');
    if (img) { const i = el('img'); i.src = img.src; i.alt = ''; av.appendChild(i); }
    else av.textContent = ((document.getElementById('current-user') || {}).textContent || '?').trim().charAt(0).toUpperCase();
    const status = app.userStatus || 'online';
    av.appendChild(el('span', 'puente-yo-dot ' + status));
    card.appendChild(av);

    // Estado personalizado: el globito al lado del avatar
    const bubble = el('button', 'puente-yo-bubble');
    bubble.type = 'button';
    const text = (app.userStatusText || '').trim();
    bubble.textContent = text || '+ Agregar un estado';
    if (!text) bubble.classList.add('vacio');
    bubble.addEventListener('click', () => {
      const input = el('input', 'puente-yo-input');
      input.type = 'text'; input.maxLength = 128; input.value = text; input.placeholder = '¿Qué estás haciendo?';
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); setText(input.value.trim()); close(); }
        if (e.key === 'Escape') { e.stopPropagation(); close(); }
      });
      bubble.replaceWith(input);
      input.focus();
    });
    card.appendChild(bubble);

    card.appendChild(el('div', 'puente-yo-name', ((document.getElementById('current-user') || {}).textContent || '').trim()));
    card.appendChild(el('div', 'puente-yo-login', ((document.getElementById('login-name') || {}).textContent || '').trim().replace(/^@/, '')));

    const box = el('div', 'puente-yo-box');
    const edit = el('button', 'puente-yo-item');
    edit.type = 'button';
    edit.append(el('span', 'puente-yo-icon', '✏️'), el('span', 'puente-yo-label', 'Editar perfil'));
    edit.addEventListener('click', () => { close(); document.getElementById('rename-btn')?.click(); });
    box.appendChild(edit);
    // Email para recuperar la contraseña (web/email.js, si el servidor lo tiene)
    if (window.puenteEmail) {
      const mail = el('button', 'puente-yo-item');
      mail.type = 'button';
      mail.append(el('span', 'puente-yo-icon', '✉️'), el('span', 'puente-yo-label', 'Email de recuperación'));
      mail.addEventListener('click', () => { close(); window.puenteEmail.open(); });
      box.appendChild(mail);
    }
    box.appendChild(el('div', 'puente-yo-sep'));

    const cur = STATES.find(s => s[0] === status) || STATES[0];
    const st = el('button', 'puente-yo-item puente-yo-status');
    st.type = 'button';
    st.append(el('span', 'puente-yo-dot-sm ' + cur[0]), el('span', 'puente-yo-label', cur[1]), el('span', 'puente-yo-arrow', '›'));
    const sub = el('div', 'puente-yo-sub');
    for (const [code, label] of STATES) {
      const b = el('button', 'puente-yo-item' + (code === status ? ' actual' : ''));
      b.type = 'button';
      b.append(el('span', 'puente-yo-dot-sm ' + code), el('span', 'puente-yo-label', label));
      b.addEventListener('click', () => { setStatus(code); close(); });
      sub.appendChild(b);
    }
    const wrap = el('div', 'puente-yo-status-wrap');
    wrap.append(st, sub);
    st.addEventListener('click', () => wrap.classList.toggle('abierto'));
    box.appendChild(wrap);
    card.appendChild(box);

    document.body.appendChild(card);
    const r = account.getBoundingClientRect();
    card.style.left = Math.max(8, r.left) + 'px';
    card.style.bottom = Math.max(8, window.innerHeight - r.top + 8) + 'px';
    setTimeout(() => {
      document.addEventListener('mousedown', outside, true);
      document.addEventListener('keydown', onKey, true);
    }, 0);
  }

  let tries = 0;
  (function wait() {
    const account = document.querySelector('[data-haven-region="account"]');
    if (!window.app || !account) { if (++tries < 120) setTimeout(wait, 500); return; }
    account.addEventListener('click', (e) => {
      // (window.app se lee al tocar: al cargar puede ser todavia el elemento #app de la pagina, no Haven)
      const app = window.app;
      if (!app || !(e.target instanceof Element) || !e.target.closest('.user-names, .puente-account-avatar')) return;
      // En el celular: tu perfil (con Tu historia, tus medallas, Editar perfil e Invitar gente), como dice la bienvenida
      if (!pc()) {
        const id = app.user && app.user.id;
        if (!id || !app.socket) return;
        e.stopPropagation();
        app._isHoverPopup = false; app._hoverTarget = null; app._profilePopupAnchor = account.querySelector('.puente-account-avatar') || account;
        app.socket.emit('get-user-profile', { userId: id });
        return;
      }
      e.stopPropagation();
      if (document.getElementById('puente-yo')) close(); else open(app, account);
    });
    window.addEventListener('resize', close);
  })();
})();

// (No volver a dibujar los mensajes que no cambiaron, reusando los que ya estaban, es parte del codigo del chat desde
// el 4/12/2026: haven/public/js/modules/app-messages.js, _renderMessages y _reuseOrCreate. Agrupar los mensajes de
// Discord que llegan en vivo ya lo hace Haven 4.31: message-grouping.js, stampGroupSource.)

// PC: el perfil de una persona como la tarjeta de Discord de escritorio. Arriba
// a la derecha del banner un boton ⋯ que abre el menu de opciones al lado de la
// tarjeta (sin cerrarla), y abajo un cuadro "Mensaje @nombre": escribis, Enter,
// y se abre la conversacion con el mensaje enviado. Las opciones del menu son
// las de Haven, con sus mismos permisos; solo cambia como se ven.
(function () {
  'use strict';
  if (matchMedia('(pointer: coarse)').matches) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const pc = () => window.innerWidth > 768;

  // "👤 Ver perfil" -> "Ver perfil" (Discord no pone iconos a la izquierda)
  function dropIcon(btn) {
    const first = btn.firstChild;
    if (!first || first.nodeType !== 3) return;
    const m = /^\s*(\S+)\s+([\s\S]*)$/.exec(first.nodeValue);
    if (m && !/[a-z0-9áéíóúñ]/i.test(m[1])) first.nodeValue = m[2];
  }

  // Mandar el mensaje cuando se abra la conversacion con esa persona
  function sendWhenOpen(app, userId, text) {
    const t0 = Date.now();
    (function check() {
      const ch = (app.channels || []).find(c => c && c.code === app.currentChannel);
      const input = document.getElementById('message-input');
      if (ch && ch.is_dm && ch.dm_target && ch.dm_target.id === userId && input && !input.disabled) {
        input.value = text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('send-btn')?.click();
        return;
      }
      if (Date.now() - t0 < 5000) setTimeout(check, 150);
      else if (input && !input.value) { input.value = text; input.focus(); } // no se pudo mandar solo: queda escrito
    })();
  }

  function openMenu(app, popup, btn, profile) {
    const keep = app._closeProfilePopup;
    app._closeProfilePopup = function () {}; // el menu de Haven cierra la tarjeta al abrirse: aca no
    try {
      const pr = popup.getBoundingClientRect(), br = btn.getBoundingClientRect();
      app._showUserContextMenu({ clientX: pr.right + 8, clientY: br.top, target: btn, preventDefault() {}, stopPropagation() {} }, profile.id, profile.username);
    } finally { app._closeProfilePopup = keep; }
    const menu = document.getElementById('user-context-menu');
    if (!menu) return;
    menu.classList.add('puente-pc-menu');
    // Si no entra a la derecha de la tarjeta, a la izquierda
    const mr = menu.getBoundingClientRect(), pr = popup.getBoundingClientRect();
    if (mr.left < pr.right) menu.style.left = Math.max(8, pr.left - mr.width - 8) + 'px';
  }

  // Que la tarjeta nunca quede cortada: Haven la ubica y la mide antes de que le
  // agreguemos la cajita de mensaje (y antes de que carguen las imagenes), asi que
  // despues puede pasarse del borde de abajo. Se sube lo que haga falta; si es mas
  // alta que la ventana, se desplaza por dentro.
  const watched = new WeakSet();
  function keepInView(popup) {
    if (!popup || !popup.isConnected || popup.classList.contains('puente-profile-sheet')) return;
    const M = 8, max = window.innerHeight - 2 * M;
    if (popup.scrollHeight > max) { popup.style.maxHeight = max + 'px'; popup.style.overflowY = 'auto'; }
    // Medidas sin la animacion de abrir (empieza al 95% y crece): offsetTop/offsetHeight
    const top = popup.offsetTop, h = popup.offsetHeight;
    if (top + h > window.innerHeight - M) popup.style.top = Math.max(M, window.innerHeight - M - h) + 'px';
    else if (top < M) popup.style.top = M + 'px';
    if (!watched.has(popup) && typeof ResizeObserver === 'function') {
      watched.add(popup);
      new ResizeObserver(() => keepInView(popup)).observe(popup);
    }
  }

  function decorate(app, popup, profile) {
    if (!popup || popup.classList.contains('profile-popup-hover') || popup.classList.contains('puente-pc-card')) return;
    popup.classList.add('puente-pc-card');
    const isSelf = app.user && profile.id === app.user.id;
    const banner = popup.querySelector('.profile-popup-banner');
    if (!isSelf && banner) {
      const tools = el('div', 'puente-card-tools');
      const more = el('button', 'puente-card-more');
      more.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="5" cy="12" r="2.2" fill="currentColor"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><circle cx="19" cy="12" r="2.2" fill="currentColor"/></svg>';
      more.type = 'button';
      more.title = 'Más opciones';
      // Un segundo clic lo cierra (Haven ya cierra el menu al empezar el clic)
      let wasOpen = false;
      more.addEventListener('mousedown', () => { wasOpen = !!document.getElementById('user-context-menu'); });
      more.addEventListener('click', (e) => {
        e.stopPropagation();
        if (wasOpen) { app._hideUserContextMenu(); wasOpen = false; return; }
        openMenu(app, popup, more, profile);
      });
      tools.appendChild(more);
      banner.appendChild(tools);
    }
    if (!isSelf && profile.username !== 'discord-historial') {
      const box = el('div', 'puente-card-msg');
      const input = el('input');
      input.type = 'text';
      input.maxLength = 2000;
      input.placeholder = 'Mensaje @' + (profile.displayName || profile.username);
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.shiftKey) return;
        e.preventDefault();
        const text = input.value.trim();
        const dmBtn = popup.querySelector('.profile-dm-btn');
        if (!dmBtn) return;
        dmBtn.click(); // abre la conversacion (y cierra la tarjeta)
        if (text) sendWhenOpen(app, profile.id, text);
      });
      box.appendChild(input);
      (popup.querySelector('.profile-popup-body') || popup).appendChild(box);
    }
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._showProfilePopup !== 'function' || typeof app._showUserContextMenu !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    const show = app._showProfilePopup;
    app._showProfilePopup = function (profile, ...rest) {
      const r = show.call(this, profile, ...rest);
      try { if (pc() && profile) decorate(this, document.getElementById('profile-popup'), profile); } catch (err) { console.warn('[puente] tarjeta:', err); }
      try { if (pc()) keepInView(document.getElementById('profile-popup')); } catch { /* queda donde la puso Haven */ }
      return r;
    };
    // Una tarjeta de vista previa (pasando el mouse) que pasa a ser la de verdad
    const promote = app._promoteHoverPopup;
    if (typeof promote === 'function') {
      app._promoteHoverPopup = function (popup, ...rest) {
        const r = promote.call(this, popup, ...rest);
        try {
          const id = this._openProfileUserId;
          if (pc() && popup && id != null) {
            const name = ((popup.querySelector('.profile-popup-username') || {}).textContent || '').replace(/^@/, '');
            const display = ((popup.querySelector('.profile-popup-displayname') || {}).textContent || '').trim();
            decorate(this, popup, { id, username: name, displayName: display });
            keepInView(popup);
          }
        } catch (err) { console.warn('[puente] tarjeta:', err); }
        return r;
      };
    }
    // El menu de opciones con el aspecto de Discord (tambien con clic derecho)
    const place = app._placeUserContextMenu;
    app._placeUserContextMenu = function (menu, e, ...rest) {
      if (pc() && menu) {
        menu.classList.add('puente-pc-menu');
        for (const b of menu.querySelectorAll('button')) dropIcon(b);
      }
      return place.call(this, menu, e, ...rest);
    };
  })();
})();

// PC: editar un canal como en Discord de escritorio. Al pasar el mouse por un
// canal aparece un engranaje ("Editar canal") que abre los ajustes en pantalla
// completa: a la izquierda las secciones (Informacion general, Funciones,
// Permisos, Integraciones y Eliminar canal) y a la derecha la seccion elegida,
// con la barra de "cambios sin guardar" abajo. Todo usa las mismas acciones de
// Haven y muestra solo lo que Haven te deja hacer en ese canal. El clic derecho
// sigue abriendo el menu del canal, ahora donde esta el mouse y con el aspecto
// de Discord.
(function () {
  'use strict';
  if (matchMedia('(pointer: coarse)').matches) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const pc = () => window.innerWidth > 768;
  const GEAR = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L14.9 3h-4l-.4 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.4 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.9h4l.4-2.9a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5L19.4 13ZM12.9 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"/></svg>';
  const SLOW = [[0, 'Desactivado'], [5, '5 s'], [10, '10 s'], [15, '15 s'], [30, '30 s'], [60, '1 min'], [120, '2 min'], [300, '5 min'], [600, '10 min'], [900, '15 min'], [1800, '30 min'], [3600, '1 h']];

  let page = null; // { code, root, section, base, fields }

  const findCh = (app, code) => (app.channels || []).find(c => c && c.code === code);

  // Lo que Haven te deja hacer en este canal: se arma su menu (sin mostrarlo) y
  // se mira que opciones quedaron visibles
  function permsFor(app, code, anchor) {
    const menu = document.getElementById('channel-ctx-menu');
    const out = { rename: false, functions: false, roles: false, webhooks: false, delete: false };
    if (!menu || typeof app._openChannelCtxMenu !== 'function') return out;
    const vis = menu.style.visibility;
    menu.style.visibility = 'hidden';
    try {
      app._openChannelCtxMenu(code, anchor);
      const shown = (a) => { const b = menu.querySelector('[data-action="' + a + '"]'); return !!b && b.style.display !== 'none' && getComputedStyle(b).display !== 'none'; };
      out.rename = shown('rename-channel');
      out.functions = shown('channel-functions');
      out.roles = shown('channel-roles');
      out.webhooks = shown('webhooks');
      out.delete = shown('delete');
    } catch (err) { console.warn('[puente] permisos del canal:', err); }
    try { app._closeChannelCtxMenu(); } catch { /* nada */ }
    menu.style.visibility = vis;
    out.topic = !!(app.user && (app.user.isAdmin || (app._hasPerm && app._hasPerm('set_channel_topic'))));
    return out;
  }

  function categoryOf(item) {
    let n = item;
    while (n) {
      n = n.previousElementSibling || (n.parentElement && n.parentElement.id !== 'channel-list' ? n.parentElement : null);
      if (n && n.classList && n.classList.contains('category-label')) return n.textContent.replace(/[▾▸▼▶⌄]/g, '').trim();
    }
    return '';
  }

  // ── El panel de Funciones de Haven, prestado dentro de la pagina ──
  let panelHome = null;
  function borrowPanel(app, host, ch) {
    const panel = document.getElementById('channel-functions-panel');
    if (!panel) return false;
    if (!panelHome) panelHome = { parent: panel.parentNode, next: panel.nextSibling };
    app._ctxMenuChannel = ch.code;
    try { app._updateChannelFunctionsPanel(ch); } catch { /* nada */ }
    panel.classList.add('puente-ajustes-panel');
    panel.style.left = ''; panel.style.top = '';
    panel.style.display = 'block';
    host.appendChild(panel);
    return true;
  }
  function returnPanel() {
    const panel = document.getElementById('channel-functions-panel');
    if (!panel || !panelHome) return;
    panel.classList.remove('puente-ajustes-panel');
    panel.style.display = 'none';
    if (panelHome.parent && panelHome.parent.isConnected) panelHome.parent.insertBefore(panel, panelHome.next && panelHome.next.parentNode === panelHome.parent ? panelHome.next : null);
  }

  function close(force) {
    if (!page) return;
    if (!force && page.dirty && page.dirty()) { page.shake(); return; }
    returnPanel();
    clearInterval(page.timer);
    page.root.remove();
    document.removeEventListener('keydown', onKey, true);
    const app = window.app;
    if (app) app._ctxMenuChannel = null;
    page = null;
  }
  function modalOpen() {
    return [...document.querySelectorAll('.modal-overlay, .modal')].some(m => !page.root.contains(m) && m.getClientRects().length > 0 && getComputedStyle(m).visibility !== 'hidden');
  }
  function onKey(e) {
    if (e.key !== 'Escape' || !page || modalOpen()) return;
    e.stopPropagation();
    close(false);
  }

  function overview(app, ch, perms, content, bar) {
    content.appendChild(el('h2', 'pa-title', 'Información general'));
    const base = { name: ch.name || '', topic: ch.topic || '', slow: ch.slow_mode_interval || 0, nsfw: ch.is_nsfw ? 1 : 0 };
    const f = {};
    const field = (label) => { const w = el('div', 'pa-field'); w.appendChild(el('label', 'pa-label', label)); content.appendChild(w); return w; };
    if (perms.rename) {
      const w = field('Nombre del canal');
      f.name = el('input', 'pa-input'); f.name.type = 'text'; f.name.maxLength = 100; f.name.value = base.name;
      w.appendChild(f.name);
    }
    if (perms.topic) {
      const w = field('Tema del canal');
      const box = el('div', 'pa-textarea-wrap');
      f.topic = el('textarea', 'pa-textarea'); f.topic.maxLength = 256; f.topic.value = base.topic;
      f.topic.placeholder = 'Contale a la gente de qué se trata este canal';
      const left = el('span', 'pa-count');
      const upd = () => { left.textContent = String(256 - f.topic.value.length); };
      f.topic.addEventListener('input', upd); upd();
      box.append(f.topic, left);
      w.appendChild(box);
    }
    if (perms.functions) {
      const w = field('Modo lento');
      f.slow = el('select', 'pa-select');
      const opts = SLOW.slice();
      if (!opts.some(o => o[0] === base.slow)) opts.push([base.slow, base.slow + ' s']);
      for (const [v, t] of opts) { const o = el('option', null, t); o.value = String(v); if (v === base.slow) o.selected = true; f.slow.appendChild(o); }
      w.appendChild(f.slow);
      w.appendChild(el('div', 'pa-help', 'Cada persona solo puede mandar un mensaje cada tanto tiempo en este canal.'));

      const v = field('Visibilidad del contenido');
      const radio = (value, title, desc) => {
        const r = el('label', 'pa-radio');
        const i = el('input'); i.type = 'radio'; i.name = 'puente-nsfw'; i.value = String(value); i.checked = base.nsfw === value;
        const txt = el('span', 'pa-radio-text'); txt.append(el('span', 'pa-radio-title', title), el('span', 'pa-radio-desc', desc));
        r.append(i, txt);
        v.appendChild(r);
        return i;
      };
      f.nsfw0 = radio(0, 'Normal', 'El contenido del canal siempre se ve.');
      f.nsfw1 = radio(1, 'Para mayores de edad', 'Hay que confirmar ser mayor de edad para ver el contenido de este canal.');
    }
    if (!Object.keys(f).length) content.appendChild(el('div', 'pa-help', 'No tenés permiso para cambiar estos datos de este canal.'));

    const now = () => ({
      name: f.name ? f.name.value.trim() : base.name,
      topic: f.topic ? f.topic.value : base.topic,
      slow: f.slow ? parseInt(f.slow.value, 10) || 0 : base.slow,
      nsfw: f.nsfw1 ? (f.nsfw1.checked ? 1 : 0) : base.nsfw,
    });
    const dirty = () => { const n = now(); return n.name !== base.name || n.topic !== base.topic || n.slow !== base.slow || n.nsfw !== base.nsfw; };
    const refresh = () => bar.classList.toggle('visible', dirty());
    content.addEventListener('input', refresh);
    content.addEventListener('change', refresh);
    page.dirty = dirty;
    page.reset = () => {
      if (f.name) f.name.value = base.name;
      if (f.topic) { f.topic.value = base.topic; f.topic.dispatchEvent(new Event('input')); }
      if (f.slow) f.slow.value = String(base.slow);
      if (f.nsfw0) { f.nsfw0.checked = base.nsfw === 0; f.nsfw1.checked = base.nsfw === 1; }
      refresh();
    };
    page.save = () => {
      const n = now();
      const s = app.socket;
      if (!s) return;
      if (n.name && n.name !== base.name) s.emit('rename-channel', { code: ch.code, name: n.name });
      if (n.topic !== base.topic) s.emit('set-channel-topic', { code: ch.code, topic: n.topic.slice(0, 256) });
      if (n.slow !== base.slow) s.emit('set-slow-mode', { code: ch.code, interval: n.slow });
      if (n.nsfw !== base.nsfw) s.emit('toggle-channel-permission', { code: ch.code, permission: 'nsfw' });
      Object.assign(base, n);
      if (n.name) page.head.firstChild.textContent = '# ' + n.name;
      refresh();
    };
  }

  function open(app, code, item) {
    close(true);
    const ch = findCh(app, code);
    if (!ch) return;
    const perms = permsFor(app, code, item.querySelector('.channel-more-btn') || item);
    if (!perms.rename && !perms.topic && !perms.functions && !perms.roles && !perms.webhooks && !perms.delete) return;

    const root = el('div', 'puente-ajustes');
    root.id = 'puente-ajustes';
    const nav = el('nav', 'pa-nav');
    const navIn = el('div', 'pa-nav-in');
    const head = el('div', 'pa-head');
    head.append(el('span', null, '# ' + ch.name), el('span', 'pa-head-cat', categoryOf(item)));
    navIn.appendChild(head);
    nav.appendChild(navIn);
    const main = el('main', 'pa-main');
    const content = el('div', 'pa-content');
    const x = el('button', 'pa-close');
    x.type = 'button';
    x.innerHTML = '<span class="pa-close-x">✕</span><span class="pa-close-esc">ESC</span>';
    x.addEventListener('click', () => close(false));
    const col = el('div', 'pa-col');
    col.appendChild(content);
    main.append(col, x);
    const bar = el('div', 'pa-savebar');
    bar.appendChild(el('span', 'pa-savebar-text', '¡Cuidado! Tenés cambios sin guardar.'));
    const reset = el('button', 'pa-reset', 'Restablecer'); reset.type = 'button';
    const save = el('button', 'pa-save', 'Guardar cambios'); save.type = 'button';
    reset.addEventListener('click', () => page && page.reset && page.reset());
    save.addEventListener('click', () => page && page.save && page.save());
    bar.append(reset, save);
    col.appendChild(bar);
    root.append(nav, main);
    document.body.appendChild(root);

    page = { code, root, head, dirty: null, reset: null, save: null, timer: null };
    page.shake = () => { bar.classList.remove('shake'); void bar.offsetWidth; bar.classList.add('shake'); };

    const items = [];
    const show = (key) => {
      if (page.dirty && page.dirty()) { page.shake(); return; }
      returnPanel();
      content.textContent = '';
      page.dirty = null; page.reset = null; page.save = null;
      bar.classList.remove('visible');
      for (const it of items) it.btn.classList.toggle('active', it.key === key);
      const cur = findCh(app, code) || ch;
      if (key === 'overview') overview(app, cur, perms, content, bar);
      if (key === 'functions') {
        content.appendChild(el('h2', 'pa-title', 'Funciones'));
        content.appendChild(el('div', 'pa-help', 'Qué se puede hacer en este canal. Los cambios se guardan al instante.'));
        const host = el('div', 'pa-panel-host');
        content.appendChild(host);
        if (!borrowPanel(app, host, cur)) content.appendChild(el('div', 'pa-help', 'No se pudieron cargar las funciones.'));
      }
    };
    const addItem = (key, label, onClick, cls) => {
      const b = el('button', 'pa-item' + (cls ? ' ' + cls : ''), label);
      b.type = 'button';
      b.addEventListener('click', onClick || (() => show(key)));
      navIn.appendChild(b);
      items.push({ key, btn: b });
    };
    addItem('overview', 'Información general');
    if (perms.functions) addItem('functions', 'Funciones');
    if (perms.roles) addItem('roles', 'Permisos', () => app._openChannelRolesModal(code));
    if (perms.webhooks) addItem('webhooks', 'Integraciones', () => app._openWebhookModal(code));
    if (perms.delete) {
      navIn.appendChild(el('div', 'pa-sep'));
      addItem('delete', 'Eliminar canal', () => {
        if (page.dirty && page.dirty()) { page.shake(); return; }
        app._ctxMenuChannel = code;
        document.querySelector('#channel-ctx-menu [data-action="delete"]')?.click();
      }, 'pa-danger');
    }
    show('overview');
    // Si se borra el canal (o te sacan el acceso), cerrar
    page.timer = setInterval(() => { if (!findCh(app, code)) close(true); }, 1000);
    document.addEventListener('keydown', onKey, true);
  }

  // Engranaje "Editar canal" en cada canal que podrias administrar
  function mightManage(app, ch) {
    const u = app.user || {};
    const has = (p) => !!(app._hasPerm && app._hasPerm(p));
    return !!(u.isAdmin || ch.canManageSettings || (app._canModerate && app._canModerate()) ||
      has('rename_channel') || has('rename_sub_channel') || has('set_channel_topic') || has('manage_webhooks') || has('delete_channel'));
  }
  function addGears(app) {
    const list = document.getElementById('channel-list');
    if (!list) return;
    for (const item of list.querySelectorAll('.channel-item[data-code]')) {
      if (item.querySelector('.puente-canal-gear') || item.classList.contains('dm-item')) continue;
      const ch = findCh(app, item.dataset.code);
      if (!ch || ch.is_dm || !mightManage(app, ch)) continue;
      const g = el('button', 'puente-canal-gear');
      g.type = 'button';
      g.title = 'Editar canal';
      g.innerHTML = GEAR;
      g.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); if (pc()) open(app, item.dataset.code, item); });
      const more = item.querySelector('.channel-more-btn');
      item.insertBefore(g, more || null);
    }
  }

  // "✅ Marcar como leido" -> "Marcar como leido" (Discord no pone iconos)
  function dropIcons(menu) {
    for (const b of menu.querySelectorAll('.channel-ctx-item')) {
      const first = b.firstChild;
      if (first && first.nodeType === 3) {
        const m = /^\s*(\S+)\s*([\s\S]*)$/.exec(first.nodeValue);
        if (m && !/[a-z0-9áéíóúñ]/i.test(m[1])) first.nodeValue = m[2];
      }
    }
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    const list = document.getElementById('channel-list');
    if (!app || !list || typeof app._openChannelCtxMenu !== 'function' || typeof app._closeChannelCtxMenu !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }

    // Mientras la pagina esta abierta, el panel de Funciones sigue apuntando a este canal
    const closeMenu = app._closeChannelCtxMenu;
    app._closeChannelCtxMenu = function (...a) {
      const r = closeMenu.apply(this, a);
      if (page) {
        this._ctxMenuChannel = page.code;
        const panel = document.getElementById('channel-functions-panel');
        if (panel && page.root.contains(panel)) panel.style.display = 'block';
      }
      return r;
    };

    // Clic derecho: el menu donde esta el mouse, con el aspecto de Discord
    let lastRight = null;
    list.addEventListener('contextmenu', (e) => { lastRight = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);
    const openMenu = app._openChannelCtxMenu;
    app._openChannelCtxMenu = function (code, btn, ...rest) {
      const r = openMenu.call(this, code, btn, ...rest);
      const menu = document.getElementById('channel-ctx-menu');
      if (menu && pc()) {
        menu.classList.add('puente-pc-canal-menu');
        dropIcons(menu);
        if (lastRight && Date.now() - lastRight.t < 300 && menu.style.visibility !== 'hidden') {
          const p = lastRight;
          menu.style.left = p.x + 'px'; menu.style.top = p.y + 'px';
          requestAnimationFrame(() => {
            const mr = menu.getBoundingClientRect();
            if (mr.right > innerWidth - 8) menu.style.left = Math.max(8, innerWidth - mr.width - 8) + 'px';
            if (mr.bottom > innerHeight - 8) menu.style.top = Math.max(8, innerHeight - mr.height - 8) + 'px';
          });
        }
      }
      return r;
    };

    new MutationObserver(() => addGears(app)).observe(list, { childList: true, subtree: true });
    addGears(app);
  })();
})();

// PC: al seleccionar texto en el cuadro de escribir (o al editar un mensaje)
// aparece arriba una barrita para darle formato, como en Discord: negrita,
// cursiva, subrayado, tachado, cita, codigo y spoiler. Pone o saca las marcas
// de formato de Haven (**, *, __, ~~, >, `, ||), asi el mensaje se ve igual en
// Haven y en Discord. (Ctrl+B, Ctrl+I y Ctrl+U ya vienen en Haven.)
(function () {
  'use strict';
  if (matchMedia('(pointer: coarse)').matches) return;
  const el = (tag, cls) => { const n = document.createElement(tag); if (cls) n.className = cls; return n; };
  const ICONS = {
    bold: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M7 4h6.5a4.5 4.5 0 0 1 3.2 7.7A4.5 4.5 0 0 1 14 20H7V4Zm3 3v3.5h3.5a1.75 1.75 0 0 0 0-3.5H10Zm0 6.5V17h4a1.75 1.75 0 0 0 0-3.5h-4Z"/></svg>',
    italic: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M10 4h8v3h-2.8l-3.4 10H15v3H7v-3h2.8l3.4-10H10V4Z"/></svg>',
    underline: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M7 4h3v7a2 2 0 0 0 4 0V4h3v7a5 5 0 0 1-10 0V4Zm-2 15h14v2H5v-2Z"/></svg>',
    strike: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 4c2.6 0 4.6 1.2 5.3 3.3l-2.8 1c-.4-1-1.3-1.5-2.5-1.5-1.4 0-2.3.6-2.3 1.5 0 .5.3.9 1 1.2H4v2h16v-2h-3.1c.1.3.1.6.1 1h0c0 .9-.2 1.6-.6 2.3h-3.3c.6-.4.9-.9.9-1.5 0-.5-.2-.8-.6-1.1L8 10.7c-.2-.4-.3-.9-.3-1.4C7.7 6.2 9.4 4 12 4Zm-4.6 11.7 2.8-1c.4 1 1.3 1.5 2.6 1.5 1.1 0 1.9-.3 2.3-.8h3.3c-.6 2.2-2.8 3.6-5.6 3.6-2.6 0-4.6-1.2-5.4-3.3Z"/></svg>',
    quote: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M4 18v-6c0-4 2.3-6.5 6-7l.6 2C8.5 7.6 7.4 9 7.3 11H10v7H4Zm10 0v-6c0-4 2.3-6.5 6-7l.6 2c-2.1.6-3.2 2-3.3 4H20v7h-6Z"/></svg>',
    code: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="m8.6 6.6 1.4 1.4-4 4 4 4-1.4 1.4L3.2 12l5.4-5.4Zm6.8 0L20.8 12l-5.4 5.4-1.4-1.4 4-4-4-4 1.4-1.4Z"/></svg>',
    spoiler: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 5c5 0 8.6 3.6 10 7-1.4 3.4-5 7-10 7s-8.6-3.6-10-7c1.4-3.4 5-7 10-7Zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0 2.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6Z"/></svg>',
  };
  const WRAP = { bold: '**', italic: '*', underline: '__', strike: '~~', code: '`', spoiler: '||' };
  const TITLES = { bold: 'Negrita (Ctrl+B)', italic: 'Cursiva (Ctrl+I)', underline: 'Subrayado (Ctrl+U)', strike: 'Tachado', quote: 'Cita', code: 'Código', spoiler: 'Spoiler' };

  let bar = null, target = null;

  const isComposer = (t) => t instanceof HTMLTextAreaElement && (['message-input', 'thread-input', 'dm-pip-input'].includes(t.id) || t.classList.contains('edit-textarea'));
  // El cuadro con emojis dibujados (mas abajo) escribe en el de Haven, que queda invisible
  const resolve = (t) => (t && t.id === 'puente-editor' ? document.getElementById('message-input') : t);
  const onEditor = () => document.activeElement && document.activeElement.id === 'puente-editor';

  // Reemplaza lo seleccionado de forma que Ctrl+Z lo deshaga
  function replaceSelection(ta, text, selStart, selEnd) {
    if (ta.classList.contains('puente-ta-oculto')) {
      ta.setRangeText(text);
      ta.setSelectionRange(selStart, selEnd);
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    ta.focus();
    let ok = false;
    try { ok = document.execCommand('insertText', false, text); } catch { ok = false; }
    if (!ok) { ta.setRangeText(text); ta.dispatchEvent(new Event('input', { bubbles: true })); }
    ta.setSelectionRange(selStart, selEnd);
  }

  function apply(kind, ta) {
    const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
    if (kind === 'quote') {
      const ls = v.lastIndexOf('\n', s - 1) + 1;
      const le = v.indexOf('\n', e); const lineEnd = le === -1 ? v.length : le;
      const block = v.slice(ls, lineEnd);
      const lines = block.split('\n');
      const all = lines.every(l => /^> /.test(l));
      const out = lines.map(l => (all ? l.replace(/^> /, '') : '> ' + l)).join('\n');
      ta.setSelectionRange(ls, lineEnd);
      replaceSelection(ta, out, ls, ls + out.length);
      return;
    }
    const m = WRAP[kind];
    const sel = v.slice(s, e);
    // Ya tiene la marca alrededor (afuera o adentro de la seleccion): sacarla
    if (v.slice(s - m.length, s) === m && v.slice(e, e + m.length) === m &&
        !(kind === 'italic' && (v[s - 2] === '*' || v[e + 1] === '*'))) {
      ta.setSelectionRange(s - m.length, e + m.length);
      replaceSelection(ta, sel, s - m.length, e - m.length);
      return;
    }
    if (sel.length >= 2 * m.length && sel.startsWith(m) && sel.endsWith(m) && !(kind === 'italic' && sel.startsWith('**'))) {
      const inner = sel.slice(m.length, sel.length - m.length);
      replaceSelection(ta, inner, s, s + inner.length);
      return;
    }
    replaceSelection(ta, m + sel + m, s + m.length, e + m.length);
  }

  // Posicion en pantalla de un caracter del cuadro (copia invisible del texto)
  function caretXY(ta, index) {
    const cs = getComputedStyle(ta);
    const div = el('div');
    for (const p of ['boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
      'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textTransform', 'wordSpacing', 'textIndent', 'tabSize']) div.style[p] = cs[p];
    div.style.position = 'absolute'; div.style.visibility = 'hidden'; div.style.whiteSpace = 'pre-wrap'; div.style.wordWrap = 'break-word'; div.style.top = '0'; div.style.left = '-9999px';
    div.textContent = ta.value.slice(0, index);
    const span = el('span'); span.textContent = ta.value.slice(index) || '.';
    div.appendChild(span);
    document.body.appendChild(div);
    const r = ta.getBoundingClientRect();
    const x = r.left + span.offsetLeft - ta.scrollLeft;
    const y = r.top + span.offsetTop - ta.scrollTop;
    div.remove();
    return { x, y };
  }

  function hide() { if (bar) bar.style.display = 'none'; target = null; }

  function show(ta) {
    if (!bar) {
      bar = el('div', 'puente-formato');
      bar.id = 'puente-formato';
      const groups = [['bold', 'italic', 'underline', 'strike'], ['quote', 'code'], ['spoiler']];
      groups.forEach((g, i) => {
        if (i) bar.appendChild(el('span', 'puente-formato-sep'));
        for (const k of g) {
          const b = el('button', 'puente-formato-btn');
          b.type = 'button'; b.title = TITLES[k]; b.innerHTML = ICONS[k]; b.dataset.k = k;
          b.addEventListener('mousedown', (ev) => ev.preventDefault()); // que no se pierda la seleccion
          b.addEventListener('click', () => { if (target) { apply(k, target); setTimeout(() => target && place(target), 30); } });
          bar.appendChild(b);
        }
      });
      document.body.appendChild(bar);
    }
    target = ta;
    bar.style.display = 'flex';
    place(ta);
  }

  function place(ta) {
    if (!bar || ta.selectionStart === ta.selectionEnd) { hide(); return; }
    let a, b, r;
    const sel = onEditor() && window.getSelection();
    if (sel && sel.rangeCount) {
      r = document.getElementById('puente-editor').getBoundingClientRect();
      const rr = sel.getRangeAt(0).getBoundingClientRect();
      a = { x: rr.left, y: rr.top }; b = { x: rr.right, y: rr.top };
    } else { a = caretXY(ta, ta.selectionStart); b = caretXY(ta, ta.selectionEnd); r = ta.getBoundingClientRect(); }
    const sameLine = Math.abs(a.y - b.y) < 2;
    let x = sameLine ? (a.x + b.x) / 2 : r.left + r.width / 2;
    const top = Math.max(r.top, Math.min(a.y, b.y));
    const w = bar.offsetWidth, h = bar.offsetHeight;
    x = Math.max(8 + w / 2, Math.min(window.innerWidth - 8 - w / 2, x));
    bar.style.left = (x - w / 2) + 'px';
    bar.style.top = Math.max(8, top - h - 8) + 'px';
  }

  // Como en Discord: mientras se arrastra para seleccionar no aparece; recien al soltar
  let dragging = false;
  document.addEventListener('mousedown', (e) => { if (!(bar && bar.contains(e.target))) dragging = true; }, true);
  window.addEventListener('blur', () => { dragging = false; });
  function check() {
    if (dragging) { hide(); return; }
    const ta = resolve(document.activeElement);
    if (isComposer(ta) && ta.selectionStart !== ta.selectionEnd) show(ta); else hide();
  }

  document.addEventListener('selectionchange', () => { if (bar && bar.style.display !== 'none' || isComposer(resolve(document.activeElement))) setTimeout(check, 0); });
  document.addEventListener('mouseup', () => { dragging = false; setTimeout(check, 0); }, true);
  document.addEventListener('keyup', (e) => { if (e.shiftKey || (e.key || '').startsWith('Arrow') || e.key === 'a') setTimeout(check, 0); }, true);
  document.addEventListener('focusout', () => setTimeout(check, 0), true);
  window.addEventListener('resize', hide);
  document.addEventListener('scroll', () => { if (target) place(target); }, true);

  // Ctrl+B, Ctrl+I y Ctrl+U ya los maneja Haven (_handleMarkdownShortcuts)
})();

// PC: los emojis del servidor (:nombre:) se ven como imagen mientras escribis,
// como en Discord. El cuadro de escribir de Haven (#message-input) sigue siendo
// el que manda: queda invisible debajo, con el mismo texto y la misma seleccion,
// y todo lo de Haven sigue enganchado a el (enviar con Enter, @menciones,
// :emojis:, #canales, /comandos, listas, Ctrl+B/I/U, pegar imagenes, "esta
// escribiendo", editar el ultimo mensaje con la flecha). Encima va un cuadro
// que muestra el mismo texto con los emojis dibujados y le pasa cada tecla al
// de Haven. Si algo no cuadra, el cuadro nuevo se saca solo y queda el de Haven.
// Para apagarlo en un navegador: localStorage puente_editor = 'no'.
(function () {
  'use strict';
  if (matchMedia('(pointer: coarse)').matches) return;
  try { if (localStorage.getItem('puente_editor') === 'no') return; } catch { /* sin almacenamiento */ }
  const NATIVE = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  const EMOJI_RE = /:([a-zA-Z0-9_-]+):/g;
  const STYLE_PROPS = ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'color', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'backgroundColor', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
    'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'borderRadius', 'boxSizing', 'textAlign',
    'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'order'];

  let app = null, ta = null, ed = null, alive = false;
  let busy = false;          // el cambio lo hizo el cuadro nuevo: no redibujar
  let composing = false;     // escribiendo con acentos o un teclado de otro idioma
  let lastValue = '';
  let inputPending = false;  // a Haven le falta el aviso de que cambio el texto
  const flushInput = () => { if (!inputPending) return; inputPending = false; busy = true; try { ta.dispatchEvent(new Event('input', { bubbles: true })); } finally { busy = false; } if (getVal() !== lastValue) toEditor(); };
  let pending = false;       // Haven cambio el texto y falta mostrarlo: no pisarle el cursor
  const scheduleToEditor = () => { pending = true; setTimeout(() => { pending = false; toEditor(); }, 0); };
  const undo = [], redo = [];
  let undoTimer = null;

  const findEmoji = (name) => { try { return app && typeof app._findNamedEmoji === 'function' ? app._findNamedEmoji(name) : null; } catch { return null; } };
  const getVal = () => NATIVE.get.call(ta);
  const setVal = (v) => NATIVE.set.call(ta, v);

  // ── Texto <-> cuadro nuevo ─────────────────────────────
  // Arma lo que se ve a partir del texto, sin cambiar ni un caracter: los
  // emojis del servidor como imagen, el formato de Haven aplicado (negrita,
  // cursiva, subrayado, tachado, codigo, spoiler, cita) con sus marcas en gris, y
  // @everyone, @here, las @menciones y los #canales resaltados, como en Discord.
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const attr = (s) => esc(s).replace(/"/g, '&quot;');
  const RULES = [
    { re: /`([^`\n]+)`/, cls: 'code', m: '`' },
    { re: /\|\|([^\n]+?)\|\|/, cls: 'spoiler', m: '||' },
    { re: /\*\*([^\n]+?)\*\*/, cls: 'bold', m: '**' },
    { re: /__([^\n]+?)__/, cls: 'underline', m: '__' },
    { re: /~~([^\n]+?)~~/, cls: 'strike', m: '~~' },
    { re: /(?<!\*)\*(?![\s*])([^\n*]+?)(?<![\s*])\*(?!\*)/, cls: 'italic', m: '*' },
  ];
  function leaf(t) {
    let out = '', last = 0;
    t.replace(EMOJI_RE, (m, name, at) => {
      const em = findEmoji(name);
      if (!em || !em.url) return m;
      out += esc(t.slice(last, at));
      out += '<img class="puente-ed-emoji" src="' + attr(em.url) + '" alt="' + attr(m) + '" data-t="' + attr(m) + '" draggable="false">';
      last = at + m.length;
      return m;
    });
    return out + esc(t.slice(last));
  }
  let knownCache = null, knownKey = null;
  function known() {
    const key = [app.channelMembers, app.channelMembers && app.channelMembers.length, app.channels, app.channels && app.channels.length];
    if (knownCache && knownKey && key.every((k, i) => k === knownKey[i])) return knownCache;
    knownKey = key;
    const users = new Set(), chans = new Set();
    try { for (const m of (app.channelMembers || [])) if (m && m.username) users.add(String(m.username).toLowerCase()); } catch { /* sin lista */ }
    try { for (const c of (app.channels || [])) if (c && !c.is_dm && c.name) chans.add(String(c.name).toLowerCase()); } catch { /* sin lista */ }
    knownCache = { users, chans };
    return knownCache;
  }
  // Los simbolos que van a tener tarjeta ($UMAC, $BTC, $BLUE), en azul como en X: los elige (puente-cotizas)
  // sobre todo el texto (posiciones desde el principio) y aca se marcan donde caen. Solo cambia el color: el texto
  // es el mismo, letra por letra
  let tics = [];
  function tick(t, o) {
    let out = '', last = 0;
    for (const [a, b] of tics) {
      if (a < o + last || b > o + t.length) continue;
      out += leaf(t.slice(last, a - o)) + '<span class="ped-tic">' + esc(t.slice(a - o, b - o)) + '</span>';
      last = b - o;
    }
    return out + leaf(t.slice(last));
  }
  let names = null;
  function mentions(t, o) {
    if (!names) names = known();
    let out = '', last = 0;
    t.replace(/(^|[^\w@#&])([@#])([\p{L}\p{N}_.-]{1,50})/gu, (full, pre, sym, name, at) => {
      const low = name.toLowerCase();
      const ok = sym === '@' ? (low === 'everyone' || low === 'here' || names.users.has(low)) : names.chans.has(low);
      if (!ok) return full;
      const start = at + pre.length;
      out += tick(t.slice(last, start), o + last) + '<span class="ped-mention">' + leaf(sym + name) + '</span>';
      last = start + 1 + name.length;
      return full;
    });
    return out + tick(t.slice(last), o + last);
  }
  function fmt(t, o) {
    let best = null;
    for (const r of RULES) { const x = r.re.exec(t); if (x && (!best || x.index < best.x.index)) best = { r, x }; }
    if (!best) return mentions(t, o);
    const { r, x } = best;
    const mk = '<span class="ped-mk">' + esc(r.m) + '</span>';
    const inner = r.cls === 'code' ? esc(x[1]) : fmt(x[1], o + x.index + r.m.length);
    return mentions(t.slice(0, x.index), o) + '<span class="ped-' + r.cls + '">' + mk + '<span class="ped-in">' + inner + '</span>' + mk + '</span>' + fmt(t.slice(x.index + x[0].length), o + x.index + x[0].length);
  }
  function markup(value) {
    names = null;
    try { tics = typeof window.puenteCotizasTexto === 'function' ? window.puenteCotizasTexto(value) : []; } catch { tics = []; }
    let o = 0;
    const html = value.split('\n').map(line => {
      const lo = o; o += line.length + 1;
      const q = /^> /.exec(line);
      return q ? '<span class="ped-quote"><span class="ped-mk">&gt; </span>' + fmt(line.slice(2), lo + 2) + '</span>' : fmt(line, lo);
    }).join('<br>');
    return value.endsWith('\n') ? html + '<br data-fin="1">' : html;
  }
  function render(value, s, e) {
    ed.innerHTML = markup(value);
    ed.classList.toggle('puente-ed-vacio', value === '');
    if (s != null && document.activeElement === ed) setSel(s, e == null ? s : e);
  }

  // Recorre el cuadro nuevo en orden y arma el texto (y, si se pide, el indice de un punto)
  function walk(stopNode, stopOffset) {
    let out = '', found = null;
    const visit = (node, isFirstBlock) => {
      for (let i = 0; i < node.childNodes.length; i++) {
        if (node === stopNode && i === stopOffset && found === null) found = out.length;
        const c = node.childNodes[i];
        if (c.nodeType === 3) {
          if (c === stopNode && found === null) found = out.length + Math.min(stopOffset, c.nodeValue.length);
          out += c.nodeValue.replace(/​/g, '');
        } else if (c.nodeName === 'BR') {
          // El ultimo <br> que deja el navegador para que se vea el renglon (al borrar todo, o la
          // ultima letra de una linea) no es un Enter: el nuestro lleva data-fin
          if (!c.dataset.fin && c !== ed.lastChild) out += '\n';
        } else if (c.nodeName === 'IMG') {
          out += c.dataset.t || c.alt || '';
        } else if (c.nodeType === 1) {
          const block = /^(DIV|P)$/.test(c.nodeName);
          if (block && out.length && !out.endsWith('\n')) out += '\n';
          visit(c, false);
        }
      }
      if (node === stopNode && stopOffset >= node.childNodes.length && found === null) found = out.length;
    };
    visit(ed, true);
    return { text: out, index: found };
  }
  const serialize = () => walk(null, 0).text;

  function getSel() {
    const sel = window.getSelection();
    if (!sel.rangeCount || !ed.contains(sel.anchorNode)) { const n = getVal().length; return { s: n, e: n }; }
    const r = sel.getRangeAt(0);
    const a = walk(r.startContainer, r.startOffset).index, b = walk(r.endContainer, r.endOffset).index;
    return { s: a == null ? 0 : a, e: b == null ? (a || 0) : b };
  }
  // Punto del DOM para un indice del texto
  function pointAt(index) {
    let pos = 0, res = null;
    const visit = (node) => {
      for (let i = 0; i < node.childNodes.length && !res; i++) {
        const c = node.childNodes[i];
        if (c.nodeType === 3) {
          const len = c.nodeValue.length;
          if (index <= pos + len) { res = [c, index - pos]; return; }
          pos += len;
        } else if (c.nodeName === 'BR') {
          if (c.dataset.fin || c === ed.lastChild) continue;
          if (index <= pos) { res = [node, i]; return; }
          pos += 1;
        } else if (c.nodeName === 'IMG') {
          const len = (c.dataset.t || c.alt || '').length;
          if (index <= pos) { res = [node, i]; return; }
          pos += len;
          if (index < pos) { res = [node, i + 1]; return; }
        } else if (c.nodeType === 1) visit(c);
      }
    };
    visit(ed);
    return res || [ed, ed.childNodes.length - (ed.lastChild && ed.lastChild.dataset && ed.lastChild.dataset.fin ? 1 : 0)];
  }
  function setSel(s, e) {
    try {
      const [n1, o1] = pointAt(s), [n2, o2] = pointAt(e);
      const r = document.createRange(); r.setStart(n1, o1); r.setEnd(n2, o2);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
    } catch { /* seleccion fuera de rango */ }
  }

  // Lo que se ve ya no corresponde al texto (un emoji o una marca de formato nuevos, o
  // algo que metio el navegador): hay que redibujar
  const needsRender = (text) => ed.innerHTML !== markup(text);

  // ── Del cuadro nuevo al de Haven ───────────────────────
  function pushUndo(force) {
    const snap = { v: getVal(), s: ta.selectionStart, e: ta.selectionEnd };
    if (undo.length && undo[undo.length - 1].v === snap.v) return;
    if (force) { undo.push(snap); if (undo.length > 200) undo.shift(); redo.length = 0; return; }
    clearTimeout(undoTimer);
    if (!undo.length) undo.push(snap);
    undoTimer = setTimeout(() => { if (!undo.length || undo[undo.length - 1].v !== getVal()) { undo.push({ v: getVal(), s: ta.selectionStart, e: ta.selectionEnd }); if (undo.length > 200) undo.shift(); } }, 600);
    redo.length = 0;
  }

  function fromEditor() {
    if (!alive) return;
    const text = serialize();
    const { s, e } = getSel();
    // Mas largo que el maximo de Haven (2000): como el cuadro de Haven, no entra
    if (ta.maxLength > 0 && text.length > ta.maxLength) { const back = Math.max(0, s - (text.length - lastValue.length)); render(lastValue, back, back); return; }
    const changed = text !== getVal();
    if (changed) pushUndo(false);
    busy = true;
    try {
      if (changed) setVal(text);
      ta.setSelectionRange(s, e);
      lastValue = text;
      if (changed && !inputPending) { inputPending = true; setTimeout(flushInput, 0); }
    } finally { busy = false; }
    if (!composing && needsRender(text)) { render(text, s, e); check(text); }
    ed.classList.toggle('puente-ed-vacio', text === '');
  }

  // ── Del de Haven al cuadro nuevo ───────────────────────
  function toEditor() {
    if (!alive) return;
    const v = getVal();
    lastValue = v;
    const s = ta.selectionStart, e = ta.selectionEnd;
    render(v, s, e);
    check(v);
  }

  // Control: lo que muestra el cuadro nuevo tiene que ser exactamente el texto de Haven
  function check(expected) {
    if (composing) return;
    const got = serialize();
    if (got !== expected) {
      render(expected, ta.selectionStart, ta.selectionEnd);
      if (serialize() !== expected) fail('el texto no coincide');
    }
  }

  let selQueued = false;
  function syncSelToTa(now) {
    if (now !== true) { if (!selQueued) { selQueued = true; requestAnimationFrame(() => { selQueued = false; syncSelToTa(true); }); } return; }
    if (!alive || pending || document.activeElement !== ed) return;
    const { s, e } = getSel();
    try { ta.setSelectionRange(s, e); } catch { /* nada */ }
  }

  // ── Teclas: primero las ve Haven ───────────────────────
  function forwardKey(e) {
    syncSelToTa(true);
    flushInput();
    const ev = new KeyboardEvent('keydown', { key: e.key, code: e.code, location: e.location, repeat: e.repeat, isComposing: e.isComposing,
      shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, bubbles: false, cancelable: true });
    const before = getVal();
    ta.dispatchEvent(ev);
    return { prevented: ev.defaultPrevented, changed: getVal() !== before };
  }

  function insertAtSel(text) {
    const { s, e } = getSel();
    if (ta.maxLength > 0) text = text.slice(0, Math.max(0, ta.maxLength - (getVal().length - (e - s))));
    if (!text) return;
    pushUndo(true);
    busy = true;
    try {
      ta.setRangeText(text, s, e, 'end');
      lastValue = getVal();
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    } finally { busy = false; }
    render(getVal(), ta.selectionStart, ta.selectionEnd);
    check(getVal());
  }

  function onKeyDown(e) {
    if (!alive) return;
    if (e.isComposing || composing) return;
    const mod = e.ctrlKey || e.metaKey;
    // Deshacer / rehacer propios (el cuadro se redibuja, el del navegador no sirve)
    const tecla = String(e.key || '').toLowerCase();
    if (mod && !e.altKey && (tecla === 'z' || tecla === 'y')) {
      e.preventDefault();
      const back = tecla === 'z' && !e.shiftKey;
      const from = back ? undo : redo, to = back ? redo : undo;
      const cur = { v: getVal(), s: ta.selectionStart, e: ta.selectionEnd };
      let snap = from.pop();
      while (snap && snap.v === cur.v) snap = from.pop();
      if (!snap) return;
      to.push(cur);
      busy = true;
      try { setVal(snap.v); ta.setSelectionRange(snap.s, snap.e); lastValue = snap.v; ta.dispatchEvent(new Event('input', { bubbles: true })); } finally { busy = false; }
      render(snap.v, snap.s, snap.e);
      return;
    }
    const r = forwardKey(e);
    if (r.prevented) {
      e.preventDefault();
      if (r.changed) pushUndo(true);
      // Haven ya actuo (envio, eligio una sugerencia, formato, listas...): mostrar su texto
      scheduleToEditor();
      return;
    }
    if (r.changed) { pushUndo(true); scheduleToEditor(); }
    // Enter que Haven no uso (Shift+Enter): salto de linea, como en el cuadro de Haven
    if (e.key === 'Enter') { e.preventDefault(); insertAtSel('\n'); return; }
    // Tab que Haven no uso: que no salga del cuadro escribiendo nada raro (igual que el de Haven)
  }

  function onPaste(e) {
    if (!alive) return;
    // Fotos y archivos: directo a la cola de Haven (como su pegar del cuadro; un enlace solo sigue siendo un enlace).
    // Firefox no le pasa los archivos del portapapeles al evento armado a mano de abajo, asi que ahi no se podian pegar
    const cd = e.clipboardData;
    let archivos = [];
    try { archivos = cd ? Array.from(cd.items || []).filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter(Boolean) : []; } catch { archivos = []; }
    if (!archivos.length && cd && cd.files && cd.files.length) archivos = Array.from(cd.files);
    const soloEnlace = /^https?:\/\/\S+$/i.test(((cd && cd.getData('text/plain')) || '').trim());
    if (archivos.length && !soloEnlace && window.app && typeof window.app._queueComposerFiles === 'function') {
      e.preventDefault();
      window.app._queueComposerFiles(archivos);
      return;
    }
    syncSelToTa(true);
    flushInput();
    const before = getVal();
    let ev = null;
    try { ev = new ClipboardEvent('paste', { clipboardData: e.clipboardData, bubbles: false, cancelable: true }); } catch { ev = null; }
    e.preventDefault();
    if (ev && e.clipboardData) {
      ta.dispatchEvent(ev);
      if (ev.defaultPrevented) { if (getVal() !== before) pushUndo(true); scheduleToEditor(); return; } // imagenes, o un enlace sobre texto elegido
    }
    const text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    if (text) insertAtSel(text.replace(/\r\n?/g, '\n'));
  }

  // ── Arranque ───────────────────────────────────────────
  function copyStyles() {
    const hidden = ta.classList.contains('puente-ta-oculto');
    if (hidden) ta.classList.remove('puente-ta-oculto');
    // (sin el azul de los simbolos de antes de arrancar (puente-tickers-al-escribir), que vuelve transparente su letra)
    const tic = ta.classList.contains('pc-tic-on');
    if (tic) ta.classList.remove('pc-tic-on');
    const prevH = ta.style.height; ta.style.height = 'auto';
    const cs = getComputedStyle(ta);
    for (const p of STYLE_PROPS) ed.style[p] = cs[p];
    // Alto minimo de una linea (no el que tenga el cuadro de Haven en ese momento, que crece con el texto)
    const lh = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 16) * 1.2;
    const oneLine = lh + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    ed.style.minHeight = Math.max(parseFloat(cs.minHeight) || 0, oneLine) + 'px';
    ta.style.height = prevH;
    if (tic) ta.classList.add('pc-tic-on');
    if (hidden) ta.classList.add('puente-ta-oculto');
    ed.style.setProperty('--puente-ed-ph', getComputedStyle(ta, '::placeholder').color || '#80848e');
    // Como Discord: en la PC el cuadro crece hasta la mitad de la ventana antes de desplazarse
    ed.style.maxHeight = window.innerWidth <= 480 ? '90px' : '50vh';
  }
  function syncAttrs() {
    ed.dataset.placeholder = ta.placeholder || '';
    const off = !!ta.disabled || !!ta.readOnly;
    ed.contentEditable = off ? 'false' : 'true';
    ed.classList.toggle('puente-ed-off', off);
  }

  function fail(why) {
    if (!alive) return;
    alive = false;
    console.warn('[puente] cuadro con emojis apagado (' + why + '); queda el de Haven');
    try {
      const v = getVal();
      ed.remove();
      ta.classList.remove('puente-ta-oculto');
      delete ta.value; delete ta.focus; delete ta.blur; delete ta.style.height;
      NATIVE.set.call(ta, v);
    } catch { /* nada */ }
  }

  function start() {
    ta = document.getElementById('message-input');
    if (!ta || ta.tagName !== 'TEXTAREA' || document.getElementById('puente-editor')) return false;
    ed = document.createElement('div');
    ed.id = 'puente-editor';
    ed.className = 'puente-editor';
    ed.setAttribute('role', 'textbox');
    ed.setAttribute('aria-multiline', 'true');
    ed.setAttribute('dir', 'auto');
    ed.spellcheck = true;
    ta.parentNode.insertBefore(ed, ta);
    copyStyles(); syncAttrs();
    ta.classList.add('puente-ta-oculto');
    alive = true;
    // Haven le cambia el alto en cada letra (alto automatico y despues el que entra). Escondido, el tema
    // lo deja en 1px igual, pero el cambio obligaba a recalcular los estilos de toda la pagina: mientras
    // esta el cuadro nuevo, ese alto no se toca
    try {
      Object.defineProperty(ta.style, 'height', {
        configurable: true,
        get() { return this.getPropertyValue('height'); },
        set(v) { if (!alive) this.setProperty('height', v); },
      });
    } catch { /* si no se puede, Haven lo cambia como siempre */ }
    lastValue = getVal();
    render(lastValue);

    // El de Haven cambia por su cuenta (envio, sugerencias, selector de emojis, borrador...)
    Object.defineProperty(ta, 'value', {
      configurable: true,
      get() { return NATIVE.get.call(this); },
      set(v) { NATIVE.set.call(this, v); if (!busy) { lastValue = NATIVE.get.call(this); scheduleToEditor(); } },
    });
    ta.addEventListener('input', () => { if (!busy) scheduleToEditor(); });
    // Lo que enfoca el cuadro de Haven enfoca el nuevo
    const nativeFocus = HTMLTextAreaElement.prototype.focus, nativeBlur = HTMLTextAreaElement.prototype.blur;
    ta.focus = function () { if (!alive) return nativeFocus.apply(this, arguments); ed.focus(); if (!pending) setSel(ta.selectionStart, ta.selectionEnd); };
    ta.blur = function () { if (!alive) return nativeBlur.apply(this, arguments); ed.blur(); };
    ta.addEventListener('focus', () => { if (alive) { ed.focus(); if (!pending) setSel(ta.selectionStart, ta.selectionEnd); } });
    new MutationObserver(syncAttrs).observe(ta, { attributes: true, attributeFilter: ['placeholder', 'disabled', 'readonly'] });

    ed.addEventListener('keydown', onKeyDown);
    ed.addEventListener('input', () => { if (!composing) fromEditor(); });
    ed.addEventListener('compositionstart', () => { composing = true; });
    ed.addEventListener('compositionend', () => { composing = false; fromEditor(); });
    ed.addEventListener('paste', onPaste);
    ed.addEventListener('drop', (e) => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('text/plain') && !(e.dataTransfer.files || []).length) { e.preventDefault(); const t = e.dataTransfer.getData('text/plain'); if (t) insertAtSel(t); } });
    ed.addEventListener('blur', () => { try { ta.dispatchEvent(new FocusEvent('blur')); } catch { /* nada */ } });
    document.addEventListener('selectionchange', syncSelToTa);
    window.addEventListener('resize', () => { if (alive) copyStyles(); });

    // Si Haven ya habia puesto el cursor en su cuadro, pasarlo al nuevo
    if (document.activeElement === ta) { const s0 = ta.selectionStart, e0 = ta.selectionEnd; ed.focus(); setSel(s0, e0); }
    // Por si algo cambia el texto de Haven sin avisar (setRangeText sin evento)
    setInterval(() => { if (alive && !busy && !composing && getVal() !== lastValue) toEditor(); }, 300);
    return true;
  }

  let tries = 0;
  (function wait() {
    app = window.app;
    if (!app || typeof app._findNamedEmoji !== 'function' || !document.getElementById('message-input')) { if (++tries < 120) setTimeout(wait, 500); return; }
    try { if (!start()) return; } catch (err) { console.warn('[puente] cuadro con emojis:', err); fail('error al arrancar'); }
    window.addEventListener('error', (ev) => { if (ev && ev.filename && /\/puente\/aviso\.js/.test(ev.filename) && /editor|puente-ed/i.test(String(ev.message))) fail('error'); });
  })();
})();

// Al volver a CV Chat (Alt+Tab, otra pestaña, la ventana que estaba tapada): el que estaba leyendo lo ultimo
// sigue pegado abajo, sin el saltito para arriba. Haven descarga las imagenes cuando la pagina queda oculta un
// rato (en Windows, una ventana tapada por otra cuenta como oculta) y al volver las carga de nuevo; mientras se
// reacomoda, esto lo deja abajo en el mismo cuadro (antes de que se dibuje), durante 2 segundos. Si la persona
// scrollea en ese rato, se deja de hacer.
(function () {
  'use strict';
  const VENTANA = 2000;
  let hasta = 0, ro = null, abajo = false, alto = 0;
  const msgs = () => document.getElementById('messages');
  const pegado = () => { const a = window.app, m = msgs(); return !!(a && a._coupledToBottom) || !!(m && m.scrollHeight - m.scrollTop - m.clientHeight <= 4); };
  const bajar = () => { const m = msgs(); if (m && Date.now() < hasta) { m.scrollTop = m.scrollHeight; alto = m.scrollTop; } };
  function anotar() { abajo = pegado(); }
  function volver() {
    const m = msgs();
    if (!m || !window.ResizeObserver || (!abajo && !pegado())) return;
    hasta = Date.now() + VENTANA;
    if (!ro) ro = new ResizeObserver(bajar);
    ro.disconnect(); ro.observe(m); for (const c of m.children) ro.observe(c);
    bajar();
    setTimeout(() => { if (Date.now() >= hasta && ro) ro.disconnect(); }, VENTANA + 100);
  }
  const cortar = () => { hasta = 0; if (ro) ro.disconnect(); };
  addEventListener('blur', anotar);
  addEventListener('focus', volver);
  document.addEventListener('visibilitychange', () => { if (document.hidden) anotar(); else volver(); });
  // la persona scrollea: se deja de hacer
  addEventListener('wheel', cortar, { passive: true, capture: true });
  addEventListener('touchmove', cortar, { passive: true, capture: true });
  addEventListener('keydown', (e) => { if (/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End)$/.test(e.key)) cortar(); }, { capture: true });
  // algo que lo sube sin cambiar de tamaño (un reacomodo de Haven): vuelve abajo
  document.addEventListener('scroll', (e) => { const m = msgs(); if (m && e.target === m && Date.now() < hasta && m.scrollTop < alto - 1) bajar(); }, { capture: true, passive: true });
})();

// Sin el temblor de los emojis animados al abrir: cuando la animacion esta en
// "al pasar el mouse", Haven deja quieto cada GIF recien despues de que carga, y
// en ese ratito se lo ve moverse. Mientras tanto queda invisible (ocupando su
// lugar, asi no se mueve el texto). Si Haven no lo pudo frenar, a los 1,5 s se
// muestra igual.
(function () {
  'use strict';
  const SEL = 'img.custom-emoji, img.chat-image, img.reaction-custom-emoji';
  const timers = new WeakMap();
  function update(img) {
    const src = img.getAttribute('src') || '';
    const waiting = img.dataset.chatAnimatedSrc && img.dataset.chatAnimPlaying !== '1' && !src.startsWith('data:');
    if (waiting && !img.classList.contains('puente-congelando')) {
      img.classList.add('puente-congelando');
      timers.set(img, setTimeout(() => img.classList.remove('puente-congelando'), 1500));
    } else if (!waiting && img.classList.contains('puente-congelando')) {
      img.classList.remove('puente-congelando');
      clearTimeout(timers.get(img));
    }
  }
  function start() {
    new MutationObserver((muts) => {
      for (const m of muts) if (m.target.nodeType === 1 && m.target.matches(SEL)) update(m.target);
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-chat-animated-src', 'data-chat-anim-playing', 'src'] });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

// Saca la pantalla de carga (vincular.js) cuando la app ya esta lista: canales
// cargados, mensajes del canal dibujados, la letra del tema lista y nada
// moviendose por un momento. Asi no se ve la pagina vacia de Haven ni el
// reacomodo del primer segundo.
(function () {
  'use strict';
  const root = document.documentElement;
  const done = () => root.classList.add('puente-listo');
  let token = null;
  try { token = localStorage.getItem('haven_token'); } catch { /* sin almacenamiento */ }
  if (!token) { done(); return; }           // sin sesion: Haven lleva al inicio de sesion
  setTimeout(done, 8000);                    // pase lo que pase
  // Ya entro alguna vez en este navegador (no como invitado): la pantalla de entrar le muestra primero el
  // formulario en el celular (login.js)
  try { if (!/"isGuest":\s*true/.test(localStorage.getItem('haven_user') || '')) localStorage.setItem('cv_ya_entro', '1'); } catch { /* sin almacenamiento */ }
  const t0 = Date.now();
  let fonts = false, last = Date.now(), firstMsg = 0;
  try { document.fonts.ready.then(() => { fonts = true; }); } catch { fonts = true; }
  const watch = () => {
    for (const id of ['messages', 'channel-list', 'dm-list']) {
      const n = document.getElementById(id);
      if (n) new MutationObserver(() => { last = Date.now(); }).observe(n, { childList: true, subtree: true, characterData: true });
    }
  };
  if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch);
  (function check() {
    if (root.classList.contains('puente-listo')) return;
    const app = window.app;
    const msgs = document.getElementById('messages');
    const channels = !!(app && Array.isArray(app.channels) && app.channels.length);
    const hasMsgs = !!(msgs && msgs.querySelector('[data-msg-id]'));
    if (hasMsgs && !firstMsg) firstMsg = Date.now();
    const shown = !!(app && app.currentChannel && msgs && (hasMsgs || Date.now() - t0 > 3000));
    // Quieto un momento, o como mucho 1,2 s despues de que aparecen los mensajes (las vistas
    // previas de enlaces pueden seguir cargando, y no vale la pena hacer esperar mas)
    const settled = Date.now() - last > 300 || (firstMsg && Date.now() - firstMsg > 1200);
    // El invitado (jugar sin cuenta, login.js) no tiene canales: listo cuando ya estan los juegos
    const invitado = !!(app && app.user && app.user.isGuest) && fonts && (!!document.querySelector('.puente-jg') || Date.now() - t0 > 1500);
    if ((channels && shown && fonts && settled) || invitado) {
      requestAnimationFrame(() => requestAnimationFrame(done));
      return;
    }
    setTimeout(check, 100);
  })();
})();

// Quien entro como invitado (jugar sin cuenta, login.js) no tiene canales: Haven le dejaba la bienvenida vacia ("Bienvenido
// a CV Chat", con el banner viejo) y la columna de la izquierda sin nada. En su lugar (html.puente-invitado; el tema
// esconde lo de Haven):
// - al cerrar Juegos, su pantalla de inicio: la invitacion a crear la cuenta y lo que pasa en el club para que se quede
//   (el desafio del dia, las mesas que esperan rival, los rankings del mes, jugar con un amigo, un pedacito del chat, el
//   Marketplace y el foro);
// - en la columna de la izquierda: lo que pasa ahora en el club y los juegos, con cuanta gente hay en cada uno.
// Los datos: /puente/api/portada (lo mismo que ve la pantalla de entrar), la sala de cada juego (su "inicio", como la
// biblioteca) y /puente/api/juegos/desafio (desafio.js). Se actualizan cada minuto mientras se ven. Los enlaces a los
// juegos y a las mesas son enlaces comunes (/app?juegos=pool, /app?truco=<id>): los abre aca mismo el de Juegos.
(function () {
  'use strict';
  if (window.name === 'cv-ventana') return;
  let tok = '';
  try { tok = localStorage.getItem('haven_token') || ''; } catch { return; }
  let invitado = false;
  try { invitado = JSON.parse(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).isGuest === true; } catch { /* no es */ }
  if (!invitado) return;
  document.documentElement.classList.add('puente-invitado');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const num = (n) => (Number(n) || 0).toLocaleString('es-AR');
  const dominio = location.hostname.replace(/^chat\./, '');
  const MERCADO = 'https://marketplace.' + dominio + '/', FORO = 'https://foro.' + dominio + '/';
  const toast = (t) => { try { if (window.app && window.app._showToast) window.app._showToast(t, 'success'); } catch { /* sin aviso */ } };
  // Sale de la cuenta temporal (se borra al irse) y va a crear la suya o a entrar con la que tiene
  const salirA = (url) => {
    try { ['haven_token', 'haven_user'].forEach((k) => localStorage.removeItem(k)); ['puente_jugar', 'puente_inv'].forEach((k) => sessionStorage.removeItem(k)); } catch { /* sin almacenamiento */ }
    location.href = url;
  };
  // Donde esta: la mesa abierta (/app?truco=<mesa>), el juego (/app?juegos=pool) o el chat. Para volver ahi despues de
  // quedarse con el nombre, o si se le corto la sesion (login.js lo hace entrar de nuevo, con el mismo nombre)
  // (la mesa va con el id del juego, como las de portada.js; la sala, con el de su enlace)
  function lugar() {
    try {
      const J = window.puenteJuegos;
      if (!J || !J.abierto()) return { donde: '/app', sala: '/app' };
      const f = (fichas || []).find((x) => x.id === J.juego());
      if (!f) return { donde: '/app?juegos', sala: '/app?juegos' };
      const sala = '/app?juegos=' + encodeURIComponent((f.enlace && f.enlace.param) || f.id);
      const g = f.cliente && f.cliente.tipo === 'pantalla' && window[f.cliente.global];
      const mesa = g && typeof g.abierta === 'function' && g.abierta();
      return { donde: mesa ? '/app?' + f.id + '=' + encodeURIComponent(mesa) : sala, sala };
    } catch { return { donde: '/app', sala: '/app' }; }
  }
  const donde = () => lugar().donde;
  // Para login.js: con que nombre y donde estaba (solo en esta pestaña: si cierra y vuelve otro dia, elige de nuevo)
  const anotar = () => {
    try {
      const u = (window.app && window.app.user) || JSON.parse(localStorage.getItem('haven_user') || '{}');
      if (u && u.username && sessionStorage.getItem('puente_jugar')) sessionStorage.setItem('puente_inv', JSON.stringify({ nombre: u.username, ...lugar(), at: Date.now() }));
    } catch { /* sin almacenamiento */ }
  };
  setInterval(anotar, 20e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') anotar(); });
  addEventListener('pagehide', anotar);
  // Salir (el boton de la cuenta): se va de verdad, sin volver a entrar solo
  document.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('#logout-btn')) { try { ['puente_jugar', 'puente_inv'].forEach((k) => sessionStorage.removeItem(k)); } catch { /* sin almacenamiento */ } }
  }, true);

  // ── "Quedate con tu nombre" (invitados.js): su nombre de invitado pasa a ser su cuenta, sin salir de donde esta ──
  // La abren todos los "Crear mi cuenta" del invitado (aca, en Juegos y en Configuración). "Prefiero otro nombre" es el
  // registro de siempre
  let cuentaAbierta = null;
  function crearCuenta() {
    if (cuentaAbierta) return;
    let yo = {};
    try { yo = (window.app && window.app.user) || JSON.parse(localStorage.getItem('haven_user') || '{}'); } catch { yo = {}; }
    const velo = el('div', 'puente-inv-cuenta-velo');
    const c = el('div', 'puente-inv-cuenta');
    c.setAttribute('role', 'dialog'); c.setAttribute('aria-modal', 'true'); c.setAttribute('aria-labelledby', 'pic-cuenta-t');
    const x = el('button', 'pic-cuenta-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar');
    const t = el('h2', 'pic-cuenta-t', 'Quedate con tu nombre'); t.id = 'pic-cuenta-t';
    const s = el('p', 'pic-cuenta-s');
    s.append('Tu nombre de invitado, ', el('b', '', yo.username || ''), ', pasa a ser tu cuenta. Es gratis: seguís donde estás, con tus mesas, y desde ahora tus partidas quedan guardadas.');
    const f = el('form', 'pic-cuenta-form'); f.noValidate = true;
    const campo = (id, label, tipo, ayuda, auto) => {
      const w = el('div', 'pic-campo'), l = el('label', '', label), i = el('input');
      l.htmlFor = id; i.id = id; i.type = tipo; i.autocomplete = auto; i.required = true;
      w.append(l, i, el('small', '', ayuda));
      f.appendChild(w);
      return i;
    };
    const em = campo('pic-email', 'Email', 'email', 'Para recuperar la contraseña si la olvidás. No se muestra a nadie.', 'email'); em.maxLength = 200;
    const cl = campo('pic-clave', 'Contraseña', 'password', '8 caracteres o más.', 'new-password'); cl.maxLength = 128;
    const err = el('div', 'pic-cuenta-error'); err.setAttribute('role', 'alert');
    const ok = el('button', 'puente-inv-btn primario', 'Crear mi cuenta'); ok.type = 'submit';
    f.append(err, ok);
    const otros = el('div', 'pic-cuenta-otros');
    const otro = el('button', 'puente-inv-ya', 'Prefiero otro nombre'); otro.type = 'button';
    otro.addEventListener('click', () => salirA('/?registro=1'));
    const ya = el('button', 'puente-inv-ya', 'Ya tengo cuenta'); ya.type = 'button';
    ya.addEventListener('click', () => salirA('/?volver=' + encodeURIComponent(location.origin + donde())));
    otros.append(otro, ya);
    c.append(x, t, s, f, otros);
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); } };
    function cerrar() { if (!cuentaAbierta) return; velo.remove(); c.remove(); cuentaAbierta = null; document.removeEventListener('keydown', esc, true); }
    x.addEventListener('click', cerrar);
    velo.addEventListener('click', cerrar);
    document.addEventListener('keydown', esc, true);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const correo = em.value.trim(), clave = cl.value;
      if (!correo) { err.textContent = 'Poné tu email.'; em.focus(); return; }
      if (clave.length < 8) { err.textContent = 'La contraseña tiene que tener 8 caracteres o más.'; cl.focus(); return; }
      ok.disabled = true; ok.textContent = 'Creando tu cuenta…';
      let d = null;
      try {
        const r = await fetch('/puente/api/invitado/cuenta', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: correo, clave }) });
        d = await r.json().catch(() => null);
      } catch { d = null; }
      if (!d || !d.ok || !d.token) {
        ok.disabled = false; ok.textContent = 'Crear mi cuenta';
        err.textContent = (d && d.error) || 'No se pudo crear la cuenta. Probá de nuevo en un momento.';
        if (d && d.campo === 'email') em.focus(); else if (d && d.campo === 'clave') cl.focus();
        return;
      }
      // Ya es una cuenta: con su sesion nueva, de vuelta a donde estaba (ahi ya ve los canales y sus partidas cuentan)
      const ir = donde();
      try {
        localStorage.setItem('haven_token', d.token);
        localStorage.setItem('haven_user', JSON.stringify(d.user));
        localStorage.setItem('cv_ya_entro', '1');
        ['puente_jugar', 'puente_inv'].forEach((k) => sessionStorage.removeItem(k));
      } catch { /* sin almacenamiento */ }
      location.replace(ir);
    });
    document.body.append(velo, c);
    cuentaAbierta = c;
    setTimeout(() => { try { em.focus(); } catch { /* sin foco */ } }, 30);
  }
  window.puenteInvitado = { crearCuenta, donde };
  // Un enlace afuera del chat (el foro, el Marketplace): en otra pestaña, asi el invitado no pierde su lugar
  const afuera = (cls, texto, url) => { const a = el('a', cls, texto); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a; };
  // La foto de alguien, o su inicial
  function avatar(nombre, foto, cls) {
    const a = el('span', cls || 'pic-av');
    const inicial = () => { a.textContent = String(nombre || '?').trim().charAt(0).toUpperCase() || '?'; };
    if (foto) { const i = el('img'); i.src = foto; i.alt = ''; i.loading = 'lazy'; i.referrerPolicy = 'no-referrer'; i.onerror = () => { i.remove(); inicial(); }; a.appendChild(i); } else inicial();
    return a;
  }

  // ── El armado ──
  const S = {};
  let estadoRanking = '';
  function tarjeta(titulo, cls) {
    const c = el('section', 'pic-card ' + cls), h = el('h3', 'pic-card-t', titulo), b = el('div', 'pic-card-b');
    c.append(h, b); c.hidden = true;
    return { c, h, b };
  }
  function armarCasa() {
    const w = document.getElementById('no-channel-msg');
    if (!w) return false;
    if (document.getElementById('puente-invitado-casa')) return true;
    const box = el('div', 'puente-inv-casa'); box.id = 'puente-invitado-casa';
    // La invitacion a crear la cuenta
    const hero = el('section', 'pic-hero'), txt = el('div', 'pic-hero-txt');
    txt.append(el('div', 'puente-inv-ico', '🎮'), el('h2', 'puente-inv-t', 'Estás jugando como invitado'),
      el('p', 'puente-inv-s', 'Tu nombre de invitado es temporal: cuando te vas, se borra. Con tu cuenta, que es gratis:'));
    const ul = el('ul', 'puente-inv-lista');
    for (const [ico, t] of [
      ['🏆', 'Tus partidas quedan guardadas y entrás al ranking de cada juego'],
      ['💬', 'Entrás al chat del club'],
      ['📚', 'Leés y escribís en el foro'],
      ['🛍️', 'Comprás y vendés en el Marketplace, sin comisiones'],
    ]) { const li = el('li'); li.append(el('span', 'puente-inv-li-ico', ico), el('span', null, t)); ul.appendChild(li); }
    txt.appendChild(ul);
    const bot = el('div', 'pic-hero-btns');
    const crear = el('button', 'puente-inv-btn primario', 'Crear mi cuenta gratis'); crear.type = 'button';
    crear.addEventListener('click', crearCuenta);
    const juegos = el('button', 'puente-inv-btn', 'Volver a los juegos'); juegos.type = 'button';
    juegos.addEventListener('click', () => { if (window.puenteJuegos) window.puenteJuegos.abrir(); });
    const ya = el('button', 'puente-inv-ya', 'Ya tengo cuenta'); ya.type = 'button';
    ya.addEventListener('click', () => salirA('/'));
    bot.append(crear, juegos, ya);
    hero.append(txt, bot);
    // Lo que pasa en el club
    const g = el('div', 'pic-grilla');
    S.desafio = tarjeta('🏆 Desafío del día', 'pic-desafio');
    S.mesas = tarjeta('🎲 Te están esperando para jugar', 'pic-mesas');
    S.ranking = tarjeta('🥇 Rankings del mes', 'pic-ranking');
    S.amigo = tarjeta('👥 Jugá con un amigo', 'pic-amigo');
    S.chat = tarjeta('💬 Ahora en el chat', 'pic-chat');
    S.mk = tarjeta('🛍️ En el Marketplace', 'pic-mk');
    S.foro = tarjeta('📚 En el foro', 'pic-foro');
    g.append(S.desafio.c, S.mesas.c, S.ranking.c, S.amigo.c, S.chat.c, S.mk.c, S.foro.c);
    box.append(hero, g);
    w.appendChild(box);
    return true;
  }
  function armarLado() {
    const list = document.getElementById('channel-list');
    if (!list) return false;
    if (document.getElementById('puente-inv-lado')) return true;
    const lado = el('div'); lado.id = 'puente-inv-lado';
    S.ahora = el('div', 'pil-ahora'); S.ahora.hidden = true;
    S.lista = el('div', 'pil-juegos');
    const c = el('button', 'pil-cuenta', 'Crear mi cuenta gratis'); c.type = 'button';
    c.addEventListener('click', crearCuenta);
    lado.append(S.ahora, el('div', 'pil-tit', 'Juegos'), S.lista, c, el('div', 'pil-nota', 'Con tu cuenta entrás al chat del club, tus partidas quedan guardadas y aparecés en los rankings.'));
    list.parentElement.insertBefore(lado, list);
    return true;
  }

  // ── Los datos ──
  let fichas = null, ultimo = 0, pidiendo = false;
  const json = (url, conSesion) => fetch(url, conSesion ? { headers: { Authorization: 'Bearer ' + tok } } : undefined).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // La sala de un juego (su "inicio"), como la biblioteca; sin respuesta en 8 s, nada
  function sala(ev) {
    return new Promise((res) => {
      const a = window.app;
      if (!a || !a.socket) { res(null); return; }
      let listo = false;
      const t = setTimeout(() => { if (!listo) { listo = true; res(null); } }, 8000);
      try { a.socket.emit(ev, {}, (r) => { if (listo) return; listo = true; clearTimeout(t); res(r || null); }); } catch { clearTimeout(t); res(null); }
    });
  }
  async function actualizar() {
    if (pidiendo) return;
    pidiendo = true;
    try {
      if (!fichas) { const r = await json('/puente/api/juegos/registro'); fichas = r && Array.isArray(r.juegos) ? r.juegos.filter((j) => j.enlace) : null; }
      const js = fichas || [];
      const [portada, desafio, salas] = await Promise.all([json('/puente/api/portada'), json('/puente/api/juegos/desafio', true),
        Promise.all(js.map((j) => (j.eventos && j.eventos.inicio ? sala(j.eventos.inicio) : Promise.resolve(null))))]);
      ultimo = Date.now();
      pintarLado(js, salas, portada);
      pintarDesafio(desafio);
      pintarMesas(portada);
      pintarRanking(js, salas);
      pintarAmigo(js);
      pintarChat(portada);
      pintarMercado(portada);
      pintarForo(portada);
    } catch (err) { console.warn('[puente] invitado:', err); }
    pidiendo = false;
  }

  // ── La columna de la izquierda: el club ahora y los juegos ──
  // Lo que se lee en la fila de un juego (y si esta "en vivo"), con lo que contesto su sala; null: no se muestra
  function estadoDe(j, d) {
    if (j.tarjeta && j.tarjeta.aparte) {
      if (!d || (d.error && !d.soloUsuarios)) return null; // (en prueba, solo para administradores: no se ve)
      if (d.soloUsuarios) return { t: '🔒 Solo usuarios' };
      const vt = j.tarjeta.vivo, n = vt && d[vt.campo];
      return n > 0 ? { t: n === 1 ? vt.uno : vt.varios.replace('{n}', n), vivo: true } : { t: j.sub };
    }
    if (d && d.tableros && !d.tableros.length) return null; // (este servidor no lo tiene)
    if (!j.invitados) return { t: '🔒 Solo usuarios' };
    const act = (d && d.activas) || 0, esp = (d && d.abiertas || []).length;
    if (esp) return { t: esp === 1 ? '1 mesa esperando rival' : num(esp) + ' mesas esperando', vivo: true };
    if (act) return { t: act === 1 ? '1 partida ahora' : num(act) + ' partidas ahora', vivo: true };
    return { t: j.sub };
  }
  function pintarLado(js, salas, portada) {
    if (!S.lista && !armarLado()) return;
    const bits = [];
    if (portada) {
      if (portada.conectados) bits.push(num(portada.conectados) + (portada.conectados === 1 ? ' conectado' : ' conectados'));
      if (portada.partidas) bits.push(num(portada.partidas) + (portada.partidas === 1 ? ' partida en juego' : ' partidas en juego'));
      if (portada.mensajesHoy) bits.push(num(portada.mensajesHoy) + (portada.mensajesHoy === 1 ? ' mensaje hoy' : ' mensajes hoy'));
    }
    S.ahora.textContent = '';
    if (bits.length) { S.ahora.append(el('b', null, 'Ahora en el club'), el('span', null, bits.join(' · '))); S.ahora.hidden = false; } else S.ahora.hidden = true;
    S.lista.textContent = '';
    js.forEach((j, i) => {
      const e = estadoDe(j, salas[i]);
      if (!e) return;
      const a = el('a', 'pil-juego'); a.href = '/app?juegos=' + encodeURIComponent(j.enlace.param);
      const img = el('img', 'pil-tapa'); img.alt = ''; img.loading = 'lazy'; img.src = j.enlace.imagen || j.tapa || ''; img.onerror = () => { img.style.visibility = 'hidden'; };
      const tx = el('span', 'pil-txt');
      tx.append(el('b', null, j.nombre), el('small', e.vivo ? 'vivo' : null, e.t || ''));
      a.append(img, tx);
      S.lista.appendChild(a);
    });
  }

  // ── La pantalla de inicio ──
  function pintarDesafio(d) {
    const T = S.desafio;
    if (!T) return;
    if (!d || !d.juego) { T.c.hidden = true; return; }
    T.b.textContent = '';
    const j = d.juego, enlace = '/app?juegos=' + encodeURIComponent(j.param);
    if (j.imagen) { const a = el('a', 'pic-desafio-tapa'); a.href = enlace; const i = el('img'); i.src = j.imagen; i.alt = j.nombre; i.loading = 'lazy'; a.appendChild(i); T.b.appendChild(a); }
    T.b.appendChild(el('div', 'pic-desafio-t', 'Ganale a la compu al ' + j.nombre));
    if (d.total) {
      T.b.appendChild(el('div', 'pic-s', d.total === 1 ? 'Hoy ya lo logró 1 persona:' : 'Hoy ya lo lograron ' + num(d.total) + ' personas:'));
      const fila = el('div', 'pic-desafio-gente');
      for (const g of d.ganadores.slice(0, 8)) {
        const p = el('span', 'pic-persona'); p.title = g.nombre + (g.victorias > 1 ? ' (' + g.victorias + ' veces)' : '');
        p.append(avatar(g.nombre, g.avatar), el('span', null, g.nombre));
        fila.appendChild(p);
      }
      T.b.appendChild(fila);
    } else T.b.appendChild(el('div', 'pic-s', 'Nadie lo logró todavía hoy. ¿Sos el primero?'));
    const acc = el('div', 'pic-acc');
    const jugar = el('a', 'pic-btn primario', 'Jugar ahora'); jugar.href = enlace;
    acc.appendChild(jugar);
    T.b.append(acc, el('div', 'pic-nota', 'Como invitado, tu victoria no queda anotada: con tu cuenta entrás a la lista de hoy. Mañana, otro juego.'));
    T.c.hidden = false;
  }
  function pintarMesas(portada) {
    const T = S.mesas;
    if (!T) return;
    if (!portada) { T.c.hidden = true; return; }
    T.b.textContent = '';
    const ab = (portada.abiertas || []).slice(0, 6);
    if (!ab.length) {
      T.b.appendChild(el('div', 'pic-s', 'Ninguna mesa esperando ahora. Armá una en cualquier juego: aparece acá y en la página de los juegos, y se suma alguien del club.'));
      const acc = el('div', 'pic-acc'), b = el('button', 'pic-btn', 'Ver los juegos'); b.type = 'button';
      b.addEventListener('click', () => { if (window.puenteJuegos) window.puenteJuegos.abrir(); });
      acc.appendChild(b); T.b.appendChild(acc);
    } else {
      const ul = el('ul', 'pic-lista');
      for (const m of ab) {
        const li = el('li', 'pic-fila');
        const t = el('div', 'pic-fila-txt');
        t.append(el('b', null, m.nombre + (m.detalle ? ' ' + m.detalle : '')), el('span', null, (m.quien || 'Alguien') + ' busca rival'));
        const a = el('a', 'pic-btn chico primario', 'Jugar'); a.href = m.enlace;
        li.append(t, a); ul.appendChild(li);
      }
      T.b.appendChild(ul);
    }
    T.c.hidden = false;
  }
  function pintarRanking(js, salas) {
    const T = S.ranking;
    if (!T) return;
    const conRanking = [];
    js.forEach((j, i) => {
      const r = salas[i] && salas[i].ranking;
      if (!r) return;
      const mes = Array.isArray(r.mes) ? r.mes : [], total = Array.isArray(r.total) ? r.total : [];
      if (mes.length) conRanking.push({ j, filas: mes, de: 'del mes' });
      else if (total.length) conRanking.push({ j, filas: total, de: 'de siempre' });
    });
    if (!conRanking.length) { T.c.hidden = true; return; }
    if (!conRanking.some((x) => x.j.id === estadoRanking)) estadoRanking = conRanking[0].j.id;
    T.b.textContent = '';
    const chips = el('div', 'pic-chips');
    for (const x of conRanking) {
      const b = el('button', 'pic-chip' + (x.j.id === estadoRanking ? ' actual' : ''), x.j.nombre); b.type = 'button';
      b.setAttribute('aria-pressed', String(x.j.id === estadoRanking));
      b.addEventListener('click', () => { estadoRanking = x.j.id; pintarRanking(js, salas); });
      chips.appendChild(b);
    }
    T.b.appendChild(chips);
    const x = conRanking.find((y) => y.j.id === estadoRanking);
    const ol = el('ol', 'pic-ranking-l');
    x.filas.slice(0, 5).forEach((f, i) => {
      const li = el('li');
      li.append(el('span', 'pic-pos', String(i + 1)), avatar(f.nombre, f.avatar), el('span', 'pic-nom', f.nombre || 'Alguien'),
        el('span', 'pic-val', num(f.ganadas) + (f.ganadas === 1 ? ' ganada' : ' ganadas')));
      ol.appendChild(li);
    });
    T.b.append(ol, el('div', 'pic-nota', 'Partidas ganadas ' + x.de + ' entre personas. Con tu cuenta, las tuyas cuentan.'));
    T.c.hidden = false;
  }
  // Jugar con un amigo: el enlace de un juego, para mandarselo (entra con un nombre, sin registrarse)
  function pasarEnlace(j) {
    const url = location.origin + '/app?juegos=' + encodeURIComponent(j.enlace.param);
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { navigator.share({ title: j.nombre + ' · __PUENTE_APP__', text: '¿Jugamos ' + j.nombre + '?', url }).catch(() => {}); return; }
    const listo = () => toast('Enlace de ' + j.nombre + ' copiado: mandáselo y armá una mesa');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(listo, () => prompt('Copiá el enlace:', url));
    else prompt('Copiá el enlace:', url);
  }
  function pintarAmigo(js) {
    const T = S.amigo;
    if (!T || T.b.childNodes.length) return; // (no cambia: se arma una vez)
    const para = js.filter((j) => j.invitados);
    if (!para.length) return;
    T.b.appendChild(el('div', 'pic-s', 'Mandale a quien quieras el enlace de un juego: entra con un nombre, sin registrarse. Armá una mesa y, cuando entre, la ve en «Mesas esperando rival» y se suma.'));
    const chips = el('div', 'pic-chips');
    for (const j of para) {
      const b = el('button', 'pic-chip', '🔗 ' + j.nombre); b.type = 'button';
      b.title = 'Copiar el enlace de ' + j.nombre;
      b.addEventListener('click', () => pasarEnlace(j));
      chips.appendChild(b);
    }
    T.b.appendChild(chips);
    T.c.hidden = false;
  }
  function pintarChat(portada) {
    const T = S.chat;
    if (!T) return;
    const ch = portada && portada.chat;
    if (!ch || !ch.mensajes || !ch.mensajes.length) { T.c.hidden = true; return; }
    T.h.textContent = '📣 Novedades del club'; // (son los anuncios de #círculo-vicioso, portada.js)
    T.b.textContent = '';
    const ul = el('ul', 'pic-msjs');
    for (const m of ch.mensajes.slice(-5)) {
      const li = el('li', 'pic-msj'), cuerpo = el('div', 'pic-msj-c'), cab = el('div', 'pic-msj-cab');
      cab.append(el('b', null, m.autor || '?'), el('span', null, m.hora || ''));
      cuerpo.appendChild(cab);
      if (m.texto) {
        // los emojis del club (:cv1:) con su imagen, como en el chat
        const tx = el('div', 'pic-msj-t'), em = m.emojis && typeof m.emojis === 'object' ? m.emojis : {};
        String(m.texto).split(/(:[A-Za-z0-9_]{1,40}:)/).forEach((parte) => {
          const n = /^:([A-Za-z0-9_]{1,40}):$/.exec(parte), u = n && em[n[1]];
          if (u && /^https?:\/\//.test(u)) { const i = el('img', 'pic-emoji'); i.src = u; i.alt = parte; i.title = parte; i.loading = 'lazy'; tx.appendChild(i); }
          else if (parte) tx.appendChild(document.createTextNode(parte));
        });
        cuerpo.appendChild(tx);
      }
      if (m.imagen) { const i = el('img', 'pic-msj-img'); i.src = m.imagen; i.alt = ''; i.loading = 'lazy'; cuerpo.appendChild(i); }
      li.append(avatar(m.autor, m.foto), cuerpo);
      ul.appendChild(li);
    }
    const acc = el('div', 'pic-acc'), b = el('button', 'pic-btn primario', 'Sumate a la charla: creá tu cuenta'); b.type = 'button';
    b.addEventListener('click', crearCuenta);
    acc.appendChild(b);
    T.b.append(ul, acc);
    T.c.hidden = false;
  }
  function pintarMercado(portada) {
    const T = S.mk;
    if (!T) return;
    const it = (portada && portada.mercado) || [];
    if (!it.length) { T.c.hidden = true; return; }
    T.b.textContent = '';
    const g = el('div', 'pic-tienda');
    for (const x of it.slice(0, 4)) {
      const a = afuera('pic-tienda-item', null, x.url);
      const f = el('span', 'pic-tienda-foto'), i = el('img'); i.src = x.foto; i.alt = ''; i.loading = 'lazy'; f.appendChild(i);
      a.append(f, el('b', null, x.precio), el('span', 'pic-tienda-t', x.titulo));
      g.appendChild(a);
    }
    const acc = el('div', 'pic-acc');
    acc.appendChild(afuera('pic-btn', 'Ver todo el Marketplace', MERCADO));
    T.b.append(g, acc);
    T.c.hidden = false;
  }
  function pintarForo(portada) {
    const T = S.foro;
    if (!T) return;
    const ts = (portada && portada.foro) || [];
    if (!ts.length) { T.c.hidden = true; return; }
    T.b.textContent = '';
    const ul = el('ul', 'pic-foro');
    for (const t of ts.slice(0, 5)) {
      const li = el('li');
      const r = t.respuestas == null ? '' : ' · ' + num(t.respuestas) + (t.respuestas === 1 ? ' respuesta' : ' respuestas');
      li.append(afuera('pic-foro-tema', t.tema, t.url), el('span', 'pic-s', (t.canal ? t.canal + ' · ' : '') + 'de ' + (t.autor || '?') + r));
      ul.appendChild(li);
    }
    const acc = el('div', 'pic-acc');
    acc.appendChild(afuera('pic-btn', 'Leer el foro', FORO));
    T.b.append(ul, acc);
    T.c.hidden = false;
  }

  // ── Arranque y actualizacion ──
  let n = 0;
  (function esperar() {
    const casa = armarCasa(), app = window.app;
    if (!casa || !app || !app.socket) { if (++n < 150) setTimeout(esperar, 200); return; }
    armarLado(); // (la columna puede llegar un poco despues: pintarLado la vuelve a buscar)
    actualizar();
  })();
  // cada minuto, mientras se ve (la ventana de Juegos tapa las dos cosas)
  const seVe = () => document.visibilityState === 'visible' && !(window.puenteJuegos && window.puenteJuegos.abierto());
  setInterval(() => { if (seVe() && Date.now() - ultimo > 55e3) actualizar(); }, 15e3);
  document.addEventListener('visibilitychange', () => { if (seVe() && Date.now() - ultimo > 30e3) actualizar(); });
  // (al cerrar Juegos, lo de antes de abrirlos puede tener un rato: se pide de nuevo)
  document.addEventListener('click', () => setTimeout(() => { if (seVe() && ultimo && Date.now() - ultimo > 30e3) actualizar(); }, 300), true);
  // El panel de la derecha (el viejo de "Unirse al chat de voz") no se le muestra (el tema lo esconde): si Haven lo
  // abre igual en el celular (deslizando desde el borde), se cierra, asi no queda la pantalla oscurecida sin nada
  let m = 0;
  (function cuerpo() {
    const b = document.getElementById('app-body');
    if (!b) { if (++m < 100) setTimeout(cuerpo, 200); return; }
    new MutationObserver(() => {
      if (!b.classList.contains('mobile-right-open')) return;
      b.classList.remove('mobile-right-open');
      const o = document.getElementById('mobile-overlay');
      if (o && !b.classList.contains('mobile-sidebar-open')) o.classList.remove('active');
    }).observe(b, { attributes: true, attributeFilter: ['class'] });
  })();
  // Arriba, en el encabezado, Haven le pone "Seleccioná un canal", pero no tiene canales: ahi va el nombre del chat.
  // Haven lo vuelve a escribir (al mostrar la bienvenida, al cambiar el idioma): se pone de nuevo. Con un canal
  // abierto (no le pasa), queda el nombre del canal.
  let q = 0;
  (function encabezado() {
    const h = document.getElementById('channel-header-name');
    if (!h) { if (++q < 100) setTimeout(encabezado, 200); return; }
    const poner = () => {
      if ((window.app && window.app.currentChannel) || h._scrambling || h.textContent === 'CV Chat') return;
      h.textContent = 'CV Chat';
      delete h.dataset.originalText; // (el efecto de letras mezcladas de algunos temas se guarda el texto de antes)
    };
    new MutationObserver(poner).observe(h, { childList: true, characterData: true, subtree: true });
    poner();
  })();
})();

// Marca html.puente-con-canal mientras hay un canal abierto (la bienvenida de
// Haven esta oculta). El tema la usa en vez de un selector :has() sobre toda la
// app, que hacia recalcular los estilos de la pagina entera en cada letra.
(function () {
  'use strict';
  function start() {
    const w = document.getElementById('no-channel-msg');
    if (!w) return;
    const sync = () => document.documentElement.classList.toggle('puente-con-canal', w.style.display === 'none');
    new MutationObserver(sync).observe(w, { attributes: true, attributeFilter: ['style'] });
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

// PC: la barrita que aparece al pasar el mouse por un mensaje y el menu del clic
// derecho, como en Discord de escritorio. La barrita: tres reacciones rapidas
// (las mas usadas), agregar reaccion, responder, citar y "mas" (abre el menu).
// Denunciar un mensaje (denuncias.js): la ventana con el motivo. Le llega a los administradores.
// Esta en el menu del mensaje de la PC y en la hoja del celular (no en los mensajes propios).
// En los privados (cifrados) el servidor no puede leer el texto: se manda el que se ve, si se quiere.
(function () {
  'use strict';
  const MOTIVOS = [
    ['menores', 'Abuso o explotación de menores'],
    ['acoso', 'Acoso o amenazas'],
    ['odio', 'Odio o violencia'],
    ['sexual', 'Contenido sexual no deseado'],
    ['spam', 'Spam o estafa'],
    ['otro', 'Otro motivo'],
  ];
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const css = el('style');
  css.textContent = '.puente-den-fondo{position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px}'
    + '.puente-den{width:min(440px,100%);max-height:calc(100vh - 32px);overflow:auto;background:#2b2b31;color:#dbdee1;border-radius:12px;padding:20px;box-shadow:0 8px 32px rgba(0,0,0,.5);font-size:14px}'
    + '.puente-den h2{margin:0 0 4px;font-size:18px;color:#fbfbfb}.puente-den p{margin:0 0 14px;color:#b5bac1;font-size:13px;line-height:1.4}'
    + '.puente-den-cita{margin:0 0 14px;padding:8px 10px;border-left:3px solid #4e5058;background:#232328;border-radius:4px;color:#b5bac1;font-size:13px;white-space:pre-wrap;word-break:break-word;max-height:90px;overflow:auto}'
    + '.puente-den label.puente-den-op{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:8px;cursor:pointer}.puente-den label.puente-den-op:hover{background:#35353c}'
    + '.puente-den input[type=radio]{accent-color:#f23f43;width:16px;height:16px;margin:0}'
    + '.puente-den textarea{width:100%;box-sizing:border-box;margin-top:10px;min-height:64px;resize:vertical;background:#1e1f22;color:#dbdee1;border:1px solid #3a3a40;border-radius:8px;padding:8px 10px;font:inherit}'
    + '.puente-den-incluir{display:flex;gap:8px;align-items:flex-start;margin-top:10px;font-size:13px;color:#b5bac1}'
    + '.puente-den-pie{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}.puente-den-pie button{border:0;border-radius:8px;padding:9px 16px;font:inherit;font-weight:600;cursor:pointer}'
    + '.puente-den-no{background:transparent;color:#dbdee1}.puente-den-si{background:#da373c;color:#fff}.puente-den-si:disabled{opacity:.5;cursor:default}'
    + '.puente-den-error{color:#f87171;font-size:13px;margin-top:10px}'
    + '#message-context-menu .puente-mm-peligro{color:#f23f43}';
  document.head.appendChild(css);

  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const propio = (app, msgEl) => !!(app && app.user && msgEl && String(msgEl.dataset.userId || '') === String(app.user.id));
  function textoVisible(msgEl) {
    const c = msgEl.querySelector('.message-content');
    return c ? c.innerText.trim().slice(0, 1000) : '';
  }
  function cerrar() { const o = document.getElementById('puente-denunciar'); if (o) { if (o.__off) o.__off(); o.remove(); } }

  function abrir(app, msgEl) {
    cerrar();
    const id = parseInt(msgEl && msgEl.dataset.msgId, 10);
    if (!id || !token()) return;
    const canal = app && (app.channels || []).find(c => c && c.code === app.currentChannel);
    const privado = !!(canal && canal.is_dm);
    const fondo = el('div', 'puente-den-fondo'); fondo.id = 'puente-denunciar';
    const caja = el('div', 'puente-den'); caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-modal', 'true');
    caja.appendChild(el('h2', '', 'Denunciar mensaje'));
    caja.appendChild(el('p', '', 'Les llega a los administradores de CV Chat, que lo revisan. Quien escribió el mensaje no se entera de que lo denunciaste.'));
    const visto = textoVisible(msgEl);
    if (visto) caja.appendChild(el('div', 'puente-den-cita', visto.length > 300 ? visto.slice(0, 300) + '…' : visto));
    const lista = el('div');
    let elegido = null;
    for (const [v, t] of MOTIVOS) {
      const l = el('label', 'puente-den-op'); const r = el('input'); r.type = 'radio'; r.name = 'puente-den-motivo'; r.value = v;
      r.addEventListener('change', () => { elegido = v; si.disabled = false; });
      l.append(r, el('span', '', t)); lista.appendChild(l);
    }
    caja.appendChild(lista);
    const det = el('textarea'); det.maxLength = 500; det.placeholder = 'Contanos más (opcional)';
    caja.appendChild(det);
    let incluir = null;
    if (privado && visto) {
      const l = el('label', 'puente-den-incluir'); incluir = el('input'); incluir.type = 'checkbox'; incluir.checked = true;
      l.append(incluir, el('span', '', 'Incluir el texto del mensaje (los mensajes privados están cifrados: sin esto, los administradores no pueden leerlo).'));
      caja.appendChild(l);
    }
    const error = el('div', 'puente-den-error'); error.hidden = true; caja.appendChild(error);
    const pie = el('div', 'puente-den-pie');
    const no = el('button', 'puente-den-no', 'Cancelar'); no.type = 'button';
    const si = el('button', 'puente-den-si', 'Denunciar'); si.type = 'button'; si.disabled = true;
    pie.append(no, si); caja.appendChild(pie);
    fondo.appendChild(caja);
    no.addEventListener('click', cerrar);
    fondo.addEventListener('mousedown', (e) => { if (e.target === fondo) cerrar(); });
    const tecla = (e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar(); } };
    document.addEventListener('keydown', tecla, true);
    fondo.__off = () => document.removeEventListener('keydown', tecla, true);
    si.addEventListener('click', async () => {
      if (!elegido) return;
      si.disabled = true; error.hidden = true;
      try {
        const r = await fetch('/puente/api/denunciar', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
          body: JSON.stringify({ mensaje: id, motivo: elegido, detalle: det.value, texto: incluir && incluir.checked ? visto : '' }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'No se pudo mandar la denuncia.');
        cerrar();
        if (app && app._showToast) app._showToast(d.ya ? 'Ya habías denunciado este mensaje' : 'Gracias: la denuncia les llegó a los administradores', 'success');
      } catch (err) { error.textContent = err.message || 'No se pudo mandar la denuncia.'; error.hidden = false; si.disabled = false; }
    });
    document.body.appendChild(fondo);
  }
  window.puenteDenunciar = { abrir, propio };
})();

// Canal sin chat de voz (el admin la apago en la configuracion del canal): Haven ya saca el boton
// "Unirse al chat de voz", y aca se esconde tambien lo de voz del panel de la derecha ("Voz",
// "Nadie en voz"). La ✕ que cierra ese panel en el celular queda. En los privados (llamadas) y en
// los canales con voz, todo sigue igual. Marca html.puente-sin-voz solo cuando cambia.
(function () {
  'use strict';
  const css = document.createElement('style');
  css.textContent = 'html.puente-sin-voz #right-sidebar-voice .panel-title,html.puente-sin-voz #right-sidebar-voice .voice-header-actions,'
    + 'html.puente-sin-voz #voice-users,html.puente-sin-voz #voice-join-mobile,html.puente-sin-voz #voice-join-btn{display:none!important}';
  document.head.appendChild(css);
  let antes = null;
  function revisar() {
    const app = window.app;
    const ch = app && (app.channels || []).find(c => c && c.code === app.currentChannel);
    const sinVoz = !!(ch && !ch.is_dm && ch.voice_enabled === 0);
    if (sinVoz !== antes) { antes = sinVoz; document.documentElement.classList.toggle('puente-sin-voz', sinVoz); }
  }
  setInterval(revisar, 1000);
  revisar();
})();

// Panel de la derecha: los grupos dicen "En línea — 4" como en Discord (Haven pone "En línea (4)")
(function () {
  'use strict';
  function grupos() {
    const box = document.getElementById('online-users');
    if (!box) return;
    for (const g of box.querySelectorAll('.user-group-label')) {
      const m = /^(.*\S)\s*\((\d+)\)\s*$/.exec(g.textContent);
      if (m) g.textContent = m[1] + ' — ' + m[2];
    }
  }
  let tries = 0;
  (function wait() {
    const box = document.getElementById('online-users');
    if (!box) { if (++tries < 120) setTimeout(wait, 500); return; }
    new MutationObserver(grupos).observe(box, { childList: true });
    grupos();
  })();
})();

// Ventanas de Haven sin el emoji del título ("📊 Crear encuesta" -> "Crear encuesta"), como las de
// CV Chat; tambien el 📌 de "Mensajes fijados". Las que se arman despues tambien.
(function () {
  'use strict';
  const EMOJI = /^[\s\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\uFE0F\u200D]+/u;
  function limpiar(raiz) {
    const titulos = raiz.querySelectorAll ? raiz.querySelectorAll('.modal-overlay > .modal > h3, #pinned-count') : [];
    for (const h of titulos) {
      const t = h.firstChild;
      if (t && t.nodeType === 3 && EMOJI.test(t.nodeValue) && h.textContent.replace(EMOJI, '').trim()) t.nodeValue = t.nodeValue.replace(EMOJI, '');
    }
  }
  function empezar() {
    limpiar(document);
    new MutationObserver((muts) => {
      for (const mu of muts) for (const n of mu.addedNodes) if (n.nodeType === 1 && (n.classList.contains('modal-overlay') || n.querySelector('.modal-overlay, #pinned-count'))) limpiar(n.parentNode || document);
    }).observe(document.body, { childList: true });
    // El contador de fijados se reescribe al cambiar de canal ("📌 3 mensajes fijados")
    const pc = document.getElementById('pinned-count');
    if (pc) new MutationObserver(() => limpiar(pc.parentNode)).observe(pc, { childList: true, characterData: true, subtree: true });
  }
  if (document.body) empezar(); else document.addEventListener('DOMContentLoaded', empezar);
})();

// Fechas siempre dd/mm/aaaa (31/10/2026), como se escriben aca. Haven las armaba segun el idioma
// del navegador ("Oct 31, 2026", "5/15/2024 11:02 PM"); todas pasan por _fmtDate y _fmtDateTime, y
// las pocas que llaman a toLocaleString() sin nada tambien. La hora sigue la preferencia de 12/24 h.
(function () {
  'use strict';
  const FECHA = { day: '2-digit', month: '2-digit', year: 'numeric' };
  // Solo la fecha: sin año si Haven pidio dia y mes nada mas (los cumpleaños: "31/10")
  function soloFecha(o) {
    const r = { ...FECHA };
    if (o && o.month && o.day && o.year === undefined && !o.dateStyle) delete r.year;
    if (o && o.weekday) r.weekday = o.weekday;
    if (o && o.timeZone) r.timeZone = o.timeZone;
    return r;
  }
  function fechaHora(o) {
    const r = soloFecha(o);
    r.hour = '2-digit'; r.minute = '2-digit';
    if (o && (o.second || o.timeStyle === 'medium' || o.timeStyle === 'long')) r.second = '2-digit';
    for (const k of ['hour12', 'hourCycle']) if (o && o[k] !== undefined) r[k] = o[k];
    return r;
  }
  const comoFecha = (v) => (v instanceof Date ? v : new Date(v));
  const tls = Date.prototype.toLocaleString, tlds = Date.prototype.toLocaleDateString;
  Date.prototype.toLocaleString = function (...a) { return a.length ? tls.apply(this, a) : tls.call(this, 'es-AR', fechaHora()); };
  Date.prototype.toLocaleDateString = function (...a) { return a.length ? tlds.apply(this, a) : tlds.call(this, 'es-AR', FECHA); };
  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._fmtDate !== 'function' || typeof app._dtOpts !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    app._fmtDate = function (value, opts = {}) { return tlds.call(comoFecha(value), 'es-AR', this._dtOpts(soloFecha(opts))); };
    app._fmtDateTime = function (value, opts = {}) { return tls.call(comoFecha(value), 'es-AR', this._dtOpts(fechaHora(opts))); };
    rapidas(app);
  })();
  // Cada fecha y hora de cada mensaje armaba un formateador nuevo (lo mas lento al abrir un canal en un celular
  // lento): se guardan y se reusan. Se completan las opciones como lo hace el navegador, y antes de usarlos se
  // comprueba que den exactamente lo mismo; si no, queda todo como estaba
  function rapidas(app) {
    const FECHA_K = ['weekday', 'year', 'month', 'day', 'dateStyle'], HORA_K = ['dayPeriod', 'hour', 'minute', 'second', 'fractionalSecondDigits', 'timeStyle'];
    const tiene = (o, ks) => ks.some(k => o[k] !== undefined);
    function completar(tipo, o) {
      const r = { ...(o || {}) };
      if (r.dateStyle || r.timeStyle) return r;
      const f = tiene(r, FECHA_K), h = tiene(r, HORA_K);
      if (tipo === 'fecha' && !f) Object.assign(r, { year: 'numeric', month: 'numeric', day: 'numeric' });
      if (tipo === 'hora' && !h) Object.assign(r, { hour: 'numeric', minute: 'numeric', second: 'numeric' });
      if (tipo === 'todo' && !f && !h) Object.assign(r, { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
      return r;
    }
    const guardados = new Map();
    function formato(tipo, loc, o) {
      const k = tipo + '|' + (loc || '') + '|' + JSON.stringify(o || {});
      let x = guardados.get(k);
      if (!x) { if (guardados.size > 300) guardados.clear(); x = new Intl.DateTimeFormat(loc, completar(tipo, o)); guardados.set(k, x); }
      return x;
    }
    const tlts = Date.prototype.toLocaleTimeString;
    const viejo = { fecha: (d, l, o) => tlds.call(d, l, o), hora: (d, l, o) => tlts.call(d, l, o), todo: (d, l, o) => tls.call(d, l, o) };
    const nuevo = (tipo) => (d, l, o) => (isNaN(d) ? viejo[tipo](d, l, o) : formato(tipo, l, o).format(d));
    try {
      const fechas = [new Date(), new Date('2024-02-29T03:04:05Z'), new Date('2026-12-31T23:59:59Z')];
      const opciones = [{}, { hour: '2-digit', minute: '2-digit' }, app._dtOpts({ hour: '2-digit', minute: '2-digit' }), app._dtOpts(soloFecha({})), app._dtOpts(fechaHora({})), { weekday: 'long', day: 'numeric', month: 'long' }, { month: 'short', day: 'numeric' }, { hour: 'numeric' }];
      for (const tipo of ['fecha', 'hora', 'todo']) for (const loc of [undefined, 'es-AR']) for (const o of opciones) for (const d of fechas) {
        if (viejo[tipo](d, loc, o) !== nuevo(tipo)(d, loc, o)) throw new Error(tipo + ' ' + JSON.stringify(o));
      }
    } catch (err) { console.warn('[puente] fechas rapidas: quedan como estaban', err.message); return; }
    const f = nuevo('fecha'), h = nuevo('hora'), t = nuevo('todo');
    app._fmtDate = function (value, opts = {}) { return f(comoFecha(value), 'es-AR', this._dtOpts(soloFecha(opts))); };
    app._fmtDateTime = function (value, opts = {}) { return t(comoFecha(value), 'es-AR', this._dtOpts(fechaHora(opts))); };
    if (typeof app._fmtTime === 'function') app._fmtTime = function (value, opts = { hour: '2-digit', minute: '2-digit' }, locale) { return h(comoFecha(value), locale, this._dtOpts(opts)); };
  }
})();

// Configuración → Miembros y moderación (solo administradores): "Descargar emails" baja una planilla
// con los emails de todas las cuentas. Estaba en la página Admin y se tocaba sin querer.
(function () {
  'use strict';
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  function poner() {
    const app = window.app;
    const grilla = document.querySelector('#section-members .settings-btn-grid');
    if (!app || !app.user || !grilla) return false;
    if (!app.user.isAdmin || document.getElementById('puente-emails-btn')) return true;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn-sm btn-accent'; b.id = 'puente-emails-btn';
    b.textContent = '📧 Descargar emails'; // con su icono, como los demas botones de esa fila
    b.title = 'Una planilla con los emails de todas las cuentas';
    b.addEventListener('click', () => {
      b.disabled = true;
      fetch('/puente/api/miembros/emails.csv', { headers: { Authorization: 'Bearer ' + token() } })
        .then(r => (r.ok ? r.blob() : Promise.reject(r.status)))
        .then(blob => {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'emails-' + new Date().toISOString().slice(0, 10) + '.csv';
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        })
        .catch(() => { if (window.app && window.app._showToast) window.app._showToast('No se pudo descargar la lista', 'error'); })
        .finally(() => { b.disabled = false; });
    });
    grilla.appendChild(b);
    return true;
  }
  let tries = 0;
  (function wait() { if (!poner() && ++tries < 120) setTimeout(wait, 500); })();
})();

// El español con la bandera argentina: el selector de idioma de Haven le pone la de España
// (/emoji/flags/es.svg); aca va la de Argentina (ar.svg, que Haven tambien trae)
(function () {
  'use strict';
  const cambiar = (raiz) => {
    for (const i of raiz.querySelectorAll('img.lang-flag[src$="/emoji/flags/es.svg"]')) i.src = '/emoji/flags/ar.svg';
  };
  function empezar() {
    cambiar(document);
    new MutationObserver((muts) => {
      for (const mu of muts) for (const n of mu.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.matches('img.lang-flag')) cambiar(n.parentNode || document);
        else if (n.firstElementChild) cambiar(n);
      }
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) empezar(); else document.addEventListener('DOMContentLoaded', empezar);
})();

// Celular: el menu del canal (mantener apretado) es una hoja desde abajo, como en la app de Discord,
// sin los emojis de Haven delante de cada opcion (el de la PC esta mas arriba)
(function () {
  'use strict';
  if (!matchMedia('(pointer: coarse)').matches) return;
  function sinIconos(menu) {
    for (const b of menu.querySelectorAll('.channel-ctx-item')) {
      const t = b.firstChild;
      if (t && t.nodeType === 3) {
        const m = /^\s*(\S+)\s*([\s\S]*)$/.exec(t.nodeValue);
        if (m && !/[a-z0-9áéíóúñ]/i.test(m[1])) t.nodeValue = m[2];
      }
    }
  }
  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._openChannelCtxMenu !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    const abrir = app._openChannelCtxMenu;
    app._openChannelCtxMenu = function (...a) {
      const r = abrir.apply(this, a);
      const menu = document.getElementById('channel-ctx-menu');
      if (menu && window.innerWidth <= 768) { menu.classList.add('puente-canal-hoja'); sinIconos(menu); }
      else if (menu) menu.classList.remove('puente-canal-hoja');
      return r;
    };
  })();
})();

// Lista de hilos: el comienzo de cada uno se ve sin las marcas de formato ("**Juntadas**", "> cita"),
// como en Discord, en vez del texto crudo
(function () {
  'use strict';
  const limpio = (t) => t.replace(/\*\*|__|~~|\|\||`/g, '').replace(/(^|\n)\s*>\s?/g, '$1').replace(/\s+/g, ' ').trim();
  function arreglar(raiz) {
    for (const p of raiz.querySelectorAll('.thread-list-preview')) {
      if (p.dataset.puenteLimpio === p.textContent) continue;
      const t = limpio(p.textContent);
      if (t !== p.textContent) p.textContent = t;
      p.dataset.puenteLimpio = t;
    }
  }
  let tries = 0;
  (function wait() {
    const m = document.getElementById('threads-list-modal');
    if (!m) { if (++tries < 120) setTimeout(wait, 500); return; }
    new MutationObserver(() => arreglar(m)).observe(m, { childList: true, subtree: true });
  })();
})();

// El menu: reacciones rapidas arriba, "Agregar reaccion", y las opciones de Haven
// ordenadas como en Discord, con su icono a la derecha y "Copiar texto". Son las
// mismas acciones y permisos de Haven; solo cambian el aspecto y el orden.
(function () {
  'use strict';
  if (matchMedia('(pointer: coarse)').matches) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const svg = (d) => '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="' + d + '"/></svg>';
  const I = {
    react: svg('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm-3.5-9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm7 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM12 17.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5Z'),
    reply: svg('M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11Z'),
    quote: svg('M6 17h3l2-4V7H5v6h3l-2 4Zm8 0h3l2-4V7h-6v6h3l-2 4Z'),
    thread: svg('M5 3h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-4 4v-4H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 5v2h10V8H7Zm0 4v2h7v-2H7Z'),
    copy: svg('M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1Zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Zm0 16H8V7h11v14Z'),
    pin: svg('M16 3a1 1 0 0 1 .7 1.7L15 6.4v4.1l2.7 2.7A1 1 0 0 1 17 15h-4v6l-1 1-1-1v-6H7a1 1 0 0 1-.7-1.7L9 10.5V6.4L7.3 4.7A1 1 0 0 1 8 3h8Z'),
    link: svg('M10.6 13.4a1 1 0 0 0 1.4 0l4-4a3 3 0 0 0-4.2-4.2l-1.5 1.5 1.4 1.4 1.5-1.5a1 1 0 0 1 1.4 1.4l-4 4a1 1 0 0 0 0 1.4Zm2.8-2.8a1 1 0 0 0-1.4 0l-4 4a3 3 0 0 0 4.2 4.2l1.5-1.5-1.4-1.4-1.5 1.5a1 1 0 0 1-1.4-1.4l4-4a1 1 0 0 0 0-1.4Z'),
    edit: svg('M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83Z'),
    trash: svg('M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 12H7L6 9Zm4 2v8h2v-8h-2Zm4 0v8h2v-8h-2Z'),
    shield: svg('M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3Z'),
    tag: svg('M21.4 11.6 12.4 2.6A2 2 0 0 0 11 2H4a2 2 0 0 0-2 2v7c0 .55.22 1.05.59 1.42l9 9a2 2 0 0 0 2.82 0l7-7a2 2 0 0 0-.01-2.82ZM6.5 8A1.5 1.5 0 1 1 6.5 5a1.5 1.5 0 0 1 0 3Z'),
    megaphone: svg('M18 3v18l-6-4H6a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3h6l6-4Zm2 6h2v6h-2V9Z'),
    more: svg('M5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z'),
    eyes: svg('M12 4.5C7 4.5 2.7 7.6 1 12c1.7 4.4 6 7.5 11 7.5s9.3-3.1 11-7.5c-1.7-4.4-6-7.5-11-7.5Zm0 12.5a5 5 0 1 1 0-10 5 5 0 0 1 0 10Zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'),
    close: svg('M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z'),
    bookmark: svg('M6 2h12a1 1 0 0 1 1 1v19l-7-4.5L5 22V3a1 1 0 0 1 1-1Zm1 2v14.3l5-3.2 5 3.2V4H7Z'),
    flag: svg('M5 2h2v1.2C8.6 2.5 10.4 2.3 12.3 3c1.6.6 3.2.7 4.9.2L19 2.7V14l-1.4.5c-2.1.7-4.1.6-6-.1-1.6-.6-3.1-.6-4.6 0V22H5V2Z'),
    chevron: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M9.3 5.3a1 1 0 0 1 1.4 0l6 6a1 1 0 0 1 0 1.4l-6 6a1 1 0 1 1-1.4-1.4L14.6 12 9.3 6.7a1 1 0 0 1 0-1.4Z"/></svg>',
  };
  // Opciones de Haven: nombre como en Discord, icono y grupo
  const ITEMS = {
    edit: ['Editar mensaje', I.edit, 1], reply: ['Responder', I.reply, 1], quote: ['Citar', I.quote, 1], thread: ['Crear hilo', I.thread, 1],
    'puente-copiar': ['Copiar texto', I.copy, 2], 'puente-guardar': [null, I.bookmark, 2], pin: ['Fijar mensaje', I.pin, 2], unpin: ['Desfijar mensaje', I.pin, 2],
    'copy-link': ['Copiar enlace del mensaje', I.link, 2], 'copy-href': ['Copiar dirección del enlace', I.link, 2],
    'puente-foro': ['Publicar en el foro', '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M4 3h11a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3.5V14H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm15 5h1a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-1v3l-3.5-3H11a2 2 0 0 1-2-2v-1h6a4 4 0 0 0 4-4V8Z"/></svg>', 1],
    archive: [null, I.shield, 3], unarchive: [null, I.shield, 3], 'edit-tags': [null, I.tag, 3], 'edit-role-menu': [null, I.tag, 3],
    'highlight-on': [null, I.megaphone, 3], 'highlight-off': [null, I.megaphone, 3],
    'puente-denunciar': ['Denunciar mensaje', I.flag, 4], delete: ['Eliminar mensaje', I.trash, 4],
  };
  const ORDER = ['edit', 'reply', 'quote', 'thread', 'puente-foro', 'puente-copiar', 'puente-guardar', 'pin', 'unpin', 'copy-link', 'copy-href'];

  let quick = null;
  function loadQuick() {
    let tk = null;
    try { tk = localStorage.getItem('haven_token'); } catch { /* sin almacenamiento */ }
    if (!tk) return;
    fetch('/puente/api/reacciones-frecuentes?n=4', { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => (r.ok ? r.json() : null)).then(d => { if (d && Array.isArray(d.emojis)) quick = d.emojis; }).catch(() => {});
  }
  function emojiNode(q) {
    if (q.url) { const img = el('img'); img.src = q.url; img.alt = q.emoji; img.draggable = false; return img; }
    return el('span', 'puente-tb-emoji', q.emoji);
  }
  function toggleReaction(app, msgEl, emoji) {
    const msgId = parseInt(msgEl.dataset.msgId, 10);
    if (!msgId || !app.socket) return;
    const own = [...msgEl.querySelectorAll('.reaction-badge.own')].some(b => b.dataset.emoji === emoji);
    app.socket.emit(own ? 'remove-reaction' : 'add-reaction', { messageId: msgId, emoji });
  }
  // sin las lineas que son solo una imagen o un archivo subido (/uploads/...): eso no es texto
  const sinAdjuntos = (t) => String(t || '').split('\n').filter(l => !/^\s*(\S*\/uploads\/\S+|\[file:[^\]]*\]\([^)]*\))\s*$/.test(l)).join('\n').trim();
  function rawText(app, msgEl) {
    const id = parseInt(msgEl.dataset.msgId, 10);
    const m = (app._lastRenderedMessages || []).find(x => x && x.id === id);
    if (m && typeof m.content === 'string') return sinAdjuntos(m.content);
    const c = msgEl.querySelector('.message-content');
    return c ? sinAdjuntos(c.innerText) : '';
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {});
  }

  // ── Ventana "Reacciones", como Discord: los emojis con su numero a la
  // izquierda y quienes reaccionaron con ese a la derecha ─────────────
  let lastBadgeEmoji = null; // la reaccion sobre la que se hizo clic derecho
  document.addEventListener('contextmenu', (e) => {
    const b = e.target instanceof Element && e.target.closest('.reaction-badge');
    lastBadgeEmoji = b ? b.dataset.emoji || null : null;
  }, true);
  function emojiFace(app, emoji) {
    const m = /^:([a-zA-Z0-9_-]+):$/.exec(emoji || '');
    const ce = m && typeof app._findNamedEmoji === 'function' ? app._findNamedEmoji(m[1]) : null;
    if (ce) { const img = el('img', 'puente-vr-emoji-img'); img.src = ce.url; img.alt = emoji; img.draggable = false; return img; }
    return el('span', 'puente-vr-emoji-txt', emoji);
  }
  function closeReactions() {
    const o = document.getElementById('puente-ver-reacciones');
    if (o) { if (o.__off) o.__off(); o.remove(); }
  }
  function viewReactions(app, msgEl, startEmoji) {
    closeReactions();
    const msgId = parseInt(msgEl.dataset.msgId, 10);
    let tk = null;
    try { tk = localStorage.getItem('haven_token'); } catch { /* sin almacenamiento */ }
    if (!msgId || !tk) return;
    const overlay = el('div', 'puente-vr-fondo');
    overlay.id = 'puente-ver-reacciones';
    const box = el('div', 'puente-vr');
    box.setAttribute('role', 'dialog');
    const head = el('div', 'puente-vr-head');
    head.appendChild(el('h2', 'puente-vr-title', 'Reacciones'));
    const x = el('button', 'puente-vr-close'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.innerHTML = I.close;
    x.addEventListener('click', closeReactions);
    head.appendChild(x);
    const body = el('div', 'puente-vr-body');
    const left = el('div', 'puente-vr-emojis');
    const right = el('div', 'puente-vr-users');
    body.append(left, right);
    box.append(head, body);
    overlay.appendChild(box);
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) closeReactions(); });
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeReactions(); } };
    document.addEventListener('keydown', key, true);
    overlay.__off = () => document.removeEventListener('keydown', key, true);
    right.appendChild(el('div', 'puente-vr-empty', 'Cargando…'));
    document.body.appendChild(overlay);

    const showUsers = (group) => {
      right.textContent = '';
      for (const u of group.users) {
        const row = el('div', 'puente-vr-user');
        const av = el('div', 'puente-vr-avatar');
        if (u.avatar) { const img = el('img'); img.src = u.avatar; img.alt = ''; img.loading = 'lazy'; av.appendChild(img); }
        else av.textContent = String(u.name || '?').trim().charAt(0).toUpperCase();
        const names = el('div', 'puente-vr-names');
        names.appendChild(el('div', 'puente-vr-name', u.name || 'Alguien'));
        const sub = el('div', 'puente-vr-sub');
        if (u.usuario && u.usuario !== u.name) sub.appendChild(el('span', '', u.usuario));
        if (u.discord) sub.appendChild(el('span', 'puente-vr-tag', 'DISCORD'));
        if (sub.children.length) names.appendChild(sub);
        row.append(av, names);
        right.appendChild(row);
      }
    };
    fetch('/puente/api/reacciones?mensaje=' + msgId, { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => (r.ok ? r.json() : null)).then(d => {
        const list = d && Array.isArray(d.reacciones) ? d.reacciones : [];
        if (!document.body.contains(overlay)) return;
        if (!list.length) { right.textContent = ''; right.appendChild(el('div', 'puente-vr-empty', 'Este mensaje no tiene reacciones.')); return; }
        let first = null;
        for (const g of list) {
          const b = el('button', 'puente-vr-pill'); b.type = 'button';
          b.append(emojiFace(app, g.emoji), el('span', 'puente-vr-count', String(g.users.length)));
          b.addEventListener('click', () => {
            left.querySelectorAll('.puente-vr-pill').forEach(p => p.classList.toggle('actual', p === b));
            showUsers(g);
          });
          left.appendChild(b);
          if (g.emoji === startEmoji) first = b;
        }
        (first || left.firstChild).click();
      }).catch(() => { right.textContent = ''; right.appendChild(el('div', 'puente-vr-empty', 'No se pudieron cargar las reacciones.')); });
  }

  // ── Barrita al pasar el mouse ───────────────────────────
  function decorate(app, msgEl) {
    const tb = msgEl.querySelector('.msg-toolbar');
    if (!tb || tb.classList.contains('puente-tb')) return;
    const row = el('div', 'puente-tb-row');
    const btn = (cls, tip, html) => { const b = el('button', 'puente-tb-btn ' + cls); b.type = 'button'; b.dataset.tip = tip; if (html) b.innerHTML = html; return b; };
    for (const q of (quick || []).slice(0, 3)) {
      const b = btn('puente-tb-quick', q.emoji);
      b.appendChild(emojiNode(q));
      b.addEventListener('click', (e) => { e.stopPropagation(); toggleReaction(app, msgEl, q.emoji); });
      row.appendChild(b);
    }
    if (row.children.length) row.appendChild(el('span', 'puente-tb-sep'));
    // Botones con la accion de Haven: el chat ya sabe que hacer con cada una
    const react = btn('', 'Agregar reacción', I.react); react.dataset.action = 'react'; row.appendChild(react);
    // Editar, solo en los mensajes propios (Haven pone su boton de editar solo en esos)
    if (tb.querySelector('[data-action="edit"]')) { const edit = btn('', 'Editar', I.edit); edit.dataset.action = 'edit'; row.appendChild(edit); }
    const reply = btn('', 'Responder', I.reply); reply.dataset.action = 'reply'; row.appendChild(reply);
    const quote = btn('', 'Citar', I.quote); quote.dataset.action = 'quote'; row.appendChild(quote);
    // Guardar (como el marcador de X): lleno si ya esta guardado
    if (window.puenteGuardados && msgEl.dataset.msgId) {
      const g = btn('puente-tb-guardar', 'Guardar');
      g.dataset.guardarId = msgEl.dataset.msgId;
      window.puenteGuardados.pintar(g);
      g.addEventListener('click', (e) => { e.stopPropagation(); window.puenteGuardados.alternar(msgEl.dataset.msgId); });
      row.appendChild(g);
    }
    const more = btn('puente-tb-more', 'Más', I.more);
    more.addEventListener('click', (e) => {
      e.stopPropagation();
      const r = more.getBoundingClientRect();
      app._showMessageContextMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {}, target: more, puenteDesde: more }, msgEl);
      const menu = document.getElementById('message-context-menu');
      if (menu) {
        const mr = menu.getBoundingClientRect();
        let left = r.right - mr.width, top = r.bottom + 4;
        if (top + mr.height > innerHeight - 8) top = Math.max(8, r.top - mr.height - 4);
        menu.style.left = Math.max(8, left) + 'px'; menu.style.top = top + 'px';
      }
    });
    row.appendChild(more);
    tb.classList.add('puente-tb');
    tb.appendChild(row);
  }

  // ── Menu del clic derecho ───────────────────────────────
  function restyle(app, msgEl) {
    const menu = document.getElementById('message-context-menu');
    if (!menu || menu.classList.contains('puente-pc-msgmenu')) return;
    menu.classList.add('puente-pc-msgmenu');
    const buttons = [...menu.querySelectorAll('button[data-action]')];
    const by = new Map(buttons.map(b => [b.dataset.action, b]));
    // Copiar texto (Discord lo tiene; Haven no)
    const copyBtn = el('button', 'channel-ctx-item');
    copyBtn.dataset.action = 'puente-copiar';
    copyBtn.addEventListener('click', () => copy(rawText(app, msgEl)));
    by.set('puente-copiar', copyBtn);
    // Copiar enlace del mensaje (el de Haven solo aparece en canales publicos)
    if (window.puenteEnlaces) {
      const linkBtn = el('button', 'channel-ctx-item');
      linkBtn.dataset.action = 'puente-enlace'; // con 'copy-link' Haven hace lo suyo (y avisa que el canal no es publico)
      linkBtn.addEventListener('click', (e) => { e.stopPropagation(); app._hideMessageContextMenu(); window.puenteEnlaces.copiar(app, msgEl); });
      by.set('copy-link', linkBtn);
    }
    // Publicar en el foro: un tema nuevo con este mensaje citado (en los canales; no en los mensajes directos)
    if (window.puenteForo && window.puenteForo.puedeCitar && window.puenteForo.puedeCitar(app, msgEl)) {
      const fb = el('button', 'channel-ctx-item');
      fb.dataset.action = 'puente-foro';
      fb.addEventListener('click', (e) => { e.stopPropagation(); app._hideMessageContextMenu(); window.puenteForo.citar(app, msgEl); });
      by.set('puente-foro', fb);
    }
    // Denunciar (no en los mensajes propios)
    if (window.puenteDenunciar && !window.puenteDenunciar.propio(app, msgEl)) {
      const den = el('button', 'channel-ctx-item puente-mm-peligro');
      den.dataset.action = 'puente-denunciar';
      den.addEventListener('click', (e) => { e.stopPropagation(); app._hideMessageContextMenu(); window.puenteDenunciar.abrir(app, msgEl); });
      by.set('puente-denunciar', den);
    }
    // Guardar (como el marcador de X) o quitar de guardados
    if (window.puenteGuardados && msgEl.dataset.msgId) {
      const g = el('button', 'channel-ctx-item');
      g.dataset.action = 'puente-guardar';
      g.appendChild(el('span', '', window.puenteGuardados.es(msgEl.dataset.msgId) ? 'Quitar de guardados' : 'Guardar mensaje'));
      g.addEventListener('click', (e) => { e.stopPropagation(); app._hideMessageContextMenu(); window.puenteGuardados.alternar(msgEl.dataset.msgId); });
      by.set('puente-guardar', g);
    }
    // El nombre de Haven esta en su <span>; sin <span>, se le saca el emoji del principio
    const label = (b, a) => {
      const it = ITEMS[a];
      if (it && it[0]) return it[0];
      const span = b.querySelector('span');
      return span ? span.textContent.trim() : b.textContent.replace(/^\s*[^\p{L}\p{N}\s]+\s*/u, '').trim();
    };
    const row = (b, a, extraIcon) => {
      const it = ITEMS[a] || [null, '', 3];
      const name = label(b, a);
      b.textContent = '';
      b.classList.add('puente-mm-item');
      b.append(el('span', 'puente-mm-label', name));
      const ic = el('span', 'puente-mm-icon'); ic.innerHTML = extraIcon || it[1] || ''; b.appendChild(ic);
      return b;
    };
    menu.textContent = '';
    // Reacciones rapidas arriba
    if (quick && quick.length) {
      const qr = el('div', 'puente-mm-quick');
      for (const q of quick.slice(0, 4)) {
        const b = el('button', 'puente-mm-quick-btn'); b.type = 'button'; b.title = q.emoji;
        b.appendChild(emojiNode(q));
        b.addEventListener('click', (e) => { e.stopPropagation(); toggleReaction(app, msgEl, q.emoji); app._hideMessageContextMenu(); });
        qr.appendChild(b);
      }
      menu.appendChild(qr);
    }
    const groups = [[], [], [], []];
    if (by.has('react')) {
      const b = row(by.get('react'), 'react', I.chevron);
      b.querySelector('.puente-mm-label').textContent = 'Agregar reacción';
      groups[0].push(b);
    }
    // Ver reacciones (si el mensaje tiene)
    if (msgEl.querySelector('.reaction-badge')) {
      const vb = el('button', 'channel-ctx-item puente-mm-item');
      vb.type = 'button';
      vb.dataset.action = 'puente-ver-reacciones';
      vb.append(el('span', 'puente-mm-label', 'Ver reacciones'));
      const ic = el('span', 'puente-mm-icon'); ic.innerHTML = I.eyes; vb.appendChild(ic);
      const start = lastBadgeEmoji;
      vb.addEventListener('click', (e) => { e.stopPropagation(); app._hideMessageContextMenu(); viewReactions(app, msgEl, start); });
      groups[0].push(vb);
    }
    const used = new Set(['react', 'puente-denunciar']);
    for (const a of ORDER) if (by.has(a)) { used.add(a); groups[(ITEMS[a] || [0, 0, 3])[2] - 1].push(row(by.get(a), a)); }
    for (const [a, b] of by) if (!used.has(a) && a !== 'delete') groups[2].push(row(b, a));
    if (by.has('puente-denunciar')) groups[3].push(row(by.get('puente-denunciar'), 'puente-denunciar'));
    if (by.has('delete')) groups[3].push(row(by.get('delete'), 'delete'));
    groups.filter(g => g.length).forEach((g, i) => {
      if (i) menu.appendChild(el('div', 'puente-mm-sep'));
      g.forEach(b => menu.appendChild(b));
    });
    // Que entre en la pantalla con su tamano nuevo
    const mr = menu.getBoundingClientRect();
    if (mr.right > innerWidth - 8) menu.style.left = Math.max(8, innerWidth - mr.width - 8) + 'px';
    if (mr.bottom > innerHeight - 8) menu.style.top = Math.max(8, innerHeight - mr.height - 8) + 'px';
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    const box = document.getElementById('messages');
    if (!app || !box || typeof app._showMessageContextMenu !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    loadQuick();
    setInterval(loadQuick, 10 * 60 * 1000);
    box.addEventListener('mouseover', (e) => {
      const msgEl = e.target instanceof Element && e.target.closest('.message, .message-compact');
      if (msgEl && msgEl.dataset.msgId) { try { decorate(app, msgEl); } catch (err) { console.warn('[puente] barrita del mensaje:', err); } }
    });
    const show = app._showMessageContextMenu;
    app._showMessageContextMenu = function (e, msgEl, ...rest) {
      const r = show.call(this, e, msgEl, ...rest);
      try { if (msgEl) restyle(this, msgEl); } catch (err) { console.warn('[puente] menu del mensaje:', err); }
      return r;
    };
  })();
})();
// Medallas en la tarjeta de perfil (logros.js): una fila debajo del nombre, como
// las insignias de Discord, con la racha si esta encendida. En la tarjeta propia,
// ademas, el acceso a "Tu historia".
(function () {
  'use strict';
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const cache = new Map(); // id -> { at, data }
  const style = document.createElement('style');
  style.textContent = `
    .puente-medallas { display: flex; flex-wrap: wrap; gap: 4px; margin: 8px 0 2px; }
    .puente-medalla { display: inline-flex; align-items: center; gap: 4px; background: var(--bg-tertiary, rgba(0,0,0,.25)); border-radius: 6px; padding: 2px 7px; font-size: 12px; font-weight: 600; color: var(--text-primary, #f2f3f5); cursor: default; }
    .puente-historia-btn { display: flex; align-items: center; justify-content: center; gap: 6px; margin: 10px 0 2px; padding: 8px 10px; border-radius: 6px; background: #5865f2; color: #fff !important; font-weight: 600; font-size: 14px; text-decoration: none !important; }
    .puente-historia-btn:hover { background: #4752c4; }
    .puente-medalla { cursor: pointer; -webkit-tap-highlight-color: transparent; }
    #puente-medalla-globo { position: fixed; z-index: 100020; max-width: min(17rem, calc(100vw - 16px)); padding: .5rem .75rem; border-radius: .5rem; background: #111214; color: #dbdee1; box-shadow: 0 8px 24px rgba(0,0,0,.45); font-size: .875rem; line-height: 1.35; pointer-events: none; animation: puente-fade .12s ease-out; }
    #puente-medalla-globo b { display: block; color: #f2f3f5; font-size: .9375rem; margin-bottom: .125rem; }
    #puente-medalla-globo::after { content: ''; position: absolute; left: var(--flecha, 50%); width: .625rem; height: .625rem; background: #111214; transform: translateX(-50%) rotate(45deg); }
    #puente-medalla-globo.abajo::after { top: -.3125rem; }
    #puente-medalla-globo:not(.abajo)::after { bottom: -.3125rem; }
    #puente-historia-capa { position: fixed; inset: 0; z-index: 100000; background: rgba(0,0,0,.7); display: flex; align-items: center; justify-content: center; animation: puente-fade .18s ease-out; }
    #puente-historia-capa iframe { width: min(720px, 100vw - 32px); height: min(92vh, 100%); border: 0; border-radius: 12px; background: #1e1f22; box-shadow: 0 12px 48px rgba(0,0,0,.55); }
    @media (max-width: 768px) { #puente-historia-capa iframe { width: 100vw; height: 100%; border-radius: 0; } }`;
  document.head.appendChild(style);

  // "Tu historia" en una ventana encima de la app: al cerrarla se sigue donde se estaba
  function closeHistoria() {
    const c = document.getElementById('puente-historia-capa');
    if (!c) return;
    c.remove();
    document.removeEventListener('keydown', onKey, true);
  }
  function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closeHistoria(); } }
  function openHistoria() {
    closeHistoria();
    const app = window.app;
    try { if (app && typeof app._closeProfilePopup === 'function') app._closeProfilePopup(); else document.getElementById('profile-popup')?.remove(); } catch { /* sigue */ }
    const capa = document.createElement('div');
    capa.id = 'puente-historia-capa';
    capa.addEventListener('click', (e) => { if (e.target === capa) closeHistoria(); });
    const frame = document.createElement('iframe');
    frame.src = '/puente/historia?embebida=1';
    frame.title = 'Tu historia';
    frame.allow = 'clipboard-write; web-share';
    capa.appendChild(frame);
    document.body.appendChild(capa);
    document.addEventListener('keydown', onKey, true);
    frame.addEventListener('load', () => { try { frame.contentWindow.focus(); } catch { /* sigue */ } });
  }
  window.puenteHistoria = { abrir: openHistoria };
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || e.data.puente !== 'historia') return;
    if (e.data.accion === 'cerrar') closeHistoria();
    else if (e.data.accion === 'abrir' && typeof e.data.url === 'string') {
      closeHistoria();
      if (!(window.puenteEnlaces && window.puenteEnlaces.abrir && window.puenteEnlaces.abrir(e.data.url))) location.href = e.data.url;
    }
  });

  let tipTimer = null;
  function hideTip() { clearTimeout(tipTimer); document.getElementById('puente-medalla-globo')?.remove(); }
  function showTip(anchor, m) {
    const prev = document.getElementById('puente-medalla-globo');
    if (prev && prev.dataset.para === m.nombre) { hideTip(); return; } // segundo toque: se cierra
    hideTip();
    const tip = document.createElement('div');
    tip.id = 'puente-medalla-globo'; tip.dataset.para = m.nombre; tip.setAttribute('role', 'tooltip');
    const t = document.createElement('b'); t.textContent = m.emoji + ' ' + m.nombre;
    tip.append(t, document.createTextNode(m.detalle || ''));
    document.body.appendChild(tip);
    const r = anchor.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, M = 8;
    let left = Math.min(Math.max(M, r.left + r.width / 2 - w / 2), innerWidth - w - M);
    let top = r.top - h - 10;
    if (top < M) { top = r.bottom + 10; tip.classList.add('abajo'); }
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
    tip.style.setProperty('--flecha', Math.min(Math.max(12, r.left + r.width / 2 - left), w - 12) + 'px');
    tipTimer = setTimeout(hideTip, 4000);
  }
  // Tocar en otro lado, desplazar o cerrar la tarjeta lo saca
  document.addEventListener('pointerdown', (e) => { if (!(e.target instanceof Element && e.target.closest('.puente-medalla'))) hideTip(); }, true);
  addEventListener('scroll', hideTip, true);

  async function load(id) {
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.data;
    const tk = token();
    if (!tk) return null;
    const r = await fetch('/puente/api/logros/medallas?u=' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + tk } });
    if (!r.ok) return null;
    const data = await r.json();
    cache.set(id, { at: Date.now(), data });
    return data;
  }

  // Sus numeros en los canales abiertos (actividad.js): mensajes, canal favorito y puesto del mes
  const stats = new Map();
  function loadStats(id) {
    const hit = stats.get(id);
    if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.p;
    const tk = token();
    if (!tk) return Promise.resolve(null);
    const p = fetch('/puente/api/actividad/perfil?u=' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => r.ok ? r.json() : null).catch(() => null);
    stats.set(id, { at: Date.now(), p });
    return p;
  }
  function paintStats(popup, profile, d) {
    if (!d || !d.mensajes || !popup.isConnected || popup.dataset.puenteMedallas !== String(profile.id) || popup.querySelector('.puente-perfil-est:not(.puente-perfil-juegos)')) return;
    const names = popup.querySelector('.profile-popup-names');
    if (!names) return;
    const row = document.createElement('div');
    row.className = 'puente-perfil-est';
    const dato = (n, t, tip) => { const b = document.createElement('span'); b.className = 'puente-perfil-dato'; b.title = tip; const x = document.createElement('b'); x.textContent = n; b.append(x, ' ' + t); row.appendChild(b); };
    dato(d.mensajes.toLocaleString('es-AR'), d.mensajes === 1 ? 'mensaje' : 'mensajes', 'Mensajes en los canales abiertos de CV Chat');
    if (d.canal) dato('#' + d.canal, '', 'Donde más escribe');
    if (d.puestoMes) dato('#' + d.puestoMes, 'del mes', 'Puesto en el ranking de mensajes de este mes');
    (popup.querySelector('.puente-medallas') || names).insertAdjacentElement('afterend', row);
  }

  // Sus juegos (perfil-juegos.js): partidas y ganadas de cada uno, los que mas jugo primero
  const juegosDe = new Map();
  function loadJuegos(id) {
    const hit = juegosDe.get(id);
    if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.p;
    const tk = token();
    if (!tk) return Promise.resolve(null);
    const p = fetch('/puente/api/perfil/juegos?u=' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => r.ok ? r.json() : null).catch(() => null);
    juegosDe.set(id, { at: Date.now(), p });
    return p;
  }
  function paintJuegos(popup, profile, d) {
    if (!d || !d.juegos || !d.juegos.length || !popup.isConnected || popup.dataset.puenteMedallas !== String(profile.id) || popup.querySelector('.puente-perfil-juegos')) return;
    const names = popup.querySelector('.profile-popup-names');
    if (!names) return;
    const row = document.createElement('div');
    row.className = 'puente-perfil-est puente-perfil-juegos';
    const muestra = d.juegos.slice(0, 4);
    for (const j of muestra) {
      const b = document.createElement('span'); b.className = 'puente-perfil-dato';
      b.title = `${j.nombre}: ${j.partidas} ${j.partidas === 1 ? 'partida' : 'partidas'}, ${j.ganadas} ${j.ganadas === 1 ? 'ganada' : 'ganadas'}`;
      const x = document.createElement('b'); x.textContent = j.nombre;
      b.append('🎮 ', x, ` ${j.ganadas}/${j.partidas}`);
      row.appendChild(b);
    }
    if (d.juegos.length > muestra.length) {
      const resto = d.juegos.slice(muestra.length);
      const b = document.createElement('span'); b.className = 'puente-perfil-dato';
      b.title = resto.map(j => `${j.nombre}: ${j.ganadas}/${j.partidas}`).join(' · ');
      b.textContent = '+' + resto.length;
      row.appendChild(b);
    }
    row.title = 'Partidas ganadas / jugadas en los Juegos de CV Chat';
    (popup.querySelector('.puente-perfil-est:not(.puente-perfil-juegos)') || popup.querySelector('.puente-medallas') || names).insertAdjacentElement('afterend', row);
  }

  function paint(popup, profile, data, isSelf, st) {
    if (!popup.isConnected || popup.dataset.puenteMedallas === String(profile.id)) return;
    const names = popup.querySelector('.profile-popup-names');
    if (!names) return;
    popup.dataset.puenteMedallas = String(profile.id);
    let items = (data && data.medallas || []).slice();
    if (data && data.racha) {
      // Con la racha encendida, una sola: "🔥 9 días" (la medalla de racha va en el detalle)
      const isStreak = m => /^racha/.test(m.id || '') || /^Racha de /.test(m.nombre || '');
      const medal = items.find(isStreak);
      items = items.filter(m => !isStreak(m));
      items.push({ emoji: '🔥', nombre: data.racha + (data.racha === 1 ? ' día' : ' días'),
        detalle: `Racha: ${data.racha} días seguidos escribiendo en CV Chat` + (medal ? ` · Medalla: ${medal.nombre}` : '') });
    }
    if (items.length) {
      const row = document.createElement('div');
      row.className = 'puente-medallas';
      for (const m of items) {
        const b = document.createElement('span');
        b.className = 'puente-medalla';
        b.title = m.detalle || m.nombre;
        b.setAttribute('role', 'button');
        b.tabIndex = 0;
        b.addEventListener('click', (e) => { e.stopPropagation(); showTip(b, m); });
        b.textContent = m.emoji + ' ' + m.nombre;
        row.appendChild(b);
      }
      names.insertAdjacentElement('afterend', row);
    }
    if (st) st.then(d => paintStats(popup, profile, d));
    loadJuegos(profile.id).then(d => paintJuegos(popup, profile, d));
    if (isSelf) {
      const a = document.createElement('a');
      a.className = 'puente-historia-btn';
      a.href = '/puente/historia';
      a.textContent = 'Tu historia';
      a.addEventListener('click', (e) => { e.preventDefault(); openHistoria(); });
      (popup.querySelector('.puente-medallas') || names).insertAdjacentElement('afterend', a);
      const inv = document.createElement('button');
      inv.type = 'button'; inv.className = 'puente-invitar-btn'; inv.textContent = 'Invitar gente';
      inv.addEventListener('click', () => { try { window.app._closeProfilePopup(); } catch { /* sigue */ } if (window.puenteInvitar) window.puenteInvitar(); });
      a.insertAdjacentElement('afterend', inv);
      // "✏️ Editar perfil" y "📝 Notas personales" de Haven, sin el emoji (como los demas botones)
      for (const b of popup.querySelectorAll('.profile-popup-action-btn')) {
        const t = b.firstChild;
        if (t && t.nodeType === 3) t.nodeValue = t.nodeValue.replace(/^[\s\p{Extended_Pictographic}️‍]+/u, '');
      }
    }
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._showProfilePopup !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    const show = app._showProfilePopup;
    app._showProfilePopup = function (profile, ...rest) {
      const r = show.call(this, profile, ...rest);
      try {
        const popup = document.getElementById('profile-popup');
        if (popup && profile && profile.id != null && profile.username !== 'discord-historial') {
          const isSelf = !!(this.user && profile.id === this.user.id);
          if (window.puentePerfil) window.puentePerfil.paintPopup(popup, profile.id);
          const st = loadStats(profile.id);
          load(profile.id).then(data => paint(popup, profile, data, isSelf, st)).catch(() => paint(popup, profile, null, isSelf, st));
        }
      } catch (err) { console.warn('[puente] medallas:', err); }
      return r;
    };
  })();
})();
// Descripcion del canal en el celular, como en la app de Discord: una linea gris
// debajo del nombre (sin la barra de Haven con la flechita, que en el celular
// quedaba cortada y era dificil de tocar). Tocando el nombre o la descripcion
// se abre una hoja desde abajo con la descripcion entera y, para quien puede
// cambiarla, "Editar descripción" (la ventana de Haven).
(function () {
  'use strict';
  const mobile = () => window.matchMedia('(max-width: 768px)').matches;
  const current = (app) => (app.channels || []).find(c => c.code === app.currentChannel) || null;
  const canEdit = (app) => !!(app.user && (app.user.isAdmin || (app._hasPerm && app._hasPerm('set_channel_topic'))));

  function refresh(app) {
    const info = document.querySelector('header.channel-header > .channel-info');
    if (!info) return;
    let line = info.querySelector('.puente-tema');
    if (!line) {
      line = document.createElement('div');
      line.className = 'puente-tema';
      info.appendChild(line);
      info.addEventListener('click', (e) => {
        if (!mobile() || !window.app || !window.app.currentChannel) return;
        const ch = current(window.app);
        if (!ch || ch.is_dm) return;
        const hit = picos.get(ch.code);
        if (!ch.topic && !canEdit(window.app) && !(hit && hit.listo && hit.listo.pico)) return;
        e.preventDefault();
        openSheet(window.app, ch);
      });
    }
    const ch = current(app);
    const topic = ch && !ch.is_dm ? String(ch.topic || '').replace(/\s+/g, ' ').trim() : '';
    line.textContent = topic;
    line.hidden = !topic;
    info.classList.toggle('puente-con-tema', !!topic);
    pintarPico(info, ch);
  }

  // Hora pico del canal: las dos horas con mas mensajes de las ultimas 4 semanas (actividad.js).
  // En la PC va al lado del nombre; en el celular, en la hoja de la descripcion
  const picos = new Map();
  const textoPico = (p) => `${p[0]} a ${p[1]} h`;
  function pico(code) {
    const hit = picos.get(code);
    if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.p;
    const tk = localStorage.getItem('haven_token');
    if (!tk) return Promise.resolve({ pico: null });
    const p = fetch('/puente/api/actividad/canal?code=' + encodeURIComponent(code), { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => r.ok ? r.json() : { pico: null }).catch(() => ({ pico: null }));
    const hit2 = { at: Date.now(), p, listo: null };
    p.then(d => { hit2.listo = d; });
    picos.set(code, hit2);
    return p;
  }
  function pintarPico(info, ch) {
    let chip = info.querySelector('.puente-pico');
    if (!ch || ch.is_dm) { if (chip) chip.hidden = true; return; }
    if (!chip) {
      chip = document.createElement('span');
      chip.className = 'puente-pico';
      chip.title = 'Las dos horas con más mensajes de las últimas 4 semanas';
      info.appendChild(chip);
    }
    const code = ch.code;
    chip.hidden = true;
    pico(code).then(d => {
      if (!chip.isConnected || !window.app || window.app.currentChannel !== code) return;
      chip.textContent = d && d.pico ? '🔥 Más movido de ' + textoPico(d.pico) : '';
      chip.hidden = !(d && d.pico);
    });
  }

  // Texto con los enlaces tocables (sin HTML del usuario)
  function fill(el, text) {
    const re = /https?:\/\/[^\s<>"']+/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      el.appendChild(document.createTextNode(text.slice(last, m.index)));
      const a = document.createElement('a');
      a.href = m[0]; a.textContent = m[0]; a.target = '_blank'; a.rel = 'noopener noreferrer';
      el.appendChild(a);
      last = m.index + m[0].length;
    }
    el.appendChild(document.createTextNode(text.slice(last)));
  }

  function closeSheet() {
    document.getElementById('puente-tema-hoja')?.remove();
    document.getElementById('puente-tema-fondo')?.remove();
  }

  function openSheet(app, ch) {
    closeSheet();
    const back = document.createElement('div');
    back.id = 'puente-tema-fondo';
    back.addEventListener('click', closeSheet);
    const sheet = document.createElement('div');
    sheet.id = 'puente-tema-hoja';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Descripción del canal');
    const handle = document.createElement('div'); handle.className = 'puente-sheet-handle';
    const title = document.createElement('div'); title.className = 'puente-tema-titulo';
    title.textContent = '# ' + (ch.name || '');
    const label = document.createElement('div'); label.className = 'puente-tema-etiqueta';
    label.textContent = 'Descripción del canal';
    const body = document.createElement('div'); body.className = 'puente-tema-texto';
    if (ch.topic) fill(body, String(ch.topic)); else { body.textContent = 'Este canal todavía no tiene descripción.'; body.classList.add('vacio'); }
    sheet.append(handle, title, label, body);
    const hit = picos.get(ch.code);
    if (hit && hit.listo && hit.listo.pico) {
      const pl = document.createElement('div'); pl.className = 'puente-tema-etiqueta puente-tema-pico-t';
      pl.textContent = 'Cuándo hay más gente';
      const pv = document.createElement('div'); pv.className = 'puente-tema-texto puente-tema-pico';
      pv.textContent = '🔥 De ' + textoPico(hit.listo.pico) + ' es cuando más se escribe acá (últimas 4 semanas).';
      sheet.append(pl, pv);
    }
    if (canEdit(app)) {
      const edit = document.createElement('button');
      edit.type = 'button'; edit.className = 'puente-tema-editar';
      edit.textContent = ch.topic ? 'Editar descripción' : 'Agregar descripción';
      edit.addEventListener('click', () => { closeSheet(); app._editTopic(); });
      sheet.appendChild(edit);
    }
    // Deslizar hacia abajo la cierra, como las otras hojas
    let y0 = null;
    sheet.addEventListener('touchstart', (e) => { y0 = sheet.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
    sheet.addEventListener('touchmove', (e) => {
      if (y0 == null) return;
      const dy = e.touches[0].clientY - y0;
      if (dy > 0) sheet.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    sheet.addEventListener('touchend', (e) => {
      if (y0 == null) return;
      const dy = e.changedTouches[0].clientY - y0; y0 = null;
      if (dy > 80) closeSheet(); else sheet.style.transform = '';
    });
    document.body.append(back, sheet);
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._updateTopicBar !== 'function' || typeof app.switchChannel !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    const upd = app._updateTopicBar;
    app._updateTopicBar = function (...args) {
      const r = upd.apply(this, args);
      try { refresh(this); } catch (err) { console.warn('[puente] descripcion:', err); }
      return r;
    };
    const sw = app.switchChannel;
    app.switchChannel = function (...args) {
      closeSheet();
      const r = sw.apply(this, args);
      Promise.resolve(r).finally(() => { try { refresh(app); } catch { /* queda como estaba */ } });
      return r;
    };
    if (typeof app._showWelcome === 'function') {
      const wel = app._showWelcome;
      app._showWelcome = function (...args) { const r = wel.apply(this, args); try { refresh(this); } catch { /* idem */ } return r; };
    }
    // Cuando alguien cambia la descripcion, Haven actualiza la lista de canales
    if (app.socket) app.socket.on('channel-topic-changed', () => setTimeout(() => refresh(app), 0));
    refresh(app);
  })();
})();

// Celular: el encabezado del canal y la lupa como en la app de Discord.
//  - Arriba: la flecha "←" (abre la lista de canales, como el menu de antes),
//    "# canal ›" (tocandolo, la descripcion del canal) y la lupa a la derecha. La
//    descripcion ya no va debajo del nombre y el boton de miembros pasa a la lupa.
//  - La lupa abre una pantalla con el buscador ("en: #canal") y las pestañas de
//    Discord: Miembros (con "Invitar gente" arriba), Multimedia, Fijados, Hilos,
//    Enlaces y Archivos. Usa el buscador de Haven (con lo que le agrega
//    buscar.js), asi que solo muestra lo que la persona puede ver. Tocar un
//    resultado lleva al mensaje (o abre el hilo). El atras del telefono la cierra.
// Ademas, en todos lados: al principio de un canal, "¡Te damos la bienvenida a
// #canal!" como en Discord; los mensajes de bots y webhooks de Discord con la
// etiqueta "APP" (como se ven en Discord) en vez de "DISCORD"; y en el celular,
// al lado de las reacciones de un mensaje, el boton gris para agregar otra.
(function () {
  'use strict';
  const mobile = () => matchMedia('(max-width: 768px)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; return n; };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const svg = (d, s = 24) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  const ARROW = 'M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20v-2Z';
  const LENS = 'M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5Zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9Z';
  const BACK = 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12l4.6-4.6Z';
  const SMILE = 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-3.5 6a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm7 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3ZM12 18a5.5 5.5 0 0 1-5-3.2h10A5.5 5.5 0 0 1 12 18Z';
  const INVITE = 'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm-4 6c-4 0-7 2-7 4.5V20h11.2a6 6 0 0 1-.2-1.5c0-1.6.6-3 1.6-4.1A12 12 0 0 0 10 14Zm9 0h-2v3h-3v2h3v3h2v-3h3v-2h-3v-3Z';
  const current = (app) => (app.channels || []).find(c => c.code === app.currentChannel) || null;

  // ── Encabezado ──
  function header() {
    const menu = byId('mobile-menu-btn');
    if (menu && !menu.dataset.puenteFlecha) { menu.dataset.puenteFlecha = '1'; menu.innerHTML = svg(ARROW, 24); menu.setAttribute('aria-label', 'Canales'); menu.title = 'Canales'; }
    const users = byId('mobile-users-btn');
    if (users && !byId('puente-lupa')) {
      const b = el('button', 'puente-lupa');
      b.id = 'puente-lupa'; b.type = 'button'; b.title = 'Buscar'; b.setAttribute('aria-label', 'Buscar');
      b.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>';
      b.addEventListener('click', (e) => { e.stopPropagation(); open(window.app); });
      users.parentElement.insertBefore(b, users);
    }
  }

  // ── Pantalla de la lupa ──
  const TABS = [
    ['miembros', 'Miembros'], ['multimedia', 'Multimedia', 'has:image'], ['fijados', 'Fijados', 'pinned:true'],
    ['hilos', 'Hilos', 'has:thread'], ['enlaces', 'Enlaces', 'has:link'], ['archivos', 'Archivos', 'has:document'],
  ];
  let page = null, membersHome = null, seq = 0, state = null;

  function close() {
    if (!page) return;
    const list = byId('online-users');
    if (list && membersHome && page.contains(list)) membersHome.parent.insertBefore(list, membersHome.next && membersHome.next.parentNode === membersHome.parent ? membersHome.next : null);
    membersHome = null;
    page.remove(); page = null; state = null;
  }
  window.puenteLupa = { abierta: () => !!page, cerrar: close };

  const fecha = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric', year: 'numeric' }) + ' ' + d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }); };
  const IMG_RE = /(\/uploads\/[^\s)"'<>]+?\.(?:png|jpe?g|gif|webp))(?=[\s)"'<>?]|$)|(https?:\/\/[^\s)"'<>]*(?:giphy\.com|tenor\.com)[^\s)"'<>]*)/ig;
  function images(content) {
    const out = [];
    for (const m of String(content || '').matchAll(IMG_RE)) {
      if (m[1]) out.push({ src: /\.gif$/i.test(m[1]) ? m[1] : '/puente/mini/480/' + m[1].replace(/^\/uploads\//, ''), full: m[1] });
      else out.push({ src: m[2], full: m[2] });
    }
    return out;
  }
  function preview(content) {
    return String(content || '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' 🖼️ ')
      .replace(/\[file:([^\]]+)\]\([^)]*\)/g, ' 📎 $1 ')
      .replace(/\[([^\]]*)\]\((\/uploads\/[^)]*)\)/g, (m, t, u) => ' 📎 ' + (t || u.split('/').pop()) + ' ')
      .replace(/\[([^\]]+)\]\((https?:[^)]*)\)/g, '$1')
      .replace(/<(https?:[^>\s]+)>/g, '$1')
      .replace(/^>\s?/gm, '').replace(/[*_~`|]+/g, '')
      .replace(/\s+/g, ' ').trim().slice(0, 240);
  }
  function go(app, r, thread) {
    close();
    const url = location.origin + '/app?channel=' + r.channel_code + '&message=' + r.id;
    if (window.puenteEnlaces && window.puenteEnlaces.abrir(url)) {
      if (thread && typeof app._openThread === 'function') setTimeout(() => { try { app._openThread(r.id); } catch { /* sigue */ } }, 900);
    }
  }
  function row(app, r, kind) {
    const b = el('button', 'pl-fila');
    b.type = 'button';
    if (kind === 'hilos') {
      // Como en Discord: el nombre del hilo y cuantas respuestas tiene
      const ic = el('div', 'pl-avatar pl-hilo-icono');
      ic.innerHTML = svg('M4 5h16v2H4V5Zm0 6h10v2H4v-2Zm0 6h16v2H4v-2Zm14-6.5 3 1.5-3 1.5v-3Z', 22);
      const body = el('div', 'pl-cuerpo');
      body.appendChild(el('div', 'pl-nombre pl-hilo-nombre', preview(r.content).replace(/^🧵\s*/, '') || 'Hilo'));
      const n = r.thread_count || 0;
      body.appendChild(el('div', 'pl-fecha', n + (n === 1 ? ' respuesta' : ' respuestas') + ' · ' + fecha(r.created_at) + (r.username && r.username !== 'Discord' ? ' · ' + r.username : '')));
      b.append(ic, body);
      b.addEventListener('click', () => go(app, r, true));
      return b;
    }
    const av = el('div', 'pl-avatar');
    if (r.avatar) { const img = el('img'); img.src = r.avatar; img.alt = ''; img.loading = 'lazy'; img.onerror = () => { img.remove(); av.textContent = String(r.username || '?').charAt(0).toUpperCase(); }; av.appendChild(img); }
    else av.textContent = String(r.username || '?').charAt(0).toUpperCase();
    const body = el('div', 'pl-cuerpo');
    const top = el('div', 'pl-arriba');
    top.append(el('span', 'pl-nombre', r.username || ''), el('span', 'pl-fecha', fecha(r.created_at)));
    body.appendChild(top);
    const text = preview(r.content);
    if (text) body.appendChild(el('div', 'pl-texto', text));
    if (kind === 'hilos' || r.thread_count) body.appendChild(el('div', 'pl-hilo', '🧵 ' + (r.thread_count || 0) + (r.thread_count === 1 ? ' respuesta' : ' respuestas')));
    b.append(av, body);
    b.addEventListener('click', () => go(app, r, kind === 'hilos'));
    return b;
  }

  function search(app, query, pageNo) {
    const tk = 'puente-lupa-' + (++seq);
    return new Promise((resolve) => {
      const done = (d) => { if (d && d.token === tk) { app.socket.off('search-results', done); clearTimeout(t); resolve(d); } };
      const t = setTimeout(() => { app.socket.off('search-results', done); resolve(null); }, 15000);
      app.socket.on('search-results', done);
      app.socket.emit('search-messages', { query, page: pageNo, sort: 'newest', token: tk });
    });
  }

  // Una lista (pestaña o busqueda) que trae mas al llegar al final
  function list(app, query, kind) {
    const box = page.querySelector('.pl-contenido');
    box.textContent = '';
    const wrap = el('div', kind === 'multimedia' ? 'pl-grilla' : 'pl-lista');
    box.appendChild(wrap);
    const status = el('div', 'pl-estado', 'Cargando…');
    box.appendChild(status);
    const st = state = { query, kind, page: 0, total: Infinity, loading: false, shown: 0 };
    const more = async () => {
      if (st !== state || st.loading || st.shown >= st.total) return;
      st.loading = true;
      const d = await search(app, query, st.page + 1);
      if (st !== state || !page) return;
      st.loading = false;
      if (!d) { status.textContent = 'No se pudo buscar. Probá de nuevo.'; return; }
      st.page = d.page || st.page + 1; st.total = d.total || 0;
      const res = d.results || [];
      st.shown += res.length;
      if (!res.length) st.total = st.shown; // por las dudas: nada mas
      for (const r of res) {
        if (kind === 'multimedia') {
          for (const im of images(r.content)) {
            const b = el('button', 'pl-foto'); b.type = 'button';
            const img = el('img'); img.src = im.src; img.alt = ''; img.loading = 'lazy';
            img.onerror = () => { if (img.src.indexOf('/puente/mini/') >= 0) img.src = im.full; else b.remove(); };
            b.appendChild(img);
            b.addEventListener('click', () => go(app, r));
            wrap.appendChild(b);
          }
        } else wrap.appendChild(row(app, r, kind));
      }
      if (!st.shown) status.textContent = kind === 'busqueda' ? 'No hay resultados.' : 'Todavía no hay nada acá.';
      else status.textContent = st.shown >= st.total ? '' : 'Cargando…';
      // Si no llena la pantalla, traer mas
      if (st.shown < st.total && box.scrollHeight <= box.clientHeight + 40) more();
    };
    box.onscroll = () => { if (box.scrollTop + box.clientHeight > box.scrollHeight - 300) more(); };
    more();
  }

  function members(app) {
    const box = page.querySelector('.pl-contenido');
    box.textContent = ''; box.onscroll = null; state = null;
    if (window.puenteInvitar) {
      const inv = el('button', 'pl-invitar'); inv.type = 'button';
      inv.innerHTML = svg(INVITE, 24);
      inv.appendChild(el('span', '', 'Invitar gente'));
      inv.insertAdjacentHTML('beforeend', svg('M9.4 18 8 16.6l4.6-4.6L8 7.4 9.4 6l6 6-6 6Z', 22));
      inv.addEventListener('click', () => { close(); window.puenteInvitar(); });
      box.appendChild(inv);
    }
    // La lista de Haven (la del panel de la derecha), mientras la pantalla esta abierta
    const listEl = byId('online-users');
    if (listEl) {
      if (!membersHome) membersHome = { parent: listEl.parentElement, next: listEl.nextSibling };
      box.appendChild(listEl);
    }
  }

  function scope(app) {
    return page && page.dataset.canal ? 'in:#' + page.dataset.canal + ' ' : '';
  }
  function show(app, tab) {
    page.querySelectorAll('.pl-tab').forEach(b => b.classList.toggle('activa', b.dataset.tab === tab));
    page.querySelector('.pl-tabs').hidden = false;
    // Volver a poner la lista de miembros en su lugar si se cambia de pestaña
    const listEl = byId('online-users');
    if (tab !== 'miembros' && listEl && membersHome && page.contains(listEl)) {
      membersHome.parent.insertBefore(listEl, membersHome.next && membersHome.next.parentNode === membersHome.parent ? membersHome.next : null);
      membersHome = null;
    }
    if (tab === 'miembros') return members(app);
    const t = TABS.find(x => x[0] === tab);
    list(app, scope(app) + t[2], tab);
  }

  function open(app) {
    if (!app || !app.socket) return;
    close();
    const ch = current(app);
    page = el('div', 'puente-lupa-pagina');
    page.id = 'puente-buscar-cel';
    if (ch && !ch.is_dm) page.dataset.canal = ch.code;
    const head = el('div', 'pl-cabeza');
    const back = el('button', 'pl-atras'); back.type = 'button'; back.setAttribute('aria-label', 'Volver');
    back.innerHTML = svg(BACK, 30);
    back.addEventListener('click', close);
    const field = el('label', 'pl-campo');
    field.insertAdjacentHTML('beforeend', svg(LENS, 22));
    if (page.dataset.canal) {
      const chip = el('button', 'pl-chip'); chip.type = 'button';
      chip.append(el('span', 'pl-chip-en', 'en:'), document.createTextNode(' ' + (ch.name || '')));
      chip.title = 'Buscar en todos los canales';
      chip.addEventListener('click', (e) => { e.preventDefault(); delete page.dataset.canal; chip.remove(); const a = page.querySelector('.pl-tab.activa'); if (a && a.dataset.tab !== 'miembros') show(app, a.dataset.tab); });
      field.appendChild(chip);
    }
    const input = el('input', 'pl-input');
    input.type = 'search'; input.placeholder = 'Buscar'; input.enterKeyHint = 'search';
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const q = input.value.trim();
      if (!q) { const a = page.querySelector('.pl-tab.activa'); show(app, a ? a.dataset.tab : 'miembros'); return; }
      input.blur();
      page.querySelector('.pl-tabs').hidden = true;
      list(app, scope(app) + q, 'busqueda');
    });
    input.addEventListener('input', () => { if (!input.value.trim() && page.querySelector('.pl-tabs').hidden) { const a = page.querySelector('.pl-tab.activa'); show(app, a ? a.dataset.tab : 'miembros'); } });
    field.appendChild(input);
    head.append(back, field);
    const tabs = el('div', 'pl-tabs');
    for (const [id, label] of TABS) {
      const b = el('button', 'pl-tab', label); b.type = 'button'; b.dataset.tab = id;
      b.addEventListener('click', () => { input.value = ''; show(app, id); b.scrollIntoView({ inline: 'nearest', block: 'nearest' }); });
      tabs.appendChild(b);
    }
    page.append(head, tabs, el('div', 'pl-contenido'));
    document.body.appendChild(page);
    show(app, 'miembros');
  }

  // ── Bienvenida al principio del canal ──
  function welcome(app) {
    const box = byId('messages');
    if (!box) return;
    const ch = current(app);
    const want = !!(ch && !ch.is_dm && !ch.is_group && app._noMoreHistory && box.querySelector('.message, .message-compact') &&
      !(app._isForumFeed && app._isForumFeed()));
    const have = box.querySelector(':scope > .puente-inicio');
    if (!want) { if (have) have.remove(); return; }
    if (have && have.dataset.canal === ch.code && box.firstElementChild === have) return;
    if (have) have.remove();
    const w = el('div', 'puente-inicio');
    w.dataset.canal = ch.code;
    w.appendChild(el('div', 'pi-numeral', '#'));
    w.appendChild(el('div', 'pi-titulo', '¡Te damos la bienvenida a #' + (ch.name || '') + '!'));
    w.appendChild(el('div', 'pi-texto', 'Este es el comienzo del canal #' + (ch.name || '') + '.'));
    box.insertBefore(w, box.firstChild);
  }

  // ── "APP" en los bots y webhooks de Discord ──
  const apps = new Map(); // id -> true/false
  let askTimer = null;
  function badges() {
    const want = [];
    for (const b of document.querySelectorAll('#messages .discord-badge:not([data-puente-app]), #thread-panel .discord-badge:not([data-puente-app])')) {
      const m = b.closest('[data-msg-id]');
      const id = m && m.dataset.msgId;
      if (!id) continue;
      if (apps.has(id)) { b.dataset.puenteApp = apps.get(id) ? '1' : '0'; if (apps.get(id)) { b.textContent = 'APP'; b.classList.add('puente-app'); } }
      else want.push(id);
    }
    if (!want.length || askTimer) return;
    askTimer = setTimeout(() => {
      askTimer = null;
      const ids = [...new Set(want)].slice(0, 200);
      fetch('/puente/api/apps?ids=' + ids.join(','), { headers: { Authorization: 'Bearer ' + token() } })
        .then(r => (r.ok ? r.json() : null)).then(d => {
          if (!d || !Array.isArray(d.apps)) return;
          const yes = new Set(d.apps.map(String));
          for (const id of ids) apps.set(id, yes.has(id));
          badges();
        }).catch(() => {});
    }, 150);
  }

  // ── Boton para agregar una reaccion, al lado de las reacciones (celular) ──
  function addButtons(app) {
    if (!coarse) return;
    for (const rowEl of document.querySelectorAll('#messages .reactions-row, #thread-panel .reactions-row')) {
      if (!rowEl.querySelector('.reaction-badge') || rowEl.querySelector('.puente-mas-reaccion')) continue;
      const msgEl = rowEl.closest('[data-msg-id]');
      if (!msgEl) continue;
      const b = el('button', 'puente-mas-reaccion'); b.type = 'button'; b.setAttribute('aria-label', 'Agregar reacción');
      b.innerHTML = svg(SMILE, 20);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof app._showReactionPicker === 'function') app._showReactionPicker(msgEl, parseInt(msgEl.dataset.msgId, 10));
      });
      rowEl.appendChild(b);
    }
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    const box = byId('messages');
    if (!app || !app.socket || !box || typeof app.switchChannel !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    if (mobile()) header();
    addEventListener('resize', () => { if (mobile()) header(); });
    const sw = app.switchChannel;
    app.switchChannel = function (...a) { close(); return sw.apply(this, a); };
    let queued = false;
    const tick = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; try { welcome(app); badges(); addButtons(app); } catch (err) { console.warn('[puente] chat:', err); } });
    };
    new MutationObserver(tick).observe(box, { childList: true, subtree: true });
    const tp = byId('thread-panel');
    if (tp) new MutationObserver(tick).observe(tp, { childList: true, subtree: true });
    tick();
  })();
})();

// Marketplace (mercado.js): publicar cosas para vender, nuevas o usadas, y
// servicios. Se entra con el icono de la tienda, debajo del logo del servidor en
// la columna de la izquierda (en el celular y en la PC). Pantallas: la vidriera
// (busqueda, filtros, "Guardados" y "Mis publicaciones"), una publicacion (fotos,
// precio, quien vende y su reputacion, "Escribir al vendedor" por mensaje
// directo), publicar o editar, marcar como vendida, confirmar una compra y
// opinar, y la reputacion de cada persona. La app no cobra ni participa.
// Un enlace /app?mercado=<id> abre esa publicacion.
(function () {
  'use strict';
  const mobile = () => matchMedia('(max-width: 768px)').matches;
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; return n; };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const toast = (t, k) => { try { window.app && window.app._showToast && window.app._showToast(t, k || 'info'); } catch { /* sin aviso */ } };
  const svg = (d, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  const I = {
    tienda: 'M4 4h16l1 5a3 3 0 0 1-2 2.83V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8.17A3 3 0 0 1 3 9l1-5Zm2 8v7h4v-4h4v4h4v-7a3 3 0 0 1-2.5-1.15A3 3 0 0 1 12 12a3 3 0 0 1-3.5-1.15A3 3 0 0 1 6 12ZM5.6 6l-.6 3a1 1 0 0 0 2 0h2a1 1 0 0 0 2 0h2a1 1 0 0 0 2 0h2a1 1 0 0 0 2 0l-.6-3H5.6Z',
    atras: 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12l4.6-4.6Z',
    cerrar: 'M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z',
    mas: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5Z',
    buscar: 'M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5Zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9Z',
    corazon: 'M12 21s-7.5-4.6-9.6-9.3C1 8.3 3.1 4.5 6.9 4.5c2 0 3.4 1.1 4.1 2.3.7-1.2 2.1-2.3 4.1-2.3 3.8 0 5.9 3.8 4.5 7.2C19.5 16.4 12 21 12 21Z',
    msj: 'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2Z',
    filtro: 'M3 5h18v2l-7 7v5l-4 2v-7L3 7V5Z',
    enlace: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7a5 5 0 0 0 0 10h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1ZM8 13h8v-2H8v2Zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4a5 5 0 0 0 0-10Z',
    foto: 'M9.4 4 8 6H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3l-1.4-2H9.4ZM12 17.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9Z',
  };
  const MONEDA = { ARS: '$', USD: 'US$', USDT: 'USDT' };
  const money = (p, m) => (p == null ? 'A convenir' : `${MONEDA[m] || '$'} ${Number(p).toLocaleString('es-AR', { maximumFractionDigits: 2 })}`);
  function ago(ms) {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    for (const [sec, one, many] of [[86400 * 365, 'año', 'años'], [86400 * 30, 'mes', 'meses'], [86400, 'día', 'días'], [3600, 'hora', 'horas'], [60, 'minuto', 'minutos']]) {
      if (s >= sec) { const n = Math.floor(s / sec); return `hace ${n} ${n === 1 ? one : many}`; }
    }
    return 'recién';
  }
  async function api(path, body) {
    const opts = { headers: { Authorization: 'Bearer ' + token() } };
    if (body !== undefined) { opts.method = 'POST'; opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    let r;
    try { r = await fetch('/puente/api/mercado/' + path, opts); } catch { return { error: 'No hay conexión. Probá de nuevo.' }; }
    let d = null;
    try { d = await r.json(); } catch { /* sin cuerpo */ }
    if (!r.ok) return { error: (d && d.error) || 'Algo salió mal. Probá de nuevo.' };
    return d || {};
  }
  const avatar = (p, cls = 'mk-av') => {
    const a = el('div', cls);
    if (p && p.avatar) { const i = el('img'); i.src = p.avatar; i.alt = ''; i.loading = 'lazy'; i.onerror = () => { i.remove(); a.textContent = (p.nombre || '?').charAt(0).toUpperCase(); }; a.appendChild(i); }
    else a.textContent = ((p && p.nombre) || '?').charAt(0).toUpperCase();
    return a;
  };
  const repLine = (r) => {
    if (!r || r.porcentaje == null) return 'Sin opiniones todavía';
    return `${r.porcentaje}% positivas · ${r.positivas} 👍 · ${r.negativas} 👎`;
  };

  // ── La pantalla ──
  let page = null, stack = [], state = null;
  const filters = { ver: '', tipo: '', q: '', condicion: '', moneda: '', min: '', max: '', zona: '', orden: '' };

  function close() {
    if (!page) return;
    page.remove(); page = null; stack = []; state = null;
    document.querySelectorAll('.puente-mk-btn').forEach(b => b.classList.remove('active'));
  }
  function back() {
    if (stack.length > 1) { stack.pop(); const [v, a] = stack[stack.length - 1]; show(v, a, true); }
    else close();
  }
  window.puenteMercado = { abierto: () => !!page, atras: back, abrir: (id) => (id ? go('item', id) : go('lista')) };

  function frame() {
    if (page) return page;
    // Si estaba abierto Juegos (un enlace al Marketplace tocado desde ahi), se cierra
    if (window.puenteJuegos && window.puenteJuegos.abierto()) { try { if (window.puenteJuegos.ocultar) window.puenteJuegos.ocultar(); else while (window.puenteJuegos.abierto()) window.puenteJuegos.atras(); } catch { /* sigue */ } }
    page = el('div', 'puente-mk');
    page.id = 'puente-mercado';
    const bar = byId('server-bar');
    if (!mobile() && bar) page.style.left = Math.round(bar.getBoundingClientRect().right) + 'px';
    document.body.appendChild(page);
    document.querySelectorAll('.puente-mk-btn').forEach(b => b.classList.add('active'));
    return page;
  }
  function go(view, arg) { frame(); stack.push([view, arg]); show(view, arg); }
  function head(title, opts = {}) {
    const h = el('div', 'mk-head');
    const b = el('button', 'mk-icono'); b.type = 'button';
    const root = stack.length <= 1;
    b.innerHTML = svg(root && !mobile() ? I.cerrar : I.atras, 24);
    b.setAttribute('aria-label', root ? 'Cerrar' : 'Volver');
    b.addEventListener('click', back);
    h.append(b, el('div', 'mk-titulo', title));
    if (opts.right) h.appendChild(opts.right);
    return h;
  }
  function body() { const b = el('div', 'mk-cuerpo'); return b; }
  function show(view, arg) {
    page.textContent = '';
    page.scrollTop = 0;
    try { ({ lista, item, publicar, vendido, perfil, pendientes })[view](arg); } catch (err) { console.warn('[puente] marketplace:', err); }
  }

  // ── Vidriera ──
  function lista() {
    const pub = el('button', 'mk-btn mk-primario mk-publicar'); pub.type = 'button';
    pub.innerHTML = svg(I.mas, 18); pub.appendChild(el('span', '', 'Publicar'));
    pub.addEventListener('click', () => {
      if (state && state.puedePublicar === false) { toast('Para publicar tenés que confirmar tu email (Configuración → Mi cuenta).', 'error'); return; }
      go('publicar');
    });
    const enlace = el('button', 'mk-icono'); enlace.type = 'button';
    enlace.title = mobile() ? 'Compartir el Marketplace' : 'Copiar el enlace del Marketplace'; enlace.setAttribute('aria-label', enlace.title);
    enlace.innerHTML = svg(I.enlace, 22);
    enlace.addEventListener('click', () => compartir(webMk(), 'Marketplace · __PUENTE_APP__'));
    const der = el('div', 'mk-der'); der.append(enlace, pub);
    page.appendChild(head('Marketplace', { right: der }));
    const b = body(); page.appendChild(b);
    // Busqueda
    const sbox = el('label', 'mk-buscar');
    sbox.insertAdjacentHTML('beforeend', svg(I.buscar, 20));
    const q = el('input'); q.type = 'search'; q.placeholder = 'Buscar en el Marketplace'; q.value = filters.q; q.enterKeyHint = 'search';
    let t = null;
    q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { filters.q = q.value.trim(); load(true); }, 400); });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); filters.q = q.value.trim(); q.blur(); load(true); } });
    sbox.appendChild(q);
    const fbtn = el('button', 'mk-icono mk-filtro-btn'); fbtn.type = 'button'; fbtn.innerHTML = svg(I.filtro, 20); fbtn.setAttribute('aria-label', 'Filtros');
    sbox.appendChild(fbtn);
    b.appendChild(sbox);
    // Chips
    const chips = el('div', 'mk-chips');
    const CH = [['', '', 'Todo'], ['', 'producto', 'Productos'], ['', 'servicio', 'Servicios'], ['guardados', '', 'Guardados'], ['mias', '', 'Mis publicaciones']];
    for (const [ver, tipo, label] of CH) {
      const c = el('button', 'mk-chip', label); c.type = 'button';
      c.classList.toggle('on', filters.ver === ver && filters.tipo === tipo);
      c.addEventListener('click', () => { filters.ver = ver; filters.tipo = tipo; chips.querySelectorAll('.mk-chip').forEach(x => x.classList.remove('on')); c.classList.add('on'); load(true); });
      chips.appendChild(c);
    }
    b.appendChild(chips);
    // Filtros
    const fx = el('div', 'mk-filtros'); fx.hidden = !(filters.condicion || filters.moneda || filters.zona || filters.orden);
    const sel = (opts, key, label) => {
      const s = el('select'); s.setAttribute('aria-label', label);
      for (const [v, l] of opts) { const o = el('option', null, l); o.value = v; s.appendChild(o); }
      s.value = filters[key];
      s.addEventListener('change', () => { filters[key] = s.value; minmax.hidden = !filters.moneda; load(true); });
      return s;
    };
    fx.append(
      sel([['', 'Nuevo o usado'], ['nuevo', 'Nuevo'], ['usado', 'Usado']], 'condicion', 'Estado'),
      sel([['', 'Cualquier moneda'], ['ARS', 'Pesos'], ['USD', 'Dólares'], ['USDT', 'USDT']], 'moneda', 'Moneda'),
      sel([['', 'Más nuevos'], ['barato', 'Más baratos'], ['caro', 'Más caros']], 'orden', 'Ordenar'));
    const zona = el('input'); zona.type = 'text'; zona.placeholder = 'Zona (barrio, ciudad)'; zona.value = filters.zona;
    zona.addEventListener('change', () => { filters.zona = zona.value.trim(); load(true); });
    const minmax = el('div', 'mk-minmax'); minmax.hidden = !filters.moneda;
    for (const k of ['min', 'max']) {
      const i = el('input'); i.type = 'number'; i.inputMode = 'decimal'; i.min = '0'; i.placeholder = k === 'min' ? 'Desde' : 'Hasta'; i.value = filters[k];
      i.addEventListener('change', () => { filters[k] = i.value; load(true); });
      minmax.appendChild(i);
    }
    fx.append(zona, minmax);
    fbtn.addEventListener('click', () => { fx.hidden = !fx.hidden; });
    b.appendChild(fx);
    b.appendChild(el('div', 'mk-pend-lugar'));
    const grid = el('div', 'mk-grilla'); b.appendChild(grid);
    // Abajo, aparte: las que no se renovaron en 90 dias (y los avisos viejos del foro), apagadas (los 90: DURA en mercado.js)
    const sinActivas = el('div', 'mk-estado', ''); b.appendChild(sinActivas);
    const vsec = el('div', 'mk-vencidas'); vsec.hidden = true;
    const vgrid = el('div', 'mk-grilla');
    vsec.append(el('div', 'mk-vtitulo', 'Ya vencidas'), el('div', 'mk-nota', 'No se renovaron en 90 días: puede que ya no estén disponibles.'), vgrid);
    b.appendChild(vsec);
    const status = el('div', 'mk-estado', 'Cargando…'); b.appendChild(status);

    let desde = 0, loading = false, more = true, seq = 0, fase = 'activas';
    async function load(reset) {
      if (reset) { desde = 0; more = true; fase = 'activas'; grid.textContent = ''; vgrid.textContent = ''; vsec.hidden = true; sinActivas.textContent = ''; status.textContent = 'Cargando…'; }
      if (loading && !reset) return;
      if (!more) return;
      loading = true;
      const my = ++seq;
      const qs = new URLSearchParams();
      for (const k of Object.keys(filters)) if (filters[k]) qs.set(k, filters[k]);
      if (fase === 'vencidas') qs.set('ver', 'vencidas');
      qs.set('desde', String(desde));
      const d = await api('lista?' + qs);
      if (my !== seq || !page || !grid.isConnected) return;
      loading = false;
      if (d.error) { status.textContent = d.error; return; }
      state = { puedePublicar: d.puedePublicar };
      setBadge(d.pendientes);
      pend(b.querySelector('.mk-pend-lugar'), d.pendientes);
      for (const it of d.items) (fase === 'vencidas' ? vgrid : grid).appendChild(tile(it));
      desde += d.items.length; more = !!d.mas;
      if (fase === 'vencidas' && vgrid.children.length) {
        vsec.hidden = false;
        if (!grid.children.length) sinActivas.textContent = (filters.q || filters.zona || filters.condicion || filters.moneda) ? 'No hay publicaciones activas con esa búsqueda.' : 'No hay publicaciones activas ahora.';
      }
      // Terminadas las activas (en "Todo", "Productos" o "Servicios"), siguen las vencidas
      if (!more && fase === 'activas' && !filters.ver) { fase = 'vencidas'; desde = 0; more = true; status.textContent = 'Cargando…'; return load(false); }
      status.textContent = grid.children.length || vgrid.children.length ? (more ? 'Cargando…' : '') :
        filters.ver === 'mias' ? 'Todavía no publicaste nada. Tocá "Publicar" para vender algo.' :
        filters.ver === 'guardados' ? 'Todavía no guardaste publicaciones. Tocá ♡ en una para tenerla acá.' :
        (filters.q || filters.zona || filters.condicion || filters.moneda) ? 'No hay publicaciones con esa búsqueda.' : 'Todavía no hay publicaciones. ¡Sé el primero en publicar!';
    }
    page.addEventListener('scroll', () => { if (grid.isConnected && page.scrollTop + page.clientHeight > page.scrollHeight - 400) load(false); }, { passive: true });
    load(true);
  }

  function pend(box, n) {
    if (!box) return;
    box.textContent = '';
    if (!n) return;
    const p = el('button', 'mk-pendientes'); p.type = 'button';
    p.append(el('span', 'mk-pend-n', String(n)), el('span', '', n === 1 ? 'Tenés 1 cosa pendiente: confirmar una compra u opinar' : `Tenés ${n} cosas pendientes: confirmar compras u opinar`));
    p.addEventListener('click', () => go('pendientes'));
    box.appendChild(p);
  }

  function tile(it) {
    const c = el('button', 'mk-tarjeta' + (it.vencida && it.estado === 'activa' ? ' mk-vencida' : '')); c.type = 'button';
    const ph = el('div', 'mk-tfoto');
    if (it.foto) { const i = el('img'); i.src = it.foto; i.alt = ''; i.loading = 'lazy'; ph.appendChild(i); }
    else ph.innerHTML = svg(it.tipo === 'servicio' ? I.tienda : I.foto, 34);
    if (it.estado === 'vendida') ph.appendChild(el('span', 'mk-sello', 'Vendido'));
    else if (it.vencida) ph.appendChild(el('span', 'mk-sello gris', 'Vencida'));
    else if (it.oculta) ph.appendChild(el('span', 'mk-sello rojo', 'Oculta'));
    else if (it.destacada) ph.appendChild(el('span', 'mk-sello dorado', '⭐ Destacada'));
    c.append(ph, el('div', 'mk-tprecio', money(it.precio, it.moneda)), el('div', 'mk-ttitulo', it.titulo));
    const meta = [it.vencida ? ago(it.renovado) : it.tipo === 'servicio' ? 'Servicio' : it.condicion === 'nuevo' ? 'Nuevo' : it.condicion === 'usado' ? 'Usado' : '', it.zona || ''].filter(Boolean).join(' · ');
    if (meta) c.appendChild(el('div', 'mk-tmeta', meta));
    c.addEventListener('click', () => go('item', it.id));
    return c;
  }

  // ── Una publicacion ──
  async function item(id) {
    page.appendChild(head('Publicación'));
    const b = body(); page.appendChild(b);
    b.appendChild(el('div', 'mk-estado', 'Cargando…'));
    const d = await api('item?id=' + encodeURIComponent(id));
    if (!page || !b.isConnected) return;
    b.textContent = '';
    if (d.error) { b.appendChild(el('div', 'mk-estado', d.error)); return; }
    const it = d.item;
    // Fotos (deslizando, como en el Marketplace de Facebook)
    if (it.fotos.length) {
      const car = el('div', 'mk-fotos');
      const strip = el('div', 'mk-tira');
      for (const f of it.fotos) {
        const i = el('img'); i.src = f; i.alt = ''; i.loading = 'lazy';
        i.addEventListener('click', () => { try { window.app._openLightbox(f, i); } catch { window.open(f, '_blank'); } });
        strip.appendChild(i);
      }
      car.appendChild(strip);
      if (it.fotos.length > 1) {
        const dots = el('div', 'mk-puntos');
        it.fotos.forEach((_, k) => dots.appendChild(el('span', k ? '' : 'on')));
        // Y las flechas a los costados (en la compu no se puede deslizar), y las del teclado
        const actual = () => Math.round(strip.scrollLeft / (strip.clientWidth || 1));
        // (a donde va mientras se desliza: tocar seguido sigue pasando de a una)
        let destino = null, llegar = null;
        const ir = (k) => {
          destino = Math.max(0, Math.min(it.fotos.length - 1, k));
          const x = destino * strip.clientWidth;
          strip.scrollTo({ left: x, behavior: 'smooth' });
          pintar(true);
          // (si el deslizamiento se corto, la pone directo)
          clearTimeout(llegar);
          llegar = setTimeout(() => { if (Math.abs(strip.scrollLeft - x) > 2) strip.scrollTo({ left: x }); destino = null; pintar(); }, 600);
        };
        const flecha = (cls, d, label, paso) => {
          const f = el('button', 'mk-flecha ' + cls); f.type = 'button'; f.setAttribute('aria-label', label);
          f.innerHTML = svg(d, 28);
          f.addEventListener('click', (e) => { e.stopPropagation(); ir((destino ?? actual()) + paso); });
          return f;
        };
        const ant = flecha('ant', 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12l4.6-4.6Z', 'Foto anterior', -1);
        const sig = flecha('sig', 'M8.6 16.6 10 18l6-6-6-6-1.4 1.4 4.6 4.6-4.6 4.6Z', 'Foto siguiente', 1);
        // (las flechas se esconden recien cuando llega: esconder la que se acaba de tocar cortaba el deslizamiento)
        function pintar(soloPuntos) {
          const k = destino ?? actual();
          dots.querySelectorAll('span').forEach((s, j) => s.classList.toggle('on', j === k));
          if (!soloPuntos) { ant.hidden = k <= 0; sig.hidden = k >= it.fotos.length - 1; }
        }
        let quieto = null;
        strip.addEventListener('scroll', () => {
          // Cuando deja de moverse, vale donde quedo (tambien si se deslizo con el dedo)
          clearTimeout(quieto); quieto = setTimeout(() => { destino = null; pintar(); }, 150);
          if (destino === null) pintar();
        }, { passive: true });
        car.tabIndex = 0;
        car.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); ir((destino ?? actual()) - 1); } else if (e.key === 'ArrowRight') { e.preventDefault(); ir((destino ?? actual()) + 1); } });
        car.append(dots, ant, sig);
        pintar();
      }
      b.appendChild(car);
    }
    const info = el('div', 'mk-info');
    info.append(el('div', 'mk-precio', money(it.precio, it.moneda)), el('h2', 'mk-nombre', it.titulo));
    const tags = el('div', 'mk-tags');
    for (const t of [it.tipo === 'servicio' ? 'Servicio' : 'Producto', it.condicion === 'nuevo' ? 'Nuevo' : it.condicion === 'usado' ? 'Usado' : '', it.zona ? '📍 ' + it.zona : ''].filter(Boolean)) tags.appendChild(el('span', 'mk-tag', t));
    info.appendChild(tags);
    let when = 'Publicado ' + ago(it.renovado);
    if (it.mia) when += it.vencida ? ' · venció' : ` · vence en ${Math.max(1, Math.round((it.vence - Date.now()) / 864e5))} días`;
    info.appendChild(el('div', 'mk-cuando', when));
    if (it.estado === 'vendida') info.appendChild(el('div', 'mk-aviso', '✅ Vendido'));
    // Vencida: sigue a la vista, pero se avisa. La de alguien del foro sin cuenta ya no se puede consultar
    const sinCuenta = !!(it.foro && it.foro.sinCuenta);
    if (it.vencida && it.estado === 'activa') {
      info.appendChild(el('div', 'mk-aviso gris', it.mia ? '⏳ Venció: ya no aparece entre las activas. Republicala con un toque y vuelve arriba de todo, como nueva.'
        : sinCuenta ? `⏳ Publicado en el foro en ${new Date(it.creado).getFullYear()}: ya no está disponible.`
          : '⏳ Vencida: no se renovó en 90 días, así que puede que ya no esté disponible. Preguntale a quien la publicó.'));
    }
    if (it.oculta) info.appendChild(el('div', 'mk-aviso rojo', '🙈 Oculta por un administrador: no la ve nadie más.'));
    if (it.venta && it.mia && it.venta.estado === 'pendiente' && it.venta.comprador) info.appendChild(el('div', 'mk-aviso', `Esperando que ${it.venta.comprador.nombre} confirme la compra.`));
    if (it.descripcion) info.appendChild(el('div', 'mk-desc', it.descripcion));
    b.appendChild(info);

    // Quien vende
    if (it.vendedor) {
      const s = el('button', 'mk-vendedor'); s.type = 'button';
      const txt = el('div', 'mk-vtexto');
      txt.append(el('div', 'mk-vnombre', it.vendedor.nombre), el('div', 'mk-vrep', repLine(it.vendedor.reputacion)));
      s.append(avatar(it.vendedor), txt);
      s.insertAdjacentHTML('beforeend', svg('M9.4 18 8 16.6l4.6-4.6L8 7.4 9.4 6l6 6-6 6Z', 20));
      if (it.vendedor.id) s.addEventListener('click', () => go('perfil', it.vendedor.id));
      else { s.disabled = true; s.querySelector('svg')?.remove(); }
      b.appendChild(s);
    }

    const acts = el('div', 'mk-acciones');
    const btn = (label, cls, fn, icon) => { const x = el('button', 'mk-btn ' + (cls || '')); x.type = 'button'; if (icon) x.innerHTML = svg(icon, 18); x.appendChild(el('span', '', label)); x.addEventListener('click', fn); acts.appendChild(x); return x; };
    if (!it.mia) {
      if (it.estado === 'activa' && !sinCuenta) btn('Escribir al vendedor', it.vencida ? '' : 'mk-primario', () => writeTo(it), I.msj);
      const g = btn(it.guardada ? 'Guardado' : 'Guardar', it.guardada ? 'on' : '', async () => {
        const si = !g.classList.contains('on');
        const r = await api('guardar', { id: it.id, si });
        if (r.error) return toast(r.error, 'error');
        g.classList.toggle('on', si); g.querySelector('span').textContent = si ? 'Guardado' : 'Guardar';
      }, I.corazon);
    }
    btn('Compartir', '', () => share(it));
    if (it.mia && it.estado === 'activa' && it.vencida) btn('Republicar', 'mk-primario', async () => {
      const r = await api('renovar', { id: it.id });
      if (r.error) return toast(r.error, 'error');
      toast('¡Listo! Volvió a estar publicada, arriba de todo', 'success'); show('item', it.id);
    });
    if (it.mia) {
      btn('Editar', '', () => go('publicar', it));
      if (it.estado === 'activa') btn(it.tipo === 'servicio' ? 'Registrar una venta' : 'Marcar como vendido', 'mk-primario', () => go('vendido', it));
      if (it.estado === 'vendida') btn('Volver a publicar', '', async () => { const r = await api('reactivar', { id: it.id }); if (r.error) return toast(r.error, 'error'); show('item', it.id); });
      // destacarla: sale primero 7 dias, por 30 monedas (mercado.js); si ya esta destacada, se suman 7 dias
      if (it.estado === 'activa' && !it.vencida && !it.oculta) btn(it.destacada ? `Destacada hasta el ${new Date(it.destacadaHasta).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' })}: sumar 7 días (30 monedas)` : 'Destacar 7 días (30 monedas)', '', async () => {
        const r = await api('destacar', { id: it.id });
        if (r.error) return toast(r.error, 'error');
        toast('¡Listo! Tu publicación sale primero hasta el ' + new Date(r.hasta).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' }), 'success'); show('item', it.id);
      });
      if (it.estado === 'activa' && !it.vencida && it.vence - Date.now() < 7 * 864e5) btn('Renovar 90 días', '', async () => { const r = await api('renovar', { id: it.id }); if (r.error) return toast(r.error, 'error'); toast('Publicación renovada', 'success'); show('item', it.id); });
    }
    if (it.mia || d.admin) btn('Borrar', 'mk-peligro', async () => {
      if (!confirm('¿Borrar esta publicación? No se puede deshacer.')) return;
      const r = await api('borrar', { id: it.id });
      if (r.error) return toast(r.error, 'error');
      toast('Publicación borrada', 'success'); back();
    });
    if (d.admin && !it.mia) btn(it.oculta ? 'Mostrar de nuevo' : 'Ocultar (admin)', 'mk-peligro', async () => {
      const r = await api('ocultar', { id: it.id, si: !it.oculta });
      if (r.error) return toast(r.error, 'error');
      show('item', it.id);
    });
    if (!it.mia) btn(it.denunciada ? 'Denunciada' : 'Denunciar', 'mk-suave', async (e) => {
      if (it.denunciada) return;
      const motivo = prompt('¿Qué tiene de malo esta publicación? (lo ven solo los administradores)');
      if (motivo === null) return;
      const r = await api('denunciar', { id: it.id, motivo });
      if (r.error) return toast(r.error, 'error');
      it.denunciada = true; e.currentTarget.querySelector('span').textContent = 'Denunciada';
      toast('Gracias. Los administradores la van a revisar.', 'success');
    });
    if (d.admin && it.denuncias) acts.appendChild(el('div', 'mk-nota', `🚩 ${it.denuncias} denuncia${it.denuncias === 1 ? '' : 's'}`));
    b.appendChild(acts);
    b.appendChild(el('div', 'mk-nota', 'CV Chat no participa de la compra ni cobra nada: el pago y la entrega los acuerdan ustedes. Encontrate en un lugar seguro y no pagues por adelantado a quien no conocés.'));
  }

  function linkOf(it) { return location.origin + '/app?mercado=' + it.id; }
  // Para compartir afuera: la pagina del Marketplace (su propio dominio, marketplace.<dominio>), que se ve sin
  // cuenta y con su vista previa; adentro del chat esos enlaces tambien se abren aca
  const webMk = (id) => 'https://marketplace.' + location.hostname.replace(/^chat\./, '') + '/' + (id ? '?id=' + id : '');
  // Enlace a la vidriera, para pasarlo por un canal, WhatsApp o donde sea
  function compartir(url, title) {
    if (navigator.share && mobile()) { navigator.share({ title, url }).catch(() => {}); return; }
    const done = () => toast('Enlace copiado: pegalo en un canal o en un mensaje', 'success');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => prompt('Copiá el enlace:', url));
    else prompt('Copiá el enlace:', url);
  }
  function share(it) {
    const url = webMk(it.id), text = `${it.titulo} · ${money(it.precio, it.moneda)}`;
    if (navigator.share && mobile()) { navigator.share({ title: it.titulo, text, url }).catch(() => {}); return; }
    const done = () => toast('Enlace copiado: pegalo en un canal o en un mensaje', 'success');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => prompt('Copiá el enlace:', url));
    else prompt('Copiá el enlace:', url);
  }

  // Mensaje directo con quien vende, con la publicacion ya escrita (sin mandar)
  function writeTo(it) {
    const app = window.app;
    if (!app || !app.socket || !it.vendedor) return;
    const text = `¡Hola! Te escribo por tu publicación "${it.titulo}" (${money(it.precio, it.moneda)}): ${linkOf(it)}`;
    let done = false;
    const fill = () => {
      if (done) return; done = true;
      setTimeout(() => {
        const box = byId('message-input');
        if (!box) return;
        box.value = text;
        box.dispatchEvent(new Event('input', { bubbles: true }));
        box.focus();
      }, 900);
    };
    app.socket.once('dm-opened', fill);
    setTimeout(() => { if (!done) app.socket.off('dm-opened', fill); }, 8000);
    close();
    // Por una publicacion, el mensaje le llega directo a quien publico (no como solicitud: solicitudes.js)
    let abierto = false;
    const abrir = () => { if (abierto) return; abierto = true; app.socket.emit('start-dm', { targetUserId: it.vendedor.id }); };
    const hasta = setTimeout(abrir, 2500);
    fetch('/puente/api/dm/solicitudes/mercado', { method: 'POST', headers: { Authorization: 'Bearer ' + (localStorage.getItem('haven_token') || ''), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: it.id }) })
      .catch(() => {}).finally(() => { clearTimeout(hasta); abrir(); });
  }

  // ── Publicar o editar ──
  function publicar(existing) {
    const ed = existing && existing.id ? existing : null;
    page.appendChild(head(ed ? 'Editar publicación' : 'Nueva publicación'));
    const b = body(); page.appendChild(b);
    const f = el('div', 'mk-form'); b.appendChild(f);
    const data = {
      tipo: ed ? ed.tipo : 'producto', condicion: ed ? ed.condicion : 'usado',
      fotos: ed ? ed.fotos.map(u => ({ name: u.split('/').pop(), url: u })) : [],
    };
    const field = (label, node, hint) => { const w = el('label', 'mk-campo'); w.appendChild(el('span', 'mk-etq', label)); w.appendChild(node); if (hint) w.appendChild(el('span', 'mk-ayuda', hint)); f.appendChild(w); return w; };
    const seg = (opts, key, onChange) => {
      const s = el('div', 'mk-seg');
      for (const [v, l] of opts) {
        const x = el('button', 'mk-seg-op', l); x.type = 'button'; x.classList.toggle('on', data[key] === v);
        x.addEventListener('click', () => { data[key] = v; s.querySelectorAll('.mk-seg-op').forEach(y => y.classList.toggle('on', y === x)); if (onChange) onChange(); });
        s.appendChild(x);
      }
      return s;
    };
    const condWrap = el('div');
    let condField = null;
    const tipoSeg = seg([['producto', 'Producto'], ['servicio', 'Servicio']], 'tipo', () => { if (condField) condField.hidden = data.tipo !== 'producto'; fotoAyuda.textContent = fotoHint(); });
    field('Qué publicás', tipoSeg);

    // Fotos
    const fotoHint = () => `Hasta 6. La primera es la portada.${data.tipo === 'producto' ? ' Al menos una.' : ''}`;
    const grid = el('div', 'mk-fgrid');
    const fotoAyuda = el('span', 'mk-ayuda', fotoHint());
    const fw = el('div', 'mk-campo'); fw.append(el('span', 'mk-etq', 'Fotos'), grid, fotoAyuda); f.appendChild(fw);
    const input = el('input'); input.type = 'file'; input.accept = 'image/*'; input.multiple = true; input.hidden = true;
    fw.appendChild(input);
    function drawFotos() {
      grid.textContent = '';
      data.fotos.forEach((p, k) => {
        const t = el('div', 'mk-fthumb');
        if (p.url) { const i = el('img'); i.src = p.url; i.alt = ''; t.appendChild(i); } else t.appendChild(el('span', 'mk-subiendo', 'Subiendo…'));
        if (k === 0 && p.url) t.appendChild(el('span', 'mk-portada', 'Portada'));
        const x = el('button', 'mk-fquitar'); x.type = 'button'; x.innerHTML = svg(I.cerrar, 16); x.setAttribute('aria-label', 'Quitar foto');
        x.addEventListener('click', () => { data.fotos.splice(k, 1); drawFotos(); });
        t.appendChild(x);
        grid.appendChild(t);
      });
      if (data.fotos.length < 6) {
        const add = el('button', 'mk-fadd'); add.type = 'button'; add.innerHTML = svg(I.foto, 28); add.appendChild(el('span', '', 'Agregar'));
        add.addEventListener('click', () => input.click());
        grid.appendChild(add);
      }
    }
    // Se achica en el telefono antes de subirla (mas rapido con datos moviles)
    function shrink(file) {
      return new Promise((resolve) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          const k = Math.min(1, 1600 / Math.max(img.width, img.height));
          const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url);
          resolve(c.toDataURL('image/jpeg', 0.86));
        };
        img.onerror = () => { URL.revokeObjectURL(url); const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => resolve(null); r.readAsDataURL(file); };
        img.src = url;
      });
    }
    input.addEventListener('change', async () => {
      const files = [...input.files].slice(0, 6 - data.fotos.length);
      input.value = '';
      for (const file of files) {
        const slot = { name: null, url: null };
        data.fotos.push(slot); drawFotos();
        const dataUrl = await shrink(file);
        const r = dataUrl ? await api('foto', { imagen: dataUrl }) : { error: 'No se pudo leer la foto.' };
        if (r.error) { data.fotos.splice(data.fotos.indexOf(slot), 1); toast(r.error, 'error'); }
        else { slot.name = r.foto; slot.url = r.url; }
        if (page && grid.isConnected) drawFotos();
      }
    });
    drawFotos();

    const titulo = el('input'); titulo.type = 'text'; titulo.maxLength = 80; titulo.placeholder = 'Qué vendés u ofrecés'; titulo.value = ed ? ed.titulo : '';
    field('Título', titulo);
    const desc = el('textarea'); desc.maxLength = 2000; desc.rows = 5; desc.placeholder = 'Contá cómo está, qué incluye, cómo lo entregás…'; desc.value = ed ? ed.descripcion || '' : '';
    field('Descripción', desc);
    // Precio
    const pr = el('div', 'mk-precio-fila');
    const precio = el('input'); precio.type = 'text'; precio.inputMode = 'decimal'; precio.placeholder = '0'; precio.value = ed && ed.precio != null ? String(ed.precio).replace('.', ',') : '';
    const moneda = el('select');
    for (const [v, l] of [['ARS', '$ Pesos'], ['USD', 'US$ Dólares'], ['USDT', 'USDT']]) { const o = el('option', null, l); o.value = v; moneda.appendChild(o); }
    moneda.value = (ed && ed.moneda) || 'ARS';
    pr.append(moneda, precio);
    const conv = el('label', 'mk-check');
    const convI = el('input'); convI.type = 'checkbox'; convI.checked = !!(ed && ed.precio == null);
    conv.append(convI, el('span', '', 'A convenir'));
    const syncConv = () => { precio.disabled = moneda.disabled = convI.checked; };
    convI.addEventListener('change', syncConv); syncConv();
    const pw = field('Precio', pr); pw.appendChild(conv);
    condWrap.appendChild(seg([['nuevo', 'Nuevo'], ['usado', 'Usado']], 'condicion'));
    condField = field('Estado', condWrap); condField.hidden = data.tipo !== 'producto';
    const zona = el('input'); zona.type = 'text'; zona.maxLength = 60; zona.placeholder = 'Barrio o ciudad (opcional)'; zona.value = ed && ed.zona ? ed.zona : '';
    field('Zona', zona);
    const err = el('div', 'mk-error'); f.appendChild(err);
    f.appendChild(el('div', 'mk-nota', 'No se puede publicar nada ilegal. Las publicaciones duran 90 días y se renuevan con un toque. CV Chat no participa de la venta ni cobra comisión.'));
    const send = el('button', 'mk-btn mk-primario mk-enviar'); send.type = 'button'; send.textContent = ed ? 'Guardar cambios' : 'Publicar';
    f.appendChild(send);
    for (const x of [titulo, desc, precio, zona]) x.addEventListener('input', () => { err.textContent = ''; });
    send.addEventListener('click', async () => {
      err.textContent = '';
      if (data.fotos.some(p => !p.name)) { err.textContent = 'Esperá a que terminen de subir las fotos.'; return; }
      if (titulo.value.trim().length < 3) { err.textContent = 'Poné un título (al menos 3 letras).'; titulo.focus(); return; }
      if (data.tipo === 'producto' && !data.fotos.length) { err.textContent = 'Agregá al menos una foto.'; return; }
      let p = null;
      if (!convI.checked) {
        const raw = precio.value.trim().replace(/\./g, '').replace(',', '.');
        if (!raw || !Number.isFinite(Number(raw)) || Number(raw) < 0) { err.textContent = 'Poné un precio, o marcá "A convenir".'; precio.focus(); return; }
        p = Number(raw);
      }
      send.disabled = true;
      const r = await api('publicar', {
        id: ed ? ed.id : undefined, tipo: data.tipo, condicion: data.tipo === 'producto' ? data.condicion : null,
        titulo: titulo.value, descripcion: desc.value, precio: p, moneda: moneda.value, zona: zona.value, fotos: data.fotos.map(x => x.name),
      });
      send.disabled = false;
      if (r.error) { err.textContent = r.error; return; }
      toast(ed ? 'Cambios guardados' : '¡Publicado!', 'success');
      stack.pop(); // sin volver al formulario con "atras"
      if (ed) { stack.pop(); }
      go('item', r.id);
    });
  }

  // ── Marcar como vendido ──
  function vendido(it) {
    page.appendChild(head(it.tipo === 'servicio' ? 'Registrar una venta' : 'Marcar como vendido'));
    const b = body(); page.appendChild(b);
    b.appendChild(el('p', 'mk-texto', '¿A quién se lo vendiste? Le llega un aviso para confirmar la compra, y después se pueden dejar una opinión entre ustedes.'));
    const sbox = el('label', 'mk-buscar'); sbox.insertAdjacentHTML('beforeend', svg(I.buscar, 20));
    const q = el('input'); q.type = 'search'; q.placeholder = 'Buscar por nombre'; sbox.appendChild(q); b.appendChild(sbox);
    const list = el('div', 'mk-lista'); b.appendChild(list);
    let t = null, seq = 0;
    q.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const my = ++seq;
        const d = q.value.trim().length >= 2 ? await api('personas?q=' + encodeURIComponent(q.value.trim())) : { personas: [] };
        if (my !== seq || !list.isConnected) return;
        list.textContent = '';
        for (const p of d.personas || []) {
          const r = el('button', 'mk-fila'); r.type = 'button';
          const tx = el('div', 'mk-vtexto'); tx.append(el('div', 'mk-vnombre', p.nombre), el('div', 'mk-vrep', '@' + p.usuario));
          r.append(avatar(p), tx);
          r.addEventListener('click', async () => {
            if (!confirm(`¿Se lo vendiste a ${p.nombre}?`)) return;
            const res = await api('vendido', { id: it.id, comprador: p.id });
            if (res.error) return toast(res.error, 'error');
            toast(`Listo. Le avisamos a ${p.nombre} para que confirme.`, 'success');
            back();
          });
          list.appendChild(r);
        }
        if (q.value.trim().length >= 2 && !(d.personas || []).length) list.appendChild(el('div', 'mk-estado', 'No encontramos a nadie con ese nombre.'));
      }, 300);
    });
    if (it.tipo === 'producto') {
      const out = el('button', 'mk-btn mk-suave'); out.type = 'button'; out.textContent = 'Lo vendí fuera de CV Chat';
      out.addEventListener('click', async () => { const r = await api('vendido', { id: it.id, fuera: true }); if (r.error) return toast(r.error, 'error'); back(); });
      b.appendChild(out);
    }
    setTimeout(() => q.focus(), 100);
  }

  // ── Reputacion de una persona ──
  async function perfil(uid) {
    page.appendChild(head('Reputación'));
    const b = body(); page.appendChild(b);
    b.appendChild(el('div', 'mk-estado', 'Cargando…'));
    const d = await api('reputacion?u=' + encodeURIComponent(uid));
    if (!page || !b.isConnected) return;
    b.textContent = '';
    if (d.error) { b.appendChild(el('div', 'mk-estado', d.error)); return; }
    const top = el('div', 'mk-perfil');
    const tx = el('div', 'mk-vtexto'); tx.append(el('div', 'mk-pnombre', d.persona.nombre), el('div', 'mk-vrep', '@' + d.persona.usuario));
    top.append(avatar(d.persona, 'mk-av grande'), tx);
    b.appendChild(top);
    const r = d.reputacion;
    const stats = el('div', 'mk-stats');
    for (const [n, l] of [[r.porcentaje == null ? '–' : r.porcentaje + '%', 'positivas'], [r.positivas, '👍'], [r.negativas, '👎'], [r.ventas, r.ventas === 1 ? 'venta' : 'ventas'], [r.compras, r.compras === 1 ? 'compra' : 'compras']]) {
      const s = el('div', 'mk-stat'); s.append(el('div', 'mk-stat-n', String(n)), el('div', 'mk-stat-l', l)); stats.appendChild(s);
    }
    b.appendChild(stats);
    b.appendChild(el('div', 'mk-sub', 'Opiniones'));
    if (!d.opiniones.length) b.appendChild(el('div', 'mk-estado', 'Todavía no tiene opiniones.'));
    const ops = el('div', 'mk-lista');
    for (const o of d.opiniones) {
      const row = el('div', 'mk-opinion' + (o.positiva ? '' : ' mala'));
      const h = el('div', 'mk-ophead');
      h.append(el('span', 'mk-opicon', o.positiva ? '👍' : '👎'), el('span', 'mk-vnombre', o.de ? o.de.nombre : 'Alguien'),
        el('span', 'mk-vrep', ` · como ${o.rol === 'vendedor' ? 'vendedor' : 'comprador'} · ${ago(o.creado)}`));
      row.appendChild(h);
      if (o.comentario) row.appendChild(el('div', 'mk-optexto', o.comentario));
      row.appendChild(el('div', 'mk-vrep', o.titulo));
      ops.appendChild(row);
    }
    b.appendChild(ops);
    // Sus publicaciones
    const l = await api('lista?u=' + encodeURIComponent(uid));
    if (!page || !b.isConnected || l.error || !l.items.length) return;
    b.appendChild(el('div', 'mk-sub', 'Publicaciones'));
    const grid = el('div', 'mk-grilla'); for (const it of l.items) grid.appendChild(tile(it)); b.appendChild(grid);
  }

  // ── Pendientes: confirmar compras y opinar ──
  async function pendientes() {
    page.appendChild(head('Pendientes'));
    const b = body(); page.appendChild(b);
    const d = await api('pendientes');
    if (!page || !b.isConnected) return;
    if (d.error) { b.appendChild(el('div', 'mk-estado', d.error)); return; }
    setBadge(d.total);
    if (!d.total) { b.appendChild(el('div', 'mk-estado', 'No tenés nada pendiente.')); return; }
    for (const c of d.confirmar) {
      const box = el('div', 'mk-caja');
      box.appendChild(el('div', 'mk-texto', `${c.otro ? c.otro.nombre : 'Alguien'} dice que te vendió "${c.titulo}". ¿Se lo compraste?`));
      const row = el('div', 'mk-acciones');
      for (const [si, label, cls] of [[true, 'Sí, se lo compré', 'mk-primario'], [false, 'No', '']]) {
        const x = el('button', 'mk-btn ' + cls, label); x.type = 'button';
        x.addEventListener('click', async () => { const r = await api('confirmar', { venta: c.venta, si }); if (r.error) return toast(r.error, 'error'); show('pendientes'); });
        row.appendChild(x);
      }
      box.appendChild(row); b.appendChild(box);
    }
    for (const o of d.opinar) {
      const box = el('div', 'mk-caja');
      box.appendChild(el('div', 'mk-texto', `¿Cómo te fue con ${o.otro ? o.otro.nombre : 'esa persona'} ${o.rol === 'vendedor' ? 'como comprador' : 'como vendedor'}? ("${o.titulo}")`));
      let pos = null;
      const row = el('div', 'mk-seg');
      for (const [v, l] of [[true, '👍 Bien'], [false, '👎 Mal']]) {
        const x = el('button', 'mk-seg-op', l); x.type = 'button';
        x.addEventListener('click', () => { pos = v; row.querySelectorAll('.mk-seg-op').forEach(y => y.classList.toggle('on', y === x)); err.textContent = ''; });
        row.appendChild(x);
      }
      const com = el('textarea'); com.rows = 2; com.maxLength = 300; com.placeholder = 'Comentario (opcional, lo ve todo el mundo)';
      const err = el('div', 'mk-error');
      const send = el('button', 'mk-btn mk-primario', 'Enviar opinión'); send.type = 'button';
      send.addEventListener('click', async () => {
        if (pos === null) { err.textContent = 'Elegí 👍 o 👎.'; return; }
        const r = await api('opinar', { venta: o.venta, positiva: pos, comentario: com.value });
        if (r.error) { err.textContent = r.error; return; }
        toast('¡Gracias por tu opinión!', 'success'); show('pendientes');
      });
      box.append(row, com, err, send); b.appendChild(box);
    }
  }

  // ── El icono en la columna de la izquierda y el numerito de pendientes ──
  const NEW_KEY = 'puente_mercado_visto', NEW_UNTIL = Date.UTC(2026, 10, 22); // hasta el 21 de noviembre
  const isNew = () => { if (Date.now() > NEW_UNTIL) return false; try { return !localStorage.getItem(NEW_KEY); } catch { return true; } };
  function setBadge(n) {
    for (const b of document.querySelectorAll('.puente-mk-btn .puente-rail-badge')) { b.textContent = n ? String(n) : ''; b.style.display = n ? '' : 'none'; }
  }
  function addButtons() {
    const mk = (cls) => {
      const b = el('button', cls + ' puente-mk-btn'); b.type = 'button'; b.title = 'Marketplace'; b.setAttribute('aria-label', 'Marketplace');
      // el icono propio del servidor (/puente/icono-mercado.webp, no va al repositorio); si no esta, el dibujo
      b.innerHTML = svg(I.tienda, 24);
      { const im = el('img', 'puente-ico-img'); im.alt = ''; im.draggable = false; im.addEventListener('load', () => { b.querySelector('svg')?.remove(); b.classList.add('con-icono'); b.prepend(im); }); im.src = '/puente/icono-mercado.webp?v=2'; }
      const badge = el('span', 'puente-rail-badge'); badge.style.display = 'none'; b.appendChild(badge);
      // "NUEVO!" para que se vea, hasta que la persona entra por primera vez (o pasa un mes)
      if (isNew()) b.appendChild(el('span', 'puente-mk-nuevo', 'NUEVO!'));
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        try { localStorage.setItem(NEW_KEY, '1'); } catch { /* sin almacenamiento */ }
        document.querySelectorAll('.puente-mk-nuevo').forEach(x => x.remove());
        if (page) close(); else { stack = []; go('lista'); }
      });
      return b;
    };
    const srv = document.querySelector('#puente-rail .puente-rail-server');
    if (srv && !document.querySelector('#puente-rail .puente-mk-btn')) srv.after(mk('puente-rail-btn'));
    // (Si Haven puso el logo del servidor en otro lado, con la columna de arriba, alcanza con ese)
    const home = byId('home-server');
    if (home && home.closest('#server-bar') && !document.querySelector('#server-bar .puente-mk-btn')) {
      const b = mk('server-icon');
      home.after(b);
    }
    // Por si quedo uno de mas
    for (const sel of ['.puente-mk-btn.puente-rail-btn', '.puente-mk-btn.server-icon']) [...document.querySelectorAll(sel)].slice(1).forEach(x => x.remove());
    return !!(srv || home);
  }
  async function refreshBadge() { const d = await api('pendientes'); if (!d.error) setBadge(d.total); }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || !app.socket || !token() || !addButtons()) { setTimeout(wait, ++tries < 120 ? 500 : 3000); return; }
    // Por si la columna se arma despues o Haven la vuelve a armar
    setInterval(addButtons, 2000);
    refreshBadge();
    setInterval(refreshBadge, 5 * 60 * 1000);
    app.socket.on('puente-mercado', (d) => setBadge(d && d.pendientes));
    // Ir a un canal o a los mensajes directos cierra el Marketplace (en la PC)
    if (typeof app.switchChannel === 'function') {
      const sw = app.switchChannel;
      app.switchChannel = function (...a) { close(); return sw.apply(this, a); };
    }
    for (const id of ['home-server']) byId(id) && byId(id).addEventListener('click', close);
    document.addEventListener('click', (e) => {
      if (page && e.target instanceof Element && e.target.closest('.puente-pc-dm, #puente-rail .puente-rail-dm, #puente-rail .puente-rail-server')) close();
    }, true);
    // Enlaces a una publicacion (/app?mercado=<id>) o a la vidriera (/app?mercado): se abren aca mismo.
    // Tambien los de la pagina de la web (marketplace.circulovicioso.club/?id=<id>, como los avisos de #que-paso,
    // y los de antes, circulovicioso.club/marketplace?id=<id>)
    document.addEventListener('click', (e) => {
      const a = e.target instanceof Element && e.target.closest('a[href]');
      if (!a || e.ctrlKey || e.metaKey) return;
      let u; try { u = new URL(a.href, location.href); } catch { return; }
      const web = ((/^(?:www\.)?circulovicioso\.club$/.test(u.hostname) && /^\/marketplace\/?$/.test(u.pathname))
        || (u.hostname === 'marketplace.circulovicioso.club' && /^\/?$/.test(u.pathname))) && !u.searchParams.has('ver');
      if (!web && (u.origin !== location.origin || !/^\/app/.test(u.pathname) || !u.searchParams.has('mercado'))) return;
      const id = web ? u.searchParams.get('id') : u.searchParams.get('mercado');
      if (id && !/^\d+$/.test(id)) return;
      e.preventDefault(); e.stopPropagation();
      stack = []; if (id) go('item', id); else go('lista');
    }, true);
    const mq = new URLSearchParams(location.search), sp = mq.get('mercado');
    if (mq.has('mercado') && (!sp || /^\d+$/.test(sp))) setTimeout(() => { stack = []; if (sp) go('item', sp); else go('lista'); }, 1500);
    addEventListener('resize', () => { if (page && !mobile()) { const bar = byId('server-bar'); page.style.left = bar ? Math.round(bar.getBoundingClientRect().right) + 'px' : '0'; } else if (page) page.style.left = ''; });
  })();
})();

// Juegos (truco.js, funball.js y ajedrez.js): el Truco argentino, el Funball (el de DOS de 1995)
// y el Ajedrez, 1 contra 1, contra otra persona o contra la compu. Se entra con el icono de las cartas, debajo del
// Marketplace en la columna de la izquierda. La sala: crear partida (a 15 o 30,
// con o sin flor; mesa abierta, desafiar a alguien o la compu), las que te
// desafiaron, tus partidas, las mesas que esperan rival, tu récord y el ranking
// del mes. La mesa: las cartas del rival boca abajo, las tres bazas en el paño,
// tus cartas abajo (se tocan para jugar) y los cantos que se pueden hacer en
// ese momento (los decide el servidor). Un enlace /app?truco=<id> abre la mesa, /app?juegos la
// biblioteca y /app?juegos=truco la sala de ese juego (el boton del enlace, arriba a la derecha).
// /app?ajedrez=<id> abre una mesa de ajedrez y /app?globalsiege=<id> una de GlobalSiege (su pantalla
// esta en web/misionrisk/juego.js y se carga aparte, la primera vez que se abre).
(function () {
  'use strict';
  const mobile = () => matchMedia('(max-width: 768px)').matches;
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; return n; };
  const toast = (t, k) => { try { window.app && window.app._showToast && window.app._showToast(t, k || 'info'); } catch { /* sin aviso */ } };
  const svg = (d, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  const I = {
    cartas: 'M7.5 3.6 15 2.1a2 2 0 0 1 2.35 1.57l2.9 14.6a2 2 0 0 1-1.57 2.35l-7.5 1.5a2 2 0 0 1-2.35-1.57L5.93 5.95A2 2 0 0 1 7.5 3.6Zm4.1 5.2-1.6 2.6 2.6 1.6 1.6-2.6-2.6-1.6ZM4.2 6.6l1.4 7.1-1.8-8.3c.1.4.2.8.4 1.2Z',
    atras: 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12l4.6-4.6Z',
    cerrar: 'M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z',
    buscar: 'M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5Zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9Z',
    msj: 'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2Z',
    puntos: 'M12 8a2 2 0 1 1 0-4 2 2 0 0 1 0 4Zm0 6a2 2 0 1 1 0-4 2 2 0 0 1 0 4Zm0 6a2 2 0 1 1 0-4 2 2 0 0 1 0 4Z',
    enlace: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7a5 5 0 0 0 0 10h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1ZM8 13h8v-2H8v2Zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4a5 5 0 0 0 0-10Z',
    abrir: 'M14 3h7v7h-2V6.4l-8.3 8.3-1.4-1.4L17.6 5H14V3ZM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
    biblio: 'M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z',
    campana: 'M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z',
  };
  const app = () => window.app;
  const emit = (ev, data) => new Promise((resolve) => {
    const a = app();
    if (!a || !a.socket) return resolve({ error: 'Sin conexión.' });
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; resolve({ error: 'El servidor no contestó. Probá de nuevo.' }); } }, 10000);
    a.socket.emit(ev, data || {}, (r) => { if (done) return; done = true; clearTimeout(t); resolve(r || {}); });
  });
  const avatar = (p, cls = 'jg-av') => {
    const a = el('div', cls);
    if (p && p.compu) { a.textContent = '🤖'; return a; }
    if (p && p.avatar) { const i = el('img'); i.src = p.avatar; i.alt = ''; i.onerror = () => { i.remove(); a.textContent = (p.nombre || '?').charAt(0).toUpperCase(); }; a.appendChild(i); }
    else a.textContent = ((p && p.nombre) || '?').charAt(0).toUpperCase();
    return a;
  };
  // Un sonidito (sin archivos): al jugar una carta o cuando te cantan
  let actx = null;
  function beep(freq = 520, ms = 90) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = freq; o.type = 'triangle'; g.gain.value = 0.06;
      o.connect(g); g.connect(actx.destination); o.start();
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + ms / 1000); o.stop(actx.currentTime + ms / 1000 + 0.02);
    } catch { /* sin sonido */ }
  }
  // El aviso de la sala de espera (se sumo alguien a tu mesa, alguien marco que esta listo): dos notas que suben,
  // mas notorias que beep. Como mucho una vez cada 700 ms, por si llegan varios cambios juntos
  let campanitaT = 0;
  function campanita() {
    const t = Date.now(); if (t - campanitaT < 700) return; campanitaT = t;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume().catch(() => {});
      const nota = (freq, desde, dura) => {
        const o = actx.createOscillator(), g = actx.createGain(), t0 = actx.currentTime + desde;
        o.type = 'sine'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.13, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dura);
        o.connect(g); g.connect(actx.destination); o.start(t0); o.stop(t0 + dura + 0.02);
      };
      nota(880, 0, 0.22); nota(1318.5, 0.12, 0.32);
    } catch { /* sin sonido */ }
  }

  // ── La pantalla ──
  let page = null, stack = [], tickT = null, oculto = false;
  function close() {
    if (!page) return;
    soltarVentana();
    page.remove(); page = null; stack = []; clearInterval(tickT); oculto = false;
    salirJuegos();
    document.querySelectorAll('.puente-jg-btn').forEach(b => b.classList.remove('active', 'jg-corriendo'));
    document.querySelector('.jg-menu-rapido')?.remove();
    tituloBoton();
    refreshBadge();
  }
  // En segundo plano, como otro programa abierto: ir al chat (un canal, los mensajes directos, el inicio, el
  // Marketplace, el foro o tocar de nuevo Juegos) esconde la pantalla de Juegos en vez de cerrarla. El juego sigue
  // funcionando (la sala de CV Hotel, la mesa, la partida) y al volver esta donde se dejo. Los juegos en ventana
  // reciben { puente: 'segundo-plano', oculto } (por ejemplo, para ponerse inactivos). En la biblioteca, sin un juego
  // abierto, no hay nada que dejar corriendo: se cierra como siempre
  const hayJuego = () => { const t = stack[stack.length - 1]; return !!t && !(t[0] === 'inicio' && !t[1]); };
  function avisarVentanas(o) {
    for (const f of ventanas.values()) { try { if (f.isConnected) f.contentWindow.postMessage({ puente: 'segundo-plano', oculto: o }, location.origin); } catch { /* otro origen */ } }
  }
  function ocultar() {
    if (!page || oculto) return;
    if (!hayJuego()) { close(); return; }
    oculto = true;
    page.classList.add('jg-oculto');
    document.querySelectorAll('.puente-jg-btn').forEach(b => { b.classList.remove('active'); b.classList.add('jg-corriendo'); });
    tituloBoton();
    avisarVentanas(true);
    refreshBadge();
  }
  function mostrar() {
    if (!page || !oculto) return false;
    if (window.puenteMercado && window.puenteMercado.abierto()) { try { while (window.puenteMercado.abierto()) window.puenteMercado.atras(); } catch { /* sigue */ } }
    oculto = false;
    page.classList.remove('jg-oculto');
    const bar = byId('server-bar');
    if (!mobile() && bar) page.style.left = Math.round(bar.getBoundingClientRect().right) + 'px';
    document.querySelectorAll('.puente-jg-btn').forEach(b => { b.classList.add('active'); b.classList.remove('jg-corriendo'); });
    document.querySelector('.jg-menu-rapido')?.remove();
    tituloBoton();
    avisarVentanas(false);
    refreshBadge();
    return true;
  }
  // Atras: adentro de un juego (sus pantallas, como de la mesa a la sala) vuelve como siempre; desde el juego
  // mismo, el chat, con el juego en segundo plano (la lista de juegos tiene su boton arriba, "Todos los juegos")
  function back() {
    const abajo = stack[stack.length - 2];
    if (hayJuego() && (!abajo || (abajo[0] === 'inicio' && !abajo[1]))) { ocultar(); return; }
    if (stack.length > 1) { stack.pop(); const [v, a] = stack[stack.length - 1]; show(v, a); refreshBadge(); }
    else close();
  }
  // "Todos los juegos": a la biblioteca (cierra el juego que estaba abierto)
  function biblio() { stack = [['inicio']]; show('inicio'); refreshBadge(); }
  // (juego: en cual se esta, para el tiempo de uso)
  const juegoActual = () => {
    const v = stack.length ? stack[stack.length - 1][0] : '', j = fichasYa.find((x) => x.vistas && x.vistas[v]);
    return !j ? 'juegos' : j.id === 'shoppa' ? usoWorgs() : j.id;
  };
  // (el juego que esta en la pantalla: su sala, ['inicio', id], o una vista suya, segun su ficha)
  const idActual = () => { const t = stack[stack.length - 1]; if (!t) return null; if (t[0] === 'inicio') return t[1] || null; const j = fichasYa.find((x) => x.vistas && x.vistas[t[0]]); return j ? j.id : null; };
  // Salir del juego abierto (en la pantalla o en segundo plano) sin tener que entrar: lo mismo que cerrar Juegos. Los
  // juegos en ventana se sueltan (CV Hotel deja la sala, Capa 2 la ciudad); en los de mesa (Truco, Pool...) se deja
  // de mirar la mesa, sin levantarse de una partida (para abandonarla esta el boton de adentro). Hay uno solo abierto
  // a la vez (abrir otro cierra el anterior), asi que es salir de todos
  function salirDelJuego() {
    if (!page) return false;
    const id = hayJuego() ? idActual() : null;
    close();
    toast(id ? 'Saliste de ' + nombreDe(id) + '.' : 'Cerraste Juegos.', 'info');
    return true;
  }
  // El menu rapido del boton de Juegos, con un juego abierto (mantener apretado o clic derecho): volver o salir.
  // Se ve como el de los atajos de la columna (su estilo, .puente-at-menu, lo pone ese bloque) y sale al costado del
  // boton, no debajo del dedo
  function menuJuego(boton) {
    if (!page || !hayJuego()) return false;
    document.querySelector('.puente-at-menu')?.remove();
    const id = idActual(), nombre = id ? nombreDe(id) : 'el juego';
    const m = el('div', 'puente-at-menu jg-menu-rapido'); m.setAttribute('role', 'menu');
    const fuera = (e) => { if (!m.contains(e.target)) cerrarMenu(); };
    const tecla = (e) => { if (e.key === 'Escape') cerrarMenu(); };
    function cerrarMenu() { m.remove(); document.removeEventListener('pointerdown', fuera, true); document.removeEventListener('keydown', tecla, true); }
    const op = (t, fn, rojo) => {
      const b = el('button', rojo ? 'rojo' : '', t); b.type = 'button'; b.setAttribute('role', 'menuitem');
      b.addEventListener('click', (e) => { e.stopPropagation(); cerrarMenu(); fn(); });
      m.append(b);
    };
    if (oculto) op('Volver a ' + nombre, () => mostrar());
    op('Salir de ' + nombre, () => salirDelJuego(), true);
    document.body.append(m);
    const r = boton.getBoundingClientRect(), mr = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(r.right + 8, innerWidth - mr.width - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(r.top, innerHeight - mr.height - 8)) + 'px';
    setTimeout(() => { document.addEventListener('pointerdown', fuera, true); document.addEventListener('keydown', tecla, true); }, 0);
    return true;
  }
  // (el titulo del boton de Juegos: con un juego en segundo plano, cual es y como salir)
  function tituloBoton() {
    const id = page && oculto && hayJuego() ? idActual() : null;
    const t = id ? 'Juegos · ' + nombreDe(id) + ' sigue abierto (clic derecho para salir)' : 'Juegos';
    document.querySelectorAll('.puente-jg-btn').forEach(b => { b.title = t; });
  }
  window.puenteJuegos = { abierto: () => !!page && !oculto, enSegundoPlano: () => !!page && oculto, ocultar, mostrar, juego: juegoActual, atras: back,
    salir: salirDelJuego, actual: () => (page && hayJuego() ? idActual() : null), abrir: (id) => { if (!id && mostrar()) return; stack = []; id ? go('mesa', id) : go('inicio'); }, abrirFunball: (id) => { stack = [['inicio']]; id ? go('fbMesa', id) : go('inicio', 'funball'); }, abrirJuego: (id) => { if (!/^[a-z0-9-]{2,24}$/.test(String(id || ''))) return; if (oculto && idActual() === id && mostrar()) return; if (hayJuego()) stack = []; go('inicio', id); }, /* (las mesas de juego de CV Hotel: Atrás vuelve al hotel) */ desafiar: (p, texto) => desafioDM(p, texto) };
  function frame() {
    if (page) { mostrar(); return page; }
    if (window.puenteMercado && window.puenteMercado.abierto()) { try { while (window.puenteMercado.abierto()) window.puenteMercado.atras(); } catch { /* sigue */ } }
    page = el('div', 'puente-jg');
    page.id = 'puente-juegos';
    const bar = byId('server-bar');
    if (!mobile() && bar) page.style.left = Math.round(bar.getBoundingClientRect().right) + 'px';
    document.body.appendChild(page);
    document.querySelectorAll('.puente-jg-btn').forEach(b => b.classList.add('active'));
    return page;
  }
  function go(view, arg) { frame(); stack.push([view, arg]); show(view, arg); refreshBadge(); }
  // Boton para pasar el enlace de la biblioteca (/app?juegos) o de un juego (/app?juegos=truco)
  function botonEnlace(ruta, titulo) {
    const b = el('button', 'jg-icono'); b.type = 'button';
    b.title = mobile() ? 'Compartir' : 'Copiar enlace'; b.setAttribute('aria-label', b.title);
    b.innerHTML = svg(I.enlace, 22);
    b.addEventListener('click', () => {
      const url = /^https?:\/\//.test(ruta) ? ruta : location.origin + ruta;
      if (navigator.share && mobile()) { navigator.share({ title: titulo, url }).catch(() => {}); return; }
      copiarEnlace(url);
    });
    return b;
  }
  // Los juegos con dominio propio (hotel., capa2., cs., hanzi.): al lado de Copiar enlace, abrirlo en el navegador
  // predeterminado con su direccion. La ficha puede decirlo con "dominio" (el subdominio); si no, esta lista
  const DOMINIOS = { hotel: 'hotel', bacity: 'capa2', cs16: 'cs', hanzi: 'hanzi' };
  const subDominio = (j) => (/^[a-z0-9-]{1,30}$/.test(String(j.dominio || '')) ? j.dominio : DOMINIOS[j.id]) || null;
  // (la direccion propia del juego, o null; tambien la copia el menu de la tapa)
  const urlDominio = (j) => { const sub = subDominio(j); return sub ? 'https://' + sub + '.' + location.hostname.replace(/^chat./, '') + '/' : null; };
  function botonDominio(j) {
    const sub = subDominio(j);
    if (!sub) return null;
    const url = urlDominio(j);
    const b = el('button', 'jg-icono'); b.type = 'button';
    b.title = 'Abrir ' + j.nombre + ' en el navegador (' + sub + '.' + location.hostname.replace(/^chat./, '') + ')'; b.setAttribute('aria-label', b.title);
    b.innerHTML = svg(I.abrir, 22);
    b.addEventListener('click', () => {
      // (en la app de Android, el intent lo abre en Chrome y no adentro de la app)
      const enAndroid = /Android/i.test(navigator.userAgent) && (matchMedia('(display-mode: standalone)').matches || document.referrer.startsWith('android-app://'));
      if (enAndroid) { const u = new URL(url); location.href = `intent://${u.host}${u.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.href)};end`; return; }
      window.open(url, '_blank', 'noopener');
    });
    return b;
  }
  // La campanita de la biblioteca: "Avisame cuando alguien busque partida" de cada juego (busco-partida.js). Al
  // armar alguien una mesa abierta, llega el aviso (en la app o en el celular), como mucho unos pocos por dia
  function botonBusco() {
    const b = el('button', 'jg-icono'); b.type = 'button';
    b.title = 'Avisame cuando alguien busque partida'; b.setAttribute('aria-label', b.title);
    b.innerHTML = svg(I.campana, 22);
    const marcar = (n) => b.classList.toggle('jg-busco-on', n > 0);
    emit('busco:leer').then((d) => { if (d && d.mios) marcar(d.mios.length); });
    b.addEventListener('click', async () => {
      const d = await emit('busco:leer');
      if (!d || d.error || !d.juegos) return toast((d && d.error) || 'No se pudo cargar.', 'error');
      let mios = new Set(d.mios || []);
      const fondo = el('div', 'jg-aviso-fondo');
      const box = el('div', 'jg-aviso jg-busco'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
      box.append(el('div', 'jg-aviso-t', 'Avisame cuando alguien busque partida'),
        el('div', 'jg-aviso-s', 'Cuando alguien del club arme una mesa abierta de estos juegos, te llega un aviso para entrar (como mucho 4 por día).'));
      const lista = el('div', 'jg-busco-lista');
      for (const j of d.juegos) {
        const fila = el('label', 'jg-busco-fila');
        const c = el('input'); c.type = 'checkbox'; c.checked = mios.has(j.id);
        c.addEventListener('change', async () => {
          c.disabled = true;
          const r = await emit('busco:poner', { juego: j.id, si: c.checked });
          c.disabled = false;
          if (!r || r.error) { c.checked = !c.checked; return toast((r && r.error) || 'No se pudo guardar.', 'error'); }
          mios = new Set(r.mios || []); marcar(mios.size);
        });
        fila.append(c, el('span', '', j.nombre));
        lista.appendChild(fila);
      }
      const acc = el('div', 'jg-aviso-acc');
      const listo = el('button', 'jg-btn', 'Listo'); listo.type = 'button';
      acc.appendChild(listo);
      const nota = 'Notification' in window && Notification.permission !== 'granted' ? el('div', 'jg-busco-nota', 'Para que te lleguen con la app cerrada, activá las notificaciones de CV Chat.') : null;
      box.append(lista);
      if (nota) box.appendChild(nota);
      box.appendChild(acc);
      fondo.appendChild(box);
      const fin = () => { document.removeEventListener('keydown', kd, true); fondo.remove(); };
      const kd = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(); } };
      document.addEventListener('keydown', kd, true);
      listo.addEventListener('click', fin);
      fondo.addEventListener('click', (e) => { if (e.target === fondo) fin(); });
      (page || document.body).appendChild(fondo);
      listo.focus();
    });
    return b;
  }
  function copiarEnlace(url) {
    const done = () => toast('Enlace copiado: pegalo en un canal o en un mensaje', 'success');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => prompt('Copiá el enlace:', url));
    else prompt('Copiá el enlace:', url);
  }
  // Clic derecho en la tapa de un juego (o mantenerla apretada con el dedo): su menu, para copiar el enlace sin abrirlo
  let tapaSinClic = 0, menuTapa = null;
  function cerrarMenuTapa() {
    if (!menuTapa) return;
    menuTapa.remove(); menuTapa = null;
    document.removeEventListener('pointerdown', fueraDelMenu, true);
    document.removeEventListener('keydown', escMenu, true);
    document.removeEventListener('scroll', cerrarMenuTapa, true);
    removeEventListener('resize', cerrarMenuTapa);
    removeEventListener('blur', cerrarMenuTapa);
  }
  function fueraDelMenu(e) {
    if (!menuTapa || menuTapa.contains(e.target)) return;
    cerrarMenuTapa();
    tapaSinClic = Date.now() + 400; // (el toque que cierra el menu no abre el juego que habia debajo)
  }
  function escMenu(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarMenuTapa(); } }
  function menuDeJuego(j, x, y, dedo) {
    cerrarMenuTapa();
    // (los que tienen dominio propio pasan esa direccion: hotel., capa2., cs., hanzi.)
    const url = urlDominio(j) || location.origin + '/app?juegos=' + ((j.enlace && j.enlace.param) || j.id);
    const m = el('div', 'jg-menu'); m.setAttribute('role', 'menu');
    const op = (txt, fn) => {
      const b = el('button', 'jg-menu-op', txt); b.type = 'button'; b.setAttribute('role', 'menuitem');
      b.addEventListener('click', (e) => { e.stopPropagation(); cerrarMenuTapa(); fn(); });
      m.appendChild(b);
    };
    op('Copiar enlace', () => copiarEnlace(url));
    if (navigator.share && mobile()) op('Compartir…', () => navigator.share({ title: j.nombre + ' · __PUENTE_APP__', url }).catch(() => {}));
    op('Abrir ' + j.nombre, () => go('inicio', j.id));
    m.style.visibility = 'hidden';
    document.body.appendChild(m);
    menuTapa = m;
    // donde se ve: junto al puntero; con el dedo, arriba de donde toco (si no entra, abajo)
    const r = m.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    let left = dedo ? x - r.width / 2 : x, top = dedo ? y - r.height - 16 : y;
    if (dedo && top < 8) top = y + 24;
    m.style.left = Math.round(Math.max(8, Math.min(left, W - r.width - 8))) + 'px';
    m.style.top = Math.round(Math.max(8, Math.min(top, H - r.height - 8))) + 'px';
    m.style.visibility = '';
    setTimeout(() => {
      if (menuTapa !== m) return;
      document.addEventListener('pointerdown', fueraDelMenu, true);
      document.addEventListener('keydown', escMenu, true);
      document.addEventListener('scroll', cerrarMenuTapa, true);
      addEventListener('resize', cerrarMenuTapa);
      addEventListener('blur', cerrarMenuTapa);
    }, 0);
  }
  function menuDeTapa(t, j) {
    let timer = null, x0 = 0, y0 = 0, abierto = 0;
    const abrir = (x, y, dedo) => {
      clearTimeout(timer); timer = null;
      tapaSinClic = Date.now() + 700;
      if (menuTapa && Date.now() - abierto < 800) return; // (el dedo: el del navegador llega despues que el propio)
      abierto = Date.now();
      menuDeJuego(j, x, y, dedo);
    };
    t.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); abrir(e.clientX, e.clientY, !!(timer || Date.now() - abierto < 800)); });
    t.addEventListener('touchstart', (e) => {
      clearTimeout(timer); timer = null;
      if (e.touches.length !== 1) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
      timer = setTimeout(() => { timer = null; if (!t.isConnected) return; if (navigator.vibrate) navigator.vibrate(15); abrir(x0, y0, true); }, 500);
    }, { passive: true });
    t.addEventListener('touchmove', (e) => {
      const p = e.touches[0];
      if (timer && p && (Math.abs(p.clientX - x0) > 10 || Math.abs(p.clientY - y0) > 10)) { clearTimeout(timer); timer = null; }
    }, { passive: true });
    const soltar = (e) => { clearTimeout(timer); timer = null; if (Date.now() < tapaSinClic && e.cancelable) e.preventDefault(); };
    t.addEventListener('touchend', soltar);
    t.addEventListener('touchcancel', soltar);
  }
  function head(title, right) {
    const h = el('div', 'jg-head');
    const b = el('button', 'jg-icono'); b.type = 'button';
    const root = stack.length <= 1;
    // (desde un juego, la flecha lleva al chat y el juego sigue en segundo plano)
    const abajo = stack[stack.length - 2], alChat = hayJuego() && (!abajo || (abajo[0] === 'inicio' && !abajo[1]));
    b.innerHTML = svg(root && !mobile() ? I.cerrar : I.atras, 24);
    b.setAttribute('aria-label', alChat ? 'Volver al chat (el juego sigue abierto)' : root ? 'Cerrar' : 'Volver');
    if (alChat) b.title = 'Volver al chat: el juego sigue abierto';
    b.addEventListener('click', back);
    h.append(b, el('div', 'jg-titulo', title));
    if (hayJuego()) {
      const t = el('button', 'jg-icono'); t.type = 'button';
      t.title = 'Todos los juegos'; t.setAttribute('aria-label', t.title);
      t.innerHTML = svg(I.biblio, 22);
      t.addEventListener('click', biblio);
      h.appendChild(t);
    }
    if (right) h.appendChild(right);
    return h;
  }
  function show(view, arg) {
    clearInterval(tickT);
    soltarVentana();
    page.textContent = '';
    salirJuegos(view);
    const propias = { inicio };
    if (!propias[view]) { abrirJuego(null, view, arg); return; } // (una vista de un juego: la dice su ficha)
    try { propias[view](arg); } catch (err) { console.warn('[puente] juegos:', err); }
  }

  // ── El chat de la partida (chat-partida.js): Funball, Ajedrez y GlobalSiege ──
  // Para hablar con los rivales mientras se juega (el Truco tiene el suyo, al costado). La caja queda
  // fija debajo de la mesa, fuera de lo que se vuelve a dibujar en cada jugada (asi no se pierde lo
  // que se esta escribiendo), y solo cambia la lista. Es temporal: se borra cuando se cierra la mesa
  // El que mira una partida (no juega): un cartel arriba, para que se entienda por que no puede jugar
  function cartelMirando(b, s) {
    if (!s || s.soyJugador !== false || s.estado === 'esperando') return;
    const n = [s.yo, s.rival].filter(Boolean).map(p => p.nombre).join(' y ');
    b.appendChild(el('div', 'jg-mirando', s.estado === 'terminada' ? `👀 Mirabas la partida de ${n}` : `👀 Estás mirando la partida de ${n}`));
  }
  window.puenteMirando = cartelMirando;
  // ── El zumbido (chat-partida.js): el boton 📳 al lado de Enviar, cuando le toca a otro ──
  const puedeZumbar = (s) => !!s && s.estado === 'jugando' && s.teToca === false && !s.compu && s.soyJugador !== false;
  function botonZumbido(juego, id) {
    const b = el('button', 'jg-btn jg-zumbido', '📳'); b.type = 'button';
    b.title = 'Zumbido: avisale que le toca jugar'; b.setAttribute('aria-label', 'Mandar un zumbido');
    b.addEventListener('click', async () => {
      if (b.dataset.yendo) return;
      b.dataset.yendo = '1';
      const r = await emit(juego + ':accion', { id, tipo: 'zumbido' });
      delete b.dataset.yendo;
      if (r && r.error) toast(r.error, 'error');
      else if (r && r.ok) { toast(r.quedan > 0 ? 'Zumbido enviado' : 'Zumbido enviado (es el último de este turno)', 'success'); sacudir(page); }
    });
    return b;
  }
  function sacudir(x) {
    if (!x) return;
    try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch { /* como siempre */ }
    x.classList.remove('puente-zumbido'); void x.offsetWidth; x.classList.add('puente-zumbido');
    setTimeout(() => x.classList.remove('puente-zumbido'), 700);
  }
  // el sonido: un bzz grave que tiembla (sintetizado)
  let zCtx = null;
  function sonarZumbido() {
    try {
      zCtx = zCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (zCtx.state === 'suspended') zCtx.resume();
      const t = zCtx.currentTime, o = zCtx.createOscillator(), lfo = zCtx.createOscillator(), lg = zCtx.createGain(), g = zCtx.createGain();
      o.type = 'sawtooth'; o.frequency.value = 95; lfo.frequency.value = 28; lg.gain.value = 18;
      lfo.connect(lg).connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.03); g.gain.setValueAtTime(0.2, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      o.connect(g).connect(zCtx.destination); o.start(t); lfo.start(t); o.stop(t + 0.7); lfo.stop(t + 0.7);
    } catch { /* sin sonido */ }
  }
  // Me llego un zumbido: si estoy en esa mesa, tiembla la mesa; si no, tiembla la pantalla. Siempre el aviso
  function zumbidoRecibido(z) {
    if (!z) return;
    const abierta = page && stack.length ? String(stack[stack.length - 1][1] || '') : '';
    const aca = !!page && abierta === String(z.id);
    sonarZumbido();
    try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch { /* sin vibrar */ }
    sacudir(aca ? page : document.body);
    toast(aca ? `${z.de} te mandó un zumbido` : `${z.de} te mandó un zumbido: te toca en el ${z.titulo}`, 'info');
  }
  window.puenteZumbido = { recibido: zumbidoRecibido };
  // ── Los espectadores en el chat (chat-partida.js) ──
  // Al que juega: los pedidos ("X quiere participar en el chat", Aceptar / No). Al que mira y todavia no lo
  // aceptaron: el boton para pedirlo (o que ya lo pidio), en lugar de los mensajes y lo de escribir
  function espChat(c, s, juego) {
    const t = c.querySelector('.jg-chat-t');
    let pb = c.querySelector('.jg-chat-pedidos');
    if (!pb) { pb = el('div', 'jg-chat-pedidos'); if (t) t.after(pb); else c.prepend(pb); }
    const ped = s.pedidosChat || [];
    const kp = ped.map(p => p.uid).join(',');
    if (pb.dataset.k !== kp) {
      const habia = pb.dataset.k ? pb.dataset.k.split(',').length : 0;
      if (pb.dataset.k !== undefined && ped.length > habia) beep(660, 80);
      pb.dataset.k = kp; pb.textContent = '';
      for (const p of ped) {
        const r = el('div', 'jg-chat-pedido');
        r.appendChild(el('span', 'jg-chat-pedido-t', `👀 ${p.nombre} quiere participar en el chat`));
        const responder = (tipo) => emit(juego + ':accion', { id: s.id, tipo, uid: p.uid }).then(x => { if (x && x.error) toast(x.error, 'error'); });
        const si = el('button', 'jg-btn jg-primario', 'Aceptar'); si.type = 'button'; si.addEventListener('click', () => responder('aceptarChat'));
        const no = el('button', 'jg-btn', 'No'); no.type = 'button'; no.addEventListener('click', () => responder('rechazarChat'));
        r.append(si, no); pb.appendChild(r);
      }
    }
    const mira = s.soyJugador === false && !!s.chatEsp;
    const ver = !mira || s.chatEsp === 'ok';
    for (const x of c.querySelectorAll('.jg-chat-lista, .jg-chat-form, .jg-chat-rapidos')) x.style.display = ver ? '' : 'none';
    let pe = c.querySelector('.jg-chat-pedir');
    if (ver) { if (pe) pe.remove(); return; }
    if (!pe) { pe = el('div', 'jg-chat-pedir'); pb.after(pe); }
    if (pe.dataset.k === s.chatEsp) return;
    pe.dataset.k = s.chatEsp; pe.textContent = '';
    if (s.chatEsp === 'pedido') { pe.appendChild(el('div', 'jg-chat-pedir-t', 'Pediste participar en el chat. Cuando alguien de la partida te acepte, vas a poder escribir.')); return; }
    pe.appendChild(el('div', 'jg-chat-pedir-t', 'El chat es de los que juegan. Si querés, pedí participar: con que uno te acepte, podés escribir como espectador.'));
    const b = el('button', 'jg-btn jg-primario', 'Pedir participar en el chat'); b.type = 'button';
    b.addEventListener('click', () => emit(juego + ':accion', { id: s.id, tipo: 'pedirChat' }).then(r => { if (r && r.error) toast(r.error, 'error'); else toast('Pedido enviado', 'success'); }));
    pe.appendChild(b);
  }
  // el nombre en el chat: el espectador, "Nombre (espectador)"
  const nombreChat = (m, otro) => (m.esp ? `${m.quien || 'Alguien'} (espectador)` : m.mio ? (m.quien || 'Vos') : (m.quien || otro || '?'));
  function chatPartida(padre, s, enviar, juego) {
    let c = padre.querySelector(':scope > .jg-chat-partida');
    if (!s || (!s.chat && !(s.chatEsp && juego))) { if (c) c.remove(); return; }
    if (!c || c.dataset.id !== String(s.id)) {
      if (c) c.remove();
      c = el('div', 'jg-chat jg-chat-partida'); c.dataset.id = String(s.id);
      const lista = el('div', 'jg-chat-lista');
      const form = el('form', 'jg-chat-form');
      const inp = el('input'); inp.type = 'text'; inp.maxLength = 200; inp.autocomplete = 'off'; inp.enterKeyHint = 'send';
      inp.placeholder = 'Escribí un mensaje';
      const send = el('button', 'jg-btn jg-primario', 'Enviar'); send.type = 'submit';
      form.append(inp);
      // (el zumbido, solo para los que juegan: el espectador no lo ve)
      if (juego && s.soyJugador !== false && !s.chatEsp) form.append(botonZumbido(juego, s.id));
      form.append(send);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const t = inp.value.trim();
        if (!t) return;
        inp.value = '';
        enviar(t).then(r => { if (r && r.error) { toast(r.error, 'error'); if (!inp.value) inp.value = t; } });
      });
      const nota = el('div', 'jg-chat-nota', 'Es solo para esta partida: se borra cuando se cierra la mesa.');
      nota.style.cssText = 'font-size: 0.75rem; color: #949ba4;';
      c.append(el('div', 'jg-chat-t', 'Chat de la partida'), lista, form, nota);
      // debajo de la mesa, del ancho de la columna
      if (padre === page) c.style.cssText = 'box-sizing: border-box; width: calc(100% - 2rem); max-width: 40rem; margin: 0.25rem auto calc(1.5rem + env(safe-area-inset-bottom, 0px));';
      lista.style.height = '10rem';
      padre.appendChild(c);
    }
    const zb = c.querySelector('.jg-zumbido');
    if (zb) zb.style.display = puedeZumbar(s) ? '' : 'none';
    if (juego) espChat(c, s, juego);
    if (!s.chat) return;
    const lista = c.querySelector('.jg-chat-lista');
    const msgs = s.chat;
    // (los colores cuentan: en GlobalSiege llegan cuando empieza la guerra)
    const key = (msgs.length ? msgs.length + ':' + msgs[msgs.length - 1].t : '0') + msgs.map(m => m.color || '').join('');
    if (lista.dataset.key === key) return;
    const abajo = lista.scrollHeight - lista.scrollTop - lista.clientHeight < 40;
    const antes = Number((lista.dataset.key || '0').split(':')[0]);
    lista.textContent = '';
    if (!msgs.length) lista.appendChild(el('div', 'jg-chat-vacio', 'Todavía no hay mensajes. ¡Saludá!'));
    for (const m of msgs) {
      const x = el('div', 'jg-msg' + (m.mio ? ' mio' : '') + (m.esp ? ' esp' : ''));
      const b = el('b', '', nombreChat(m));
      if (m.color && !m.mio && !m.esp) b.style.color = m.color;
      x.append(b, document.createTextNode(': ' + m.text));
      lista.appendChild(x);
    }
    if (lista.dataset.key && msgs.length > antes && !msgs[msgs.length - 1].mio) beep(760, 60);
    if (abajo || !lista.dataset.key || (msgs.length && msgs[msgs.length - 1].mio)) lista.scrollTop = lista.scrollHeight;
    lista.dataset.key = key;
  }

  // ── Los juegos de pantalla (cada uno en su repositorio; sus fichas, juegos-registro.js) ──
  // Su pantalla esta aparte (/puente/<web>/ y lo que diga su ficha) y se baja recien la primera vez que se abre. La
  // ficha dice que vistas de la pila son suyas ('mesa', 'fbMesa', 'mrCrear'...) y que funcion del juego abre cada una,
  // su vista de mesa, lo que hay que bajar antes (el mapa de GlobalSiege) y su hoja de estilo.
  let fichasP = null;
  let fichasYa = []; // (las que ya llegaron: para lo que no puede esperar, como el clic en un enlace)
  const fichas = () => fichasP || (fichasP = registroJuegos()
    .then((js) => js.filter((j) => j.cliente && (j.cliente.tipo === 'ventana' ? j.cliente.url && Object.keys(j.vistas || {}).length : j.web && j.cliente.global && j.cliente.js)))
    .then((js) => { fichasYa = js; return js; })
    .catch((e) => { fichasP = null; throw e; }));
  fichas().catch(() => { /* se vuelve a pedir al abrir un juego */ });
  const cargas = new Map(); // id del juego -> su pantalla lista
  const globales = new Set(); // los juegos ya cargados (para que suelten su mesa al cambiar de pantalla)
  const conScript = (src) => new Promise((ok, mal) => { const x = document.createElement('script'); x.src = src; x.onload = ok; x.onerror = mal; document.head.appendChild(x); });
  // las piezas del marco que se le prestan a cada juego (todas a todos: cada uno usa las suyas)
  function piezas(j) {
    return { el, emit, head, go, back, close, show, toast, avatar, botonEnlace, confirmar, svg, I, beep, campanita, mobile, setBadge, byId, app,
      cartelMirando, botonSalir, botonZumbido, puedeZumbar, espChat, nombreChat, ctaInvitado, chatPartida, chat: chatPartida, desafio: desafioDM, ajPieza,
      invitado: esInvitado, notaInvitado, botonCompartir, crearCuenta: cuentaDeInvitado,
      unirse: (id) => unirseA(j, id), page: () => page, stack: () => stack, nuevaPila: (p) => { stack = p; } };
  }
  function cargarJuego(j) {
    if (!cargas.has(j.id)) {
      const base = '/puente/' + j.web + '/', v = '?v=' + (j.version || 1), c = j.cliente;
      // su CSS (de su repositorio): se espera a que llegue, asi el juego no se ve un instante sin estilo (como mucho 4 s)
      let conCss = Promise.resolve();
      if (c.css && !document.querySelector(`link[data-juego="${j.id}"]`)) {
        const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = base + c.css + v; css.dataset.juego = j.id;
        conCss = new Promise((ok) => { css.onload = ok; css.onerror = ok; setTimeout(ok, 4000); });
        document.head.appendChild(css);
      }
      cargas.set(j.id, Promise.all([conCss, window[c.global] ? Promise.resolve() : (j.antes || []).reduce((p, a) => p.then(() => conScript(base + a + v)), Promise.resolve()).then(() => conScript(base + c.js + v))])
        .then(() => { window[c.global].usar(piezas(j)); globales.add(c.global); })
        .catch((e) => { cargas.delete(j.id); throw e; }));
    }
    return cargas.get(j.id);
  }
  const nombreDe = (id) => (fichasYa.find((x) => x.id === id) || {}).nombre || 'el juego';
  // Abre una vista de un juego: el juego por su id (su sala: 'inicio') o, sin id, el que tenga esa vista en su ficha
  function abrirJuego(id, vista, arg) {
    const top = stack[stack.length - 1];
    if (!page.firstChild) { page.appendChild(head(id ? nombreDe(id) : 'Juegos')); page.appendChild(el('div', 'jg-estado', 'Cargando…')); }
    let j = null;
    fichas().then((js) => {
      j = id ? js.find((x) => x.id === id) : js.find((x) => x.vistas && x.vistas[vista]);
      if (!j) throw new Error('sin ficha para ' + (id || vista));
      return j.cliente.tipo === 'ventana' ? null : cargarJuego(j);
    }).then(() => {
      if (!page || stack[stack.length - 1] !== top) return;
      page.textContent = '';
      if (j.cliente.tipo === 'ventana') return ventana(j, arg);
      window[j.cliente.global][vista === 'inicio' ? 'inicio' : j.vistas[vista]](arg);
    }).catch((err) => { console.warn('[puente] juegos:', err); toast(`No se pudo abrir ${j ? j.nombre : id ? nombreDe(id) : 'el juego'}. Probá de nuevo.`, 'error'); });
  }
  // Entrar a una mesa: el evento "unirse" del juego y su vista de mesa
  async function unirseA(j, id) {
    const r = await emit(j.eventos.unirse, { id });
    if (r.error) return toast(r.error, 'error');
    go(j.mesa, r.id);
  }
  // Al cambiar de pantalla (vista: la nueva) o al cerrar Juegos: cada juego cargado suelta su mesa
  function salirJuegos(vista) { for (const g of globales) { try { if (window[g] && window[g].salir) window[g].salir(vista); } catch (err) { console.warn('[puente] juegos:', err); } } }

  // Mensaje directo al desafiado, con el enlace ya escrito (sin mandar)
  function desafioDM(p, text) {
    const a = app();
    let done = false;
    const fill = () => {
      if (done) return; done = true;
      setTimeout(() => { const box = byId('message-input'); if (!box) return; box.value = text; box.dispatchEvent(new Event('input', { bubbles: true })); box.focus(); }, 900);
    };
    a.socket.once('dm-opened', fill);
    setTimeout(() => { if (!done) a.socket.off('dm-opened', fill); }, 8000);
    toast('Mandale el mensaje para que entre a la mesa', 'success');
    ocultar();
    a.socket.emit('start-dm', { targetUserId: p.id });
  }

  // ── Sala ──
  // La biblioteca, como la de Steam: cada juego es una tarjeta con su tapa, de su ficha (juegos-registro.js). Un juego
  // nuevo trae su ficha en su repositorio y aparece solo.
  // Las tapas dibujadas aca, para los juegos sin imagen (el Ajedrez, con las piezas de ajPieza)
  const DIBUJOS = { ajedrez: () => AJ_TAPA() };
  // el nombre de una mesa segun su modo, si la ficha lo dice ("WORGS: Shoppa" o "WORGS: Normal")
  const nombreMesa = (j, m) => (j.modos && m ? j.modos[m.modo] || j.modos[''] || j.nombre : j.nombre);
  // Los que se juegan contra otra persona: solo a esos se les piden las mesas y las partidas en curso
  const enRed = (js) => js.filter((j) => j.eventos && j.eventos.inicio && !(j.tarjeta && j.tarjeta.aparte));
  // la tapa de un juego en una caja: su imagen, su dibujo o, si no hay ninguno, su nombre
  function ponerTapa(caja, j, sin) {
    const dib = !j.tapa && DIBUJOS[j.id];
    if (dib) { caja.innerHTML = dib(); return; }
    if (!j.tapa) { if (sin) caja.appendChild(el('div', 'jg-tapa-sin', j.nombre)); return; }
    const img = el('img'); img.alt = ''; img.draggable = false; img.src = j.tapa;
    if (j.ajuste) img.style.objectFit = j.ajuste;
    img.addEventListener('error', () => { img.remove(); if (sin) caja.insertBefore(el('div', 'jg-tapa-sin', j.nombre), caja.firstChild); });
    caja.appendChild(img);
  }
  // La tapa chica de un juego (para las filas de partidas y mesas), con la foto de quien (o un numero) encima
  function tapaChica(j, quien) {
    const c = el('div', 'jg-mini'); c.style.background = j.fondo;
    ponerTapa(c, j, false);
    if (quien) { const a = typeof quien === 'string' ? el('span', 'jg-mini-n', quien) : avatar(quien); a.classList.add('jg-mini-av'); c.appendChild(a); }
    return c;
  }
  const haceCuanto = (t) => {
    if (!(t > 0)) return '';
    const m = Math.max(0, Math.round((Date.now() - t) / 60e3));
    return m < 1 ? 'recién' : m < 60 ? `hace ${m} min` : m < 48 * 60 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`;
  };
  let bibVez = 0; // (si se vuelve a armar mientras llegan las fichas, la vieja no se dibuja)
  async function biblioteca() {
    const top = stack[stack.length - 1], vez = ++bibVez;
    let JUEGOS;
    try { JUEGOS = await fichas(); } catch {
      if (page && stack[stack.length - 1] === top && vez === bibVez) { page.appendChild(head('Juegos')); page.appendChild(el('div', 'jg-estado', 'No se pudieron traer los juegos. Probá de nuevo.')); }
      return;
    }
    if (!page || stack[stack.length - 1] !== top || vez !== bibVez) return;
    const JUEGOS_EN_RED = enRed(JUEGOS);
    // el enlace de la biblioteca es el de la pagina de los juegos (juegos.<dominio>, juegos.html): se ve sin cuenta
    const der = el('div', 'jg-head-der');
    if (!esInvitado()) der.appendChild(botonBusco());
    der.appendChild(botonEnlace('https://juegos.' + location.hostname.replace(/^chat\./, '') + '/', 'Juegos · __PUENTE_APP__'));
    page.appendChild(head('Juegos', der));
    const b = el('div', 'jg-bib'); page.appendChild(b);
    const seguir = el('div'); b.appendChild(seguir);
    const mesasBox = el('div'); b.appendChild(mesasBox); // las mesas que esperan rival, de todos los juegos (pintarMesas)
    // el torneo del sabado (torneo.js), arriba de las mesas
    const torneoBox = el('div'); b.insertBefore(torneoBox, mesasBox);
    if (!esInvitado()) pintarTorneo(torneoBox);
    const titulo = el('div', 'jg-bib-titulo', `Tus juegos (${JUEGOS.filter(j => !j.tarjeta.aparte).length})`); b.appendChild(titulo);
    // (el titulo cuenta las tarjetas que se ven: un juego que este servidor no tiene se saca, y los "aparte" se suman al aparecer)
    const contar = () => { titulo.textContent = `Tus juegos (${[...grilla.querySelectorAll('.jg-tapa:not(.pronto)')].filter(x => x.style.display !== 'none').length})`; };
    const sacar = (id) => { tarjetas[id].t.remove(); contar(); };
    const grilla = el('div', 'jg-tapas'); b.appendChild(grilla);
    const tarjetas = {};
    for (const j of JUEGOS) {
      const t = el('button', 'jg-tapa'); t.type = 'button'; t.setAttribute('aria-label', j.nombre);
      const caja = el('div', 'jg-tapa-img'); caja.style.background = j.fondo;
      const badge = el('span', 'jg-tapa-badge'); badge.style.display = 'none';
      const vivo = el('span', 'jg-tapa-vivo'); vivo.style.display = 'none';
      // la tapa: una imagen del servidor, o un dibujo hecho aca
      ponerTapa(caja, j, true);
      caja.append(badge, vivo);
      t.append(caja, el('div', 'jg-tapa-n', j.nombre), el('div', 'jg-tapa-s', j.sub));
      t.addEventListener('click', () => { if (Date.now() < tapaSinClic) return; go('inicio', j.id); });
      menuDeTapa(t, j);
      if (j.tarjeta.aparte) t.style.display = 'none';
      // (quien entro como invitado ve todos los juegos: los que son solo con cuenta, con su cartel)
      else if (!j.invitados && esInvitado()) soloEnTapa(vivo);
      grilla.appendChild(t);
      tarjetas[j.id] = { t, badge, vivo };
    }
    const pronto = el('div', 'jg-tapa pronto');
    const pc = el('div', 'jg-tapa-img'); pc.appendChild(el('div', 'jg-tapa-sin', '＋'));
    pronto.append(pc, el('div', 'jg-tapa-n', 'Más juegos'), el('div', 'jg-tapa-s', 'Muy pronto'));
    grilla.appendChild(pronto);
    // "aparte" (BACITY): su tarjeta nace oculta y se pide por separado, sin demorar a los demas; se muestra solo si su
    // "inicio" dice que esta cuenta puede entrar (si el juego no esta instalado, o esta en prueba, no se ve nada)
    for (const j of JUEGOS.filter(x => x.tarjeta.aparte && x.eventos.inicio)) emit(j.eventos.inicio).then((d) => {
      // (a quien entro como invitado, el que es solo con cuenta se le muestra igual: al tocarlo se le dice)
      // (no depende de esInvitado(): la biblioteca puede dibujarse antes de que
      // llegue el usuario; el servidor solo manda soloUsuarios a los invitados)
      const solo = !!(d && d.error && d.soloUsuarios);
      if (!page || !b.isConnected || !d || (d.error && !solo) || (d.tableros && !d.tableros.length)) return;
      tarjetas[j.id].t.style.display = ''; contar();
      if (solo) { soloEnTapa(tarjetas[j.id].vivo); return; }
      const vt = j.tarjeta.vivo, n = vt && d[vt.campo];
      const vv = n > 0 ? (n === 1 ? vt.uno : vt.varios.replace('{n}', n)) : '';
      if (vv) { tarjetas[j.id].vivo.textContent = vv; tarjetas[j.id].vivo.style.display = ''; }
    }).catch(() => { /* sin respuesta: queda oculta */ });
    // las partidas en curso de todos los juegos, primero las que te toca
    const datos = await Promise.all(JUEGOS_EN_RED.map(j => emit(j.eventos.inicio).catch(() => ({ error: true }))));
    if (!page || !b.isConnected) return;
    const curso = [];
    JUEGOS_EN_RED.forEach((j, i) => {
      const d = datos[i];
      if (!d || d.error) return;
      if (d.tableros && !d.tableros.length) { sacar(j.id); return; }
      const mias = (d.mias || []).filter(m => m.estado !== 'terminada');
      const n = mias.filter(m => m.teToca).length + (d.abiertas || []).filter(a => a.paraVos).length;
      if (n) { tarjetas[j.id].badge.textContent = n === 1 ? 'Te toca' : `${n} pendientes`; tarjetas[j.id].badge.style.display = ''; }
      // lo que se esta jugando ahora (alguien jugo en la ultima media hora) o, si no, las mesas que esperan;
      // y para los juegos con "tarjeta.vivo" (CS 1.6: la gente en la sala), esa cuenta manda
      const vt = j.tarjeta && j.tarjeta.vivo, nv = vt && d[vt.campo];
      const act = d.activas || 0, esp = (d.abiertas || []).length;
      const vv = nv > 0 ? (nv === 1 ? vt.uno : vt.varios.replace('{n}', nv))
        : act ? `${act} ${act === 1 ? 'partida' : 'partidas'} ahora` : esp ? `${esp} ${esp === 1 ? 'mesa esperando' : 'mesas esperando'}` : '';
      if (vv) { tarjetas[j.id].vivo.textContent = vv; tarjetas[j.id].vivo.style.display = ''; }
      for (const m of mias) curso.push({ j, m });
    });
    pintarMesas(mesasBox, JUEGOS_EN_RED, datos);
    if (!curso.length) return;
    curso.sort((a, z) => (z.m.teToca ? 1 : 0) - (a.m.teToca ? 1 : 0));
    const st = el('div', 'jg-bib-titulo'); st.append('Seguir jugando', el('small', null, 'tus partidas en curso'));
    seguir.appendChild(st);
    const l = el('div', 'jg-seguir'); seguir.appendChild(l);
    for (const { j, m } of curso.slice(0, 6)) {
      const who = m.rival || m.invitado || { nombre: '?' };
      const espera = m.estado === 'esperando';
      // en las de varios (GlobalSiege) la mesa que espera muestra cuantos hay; en las de dos, quien falta
      const varios = espera && m.flexible && m.sentados > 0;
      const r = el('button', 'jg-fila jg-fila-tapa' + (m.teToca ? ' toca' : '')); r.type = 'button';
      const tx = el('div', 'jg-ftexto');
      const que = espera ? (varios ? `${m.sentados} en la mesa, entran hasta ${m.total}` : `armada ${haceCuanto(m.ult)}`) : m.estado === 'jugando' && m.ult ? `última jugada ${haceCuanto(m.ult)}` : '';
      const meta = el('div', 'jg-fmeta', nombreMesa(j, m)); if (que) meta.append(' · ', el('i', null, que));
      tx.append(el('div', 'jg-fnombre', espera ? (m.invitado ? `Esperando a ${m.invitado.nombre}` : varios ? 'Esperando gente' : 'Esperando rival') : `vs ${who.nombre}`), meta);
      r.append(tapaChica(j, varios ? String(m.sentados) : espera && !m.invitado ? null : who), tx);
      r.appendChild(m.teToca ? el('span', 'jg-chip amarillo', 'Te toca') : el('span', 'jg-chip', 'Abrir'));
      r.addEventListener('click', () => go(j.mesa || 'mesa', m.id));
      l.appendChild(r);
    }
  }
  // Las mesas que esperan rival en cualquier juego, como "Esperando rival" de El club hoy: primero los
  // desafios para vos. Tocar una entra a jugar (truco, funball y ajedrez) o abre la sala de ese juego.
  function pintarMesas(box, JUEGOS_EN_RED, datos) {
    const lista = [];
    JUEGOS_EN_RED.forEach((j, i) => { const d = datos[i]; if (d && !d.error) for (const a of d.abiertas || []) lista.push({ j, a }); });
    lista.sort((x, y) => (y.a.paraVos ? 1 : 0) - (x.a.paraVos ? 1 : 0));
    const mt = el('div', 'jg-bib-titulo'); mt.append('Mesas esperando rival', el('small', null, 'de todos los juegos'));
    box.appendChild(mt);
    if (!lista.length) { box.appendChild(el('div', 'jg-vacio jg-mesas-vacio', 'Ninguna mesa esperando ahora. Elegí un juego abajo y armá una partida.')); return; }
    const l = el('div', 'jg-seguir'); box.appendChild(l);
    for (const { j, a } of lista.slice(0, 8)) {
      const quien = a.creador || { nombre: '?' };
      const r = el('button', 'jg-fila jg-fila-tapa' + (a.paraVos ? ' toca' : '')); r.type = 'button';
      const tx = el('div', 'jg-ftexto');
      const meta = el('div', 'jg-fmeta');
      if (a.enLinea) { const p = el('span', 'jg-enlinea'); p.title = 'Conectado ahora'; meta.appendChild(p); }
      meta.append(nombreMesa(j, a));
      if (a.creado) meta.append(' · ', el('i', null, `armada ${haceCuanto(a.creado)}`));
      tx.append(el('div', 'jg-fnombre', a.paraVos ? `${quien.nombre} te desafía` : quien.nombre), meta);
      r.append(tapaChica(j, quien), tx, el('span', 'jg-chip ' + (a.paraVos ? 'amarillo' : 'azul'), 'Jugar'));
      r.addEventListener('click', () => {
        if (j.cliente.tipo === 'ventana' && j.mesa) { stack = []; go(j.mesa, a.id); }
        else if (j.lista === 'unirse' && j.eventos.unirse) unirseA(j, a.id);
        else go('inicio', j.id);
      });
      l.appendChild(r);
    }
    if (lista.length > 8) box.appendChild(el('div', 'jg-fmeta jg-mesas-mas', `y ${lista.length - 8} más: entrá a cada juego para verlas`));
  }
  // ── Los juegos en ventana (WORGS, BACITY, Curveball...): un iframe del mismo origen, con su ficha ──
  // Su CSS y su JS no se mezclan con el chat. La ficha dice la direccion de su pagina, que puede pedir (microfono para
  // las voces de WORGS o el chat por cercania de BACITY, mando, pantalla completa), si toma el teclado al abrir y su
  // evento "salir" (Curveball: que el servidor deje de mandar la partida al dejar la mesa). Los eventos de adentro no
  // llegan al chat, asi que se le avisa al tiempo de uso (uso.js) para que cuente mientras se juega.
  const ventanas = new Map(); // id del juego -> su iframe (el ultimo que se abrio)
  // El juego en ventana puede pedir volver a CV Chat (su menú propio, "Salir del juego").
  // Se comprueba que el mensaje venga del iframe del juego y no de cualquier página.
  window.addEventListener('message', (e) => {
    if (!e.data || e.data.cv !== 'salir-juego') return;
    for (const f of ventanas.values()) {
      if (f && f.isConnected && f.contentWindow === e.source) { salirDelJuego(); return; }
    }
  });
  let ventanaSalir = null;    // { evento, id }: lo que hay que avisarle al servidor al dejar la ventana
  function soltarVentana() {
    const v = ventanaSalir; ventanaSalir = null;
    if (!v) return;
    try { const a = app(); if (a && a.socket) a.socket.emit(v.evento, { id: v.id }); } catch { /* sin socket */ }
  }
  // WORGS: el modo que se esta jugando (para el tiempo de uso: "WORGS: Shoppa" o "WORGS: Normal")
  const usoWorgs = () => { try { const f = ventanas.get('shoppa'), w = f && f.isConnected && f.contentWindow; return w && w.worgsModo && w.worgsModo() === 'normal' ? 'worgsnormal' : 'shoppa'; } catch { return 'shoppa'; } };
  function ventana(j, mesa) {
    const c = j.cliente;
    const enlaceJ = botonEnlace('/app?juegos=' + ((j.enlace && j.enlace.param) || j.id), j.nombre + ' · __PUENTE_APP__'), propio = botonDominio(j);
    let derJ = enlaceJ;
    if (propio) { derJ = el('span'); derJ.style.display = 'contents'; derJ.append(enlaceJ, propio); }
    page.appendChild(head(j.nombre, derJ));
    const b = el('div', c.clase), marco = el('div', c.clase + '-marco'), ifr = el('iframe', c.clase + '-iframe');
    ifr.src = c.url + '?v=' + (j.version || 1) + (mesa ? '&mesa=' + encodeURIComponent(mesa) : '');
    ventanas.set(j.id, ifr);
    if (mesa && j.eventos && j.eventos.salir) ventanaSalir = { evento: j.eventos.salir, id: mesa };
    ifr.title = j.nombre; ifr.allow = (c.permisos || []).join('; '); ifr.setAttribute('allowfullscreen', ''); ifr.loading = 'eager';
    let ultimo = 0;
    const marcar = () => { const t = Date.now(); if (t - ultimo < 2000) return; ultimo = t; try { window.__puenteUsoActivo && window.__puenteUsoActivo(); } catch { /* sin uso */ } };
    ifr.addEventListener('load', () => { if (oculto) { try { ifr.contentWindow.postMessage({ puente: 'segundo-plano', oculto: true }, location.origin); } catch { /* otro origen */ } } /* (si se recarga estando en segundo plano, que lo sepa) */ try { const w = ifr.contentWindow; for (const ev of ['pointerdown', 'pointermove', 'keydown', 'touchstart']) w.addEventListener(ev, marcar, { passive: true, capture: true }); if (c.foco) w.focus(); } catch { /* otro origen */ } });
    marco.appendChild(ifr); b.appendChild(marco); page.appendChild(b);
  }
  // El torneo del sabado (torneo.js): en la biblioteca, arriba de las mesas. Anotarse y borrarse antes de que empiece,
  // la tabla mientras se juega y el podio despues (hasta el lunes, cuando abre el de la semana que viene)
  function pintarTorneo(box) {
    let tok = ''; try { tok = localStorage.getItem('haven_token') || ''; } catch { /* sin almacenamiento */ }
    const pedir = (p, post) => fetch('/puente/api/torneo' + p, { method: post ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store' })
      .then((r) => r.json().catch(() => null).then((d) => (r.ok && d ? d : { error: (d && d.error) || 'No se pudo. Probá de nuevo.' })));
    const mon = (n) => '🪙 ' + Number(n || 0).toLocaleString('es-AR');
    const plural = (n, s) => `${n} ${s}${n === 1 ? '' : 's'}`;
    const pintar = (t) => {
      box.textContent = '';
      if (!t || t.error) return;
      const c = el('div', 'jg-torneo'), tx = el('div', 'jg-torneo-tx');
      c.append(el('div', 'jg-torneo-ico', '🏆'), tx);
      const linea = (cls, s) => tx.appendChild(el('div', cls, s));
      const boton = (txt, cls, fn) => { const b = el('button', 'jg-torneo-btn' + (cls ? ' ' + cls : ''), txt); b.type = 'button'; b.addEventListener('click', () => fn(b)); return b; };
      if (t.fase === 'inscripcion') {
        linea('jg-torneo-t', `Torneo del sábado ${t.fecha}: ${t.nombre}`);
        linea('jg-torneo-s', `De 21 a 23 · ${plural(t.anotados, 'anotado')} · pozo ${mon(t.pozo)}`);
        linea('jg-torneo-s', `Gana el que más partidas les gane a otros anotados (cuentan hasta ${t.porPareja} por pareja). Premios: ${mon(t.premios[0])} más el pozo, ${mon(t.premios[1])} y ${mon(t.premios[2])}.`);
        const acc = el('div', 'jg-torneo-acc');
        if (t.yo) {
          acc.append(el('span', 'jg-torneo-ok', '✓ Estás anotado'), boton('Borrarme', 'suave', (b) => {
            b.disabled = true;
            pedir('/borrarme', true).then((d) => { if (d.error) { toast(d.error, 'error'); b.disabled = false; return; } toast('Te borraste del torneo: se te devolvieron las monedas', 'success'); pintar(d); });
          }));
        } else acc.append(boton(`Anotarme (${mon(t.precio)})`, '', (b) => {
          b.disabled = true;
          pedir('/anotarme', true).then((d) => { if (d.error) { toast(d.error, 'error'); b.disabled = false; return; } toast('¡Listo! Estás anotado en el torneo del sábado', 'success'); pintar(d); });
        }));
        tx.appendChild(acc);
      } else if (t.fase === 'jugando') {
        linea('jg-torneo-t', `Torneo de ${t.nombre}: se está jugando hasta las 23`);
        linea('jg-torneo-s', t.yo ? `Jugá contra otros anotados: armá una mesa de ${t.nombre} o sumate a una.` : `Van ${plural(t.anotados, 'anotado')} y el pozo es de ${mon(t.pozo)}.`);
        if (t.tabla.length) {
          const ol = el('ol', 'jg-torneo-tabla');
          for (const x of t.tabla.slice(0, 5)) ol.appendChild(el('li', x.yo ? 'yo' : '', `${x.nombre} · ${plural(x.ganadas, 'ganada')}, ${plural(x.perdidas, 'perdida')}`));
          tx.appendChild(ol);
        }
        if (t.yo) { const acc = el('div', 'jg-torneo-acc'); acc.appendChild(boton(`Jugar ${t.nombre}`, '', () => go('inicio', t.juego))); tx.appendChild(acc); }
      } else if (t.fase === 'pagado' && t.podio) {
        linea('jg-torneo-t', `Torneo de ${t.nombre} del ${t.fecha}`);
        linea('jg-torneo-s', t.podio.map((x, i) => `${['🥇', '🥈', '🥉'][i]} ${x.nombre} (${mon(x.premio)})`).join(' · '));
        linea('jg-torneo-s', `El sábado que viene: ${t.proximo}.`);
      } else if (t.fase === 'cancelado') {
        linea('jg-torneo-t', `El torneo del ${t.fecha} no se jugó`);
        linea('jg-torneo-s', `Se devolvieron las inscripciones. El sábado que viene: ${t.proximo}.`);
      } else return;
      box.appendChild(c);
    };
    pedir('').then(pintar).catch(() => { /* sin torneo: no se muestra */ });
  }
  async function inicio(which) {
    // un juego con ficha: su sala (los de pantalla) o su ventana (la pila queda en la vista del juego, para que el
    // tiempo de uso diga "shoppa" y no "juegos"); si no, la biblioteca
    const fj = which ? (await fichas().catch(() => [])).find((j) => j.id === which) : null;
    if (fj && !page) return;
    // quien entro como invitado, a un juego que es solo con cuenta: se le dice y se lo invita a crearla. Lo dice la
    // ficha ("invitados"); los "aparte" lo confirman en su "inicio" (asi uno que si deja jugar sin cuenta, como Capa 2,
    // no se le cierra mientras su ficha no lo diga; y si no contesta, se abre y el juego dice lo suyo)
    if (fj && !fj.invitados && esInvitado()) {
      let solo = true;
      if (fj.tarjeta.aparte && fj.eventos.inicio) {
        const top = stack[stack.length - 1];
        const d = await emit(fj.eventos.inicio).catch(() => null);
        if (!page || stack[stack.length - 1] !== top) return;
        solo = !!(d && d.error && !/conexi|contest/i.test(d.error));
      }
      if (solo) return soloUsuarios(fj);
    }
    if (fj && fj.cliente.tipo === 'ventana') { const v = Object.keys(fj.vistas)[0]; if (stack.length) stack[stack.length - 1] = [v]; return abrirJuego(fj.id, v); }
    if (fj) return abrirJuego(which, 'inicio');
    if (!page) return;
    return biblioteca();
  }

  // ── La mesa ──
  // El boton de arriba a la derecha en una mesa: dice lo que hace segun el momento
  function botonSalir(b, s) {
    if (!b) return;
    const t = s.estado === 'esperando' && s.soyCreador ? 'Cancelar partida' : s.estado === 'jugando' && s.soyJugador ? 'Abandonar partida' : 'Copiar enlace';
    b.textContent = t; b.style.visibility = '';
    b.classList.toggle('jg-peligro', t !== 'Copiar enlace');
  }
  // Un aviso dentro de CV Chat, en vez del cartel del navegador. Devuelve true si se acepta
  function confirmar(titulo, texto, si, no) {
    return new Promise((res) => {
      const fondo = el('div', 'jg-aviso-fondo');
      const box = el('div', 'jg-aviso'); box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-modal', 'true');
      const acc = el('div', 'jg-aviso-acc');
      const bNo = el('button', 'jg-btn', no || 'Cancelar'); bNo.type = 'button';
      const bSi = el('button', 'jg-btn jg-peligro', si || 'Aceptar'); bSi.type = 'button';
      acc.append(bNo, bSi);
      box.append(el('div', 'jg-aviso-t', titulo), el('div', 'jg-aviso-s', texto), acc);
      fondo.appendChild(box);
      const fin = (v) => { document.removeEventListener('keydown', kd, true); fondo.remove(); res(v); };
      const kd = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(false); } };
      document.addEventListener('keydown', kd, true);
      bNo.addEventListener('click', () => fin(false));
      bSi.addEventListener('click', () => fin(true));
      fondo.addEventListener('click', (e) => { if (e.target === fondo) fin(false); });
      (page || document.body).appendChild(fondo);
      bNo.focus();
    });
  }
  // Quien entro como invitado (jugar sin cuenta, login.js)
  function esInvitado() { return !!(window.app && window.app.user && window.app.user.isGuest); }
  // El cartel de una tapa que es solo con cuenta (para el invitado)
  function soloEnTapa(vivo) { vivo.textContent = 'Solo usuarios'; vivo.classList.add('solo'); vivo.style.display = ''; }
  // Un juego que es solo con cuenta, para quien entro como invitado: su tapa, que es solo para usuarios y la invitacion
  // a crear la cuenta o a entrar con la suya. La temporal se borra al salir (como en ctaInvitado); al entrar, la
  // cuenta unica (puente_volver) lo trae de vuelta a este juego
  function soloUsuarios(j) {
    page.appendChild(head(j.nombre));
    const w = el('div', 'jg-cuerpo jg-solo');
    const hero = el('div', 'jg-hero jg-solo-hero');
    const img = el('img', 'jg-solo-tapa'); img.alt = ''; img.draggable = false;
    img.src = (j.enlace && j.enlace.imagen) || j.tapa || '';
    img.addEventListener('error', () => img.remove());
    if (img.src) hero.appendChild(img);
    hero.append(el('div', 'jg-hero-t', j.nombre + ' es solo para usuarios'),
      el('div', 'jg-hero-s', 'Para entrar necesitás tu cuenta. Es gratis: con ella quedan tus partidas y el ranking, y entrás al chat del club, al foro y al Marketplace.'));
    const volver = location.origin + '/app?juegos=' + encodeURIComponent((j.enlace && j.enlace.param) || j.id);
    const ir = (registro) => {
      try { ['haven_token', 'haven_user'].forEach(k => localStorage.removeItem(k)); sessionStorage.removeItem('puente_jugar'); } catch { /* sin almacenamiento */ }
      location.href = '/?' + (registro ? 'registro=1&' : '') + 'volver=' + encodeURIComponent(volver);
    };
    const acts = el('div', 'jg-acciones');
    const c = el('button', 'jg-btn jg-primario', 'Crear mi cuenta gratis'); c.type = 'button';
    // (quedarse con su nombre: despues de crear la cuenta vuelve aca y ya entra)
    c.addEventListener('click', () => { if (window.puenteInvitado) cuentaDeInvitado(); else ir(true); });
    const y = el('button', 'jg-btn', 'Ya tengo cuenta'); y.type = 'button';
    y.addEventListener('click', () => ir(false));
    acts.append(c, y);
    hero.appendChild(acts);
    const otro = el('button', 'jg-btn jg-suave jg-ancho', '← Elegir otro juego'); otro.type = 'button';
    otro.addEventListener('click', back);
    w.append(hero, otro);
    page.appendChild(w);
  }
  // Al terminar una partida, quien jugo sin cuenta (invitado, login.js): la invitacion a hacerse la cuenta.
  // La temporal se borra al salir, asi que se sale de esa y se va a crear la nueva (truco, funball, ajedrez)
  function ctaInvitado(w, acts) {
    if (!(window.app && window.app.user && window.app.user.isGuest)) return;
    w.appendChild(el('div', 'jg-hero-s', 'Jugaste como invitado. Con tu cuenta (gratis) quedan tus partidas y el ranking, y entrás al chat del club.'));
    const c = el('button', 'jg-btn jg-primario', 'Crear mi cuenta'); c.type = 'button';
    c.addEventListener('click', cuentaDeInvitado);
    acts.insertBefore(c, acts.firstChild);
  }
  // "Crear mi cuenta" del invitado: quedarse con su nombre, sin salir de donde esta (window.puenteInvitado, el bloque del
  // invitado). Si no esta, como antes: sale de la cuenta temporal (se borra) y va a crear la suya
  function cuentaDeInvitado() {
    if (window.puenteInvitado && typeof window.puenteInvitado.crearCuenta === 'function') { window.puenteInvitado.crearCuenta(); return; }
    try { ['haven_token', 'haven_user'].forEach(k => localStorage.removeItem(k)); ['puente_jugar', 'puente_inv'].forEach(k => sessionStorage.removeItem(k)); } catch { /* sin almacenamiento */ }
    location.href = '/?registro=1';
  }
  // En la sala de un juego, para el invitado: en lugar de "Tu récord" (siempre en 0: sus partidas no se guardan), la
  // invitacion a quedarse con su nombre. La usa cada juego (A.notaInvitado) donde pone el récord
  function notaInvitado(box) {
    box.appendChild(el('div', 'jg-sub', 'Tu récord'));
    const w = el('div', 'jg-invitado-nota');
    w.append(el('div', 'jg-invitado-nota-t', 'Estás jugando como invitado'),
      el('div', 'jg-invitado-nota-s', 'Tus partidas no quedan guardadas ni suman al ranking. Con tu cuenta (gratis), sí: quedate con tu nombre y seguí jugando donde estás.'));
    const b = el('button', 'jg-btn jg-primario', 'Crear mi cuenta'); b.type = 'button';
    b.addEventListener('click', cuentaDeInvitado);
    w.appendChild(b);
    box.appendChild(w);
  }
  // "Compartir" para la mesa que espera rival, junto a "Copiar enlace": en el celular abre WhatsApp y los demas (el menu
  // del telefono). En la computadora no hace falta (null). La usa cada juego (A.botonCompartir)
  function botonCompartir(url, titulo, texto) {
    if (!navigator.share || !mobile()) return null;
    const b = el('button', 'jg-btn', 'Compartir'); b.type = 'button';
    b.addEventListener('click', () => { navigator.share({ title: titulo || '__PUENTE_APP__', text: texto || '', url }).catch(() => { /* lo cerro */ }); });
    return b;
  }
  // ── Funball (funball.js) ──
  // Su pantalla esta aparte (/puente/funball/juego.js, con su propio repositorio): la carga abrirJuego, con su ficha

  // ── Ajedrez (ajedrez.js) ──
  // La sala como las otras; la mesa: el tablero (de tu lado tus piezas), arriba el rival y abajo
  // vos, con las piezas comidas y el reloj; al costado las jugadas, las tablas y el final.
  // Se juega tocando la pieza y despues la casilla, o arrastrandola.
  // Las piezas, dibujadas aca (estilo clasico): blancas de relleno claro y borde oscuro, negras al reves
  const AJ_BASE = '<path d="M10 39.5h25v-3.5H10z"/>';
  const AJ_DIBUJO = {
    p: '<path d="M22.5 8.5a4.6 4.6 0 0 0-3.7 7.3c-2 1.2-3.3 3.3-3.3 5.7 0 2.1.9 3.9 2.4 5.1-3.3 1.4-7.4 5.4-7.4 12.9h24c0-7.5-4.1-11.5-7.4-12.9a6.6 6.6 0 0 0 2.4-5.1c0-2.4-1.3-4.5-3.3-5.7a4.6 4.6 0 0 0-3.7-7.3z"/>',
    r: '<path d="M9.5 39.5h26v-3.5h-26zM12.5 36v-4h20v4zM14 32l1-3h15l1 3z"/><path d="M15 29V17h15v12z"/><path d="M15 17l-3.5-3h22L30 17zM11.5 14V8.5h4.25v2.5h4V8.5h5.5v2.5h4V8.5h4.25V14z"/>',
    n: '<path d="M13.5 36c.4-5.8 3.6-9.2 7.6-12.4-2.5.7-4.6 1.8-7 2.6-2.3.8-4.6-.4-4.6-2.9 0-2.5 3-5.6 6-8.6.9-.9 1.3-2.2 1.3-3.6l.4-3.3 2.4 2.7c.7-.6 1.5-1 2.3-1.3l.6-2.6 1.9 2.4C33 9.6 35.8 18 35.2 36z"/>',
    b: '<path d="M14.5 36h16c-.6-2-1.6-3.5-3-4.5h-10c-1.4 1-2.4 2.5-3 4.5z"/><path d="M22.5 10.3c-5 3.6-8.2 8-8.2 12.3 0 3.7 2 6.5 3.7 8h9c1.7-1.5 3.7-4.3 3.7-8 0-4.3-3.2-8.7-8.2-12.3z"/><circle cx="22.5" cy="7.6" r="2.4"/>',
    q: '<path d="M11.5 36h22c0-2.8-1-5-2.6-6.4L34.4 16l-6.3 8.6-1.6-11.5-4 11.2-4-11.2-1.6 11.5-6.3-8.6 3.5 13.6c-1.6 1.4-2.6 3.6-2.6 6.4z"/><circle cx="10.5" cy="14.6" r="2.3"/><circle cx="16.8" cy="11.4" r="2.3"/><circle cx="22.5" cy="10.4" r="2.3"/><circle cx="28.2" cy="11.4" r="2.3"/><circle cx="34.5" cy="14.6" r="2.3"/>',
    k: '<path d="M12 36h21c0-3.3-1.4-5.4-2.8-6.8 2.6-1.9 4.6-4.4 4.6-7.6 0-3.4-2.8-5.6-6-5.6-2.7 0-4.8 1.6-6.3 3.7-1.5-2.1-3.6-3.7-6.3-3.7-3.2 0-6 2.2-6 5.6 0 3.2 2 5.7 4.6 7.6-1.4 1.4-2.8 3.5-2.8 6.8z"/><path d="M21.2 5.5h2.6v3.2H27v2.6h-3.2v5.6h-2.6v-5.6H18V8.7h3.2z"/>',
  };
  // detalles (lineas del otro color) para que se lean las formas
  const AJ_DETALLE = {
    p: '',
    r: '<path d="M12.5 32h20M15 29h15M15 17h15"/>',
    n: '<path d="M17.2 17.6h.01M24 12.7c3.3 2 5.8 6.2 6.6 12.3M10.6 24.2l.8-.6"/>',
    b: '<path d="M17.5 31.5h10M20.3 17.5h4.4M22.5 15.3v4.4"/>',
    q: '<path d="M14 29.6h17"/>',
    k: '<path d="M22.5 19.7v9.5M14.4 29.2h16.2"/>',
  };
  const ajPieza = (p) => {
    const blanca = p === p.toUpperCase(), t = p.toLowerCase();
    const relleno = blanca ? '#fdfdfd' : '#26272b', borde = blanca ? '#1b1c1f' : '#0b0b0d', det = blanca ? '#1b1c1f' : '#e9e9ec';
    return `<svg viewBox="0 0 45 45" aria-hidden="true"><g fill="${relleno}" stroke="${borde}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">${t === 'p' ? '' : AJ_BASE}${AJ_DIBUJO[t]}</g>`
      + (AJ_DETALLE[t] ? `<g fill="none" stroke="${det}" stroke-width="${t === 'n' ? 1.3 : 1.2}" stroke-linecap="round">${AJ_DETALLE[t]}${t === 'n' ? `<circle cx="17.4" cy="17.4" r="1.05" fill="${det}" stroke="none"/>` : ''}</g>` : '') + '</svg>';
  };
  const AJ_TAPA = () => `<div class="aj-tapa"><div class="aj-tapa-tab">${Array.from({ length: 16 }, (_, i) => `<span class="${(i + (i >> 2)) % 2 ? 'os' : 'cl'}"></span>`).join('')}</div><div class="aj-tapa-p">${ajPieza('n')}${ajPieza('K')}</div></div>`;
  // Su pantalla esta aparte (/puente/ajedrez/juego.js, con su propio repositorio): la carga abrirJuego, con su ficha.
  // Los dibujos de las piezas quedan aca: los usa la tapa de la biblioteca, y se le prestan al juego (ajPieza)

  // ── Icono y numerito ("te toca") ──
  function setBadge(n) {
    for (const x of document.querySelectorAll('.puente-jg-btn .puente-rail-badge')) { x.textContent = n ? String(n) : ''; x.style.display = n ? '' : 'none'; }
  }
  let badgeT = null;
  function refreshBadge() {
    // como mucho una vez cada 2 segundos: cada vez son 6 pedidos y el chat corta si llegan mas de 60 en 10 segundos
    // (jugando rapido, cada jugada pedia de nuevo y aparecia el cartel de demasiados pedidos)
    if (badgeT) return;
    badgeT = setTimeout(async () => {
      badgeT = null;
      // los juegos con mesas, segun su ficha (los que tienen "inicio" y "cambio"; BACITY no tiene mesas)
      const js = await fichas().catch(() => null);
      if (!js) return;
      const rs = await Promise.all(js.filter((j) => j.eventos && j.eventos.inicio && j.eventos.cambio).map((j) => emit(j.eventos.inicio)));
      // (sin contar la partida que esta abierta en la pantalla: ahi ya se esta jugando)
      const abierta = page && !oculto && stack.length ? String(stack[stack.length - 1][1] || '') : '';
      const cuenta = (r) => (r.error || !r.mias ? 0 : r.mias.filter(m => m.teToca && String(m.id) !== abierta).length);
      setBadge(rs.reduce((n, r) => n + cuenta(r), 0));
    }, 2000);
  }
  function addButtons() {
    const mk = (cls) => {
      const b = el('button', cls + ' puente-jg-btn'); b.type = 'button'; b.title = 'Juegos'; b.setAttribute('aria-label', 'Juegos');
      // el icono propio del servidor (/puente/icono-juegos.webp, no va al repositorio); si no esta, el dibujo
      b.innerHTML = svg(I.cartas, 24);
      { const im = el('img', 'puente-ico-img'); im.alt = ''; im.draggable = false; im.addEventListener('load', () => { b.querySelector('svg')?.remove(); b.classList.add('con-icono'); b.prepend(im); }); im.src = '/puente/icono-juegos.webp?v=1'; }
      const badge = el('span', 'puente-rail-badge'); badge.style.display = 'none'; b.appendChild(badge);
      // (soltar el dedo despues de mantenerlo apretado no es un toque: cada toque nuevo empieza sin esa marca)
      let largo = null, porLargo = false, tocando = false;
      b.addEventListener('click', (e) => { e.stopPropagation(); if (porLargo) { porLargo = false; return; } if (page && !oculto) ocultar(); else if (page) mostrar(); else { stack = []; go('inicio'); } });
      // Con un juego abierto, mantener apretado (celular) o clic derecho (PC): volver a el o salir sin entrar. Sin
      // juego no pasa nada (y no sale el menu del navegador para la imagen del icono)
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); if (tocando) porLargo = true; if (!document.querySelector('.jg-menu-rapido')) menuJuego(b); });
      b.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') porLargo = false; });
      b.addEventListener('touchstart', () => {
        tocando = true; porLargo = false; clearTimeout(largo);
        largo = setTimeout(() => { porLargo = true; if (!document.querySelector('.jg-menu-rapido')) menuJuego(b); }, 550);
      }, { passive: true });
      b.addEventListener('touchmove', () => clearTimeout(largo), { passive: true });
      for (const ev of ['touchend', 'touchcancel']) b.addEventListener(ev, () => { clearTimeout(largo); setTimeout(() => { tocando = false; }, 0); }, { passive: true });
      b.style.webkitTouchCallout = 'none'; b.style.webkitUserSelect = 'none'; b.style.userSelect = 'none';
      return b;
    };
    const after = (sel, fallback) => document.querySelector(sel) || document.querySelector(fallback);
    const m1 = after('#puente-rail .puente-mk-btn', '#puente-rail .puente-rail-server');
    if (m1 && !document.querySelector('#puente-rail .puente-jg-btn')) m1.after(mk('puente-rail-btn'));
    const m2 = after('#server-bar .puente-mk-btn', '#server-bar #home-server');
    if (m2 && !document.querySelector('#server-bar .puente-jg-btn')) m2.after(mk('server-icon'));
    for (const sel of ['.puente-jg-btn.puente-rail-btn', '.puente-jg-btn.server-icon']) [...document.querySelectorAll(sel)].slice(1).forEach(x => x.remove());
    return !!(m1 || m2) && !!document.querySelector('.puente-mk-btn');
  }

  let tries = 0;
  (function wait() {
    const a = app();
    if (!a || !a.socket || !addButtons()) { setTimeout(wait, ++tries < 120 ? 500 : 3000); return; }
    setInterval(addButtons, 2000);
    refreshBadge();
    // Lo que llega de cada juego, segun su ficha (juegos-registro.js): su estado (a la mesa abierta, y el numerito si
    // cambio el turno), sus cambios (se arma de nuevo su sala o la biblioteca) y sus eventos propios, que van a la
    // funcion del juego con ese nombre (el apuntado del Pool: "apunta"). Si el registro no contesta, se reintenta.
    const visto = new Map(); // "juego:mesa" -> "estado:teToca" (para no pedir el numerito en cada jugada)
    let conectados = false;
    (function conectarJuegos() {
      fichas().then((js) => {
        if (conectados) return;
        conectados = true;
        for (const j of js) {
          const ev = j.eventos || {}, pantalla = j.cliente.tipo === 'pantalla';
          const juego = () => (pantalla ? window[j.cliente.global] : null);
          if (ev.estado && pantalla) a.socket.on(ev.estado, (st) => {
            const m = juego();
            if (page && m) m.estado(st);
            // (los que dicen "teToca", GlobalSiege y Pool: el numerito solo si cambio el turno; los demas lo dicen de
            // otra manera, "turno", y se pide siempre: refreshBadge ya espera 2 segundos entre pedido y pedido)
            if (st.teToca === undefined) { refreshBadge(); return; }
            const k = st.estado + ':' + !!st.teToca, id = j.id + ':' + st.id;
            if (visto.get(id) !== k) { visto.set(id, k); refreshBadge(); }
          });
          // (un juego en ventana arma su sala adentro: aca solo se arma de nuevo la biblioteca)
          if (ev.cambio) a.socket.on(ev.cambio, () => { refreshBadge(); const t = page && stack[stack.length - 1]; if (t && t[0] === 'inicio' && (!t[1] || (pantalla && t[1] === j.id))) show('inicio', t[1]); });
          if (pantalla) for (const [k, nombre] of Object.entries(ev)) {
            if (['inicio', 'estado', 'cambio', 'ver', 'unirse', 'salir'].includes(k)) continue;
            a.socket.on(nombre, (x) => { const m = juego(); if (page && m && typeof m[k] === 'function') m[k](x); });
          }
        }
      }).catch(() => setTimeout(conectarJuegos, 5000));
    })();
    // El zumbido de otro jugador (chat-partida.js), de cualquier juego
    a.socket.on('juego:zumbido', (z) => { if (window.puenteZumbido) window.puenteZumbido.recibido(z); });
    // Al reconectar: el juego que tenga una mesa abierta la pide de nuevo (sin animar lo que paso mientras tanto)
    a.socket.on('connect', () => {
      if (!page) return;
      fichas().then((js) => {
        for (const j of js) {
          const m = j.cliente.tipo === 'pantalla' && window[j.cliente.global], id = m && m.abierta && m.abierta();
          if (id && j.eventos && j.eventos.ver) { emit(j.eventos.ver, { id }).then((d) => d.partida && m.estado(d.partida, true)); return; }
        }
      }).catch(() => { /* sin registro: no hay mesa que pedir */ });
    });
    if (typeof a.switchChannel === 'function') { const sw = a.switchChannel; a.switchChannel = function (...x) { ocultar(); return sw.apply(this, x); }; }
    document.addEventListener('click', (e) => {
      if (page && !oculto && e.target instanceof Element && e.target.closest('.puente-pc-dm, #home-server, #puente-rail .puente-rail-dm, #puente-rail .puente-rail-server, .puente-mk-btn')) ocultar();
    }, true);
    // Vista previa de los enlaces a los juegos en los mensajes (/app?juegos, /app?juegos=pool). Haven no arma la
    // de los enlaces a su misma direccion, asi que va aca la tarjeta de siempre (la de los demas enlaces), con
    // la tapa del juego y el texto que ven WhatsApp o X (vincular.js, JUEGOS_ENLACE). Al tocarla abre el juego.
    // (la de cada juego: su nombre y, de su ficha, el texto y la imagen apaisada del enlace; un juego sin imagen no
    // tiene vista previa)
    // (la biblioteca: nombra a los juegos que tienen la vista previa de su enlace, como vincular.js)
    const tarjetaJuegos = () => {
      const n = fichasYa.filter((j) => j.enlace && j.enlace.imagen && !j.tarjeta.aparte).map((j) => j.nombre);
      return n.length ? { nombre: 'Juegos', desc: (n.length > 1 ? n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1] : n[0]) + ' para jugar con la gente del chat.', imagen: '/puente/tapas/juegos.jpg' } : null;
    };
    // el juego de un enlace (/app?juegos=worgs): por su parametro, sus nombres viejos o su id
    const fichaDeEnlace = (p) => fichasYa.find((j) => j.id === p || (j.enlace && (j.enlace.param === p || (j.enlace.alias || []).includes(p))));
    // desde un enlace a una mesa, "atras" cierra (los que se entran directo de la lista) o vuelve a la biblioteca
    const pilaDe = (j) => (j.cliente.tipo === 'pantalla' && j.lista === 'unirse' ? [] : [['inicio']]);
    const MESA = /^[a-f0-9]{6,20}$/;
    const escH = (t) => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const tarjetas = () => {
      for (const l of document.querySelectorAll('.message-content a[href], .thread-msg-content a[href]')) {
        if (l.closest('.link-preview')) continue;
        { const msg = l.closest('[data-msg-id]'); if (msg && (msg.dataset.sinVista === '1' || (window.puenteVistaQuitada && window.puenteVistaQuitada(msg.dataset.msgId)))) continue; } // (le quitaron la vista previa)
        let u; try { u = new URL(l.href); } catch { continue; }
        if (u.origin !== location.origin || !/^\/app\/?$/.test(u.pathname) || !u.searchParams.has('juegos')) continue;
        const p = u.searchParams.get('juegos'), f = p ? fichaDeEnlace(p) : null;
        const t = !p ? tarjetaJuegos() : f && f.enlace && f.enlace.imagen ? { nombre: f.nombre, desc: f.enlace.desc, imagen: f.enlace.imagen } : null;
        const box = t && l.closest('.message-content, .thread-msg-content');
        if (!box || [...box.querySelectorAll('.link-preview')].some(x => x.dataset.url === l.href)) continue;
        try {
          const url = l.href, cerrada = !!(a._collapsedEmbeds && a._collapsedEmbeds.has(url));
          const card = el('div', 'link-preview link-preview--rich jg-tarjeta-enlace' + (cerrada ? ' lp-collapsed' : ''));
          card.dataset.url = url;
          const cab = typeof a._embedHeaderHtml === 'function' ? a._embedHeaderHtml('__PUENTE_APP__', cerrada) : '';
          card.innerHTML = cab + '<div class="lp-content">' +
            `<a class="lp-meta" href="${escH(url)}"><span class="link-preview-title">${escH(t.nombre)}</span><span class="lp-text">${escH(t.desc)}</span></a>` +
            `<a class="lp-media" href="${escH(url)}"><img class="lp-image" src="${escH(t.imagen)}" alt="" loading="lazy" width="1200" height="630"></a>` +
            '</div>';
          if (cab && typeof a._wireEmbedControls === 'function') a._wireEmbedControls(card, url);
          if (typeof a._applyEmbedSpoiler === 'function') a._applyEmbedSpoiler(card, l);
          const abajo = a._coupledToBottom;
          box.appendChild(card);
          if (abajo && typeof a._scrollToBottom === 'function') a._scrollToBottom(true);
        } catch (err) { console.warn('[puente] tarjeta del juego:', err); }
      }
    };
    let tarjetasT = null;
    new MutationObserver(() => { if (!tarjetasT) tarjetasT = setTimeout(() => { tarjetasT = null; tarjetas(); }, 150); })
      .observe(document.body, { childList: true, subtree: true });
    tarjetas();
    fichas().then(tarjetas).catch(() => { /* sin fichas: sin vistas previas de los juegos */ });
    // Enlace a una mesa: se abre aca mismo
    document.addEventListener('click', (e) => {
      const l = e.target instanceof Element && e.target.closest('a[href]');
      if (!l || e.ctrlKey || e.metaKey) return;
      let u; try { u = new URL(l.href, location.href); } catch { return; }
      const ok = u.origin === location.origin && /^\/app/.test(u.pathname);
      // La biblioteca (/app?juegos), la sala de un juego (/app?juegos=truco) o una mesa (/app?juegos=worgs&mesa=<id>)
      if (ok && u.searchParams.has('juegos')) {
        const p = u.searchParams.get('juegos'), j = p ? fichaDeEnlace(p) : null, mesa = u.searchParams.get('mesa');
        if (p && !j) return;
        e.preventDefault(); e.stopPropagation();
        if (j && j.mesa && mesa && MESA.test(mesa)) { stack = pilaDe(j); go(j.mesa, mesa); return; }
        stack = []; go('inicio', j ? j.id : undefined); return;
      }
      // Una mesa por el id del juego (/app?truco=<id>, /app?pool=<id>...)
      if (!ok) return;
      for (const j of fichasYa) {
        const id = j.mesa && u.searchParams.get(j.id);
        if (!id || !MESA.test(id)) continue;
        e.preventDefault(); e.stopPropagation();
        stack = pilaDe(j); go(j.mesa, id); return;
      }
    }, true);
    // Lo mismo al entrar al chat por uno de esos enlaces
    const q = new URLSearchParams(location.search);
    if ([...q.keys()].length) setTimeout(() => fichas().then((js) => {
      if (q.has('juegos')) {
        const p = q.get('juegos'), j = p ? fichaDeEnlace(p) : null, mesa = q.get('mesa');
        if (p && !j) return;
        if (j && j.mesa && mesa && MESA.test(mesa)) { stack = pilaDe(j); go(j.mesa, mesa); return; }
        stack = []; go('inicio', j ? j.id : undefined); return;
      }
      for (const j of js) {
        const id = j.mesa && q.get(j.id);
        if (id && MESA.test(id)) { stack = pilaDe(j); go(j.mesa, id); return; }
      }
    }).catch(() => { /* sin fichas: queda el chat */ }), 1500);
    addEventListener('resize', () => { if (page && !mobile()) { const bar = byId('server-bar'); page.style.left = bar ? Math.round(bar.getBoundingClientRect().right) + 'px' : '0'; } else if (page) page.style.left = ''; });
  })();
})();

// "Está escribiendo…" como en Discord (escribiendo.js): los tres puntitos que
// laten, y los nombres en negrita: "Fulano está escribiendo…", "Fulano y Mengano
// están escribiendo…", "A, B y C están escribiendo…", "Varias personas están
// escribiendo…". Junta a los que escriben en la app y en Discord (desde Discord
// dura 10 segundos, como alla); el de cada uno se va cuando llega su mensaje.
// Desde Haven 4.26 Haven lleva la cuenta de quien escribe en cada canal (app-typing.js) y la
// dibuja con _typingRender como texto solo: se dibuja encima con los puntitos, junto con los de
// Discord, abajo del chat y en la ventanita de mensajes directos.
(function () {
  'use strict';
  const typers = new Map(); // clave -> { nombre, hasta }
  let timer = null;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DOTS = '<span class="puente-escribe-puntos" aria-hidden="true"><i></i><i></i><i></i></span>';
  // Los que escriben segun Haven en ese canal (4.26: app-typing.js)
  const deHaven = (code) => { try { const a = window.app; return code && a && typeof a._typingNames === 'function' ? a._typingNames(code) : []; } catch { return []; } };
  function pintar(box, names) {
    if (!box) return;
    if (!names.length) { box.innerHTML = ''; box.classList.remove('puente-escribe'); return; }
    const b = n => `<b>${esc(n)}</b>`;
    const text = names.length === 1 ? `${b(names[0])} está escribiendo…`
      : names.length === 2 ? `${b(names[0])} y ${b(names[1])} están escribiendo…`
        : names.length === 3 ? `${b(names[0])}, ${b(names[1])} y ${b(names[2])} están escribiendo…`
          : 'Varias personas están escribiendo…';
    box.innerHTML = DOTS + `<span class="puente-escribe-texto">${text}</span>`;
    box.classList.add('puente-escribe');
  }
  function render() {
    const box = document.getElementById('typing-indicator');
    if (!box) return;
    const now = Date.now();
    for (const [k, v] of typers) if (v.hasta <= now) typers.delete(k);
    clearTimeout(timer);
    const app = window.app;
    if (app && app._activeDMPip) { const pip = document.getElementById('dm-pip-typing'); pintar(pip, [...new Set(deHaven(app._activeDMPip))]); }
    const names = [...new Set([...deHaven(app && app.currentChannel), ...[...typers.values()].map(v => v.nombre)])];
    if (!names.length) { box.innerHTML = ''; box.classList.remove('puente-escribe'); return; }
    const b = n => `<b>${esc(n)}</b>`;
    const text = names.length === 1 ? `${b(names[0])} está escribiendo…`
      : names.length === 2 ? `${b(names[0])} y ${b(names[1])} están escribiendo…`
        : names.length === 3 ? `${b(names[0])}, ${b(names[1])} y ${b(names[2])} están escribiendo…`
          : 'Varias personas están escribiendo…';
    box.innerHTML = DOTS + `<span class="puente-escribe-texto">${text}</span>`;
    box.classList.add('puente-escribe');
    if (!typers.size) return; // los de Haven: Haven vuelve a dibujar cuando se vencen
    const next = Math.min(...[...typers.values()].map(v => v.hasta));
    timer = setTimeout(render, Math.max(200, next - now + 50));
  }
  function add(app, username, ms) {
    if (!username) return;
    const u = app._lastOnlineUsers && app._lastOnlineUsers.find(x => x.username === username || x.displayName === username);
    let nombre = username;
    try { if (u && app._getNickname) nombre = app._getNickname(u.id, username) || username; } catch { /* el nombre tal cual */ }
    typers.set(username, { nombre, hasta: Date.now() + ms });
    render();
  }
  function remove(name) {
    let hit = false;
    for (const [k, v] of typers) if (k === name || v.nombre === name) { typers.delete(k); hit = true; }
    if (hit) render();
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || !app.socket || (typeof app._typingRender !== 'function' && typeof app._showTyping !== 'function')) { if (++tries < 120) setTimeout(wait, 500); return; }
    if (typeof app._typingRender === 'function') {
      const dibujar = app._typingRender;
      app._typingRender = function () {
        const r = dibujar.apply(this, arguments);
        try { render(); } catch (err) { console.warn('[puente] escribiendo:', err); }
        return r;
      };
    } else {
      const orig = app._showTyping;
      app._showTyping = function (username) {
        try { add(this, username, 5000); } catch (err) { console.warn('[puente] escribiendo:', err); return orig.apply(this, arguments); }
      };
    }
    app.socket.on('puente-escribiendo', (d) => { if (d && d.channelCode === app.currentChannel) add(app, d.username, d.ms || 10000); });
    app.socket.on('new-message', (d) => { if (d && d.message && d.channelCode === app.currentChannel) remove(d.message.username); });
    if (typeof app.switchChannel === 'function') {
      const sw = app.switchChannel;
      app.switchChannel = function (...a) { typers.clear(); render(); return sw.apply(this, a); };
    }
  })();
})();

// "Activá las notificaciones": casi nadie las tenia prendidas (estan escondidas
// en los ajustes) y sin ellas la gente vuelve a Discord para enterarse. A quien
// tiene la cuenta vinculada y todavia no eligio, un cartel abajo (como los de
// Haven) con "Activar", que usa el mismo alta de Haven. "Ahora no" lo esconde una
// semana. En iPhone/iPad las notificaciones solo andan con la app instalada, asi
// que ahi solo aparece dentro de la app.
(function () {
  'use strict';
  const LATER_KEY = 'puente_notif_luego';
  const LATER_MS = 7 * 24 * 3600 * 1000;
  const storage = (fn) => { try { return fn(); } catch { return null; } };
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
  if (ios && !standalone) return;
  if (!ios && !/Android|Mobile/i.test(navigator.userAgent)) return; // en la PC no hay notificaciones del sistema (puente-sin-avisos-pc)

  // Quien apaga las notificaciones push en Ajustes (el interruptor de Haven) no se vuelve a anotar solo
  const APAGADO_KEY = 'puente_push_apagado';
  document.addEventListener('change', (e) => {
    if (!e.isTrusted || !e.target || e.target.id !== 'push-notif-enabled') return;
    storage(() => (e.target.checked ? localStorage.removeItem(APAGADO_KEY) : localStorage.setItem(APAGADO_KEY, '1')));
  }, true);

  // El permiso ya esta dado (la app de Android lo pide al abrirse, o se dio antes) pero este celular
  // no esta anotado: sin cartel (el permiso no se vuelve a pedir) se anota como lo hace Haven, sin sus
  // carteles de error si falla. Una vez por dia como mucho.
  const REINTENTO_KEY = 'puente_push_intento';
  async function anotarSolo(app) {
    if (storage(() => localStorage.getItem(APAGADO_KEY))) return;
    if (Number(storage(() => localStorage.getItem(REINTENTO_KEY)) || 0) > Date.now()) return;
    try { if (await app._swRegistration.pushManager.getSubscription()) return; } catch { return; }
    if (!app.socket || !app.socket.connected) return;
    storage(() => localStorage.setItem(REINTENTO_KEY, String(Date.now() + 24 * 3600 * 1000)));
    try {
      const r = await fetch('/api/push/vapid-key');
      if (!r.ok) return;
      const { publicKey } = await r.json();
      const b64 = (publicKey + '='.repeat((4 - publicKey.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/');
      const clave = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const sub = await app._swRegistration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
      const j = sub.toJSON();
      app._pushSubscription = sub;
      app.socket.emit('push-subscribe', { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth }, scope: typeof app._pushScope === 'function' ? app._pushScope() : 'mentions' });
      const tg = document.getElementById('push-notif-enabled'); if (tg) tg.checked = true;
      storage(() => localStorage.removeItem(REINTENTO_KEY));
    } catch (err) { console.warn('[puente] notificaciones: no se pudo anotar este celular', err && err.message); }
  }

  async function check() {
    if (Notification.permission === 'granted') {
      const app = window.app;
      if (app && app._swRegistration) await anotarSolo(app);
      return;
    }
    if (Notification.permission !== 'default') return;
    if (Number(storage(() => localStorage.getItem(LATER_KEY)) || 0) > Date.now()) return;
    const app = window.app;
    if (!app || typeof app._subscribePush !== 'function' || !app._swRegistration) return;
    try { if (await app._swRegistration.pushManager.getSubscription()) return; } catch { /* sigue */ }
    const token = storage(() => localStorage.getItem('haven_token'));
    const st = await fetch('/puente/api/estado', { headers: { Authorization: 'Bearer ' + token } }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (!st || !st.vinculado) return; // a los sin vincular primero se les pide eso
    if (document.getElementById('puente-vincular-capa') || document.getElementById('puente-notif')) return;
    show(app);
  }

  function show(app) {
    const box = document.createElement('div');
    box.id = 'puente-notif';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Activar notificaciones');
    const icon = document.createElement('div'); icon.className = 'pn-icono'; icon.textContent = '🔔';
    const txt = document.createElement('div'); txt.className = 'pn-texto';
    const t1 = document.createElement('b'); t1.textContent = 'Activá las notificaciones';
    const t2 = document.createElement('span'); t2.textContent = 'Enterate cuando te mencionan o te responden.';
    txt.append(t1, t2);
    const btns = document.createElement('div'); btns.className = 'pn-botones';
    const yes = document.createElement('button'); yes.type = 'button'; yes.className = 'pn-si'; yes.textContent = 'Activar';
    const no = document.createElement('button'); no.type = 'button'; no.className = 'pn-no'; no.textContent = 'Ahora no';
    btns.append(yes, no);
    box.append(icon, txt, btns);
    document.body.appendChild(box);
    no.addEventListener('click', () => { storage(() => localStorage.setItem(LATER_KEY, String(Date.now() + LATER_MS))); box.remove(); });
    yes.addEventListener('click', async () => {
      // El cartel se va enseguida: el pedido de permiso puede tardar (o no volver nunca, en
      // algunas apps), y no tiene que quedar trabado en la pantalla
      box.remove();
      try { await Promise.race([app._subscribePush(), new Promise(r => setTimeout(r, 60000))]); } catch { /* Haven ya muestra el error */ }
      if (Notification.permission === 'granted' && app._showToast) app._showToast('Listo: te vamos a avisar cuando te mencionen', 'success');
      else if (Notification.permission === 'default') storage(() => localStorage.setItem(LATER_KEY, String(Date.now() + LATER_MS)));
    });
  }

  const style = document.createElement('style');
  style.textContent = `
    #puente-notif { position: fixed; left: 50%; bottom: calc(5.5rem + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 100002;
      width: min(26rem, calc(100vw - 24px)); box-sizing: border-box; display: grid; grid-template-columns: auto 1fr; gap: .25rem .75rem; align-items: center;
      padding: .875rem 1rem; border-radius: .875rem; background: #2b2a30; color: #dbdee1; box-shadow: 0 10px 32px rgba(0,0,0,.5); animation: puente-fade .2s ease-out; }
    #puente-notif .pn-icono { grid-row: span 2; font-size: 1.75rem; }
    #puente-notif .pn-texto { display: flex; flex-direction: column; gap: .125rem; font-size: .875rem; line-height: 1.35; color: #b5bac1; }
    #puente-notif .pn-texto b { color: #f2f3f5; font-size: .9375rem; }
    #puente-notif .pn-botones { display: flex; gap: .5rem; justify-content: flex-end; }
    #puente-notif button { min-height: 2.25rem; padding: 0 1rem; border: 0; border-radius: .5rem; font: inherit; font-size: .875rem; font-weight: 600; cursor: pointer; }
    #puente-notif .pn-si { background: #5865f2; color: #fff; }
    #puente-notif .pn-si:hover { background: #4752c4; }
    #puente-notif .pn-no { background: transparent; color: #b5bac1; }
    #puente-notif .pn-no:hover { color: #f2f3f5; }`;
  document.head.appendChild(style);

  // Un rato despues de entrar (que no sea lo primero que se ve)
  setTimeout(function loop(n) {
    if (window.app && window.app._swRegistration) { check(); return; }
    if ((n || 0) < 30) setTimeout(() => loop((n || 0) + 1), 2000);
  }, 20000);
})();

// Invitaciones (invitaciones.js):
//  - Al entrar con una cuenta nueva que llego por un enlace de invitacion, se
//    anota quien la invito (el enlace lo guardo login.js).
//  - "🤝 Invitar gente" en la tarjeta de perfil propia (y el boton "Invitar usuarios"
//    de la columna derecha): tu enlace para copiar o compartir, y cuantas personas trajiste.
//  - Abajo, "Invitá a alguien de X": se pone su usuario (o el link de su posteo) y se arma la tarjeta con su
//    nombre y su foto (vistas.js, /app?hola=<usuario>&invita=<vos>, que tambien cuenta para tu medalla), para
//    responderle en X o copiar el link.
(function () {
  'use strict';
  const storage = (fn) => { try { return fn(); } catch { return null; } };
  const token = () => storage(() => localStorage.getItem('haven_token'));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  // Anotar quien invito (una sola vez)
  let tries = 0;
  (function claim() {
    const saved = storage(() => JSON.parse(localStorage.getItem('puente_invita') || 'null'));
    if (!saved) return;
    if (!token()) { if (++tries < 60) setTimeout(claim, 5000); return; }
    fetch('/puente/api/invitacion/reclamar', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ u: saved.u }) })
      .then(r => (r.ok ? r.json() : null)).then(d => {
        if (!d) return;
        storage(() => localStorage.removeItem('puente_invita'));
        if (d.ok && window.app && window.app._showToast) window.app._showToast(`¡Bienvenido! Te invitó ${d.nombre}`, 'success');
      }).catch(() => { /* se vuelve a probar la proxima vez */ });
  })();

  // Ventana con el enlace propio
  function close() { document.getElementById('puente-invitar-capa')?.remove(); }
  async function open() {
    close();
    const back = el('div'); back.id = 'puente-invitar-capa';
    const box = el('div', 'pi-tarjeta');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    const x = el('button', 'pi-cerrar', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.addEventListener('click', close);
    box.append(x, el('div', 'pi-icono', '🤝'), el('h2', 'pi-titulo', 'Invitá a alguien a __PUENTE_APP__'));
    box.appendChild(el('p', 'pi-texto', 'Mandale tu enlace. Cuando se cree la cuenta y confirme su email, cuenta para tu medalla 🤝 Reclutador (sube con 3, 10 y 25), y los que más traen salen cada semana en #que-paso.'));
    const row = el('div', 'pi-fila');
    const input = el('input', 'pi-enlace'); input.readOnly = true; input.value = 'Cargando…';
    const copy = el('button', 'pi-copiar', 'Copiar'); copy.type = 'button';
    row.append(input, copy);
    box.appendChild(row);
    const share = el('button', 'pi-compartir', 'Compartir'); share.type = 'button';
    if (navigator.share) box.appendChild(share);
    const stats = el('p', 'pi-cuenta', '');
    box.appendChild(stats);
    const conX = seccionX(box);
    back.appendChild(box);
    back.addEventListener('click', (e) => { if (e.target === back) close(); });
    document.body.appendChild(back);
    const d = await fetch('/puente/api/invitacion/mia', { headers: { Authorization: 'Bearer ' + token() } }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (!d) { input.value = 'No se pudo cargar. Probá de nuevo.'; return; }
    input.value = d.enlace;
    conX(d.enlace);
    stats.textContent = d.invitados
      ? `Ya trajiste ${d.invitados === 1 ? 'a 1 persona' : `a ${d.invitados} personas`}` + (d.pendientes ? ` (y ${d.pendientes} más que todavía no confirmaron su cuenta).` : '.')
      : d.pendientes ? `${d.pendientes === 1 ? 'Una persona entró' : `${d.pendientes} personas entraron`} con tu enlace y todavía no confirmó su cuenta.` : 'Todavía no trajiste a nadie: ¡estrená tu enlace!';
    const text = `Sumate a __PUENTE_APP__, el chat de la comunidad: ${d.enlace}`;
    copy.addEventListener('click', () => {
      const done = () => { copy.textContent = '¡Copiado!'; setTimeout(() => { copy.textContent = 'Copiar'; }, 1800); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(d.enlace).then(done, () => { input.select(); document.execCommand('copy'); done(); });
      else { input.select(); document.execCommand('copy'); done(); }
    });
    share.addEventListener('click', () => { navigator.share({ title: '__PUENTE_APP__', text }).catch(() => {}); });
  }
  // ── Invitá a alguien de X ──
  // Su usuario (@fulano, fulano) o un link de X (de su perfil o de un posteo suyo: con el del posteo, el boton le
  // responde ahi mismo)
  const NO_SON = new Set(['home', 'i', 'intent', 'search', 'explore', 'notifications', 'messages', 'settings', 'share', 'compose', 'hashtag', 'login', 'signup', 'tos', 'privacy']);
  function deX(t) {
    t = String(t || '').trim();
    let m = /(?:^|\/\/|\b)(?:www\.|mobile\.)?(?:x|twitter)\.com\/@?([A-Za-z0-9_]{1,15})(?:\/status(?:es)?\/(\d{5,25}))?/i.exec(t);
    if (m) return NO_SON.has(m[1].toLowerCase()) ? null : { u: m[1], post: m[2] || null };
    m = /^@?([A-Za-z0-9_]{1,15})$/.exec(t);
    return m ? { u: m[1], post: null } : null;
  }
  const LOGO_X = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.67l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64Z"/></svg>';
  function seccionX(box) {
    const sec = el('div', 'pi-x');
    const tit = el('h3', 'pi-x-titulo'); tit.innerHTML = LOGO_X; tit.appendChild(document.createTextNode(' Invitá a alguien de X'));
    const ayuda = el('p', 'pi-x-texto', 'Poné su usuario o pegá el link de su posteo: te armamos una tarjeta con su nombre y su foto para responderle.');
    const campo = el('input', 'pi-x-campo'); campo.type = 'text'; campo.placeholder = '@usuario o link del posteo';
    campo.autocomplete = 'off'; campo.autocapitalize = 'off'; campo.spellcheck = false; campo.setAttribute('aria-label', 'Usuario de X o link del posteo');
    const vista = el('div', 'pi-x-vista'); vista.hidden = true;
    const img = el('img'); img.alt = ''; const carga = el('div', 'pi-x-carga', 'Armando la tarjeta…');
    vista.append(img, carga);
    const nota = el('p', 'pi-x-nota', '');
    const botones = el('div', 'pi-x-botones'); botones.hidden = true;
    const resp = el('button', 'pi-x-responder'); resp.type = 'button';
    const copiar = el('button', 'pi-x-copiar', 'Copiar link'); copiar.type = 'button';
    botones.append(resp, copiar);
    sec.append(tit, ayuda, campo, vista, nota, botones);
    box.appendChild(sec);
    let base = null, quien = null, ahora = null, espera = null;
    const enlace = () => `${base}/app?hola=${encodeURIComponent(ahora.u)}` + (quien ? `&invita=${encodeURIComponent(quien)}` : '');
    function mostrar() {
      clearTimeout(espera);
      const x = deX(campo.value);
      if (!campo.value.trim()) { ahora = null; vista.hidden = true; botones.hidden = true; nota.textContent = ''; nota.classList.remove('mal'); return; }
      if (!x) { ahora = null; vista.hidden = true; botones.hidden = true; nota.textContent = 'Ese no parece un usuario de X (letras, números y _, hasta 15).'; nota.classList.add('mal'); return; }
      nota.classList.remove('mal');
      const igual = ahora && ahora.u.toLowerCase() === x.u.toLowerCase();
      ahora = x;
      resp.innerHTML = LOGO_X; resp.appendChild(document.createTextNode(x.post ? ' Responder en X' : ' Mencionarlo en X'));
      nota.textContent = x.post ? `Así lo va a ver @${x.u} en X. El botón le responde a su posteo.` : `Así lo va a ver @${x.u} en X. Para responderle a un posteo suyo, pegá el link del posteo.`;
      botones.hidden = !base;
      vista.hidden = false;
      if (igual) return;
      // (la tarjeta, cuando deja de escribir)
      vista.classList.add('cargando'); img.removeAttribute('src');
      espera = setTimeout(() => { img.src = '/puente/vista/hola.jpg?u=' + encodeURIComponent(x.u); }, 650);
    }
    img.addEventListener('load', () => vista.classList.remove('cargando'));
    img.addEventListener('error', () => { carga.textContent = 'No se pudo armar la tarjeta. Probá de nuevo.'; });
    campo.addEventListener('input', () => { carga.textContent = 'Armando la tarjeta…'; mostrar(); });
    campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); campo.blur(); } });
    resp.addEventListener('click', () => {
      if (!ahora || !base) return;
      const texto = ahora.post ? enlace() : `@${ahora.u} ${enlace()}`;
      const url = 'https://x.com/intent/tweet?' + (ahora.post ? 'in_reply_to=' + ahora.post + '&' : '') + 'text=' + encodeURIComponent(texto);
      window.open(url, '_blank', 'noopener');
    });
    copiar.addEventListener('click', () => {
      if (!ahora || !base) return;
      const t = enlace();
      const done = () => { copiar.textContent = '¡Copiado!'; setTimeout(() => { copiar.textContent = 'Copiar link'; }, 1800); };
      const aMano = () => { const i = el('input'); i.value = t; document.body.appendChild(i); i.select(); try { document.execCommand('copy'); } catch { /* nada */ } i.remove(); done(); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, aMano); else aMano();
    });
    // cuando llega tu enlace: de ahi salen la direccion del chat y tu usuario (para que cuente para tu medalla)
    return (tuyo) => {
      try { const u = new URL(tuyo, location.origin); base = u.origin; quien = u.searchParams.get('invita'); } catch { base = location.origin; }
      mostrar();
    };
  }
  window.puenteInvitar = open;
  // El boton "Invitar usuarios" de la columna derecha abria la ventana de Haven (enlaces con
  // canales, usos y vencimiento), que mareaba: abre esta. Quien se registra ve todos los canales
  // abiertos igual, con o sin enlace. La de Haven sigue en Ajustes para los administradores.
  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element) || !e.target.closest('#right-btn-invite-popout')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    open();
  }, true);

  const style = el('style');
  style.textContent = `
    #puente-invitar-capa { position: fixed; inset: 0; z-index: 100012; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0,0,0,.7); animation: puente-fade .18s ease-out; }
    #puente-invitar-capa .pi-tarjeta { position: relative; width: 100%; max-width: 26rem; max-height: 100%; overflow-y: auto; box-sizing: border-box; padding: 1.75rem 1.5rem 1.25rem; border-radius: 1rem; background: #242429; color: #dbdee1; text-align: center; box-shadow: 0 16px 48px rgba(0,0,0,.5); }
    #puente-invitar-capa .pi-cerrar { position: absolute; top: .5rem; right: .75rem; border: 0; background: transparent; color: #b5bac1; font-size: 1.75rem; line-height: 1; cursor: pointer; }
    #puente-invitar-capa .pi-icono { font-size: 2.75rem; }
    #puente-invitar-capa .pi-titulo { margin: .5rem 0; font-size: 1.375rem; font-weight: 800; color: #f2f3f5; }
    #puente-invitar-capa .pi-texto { margin: 0 0 1rem; font-size: .9375rem; line-height: 1.45; color: #b5bac1; }
    #puente-invitar-capa .pi-fila { display: flex; gap: .5rem; }
    #puente-invitar-capa .pi-enlace { flex: 1 1 auto; min-width: 0; height: 2.75rem; padding: 0 .75rem; border: 1px solid #3a3940; border-radius: .5rem; background: #121214; color: #dbdee1; font: inherit; font-size: .875rem; }
    #puente-invitar-capa .pi-copiar, #puente-invitar-capa .pi-compartir { min-height: 2.75rem; padding: 0 1rem; border: 0; border-radius: .5rem; background: #5865f2; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
    #puente-invitar-capa .pi-copiar:hover, #puente-invitar-capa .pi-compartir:hover { background: #4752c4; }
    #puente-invitar-capa .pi-compartir { width: 100%; margin-top: .5rem; background: #4e5058; }
    #puente-invitar-capa .pi-cuenta { margin: 1rem 0 0; font-size: .9375rem; color: #f2f3f5; font-weight: 600; }
    #puente-invitar-capa .pi-x { margin-top: 1.25rem; padding-top: 1.1rem; border-top: 1px solid #3a3940; text-align: left; }
    #puente-invitar-capa .pi-x-titulo { display: flex; align-items: center; gap: .4rem; margin: 0 0 .35rem; font-size: 1.0625rem; font-weight: 800; color: #f2f3f5; }
    #puente-invitar-capa .pi-x-texto { margin: 0 0 .75rem; font-size: .875rem; line-height: 1.45; color: #b5bac1; }
    #puente-invitar-capa .pi-x-campo { width: 100%; box-sizing: border-box; height: 2.75rem; padding: 0 .75rem; border: 1px solid #3a3940; border-radius: .5rem; background: #121214; color: #f2f3f5; font: inherit; font-size: 1rem; }
    #puente-invitar-capa .pi-x-campo:focus { outline: none; border-color: #ff4f9a; }
    #puente-invitar-capa .pi-x-vista { position: relative; margin-top: .75rem; aspect-ratio: 1200 / 630; border-radius: .75rem; overflow: hidden; background: #121214; border: 1px solid #3a3940; }
    #puente-invitar-capa .pi-x-vista img { display: block; width: 100%; height: 100%; object-fit: cover; }
    #puente-invitar-capa .pi-x-carga { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; color: #b5bac1; font-size: .875rem; }
    #puente-invitar-capa .pi-x-vista.cargando img { visibility: hidden; }
    #puente-invitar-capa .pi-x-vista.cargando .pi-x-carga { display: flex; }
    #puente-invitar-capa .pi-x-nota { margin: .5rem 0 0; font-size: .8125rem; line-height: 1.4; color: #b5bac1; }
    #puente-invitar-capa .pi-x-nota:empty { display: none; }
    #puente-invitar-capa .pi-x-nota.mal { color: #f0b232; }
    #puente-invitar-capa .pi-x-botones { display: flex; gap: .5rem; margin-top: .75rem; }
    #puente-invitar-capa .pi-x-botones[hidden] { display: none; }
    #puente-invitar-capa .pi-x-responder, #puente-invitar-capa .pi-x-copiar { flex: 1 1 0; display: flex; align-items: center; justify-content: center; gap: .35rem; min-height: 2.75rem; padding: 0 .75rem; border: 0; border-radius: 999px; white-space: nowrap; font-size: .9375rem; font: inherit; font-weight: 700; cursor: pointer; }
    #puente-invitar-capa .pi-x-responder { background: #f2f3f5; color: #0f0f10; }
    #puente-invitar-capa .pi-x-responder:hover { background: #fff; }
    #puente-invitar-capa .pi-x-copiar { background: #4e5058; color: #fff; }
    #puente-invitar-capa .pi-x-copiar:hover { background: #6d6f78; }
    .puente-invitar-btn { display: flex; align-items: center; justify-content: center; gap: 6px; margin: 6px 0 2px; padding: 8px 10px; border-radius: 6px; background: #4e5058; color: #fff !important; font-weight: 600; font-size: 14px; text-decoration: none !important; border: 0; width: 100%; cursor: pointer; font-family: inherit; }
    .puente-invitar-btn:hover { background: #6d6f78; }
    .puente-profile-sheet .puente-invitar-btn { order: 1; }`;
  document.head.appendChild(style);
})();

// Perfil como en Discord con Nitro, pero gratis (perfil.js):
//  - Se ve en todos lados: el estilo del nombre (color, degradé y fuente) en los
//    mensajes, la lista de miembros y la tarjeta; el tema (degradé de dos colores)
//    y el banner en la tarjeta de perfil.
//  - "Editar perfil" es uno solo, se abra desde donde se abra (el menu de abajo a
//    la izquierda, la tarjeta, la lista): el de Haven rearmado como el de Discord,
//    con las opciones a la izquierda, la vista previa en vivo al medio y lo que en
//    CV Chat es gratis a la derecha. Usa las mismas piezas de Haven (foto, marco,
//    forma, biografia, cumpleaños, animaciones, grupos) para guardarlas como
//    siempre; el estilo, el tema y el banner los guarda perfil.js.
//  - Las "Personas" de Haven quedan solo para los administradores.
(function () {
  'use strict';
  const storage = (fn) => { try { return fn(); } catch { return null; } };
  const token = () => storage(() => localStorage.getItem('haven_token'));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const okColor = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  const okUrl = b => typeof b === 'string' && /^\/uploads\/puente-banners\/[\w.-]+$/.test(b);
  const FONTS = [
    ['normal', 'Normal', "inherit"],
    ['redondeada', 'Redondeada', "'PuenteRedondeada', sans-serif"],
    ['manuscrita', 'Manuscrita', "'PuenteManuscrita', cursive"],
    ['moderna', 'Moderna', "'PuenteModerna', sans-serif"],
    ['medieval', 'Medieval', "'PuenteMedieval', serif"],
    ['pixel', 'Pixel', "'VT323', monospace"],
    ['terror', 'Terror', "'PuenteTerror', cursive"],
    ['angosta', 'Angosta', "'PuenteAngosta', sans-serif"],
  ];
  const fontCss = k => (FONTS.find(f => f[0] === k) || FONTS[0])[2];
  let map = {};

  // ── Como se ve en todos lados ──
  const style = el('style'); style.id = 'puente-colores';
  document.head.appendChild(style);
  function nameRules(sel, v) {
    const r = [];
    if (v.f && v.f !== 'normal') r.push(`font-family: ${fontCss(v.f)} !important;` + (v.f === 'pixel' ? ' font-size: 1.12em;' : '') + (v.f === 'angosta' ? ' letter-spacing: .02em;' : ''));
    if (okColor(v.c) && okColor(v.c2)) r.push(`background: linear-gradient(90deg, ${v.c}, ${v.c2}) !important; -webkit-background-clip: text !important; background-clip: text !important; color: transparent !important; -webkit-text-fill-color: transparent !important;`);
    else if (okColor(v.c)) r.push(`color: ${v.c} !important;`);
    return r.length ? `${sel} { ${r.join(' ')} }` : '';
  }
  function paintColors() {
    const rules = [];
    for (const [id, v] of Object.entries(map)) {
      if (!/^\d+$/.test(id)) continue;
      rules.push(nameRules(`.message[data-user-id="${id}"] .message-author, .thread-message[data-user-id="${id}"] .thread-msg-author, .user-item[data-user-id="${id}"] .user-item-name, #profile-popup[data-puente-uid="${id}"] .profile-popup-displayname`, v));
    }
    style.textContent = rules.filter(Boolean).join('\n');
  }
  function paintPopup(popup, id) {
    if (!popup) return;
    popup.dataset.puenteUid = String(id);
    const v = map[id] || {};
    const banner = popup.querySelector('.profile-popup-banner');
    const themed = okColor(v.t1) && okColor(v.t2);
    popup.classList.toggle('puente-tema', themed);
    if (themed) popup.style.setProperty('--pt', `linear-gradient(180deg, ${v.t1}, ${v.t2})`);
    if (banner) {
      if (okUrl(v.b)) { banner.style.background = `#202024 center / cover no-repeat url("${v.b}")`; banner.classList.add('puente-con-banner'); }
      else if (themed) banner.style.background = v.t1;
    }
  }
  async function load() {
    const d = await fetch('/puente/api/perfil/todos', { headers: { Authorization: 'Bearer ' + token() } }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (d) { map = d; paintColors(); }
  }

  // ── El editor ──
  const PALETTE = ['#f23f43', '#f47b67', '#f0b232', '#fee75c', '#57f287', '#23a55a', '#1abc9c', '#00a8fc', '#5865f2', '#9b59b6', '#eb459e', '#ff73fa', '#e67e22', '#99aab5', '#ffffff'];
  const THEMES = [['#5865f2', '#eb459e'], ['#1abc9c', '#2c3e50'], ['#f0b232', '#e74c3c'], ['#0b1d3a', '#3a7bd5'], ['#3b0a45', '#ff4f9a'], ['#2d3436', '#636e72'], ['#00a8fc', '#57f287'], ['#7b2ff7', '#f107a3']];
  let st = null, built = false, refs = {};

  function section(title, hint) {
    const s = el('section', 'pep-sec');
    s.appendChild(el('h4', 'pep-titulo', title));
    if (hint) s.appendChild(el('p', 'pep-ayuda', hint));
    return s;
  }
  function relabel(btnId, text) { const b = document.getElementById(btnId); if (b) b.textContent = text; }

  function preview() {
    const app = window.app, me = app && app.user;
    if (!me || !refs.card) return;
    const name = (document.getElementById('rename-input') || {}).value || me.displayName || me.username;
    refs.pName.textContent = name;
    refs.pUser.textContent = '@' + me.username;
    const bio = ((document.getElementById('edit-profile-bio') || {}).value || '').trim();
    refs.pBio.textContent = bio || 'Contá algo de vos en "Sobre mí".';
    refs.pBio.classList.toggle('vacio', !bio);
    // Nombre con su estilo
    refs.pName.removeAttribute('style');
    const v = { c: st.color, c2: st.mode === 'degrade' ? st.color2 : null, f: st.fuente };
    if (st.mode === 'sin') { v.c = null; v.c2 = null; }
    if (v.f && v.f !== 'normal') refs.pName.style.fontFamily = fontCss(v.f).replace(/ !important/, '');
    if (okColor(v.c) && okColor(v.c2)) Object.assign(refs.pName.style, { background: `linear-gradient(90deg, ${v.c}, ${v.c2})`, webkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', webkitTextFillColor: 'transparent' });
    else if (okColor(v.c)) refs.pName.style.color = v.c;
    // Tema y banner
    const themed = okColor(st.tema1) && okColor(st.tema2);
    refs.card.style.background = themed ? `linear-gradient(180deg, ${st.tema1}, ${st.tema2})` : '';
    refs.card.classList.toggle('con-tema', themed);
    refs.pBanner.style.background = okUrl(st.banner) ? `#202024 center / cover no-repeat url("${st.banner}")` : themed ? st.tema1 : '';
    // Foto: la misma que muestra el editor de Haven
    const shape = (document.querySelector('#avatar-shape-picker .avatar-shape-btn.active') || {}).dataset?.shape || 'circle';
    refs.pAvatar.className = 'pep-t-avatar avatar-' + (/^[a-z]+$/.test(shape) ? shape : 'circle');
    const src = avatarSrc();
    refs.pAvatar.textContent = '';
    if (src) { const i = el('img'); i.src = src; i.alt = ''; refs.pAvatar.appendChild(i); }
    else refs.pAvatar.textContent = (name || '?').trim().charAt(0).toUpperCase();
    // Botones elegidos
    refs.fonts.querySelectorAll('button').forEach(b => b.classList.toggle('activo', b.dataset.f === (st.fuente || 'normal')));
    refs.modes.querySelectorAll('button').forEach(b => b.classList.toggle('activo', b.dataset.m === st.mode));
    refs.colorRow.hidden = st.mode === 'sin';
    refs.c2.hidden = st.mode !== 'degrade';
    refs.c1.value = st.color || '#5865f2'; refs.c2.value = st.color2 || '#eb459e';
    refs.t1.value = st.tema1 || '#5865f2'; refs.t2.value = st.tema2 || '#eb459e';
    refs.themeNone.classList.toggle('activo', !themed);
    refs.bannerRm.hidden = !okUrl(st.banner);
    refs.fonts.querySelectorAll('button span').forEach(s => { s.textContent = name; });
  }
  function avatarSrc() {
    const p = document.getElementById('avatar-upload-preview');
    const img = p && p.querySelector('img');
    if (img && img.src) return img.src;
    const bg = p ? getComputedStyle(p).backgroundImage : '';
    const m = /url\("?(.*?)"?\)/.exec(bg || '');
    if (m) return m[1];
    const app = window.app;
    return app && app.user && app.user.avatar ? app.user.avatar : null;
  }

  function build(modal) {
    const box = modal.querySelector('.modal');
    if (!box || built) return;
    built = true;
    const app = window.app;
    const $ = (id) => document.getElementById(id);
    box.classList.add('pep-modal');
    modal.classList.add('pep-overlay');
    const h3 = box.querySelector('h3'); if (h3) h3.textContent = 'Editar perfil';

    const grid = el('div', 'pep-grid');
    const left = el('div', 'pep-opciones'), mid = el('div', 'pep-medio'), right = el('aside', 'pep-beneficios');
    grid.append(left, mid, right);

    // Nombre
    const nameGroup = $('rename-input')?.closest('.form-group');
    box.querySelector('.modal-desc')?.remove();
    let s = section('Nombre para mostrar', 'Cualquier nombre de hasta 32 caracteres.');
    if (nameGroup) { nameGroup.querySelector('label')?.remove(); s.appendChild(nameGroup); }
    left.appendChild(s);

    // Estilo del nombre
    s = section('Estilo del nombre', 'Fuente y color, como el de Nitro.');
    const fonts = el('div', 'pep-fuentes');
    for (const [k, label, css] of FONTS) {
      const b = el('button', 'pep-fuente'); b.type = 'button'; b.dataset.f = k; b.title = label;
      const sample = el('span'); sample.style.fontFamily = css; b.append(sample, el('small', null, label));
      b.addEventListener('click', () => { st.fuente = k === 'normal' ? null : k; preview(); });
      fonts.appendChild(b);
    }
    const modes = el('div', 'pep-modos');
    for (const [m, label] of [['sin', 'Sin color'], ['solido', 'Color'], ['degrade', 'Degradé']]) {
      const b = el('button', null, label); b.type = 'button'; b.dataset.m = m;
      b.addEventListener('click', () => { st.mode = m; if (m !== 'sin' && !st.color) st.color = '#5865f2'; if (m === 'degrade' && !st.color2) st.color2 = '#eb459e'; preview(); });
      modes.appendChild(b);
    }
    const colorRow = el('div', 'pep-colores');
    const c1 = el('input'); c1.type = 'color'; c1.title = 'Color'; c1.addEventListener('input', () => { st.color = c1.value.toLowerCase(); preview(); });
    const c2 = el('input'); c2.type = 'color'; c2.title = 'Segundo color'; c2.addEventListener('input', () => { st.color2 = c2.value.toLowerCase(); preview(); });
    const sw = el('div', 'pep-muestras');
    for (const c of PALETTE) {
      const b = el('button', 'pep-muestra'); b.type = 'button'; b.style.background = c; b.title = c;
      b.addEventListener('click', () => { st.color = c; preview(); });
      sw.appendChild(b);
    }
    colorRow.append(c1, c2, sw);
    s.append(fonts, modes, colorRow);
    left.appendChild(s);

    // Avatar, forma y decoracion
    s = section('Avatar', 'JPG, PNG, WebP o GIF animado.');
    const avatarRow = $('avatar-upload-btn')?.closest('.avatar-upload-row');
    if (avatarRow) {
      const notes = [];
      for (let n = avatarRow.nextElementSibling; n && n.tagName === 'SMALL'; n = n.nextElementSibling) notes.push(n);
      s.appendChild(avatarRow);
      notes.filter(n => n.id === 'avatar-edit-note').forEach(n => s.appendChild(n));
      notes.filter(n => n.id !== 'avatar-edit-note').forEach(n => n.remove());
    }
    const shape = $('avatar-shape-picker');
    if (shape) {
      s.appendChild(el('h5', 'pep-sub', 'Forma')); s.appendChild(shape);
      shape.addEventListener('click', () => setTimeout(preview, 0)); // Haven marca la elegida y despues se ve en la vista previa
    }
    left.appendChild(s);

    s = section('Decoración del avatar', 'Una imagen (PNG con transparencia o GIF) que rodea tu foto.');
    const borderRow = $('border-upload-btn')?.closest('.avatar-upload-row');
    if (borderRow) {
      for (let n = borderRow.nextElementSibling; n && n.tagName === 'SMALL'; n = borderRow.nextElementSibling) n.remove();
      s.appendChild(borderRow);
    }
    left.appendChild(s);

    // Banner
    s = section('Banner del perfil', 'Una imagen o un GIF arriba de tu tarjeta.');
    const brow = el('div', 'pep-fila');
    const file = el('input'); file.type = 'file'; file.accept = 'image/png,image/jpeg,image/webp,image/gif'; file.hidden = true;
    const up = el('button', 'pep-boton', 'Cambiar banner'); up.type = 'button';
    const rm = el('button', 'pep-boton gris', 'Quitar'); rm.type = 'button';
    const note = el('p', 'pep-nota', '');
    const say = (t, bad) => { note.textContent = t; note.classList.toggle('mal', !!bad); };
    up.addEventListener('click', () => file.click());
    file.addEventListener('change', () => {
      const f = file.files && file.files[0];
      file.value = '';
      if (!f) return;
      if (f.size > 6 * 1024 * 1024) { say('La imagen es muy pesada (hasta 6 MB).', true); return; }
      const rd = new FileReader();
      rd.onload = async () => {
        up.disabled = true; say('Subiendo…');
        const r = await fetch('/puente/api/perfil/banner', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ imagen: rd.result }) }).catch(() => null);
        const d = r ? await r.json().catch(() => ({})) : {};
        up.disabled = false;
        if (!r || !r.ok) { say(d.error || 'No se pudo subir. Probá de nuevo.', true); return; }
        st.banner = d.banner; map[app.user.id] = { ...(map[app.user.id] || {}), b: d.banner }; say(''); preview();
      };
      rd.readAsDataURL(f);
    });
    rm.addEventListener('click', async () => {
      const r = await fetch('/puente/api/perfil/banner', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ quitar: true }) }).catch(() => null);
      if (r && r.ok) { st.banner = null; if (map[app.user.id]) delete map[app.user.id].b; preview(); }
    });
    brow.append(up, rm, file);
    s.append(brow, note);
    left.appendChild(s);

    // Tema del perfil
    s = section('Tema del perfil', 'Un degradé de dos colores en toda tu tarjeta.');
    const trow = el('div', 'pep-colores');
    const t1 = el('input'); t1.type = 'color'; t1.title = 'Principal';
    const t2 = el('input'); t2.type = 'color'; t2.title = 'Acento';
    t1.addEventListener('input', () => { st.tema1 = t1.value.toLowerCase(); if (!st.tema2) st.tema2 = t2.value.toLowerCase(); preview(); });
    t2.addEventListener('input', () => { st.tema2 = t2.value.toLowerCase(); if (!st.tema1) st.tema1 = t1.value.toLowerCase(); preview(); });
    const tl = el('div', 'pep-etiquetas'); tl.append(el('span', null, 'Principal'), el('span', null, 'Acento'));
    const presets = el('div', 'pep-muestras');
    const themeNone = el('button', 'pep-sin-tema', 'Sin tema'); themeNone.type = 'button';
    themeNone.addEventListener('click', () => { st.tema1 = null; st.tema2 = null; preview(); });
    presets.appendChild(themeNone);
    for (const [a, b] of THEMES) {
      const bt = el('button', 'pep-muestra'); bt.type = 'button'; bt.style.background = `linear-gradient(180deg, ${a}, ${b})`;
      bt.addEventListener('click', () => { st.tema1 = a; st.tema2 = b; preview(); });
      presets.appendChild(bt);
    }
    trow.append(t1, t2);
    s.append(trow, tl, presets);
    left.appendChild(s);

    // Sobre mi, cumpleaños, animaciones
    const bioGroup = $('edit-profile-bio')?.closest('.form-group');
    if (bioGroup) { s = section('Sobre mí'); bioGroup.querySelector('label')?.remove(); bioGroup.querySelector('.muted-text')?.remove(); s.appendChild(bioGroup); left.appendChild(s); }
    const bday = $('edit-profile-birthday')?.closest('.form-group');
    if (bday) { s = section('Cumpleaños', 'Se elige una sola vez.'); bday.querySelector('label[for="edit-profile-birthday"]')?.remove(); s.appendChild(bday); left.appendChild(s); }
    const anim = $('animate-profile-select');
    if (anim) {
      s = section('Animaciones', 'Cuándo se mueven tu foto y tu decoración si son GIF.');
      const t = $('animate-learn-more-toggle'), b = $('animate-learn-more-body');
      s.appendChild(anim);
      if (t) s.appendChild(t);
      if (b) s.appendChild(b);
      left.appendChild(s);
    }
    // Lo que sobra del editor viejo (titulos sueltos) no se ve. Escondido y no sacado: desde Haven 4.31 ahi adentro
    // estan su banner y su tema, y al abrir el editor los busca (sin ellos tiraba un error y el nuestro no se
    // actualizaba desde la segunda vez, 1/12/2026)
    box.querySelector('.avatar-settings')?.classList.add('pep-fuera');

    // Mas opciones: grupos (y personas, solo admins)
    const more = el('details', 'pep-mas');
    more.appendChild(el('summary', null, 'Más opciones'));
    const groups = $('rename-modal-groups-section'); if (groups) more.appendChild(groups);
    const personas = box.querySelector('.personas-section');
    if (personas) { if (app && app.user && app.user.isAdmin) more.appendChild(personas); else personas.remove(); }
    left.appendChild(more);

    // Vista previa (al medio)
    const card = el('div', 'pep-tarjeta');
    const pBanner = el('div', 'pep-t-banner');
    const pAvatar = el('div', 'pep-t-avatar');
    const body = el('div', 'pep-t-cuerpo');
    const pName = el('div', 'pep-t-nombre'), pUser = el('div', 'pep-t-usuario');
    const pBioT = el('div', 'pep-t-titulo', 'Sobre mí'), pBio = el('div', 'pep-t-bio');
    body.append(pName, pUser, pBioT, pBio);
    card.append(pBanner, pAvatar, body);
    mid.append(el('div', 'pep-vista-titulo', 'Vista previa'), card);

    // Gratis en CV Chat (a la derecha)
    right.appendChild(el('h4', 'pep-titulo', 'Gratis en __PUENTE_APP__'));
    right.appendChild(el('p', 'pep-ayuda', 'Lo que en Discord se paga con Nitro, acá viene incluido.'));
    const tbl = el('div', 'pep-tabla');
    const row = (cells, head) => { const r = el('div', 'pep-tfila' + (head ? ' cabeza' : '')); cells.forEach((c, i) => r.appendChild(el('span', i ? 'pep-tcel' : 'pep-tnom', c))); tbl.appendChild(r); };
    row(['', 'Discord', 'Nitro', '__PUENTE_APP__'], true);
    for (const r of [
      ['Banner del perfil', '✕', '✓', '✓'], ['Tema del perfil', '✕', '✓', '✓'], ['Estilo del nombre', '✕', '✓', '✓'],
      ['Avatar animado (GIF)', '✕', '✓', '✓'], ['Decoración propia', '✕', '✕', '✓'], ['Archivos', '10 MB', '500 MB', '25 MB'],
      ['Emojis en todos lados', '✕', '✓', '✓'], ['Tu historia y medallas', '✕', '✕', '✓'],
    ]) row(r);
    right.appendChild(tbl);
    right.appendChild(el('p', 'pep-precio', 'Nitro cuesta unos US$ 10 por mes. Acá, nada.'));

    const actions = box.querySelector('.modal-actions');
    box.insertBefore(grid, actions);
    refs = { card, pBanner, pAvatar, pName, pUser, pBio, fonts, modes, colorRow, c1, c2, t1, t2, themeNone, bannerRm: rm };

    // Vista previa en vivo
    for (const id of ['rename-input', 'edit-profile-bio']) $(id)?.addEventListener('input', preview);
    const ap = $('avatar-upload-preview');
    if (ap) new MutationObserver(preview).observe(ap, { attributes: true, childList: true, subtree: true });

    // Guardar: el estilo y el tema van a perfil.js; lo demas lo guarda Haven
    $('save-rename-btn')?.addEventListener('click', () => saveStyle(), true);
  }

  async function saveStyle() {
    if (!st) return;
    const app = window.app;
    const body = {
      color: st.mode === 'sin' ? null : st.color, color2: st.mode === 'degrade' ? st.color2 : null,
      fuente: st.fuente || null, tema1: st.tema1 || null, tema2: st.tema2 || null,
    };
    const cur = map[app.user.id] || {};
    if (body.color === (cur.c || null) && body.color2 === (cur.c2 || null) && body.fuente === (cur.f || null) && body.tema1 === (cur.t1 || null) && body.tema2 === (cur.t2 || null)) return;
    const r = await fetch('/puente/api/perfil/estilo', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) { if (app._showToast) app._showToast(d.error || 'No se pudo guardar el estilo', 'error'); return; }
    map[app.user.id] = d.perfil || {};
    paintColors();
  }

  // Haven les vuelve a poner su texto al abrir: los nombres de los botones van cada vez
  function labels() {
    for (const [id, t] of [['avatar-upload-btn', 'Cambiar avatar'], ['avatar-crop-btn', 'Recortar'], ['avatar-remove-btn', 'Quitar'], ['border-upload-btn', 'Subir decoración'], ['border-crop-btn', 'Ajustar'], ['border-remove-btn', 'Quitar'], ['cancel-rename-btn', 'Cancelar'], ['save-rename-btn', 'Guardar cambios']]) relabel(id, t);
    const h = document.querySelector('#rename-modal .pep-modal > h3'); if (h) h.textContent = 'Editar perfil';
  }
  function openEditor(app) {
    const modal = document.getElementById('rename-modal');
    if (!modal) return;
    build(modal);
    labels();
    setTimeout(labels, 0);
    const v = map[app.user.id] || {};
    st = { color: v.c || null, color2: v.c2 || null, mode: v.c && v.c2 ? 'degrade' : v.c ? 'solido' : 'sin', fuente: v.f || null, tema1: v.t1 || null, tema2: v.t2 || null, banner: v.b || null };
    preview();
    const box = modal.querySelector('.pep-opciones'); if (box) box.scrollTop = 0;
    // CV Club (cvclub.js): sin la suscripcion se puede mirar todo, pero guardar un estilo, el banner o la forma no
    if (box) {
      const viejo = box.querySelector('.pep-club'); if (viejo) viejo.remove();
      fetch('/puente/api/cvclub', { headers: { Authorization: 'Bearer ' + token() } }).then((r) => (r.ok ? r.json() : null)).then((c) => {
        if (!c || c.activo || box.querySelector('.pep-club')) return;
        const a = el('div', 'pep-club');
        a.appendChild(el('b', '', '✨ Esto es de CV Club'));
        a.appendChild(el('p', '', `El color, degradé y fuente del nombre, el tema, el banner y la forma del avatar son de CV Club: ${c.precio} monedas por mes. Podés probar cómo queda; para que lo vean todos, sumate.`));
        const b = el('button', 'pep-club-btn', c.saldo >= c.precio ? `Sumarme a CV Club (${c.precio} monedas)` : `Te faltan ${c.precio - c.saldo} monedas`);
        b.type = 'button'; b.disabled = c.saldo < c.precio;
        b.addEventListener('click', () => {
          b.disabled = true;
          fetch('/puente/api/cvclub/pagar', { method: 'POST', headers: { Authorization: 'Bearer ' + token() } }).then((r) => r.json()).then((d) => {
            if (d && d.ok) { a.textContent = ''; a.appendChild(el('b', '', '✨ ¡Ya sos de CV Club! Guardá tu estilo.')); }
            else { b.textContent = (d && d.error) || 'No se pudo.'; }
          }).catch(() => { b.disabled = false; });
        });
        a.appendChild(b);
        // o solo el color del nombre, por una semana (cvclub.js, desde el 1/12/2026): solido, sin degradé ni fuente
        if (c.color) {
          const dia = (t) => new Date(t).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' });
          const pc = el('p', 'pep-club-color');
          a.appendChild(pc);
          if (c.color.hasta) pc.textContent = `🎨 Tu color se ve hasta el ${dia(c.color.hasta)}: elegí un color sólido y guardá.`;
          else {
            pc.textContent = `¿Solo el color del nombre? ${c.color.precio} monedas por ${c.color.dias} días (sólido, sin degradé ni fuente).`;
            const k = el('button', 'pep-club-btn pep-club-color-btn', c.saldo >= c.color.precio ? `Solo el color (${c.color.precio} monedas)` : `Te faltan ${c.color.precio - c.saldo} monedas`);
            k.type = 'button'; k.disabled = c.saldo < c.color.precio;
            k.addEventListener('click', () => {
              k.disabled = true;
              fetch('/puente/api/cvclub/color', { method: 'POST', headers: { Authorization: 'Bearer ' + token() } }).then((r) => r.json()).then((d) => {
                if (d && d.ok) { k.remove(); pc.textContent = `🎨 ¡Listo! Tu color se ve hasta el ${dia(d.color.hasta)}: elegí un color sólido y guardá.`; }
                else { k.textContent = (d && d.error) || 'No se pudo.'; }
              }).catch(() => { k.disabled = false; });
            });
            a.appendChild(k);
          }
        }
        box.insertBefore(a, box.firstChild);
      }).catch(() => {});
    }
  }
  window.puentePerfil = { open: () => { const app = window.app; if (app && app._openRenameModal) app._openRenameModal(); }, paintPopup };

  const css = el('style');
  css.textContent = `
    @font-face { font-family: 'PuenteRedondeada'; src: url('/puente/fuentes/fredoka.woff2') format('woff2'); font-display: swap; }
    @font-face { font-family: 'PuenteManuscrita'; src: url('/puente/fuentes/pacifico.woff2') format('woff2'); font-display: swap; }
    @font-face { font-family: 'PuenteModerna'; src: url('/puente/fuentes/orbitron.woff2') format('woff2'); font-display: swap; }
    @font-face { font-family: 'PuenteMedieval'; src: url('/puente/fuentes/medievalsharp.woff2') format('woff2'); font-display: swap; }
    @font-face { font-family: 'PuenteTerror'; src: url('/puente/fuentes/creepster.woff2') format('woff2'); font-display: swap; }
    @font-face { font-family: 'PuenteAngosta'; src: url('/puente/fuentes/bebas-neue.woff2') format('woff2'); font-display: swap; }
    html body #profile-popup.puente-tema.puente-tema { background: var(--pt) !important; border-color: transparent !important; }
    html body #profile-popup.puente-tema.puente-tema .profile-popup-body { background: rgba(17, 18, 20, .55); margin: 0 .5rem .5rem; border-radius: .5rem; }
    html body #profile-popup.puente-tema.puente-tema .profile-popup-avatar { border-color: transparent !important; }
    html body #profile-popup.puente-tema.puente-tema .profile-popup-status-dot { border-color: transparent !important; }

    #rename-modal .pep-club { margin: 1rem 0 .25rem; padding: .875rem 1rem; border-radius: .75rem; background: linear-gradient(135deg, rgba(224, 168, 58, .16), rgba(120, 80, 220, .14)); border: 1px solid rgba(224, 168, 58, .35); color: #f2f3f5; }
    #rename-modal .pep-club p { margin: .375rem 0 .625rem; font-size: .8125rem; color: #c9ccd1; line-height: 1.4; }
    #rename-modal .pep-club-btn { border: 0; border-radius: .5rem; padding: .5rem .875rem; background: #e0a83a; color: #2a1d05; font: inherit; font-weight: 700; cursor: pointer; }
    #rename-modal .pep-club-btn:disabled { background: #3a3940; color: #949ba4; cursor: default; }
    #rename-modal .pep-club-color { margin-top: .875rem !important; }
    #rename-modal .pep-club-color-btn { background: transparent; color: #e0a83a; box-shadow: inset 0 0 0 1px #e0a83a; }
    #rename-modal .pep-club-color-btn:disabled { box-shadow: none; }
    #rename-modal .pep-fuera { display: none !important; }
    #rename-modal.pep-overlay { align-items: center; justify-content: center; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; background: rgba(0, 0, 0, .78) !important; }
    #rename-modal .pep-modal { contain: layout paint; }
    #rename-modal .pep-opciones, #rename-modal .pep-beneficios, #rename-modal .pep-medio { overscroll-behavior: contain; }
    #rename-modal .pep-modal { position: relative; width: min(72rem, calc(100vw - 32px)); max-width: none; height: min(52rem, calc(100vh - 32px)); max-height: none; display: flex; flex-direction: column; padding: 0; overflow: hidden; background: #1a1a1e; border: 1px solid #2a2a30; border-radius: 1rem; }
    #rename-modal .pep-modal > h3 { margin: 0; padding: 1.125rem 1.5rem; font-size: 1.25rem; border-bottom: 1px solid #26262b; }
    #rename-modal .pep-cerrar { position: absolute; top: .75rem; right: 1rem; z-index: 2; width: 2.25rem; height: 2.25rem; border: 0; border-radius: 50%; background: #2b2a30; color: #dbdee1; font-size: 1.5rem; line-height: 1; cursor: pointer; }
    #rename-modal .pep-cerrar:hover { background: #3a3940; color: #fff; }
    #rename-modal .pep-grid { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(18rem, 1fr) minmax(19rem, 22rem) minmax(18rem, 21rem); }
    #rename-modal .pep-opciones { overflow-y: auto; padding: .5rem 1.5rem 1.5rem; border-right: 1px solid #26262b; scrollbar-width: thin; }
    #rename-modal .pep-medio { overflow-y: auto; padding: 1.5rem; background: #141417; display: flex; flex-direction: column; align-items: center; }
    #rename-modal .pep-beneficios { overflow-y: auto; padding: 1.25rem; border-left: 1px solid #26262b; }
    #rename-modal .pep-sec { padding: 1rem 0; border-bottom: 1px solid #26262b; }
    #rename-modal .pep-titulo { margin: 0 0 .25rem; font-size: .75rem; font-weight: 700; text-transform: uppercase; letter-spacing: .02em; color: #b5bac1; }
    #rename-modal .pep-ayuda { margin: 0 0 .625rem; font-size: .8125rem; color: #80848e; }
    #rename-modal .pep-sub { margin: .75rem 0 .375rem; font-size: .75rem; color: #b5bac1; font-weight: 600; }
    #rename-modal .pep-sec .form-group { margin: 0 !important; }
    #rename-modal .pep-sec input[type="text"], #rename-modal .pep-sec textarea, #rename-modal .pep-sec input[type="date"], #rename-modal .pep-sec select { width: 100%; box-sizing: border-box; background: #121214; border: 1px solid #2e2d32; border-radius: .5rem; color: #dbdee1; padding: .625rem .75rem; font: inherit; }
    #rename-modal .pep-fuentes { display: grid; grid-template-columns: repeat(4, 1fr); gap: .375rem; margin-bottom: .625rem; }
    #rename-modal .pep-fuente { display: flex; flex-direction: column; align-items: center; gap: .125rem; min-width: 0; padding: .5rem .25rem; border: 2px solid transparent; border-radius: .5rem; background: #232228; color: #f2f3f5; cursor: pointer; }
    #rename-modal .pep-fuente span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 1rem; }
    #rename-modal .pep-fuente small { font-size: .6875rem; color: #949ba4; }
    #rename-modal .pep-fuente.activo, #rename-modal .pep-modos button.activo, #rename-modal .pep-sin-tema.activo { border-color: #5865f2; background: #2c2d4a; }
    #rename-modal .pep-modos { display: flex; gap: .375rem; margin-bottom: .625rem; }
    #rename-modal .pep-modos button, #rename-modal .pep-sin-tema { flex: 1 1 0; min-height: 2.25rem; border: 2px solid transparent; border-radius: .5rem; background: #232228; color: #dbdee1; font: inherit; font-size: .875rem; cursor: pointer; }
    #rename-modal .pep-sin-tema { flex: 0 0 auto; padding: 0 .75rem; }
    #rename-modal .pep-colores { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
    #rename-modal .pep-colores[hidden] { display: none; }
    #rename-modal .pep-colores input[type="color"] { width: 3rem; height: 2.25rem; padding: 0; border: 1px solid #2e2d32; border-radius: .5rem; background: none; cursor: pointer; }
    #rename-modal .pep-colores input[hidden] { display: none; }
    #rename-modal .pep-muestras { display: flex; flex-wrap: wrap; gap: .375rem; margin-top: .5rem; width: 100%; }
    #rename-modal .pep-muestra { width: 1.75rem; height: 1.75rem; padding: 0; border: 2px solid #1a1a1e; border-radius: 50%; cursor: pointer; box-shadow: 0 0 0 1px #3a3940; }
    #rename-modal .pep-etiquetas { display: flex; gap: .5rem; margin-top: .25rem; font-size: .6875rem; color: #949ba4; }
    #rename-modal .pep-etiquetas span { width: 3rem; text-align: center; }
    #rename-modal .pep-fila { display: flex; gap: .5rem; flex-wrap: wrap; }
    #rename-modal .pep-boton, #rename-modal .avatar-upload-row .btn-sm { min-height: 2.25rem; padding: 0 .875rem; border: 0; border-radius: .5rem; background: #5865f2; color: #fff; font: inherit; font-size: .875rem; font-weight: 600; cursor: pointer; }
    #rename-modal .pep-boton.gris, #rename-modal .avatar-upload-row .btn-sm:not(:first-of-type) { background: #3a3940; }
    #rename-modal .pep-boton[hidden] { display: none; }
    #rename-modal .pep-nota { min-height: 1em; margin: .375rem 0 0; font-size: .8125rem; color: #7fd6a2; }
    #rename-modal .pep-nota.mal { color: #f0c36a; }
    #rename-modal .avatar-upload-row { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
    #rename-modal .pep-mas { margin-top: 1rem; }
    #rename-modal .pep-mas summary { cursor: pointer; font-size: .875rem; font-weight: 600; color: #b5bac1; padding: .5rem 0; }
    #rename-modal .pep-vista-titulo { align-self: stretch; font-size: .75rem; font-weight: 700; text-transform: uppercase; color: #b5bac1; margin-bottom: .75rem; }
    #rename-modal .pep-tarjeta { width: 100%; max-width: 21rem; border-radius: .875rem; overflow: hidden; background: #232428; box-shadow: 0 8px 24px rgba(0,0,0,.35); position: relative; }
    #rename-modal .pep-t-banner { height: 7.5rem; background: #5865f2; }
    #rename-modal .pep-t-avatar { position: absolute; top: 4.5rem; left: 1rem; width: 5.5rem; height: 5.5rem; border-radius: 50%; border: .375rem solid #232428; background: #5865f2; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 2rem; font-weight: 800; overflow: hidden; }
    #rename-modal .pep-tarjeta.con-tema .pep-t-avatar { border-color: transparent; }
    #rename-modal .pep-t-avatar img { width: 100%; height: 100%; object-fit: cover; }
    #rename-modal .pep-t-cuerpo { margin: 3.25rem .5rem .5rem; padding: .875rem 1rem 1rem; border-radius: .625rem; background: rgba(17,18,20,.55); }
    #rename-modal .pep-t-nombre { font-size: 1.375rem; font-weight: 800; color: #f2f3f5; overflow-wrap: anywhere; display: inline-block; }
    #rename-modal .pep-t-usuario { font-size: .875rem; color: #b5bac1; margin-bottom: .75rem; }
    #rename-modal .pep-t-titulo { font-size: .75rem; font-weight: 700; color: #dbdee1; margin-bottom: .25rem; }
    #rename-modal .pep-t-bio { font-size: .875rem; color: #dbdee1; white-space: pre-wrap; overflow-wrap: anywhere; }
    #rename-modal .pep-t-bio.vacio { color: #80848e; font-style: italic; }
    #rename-modal .pep-tabla { display: flex; flex-direction: column; border-radius: .625rem; overflow: hidden; border: 1px solid #2a2a30; margin-top: .5rem; }
    #rename-modal .pep-tfila { display: grid; grid-template-columns: minmax(0, 1fr) 2.75rem 2.75rem 3.5rem; align-items: center; gap: .25rem; padding: .5rem .625rem; font-size: .8125rem; border-top: 1px solid #26262b; }
    #rename-modal .pep-tfila.cabeza { border-top: 0; background: #232228; font-weight: 700; color: #b5bac1; font-size: .6875rem; text-transform: uppercase; }
    #rename-modal .pep-tcel { text-align: center; color: #949ba4; }
    #rename-modal .pep-tfila:not(.cabeza) .pep-tcel:last-child { color: #57f287; font-weight: 700; }
    #rename-modal .pep-tfila.cabeza .pep-tcel:last-child { color: #c9cdfb; }
    #rename-modal .pep-precio { margin: .875rem 0 0; font-size: .8125rem; color: #b5bac1; }
    #rename-modal .pep-modal > .modal-actions { flex: 0 0 auto; margin: 0; padding: .875rem 1.5rem; border-top: 1px solid #26262b; background: #1a1a1e; display: flex; gap: .5rem; align-items: center; }
    #rename-modal .pep-modal > .modal-actions .btn-sm { min-height: 2.5rem; padding: 0 1.25rem; border-radius: .5rem; font-weight: 600; }
    @media (max-width: 1100px) { #rename-modal .pep-grid { grid-template-columns: 1fr minmax(18rem, 21rem); } #rename-modal .pep-beneficios { grid-column: 1 / -1; border-left: 0; border-top: 1px solid #26262b; } }
    @media (max-width: 768px) {
      #rename-modal .pep-modal { width: 100vw; height: 100%; border-radius: 0; border: 0; }
      #rename-modal .pep-grid { display: flex; flex-direction: column; overflow-y: auto; }
      #rename-modal .pep-medio { order: -1; flex: 0 0 auto; padding: 1rem; overflow: visible; }
      #rename-modal .pep-opciones { overflow: visible; border-right: 0; padding: 0 1rem 1rem; }
      #rename-modal .pep-beneficios { overflow: visible; border-left: 0; border-top: 1px solid #26262b; padding: 1rem; }
      #rename-modal .pep-fuentes { grid-template-columns: repeat(4, 1fr); }
      #rename-modal .pep-modal > .modal-actions { padding-bottom: calc(.875rem + env(safe-area-inset-bottom, 0px)); }
    }`;
  document.head.appendChild(css);

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || !app.socket || !token() || typeof app._openRenameModal !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    load();
    setInterval(load, 10 * 60 * 1000);
    app.socket.on('puente-perfil', (d) => {
      if (!d || !Number.isInteger(d.id)) return;
      const v = {};
      for (const k of ['c', 'c2', 't1', 't2']) if (okColor(d[k])) v[k] = d[k];
      if (typeof d.f === 'string') v.f = d.f;
      if (okUrl(d.b)) v.b = d.b;
      if (Object.keys(v).length) map[d.id] = v; else delete map[d.id];
      paintColors();
    });
    // Un solo "Editar perfil", se abra desde donde se abra
    const open = app._openRenameModal;
    app._openRenameModal = function (...a) {
      // Si a Haven le falla algo al abrirlo, el editor de CV Chat igual se arma y se pone al dia
      let r;
      try { r = open.apply(this, a); } catch (err) { console.warn('[puente] editor de perfil (Haven):', err); }
      try { openEditor(this); } catch (err) { console.warn('[puente] editor de perfil:', err); }
      return r;
    };
  })();
})();

// Boton "atras" del celular, como en la app de Discord para Android:
//  1. si hay algo abierto encima (menu de un mensaje, perfil, emojis/GIFs, una
//     imagen, una ventana, el panel de miembros...), lo cierra;
//  2. si estas en un hilo, vuelve al canal;
//  3. si estas en un chat, abre la lista de canales;
//  4. y recien desde la lista de canales, sale de la app.
// En la app instalada (y en el navegador) el boton atras es el historial: se
// deja una entrada "de mas" mientras haya algo que deshacer y se la usa al
// apretar atras. Con la app nativa de Haven (Capacitor) se engancha su manejo.
(function () {
  'use strict';
  const mobile = () => matchMedia('(max-width: 768px)').matches;
  const shown = (el) => !!(el && el.isConnected && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length);
  const byId = (id) => document.getElementById(id);
  const body = () => byId('app-body');
  const drawerOpen = () => !!(body() && body().classList.contains('mobile-sidebar-open'));
  const rightOpen = () => !!(body() && body().classList.contains('mobile-right-open'));
  // Al cerrar del todo el foro, Juegos o el Marketplace (se abren desde el panel de canales): de vuelta ahi
  const alCanales = () => { if (mobile() && !drawerOpen()) byId('mobile-menu-btn')?.click(); };

  // Lo que se puede cerrar, de lo mas "arriba" a lo mas "abajo": [esta abierto, cerrarlo]
  const LAYERS = [
    [() => byId('puente-medalla-globo'), () => byId('puente-medalla-globo').remove()],
    [() => document.querySelector('.puente-hoja-fondo'), () => window.puenteClub && window.puenteClub.cerrar()], // la Guia, El club hoy
    [() => byId('puente-who-sheet'), () => { byId('puente-who-sheet')?.remove(); byId('puente-who-backdrop')?.remove(); }], // quien reacciono
    [() => shown(byId('image-lightbox')), (app) => app._closeLightbox ? app._closeLightbox() : (byId('image-lightbox').style.display = 'none')],
    [() => byId('puente-tema-hoja'), () => { byId('puente-tema-hoja')?.remove(); byId('puente-tema-fondo')?.remove(); }],
    [() => byId('puente-perfil-capa'), () => byId('puente-perfil-capa').remove()],
    [() => byId('puente-invitar-capa'), () => byId('puente-invitar-capa').remove()],
    [() => byId('puente-historia-capa'), () => byId('puente-historia-capa').remove()],
    [() => byId('puente-vincular-capa'), () => byId('puente-vincular-capa').querySelector('.pv-luego')?.click()],
    [() => window.puenteAdjuntar && window.puenteAdjuntar.abierto(), () => window.puenteAdjuntar.cerrar()],
    [() => window.puenteJuegos && window.puenteJuegos.abierto() && !shown(byId('profile-popup')), () => { window.puenteJuegos.atras(); if (!window.puenteJuegos.abierto()) alCanales(); }],
    [() => window.puenteMercado && window.puenteMercado.abierto() && !shown(byId('profile-popup')) && !shown(byId('image-lightbox')), () => { window.puenteMercado.atras(); if (!window.puenteMercado.abierto()) alCanales(); }],
    [() => window.puenteForo && window.puenteForo.abierto() && !shown(byId('profile-popup')), () => { window.puenteForo.cerrar(); alCanales(); }],
    [() => window.puenteLupa && window.puenteLupa.abierta() && !shown(byId('profile-popup')), () => window.puenteLupa.cerrar()],
    [() => shown(byId('message-context-menu')), (app) => app._hideMessageContextMenu && app._hideMessageContextMenu()],
    [() => shown(byId('user-context-menu')), (app) => app._hideUserContextMenu && app._hideUserContextMenu()],
    [() => shown(byId('profile-popup')), (app) => app._closeProfilePopup && app._closeProfilePopup()],
    // (las hojas de GIFs y de emojis del celular: se reconocen tambien por su fondo oscuro, y si Haven no las
    // cierra del todo, se esconden igual; si no, atras abria los canales y la hoja quedaba encima)
    [() => shown(byId('gif-picker')) || !!byId('puente-gif-backdrop'), (app) => {
      const g = byId('gif-picker');
      if (shown(g)) { if (app._closeGifPicker) app._closeGifPicker(); else g.style.display = 'none'; }
      if (shown(g)) g.style.display = 'none';
      byId('puente-gif-backdrop')?.remove();
    }],
    [() => shown(byId('emoji-picker')) || !!byId('puente-emoji-backdrop'), (app) => {
      const p = byId('emoji-picker');
      if (shown(p) && app._toggleEmojiPicker) app._toggleEmojiPicker();
      if (shown(p)) p.style.display = 'none';
      byId('puente-emoji-backdrop')?.remove();
    }],
    [() => window.puenteAjustes && window.puenteAjustes.enDetalle(), () => window.puenteAjustes.volver()], // configuracion: de una categoria a la lista
    [() => [...document.querySelectorAll('.modal-overlay')].find(shown), () => { const m = [...document.querySelectorAll('.modal-overlay')].find(shown); if (m) m.style.display = 'none'; }],
    [() => shown(byId('search-panel')), () => { byId('search-panel').style.display = 'none'; }],
    [() => byId('puente-miembros'), () => byId('puente-miembros').querySelector('.pm-cerrar')?.click()],
    [() => rightOpen(), (app) => app._closeMobilePanels && app._closeMobilePanels()],
    [() => shown(byId('thread-panel')) && !drawerOpen(), (app) => app._closeThread && app._closeThread()],
  ];
  // La pagina "Miembros" del celular maneja su propio atras (aviso.js, mas arriba)
  const membersPage = () => !!byId('puente-miembros');

  function topLayer() { for (const l of LAYERS) { try { if (l[0]()) return l; } catch { /* sigue */ } } return null; }

  // Un paso de "atras". Devuelve true si hizo algo (y la app no se tiene que cerrar).
  function step(app) {
    const l = topLayer();
    if (l) { try { l[1](app); } catch (err) { console.warn('[puente] atras:', err); } return true; }
    if (!drawerOpen()) { const b = byId('mobile-menu-btn'); if (b) { b.click(); return true; } }
    return false; // en la lista de canales: salir
  }

  // Hay algo que deshacer con atras (en la lista de canales, sin nada abierto, atras sale)
  const shouldArm = () => mobile() && (!!topLayer() || !drawerOpen());
  const onBack = () => { const app = window.app; if (app && mobile()) step(app); setTimeout(arm, 0); };

  // ── Android (Chrome y la app instalada): CloseWatcher ──
  // Es la forma de Chrome para el boton atras. Con el historial no alcanza: Chrome
  // saltea las entradas que una pagina agrega sin que la persona haya tocado nada,
  // asi que al abrir la app (con un chat ya abierto) atras la cerraba de una.
  // Un CloseWatcher si recibe ese primer atras; los siguientes se arman con cada
  // toque, como pide Chrome.
  const hasWatcher = typeof window.CloseWatcher === 'function';
  let watcher = null;
  function armWatcher() {
    if (!shouldArm()) { if (watcher) { const w = watcher; watcher = null; w.onclose = null; try { w.destroy(); } catch { /* ya no estaba */ } } return; }
    if (watcher) return;
    try {
      const w = new CloseWatcher();
      w.onclose = () => { if (watcher === w) watcher = null; onBack(); };
      watcher = w;
    } catch { /* sin permiso para otro todavia: se arma con el proximo toque */ }
  }

  // ── Otros navegadores (y Safari con el gesto de volver): el historial ──
  let armed = false;
  function armHistory() {
    if (armed || !shouldArm() || membersPage()) return;
    // Sin un toque antes, Chrome ignora la entrada: se espera al primero
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try { history.pushState({ puenteAtras: 1 }, ''); armed = true; } catch { /* sin historial */ }
  }
  if (!hasWatcher) {
    addEventListener('popstate', (e) => {
      if (e.state && e.state.puenteAtras) return; // se cerro algo de mas arriba (p. ej. "Miembros"): seguimos armados
      if (!armed) return;
      armed = false;
      onBack();
    });
  }
  const arm = () => (hasWatcher ? armWatcher() : armHistory());

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || !body() || typeof app.switchChannel !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    // App nativa de Haven: su atras pasa por aca (sin historial)
    if (typeof app._handleMobileBack === 'function') {
      const native = app._handleMobileBack;
      app._handleMobileBack = function (...a) {
        if (step(this)) return;
        return native.apply(this, a); // nada que hacer: que la app se cierre
      };
    }
    // Armar cada vez que cambia algo (se abre o cierra un panel, una hoja, una ventana)
    let pending = false;
    const later = () => { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; arm(); }); };
    new MutationObserver(later).observe(body(), { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(later).observe(document.body, { childList: true, subtree: false, attributes: true, attributeFilter: ['style', 'class'] });
    // (lo que abre un toque puede tardar en aparecer: se vuelve a mirar, mientras dure el permiso del toque)
    const despues = () => { setTimeout(arm, 50); setTimeout(arm, 400); setTimeout(arm, 1500); };
    document.addEventListener('click', despues, true);
    document.addEventListener('pointerdown', despues, true);
    arm();
  })();
})();

// Celular: en un hilo, deslizar hacia la derecha vuelve al canal (como en la app
// de Discord para iPhone, donde no hay boton atras). El hilo sigue al dedo; al
// soltar se cierra si se deslizo bastante o rapido, y si no vuelve a su lugar.
(function () {
  'use strict';
  const SKIP = 'input, textarea, select, [contenteditable="true"], video, audio, pre, table, .gif-picker, .emoji-picker, [role="slider"]';
  const LOCK_PX = 10, CLOSE_PX = 90, FLICK = 0.45;
  let g = null;
  const panel = () => document.getElementById('thread-panel');
  const sideways = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { if (n.scrollWidth > n.clientWidth + 2) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll') return true; } } return false; };

  document.addEventListener('touchstart', (e) => {
    g = null;
    const p = panel();
    if (e.touches.length !== 1 || window.innerWidth > 768 || !p || getComputedStyle(p).display === 'none') return;
    const t = e.target instanceof Element ? e.target : null;
    if (!t || !p.contains(t) || t.closest(SKIP) || sideways(t)) return;
    g = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), locked: false, dx: 0 };
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!g) return;
    const dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
    if (!g.locked) {
      if (Math.abs(dx) < LOCK_PX && Math.abs(dy) < LOCK_PX) return;
      if (Math.abs(dy) > Math.abs(dx) || dx < 0) { g = null; return; } // vertical o hacia la izquierda: no es esto
      g.locked = true;
      panel().style.transition = 'none';
    }
    g.dx = Math.max(0, dx);
    panel().style.transform = `translateX(${g.dx}px)`;
    if (e.cancelable) e.preventDefault();
  }, { passive: false });

  document.addEventListener('touchend', () => {
    if (!g || !g.locked) { g = null; return; }
    const p = panel(), speed = g.dx / Math.max(1, Date.now() - g.t);
    const close = g.dx > CLOSE_PX || speed > FLICK;
    g = null;
    p.style.transition = 'transform .18s ease-out';
    if (close) {
      p.style.transform = 'translateX(100%)';
      setTimeout(() => {
        try { window.app && window.app._closeThread && window.app._closeThread(); } catch { /* nada */ }
        p.style.transition = ''; p.style.transform = '';
      }, 180);
    } else {
      p.style.transform = '';
      setTimeout(() => { p.style.transition = ''; }, 200);
    }
  }, { passive: true });
})();

// Configuracion como la de Discord: a la izquierda las categorias (Ajustes de
// usuario y, para quien administra, Administracion) y a la derecha solo la
// elegida, con su titulo. En el celular, primero la lista de categorias y al
// tocar una su pantalla, con flecha (y el boton atras) para volver.
// Son las mismas secciones de Haven (se guardan como siempre); las que no se
// usan en CV Chat o chocan con su diseño no se muestran.
(function () {
  'use strict';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const mobile = () => matchMedia('(max-width: 768px)').matches;
  const USER = [
    { id: 'cuenta', icon: '👤', name: 'Mi cuenta', extra: 'vinculos', ids: ['section-password', 'section-2fa', 'section-sessions', 'section-recovery', 'section-delete-account'] },
    { id: 'perfil', icon: '✨', name: 'Perfil', extra: 'perfil', ids: [] },
    { id: 'notif', icon: '🔔', name: 'Notificaciones', ids: ['section-push', 'section-sounds'] },
    { id: 'idioma', icon: '🌐', name: 'Idioma y hora', ids: ['section-language'] },
    { id: 'acces', icon: '♿', name: 'Accesibilidad y chat', ids: ['section-zoom', 'section-chat-behavior'] },
  ];
  const ADMIN = [
    { id: 'servidor', icon: '🏠', name: 'Servidor', ids: ['section-branding', 'section-presence', 'section-custom-tos'] },
    { id: 'personas', icon: '🛡️', name: 'Miembros y moderación', ids: ['section-members', 'section-roles', 'section-moderation', 'section-security', 'section-automod'] },
    { id: 'contenido', icon: '😀', name: 'Emojis, stickers y archivos', ids: ['section-emojis', 'section-stickers', 'section-gifs', 'section-uploads'] },
    { id: 'manten', icon: '🧰', name: 'Mantenimiento', ids: ['section-backup', 'section-audit-log'] },
  ];
  // Lo que no se usa en CV Chat (o choca con su diseño): no se muestra
  const REMOVED = ['section-layout', 'section-reaction-size', 'section-role-display', 'section-toolbar-icons', 'section-image-display', 'section-embed-size',
    'section-banner-display', 'section-toggle-style', 'section-statusbar', 'section-soundboard-mode', 'section-activity', 'section-score-badges', 'section-plugins',
    'section-debug', 'section-desktop-shortcuts', 'section-desktop-app',
    // La frase de cifrado de Haven: el cifrado de los privados ya es automatico (cifrado.js) y casi
    // nadie entendia para que era. Si alguien ya tenia una, Haven se la sigue pidiendo en su ventana
    'section-e2e-passphrase',
    'section-ferry', 'section-import', 'section-tunnel', 'section-guests', 'section-whitelist', 'section-template', 'section-extension-updates',
    'section-large-server', 'section-sounds-admin', 'section-bots', 'section-tags-admin',
    // De Haven y CV Chat no las usa: actualizar Haven desde aca (romperia lo propio; se actualiza a mano y
    // probado), la voz (apagada en todos los canales), sus insignias (CV Chat tiene sus medallas), sus codigos
    // de invitacion ("Invitar gente" los reemplaza), la limpieza automatica (borraria mensajes) y su editor
    // de diseño (choca con el de CV Chat)
    'section-update', 'section-connectivity', 'section-badges', 'section-invite', 'section-cleanup', 'section-modmode',
    // Nuevas en Haven 4.31 que CV Chat no usa: sus novedades (la ventana viene apagada, ver abajo), las llamadas
    // (la voz esta apagada), los tipos de canal y las cuentas de bots
    'section-whats-new', 'section-call-settings', 'section-channel-types', 'section-bot-accounts'];
  const ALL = [...USER, ...ADMIN].flatMap(c => c.ids).concat(REMOVED);
  let built = false, current = null, refs = {};
  // Haven 4.31 avisa sus novedades (su lista de cambios, en ingles) en una ventana la primera vez que se entra despues de
  // actualizarlo: en CV Chat no, como antes. Quien ya eligio otra cosa, la mantiene.
  try { if (localStorage.getItem('haven_whats_new') == null) localStorage.setItem('haven_whats_new', 'off'); } catch { /* sin almacenamiento: Haven tampoco la muestra */ }
  // Haven 4.31 arma sus propias paginas en Configuracion (app-settings-pages.js): esconde las secciones que no son de
  // su pagina (sp-off), achica los textos de ayuda a un boton ⓘ (sp-tip) y cambia margenes (sp-body). Aca las paginas
  // son las de CV Chat, asi que eso se deshace (1/12/2026: no se veian la contraseña, los dos pasos, los avisos...).
  function sinPaginasHaven() {
    const app = window.app;
    if (app && typeof app._showSettingsPage === 'function' && !app._showSettingsPage.puente) {
      const nada = function () { /* las paginas son las de CV Chat */ };
      nada.puente = true;
      app._showSettingsPage = nada;
    }
    const m = document.getElementById('settings-modal');
    if (!m) return;
    m.classList.remove('sp-search');
    m.querySelectorAll('.sp-body').forEach((x) => x.classList.remove('sp-body'));
    m.querySelectorAll('.sp-nav').forEach((x) => x.classList.remove('sp-nav'));
    m.querySelectorAll('.sp-off').forEach((x) => x.classList.remove('sp-off'));
    m.querySelectorAll('.sp-list').forEach((x) => x.classList.add('pas-fuera'));
    m.querySelectorAll('.sp-tip-btn').forEach((x) => x.remove());
    m.querySelectorAll('.sp-tip').forEach((x) => x.classList.remove('sp-tip', 'sp-tip-open'));
  }
  // Quien entro como invitado (sin cuenta): solo idioma y accesibilidad
  const esInv = () => !!(window.app && window.app.user && window.app.user.isGuest);
  const misCats = () => (esInv() ? USER.filter(c => c.id === 'idioma' || c.id === 'acces') : USER);

  const navItemFor = id => document.querySelector(`#settings-nav .settings-nav-item[data-target="${id}"]`);
  // Haven esconde algunas secciones segun los permisos (su item del menu queda oculto)
  const allowed = id => { const n = navItemFor(id); return !n || n.style.display !== 'none'; };
  const isAdminCat = c => ADMIN.includes(c);

  function show(cat) {
    const app = window.app;
    current = cat;
    if (app && typeof app._switchSettingsTab === 'function') app._switchSettingsTab(isAdminCat(cat) ? 'admin' : 'user');
    for (const id of ALL) document.getElementById(id)?.classList.toggle('pas-oculto', !cat.ids.includes(id) || !allowed(id));
    for (const x of refs.extras) x.hidden = x.dataset.cat !== cat.id;
    refs.title.textContent = cat.name;
    refs.nav.querySelectorAll('.pas-item').forEach(b => b.classList.toggle('activo', b.dataset.cat === cat.id));
    refs.modal.classList.add('pas-detalle');
    const body = refs.modal.querySelector(isAdminCat(cat) ? '#settings-body-admin' : '#settings-body-user');
    if (body) body.scrollTop = 0;
    refs.content.scrollTop = 0;
    if (cat.extra === 'vinculos') { fillLinks(); textosCuenta(); }
    const partes = [...refs.modal.querySelectorAll('.admin-settings')];
    partes.forEach(x => x.classList.remove('pas-primera'));
    const primera = partes.find(x => x.offsetParent !== null);
    if (primera) primera.classList.add('pas-primera');
    textosAjustes();
  }
  // Textos de Haven que quedaban en ingles, nombrando a Haven o poco claros
  function textosAjustes() {
    const fila = (input) => { const i = document.getElementById(input); return i && i.closest('label'); };
    const ayuda = (lab) => { let n = lab && lab.nextElementSibling; return n && n.matches('.settings-hint') ? n : null; };
    const poner = (input, nombre, explica) => {
      const lab = fila(input); if (!lab) return;
      const sp = lab.querySelector('span'); if (sp && nombre) sp.textContent = nombre;
      const h = ayuda(lab); if (h && explica) h.textContent = explica;
    };
    poner('update-channel-early', 'Recibir las versiones nuevas antes', 'Llegan apenas salen, antes de ser estables (más o menos una vez por semana): tenés los arreglos antes, pero a veces con algún error.');
    poner('server-title-input', null, 'Se muestra en la pantalla para entrar, debajo del logo.');
    const tos = document.querySelector('#section-custom-tos .settings-hint');
    if (tos) tos.textContent = 'Los términos de CV Chat: se muestran al crear una cuenta, para aceptarlos. Texto sin formato; una línea en blanco separa los párrafos.';
    const tosT = document.querySelector('#section-custom-tos .settings-section-subtitle span');
    if (tosT) tosT.textContent = 'Términos y condiciones';
    for (const h of refs.modal.querySelectorAll('.settings-hint')) {
      if (/CV Chat Desktop/.test(h.textContent)) h.textContent = h.textContent.replace(/CV Chat Desktop/g, 'la app de PC');
    }
    // Ejemplos que nombraban a Haven: el nombre del servidor y la direccion de vuelta del inicio de sesion externo (la de aca)
    const nombre = document.getElementById('server-name-input');
    if (nombre && /haven/i.test(nombre.placeholder)) nombre.placeholder = 'CV Chat';
    for (const c of refs.modal.querySelectorAll('code')) {
      if (/your-haven-address/.test(c.textContent)) c.textContent = c.textContent.replace(/https?:\/\/your-haven-address/g, location.origin);
      else if (/haven\.db\.pre-restore/.test(c.textContent)) c.textContent = c.textContent.replace(/haven\.db\.pre-restore/g, 'la base anterior (.pre-restore)');
    }
  }
  function backToList() { refs.modal.classList.remove('pas-detalle'); current = null; }

  // Partes de otras secciones que son de Haven y CV Chat no usa (se ocultan; lo guardado sigue igual)
  function sinHaven() {
    const fuera = (e) => { if (e) e.classList.add('pas-fuera'); };
    const fila = (id) => { const i = document.getElementById(id); return i && i.closest('label'); };
    const conAyuda = (lab) => { if (!lab) return; fuera(lab); for (let n = lab.nextElementSibling; n && n.matches('.settings-hint'); n = n.nextElementSibling) fuera(n); };
    const grupo = (id) => { const i = document.getElementById(id); return i && i.closest('.settings-group'); };
    // Un grupo de Seguridad: su titulo y todo lo que sigue hasta el proximo titulo
    const bloque = (clave) => {
      const t = document.querySelector('.settings-group-label span[data-i18n="' + clave + '"]');
      const lbl = t && t.closest('.settings-group-label');
      if (!lbl) return;
      fuera(lbl);
      for (let n = lbl.nextElementSibling; n && !n.matches('.settings-group-label'); n = n.nextElementSibling) fuera(n);
    };
    // Servidor: el banner ancho, los temas de Haven (el diseño de CV Chat es fijo) y sus valores para miembros nuevos
    fuera(grupo('server-banner-file'));
    conAyuda(fila('default-theme-select'));
    fuera(document.getElementById('member-defaults-group'));
    fuera(grupo('admin-theme-list'));
    // Miembros: las versiones nuevas de Haven
    conAyuda(fila('update-banner-admin-only'));
    conAyuda(fila('update-channel-early'));
    // Seguridad: inicio de sesion externo, referrer y privacidad de la voz
    bloque('settings.admin.oidc_group');
    bloque('settings.admin.referrer_policy_group');
    bloque('settings.admin.voice_privacy_group');
    // Notificaciones: lo de la voz
    fuera(fila('voice-master-volume'));
    fuera(fila('soundboard-master-volume'));
    for (const id of ['auto-accept-streams', 'hide-voice-panel', 'sidebar-voice-controls', 'notif-voice-action-cues-enabled']) conAyuda(fila(id));
    for (const id of ['notif-join-volume', 'notif-join-sound', 'notif-leave-volume', 'notif-leave-sound']) fuera(fila(id));
    fuera(document.getElementById('open-sound-manager-user-btn'));
  }

  // Los textos de "Mi cuenta", en castellano de aca y mas claros. Se ponen cada vez que se abre
  // (si Haven vuelve a traducir la pagina, quedan los suyos hasta la proxima vez)
  const TEXTOS = [
    ['#section-password .settings-section-title span', 'Contraseña'],
    ['#current-password', 'Tu contraseña actual', 'placeholder'],
    ['#new-password', 'Contraseña nueva (8 caracteres o más)', 'placeholder'],
    ['#confirm-password', 'Repetí la contraseña nueva', 'placeholder'],
    ['#change-password-btn', 'Cambiar contraseña'],
    ['#section-2fa .settings-section-title span', 'Verificación en dos pasos'],
    ['#totp-enable-area .settings-hint', 'Además de tu contraseña, para entrar te va a pedir un código de 6 números que te da una app en el celular (Google Authenticator, Authy). Aunque alguien sepa tu contraseña, sin tu celular no puede entrar.'],
    ['#totp-enable-btn', 'Activar verificación en dos pasos'],
    ['#totp-setup-area > .settings-hint:first-child', '1. Abrí la app (Google Authenticator, Authy…) y escaneá este código:'],
    ['#totp-setup-area > .settings-hint:nth-of-type(2)', 'Si no podés escanearlo, cargá esta clave a mano:'],
    ['#totp-setup-password', '2. Tu contraseña de CV Chat', 'placeholder'],
    ['#totp-verify-code', '3. El código de 6 números que muestra la app', 'placeholder'],
    ['#totp-verify-setup-btn', 'Verificar y activar'],
    ['#totp-backup-area .settings-hint', 'Guardá estos códigos en un lugar seguro: si perdés el celular, cada uno te deja entrar una vez.'],
    ['#totp-disable-password', 'Tu contraseña, para hacer cambios', 'placeholder'],
    ['#totp-manage-area .settings-hint:first-child span', 'La verificación en dos pasos está activada'],
    ['#totp-disable-btn', 'Desactivar'],
    ['#totp-regen-backup-btn', 'Nuevos códigos de respaldo'],
    ['#totp-backup-area h5 span', 'Códigos de respaldo'],
    ['#totp-copy-backup-btn span', 'Copiar los códigos'],
    ['#section-sessions .settings-hint[data-i18n]', 'Los dispositivos que tienen CV Chat abierto ahora. Si creés que alguien más entró a tu cuenta, cerrá la sesión en los demás y cambiá la contraseña.'],
    ['#revoke-sessions-btn', 'Cerrar sesión en los demás dispositivos'],
    ['#section-recovery .settings-section-title span', 'Códigos de recuperación'],
    ['#section-recovery > .settings-hint[data-i18n]', 'Códigos para volver a entrar si te olvidás la contraseña y no podés usar tu email. Guardalos en un lugar seguro: cada uno sirve una sola vez.'],
    ['#recovery-e2e-warning > span', '⚠️ Ojo: si cambiás la contraseña con uno de estos códigos, tus mensajes privados anteriores ya no se van a poder leer.'],
    ['#recovery-gen-password', 'Tu contraseña', 'placeholder'],
    ['#recovery-generate-btn', 'Crear códigos de recuperación'],
    ['#section-delete-account > .settings-section-title span', 'Eliminar cuenta'],
    ['#section-delete-account > .settings-hint', 'Borra tu cuenta para siempre. No se puede deshacer.'],
    ['#delete-account-btn', 'Eliminar mi cuenta'],
  ];
  function textosCuenta() {
    for (const [sel, txt, attr] of TEXTOS) {
      const e = document.querySelector('#settings-modal ' + sel);
      if (!e) continue;
      if (attr) e.setAttribute(attr, txt); else e.textContent = txt;
    }
    // "Recomendado" al lado del titulo mientras no esta activada
    const sec = document.getElementById('section-2fa');
    const off = document.getElementById('totp-enable-area');
    if (sec) sec.classList.toggle('pas-2fa-apagada', !!(off && off.style.display !== 'none'));
  }

  // "Mi cuenta": la misma cuenta en la pagina y el foro, Discord vinculado y el email de recuperacion,
  // en una sola tarjeta: una fila por cuenta, con su foto, el usuario de cada una y el email a la vista
  async function fillLinks() {
    const box = refs.links;
    const token = (() => { try { return localStorage.getItem('haven_token'); } catch { return null; } })();
    const pedir = (u) => fetch(u, { headers: { Authorization: 'Bearer ' + token } }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [st, fo, em, cf] = await Promise.all([pedir('/puente/api/estado'), pedir('/puente/api/foro/estado'), window.puenteEmail ? pedir('/puente/api/email/estado') : null, pedir('/puente/api/foro/cuenta')]);
    box.textContent = '';
    const caja = el('div', 'settings-section pas-cuentas');
    caja.appendChild(el('h5', 'settings-section-title', '🔗 Tus cuentas'));
    const yo = (window.app && window.app.user) || {};
    const row = (foto, icon, title, valor, bien, label, fn) => {
      const r = el('div', 'pas-cta');
      const ic = el('div', 'pas-cta-ico');
      if (foto) { const i = el('img'); i.src = foto; i.alt = ''; i.addEventListener('error', () => { i.remove(); ic.textContent = icon; }); ic.appendChild(i); } else ic.textContent = icon;
      const t = el('div', 'pas-cta-texto'); t.append(el('b', null, title), el('span', 'pas-cta-valor' + (bien ? ' bien' : ''), valor));
      const b = el('button', 'pas-cta-boton', label); b.type = 'button'; b.addEventListener('click', fn);
      r.append(ic, t, b); caja.appendChild(r);
    };
    // La pagina: la misma cuenta que el chat
    const web = 'https://' + location.hostname.replace(/^chat\./, '');
    row(st && st.avatar, '🌐', 'Página y chat', '@' + (yo.username || '') + ' · la misma cuenta', true, 'Ver', () => { window.open(web + '/cuenta', '_blank', 'noopener'); });
    // El foro de CV Chat (desde diciembre de 2026): la cuenta del foro viejo unida a esta, o sumarla con un codigo que
    // llega al mail del foro (clave.js)
    if (cf && cf.disponible) {
      if (cf.unida) row(cf.avatar, '💬', 'Foro', (cf.nombre || cf.usuario) + ' · lo tuyo del foro viejo (' + (cf.mensajes || 0) + ' mensajes) está en esta cuenta', true, 'Ver', () => { window.puenteForo && window.puenteForo.abrir(); });
      else row(null, '💬', 'Foro', '¿Tenías cuenta en el foro viejo? Sumá lo que escribiste', false, 'Sumar', () => sumarForo(fillLinks));
    } else if (fo && fo.disponible) {
      // (el foro viejo: si no esta unida, la cuenta del foro se crea sola la primera vez que entra)
      const ff = fo.foro && fo.foro.avatar && /^https:\/\//.test(fo.foro.avatar) ? fo.foro.avatar : null;
      row(ff, '💬', 'Foro', fo.vinculado ? (fo.foro && fo.foro.usuario) + ' · la misma cuenta' : 'Sin unir · se crea sola al entrar al foro', !!fo.vinculado,
        fo.vinculado ? 'Ver' : 'Unir', () => { location.href = '/puente/vincular'; });
    }
    if (st && st.disponible) {
      row(st.vinculado && st.discord && st.discord.avatar, '🎮', 'Discord', st.vinculado ? '@' + (st.discord && st.discord.usuario) : 'Sin vincular · para recuperar tu historial', !!st.vinculado,
        st.vinculado ? 'Administrar' : 'Vincular', () => { location.href = '/puente/vincular'; });
    }
    if (window.puenteEmail) {
      const valor = em && em.email ? em.email + (em.confirmado ? ' · confirmado' : ' · sin confirmar') : 'Sin email · para recuperar la contraseña';
      row(null, '✉️', 'Email de recuperación', valor, !!(em && em.confirmado), em && em.email ? 'Cambiar' : 'Agregar', () => window.puenteEmail.open());
    }
    // La app de Android esta en prueba: "Mandar mi opinión" (opiniones.js)
    if (window.puenteOpinion && window.puenteOpinion.esApp()) row(null, '📱', 'App de Android (en prueba)', 'Contanos qué anda mal o qué mejorar', true, 'Opinar', () => window.puenteOpinion.abrir());
    box.appendChild(caja);
  }

  // Sumar la cuenta del foro viejo: el mail o el usuario del foro, el codigo que llega a ese mail, y listo
  function sumarForo(listo) {
    if (document.getElementById('puente-sumar-foro')) return;
    const token = (() => { try { return localStorage.getItem('haven_token'); } catch { return null; } })();
    const post = (u, body) => fetch(u, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(r => r.json().catch(() => ({})).then(d => ({ ok: r.ok, d }))).catch(() => ({ ok: false, d: { error: 'No hay conexión. Probá de nuevo.' } }));
    const capa = el('div'); capa.id = 'puente-sumar-foro';
    capa.style.cssText = 'position:fixed;inset:0;z-index:100010;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.7)';
    const caja = el('div');
    caja.style.cssText = 'position:relative;width:100%;max-width:420px;padding:22px;border-radius:10px;background:#313338;color:#dbdee1;font-size:14px;line-height:1.45';
    const cerrar = () => capa.remove();
    capa.addEventListener('click', (e) => { if (e.target === capa) cerrar(); });
    const x = el('button', null, '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar');
    x.style.cssText = 'position:absolute;top:8px;right:10px;border:0;background:none;color:#b5bac1;font-size:24px;cursor:pointer';
    x.addEventListener('click', cerrar);
    const h = el('h2', null, 'Sumar tu cuenta del foro'); h.style.cssText = 'margin:0 0 6px;color:#f2f3f5;font-size:19px';
    const p = el('p', null, 'Poné el mail (o el usuario) que usabas en el foro de Círculo Vicioso: te mandamos un código a ese mail y todo lo que escribiste pasa a esta cuenta.');
    p.style.cssText = 'margin:0 0 12px;color:#b5bac1';
    const input = el('input'); input.type = 'text'; input.maxLength = 200; input.placeholder = 'Tu mail o tu usuario del foro';
    input.style.cssText = 'width:100%;box-sizing:border-box;padding:10px 12px;border:0;border-radius:6px;background:#1e1f22;color:#dbdee1;font:inherit';
    const err = el('div'); err.style.cssText = 'min-height:1.2em;margin:8px 0;color:#f23f43;font-size:13px';
    const btn = el('button', null, 'Mandarme el código'); btn.type = 'button';
    btn.style.cssText = 'width:100%;padding:10px;border:0;border-radius:6px;background:#5865f2;color:#fff;font:inherit;font-weight:600;cursor:pointer';
    caja.append(x, h, p, input, err, btn);
    capa.appendChild(caja);
    document.body.appendChild(capa);
    input.focus();
    let paso = 'dato';
    async function seguir() {
      const v = input.value.trim();
      if (!v) { err.textContent = paso === 'dato' ? 'Escribí tu mail o tu usuario del foro.' : 'Poné el código del mail.'; input.focus(); return; }
      btn.disabled = true; err.textContent = '';
      if (paso === 'dato') {
        const { ok, d } = await post('/puente/api/foro/sumar/codigo', { dato: v });
        btn.disabled = false;
        if (!ok) { err.textContent = (d && d.error) || 'No se pudo. Probá de nuevo.'; return; }
        paso = 'codigo';
        p.textContent = 'Te mandamos un código a ' + (d.email || 'tu mail del foro') + ' para sumar la cuenta de ' + (d.nombre || 'el foro') + '. Vence en 10 minutos (si no llega, revisá el spam).';
        input.value = ''; input.placeholder = 'El código de 6 números'; input.inputMode = 'numeric'; input.maxLength = 6;
        btn.textContent = 'Sumar mi cuenta del foro';
        input.focus();
        return;
      }
      const { ok, d } = await post('/puente/api/foro/sumar', { codigo: v });
      btn.disabled = false;
      if (!ok) { err.textContent = (d && d.error) || 'No se pudo. Probá de nuevo.'; return; }
      h.textContent = '¡Listo!';
      p.textContent = 'Tu cuenta del foro ya es parte de esta: ' + (d.mensajes || 0) + ' mensajes' + (d.megusta ? ', ' + d.megusta + ' me gusta' : '') + ' y lo demás que tenías. Se ve en el foro con tu nombre.';
      input.remove(); err.remove();
      btn.textContent = 'Cerrar';
      btn.onclick = () => { cerrar(); try { listo && listo(); } catch { /* sigue */ } };
      paso = 'listo';
    }
    btn.addEventListener('click', () => { if (paso !== 'listo') seguir(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); seguir(); } if (e.key === 'Escape') cerrar(); });
  }

  function build(modal) {
    if (built) return;
    const box = modal.querySelector('.modal');
    if (!box) return;
    built = true;
    box.classList.add('pas');
    const h3 = box.querySelector('h3');
    if (h3) h3.textContent = 'Configuración';
    // El menu propio (las categorias) en lugar del de Haven y sus pestañas
    const nav = el('nav', 'pas-nav');
    const group = (title, cats) => {
      nav.appendChild(el('div', 'pas-grupo', title));
      for (const c of cats) {
        const b = el('button', 'pas-item'); b.type = 'button'; b.dataset.cat = c.id;
        b.append(el('span', 'pas-ico', c.icon), el('span', 'pas-nombre', c.name), el('span', 'pas-flecha', '›'));
        b.addEventListener('click', () => show(c));
        nav.appendChild(b);
      }
    };
    // El invitado: solo lo que le sirve (idioma y accesibilidad) y, arriba de todo, quedarse con su nombre (su cuenta).
    // Mi cuenta (contraseña, dos pasos, email), el perfil y los avisos son de las cuentas
    if (esInv()) {
      nav.appendChild(el('div', 'pas-grupo', 'Tu cuenta'));
      const b = el('button', 'pas-item pas-crear'); b.type = 'button';
      b.append(el('span', 'pas-ico', '⭐'), el('span', 'pas-nombre', 'Crear mi cuenta'), el('span', 'pas-flecha', '›'));
      b.addEventListener('click', () => { document.getElementById('close-settings-btn')?.click(); setTimeout(() => window.puenteInvitado && window.puenteInvitado.crearCuenta(), 50); });
      nav.appendChild(b);
    }
    group('Ajustes de usuario', misCats());
    const app = window.app;
    if (app && typeof app._hasAnyAdminSettingsAccess === 'function' && app._hasAnyAdminSettingsAccess()) group('Administración', ADMIN);
    // Encabezado del contenido (en el celular, con la flecha para volver)
    const head = el('div', 'pas-cabeza');
    const back = el('button', 'pas-volver', '‹'); back.type = 'button'; back.setAttribute('aria-label', 'Volver');
    back.addEventListener('click', backToList);
    const title = el('h2', 'pas-titulo', '');
    head.append(back, title);
    // Lo propio de CV Chat en cada categoria
    const links = el('div', 'pas-extra'); links.dataset.cat = 'cuenta';
    const perfil = el('div', 'pas-extra'); perfil.dataset.cat = 'perfil';
    const pr = el('div', 'pas-fila');
    const pt = el('div', 'pas-fila-texto'); pt.append(el('b', null, '✨ Tu perfil'), el('span', null, 'Nombre, avatar, estilo del nombre, banner, tema y más.'));
    const pb = el('button', 'pas-boton', 'Editar perfil'); pb.type = 'button';
    pb.addEventListener('click', () => { document.getElementById('close-settings-btn')?.click(); setTimeout(() => window.app && window.app._openRenameModal && window.app._openRenameModal(), 50); });
    pr.append(pt, pb); perfil.appendChild(pr);
    const content = el('div', 'pas-contenido');
    const bodyUser = box.querySelector('#settings-body-user'), bodyAdmin = box.querySelector('#settings-body-admin');
    const navOld = box.querySelector('#settings-nav');
    const wrap = (bodyUser || bodyAdmin) && (bodyUser || bodyAdmin).parentElement;
    if (!wrap) return;
    wrap.classList.add('pas-cuerpo');
    wrap.insertBefore(nav, wrap.firstChild);
    content.append(head, links, perfil);
    // Los cuerpos de Haven van dentro del contenido
    wrap.insertBefore(content, nav.nextSibling);
    if (bodyUser) content.appendChild(bodyUser);
    if (bodyAdmin) content.appendChild(bodyAdmin);
    const save = box.querySelector('.admin-save-bar'); if (save) content.appendChild(save);
    if (navOld) navOld.classList.add('pas-fuera');
    box.querySelector('#settings-tab-bar')?.classList.add('pas-fuera');
    for (const id of REMOVED) { document.getElementById(id)?.classList.add('pas-fuera'); navItemFor(id)?.classList.add('pas-fuera'); }
    sinHaven();
    sinPaginasHaven();
    const pw = document.getElementById('section-password'), tf = document.getElementById('section-2fa');
    if (pw && tf) pw.insertAdjacentElement('afterend', tf);
    // Al activarla o desactivarla Haven muestra otra parte: el "Recomendado" se acomoda solo
    const zona = document.getElementById('totp-enable-area');
    if (zona && tf) new MutationObserver(() => tf.classList.toggle('pas-2fa-apagada', zona.style.display !== 'none')).observe(zona, { attributes: true, attributeFilter: ['style'] });
    refs = { modal: box, nav, content, title, links, extras: [links, perfil] };
  }

  function opened() {
    const modal = document.getElementById('settings-modal');
    if (!modal) return;
    try { sinPaginasHaven(); } catch (err) { console.warn('[puente] configuracion (paginas de Haven):', err); }
    build(modal);
    if (!built) return;
    // En la computadora se abre en "Mi cuenta"; en el celular, en la lista
    if (mobile()) { backToList(); for (const x of refs.extras) x.hidden = true; }
    else show(current || misCats()[0]);
  }
  window.puenteAjustes = {
    enDetalle: () => !!(refs.modal && refs.modal.classList.contains('pas-detalle') && mobile() && document.getElementById('settings-modal')?.style.display === 'flex'),
    volver: () => backToList(),
  };

  const css = el('style');
  css.textContent = `
    .pas-fuera, .pas-oculto { display: none !important; }
    #settings-modal .modal.pas { width: min(64rem, calc(100vw - 32px)); max-width: none; height: min(46rem, calc(100vh - 32px)); max-height: none; display: flex; flex-direction: column; padding: 0; overflow: hidden; background: #1a1a1e; border: 1px solid #2a2a30; border-radius: 1rem; }
    #settings-modal { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; background: rgba(0, 0, 0, .78) !important; }
    #settings-modal .modal.pas .settings-header { display: flex; align-items: center; justify-content: space-between; margin: 0; padding: 1rem 1.25rem 1rem 1.5rem; border-bottom: 1px solid #26262b; }
    #settings-modal .modal.pas .settings-header h3 { margin: 0; font-size: 1.25rem; font-weight: 800; }
    #settings-modal .pas-cuerpo { flex: 1 1 auto; min-height: 0; display: flex !important; flex-direction: row; overflow: hidden; gap: 0; }
    #settings-modal .pas-nav { flex: 0 0 15rem; overflow-y: auto; padding: 1rem .75rem; background: #141417; border-right: 1px solid #26262b; }
    #settings-modal .pas-grupo { padding: .75rem .625rem .375rem; font-size: .6875rem; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; color: #80848e; }
    #settings-modal .pas-item { display: flex; align-items: center; gap: .625rem; width: 100%; padding: .5rem .625rem; border: 0; border-radius: .375rem; background: transparent; color: #b5bac1; font: inherit; font-size: .9375rem; font-weight: 500; text-align: left; cursor: pointer; }
    #settings-modal .pas-item:hover { background: #232228; color: #dbdee1; }
    #settings-modal .pas-item.activo { background: #2e2d33; color: #fff; }
    #settings-modal .pas-ico { width: 1.25rem; text-align: center; }
    #settings-modal .pas-nombre { flex: 1 1 auto; }
    #settings-modal .pas-flecha { display: none; color: #80848e; font-size: 1.25rem; }
    #settings-modal .pas-contenido { flex: 1 1 auto; min-width: 0; overflow-y: auto; padding: 1.25rem 2rem 2rem; overscroll-behavior: contain; }
    #settings-modal .pas-cabeza { display: flex; align-items: center; gap: .5rem; margin-bottom: .75rem; }
    #settings-modal .pas-volver { display: none; width: 2.25rem; height: 2.25rem; border: 0; border-radius: 50%; background: #2b2a30; color: #dbdee1; font-size: 1.5rem; line-height: 1; cursor: pointer; }
    #settings-modal .pas-titulo { margin: 0; font-size: 1.375rem; font-weight: 800; color: #f2f3f5; }
    #settings-modal .pas-contenido #settings-body-user, #settings-modal .pas-contenido #settings-body-admin { overflow: visible !important; height: auto !important; max-height: none !important; padding: 0 !important; flex: none !important; }
    #settings-modal .pas-contenido .settings-section { border-top: 0 !important; margin: 0 0 1rem !important; padding: 1rem 1.125rem !important; background: #202024; border-radius: .75rem; }
    #settings-modal .pas-contenido .settings-section-title { margin: 0 0 .75rem; font-size: .75rem; font-weight: 700; text-transform: uppercase; letter-spacing: .02em; color: #b5bac1; }
    #settings-modal .pas-contenido input[type="text"], #settings-modal .pas-contenido input[type="password"], #settings-modal .pas-contenido input[type="email"], #settings-modal .pas-contenido select, #settings-modal .pas-contenido textarea { background: #121214; border: 1px solid #2e2d32; border-radius: .5rem; color: #dbdee1; padding: .5rem .75rem; font: inherit; }
    #settings-modal .pas-contenido .btn-sm { min-height: 2.25rem; padding: 0 .875rem; border-radius: .5rem; font-weight: 600; }
    #settings-modal .pas-extra[hidden] { display: none; }
    #settings-modal .pas-fila { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin: 0 0 .75rem; padding: 1rem 1.125rem; background: #202024; border-radius: .75rem; }
    #settings-modal .pas-fila-texto { display: flex; flex-direction: column; gap: .25rem; min-width: 0; }
    #settings-modal .pas-fila-texto b { color: #f2f3f5; font-size: 1rem; }
    #settings-modal .pas-fila-texto span { color: #949ba4; font-size: .875rem; }
    #settings-modal .pas-boton { flex: 0 0 auto; min-height: 2.25rem; padding: 0 1rem; border: 0; border-radius: .5rem; background: #5865f2; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
    #settings-modal .pas-boton:hover { background: #4752c4; }
    /* Todas las categorias: cada opcion en una fila (nombre a la izquierda, el control a la derecha) y su
       explicacion debajo, a la izquierda; textos de 14-15 px */
    #settings-modal .pas-contenido .toggle-row, #settings-modal .pas-contenido .select-row, #settings-modal .pas-contenido .volume-row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; min-height: 2.5rem; margin: .375rem 0 0 !important; padding: 0 !important; font-size: .9375rem !important; color: #f2f3f5; }
    #settings-modal .pas-contenido .toggle-row > span, #settings-modal .pas-contenido .select-row > span, #settings-modal .pas-contenido .volume-row > span { flex: 1 1 auto; min-width: 0; font-size: .9375rem !important; font-weight: 500; color: #f2f3f5; }
    #settings-modal .pas-contenido .volume-row input[type="range"] { margin-left: auto !important; flex: 0 1 10rem; }
    #settings-modal .pas-contenido .vol-readout { min-width: 3rem; font-size: .875rem !important; color: #b5bac1; }
    #settings-modal .pas-contenido .settings-hint, #settings-modal .pas-contenido small.settings-hint { display: block; text-align: left !important; margin: .125rem 0 .5rem !important; padding: 0 !important; border: 0 !important; font-size: .875rem !important; line-height: 1.45; color: #949ba4; }
    #settings-modal .pas-contenido .settings-hint:empty { display: none; }
    #settings-modal .pas-contenido .settings-hint { white-space: normal !important; min-height: 0 !important; flex: none !important; height: auto !important; }
    #settings-modal .pas-contenido .admin-settings { gap: .25rem !important; }
    /* Listas y botones chicos de Haven (valores para miembros nuevos, roles, insignias, idioma, accesibilidad) */
    #settings-modal .pas-contenido .member-defaults-row, #settings-modal .pas-contenido .member-defaults-row span, #settings-modal .pas-contenido .role-preview-item span, #settings-modal .pas-contenido .badge-admin-how, #settings-modal .pas-contenido .density-label, #settings-modal .pas-contenido .a11y-reset-btn, #settings-modal .pas-contenido .lang-name, #settings-modal .pas-contenido .zoom-value, #settings-modal .pas-contenido .whitelist-username, #settings-modal .pas-contenido .whitelist-username * { font-size: .875rem !important; }
    #settings-modal .pas-contenido .badge-admin-group-label, #settings-modal .pas-contenido .muted-text { font-size: .8125rem !important; }
    #settings-modal .pas-contenido .notif-settings { gap: 0 !important; }
    #settings-modal .pas-contenido select { min-height: 2.5rem; font-size: .9375rem !important; padding: 0 2rem 0 .75rem; flex: 0 1 16rem; max-width: 60%; }
    #settings-modal .pas-contenido .select-row input.settings-text-input { flex: 0 1 18rem; max-width: 60%; font-size: .9375rem !important; }
    /* Administracion: subtitulos como los titulos de las tarjetas, y cada parte separada por una linea */
    #settings-modal .pas-contenido .admin-settings { margin-top: 1.25rem !important; padding-top: 1.25rem !important; border-top: 1px solid #2b2b31 !important; }
    #settings-modal .pas-contenido .admin-settings.pas-primera { margin-top: 0 !important; padding-top: 0 !important; border-top: 0 !important; }
    #settings-modal .pas-contenido .settings-section-subtitle { margin: 0 0 .5rem !important; padding: 0 !important; border: 0 !important; font-size: 1rem !important; font-weight: 700; text-transform: none !important; letter-spacing: 0 !important; color: #f2f3f5 !important; }
    #settings-modal .pas-contenido .settings-section-subtitle span { font-size: 1rem !important; }
    #settings-modal .pas-contenido .settings-section-subtitle::after, #settings-modal .pas-contenido .settings-section-title::after { display: none !important; }
    #settings-modal .pas-contenido .settings-group-label { font-size: .875rem !important; font-weight: 600; text-transform: none !important; letter-spacing: 0 !important; color: #dbdee1 !important; }
    #settings-modal .pas-contenido .settings-group { padding-left: 0 !important; border-left: 0 !important; }
    #settings-modal .pas-contenido .settings-btn-grid { grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr)) !important; gap: .5rem !important; margin: .5rem 0 .75rem; }
    #settings-modal .pas-contenido .settings-btn-grid button { white-space: normal; text-align: center; line-height: 1.2; min-height: 2.5rem; }
    #settings-modal .pas-contenido #admin-mod-panel > .settings-section-title:empty, #settings-modal .pas-contenido #admin-mod-panel > hr:first-child { display: none; }
    @media (max-width: 768px) {
      #settings-modal .pas-contenido select, #settings-modal .pas-contenido .select-row input.settings-text-input { max-width: 55%; }
      #settings-modal .pas-contenido .volume-row input[type="range"] { flex-basis: 7rem; }
    }
    /* "Tus cuentas": una fila compacta por cuenta */
    #settings-modal .pas-cuentas { padding-bottom: .375rem !important; }
    #settings-modal .pas-cta { display: flex; align-items: center; gap: .75rem; padding: .625rem 0; border-top: 1px solid #2b2b31; }
    #settings-modal .pas-cuentas .settings-section-title + .pas-cta { border-top: 0; padding-top: .25rem; }
    #settings-modal .pas-cta-ico { flex: 0 0 2.25rem; width: 2.25rem; height: 2.25rem; border-radius: 50%; overflow: hidden; display: flex; align-items: center; justify-content: center; background: #2b2a30; font-size: 1.125rem; }
    #settings-modal .pas-cta-ico img { width: 100%; height: 100%; object-fit: cover; }
    #settings-modal .pas-cta-texto { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: .0625rem; }
    #settings-modal .pas-cta-texto b { color: #f2f3f5; font-size: .9375rem; font-weight: 700; }
    #settings-modal .pas-cta-valor { color: #b5bac1; font-size: .875rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #settings-modal .pas-cta-valor.bien { color: #dbdee1; }
    #settings-modal .pas-cta-boton { flex: 0 0 auto; min-height: 2.125rem; padding: 0 .875rem; border: 1px solid #3a3a42; border-radius: .5rem; background: transparent; color: #f2f3f5; font: inherit; font-size: .875rem; font-weight: 600; cursor: pointer; }
    #settings-modal .pas-cta-boton:hover { background: #2b2a30; border-color: #4e4e57; }
    #settings-modal .pas-contenido .settings-hint, #settings-modal .pas-contenido p.settings-hint { font-size: .875rem; line-height: 1.45; color: #b5bac1; }
    #settings-modal .pas-contenido input[type="text"], #settings-modal .pas-contenido input[type="password"], #settings-modal .pas-contenido input[type="email"] { font-size: 1rem; min-height: 2.75rem; }
    #settings-modal .pas-contenido .btn-sm { min-height: 2.5rem; font-size: .9375rem; }
    /* "Mi cuenta": titulos como los de las filas de arriba (Pagina, Foro...), sin mayusculas chiquitas */
    #settings-modal #settings-body-user .settings-section-title, #settings-modal .pas-cuentas .settings-section-title { display: flex; align-items: center; gap: .375rem; margin: 0 0 .5rem; padding: 0; border: 0; font-size: 1rem; font-weight: 700; text-transform: none; letter-spacing: 0; color: #f2f3f5; }
    #settings-modal #settings-body-user .settings-section-title::after { display: none; }
    #settings-modal #settings-body-user .password-change-form, #settings-modal #settings-body-user .form-group.compact { display: flex; flex-direction: column; gap: .5rem; margin: 0; }
    #settings-modal #settings-body-user .password-change-form { margin-top: .75rem; }
    /* Las acciones principales, en azul */
    #settings-modal #change-password-btn, #settings-modal #totp-verify-setup-btn, #settings-modal #recovery-generate-btn, #settings-modal #totp-enable-btn, #settings-modal #totp-backup-done-btn, #settings-modal #recovery-codes-done-btn { background: #5865f2 !important; color: #fff !important; border: 0 !important; opacity: 1 !important; }
    #settings-modal #change-password-btn:hover, #settings-modal #totp-verify-setup-btn:hover, #settings-modal #recovery-generate-btn:hover, #settings-modal #totp-enable-btn:hover { background: #4752c4 !important; }
    #settings-modal #change-password-btn { margin-top: .25rem; }
    #settings-modal #totp-verify-setup-btn { margin-top: .625rem; }
    #settings-modal #totp-cancel-setup-btn { background: transparent !important; color: #b5bac1 !important; border: 0 !important; opacity: 1 !important; }
    /* Verificacion en dos pasos: resaltada mientras no esta activada */
    #settings-modal #section-2fa.pas-2fa-apagada { background: linear-gradient(135deg, rgba(88,101,242,.16), rgba(88,101,242,.05)); box-shadow: inset 0 0 0 1px rgba(88,101,242,.55); }
    #settings-modal #section-2fa.pas-2fa-apagada .settings-section-title::after { content: 'Recomendado'; display: inline-block; margin-left: .375rem; padding: .125rem .5rem; border-radius: 1rem; background: #5865f2; color: #fff; font-size: .75rem; font-weight: 700; }
    #settings-modal #totp-enable-btn { min-height: 2.75rem; font-size: 1rem; font-weight: 700; }
    #settings-modal #totp-enable-area .settings-hint { margin: 0 0 .875rem !important; }
    #settings-modal #totp-setup-area img#totp-qr-img { max-width: 13rem !important; }
    #settings-modal #totp-secret-text { font-size: .9375rem !important; color: #f2f3f5; }
    #settings-modal #totp-verify-code { letter-spacing: .375rem; }
    #settings-modal #totp-verify-code::placeholder { letter-spacing: normal; font-size: .9375rem; }
    #settings-modal #totp-manage-area .settings-hint:first-child { color: #23a55a !important; font-weight: 700; font-size: .9375rem; }
    #settings-modal #totp-manage-area .form-group.compact { margin-bottom: .625rem; }
    #settings-modal #totp-disable-btn { background: transparent !important; color: #f23f43 !important; border: 1px solid rgba(242,63,67,.6) !important; }
    #settings-modal #totp-disable-btn:hover { background: rgba(242,63,67,.1) !important; }
    /* Cerrar sesion en los demas: sin el boton rojo gigante (no es peligroso, solo corta las otras sesiones) */
    #settings-modal #revoke-sessions-btn { width: auto !important; max-width: 100%; min-height: 2.5rem; margin-top: .75rem; padding: .5rem 1rem; white-space: normal; background: transparent !important; color: #f23f43 !important; border: 1px solid rgba(242,63,67,.6) !important; font-size: .9375rem; font-weight: 600; }
    #settings-modal #revoke-sessions-btn:hover { background: rgba(242,63,67,.1) !important; }
    #settings-modal #recovery-e2e-warning { background: rgba(240,178,50,.1) !important; border-color: rgba(240,178,50,.45) !important; font-size: .875rem !important; line-height: 1.45; color: #dbdee1 !important; }
    #settings-modal #recovery-generate-area { display: flex; flex-direction: column; gap: .5rem; }
    #settings-modal #delete-account-btn { min-height: 2.5rem; font-size: .9375rem; }
    @media (max-width: 768px) {
      #settings-modal .modal.pas { width: 100vw; height: 100%; border-radius: 0; border: 0; }
      #settings-modal .pas-nav { flex: 1 1 auto; border-right: 0; background: #1a1a1e; padding: .5rem 1rem 1rem; }
      #settings-modal .pas-item { padding: .875rem .75rem; font-size: 1rem; background: #202024; border-radius: 0; border-bottom: 1px solid #1a1a1e; }
      #settings-modal .pas-flecha { display: inline; }
      #settings-modal .pas-contenido { display: none; padding: 1rem; }
      #settings-modal .pas.pas-detalle .pas-nav { display: none; }
      #settings-modal .pas.pas-detalle .pas-contenido { display: block; }
      #settings-modal .pas-volver { display: inline-flex; align-items: center; justify-content: center; }
      #settings-modal .pas-fila { flex-direction: column; align-items: stretch; }
    }`;
  document.head.appendChild(css);

  // Cada vez que se abre la ventana de Haven
  let tries = 0;
  (function wait() {
    const m = document.getElementById('settings-modal');
    if (!m || !window.app) { if (++tries < 120) setTimeout(wait, 500); return; }
    try { sinPaginasHaven(); } catch (err) { console.warn('[puente] configuracion (paginas de Haven):', err); }
    let was = m.style.display === 'flex';
    new MutationObserver(() => {
      const now = m.style.display === 'flex';
      if (now && !was) { try { opened(); } catch (err) { console.warn('[puente] configuracion:', err); } }
      was = now;
    }).observe(m, { attributes: true, attributeFilter: ['style'] });
  })();
})();

// El icono de la pestaña: el redondo y sin fondo (instalable.js). Haven lo cambia
// por la imagen original del servidor (cuadrada, con fondo) cuando carga; aca se
// vuelve a poner el redondo cada vez que lo cambia.
(function () {
  'use strict';
  const first = document.querySelector('link[rel~="icon"]');
  const ICON = first && first.getAttribute('href');
  if (!ICON || ICON.indexOf('/puente/icono-') !== 0) return; // sin icono propio del servidor: el de Haven
  const fix = () => {
    for (const l of document.querySelectorAll('link[rel~="icon"]')) {
      if ((l.getAttribute('href') || '').indexOf('/puente/icono-') !== 0) { l.removeAttribute('type'); l.setAttribute('href', ICON); }
    }
  };
  new MutationObserver(fix).observe(document.head, { subtree: true, childList: true, attributes: true, attributeFilter: ['href'] });
  fix();
})();

// Actualizar sola: cada minuto (y al volver a la app o al reconectarse) se fija si hay una version
// nueva. Si cambio solo el tema, lo cambia en el momento, sin recargar. Si cambio el programa,
// recarga cuando no molesta: con la app en segundo plano, o quieta y sin nada escrito, sin
// llamada de voz ni ventanas abiertas. Nadie tiene que tocar Ctrl+Shift+R ni cerrar la app.
// Tambien cuenta como programa nuevo un cambio de la llave de conexion (llave.js): una pestaña
// vieja, sin la llave, se recarga sola antes de que se termine el tiempo en que todavia entra.
(() => {
  let base = null, pendiente = false, ultimaAccion = Date.now();
  const leer = () => fetch('/puente/version', { cache: 'no-store', credentials: 'same-origin' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  for (const ev of ['pointerdown', 'keydown', 'touchstart', 'wheel']) addEventListener(ev, () => { ultimaAccion = Date.now(); }, { capture: true, passive: true });
  function temaNuevo() {
    // Primero se baja el tema nuevo y despues se le cambia la direccion a cada copia (Haven a veces
    // lo carga dos veces), asi no parpadea y Haven sigue manejando sus propios elementos
    const url = '/themes/discord-plus.theme.css?_=' + Date.now();
    const pre = document.createElement('link');
    pre.rel = 'preload'; pre.as = 'style'; pre.href = url;
    pre.addEventListener('load', () => {
      for (const l of document.querySelectorAll('link[rel="stylesheet"]')) if (/\/themes\/discord-plus\.theme\.css/.test(l.getAttribute('href') || '')) l.href = url;
      pre.remove();
    }, { once: true });
    pre.addEventListener('error', () => pre.remove(), { once: true });
    document.head.appendChild(pre);
  }
  function tranquilo() {
    const a = window.app;
    if (a && a.voice && a.voice.inVoice) return false; // en una llamada, nunca
    if (document.hidden) return true;
    if (Date.now() - ultimaAccion < 45000) return false;
    const escrito = [...document.querySelectorAll('textarea, input[type="text"], input:not([type]), [contenteditable="true"]')]
      .some(x => x.offsetParent !== null && String(x.value != null ? x.value : x.textContent).trim());
    if (escrito) return false;
    if (document.getElementById('puente-juegos') || document.getElementById('puente-mercado')) return false; // jugando o en el Marketplace: espera a que salga
    if ([...document.querySelectorAll('.modal-overlay, .jg-aviso-fondo')].some(x => x.offsetParent !== null && getComputedStyle(x).display !== 'none')) return false;
    return true;
  }
  function intentar() {
    if (!pendiente || !tranquilo()) return;
    pendiente = false;
    location.reload();
  }
  async function revisar() {
    const v = await leer();
    if (!v) return;
    if (!base) { base = v; return; }
    if (v.css !== base.css) { base.css = v.css; temaNuevo(); }
    if (v.js !== base.js) { base.js = v.js; pendiente = true; }
    intentar();
  }
  revisar();
  setInterval(revisar, 60000);
  setInterval(intentar, 10000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) intentar(); else revisar(); });
  addEventListener('focus', revisar);
  // al reconectarse (por ejemplo, despues de un reinicio del servidor)
  let t = 0;
  (function enganchar() {
    const s = window.app && window.app.socket;
    if (!s) { if (++t < 120) setTimeout(enganchar, 1000); return; }
    s.on('connect', () => setTimeout(revisar, 3000));
  })();
})();

// Version nueva de la app instalada (apps/): la pagina se actualiza sola, pero la app (el icono,
// los permisos) solo cambia al reinstalarla. Si la app es mas vieja que la del servidor, un aviso
// con "Actualizar": en Android baja el APK nuevo, que se instala encima sin perder nada; en Windows,
// desde la version 1.0.1 la app se actualiza sola y este aviso solo le aparece a la 1.0.0.
(() => {
  const ver = (a) => String(a || '0').split('.').map(n => parseInt(n, 10) || 0);
  const menor = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; };
  const ses = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch { return null; } return v; };
  let plataforma = null, actual = null;
  const w = navigator.userAgent.match(/CVChat\/([\d.]+)/);
  if (w) { plataforma = 'windows'; actual = w[1]; }
  else {
    const q = new URLSearchParams(location.search);
    // la de Google Play se actualiza desde la tienda: sin este aviso
    if (q.get('app') === 'play') ses('puente_app_play', '1');
    if (ses('puente_app_play')) return;
    if (q.get('app') === 'android') ses('puente_app_android', q.get('v') || '1.0.0');
    // la 1.0.1 y anteriores no avisan su version: se las reconoce porque Android abre la pagina desde la app
    else if (/^android-app:\/\/club\.circulovicioso\.chat/.test(document.referrer || '') && !ses('puente_app_android')) ses('puente_app_android', '1.0.0');
    if (ses('puente_app_android')) { plataforma = 'android'; actual = ses('puente_app_android'); }
  }
  if (!plataforma) return;
  if (plataforma === 'windows' && !menor(actual, '1.0.1')) return; // esa ya se actualiza sola
  setTimeout(async () => {
    const d = await fetch('/puente/descargas.json', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const ultima = d && d[plataforma] && d[plataforma].version;
    if (!ultima || !menor(actual, ultima)) return;
    const KEY = 'puente_app_luego_' + plataforma + '_' + ultima;
    try { if (Number(localStorage.getItem(KEY) || 0) > Date.now()) return; } catch { /* sigue */ }
    if (document.getElementById('puente-app-nueva')) return;
    const box = document.createElement('div'); box.id = 'puente-app-nueva'; box.setAttribute('role', 'dialog');
    const icon = document.createElement('div'); icon.className = 'pa-icono'; icon.textContent = '⬆️';
    const txt = document.createElement('div'); txt.className = 'pa-texto';
    const t1 = document.createElement('b'); t1.textContent = 'Hay una versión nueva de la app';
    const t2 = document.createElement('span');
    t2.textContent = plataforma === 'android' ? 'Tocá Actualizar, abrí el archivo cuando termine de bajar y tocá Instalar. No se pierde nada.' : 'Tocá Actualizar, abrí el instalador cuando termine y listo. Después se actualiza sola.';
    txt.append(t1, t2);
    const btns = document.createElement('div'); btns.className = 'pa-botones';
    const yes = document.createElement('a'); yes.className = 'pa-si'; yes.textContent = 'Actualizar';
    yes.href = plataforma === 'android' ? '/puente/descargas/CV-Chat-Android.apk' : '/puente/descargas/CV-Chat-Windows.exe';
    yes.setAttribute('download', '');
    const no = document.createElement('button'); no.type = 'button'; no.className = 'pa-no'; no.textContent = 'Más tarde';
    btns.append(yes, no); box.append(icon, txt, btns);
    const cerrar = (dias) => { try { localStorage.setItem(KEY, String(Date.now() + dias * 864e5)); } catch { /* nada */ } box.remove(); };
    no.addEventListener('click', () => cerrar(3));
    yes.addEventListener('click', () => setTimeout(() => cerrar(1), 300));
    const st = document.createElement('style');
    st.textContent = `#puente-app-nueva{position:fixed;left:50%;top:calc(.75rem + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:100003;width:min(26rem,calc(100vw - 24px));box-sizing:border-box;display:grid;grid-template-columns:auto 1fr;gap:.25rem .75rem;align-items:center;padding:.875rem 1rem;border-radius:.875rem;background:#2b2a30;color:#dbdee1;box-shadow:0 10px 32px rgba(0,0,0,.5);animation:puente-fade .2s ease-out}
#puente-app-nueva .pa-icono{grid-row:span 2;font-size:1.5rem}
#puente-app-nueva .pa-texto{display:flex;flex-direction:column;gap:.125rem;font-size:.875rem;line-height:1.35;color:#b5bac1}
#puente-app-nueva .pa-texto b{color:#f2f3f5;font-size:.9375rem}
#puente-app-nueva .pa-botones{display:flex;gap:.5rem;justify-content:flex-end}
#puente-app-nueva .pa-si,#puente-app-nueva .pa-no{display:inline-flex;align-items:center;min-height:2.25rem;padding:0 1rem;border:0;border-radius:.5rem;font:inherit;font-size:.875rem;font-weight:600;cursor:pointer;text-decoration:none}
#puente-app-nueva .pa-si{background:#5865f2;color:#fff}
#puente-app-nueva .pa-no{background:transparent;color:#b5bac1}`;
    document.head.appendChild(st);
    document.body.appendChild(box);
  }, 8000);
})();

// Leido en todos lados (leidos.js): lo que se lee en un dispositivo deja de estar en negrita en
// los otros que estan abiertos. Ademas, al volver a la app (o al reconectarse) se pide la cuenta
// del servidor, porque Haven se queda con la suya aunque el servidor ya tenga otra.
(() => {
  let t = 0;
  function aplicar(counts) {
    const a = window.app;
    if (!a || !a.unreadCounts || !counts) return;
    let cambio = false;
    for (const [code, n] of Object.entries(counts)) {
      const antes = a.unreadCounts[code] || 0;
      // el canal que se esta viendo nunca vuelve a negrita por esto (lo lee este mismo dispositivo)
      if (code === a.currentChannel && !document.hidden && n > antes) continue;
      if (antes === n) continue;
      a.unreadCounts[code] = n;
      try { a._updateBadge && a._updateBadge(code); } catch { /* sigue */ }
      cambio = true;
    }
    if (!cambio) return;
    for (const f of ['_updateNestedIndicators', '_updateDmSectionBadge', '_updateTabTitle', '_updateDesktopBadge']) {
      try { if (typeof a[f] === 'function') a[f](); } catch { /* sigue */ }
    }
  }
  function pedir() {
    const s = window.app && window.app.socket;
    if (!s || !s.connected) return;
    s.emit('puente-no-leidos', {}, (r) => { if (r && r.counts) aplicar(r.counts); });
  }
  (function enganchar() {
    const s = window.app && window.app.socket;
    if (!s || !window.app.unreadCounts) { if (++t < 120) setTimeout(enganchar, 1000); return; }
    s.on('puente-leido', (d) => aplicar(d && d.counts));
    s.on('connect', () => setTimeout(pedir, 2500));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(pedir, 800); });
    addEventListener('focus', () => setTimeout(pedir, 800));
    setTimeout(pedir, 5000);
  })();
})();

// Visor de fotos en el celu (puente-visor-borde): al deslizar, Haven corre la foto con el dedo y al
// soltar pasa a la siguiente. En la ultima (o en la primera hacia atras) no hay a donde pasar y la foto
// quedaba corrida a la mitad. Ahi se resiste un poco al arrastrarla, como en Discord, y al soltar
// vuelve a su lugar.
(function () {
  'use strict';
  let t = 0;
  (function enganchar() {
    const app = window.app, lb = document.getElementById('image-lightbox'), img = document.getElementById('lightbox-img');
    if (!app || !lb || !img || !app._iz || typeof app._lightboxNavigate !== 'function' || typeof app._izApply !== 'function') { if (++t < 120) setTimeout(enganchar, 1000); return; }
    // Hacia donde no hay otra foto: 1 despues de la ultima, -1 antes de la primera
    const sinOtra = (dir) => {
      const imgs = typeof app._getLightboxImages === 'function' ? app._getLightboxImages() : [];
      const i = app._lightboxIndex + dir;
      return !(app._lightboxIndex >= 0) || i < 0 || i >= imgs.length;
    };
    const navegar = app._lightboxNavigate;
    app._lightboxNavigate = function (dir) {
      const antes = this._lightboxIndex;
      const r = navegar.apply(this, arguments);
      if (this._lightboxIndex === antes) { try { this._izApply(true); } catch { /* sigue */ } }
      return r;
    };
    // Despues del de Haven (se agrega mas tarde): solo cambia cuanto se corre en el borde
    lb.addEventListener('pointermove', (e) => {
      const g = app._iz && app._iz.gesture;
      if (!g || !g.swiping || g.pinch) return;
      const dx = e.clientX - g.x0;
      if (dx && sinOtra(dx < 0 ? 1 : -1)) img.style.transform = `translateX(${dx / 3}px)`;
    });
  })();
})();

// Reacciones: cuando cambia la cantidad, el numero se mueve como en Discord. Si sube, el que estaba
// se va para arriba y el nuevo entra desde abajo; si baja, al reves. Solo cuando cambia en vivo
// (Haven redibuja la fila de reacciones del mensaje), no al cargar los mensajes. El numero queda
// como texto del boton igual que antes; el viejo es solo un dibujo (::before) mientras se mueve.
(function () {
  'use strict';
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
})();

// Lo que se escribe queda como se escribio, como en Discord: una linea de solo guiones o guiones
// bajos (Haven la volvia una raya casi invisible y el mensaje parecia vacio) y los asteriscos
// sueltos, separados por espacios (Haven los tomaba como negrita o cursiva y se comia varios:
// "**********" quedaba mas corto). Se cambian por unos caracteres que Haven no toca y se
// devuelven al final. (puente-texto-tal-cual)
(function () {
  'use strict';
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
})();

// Editar un mensaje en el celu como en Discord: el texto pasa al mismo cuadro de escribir, arriba
// aparece "Editando mensaje" con una X para cancelar, el mensaje se marca en el chat y el cambio se
// guarda con el mismo boton de enviar. Por dentro sigue siendo la edicion de Haven (la abre en el
// mensaje, escondida, y al enviar le pasa el texto y aprieta su Guardar), asi que guarda igual que
// siempre: mensajes cifrados, fotos que van juntas, borrar si queda vacio. Lo que se estaba
// escribiendo antes vuelve al terminar. Solo en el chat principal; en hilos y en la ventanita de
// mensajes directos sigue como estaba. (puente-editando)
(function () {
  'use strict';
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
    if (typeof app.switchChannel === 'function') {
      const cambiar = app.switchChannel;
      app.switchChannel = function () {
        if (ed) { const e = ed; terminar(false); const btn = e.msgEl.querySelector('.edit-cancel-btn'); if (btn) btn.click(); if (input()) poner(e.borrador); }
        return cambiar.apply(this, arguments);
      };
    }
  })();
})();

// Mensajes directos: las fotos y videos salen sin la ubicacion, como en los canales. En los canales
// la quita el servidor, pero en un MD el archivo llega cifrado y el servidor no lo puede abrir; asi
// que se quita aca, en el telefono o la PC de quien lo manda, justo antes de cifrarlo. Sin volver a
// comprimir nada (la foto queda igual): JPEG, PNG y WebP pierden los datos de la camara como en
// Haven (src/imageMetadata.js; se deja solo la orientacion); en HEIC y otros con EXIF se borran los
// datos de GPS; en los videos (MP4, MOV) se borra la ubicacion que guarda el telefono. Lo que no se
// reconoce o no se puede leer bien queda como estaba. (puente-md-sin-ubicacion)
var puenteSinUbicacion = (function () {
  'use strict';
  const latin = (b, a, z) => { let t = ''; for (let i = a; i < z && i < b.length; i++) t += String.fromCharCode(b[i]); return t; };
  const cat = (parts) => { let n = 0; for (const p of parts) n += p.length; const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
  const u16be = (b, o) => (b[o] << 8) | b[o + 1];
  const u32be = (b, o) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
  const u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + ((b[o + 3] << 24) >>> 0);

  // ── JPEG: fuera APP1 (EXIF, XMP), APP13 (IPTC) y comentarios; la orientacion se vuelve a poner
  function orientacion(seg) {
    if (seg.length < 14 || latin(seg, 0, 6) !== 'Exif\0\0') return 0;
    const t = seg.subarray(6), le = latin(t, 0, 2) === 'II';
    if (!le && latin(t, 0, 2) !== 'MM') return 0;
    const r16 = (o) => (le ? t[o] | (t[o + 1] << 8) : u16be(t, o));
    const r32 = (o) => (le ? u32le(t, o) : u32be(t, o));
    const ifd = r32(4);
    if (ifd + 2 > t.length) return 0;
    const n = r16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (e + 12 > t.length) return 0;
      if (r16(e) === 0x0112) { const v = r16(e + 8); return v >= 1 && v <= 8 ? v : 0; }
    }
    return 0;
  }
  function app1Orientacion(o) {
    return new Uint8Array([0xFF, 0xE1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4D, 0x4D, 0x00, 0x2A, 0x00, 0x00, 0x00, 0x08,
      0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, o, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  }
  function jpeg(b) {
    if (b[0] !== 0xFF || b[1] !== 0xD8) return null;
    const out = [b.subarray(0, 2)];
    let ori = 0, fuera = false, p = 2;
    while (p + 4 <= b.length) {
      if (b[p] !== 0xFF) return null;
      const m = b[p + 1];
      if (m === 0xFF) { p++; continue; }
      if (m === 0xDA || m === 0xD9) break;
      const len = u16be(b, p + 2);
      if (len < 2 || p + 2 + len > b.length) return null;
      if (m === 0xE1 || m === 0xED || m === 0xFE) {
        if (m === 0xE1 && !ori) ori = orientacion(b.subarray(p + 4, p + 2 + len));
        fuera = true;
      } else out.push(b.subarray(p, p + 2 + len));
      p += 2 + len;
    }
    if (!fuera) return null;
    if (ori > 1) out.splice(out.length > 1 && out[1][1] === 0xE0 ? 2 : 1, 0, app1Orientacion(ori));
    out.push(b.subarray(p));
    return cat(out);
  }
  // ── PNG: fuera eXIf y los textos
  const PNG_FUERA = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME']);
  function png(b) {
    if (b.length < 8 || latin(b, 0, 8) !== '\x89PNG\r\n\x1a\n') return null;
    const out = [b.subarray(0, 8)];
    let fuera = false, p = 8;
    while (p + 12 <= b.length) {
      const len = u32be(b, p), fin = p + 12 + len;
      if (fin > b.length) return null;
      const tipo = latin(b, p + 4, p + 8);
      if (PNG_FUERA.has(tipo)) fuera = true; else out.push(b.subarray(p, fin));
      p = fin;
      if (tipo === 'IEND') break;
    }
    return fuera ? cat(out) : null;
  }
  // ── WebP: fuera EXIF y XMP
  function webp(b) {
    if (b.length < 12 || latin(b, 0, 4) !== 'RIFF' || latin(b, 8, 12) !== 'WEBP') return null;
    const partes = [];
    let fuera = false, p = 12;
    while (p + 8 <= b.length) {
      const cc = latin(b, p, p + 4), size = u32le(b, p + 4), fin = p + 8 + size + (size & 1);
      if (p + 8 + size > b.length) return null;
      if (cc === 'EXIF' || cc === 'XMP ') fuera = true; else partes.push(b.slice(p, Math.min(fin, b.length)));
      p = fin;
    }
    if (!fuera) return null;
    const x = partes.find((c) => latin(c, 0, 4) === 'VP8X');
    if (x) x[8] &= ~0x0C;
    const cuerpo = cat(partes), hdr = new Uint8Array(12);
    hdr.set([0x52, 0x49, 0x46, 0x46], 0);
    const n = cuerpo.length + 4;
    hdr.set([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255], 4);
    hdr.set([0x57, 0x45, 0x42, 0x50], 8);
    return cat([hdr, cuerpo]);
  }
  // ── Otros con EXIF (HEIC, TIFF...): se vacia el bloque de GPS ahi mismo, sin mover nada
  const TAM = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
  function gpsTiff(b, base) {
    const le = b[base] === 0x49;
    const r16 = (o) => (le ? b[o] | (b[o + 1] << 8) : u16be(b, o));
    const r32 = (o) => (le ? u32le(b, o) : u32be(b, o));
    const ifd0 = base + r32(base + 4);
    if (ifd0 + 2 > b.length) return false;
    const n = r16(ifd0);
    for (let i = 0; i < n; i++) {
      const e = ifd0 + 2 + i * 12;
      if (e + 12 > b.length) return false;
      if (r16(e) !== 0x8825) continue;
      const g = base + r32(e + 8);
      if (g + 2 > b.length) return false;
      const m = r16(g);
      if (g + 2 + m * 12 > b.length) return false;
      for (let j = 0; j < m; j++) {
        const f = g + 2 + j * 12;
        const largo = (TAM[r16(f + 2)] || 1) * r32(f + 4);
        if (largo > 4) { const o = base + r32(f + 8); if (o + largo <= b.length) b.fill(0, o, o + largo); }
        b.fill(0, f, f + 12);
      }
      return true;
    }
    return false;
  }
  function exifSuelto(b) {
    let cambio = false, desde = 0;
    for (let k = 0; k < 8; k++) {
      let i = -1;
      for (let p = desde; p + 10 <= b.length; p++) {
        if (b[p] === 0x45 && b[p + 1] === 0x78 && b[p + 2] === 0x69 && b[p + 3] === 0x66 && b[p + 4] === 0 && b[p + 5] === 0 &&
            ((b[p + 6] === 0x4D && b[p + 7] === 0x4D && b[p + 8] === 0 && b[p + 9] === 0x2A) || (b[p + 6] === 0x49 && b[p + 7] === 0x49 && b[p + 8] === 0x2A && b[p + 9] === 0))) { i = p; break; }
      }
      if (i < 0) break;
      try { if (gpsTiff(b, i + 6)) cambio = true; } catch { /* sigue */ }
      desde = i + 10;
    }
    return cambio;
  }
  // ── Videos (MP4, MOV, 3GP): la ubicacion vive en moov. El cuadro ©xyz / loci pasa a ser "free"
  // (relleno que los reproductores saltean) con los datos en cero, y la de los iPhone (ISO 6709,
  // "+34.6037-058.3816/") queda en ceros. Mismo tamano: no se mueve nada del video.
  function video(b) {
    if (b.length < 16 || latin(b, 4, 8) !== 'ftyp') return false;
    // Se recorre la estructura (no se buscan bytes sueltos): los cuadros hijos de [a, z)
    const hijos = (a, z) => {
      const out = [];
      let p = a;
      while (p + 8 <= z) {
        let size = u32be(b, p), h = 8;
        if (size === 1) { if (p + 16 > z) break; size = u32be(b, p + 8) * 4294967296 + u32be(b, p + 12); h = 16; }
        else if (size === 0) size = z - p;
        if (size < h || p + size > z) break;
        out.push({ tipo: latin(b, p + 4, p + 8), p, datos: p + h, fin: p + size });
        p += size;
      }
      return out;
    };
    const moov = hijos(0, b.length).find((x) => x.tipo === 'moov');
    if (!moov) return false;
    let cambio = false;
    const borrar = (x) => { b.set([0x66, 0x72, 0x65, 0x65], x.p + 4); b.fill(0, x.datos, x.fin); cambio = true; };
    // La de los iPhone (ISO 6709, "+34.6037-058.3816/") en un cuadro meta: los numeros en cero
    const iso = (x) => {
      const txt = latin(b, x.datos, x.fin);
      const re = /[+-]\d{1,3}\.\d+[+-]\d{1,3}\.\d+(?:[+-]\d+(?:\.\d+)?)?(?:CRS[^/]{0,40})?\//g;
      let m;
      while ((m = re.exec(txt))) {
        for (let k = 0; k < m[0].length; k++) { const ch = m[0].charCodeAt(k); if (ch >= 48 && ch <= 57) b[x.datos + m.index + k] = 0x30; }
        cambio = true;
      }
    };
    const udta = (x) => { for (const y of hijos(x.datos, x.fin)) { if (y.tipo === '\xA9xyz' || y.tipo === 'loci') borrar(y); else if (y.tipo === 'meta') iso(y); } };
    for (const x of hijos(moov.datos, moov.fin)) {
      if (x.tipo === 'udta') udta(x);
      else if (x.tipo === 'meta') iso(x);
      else if (x.tipo === 'trak') for (const y of hijos(x.datos, x.fin)) { if (y.tipo === 'udta') udta(y); else if (y.tipo === 'meta') iso(y); }
    }
    return cambio;
  }
  // Recibe los bytes del archivo y devuelve los mismos o los limpios
  return function (buf) {
    try {
      const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
      const limpio = jpeg(b) || png(b) || webp(b);
      if (limpio) return limpio.buffer.slice(limpio.byteOffset, limpio.byteOffset + limpio.byteLength);
      const copia = new Uint8Array(b);
      if (video(copia) || exifSuelto(copia)) return copia.buffer;
    } catch (err) { console.warn('[puente] ubicacion del archivo:', err); }
    return buf;
  };
})();
(function () {
  'use strict';
  let t = 0;
  (function enganchar() {
    const app = window.app;
    if (!app || typeof app._e2eEncryptBytes !== 'function') { if (++t < 120) setTimeout(enganchar, 500); return; }
    const cifrar = app._e2eEncryptBytes;
    app._e2eEncryptBytes = function (partner, buf) {
      return cifrar.call(this, partner, puenteSinUbicacion(buf));
    };
    document.documentElement.classList.add('puente-md-sin-ubicacion');
  })();
})();

// Mensajes directos ordenados como en Discord: arriba la conversacion con el ultimo mensaje,
// mandado o recibido. Haven tiene ese orden ("recientes") pero viene apagado y sin datos (nunca
// sabe cuando fue el ultimo mensaje): la fecha la da leidos.js al conectarse y despues se pone al
// dia con cada mensaje que llega. Si alguien eligio orden alfabetico en Haven, se respeta.
// (puente-dm-recientes)
(function () {
  'use strict';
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
})();

// Telefonos plegables (Galaxy Z Fold y otros): si se abre CV Chat con la pantalla grande y despues
// se cierra el telefono, Chrome a veces se queda con el ancho de la pantalla grande y achica todo
// para que entre (se ve la version de PC en chiquito). Cuando la pagina quedo mas ancha que la
// pantalla, o achicada, se le vuelve a pasar a Chrome el ancho de la pantalla para que la acomode,
// como si se abriera de nuevo. Una ventana nunca es mas ancha que la pantalla, y CV Chat no deja
// alejar el zoom, asi que en cualquier otro caso no hace nada. (puente-plegable)
(function () {
  'use strict';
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
})();

// En la PC (el navegador o la app de la PC, en Windows, Mac o Linux): nunca el cartel del sistema,
// con su ruido. Alcanza con los sonidos de CV Chat. Sin carteles de mensajes ni de llamadas, y sin
// notificaciones del servidor: la suscripcion de esta PC se borra y no se vuelve a pedir (el
// servidor tampoco la acepta, puente.js). En el celular, todo sigue igual.
// (puente-sin-avisos-pc)
(function () {
  'use strict';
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
})();

// Cuenta unica (cuenta.js): la sesion del chat vale tambien para la web y el foro
// (una cookie de todo el dominio). Si se entro desde la web o el foro (?volver= en
// el inicio, login.js), se vuelve ahi. "Salir" sale tambien de la web y del foro.
(function () {
  'use strict';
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
})();

// "/foro <texto>" en el cuadro de escribir: busca en el foro (foro-lector.js) sin mandar nada al
// canal. Cada resultado se abre en el foro o se pega su enlace en el mensaje.
(function () {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const st = el('style');
  st.textContent = '#puente-foro-buscar{position:fixed;inset:0;z-index:10050;display:flex;align-items:flex-start;justify-content:center;padding:8vh 12px 12px;background:rgba(0,0,0,.6)}'
    + '#puente-foro-buscar .pfb{width:100%;max-width:620px;max-height:80vh;display:flex;flex-direction:column;background:var(--bg-secondary,#2b2d31);border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.5);overflow:hidden}'
    + '#puente-foro-buscar .pfb-cab{display:flex;gap:8px;padding:12px;border-bottom:1px solid rgba(255,255,255,.08)}'
    + '#puente-foro-buscar input{flex:1;min-width:0;padding:10px 12px;border-radius:8px;border:0;background:var(--bg-tertiary,#1e1f22);color:inherit;font:inherit}'
    + '#puente-foro-buscar .pfb-x{border:0;background:none;color:inherit;font-size:22px;cursor:pointer;padding:0 8px}'
    + '#puente-foro-buscar .pfb-lista{overflow:auto;padding:6px}'
    + '#puente-foro-buscar .pfb-item{display:block;padding:10px 12px;border-radius:8px;color:inherit;text-decoration:none}'
    + '#puente-foro-buscar .pfb-item:hover{background:rgba(255,255,255,.06)}'
    + '#puente-foro-buscar .pfb-t{font-weight:700}'
    + '#puente-foro-buscar .pfb-m{font-size:12px;opacity:.7;margin:2px 0 4px}'
    + '#puente-foro-buscar .pfb-x2{font-size:13px;opacity:.85;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}'
    + '#puente-foro-buscar .pfb-pegar{margin-top:6px;font-size:12px;border:0;border-radius:6px;padding:4px 10px;background:var(--accent,#5865f2);color:#fff;cursor:pointer}'
    + '#puente-foro-buscar .pfb-nada{padding:18px;text-align:center;opacity:.75}';
  document.head.appendChild(st);
  const input = () => byId('message-input');
  function cerrar() { const o = byId('puente-foro-buscar'); if (o) o.remove(); }
  async function buscar(q, lista) {
    lista.textContent = '';
    lista.appendChild(el('div', 'pfb-nada', 'Buscando en el foro…'));
    try {
      const r = await fetch('/puente/api/foro/buscar?q=' + encodeURIComponent(q), { headers: { Authorization: 'Bearer ' + (localStorage.getItem('haven_token') || '') } });
      const d = await r.json().catch(() => ({}));
      lista.textContent = '';
      if (!r.ok) { lista.appendChild(el('div', 'pfb-nada', d.error || 'No se pudo buscar.')); return; }
      if (!d.resultados.length) { lista.appendChild(el('div', 'pfb-nada', 'No hay temas del foro con "' + q + '".')); return; }
      for (const t of d.resultados) {
        const a = el('a', 'pfb-item'); a.href = t.url; a.target = '_blank'; a.rel = 'noopener';
        a.appendChild(el('div', 'pfb-t', t.tema));
        a.appendChild(el('div', 'pfb-m', t.canal + ' · ' + t.autor + ' · ' + new Date(t.fecha).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + (t.respuestas ? ' · ' + t.respuestas + (t.respuestas === 1 ? ' respuesta' : ' respuestas') : '')));
        if (t.texto) a.appendChild(el('div', 'pfb-x2', t.texto));
        const pegar = el('button', 'pfb-pegar', 'Pegar el enlace en el mensaje');
        pegar.type = 'button';
        pegar.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const i = input(); if (i) { i.value = (i.value ? i.value + ' ' : '') + t.url; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); } cerrar(); });
        a.appendChild(pegar);
        lista.appendChild(a);
      }
    } catch { lista.textContent = ''; lista.appendChild(el('div', 'pfb-nada', 'No hay conexión.')); }
  }
  function abrir(q) {
    cerrar();
    const o = el('div'); o.id = 'puente-foro-buscar';
    const box = el('div', 'pfb'), cab = el('form', 'pfb-cab'), campo = el('input'), x = el('button', 'pfb-x', '×'), lista = el('div', 'pfb-lista');
    campo.type = 'search'; campo.placeholder = 'Buscar en el foro'; campo.value = q; x.type = 'button'; x.setAttribute('aria-label', 'Cerrar');
    cab.append(campo, x); box.append(cab, lista); o.appendChild(box); document.body.appendChild(o);
    cab.addEventListener('submit', (e) => { e.preventDefault(); if (campo.value.trim().length >= 2) buscar(campo.value.trim(), lista); });
    x.addEventListener('click', cerrar);
    o.addEventListener('click', (e) => { if (e.target === o) cerrar(); });
    o.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });
    if (q.length >= 2) buscar(q, lista); else lista.appendChild(el('div', 'pfb-nada', 'Escribí qué buscar en el foro.'));
    setTimeout(() => campo.focus(), 30);
  }
  window.puenteForoBuscar = { abierto: () => !!byId('puente-foro-buscar'), cerrar };
  let t = 0;
  (function enganchar() {
    const app = window.app;
    if (!app || typeof app._sendMessage !== 'function' || !input()) { if (++t < 120) setTimeout(enganchar, 1000); return; }
    const enviar = app._sendMessage;
    app._sendMessage = function () {
      const i = input();
      const m = i && /^\/foro(?:\s+([\s\S]*))?$/i.exec(i.value.trim());
      if (m) {
        i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true }));
        try { this._hideSlashDropdown && this._hideSlashDropdown(); this._hideMentionDropdown && this._hideMentionDropdown(); } catch { /* */ }
        abrir((m[1] || '').trim());
        return;
      }
      return enviar.apply(this, arguments);
    };
  })();
})();

// Los avisos del foro (foro-servicio.js): un cartelito abajo, que lleva al foro
(function () {
  'use strict';
  const st = document.createElement('style');
  st.textContent = '#puente-aviso-cartel{position:fixed;right:16px;bottom:16px;z-index:10060;display:flex;flex-direction:column;gap:8px;max-width:min(360px,calc(100vw - 32px))}'
    + '#puente-aviso-cartel a{display:block;padding:12px 14px;border-radius:10px;background:var(--bg-secondary,#2b2d31);color:inherit;text-decoration:none;box-shadow:0 8px 28px rgba(0,0,0,.45);border-left:3px solid #ee2d6f;animation:puenteAvisoEntra .25s ease-out}'
    + '#puente-aviso-cartel b{display:block;font-size:13px;margin-bottom:2px}#puente-aviso-cartel span{font-size:12px;opacity:.8;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}'
    + '@keyframes puenteAvisoEntra{from{transform:translateY(12px);opacity:0}}';
  document.head.appendChild(st);
  function mostrar(d) {
    let box = document.getElementById('puente-aviso-cartel');
    if (!box) { box = document.createElement('div'); box.id = 'puente-aviso-cartel'; document.body.appendChild(box); }
    const a = document.createElement('a');
    a.href = d.url || '#'; a.target = '_blank'; a.rel = 'noopener';
    const b = document.createElement('b'); b.textContent = d.title || 'El foro'; a.appendChild(b);
    if (d.body) { const s2 = document.createElement('span'); s2.textContent = d.body; a.appendChild(s2); }
    a.addEventListener('click', () => a.remove());
    box.appendChild(a);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => a.remove(), 9000);
  }
  let t = 0;
  (function enganchar() {
    const s3 = window.app && window.app.socket;
    if (!s3 || typeof s3.on !== 'function') { if (++t < 120) setTimeout(enganchar, 1000); return; }
    s3.on('puente-aviso', mostrar);
  })();
})();

// Los mensajes privados del foro, en CV Chat (foro-servicio.js): son el principio de la misma conversacion.
//  - Con quien tambien tiene la cuenta del foro unida: en su mensaje directo, arriba de todo, lo que se
//    hablaron en el foro (no estaba cifrado) y al final de eso el cartel de que desde ahi esta cifrado.
//  - Con quien tiene solo cuenta del foro: se lee igual, en el chat, pero no hay mensajes privados con esa
//    persona hasta que una su cuenta del foro con CV Chat.
// La lista de mensajes directos, la misma en todo el sistema: solo las conversaciones donde alguna vez hubo
// un mensaje (las que se abrieron y quedaron vacias no aparecen, salvo la que se esta mirando o si se
// hablaron en el foro), y las del foro con quien no tiene conversacion en CV Chat.
// Y /app?mensajes=1 (el boton de mensajes de la barra de la web y del foro) abre los mensajes directos, y
// en la ventanita de mensajes de la web y del foro (barra.js) el chat abre directo la lista.
(function () {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const token = () => { try { return localStorage.getItem('haven_token') || ''; } catch { return ''; } };
  const fecha = (t) => new Date(t).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const api = (q) => fetch('/puente/api/foro/privados' + q, { headers: { Authorization: 'Bearer ' + token() } }).then(r => r.json()).catch(() => null);
  const chans = () => (window.app && Array.isArray(window.app.channels) ? window.app.channels : []);
  // Las conversaciones sin ningun mensaje (se abrieron y nunca se escribio) no cuentan como
  // "conversacion en CV Chat": la fila del foro sigue siendo del foro.
  const vacios = new Set(), recien = new Set();
  let vaciosListo = false;
  const dmCon = (id) => {
    // Hasta que el servidor diga cuales conversaciones estan vacias, la fila del foro manda:
    // no se abre un DM que capaz se creo vacio al tocarla antes.
    if (!vaciosListo) return null;
    return chans().find(c => c && c.is_dm && !c.is_group && c.dm_target && c.dm_target.id === id && !vacios.has(c.code));
  };
  const unico = (c) => (c.cuentas.length === 1 && c.cuentas[0]) || null;

  // El servidor (vincular.js, /puente/api/dm/huerfanos) dice cuales DMs quedaron con una sola
  // persona y el nombre que tenia la otra cuenta antes de eliminarse.
  async function pedirHuerfanos() {
    try {
      const r = await fetch('/puente/api/dm/huerfanos', { headers: { Authorization: 'Bearer ' + token() }, cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      huerfanos.clear();
      huerfanosPeer.clear();
      huerfanosSuyos.clear();
      huerfanosOcultos.clear();
      for (const x of (d && d.huerfanos) || []) {
        if (!x || !x.code) continue;
        huerfanos.set(x.code, String(x.nombre || ''));
        let jwk = null;
        try { jwk = x.peer_public_key ? JSON.parse(x.peer_public_key) : null; } catch { /* clave invalida */ }
        if (x.peer_id && jwk && jwk.x && jwk.y) huerfanosPeer.set(x.code, { id: Number(x.peer_id), jwk });
        if (x.quedanSuyos) huerfanosSuyos.add(x.code);
        if (x.oculto) huerfanosOcultos.add(x.code);
      }
      // La lista de DMs (mas arriba en este archivo) tambien necesita saber cuales son huerfanos
      // para no ponerles la foto del propio usuario.
      window.__puenteDmHuerfanos = huerfanos;
      repararE2E();
      try { document.dispatchEvent(new Event('puente-dm-huerfanos')); } catch { /* sin DOM */ }
      aplicar();
      ponerAvisoHuerfano();
    } catch { /* sin red */ }
  }
  // "Ocultar de mi lista" / "Volver a mostrar": se guarda en el servidor (vale en todos los
  // dispositivos) y se puede deshacer con "Mostrar" al final de la lista.
  async function ocultarHuerfano(code, oculto) {
    try {
      const r = await fetch('/puente/api/dm/huerfanos/ocultar', {
        method: 'POST', cache: 'no-store',
        headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, oculto }),
      });
      if (!r.ok) return;
      if (oculto) huerfanosOcultos.add(code); else huerfanosOcultos.delete(code);
      if (oculto) verOcultos = false;
      // (la conversacion abierta sigue a la vista; sale de la lista al cambiar a otra)
      aplicar();
      ponerAvisoHuerfano();
    } catch { /* sin red: queda como estaba */ }
  }
  // Haven marca el DM huerfano como "con vos mismo" (dm_target = tu usuario) y usa tu clave
  // publica. Con la clave publica de la persona que se fue, el cliente deriva el mismo secreto
  // ECDH que se uso al escribir y puede leer los mensajes propios que quedaron cifrados.
  function repararE2E() {
    const app = window.app;
    if (!app || !Array.isArray(app.channels) || !huerfanosPeer.size) return;
    if (!app._dmPublicKeys) app._dmPublicKeys = {};
    for (const [code, p] of huerfanosPeer) {
      const ch = app.channels.find(c => c && c.code === code);
      if (!ch) continue;
      if (!ch.dm_target || ch.dm_target.id !== p.id) ch.dm_target = { id: p.id, username: huerfanos.get(code) || 'Cuenta eliminada' };
      ch.is_self_dm = 0;
      app._dmPublicKeys[p.id] = p.jwk;
    }
    // Si la conversacion huerfana ya esta abierta, volver a cargarla una vez para que Haven
    // descifre con la clave corregida (si el dispositivo tiene la clave privada de la cuenta).
    const actual = app.currentChannel;
    if (actual && huerfanosPeer.has(actual) && !redecifrado.has(actual)) {
      redecifrado.add(actual);
      setTimeout(() => { try { if (window.app && window.app.currentChannel === actual) window.app.switchChannel(actual); } catch { /* nada */ } }, 120);
    }
  }

  function marcarHuerfanos() {
    repararE2E();
    const list = byId('dm-list'), app = window.app;
    if (!list || !app) return;
    for (const it of list.querySelectorAll('.dm-item[data-code]')) {
      const code = it.dataset.code;
      if (!huerfanos.has(code)) {
        it.classList.remove('puente-dm-huerfano', 'puente-dm-oculto');
        continue;
      }
      it.classList.toggle('puente-dm-oculto', huerfanosOcultos.has(code) && !verOcultos && code !== app.currentChannel);
      const nombre = huerfanos.get(code);
      const texto = nombre ? `${nombre} (cuenta eliminada)` : 'Cuenta eliminada';
      const name = it.querySelector('.channel-name');
      if (name && name.textContent !== texto) name.textContent = texto;
      it.classList.add('puente-dm-huerfano');
      it.title = nombre
        ? `La cuenta de ${nombre} fue eliminada.`
        : 'La otra persona eliminó su cuenta.';
    }
    // Al final de la lista: cuantas hay ocultas, con "Mostrar" (o "Ocultar" si se estan viendo)
    const ocultas = [...list.querySelectorAll('.dm-item[data-code]')].filter(it => huerfanosOcultos.has(it.dataset.code)).length;
    let pie = list.querySelector('.puente-dm-ocultas');
    if (!ocultas) { if (pie) pie.remove(); }
    else {
      const texto = verOcultos
        ? 'Ocultar las conversaciones de cuentas eliminadas'
        : (ocultas === 1 ? '1 conversación oculta (cuenta eliminada) · Mostrar' : `${ocultas} conversaciones ocultas (cuentas eliminadas) · Mostrar`);
      if (!pie) {
        pie = el('div', 'puente-dm-ocultas');
        pie.setAttribute('role', 'button');
        pie.tabIndex = 0;
        const alternar = () => { verOcultos = !verOcultos; aplicar(); };
        pie.addEventListener('click', alternar);
        pie.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(); } });
      }
      if (pie.textContent !== texto) pie.textContent = texto;
      if (pie !== list.lastElementChild) list.appendChild(pie);
    }
    // La cabecera del DM abierto también dice el nombre viejo, no el tuyo.
    if (huerfanos.has(app.currentChannel)) {
      const cab = byId('channel-header-name');
      if (cab) {
        const nombre = huerfanos.get(app.currentChannel);
        const texto = nombre ? `@ ${nombre} (cuenta eliminada)` : '@ Cuenta eliminada';
        if (cab.textContent !== texto) cab.textContent = texto;
        cab.title = 'La otra persona eliminó su cuenta.';
      }
    }
  }

  // Arriba de la conversacion con una cuenta eliminada, un solo aviso (sin contar mensajes: no hay
  // forma segura de saber cuantos se borraron), con "Ocultar de mi lista" / "Volver a mostrar".
  let avisoPoniendo = false;
  function ponerAvisoHuerfano() {
    if (avisoPoniendo) return;
    const app = window.app, msgs = byId('messages');
    if (!msgs) return;
    const code = app && app.currentChannel;
    let caja = msgs.querySelector('.puente-dm-aviso-huerfano');
    if (!code || !huerfanos.has(code)) { if (caja) caja.remove(); return; }
    const nombre = huerfanos.get(code) || '';
    const quien = nombre || 'La otra persona';
    const texto = huerfanosSuyos.has(code)
      ? `${quien} eliminó su cuenta. Sus mensajes quedaron sin nombre ("Usuario eliminado").`
      : `${quien} eliminó su cuenta y sus mensajes se borraron con ella. Lo que escribiste vos sigue acá.`;
    const oculto = huerfanosOcultos.has(code);
    const firma = code + '|' + texto + '|' + oculto;
    avisoPoniendo = true;
    try {
      if (!caja || caja.dataset.firma !== firma) {
        if (caja) caja.remove();
        caja = el('div', 'puente-dm-aviso-huerfano');
        caja.dataset.firma = firma;
        caja.appendChild(el('span', 'puente-dm-aviso-texto', texto));
        const b = el('button', 'puente-dm-aviso-btn', oculto ? 'Volver a mostrar en mi lista' : 'Ocultar de mi lista');
        b.type = 'button';
        b.addEventListener('click', () => { b.disabled = true; ocultarHuerfano(code, !oculto); });
        caja.appendChild(b);
      }
      if (msgs.firstElementChild !== caja) msgs.insertBefore(caja, msgs.firstChild);
    } finally { avisoPoniendo = false; }
  }

  const COLORES = ['#5865f2', '#3ba55d', '#faa61a', '#ed4245', '#eb459e', '#9b59b6', '#1abc9c'];
  const color = (s) => COLORES[[...String(s)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7) % COLORES.length];
  const AVISO = '⚠️ Estos mensajes son del foro: no están cifrados (el foro los guardaba como texto común).';
  const CIFRADO = '🔒 Desde acá, los mensajes son de CV Chat y están cifrados de punta a punta: solo los pueden leer ustedes dos.';
  // Las conversaciones del foro se muestran al final de la lista, como siempre. El historial del foro
  // dentro de un DM se muestra solo con la cuenta unida de esa persona; nunca en el DM de una cuenta
  // eliminada (Haven lo marca como "con vos mismo") ni en el de uno mismo.
  const MOSTRAR_FORO = true;
  // DMs que quedaron con una sola persona porque la otra elimino su cuenta. Haven los muestra como
  // "con vos mismo"; aca se guarda el nombre que tenian para marcarlos como cuenta eliminada.
  const huerfanos = new Map();
  // Y la clave publica ECDH de esa persona, para que el cliente pueda derivar el mismo secreto y
  // leer los mensajes propios que quedaron cifrados (la privada se fue con la cuenta).
  const huerfanosPeer = new Map(); // code -> { id, jwk }
  const huerfanosSuyos = new Set(); // los que conservan mensajes de la persona que se fue
  const huerfanosOcultos = new Set(); // los que este usuario saco de su lista
  let verOcultos = false; // "Mostrar" al final de la lista (hasta recargar)
  const redecifrado = new Set();

  const st = el('style');
  st.textContent = '#dm-list .puente-dm-vacio{display:none!important}'
    + '#dm-list .dm-item.puente-dm-huerfano .channel-name{color:#96969e;font-style:italic}'
    + '#dm-list .dm-item.puente-dm-huerfano .channel-hash{opacity:.55}'
    + '#dm-list .puente-dm-avatar.puente-dm-avatar-huerfano{display:flex;align-items:center;justify-content:center;background:#2b2d31;color:#96969e;font-weight:700;border-radius:50%;width:2rem;height:2rem;font-size:.95rem;flex:0 0 auto}'
    + '@media (max-width:768px){#dm-list .puente-dm-avatar.puente-dm-avatar-huerfano{width:2.5rem;height:2.5rem;font-size:1.0625rem}}'
    + '#dm-list .dm-item.puente-dm-oculto{display:none!important}'
    + '#dm-list .puente-dm-ocultas{margin:6px .5rem 10px;padding:6px .5rem;border-radius:.375rem;color:#80848e;font-size:.8125rem;cursor:pointer;text-align:center}'
    + '#dm-list .puente-dm-ocultas:hover{background:#29292e;color:#dbdee1}'
    + '.puente-dm-aviso-huerfano{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:10px 16px;padding:8px 12px;border-left:3px solid #4e5058;background:#232428;color:#b5bac1;font-size:13px;border-radius:4px}'
    + '.puente-dm-aviso-huerfano .puente-dm-aviso-texto{flex:1 1 220px}'
    + '.puente-dm-aviso-huerfano .puente-dm-aviso-btn{flex:0 0 auto;background:#2b2d31;color:#dbdee1;border:1px solid #3f4147;border-radius:4px;padding:5px 10px;font-size:12.5px;cursor:pointer;min-height:2rem}'
    + '.puente-dm-aviso-huerfano .puente-dm-aviso-btn:hover{background:#35373c}'
    // (las mismas medidas que las conversaciones del chat, discord-plus.theme.css)
    + '#dm-list .puente-dm-foro{display:flex;align-items:center;cursor:pointer;min-height:2.75rem;gap:.75rem;margin:1px .5rem;padding:.25rem .5rem;border-radius:.375rem}'
    + '#dm-list .puente-dm-foro:hover{background:#29292e}'
    + '#dm-list .puente-dm-foro .channel-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.9375rem;font-weight:500;color:#96969e}'
    + '#dm-list .puente-dm-foro:hover .channel-name,#dm-list .puente-dm-foro.active .channel-name{color:#fbfbfb}'
    + '#dm-list .puente-dm-foro .channel-hash{display:none}'
    + '#dm-list .puente-dm-foro .puente-dm-avatar{display:flex;flex-shrink:0;width:2rem;height:2rem;border-radius:50%;overflow:hidden;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:.875rem}'
    + '#dm-list .puente-dm-foro .puente-dm-avatar img{width:100%;height:100%;object-fit:cover}'
    + '#dm-list .puente-dm-foro.active{background:#343338}'
    + '@media (max-width:768px){#dm-list .puente-dm-foro{min-height:3.5rem;gap:.875rem;margin:0;padding:.375rem .75rem;border-radius:0}'
    + '#dm-list .puente-dm-foro .channel-name{font-size:1.0625rem;color:#dbdee1}'
    + '#dm-list .puente-dm-foro .puente-dm-avatar{width:2.5rem;height:2.5rem;font-size:1.0625rem}}'
    + '.puente-dm-foro-tag{flex:0 0 auto;padding:1px 6px;border-radius:4px;background:rgba(255,255,255,.06);color:#96969e;font-size:10px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}'
    + '.puente-foro-hist{padding:8px 0}'
    + '.pfh-aviso,.pfh-cifrado,.pfv-pie{margin:8px 16px;padding:10px 14px;border-radius:8px;border-left:3px solid;font-size:13px;line-height:1.45}'
    + '.pfh-aviso{background:rgba(240,178,50,.08);border-color:#f0b232;color:#e9cd8f}'
    + '.pfh-cifrado{background:rgba(59,165,93,.09);border-color:#3ba55d;color:#a6dcb6}'
    + '.puente-foro-msj{position:relative}.puente-foro-msj+.puente-foro-msj.pfh-sep{margin-top:.75rem}'
    + '.puente-foro-msj .message-avatar{display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;object-fit:cover}'
    + '.puente-foro-msj .pfh-asunto{display:block;margin-bottom:2px;color:#96969e;font-size:12px}'
    + '.puente-foro-msj .pfh-sin-avatar{visibility:hidden}'
    // la linea donde termina lo del foro (sin cifrar)
    + '.pfh-fin{display:flex;align-items:center;gap:10px;margin:18px 16px 10px;color:#e9cd8f;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;white-space:nowrap}'
    + '.pfh-fin::before,.pfh-fin::after{content:"";flex:1 1 auto;height:1px;background:#f0b232;opacity:.55}'
    // con una clase y no con :has(): ese selector hacia recalcular los estilos de la pagina entera en cada letra
    + '[data-haven-region="main"].puente-con-foro-vista{position:relative}'
    // lo que hay detras (el cuadro de escribir de la conversacion anterior) no se ve ni se toca
    + '[data-haven-region="main"].puente-con-foro-vista > :not(#puente-foro-vista){visibility:hidden!important;pointer-events:none!important}'
    + '#puente-foro-vista{position:absolute;inset:0;z-index:60;display:flex;flex-direction:column;background:#1a1a1e;color:#dbdee1}'
    + '#puente-foro-vista .pfv-cab{flex:0 0 auto;display:flex;align-items:center;gap:10px;min-height:48px;padding:0 16px;border-bottom:1px solid #29292d;font-weight:700;color:#fbfbfb}'
    + '#puente-foro-vista .pfv-volver{display:none;border:0;background:none;color:inherit;font-size:20px;cursor:pointer;padding:0 6px 0 0}'
    + '@media (max-width:768px){#puente-foro-vista .pfv-volver{display:block}}'
    + '#puente-foro-vista .pfv-lista{flex:1 1 auto;overflow-y:auto}'
    + '.pfv-pie{flex:0 0 auto;margin:8px 16px 16px;background:#222327;border-color:#5865f2;color:#b5bac1;font-size:14px}';
  document.head.appendChild(st);

  // ── Los mensajes del foro, con el aspecto de los del chat ──
  const formato = (t) => { try { return window.app && typeof window.app._formatContent === 'function' ? window.app._formatContent(t) : null; } catch { return null; } };
  function avatar(m) {
    const ini = (m.de || '?').trim().charAt(0).toUpperCase();
    const letra = el('div', 'message-avatar', ini); letra.style.backgroundColor = color(m.de);
    if (!m.foto) return letra;
    const i = el('img', 'message-avatar message-avatar-img'); i.src = m.foto; i.alt = ini; i.loading = 'lazy';
    i.addEventListener('error', () => i.replaceWith(letra));
    return i;
  }
  function mensaje(m, prev) {
    const seguido = prev && prev.de === m.de && m.fecha - prev.fecha < 10 * 60 * 1000 && !m.titulo;
    const d = el('div', 'puente-foro-msj' + (seguido ? '' : ' pfh-sep'));
    const row = el('div', 'message-row'), body = el('div', 'message-body');
    const av = avatar(m); if (seguido) av.classList.add('pfh-sin-avatar');
    if (!seguido) {
      const head = el('div', 'message-header');
      const a = el('span', 'message-author', m.de); a.style.color = m.mio ? '#fbfbfb' : color(m.de);
      head.append(a, el('span', 'message-time', fecha(m.fecha)));
      body.appendChild(head);
    }
    const c = el('div', 'message-content');
    if (m.titulo) c.appendChild(el('span', 'pfh-asunto', 'Asunto: ' + m.titulo));
    const html = formato(m.texto);
    if (html != null) { const x = el('div'); x.innerHTML = html; c.appendChild(x); } else { const x = el('div', null, m.texto); x.style.whiteSpace = 'pre-wrap'; c.appendChild(x); }
    body.appendChild(c);
    row.append(av, body); d.appendChild(row);
    return d;
  }
  function historial(mensajes, pie) {
    const box = el('div', 'puente-foro-hist');
    box.appendChild(el('div', 'pfh-aviso', AVISO));
    mensajes.forEach((m, i) => box.appendChild(mensaje(m, mensajes[i - 1])));
    box.appendChild(el('div', 'pfh-fin', 'Hasta acá, los mensajes del foro (sin cifrar)'));
    if (pie) box.appendChild(pie);
    return box;
  }

  // ── En el mensaje directo con alguien que tiene la cuenta del foro unida: el principio de la charla ──
  let actual = null, pedido = 0; // { code, box }
  function poner() {
    const msgs = byId('messages');
    if (!actual) return;
    if (!msgs || !window.app || window.app.currentChannel !== actual.code) { actual.box.remove(); actual = null; return; }
    if (msgs.firstElementChild === actual.box) return;
    const abajo = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 120;
    msgs.insertBefore(actual.box, msgs.firstChild);
    if (abajo) msgs.scrollTop = msgs.scrollHeight;
  }
  async function enConversacion() {
    const app = window.app;
    const ch = app ? chans().find(c => c && c.code === app.currentChannel) : null;
    if (actual && (!ch || actual.code !== ch.code)) { actual.box.remove(); actual = null; }
    // Un DM de una cuenta eliminada (Haven le pone el propio usuario como dm_target) o el DM de uno
    // mismo no llevan historial del foro: `?con=<yo>` traeria los privados con cualquier persona.
    if (ch && ch.is_dm && !ch.is_group && ch.dm_target && (huerfanos.has(ch.code) || (app.user && ch.dm_target.id === app.user.id))) {
      pedido++;
      const h = byId('puente-foro-historial');
      if (h) h.remove();
      if (actual && actual.code === ch.code) { actual.box.remove(); actual = null; }
      return;
    }
    if (!ch || !ch.is_dm || ch.is_group || !ch.dm_target || (actual && actual.code === ch.code)) return;
    const yo = ++pedido;
    const d = await api('?con=' + encodeURIComponent(ch.dm_target.id));
    if (yo !== pedido || !d || !d.mensajes || !d.mensajes.length || app.currentChannel !== ch.code) return;
    actual = { code: ch.code, box: historial(d.mensajes, el('div', 'pfh-cifrado', CIFRADO)) };
    actual.box.id = 'puente-foro-historial';
    poner();
  }

  // ── Con quien tiene solo cuenta del foro: la conversacion en el chat, para leer ──
  function cerrarVista() { const v = byId('puente-foro-vista'); if (v) v.remove(); document.querySelectorAll('.puente-con-foro-vista').forEach(n => n.classList.remove('puente-con-foro-vista')); document.querySelectorAll('#dm-list .puente-dm-foro.active').forEach(n => n.classList.remove('active')); }
  // Si la vista se va por otro lado, main deja de esconder lo de atras
  let mainVigilado = null;
  function vigilarMain(main) {
    if (mainVigilado === main) return;
    mainVigilado = main;
    new MutationObserver(() => { if (!byId('puente-foro-vista')) main.classList.remove('puente-con-foro-vista'); }).observe(main, { childList: true });
  }
  function vista(c) {
    const main = document.querySelector('[data-haven-region="main"]');
    if (!main) return;
    cerrarVista();
    const nombre = c.con.join(', ') || 'Vos';
    const v = el('div'); v.id = 'puente-foro-vista';
    const cab = el('div', 'pfv-cab'), volver = el('button', 'pfv-volver', '←');
    volver.type = 'button'; volver.title = 'Mensajes'; volver.addEventListener('click', () => { const m = byId('mobile-menu-btn'); if (m) m.click(); });
    cab.append(volver, el('span', null, '@ ' + nombre), el('span', 'puente-dm-foro-tag', 'foro'));
    const lista = el('div', 'pfv-lista'); lista.appendChild(historial(c.mensajes));
    const quien = c.con.filter((n, i) => !c.cuentas[i]).join(', ') || nombre;
    v.append(cab, lista, el('div', 'pfv-pie', `💬 ${quien} tiene solo cuenta del foro. Los mensajes privados son los de CV Chat: cuando una su cuenta del foro con la de la página (en "Mi cuenta"), pueden seguir hablando acá mismo, con mensajes cifrados.`));
    main.appendChild(v);
    main.classList.add('puente-con-foro-vista'); vigilarMain(main);
    lista.scrollTop = lista.scrollHeight;
    const dh = byId('puente-dm-home'); if (dh) dh.remove();
    const body = byId('app-body'); if (body) body.classList.remove('mobile-sidebar-open');
    visto.marcar(c);
    aplicar();
    const it = document.querySelector(`#dm-list .puente-dm-foro[data-foro="${CSS.escape(c.clave)}"]`); if (it) it.classList.add('active');
  }

  // Cuales del foro ya se vieron (para marcar las que tienen algo nuevo). La primera vez, todas vistas
  const visto = {
    todo() { try { return JSON.parse(localStorage.getItem('puente_foro_visto') || 'null'); } catch { return {}; } },
    guardar(v) { try { localStorage.setItem('puente_foro_visto', JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
    marcar(c) { const v = visto.todo() || {}; const u = c.mensajes[c.mensajes.length - 1]; v[c.clave] = u ? u.fecha : Date.now(); visto.guardar(v); },
    nuevo(c) { const v = visto.todo() || {}; const u = c.mensajes[c.mensajes.length - 1]; return !!(u && !u.mio && u.fecha > (v[c.clave] || 0)); },
    empezar(l) { if (visto.todo()) return; const v = {}; for (const c of l) { const u = c.mensajes[c.mensajes.length - 1]; v[c.clave] = u ? u.fecha : 0; } visto.guardar(v); },
  };

  // ── La lista de mensajes directos ──
  let foro = [], obs = null;
  function aplicar() {
    const list = byId('dm-list'), app = window.app;
    if (!list || !app) return;
    if (obs) obs.disconnect();
    try {
      for (const it of list.querySelectorAll('.dm-item[data-code]')) {
        const code = it.dataset.code;
        const ocultar = vacios.has(code) && !recien.has(code) && code !== app.currentChannel;
        it.classList.toggle('puente-dm-vacio', ocultar);
      }
      // Las del foro: ocultas por pedido del dueño (ver MOSTRAR_FORO, arriba). Se sacan las que
      // hubiera dejado una version anterior. Con MOSTRAR_FORO = true vuelven al final de la lista.
      list.querySelectorAll('.puente-dm-foro').forEach(n => n.remove());
      if (MOSTRAR_FORO) {
        const abierta = byId('puente-foro-vista') && (list.querySelector('.puente-dm-foro.active') || {}).dataset;
        for (const c of foro) {
          const id = unico(c);
          if (id && dmCon(id)) continue;
          const nombre = c.con.join(', ') || 'Vos';
          const it = el('div', 'channel-item puente-dm-foro' + (abierta && abierta.foro === c.clave ? ' active' : '')); it.dataset.foro = c.clave;
          it.title = 'Mensajes del foro con ' + nombre;
          const av = el('span', 'puente-dm-avatar');
          const f = c.fotos && c.fotos.length === 1 && c.fotos[0];
          if (f) { const i = el('img'); i.src = f; i.alt = ''; i.loading = 'lazy'; i.addEventListener('error', () => { i.remove(); av.textContent = nombre.charAt(0).toUpperCase(); }); av.appendChild(i); }
          else { av.textContent = c.con.length > 1 ? '👥' : (nombre.trim().charAt(0).toUpperCase() || '?'); av.style.backgroundColor = color(nombre); }
          it.append(av, el('span', 'channel-name', nombre), el('span', 'puente-dm-foro-tag', 'foro'));
          if (visto.nuevo(c)) it.appendChild(el('span', 'channel-badge', '1'));
          it.addEventListener('click', () => abrir(c));
          list.appendChild(it);
        }
      }
      marcarHuerfanos();
      // La pantalla "Mensajes directos" (dmHome, mas arriba) es una copia de esta lista: se vuelve
      // a armar para que no muestre las conversaciones vacias ni se pierda lo del foro.
      try { document.dispatchEvent(new Event('puente-dm-lista')); } catch { /* sin DOM */ }
    } finally { if (obs) obs.observe(list, { childList: true }); }
  }
  function abrir(c) {
    const id = unico(c);
    // Con una conversacion real en CV Chat (con mensajes): abrir ese DM; el historial del foro
    // aparece arriba. Si solo hay cuenta del foro (o un DM vacio que se abrio antes), se lee el
    // foro aca mismo y la fila sigue marcada "foro": no se crea una conversacion vacia.
    const dm = id && dmCon(id);
    if (dm && window.app && typeof window.app.switchChannel === 'function') {
      cerrarVista();
      window.app.switchChannel(dm.code);
      return;
    }
    vista(c);
  }

  function pedir() {
    const app = window.app, so = app && app.socket;
    if (so && so.connected) {
      so.emit('puente-dm-recientes', {}, (r) => {
        if (!r || !Array.isArray(r.vacios)) return;
        vacios.clear(); r.vacios.forEach(c => vacios.add(c));
        vaciosListo = true;
        aplicar();
      });
    }
    api('').then(d => { if (d && Array.isArray(d.conversaciones)) { visto.empezar(d.conversaciones); foro = d.conversaciones; aplicar(); } });
  }

  let t = 0;
  (function enganchar() {
    const app = window.app, so = app && app.socket, list = byId('dm-list'), msgs = byId('messages');
    if (!so || !list || !msgs || typeof app.switchChannel !== 'function' || !Array.isArray(app.channels)) { if (++t < 120) setTimeout(enganchar, 1000); return; }
    // Cada vez que Haven vuelve a dibujar la lista o los mensajes
    obs = new MutationObserver(() => aplicar());
    obs.observe(list, { childList: true });
    new MutationObserver(() => { poner(); ponerAvisoHuerfano(); }).observe(msgs, { childList: true });
    so.on('new-message', (d) => { if (d && vacios.delete(d.channelCode)) aplicar(); });
    so.on('dm-opened', (d) => { if (d && d.code) { recien.add(d.code); aplicar(); } });
    so.on('puente-aviso', (a) => { if (a && / en el foro$/.test(a.title || '')) setTimeout(pedir, 500); });
    so.on('connect', () => { setTimeout(pedir, 1500); setTimeout(pedirHuerfanos, 1600); });
    setTimeout(pedir, 1200);
    setTimeout(pedirHuerfanos, 1300);
    const cambiar = app.switchChannel;
    app.switchChannel = function () {
      // Antes de cargar los mensajes: si es un DM huerfano, dejar la clave publica de la otra
      // persona para que Haven lo descifre (la clave privada de la cuenta sigue en el dispositivo).
      repararE2E();
      const code = arguments[0];
      if (typeof code === 'string' && huerfanosPeer.has(code)) redecifrado.add(code);
      cerrarVista();
      const r = cambiar.apply(this, arguments);
      setTimeout(() => { aplicar(); enConversacion(); marcarHuerfanos(); ponerAvisoHuerfano(); }, 50);
      return r;
    };
    // Abrir otra cosa (un mensaje directo en la ventanita, los canales, la pantalla de mensajes): se cierra la del foro
    document.addEventListener('click', (e) => {
      if (!byId('puente-foro-vista') || !(e.target instanceof Element)) return;
      if (e.target.closest('#dm-list .dm-item, .server-icon, .puente-rail-btn, #channel-list .channel-item:not(.puente-dm-foro), .puente-dm-home-row')) cerrarVista();
    }, true);
    setTimeout(enConversacion, 800);
    // /app?mensajes=1: abrir los mensajes directos
    const q = new URLSearchParams(location.search);
    if (q.get('mensajes')) {
      history.replaceState(null, '', location.pathname);
      setTimeout(() => { const b = document.querySelector('.puente-pc-dm, .puente-rail-dm'); if (b) b.click(); }, 1500);
    }
  })();

  // ── En la ventanita de mensajes de la web y del foro ──
  if (window.name === 'cv-ventana' && window.top !== window) {
    document.documentElement.classList.add('puente-ventana');
    // Solo los mensajes: la lista ocupa toda la ventanita (sin servidores, canales ni la barra de abajo), y
    // detras nunca se ve un canal: el lugar de la conversacion solo aparece con un mensaje directo abierto
    const v = el('style');
    v.textContent = 'html.puente-ventana #puente-rail,html.puente-ventana .sidebar-bottom,html.puente-ventana .sidebar-resize-handle,html.puente-ventana .channel-header #search-container{display:none!important}'
      + 'html.puente-ventana .sidebar{padding-left:0!important;width:100%!important;max-width:none!important}'
      + 'html.puente-ventana:not(.pv-conv) [data-haven-region="main"]{visibility:hidden}';
    document.head.appendChild(v);
    // ?tema=oscuro (la consola de CV Hotel, un telefono con pantalla oscura): gris oscuro y letras claras
    if (/[?&]tema=oscuro(&|$)/.test(location.search)) {
      document.documentElement.classList.add('puente-ventana-oscuro');
      const o = el('style');
      o.textContent = 'html.puente-ventana-oscuro,html.puente-ventana-oscuro body{background:#3a3a3a!important;color-scheme:dark}'
        + 'html.puente-ventana-oscuro{--bg-primary:#3a3a3a!important;--bg-secondary:#333333!important;--bg-tertiary:#444444!important;--bg-hover:#474747!important;--bg-active:#505050!important;--bg-input:#2c2c2c!important;--bg-card:#333333!important;'
        + '--text-primary:#f2f2f2!important;--text-secondary:#c8c8c8!important;--text-muted:#8e8e8e!important;--border:#4a4a4a!important;--border-light:#575757!important}'
        // (el tema del club pinta los paneles con colores fijos)
        + 'html.puente-ventana-oscuro :is(.sidebar,.sidebar-mod-container,.dm-section-pane,.main,.message-area,[data-haven-region=main],[data-haven-region=message-area],[data-haven-region=channel-header],[data-haven-region=composer],[data-haven-region=context-sidebar]){background:#3a3a3a!important}'
        + 'html.puente-ventana-oscuro body #message-input-area{background:#333333!important}'
        + 'html.puente-ventana-oscuro [data-haven-region=channel-header]{border-bottom-color:#4a4a4a!important}';
      document.head.appendChild(o);
    }
    const enDm = () => { const a = window.app, ch = a && chans().find(c => c && c.code === a.currentChannel); return !!(ch && ch.is_dm) || !!byId('puente-foro-vista'); };
    // Sin un mensaje directo abierto, la lista queda a la vista
    const mantener = () => {
      const dm = enDm(), body = byId('app-body');
      document.documentElement.classList.toggle('pv-conv', dm);
      if (!dm && body && !body.classList.contains('mobile-sidebar-open')) { const m = byId('mobile-menu-btn'); if (m) m.click(); }
    };
    let toque = 0;
    document.addEventListener('pointerdown', (e) => { if (e.isTrusted) toque = Date.now(); }, true);
    let tv = 0;
    (function vigilar() {
      const app = window.app, body = byId('app-body');
      if (!app || typeof app.switchChannel !== 'function' || !body) { if (++tv < 120) setTimeout(vigilar, 500); return; }
      new MutationObserver(() => setTimeout(mantener, 0)).observe(body, { attributes: true, attributeFilter: ['class'] });
      const cambiar = app.switchChannel;
      app.switchChannel = function (code) {
        // Un canal (un enlace en un mensaje): en el chat completo, en otra pestaña
        const ch = chans().find(c => c && c.code === code);
        if (ch && !ch.is_dm && Date.now() - toque < 1500) { window.open(location.origin + '/app?channel=' + encodeURIComponent(code), '_blank', 'noopener'); return; }
        const r = cambiar.apply(this, arguments);
        setTimeout(mantener, 80);
        return r;
      };
      setInterval(mantener, 1500);
    })();
    // Los mensajes directos, y la lista de conversaciones (no la ultima abierta), como un mensajero.
    // Se insiste hasta que se ven (el chat termina de armarse de a poco)
    let n = 0, toco = false;
    // (si la persona ya empezo a usarlo, se deja de insistir)
    ['pointerdown', 'keydown'].forEach(e => document.addEventListener(e, (ev) => { if (ev.isTrusted) toco = true; }, { capture: true, once: true }));
    // Hasta que esta la lista de mensajes la ventanita no se ve (el servidor la manda escondida):
    // asi no aparece el chat entero un segundo
    const mostrar = () => document.documentElement.classList.add('puente-ventana-lista');
    (function mensajes() {
      if (toco) { mostrar(); return; }
      const app = window.app, side = document.querySelector('.sidebar'), body = byId('app-body');
      const listo = side && side.classList.contains('puente-ver-dms') && (!byId('mobile-menu-btn') || !byId('mobile-menu-btn').offsetParent || (body && body.classList.contains('mobile-sidebar-open')));
      if (listo) mostrar();
      if (listo && n > 3) return;
      if (app && side) {
        if (!side.classList.contains('puente-ver-dms')) { const b = document.querySelector('.puente-rail-dm') || document.querySelector('.puente-pc-dm'); if (b) b.click(); }
        else if (body && !body.classList.contains('mobile-sidebar-open')) { const m = byId('mobile-menu-btn'); if (m && m.offsetParent) m.click(); }
      }
      if (++n < 40) setTimeout(mensajes, 700); else mostrar();
    })();
    // ?con=<id de la cuenta>: directo a la conversacion con esa persona (si no se escribe nada, no queda en la lista)
    const conId = Number(new URLSearchParams(location.search).get('con'));
    if (Number.isInteger(conId) && conId > 0) {
      let k = 0;
      (function abrirCon() {
        const a = window.app;
        if (!a || !a.socket || !a.socket.connected || !a.user || !document.documentElement.classList.contains('puente-ventana-lista')) { if (++k < 60) setTimeout(abrirCon, 500); return; }
        toco = true;
        if (a.user.id === conId) return;
        const ya = chans().find(c => c && c.is_dm && !c.is_group && c.dm_target && c.dm_target.id === conId);
        if (ya) a.switchChannel(ya.code); else a.socket.emit('start-dm', { targetUserId: conId });
      })();
    }
  }
})();
// El cifrado de los mensajes directos para todos, sin que nadie tenga que hacer nada (cifrado.js):
//  - Quien no tiene claves (entro con Discord, con el foro o desde la pagina, sin escribir la contraseña):
//    se le crean en su dispositivo, protegidas con un secreto al azar que queda solo en sus dispositivos.
//  - Un dispositivo nuevo recibe ese secreto de otro de sus dispositivos abiertos, cifrado para el (el
//    servidor solo lo pasa de uno al otro, sin poder leerlo). Si no hay otro abierto, se reintenta solo.
//  - Ningun mensaje directo sale sin cifrar: si la otra persona todavia no tiene claves, el mensaje queda
//    esperando en este dispositivo y se manda cifrado apenas ella entra; a ella le llega el aviso.
(function () {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } } };
  const b64 = (buf) => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
  const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
  const app = () => window.app;
  const listo = () => !!(app() && app().e2e && app().e2e.ready);
  const secreto = () => { const a = app(); const s = (a && a._e2eWrappingKey) || ls.get('haven_sync_key'); return /^[0-9a-f]{64}$/.test(s || '') ? s : null; };
  const chans = () => (app() && Array.isArray(app().channels) ? app().channels : []);

  const st = el('style');
  st.textContent = '.puente-espera{margin:8px 16px;padding:10px 14px;border-radius:8px;border-left:3px solid #faa61a;background:rgba(250,166,26,.08);color:#e9cd8f;font-size:13px;line-height:1.45}'
    + '.puente-espera .pe-msj{display:flex;gap:8px;align-items:flex-start;margin-top:6px;padding:6px 8px;border-radius:6px;background:rgba(0,0,0,.18);color:#dbdee1;font-size:14px;white-space:pre-wrap;word-break:break-word}'
    + '.puente-espera .pe-msj span{flex:1}.puente-espera .pe-x{border:0;background:none;color:#96969e;font-size:16px;cursor:pointer;padding:0 2px}'
    + '.puente-llave-aviso{margin:8px 16px;padding:10px 14px;border-radius:8px;border-left:3px solid #5865f2;background:#222327;color:#b5bac1;font-size:13px;line-height:1.45}'
    + '.puente-llave-aviso button{margin-top:6px;border:0;background:none;padding:0;color:#949cf7;font:inherit;text-decoration:underline;cursor:pointer}'
    // (la ventana "Contraseña requerida" de Haven no se muestra nunca: ver "Sin la contraseña", abajo)
    + '#e2e-password-modal{display:none!important}';
  document.head.appendChild(st);

  // ── Las claves ──
  // bloqueado: este dispositivo tiene claves viejas (distintas de las del servidor) y Haven iba a pedir
  // la contraseña para bajar las nuevas. Hasta que llegan, nada se manda con las viejas.
  let bloqueado = false;
  async function coinciden() {
    const a = app();
    try {
      const probe = await new window.HavenE2E()._fetchBackupWithState(a.socket);
      if (probe.status !== 'present' || !probe.serverPublicKey) return true;
      const mia = await crypto.subtle.exportKey('jwk', a.e2e._keyPair.publicKey);
      return !mia || mia.x === probe.serverPublicKey.x;
    } catch { return true; }
  }
  async function iniciar(secretoHex) {
    try { sessionStorage.setItem('haven_e2e_wrap', secretoHex); } catch { /* sin almacenamiento */ }
    const antes = bloqueado;
    bloqueado = false;
    try { await app()._initE2E(); } catch (err) { console.warn('[puente] cifrado:', err); }
    if (listo() && antes && !bloqueado && !(await coinciden())) bloqueado = true;
    const ok = listo() && !bloqueado;
    if (ok) { ls.set('haven_sync_key', secretoHex); esperandoOtro = false; quitarAvisoLlave(); setTimeout(mandarEsperando, 500); }
    else if (antes) bloqueado = true;
    return ok;
  }
  let asegurando = false, esperandoOtro = false;
  async function asegurar() {
    const a = app();
    if (asegurando || !a || !a.socket || !a.socket.connected || typeof a._initE2E !== 'function' || typeof window.HavenE2E === 'undefined') return;
    if (listo() && !bloqueado) { esperandoOtro = false; return; }
    if (bloqueado) { esperandoOtro = true; await pedirLlave().catch(() => {}); mostrarAvisoLlave(); return; }
    asegurando = true;
    try {
      // Este dispositivo ya tenia el secreto
      const s = secreto();
      if (s && await iniciar(s)) return;
      // ¿Hay claves de esta cuenta en algun lado?
      const probe = await new window.HavenE2E()._fetchBackupWithState(a.socket).catch(() => ({ status: 'unknown' }));
      if (probe.status === 'none') {
        // La primera vez: las claves se crean aca, con un secreto al azar que no sale de sus dispositivos
        await iniciar(hex(crypto.getRandomValues(new Uint8Array(32))));
      } else if (probe.status === 'present') {
        // Ya tiene claves (de otro dispositivo): se las pide a ese
        esperandoOtro = true;
        await pedirLlave();
        mostrarAvisoLlave();
      }
    } finally { asegurando = false; }
  }

  // ── Pasar el secreto entre los dispositivos de la misma cuenta (cifrado para el que lo pide) ──
  let efimera = null;
  async function pedirLlave() {
    efimera = await crypto.subtle.generateKey(ECDH, true, ['deriveKey']);
    app().socket.emit('puente-llave-pedir', { pub: await crypto.subtle.exportKey('jwk', efimera.publicKey) });
  }
  async function claveCon(mia, suPub, uso) {
    const otra = await crypto.subtle.importKey('jwk', suPub, ECDH, false, []);
    return crypto.subtle.deriveKey({ name: 'ECDH', public: otra }, mia, { name: 'AES-GCM', length: 256 }, false, [uso]);
  }
  async function alPedido(d) {
    const s = secreto();
    if (!listo() || bloqueado || !s || !d || !d.de || !d.pub) return;
    try {
      const mia = await crypto.subtle.generateKey(ECDH, true, ['deriveKey']);
      const k = await claveCon(mia.privateKey, d.pub, 'encrypt');
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(s));
      app().socket.emit('puente-llave-dar', { para: d.de, pub: await crypto.subtle.exportKey('jwk', mia.publicKey), iv: b64(iv), ct: b64(ct) });
    } catch (err) { console.warn('[puente] cifrado: no se pudo pasar la clave:', err); }
  }
  async function alRecibir(d) {
    if (!efimera || !d) return;
    try {
      const k = await claveCon(efimera.privateKey, d.pub, 'decrypt');
      const s = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(d.iv) }, k, unb64(d.ct)));
      if (!/^[0-9a-f]{64}$/.test(s)) return;
      efimera = null;
      if (await iniciar(s)) esperandoOtro = false;
    } catch (err) { console.warn('[puente] cifrado: no se pudo usar la clave recibida:', err); }
  }

  // Sin otro dispositivo abierto: el aviso en la conversacion (y empezar de cero, si ya no hay otro)
  function quitarAvisoLlave() { document.querySelectorAll('.puente-llave-aviso').forEach(n => n.remove()); }
  function mostrarAvisoLlave() {
    const a = app(), msgs = byId('messages');
    const ch = a && chans().find(c => c && c.code === a.currentChannel);
    if (!esperandoOtro || (listo() && !bloqueado) || !msgs || !ch || !ch.is_dm || msgs.querySelector('.puente-llave-aviso')) return;
    const box = el('div', 'puente-llave-aviso', '🔐 Para ver tus mensajes privados acá, abrí CV Chat un momento en otro celular o compu donde ya lo usás (o entrá con tu contraseña de CV Chat). Se pasan solos.');
    const cero = el('button', null, '¿Ya no tenés otro? Empezar de cero en este');
    cero.type = 'button';
    cero.addEventListener('click', async () => {
      if (!confirm('Se crean claves nuevas en este dispositivo. Los mensajes privados cifrados de antes no se van a poder leer más. ¿Seguir?')) return;
      cero.disabled = true;
      try {
        const nuevo = hex(crypto.getRandomValues(new Uint8Array(32)));
        const e = a.e2e || new window.HavenE2E();
        if (!a.e2e) await e._openDB();
        await e.resetKeys(a.socket, nuevo);
        await e.publishKey(a.socket, true).catch(() => {});
        ls.set('haven_sync_key', nuevo);
        esperandoOtro = false;
        await iniciar(nuevo);
      } catch (err) { console.warn('[puente] cifrado: no se pudo empezar de cero:', err); cero.disabled = false; }
    });
    box.appendChild(el('br')); box.appendChild(cero);
    msgs.appendChild(box);
  }

  // ── Los mensajes que esperan a que la otra persona tenga claves ──
  const clave = () => 'puente_pm_espera:' + ((app() && app().user && app().user.id) || '');
  const leerEspera = () => { try { return JSON.parse(ls.get(clave()) || '[]'); } catch { return []; } };
  const guardarEspera = (l) => ls.set(clave(), JSON.stringify(l));
  let captura = null, encolado = false;

  async function socio(ch) {
    const a = app();
    let p = a._getE2EPartnerFor(ch.code);
    if (!p && listo() && ch.dm_target) {
      try { const jwk = await a.e2e.requestPartnerKey(a.socket, ch.dm_target.id); if (jwk) { a._dmPublicKeys[ch.dm_target.id] = jwk; p = a._getE2EPartnerFor(ch.code); } } catch { /* sin clave */ }
    }
    return p;
  }
  async function mandarEsperando() {
    const a = app();
    if (!a || !a.socket || !a.socket.connected || !listo() || bloqueado) return;
    const l = leerEspera();
    if (!l.length) return;
    const quedan = [];
    for (const m of l) {
      const ch = chans().find(c => c && c.code === m.code);
      if (!ch) continue; // ya no esta esa conversacion
      const p = await socio(ch);
      if (!p) { quedan.push(m); continue; }
      try {
        const content = await a._e2eEncryptText(p, m.texto);
        a.socket.emit('send-message', { code: m.code, content, encrypted: true, replyTo: m.reply || null });
      } catch (err) { console.warn('[puente] cifrado: no se pudo mandar uno que esperaba:', err); quedan.push(m); }
    }
    guardarEspera(quedan);
    pintarEspera();
  }
  function pintarEspera() {
    const a = app(), msgs = byId('messages');
    if (!a || !msgs) return;
    msgs.querySelectorAll('.puente-espera').forEach(n => n.remove());
    const ch = chans().find(c => c && c.code === a.currentChannel);
    const mios = leerEspera().filter(m => ch && m.code === ch.code);
    if (!mios.length) return;
    const nombre = (ch.dm_target && ch.dm_target.username) || 'la otra persona';
    const box = el('div', 'puente-espera', `⏳ ${nombre} todavía no entró a CV Chat desde que los mensajes privados son cifrados. ${mios.length === 1 ? 'Este mensaje se manda' : 'Estos mensajes se mandan'} cifrado${mios.length === 1 ? '' : 's'} apenas entre (ya le avisamos por email y con una notificación).`);
    for (const m of mios) {
      const r = el('div', 'pe-msj'); r.appendChild(el('span', null, m.texto));
      const x = el('button', 'pe-x', '×'); x.type = 'button'; x.title = 'No mandarlo';
      x.addEventListener('click', () => { guardarEspera(leerEspera().filter(z => z.id !== m.id)); pintarEspera(); });
      r.appendChild(x); box.appendChild(r);
    }
    msgs.appendChild(box);
    msgs.scrollTop = msgs.scrollHeight;
  }

  // ── Sin la contraseña: Haven nunca muestra "Contraseña requerida" (quien entra con Discord, el foro
  // o la pagina no la sabe). Cuando la iba a pedir, el secreto se pide a los otros dispositivos de la
  // cuenta, como en un dispositivo nuevo, y en los mensajes privados queda el aviso de siempre.
  // Tampoco sus avisos que piden la contraseña.
  function sinContrasena(a) {
    a._e2ePwPendingAction = null; a._e2eResetPending = false;
    bloqueado = true; esperandoOtro = true;
    if (a.socket && a.socket.connected) pedirLlave().catch(() => {});
    setTimeout(mostrarAvisoLlave, 300);
  }
  let tc = 0;
  (function tapar() {
    const a = app();
    if (!a || typeof a._showE2EPasswordModal !== 'function') { if (++tc < 2400) setTimeout(tapar, 50); return; }
    a._showE2EPasswordModal = function () { try { sinContrasena(this); } catch (err) { console.warn('[puente] cifrado:', err); } };
    const tx = (k) => { try { return typeof window.t === 'function' ? window.t(k) : null; } catch { return null; } };
    const callar = ['platform.e2e.keys_changed', 'platform.e2e.errors.bad_password', 'platform.e2e.errors.no_password'].map(tx).filter(Boolean);
    const toast = a._showToast;
    if (typeof toast === 'function') a._showToast = function (msg) { if (typeof msg === 'string' && callar.includes(msg)) return; return toast.apply(this, arguments); };
    // Si ya se habia abierto antes de esto
    const m = byId('e2e-password-modal');
    if (m && m.style.display === 'flex') { m.style.display = 'none'; sinContrasena(a); }
  })();

  let t = 0;
  (function enganchar() {
    const a = app();
    if (!a || !a.socket || typeof a._dmSendGateAsk !== 'function' || typeof a._sendMessage !== 'function' || !byId('messages')) { if (++t < 120) setTimeout(enganchar, 1000); return; }
    // Nada sale sin cifrar: sin la clave de la otra persona (o sin las propias todavia), el texto espera
    const preguntar = a._dmSendGateAsk;
    a._dmSendGateAsk = async function (ch) {
      const p = ch && !bloqueado ? await socio(ch) : null;
      if (p) return preguntar.apply(this, arguments);
      if (ch && !ch.is_group && captura && captura.code === ch.code && captura.texto) {
        const l = leerEspera();
        l.push({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 8), code: ch.code, texto: captura.texto, reply: captura.reply, t: Date.now() });
        guardarEspera(l);
        encolado = true;
        if (!listo() || bloqueado) asegurar(); else this.socket.emit('puente-pm-espera', { code: ch.code }, () => {});
        setTimeout(pintarEspera, 50);
      } else if (typeof this._showToast === 'function') {
        this._showToast(listo() && !bloqueado ? 'Las fotos y archivos se pueden mandar cuando la otra persona entre a CV Chat (sus mensajes privados son cifrados).' : 'Un momento: se están preparando tus mensajes cifrados en este dispositivo.', 'info');
      }
      return null;
    };
    const enviar = a._sendMessage;
    a._sendMessage = async function () {
      const i = byId('message-input');
      captura = { code: this.currentChannel, texto: i ? i.value.trim() : '', reply: this.replyingTo ? this.replyingTo.id : null };
      try { return await enviar.apply(this, arguments); }
      finally {
        if (encolado && i) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); if (typeof this._clearReply === 'function') this._clearReply(); }
        encolado = false; captura = null;
      }
    };
    a.socket.on('puente-llave-pedido', alPedido);
    a.socket.on('puente-llave-recibida', alRecibir);
    a.socket.on('connect', () => setTimeout(() => { asegurar(); if (esperandoOtro && (!listo() || bloqueado)) pedirLlave().catch(() => {}); mandarEsperando(); }, 2500));
    // Al cambiar de conversacion: lo que espera y el aviso
    const cambiar = a.switchChannel;
    a.switchChannel = function () { const r = cambiar.apply(this, arguments); setTimeout(() => { pintarEspera(); quitarAvisoLlave(); mostrarAvisoLlave(); }, 300); return r; };
    new MutationObserver(() => {
      const msgs = byId('messages');
      if (!msgs) return;
      const e = msgs.querySelector('.puente-espera');
      if (leerEspera().length && (!e || e !== msgs.lastElementChild)) { if (e) msgs.appendChild(e); else pintarEspera(); }
    }).observe(byId('messages'), { childList: true });
    // Despues de que el chat intento lo suyo con el cifrado
    setTimeout(asegurar, 6000);
    setInterval(() => { asegurar(); mandarEsperando(); if (esperandoOtro && !listo()) pedirLlave().catch(() => {}); }, 45000);
    setTimeout(mandarEsperando, 9000);
  })();
})();
// El foro adentro de CV Chat: un boton debajo del Marketplace y los Juegos (en la columna de la izquierda)
// lo abre aca mismo, como esas dos paginas. Desde el 3/12/2026 es la web del foro de CV Chat (src/foroWeb.js: el
// feed, los temas como articulo, publicar y responder), la misma que en el navegador; el foro de la app (los foros
// de haven/public/js/modules/cv-foro.js) queda para moderar ("Moderar", los administradores). Las direcciones del
// foro (las del foro viejo tambien) y los enlaces a temas en los mensajes van aca. El foro se ve sin la barra de la web (barra.js lo reconoce por
// el nombre "cv-foro"); "Mensajes" del foro abre los mensajes directos de aca. En la misma ventana se ven
// la wiki, Full Fat Search y el resto de la web (los enlaces del foro, de la web y de los mensajes), y lo
// que en esas paginas lleva al chat se abre aca sin recargar: un canal o un mensaje, o #circulo-vicioso.
(function () {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const DOM = location.hostname.replace(/^chat\./, '');
  const FORO = 'https://foro.' + DOM, WEB = 'https://' + DOM, WWW = 'https://www.' + DOM;
  const nuestro = (o) => o === FORO || o === WEB || o === WWW;
  // La wiki, Full Fat Search y el inicio de la web (los que se abren aca desde un mensaje)
  const deLaWeb = (u) => (u.origin === WEB || u.origin === WWW) && /^\/(?:$|wiki(?:-categorias)?(?:\/|$)|full-fat-search(?:\/|$))/.test(u.pathname);
  const mobile = () => window.matchMedia('(max-width: 768px)').matches;
  const ICONO = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M4 3h11a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3.5V14H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm15 5h1a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-1v3l-3.5-3H11a2 2 0 0 1-2-2v-1h6a4 4 0 0 0 4-4V8Z"/></svg>';
  const st = el('style');
  st.textContent = '#puente-foro-app{display:flex;flex-direction:column;overflow:hidden}#puente-foro-app[hidden]{display:none}'
    + '#puente-foro-app .jg-head a{color:#b5bac1;font-size:.875rem;text-decoration:none;padding:0 .5rem}#puente-foro-app .jg-head a:hover{color:#fff}'
    + '#puente-foro-app .jg-head .jg-moderar{margin-left:auto;padding:.25rem .75rem;border:1px solid #3f3e44;border-radius:999px;background:transparent;color:#dbdee1;font:inherit;font-size:.8125rem;font-weight:600;cursor:pointer}#puente-foro-app .jg-head .jg-moderar:hover{background:#2e2d32;color:#fff}'
    + '#puente-foro-app iframe{flex:1 1 auto;width:100%;border:0;background:#1a191e}'
    + '#server-bar .puente-fo-btn:hover,#server-bar .puente-fo-btn.active{background:#5865f2;color:#fff;border-radius:16px}'
    + '#puente-rail .puente-fo-btn{color:#dbdee1}#puente-rail .puente-fo-btn.active{background:#5865f2;color:#fff}'
    // Con su icono propio: redondo y sin fondo, como el Marketplace y los Juegos
    + '.puente-fo-btn.con-icono,#server-bar .puente-fo-btn.con-icono,.puente-pc-dm.con-icono,#server-bar .puente-pc-dm.con-icono,.puente-rail-dm.con-icono{background:transparent!important;border-radius:50%!important;padding:0}'
    // Celular: sin la ✕ (se sale abriendo el menu de la izquierda, deslizando desde el borde: barra.js avisa "menu"), y
    // con el menu abierto el foro queda abajo de el (4/12)
    + '@media (max-width:768px){#puente-foro-app .jg-head .jg-icono{display:none}#puente-foro-app .jg-head .jg-titulo{padding-left:.5rem}}'
    + '#puente-foro-app.bajo-menu{z-index:99990!important}';
  document.head.appendChild(st);

  let page = null;
  const abierto = () => !!(page && !page.hidden);
  // El menu de la izquierda del celular (app-mobile.js): esta abierto, y abrirlo (arriba del foro: .bajo-menu)
  const menuAbierto = () => !!(byId('app-body') && byId('app-body').classList.contains('mobile-sidebar-open'));
  function abrirMenu() { if (!menuAbierto()) { const b = byId('mobile-menu-btn'); if (b) b.click(); } }
  // El foro de CV Chat, si esta persona tiene foros (cv-foro.js)
  const nativo = () => !!(window.app && typeof window.app._foroHay === 'function' && window.app._foroHay());
  function cerrar() {
    if (page) page.hidden = true;
    const enForo = !!(window.app && window.app._foroSeccion);
    document.querySelectorAll('.puente-fo-btn').forEach(b => b.classList.toggle('active', enForo));
  }
  // ruta: del foro ("/node/123") o una direccion entera del foro o de la web. Desde el 3/12 a la noche el foro se ve
  // aca como en el navegador: la web del foro (el feed, los temas como articulo, publicar y responder; src/foroWeb.js).
  // El foro de la app (cv-foro.js) queda para moderar: "Moderar" arriba, solo para los administradores (moderar=true)
  function abrir(ruta, moderar) {
    let delForo = !ruta || (typeof ruta === 'string' && ruta.startsWith('/'));
    if (ruta && /^https:\/\//.test(ruta)) { try { delForo = new URL(ruta).origin === FORO; } catch { delForo = false; } }
    if (delForo && moderar === true && nativo()) {
      if (abierto()) cerrar();
      try { if (window.puenteJuegos && window.puenteJuegos.abierto()) { if (window.puenteJuegos.ocultar) window.puenteJuegos.ocultar(); else { let n = 0; while (window.puenteJuegos.abierto() && n++ < 20) window.puenteJuegos.atras(); } } } catch { /* sigue */ }
      try { if (window.puenteMercado && window.puenteMercado.abierto()) { let n = 0; while (window.puenteMercado.abierto() && n++ < 20) window.puenteMercado.atras(); } } catch { /* sigue */ }
      Promise.resolve(window.app._foroAbrir(ruta || null)).catch((err) => console.warn('[puente] foro:', err));
      return;
    }
    let dir = null;
    if (ruta && /^https:\/\//.test(ruta)) { try { const u = new URL(ruta); if (nuestro(u.origin)) dir = u.href; } catch { /* no */ } if (!dir) return; }
    else if (ruta) dir = FORO + ruta;
    // (el boton del foro, con la web a la vista: el foro)
    else if (page && page.dataset.web) dir = FORO + '/';
    // Una sola pagina de las de la izquierda a la vez
    try { if (window.puenteJuegos && window.puenteJuegos.abierto()) { if (window.puenteJuegos.ocultar) window.puenteJuegos.ocultar(); else { let n = 0; while (window.puenteJuegos.abierto() && n++ < 20) window.puenteJuegos.atras(); } } } catch { /* sigue */ }
    try { if (window.puenteMercado && window.puenteMercado.abierto()) { let n = 0; while (window.puenteMercado.abierto() && n++ < 20) window.puenteMercado.atras(); } } catch { /* sigue */ }
    if (!page) {
      page = el('div', 'puente-jg'); page.id = 'puente-foro-app';
      const head = el('div', 'jg-head');
      const x = el('button', 'jg-icono'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar');
      x.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7l1.4-1.4 6.3 6.3 6.3-6.3z"/></svg>';
      x.addEventListener('click', cerrar);
      const afuera = el('a', null, 'Abrir en el navegador ↗'); afuera.href = FORO + '/'; afuera.target = '_blank'; afuera.rel = 'noopener';
      head.append(x, el('div', 'jg-titulo', 'Foro'));
      // Los administradores: el foro de la app, para mover, fijar, cerrar o borrar temas
      if (window.app && window.app.user && window.app.user.isAdmin) {
        const mod = el('button', 'jg-moderar', 'Moderar'); mod.type = 'button'; mod.title = 'El foro de la app, para mover, fijar, cerrar o borrar temas';
        mod.addEventListener('click', () => abrir(null, true));
        head.append(mod);
      }
      head.append(afuera);
      // (copiar un enlace y el menu de compartir del celular, desde adentro del marco: los tiene que permitir la app)
      const marco = el('iframe'); marco.name = 'cv-foro'; marco.title = 'Foro'; marco.allow = 'clipboard-write; web-share'; marco.src = dir || FORO + '/';
      page.append(head, marco);
      document.body.appendChild(page);
      // (con el menu de la izquierda abierto, el foro queda abajo de el)
      const cuerpo = byId('app-body');
      if (cuerpo) new MutationObserver(() => { if (page) page.classList.toggle('bajo-menu', menuAbierto()); }).observe(cuerpo, { attributes: true, attributeFilter: ['class'] });
    } else if (dir) page.querySelector('iframe').src = dir;
    if (dir) titular(dir.startsWith(FORO) ? 'Foro' : 'Círculo Vicioso', dir);
    const bar = byId('server-bar');
    page.style.left = !mobile() && bar ? Math.round(bar.getBoundingClientRect().right) + 'px' : '0';
    page.hidden = false;
    document.querySelectorAll('.puente-fo-btn').forEach(b => b.classList.add('active'));
  }
  // El titulo de arriba y "Abrir en el navegador": lo que se esta viendo (lo dice la pagina, barra.js)
  function titular(t, url) {
    if (!page) return;
    const tt = page.querySelector('.jg-titulo'), a = page.querySelector('.jg-head a'), m = page.querySelector('iframe');
    if (tt && t) tt.textContent = t;
    if (m && t) m.title = t;
    if (a && url) a.href = url;
    if (url) page.dataset.web = url.startsWith(FORO) ? '' : '1';
  }
  // Lo que lleva al chat: un canal o un mensaje (los enlaces de siempre); si no, #círculo-vicioso
  function alChat(url) {
    cerrar();
    const app = window.app;
    if (!app) return;
    let u = null; try { u = new URL(url); } catch { /* el canal de siempre */ }
    if (u && u.origin === location.origin && /^\/app/.test(u.pathname) && (u.searchParams.get('channel') || u.searchParams.get('message'))) {
      try { if (window.puenteEnlaces && window.puenteEnlaces.abrir(u.href)) return; } catch { /* abajo */ }
    }
    try { if (document.getElementById('app-body')?.classList.contains('mobile-sidebar-open')) app._closeMobilePanels?.(); } catch { /* sigue */ }
    const ch = (app.channels || []).find(c => c && !c.is_dm && String(c.name).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() === 'circulo-vicioso');
    if (ch && app.currentChannel !== ch.code) app.switchChannel(ch.code);
  }
  // (abierto: esta ventana; enSeccion: el foro de CV Chat)
  // Publicar en el foro desde un mensaje del chat: el cuadro de publicar del foro, con el enlace al mensaje (se ve como una
  // cita). En los canales comunes (no en los mensajes directos ni en el foro)
  function puedeCitar(app, msgEl) {
    if (!app || !msgEl || !msgEl.dataset || !/^[0-9]+$/.test(msgEl.dataset.msgId || '')) return false;
    const ch = (app.channels || []).find(c => c && c.code === app.currentChannel);
    return !!(ch && !ch.is_dm && !ch.is_group && !ch.is_forum);
  }
  function citar(app, msgEl) {
    if (!puedeCitar(app, msgEl)) return;
    const enlace = location.origin + '/app?channel=' + app.currentChannel + '&message=' + msgEl.dataset.msgId;
    abrir('/?crear=1&cita=' + encodeURIComponent(enlace));
  }
  window.puenteForo = { abierto, abrir, cerrar, puedeCitar, citar, enSeccion: () => !!(window.app && window.app._foroSeccion) };

  function botones() {
    const mk = (cls) => {
      const b = el('button', cls + ' puente-fo-btn'); b.type = 'button'; b.title = 'Foro'; b.setAttribute('aria-label', 'Foro');
      b.innerHTML = ICONO;
      // el icono propio del foro (/puente/icono-foro.webp, no va al repositorio); si no esta, el dibujo
      { const im = el('img', 'puente-ico-img'); im.alt = ''; im.draggable = false; im.addEventListener('load', () => { b.querySelector('svg')?.remove(); b.classList.add('con-icono'); b.prepend(im); }); im.src = '/puente/icono-foro.webp?v=1'; }
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        // (desde el menu del celular abierto arriba del foro: se vuelve al foro, no se cierra)
        if (menuAbierto()) { try { window.app._closeMobilePanels(); } catch { /* sigue */ } if (!abierto()) abrir(); return; }
        if (abierto()) cerrar(); else abrir();
      });
      return b;
    };
    const after = (a, b, c) => document.querySelector(a) || document.querySelector(b) || document.querySelector(c);
    const r = after('#puente-rail .puente-jg-btn', '#puente-rail .puente-mk-btn', '#puente-rail .puente-rail-server');
    if (r && !document.querySelector('#puente-rail .puente-fo-btn')) r.after(mk('puente-rail-btn'));
    const s = after('#server-bar .puente-jg-btn', '#server-bar .puente-mk-btn', '#server-bar #home-server');
    if (s && !document.querySelector('#server-bar .puente-fo-btn')) s.after(mk('server-icon'));
    return !!(r || s);
  }
  let t = 0;
  (function esperar() {
    if (window.name === 'cv-ventana' || !botones()) { if (window.name !== 'cv-ventana' && ++t < 120) setTimeout(esperar, 1000); return; }
    setInterval(botones, 2000);
    // Otra cosa de la izquierda (mensajes, el servidor, el Marketplace, los Juegos) o cambiar de canal: se cierra
    document.addEventListener('click', (e) => {
      if (abierto() && e.target instanceof Element && e.target.closest('.puente-pc-dm, #home-server, #puente-rail .puente-rail-dm, #puente-rail .puente-rail-server, .puente-mk-btn, .puente-jg-btn')) cerrar();
    }, true);
    // (cuando la app ya esta: si los botones aparecian antes, no se enganchaba y el foro quedaba abierto encima del
    // canal elegido; se noto el 4/12 al elegir un canal desde el menu del celular, abierto arriba del foro)
    (function alCambiar(n) {
      const a = window.app;
      if (!a || typeof a.switchChannel !== 'function') { if (n < 120) setTimeout(() => alCambiar(n + 1), 500); return; }
      const sw = a.switchChannel; a.switchChannel = function () { cerrar(); return sw.apply(this, arguments); };
    })(0);
    // El foro (o la web) pide abrir los mensajes directos (su "Mensajes"), el Marketplace (el de aca) o el
    // chat, y dice que pagina se esta viendo
    window.addEventListener('message', (e) => {
      if (!nuestro(e.origin) || !e.data || !page || e.source !== page.querySelector('iframe')?.contentWindow) return;
      if (e.data.cv === 'donde') { titular(String(e.data.titulo || '').slice(0, 40), typeof e.data.url === 'string' && /^https:\/\//.test(e.data.url) ? e.data.url : null); return; }
      if (e.data.cv === 'chat') { alChat(String(e.data.url || '')); return; }
      // (deslizar desde el borde izquierdo, en el celular: el menu de la izquierda, arriba del foro)
      if (e.data.cv === 'menu') { if (mobile()) abrirMenu(); return; }
      if (e.data.cv === 'marketplace') {
        cerrar();
        try { if (window.puenteMercado) { window.puenteMercado.abrir(); return; } } catch { /* sigue */ }
        const b = document.querySelector('.puente-mk-btn'); if (b) b.click();
        return;
      }
      // (los Juegos de la web, juegos.<dominio>: los de aca)
      if (e.data.cv === 'juegos') {
        cerrar();
        try { if (window.puenteJuegos) window.puenteJuegos.abrir(); } catch { /* sigue */ }
        return;
      }
      if (e.data.cv !== 'mensajes') return;
      cerrar();
      const b = document.querySelector('.puente-pc-dm, .puente-rail-dm'); if (b) b.click();
    });
    // Un enlace a la wiki, a Full Fat Search o al inicio de la web, en un mensaje: aca mismo
    document.addEventListener('click', (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !(e.target instanceof Element)) return;
      const a = e.target.closest('a[href]');
      if (!a || !a.closest('#messages, #thread-panel, #search-panel, #pinned-panel, .message-content')) return;
      let u; try { u = new URL(a.href); } catch { return; }
      // (tambien un tema o una categoria del foro: el foro de aca)
      if (!deLaWeb(u) && u.origin !== FORO) return;
      e.preventDefault(); e.stopPropagation();
      abrir(u.href);
    }, true);
    // /app?foro (o ?foro=/node/123): abre el foro aca (el de CV Chat apenas llegan los canales)
    const q = new URLSearchParams(location.search);
    if (q.has('foro')) {
      const r = q.get('foro');
      const ir = (n) => { if (document.getElementById('server-bar') || n > 20) abrir(r && r.startsWith('/') ? r : '/'); else setTimeout(() => ir(n + 1), 500); };
      setTimeout(() => ir(0), 1500);
    }
  })();
})();
// Crear un canal desde su categoria, como en Discord: un "+" al lado del nombre de la categoria (solo para
// administradores), que pide el nombre y si es privado, y lo crea ya adentro de esa categoria.
(function () {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const st = el('style');
  st.textContent = '#channel-list .category-label .puente-cat-mas{margin-left:auto;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;padding:0;border:0;background:none;color:#b5bac1;font-size:18px;line-height:1;cursor:pointer;opacity:0;transition:opacity .1s}'
    + '#channel-list .category-label:hover .puente-cat-mas,#channel-list .category-label .puente-cat-mas:focus{opacity:1}#channel-list .category-label .puente-cat-mas:hover{color:#fff}'
    + '@media (hover:none){#channel-list .category-label .puente-cat-mas{opacity:1}}'
    + '#puente-canal-nuevo{position:fixed;inset:0;z-index:100010;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.7)}'
    + '#puente-canal-nuevo .pcn{position:relative;width:100%;max-width:460px;padding:22px 22px 18px;border-radius:10px;background:#313338;color:#dbdee1;font-size:14px}'
    + '#puente-canal-nuevo h2{margin:0 0 2px;color:#f2f3f5;font-size:20px}#puente-canal-nuevo .pcn-sub{margin:0 0 18px;color:#b5bac1;font-size:12px}'
    + '#puente-canal-nuevo .pcn-x{position:absolute;top:14px;right:14px;border:0;background:none;color:#b5bac1;font-size:22px;cursor:pointer}'
    + '#puente-canal-nuevo .pcn-et{margin:0 0 8px;color:#b5bac1;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.02em}'
    + '#puente-canal-nuevo .pcn-tipo{display:flex;gap:12px;align-items:center;width:100%;margin:0 0 8px;padding:10px 12px;border:0;border-radius:6px;background:#2b2d31;color:inherit;font:inherit;text-align:left;cursor:pointer}'
    + '#puente-canal-nuevo .pcn-tipo.es-elegido{background:#404249}#puente-canal-nuevo .pcn-tipo b{display:block;color:#f2f3f5}#puente-canal-nuevo .pcn-tipo small{color:#b5bac1}'
    + '#puente-canal-nuevo .pcn-tipo i{flex:0 0 auto;font-style:normal;font-size:20px;width:24px;text-align:center}'
    + '#puente-canal-nuevo .pcn-nombre{display:flex;align-items:center;gap:6px;margin:10px 0 16px;padding:0 10px;border-radius:6px;background:#1e1f22}'
    + '#puente-canal-nuevo .pcn-nombre span{color:#b5bac1;font-size:18px}#puente-canal-nuevo .pcn-nombre input{flex:1;min-width:0;height:40px;border:0;background:none;color:#f2f3f5;font:inherit;outline:none}'
    + '#puente-canal-nuevo .pcn-priv{display:flex;align-items:center;gap:10px;margin:0 0 18px;cursor:pointer}#puente-canal-nuevo .pcn-priv span{flex:1}#puente-canal-nuevo .pcn-priv small{display:block;color:#b5bac1;font-size:12px}'
    + '#puente-canal-nuevo .pcn-pie{display:flex;gap:10px;justify-content:flex-end}#puente-canal-nuevo .pcn-pie button{padding:10px 18px;border:0;border-radius:4px;font:inherit;font-weight:600;cursor:pointer}'
    + '#puente-canal-nuevo .pcn-cancelar{background:none;color:#dbdee1}#puente-canal-nuevo .pcn-crear{background:#5865f2;color:#fff}#puente-canal-nuevo .pcn-crear:disabled{opacity:.5;cursor:default}';
  document.head.appendChild(st);

  const admin = () => !!(window.app && window.app.user && window.app.user.isAdmin);
  function crear(cat) {
    const viejo = byId('puente-canal-nuevo'); if (viejo) viejo.remove();
    const o = el('div'); o.id = 'puente-canal-nuevo';
    const box = el('div', 'pcn'); o.appendChild(box);
    const x = el('button', 'pcn-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar');
    box.append(x, el('h2', null, 'Crear canal'), el('p', 'pcn-sub', 'en ' + cat), el('p', 'pcn-et', 'Tipo de canal'));
    let foro = false;
    const tipo = (icono, titulo, texto, esForo) => {
      const b = el('button', 'pcn-tipo' + (esForo === foro ? ' es-elegido' : '')); b.type = 'button';
      const t = el('span'); t.append(el('b', null, titulo), el('small', null, texto));
      b.append(el('i', null, icono), t);
      b.addEventListener('click', () => { foro = esForo; box.querySelectorAll('.pcn-tipo').forEach(n => n.classList.toggle('es-elegido', n === b)); });
      return b;
    };
    box.append(tipo('#', 'Texto', 'Mensajes, fotos, GIFs, emojis y opiniones (y charla de voz)', false), tipo('💬', 'Foro', 'Temas organizados, cada uno con su conversación', true));
    box.appendChild(el('p', 'pcn-et', 'Nombre del canal'));
    const fila = el('label', 'pcn-nombre'), nombre = el('input'); nombre.maxLength = 50; nombre.placeholder = 'nuevo-canal';
    fila.append(el('span', null, '#'), nombre); box.appendChild(fila);
    const priv = el('label', 'pcn-priv'), cb = el('input'); cb.type = 'checkbox';
    const pt = el('span'); pt.append('🔒 Canal privado', el('small', null, 'Solo las personas y roles que elijas lo van a poder ver.'));
    priv.append(pt, cb); box.appendChild(priv);
    const pie = el('div', 'pcn-pie'), no = el('button', 'pcn-cancelar', 'Cancelar'), si = el('button', 'pcn-crear', 'Crear canal');
    no.type = 'button'; si.type = 'button'; si.disabled = true; pie.append(no, si); box.appendChild(pie);
    document.body.appendChild(o);
    setTimeout(() => nombre.focus(), 30);
    const cerrar = () => o.remove();
    x.addEventListener('click', cerrar); no.addEventListener('click', cerrar);
    o.addEventListener('click', (e) => { if (e.target === o) cerrar(); });
    nombre.addEventListener('input', () => { si.disabled = !nombre.value.trim(); });
    nombre.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !si.disabled) si.click(); if (e.key === 'Escape') cerrar(); });
    si.addEventListener('click', () => {
      const so = window.app && window.app.socket;
      const n = nombre.value.trim().replace(/\s+/g, '-').toLowerCase();
      if (!so || !n) return;
      si.disabled = true;
      // Se crea, y apenas existe se pone en la categoria
      const listo = (ch) => {
        if (!ch || !ch.code) return;
        so.emit('set-channel-category', { code: ch.code, category: cat });
        cerrar();
        setTimeout(() => { try { window.app.switchChannel(ch.code); } catch { /* */ } }, 600);
      };
      so.once('channel-created', listo);
      setTimeout(() => { so.off('channel-created', listo); si.disabled = false; }, 8000);
      so.emit('create-channel', { name: n, isPrivate: cb.checked, isForum: foro, addAllMembers: !cb.checked });
    });
  }
  function poner() {
    if (!admin()) return;
    for (const lab of document.querySelectorAll('#channel-list .category-label[data-category]')) {
      if (lab.querySelector('.puente-cat-mas')) continue;
      const b = el('button', 'puente-cat-mas', '+'); b.type = 'button'; b.title = 'Crear canal'; b.setAttribute('aria-label', 'Crear canal en ' + lab.dataset.category);
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); crear(lab.dataset.category); });
      lab.appendChild(b);
    }
  }
  let t = 0;
  (function esperar() {
    const list = byId('channel-list');
    if (!list || !window.app || !window.app.user) { if (++t < 120) setTimeout(esperar, 1000); return; }
    poner();
    new MutationObserver(poner).observe(list, { childList: true, subtree: true });
  })();
})();

// El "+" de los mensajes directos (y de la ventanita de la web y del foro): con una persona abre el
// mensaje directo con ella; con dos o mas, el grupo (lo de Haven). Haven pedia minimo dos.
(function () {
  'use strict';
  let t = 0;
  (function esperar() {
    const app = window.app;
    if (!app || !app.socket || typeof app._openGroupPicker !== 'function') { if (++t < 120) setTimeout(esperar, 1000); return; }
    const original = app._openGroupPicker;
    app._openGroupPicker = async function (opts) {
      const r = await original.apply(this, arguments);
      if (opts && opts.code) return r; // sumar gente a un grupo: como siempre
      const modal = document.getElementById('group-picker-modal');
      if (!modal) return r;
      const q = (sel) => modal.querySelector(sel);
      const titulo = q('.gp-title'), nombre = q('.gp-name'), hint = q('.gp-hint'), viejo = q('.gp-go');
      if (!viejo) return r;
      const hintGrupo = hint ? hint.textContent : '';
      if (titulo) titulo.textContent = 'Nuevo mensaje';
      if (nombre) nombre.placeholder = 'Nombre del grupo (opcional, con 2 o más)';
      // el boton propio: el de Haven tiene sus manejadores (exige dos)
      const go = viejo.cloneNode(true); viejo.replaceWith(go);
      const marcados = () => [...modal.querySelectorAll('.gp-list input[type=checkbox]:checked')];
      const pintar = () => {
        const n = marcados().length;
        go.disabled = n < 1 || n > 49;
        go.textContent = n <= 1 ? 'Abrir mensaje' : 'Crear grupo';
        if (nombre) nombre.style.display = n >= 2 ? '' : 'none';
        if (hint) hint.textContent = n >= 2 ? hintGrupo : 'Elegí a una persona para mandarle un mensaje directo (cifrado), o a varias para armar un grupo.';
      };
      // despues del de Haven (que va en cada casilla): los cambios llegan aca por burbujeo
      q('.gp-list').addEventListener('change', pintar);
      q('.gp-search').addEventListener('input', () => setTimeout(pintar, 0));
      go.addEventListener('click', () => {
        const ids = marcados().map(b => b.closest('.gp-row')).filter(Boolean);
        const n = ids.length;
        if (n < 1) return;
        if (n === 1) {
          // el id: la lista de Haven no lo guarda en la fila; se busca por el nombre
          const nom = ids[0].querySelector('span') ? ids[0].querySelector('span').textContent : '';
          app._groupCandidates().then((ps) => {
            const p = ps.find(x => x.username === nom);
            if (p) { app.socket.emit('start-dm', { targetUserId: p.id }); if (app._showToast) app._showToast('Abriendo el mensaje con ' + p.username, 'info'); }
          });
          modal.remove();
          return;
        }
        viejo.disabled = false; viejo.click(); // dos o mas: lo de Haven, con sus elegidos
      });
      // Haven guarda los elegidos en su propio conjunto (se marcan con sus casillas): para el grupo,
      // el boton viejo sigue sabiendo quienes son aunque ya no este en la pantalla
      pintar();
      if (nombre) { nombre.style.display = 'none'; }
      const bus = q('.gp-search'); if (bus) bus.focus();
      return r;
    };
  })();
})();

// Arriba de cada canal y mensaje directo, sin la fila de iconos de Haven (mensajes fijados, archivos, hilos,
// cifrado, codigo del canal, mover mensajes) ni el aviso de "actualizacion disponible" de Haven (el puntito azul)
(function () {
  'use strict';
  const st = document.createElement('style');
  st.textContent = '#header-actions-box,#update-banner{display:none!important}';
  document.head.appendChild(st);
})();

// Imagenes y vistas previas como en Discord (puente-imagenes-discord):
//  - El menu del clic derecho en una imagen, con el mismo aspecto que el de los mensajes (texto a la
//    izquierda, icono a la derecha, separadores) y "Copiar enlace de la imagen".
//  - En la imagen abierta, arriba a la derecha: acercar, reenviar, abrir en el navegador, mas
//    opciones y cerrar.
//  - Al pasar el mouse por la vista previa de un enlace, una ✕ para quitarla (solo quien escribio el
//    mensaje, o un admin): queda el enlace solo, para todos (embeds.js), y tambien en Discord.
(function () {
  'use strict';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const svg = (d, s = 20) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  const I = {
    ver: 'M12 4.5C7 4.5 2.7 7.6 1 12c1.7 4.4 6 7.5 11 7.5s9.3-3.1 11-7.5c-1.7-4.4-6-7.5-11-7.5Zm0 12.5a5 5 0 1 1 0-10 5 5 0 0 1 0 10Zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
    guardar: 'M12 3a1 1 0 0 1 1 1v9.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-5 5a1 1 0 0 1-1.4 0l-5-5a1 1 0 1 1 1.4-1.4l3.3 3.3V4a1 1 0 0 1 1-1ZM4 19a1 1 0 0 1 1-1h14a1 1 0 1 1 0 2H5a1 1 0 0 1-1-1Z',
    imagen: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm0 2v10.6l3.3-3.3a1 1 0 0 1 1.4 0l2.3 2.3 4.3-4.3a1 1 0 0 1 1.4 0L19 11.6V5H5Zm3.5 1.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z',
    abrir: 'M14 3h7v7h-2V6.4l-8.3 8.3-1.4-1.4L17.6 5H14V3ZM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
    enlace: 'M10.6 13.4a1 1 0 0 0 1.4 0l4-4a3 3 0 0 0-4.2-4.2l-1.5 1.5 1.4 1.4 1.5-1.5a1 1 0 0 1 1.4 1.4l-4 4a1 1 0 0 0 0 1.4Zm2.8-2.8a1 1 0 0 0-1.4 0l-4 4a3 3 0 0 0 4.2 4.2l1.5-1.5-1.4-1.4-1.5 1.5a1 1 0 0 1-1.4-1.4l4-4a1 1 0 0 0 0-1.4Z',
    etiqueta: 'M21.4 11.6 12.4 2.6A2 2 0 0 0 11 2H4a2 2 0 0 0-2 2v7c0 .55.22 1.05.59 1.42l9 9a2 2 0 0 0 2.82 0l7-7a2 2 0 0 0-.01-2.82ZM6.5 8A1.5 1.5 0 1 1 6.5 5a1.5 1.5 0 0 1 0 3Z',
    ocultar: 'M2.3 3.7a1 1 0 0 1 1.4-1.4l18 18a1 1 0 0 1-1.4 1.4l-3.1-3.1A11.6 11.6 0 0 1 12 19.5c-5 0-9.3-3.1-11-7.5a12 12 0 0 1 3.8-5.2L2.3 3.7ZM12 4.5c5 0 9.3 3.1 11 7.5a12 12 0 0 1-2.6 4l-3.6-3.6A5 5 0 0 0 11.1 7L9 4.9c1-.3 2-.4 3-.4Z',
    lupa: 'M10 3a7 7 0 0 1 5.6 11.2l4.6 4.6a1 1 0 0 1-1.4 1.4l-4.6-4.6A7 7 0 1 1 10 3Zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 2a1 1 0 0 1 1 1v1h1a1 1 0 1 1 0 2h-1v1a1 1 0 1 1-2 0v-1H8a1 1 0 1 1 0-2h1V8a1 1 0 0 1 1-1Z',
    reenviar: 'M14 5.5V9C7.5 9.6 4 13.6 3 19c2.3-3.2 5.6-4.7 11-4.8v3.6a.5.5 0 0 0 .85.35l6.3-6.3a.5.5 0 0 0 0-.7l-6.3-6.3a.5.5 0 0 0-.85.35Z',
    mas: 'M5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
    cerrar: 'M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z',
  };
  const toast = (t, k) => { try { window.app && window.app._showToast && window.app._showToast(t, k || 'info'); } catch { /* sin aviso */ } };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const absoluta = (src) => { try { const u = new URL(src, location.href); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } };
  const copiar = (t) => (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t) : Promise.reject(new Error('sin portapapeles')));
  // En la app de Android (TWA) un enlace al mismo sitio se abre dentro de la app: se manda a Chrome con un intent
  function abrirArchivoFuera(url) {
    const enAndroid = /Android/i.test(navigator.userAgent) && (matchMedia('(display-mode: standalone)').matches || document.referrer.startsWith('android-app://'));
    if (enAndroid) {
      const u = new URL(url);
      location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.slice(0, -1)};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.href)};end`;
      return;
    }
    window.open(url, '_blank', 'noopener');
  }

  // ── El menu de la imagen ──
  const ITEMS = {
    view: ['Ver imagen', I.ver, 0], 'puente-abrir-img': ['Abrir imagen', I.abrir, 0],
    copy: ['Copiar imagen', I.imagen, 1], save: ['Guardar imagen', I.guardar, 1],
    'puente-copiar-enlace': ['Copiar enlace de la imagen', I.enlace, 2], open: ['Abrir en el navegador', I.abrir, 2],
    'edit-tags': ['Editar etiquetas', I.etiqueta, 3], hide: ['Ocultar imagen', I.ocultar, 3],
  };
  function arreglarMenu(app, src) {
    const menu = document.getElementById('image-context-menu');
    if (!menu || menu.classList.contains('puente-img-menu')) return;
    menu.classList.add('puente-img-menu', 'puente-pc-msgmenu');
    const by = new Map([...menu.querySelectorAll('button[data-action]')].map(b => [b.dataset.action, b]));
    const url = absoluta(src);
    if (url) {
      const b = el('button'); b.type = 'button'; b.dataset.action = 'puente-copiar-enlace';
      b.addEventListener('click', (e) => { e.stopPropagation(); app._hideImageContextMenu(); copiar(url).then(() => toast('Enlace copiado', 'success'), () => prompt('Copiá el enlace:', url)); });
      by.set('puente-copiar-enlace', b);
    }
    const abrirB = by.get('open');
    if (abrirB && url) abrirB.addEventListener('click', (e) => { e.stopImmediatePropagation(); app._hideImageContextMenu(); abrirArchivoFuera(url); }, true);
    const grupos = [[], [], [], []];
    for (const [a, b] of by) {
      const it = ITEMS[a] || [null, I.imagen, 3];
      const nombre = it[0] || b.textContent.replace(/^\s*[^\p{L}\p{N}\s]+\s*/u, '').trim();
      b.textContent = '';
      b.classList.add('channel-ctx-item', 'puente-mm-item');
      if (a === 'hide') b.classList.add('danger');
      b.append(el('span', 'puente-mm-label', nombre));
      const ic = el('span', 'puente-mm-icon'); ic.innerHTML = svg(it[1]); b.appendChild(ic);
      grupos[it[2]].push(b);
    }
    menu.textContent = '';
    grupos.filter(g => g.length).forEach((g, i) => { if (i) menu.appendChild(el('div', 'puente-mm-sep')); g.forEach(b => menu.appendChild(b)); });
    const r = menu.getBoundingClientRect();
    if (r.right > innerWidth - 8) menu.style.left = Math.max(8, innerWidth - r.width - 8) + 'px';
    if (r.bottom > innerHeight - 8) menu.style.top = Math.max(8, innerHeight - r.height - 8) + 'px';
  }

  // ── Arriba a la derecha de la imagen abierta ──
  function barra(app) {
    const lb = document.getElementById('image-lightbox'), img = document.getElementById('lightbox-img');
    if (!lb || !img || lb.querySelector('.puente-lb-barra')) return;
    const b = el('div', 'puente-lb-barra');
    const boton = (icono, titulo, fn) => {
      const x = el('button', 'puente-lb-btn'); x.type = 'button'; x.title = titulo; x.setAttribute('aria-label', titulo); x.innerHTML = svg(icono);
      x.addEventListener('click', (e) => { e.stopPropagation(); fn(e, x); });
      return x;
    };
    const zoom = boton(I.lupa, 'Acercar', () => {
      const nivel = document.getElementById('lightbox-zoom-reset');
      if (nivel && nivel.textContent.trim() !== '100%') nivel.click();
      else { const mas = document.getElementById('lightbox-zoom-in'); if (mas) { mas.click(); mas.click(); } }
    });
    const reenviar = boton(I.reenviar, 'Reenviar', () => { const u = absoluta(img.src); if (u) elegirDestino(app, u); });
    const abrir = boton(I.abrir, 'Abrir en el navegador', () => { if (img.src) abrirArchivoFuera(img.src); });
    const mas = boton(I.mas, 'Más', (e, x) => {
      const r = x.getBoundingClientRect();
      app._showImageContextMenu({ clientX: r.left, clientY: r.bottom + 6, preventDefault() {}, stopPropagation() {} }, img.src, {});
    });
    const cerrar = boton(I.cerrar, 'Cerrar', () => app._closeLightbox());
    cerrar.classList.add('puente-lb-cerrar');
    const grupo = el('div', 'puente-lb-grupo'); grupo.append(zoom, reenviar, abrir, mas);
    b.append(grupo, cerrar);
    lb.appendChild(b);
    // reenviar solo con una imagen que tiene direccion (las de los mensajes cifrados se ven desde la memoria)
    new MutationObserver(() => { reenviar.style.display = absoluta(img.src) ? '' : 'none'; }).observe(img, { attributes: true, attributeFilter: ['src'] });
  }
  // Reenviar: elegir a donde, y ahi queda el enlace escrito (se manda con Enter, cifrado si es un mensaje directo)
  function elegirDestino(app, url) {
    document.getElementById('puente-reenviar')?.remove();
    const fondo = el('div', 'modal-overlay'); fondo.id = 'puente-reenviar'; fondo.style.display = 'flex';
    const box = el('div', 'modal puente-reenviar');
    box.appendChild(el('h3', null, 'Reenviar a'));
    const q = el('input', 'settings-text-input'); q.type = 'search'; q.placeholder = 'Buscar un canal o una persona';
    const lista = el('div', 'puente-reenviar-lista');
    box.append(q, lista);
    const acc = el('div', 'modal-actions');
    const no = el('button', 'btn-sm', 'Cancelar'); no.type = 'button'; no.addEventListener('click', () => fondo.remove());
    acc.appendChild(no); box.appendChild(acc);
    fondo.appendChild(box);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) fondo.remove(); });
    const nombre = (c) => (c.is_dm ? (c.is_group && app._groupName ? app._groupName(c) : '@' + ((c.dm_target && (c.dm_target.displayName || c.dm_target.username)) || 'mensaje')) : '#' + c.name);
    const todos = (app.channels || []).filter(c => c && c.code && !c.is_voice && !c.is_forum && (c.is_dm || c.name));
    const pintar = () => {
      const f = q.value.trim().toLowerCase();
      lista.textContent = '';
      for (const c of todos.filter(c => !f || nombre(c).toLowerCase().includes(f)).slice(0, 60)) {
        const r = el('button', 'puente-reenviar-fila', nombre(c)); r.type = 'button';
        r.addEventListener('click', () => {
          fondo.remove();
          try { app._closeLightbox(); } catch { /* ya cerrada */ }
          app.switchChannel(c.code);
          setTimeout(() => {
            const i = document.getElementById('message-input');
            if (!i) return;
            i.value = (i.value ? i.value + ' ' : '') + url;
            i.dispatchEvent(new Event('input', { bubbles: true }));
            i.focus();
            toast('Listo para mandar: apretá Enter', 'info');
          }, 700);
        });
        lista.appendChild(r);
      }
      if (!lista.children.length) lista.appendChild(el('div', 'puente-reenviar-vacio', 'No hay nada con ese nombre.'));
    };
    q.addEventListener('input', pintar);
    pintar();
    document.body.appendChild(fondo);
    q.focus();
  }

  // ── La ✕ para quitar la vista previa de un enlace ──
  function puedeQuitar(app, msgEl) {
    const yo = app.user && app.user.id;
    return !!yo && (String(msgEl.dataset.userId) === String(yo) || !!app.user.isAdmin);
  }
  function confirmar(fn) {
    document.getElementById('puente-quitar-vista')?.remove();
    const fondo = el('div', 'modal-overlay'); fondo.id = 'puente-quitar-vista'; fondo.style.display = 'flex';
    const box = el('div', 'modal');
    box.append(el('h3', null, '¿Quitar la vista previa?'), el('p', 'puente-qv-texto', 'Va a quedar solo el texto del mensaje, para todos.' + (matchMedia('(pointer: coarse)').matches ? '' : ' (Con Shift + clic en la ✕ no se pregunta.)')));
    const acc = el('div', 'modal-actions');
    const no = el('button', 'btn-sm', 'Cancelar'); no.type = 'button'; no.addEventListener('click', () => fondo.remove());
    const si = el('button', 'btn-sm btn-danger', 'Quitar'); si.type = 'button'; si.addEventListener('click', () => { fondo.remove(); fn(); });
    acc.append(no, si); box.appendChild(acc); fondo.appendChild(box);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) fondo.remove(); });
    document.body.appendChild(fondo);
    si.focus();
  }
  function quitar(msgEl) {
    const id = parseInt(msgEl.dataset.msgId, 10);
    if (!id) return;
    fetch('/puente/api/embeds/quitar', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
      .then(r => r.json().then(d => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (!ok) toast(d.error || 'No se pudo quitar.', 'error'); })
      .catch(() => toast('No hay conexión.', 'error'));
  }
  // (las vistas previas de un mensaje: las de los enlaces y las tarjetas de cotizaciones, $UMAC o $BLUE)
  const VISTAS = '.puente-embeds > *, .message-content .link-preview, .thread-msg-content .link-preview, .puente-cotizas > .puente-cotiza';
  // Para el menu del celular (mantener apretado el mensaje): si se puede quitar y quitarla, preguntando antes
  window.puenteQuitarVista = {
    puede: (app, msgEl) => !!msgEl && !!app && puedeQuitar(app, msgEl) && !!msgEl.querySelector(VISTAS),
    pedir: (msgEl) => confirmar(() => quitar(msgEl)),
  };
  function ponerX(app, msgEl) {
    if (!puedeQuitar(app, msgEl)) return;
    for (const v of msgEl.querySelectorAll(VISTAS)) {
      if (v.querySelector(':scope > .puente-qv-x')) continue;
      const x = el('button', 'puente-qv-x'); x.type = 'button'; x.title = 'Quitar la vista previa'; x.setAttribute('aria-label', x.title);
      x.innerHTML = svg(I.cerrar, 16);
      x.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) quitar(msgEl); else confirmar(() => quitar(msgEl)); });
      v.appendChild(x);
    }
  }

  let t = 0;
  (function esperar() {
    const app = window.app;
    if (!app || typeof app._showImageContextMenu !== 'function' || !document.getElementById('image-lightbox')) { if (++t < 120) setTimeout(esperar, 1000); return; }
    const orig = app._showImageContextMenu;
    app._showImageContextMenu = function (e, src) {
      const r = orig.apply(this, arguments);
      try { arreglarMenu(this, src); } catch (err) { console.warn('[puente] menu de imagen:', err); }
      return r;
    };
    barra(app);
    if (!matchMedia('(pointer: coarse)').matches) {
      document.addEventListener('mouseover', (e) => {
        const m = e.target instanceof Element && e.target.closest('#messages [data-msg-id], #thread-messages [data-msg-id]');
        if (m && m.querySelector('.puente-embeds, .link-preview, .puente-cotiza')) ponerX(app, m);
      });
    }
  })();
})();
// Tiempo de uso (uso.js): cada 5 segundos, si la pestaña esta a la vista y la persona la uso en los
// ultimos 2 minutos, se suma a lo que tiene abierto (un canal, los privados, un juego, el Marketplace,
// el foro...). Cada minuto se manda el total; nada de lo que se escribe o se lee. Una visita nueva es
// volver despues de 30 minutos sin usarlo.
(function () {
  'use strict';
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
      if (window.app && window.app._foroSeccion) return 'foro';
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
})();
// Cuando el navegador autocompleta un campo (Chrome, los gestores de contraseñas) manda "teclas" sin
// tecla (e.key vacio): Haven y otros lectores hacen e.key.length y tiran un error. Antes de que les
// llegue (en window, en captura, va primero) se les pone una tecla vacia; no se frena nada
(function () {
  'use strict';
  if (window.__puenteTeclaVacia) return;
  window.__puenteTeclaVacia = true;
  const arreglar = (e) => { if (typeof e.key !== 'string') { try { Object.defineProperty(e, 'key', { value: '', configurable: true }); } catch { /* no se pudo */ } } };
  for (const t of ['keydown', 'keyup', 'keypress']) window.addEventListener(t, arreglar, true);
})();
// Errores y velocidad (medidas.js): los errores de JavaScript que aparecen en CV Chat (como mucho 5 por
// apertura, sin los de extensiones del navegador) y cuanto tarda en abrir hasta tener los canales, por
// dispositivo. Y si se toco una notificacion con CV Chat abierto.
(function () {
  'use strict';
  if (window.__puenteMedir || window.name === 'cv-ventana') return;
  window.__puenteMedir = true;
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
})();
// El enlace de cada canal: un botoncito arriba a la derecha (como el del Marketplace) que copia la
// direccion del canal (/app?channel=<codigo>, con su vista previa: vistas.js); en el celular abre
// "Compartir". Solo en los canales, no en los mensajes directos ni los grupos.
(function () {
  'use strict';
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
    const listo = () => toast('Enlace de #' + ch.name + ' copiado: pegalo donde quieras', 'success');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(listo, () => prompt('Copiá el enlace:', url));
    else prompt('Copiá el enlace:', url);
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
    b.title = mobile() ? 'Compartir el canal' : 'Copiar el enlace del canal'; b.setAttribute('aria-label', b.title);
    // En el celular, al lado de la lupa; en la PC, antes del buscador
    const antes = mobile() ? (byId('puente-lupa') || byId('mobile-users-btn')) : byId('search-container');
    if (antes && antes.parentElement === cab) { if (b.nextSibling !== antes) cab.insertBefore(b, antes); }
    else if (b.parentElement !== cab) cab.appendChild(b);
    b.hidden = !canal();
  }
  setInterval(poner, 1500);
  addEventListener('resize', poner);
})();
// Las tarjetas de los enlaces, al instante (previas.js): las que el servidor ya tiene llegan junto
// con los mensajes y se ponen en la memoria de Haven antes de que los dibuje, asi la tarjeta sale
// con el mensaje (antes Haven las pedia despues, de a una). Con su imagen ya bajada, para los
// mensajes de abajo. Y el enlace que se esta escribiendo se pide antes de mandarlo.
(function () {
  'use strict';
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
    if (!(t instanceof HTMLTextAreaElement) || !t.matches('#message-input, #thread-input, #dm-pip-input') || t.value.indexOf('http') < 0) return;
    clearTimeout(timer);
    timer = setTimeout(() => pedir(t.value), 500);
  }, true);
  enganchar();
  setInterval(enganchar, 1000);
})();
// Lo que se estaba escribiendo en cada canal (puente-borradores): al irse a otro canal y volver, sigue
// en el cuadro, como en Discord. Se guarda en este navegador (tambien si se cierra la app), por cuenta;
// se borra al mandarlo. Mientras se edita un mensaje, el cuadro tiene ese mensaje: no es un borrador.
// Las fotos y archivos que se estaban por mandar (pegados o elegidos) tambien quedan en su canal: Haven
// vaciaba la cola al cambiar de canal. Esos quedan mientras la app esta abierta (no se guardan en el navegador)
(function () {
  'use strict';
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
    const b = leer(), t = String(texto || '');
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
    const cambiar = app.switchChannel;
    app.switchChannel = function (code) {
      const antes = this.currentChannel, i = caja();
      if (i && antes && antes !== code) anotar(antes, i.value);
      const cola = antes && antes !== code ? { imagenes: [...(this._imageQueue || [])], archivos: [...(this._fileQueue || [])] } : null;
      const r = cambiar.apply(this, arguments);
      if (!code || antes === code) return r;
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
      return r;
    };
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
    const hora = (d) => d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
    function desde(d) {
      if (!d) return '';
      const hoy = new Date(), ayer = new Date(); ayer.setDate(hoy.getDate() - 1);
      const mismo = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
      if (mismo(d, hoy)) return ' desde las ' + hora(d);
      if (mismo(d, ayer)) return ' desde ayer a las ' + hora(d);
      return ' desde el ' + d.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' }) + ' a las ' + hora(d);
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
      ir.textContent = n + (n === 1 ? ' mensaje nuevo' : ' mensajes nuevos') + desde(fecha(msgs[0].dataset.time));
      ir.addEventListener('click', () => { if (divisor && divisor.isConnected) divisor.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
      const x = document.createElement('button');
      x.type = 'button'; x.className = 'puente-franja-x'; x.setAttribute('aria-label', 'Cerrar');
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
})();

// Proponer emojis y stickers (propuestas.js): un boton "Proponer" en el selector de emojis (el del
// puente en la PC, #puente-rp, y el de Haven en el celular, #emoji-picker), con una ventanita para
// elegir la imagen, el tipo y el nombre. La propuesta se vota en #que-paso con 👍 o 👎 y la aprueba
// un admin desde Admin → Propuestas (window.puentePropuestas.admin, lo llama esa pagina).
(function () {
  'use strict';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; return n; };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const toast = (t, tipo) => { const app = window.app; if (app && app._showToast) app._showToast(t, tipo || 'info'); };
  async function api(url, body) {
    const r = await fetch(url, body
      ? { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { headers: { Authorization: 'Bearer ' + token() } });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error((d && d.error) || (r.status === 413 ? 'La imagen es muy pesada.' : 'No se pudo. Probá de nuevo.'));
    return d;
  }
  const MAX = { emoji: 30, sticker: 40 };
  // Nombre como en Haven: [a-z0-9_-], sin tildes
  const sanear = (t, tipo) => String(t || '').replace(/\.[a-z0-9]{2,5}$/i, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[\s.]+/g, '_').replace(/[^a-z0-9_-]/g, '').replace(/_+/g, '_').replace(/^[_-]+|[_-]+$/g, '').slice(0, MAX[tipo] || 30);
  const kb = (n) => Math.ceil(n / 1024);

  // ── La ventanita ──
  let abierta = null;
  function cerrar() {
    if (!abierta) return;
    abierta.remove(); abierta = null;
    document.removeEventListener('keydown', onKey, true);
  }
  function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); cerrar(); } }

  function abrir(tipoInicial) {
    cerrar();
    let tipo = tipoInicial === 'sticker' ? 'sticker' : 'emoji';
    let imagen = null, bytes = 0, nombreTocado = false, estado = null, mandando = false;
    const fondo = el('div', 'puente-prop-fondo');
    fondo.id = 'puente-prop';
    const caja = el('div', 'puente-prop-caja');
    caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-modal', 'true');
    fondo.appendChild(caja);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(); });
    caja.addEventListener('click', (e) => e.stopPropagation());

    const titulo = el('div', 'puente-prop-titulo');
    const x = el('button', 'puente-prop-x'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar');
    x.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z"/></svg>';
    x.addEventListener('click', cerrar);
    const cab = el('div', 'puente-prop-cab'); cab.append(titulo, x);

    const modos = el('div', 'puente-prop-modos');
    const bModo = (t, label) => { const b = el('button', 'puente-prop-modo', label); b.type = 'button'; b.dataset.t = t; b.addEventListener('click', () => { tipo = t; pintar(); }); modos.appendChild(b); return b; };
    bModo('emoji', 'Emoji'); bModo('sticker', 'Sticker');

    const estadoBox = el('div', 'puente-prop-estado', 'Fijándome si podés proponer…');

    const zona = el('div', 'puente-prop-zona');
    const vista = el('div', 'puente-prop-vista');
    const img = el('img'); img.alt = ''; img.hidden = true;
    const vacio = el('span', 'puente-prop-vacio', 'Sin imagen');
    vista.append(img, vacio);
    const elegir = el('button', 'puente-prop-elegir', 'Elegí la imagen'); elegir.type = 'button';
    const archivo = el('input'); archivo.type = 'file'; archivo.accept = 'image/png,image/gif,image/webp,image/jpeg'; archivo.hidden = true;
    elegir.addEventListener('click', () => archivo.click());
    const info = el('div', 'puente-prop-info');
    const lado = el('div', 'puente-prop-lado'); lado.append(elegir, info);
    zona.append(vista, lado, archivo);

    const etiqueta = el('label', 'puente-prop-label', 'Nombre');
    const fila = el('div', 'puente-prop-nombre');
    const pre = el('span', 'puente-prop-dos', ':'), post = el('span', 'puente-prop-dos', ':');
    const nombre = el('input'); nombre.type = 'text'; nombre.autocomplete = 'off'; nombre.spellcheck = false; nombre.setAttribute('autocapitalize', 'off');
    fila.append(pre, nombre, post);
    nombre.addEventListener('input', () => {
      nombreTocado = true;
      const s = nombre.value.toLowerCase().replace(/\s/g, '_').replace(/[^a-z0-9_-]/g, '').slice(0, MAX[tipo]);
      if (s !== nombre.value) nombre.value = s;
      error.textContent = '';
    });
    const ayuda = el('div', 'puente-prop-ayuda', 'Se vota en #que-paso con 👍 o 👎. Si a la gente le gusta, un admin la aprueba.');
    const error = el('div', 'puente-prop-error');
    const pie = el('div', 'puente-prop-pie');
    const cancelar = el('button', 'puente-prop-btn', 'Cancelar'); cancelar.type = 'button'; cancelar.addEventListener('click', cerrar);
    const mandar = el('button', 'puente-prop-btn puente-prop-azul', 'Mandar propuesta'); mandar.type = 'button';
    pie.append(cancelar, mandar);

    caja.append(cab, modos, estadoBox, zona, etiqueta, fila, ayuda, error, pie);

    const limite = () => (estado ? (tipo === 'sticker' ? estado.stickerKb : estado.emojiKb) : (tipo === 'sticker' ? 512 : 256));
    function pintar() {
      titulo.textContent = tipo === 'sticker' ? 'Proponé un sticker' : 'Proponé un emoji';
      modos.querySelectorAll('.puente-prop-modo').forEach(b => b.classList.toggle('actual', b.dataset.t === tipo));
      vista.classList.toggle('sticker', tipo === 'sticker');
      pre.hidden = post.hidden = tipo === 'sticker';
      nombre.maxLength = MAX[tipo];
      nombre.placeholder = tipo === 'sticker' ? 'nombre-del-sticker' : 'nombre_del_emoji';
      if (nombre.value.length > MAX[tipo]) nombre.value = nombre.value.slice(0, MAX[tipo]);
      let t = 'PNG, GIF, WebP o JPG, hasta ' + limite() + ' KB.';
      if (imagen) t = kb(bytes) + ' KB' + (bytes > limite() * 1024 ? ' · pesa más de ' + limite() + ' KB' : ' · ' + t);
      info.textContent = t;
      info.classList.toggle('mal', !!imagen && bytes > limite() * 1024);
      mandar.disabled = mandando || !estado || !estado.puede;
      error.textContent = '';
    }
    archivo.addEventListener('change', () => {
      const f = archivo.files && archivo.files[0];
      archivo.value = '';
      if (!f) return;
      if (!/^image\/(png|gif|webp|jpeg)$/.test(f.type)) { error.textContent = 'La imagen tiene que ser PNG, GIF, WebP o JPG.'; return; }
      if (f.size > 4 * 1024 * 1024) { error.textContent = 'Esa imagen es muy pesada.'; return; }
      const lector = new FileReader();
      lector.onload = () => {
        imagen = String(lector.result || ''); bytes = f.size;
        img.src = imagen; img.hidden = false; vacio.hidden = true;
        if (!nombreTocado || !nombre.value) nombre.value = sanear(f.name, tipo);
        pintar();
      };
      lector.onerror = () => { error.textContent = 'No pude leer la imagen.'; };
      lector.readAsDataURL(f);
    });
    mandar.addEventListener('click', async () => {
      if (mandando) return;
      if (!imagen) { error.textContent = 'Elegí la imagen.'; return; }
      if (bytes > limite() * 1024) { error.textContent = 'La imagen pesa ' + kb(bytes) + ' KB: el máximo es ' + limite() + ' KB.'; return; }
      const n = nombre.value.trim();
      if (n.length < 2) { error.textContent = 'Poné un nombre (al menos 2 letras).'; nombre.focus(); return; }
      mandando = true; mandar.disabled = true; mandar.textContent = 'Mandando…';
      try {
        await api('/puente/api/propuestas/proponer', { tipo, nombre: n, imagen });
        cerrar();
        toast('¡Listo! Tu propuesta ya está en #que-paso para que la voten.', 'success');
      } catch (e) {
        mandando = false; mandar.textContent = 'Mandar propuesta'; mandar.disabled = false;
        error.textContent = e.message;
      }
    });

    pintar();
    document.body.appendChild(fondo);
    abierta = fondo;
    document.addEventListener('keydown', onKey, true);
    api('/puente/api/propuestas/estado').then(d => {
      if (abierta !== fondo) return;
      estado = d;
      estadoBox.textContent = d.puede ? (d.pendientes ? 'Tenés ' + d.pendientes + ' de ' + d.maxPendientes + ' propuestas esperando.' : '') : d.motivo;
      estadoBox.classList.toggle('mal', !d.puede);
      estadoBox.hidden = !estadoBox.textContent;
      pintar();
    }).catch(e => { if (abierta === fondo) { estadoBox.textContent = e.message; estadoBox.classList.add('mal'); } });
  }

  // ── El boton en los selectores ──
  function boton(tipoDe) {
    const b = el('button', 'puente-prop-abrir', '＋ Proponer');
    b.type = 'button';
    b.title = 'Proponé un emoji o un sticker para el club';
    b.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); abrir(tipoDe()); });
    return b;
  }
  function decorar() {
    if (!token()) return;
    // El del puente (PC): solo el de escribir, no el de reaccionar
    const rp = document.getElementById('puente-rp');
    if (rp && !rp.querySelector('.puente-prop-abrir')) {
      const head = rp.querySelector('.puente-rp-head');
      const input = rp.querySelector('.puente-rp-search input');
      if (head && input && input.placeholder !== 'Buscá la reacción perfecta') {
        const b = boton(() => {
          const m = rp.querySelector('.puente-rp-modo.actual');
          return m && m.textContent === 'Stickers' ? 'sticker' : 'emoji';
        });
        // en la fila de Stickers / Emoji, a la derecha (no suma alto); si no hay stickers, abajo del buscador
        const modos = rp.querySelector('.puente-rp-modos');
        if (modos) { b.classList.add('en-fila'); modos.appendChild(b); }
        else { head.classList.add('puente-prop-con'); head.appendChild(b); }
      }
    }
    // El de Haven (celular)
    const hp = document.getElementById('emoji-picker');
    if (hp && hp.style.display === 'flex' && !hp.querySelector('.puente-prop-abrir')) {
      const row = hp.querySelector(':scope > .emoji-section-row');
      const b = boton(() => {
        const g = hp.querySelector('.sticker-grid');
        return g && g.offsetParent !== null ? 'sticker' : 'emoji';
      });
      if (row) { b.classList.add('en-fila'); row.appendChild(b); } else hp.appendChild(b);
    }
  }
  const luego = () => { setTimeout(decorar, 60); setTimeout(decorar, 300); };
  document.addEventListener('click', luego, true);
  document.addEventListener('input', (e) => { if (e.target instanceof Element && e.target.closest('#puente-rp, #emoji-picker')) luego(); }, true);
  (function esperar(n) {
    if (!document.body) { if (n < 100) setTimeout(() => esperar(n + 1), 200); return; }
    new MutationObserver(() => { if (document.getElementById('puente-rp') || document.getElementById('emoji-picker')) decorar(); }).observe(document.body, { childList: true });
  })(0);

  // ── Admin → Propuestas ──
  const fecha = (ms) => new Date(ms).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' });
  const ESTADOS = { pendiente: 'Esperando', aprobada: 'Aprobada', rechazada: 'Rechazada' };
  let ver = 'pendientes';
  function admin(box) {
    if (!box) return;
    box.textContent = '';
    const barra = el('div', 'pe-barra');
    barra.appendChild(el('div', 'pm-sub', 'Propuestas de emojis y stickers'));
    const filtros = el('div', 'pe-rangos');
    for (const [k, label] of [['pendientes', 'Esperando'], ['todas', 'Todas']]) {
      const b = el('button', 'pe-rango' + (ver === k ? ' actual' : ''), label); b.type = 'button';
      b.addEventListener('click', () => { ver = k; admin(box); });
      filtros.appendChild(b);
    }
    const act = el('button', 'pe-rango', 'Actualizar'); act.type = 'button'; act.addEventListener('click', () => admin(box));
    filtros.appendChild(act);
    barra.appendChild(filtros);
    const cuerpo = el('div', 'ppz-lista');
    cuerpo.appendChild(el('div', 'pm-sin', 'Cargando…'));
    box.append(barra, cuerpo);
    api('/puente/api/propuestas/admin' + (ver === 'todas' ? '?ver=todas' : '')).then(d => {
      cuerpo.textContent = '';
      const l = (d && d.propuestas) || [];
      if (!l.length) { cuerpo.appendChild(el('div', 'pm-sin', ver === 'todas' ? 'Todavía no hay propuestas.' : 'No hay propuestas esperando.')); return; }
      for (const p of l) cuerpo.appendChild(tarjeta(p, d.votosMin || 5, () => admin(box)));
    }).catch(e => { cuerpo.textContent = ''; cuerpo.appendChild(el('div', 'pm-sin', e.message)); });
  }
  function tarjeta(p, votosMin, recargar) {
    const t = el('div', 'ppz-item' + (p.lista ? ' lista' : '') + ' ppz-' + p.estado);
    const fig = el('div', 'ppz-img' + (p.tipo === 'sticker' ? ' sticker' : ''));
    if (p.imagen) { const i = el('img'); i.src = p.imagen; i.alt = p.nombre; i.loading = 'lazy'; fig.appendChild(i); } else fig.appendChild(el('span', '', p.tipo === 'sticker' ? '🖼️' : '🙂'));
    const datos = el('div', 'ppz-datos');
    const top = el('div', 'ppz-top');
    top.append(el('span', 'ppz-nombre', p.tipo === 'sticker' ? p.nombre : ':' + p.nombre + ':'), el('span', 'ppz-chip', p.tipo === 'sticker' ? 'Sticker' : 'Emoji'));
    if (p.estado !== 'pendiente') top.appendChild(el('span', 'ppz-chip ppz-chip-' + p.estado, ESTADOS[p.estado] || p.estado));
    else if (p.lista) top.appendChild(el('span', 'ppz-chip ppz-chip-lista', 'Lista para aprobar'));
    else if (!p.enPlazo) top.appendChild(el('span', 'ppz-chip', 'Votación cerrada'));
    datos.appendChild(top);
    datos.appendChild(el('div', 'ppz-meta', 'De ' + p.quien.nombre + (p.quien.usuario ? ' (@' + p.quien.usuario + ')' : '') + ' · ' + fecha(p.creado)));
    datos.appendChild(el('div', 'ppz-votos', '👍 ' + p.si + '   👎 ' + p.no + (p.estado === 'pendiente' && !p.lista ? '   (hacen falta ' + votosMin + ' 👍 y más 👍 que 👎)' : '')));
    if (p.motivo) datos.appendChild(el('div', 'ppz-meta', 'Motivo: ' + p.motivo));
    if (p.estado === 'pendiente') {
      const ops = el('div', 'ppz-ops');
      const err = el('div', 'puente-prop-error');
      const aprobar = el('button', 'puente-prop-btn puente-prop-azul', 'Aprobar'); aprobar.type = 'button';
      const rechazar = el('button', 'puente-prop-btn puente-prop-rojo', 'Rechazar'); rechazar.type = 'button';
      aprobar.addEventListener('click', () => {
        if (!p.lista && !confirm('Todavía no llegó a ' + votosMin + ' 👍 (o tiene más 👎). ¿La aprobás igual?')) return;
        aprobar.disabled = rechazar.disabled = true; err.textContent = '';
        api('/puente/api/propuestas/aprobar', { id: p.id }).then(() => { toast('Aprobada: ' + p.nombre, 'success'); recargar(); })
          .catch(e => { err.textContent = e.message; aprobar.disabled = rechazar.disabled = false; });
      });
      // El motivo, ahi mismo (sin ventanas del navegador)
      const motivoBox = el('div', 'ppz-motivo'); motivoBox.hidden = true;
      const motivo = el('textarea'); motivo.rows = 2; motivo.maxLength = 300; motivo.placeholder = 'Motivo (opcional): se lo contamos a quien la propuso';
      const confirmar = el('button', 'puente-prop-btn puente-prop-rojo', 'Rechazar propuesta'); confirmar.type = 'button';
      const volver = el('button', 'puente-prop-btn', 'Cancelar'); volver.type = 'button';
      const filaM = el('div', 'ppz-ops'); filaM.append(volver, confirmar);
      motivoBox.append(motivo, filaM);
      rechazar.addEventListener('click', () => { ops.hidden = true; motivoBox.hidden = false; motivo.focus(); });
      volver.addEventListener('click', () => { ops.hidden = false; motivoBox.hidden = true; });
      confirmar.addEventListener('click', () => {
        confirmar.disabled = true; err.textContent = '';
        api('/puente/api/propuestas/rechazar', { id: p.id, motivo: motivo.value }).then(() => { toast('Rechazada: ' + p.nombre, 'info'); recargar(); })
          .catch(e => { err.textContent = e.message; confirmar.disabled = false; });
      });
      ops.append(aprobar, rechazar);
      datos.append(ops, motivoBox, err);
    }
    t.append(fig, datos);
    return t;
  }
  window.puentePropuestas = { abrir, admin };
})();

// "Poné una contraseña" (clave.js): las cuentas que se crearon con Discord o con el foro tienen una
// contraseña al azar que nunca supieron, y el "Cambiar contraseña" de Haven pide la actual. En
// Ajustes -> Contraseña, a esas se les saca el campo de la actual y la nueva se pone con un codigo que
// llega a su email confirmado. El boton se ataja antes que Haven (en la captura); con la contraseña
// puesta queda todo como era. Haven y "Mi cuenta" (textosCuenta) vuelven a poner sus textos al abrir:
// se mira el boton y la ventana, y se vuelve a acomodar
(function () {
  'use strict';
  if (window.__puenteSinClave) return;
  window.__puenteSinClave = true;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const usuario = () => { try { return (JSON.parse(localStorage.getItem('haven_user') || 'null') || {}).username || ''; } catch { return ''; } };
  const BOTON = 'Poné una contraseña', BOTON_HAVEN = 'Cambiar contraseña';
  let estado = null, pidiendo = null, ultimo = 0, enviando = false, botonVisto = null;

  function api(p, body) {
    const h = { Authorization: 'Bearer ' + token() };
    const opts = body === undefined ? { headers: h } : { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, h), body: JSON.stringify(body) };
    return fetch('/puente/api/clave/' + p, opts).then(r => r.json().catch(() => ({})).then(d => ({ ok: r.ok, status: r.status, d: d || {} })))
      .catch(() => ({ ok: false, status: 0, d: { error: 'No hay conexión. Probá de nuevo.' } }));
  }
  // El estado, como mucho una vez por minuto (o ya, si se pide)
  function cargar(ya) {
    if (!token()) return Promise.resolve(null);
    if (pidiendo) return pidiendo;
    if (!ya && Date.now() - ultimo < 60000) return Promise.resolve(estado);
    pidiendo = api('estado').then(r => { pidiendo = null; ultimo = Date.now(); if (r.ok) estado = r.d; return estado; });
    return pidiendo;
  }
  function decir(t, tipo) {
    const s = $('password-status');
    if (!s) return;
    s.textContent = t || '';
    s.className = 'settings-hint' + (tipo ? ' ' + tipo : '');
  }
  function zona() {
    let z = $('puente-sinclave-zona');
    if (!z) {
      const btn = $('change-password-btn');
      if (!btn) return null;
      z = el('div'); z.id = 'puente-sinclave-zona'; z.style.marginTop = '8px';
      btn.insertAdjacentElement('afterend', z);
    }
    z.textContent = '';
    return z;
  }

  // Pone o saca lo de "sin contraseña" segun el estado
  function aplicar() {
    const btn = $('change-password-btn'), cur = $('current-password');
    if (!btn || !cur) return;
    if (botonVisto !== btn) { botonVisto = btn; new MutationObserver(aplicar).observe(btn, { childList: true, characterData: true, subtree: true }); }
    const grupo = cur.closest('.form-group') || cur;
    if (estado && estado.sinClave) {
      if (grupo.style.display !== 'none') { grupo.style.display = 'none'; grupo.dataset.puenteSinClave = '1'; }
      if (btn.textContent !== BOTON) btn.textContent = BOTON;
      if (!$('puente-sinclave-hint')) {
        const hint = el('small', 'settings-hint', `Tu cuenta se creó con ${estado.via === 'foro' ? 'el foro' : 'Discord'}: todavía no tiene contraseña.`);
        hint.id = 'puente-sinclave-hint'; hint.style.display = 'block'; hint.style.marginBottom = '6px';
        const form = btn.closest('.password-change-form') || btn.parentElement;
        form.insertBefore(hint, form.firstChild);
      }
    } else {
      if (grupo.dataset.puenteSinClave) { grupo.style.display = ''; delete grupo.dataset.puenteSinClave; }
      if (btn.textContent === BOTON) btn.textContent = BOTON_HAVEN;
      const hint = $('puente-sinclave-hint'); if (hint) hint.remove();
      const z = $('puente-sinclave-zona'); if (z) z.remove();
    }
  }

  function validar() {
    const np = ($('new-password') || {}).value || '', conf = ($('confirm-password') || {}).value || '';
    if (!np) return 'Escribí la contraseña nueva.';
    if (np.length < 8) return 'La contraseña tiene que tener 8 caracteres o más.';
    if (np.length > 128) return 'La contraseña puede tener hasta 128 caracteres.';
    if (np !== conf) return 'Las dos contraseñas no coinciden.';
    const u = usuario();
    if (u && np.toLowerCase().includes(u.toLowerCase())) return 'La contraseña no puede tener tu nombre de usuario adentro.';
    return null;
  }
  async function mandar() {
    const problema = validar();
    if (problema) return decir(problema, 'error');
    if (enviando) return;
    enviando = true;
    const btn = $('change-password-btn'); if (btn) btn.disabled = true;
    decir('Mandando el código…');
    const r = await api('codigo', {});
    enviando = false; if (btn) btn.disabled = false;
    if (!r.ok) {
      if (r.status === 409) { estado = Object.assign({}, estado, { sinClave: false }); aplicar(); cargar(true).then(aplicar); }
      decir(r.d.error || 'No se pudo. Probá de nuevo.', 'error');
      if (r.d.sinEmail && window.puenteEmail) {
        const z = zona();
        if (z) { const b = el('button', 'btn-sm btn-full', 'Agregar mi email'); b.type = 'button'; b.addEventListener('click', () => window.puenteEmail.open()); z.appendChild(b); }
      }
      return;
    }
    decir(`Te mandamos un código a ${r.d.email || 'tu email'}. Ponelo acá abajo.`);
    mostrarCodigo();
  }
  function mostrarCodigo() {
    const z = zona();
    if (!z) return;
    const g = el('div', 'form-group compact');
    const i = el('input'); i.type = 'text'; i.inputMode = 'numeric'; i.autocomplete = 'one-time-code'; i.maxLength = 7; i.placeholder = 'El código de 6 números';
    g.appendChild(i);
    const ok = el('button', 'btn-sm btn-full', 'Confirmar'); ok.type = 'button';
    const otro = el('button', 'btn-sm btn-full', 'Mandar otro código'); otro.type = 'button'; otro.style.marginTop = '6px';
    z.append(g, ok, otro);
    setTimeout(() => i.focus(), 50);
    const confirmar = async () => {
      const c = i.value.replace(/\D/g, '');
      if (c.length !== 6) return decir('El código tiene 6 números.', 'error');
      const problema = validar();
      if (problema) return decir(problema, 'error');
      ok.disabled = true;
      const r = await api('poner', { codigo: c, password: $('new-password').value });
      ok.disabled = false;
      if (!r.ok) return decir(r.d.error || 'No se pudo. Probá de nuevo.', 'error');
      listo();
    };
    ok.addEventListener('click', confirmar);
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); confirmar(); } });
    otro.addEventListener('click', async () => {
      otro.disabled = true;
      const r = await api('codigo', {});
      if (r.ok) decir(`Listo: te mandamos otro a ${r.d.email || 'tu email'}.`); else decir(r.d.error || 'No se pudo.', 'error');
      setTimeout(() => { otro.disabled = false; }, 20000);
    });
  }
  function listo() {
    estado = Object.assign({}, estado, { sinClave: false }); ultimo = Date.now();
    for (const id of ['new-password', 'confirm-password']) { const x = $(id); if (x) x.value = ''; }
    aplicar();
    decir('✅ Listo, ya podés entrar con tu usuario y esta contraseña.', 'success');
    cargar(true).then(aplicar);
  }

  // El boton, antes que el de Haven
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('#change-password-btn') : null;
    if (!b || !estado || !estado.sinClave) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    mandar();
  }, true);

  // Al abrir Ajustes (la ventana cambia de estilo): el estado y acomodar
  let intentos = 0;
  function enganchar() {
    const m = $('settings-modal');
    if (!m) { if (++intentos < 30) setTimeout(enganchar, 1000); return; }
    const mirar = () => { if (m.style.display === 'none') return; aplicar(); cargar().then(aplicar); };
    new MutationObserver(mirar).observe(m, { attributes: true, attributeFilter: ['style', 'class'] });
    mirar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enganchar); else enganchar();
})();
// Atajos: debajo de los iconos fijos de la columna de la izquierda (en la PC y en el celular), los accesos directos
// que arma cada persona: juegos (con cuantos hay adentro) y otras partes de la app (canales, foro, wiki, Marketplace,
// Guardados). Se guardan en su cuenta (atajos.js). "+" agrega; clic derecho o mantener apretado: subir, bajar o sacar;
// en la PC tambien se pueden arrastrar para cambiar el orden. (puente-atajos-columna)
(function () {
  'use strict';
  if (window.name === 'cv-ventana') return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const token = () => { try { return localStorage.getItem('haven_token') || ''; } catch { return ''; } };
  const PARTES = {
    foro: { nombre: 'Foro', ico: 'M4 5h16v10H8l-4 4V5zm3 3v2h10V8H7zm0 4v1h7v-1H7z' },
    wiki: { nombre: 'Wiki', ico: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4zm2 2v11a1 1 0 0 0 1 1h9V7a1 1 0 0 0-1-1H7zm2 2h6v2H9V8zm0 4h6v2H9v-2z' },
    mercado: { nombre: 'Marketplace', ico: 'M6 7V6a6 6 0 0 1 12 0v1h3l-1.5 13h-15L3 7h3zm2 0h8V6a4 4 0 0 0-8 0v1z' },
    guardados: { nombre: 'Guardados', ico: 'M6 3h12v18l-6-4-6 4V3z' },
  };
  let atajos = [], gente = {}, maximo = 8, fichas = null, cargado = false;

  const st = el('style');
  st.textContent = '.puente-at{position:relative;cursor:pointer;display:flex;align-items:center;justify-content:center;overflow:visible!important;padding:0!important;border-radius:14px!important;background:#2a2930!important;color:#e8e8ee;font-weight:700;font-size:13px;line-height:1;user-select:none}'
    + '.puente-at img{width:100%;height:100%;object-fit:cover;border-radius:14px;display:block;pointer-events:none}'
    + '.puente-at svg{width:22px;height:22px}'
    + '.puente-at:hover{filter:brightness(1.12)}'
    + '.puente-at.arrastrando{opacity:.4}'
    + '.puente-at-n{position:absolute;right:-5px;bottom:-4px;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:#23a55a;color:#fff;font-size:11px;font-weight:800;line-height:16px;text-align:center;box-shadow:0 0 0 2px #1e1f22;pointer-events:none}'
    + '.puente-at-mas{background:transparent!important;border:1.5px dashed #5a5a66!important;color:#a0a0ae;font-size:22px;font-weight:400}'
    + '.puente-at-mas:hover{border-color:#ff3d7f!important;color:#ff3d7f}'
    + '.puente-at-menu{position:fixed;z-index:100000;background:#2b2d31;border:1px solid #3f4147;border-radius:10px;padding:6px;min-width:170px;box-shadow:0 12px 32px rgba(0,0,0,.45)}'
    + '.puente-at-menu button{display:block;width:100%;text-align:left;background:none;border:0;color:#e8e8ee;font-size:14px;padding:8px 10px;border-radius:6px;cursor:pointer}'
    + '.puente-at-menu button:hover{background:#3a3c42}.puente-at-menu button.rojo{color:#f2777a}'
    + '.puente-at-fondo{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px}'
    + '.puente-at-hoja{background:#2b2d31;color:#e8e8ee;border-radius:14px;width:min(440px,100%);max-height:min(620px,90vh);display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.5)}'
    + '.puente-at-cab{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid #3f4147;font-size:16px;font-weight:700}'
    + '.puente-at-cuerpo{overflow:auto;padding:10px 16px 16px}'
    + '.puente-at-sub{font-size:12px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:#a0a0ae;margin:12px 0 8px}'
    + '.puente-at-grilla{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}'
    + '.puente-at-op{display:flex;align-items:center;gap:8px;background:#1e1f22;border:1px solid #3f4147;border-radius:10px;padding:7px 8px;color:#e8e8ee;font-size:13px;cursor:pointer;text-align:left}'
    + '.puente-at-op:hover{border-color:#6a6a78}.puente-at-op.si{border-color:#ff3d7f;background:#3a1f2b}'
    + '.puente-at-op .mini{width:28px;height:28px;border-radius:8px;flex:none;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#2a2930;font-weight:700}'
    + '.puente-at-op .mini img{width:100%;height:100%;object-fit:cover}.puente-at-op .mini svg{width:18px;height:18px}'
    + '.puente-at-pie{padding:10px 16px 14px;border-top:1px solid #3f4147;display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#a0a0ae}'
    + '.puente-at-pie button{background:#ff3d7f;color:#fff;border:0;border-radius:8px;padding:8px 16px;font-weight:700;cursor:pointer}'
    + '.puente-at-x{background:none;border:0;color:#a0a0ae;font-size:22px;cursor:pointer;line-height:1}';
  document.head.appendChild(st);

  const icono = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="' + d + '"/></svg>';
  const ficha = (id) => (fichas || []).find((j) => j.id === id) || null;
  const canal = (code) => { try { return ((window.app && window.app.channels) || []).find((c) => c.code === code) || null; } catch { return null; } };
  const claveDe = (a) => a.tipo + ':' + (a.id || a.code || '');

  // Lo que se ve de cada atajo: nombre, imagen o dibujo, y si sigue existiendo
  function datosDe(a) {
    if (a.tipo === 'juego') { const j = ficha(a.id); return j ? { nombre: j.nombre, img: j.tapa || (j.enlace && j.enlace.imagen) || null, fondo: j.fondo } : null; }
    if (a.tipo === 'canal') { const c = canal(a.code); return c ? { nombre: '#' + c.name, letras: '#' + String(c.name || '').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2) } : null; }
    const p = PARTES[a.tipo]; return p ? { nombre: p.nombre, ico: p.ico } : null;
  }
  function pintarDentro(n, d) {
    if (d.img) {
      const im = el('img'); im.alt = ''; im.draggable = false;
      // (si la imagen no llega: las iniciales del nombre)
      im.addEventListener('error', () => { im.remove(); n.prepend(document.createTextNode(String(d.nombre || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(' ').map((p) => p.charAt(0)).join('').slice(0, 2).toUpperCase())); });
      im.src = d.img; n.append(im); if (d.fondo) n.style.setProperty('background', d.fondo, 'important');
    }
    else if (d.ico) n.insertAdjacentHTML('beforeend', icono(d.ico));
    else n.append(document.createTextNode(d.letras || '?'));
  }

  // Cerrar lo que este abierto a la izquierda (juegos, Marketplace, foro) antes de ir a otro lado
  function cerrarPaginas() {
    try { if (window.puenteJuegos && window.puenteJuegos.abierto()) { if (window.puenteJuegos.ocultar) window.puenteJuegos.ocultar(); else { let k = 0; while (window.puenteJuegos.abierto() && k++ < 20) window.puenteJuegos.atras(); } } } catch { /* sigue */ }
    try { let k = 0; while (window.puenteMercado && window.puenteMercado.abierto() && k++ < 20) window.puenteMercado.atras(); } catch { /* sigue */ }
    try { if (window.puenteForo && window.puenteForo.abierto()) window.puenteForo.cerrar(); } catch { /* sigue */ }
  }
  function abrir(a) {
    try {
      if (a.tipo === 'juego') { cerrarPaginas(); window.puenteJuegos && window.puenteJuegos.abrirJuego(a.id); }
      else if (a.tipo === 'canal') { cerrarPaginas(); window.app && window.app.switchChannel(a.code); }
      else if (a.tipo === 'foro') window.puenteForo && window.puenteForo.abrir();
      else if (a.tipo === 'wiki') window.puenteForo && window.puenteForo.abrir('https://circulovicioso.club/wiki');
      else if (a.tipo === 'mercado') { cerrarPaginas(); window.puenteMercado && window.puenteMercado.abrir(); }
      else if (a.tipo === 'guardados') window.puenteGuardados && window.puenteGuardados.abrir();
    } catch (err) { console.warn('[puente] atajo:', err); }
  }

  async function guardar() {
    try {
      const r = await fetch('/puente/api/atajos', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() }, body: JSON.stringify({ atajos }) });
      const d = await r.json().catch(() => null);
      if (d && Array.isArray(d.atajos)) atajos = d.atajos;
    } catch { /* la proxima */ }
    pintar();
  }
  async function cargar() {
    const tk = token();
    if (!tk) return;
    try {
      if (!fichas) { const r = await fetch('/puente/api/juegos/registro'); const d = await r.json(); fichas = Array.isArray(d.juegos) ? d.juegos : []; }
      const r = await fetch('/puente/api/atajos', { headers: { Authorization: 'Bearer ' + tk } });
      if (!r.ok) return;
      const d = await r.json();
      atajos = Array.isArray(d.atajos) ? d.atajos : [];
      gente = d.gente || {};
      maximo = d.maximo || 8;
      cargado = true;
      pintar();
    } catch { /* la proxima */ }
  }

  // El menu de un atajo (clic derecho o mantener apretado)
  function menu(a, x, y) {
    document.querySelector('.puente-at-menu')?.remove();
    const m = el('div', 'puente-at-menu');
    const i = atajos.findIndex((b) => claveDe(b) === claveDe(a));
    const op = (t, fn, rojo) => { const b = el('button', rojo ? 'rojo' : '', t); b.type = 'button'; b.addEventListener('click', () => { m.remove(); fn(); }); m.append(b); };
    // el juego que esta abierto (en la pantalla o en segundo plano): volver a el o salir sin tener que entrar
    const J = window.puenteJuegos, enJuego = a.tipo === 'juego' && !!J && !!J.actual && J.actual() === a.id;
    if (!enJuego) op('Abrir', () => abrir(a));
    else {
      if (J.enSegundoPlano && J.enSegundoPlano()) op('Volver al juego', () => abrir(a));
      op('Salir del juego', () => J.salir(), true);
    }
    if (i > 0) op('Subir', () => { atajos.splice(i - 1, 0, atajos.splice(i, 1)[0]); guardar(); });
    if (i >= 0 && i < atajos.length - 1) op('Bajar', () => { atajos.splice(i + 1, 0, atajos.splice(i, 1)[0]); guardar(); });
    op('Sacar de la barra', () => { atajos = atajos.filter((b) => claveDe(b) !== claveDe(a)); guardar(); }, true);
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
    m.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
    setTimeout(() => document.addEventListener('pointerdown', function fuera(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', fuera, true); } }, true), 0);
  }

  // La ventana para agregar: juegos, otras partes y canales; tocar marca o desmarca
  function elegir() {
    document.querySelector('.puente-at-fondo')?.remove();
    const fondo = el('div', 'puente-at-fondo');
    const hoja = el('div', 'puente-at-hoja'); hoja.setAttribute('role', 'dialog'); hoja.setAttribute('aria-label', 'Agregar atajos');
    const cab = el('div', 'puente-at-cab'); cab.append(el('span', '', 'Tus atajos'));
    const x = el('button', 'puente-at-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); cab.append(x);
    const cuerpo = el('div', 'puente-at-cuerpo');
    const pie = el('div', 'puente-at-pie'); const cuenta = el('span'); const listo = el('button', '', 'Listo'); listo.type = 'button'; pie.append(cuenta, listo);
    const cerrar = () => { fondo.remove(); guardar(); };
    x.addEventListener('click', cerrar); listo.addEventListener('click', cerrar);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(); });
    const contar = () => { cuenta.textContent = atajos.length + ' de ' + maximo; };
    const opcion = (a, d, grilla) => {
      const b = el('button', 'puente-at-op'); b.type = 'button';
      const mini = el('span', 'mini'); pintarDentro(mini, d);
      b.append(mini, el('span', '', d.nombre));
      const marcar = () => b.classList.toggle('si', atajos.some((y) => claveDe(y) === claveDe(a)));
      b.addEventListener('click', () => {
        const ya = atajos.findIndex((y) => claveDe(y) === claveDe(a));
        if (ya >= 0) atajos.splice(ya, 1);
        else if (atajos.length < maximo) atajos.push(a);
        else { cuenta.textContent = 'Ya tenés ' + maximo + ': sacá uno para agregar otro'; return; }
        marcar(); contar(); pintar();
      });
      marcar(); grilla.append(b);
    };
    const seccion = (titulo, items) => {
      if (!items.length) return;
      cuerpo.append(el('div', 'puente-at-sub', titulo));
      const g = el('div', 'puente-at-grilla'); cuerpo.append(g);
      for (const [a, d] of items) opcion(a, d, g);
    };
    seccion('Juegos', (fichas || []).map((j) => { const a = { tipo: 'juego', id: j.id }; return [a, datosDe(a)]; }).filter((p) => p[1]));
    seccion('Otras partes', Object.keys(PARTES).map((k) => { const a = { tipo: k }; return [a, datosDe(a)]; }));
    let canales = [];
    try { canales = ((window.app && window.app.channels) || []).filter((c) => c && c.code && !c.is_dm && !c.isDm && c.name); } catch { canales = []; }
    seccion('Canales', canales.slice(0, 80).map((c) => { const a = { tipo: 'canal', code: c.code }; return [a, datosDe(a)]; }).filter((p) => p[1]));
    contar();
    hoja.append(cab, cuerpo, pie); fondo.append(hoja); document.body.append(fondo);
  }

  // Un atajo en la columna (cls: 'server-icon' en la PC, 'puente-rail-btn' en el celular)
  let arrastrado = null;
  function nodo(a, cls) {
    const d = datosDe(a);
    if (!d) return null;
    const n = el(cls === 'server-icon' ? 'div' : 'button', cls + ' puente-at puente-at-x-item');
    if (n.tagName === 'BUTTON') n.type = 'button';
    n.title = d.nombre; n.setAttribute('aria-label', d.nombre); n.setAttribute('role', 'button'); n.tabIndex = 0;
    pintarDentro(n, d);
    const g = a.tipo === 'juego' ? gente[a.id] | 0 : 0;
    if (g > 0) { const c = el('span', 'puente-at-n', g > 99 ? '99+' : String(g)); n.append(c); n.title = d.nombre + ' · ' + g + (g === 1 ? ' persona adentro' : ' personas adentro'); }
    n.addEventListener('click', (e) => { e.stopPropagation(); if (n.dataset.largo) { delete n.dataset.largo; return; } abrir(a); });
    n.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(a); } });
    n.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); menu(a, e.clientX, e.clientY); });
    // mantener apretado (celular): el menu
    let t = null;
    // (la marca de "fue mantener apretado" dura hasta el toque siguiente: si al soltar no llega el clic, no se come
    // el proximo toque)
    n.addEventListener('touchstart', (e) => { delete n.dataset.largo; const p = e.touches[0]; t = setTimeout(() => { n.dataset.largo = '1'; menu(a, p.clientX, p.clientY); }, 550); }, { passive: true });
    for (const ev of ['touchend', 'touchmove', 'touchcancel']) n.addEventListener(ev, () => clearTimeout(t), { passive: true });
    // arrastrar (PC)
    if (cls === 'server-icon') {
      n.draggable = true;
      n.addEventListener('dragstart', (e) => { arrastrado = claveDe(a); n.classList.add('arrastrando'); try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', arrastrado); } catch { /* sigue */ } });
      n.addEventListener('dragend', () => { n.classList.remove('arrastrando'); arrastrado = null; });
      n.addEventListener('dragover', (e) => { if (arrastrado) e.preventDefault(); });
      n.addEventListener('drop', (e) => {
        e.preventDefault();
        const de = atajos.findIndex((b) => claveDe(b) === arrastrado), a2 = atajos.findIndex((b) => claveDe(b) === claveDe(a));
        if (de < 0 || a2 < 0 || de === a2) return;
        atajos.splice(a2, 0, atajos.splice(de, 1)[0]); guardar();
      });
    }
    return n;
  }

  // Pinta los atajos en las dos columnas, despues del ultimo icono fijo
  function pintarEn(barra, despuesDe, cls, sepCls) {
    if (!barra) return;
    for (const v of barra.querySelectorAll('.puente-at-x-item, .puente-at-sep')) v.remove();
    const ancla = despuesDe.map((s) => barra.querySelector(s)).find(Boolean);
    if (!ancla) return;
    const sep = el('div', sepCls + ' puente-at-sep');
    const lista = [sep];
    for (const a of atajos) { const n = nodo(a, cls); if (n) lista.push(n); }
    const mas = el(cls === 'server-icon' ? 'div' : 'button', cls + ' puente-at puente-at-mas puente-at-x-item', '+');
    if (mas.tagName === 'BUTTON') mas.type = 'button';
    mas.title = 'Agregar un atajo'; mas.setAttribute('aria-label', 'Agregar un atajo'); mas.setAttribute('role', 'button'); mas.tabIndex = 0;
    mas.addEventListener('click', (e) => { e.stopPropagation(); elegir(); });
    lista.push(mas);
    ancla.after(...lista);
  }
  function pintar() {
    if (!cargado) return;
    // (despues del ultimo icono fijo de la columna: PUENTE_ORDEN_COLUMNA, de atras para adelante)
    const fijos = [...PUENTE_ORDEN_COLUMNA].reverse().map((c) => '.' + c);
    pintarEn(document.getElementById('server-bar'), [...fijos, '#home-server'], 'server-icon', 'server-separator');
    pintarEn(document.getElementById('puente-rail'), [...fijos, '.puente-rail-server'], 'puente-rail-btn', 'puente-rail-sep');
  }
  // si alguna columna se vuelve a armar (o los iconos fijos llegan despues), se vuelven a poner
  function revisar() {
    if (!cargado) return;
    for (const id of ['server-bar', 'puente-rail']) {
      const b = document.getElementById(id);
      if (!b) continue;
      const mas = b.querySelector('.puente-at-mas');
      const fijos = PUENTE_ORDEN_COLUMNA.map((c) => b.querySelector('.' + c)).filter(Boolean);
      if (!mas || fijos.some((f) => !(f.compareDocumentPosition(mas) & Node.DOCUMENT_POSITION_FOLLOWING))) { pintar(); return; }
      // (los canales llegan despues que los atajos: cuando aparecen, se pintan los que faltaban)
      if (b.querySelectorAll('.puente-at-x-item:not(.puente-at-mas)').length !== atajos.filter((a) => datosDe(a)).length) { pintar(); return; }
    }
  }
  let intentos = 0;
  (function esperar() {
    if (!token() || !document.getElementById('server-bar') && !document.getElementById('puente-rail')) { if (++intentos < 60) setTimeout(esperar, 1000); return; }
    // (quien entro como invitado no tiene donde guardarlos: ni atajos ni el "+")
    try { if (JSON.parse(atob(token().split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).isGuest) return; } catch { /* sigue */ }
    cargar();
    setInterval(revisar, 2000);
    setInterval(() => { if (document.visibilityState === 'visible') cargar(); }, 30000);
  })();
  window.puenteAtajos = { abrir: elegir, recargar: cargar };
})();
// "Mandar mi opinión" sobre la app (opiniones.js): para la prueba de Google Play. Quien usa la app de Android la
// encuentra en Configuración → Mi cuenta; ademas, al segundo dia de usar la app, una tarjeta una sola vez; y
// /app?opinion=1 (el enlace de los mails a los testers) la abre directo. Llega a los admins.
(function () {
  'use strict';
  const q = new URLSearchParams(location.search);
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } return v; };
  const ses = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch { return null; } return v; };
  if (q.get('v')) ses('puente_app_v', q.get('v'));
  const plataforma = () => window.__puentePlataforma || '';
  const esApp = () => plataforma() === 'android-app';
  const usuario = () => (window.app && window.app.user) || null;
  const toast = (t, k) => { try { window.app._showToast(t, k || 'info'); } catch { /* sin aviso */ } };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const css = document.createElement('style');
  css.textContent = `
    .pop-fondo { position: fixed; inset: 0; z-index: 100050; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(0,0,0,.7); animation: puente-fade .15s ease-out; }
    .pop-caja { width: 100%; max-width: 27rem; max-height: calc(100vh - 2rem); overflow: auto; padding: 1.25rem; border-radius: .75rem; background: #242429; box-shadow: 0 .5rem 2rem rgba(0,0,0,.6); color: #dbdee1; box-sizing: border-box; }
    .pop-t { font-size: 1.25rem; font-weight: 800; color: #f2f3f5; }
    .pop-s { margin-top: .5rem; font-size: .9375rem; line-height: 1.4; color: #b5bac1; }
    .pop-estrellas { display: flex; gap: .25rem; margin-top: 1rem; }
    .pop-estrellas button { width: 2.5rem; height: 2.5rem; border: 0; border-radius: .5rem; background: #2b2a30; color: #4e5058; font-size: 1.375rem; cursor: pointer; }
    .pop-estrellas button.si { color: #f0b232; }
    .pop-texto { display: block; width: 100%; box-sizing: border-box; min-height: 7rem; margin-top: .75rem; padding: .75rem; border: 1px solid #3f3f46; border-radius: .5rem; background: #1a191e; color: #f2f3f5; font: inherit; font-size: 1rem; resize: vertical; }
    .pop-texto:focus { outline: 2px solid #5865f2; border-color: transparent; }
    .pop-acc { display: flex; justify-content: flex-end; gap: .5rem; margin-top: 1rem; }
    .pop-btn { min-height: 2.75rem; padding: 0 1.125rem; border: 0; border-radius: .5rem; background: #4e5058; color: #fff; font-size: .9375rem; font-weight: 600; cursor: pointer; }
    .pop-btn.pop-si { background: #5865f2; }
    .pop-btn:disabled { opacity: .6; cursor: default; }`;
  document.head.appendChild(css);

  let abierta = false;
  function abrir() {
    const u = usuario();
    if (abierta || !u || u.isGuest) return;
    abierta = true;
    const fondo = el('div', 'pop-fondo');
    const caja = el('div', 'pop-caja'); caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-modal', 'true');
    const app = esApp();
    caja.append(el('div', 'pop-t', app ? '¿Qué te parece la app?' : '¿Qué te parece CV Chat?'),
      el('div', 'pop-s', app ? 'Estás probando la app de CV Chat para Android antes que nadie. Contanos qué anda mal, qué falta o qué cambiarías: lo leemos todo y lo arreglamos en las próximas versiones.'
        : 'Contanos qué anda mal, qué falta o qué cambiarías: lo leemos todo.'));
    let puntaje = null;
    const est = el('div', 'pop-estrellas'); est.setAttribute('aria-label', 'Puntaje (opcional)');
    const bs = [1, 2, 3, 4, 5].map((n) => {
      const b = el('button', '', '★'); b.type = 'button'; b.setAttribute('aria-label', n + (n === 1 ? ' estrella' : ' estrellas'));
      b.addEventListener('click', () => { puntaje = puntaje === n ? null : n; bs.forEach((x, i) => x.classList.toggle('si', !!puntaje && i < puntaje)); });
      est.appendChild(b); return b;
    });
    const t = el('textarea', 'pop-texto'); t.maxLength = 1500; t.placeholder = 'Ej.: las notificaciones no me llegan, me gustaría poder…';
    const acc = el('div', 'pop-acc');
    const no = el('button', 'pop-btn', 'Ahora no'); no.type = 'button';
    const si = el('button', 'pop-btn pop-si', 'Mandar'); si.type = 'button';
    acc.append(no, si);
    caja.append(est, t, acc);
    fondo.appendChild(caja);
    const fin = () => { abierta = false; document.removeEventListener('keydown', kd, true); fondo.remove(); };
    const kd = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(); } };
    document.addEventListener('keydown', kd, true);
    no.addEventListener('click', fin);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) fin(); });
    si.addEventListener('click', async () => {
      const texto = t.value.trim();
      if (texto.length < 3) { t.focus(); return toast('Escribí qué te pareció.', 'error'); }
      si.disabled = true; si.textContent = 'Mandando…';
      try {
        const res = await fetch('/puente/api/opinion', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ls('haven_token') },
          body: JSON.stringify({ texto, puntaje, plataforma: plataforma(), version: ses('puente_app_v') || null }) });
        const r = await res.json().catch(() => null);
        if (!res.ok) throw new Error((r && r.error) || 'No se pudo mandar. Probá de nuevo.');
      } catch (err) { si.disabled = false; si.textContent = 'Mandar'; return toast(err.message || 'No se pudo mandar. Probá de nuevo.', 'error'); }
      fin();
      ls('puente_opinion_pedida', '1');
      toast('¡Gracias! Lo vamos a leer.', 'success');
      // En la app de Google Play: que la misma opinion llegue tambien a Google (los comentarios privados de la prueba, que
      // ve Google para aprobar la app). Se copia y se abre la pagina de la app en Play para pegarla
      if (ses('puente_app_play')) setTimeout(() => enPlay(texto), 600);
    });
    document.body.appendChild(fondo);
    setTimeout(() => t.focus(), 50);
  }
  const PLAY = 'https://play.google.com/store/apps/details?id=club.circulovicioso.chat';
  function enPlay(texto) {
    const fondo = el('div', 'pop-fondo');
    const caja = el('div', 'pop-caja'); caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-modal', 'true');
    caja.append(el('div', 'pop-t', '¿Nos ayudás con la app de CV Chat?'),
      el('div', 'pop-s', 'Google aprueba la app según las opiniones que los testers dejan en Google Play. Copiamos lo que escribiste: pegalo en la página de la app, en "Comentarios privados para el desarrollador".'));
    const acc = el('div', 'pop-acc');
    const no = el('button', 'pop-btn', 'Ahora no'); no.type = 'button';
    const si = el('button', 'pop-btn pop-si', 'Pegarla en Google Play'); si.type = 'button';
    acc.append(no, si); caja.appendChild(acc); fondo.appendChild(caja);
    const fin = () => fondo.remove();
    no.addEventListener('click', fin);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) fin(); });
    si.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(texto); toast('Copiada: pegala en Google Play', 'success'); } catch { /* sin portapapeles: se abre igual */ }
      fin();
      window.open(PLAY, '_blank', 'noopener');
    });
    document.body.appendChild(fondo);
  }
  window.puenteOpinion = { abrir, esApp };

  let tries = 0;
  (function esperar() {
    const u = usuario();
    if (!u) { if (++tries < 120) setTimeout(esperar, 500); return; }
    if (u.isGuest) return;
    // la app de Google Play, durante la prueba: la medalla "Tester de la app" (tester-play.js), una vez por sesion
    if (esApp() && ses('puente_app_play') && !ses('puente_tester_avisado')) { try { const de = (document.cookie.match(/(?:^|; )cv_tester_de=([a-z0-9-]{1,20})/) || [])[1] || null; window.app.socket.emit('puente-tester-play', { de }); ses('puente_tester_avisado', '1'); } catch { /* sin socket */ } }
    // /app?opinion-play=<id> (el aviso de una respuesta a su opinion): su opinion lista para copiarla en Google Play
    if (/^[0-9]{1,9}$/.test(q.get('opinion-play') || '')) {
      fetch('/puente/api/opinion/mia?id=' + q.get('opinion-play'), { headers: { Authorization: 'Bearer ' + ls('haven_token') } })
        .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && d.texto) setTimeout(() => enPlay(d.texto), 1200); }).catch(() => {});
      return;
    }
    // /app?opinion=1 (desde un mail): se abre ya
    if (q.get('opinion') === '1') { setTimeout(abrir, 1500); return; }
    if (!esApp()) return;
    // en la app de Android: al segundo dia de usarla, una sola vez
    if (!ls('puente_app_desde')) ls('puente_app_desde', String(Date.now()));
    const desde = Number(ls('puente_app_desde')) || Date.now();
    if (!ls('puente_opinion_pedida') && Date.now() - desde > 864e5) {
      setTimeout(() => {
        if (document.visibilityState !== 'visible' || document.querySelector('.pop-fondo, .jg-aviso-fondo, #settings-modal.active, .modal.active')) return;
        ls('puente_opinion_pedida', '1'); abrir();
      }, 25000);
    }
  })();
})();

// Las monedas del club (monedas.js): la pastilla al lado de la campanita con el saldo, que abre los ultimos
// movimientos. Por ahora la ven solo los administradores (el servidor dice si se ve: "visible"); para todos cuando
// la economia este activa. Los textos van siempre con textContent.
(function () {
  'use strict';
  const tok = () => { try { return localStorage.getItem('haven_token') || ''; } catch { return ''; } };
  const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
  const num = (n) => (Number(n) || 0).toLocaleString('es-AR');
  const MONEDA = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#e0a83a"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="#fff3c4" stroke-width="1.6" opacity=".8"/><path d="M10 9.2h3.2a1.6 1.6 0 0 1 0 3.2H10m0 0h3.6a1.6 1.6 0 0 1 0 3.2H10V9.2" fill="none" stroke="#5a3d06" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  const TIPOS = { 'bienvenida': 'Bienvenida', 'primer-paso': 'Primeros pasos', 'partida': 'Partida', 'partida-ganada': 'Partida ganada', 'compu': 'Contra la compu', 'compu-ganada': 'Le ganaste a la compu', 'desafio': 'Juego del día', 'tiempo-hotel': 'Tiempo en CV Hotel', 'dia-activo': 'Día activo', 'racha': 'Racha', 'semanal': 'Días charlando', 'reacciones': 'Reacciones', 'podio': 'Podio de la semana', 'invitacion': 'Invitaciones', 'ranking-primero': 'Primero en Curveball', 'cvclub': 'CV Club', 'conversion-hotel': 'Tus monedas del hotel', 'conversion-capa2': 'Tu plata de Capa 2', 'foro-tema': 'Tema en el foro', 'foro-respuesta': 'Respuesta en el foro', 'foro-respondido': 'Te respondieron en el foro', 'foro-megusta': 'Me gusta en el foro', 'foro-destacado': 'Tema destacado en el foro', 'mercado-publicacion': 'Publicación en el Marketplace', 'mercado-venta': 'Venta en el Marketplace', 'mercado-compra': 'Compra en el Marketplace', 'mercado-opinion': 'Opinión en el Marketplace', 'mercado-destacar': 'Destacar en el Marketplace', 'color-semana': 'Color del nombre (7 días)', 'torneo-inscripcion': 'Inscripción al torneo', 'torneo-devolucion': 'Devolución del torneo', 'torneo-premio': 'Premio del torneo' };
  const tipoDe = (t) => TIPOS[t] || (/^capa2-/.test(t) ? 'Capa 2' : /^hotel-/.test(t) ? 'CV Hotel' : t);
  const JUEGOS = { truco: 'Truco', pool: 'Pool', ajedrez: 'Ajedrez', funball: 'Funball', curveball: 'Curveball', globalsiege: 'GlobalSiege' };
  let btn = null, panel = null, datos = null;
  const pedir = () => fetch('/puente/api/monedas/mias', { headers: { Authorization: 'Bearer ' + tok() }, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  function pintar() { if (btn && datos) btn.querySelector('.puente-monedas-n').textContent = num(datos.saldo); }
  function cerrar() { if (panel) { panel.remove(); panel = null; document.removeEventListener('click', fuera, true); document.removeEventListener('keydown', tecla, true); } }
  function fuera(e) { if (panel && !panel.contains(e.target) && !btn.contains(e.target)) cerrar(); }
  function tecla(e) { if (e.key === 'Escape') cerrar(); }
  function abrir() {
    if (panel) { cerrar(); return; }
    // (en el celular, a pantalla completa y por encima de todo, como la campanita: si no, queda abajo de los canales)
    const enCelular = matchMedia('(max-width: 768px), (pointer: coarse)').matches;
    panel = el('div', 'puente-monedas-panel' + (enCelular ? ' pmo-celular' : '')); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Tus monedas');
    const barra = el('div', 'pc-cab');
    barra.appendChild(el('span', 'pc-titulo', 'Tus monedas'));
    const x = el('button', 'pc-cerrar'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.textContent = '✕';
    x.addEventListener('click', cerrar);
    barra.appendChild(x);
    panel.appendChild(barra);
    const cab = el('div', 'pmo-cab');
    const s = el('div', 'pmo-saldo'); s.innerHTML = MONEDA; s.appendChild(el('b', null, num(datos.saldo))); s.appendChild(el('span', null, 'monedas'));
    cab.appendChild(s);
    if (datos.modo !== 'activo') cab.appendChild(el('p', 'pmo-nota', 'Modo sombra: solo lo ven los administradores. Se anota todo lo que ganás y queda para cuando se lance.'));
    else cab.appendChild(el('p', 'pmo-nota', 'Las monedas del club: las mismas en el chat, en CV Hotel y en Capa 2.'));
    cab.appendChild(el('p', 'pmo-nota', `Ganaste ${num(datos.ganado)} · gastaste ${num(datos.gastado)}`));
    panel.appendChild(cab);
    const lista = el('div', 'pmo-lista');
    // CV Club (cvclub.js): la suscripcion con monedas
    const club = el('div', 'pmo-bloque pmo-club');
    lista.appendChild(club);
    const pintarClub = (c) => {
      club.textContent = '';
      if (!c) { club.remove(); return; }
      club.appendChild(el('div', 'pmo-bloque-t', '✨ CV Club'));
      if (c.activo) {
        const d = new Date(c.hasta);
        club.appendChild(el('p', 'pmo-ganar-p', `Lo tenés hasta el ${d.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' })}${c.gratis ? ' (mes de regalo)' : ''}: tu estilo de nombre, banner, tema y forma del avatar se ven para todos.`));
        const l = el('label', 'pmo-club-auto'), x = document.createElement('input');
        x.type = 'checkbox'; x.checked = !!c.auto;
        x.addEventListener('change', () => fetch('/puente/api/cvclub/auto', { method: 'POST', headers: { Authorization: 'Bearer ' + tok(), 'Content-Type': 'application/json' }, body: JSON.stringify({ auto: x.checked }) }).then((r) => r.json()).then(pintarClub).catch(() => {}));
        l.append(x, el('span', null, `Renovar solo (${c.precio} monedas cada 30 días)`));
        club.appendChild(l);
      } else {
        club.appendChild(el('p', 'pmo-ganar-p', `Color, degradé y fuente del nombre, tema y banner del perfil, forma del avatar y la insignia ✨. ${c.precio} monedas por 30 días.`));
        const b = el('button', 'pmo-club-btn', c.saldo >= c.precio ? `Sumarme (${c.precio} monedas)` : `Te faltan ${c.precio - c.saldo} monedas`);
        b.type = 'button'; b.disabled = c.saldo < c.precio;
        b.addEventListener('click', () => {
          b.disabled = true;
          fetch('/puente/api/cvclub/pagar', { method: 'POST', headers: { Authorization: 'Bearer ' + tok() } }).then((r) => r.json()).then((d) => {
            if (d && d.ok) { pintarClub(d); pedir().then((x) => { if (x && x.visible) { datos = x; pintar(); const sb = panel && panel.querySelector('.pmo-saldo b'); if (sb) sb.textContent = num(x.saldo); } }); }
            else b.textContent = (d && d.error) || 'No se pudo.';
          }).catch(() => { b.disabled = false; });
        });
        club.appendChild(b);
      }
    };
    fetch('/puente/api/cvclub', { headers: { Authorization: 'Bearer ' + tok() }, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then(pintarClub).catch(() => club.remove());
    // los primeros pasos (mientras falte alguno) y como se gana mas
    const pasos = Array.isArray(datos.pasos) ? datos.pasos : [];
    if (pasos.some((p) => !p.hecho)) {
      const b = el('div', 'pmo-bloque');
      b.appendChild(el('div', 'pmo-bloque-t', 'Primeros pasos'));
      for (const p of pasos) {
        const f = el('div', 'pmo-paso' + (p.hecho ? ' hecho' : ''));
        f.append(el('span', 'pmo-paso-c', p.hecho ? '✓' : '○'), el('span', 'pmo-paso-t', p.texto), el('span', 'pmo-paso-n', '+' + num(p.monedas)));
        b.appendChild(f);
      }
      lista.appendChild(b);
    }
    const g = el('details', 'pmo-bloque pmo-ganar');
    g.appendChild(el('summary', 'pmo-bloque-t', '¿Cómo gano más?'));
    for (const t of ['🎮 Jugando partidas contra otras personas: Truco, Pool, Ajedrez, Funball, Curveball y GlobalSiege (contra la compu, un poco).',
      '💬 Charlando en los canales y entrando seguido: cada día activo suma, y cada 7 días seguidos, más.',
      '🏨 Estando en CV Hotel, y 🌆 trabajando en Capa 2 (taxi, delivery, colectivo, carreras).',
      '📝 Escribiendo en el foro (con tu cuenta del foro unida): temas y respuestas, y más cuando otros te responden o les gusta lo que escribiste.',
      '🛍️ Usando el Marketplace: publicando (con foto), vendiendo y comprando (cuando se confirma la venta) y dejando tu opinión.',
      '🏆 Saliendo primero en el ranking de Curveball: 100 (una vez por mes).',
      '📨 Invitando amigos: 50 cuando confirman su cuenta, y más si se quedan.',
      '🛋️ Se gastan en muebles de CV Hotel y en todo lo de Capa 2.']) g.appendChild(el('p', 'pmo-ganar-p', t));
    lista.appendChild(g);
    if (datos.movimientos && datos.movimientos.length) lista.appendChild(el('div', 'pmo-bloque-t pmo-movs-t', 'Movimientos'));
    if (!datos.movimientos || !datos.movimientos.length) lista.appendChild(el('div', 'pmo-vacio', 'Todavía no hay movimientos.'));
    for (const m of datos.movimientos || []) {
      const f = el('div', 'pmo-fila'), izq = el('div', 'pmo-que');
      izq.appendChild(el('div', 'pmo-tipo', tipoDe(m.tipo)));
      const det = m.detalle ? (JUEGOS[m.detalle] || m.detalle) : '';
      const d = new Date(m.t);
      izq.appendChild(el('div', 'pmo-det', (det ? det + ' · ' : '') + d.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' }) + ' ' + d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })));
      f.append(izq, el('div', 'pmo-delta ' + (m.delta >= 0 ? 'mas' : 'menos'), (m.delta >= 0 ? '+' : '−') + num(Math.abs(m.delta))));
      lista.appendChild(f);
    }
    panel.appendChild(lista);
    document.body.appendChild(panel);
    if (!enCelular) {
      const r = btn.getBoundingClientRect();
      panel.style.top = Math.round(r.bottom + 6) + 'px';
      panel.style.left = Math.round(Math.max(8, Math.min(r.left, window.innerWidth - panel.offsetWidth - 8))) + 'px';
    }
    setTimeout(() => { document.addEventListener('click', fuera, true); document.addEventListener('keydown', tecla, true); }, 0);
    pedir().then((d) => { if (d && d.visible) { datos = d; pintar(); } });
  }
  function poner() {
    const campana = document.getElementById('puente-campana-btn');
    if (!campana) return false;
    if (document.getElementById('puente-monedas-btn')) return true;
    btn = el('button', 'puente-monedas-btn'); btn.id = 'puente-monedas-btn'; btn.type = 'button'; btn.title = 'Tus monedas';
    btn.innerHTML = MONEDA; btn.appendChild(el('span', 'puente-monedas-n', ''));
    btn.addEventListener('click', (e) => { e.stopPropagation(); abrir(); });
    campana.parentNode.insertBefore(btn, campana);
    pintar();
    return true;
  }
  // (la campanita abre este panel: los avisos de CV Club y de lo ganado)
  window.puenteMonedas = { abrir: () => { if (datos && btn && !panel) abrir(); } };
  let intentos = 0;
  (function esperar() {
    if (!tok() || !document.getElementById('puente-campana-btn')) { if (++intentos < 120) setTimeout(esperar, 1000); return; }
    pedir().then((d) => {
      if (!d || !d.visible) return; // (no le toca verla: no se pone nada)
      datos = d; poner();
      // (?monedas=1 en la direccion, como lo abre una notificacion del celular: el panel)
      try { const q = new URLSearchParams(location.search); if (q.has('monedas')) { q.delete('monedas'); history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); setTimeout(() => { if (!panel) abrir(); }, 400); } } catch { /* sin historial */ }
      setInterval(() => { if (!document.getElementById('puente-monedas-btn')) poner(); }, 3000);
      setInterval(() => { if (document.visibilityState === 'visible') pedir().then((x) => { if (x && x.visible) { datos = x; pintar(); } }); }, 60000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) pedir().then((x) => { if (x && x.visible) { datos = x; pintar(); } }); });
    });
  })();
})();

// Las listas de sugerencias del cuadro de texto (menciones @, canales #, emojis :, comandos /, personas y Ferry, de
// Haven) se quedaban abiertas al mover el cursor sin escribir (con un clic, un toque o las flechas): Haven recordaba
// donde estaba la @ y, al apretar Enter o Shift+Enter, "elegia" la sugerencia y reemplazaba todo el texto entre esa @ y
// el cursor (se borraba medio mensaje). Arreglo, sin tocar Haven (va antes que sus teclas):
//  - Shift+Enter es siempre un salto de linea: cierra las listas antes.
//  - Mover el cursor sin escribir las cierra (se vuelven a abrir al escribir).
//  - Enter o Tab solo eligen si lo que esta justo antes del cursor sigue siendo lo que se estaba buscando.
(function () {
  'use strict';
  const LISTAS = ['mention-dropdown', 'channel-dropdown', 'emoji-dropdown', 'slash-dropdown', 'persona-dropdown', 'ferry-dropdown'];
  // lo que tiene que haber justo antes del cursor para que cada lista tenga sentido (las de Haven: app-autocomplete.js)
  const ANTES = { 'mention-dropdown': /@([^@\n]{0,30})$/, 'channel-dropdown': /#([^#\s]{0,40})$/, 'emoji-dropdown': /:([\w+-]{1,40})$/, 'slash-dropdown': /^\/\S*$/ };
  const abiertas = () => LISTAS.map((id) => document.getElementById(id)).filter((d) => d && d.style.display !== 'none');
  const cerrar = (ds) => { for (const d of ds) d.style.display = 'none'; };
  const esCuadro = (t) => t && t.tagName === 'TEXTAREA' && document.getElementById('mention-dropdown');
  document.addEventListener('keydown', (e) => {
    if (!esCuadro(e.target)) return;
    const ds = abiertas();
    if (!ds.length) return;
    if (e.key === 'Enter' && e.shiftKey) { cerrar(ds); return; }
    if (e.key === 'Enter' || e.key === 'Tab') {
      const antes = e.target.value.slice(0, e.target.selectionStart);
      cerrar(ds.filter((d) => (ANTES[d.id] ? !ANTES[d.id].test(antes) : e.target.selectionStart !== e.target.selectionEnd)));
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) cerrar(ds);
  }, true);
  const alMover = (e) => { if (esCuadro(e.target)) { const ds = abiertas(); if (ds.length) cerrar(ds); } };
  document.addEventListener('mouseup', alMover, true);
  document.addEventListener('touchend', alMover, true);
})();

// Las tarjetas de cotizaciones en los mensajes: quien escribe $UMAC, $BTC, $BLUE o $DÓLAR ve debajo del mensaje el
// precio de ese momento (el mismo para todos, aunque lo lean dias despues) y un graficito; los datos los da cotiza.js.
// Hasta 3 por mensaje, al final, como las vistas previas: se quitan igual (la ✕ en la PC, o mantener apretado el
// mensaje en el celular) y no vuelven. Los botones del periodo (1D, 1S, 1M, 1A; el dolar 1S, 1M, 6M, 1A) cambian el
// grafico solo para quien los toca. Cuentan los simbolos en mayusculas ($hola no es nada), fuera de los enlaces, el
// codigo y las citas; las palabras del dolar y las monedas, como se escriban ($blue, $Dólar). (puente-cotizas)
(function () {
  'use strict';
  const token = () => { try { return localStorage.getItem('haven_token') || ''; } catch { return ''; } };
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
  const AR = 'America/Argentina/Buenos_Aires';
  const LISTAS = '#messages, #thread-messages, #dm-pip-messages';
  const PALABRAS = new Set(['BLUE', 'MEP', 'CCL', 'OFICIAL', 'MAYORISTA', 'TARJETA', 'CRIPTO', 'DOLAR', 'DOLARES', 'USDARS', 'ARSUSD', 'EUR', 'BRL']);
  const RE = /(^|[\s([{¿¡"'“‘«,;:])\$([A-Za-zÑñÁÉÍÓÚÜáéíóúü][A-Za-z0-9ÑñÁÉÍÓÚÜáéíóúü]{0,9}(?:[.\-=][A-Za-z]{1,4})?)(?=$|[\s)\]}?!.,;:"'”’»…])/g;
  const FUERA = 'a, code, pre, blockquote, .puente-cotizas, .puente-embeds, .link-preview, .edited-tag, .mention, .spoiler, .spoiler-text, .reply-banner';
  const sinTildes = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const MONEDA = { USD: 'US$ ', ARS: '$ ', EUR: '€ ', BRL: 'R$ ', GBP: '£ ' };
  const nf = (n, d) => Math.abs(n).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const dec = (n) => { n = Math.abs(n); return n >= 1000 ? 0 : n >= 1 ? 2 : n >= 0.01 ? 4 : 6; };
  // (el cambio, con sus propios decimales: MELI a US$ 1.355 que se movio US$ 0,45 no es "+0")
  const decCambio = (n, precio) => { n = Math.abs(n); return n === 0 ? 2 : n >= 100 || (Math.abs(precio) >= 1000 && n >= 10) ? 0 : n >= 0.1 ? 2 : n >= 0.0001 ? 4 : 6; };
  // (las monedas cerca de 1, como el euro en dolares, con 4 decimales)
  const plata = (c, v) => (MONEDA[c.moneda] || (c.moneda ? c.moneda + ' ' : '')) + nf(v, c.tipo === 'moneda' && Math.abs(v) < 10 ? 4 : dec(v));
  const fecha = (t) => new Date(t).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', timeZone: AR });
  const hora = (t) => new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: AR });
  const fechaAnio = (t) => new Date(t).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: AR });

  // ── Los simbolos de un mensaje (hasta 3, sin repetir) ──
  function simbolos(cont) {
    if (!cont.textContent.includes('$')) return [];
    const out = [], vistos = new Set();
    const w = document.createTreeWalker(cont, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => { const f = n.parentElement && n.parentElement.closest(FUERA); return f && cont.contains(f) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; },
    });
    for (let n = w.nextNode(); n && out.length < 3; n = w.nextNode()) {
      RE.lastIndex = 0;
      let m;
      while ((m = RE.exec(n.nodeValue)) && out.length < 3) {
        const crudo = m[2], norm = sinTildes(crudo).toUpperCase();
        if (crudo !== crudo.toUpperCase() && !PALABRAS.has(norm)) continue; // (en minusculas, solo el dolar y las monedas)
        if (norm === 'USD' || norm === 'ARS' || vistos.has(norm)) continue;
        vistos.add(norm);
        out.push(crudo);
      }
    }
    return out;
  }
  // Lo mismo sobre el texto crudo, mientras se escribe: donde estan los simbolos que van a tener tarjeta (los 3
  // primeros distintos, cada vez que aparecen), sin contar el codigo, las citas, los spoilers ni los enlaces, que en
  // el mensaje no cuentan. Devuelve [[desde, hasta]] (desde el $). Lo usa el cuadro de texto (puente-tickers-al-escribir)
  function rangosEnTexto(txt) {
    let s = String(txt || '');
    if (!s.includes('$')) return [];
    const tapar = (re) => { s = s.replace(re, (m) => ' '.repeat(m.length)); };
    tapar(/```[\s\S]*?```/g); tapar(/`[^`\n]+`/g); tapar(/\|\|.+?\|\|/g); tapar(/^>.*$/gm); tapar(/https?:\/\/\S+/g);
    // (las marcas de formato, como las aplica Haven, tampoco: en el mensaje **$MELI** queda $MELI en negrita, con tarjeta)
    const marcas = (re, n) => { s = s.replace(re, (m) => ' '.repeat(n) + m.slice(n, m.length - n) + ' '.repeat(n)); };
    marcas(/__(.+?)__/g, 2); marcas(/\*\*(.+?)\*\*/g, 2); marcas(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, 1); marcas(/~~(.+?)~~/g, 2);
    const hallados = [], elegidos = [];
    RE.lastIndex = 0;
    let m;
    while ((m = RE.exec(s))) {
      const crudo = m[2], norm = sinTildes(crudo).toUpperCase();
      if (crudo !== crudo.toUpperCase() && !PALABRAS.has(norm)) continue;
      if (norm === 'USD' || norm === 'ARS') continue;
      if (!elegidos.includes(norm)) { if (elegidos.length >= 3) continue; elegidos.push(norm); }
      const ini = m.index + m[1].length;
      hallados.push([ini, ini + 1 + crudo.length]);
    }
    return hallados;
  }
  window.puenteCotizasTexto = rangosEnTexto;
  // la hora del mensaje (como la guarda Haven: UTC, con o sin la Z), en milisegundos y sin las fracciones
  function horaDe(msgEl) {
    const s = String(msgEl.dataset.time || '').trim();
    const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(s);
    if (m) return Date.parse(m[1] + 'T' + m[2] + (m[3] || 'Z'));
    const t = Date.parse(s);
    return isNaN(t) ? Date.now() : Math.floor(t / 1000) * 1000;
  }
  // el texto del mensaje (no el de otro adentro)
  function contenido(msgEl) {
    for (const c of msgEl.querySelectorAll('.message-content, .thread-msg-content')) if (c.closest('[data-msg-id]') === msgEl) return c;
    return null;
  }
  // (le quitaron la vista previa: lo sabe el historial, o lo contesta cotiza.js si el historial llego antes de tiempo)
  const quitadas = new Set();
  const quitada = (msgEl) => msgEl.dataset.sinVista === '1' || quitadas.has(String(msgEl.dataset.msgId)) || !!(window.puenteVistaQuitada && window.puenteVistaQuitada(msgEl.dataset.msgId));

  // ── Los datos (cotiza.js): de a pocos a la vez, y lo que ya vino no se vuelve a pedir ──
  const cache = new Map(); // simbolo|t|periodo -> promesa de la tarjeta (o null)
  let activos = 0; const cola = [];
  function enCola(fn) {
    return new Promise((ok) => {
      const correr = () => { activos++; fn().then(ok, () => ok(null)).finally(() => { activos--; const sig = cola.shift(); if (sig) sig(); }); };
      if (activos < 3) correr(); else cola.push(correr);
    });
  }
  function pedir(sims, t, p, id) {
    const clave = (s) => s + '|' + t + '|' + (p || '');
    const faltan = sims.filter((s) => !cache.has(clave(s)));
    if (faltan.length) {
      if (cache.size > 400) cache.clear();
      const resp = enCola(() => fetch('/puente/api/cotiza?s=' + encodeURIComponent(faltan.join(',')) + '&t=' + t + (p ? '&p=' + encodeURIComponent(p) : '') + (id ? '&m=' + encodeURIComponent(id) : ''), { headers: { Authorization: 'Bearer ' + token() } })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null));
      for (const s of faltan) {
        cache.set(clave(s), resp.then((d) => {
          if (d && d.quitada) { if (id) quitadas.add(String(id)); cache.delete(clave(s)); return null; }
          const c = d && d.cartas ? d.cartas[s] : undefined;
          if (c === undefined || (c && c.falla)) { cache.delete(clave(s)); return null; } // (no contesto: la proxima vez se pide de nuevo)
          return c;
        }));
      }
    }
    return Promise.all(sims.map((s) => cache.get(clave(s))));
  }

  // ── Dibujar ──
  // el grafico: la linea fina, el area apenas pintada y la referencia punteada en gris, con su valor del lado
  // contrario a la linea; queda 14 px libres arriba y abajo para ese texto
  function dibujar(box) {
    const c = box._carta, w = Math.round(box.clientWidth), h = Math.round(box.clientHeight);
    if (!c || w < 40 || h < 30) return;
    const s = c.serie, t0 = s[0][0], t1 = s[s.length - 1][0] || t0 + 1, sube = c.precio >= c.ref, color = sube ? '#2dc770' : '#f23f43';
    const vals = s.map((q) => q[1]).concat([c.ref, c.precio]);
    let lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (hi === lo) { hi += 1; lo -= 1; }
    const X = (t) => ((t - t0) / (t1 - t0 || 1)) * (w - 6) + 1, Y = (v) => (1 - (v - lo) / (hi - lo)) * (h - 28) + 14;
    const pts = s.map((q) => [X(q[0]), Y(q[1])]);
    const linea = pts.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
    const fin = pts[pts.length - 1], area = linea + ' L ' + fin[0].toFixed(1) + ' ' + h + ' L ' + pts[0][0].toFixed(1) + ' ' + h + ' Z';
    const yr = Y(c.ref), cola2 = pts.slice(Math.floor(pts.length * 0.7));
    const lineaAbajo = cola2.reduce((a, q) => a + q[1], 0) / cola2.length > yr;
    const id = 'pcg' + Math.random().toString(36).slice(2, 8);
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Gráfico de ' + c.nombre + ': de ' + plata(c, s[0][1]) + ' a ' + plata(c, c.precio));
    svg.innerHTML = '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + color + '" stop-opacity=".26"/><stop offset="1" stop-color="' + color + '" stop-opacity="0"/></linearGradient></defs>'
      + '<line x1="0" x2="' + w + '" y1="' + yr.toFixed(1) + '" y2="' + yr.toFixed(1) + '" stroke="#55565e" stroke-width="1" stroke-dasharray="3 3"/>'
      + '<path d="' + area + '" fill="url(#' + id + ')"/>'
      + '<path d="' + linea + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'
      + '<circle cx="' + fin[0].toFixed(1) + '" cy="' + fin[1].toFixed(1) + '" r="3.5" fill="' + color + '" stroke="#222126" stroke-width="2"/>';
    const tx = document.createElementNS(ns, 'text');
    tx.setAttribute('x', String(w - 2)); tx.setAttribute('y', (lineaAbajo ? yr - 4 : yr + 11).toFixed(1));
    tx.setAttribute('text-anchor', 'end'); tx.setAttribute('class', 'pc-ref');
    tx.textContent = c.refTxt + ' ' + nf(c.ref, dec(c.ref));
    svg.appendChild(tx);
    box.textContent = '';
    box.appendChild(svg);
  }
  // (se redibuja si cambia el ancho: girar el celular, abrir un hilo; la que ya no esta se suelta)
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver((es) => {
    for (const e of es) { if (!e.target.isConnected) { ro.unobserve(e.target); continue; } try { dibujar(e.target); } catch { /* sigue */ } }
  }) : null;
  function eje(c) {
    const a = c.serie[0][0], b = c.serie[c.serie.length - 1][0];
    if (c.periodo === '1D') return fecha(a) === fecha(b) ? [hora(a), hora(b)] : [fecha(a) + ' ' + hora(a), fecha(b) + ' ' + hora(b)];
    if (c.periodo === '6M' || c.periodo === '1A') return [fechaAnio(a), fechaAnio(b)];
    return [fecha(a), fecha(b)];
  }
  // una tarjeta: ctx = { id (del mensaje), sim (como se escribio), t (hora del mensaje) }
  function tarjeta(c, ctx) {
    if (c.tipo === 'tabla') return tabla(c, ctx);
    const sube = c.precio >= c.ref;
    const k = el('div', 'puente-cotiza ' + (sube ? 'sube' : 'baja'));
    k.dataset.sim = ctx.sim;
    k.appendChild(el('div', 'pc-sitio', c.sitio));
    const tt = el(c.url ? 'a' : 'div', 'pc-titulo');
    if (c.url) { tt.href = c.url; tt.target = '_blank'; tt.rel = 'noopener noreferrer nofollow'; }
    tt.append(el('b', null, '$' + ctx.sim.toUpperCase()), el('span', null, ' · ' + c.nombre));
    k.appendChild(tt);
    const cambio = c.precio - c.ref, pct = c.ref ? (cambio / c.ref) * 100 : 0;
    const p = el('div', 'pc-precio');
    p.appendChild(el('span', 'pc-valor', plata(c, c.precio)));
    const v = el('span', 'pc-var', (sube ? '▲ +' : '▼ −') + nf(cambio, decCambio(cambio, c.precio)) + ' (' + (sube ? '+' : '−') + nf(pct, 2) + '%)');
    v.appendChild(el('small', null, c.etiqueta));
    p.appendChild(v);
    k.appendChild(p);
    if (c.tipo === 'dolar') k.appendChild(el('div', 'pc-extra', (c.compra != null ? 'Compra ' + plata(c, c.compra) + ' · ' : '') + 'Venta ' + plata(c, c.precio)));
    const g = el('div', 'pc-graf'); g._carta = c;
    k.appendChild(g);
    const [a, b] = eje(c), e = el('div', 'pc-eje');
    e.append(el('span', null, a), el('span', null, b));
    k.appendChild(e);
    // el pie: los periodos y la fuente, en una sola linea
    const pie = el('div', 'pc-pie'), per = el('div', 'pc-periodos');
    per.setAttribute('role', 'group'); per.setAttribute('aria-label', 'Período del gráfico');
    for (const x of c.periodos || []) {
      const bt = el('button', x === c.periodo ? 'activo' : null, x); bt.type = 'button';
      bt.title = { '1D': 'Un día', '1S': 'Una semana', '1M': 'Un mes', '6M': 'Seis meses', '1A': 'Un año' }[x] || x;
      bt.setAttribute('aria-pressed', String(x === c.periodo));
      bt.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); if (x !== c.periodo) cambiar(k, ctx, x); });
      per.appendChild(bt);
    }
    pie.append(per, el('span', 'pc-fuente', c.fuente));
    k.appendChild(pie);
    setTimeout(() => { try { dibujar(g); } catch { /* sigue */ } if (ro) ro.observe(g); }, 0);
    return k;
  }
  // $DÓLAR: todos en una tabla (compra, venta y lo que cambio en el dia)
  function tabla(c, ctx) {
    const k = el('div', 'puente-cotiza pc-tabla');
    k.dataset.sim = ctx.sim;
    k.appendChild(el('div', 'pc-sitio', c.sitio));
    const tt = el('div', 'pc-titulo');
    tt.append(el('b', null, '$' + ctx.sim.toUpperCase()), el('span', null, ' · ' + c.nombre));
    k.appendChild(tt);
    const tb = el('table', 'pc-dolares'), cab = el('tr');
    for (const x of ['', 'Compra', 'Venta', 'Día']) cab.appendChild(el('th', null, x));
    tb.appendChild(cab);
    for (const f of c.filas) {
      const tr = el('tr'), sube = f.varDia == null || f.varDia >= 0;
      tr.append(el('td', null, f.nombre), el('td', null, f.compra == null ? '—' : nf(f.compra, 0)), el('td', null, nf(f.venta, 0)),
        el('td', f.varDia == null ? null : sube ? 'sube' : 'baja', f.varDia == null ? '—' : (sube ? '▲ ' : '▼ ') + nf(f.varDia, 1) + '%'));
      tb.appendChild(tr);
    }
    k.appendChild(tb);
    const pie = el('div', 'pc-pie');
    pie.appendChild(el('span', 'pc-fuente', 'En pesos · ' + c.fuente + ' · ' + fecha(c.cuando) + ' ' + hora(c.cuando)));
    k.appendChild(pie);
    return k;
  }
  // otro periodo (solo para quien lo toca): se pide y se cambia la tarjeta; queda elegido para ese mensaje
  const elegido = new Map(); // id|simbolo -> periodo
  function cambiar(k, ctx, p) {
    elegido.set(ctx.id + '|' + ctx.sim, p);
    if (elegido.size > 300) elegido.delete(elegido.keys().next().value);
    k.classList.add('pc-cargando');
    pedir([ctx.sim], ctx.t, p, ctx.id).then(([c]) => {
      if (!k.isConnected) return;
      k.classList.remove('pc-cargando');
      if (!c || c.sinDatos) { try { window.app && window.app._showToast && window.app._showToast('No hay datos para ese período.', 'info'); } catch { /* sin aviso */ } return; }
      k.replaceWith(tarjeta(c, ctx));
    });
  }

  // ── Cada mensaje: sus tarjetas al final, una vez (y de nuevo si cambia el texto) ──
  function procesar(msgEl) {
    if (!msgEl.isConnected || !msgEl.dataset.msgId) return;
    const cont = contenido(msgEl);
    if (!cont) return;
    const viejo = cont.querySelector(':scope > .puente-cotizas');
    const sims = quitada(msgEl) ? [] : simbolos(cont), clave = sims.join(',');
    if (!sims.length) { if (viejo) viejo.remove(); return; }
    if (viejo && viejo.dataset.sims === clave) return; // (ya estan)
    const id = msgEl.dataset.msgId, t = horaDe(msgEl);
    // (la caja queda aunque ningun simbolo tenga datos, vacia y sin verse: asi no se vuelve a pedir en cada cambio)
    const box = el('div', 'puente-cotizas'); box.dataset.sims = clave;
    if (viejo) viejo.replaceWith(box); else cont.appendChild(box);
    pedir(sims, t, '', id).then((cartas) => {
      if (!box.isConnected || quitada(msgEl)) return;
      cartas.forEach((c, i) => {
        if (!c || c.sinDatos) return;
        const ctx = { id, sim: sims[i], t }, k = tarjeta(c, ctx);
        box.appendChild(k);
        const p = elegido.get(id + '|' + sims[i]);
        if (p && p !== c.periodo) cambiar(k, ctx, p);
      });
    });
  }
  // lo que cambia en las listas de mensajes (mensajes nuevos, los que se cargan, los editados): se mira despues
  const pendientes = new Set();
  let programado = false;
  function anotar(m) {
    if (!m || !m.dataset || !m.dataset.msgId) return;
    pendientes.add(m);
    if (programado) return;
    programado = true;
    // (un temporizador y no requestAnimationFrame: con la pestaña en segundo plano tambien se arman)
    setTimeout(() => {
      programado = false;
      const l = [...pendientes]; pendientes.clear();
      for (const x of l) { try { procesar(x); } catch (err) { console.warn('[puente] cotizaciones:', err); } }
    }, 30);
  }
  const obs = new MutationObserver((muts) => {
    for (const mu of muts) {
      const tg = mu.target.nodeType === 1 ? mu.target : mu.target.parentElement;
      if (!tg || !tg.closest(LISTAS) || tg.closest('.puente-cotizas')) continue;
      if (mu.type === 'childList') {
        let propios = mu.addedNodes.length > 0;
        for (const n of mu.addedNodes) {
          if (n.nodeType !== 1) { propios = false; continue; }
          if (n.classList.contains('puente-cotizas')) continue;
          propios = false;
          if (n.matches('[data-msg-id]')) anotar(n);
          else for (const m of n.querySelectorAll('[data-msg-id]')) anotar(m);
        }
        if (propios) continue;
      }
      anotar(tg.closest('[data-msg-id]'));
    }
  });
  obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  setTimeout(() => { for (const m of document.querySelectorAll('#messages [data-msg-id], #thread-messages [data-msg-id], #dm-pip-messages [data-msg-id]')) anotar(m); }, 1500);
  // Le quitaron la vista previa a un mensaje (la ✕): las tarjetas tambien se van, para todos
  (function esperar(n) {
    const app = window.app;
    if (!app || !app.socket) { if (n < 120) setTimeout(() => esperar(n + 1), 1000); return; }
    app.socket.on('puente-embeds', (d) => {
      if (!d || !d.messageId || !Array.isArray(d.embeds) || d.embeds.length || d.haven) return;
      quitadas.add(String(d.messageId));
      document.querySelectorAll('[data-msg-id="' + String(d.messageId).replace(/[^\w-]/g, '') + '"] .puente-cotizas').forEach((b) => b.remove());
    });
  })(0);
})();

// Mientras se escribe, los simbolos que van a tener tarjeta ($UMAC, $BTC, $BLUE) se ven en azul, como en X: asi se
// sabe que se detectaron. En la PC el cuadro principal es el de los emojis dibujados, que los marca el mismo (ped-tic).
// Los demas (el del celular, el de los hilos y el de la ventanita de mensajes directos) son cuadros de texto, que no
// pueden pintar una parte de su texto: encima va una copia exacta (misma letra, tamaño, margenes, ancho y
// desplazamiento; no se puede tocar ni seleccionar) con los simbolos en azul, y el texto propio del cuadro se vuelve
// transparente (el cursor y la seleccion siguen siendo los suyos). Solo mientras hay alguno: sin simbolos, el cuadro
// queda como siempre. Si algo falla, vuelve a lo normal.
// (puente-tickers-al-escribir)
(function () {
  'use strict';
  const CAJAS = '#message-input, #thread-input, #dm-pip-input';
  const COPIAR = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'fontStretch', 'fontFeatureSettings', 'fontKerning',
    'lineHeight', 'letterSpacing', 'wordSpacing', 'textIndent', 'textTransform', 'textAlign', 'tabSize', 'direction',
    'wordBreak', 'overflowWrap', 'hyphens', 'textRendering', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderTopLeftRadius', 'borderTopRightRadius',
    'borderBottomLeftRadius', 'borderBottomRightRadius'];
  // (en el iPhone el cuadro tiene 3 px de margen de mas a los costados, que no figuran en su estilo)
  const IOS = /iP(hone|ad|od)/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const ZW = String.fromCharCode(0x200b);
  const st = document.createElement('style');
  st.textContent = 'textarea.pc-tic-on{color:transparent!important;-webkit-text-fill-color:transparent!important}'
    + 'textarea.pc-tic-on::selection{color:transparent;-webkit-text-fill-color:transparent;background:rgba(88,101,242,.45)}'
    + '.pc-tic-espejo{position:absolute;display:none;box-sizing:border-box;margin:0;overflow:hidden;pointer-events:none;user-select:none;'
    + '-webkit-user-select:none;background:transparent!important;border-style:solid!important;border-color:transparent!important;box-shadow:none!important;z-index:1}'
    + '.pc-tic-espejo.on{display:block}.pc-tic-espejo .pc-tic,.puente-editor .ped-tic{color:#00a8fc}';
  document.head.appendChild(st);
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const datos = new WeakMap(); // cuadro -> { espejo, on, color, caret, txt, pos }
  const valorNativo = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  // (el de la PC, escondido debajo del de los emojis: ese no se toca, y menos su color, que el otro copia)
  const escondido = (ta) => ta.classList.contains('puente-ta-oculto');

  // Como muestra el cuadro los espacios y los saltos de linea: Chrome los respeta aunque su estilo diga "normal" (en
  // el celular lo dice) y otro navegador podria juntarlos. Se prueba una vez, con un cuadro invisible
  const modos = new Map();
  function modoEspejo(ws) {
    if (ws !== 'normal' && ws !== 'pre-line') return ws;
    if (!modos.has(ws)) {
      let r = 'pre-wrap';
      const p = document.createElement('textarea');
      try {
        p.setAttribute('aria-hidden', 'true'); p.tabIndex = -1;
        p.style.cssText = ['position:absolute', 'left:-9999px', 'top:0', 'visibility:hidden', 'width:120px', 'height:0', 'min-height:0',
          'margin:0', 'padding:0', 'border:0', 'font:16px/20px monospace', 'overflow:hidden', 'resize:none', 'white-space:' + ws].join('!important;') + '!important';
        document.body.appendChild(p);
        const alto = (v) => { valorNativo.set.call(p, v); return p.scrollHeight; };
        const una = alto('x x');
        r = alto('x' + ' '.repeat(40) + 'x') > una ? 'pre-wrap' : alto('x\nx') > una ? 'pre-line' : 'normal';
      } catch { /* queda pre-wrap, como en Chrome */ } finally { p.remove(); }
      modos.set(ws, r);
    }
    return modos.get(ws);
  }

  const activos = new Set(); // los cuadros con la copia encima
  function apagar(ta) {
    const d = datos.get(ta);
    ta.classList.remove('pc-tic-on');
    activos.delete(ta);
    if (!d) return;
    d.espejo.classList.remove('on'); d.espejo.textContent = '';
    if (d.on) { if (d.caret) ta.style.setProperty('caret-color', d.caret); else ta.style.removeProperty('caret-color'); }
    d.on = false; d.txt = null; d.pos = '';
  }
  // la copia, del mismo tamaño y en el mismo lugar que el cuadro (sin la barra de desplazamiento, si tiene)
  function medir(ta, d) {
    const cs = getComputedStyle(ta), e = d.espejo;
    for (const p of COPIAR) e.style[p] = cs[p];
    e.style.whiteSpace = modoEspejo(cs.whiteSpace);
    const bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0, bt = parseFloat(cs.borderTopWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0;
    e.style.width = (ta.clientWidth + bl + br) + 'px';
    e.style.height = (ta.clientHeight + bt + bb) + 'px';
    e.style.left = ta.offsetLeft + 'px';
    e.style.top = ta.offsetTop + 'px';
    // (una capa arriba del cuadro, que tiene la suya y en el celular un fondo propio; las listas de menciones y
    // emojis siguen arriba de todo)
    const z = parseInt(cs.zIndex, 10);
    e.style.zIndex = String(Number.isFinite(z) ? z + 1 : 1);
    if (IOS) { e.style.paddingLeft = (parseFloat(cs.paddingLeft) + 3) + 'px'; e.style.paddingRight = (parseFloat(cs.paddingRight) + 3) + 'px'; }
    // (por si la copia no se ubica respecto de lo mismo que el cuadro: se corrige con lo que se ve)
    const r1 = ta.getBoundingClientRect(), r2 = e.getBoundingClientRect();
    if (Math.abs(r1.left - r2.left) > 0.05) e.style.left = (ta.offsetLeft + r1.left - r2.left) + 'px';
    if (Math.abs(r1.top - r2.top) > 0.05) e.style.top = (ta.offsetTop + r1.top - r2.top) + 'px';
    d.pos = ta.offsetLeft + ',' + ta.offsetTop + ',' + ta.clientWidth + ',' + ta.clientHeight;
  }
  function pintar(ta) {
    if (!ta.isConnected || escondido(ta) || typeof window.puenteCotizasTexto !== 'function') return apagar(ta);
    const txt = valorNativo.get.call(ta), rs = window.puenteCotizasTexto(txt);
    if (!rs.length || !ta.offsetParent) return apagar(ta);
    let d = datos.get(ta);
    if (!d || !d.espejo.isConnected) {
      const e = document.createElement('div');
      e.className = 'pc-tic-espejo'; e.setAttribute('aria-hidden', 'true');
      d = { espejo: e, on: false, color: '', caret: '', txt: null, pos: '' };
      datos.set(ta, d);
    }
    if (d.espejo.nextSibling !== ta) ta.before(d.espejo);
    // el color del texto, antes de volverlo transparente (para la copia y el cursor)
    if (!d.on) {
      d.color = getComputedStyle(ta).color;
      d.caret = ta.style.getPropertyValue('caret-color');
      ta.style.setProperty('caret-color', d.color);
    }
    let html = '', i = 0;
    for (const [a, b] of rs) { html += esc(txt.slice(i, a)) + '<span class="pc-tic">' + esc(txt.slice(a, b)) + '</span>'; i = b; }
    html += esc(txt.slice(i)) + (txt.endsWith('\n') ? ZW : '');
    d.espejo.style.color = d.color;
    d.espejo.innerHTML = html;
    d.espejo.classList.add('on');
    medir(ta, d);
    ta.classList.add('pc-tic-on');
    d.on = true; d.txt = txt;
    d.espejo.scrollTop = ta.scrollTop; d.espejo.scrollLeft = ta.scrollLeft;
    activos.add(ta); vigilar();
  }
  const pendientes = new Set();
  let programado = false;
  function programar(ta) {
    pendientes.add(ta);
    if (programado) return;
    programado = true;
    Promise.resolve().then(() => {
      programado = false;
      for (const x of [...pendientes]) { pendientes.delete(x); try { pintar(x); } catch (err) { try { apagar(x); } catch { /* sigue */ } console.warn('[puente] tickers al escribir:', err); } }
    });
  }
  // Mientras hay una copia encima, cada tanto se mira que siga igual que el cuadro: si el texto cambio sin avisar,
  // si el cuadro se movio, se escondio o lo sacaron, se arregla (o se saca la copia)
  let reloj = 0;
  function vigilar() {
    if (reloj) return;
    reloj = setInterval(() => {
      for (const ta of [...activos]) {
        const d = datos.get(ta);
        if (!d || !d.on) { activos.delete(ta); continue; }
        if (!ta.isConnected) { apagar(ta); d.espejo.remove(); continue; }
        if (escondido(ta) || !ta.offsetParent || valorNativo.get.call(ta) !== d.txt
          || ta.offsetLeft + ',' + ta.offsetTop + ',' + ta.clientWidth + ',' + ta.clientHeight !== d.pos) programar(ta);
      }
      if (!activos.size) { clearInterval(reloj); reloj = 0; }
    }, 400);
  }
  // Cada cuadro, la primera vez: tambien cuando el chat le cambia el texto por su cuenta (al mandar lo vacia, al
  // editar o citar lo llena), cuando cambia de tamaño y cuando se desplaza. Si otro ya escuchaba ese cambio, se
  // engancha encima de el y lo sigue llamando
  function enganchar(ta) {
    if (escondido(ta)) return;
    const actual = Object.getOwnPropertyDescriptor(ta, 'value');
    if (!actual || actual.set !== ta.__pcTicSet) {
      const base = actual && actual.get && actual.set ? actual : valorNativo;
      const set = function (v) { base.set.call(this, v); programar(this); };
      try {
        Object.defineProperty(ta, 'value', { configurable: true, enumerable: true, get() { return base.get.call(this); }, set });
        ta.__pcTicSet = set;
      } catch { /* sin eso: igual se repinta con cada tecla, y el reloj lo revisa */ }
    }
    if (ta.__pcTicObs) return;
    ta.__pcTicObs = true;
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { const d = datos.get(ta); if (d && d.on) programar(ta); }).observe(ta);
    ta.addEventListener('scroll', () => { const d = datos.get(ta); if (d && d.on) { d.espejo.scrollTop = ta.scrollTop; d.espejo.scrollLeft = ta.scrollLeft; } }, { passive: true });
  }
  const esCaja = (t) => t instanceof HTMLTextAreaElement && t.matches(CAJAS);
  for (const ev of ['input', 'focusin', 'keyup', 'cut', 'paste', 'compositionend']) {
    document.addEventListener(ev, (e) => { if (esCaja(e.target)) { enganchar(e.target); programar(e.target); } }, true);
  }
  // (si la ventana cambia de tamaño, la caja tambien: se vuelve a medir)
  window.addEventListener('resize', () => { for (const ta of activos) programar(ta); }, { passive: true });
  // al abrir, los que ya existen (con texto guardado, por ejemplo)
  setTimeout(() => { for (const ta of document.querySelectorAll(CAJAS)) { if (!(ta instanceof HTMLTextAreaElement)) continue; enganchar(ta); programar(ta); } }, 2000);
})();

// iPhone y iPad (la app web y Safari): con el teclado abierto, el cuadro de escribir quedaba tapado por el teclado y
// aparecia y desaparecia mientras se escribia. La app seguia del alto de la pantalla entera: el arreglo de Haven
// (_setupIOSKeyboard) la achica solo si window.innerHeight no cambia con el teclado, y en los iOS nuevos tambien
// cambia; iOS corria la pagina para mostrar el cuadro y despues la volvia a su lugar. Ahora, mientras el teclado esta
// abierto, la app queda exactamente del tamaño y en el lugar del area que se ve (visualViewport): arriba el
// encabezado, abajo el cuadro, justo encima del teclado. Si Haven le cambia el alto en el medio, se vuelve a poner
// antes de que se vea. Al cerrar el teclado, todo vuelve a como estaba.
// (puente-teclado-iphone)
(function () {
  'use strict';
  const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const vv = window.visualViewport;
  if (!IOS || !vv) return;
  let alto = vv.height, ancho = vv.width; // el area visible sin teclado
  let fijo = null; // { top, height } mientras la app esta pegada al area visible
  let vigia = null;
  const escribiendo = () => {
    const a = document.activeElement;
    if (!a || a === document.body) return false;
    if (a.isContentEditable || a.tagName === 'TEXTAREA') return true;
    return a.tagName === 'INPUT' && !/^(button|checkbox|radio|range|color|file|submit|reset|image|hidden)$/i.test(a.type || '');
  };
  // la lista que se esta viendo: si estaba abajo del todo, queda abajo (se ven los ultimos mensajes al escribir)
  const lista = () => (document.activeElement && document.activeElement.id === 'thread-input' ? document.getElementById('thread-messages') : document.getElementById('messages'));
  const abajo = (m) => !!m && m.scrollHeight - m.scrollTop - m.clientHeight < 80;
  function aplicar(app) {
    if (!fijo) return;
    const s = app.style;
    for (const [p, v] of [['position', 'fixed'], ['left', '0px'], ['right', '0px'], ['top', fijo.top], ['height', fijo.height]]) {
      if (s.getPropertyValue(p) !== v || s.getPropertyPriority(p) !== 'important') s.setProperty(p, v, 'important');
    }
    if (!document.body.classList.contains('ios-keyboard-open')) document.body.classList.add('ios-keyboard-open'); // (Haven: sin el margen de abajo)
  }
  function acomodar() {
    const app = document.getElementById('app');
    if (!app) return;
    if (Math.abs(vv.width - ancho) > 40) { ancho = vv.width; if (!escribiendo()) alto = vv.height; } // se giro el telefono
    if (!escribiendo()) alto = Math.max(alto, vv.height);
    if (escribiendo() && vv.height < alto - 100) {
      const m = lista(), seguir = abajo(m);
      fijo = { top: Math.round(vv.offsetTop) + 'px', height: Math.round(vv.height) + 'px' };
      aplicar(app);
      if (seguir && m) m.scrollTop = m.scrollHeight;
      if (!vigia) {
        // (Haven le cambia el alto a la app con cada movimiento del teclado: se corrige antes de que se vea)
        vigia = new MutationObserver(() => { const a = document.getElementById('app'); if (fijo && a) aplicar(a); });
        vigia.observe(app, { attributes: true, attributeFilter: ['style'] });
      }
    } else if (fijo) {
      fijo = null;
      for (const p of ['position', 'top', 'left', 'right', 'height']) app.style.removeProperty(p);
      document.body.classList.remove('ios-keyboard-open');
      // (a veces iOS deja la pagina corrida al cerrar el teclado)
      if (window.scrollY || document.documentElement.scrollTop) window.scrollTo(0, 0);
    }
  }
  vv.addEventListener('resize', acomodar);
  vv.addEventListener('scroll', acomodar);
  window.addEventListener('resize', acomodar);
  document.addEventListener('focusin', acomodar, true);
  document.addEventListener('focusout', () => setTimeout(acomodar, 120), true);
})();

// Las fotos de perfil que se pueden mover (GIF, PNG, WebP) Haven las muestra quietas hasta pasar por encima:
// para eso las copiaba a un lienzo del tamaño original y las pasaba a PNG, de a una y con el chat trabado
// (en un celular lento, mas de 2 segundos al abrir). Las de las fotos de perfil, que se ven chiquitas, ahora se
// copian al tamaño en que se ven (hasta 160 px); las demas imagenes, como siempre.
// (puente-fotos-livianas)
(function () {
  'use strict';
  const MAX = 160;
  let tries = 0;
  (function esperar() {
    const app = window.app;
    if (!app || typeof app._frozenFrame !== 'function' || typeof app._freezePfpImg !== 'function') { if (++tries < 120) setTimeout(esperar, 500); return; }
    const avatares = new Set();
    const origFreeze = app._freezePfpImg, origFrozen = app._frozenFrame;
    app._freezePfpImg = function (img) {
      try { if (img && !img.dataset.animDone) { const u = img.getAttribute('src') || ''; if (u && !u.startsWith('data:')) avatares.add(u); } } catch { /* sigue */ }
      return origFreeze.apply(this, arguments);
    };
    app._frozenFrame = function (url) {
      if (!avatares.has(url)) return origFrozen.apply(this, arguments);
      if (!this._frozenFrames) this._frozenFrames = new Map();
      const ya = this._frozenFrames.get(url);
      if (ya) return ya;
      const p = new Promise((resolve) => {
        const im = new Image();
        im.decoding = 'async';
        im.onload = async () => {
          try {
            const w = im.naturalWidth || 1, h = im.naturalHeight || 1, k = Math.min(1, MAX / Math.max(w, h));
            const cw = Math.max(1, Math.round(w * k)), chh = Math.max(1, Math.round(h * k));
            const c = document.createElement('canvas'); c.width = cw; c.height = chh;
            const ctx = c.getContext('2d');
            // (achicada fuera del hilo principal cuando el navegador puede)
            let fuente = im;
            if (typeof createImageBitmap === 'function') { try { fuente = await createImageBitmap(im, { resizeWidth: cw, resizeHeight: chh, resizeQuality: 'high' }); } catch { fuente = im; } }
            ctx.drawImage(fuente, 0, 0, cw, chh);
            if (fuente !== im && fuente.close) fuente.close();
            resolve(c.toDataURL('image/png'));
          } catch { resolve(null); }
        };
        im.onerror = () => resolve(null);
        im.src = url;
      });
      this._frozenFrames.set(url, p);
      return p;
    };
  })();
})();
// (puente-aviso-eliminar-cuenta) En la ventana de Haven para eliminar la cuenta, que quede claro
// que pasa con los mensajes privados: con "Eliminar todos mis mensajes" se borran tambien de las
// conversaciones de los demas; sin tildarlo, quedan con el nombre "Usuario eliminado".
(function () {
  'use strict';
  const SIN = 'Tus mensajes se quedan donde están, también en las conversaciones privadas, pero sin tu nombre: van a aparecer como "Usuario eliminado".';
  const CON = 'Se borran todos tus mensajes, también los de las conversaciones privadas: a la otra persona le queda solo lo que escribió ella, con el aviso de que eliminaste tu cuenta.';
  function poner(ov) {
    const tilde = ov.querySelector('#self-delete-scrub');
    if (!tilde) return;
    let nota = ov.querySelector('.puente-eliminar-nota');
    if (!nota) {
      nota = document.createElement('small');
      nota.className = 'settings-hint puente-eliminar-nota';
      nota.style.cssText = 'display:block;margin:0 0 8px;color:#f0b232';
      const pista = ov.querySelector('.self-delete-status');
      if (pista && pista.parentNode) pista.parentNode.insertBefore(nota, pista); else return;
      tilde.addEventListener('change', () => { nota.textContent = tilde.checked ? CON : SIN; });
      // La pista de Haven ("[Usuario eliminado]") queda tapada por esta, que es mas completa
      const vieja = tilde.closest('label') && tilde.closest('label').nextElementSibling;
      if (vieja && vieja.classList.contains('settings-hint') && vieja !== nota) vieja.style.display = 'none';
    }
    nota.textContent = tilde.checked ? CON : SIN;
  }
  function mirar() {
    new MutationObserver((cambios) => {
      for (const c of cambios) for (const n of c.addedNodes) {
        if (n.nodeType === 1 && n.classList && n.classList.contains('self-delete-overlay')) poner(n);
      }
    }).observe(document.body, { childList: true });
  }
  if (document.body) mirar(); else document.addEventListener('DOMContentLoaded', mirar);
})();
// (puente-solicitudes) Solicitudes de mensajes y bloqueos (servidor: solicitudes.js).
//  - Lo que es solicitud recibida no aparece en la lista de mensajes directos: arriba se ve
//    "Solicitudes de mensajes (N)", que abre la lista con quien escribe y lo que ayuda a decidir.
//  - Una solicitud no suena ni cuenta como no leida: para Haven esa conversacion esta silenciada
//    (se agrega a haven_muted_channels solo al leerla, nunca se guarda).
//  - Adentro de una solicitud: los mensajes tapados hasta "Mostrar los mensajes", los links sin tocar y
//    las fotos sin cargar hasta aceptar; Aceptar, Rechazar o Bloquear. Contestar tambien acepta.
//  - Quien escribe ve "Solicitud enviada" y cuantos mensajes puede mandar hasta que la acepten.
//  - Bloquear y desbloquear desde la tarjeta de perfil, y la lista de bloqueados en Mi cuenta.
(function () {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const token = () => { try { return localStorage.getItem('haven_token') || ''; } catch { return ''; } };

  let datos = { recibidas: [], enviadas: [], mercado: [], bloqueados: [], max: 3 };
  const silenciadas = new Set();   // las solicitudes recibidas (pendientes, rechazadas o vencidas)
  // (para la consola del hotel, puente-privados)
  window.puenteSolicitudes = {
    ocultas: () => new Set(silenciadas),
    recibida: (code) => datos.recibidas.find(s => s.code === code) || null,
    enviada: (code) => datos.enviadas.find(s => s.code === code) || null,
    bloqueados: () => datos.bloqueados.map(b => b.id),
    async responder(code, accion) {
      if (accion !== 'aceptar' && accion !== 'rechazar') return { error: 'No se puede.' };
      try {
        const r = await fetch('/puente/api/dm/solicitudes/responder', { method: 'POST', cache: 'no-store', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ code, accion }) });
        if (!r.ok) return { error: r.status === 404 ? 'Esa solicitud ya no está.' : 'No se pudo.' };
        await pedir();
        return { ok: true };
      } catch { return { error: 'Sin conexión.' }; }
    },
  };
  const vistas = new Set();        // solicitudes cuyos mensajes ya se destaparon (hasta recargar)

  // ── Silencio solo de lectura: Haven lee la lista de silenciadas en cada mensaje ──
  const CLAVE = 'haven_muted_channels';
  try {
    const leer = Storage.prototype.getItem, guardar = Storage.prototype.setItem;
    Storage.prototype.getItem = function (k) {
      const v = leer.apply(this, arguments);
      if (k !== CLAVE || !silenciadas.size || this !== window.localStorage) return v;
      try { const l = JSON.parse(v || '[]'); if (!Array.isArray(l)) return v; return JSON.stringify([...new Set([...l, ...silenciadas])]); } catch { return v; }
    };
    Storage.prototype.setItem = function (k, v) {
      if (k === CLAVE && silenciadas.size && this === window.localStorage) {
        try { const l = JSON.parse(v); if (Array.isArray(l)) v = JSON.stringify(l.filter(c => !silenciadas.has(c))); } catch { /* como vino */ }
      }
      return guardar.call(this, k, v);
    };
  } catch { /* sin almacenamiento */ }

  async function pedir() {
    try {
      const r = await fetch('/puente/api/dm/solicitudes', { headers: { Authorization: 'Bearer ' + token() }, cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      datos = Object.assign({ recibidas: [], enviadas: [], mercado: [], bloqueados: [], max: 3 }, d || {});
      silenciadas.clear();
      for (const s of datos.recibidas) silenciadas.add(s.code);
      pintar();
      try { document.dispatchEvent(new Event('puente-solicitudes')); } catch { /* sin DOM */ }
    } catch { /* sin red */ }
  }
  async function post(ruta, cuerpo) {
    try {
      const r = await fetch(ruta, { method: 'POST', cache: 'no-store', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { if (d && d.error && d.error.length > 12) alerta(d.error); return false; }
      return true;
    } catch { return false; }
  }
  function alerta(t) { try { (window.app && window.app._showToast) ? window.app._showToast(t, 'error') : alert(t); } catch { /* nada */ } }

  const recibida = (code) => datos.recibidas.find(s => s.code === code) || null;
  const pendientes = () => datos.recibidas.filter(s => s.estado === 'pendiente' && !s.vencida);
  const enviada = (code) => datos.enviadas.find(s => s.code === code) || null;
  const deMercado = (code) => datos.mercado.find(s => s.code === code) || null;
  const bloqueado = (id) => datos.bloqueados.some(b => b.id === Number(id));

  async function responder(code, accion) {
    if (!(await post('/puente/api/dm/solicitudes/responder', { code, accion }))) return;
    await pedir();
    const caja = byId('puente-solicitudes-caja');
    if (caja) abrirLista();
    if (accion !== 'aceptar' && window.app && window.app.currentChannel === code) irAMensajes();
  }
  async function bloquear(id, si) {
    if (!(await post('/puente/api/dm/bloquear', { userId: Number(id), bloquear: si }))) return;
    await pedir();
  }
  function irAMensajes() {
    // A la pantalla de mensajes directos (como tocar el boton de mensajes de la izquierda)
    const b = document.querySelector('#dm-section-header, .dm-section-header, [data-puente-dms]');
    if (b) b.click();
  }

  // ── Señales para decidir ──
  function senales(s) {
    const x = s.senales || {};
    const partes = [];
    if (x.dias != null) partes.push(x.dias < 1 ? 'Cuenta creada hoy' : x.dias === 1 ? 'Cuenta de 1 día' : x.dias < 60 ? `Cuenta de ${x.dias} días` : `Cuenta de ${Math.round(x.dias / 30)} meses`);
    if (x.discord) partes.push('Discord unido');
    if (x.foro) partes.push('Foro unido');
    partes.push(x.activo ? `Activo ${x.activo} ${x.activo === 1 ? 'día' : 'días'} en el club` : 'Todavía no participó en el club');
    return partes.join(' · ');
  }

  // ── La lista de solicitudes ──
  function cerrarLista() { const c = byId('puente-solicitudes-caja'); if (c) c.remove(); }
  function abrirLista() {
    cerrarLista();
    const fondo = el('div', 'puente-sol-fondo'); fondo.id = 'puente-solicitudes-caja';
    const caja = el('div', 'puente-sol-caja');
    fondo.appendChild(caja);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrarLista(); });
    const cab = el('div', 'puente-sol-cab');
    cab.appendChild(el('div', 'puente-sol-titulo', 'Solicitudes de mensajes'));
    const x = el('button', 'puente-sol-x', '×'); x.type = 'button'; x.title = 'Cerrar'; x.addEventListener('click', cerrarLista);
    cab.appendChild(x);
    caja.appendChild(cab);
    caja.appendChild(el('div', 'puente-sol-nota', 'Gente con la que todavía no hablaste. No te avisan ni suenan hasta que las aceptes, y quien escribe no sabe si las viste.'));
    const lista = pendientes();
    if (!lista.length) caja.appendChild(el('div', 'puente-sol-vacio', 'No tenés solicitudes nuevas.'));
    for (const s of lista) {
      const f = el('div', 'puente-sol-fila');
      const av = el('div', 'puente-sol-av');
      const nombre = (s.de && s.de.nombre) || 'Alguien';
      if (s.de && s.de.avatar) { const i = el('img'); i.src = s.de.avatar; i.alt = ''; av.appendChild(i); } else av.textContent = nombre.charAt(0).toUpperCase();
      const txt = el('div', 'puente-sol-txt');
      txt.appendChild(el('div', 'puente-sol-nombre', nombre));
      txt.appendChild(el('div', 'puente-sol-senales', senales(s)));
      txt.appendChild(el('div', 'puente-sol-cuantos', s.enviados === 1 ? '1 mensaje' : `${s.enviados} mensajes`));
      const ver = el('button', 'puente-sol-btn', 'Ver'); ver.type = 'button';
      ver.addEventListener('click', () => { cerrarLista(); if (window.app) window.app.switchChannel(s.code); });
      f.append(av, txt, ver);
      caja.appendChild(f);
    }
    if (datos.recibidas.some(s => s.estado !== 'pendiente' || s.vencida)) {
      caja.appendChild(el('div', 'puente-sol-pie', 'Las que rechazaste o tienen más de 30 días no se muestran.'));
    }
    document.body.appendChild(fondo);
  }

  // ── En la lista de la izquierda ──
  let pintando = false;
  function pintarLista() {
    const list = byId('dm-list'), app = window.app;
    if (!list || !app) return;
    for (const it of list.querySelectorAll('.dm-item[data-code]')) {
      const esSol = silenciadas.has(it.dataset.code) && it.dataset.code !== app.currentChannel;
      it.classList.toggle('puente-dm-solicitud', esSol);
    }
    const n = pendientes().length;
    let fila = list.querySelector('.puente-sol-fila-lista');
    if (!n) { if (fila) fila.remove(); return; }
    if (!fila) {
      fila = el('div', 'puente-sol-fila-lista');
      fila.setAttribute('role', 'button'); fila.tabIndex = 0;
      fila.addEventListener('click', abrirLista);
      fila.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirLista(); } });
    }
    const texto = `📨 Solicitudes de mensajes`;
    if (fila.dataset.n !== String(n)) {
      fila.textContent = '';
      fila.appendChild(el('span', 'puente-sol-fila-txt', texto));
      fila.appendChild(el('span', 'puente-sol-fila-n', String(n)));
      fila.dataset.n = String(n);
    }
    if (list.firstElementChild !== fila) list.insertBefore(fila, list.firstChild);
  }

  // ── Adentro de la conversacion ──
  function pintarConversacion() {
    const msgs = byId('messages'), app = window.app;
    if (!msgs || !app) return;
    const code = app.currentChannel;
    const s = code && recibida(code), e = code && enviada(code), m = code && deMercado(code);
    msgs.classList.toggle('puente-sol-activa', !!s);
    msgs.classList.toggle('puente-sol-tapada', !!s && !vistas.has(code));
    let caja = msgs.querySelector('.puente-sol-aviso');
    let firma = '';
    if (s) firma = 'r|' + code + '|' + s.estado + '|' + vistas.has(code) + '|' + bloqueado(s.de && s.de.id);
    else if (e) firma = 'e|' + code;
    else if (m) firma = 'm|' + code + '|' + m.detalle;
    if (!firma) { if (caja) caja.remove(); return; }
    if (!caja || caja.dataset.firma !== firma) {
      if (caja) caja.remove();
      caja = el('div', 'puente-sol-aviso'); caja.dataset.firma = firma;
      if (s) {
        const nombre = (s.de && s.de.nombre) || 'Alguien';
        caja.appendChild(el('div', 'puente-sol-aviso-titulo', s.estado === 'rechazada' ? `Rechazaste la solicitud de ${nombre}` : `${nombre} quiere mandarte un mensaje`));
        caja.appendChild(el('div', 'puente-sol-aviso-txt', senales(s)));
        caja.appendChild(el('div', 'puente-sol-aviso-txt', 'No sabe si lo viste. Los links y las fotos se activan cuando aceptes; contestarle también acepta.'));
        const bts = el('div', 'puente-sol-aviso-bts');
        const b = (t, cls, fn) => { const x = el('button', 'puente-sol-btn ' + cls, t); x.type = 'button'; x.addEventListener('click', () => { x.disabled = true; fn(); }); bts.appendChild(x); };
        if (!vistas.has(code)) b('Mostrar los mensajes', '', () => { vistas.add(code); pintarConversacion(); });
        b('Aceptar', 'puente-sol-si', () => responder(code, 'aceptar'));
        if (s.estado !== 'rechazada') b('Rechazar', '', () => responder(code, 'rechazar'));
        if (s.de && !bloqueado(s.de.id)) b('Bloquear', 'puente-sol-no', () => responder(code, 'bloquear'));
        caja.appendChild(bts);
      } else if (e) {
        caja.classList.add('puente-sol-aviso-chico');
        caja.appendChild(el('div', 'puente-sol-aviso-txt', `Solicitud enviada: ${e.nombre || 'esta persona'} la ve en sus solicitudes, sin aviso. Hasta que la acepte podés mandar ${e.max || datos.max} mensajes en total.`));
      } else if (m) {
        caja.classList.add('puente-sol-aviso-chico');
        caja.appendChild(el('div', 'puente-sol-aviso-txt', `🛒 Por tu publicación: ${m.detalle || 'en el Marketplace'}`));
      }
    }
    if (msgs.firstElementChild !== caja) msgs.insertBefore(caja, msgs.firstChild);
  }

  // ── Bloquear desde la tarjeta de perfil ──
  function pintarPerfil() {
    const p = byId('profile-popup');
    if (!p || p.classList.contains('profile-popup-hover')) return;
    const acc = p.querySelector('.profile-popup-actions');
    const dm = acc && acc.querySelector('.profile-dm-btn[data-dm-uid]');
    const yo = window.app && window.app.user && window.app.user.id;
    const id = dm && Number(dm.dataset.dmUid);
    let btn = acc && acc.querySelector('.puente-bloquear-btn');
    if (!dm || !id || id === yo) { if (btn) btn.remove(); return; }
    const si = bloqueado(id);
    const texto = si ? '✅ Desbloquear' : '🚫 Bloquear';
    if (!btn) {
      btn = el('button', 'profile-popup-action-btn puente-bloquear-btn'); btn.type = 'button';
      btn.addEventListener('click', async () => {
        const ya = bloqueado(btn.dataset.uid);
        if (!ya && !confirm('¿Bloquear a esta persona? No te va a poder mandar mensajes privados. Lo podés deshacer cuando quieras.')) return;
        btn.disabled = true;
        await bloquear(btn.dataset.uid, !ya);
        btn.disabled = false;
        pintarPerfil();
      });
      acc.appendChild(btn);
    }
    btn.dataset.uid = String(id);
    if (btn.textContent !== texto) btn.textContent = texto;
  }

  // ── Mi cuenta: las personas bloqueadas ──
  function pintarCuenta() {
    const borrar = document.querySelector('#settings-modal #section-delete-account');
    if (!borrar) return;
    let sec = document.querySelector('#settings-modal #puente-bloqueados');
    if (!sec) {
      sec = el('div', 'settings-section'); sec.id = 'puente-bloqueados';
      borrar.parentNode.insertBefore(sec, borrar);
    }
    const firma = JSON.stringify(datos.bloqueados);
    if (sec.dataset.firma === firma) return;
    sec.dataset.firma = firma;
    sec.textContent = '';
    const t = el('h5', 'settings-section-title'); t.appendChild(el('span', '', 'Personas bloqueadas')); sec.appendChild(t);
    sec.appendChild(el('p', 'settings-hint', datos.bloqueados.length ? 'No te pueden mandar mensajes privados ni te llegan avisos por lo que escriben.' : 'No bloqueaste a nadie. Se bloquea desde la tarjeta de perfil o desde una solicitud de mensaje.'));
    for (const b of datos.bloqueados) {
      const f = el('div', 'puente-bloq-fila');
      f.appendChild(el('span', 'puente-bloq-nombre', b.nombre));
      const x = el('button', 'btn-sm', 'Desbloquear'); x.type = 'button';
      x.addEventListener('click', async () => { x.disabled = true; await bloquear(b.id, false); });
      f.appendChild(x);
      sec.appendChild(f);
    }
  }

  function pintar() {
    if (pintando) return;
    pintando = true;
    try { pintarLista(); pintarConversacion(); pintarPerfil(); pintarCuenta(); } catch { /* lo intenta en el proximo cambio */ } finally { pintando = false; }
    try { document.dispatchEvent(new Event('puente-dm-lista')); } catch { /* sin DOM */ }
  }

  const st = el('style');
  st.textContent = '#dm-list .dm-item.puente-dm-solicitud{display:none!important}'
    + '.puente-sol-fila-lista{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:4px .5rem 6px;padding:.5rem .625rem;border-radius:.375rem;background:#232428;color:#dbdee1;font-size:.875rem;font-weight:600;cursor:pointer}'
    + '.puente-sol-fila-lista:hover{background:#2e3035}'
    + '.puente-sol-fila-n{background:#da373c;color:#fff;border-radius:10px;padding:0 7px;font-size:.75rem;line-height:1.25rem;min-width:1.25rem;text-align:center}'
    + '.puente-sol-fondo{position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px}'
    + '.puente-sol-caja{background:#1e1f22;color:#dbdee1;border-radius:10px;width:min(440px,100%);max-height:85vh;overflow:auto;padding:16px;box-shadow:0 8px 30px rgba(0,0,0,.5)}'
    + '.puente-sol-cab{display:flex;align-items:center;justify-content:space-between}'
    + '.puente-sol-titulo{font-size:1.05rem;font-weight:700}'
    + '.puente-sol-x{background:none;border:0;color:#b5bac1;font-size:1.5rem;cursor:pointer;min-width:2.5rem;min-height:2.5rem}'
    + '.puente-sol-nota,.puente-sol-pie{color:#949ba4;font-size:.8125rem;margin:6px 0 12px}'
    + '.puente-sol-pie{margin:12px 0 0}'
    + '.puente-sol-vacio{color:#949ba4;padding:16px 0;text-align:center}'
    + '.puente-sol-fila{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #2b2d31}'
    + '.puente-sol-av{flex:0 0 40px;width:40px;height:40px;border-radius:50%;background:#5865f2;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;overflow:hidden}'
    + '.puente-sol-av img{width:100%;height:100%;object-fit:cover}'
    + '.puente-sol-txt{flex:1 1 auto;min-width:0}'
    + '.puente-sol-nombre{font-weight:600}'
    + '.puente-sol-senales,.puente-sol-cuantos{color:#949ba4;font-size:.8125rem}'
    + '.puente-sol-btn{background:#2b2d31;color:#dbdee1;border:1px solid #3f4147;border-radius:4px;padding:6px 12px;font-size:.8125rem;cursor:pointer;min-height:2.25rem}'
    + '.puente-sol-btn:hover{background:#35373c}.puente-sol-btn:disabled{opacity:.6}'
    + '.puente-sol-btn.puente-sol-si{background:#248046;border-color:#248046;color:#fff}'
    + '.puente-sol-btn.puente-sol-no{color:#f23f43}'
    + '.puente-sol-aviso{margin:12px 16px;padding:12px 14px;border-radius:8px;background:#232428;border:1px solid #3f4147;color:#dbdee1}'
    + '.puente-sol-aviso.puente-sol-aviso-chico{padding:8px 12px;border-left:3px solid #5865f2}'
    + '.puente-sol-aviso-titulo{font-weight:700;margin-bottom:4px}'
    + '.puente-sol-aviso-txt{color:#b5bac1;font-size:.8125rem;margin-top:2px}'
    + '.puente-sol-aviso-bts{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}'
    + '#messages.puente-sol-tapada [data-msg-id] .message-content,#messages.puente-sol-tapada [data-msg-id] .message-attachments{filter:blur(7px);user-select:none;pointer-events:none}'
    + '#messages.puente-sol-activa [data-msg-id] .message-content a{pointer-events:none;color:inherit;text-decoration:none}'
    + '#messages.puente-sol-activa [data-msg-id] .message-content img:not(.emoji):not(.custom-emoji),#messages.puente-sol-activa [data-msg-id] video,#messages.puente-sol-activa [data-msg-id] .link-preview,#messages.puente-sol-activa [data-msg-id] .message-image{display:none!important}'
    + '#profile-popup .profile-popup-actions .puente-bloquear-btn{flex:0 0 auto!important;width:auto!important;padding-left:14px;padding-right:14px;white-space:nowrap;background:#2b2d31!important;color:#f23f43!important}'
    + '.puente-bloq-fila{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid #2b2d31}';
  (document.head || document.documentElement).appendChild(st);

  // ── Enganchar ──
  let intentos = 0;
  (function enganchar() {
    const app = window.app, so = app && app.socket, list = byId('dm-list'), msgs = byId('messages');
    if (!so || !list || !msgs || typeof app.switchChannel !== 'function') { if (++intentos < 120) setTimeout(enganchar, 1000); return; }
    new MutationObserver(() => pintarLista()).observe(list, { childList: true });
    new MutationObserver(() => pintarConversacion()).observe(msgs, { childList: true });
    new MutationObserver(() => { pintarPerfil(); pintarCuenta(); }).observe(document.body, { childList: true, subtree: false });
    so.on('puente-solicitud', () => setTimeout(pedir, 200));
    so.on('connect', () => setTimeout(pedir, 1500));
    so.on('channel-deleted', () => setTimeout(pedir, 500));
    const cambiar = app.switchChannel;
    app.switchChannel = function () { const r = cambiar.apply(this, arguments); setTimeout(pintar, 60); return r; };
    document.addEventListener('click', (e) => { if (e.target && e.target.closest && (e.target.closest('.profile-popup') || e.target.closest('#settings-modal') || e.target.closest('[data-action],[data-dm-uid]'))) setTimeout(() => { pintarPerfil(); pintarCuenta(); }, 120); }, true);
    pedir();
  })();
})();

// (puente-privados) Los mensajes privados de CV Chat para la consola de CV Hotel (cv-hotel web/src/app/consola.js).
// Es el mismo sistema de privados: lee con get-messages y descifra con las claves de este dispositivo
// (app._decryptMessages), cifra y manda con send-message como el panel flotante de Haven. Solo las conversaciones 1 a
// 1. Las solicitudes recibidas pendientes salen marcadas (solicitud: true) y se aceptan o rechazan desde aca; las
// rechazadas o vencidas no salen. Las conversaciones sin ningun mensaje tampoco (como en la lista del chat): el
// hotel escribe el primero con mandarA, que recien ahi abre la conversacion (y el servidor decide si es una
// solicitud, solicitudes.js). Todo sale como texto: el hotel lo pone con textContent.
// Si falta la clave de la otra persona o cambio, no manda en texto plano: pide hacerlo desde el chat.
(function () {
  'use strict';
  let intentos = 0;
  const app = () => window.app;
  const yo = () => { const a = app(); return a && a.user ? a.user.id : null; };
  const sol = () => window.puenteSolicitudes || null;
  const ocultas = () => { try { return sol() ? sol().ocultas() : new Set(); } catch { return new Set(); } };
  // Una solicitud recibida que espera respuesta / una enviada que todavia no aceptaron
  const solicitud = (code) => { try { const x = sol() && sol().recibida ? sol().recibida(code) : null; return !!(x && x.estado === 'pendiente' && !x.vencida); } catch { return false; } };
  const pendiente = (code) => { try { return !!(sol() && sol().enviada && sol().enviada(code)); } catch { return false; } };
  // Todas las conversaciones 1 a 1 (para buscar y escribir) y las que se muestran en la lista
  const todas = () => {
    const a = app(); if (!a || !Array.isArray(a.channels)) return [];
    const u = yo();
    return a.channels.filter((c) => c && c.is_dm && !c.is_group && c.dm_target && !c.is_self_dm && c.dm_target.id !== u);
  };
  const vacios = new Set();   // sin ningun mensaje (el servidor: puente-dm-recientes, leidos.js)
  let vaciosT = 0;
  const dms = () => { const o = ocultas(); return todas().filter((c) => (!o.has(c.code) || solicitud(c.code)) && !vacios.has(c.code)); };
  const dm = (code) => todas().find((c) => c.code === code) || null;
  const nombre = (c) => String(c.dm_target.displayName || c.dm_target.display_name || c.dm_target.username || 'Alguien');
  const fecha = (v) => {
    if (typeof v === 'number') return v;
    const s = String(v || '');
    const n = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
    return isFinite(n) ? n : Date.now();
  };
  // Lo que se muestra de un mensaje, en texto
  function texto(m) {
    let s = String((m && m.content) || '').trim();
    if (s.startsWith('spoiler-img:')) s = s.slice(12);
    if (/^e2e-img:/i.test(s) || /^\/uploads\/\S+\.(png|jpe?g|gif|webp|svg)$/i.test(s)) return '[imagen]';
    if (/^e2e-file:/.test(s)) {
      try { const f = JSON.parse(s.slice(9)); const n = String(f.name || ''); return /^voice[-_]|\.(webm|ogg)$/i.test(n) ? '[mensaje de voz]' : '[archivo: ' + (n || 'archivo').slice(0, 60) + ']'; } catch { return '[archivo]'; }
    }
    if (/^\/uploads\//.test(s)) return '[archivo]';
    if (!s && m && m.poll_data) return '[encuesta]';
    return s.length > 2000 ? s.slice(0, 2000) + '…' : s;
  }
  const forma = (m) => ({ id: m.id, mio: m.user_id === yo(), texto: texto(m), t: fecha(m.created_at) });
  const ultimos = new Map();   // code -> { texto, t, mio, id }
  const anotar = (code, m) => { const x = forma(m); const a = ultimos.get(code); if (!a || (a.id || 0) <= x.id) ultimos.set(code, { texto: x.texto, t: x.t, mio: x.mio, id: x.id }); };

  function conectado() {
    const s = app() && app().socket;
    if (!s) return Promise.resolve(false);
    if (s.connected) return Promise.resolve(true);
    return new Promise((res) => { const t = setTimeout(() => { s.off('connect', ok); res(false); }, 15000); const ok = () => { clearTimeout(t); s.off('connect', ok); res(true); }; s.on('connect', ok); });
  }
  // Los ultimos mensajes de una conversacion, descifrados (una copia: Haven descifra los suyos por su lado)
  async function traer(code, cuantos) {
    const a = app(), ch = dm(code);
    if (!a || !ch || !(await conectado())) return null;
    if (a._dmPublicKeys && !a._dmPublicKeys[ch.dm_target.id] && a._fetchDMPartnerKey) { try { await a._fetchDMPartnerKey(ch); } catch { /* sin clave: se ve "no se pudo descifrar" */ } }
    const crudo = await new Promise((res) => {
      const s = a.socket; let t = null;
      const on = (d) => { if (!d || d.channelCode !== code || d.around || d.before || d.after) return; s.off('message-history', on); clearTimeout(t); res(Array.isArray(d.messages) ? JSON.parse(JSON.stringify(d.messages)) : []); };
      s.on('message-history', on);
      t = setTimeout(() => { s.off('message-history', on); res(null); }, 8000);
      // (si es el canal abierto en el chat, se pide como lo pide Haven: le llega lo mismo)
      s.emit('get-messages', a.currentChannel === code ? { code } : { code, limit: cuantos });
    });
    if (!crudo) return null;
    const l = crudo.filter((m) => m && m.type !== 'notice' && !m.thread_id).sort((x, y) => x.id - y.id).slice(-cuantos);
    try { await a._decryptMessages(l, code); } catch { /* quedan como vinieron */ }
    return l;
  }
  function pedirVacios() {
    const a = app();
    if (!a || !a.socket || !a.socket.connected) return Promise.resolve();
    return new Promise((res) => {
      const t = setTimeout(res, 5000);
      a.socket.emit('puente-dm-recientes', {}, (r) => {
        clearTimeout(t);
        if (r && Array.isArray(r.vacios)) { vacios.clear(); r.vacios.forEach((c) => { if (!ultimos.has(c)) vacios.add(c); }); vaciosT = Date.now(); }
        res();
      });
    });
  }
  let previas = 0;
  async function conversaciones() {
    const a = app(); if (!a) return [];
    if (Date.now() - vaciosT > 60000) await pedirVacios();
    const l = dms().slice().sort((x, y) => (y.last_activity || 0) - (x.last_activity || 0));
    // El ultimo mensaje de las mas nuevas, de a poco (despues se mantiene con lo que llega)
    if (Date.now() - previas > 60000) {
      previas = Date.now();
      const faltan = l.slice(0, 15).filter((c) => !ultimos.has(c.code));
      for (let i = 0; i < faltan.length; i += 5) {
        await Promise.all(faltan.slice(i, i + 5).map(async (c) => { const m = await traer(c.code, 1); if (m && m.length) anotar(c.code, m[m.length - 1]); }));
      }
    }
    return l.map((c) => {
      const u = ultimos.get(c.code);
      const x = { id: c.code, u: c.dm_target.id, nombre: nombre(c), ultimo: u ? { texto: u.texto, t: u.t, mio: u.mio } : null, sinLeer: Number((a.unreadCounts || {})[c.code]) || 0 };
      if (solicitud(c.code)) x.solicitud = true;
      else if (pendiente(c.code)) x.pendiente = true;
      return x;
    });
  }
  async function mensajes(code) {
    const l = await traer(String(code), 50);
    if (!l) throw new Error('no se pudo');
    if (l.length) anotar(String(code), l[l.length - 1]);
    return l.map(forma);
  }
  async function mandar(code, txt) {
    const a = app(), ch = dm(String(code));
    const contenido = String(txt == null ? '' : txt).trim();
    if (!a || !ch) return { error: 'No se encontró la conversación.' };
    if (!contenido) return { error: 'Escribí algo.' };
    if (contenido.length > 1000) return { error: 'Es muy largo (hasta 1000 letras).' };
    if (!(await conectado())) return { error: 'Sin conexión.' };
    // La clave de la otra persona: si no esta o cambio, no sale en texto plano (eso se decide en el chat)
    let partner = a._getE2EPartnerFor ? a._getE2EPartnerFor(ch.code) : null;
    if (!partner && a.e2e && a.e2e.ready) {
      try { const jwk = await a.e2e.requestPartnerKey(a.socket, ch.dm_target.id); if (jwk) { a._dmPublicKeys[ch.dm_target.id] = jwk; partner = a._getE2EPartnerFor(ch.code); } } catch { /* sin clave */ }
    }
    if (!partner || typeof a._e2eEncryptText !== 'function') return { error: 'No se puede cifrar este mensaje desde acá. Mandalo desde el chat.' };
    if (a._e2ePinCheck && a._e2ePinCheck(ch.dm_target.id, partner.publicKeyJwk) === 'changed') return { error: 'La clave de ' + nombre(ch) + ' cambió. Revisalo en el chat antes de mandar.' };
    let cifrado;
    try { cifrado = await a._e2eEncryptText(partner, contenido); } catch { return { error: 'No se pudo cifrar el mensaje.' }; }
    const s = a.socket;
    return new Promise((res) => {
      let t = null;
      const fin = (r) => { s.off('new-message', on); s.off('error-msg', mal); clearTimeout(t); res(r); };
      const on = (d) => {
        if (!d || d.channelCode !== ch.code || !d.message || d.message.user_id !== yo()) return;
        const m = { id: d.message.id, mio: true, texto: texto({ content: contenido }), t: fecha(d.message.created_at) };
        vacios.delete(ch.code);
        anotar(ch.code, { id: m.id, user_id: yo(), content: contenido, created_at: d.message.created_at });
        fin({ ok: true, mensaje: m });
      };
      const mal = (e) => fin({ error: typeof e === 'string' && e.length < 200 ? e : 'No se pudo mandar.' });
      s.on('new-message', on); s.on('error-msg', mal);
      t = setTimeout(() => fin({ error: 'No hubo respuesta: fijate en el chat si salió.' }), 10000);
      s.emit('send-message', { code: ch.code, content: cifrado, encrypted: true });
    });
  }
  // con(u): la conversacion con esa persona (la abre si no existe). con(u, { crear: false }): { id: null } si no existe
  async function con(u, op) {
    const a = app(), id = Number(u);
    if (!a || !Number.isInteger(id) || id <= 0 || id === yo()) return { error: 'No se puede.' };
    const ya = todas().find((c) => c.dm_target.id === id);
    if (ya) return { id: ya.code };
    if (op && op.crear === false) return { id: null };
    if (!(await conectado())) return { error: 'Sin conexión.' };
    return new Promise((res) => {
      const s = a.socket; let t = null, vuelta = null;
      // (el chat, al abrirse una conversacion, la pone en pantalla: esta no, se escribe desde el hotel)
      const antes = a._openDMPiP;
      const callada = function (code) { const c = (this.channels || []).find((x) => x && x.code === code); if (c && c.dm_target && c.dm_target.id === id) return; return antes.apply(this, arguments); };
      if (typeof antes === 'function') a._openDMPiP = callada;
      const fin = (r) => { s.off('dm-opened', on); clearTimeout(t); clearInterval(vuelta); setTimeout(() => { if (a._openDMPiP === callada) a._openDMPiP = antes; }, 1500); res(r); };
      const buscar = () => { const c = todas().find((x) => x.dm_target.id === id); if (c) fin({ id: c.code }); };
      const on = () => setTimeout(buscar, 300);
      s.on('dm-opened', on);
      vuelta = setInterval(buscar, 500);
      t = setTimeout(() => { const c = todas().find((x) => x.dm_target.id === id); fin(c ? { id: c.code } : { error: 'No se pudo abrir la conversación.' }); }, 8000);
      s.emit('start-dm', { targetUserId: id });
    });
  }
  // El primer mensaje a alguien: recien ahi se abre la conversacion (si no sale, queda fuera de la lista)
  async function mandarA(u, txt) {
    const id = Number(u), contenido = String(txt == null ? '' : txt).trim();
    if (!Number.isInteger(id) || id <= 0 || id === yo()) return { error: 'No se puede.' };
    if (!contenido) return { error: 'Escribí algo.' };
    if (contenido.length > 1000) return { error: 'Es muy largo (hasta 1000 letras).' };
    try { if (sol() && sol().bloqueados && sol().bloqueados().includes(id)) return { error: 'Bloqueaste a esta persona. Para escribirle, desbloqueala desde su perfil en el chat.' }; } catch { /* sigue */ }
    const ya = todas().find((c) => c.dm_target.id === id);
    const c = ya ? { id: ya.code } : await con(id);
    if (!c || !c.id) return { error: (c && c.error) || 'No se pudo abrir la conversación.' };
    const r = await mandar(c.id, contenido);
    if (r.error) { if (!ya || vacios.has(c.id)) { vacios.add(c.id); avisar({ tipo: 'lista' }); } return r; }
    return { ok: true, id: c.id, mensaje: r.mensaje };
  }
  async function responder(code, accion) {
    if (!solicitud(String(code))) return { error: 'Esa solicitud ya no está.' };
    if (!sol() || typeof sol().responder !== 'function') return { error: 'No se pudo.' };
    const r = await sol().responder(String(code), accion);
    avisar({ tipo: 'lista' });
    return r;
  }
  const aceptar = (code) => responder(code, 'aceptar');
  const rechazar = (code) => responder(code, 'rechazar');
  function leido(code) {
    const a = app(), ch = dm(String(code));
    if (!a || !ch) return;
    const u = ultimos.get(ch.code), mid = Math.max(Number(ch.latestMessageId) || 0, (u && u.id) || 0);
    if (!mid) return;
    try { a.socket.emit('mark-read', { code: ch.code, messageId: mid }); } catch { return; }
    if (a.unreadCounts) a.unreadCounts[ch.code] = 0;
    try { a._updateBadge && a._updateBadge(ch.code); } catch { /* sigue */ }
    try { a._renderChannels && a._renderChannels(); } catch { /* sigue */ }
    avisar({ tipo: 'lista' });
  }
  const oyentes = new Set();
  function avisar(ev) { for (const f of oyentes) { try { f(ev); } catch (err) { console.warn('[puente] privados:', err); } } }
  function escuchar(fn) { if (typeof fn !== 'function') return () => {}; oyentes.add(fn); return () => { oyentes.delete(fn); }; }

  const privados = { conversaciones, mensajes, mandar, mandarA, con, leido, escuchar, aceptar, rechazar };
  (function enganchar() {
    const a = app();
    if (!a || !a.socket || !Array.isArray(a.channels) || !window.puenteJuegos || typeof a._decryptMessages !== 'function') { if (++intentos < 120) setTimeout(enganchar, 1000); return; }
    window.puenteJuegos.privados = privados;
    const s = a.socket;
    s.on('new-message', (d) => {
      if (!d || !d.message || d.message.thread_id || !dm(d.channelCode)) return;
      const code = d.channelCode;
      vacios.delete(code);
      if (!oyentes.size) { ultimos.delete(code); previas = 0; return; } // (se vuelve a pedir la proxima vez)
      // (una copia sin descifrar, antes de que Haven toque la suya)
      const m = JSON.parse(JSON.stringify(d.message));
      Promise.resolve().then(() => a._decryptMessages([m], code)).catch(() => {}).then(() => {
        anotar(code, m);
        avisar({ tipo: 'mensaje', id: code, mensaje: forma(m) });
        setTimeout(() => avisar({ tipo: 'lista' }), 300);
      });
    });
    document.addEventListener('puente-solicitudes', () => avisar({ tipo: 'lista' }));
    // (una conversacion nueva todavia no esta en la lista de vacias: se vuelve a pedir)
    for (const ev of ['dm-opened', 'channel-deleted', 'channels-list']) s.on(ev, () => { vaciosT = 0; setTimeout(() => avisar({ tipo: 'lista' }), 400); });
    // Si el hotel ya estaba abierto, que sepa que esta
    document.querySelectorAll('iframe').forEach((f) => { try { f.contentWindow.dispatchEvent(new Event('puente:privados')); } catch { /* otro origen */ } });
  })();
})();

// El primer dia de alguien nuevo (primer-dia.js; plan de diciembre, fila 21; el dueño eligio sin saludo del bot): la
// primera vez que entra con la cuenta recien hecha y el email confirmado, lo lleva al canal con mas movimiento de la
// ultima hora y le muestra una invitacion a jugar una partida. Espera a que no haya otra ventana abierta (el cartel
// del email, la Guia, el aviso de las notificaciones). Una sola vez por cuenta (el servidor lo anota).
(function () {
  'use strict';
  if (window.name === 'cv-ventana') return;
  const token = () => { try { return localStorage.getItem('haven_token') || ''; } catch { return ''; } };
  try { if (JSON.parse(atob(token().split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).isGuest === true) return; } catch { return; }
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const api = (p, post) => fetch('/puente/api/primer-dia' + p, { method: post ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token() }, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null));
  const tapado = () => [...document.querySelectorAll('.modal-overlay, .puente-hoja-fondo')].some((m) => m.offsetParent !== null && getComputedStyle(m).display !== 'none');
  let vueltas = 0;
  function probar() {
    const app = window.app;
    if (!app || typeof app.switchChannel !== 'function' || !Array.isArray(app.channels) || !app.channels.length || tapado()) { if (++vueltas < 900) setTimeout(probar, 2000); return; }
    api('').then((d) => {
      if (!d) return;
      if (d.esperar) { if (++vueltas < 900) setTimeout(probar, 15000); return; }
      if (d.nuevo) mostrar(app, d);
    }).catch(() => { /* sin red: la proxima vez que entre */ });
  }
  function mostrar(app, d) {
    const mios = new Map(app.channels.filter((c) => c && !c.is_dm && !c.is_group).map((c) => [String(c.code), c]));
    const code = (d.canales || []).map(String).find((c) => mios.has(c)), canal = code ? mios.get(code) : null;
    if (canal && String(app.currentChannel) !== code) app.switchChannel(code);
    api('/visto', true).catch(() => {});
    const nombre = (app.user && (app.user.displayName || app.user.username)) || '';
    const t = el('div', 'puente-primer-dia');
    t.setAttribute('role', 'status');
    const x = el('button', 'puente-pd-x', '✕'); x.type = 'button'; x.title = 'Cerrar'; x.addEventListener('click', () => t.remove());
    t.append(x, el('b', 'puente-pd-titulo', `👋 ¡Hola${nombre ? ', ' + nombre : ''}!`));
    t.append(el('p', 'puente-pd-texto', canal ? `Te trajimos a #${canal.name}, donde hay gente charlando ahora. Escribí cuando quieras.` : 'Escribí cuando quieras: acá se charla de todo.'));
    t.append(el('p', 'puente-pd-texto', '¿Jugamos una partida? Armá una mesa y les avisamos a los que quieren jugar.'));
    const fila = el('div', 'puente-pd-juegos');
    for (const [id, txt] of [['truco', '🃏 Truco'], ['pool', '🎱 Pool'], ['', 'Ver todos los juegos']]) {
      const a = el('a', 'puente-pd-btn' + (id ? '' : ' otro'), txt);
      a.href = '/app?juegos' + (id ? '=' + id : '');
      a.addEventListener('click', () => setTimeout(() => t.remove(), 0));
      fila.appendChild(a);
    }
    t.appendChild(fila);
    document.body.appendChild(t);
  }
  const css = el('style');
  css.textContent = `
    .puente-primer-dia { position: fixed; z-index: 9000; right: 16px; bottom: 88px; width: min(360px, calc(100vw - 32px)); box-sizing: border-box; padding: 14px 16px 12px; border-radius: 12px; background: #2b2d31; color: #dbdee1; border: 1px solid rgba(255, 255, 255, .06); box-shadow: 0 8px 28px rgba(0, 0, 0, .45); font-size: 14px; line-height: 1.4; }
    .puente-primer-dia .puente-pd-titulo { display: block; margin: 0 28px 6px 0; font-size: 16px; color: #f2f3f5; }
    .puente-primer-dia .puente-pd-texto { margin: 0 0 8px; color: #b5bac1; }
    .puente-primer-dia .puente-pd-x { position: absolute; top: 8px; right: 8px; width: 28px; height: 28px; border: 0; border-radius: 6px; background: transparent; color: #949ba4; font-size: 14px; cursor: pointer; }
    .puente-primer-dia .puente-pd-x:hover { background: rgba(255, 255, 255, .06); color: #dbdee1; }
    .puente-primer-dia .puente-pd-juegos { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 2px; }
    .puente-primer-dia .puente-pd-btn { padding: 7px 12px; border-radius: 8px; background: #5865f2; color: #fff; font-weight: 600; text-decoration: none; }
    .puente-primer-dia .puente-pd-btn.otro { background: #4e5058; }
    @media (max-width: 600px) { .puente-primer-dia { left: 12px; right: 12px; width: auto; bottom: 76px; } }
  `;
  document.head.appendChild(css);
  setTimeout(probar, 4000);
})();
