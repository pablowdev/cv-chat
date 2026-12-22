// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// PC: editar un canal como en Discord de escritorio. Al pasar el mouse por un
// canal aparece un engranaje ("Editar canal") que abre los ajustes en pantalla
// completa: a la izquierda las secciones (Informacion general, Funciones,
// Permisos, Integraciones y Eliminar canal) y a la derecha la seccion elegida,
// con la barra de "cambios sin guardar" abajo. Todo usa las mismas acciones de
// Haven y muestra solo lo que Haven te deja hacer en ese canal. El clic derecho
// sigue abriendo el menu del canal, ahora donde esta el mouse y con el aspecto
// de Discord.
cvTemprano('editar-canal-pc', function () {
  if (matchMedia('(pointer: coarse)').matches) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const pc = () => window.innerWidth > 768;
  const GEAR = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L14.9 3h-4l-.4 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.4 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.9h4l.4-2.9a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5L19.4 13ZM12.9 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"/></svg>';
  const SLOW = [[0, L('Desactivado', 'Off')], [5, '5 s'], [10, '10 s'], [15, '15 s'], [30, '30 s'], [60, '1 min'], [120, '2 min'], [300, '5 min'], [600, '10 min'], [900, '15 min'], [1800, '30 min'], [3600, '1 h']];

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
    content.appendChild(el('h2', 'pa-title', L('Información general', 'Overview')));
    const base = { name: ch.name || '', topic: ch.topic || '', slow: ch.slow_mode_interval || 0, nsfw: ch.is_nsfw ? 1 : 0 };
    const f = {};
    const field = (label) => { const w = el('div', 'pa-field'); w.appendChild(el('label', 'pa-label', label)); content.appendChild(w); return w; };
    if (perms.rename) {
      const w = field(L('Nombre del canal', 'Channel name'));
      f.name = el('input', 'pa-input'); f.name.type = 'text'; f.name.maxLength = 100; f.name.value = base.name;
      w.appendChild(f.name);
    }
    if (perms.topic) {
      const w = field(L('Tema del canal', 'Channel topic'));
      const box = el('div', 'pa-textarea-wrap');
      f.topic = el('textarea', 'pa-textarea'); f.topic.maxLength = 256; f.topic.value = base.topic;
      f.topic.placeholder = L('Contale a la gente de qué se trata este canal', 'Tell people what this channel is about');
      const left = el('span', 'pa-count');
      const upd = () => { left.textContent = String(256 - f.topic.value.length); };
      f.topic.addEventListener('input', upd); upd();
      box.append(f.topic, left);
      w.appendChild(box);
    }
    if (perms.functions) {
      const w = field(L('Modo lento', 'Slow mode'));
      f.slow = el('select', 'pa-select');
      const opts = SLOW.slice();
      if (!opts.some(o => o[0] === base.slow)) opts.push([base.slow, base.slow + ' s']);
      for (const [v, t] of opts) { const o = el('option', null, t); o.value = String(v); if (v === base.slow) o.selected = true; f.slow.appendChild(o); }
      w.appendChild(f.slow);
      w.appendChild(el('div', 'pa-help', L('Cada persona solo puede mandar un mensaje cada tanto tiempo en este canal.', 'Each person can only send one message every so often in this channel.')));

      const v = field(L('Visibilidad del contenido', 'Content visibility'));
      const radio = (value, title, desc) => {
        const r = el('label', 'pa-radio');
        const i = el('input'); i.type = 'radio'; i.name = 'puente-nsfw'; i.value = String(value); i.checked = base.nsfw === value;
        const txt = el('span', 'pa-radio-text'); txt.append(el('span', 'pa-radio-title', title), el('span', 'pa-radio-desc', desc));
        r.append(i, txt);
        v.appendChild(r);
        return i;
      };
      f.nsfw0 = radio(0, 'Normal', L('El contenido del canal siempre se ve.', "The channel's content is always visible."));
      f.nsfw1 = radio(1, L('Para mayores de edad', 'Adults only'), L('Hay que confirmar ser mayor de edad para ver el contenido de este canal.', "People have to confirm they are adults to see this channel's content."));
    }
    if (!Object.keys(f).length) content.appendChild(el('div', 'pa-help', L('No tenés permiso para cambiar estos datos de este canal.', "You don't have permission to change these details of this channel.")));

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
    bar.appendChild(el('span', 'pa-savebar-text', L('¡Cuidado! Tenés cambios sin guardar.', 'Careful! You have unsaved changes.')));
    const reset = el('button', 'pa-reset', L('Restablecer', 'Reset')); reset.type = 'button';
    const save = el('button', 'pa-save', L('Guardar cambios', 'Save changes')); save.type = 'button';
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
        content.appendChild(el('h2', 'pa-title', L('Funciones', 'Features')));
        content.appendChild(el('div', 'pa-help', L('Qué se puede hacer en este canal. Los cambios se guardan al instante.', 'What can be done in this channel. Changes are saved right away.')));
        const host = el('div', 'pa-panel-host');
        content.appendChild(host);
        if (!borrowPanel(app, host, cur)) content.appendChild(el('div', 'pa-help', L('No se pudieron cargar las funciones.', "Couldn't load the features.")));
      }
    };
    const addItem = (key, label, onClick, cls) => {
      const b = el('button', 'pa-item' + (cls ? ' ' + cls : ''), label);
      b.type = 'button';
      b.addEventListener('click', onClick || (() => show(key)));
      navIn.appendChild(b);
      items.push({ key, btn: b });
    };
    addItem('overview', L('Información general', 'Overview'));
    if (perms.functions) addItem('functions', L('Funciones', 'Features'));
    if (perms.roles) addItem('roles', L('Permisos', 'Permissions'), () => app._openChannelRolesModal(code));
    if (perms.webhooks) addItem('webhooks', L('Integraciones', 'Integrations'), () => app._openWebhookModal(code));
    if (perms.delete) {
      navIn.appendChild(el('div', 'pa-sep'));
      addItem('delete', L('Eliminar canal', 'Delete channel'), () => {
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
      g.title = L('Editar canal', 'Edit channel');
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
    // (momento '_closeChannelCtxMenu:listo', cv-base.js)
    cvAl('_closeChannelCtxMenu:listo', function () {
      if (page) {
        this._ctxMenuChannel = page.code;
        const panel = document.getElementById('channel-functions-panel');
        if (panel && page.root.contains(panel)) panel.style.display = 'block';
      }
    });

    // Clic derecho: el menu donde esta el mouse, con el aspecto de Discord
    let lastRight = null;
    list.addEventListener('contextmenu', (e) => { lastRight = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);
    // (momento '_openChannelCtxMenu:listo', cv-base.js)
    cvAl('_openChannelCtxMenu:listo', function (r, code, btn) {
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
    });

    new MutationObserver(() => addGears(app)).observe(list, { childList: true, subtree: true });
    addGears(app);
  })();
});

