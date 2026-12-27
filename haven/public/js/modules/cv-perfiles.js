// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// (Sin "pestañeo" al entrar: era para el tema de archivo de Haven, que se volvia a cargar al llegar las
// preferencias. Desde el 4/12/2026 el aspecto del chat es parte de la app, css/cv-chat.css, y no pasa por ahi.)

// Pantallas tactiles: el perfil de una persona (tocar su nombre o su foto) como
// en la app de Discord: una hoja que sube desde abajo, con el fondo oscuro
// detras. Tocar afuera solo cierra el perfil (antes el toque seguia de largo y
// abria lo que hubiera debajo, por ejemplo los emojis). Se cierra tambien
// deslizandola hacia abajo. Es el perfil de Haven, con su contenido y botones.
cvTemprano('perfil-tactil', function () {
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
    // (momentos de cv-base.js)
    cvAl('_showProfilePopup:listo', function () { try { toSheet(this); } catch (err) { console.warn('[puente] perfil:', err); } });
    cvAl('_closeProfilePopup', () => { removeBackdrop(); });
    // Haven reacomoda el perfil cuando cambia el tamano de la ventana: en la hoja no
    cvAl('_positionProfilePopup', (popup) => { if (popup && popup.classList && popup.classList.contains('puente-profile-sheet')) return false; });
  })();
});

// Cuadro de escribir como en Discord: el texto de ayuda dice "Mensaje #canal" o
// "Mensaje @persona" (Discord: "Message #canal"). Y sin el aviso "Abriendo DM
// con…" al abrir un mensaje directo (la conversacion se abre al instante).
cvTemprano('placeholder', function () {
  const MSG_PERM = L('No tenés permiso para enviar mensajes en este canal.', "You don't have permission to send messages in this channel.");
  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app.switchChannel !== 'function' || typeof app._showToast !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }

    // (sin "Abriendo DM con…": momento '_showToast' de cv-base.js)
    cvAl('_showToast', (message) => (typeof message === 'string' && /^(Abriendo DM con|Opening DM with)\b/i.test(message) ? false : undefined));

    const placeholder = () => {
      const input = document.getElementById('message-input');
      if (!input || input.disabled || input.placeholder === MSG_PERM) return;
      const ch = (app.channels || []).find(c => c && c.code === app.currentChannel);
      if (!ch) return;
      const label = ch.is_dm && !ch.is_group
        ? '@' + ((ch.dm_target && (app._getNickname ? app._getNickname(ch.dm_target.id, ch.dm_target.username) : ch.dm_target.username)) || '')
        : ch.is_group ? (app._groupName ? app._groupName(ch) : ch.name) : '#' + ch.name;
      // (el texto, de es.json desde el 18/12/2026: app.messages.placeholder_to; el nombre se pone tal cual, aunque tenga $)
      const plantilla = window.t ? window.t('app.messages.placeholder_to') : '';
      const texto = plantilla.includes('{{to}}') ? plantilla.replace('{{to}}', () => label) : L('Mensaje ' + label, `Message ${label}`);
      input.placeholder = entra(input, texto) ? texto : L('Mensaje', 'Message');
    };
    // En el celular, si no entra en el cuadro (pantalla angosta, o la letra del telefono mas grande) queda "Mensaje" solo,
    // en lugar de "Mensaje #círcu": el nombre ya se lee arriba (26/12/2026)
    let regla = null;
    function entra(input, texto) {
      if (window.innerWidth > 768) return true;
      const st = getComputedStyle(input), lugar = input.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
      if (!(lugar > 0)) return true; // (todavia no se ve: se vuelve a poner al rato)
      if (!regla) { regla = document.createElement('span'); regla.className = 'cv-mide-ayuda'; regla.setAttribute('aria-hidden', 'true'); document.body.appendChild(regla); }
      regla.style.fontFamily = st.fontFamily; regla.textContent = texto;
      const ancho = regla.offsetWidth; regla.textContent = '';
      return ancho <= lugar;
    }
    let anchoAntes = window.innerWidth;
    window.addEventListener('resize', () => { if (window.innerWidth === anchoAntes) return; anchoAntes = window.innerWidth; setTimeout(placeholder, 200); });
    // (al cambiar de canal: momento 'cambio', cv-base.js)
    cvAl('cambio', () => { setTimeout(placeholder, 0); setTimeout(placeholder, 600); });
    placeholder();
  })();
});

