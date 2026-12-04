// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Celular: los paneles de canales (izquierda) y de miembros (derecha) siguen
// al dedo, como en la app de Discord. Se arrastra desde cualquier parte del
// chat: hacia la derecha abre los canales, hacia la izquierda los miembros; con
// un panel abierto, arrastrando al reves se cierra. Al soltar se abre o se
// cierra segun cuanto se arrastro o lo rapido del movimiento. Haven solo
// abria los paneles empezando desde el borde de la pantalla, y de golpe.
// No se activa sobre algo que se desplaza de costado (codigo, tablas), videos,
// el cuadro de escribir o los selectores de emojis y GIF.
cvTemprano('paneles-al-dedo', function () {
  const LOCK_PX = 10;     // movimiento minimo para decidir si es de costado o vertical
  const DECIDE_PX = 60;   // lo mismo que usa Haven al soltar
  const FLICK = 0.45;     // px/ms: un movimiento rapido alcanza aunque sea corto
  const SKIP = 'input, textarea, select, [contenteditable="true"], video, audio, pre, table, ' +
    '.gif-picker, .emoji-picker, .reaction-full-picker, .reaction-picker, [role="slider"]';
  let g = null; // gesto en curso

  const $ = (id) => document.getElementById(id);
  const left = () => document.querySelector('[data-haven-region="navigation-sidebar"]');
  // (el invitado no tiene panel de la derecha: sin canales no hay miembros que mostrar)
  const right = () => (document.documentElement.classList.contains('puente-invitado') ? null : document.querySelector('.right-sidebar'));

  function scrollsSideways(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (n.scrollWidth > n.clientWidth + 2) {
        const o = getComputedStyle(n).overflowX;
        if (o === 'auto' || o === 'scroll') return true;
      }
    }
    return false;
  }

  document.addEventListener('touchstart', (e) => {
    g = null;
    if (e.touches.length !== 1 || window.innerWidth > 768) return;
    const body = $('app-body');
    const target = e.target instanceof Element ? e.target : null;
    if (!body || !target || target.closest('.modal-overlay')) return;
    const t = e.touches[0];
    const base = { x: t.clientX, y: t.clientY, t: Date.now(), locked: false, dx: 0 };
    if (body.classList.contains('mobile-sidebar-open')) g = { ...base, mode: 'close', side: 'left' };
    else if (body.classList.contains('mobile-right-open')) g = { ...base, mode: 'close', side: 'right' };
    else if (target.closest('[data-haven-region="main"]') && !target.closest(SKIP) && !scrollsSideways(target)) g = { ...base, mode: 'open', side: null };
    // Dentro de un panel abierto, solo se cierra arrastrando sobre algo que no se desplaza de costado
    if (g && g.mode === 'close' && (target.closest(SKIP) || scrollsSideways(target))) g = null;
  }, { passive: true, capture: true });

  function place(dx) {
    const el = g.el, w = g.w;
    let x; // posicion del panel: 0 = abierto
    if (g.side === 'left') x = g.mode === 'open' ? Math.min(0, -w + Math.max(0, dx)) : Math.min(0, Math.max(-w, dx));
    else x = g.mode === 'open' ? Math.max(0, w + Math.min(0, dx)) : Math.max(0, Math.min(w, dx));
    el.style.transform = 'translateX(' + x + 'px)';
    g.overlay.style.opacity = String(Math.max(0, Math.min(1, 1 - Math.abs(x) / w)));
  }

  document.addEventListener('touchmove', (e) => {
    if (!g || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - g.x, dy = t.clientY - g.y;
    if (!g.locked) {
      if (Math.abs(dx) < LOCK_PX && Math.abs(dy) < LOCK_PX) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.2) { g = null; return; } // es un desplazamiento vertical
      if (g.mode === 'open') g.side = dx > 0 ? 'left' : 'right';
      // Cerrar: solo hacia afuera (izquierda para el panel izquierdo)
      if (g.mode === 'close' && ((g.side === 'left' && dx > 0) || (g.side === 'right' && dx < 0))) { g = null; return; }
      g.el = g.side === 'left' ? left() : right();
      g.overlay = $('mobile-overlay');
      if (!g.el || !g.overlay) { g = null; return; }
      g.w = g.el.getBoundingClientRect().width || window.innerWidth * 0.85;
      g.locked = true;
      g.x = t.clientX; // el panel arranca desde donde se decidio el gesto
      g.el.style.transition = 'none';
      g.overlay.classList.add('active');
    }
    if (e.cancelable) e.preventDefault(); // que el chat no se desplace mientras se arrastra
    g.dx = t.clientX - g.x;
    g.v = g.dx / Math.max(1, Date.now() - g.t);
    place(g.dx);
  }, { passive: false, capture: true });

  function finish(e) {
    if (!g) return;
    const s = g;
    g = null;
    if (!s.locked) return;
    // El gesto ya se resolvio aca: que Haven no lo procese tambien (si empezo
    // cerca de un borde, abriria el panel del otro lado)
    e.stopPropagation();
    const body = $('app-body');
    const dir = s.side === 'left' ? 1 : -1;             // sentido de "abrir"
    const moved = s.dx * (s.mode === 'open' ? dir : -dir); // cuanto se avanzo hacia la meta
    const fast = Math.abs(s.v || 0) > FLICK && moved > 0;
    const done = e.type !== 'touchcancel' && (moved >= DECIDE_PX || fast);
    const open = s.mode === 'open' ? done : !done;
    // Se sacan los estilos del arrastre y la clase deja el panel en su lugar, con la animacion de Haven
    s.el.style.transition = '';
    s.el.style.transform = '';
    s.overlay.style.opacity = '';
    const cls = s.side === 'left' ? 'mobile-sidebar-open' : 'mobile-right-open';
    body.classList.remove('mobile-sidebar-open', 'mobile-right-open');
    if (open) { body.classList.add(cls); s.overlay.classList.add('active'); }
    else s.overlay.classList.remove('active');
  }
  document.addEventListener('touchend', finish, { passive: true, capture: true });
  document.addEventListener('touchcancel', finish, { passive: true, capture: true });
});