// PC: al seleccionar texto en el cuadro de escribir (o al editar un mensaje)
// aparece arriba una barrita para darle formato, como en Discord: negrita,
// cursiva, subrayado, tachado, cita, codigo y spoiler. Pone o saca las marcas
// de formato de Haven (**, *, __, ~~, >, `, ||), asi el mensaje se ve igual en
// Haven y en Discord. (Ctrl+B, Ctrl+I y Ctrl+U ya vienen en Haven.)
cvTemprano('seleccion-pc', function () {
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
  const TITLES = { bold: L('Negrita (Ctrl+B)', 'Bold (Ctrl+B)'), italic: L('Cursiva (Ctrl+I)', 'Italic (Ctrl+I)'), underline: L('Subrayado (Ctrl+U)', 'Underline (Ctrl+U)'), strike: L('Tachado', 'Strikethrough'), quote: L('Cita', 'Quote'), code: L('Código', 'Code'), spoiler: 'Spoiler' };

  let bar = null, target = null;

  const isComposer = (t) => t instanceof HTMLTextAreaElement && (['message-input', 'thread-input'].includes(t.id) || t.classList.contains('edit-textarea'));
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
});

// PC: los emojis del servidor (:nombre:) se ven como imagen mientras escribis,
// como en Discord. El cuadro de escribir de Haven (#message-input) sigue siendo
// el que manda: queda invisible debajo, con el mismo texto y la misma seleccion,
// y todo lo de Haven sigue enganchado a el (enviar con Enter, @menciones,
// :emojis:, #canales, /comandos, listas, Ctrl+B/I/U, pegar imagenes, "esta
// escribiendo", editar el ultimo mensaje con la flecha). Encima va un cuadro
// que muestra el mismo texto con los emojis dibujados y le pasa cada tecla al
// de Haven. Si algo no cuadra, el cuadro nuevo se saca solo y queda el de Haven.
// Para apagarlo en un navegador: localStorage puente_editor = 'no'.
cvTemprano('emojis-al-escribir-pc', function () {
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
    // Mas largo que el maximo de Haven (2000): como el cuadro de Haven, no entra. Pero si ya estaba pasado (algo lo
    // puso de golpe desde el codigo), achicarlo siempre se puede: antes no dejaba ni borrar ni mandar (18/12/2026)
    if (ta.maxLength > 0 && text.length > ta.maxLength && text.length > lastValue.length) { const back = Math.max(0, s - (text.length - lastValue.length)); render(lastValue, back, back); return; }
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
    // Lo que Haven agrega al final (una cita) queda a la vista: con el cuadro lleno, el navegador no baja solo cuando
    // el cursor se pone desde el codigo, y parecia que no habia pasado nada (18/12/2026)
    if (alive && document.activeElement === ed && e >= v.length && ed.scrollHeight > ed.clientHeight) ed.scrollTop = ed.scrollHeight;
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
});
