// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Las hojas de emojis y de GIFs como en la app de Discord (el dueño, 6/12/2026, con fotos: "debe verse así y al estirarse
// para arriba debe tapar todo"): abren a la altura del teclado (ALTO_HOJA, % de la pantalla) con el cuadro de escribir
// arriba; estiradas llegan hasta abajo de la cabecera del canal y tapan el chat y el cuadro, que no se mueve de donde
// estaba (antes subia con la hoja y despues la hoja le pasaba por encima)
const ALTO_HOJA = 40;
function altoMaximo() {
  const alto = window.innerHeight || 1;
  const cab = document.querySelector('.channel-header');
  const arriba = cab ? Math.max(0, cab.getBoundingClientRect().bottom) : 56;
  return Math.max(ALTO_HOJA, Math.min(96, ((alto - arriba) / alto) * 100));
}
// (el cuadro de escribir queda arriba de la hoja hasta ALTO_HOJA; mas arriba la hoja lo tapa, con la cabecera oscurecida)
function altoCuadro(vh) {
  const root = document.documentElement;
  root.classList.toggle('puente-hoja-alta', vh > ALTO_HOJA + 1);
  return Math.min(vh, ALTO_HOJA);
}

// Pantallas tactiles: el selector de emojis y stickers del cuadro de escribir
// (tambien al editar un mensaje) como en la app de Discord: una hoja que sube
// desde abajo a media pantalla, con "Usados frecuentemente" arriba de todo.
// Deslizando la lista (o la manija) hacia arriba se agranda hasta casi toda la
// pantalla; hacia abajo se achica y, muy abajo, se cierra. Tocar afuera tambien
// la cierra. Es el mismo selector de Haven (emojis, stickers, buscador, tono de
// piel); solo cambia donde y como se muestra. El teclado no aparece mientras
// esta abierta, como en Discord, y el emoji se escribe donde estaba el cursor.
cvTemprano('hoja-emojis', function () {
  if (!matchMedia('(pointer: coarse)').matches) return;
  const MIN_VH = 30, DEFAULT_VH = ALTO_HOJA;
  let height = DEFAULT_VH; // como en Discord, siempre abre a la altura del teclado
  let frequent = null, frequentAt = 0;

  const picker = () => document.getElementById('emoji-picker');
  const isOpen = (p) => p && p.style.display === 'flex';
  const setHeight = (p, vh) => {
    p.style.setProperty('--puente-emojis-alto', vh + 'vh');
    if (document.documentElement.classList.contains('puente-hoja-abierta')) document.documentElement.style.setProperty('--puente-hoja-alto', altoCuadro(vh) + 'vh'); // el cuadro sigue a la manija (hasta ALTO_HOJA)
  };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };

  function loadFrequent() {
    if (frequent && Date.now() - frequentAt < 10 * 60 * 1000) return;
    const tk = token();
    if (!tk) return;
    frequentAt = Date.now();
    fetch('/puente/api/reacciones-frecuentes?n=27', { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => (r.ok ? r.json() : null)).then(d => { if (d && Array.isArray(d.emojis)) frequent = d.emojis; }).catch(() => {});
  }

  function closeBackdrop() { document.getElementById('puente-emoji-backdrop')?.remove(); }
  function hideKeyboard(p) {
    const a = document.activeElement;
    if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT') && !(p.contains(a) && a.classList.contains('emoji-search-input') && a.value)) a.blur();
  }

  // Escribir un emoji donde estaba el cursor (como los botones de Haven), sin abrir el teclado
  function insert(app, value) {
    const input = app._activeEditTextarea || document.getElementById('message-input');
    if (!input) return;
    const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? start;
    input.value = input.value.substring(0, start) + value + input.value.substring(end);
    input.selectionStart = input.selectionEnd = start + value.length;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function addFrequent(app, p) {
    const grid = p.querySelector('.emoji-grid');
    if (!grid || !frequent || !frequent.length || grid.querySelector('.puente-emoji-frequent')) return;
    const sec = document.createElement('div');
    sec.className = 'emoji-cat puente-emoji-frequent';
    const head = document.createElement('div');
    head.className = 'emoji-cat-header';
    head.textContent = 'Usados frecuentemente';
    const cg = document.createElement('div');
    cg.className = 'emoji-cat-grid';
    for (const f of frequent) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'emoji-item';
      b.title = f.emoji;
      const value = f.url ? f.emoji : (typeof app._toneEmoji === 'function' ? app._toneEmoji(f.emoji) : f.emoji);
      if (f.url) { const img = document.createElement('img'); img.src = f.url; img.alt = f.emoji; img.className = 'custom-emoji'; b.appendChild(img); }
      else b.textContent = value;
      b.addEventListener('click', (e) => { e.stopPropagation(); insert(app, value); });
      cg.appendChild(b);
    }
    sec.append(head, cg);
    grid.insertBefore(sec, grid.firstChild);
    grid.scrollTop = 0;
    const tabs = p.querySelector('.emoji-tab-row');
    if (tabs && !tabs.querySelector('.puente-emoji-tab-frequent')) {
      const t = document.createElement('button');
      t.type = 'button';
      t.className = 'emoji-tab puente-emoji-tab-frequent';
      t.title = 'Usados frecuentemente';
      t.textContent = '🕒';
      t.addEventListener('click', (e) => { e.stopPropagation(); grid.scrollTo({ top: 0, behavior: cvDesplazamiento() }); });
      tabs.insertBefore(t, tabs.firstChild);
    }
    // (mientras se ve "Usados frecuentemente", la categoria resaltada abajo es el reloj, como en Discord: la de Haven no
    // la conoce y marcaba la siguiente)
    const marcar = () => {
      const t = tabs && tabs.querySelector('.puente-emoji-tab-frequent');
      if (!t || !sec.isConnected) return;
      const ve = sec.getBoundingClientRect().bottom > grid.getBoundingClientRect().top + 24;
      if (ve) for (const x of tabs.querySelectorAll('.emoji-tab.active')) if (x !== t) x.classList.remove('active');
      t.classList.toggle('active', ve);
    };
    grid.addEventListener('scroll', marcar, { passive: true });
    requestAnimationFrame(marcar);
  }

  // Arrastrar para cambiar el alto: con la manija siempre; con la lista, hacia
  // arriba mientras no este a pantalla completa, y hacia abajo si esta arriba de todo;
  // con la parte de arriba (pestañas, buscador), cuando el dedo va para arriba o para
  // abajo (no de costado, que es para desplazar las pestañas).
  function dragResize(app, p, el, fromList) {
    let y0 = null, x0 = 0, h0 = height, active = false, MAX_VH = 92;
    const zone = fromList === 'zona';
    el.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; h0 = height; MAX_VH = altoMaximo(); active = !fromList; if (!fromList) p.style.transition = 'none'; }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (y0 === null) return;
      const dy = y0 - e.touches[0].clientY; // > 0 hacia arriba
      if (zone && !active) {
        if (Math.abs(dy) < 8) return;
        if (Math.abs(e.touches[0].clientX - x0) > Math.abs(dy)) { y0 = null; return; } // de costado: no es para la hoja
        active = true; y0 = e.touches[0].clientY; h0 = height; p.style.transition = 'none';
      } else if (fromList && !active) {
        const grid = el;
        if ((dy > 6 && height < MAX_VH - 0.5) || (dy < -6 && grid.scrollTop <= 0)) { active = true; y0 = e.touches[0].clientY; h0 = height; p.style.transition = 'none'; }
        else return;
      }
      const vh = h0 + ((y0 - e.touches[0].clientY) / window.innerHeight) * 100;
      puenteArrastre.inicio(p, '--puente-emojis-alto', h0, MAX_VH, ALTO_HOJA);
      height = Math.max(10, Math.min(MAX_VH, vh));
      puenteArrastre.mover(p, height);
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    const soltar = () => {
      const was = active;
      y0 = null; active = false;
      if (!p._puenteArrastre) p.style.transition = '';
      puenteArrastre.fin(p);
      if (!was) return;
      if (height < MIN_VH - 5) { height = DEFAULT_VH; close(app); return; }
      height = Math.max(MIN_VH, height);
      setHeight(p, height);
    };
    el.addEventListener('touchend', soltar, { passive: true });
    el.addEventListener('touchcancel', soltar, { passive: true });
  }

  function decorate(app) {
    const p = picker();
    if (!isOpen(p)) { closeBackdrop(); return; }
    // A la capa de arriba: dentro del cuadro de escribir quedaba debajo del fondo oscuro
    if (p.parentElement !== document.body) {
      p._havenOrigParent = p.parentElement;
      document.body.appendChild(p);
    }
    p.classList.add('puente-emoji-sheet');
    if (document.documentElement.classList.contains('puente-hoja-cambio')) p.classList.add('puente-sin-subir'); // cambio de pestaña: aparece sin subir
    height = Math.min(height, altoMaximo());
    setHeight(p, height);
    puenteHojaAlto(altoCuadro(height));
    if (!p.querySelector(':scope > .puente-sheet-handle')) {
      const h = document.createElement('div');
      h.className = 'puente-sheet-handle puente-emoji-handle';
      p.insertBefore(h, p.firstChild);
      dragResize(app, p, h, false);
      const grid = p.querySelector('.emoji-grid, .sticker-grid');
      if (grid) dragResize(app, p, grid, true);
      for (const top of p.querySelectorAll(':scope > .emoji-section-row, :scope > .emoji-search-row, :scope > .emoji-tab-row')) dragResize(app, p, top, 'zona');
    }
    addFrequent(app, p);
    addGifTab(app, p);
    addBorrar(app, p);
    if (!document.getElementById('puente-emoji-backdrop')) {
      const back = document.createElement('div');
      back.id = 'puente-emoji-backdrop';
      if (document.documentElement.classList.contains('puente-hoja-cambio')) back.classList.add('puente-sin-subir'); // cambio de pestaña: aparece sin subir
      back.addEventListener('click', () => setTimeout(() => close(app), 0));
      document.body.appendChild(back);
    }
    hideKeyboard(p);
  }

  function close(app) {
    const p = picker();
    if (isOpen(p) && typeof app._toggleEmojiPicker === 'function') app._toggleEmojiPicker();
    closeBackdrop();
  }

  // El ⌫ de la app de Discord, a la derecha de las categorias: borra lo ultimo escrito (un emoji entero, tambien los del
  // club, :nombre:) sin abrir el teclado; mantenerlo apretado sigue borrando
  function addBorrar(app, p) {
    const row = p.querySelector(':scope > .emoji-tab-row');
    if (!row || row.querySelector('.puente-emoji-borrar')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'puente-emoji-borrar';
    b.title = 'Borrar';
    b.setAttribute('aria-label', 'Borrar');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M9.3 5h10.2A2.5 2.5 0 0 1 22 7.5v9a2.5 2.5 0 0 1-2.5 2.5H9.3a2 2 0 0 1-1.5-.7L2.4 12.6a1 1 0 0 1 0-1.2l5.4-5.7A2 2 0 0 1 9.3 5Zm3.4 3.8a1 1 0 0 0-1.4 1.4l1.8 1.8-1.8 1.8a1 1 0 1 0 1.4 1.4l1.8-1.8 1.8 1.8a1 1 0 0 0 1.4-1.4L15.9 12l1.8-1.8a1 1 0 0 0-1.4-1.4l-1.8 1.8-1.8-1.8Z"/></svg>';
    const borrar = () => {
      const input = app._activeEditTextarea || document.getElementById('message-input');
      if (!input || !input.value) return;
      let a = Math.min(input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length);
      const z = Math.max(input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length);
      if (a === z) {
        const antes = input.value.slice(0, a);
        const club = /:[a-zA-Z0-9_~-]+:$/.exec(antes);
        let ult = '';
        try { const s = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(antes)]; ult = s.length ? s[s.length - 1].segment : ''; } catch { ult = Array.from(antes).pop() || ''; }
        a -= club ? club[0].length : ult.length;
      }
      if (a < 0 || a === z) return;
      input.value = input.value.slice(0, a) + input.value.slice(z);
      input.selectionStart = input.selectionEnd = a;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    let t = null, rep = null;
    const parar = () => { clearTimeout(t); clearInterval(rep); t = null; rep = null; };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); parar(); borrar(); t = setTimeout(() => { rep = setInterval(borrar, 90); }, 420); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, parar);
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); }); // (ya se borro al apoyar)
    row.appendChild(b);
  }

  // Como en la app de Discord, un solo boton (la carita) con tres pestañas:
  // Emoji, GIFs y Stickers. GIFs abre la ventanita de GIFs en el mismo lugar y
  // del mismo alto, sin la animacion de abrir (ver la hoja de GIFs, abajo).
  // Al editar un mensaje no va: un GIF sale como mensaje nuevo.
  function addGifTab(app, p) {
    const row = p.querySelector(':scope > .emoji-section-row');
    const edit = app._activeEditTextarea;
    if (!row || row.querySelector('.puente-tab-gifs') || !document.getElementById('gif-picker') || (edit && edit.isConnected)) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'emoji-section-tab puente-tab-gifs';
    b.textContent = 'GIFs';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const hojas = window.puenteHojas;
      if (!hojas || !hojas.abrirGifs) return;
      hojas.sinAnimacion();
      hojas.abrirGifs(app, height); // la de GIFs esconde esta
    });
    row.insertBefore(b, row.children[1] || null);
  }
  window.puenteHojas = Object.assign(window.puenteHojas || {}, {
    // Desde la hoja de GIFs: abrir esta en la seccion pedida ('emoji' o 'sticker') y del mismo alto
    abrirEmojis(app, vh, section) {
      const p = picker();
      if (!p || typeof app._toggleEmojiPicker !== 'function') return;
      height = vh;
      app._emojiPickerSection = section;
      if (isOpen(p)) p.style.display = 'none'; // asi se arma de nuevo en esa seccion
      app._toggleEmojiPicker();
    },
    // Las dos hojas se reemplazan una a otra sin bajar y volver a subir
    sinAnimacion() {
      const root = document.documentElement;
      root.classList.add('puente-hoja-cambio');
      clearTimeout(root._puenteHojaCambio);
      root._puenteHojaCambio = setTimeout(() => root.classList.remove('puente-hoja-cambio'), 600);
    },
  });

  let tries = 0;
  (function wait() {
    const app = window.app;
    const p = picker();
    if (!app || typeof app._toggleEmojiPicker !== 'function' || !p) { if (++tries < 120) setTimeout(wait, 500); return; }
    loadFrequent();
    // (momentos de cv-base.js)
    cvAl('_toggleEmojiPicker', () => { loadFrequent(); });
    cvAl('_toggleEmojiPicker:listo', function () { try { decorate(this); } catch (err) { console.warn('[puente] selector de emojis:', err); } });
    // Despues de tocar un emoji, Haven vuelve a enfocar el cuadro de escribir (y
    // aparece el teclado): mientras la hoja esta abierta, se vuelve a esconder.
    // Pasar de Emoji a Stickers: Haven la cierra y la vuelve a abrir; que no se note
    p.addEventListener('click', (e) => {
      if (e.target instanceof Element && e.target.closest('.emoji-section-tab') && window.puenteHojas) window.puenteHojas.sinAnimacion();
    }, true);
    p.addEventListener('click', (e) => {
      if (!(e.target instanceof Element) || !e.target.closest('.emoji-item')) return;
      setTimeout(() => { if (isOpen(p) && p.classList.contains('puente-emoji-sheet')) hideKeyboard(p); }, 0);
    });
    // Haven lo cierra solo (tocar afuera, enviar, cambiar de canal): sacar el fondo oscuro
    new MutationObserver(() => {
      const el = picker();
      if (!isOpen(el)) { closeBackdrop(); height = DEFAULT_VH; if (el) el.classList.remove('puente-sin-subir'); puenteHojaAlto(null); if (!document.documentElement.classList.contains('puente-hoja-abierta')) document.documentElement.classList.remove('puente-hoja-alta'); }
      else if (!el.querySelector(':scope > .puente-sheet-handle')) { try { decorate(app); } catch { /* se reintenta en el proximo cambio */ } }
    }).observe(p, { attributes: true, attributeFilter: ['style'], childList: true });
  })();
});

