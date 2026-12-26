// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// PC: el panel de emojis de Discord, en todos lados. Para reaccionar (en vez de
// la barrita de Haven con 8 emojis y un "..." que abre un panel chico) y para
// escribir (el boton de la carita del cuadro de escribir, tambien al editar y en
// los hilos; ahi con la pestaña de
// stickers del servidor): buscador arriba, categorias a la izquierda, "Usados
// frecuentemente", los emojis del servidor y todas las categorias, y abajo el
// nombre del emoji que esta debajo del mouse. Un clic reacciona (o saca la
// reaccion si ya estaba) o escribe el emoji, y cierra; con Shift queda abierto
// para poner varios, como en Discord.
cvTemprano('panel-emojis-pc', function () {
  if (matchMedia('(pointer: coarse)').matches) return;
  const tr = (key, fallback) => {
    try { const v = typeof t === 'function' ? t(key) : null; return v && v !== key ? v : fallback; } catch { return fallback; }
  };
  let frequent = null;
  function loadFrequent() {
    let token = null;
    try { token = localStorage.getItem('haven_token'); } catch { /* sin almacenamiento */ }
    if (!token) return;
    fetch('/puente/api/reacciones-frecuentes?n=36', { headers: { Authorization: 'Bearer ' + token } })
      .then(r => (r.ok ? r.json() : null)).then(d => { if (d && Array.isArray(d.emojis)) frequent = d.emojis; }).catch(() => {});
  }
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

  let current = null; // { key, msgEl?, target?, pop, off }
  let anchorEl = null; // el boton gris al lado de las reacciones, si se abrio desde ahi
  function close() {
    if (!current) return;
    const c = current;
    current = null;
    c.off();
    c.pop.remove();
    if (c.msgEl) c.msgEl.classList.remove('puente-rp-abierto');
    if (c.target) focusBox(c.target);
  }
  // El cuadro de escribir (o el editor con emojis que lo tapa)
  function focusBox(ta) {
    const ed = ta.id === 'message-input' && document.getElementById('puente-editor');
    try { (ed && ed.isConnected ? ed : ta).focus(); } catch { /* ya no esta */ }
  }
  // Escribe el emoji donde estaba el cursor, como el selector de Haven
  function insertInto(ta, value) {
    if (!ta || !ta.isConnected) return;
    const start = ta.selectionStart ?? ta.value.length, end = ta.selectionEnd ?? start;
    ta.value = ta.value.substring(0, start) + value + ta.value.substring(end);
    ta.selectionStart = ta.selectionEnd = start + value.length;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // opts: { msgEl, msgId } para reaccionar, o { insert: true, anchor, target } para escribir
  function open(app, opts) {
    const msgEl = opts.msgEl || null, msgId = opts.msgId;
    const insert = !!opts.insert;
    const openKey = insert ? 'escribir' : 'm' + msgId;
    if (current && current.key === openKey) { close(); return; } // el mismo boton lo cierra
    close();
    if (!insert) {
      const code = app.currentChannel;
      if (app._channelAllowsReactions && !app._channelAllowsReactions(code)) {
        if (app._showToast) app._showToast(tr('channel_functions.reactions_disabled', L('Las reacciones están desactivadas en este canal', 'Reactions are turned off in this channel')), 'info');
        return;
      }
    }
    const tone = (e) => (typeof app._toneEmoji === 'function' ? app._toneEmoji(e) : e);
    const named = (e) => {
      const m = typeof e === 'string' && /^:([a-zA-Z0-9_-]+):$/.exec(e);
      return m && typeof app._findNamedEmoji === 'function' ? app._findNamedEmoji(m[1]) : null;
    };
    const nameOf = (raw) => { const n = app.emojiNames && app.emojiNames[raw]; return n ? ':' + String(n).trim().replace(/\s+/g, '_') + ':' : raw; };

    // Secciones: [{ id, title, tab (texto o { url }), items: [{ value, url?, label, raw? }] }]
    const sections = [];
    if (frequent && frequent.length) {
      sections.push({ id: 'freq', title: tr('emoji.frequent', L('Usados frecuentemente', 'Frequently used')), tab: '🕒',
        items: frequent.map(f => (f.url ? { value: f.emoji, url: f.url, label: f.emoji } : { value: tone(f.emoji), label: nameOf(f.emoji), raw: f.emoji })) });
    }
    if (Array.isArray(app.customEmojis) && app.customEmojis.length) {
      const server = (app.serverSettings && app.serverSettings.server_name) || tr('emoji.categories.custom', L('Personalizado', 'Custom'));
      sections.push({ id: 'custom', title: server, tab: { url: '/puente/icono-192.png' },
        items: app.customEmojis.map(ce => ({ value: `:${ce.name}:`, url: ce.url, label: `:${ce.name}:` })) });
    }
    for (const [cat, list] of Object.entries(app.emojiCategories || {})) {
      if (!Array.isArray(list) || !list.length) continue;
      const items = list.map(e => {
        const n = named(e);
        return n ? { value: e, url: n.url, label: e } : { value: tone(e), label: nameOf(e), raw: e };
      });
      const first = items[0];
      sections.push({ id: 'cat-' + cat, title: tr('emoji.categories.' + cat.toLowerCase(), cat), tab: first.url ? { url: first.url } : first.value, items });
    }

    const pop = el('div', 'puente-rp');
    pop.id = 'puente-rp';
    const head = el('div', 'puente-rp-head');
    const searchBox = el('label', 'puente-rp-search');
    const search = el('input');
    search.type = 'text';
    search.placeholder = insert ? L('Buscá el emoji perfecto', 'Find the perfect emoji') : L('Buscá la reacción perfecta', 'Find the perfect reaction');
    search.spellcheck = false;
    searchBox.append(el('span', 'puente-rp-lupa'), search);
    // Al escribir: pestañas Stickers / Emoji arriba, como en Discord
    const stickers = insert && Array.isArray(app.stickers) ? app.stickers.filter(st => st && st.url) : [];
    let showStickers = false;
    if (stickers.length) {
      const tabsRow = el('div', 'puente-rp-modos');
      const mk = (label, on) => {
        const b = el('button', 'puente-rp-modo' + (on ? ' actual' : ''), label);
        b.type = 'button';
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          showStickers = label === 'Stickers';
          tabsRow.querySelectorAll('.puente-rp-modo').forEach(x => x.classList.toggle('actual', x === b));
          search.placeholder = showStickers ? L('Buscar stickers', 'Search stickers') : L('Buscá el emoji perfecto', 'Find the perfect emoji');
          search.value = '';
          render('');
          search.focus();
        });
        return b;
      };
      tabsRow.append(mk('Stickers', false), mk('Emoji', true));
      head.appendChild(tabsRow);
    }
    head.appendChild(searchBox);
    const main = el('div', 'puente-rp-main');
    const side = el('div', 'puente-rp-side');
    const body = el('div', 'puente-rp-body');
    main.append(side, body);
    const foot = el('div', 'puente-rp-foot');
    const footIcon = el('span', 'puente-rp-foot-icon');
    const footName = el('span', 'puente-rp-foot-name');
    foot.append(footIcon, footName);
    pop.append(head, main, foot);

    const preview = (it) => {
      footIcon.textContent = '';
      if (!it) { footName.textContent = ''; return; }
      if (it.url) { const img = el('img'); img.src = it.url; img.alt = ''; footIcon.appendChild(img); } else footIcon.textContent = it.value;
      footName.textContent = it.label || it.value;
    };
    const react = (it, keep) => {
      if (insert) {
        insertInto(opts.target, it.value);
        if (!keep) close();
        return;
      }
      const own = [...msgEl.querySelectorAll('.reaction-badge.own')].some(b => b.dataset.emoji === it.value);
      app.socket.emit(own ? 'remove-reaction' : 'add-reaction', { messageId: msgId, emoji: it.value });
      if (!keep) close();
    };
    const button = (it) => {
      const b = el('button', 'puente-rp-btn');
      b.type = 'button';
      b.setAttribute('aria-label', it.label || it.value);
      if (it.url) { const img = el('img'); img.src = it.url; img.alt = it.value; img.loading = 'lazy'; img.draggable = false; b.appendChild(img); }
      else b.textContent = it.value;
      b.addEventListener('mouseenter', () => preview(it));
      b.addEventListener('click', (e) => { e.stopPropagation(); react(it, e.shiftKey); });
      return b;
    };

    const tabs = new Map();
    function renderStickers(q) {
      const list = q ? stickers.filter(st => String(st.name || '').toLowerCase().includes(q) || String(st.pack_name || '').toLowerCase().includes(q)) : stickers;
      const packs = [...new Set(list.map(st => st.pack_name || 'General'))];
      for (const pack of packs) {
        const h = el('div', 'puente-rp-title', pack);
        const grid = el('div', 'puente-rp-grid puente-rp-stickers');
        for (const st of list.filter(x => (x.pack_name || 'General') === pack)) {
          const b = el('button', 'puente-rp-sticker');
          b.type = 'button';
          b.setAttribute('aria-label', st.name || 'sticker');
          const img = el('img'); img.src = st.url; img.alt = st.name || ''; img.loading = 'lazy'; img.draggable = false;
          b.appendChild(img);
          b.addEventListener('mouseenter', () => preview({ url: st.url, label: st.name || '' }));
          b.addEventListener('click', (e) => { e.stopPropagation(); close(); app._sendStickerMessage(st.url); });
          grid.appendChild(b);
        }
        // (con un solo paquete, sin su titulo: todas las pegatinas juntas, sin categorias; el dueño, 6/12/2026)
        if (packs.length > 1) body.append(h, grid); else body.append(grid);
      }
      if (!body.children.length) body.appendChild(el('div', 'puente-rp-empty', L('No se encontraron stickers', 'No stickers found')));
      body.scrollTop = 0;
      preview(list[0] ? { url: list[0].url, label: list[0].name || '' } : null);
    }
    function render(filter) {
      body.textContent = '';
      const q = (filter || '').trim().toLowerCase();
      pop.classList.toggle('puente-rp-con-stickers', showStickers);
      if (showStickers) { renderStickers(q); return; }
      let firstItem = null;
      for (const s of sections) {
        if (q && s.id === 'freq') continue;
        // Igual que en el de las reacciones: el nombre que se ve, y la busqueda de Haven (4.31: _emojiSearchScore)
        const items = q ? s.items.filter(it => {
          if (String(it.label || it.value).toLowerCase().includes(q)) return true;
          if (!it.raw) return false;
          if (typeof app._emojiSearchScore === 'function') return app._emojiSearchScore(it.raw, q) >= 0;
          return typeof app._emojiSearchMatch === 'function' && !!app._emojiSearchMatch(it.raw, app.emojiNames && app.emojiNames[it.raw] || '', q);
        }) : s.items;
        if (!items.length) continue;
        if (!firstItem) firstItem = items[0];
        const h = el('div', 'puente-rp-title', s.title);
        h.dataset.sec = s.id;
        const grid = el('div', 'puente-rp-grid');
        items.forEach(it => grid.appendChild(button(it)));
        body.append(h, grid);
      }
      if (!body.children.length) body.appendChild(el('div', 'puente-rp-empty', tr('emoji.no_results', L('No se encontraron emojis', 'No emojis found'))));
      body.scrollTop = 0;
      preview(firstItem);
      markTab();
    }
    // La categoria que se esta viendo queda marcada a la izquierda
    function markTab() {
      let id = null;
      for (const h of body.querySelectorAll('.puente-rp-title')) { if (h.offsetTop - body.offsetTop <= body.scrollTop + 8) id = h.dataset.sec; else break; }
      if (!id) { const h = body.querySelector('.puente-rp-title'); id = h && h.dataset.sec; }
      for (const [sid, b] of tabs) b.classList.toggle('actual', sid === id);
    }
    for (const s of sections) {
      const b = el('button', 'puente-rp-tab');
      b.type = 'button';
      b.title = s.title;
      if (s.tab && s.tab.url) { const img = el('img'); img.src = s.tab.url; img.alt = ''; b.appendChild(img); }
      else b.textContent = s.tab;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (search.value) { search.value = ''; render(''); }
        const target = body.querySelector(`.puente-rp-title[data-sec="${s.id}"]`);
        if (target) body.scrollTop = target.offsetTop - body.offsetTop;
      });
      tabs.set(s.id, b);
      side.appendChild(b);
    }
    body.addEventListener('scroll', markTab, { passive: true });

    let timer = null;
    search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => render(search.value), 120); });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { const first = body.querySelector('.puente-rp-btn, .puente-rp-sticker'); if (first) first.click(); e.preventDefault(); }
    });

    document.body.appendChild(pop);
    render('');

    // Al lado de la barrita del mensaje (a su izquierda, como Discord), sin salirse de la pantalla
    // (el boton de Haven esta escondido detras de la barrita nueva: se usa el que se ve)
    const visible = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); return r.width && r.height ? r : null; };
    const pw = pop.offsetWidth, ph = pop.offsetHeight;
    const fromRow = visible(anchorEl && msgEl && msgEl.contains(anchorEl) ? anchorEl : null);
    anchorEl = null;
    let left, top;
    const fromBox = insert ? (visible(opts.anchor) || visible(opts.target)) : null;
    if (fromBox) {
      // Desde el cuadro de escribir: arriba del boton, alineado a su derecha, como Discord
      left = fromBox.right - pw;
      top = fromBox.top - ph - 8;
      if (top < 8) top = fromBox.bottom + 8;
    } else if (fromRow) {
      // Desde el boton al lado de las reacciones: abajo de el (o arriba si no entra)
      left = Math.min(fromRow.left, innerWidth - pw - 8);
      top = fromRow.bottom + 6;
      if (top + ph > innerHeight - 8) top = fromRow.top - ph - 6;
    } else if (!msgEl) {
      // Para escribir, pero el cuadro no se ve (un canal donde no se escribe): no hay donde ponerlo
      pop.remove();
      return;
    } else {
      const ar = visible(msgEl.querySelector('.puente-tb-row [data-action="react"]')) || visible(msgEl.querySelector('.msg-toolbar')) ||
        msgEl.getBoundingClientRect();
      left = ar.left - pw - 8;
      if (left < 8) left = Math.min(innerWidth - pw - 8, ar.right + 8);
      top = ar.top;
    }
    if (top + ph > innerHeight - 8) top = innerHeight - ph - 8;
    pop.style.left = Math.max(8, left) + 'px';
    pop.style.top = Math.max(8, top) + 'px';
    if (msgEl) msgEl.classList.add('puente-rp-abierto');

    const outside = (e) => {
      if (pop.contains(e.target)) return;
      // El boton que lo abrio lo cierra solo (open)
      if (msgEl && msgEl.contains(e.target) && e.target.closest('[data-action="react"], .puente-rp-add')) return;
      if (insert && opts.anchor && opts.anchor.contains(e.target)) return;
      close();
    };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', key, true);
    addEventListener('resize', close);
    current = { key: openKey, msgEl, target: insert ? opts.target : null, pop, off() { document.removeEventListener('mousedown', outside, true); document.removeEventListener('keydown', key, true); removeEventListener('resize', close); } };
    search.focus();
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._showReactionPicker !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    loadFrequent();
    setInterval(loadFrequent, 10 * 60 * 1000);
    // Boton gris para agregar otra reaccion, al final de las que ya hay (se ve al pasar el mouse, como en Discord)
    const ADD_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm-3.5-9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm7 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM12 17.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5Z"/></svg>';
    document.addEventListener('mouseover', (e) => {
      const msgEl = e.target instanceof Element && e.target.closest('.message, .message-compact');
      if (!msgEl || !msgEl.dataset.msgId || msgEl.closest('.thread-panel.pip')) return;
      const row = msgEl.querySelector('.reactions-row');
      if (!row || row.querySelector('.puente-rp-add') || !row.querySelector('.reaction-badge')) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'puente-rp-add';
      b.title = L('Agregar reacción', 'Add reaction');
      b.innerHTML = ADD_ICON;
      b.addEventListener('click', (ev) => {
        ev.stopPropagation(); ev.preventDefault();
        anchorEl = b;
        app._showReactionPicker(msgEl, parseInt(msgEl.dataset.msgId, 10));
      });
      row.appendChild(b);
    }, { passive: true });
    // (momentos de cv-base.js: el panel de Discord toma el de Haven; queda el de Haven en el hilo flotante, si el de
    // Haven ya estaba abierto, o si algo falla)
    cvAl('_showReactionPicker', function (msgEl, msgId) {
      if (!msgEl || msgEl.closest('.thread-panel.pip')) return;
      try { open(this, { msgEl, msgId }); return false; } catch (err) {
        console.warn('[puente] selector de reacciones (PC):', err);
        close();
      }
    });
    // El boton de la carita para escribir: el mismo panel en lugar del selector de Haven
    cvAl('_toggleEmojiPicker', function (anchor) {
      const havenPicker = document.getElementById('emoji-picker');
      if (havenPicker && havenPicker.style.display === 'flex') return; // el de Haven ya abierto: lo cierra
      try {
        const target = typeof this._emojiInsertTarget === 'function' ? this._emojiInsertTarget() : document.getElementById('message-input');
        if (!target) return;
        let a = anchor instanceof Element ? anchor : null;
        if (!a && target.id === 'message-input') a = document.getElementById('emoji-btn');
        open(this, { insert: true, anchor: a, target });
        return false;
      } catch (err) {
        console.warn('[puente] selector de emojis (PC):', err);
        close();
      }
    });
  })();
});