// Pantallas tactiles: el menu de un mensaje (mantener apretado o el boton ⋯)
// como la hoja de la app de Discord: sube desde abajo, con una fila de
// reacciones rapidas (las que mas usas) y las opciones en filas grandes,
// agrupadas. Las opciones son las del menu de Haven (mismos permisos y mismas
// acciones); solo cambian el aspecto y el orden, y se agrega "Copiar texto".
// Se cierra tocando afuera o deslizando la hoja hacia abajo.
cvTemprano('menu-del-mensaje-tactil', function () {
  if (!matchMedia('(pointer: coarse)').matches) return;
  const GROUPS = [
    ['reply', 'thread', 'quote'],
    ['edit', 'copy-text', 'copy-link', 'puente-guardar', 'pin', 'unpin', 'puente-quitar-vista'],
    [], // el resto (proteger, mensaje oficial, etiquetas...)
    ['puente-denunciar', 'delete'],
  ];
  let quick = null; // reacciones rapidas [{ emoji, url? }]

  function loadQuick() {
    let token = null;
    try { token = localStorage.getItem('haven_token'); } catch { /* sin almacenamiento */ }
    if (!token) return;
    fetch('/puente/api/reacciones-frecuentes?n=5', { headers: { Authorization: 'Bearer ' + token } })
      .then(r => (r.ok ? r.json() : null)).then(d => { if (d && Array.isArray(d.emojis)) quick = d.emojis; }).catch(() => {});
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function hide(app) {
    document.getElementById('puente-sheet-backdrop')?.remove();
    if (app && typeof app._hideMessageContextMenu === 'function') app._hideMessageContextMenu();
  }

  function toggleReaction(app, msgEl, msgId, emoji) {
    const own = [...msgEl.querySelectorAll('.reaction-badge.own')].some(b => b.dataset.emoji === emoji);
    app.socket.emit(own ? 'remove-reaction' : 'add-reaction', { messageId: msgId, emoji });
  }

  const SPANISH = {
    'Thread': 'Hilo', 'Mark as official': 'Marcar como oficial', 'Unmark as official': 'Quitar de oficial',
    'Remove official': 'Quitar de oficial', 'Edit tags': 'Editar etiquetas',
  };

  function toSheet(app, msgEl) {
    const menu = document.getElementById('message-context-menu');
    if (!menu || menu.classList.contains('puente-sheet')) return;
    const msgId = parseInt(msgEl.dataset.msgId, 10);
    menu.classList.add('puente-sheet');
    haptic();
    menu.style.left = ''; menu.style.top = '';

    const buttons = [...menu.querySelectorAll('button[data-action]')];
    const reactBtn = buttons.find(b => b.dataset.action === 'react');
    menu.textContent = '';

    // Icono (el emoji del texto de Haven) y nombre, separados para alinearlos
    for (const b of buttons) {
      const first = b.firstChild;
      if (first && first.nodeType === 3 && first.nodeValue.trim()) {
        b.replaceChild(el('span', 'puente-sheet-icon', first.nodeValue.trim()), first);
      }
      // Los que Haven no tiene traducidos
      const walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const es = SPANISH[n.nodeValue.trim()];
        if (es) n.nodeValue = n.nodeValue.replace(n.nodeValue.trim(), es);
      }
    }

    menu.appendChild(el('div', 'puente-sheet-handle'));

    // Fila de reacciones rapidas, como en Discord: 5 frecuentes y una carita gris
    // que abre el selector completo, 6 cuadrados iguales
    const row = el('div', 'puente-sheet-reactions');
    for (const q of (quick || []).slice(0, 5)) {
      const b = el('button', 'puente-sheet-react');
      b.type = 'button';
      b.title = q.emoji;
      if (q.url) { const img = el('img'); img.src = q.url; img.alt = q.emoji; b.appendChild(img); }
      else b.textContent = q.emoji;
      b.addEventListener('click', (ev) => { ev.stopPropagation(); toggleReaction(app, msgEl, msgId, q.emoji); hide(app); });
      row.appendChild(b);
    }
    if (reactBtn) {
      // Dibujada (no un emoji de texto: con la fuente de emojis salia amarilla y parecia una reaccion mas)
      const more = el('button', 'puente-sheet-react puente-sheet-react-more');
      more.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor"/>' +
        '<circle cx="8.3" cy="9.6" r="1.6" fill="#333237"/><circle cx="15.7" cy="9.6" r="1.6" fill="#333237"/>' +
        '<path d="M7 14.2c1.1 1.9 2.9 3 5 3s3.9-1.1 5-3" fill="none" stroke="#333237" stroke-width="1.8" stroke-linecap="round"/></svg>';
      more.type = 'button';
      more.dataset.action = 'react'; // la accion de Haven: abre el selector de emojis
      more.setAttribute('aria-label', reactBtn.textContent.trim());
      row.appendChild(more);
    }
    if (row.children.length) menu.appendChild(row);

    // "Copiar texto", como en Discord
    // sin las lineas que son solo una imagen o un archivo subido (/uploads/...): eso no es texto
    const raw = String(msgEl.dataset.rawContent || '').split('\n').filter(l => !/^\s*(\S*\/uploads\/\S+|\[file:[^\]]*\]\([^)]*\))\s*$/.test(l)).join('\n').trim();
    if (raw) {
      const copy = el('button', 'channel-ctx-item');
      copy.type = 'button';
      copy.dataset.puenteAction = 'copy-text';
      copy.append(el('span', 'puente-sheet-icon', '📋'), el('span', '', 'Copiar texto'));
      copy.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const done = () => { if (app._showToast) app._showToast('Texto copiado', 'success'); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(raw).then(done, () => {});
        hide(app);
      });
      buttons.push(copy);
    }

    // "Copiar enlace del mensaje", en todos los canales (el de Haven, solo en los publicos)
    if (window.puenteEnlaces) {
      for (let i = buttons.length - 1; i >= 0; i--) if (buttons[i].dataset.action === 'copy-link') buttons.splice(i, 1);
      const lk = el('button', 'channel-ctx-item');
      lk.type = 'button';
      lk.dataset.puenteAction = 'copy-link';
      lk.append(el('span', 'puente-sheet-icon', '🔗'), el('span', '', 'Copiar enlace del mensaje'));
      lk.addEventListener('click', (ev) => { ev.stopPropagation(); window.puenteEnlaces.copiar(app, msgEl); hide(app); });
      buttons.push(lk);
    }

    // Publicar en el foro: un tema nuevo con este mensaje citado
    if (window.puenteForo && window.puenteForo.puedeCitar && window.puenteForo.puedeCitar(app, msgEl)) {
      const fo = el('button', 'channel-ctx-item');
      fo.type = 'button';
      fo.dataset.puenteAction = 'puente-foro';
      fo.append(el('span', 'puente-sheet-icon', '📝'), el('span', '', 'Publicar en el foro'));
      fo.addEventListener('click', (ev) => { ev.stopPropagation(); hide(app); window.puenteForo.citar(app, msgEl); });
      buttons.push(fo);
    }
    // Denunciar (no en los mensajes propios)
    if (window.puenteDenunciar && !window.puenteDenunciar.propio(app, msgEl)) {
      const den = el('button', 'channel-ctx-item');
      den.type = 'button';
      den.dataset.puenteAction = 'puente-denunciar';
      den.append(el('span', 'puente-sheet-icon', '🚩'), el('span', '', 'Denunciar mensaje'));
      den.addEventListener('click', (ev) => { ev.stopPropagation(); hide(app); window.puenteDenunciar.abrir(app, msgEl); });
      buttons.push(den);
    }

    // Guardar (como el marcador de X) o quitar de guardados
    if (window.puenteGuardados && msgId) {
      const g = el('button', 'channel-ctx-item');
      g.type = 'button';
      g.dataset.puenteAction = 'puente-guardar';
      g.append(el('span', 'puente-sheet-icon', '🔖'), el('span', '', window.puenteGuardados.es(msgId) ? 'Quitar de guardados' : 'Guardar mensaje'));
      g.addEventListener('click', (ev) => { ev.stopPropagation(); hide(app); window.puenteGuardados.alternar(msgId); });
      buttons.push(g);
    }

    // Quitar la vista previa (la de un enlace o la tarjeta de una cotizacion), como la ✕ de la PC: quien
    // escribio el mensaje o un admin; pregunta antes y queda solo el texto, para todos
    if (window.puenteQuitarVista && window.puenteQuitarVista.puede(app, msgEl)) {
      const qv = el('button', 'channel-ctx-item');
      qv.type = 'button';
      qv.dataset.puenteAction = 'puente-quitar-vista';
      qv.append(el('span', 'puente-sheet-icon', '🧹'), el('span', '', 'Quitar la vista previa'));
      qv.addEventListener('click', (ev) => { ev.stopPropagation(); hide(app); window.puenteQuitarVista.pedir(msgEl); });
      buttons.push(qv);
    }

    const actionOf = (b) => b.dataset.action || b.dataset.puenteAction;
    const groupOf = (b) => {
      const i = GROUPS.findIndex(g => g.includes(actionOf(b)));
      return i < 0 ? 2 : i;
    };
    GROUPS.forEach((g, gi) => {
      const items = buttons.filter(b => b !== reactBtn && groupOf(b) === gi)
        .sort((x, y) => g.indexOf(actionOf(x)) - g.indexOf(actionOf(y)));
      if (!items.length) return;
      const box = el('div', 'puente-sheet-group');
      items.forEach(b => box.appendChild(b));
      menu.appendChild(box);
    });

    if (!document.getElementById('puente-sheet-backdrop')) {
      const back = el('div');
      back.id = 'puente-sheet-backdrop';
      back.addEventListener('click', () => hide(app));
      document.body.appendChild(back);
    }

    // Manija: hacia arriba se agranda del todo, hacia abajo se cierra
    sheetDrag(menu, { close: () => hide(app), snap: true });
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._showMessageContextMenu !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    loadQuick();
    setInterval(loadQuick, 10 * 60 * 1000);
    const show = app._showMessageContextMenu;
    app._showMessageContextMenu = function (e, msgEl, ...rest) {
      const r = show.call(this, e, msgEl, ...rest);
      try { toSheet(this, msgEl); } catch (err) { console.warn('[puente] hoja del mensaje:', err); }
      return r;
    };
    const hideOrig = app._hideMessageContextMenu;
    if (typeof hideOrig === 'function') {
      app._hideMessageContextMenu = function (...a) {
        const b = document.getElementById('puente-sheet-backdrop');
        if (b) b.remove();
        if (typeof this._hideImageContextMenu === 'function') this._hideImageContextMenu();
        return hideOrig.apply(this, a);
      };
    }
    // Mantener apretada una imagen de un mensaje: como en Discord, el mismo menu del
    // mensaje (reacciones, responder...), con las opciones de la imagen al final
    // ("Guardar imagen", "Copiar imagen"...), en vez del menucito aparte de Haven.
    // Las opciones son las de Haven: su menu se arma escondido y cada boton lo usa.
    const IMG_LABELS = {
      view: ['🔍', 'Ver imagen'], save: ['💾', 'Guardar imagen'], copy: ['📋', 'Copiar imagen'],
      open: ['🔗', 'Abrir en el navegador'], 'edit-tags': ['🏷️', 'Editar etiquetas'], hide: ['🙈', 'Ocultar imagen'],
    };
    const showImg = app._showImageContextMenu;
    if (typeof showImg === 'function') {
      app._showImageContextMenu = function (e, src, opts = {}, ...rest) {
        const img = opts && opts.sourceImg;
        const msgEl = img && !opts.viewImage && img.closest('#messages .message[data-msg-id], #messages .message-compact[data-msg-id], #thread-panel [data-msg-id]');
        if (!msgEl) return showImg.call(this, e, src, opts, ...rest);
        this._showMessageContextMenu(e, msgEl);
        const sheet = document.getElementById('message-context-menu');
        if (!sheet || !sheet.classList.contains('puente-sheet')) return showImg.call(this, e, src, opts, ...rest);
        const r = showImg.call(this, e, src, opts, ...rest);
        const hidden = document.getElementById('image-context-menu');
        if (!hidden) return r;
        hidden.style.display = 'none';
        const group = el('div', 'puente-sheet-group puente-sheet-imagen');
        for (const b of hidden.querySelectorAll('button[data-action]')) {
          if (b.dataset.action === 'edit-tags' && sheet.querySelector('[data-action="edit-tags"]')) continue; // ya esta en el menu del mensaje
          const [icon, label] = IMG_LABELS[b.dataset.action] || ['', b.textContent.trim()];
          const it = el('button', 'channel-ctx-item');
          it.type = 'button';
          it.append(el('span', 'puente-sheet-icon', icon), el('span', '', label));
          it.addEventListener('click', (ev) => { ev.stopPropagation(); b.click(); hide(this); });
          group.appendChild(it);
        }
        if (group.children.length) {
          // Antes de "Eliminar", como Discord
          const groups = [...sheet.querySelectorAll(':scope > .puente-sheet-group')];
          const last = groups[groups.length - 1];
          if (last && last.querySelector('[data-action="delete"]')) sheet.insertBefore(group, last); else sheet.appendChild(group);
        }
        return r;
      };
    }
    // El boton ⋯ de cada mensaje abre la misma hoja (en vez de la barrita de iconos)
    document.addEventListener('click', (e) => {
      const dots = e.target instanceof Element && e.target.closest('.msg-dots-btn');
      if (!dots) return;
      const msgEl = dots.closest('.message, .message-compact');
      if (!msgEl || !msgEl.dataset.msgId) return;
      e.stopPropagation(); e.preventDefault();
      const r = dots.getBoundingClientRect();
      app._showMessageContextMenu({ clientX: r.left, clientY: r.top, preventDefault() {}, target: dots }, msgEl);
    }, true);
  })();
});