// Pantallas tactiles: el menu de un usuario (el engranaje del perfil, o
// mantener apretado su nombre) como hoja desde abajo, con el mismo diseño que
// el menu de un mensaje: el nombre arriba, las opciones agrupadas en filas
// grandes y las peligrosas en rojo. "Invitar al canal" se despliega en el
// lugar en vez de abrir otra ventanita al costado. Son las opciones de Haven,
// con sus mismos permisos; solo cambia como se muestran.
cvTemprano('menu-usuario-tactil', function () {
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
    // (momentos de cv-base.js)
    cvAl('_placeUserContextMenu:listo', function (r, menu) { try { toSheet(this, menu); } catch (err) { console.warn('[puente] menu de usuario:', err); } });
    cvAl('_hideUserContextMenu', () => { removeBackdrop(); });
  })();
});

// PC: al hacer clic en tu nombre o avatar (abajo a la izquierda) se abre tu
// tarjeta, como en Discord de escritorio: avatar grande, nombre, tu estado
// personalizado, "Editar perfil" y el estado (en linea, ausente, no molestar,
// invisible). Usa las mismas opciones de Haven (el lapiz y el selector de
// estado del puntito verde, que quedan ocultos).
cvTemprano('mi-tarjeta-pc', function () {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const STATES = [['online', L('En línea', 'Online')], ['away', L('Ausente', 'Away')], ['dnd', L('No molestar', 'Do not disturb')], ['invisible', 'Invisible']];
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
    bubble.textContent = text || L('+ Agregar un estado', '+ Add a status');
    if (!text) bubble.classList.add('vacio');
    bubble.addEventListener('click', () => {
      const input = el('input', 'puente-yo-input');
      input.type = 'text'; input.maxLength = 128; input.value = text; input.placeholder = L('¿Qué estás haciendo?', 'What are you up to?');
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
    edit.append(el('span', 'puente-yo-icon', '✏️'), el('span', 'puente-yo-label', L('Editar perfil', 'Edit profile')));
    edit.addEventListener('click', () => { close(); document.getElementById('rename-btn')?.click(); });
    box.appendChild(edit);
    // Email para recuperar la contraseña (web/email.js, si el servidor lo tiene)
    if (window.puenteEmail) {
      const mail = el('button', 'puente-yo-item');
      mail.type = 'button';
      mail.append(el('span', 'puente-yo-icon', '✉️'), el('span', 'puente-yo-label', L('Email de recuperación', 'Recovery email')));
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
});

// PC: el perfil de una persona como la tarjeta de Discord de escritorio. Arriba
// a la derecha del banner un boton ⋯ que abre el menu de opciones al lado de la
// tarjeta (sin cerrarla), y abajo un cuadro "Mensaje @nombre": escribis, Enter,
// y se abre la conversacion con el mensaje enviado. Las opciones del menu son
// las de Haven, con sus mismos permisos; solo cambia como se ven.
cvTemprano('perfil-pc', function () {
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
    app._cvMantenerTarjeta = true; // el menu de Haven cierra la tarjeta al abrirse: aca no (momento '_closeProfilePopup')
    try {
      const pr = popup.getBoundingClientRect(), br = btn.getBoundingClientRect();
      app._showUserContextMenu({ clientX: pr.right + 8, clientY: br.top, target: btn, preventDefault() {}, stopPropagation() {} }, profile.id, profile.username);
    } finally { app._cvMantenerTarjeta = false; }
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
      more.title = L('Más opciones', 'More options');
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
      input.placeholder = L('Mensaje @' + (profile.displayName || profile.username), `Message @${profile.displayName || profile.username}`);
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
    // (momentos de cv-base.js; mientras se abre el menu de la tarjeta, no se cierra: va primero)
    cvAl('_closeProfilePopup', function () { if (this._cvMantenerTarjeta) return false; }, { primero: true });
    cvAl('_showProfilePopup:listo', function (r, profile) {
      try { if (pc() && profile) decorate(this, document.getElementById('profile-popup'), profile); } catch (err) { console.warn('[puente] tarjeta:', err); }
      try { if (pc()) keepInView(document.getElementById('profile-popup')); } catch { /* queda donde la puso Haven */ }
    });
    // Una tarjeta de vista previa (pasando el mouse) que pasa a ser la de verdad
    {
      cvAl('_promoteHoverPopup:listo', function (r, popup) {
        try {
          const id = this._openProfileUserId;
          if (pc() && popup && id != null) {
            const name = ((popup.querySelector('.profile-popup-username') || {}).textContent || '').replace(/^@/, '');
            const display = ((popup.querySelector('.profile-popup-displayname') || {}).textContent || '').trim();
            decorate(this, popup, { id, username: name, displayName: display });
            keepInView(popup);
          }
        } catch (err) { console.warn('[puente] tarjeta:', err); }
      });
    }
    // El menu de opciones con el aspecto de Discord (tambien con clic derecho)
    cvAl('_placeUserContextMenu', (menu) => {
      if (pc() && menu) {
        menu.classList.add('puente-pc-menu');
        for (const b of menu.querySelectorAll('button')) dropIcon(b);
      }
    });
  })();
});
