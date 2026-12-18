// Appearance: animated pictures, zoom, picture and embed size, and the custom
// dropdowns that replace plain select boxes. (CV Chat: el diseño es el mismo para
// todos y esta escrito en el chat; sus opciones de Configuracion, que nadie veia,
// salieron en la etapa 3l, 18/12/2026)

export default {

// ── Animated chat images (#5526) ─────────────────────────────────────────
// Same idea as the animated-pfp policy below, pointed at images in messages.
// Reuses _frozenFrame, so a GIF posted twice is only ever captured once.
//
// Always, i.e. exactly how Haven behaved before, or on hover with Reduce motion
// (Settings > Accessibility). (CV Chat: igual para todos desde la etapa 3l)
//
// The URL to test is not always the src: a remote image is served through
// /api/media-proxy, whose URL ends in a token rather than .gif. data-mp-origin
// carries the real address alongside it, so that is what gets checked. Proxied
// images are same-origin, which is also what keeps the canvas readable.

_viewerChatAnimPref() {
  // Reduce motion (Settings > Accessibility) turns 'always' into 'hover': a
  // GIF or animated emoji stays still until it is hovered or tapped.
  return this._motionReduced() ? 'hover' : 'always';
},

_motionReduced() {
  return document.documentElement.classList.contains('reduce-motion');
},

// The address to judge "can this animate" by, unwrapping the media proxy.
_chatImgRealUrl(img) {
  return img.getAttribute('data-mp-origin') || img.getAttribute('data-lazy-src') || img.getAttribute('src') || '';
},

_applyViewerChatAnimPref() {
  const pref = this._viewerChatAnimPref();
  document.querySelectorAll('img:is(.chat-image, .custom-emoji)[data-chat-animated-src]').forEach((img) => {
    if (pref === 'always') {
      img.dataset.chatAnimPlaying = '1';
      if (img.getAttribute('src') !== img.dataset.chatAnimatedSrc) img.src = img.dataset.chatAnimatedSrc;
      return;
    }
    const live = pref === 'hover' && img.matches(':hover');
    if (live) { img.dataset.chatAnimPlaying = '1'; return; }
    img.dataset.chatAnimPlaying = '';
    this._frozenFrame(img.dataset.chatAnimatedSrc).then((f) => {
      if (f && img.dataset.chatAnimPlaying !== '1') img.src = f;
    });
  });
  // Nothing is frozen yet on a fresh switch away from 'always', so sweep too.
  if (pref !== 'always') {
    document.querySelectorAll('img:is(.chat-image, .custom-emoji):not([data-chat-anim-done])').forEach((img) => this._freezeChatImg(img));
  }
},

_freezeChatImg(img) {
  if (!img || img.dataset.chatAnimDone) return;
  const pref = this._viewerChatAnimPref();
  if (pref === 'always') return;                 // leave it alone, and leave it re-checkable
  const src = img.getAttribute('src') || '';
  if (!src || src.startsWith('data:')) return;   // not loaded yet, or already a frozen frame
  if (!this._animCanAnimate(this._chatImgRealUrl(img))) { img.dataset.chatAnimDone = '1'; return; }
  img.dataset.chatAnimDone = '1';
  img.dataset.chatAnimatedSrc = src;
  if (img.matches(':hover')) { img.dataset.chatAnimPlaying = '1'; return; }
  this._frozenFrame(src).then((frozen) => {
    if (frozen && img.dataset.chatAnimPlaying !== '1' && img.getAttribute('src') === src) img.src = frozen;
  });
},

// Hover to play, leave to re-freeze. Bound once, delegated, so it keeps working
// across every re-render without rebinding per image.
_setupChatAnimHover() {
  if (this._chatAnimHoverBound) return;
  this._chatAnimHoverBound = true;
  const over = (e) => {
    const img = e.target;
    if (!img || !img.matches || !img.matches('img:is(.chat-image, .custom-emoji)[data-chat-animated-src]')) return;
    if (this._viewerChatAnimPref() !== 'hover') return;
    img.dataset.chatAnimPlaying = '1';
    img.src = img.dataset.chatAnimatedSrc;   // reassigning restarts from frame 1
  };
  const out = (e) => {
    const img = e.target;
    if (!img || !img.matches || !img.matches('img:is(.chat-image, .custom-emoji)[data-chat-animated-src]')) return;
    if (this._viewerChatAnimPref() !== 'hover') return;
    img.dataset.chatAnimPlaying = '';
    this._frozenFrame(img.dataset.chatAnimatedSrc).then((f) => {
      if (f && img.dataset.chatAnimPlaying !== '1') img.src = f;
    });
  };
  document.addEventListener('mouseover', over, true);
  document.addEventListener('mouseout', out, true);
  // A GIF that has not finished loading has no frame to capture yet, so catch
  // it on load as well as when it is inserted.
  document.addEventListener('load', (e) => {
    const img = e.target;
    if (img && img.matches && img.matches('img:is(.chat-image, .custom-emoji):not([data-chat-anim-done])')) this._freezeChatImg(img);
  }, true);
},

// ── Animated-profile policy (freeze animated pfps to their first frame) ──
// Two sides decide this, and the more restrictive one wins.
//
// The pfp OWNER's policy rides on each <img> as data-animate, so someone with a
// busy GIF can choose not to inflict it on everyone: 'disabled' stays frozen for
// every viewer, no exceptions.
//
// What the VIEWER sees: 'trigger' pfps play only while hovering the message
// or with the profile card open. (CV Chat: igual para todos desde la etapa 3l;
// antes cada uno podia elegir siempre o nunca, haven_animate_pfp)
//
// Freezing is pure client side: the first frame is captured to a data URL via
// <canvas>, so no static file or server work is needed. Same-origin uploads keep
// the canvas untainted; if a privacy mode blocks the read the image is left
// animated.

// Re-evaluate every already-frozen pfp: back to the first frame unless it is
// inside a live trigger.
_applyViewerAnimPref() {
  document.querySelectorAll('img[data-animate="trigger"][data-animated-src]').forEach((img) => {
    // Keep playing only if the viewer is genuinely hovering it or has the card open.
    const live = img.closest('[data-anim-play]') || img.closest('.message:hover, .message-compact:hover');
    if (live) { img.dataset.animPlaying = '1'; return; }
    img.dataset.animPlaying = '';
    this._frozenFrame(img.dataset.animatedSrc).then((f) => {
      if (f && img.dataset.animPlaying !== '1') img.src = f;
    });
  });
},

// data-animate attribute (with leading space) for an avatar <img>.
_animAttr(mode) {
  return mode === 'disabled' ? ' data-animate="disabled"' : ' data-animate="trigger"';
},

// Only these formats can carry animation; skip the rest (e.g. jpeg) entirely.
_animCanAnimate(url) {
  return /\.(gif|apng|png|webp)(\?|#|$)/i.test(url || '');
},

// One frozen-frame data URL per unique image URL, deduped across every render.
// Returns a Promise resolving to the data URL, or null if capture is blocked.
// CV Chat: las fotos de perfil (las que pasaron por _freezePfpImg, en _cvAvatares) se copian al tamaño en que se ven
// (hasta 160 px), achicadas fuera del hilo principal cuando el navegador puede: copiadas al tamaño original, de a una
// y con el chat trabado, en un celular lento eran mas de 2 segundos al abrir. Las demas imagenes, como siempre.
// (puente-fotos-livianas)
_frozenFrame(url) {
  if (!this._frozenFrames) this._frozenFrames = new Map();
  const cached = this._frozenFrames.get(url);
  if (cached) return cached;
  const avatar = !!(this._cvAvatares && this._cvAvatares.has(url));
  const p = new Promise((resolve) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = avatar ? async () => {
      try {
        const MAX = 160;
        const w = im.naturalWidth || 1, h = im.naturalHeight || 1, k = Math.min(1, MAX / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * k)), chh = Math.max(1, Math.round(h * k));
        const c = document.createElement('canvas'); c.width = cw; c.height = chh;
        const ctx = c.getContext('2d');
        let fuente = im;
        if (typeof createImageBitmap === 'function') { try { fuente = await createImageBitmap(im, { resizeWidth: cw, resizeHeight: chh, resizeQuality: 'high' }); } catch { fuente = im; } }
        ctx.drawImage(fuente, 0, 0, cw, chh);
        if (fuente !== im && fuente.close) fuente.close();
        resolve(c.toDataURL('image/png'));
      } catch { resolve(null); }
    } : () => {
      try {
        const c = document.createElement('canvas');
        c.width = im.naturalWidth || 1;
        c.height = im.naturalHeight || 1;
        c.getContext('2d').drawImage(im, 0, 0);
        resolve(c.toDataURL('image/png'));
      } catch { resolve(null); }
    };
    im.onerror = () => resolve(null);
    im.src = url;
  });
  this._frozenFrames.set(url, p);
  return p;
},