// Pantallas tactiles: la ventanita de GIFs como hoja desde abajo, igual que la de
// los emojis: abre a media pantalla y con la manija (o la parte de arriba, o la
// lista estando arriba de todo) se agranda hasta casi toda la pantalla o se
// achica; muy abajo se cierra. Tocar afuera tambien la cierra. Es el mismo
// selector de GIFs de Haven; solo cambia donde y como se muestra.
cvTemprano('hoja-gifs', function () {
  if (!matchMedia('(pointer: coarse)').matches) return;
  const MIN_VH = 30, DEFAULT_VH = ALTO_HOJA;
  let height = DEFAULT_VH;
  const picker = () => document.getElementById('gif-picker');
  const isOpen = (p) => !!p && p.style.display !== 'none' && p.style.display !== '';
  const setHeight = (p, vh) => {
    p.style.setProperty('--puente-gifs-alto', vh + 'vh');
    if (document.documentElement.classList.contains('puente-hoja-abierta')) document.documentElement.style.setProperty('--puente-hoja-alto', altoCuadro(vh) + 'vh');
  };
  function closeBackdrop() { document.getElementById('puente-gif-backdrop')?.remove(); }
  function close(app) {
    const p = picker();
    if (isOpen(p)) { if (typeof app._closeGifPicker === 'function') app._closeGifPicker(); else p.style.display = 'none'; }
    closeBackdrop();
  }
  function drag(app, p, el, mode) { // mode: 'manija' | 'lista' | 'zona'
    let y0 = null, x0 = 0, h0 = height, active = false, MAX_VH = 92;
    el.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; h0 = height; MAX_VH = altoMaximo(); active = mode === 'manija'; if (active) p.style.transition = 'none'; }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (y0 === null) return;
      const dy = y0 - e.touches[0].clientY;
      if (!active) {
        if (mode === 'zona') {
          if (Math.abs(dy) < 8) return;
          if (Math.abs(e.touches[0].clientX - x0) > Math.abs(dy)) { y0 = null; return; }
        } else if (!((dy > 6 && height < MAX_VH - 0.5) || (dy < -6 && el.scrollTop <= 0))) return;
        active = true; y0 = e.touches[0].clientY; h0 = height; p.style.transition = 'none';
      }
      puenteArrastre.inicio(p, '--puente-gifs-alto', h0, MAX_VH, ALTO_HOJA);
      height = Math.max(10, Math.min(MAX_VH, h0 + ((y0 - e.touches[0].clientY) / window.innerHeight) * 100));
      puenteArrastre.mover(p, height);
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    const soltar = () => {
      const was = active; y0 = null; active = false;
      if (!p._puenteArrastre) p.style.transition = '';
      puenteArrastre.fin(p);
      if (!was) return;
      if (height < MIN_VH - 5) { height = DEFAULT_VH; close(app); return; }
      height = Math.max(MIN_VH, height);
      setHeight(p, height);
    };
    el.addEventListener('touchend', soltar, { passive: true });
    el.addEventListener('touchcancel', soltar, { passive: true });
  }
  function decorate(app) {
    const p = picker();
    if (!isOpen(p)) { closeBackdrop(); return; }
    if (p.parentElement !== document.body) document.body.appendChild(p);
    p.classList.add('puente-gif-sheet');
    if (document.documentElement.classList.contains('puente-hoja-cambio')) p.classList.add('puente-sin-subir'); // cambio de pestaña: aparece sin subir
    height = Math.min(height, altoMaximo());
    setHeight(p, height);
    puenteHojaAlto(altoCuadro(height));
    if (!p.querySelector(':scope > .puente-gif-handle')) {
      const h = document.createElement('div');
      h.className = 'puente-sheet-handle puente-gif-handle';
      p.insertBefore(h, p.firstChild);
      drag(app, p, h, 'manija');
      const grid = p.querySelector('.gif-picker-grid');
      if (grid) drag(app, p, grid, 'lista');
      for (const top of p.querySelectorAll(':scope > .gif-picker-tabs, :scope > .gif-picker-header')) drag(app, p, top, 'zona');
    }
    // Las mismas pestañas que la hoja de emojis: Emoji, GIFs (esta), Pegatinas y "＋ Proponer" (antes decia "Stickers" y
    // no estaba Proponer: al pasar a GIFs parecia que desaparecia Pegatinas; el dueño, 6/12/2026)
    if (!p.querySelector(':scope > .puente-hoja-secciones')) {
      const row = document.createElement('div');
      row.className = 'puente-hoja-secciones';
      for (const [key, label] of [['emoji', 'Emoji'], ['gifs', 'GIFs'], ['sticker', 'Pegatinas']]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'puente-hoja-seccion' + (key === 'gifs' ? ' active' : '');
        b.textContent = label;
        if (key !== 'gifs') {
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            const hojas = window.puenteHojas;
            if (!hojas || !hojas.abrirEmojis) return;
            hojas.sinAnimacion();
            hojas.abrirEmojis(app, height, key);
            close(app);
          });
        }
        row.appendChild(b);
      }
      // (proponer un emoji o una pegatina para el club, como en la hoja de emojis: cv-club-2.js; con la sesion)
      let conSesion = false;
      try { conSesion = !!localStorage.getItem('haven_token'); } catch { /* sin sesion */ }
      if (conSesion && window.puentePropuestas && typeof window.puentePropuestas.abrir === 'function') {
        const pr = document.createElement('button');
        pr.type = 'button';
        pr.className = 'puente-prop-abrir en-fila';
        pr.textContent = '＋ Proponer';
        pr.title = 'Proponé un emoji o un sticker para el club';
        pr.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); window.puentePropuestas.abrir('emoji'); });
        row.appendChild(pr);
      }
      p.querySelector(':scope > .puente-gif-handle').after(row);
      drag(app, p, row, 'zona');
    }
    // Como en Discord, el teclado no aparece solo al abrir (Haven pone el cursor en el buscador)
    const search = document.getElementById('gif-search-input');
    if (search && document.activeElement === search && !search.value) search.blur();
    if (!document.getElementById('puente-gif-backdrop')) {
      const back = document.createElement('div');
      back.id = 'puente-gif-backdrop';
      if (document.documentElement.classList.contains('puente-hoja-cambio')) back.classList.add('puente-sin-subir'); // cambio de pestaña: aparece sin subir
      back.addEventListener('click', () => setTimeout(() => close(app), 0));
      document.body.appendChild(back);
    }
  }
  window.puenteHojas = Object.assign(window.puenteHojas || {}, {
    // Desde la hoja de emojis (pestaña GIFs): abrir esta del mismo alto
    abrirGifs(app, vh) {
      const p = picker();
      if (!p || typeof app._toggleGifPicker !== 'function') return;
      height = vh;
      setHeight(p, height);
      if (!isOpen(p)) app._toggleGifPicker('main', document.getElementById('gif-btn'));
    },
  });
  let tries = 0;
  (function wait() {
    const app = window.app;
    const p = picker();
    // Antes de que arranque Haven, window.app es el <div id="app"> de la pagina
    if (!app || typeof app._toggleGifPicker !== 'function' || !p) { if (++tries < 120) setTimeout(wait, 500); return; }
    // Haven la abre y la cierra cambiando su display: se acomoda cada vez que se abre
    new MutationObserver(() => {
      const el = picker();
      if (!isOpen(el)) { closeBackdrop(); height = DEFAULT_VH; if (el) el.classList.remove('puente-sin-subir'); puenteHojaAlto(null); if (!document.documentElement.classList.contains('puente-hoja-abierta')) document.documentElement.classList.remove('puente-hoja-alta'); }
      else if (!el._puenteArrastre) { try { decorate(app); } catch (err) { console.warn('[puente] selector de GIFs:', err); } } // arrastrando: se corre sola (puenteArrastre)
    }).observe(p, { attributes: true, attributeFilter: ['style'] });
  })();
});