// PC: el buscador como el de Discord. La caja "Buscar en <servidor>" queda
// siempre a la derecha del encabezado del canal (la de Haven estaba escondida
// detras de la lupa) y al hacer clic abre la lista de Discord: "Filtros" (de un
// usuario, en un canal, con un tipo de contenido, que menciona a alguien, y mas
// filtros con fechas y fijados) y el "Historial" de busquedas. Escribiendo
// from:, in:, has: o mentions: aparecen sugerencias (personas, tambien las de
// Discord; canales; tipos). Busca con Enter, como Discord (Haven buscaba a cada
// tecla). Los resultados salen en el panel de Haven, a la derecha; buscar.js
// del puente los arma con los autores de Discord.
cvTemprano('buscador-pc', function () {
  if (matchMedia('(pointer: coarse)').matches) return;
  const svg = d => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  const IC = {
    from: svg('M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-4.4 0-8 2.2-8 5v1a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1c0-2.8-3.6-5-8-5Z'),
    in: svg('M10.9 3.2a1 1 0 0 1 .8 1.2L11 8h4l.8-4.2a1 1 0 1 1 2 .4L17 8h3a1 1 0 1 1 0 2h-3.4l-.8 4H19a1 1 0 1 1 0 2h-3.6l-.8 4.2a1 1 0 1 1-2-.4L13.4 16h-4l-.8 4.2a1 1 0 1 1-2-.4L7.4 16H4a1 1 0 1 1 0-2h3.8l.8-4H5a1 1 0 0 1 0-2h4l.7-4a1 1 0 0 1 1.2-.8ZM10.6 10l-.8 4h4l.8-4h-4Z'),
    has: svg('M16.5 6v11.5a4 4 0 0 1-8 0V5a2.5 2.5 0 0 1 5 0v10.5a1 1 0 0 1-2 0V6H10v9.5a2.5 2.5 0 0 0 5 0V5a4 4 0 0 0-8 0v12.5a5.5 5.5 0 0 0 11 0V6h-1.5Z'),
    mentions: svg('M12 2a10 10 0 1 0 4.3 19 1 1 0 1 0-.9-1.8A8 8 0 1 1 20 12v1a2 2 0 0 1-4 0V8h-2v.8A5 5 0 1 0 15 16a4 4 0 0 0 7-3v-1A10 10 0 0 0 12 2Zm0 13a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z'),
    more: svg('M4 6h9v2H4V6Zm13 0h3v2h-3v1.5h-2v-5h2V6ZM4 16h3v2H4v-2Zm7 0h9v2h-9v1.5H9v-5h2V16Zm-7-5h9v2H4v-2Zm13 0h3v2h-3v1.5h-2v-5h2V11Z'),
    hist: svg('M10 2a8 8 0 1 0 4.9 14.3l5.4 5.4 1.4-1.4-5.4-5.4A8 8 0 0 0 10 2Zm0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z'),
    trash: svg('M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 12H7L6 9Zm4 2v8h2v-8h-2Zm4 0v8h2v-8h-2Z'),
    cal: svg('M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7ZM5 9h14v11H5V9Z'),
    pin: svg('M16 3a1 1 0 0 1 .7 1.7L15 6.4v4.1l2.7 2.7A1 1 0 0 1 17 15h-4v6l-1 1-1-1v-6H7a1 1 0 0 1-.7-1.7L9 10.5V6.4L7.3 4.7A1 1 0 0 1 8 3h8Z'),
  };
  const HAS = [[L('enlace', 'link'), L('Enlace', 'Link')], [L('imagen', 'image'), L('Imagen', 'Image')], ['video', 'Video'], [L('archivo', 'file'), L('Archivo', 'File')], ['audio', 'Audio']];
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const quote = v => (/\s/.test(v) ? `"${v}"` : v);
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };

  let app = null, input = null, drop = null, items = [], active = -1, timer = null, seq = 0;
  // Filtros ya elegidos: van como fichas en la caja, como Discord ("from: astro")
  const TOKEN = /^(from|in|has|mentions|before|after|during|pinned):("[^"]+"|[^\s"]+)$/i;
  let chips = [], chipBox = null, box = null;
  function drawChips() {
    if (!chipBox) return;
    chipBox.textContent = '';
    chips.forEach((tk, i) => {
      const m = TOKEN.exec(tk);
      const c = el('button', 'puente-busca-ficha'); c.type = 'button'; c.title = L('Quitar este filtro', 'Remove this filter');
      c.append(el('b', '', (m ? m[1] : tk) + ':'), document.createTextNode(' ' + (m ? m[2].replace(/^"|"$/g, '') : '')));
      c.addEventListener('mousedown', (e) => e.preventDefault());
      c.addEventListener('click', (e) => { e.stopPropagation(); chips.splice(i, 1); drawChips(); input.focus(); render(); });
      chipBox.appendChild(c);
    });
    if (box) box.classList.toggle('con-texto', !!(chips.length || input.value));
  }
  // Uno por filtro: elegir otra persona reemplaza a la anterior (el servidor usa solo la ultima)
  const keyOf = tk => tk.slice(0, tk.indexOf(':')).toLowerCase();
  function addChip(tk) { chips = chips.filter(c => keyOf(c) !== keyOf(tk)); chips.push(tk); drawChips(); }
  const fullQuery = () => [...chips, input.value.trim()].filter(Boolean).join(' ');
  // Una busqueda guardada (historial) vuelve a la caja con sus fichas
  function setQuery(q) {
    chips = [];
    const rest = String(q || '').replace(/(?:^|\s)((?:from|in|has|mentions|before|after|during|pinned):(?:"[^"]+"|[^\s"]+))/gi, (_, tk) => { chips.push(tk); return ' '; });
    input.value = rest.replace(/\s+/g, ' ').trim();
    drawChips();
  }
  const isDm = () => { const ch = (app.channels || []).find(c => c.code === app.currentChannel); return !!(ch && ch.is_dm); };

  function hide() { if (drop) drop.style.display = 'none'; items = []; active = -1; }
  function place() {
    const r = input.closest('.search-container').getBoundingClientRect();
    drop.style.top = (r.bottom + 6) + 'px';
    drop.style.left = Math.max(8, Math.min(r.right - drop.offsetWidth, innerWidth - drop.offsetWidth - 8)) + 'px';
  }
  function mark(i) {
    active = i;
    items.forEach((it, j) => it.classList.toggle('actual', j === i));
    if (items[i]) items[i].scrollIntoView({ block: 'nearest' });
  }
  function row(icon, title, sub, onPick, cls) {
    const b = el('button', 'puente-busca-item' + (cls ? ' ' + cls : ''));
    b.type = 'button';
    const ic = el('span', 'puente-busca-icon');
    if (icon && icon.url) { const img = el('img'); img.src = icon.url; img.alt = ''; ic.classList.add('avatar'); ic.appendChild(img); }
    else if (icon && icon.letter) { ic.classList.add('avatar'); ic.textContent = icon.letter; }
    else ic.innerHTML = icon || '';
    const txt = el('span', 'puente-busca-txt');
    txt.appendChild(el('span', 'puente-busca-title', title));
    if (sub) { const s = el('span', 'puente-busca-sub'); if (sub.nodeType) s.appendChild(sub); else s.textContent = sub; txt.appendChild(s); }
    b.append(ic, txt);
    b.addEventListener('mousedown', (e) => e.preventDefault()); // sin perder el foco de la caja
    b.addEventListener('click', (e) => { e.stopPropagation(); onPick(); });
    b.addEventListener('mouseenter', () => mark(items.indexOf(b)));
    items.push(b);
    return b;
  }
  function section(title, extra) {
    const h = el('div', 'puente-busca-sec');
    h.appendChild(el('span', '', title));
    if (extra) h.appendChild(extra);
    drop.appendChild(h);
  }
  // Pone el filtro (o su valor) en la caja, reemplazando lo que se estaba escribiendo
  function put(text, run) {
    const v = input.value;
    const m = /(?:^|\s)(\w+:(?:"[^"]*"?|\S*))$/.exec(v);
    const base = m && !/\s$/.test(v) ? v.slice(0, v.length - m[1].length) : v.replace(/\s*$/, v.trim() ? ' ' : '');
    if (run && TOKEN.test(text)) { input.value = base.replace(/\s+$/, ''); addChip(text); }
    else input.value = base + text + (run ? ' ' : '');
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    if (run) { hide(); go(); } else render();
  }
  // Elegir un filtro con algo ya escrito ("sairum" y "De un usuario específico"). Si es el nombre de alguien (o de un
  // canal, o un tipo de contenido), es el valor del filtro y no un texto a buscar: con uno solo que se llame asi, busca
  // de una; con varios (o a medio escribir), quedan para elegir, y abajo un renglon para seguir usandolo como texto.
  // Si no es el nombre de nadie, queda como texto y el filtro va despues ("hola from:").
  let moved = null; // { key, typed }: lo escrito que paso a ser el valor del filtro
  const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  const people = (term) => fetch('/puente/api/buscar/personas?q=' + encodeURIComponent(term), { headers: { Authorization: 'Bearer ' + token() } })
    .then(r => (r.ok ? r.json() : null)).then(d => (d ? d.personas || [] : null));
  const channels = (term) => (app.channels || []).filter(c => !c.is_dm && c.name && String(c.name).toLowerCase().startsWith(term)).slice(0, 12);
  function choose(key) {
    const typed = input.value.trim();
    if (!typed || /[":]/.test(typed)) { put(key + ':'); return; }
    const use = (found) => { // found: [[valor, ...nombres con los que se lo puede escribir]]
      if (input.value.trim() !== typed || drop.style.display === 'none') return; // siguio escribiendo, o lo cerro
      if (!found.length) { put(key + ':'); return; }
      if (found.length === 1 && found[0].some(n => same(n, typed))) { input.value = ''; put(key + ':' + quote(found[0][0]), true); return; }
      moved = { key, typed };
      input.value = '';
      put(key + ':' + (/\s/.test(typed) ? '"' : '') + typed);
    };
    const term = typed.toLowerCase();
    if (key === 'in') use(channels(term.replace(/^#/, '')).map(c => [c.name, '#' + c.name]));
    else if (key === 'has') use(HAS.filter(([val]) => val.startsWith(term)));
    else people(typed).then(l => use((l || []).map(p => [p.nombre, p.usuario])), () => use([]));
  }
  // El renglon para volver atras: lo escrito era un texto a buscar, no el nombre de nadie
  function textRow(key, term) {
    if (!moved || moved.key !== key || !same(moved.typed, term)) { moved = null; return; }
    const t = moved.typed;
    const label = key === 'in' ? L('Buscar "' + t + '" en otro canal', 'Search for "' + t + '" in another channel')
      : key === 'has' ? L('Buscar "' + t + '" con otro tipo de contenido', 'Search for "' + t + '" with another type of content')
        : key === 'mentions' ? L('Buscar "' + t + '" con otra mención', 'Search for "' + t + '" with another mention')
          : L('Buscar "' + t + '" de otra persona', 'Search for "' + t + '" from someone else');
    drop.appendChild(el('div', 'puente-busca-sep'));
    drop.appendChild(row(IC.hist, label, null, () => { moved = null; input.value = t; put(key + ':'); }));
  }
  function go() {
    const q = fullQuery();
    if (!q) return;
    hide();
    try { app._searchSaveRecent(q); app._searchRun(q); } catch (err) { console.warn('[puente] buscador:', err); }
  }

  function renderRoot() {
    if (!isDm()) {
      section(L('Filtros', 'Filters'));
      drop.appendChild(row(IC.from, L('De un usuario específico', 'From a specific user'), exampleSub('from:', L('usuario', 'user')), () => choose('from')));
      drop.appendChild(row(IC.in, L('Enviado en un canal específico', 'Sent in a specific channel'), exampleSub('in:', L('canal', 'channel')), () => choose('in')));
      drop.appendChild(row(IC.has, L('Incluye un tipo de contenido', 'Includes a type of content'), exampleSub('has:', L('enlace, imagen, video o archivo', 'link, image, video or file')), () => choose('has')));
      drop.appendChild(row(IC.mentions, L('Menciona a un usuario', 'Mentions a user'), exampleSub('mentions:', L('usuario', 'user')), () => choose('mentions')));
      drop.appendChild(row(IC.more, L('Más filtros', 'More filters'), L('fechas y mensajes fijados', 'dates and pinned messages'), () => renderMore()));
    }
    const recent = (app._searchLoadRecent ? app._searchLoadRecent() : []).filter(Boolean);
    if (recent.length) {
      if (!isDm()) drop.appendChild(el('div', 'puente-busca-sep'));
      const clear = el('button', 'puente-busca-borrar'); clear.type = 'button'; clear.title = L('Borrar el historial', 'Clear the history'); clear.innerHTML = IC.trash;
      clear.addEventListener('mousedown', (e) => e.preventDefault());
      clear.addEventListener('click', (e) => { e.stopPropagation(); try { localStorage.removeItem('haven_recent_searches'); } catch { /* nada */ } render(); });
      section(L('Historial', 'History'), clear);
      for (const q of recent) drop.appendChild(row(IC.hist, q, null, () => { setQuery(q); go(); }, 'historial'));
    }
  }
  function exampleSub(key, what) {
    const s = document.createDocumentFragment();
    s.appendChild(el('b', '', key));
    s.appendChild(document.createTextNode(' ' + what));
    const w = el('span'); w.appendChild(s); return w;
  }
  function renderMore() {
    drop.textContent = ''; items = []; active = -1;
    section(L('Más filtros', 'More filters'));
    drop.appendChild(row(IC.cal, L('Antes de una fecha', 'Before a date'), exampleSub('before:', L('fecha', 'date')), () => put('before:')));
    drop.appendChild(row(IC.cal, L('Después de una fecha', 'After a date'), exampleSub('after:', L('fecha', 'date')), () => put('after:')));
    drop.appendChild(row(IC.cal, L('En una fecha', 'On a date'), exampleSub('during:', L('fecha', 'date')), () => put('during:')));
    drop.appendChild(row(IC.pin, L('Mensajes fijados', 'Pinned messages'), exampleSub('pinned:', 'true'), () => put('pinned:true', true)));
    show();
  }
  function renderPeople(key, term) {
    const my = ++seq;
    clearTimeout(timer);
    timer = setTimeout(() => {
      people(term)
        .then(list => {
          if (my !== seq || !list) return;
          drop.textContent = ''; items = []; active = -1;
          section(key === 'from' ? L('De', 'From') : L('Menciona a', 'Mentions'));
          for (const p of list) {
            const sub = p.discord ? 'Discord' : (p.usuario || '');
            drop.appendChild(row(p.avatar ? { url: p.avatar } : { letter: String(p.nombre).charAt(0).toUpperCase() }, p.nombre, sub,
              () => put(key + ':' + quote(p.nombre), true)));
          }
          if (!items.length) drop.appendChild(el('div', 'puente-busca-vacio', term ? L('No encontramos a nadie con ese nombre', "We couldn't find anyone with that name") : L('Escribí un nombre', 'Type a name')));
          else mark(0);
          textRow(key, term);
          show();
        }).catch(() => {});
    }, 150);
  }
  function renderDate(key) {
    drop.textContent = ''; items = []; active = -1;
    section(key === 'before' ? L('Antes de', 'Before') : key === 'after' ? L('Después de', 'After') : L('En la fecha', 'On the date'));
    const box = el('div', 'puente-busca-fecha');
    const d = el('input'); d.type = 'date';
    d.max = new Date().toISOString().slice(0, 10);
    const ok = el('button', 'puente-busca-ok', L('Aplicar', 'Apply')); ok.type = 'button';
    const apply = () => { if (d.value) put(key + ':' + d.value, true); };
    ok.addEventListener('click', (e) => { e.stopPropagation(); apply(); });
    d.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } if (e.key === 'Escape') { input.focus(); hide(); } });
    box.append(d, ok);
    drop.appendChild(box);
    show();
  }
  function render() {
    if (!drop) return;
    drop.textContent = ''; items = []; active = -1;
    const v = input.value;
    const m = !isDm() && /(?:^|\s)(from|mentions|in|has|before|after|during):("?)([^"]*)$/.exec(v);
    if (m && !(m[2] === '' && /\s/.test(m[3]))) {
      const key = m[1], term = m[3].trim().toLowerCase();
      if (key === 'from' || key === 'mentions') { renderPeople(key, m[3].trim()); return; }
      if (key === 'in') {
        section(L('En', 'In'));
        for (const c of channels(term)) {
          drop.appendChild(row(IC.in, c.name, null, () => put('in:' + c.name, true)));
        }
      } else if (key === 'has') {
        section(L('Incluye', 'Includes'));
        for (const [val, label] of HAS.filter(([val]) => val.startsWith(term))) drop.appendChild(row(IC.has, label, 'has:' + val, () => put('has:' + val, true)));
      } else { renderDate(key); return; }
      if (!items.length) drop.appendChild(el('div', 'puente-busca-vacio', L('Sin coincidencias', 'No matches')));
      else mark(0);
      textRow(key, term);
      show();
      return;
    }
    renderRoot();
    if (drop.children.length) show(); else hide();
  }
  function show() { drop.style.display = 'block'; place(); }

  function setup() {
    input = document.getElementById('search-input');
    box = input && input.closest('.search-container');
    if (!box) return false;
    chipBox = el('span', 'puente-busca-fichas');
    box.insertBefore(chipBox, input);
    // A la derecha de todo en el encabezado, siempre visible
    if (box.parentElement && box.parentElement.lastElementChild !== box) box.parentElement.appendChild(box);
    box.classList.add('puente-busca-caja');
    // "Buscar en el chat" (el dueño, 5/12/2026: antes "Buscar en <servidor>")
    input.removeAttribute('data-i18n-placeholder');
    input.placeholder = L('Buscar en el chat', 'Search the chat');
    const lupa = el('span', 'puente-busca-lupa'); lupa.innerHTML = IC.hist;
    const x = el('button', 'puente-busca-x'); x.type = 'button'; x.title = L('Borrar la búsqueda', 'Clear the search');
    x.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z"/></svg>';
    x.addEventListener('mousedown', (e) => e.preventDefault());
    x.addEventListener('click', (e) => { e.stopPropagation(); hide(); try { app._searchClose(); } catch { /* nada */ } input.value = ''; chips = []; drawChips(); });
    // Al cerrar la busqueda desde el panel, tambien se van las fichas
    cvAl('_searchClose:listo', () => { chips = []; drawChips(); }); // (momento de cv-base.js)
    box.append(lupa, x);
    // Con resultados, la columna de la derecha se ensancha (como el panel de Discord)
    const panel = document.getElementById('search-panel');
    const column = panel && panel.parentElement;
    if (column && column !== document.body) {
      const wide = () => column.classList.toggle('puente-busca-ancha', panel.style.display !== 'none' && panel.style.display !== '');
      new MutationObserver(wide).observe(panel, { attributes: true, attributeFilter: ['style'] });
      wide();
    }
    drop = el('div', 'puente-busca');
    drop.id = 'puente-busca';
    drop.style.display = 'none';
    document.body.appendChild(drop);

    // Antes que Haven: sin buscar a cada tecla, Enter busca, flechas eligen
    document.addEventListener('input', (e) => {
      if (e.target !== input) return;
      e.stopPropagation();
      // Un filtro escrito a mano y seguido de un espacio pasa a ser ficha
      const done = /(?:^|\s)((?:from|in|has|mentions|before|after|during|pinned):(?:"[^"]+"|[^\s"]+))\s$/i.exec(input.value);
      if (done) { input.value = input.value.slice(0, input.value.length - done[0].length).replace(/\s+$/, '') + (input.value.slice(0, input.value.length - done[0].length).trim() ? ' ' : ''); addChip(done[1]); }
      box.classList.toggle('con-texto', !!(input.value || chips.length));
      render();
    }, true);
    document.addEventListener('keydown', (e) => {
      if (e.target !== input) return;
      const open = drop.style.display !== 'none' && items.length;
      if (e.key === 'ArrowDown' && open) { e.preventDefault(); e.stopPropagation(); mark((active + 1) % items.length); return; }
      if (e.key === 'ArrowUp' && open) { e.preventDefault(); e.stopPropagation(); mark((active - 1 + items.length) % items.length); return; }
      if (e.key === 'Enter') {
        e.preventDefault(); e.stopPropagation();
        const v = input.value;
        const typing = /(?:^|\s)(from|mentions|in|has):("?)[^"\s]*$/.test(v) || /(?:^|\s)(from|mentions):"[^"]*$/.test(v);
        if (open && active >= 0 && (typing || !v.trim())) items[active].click();
        else go();
        return;
      }
      // Borrar con la caja vacia saca la ultima ficha
      if (e.key === 'Backspace' && chips.length && input.selectionStart === 0 && input.selectionEnd === 0) {
        e.preventDefault(); e.stopPropagation(); chips.pop(); drawChips(); render(); return;
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (drop.style.display !== 'none') hide();
        else input.blur();
      }
    }, true);
    input.addEventListener('focus', () => { box.classList.add('enfocada'); render(); });
    input.addEventListener('blur', () => { box.classList.remove('enfocada'); setTimeout(() => { if (document.activeElement !== input && !drop.contains(document.activeElement)) hide(); }, 150); });
    document.addEventListener('mousedown', (e) => { if (drop.style.display !== 'none' && !drop.contains(e.target) && !box.contains(e.target)) hide(); }, true);
    addEventListener('resize', () => { if (drop.style.display !== 'none') place(); });
    return true;
  }

  let tries = 0;
  (function wait() {
    app = window.app;
    if (!app || typeof app._searchRun !== 'function' || !app.serverSettings || !document.getElementById('search-input')) { if (++tries < 120) setTimeout(wait, 500); return; }
    try { setup(); } catch (err) { console.warn('[puente] buscador:', err); }
  })();
});