// Pantallas tactiles: mantener apretado un mensaje abre su menu un poco antes,
// como en Discord (350 ms). El navegador lo detecta recien a ~500 ms; aca se
// adelanta mandando ese mismo "contextmenu" (asi va por los mismos caminos: el
// menu del mensaje, el de una imagen, el de la persona, quien reacciono), y el
// del navegador que llega despues, y el toque al soltar, se ignoran.
cvTemprano('apretar-mensaje', function () {
  if (!matchMedia('(pointer: coarse)').matches) return;
  const DELAY = 350, SLOP = 10;
  const LISTS = '#messages, #thread-messages, #dm-pip-messages';
  let timer = null, start = null, fired = false, until = 0;
  const cancel = () => { clearTimeout(timer); timer = null; };
  document.addEventListener('touchstart', (e) => {
    cancel(); fired = false;
    if (e.touches.length !== 1) return;
    const target = e.target instanceof Element ? e.target : null;
    if (!target || !target.closest(LISTS) || !target.closest('.message, .message-compact')) return;
    if (target.closest('textarea, input, [contenteditable="true"], video, audio')) return;
    const t = e.touches[0];
    start = { x: t.clientX, y: t.clientY };
    timer = setTimeout(() => {
      timer = null;
      if (!target.isConnected) return;
      fired = true; until = Date.now() + 1500;
      target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: start.x, clientY: start.y, button: 2 }));
    }, DELAY);
  }, { passive: true, capture: true });
  document.addEventListener('touchmove', (e) => {
    if (!timer || !start) return;
    const t = e.touches[0];
    if (Math.abs(t.clientX - start.x) > SLOP || Math.abs(t.clientY - start.y) > SLOP) cancel();
  }, { passive: true, capture: true });
  document.addEventListener('scroll', cancel, { passive: true, capture: true });
  document.addEventListener('touchcancel', cancel, { passive: true, capture: true });
  document.addEventListener('touchend', (e) => {
    cancel();
    // Soltar despues de abrir el menu: que no sea un toque (cerraria la hoja recien abierta)
    if (fired && e.cancelable) e.preventDefault();
    fired = false;
  }, { passive: false, capture: true });
  // El del navegador, que llega despues con el dedo todavia apoyado: ya se abrio el menu
  document.addEventListener('contextmenu', (e) => {
    if (e.isTrusted && fired && Date.now() < until) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  // Y con el dedo todavia apoyado, el navegador seleccionaba la palabra que quedaba
  // debajo (en el menu recien abierto): ahi no se selecciona nada
  document.addEventListener('selectstart', (e) => { if (fired) e.preventDefault(); }, true);
  document.addEventListener('selectionchange', () => {
    if (!fired) return;
    const sel = getSelection();
    if (sel && !sel.isCollapsed) sel.removeAllRanges();
  });
});