// Freeze one pfp <img> to its first frame (idempotent via data-anim-done). The
// live URL is stashed on data-animated-src so 'trigger' can play it on demand.
_freezePfpImg(img) {
  if (!img || img.dataset.animDone) return;
  // CV Chat: queda anotada como foto de perfil (_frozenFrame la copia chica)
  try {
    const u = img.getAttribute('src') || '';
    if (u && !u.startsWith('data:')) (this._cvAvatares || (this._cvAvatares = new Set())).add(u);
  } catch { /* sigue */ }
  const mode = img.dataset.animate;
  if (mode !== 'trigger' && mode !== 'disabled') { img.dataset.animDone = '1'; return; }
  const url = img.getAttribute('src') || '';
  if (url.startsWith('data:') || !this._animCanAnimate(url)) { img.dataset.animDone = '1'; return; }
  img.dataset.animDone = '1';
  img.dataset.animatedSrc = url;
  // The owner's 'disabled' is absolute. Otherwise it waits for a trigger.
  // Inside a live trigger context (an open profile card) leave it animating.
  if (mode === 'trigger' && img.closest && img.closest('[data-anim-play]')) img.dataset.animPlaying = '1';
  this._frozenFrame(url).then((frozen) => {
    // Do not clobber an in-flight hover/profile play, and only swap if still the live src.
    if (frozen && img.dataset.animPlaying !== '1' && img.getAttribute('src') === url) img.src = frozen;
  });
},

// Play (loop) or re-freeze every 'trigger' pfp image inside a container.
_setPfpAnimation(container, play) {
  if (!container || !container.querySelectorAll) return;
  container.querySelectorAll('img[data-animate="trigger"][data-animated-src]').forEach((img) => {
    if (play) {
      img.dataset.animPlaying = '1';
      img.src = img.dataset.animatedSrc; // reassigning restarts the loop from frame 1
    } else {
      img.dataset.animPlaying = '';
      this._frozenFrame(img.dataset.animatedSrc).then((f) => {
        if (f && img.dataset.animPlaying !== '1') img.src = f;
      });
    }
  });
},

// Wire the two trigger contexts: hovering a message row, and (handled at build
// time) opening a profile card. Set up once.
_setupPfpAnimationTriggers() {
  if (this._pfpAnimTriggersSet) return;
  const messages = document.getElementById('messages');
  if (!messages) return; // messages container not mounted yet; retried on next setup
  this._pfpAnimTriggersSet = true;
  messages.addEventListener('mouseover', (e) => {
    const row = e.target.closest('.message, .message-compact');
    if (!row) return;
    const from = e.relatedTarget;
    if (from && row.contains(from)) return; // moved within the same row
    this._setPfpAnimation(row, true);
  });
  messages.addEventListener('mouseout', (e) => {
    const row = e.target.closest('.message, .message-compact');
    if (!row) return;
    const to = e.relatedTarget;
    if (to && row.contains(to)) return; // still within the row
    this._setPfpAnimation(row, false);
  });
},