// Pantallas tactiles: elegir una reaccion como en la app de Discord. En vez de
// la barrita de Haven (8 emojis y un "..." que abre un panel chico), una hoja
// que sube desde abajo con buscador, "Usados frecuentemente", los emojis del
// servidor y todas las categorias, con una barra abajo para saltar entre ellas.
// Tocar un emoji reacciona (o saca la reaccion si ya estaba) y cierra.
cvTemprano('reacciones-tactil', function () {
  if (!matchMedia('(pointer: coarse)').matches) return;
  const tr = (key, fallback) => {
    try { const v = typeof t === 'function' ? t(key) : null; return v && v !== key ? v : fallback; } catch { return fallback; }
  };
  let frequent = null;

  function loadFrequent() {
    let token = null;
    try { token = localStorage.getItem('haven_token'); } catch { /* sin almacenamiento */ }
    if (!token) return;
    fetch('/puente/api/reacciones-frecuentes?n=24', { headers: { Authorization: 'Bearer ' + token } })
      .then(r => (r.ok ? r.json() : null)).then(d => { if (d && Array.isArray(d.emojis)) frequent = d.emojis; }).catch(() => {});
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function close() {
    document.getElementById('puente-react-picker')?.remove();
    document.getElementById('puente-react-backdrop')?.remove();
  }

  function open(app, msgEl, msgId) {
    close();
    const root = msgEl && msgEl.closest('#dm-pip-messages, #messages, #thread-messages');
    const code = root && root.id === 'dm-pip-messages' ? app._activeDMPip : app.currentChannel;
    if (app._channelAllowsReactions && !app._channelAllowsReactions(code)) {
      if (app._showToast) app._showToast(tr('channel_functions.reactions_disabled', 'Las reacciones están desactivadas en este canal'), 'info');
      return;
    }
    const react = (emoji) => {
      const own = [...msgEl.querySelectorAll('.reaction-badge.own')].some(b => b.dataset.emoji === emoji);
      app.socket.emit(own ? 'remove-reaction' : 'add-reaction', { messageId: msgId, emoji });
      close();
    };
    const tone = (e) => (typeof app._toneEmoji === 'function' ? app._toneEmoji(e) : e);
    const named = (e) => {
      const m = typeof e === 'string' && /^:([a-zA-Z0-9_-]+):$/.exec(e);
      return m && typeof app._findNamedEmoji === 'function' ? app._findNamedEmoji(m[1]) : null;
    };

    const back = el('div');
    back.id = 'puente-react-backdrop';
    back.addEventListener('click', close);
    const sheet = el('div', 'puente-react-picker');
    sheet.id = 'puente-react-picker';
    sheet.appendChild(el('div', 'puente-sheet-handle'));
    const search = el('input', 'puente-react-search');
    search.type = 'search';
    search.placeholder = tr('reactions.search_placeholder', 'Buscar emojis...');
    sheet.appendChild(search);
    const body = el('div', 'puente-react-body');
    const tabs = el('div', 'puente-react-tabs');
    sheet.append(body, tabs);

    // Secciones: [{ id, title, tab (texto o url), items: [{ value, url?, label }] }]
    const sections = [];
    if (frequent && frequent.length) {
      sections.push({ id: 'freq', title: tr('emoji.frequent', 'Usados frecuentemente'), tab: '🕒',
        items: frequent.map(f => ({ value: f.emoji, url: f.url, label: f.emoji })) });
    }
    if (Array.isArray(app.customEmojis) && app.customEmojis.length) {
      const server = (app.serverSettings && app.serverSettings.server_name) || tr('emoji.categories.custom', 'Personalizado');
      sections.push({ id: 'custom', title: server, tab: { url: '/puente/icono-192.png' },
        items: app.customEmojis.map(ce => ({ value: `:${ce.name}:`, url: ce.url, label: ce.name })) });
    }
    for (const [cat, list] of Object.entries(app.emojiCategories || {})) {
      if (!Array.isArray(list) || !list.length) continue;
      const items = list.map(e => {
        const n = named(e);
        return n ? { value: e, url: n.url, label: e } : { value: tone(e), label: (app.emojiNames && app.emojiNames[e]) || '', raw: e };
      });
      const first = items[0];
      sections.push({ id: 'cat-' + cat, title: tr('emoji.categories.' + cat.toLowerCase(), cat), tab: first.url ? { url: first.url } : first.value, items });
    }

    const button = (it) => {
      const b = el('button', 'puente-react-btn');
      b.type = 'button';
      b.title = it.label || it.value;
      if (it.url) { const img = el('img'); img.src = it.url; img.alt = it.value; img.loading = 'lazy'; b.appendChild(img); }
      else b.textContent = it.value;
      b.addEventListener('click', () => react(it.value));
      return b;
    };

    function render(filter) {
      body.textContent = '';
      const q = (filter || '').trim().toLowerCase();
      for (const s of sections) {
        if (q && s.id === 'freq') continue;
        // Por el nombre que se ve, y ademas con la busqueda de Haven: desde la 4.31 _emojiSearchScore (palabras clave,
        // jerga, el emoji mismo); antes _emojiSearchMatch
        const items = q ? s.items.filter(it => {
          if (String(it.label || it.value).toLowerCase().includes(q)) return true;
          if (!it.raw) return false;
          if (typeof app._emojiSearchScore === 'function') return app._emojiSearchScore(it.raw, q) >= 0;
          return typeof app._emojiSearchMatch === 'function' && !!app._emojiSearchMatch(it.raw, it.label, q);
        }) : s.items;
        if (!items.length) continue;
        const head = el('div', 'puente-react-title', s.title);
        head.id = 'puente-react-' + s.id;
        const grid = el('div', 'puente-react-grid');
        items.forEach(it => grid.appendChild(button(it)));
        body.append(head, grid);
      }
      if (!body.children.length) body.appendChild(el('div', 'puente-react-empty', tr('emoji.no_results', 'No se encontraron emojis')));
    }

    for (const s of sections) {
      const b = el('button', 'puente-react-tab');
      b.type = 'button';
      b.title = s.title;
      if (s.tab && s.tab.url) { const img = el('img'); img.src = s.tab.url; img.alt = ''; b.appendChild(img); }
      else b.textContent = s.tab;
      b.addEventListener('click', () => {
        if (search.value) { search.value = ''; render(''); }
        const target = document.getElementById('puente-react-' + s.id);
        if (target) body.scrollTo({ top: target.offsetTop - body.offsetTop, behavior: cvDesplazamiento() });
      });
      tabs.appendChild(b);
    }

    let timer = null;
    search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => render(search.value), 120); });
    render('');

    // Como en Discord: se abre por la mitad; arrastrando para arriba (de la manija,
    // el buscador, la barra de abajo o los emojis si estan arriba del todo) se
    // agranda del todo, y para abajo vuelve o se cierra
    sheetDrag(sheet, { close, scroller: body, snap: true, canStart: (e) => !body.contains(e.target) || body.scrollTop <= 0 });

    document.body.append(back, sheet);
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._showReactionPicker !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    loadFrequent();
    setInterval(loadFrequent, 10 * 60 * 1000);
    const orig = app._showReactionPicker;
    app._showReactionPicker = function (msgEl, msgId, ...rest) {
      try { open(this, msgEl, msgId); } catch (err) {
        console.warn('[puente] selector de reacciones:', err);
        close();
        return orig.call(this, msgEl, msgId, ...rest); // el de Haven, si algo falla
      }
    };
  })();
});