// ── Custom dropdown wrapper for native <select> elements (#5418) ──
// Native <select> popups render outside the Haven window and can't be
// constrained or styled. This wraps a select with a custom display + panel
// that lives inside the modal, scrolls when long, and stays inside bounds.
_enhanceSelectAsCustom(selectEl) {
  if (!selectEl) return;
  // Re-entry path: rebuild options from the underlying <select>.
  if (selectEl.dataset.customEnhanced === '1') {
    const wrap = selectEl.parentElement;
    if (wrap && wrap._csRebuild) wrap._csRebuild();
    return;
  }
  selectEl.dataset.customEnhanced = '1';

  const wrap = document.createElement('div');
  wrap.className = 'custom-select-wrap ' + (selectEl.className || '');
  wrap.style.position = 'relative';
  selectEl.parentNode.insertBefore(wrap, selectEl);
  wrap.appendChild(selectEl);
  selectEl.style.display = 'none';

  const display = document.createElement('button');
  display.type = 'button';
  display.className = 'custom-select-display';
  display.innerHTML = '<span class="custom-select-label"></span><span class="custom-select-caret">▾</span>';
  wrap.appendChild(display);

  const panel = document.createElement('div');
  panel.className = 'custom-select-panel';
  panel.style.display = 'none';
  wrap.appendChild(panel);

  const labelEl = display.querySelector('.custom-select-label');

  const buildPanel = () => {
    panel.innerHTML = '';
    const addOption = (opt) => {
      const item = document.createElement('div');
      item.className = 'custom-select-option';
      item.textContent = opt.textContent;
      item.dataset.value = opt.value;
      if (opt.value === selectEl.value) item.classList.add('selected');
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        selectEl.value = opt.value;
        selectEl.dispatchEvent(new Event('change', { bubbles: true }));
        syncLabel();
        panel.style.display = 'none';
      });
      panel.appendChild(item);
    };
    Array.from(selectEl.children).forEach(child => {
      if (child.tagName === 'OPTGROUP') {
        const grp = document.createElement('div');
        grp.className = 'custom-select-group-label';
        grp.textContent = child.label;
        panel.appendChild(grp);
        Array.from(child.children).forEach(addOption);
      } else if (child.tagName === 'OPTION') {
        addOption(child);
      }
    });
  };

  const syncLabel = () => {
    const opt = Array.from(selectEl.querySelectorAll('option')).find(o => o.value === selectEl.value);
    labelEl.textContent = opt ? opt.textContent : '';
  };

  const openPanel = () => {
    buildPanel();
    panel.style.display = 'block';
    // Position: prefer below; flip to above if not enough room.
    const rect = display.getBoundingClientRect();
    const modalContent = display.closest('.modal-content') || display.closest('.modal') || document.body;
    const mc = modalContent.getBoundingClientRect();
    const below = mc.bottom - rect.bottom;
    const above = rect.top - mc.top;
    const room = Math.max(120, Math.min(280, Math.max(below, above) - 16));
    panel.style.maxHeight = room + 'px';
    if (below < 160 && above > below) {
      panel.classList.add('flip-up');
    } else {
      panel.classList.remove('flip-up');
    }
  };

  display.addEventListener('click', (e) => {
    e.stopPropagation();
    if (panel.style.display === 'none') openPanel();
    else panel.style.display = 'none';
  });

  // Closing on an outside click used to register a document listener per
  // dropdown, capturing that wrap and panel. Every rebuild of a settings
  // surface makes fresh <select> elements, so each open left another handler
  // behind pinning detached DOM. Ten opens, ten listeners, none removed.
  //
  // One delegated listener for every custom select instead, installed once and
  // finding open panels from the DOM rather than from a closure, so nothing is
  // captured and there is nothing to clean up. (#5426)
  if (!document._csOutsideClickBound) {
    document._csOutsideClickBound = true;
    document.addEventListener('click', (e) => {
      document.querySelectorAll('.custom-select-panel').forEach(openPanel => {
        if (openPanel.style.display === 'none') return;
        const owner = openPanel.closest('.custom-select-wrap');
        if (!owner || !owner.contains(e.target)) openPanel.style.display = 'none';
      });
    });
  }

  selectEl.addEventListener('change', syncLabel);
  wrap._csRebuild = buildPanel;
  syncLabel();
},

// Helper function to simplify picker setups
_setupPicker(pickerId, storageKey, allowedValues, defaultValue, dataKey, onChange, buttonDataKey) {
  if (!allowedValues.includes(defaultValue)) {
    throw new Error(`Invalid default value "${defaultValue}" for ${pickerId}`);
  }

  const picker = document.getElementById(pickerId);
  if (!picker) return null;

  const dataKeys = Array.isArray(dataKey) ? dataKey : [dataKey];
  buttonDataKey ??= dataKeys[0];
  const apply = (value, notify = false) => {
    dataKeys.forEach(key => {
      document.documentElement.dataset[key] = value;
    });

    picker.querySelectorAll('.density-btn').forEach(btn => {
      const on = btn.dataset[buttonDataKey] === value;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');   // screen readers hear which one is picked
    });
    if (notify) onChange?.(value);
  };

  const stored = localStorage.getItem(storageKey);
  const saved = allowedValues.includes(stored) ? stored : defaultValue;
  apply(saved);

  picker.addEventListener('click', (e) => {
    const btn = e.target.closest('.density-btn');
    if (!btn || !picker.contains(btn)) return;
    const value = btn.dataset[buttonDataKey];
    if (!allowedValues.includes(value)) return;

    // Saved before onChange runs, so a handler that reads the setting back
    // gets the new value.
    try { localStorage.setItem(storageKey, value); } catch { /* storage blocked (private mode): nothing is remembered, nothing else breaks */ }
    apply(value, true);
  });
  return saved;
},

// ── Interface Zoom slider ──
// Scales the whole UI by setting the root font-size through --ui-scale (a
// percentage). Everything is sized in rem, so one change rescales the entire
// interface crisply and the layout reflows, with no CSS zoom/transform.
_setupZoomSlider() {
  const slider = document.getElementById('ui-zoom-slider');
  if (!slider) return;

  // Starting value: saved scale, else 100. (CV Chat: sin el tamaño de letra viejo de 4 escalones, haven-fontsize, que
  // el diseño fijo ya borraba para todos: etapa 3l)
  let pct = parseInt(localStorage.getItem('haven-zoom'), 10);
  if (!pct) pct = 100;

  this._bindStepSlider({
    slider,
    label: document.getElementById('ui-zoom-value'),
    outBtn: document.getElementById('zoom-out-btn'),
    inBtn: document.getElementById('zoom-in-btn'),
    value: pct,
    apply: (value, persist) => {
      document.documentElement.style.setProperty('--ui-scale', value + '%');
      if (persist) localStorage.setItem('haven-zoom', value);
    },
  });
},

// A percentage slider with − / + steppers, a live readout and an optional
// reset button: Zoom, and Message Text Size under Accessibility. The range
// and step come from the <input>; apply(value, persist) does the work and is
// called once at setup with persist false.
_bindStepSlider({ slider, label, outBtn, inBtn, resetBtn, resetTo = 100, value, apply }) {
  const MIN = parseInt(slider.min, 10) || 0;
  const MAX = parseInt(slider.max, 10) || 100;
  const STEP = parseInt(slider.step, 10) || 5;
  const clamp = (n) => Math.min(MAX, Math.max(MIN, n));
  let pct = clamp(value);

  const set = (next, persist) => {
    pct = clamp(next);
    slider.value = pct;
    if (label) label.textContent = pct + '%';
    if (resetBtn) resetBtn.disabled = pct === resetTo;
    apply(pct, persist);
  };

  set(pct, false);
  slider.addEventListener('input', () => set(parseInt(slider.value, 10) || resetTo, true));
  outBtn?.addEventListener('click', () => set(pct - STEP, true));
  inBtn?.addEventListener('click', () => set(pct + STEP, true));
  resetBtn?.addEventListener('click', () => set(resetTo, true));
},

// Link previews start folded when this device asked for it (haven-previews-folded). (CV Chat: su interruptor de
// Configuracion, que nadie veia, salio en la etapa 3l, 18/12/2026; lo guardado sigue valiendo)
_previewsStartFolded() {
  this._startFolded === undefined && (this._startFolded = localStorage.getItem('haven-previews-folded') === 'true');
  return this._startFolded;
},

// The size of every link preview: medium. The size menu on each card changes
// it for every preview until the page reloads (app-media-playback.js).
// (CV Chat: igual para todos desde la etapa 3l; hasta entonces quedaba en este
// dispositivo, haven-embed-size, y el diseño fijo lo devolvia a mediano)
_normalizeEmbedSize(mode) {
  return ['full', 'medium', 'small'].includes(mode) ? mode : 'medium';
},

_embedSize() {
  return 'medium';
},

_applyEmbedSize(mode) {
  mode = this._normalizeEmbedSize(mode);
  document.body.classList.remove('embed-size-small', 'embed-size-medium', 'embed-size-full');
  document.body.classList.add(`embed-size-${mode}`);
  const label = t(`settings.embed_display.${mode}`);
  document.querySelectorAll('.lp-size-label').forEach(b => { b.textContent = label; });
},

};
