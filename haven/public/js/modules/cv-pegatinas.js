// CV Chat: pegatinas propias, "Convertir en pegatina" como en WhatsApp (el dueño lo pidio y aprobo las fotos el 6/12/2026).
//  - En el menu de una imagen (abierta en grande: ⋯; o clic derecho): "Convertir en pegatina" (cv-foro-app.js) abre la hoja
//    "Nueva pegatina": como se va a ver en el chat (del tamaño de las pegatinas, 180 px), Recortada o Entera, "Borde blanco"
//    (como las de WhatsApp), Cancelar / Crear pegatina.
//  - Pegatinas -> "Mis pegatinas", primero en la fila de paquetes: las de cada uno, la ultima primero (la recien hecha con
//    "Nueva"), y al final "+ Nueva" (una imagen del celu o de la compu). Mantener apretada una (o clic derecho): quitarla.
//  - Son de cada uno (tools/puente/pegatinas.js). Se suman a la lista de pegatinas de la app (app.stickers, paquete
//    "Mis pegatinas") y de ahi las muestra, las busca y las manda el chat como a las del club: el mensaje es la direccion
//    /uploads/stickers/<archivo>. (Haven vuelve a pedir la lista cuando cambian las del club: por eso se suman otra vez
//    cada vez que se abre un selector.)
cvTemprano('pegatinas', function () {
  const MIS = 'Mis pegatinas';
  const LADO = 512;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const byId = (id) => document.getElementById(id);
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const toast = (t, k) => { try { window.app && window.app._showToast && window.app._showToast(t, k || 'info'); } catch { /* sin aviso */ } };
  const api = (ruta, cuerpo) => fetch('/puente/api/pegatinas' + ruta, cuerpo === undefined
    ? { headers: { Authorization: 'Bearer ' + token() } }
    : { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
    .then((r) => r.json().catch(() => ({})).then((d) => { if (!r.ok) throw Object.assign(new Error(d.error || 'No se pudo. Probá de nuevo en un rato.'), { datos: d }); return d; }));

  let mias = []; // [{ id, url, creada }], la ultima primero
  let nueva = null; // la recien hecha: lleva "Nueva" hasta que se manda
  let irAMias = false; // el proximo selector de pegatinas abre en "Mis pegatinas"
  let ancla = null; // donde se abrio el selector (para armarlo de nuevo igual)
  // Con menos de 5 dias en CV Chat no se pueden hacer (el dueño, 6/12/2026): desde cuando se puede (lo dice el servidor)
  let bloqueada = 0, DIAS = 5;
  const esperando = () => bloqueada > Date.now();

  const puede = () => { const a = window.app; return !!(a && a.user && !a.user.isGuest && token()); };
  const idDe = (src) => { const p = src && mias.find((x) => String(src).endsWith(x.url)); return p ? p.id : null; };

  // Las mias, primero en la lista de pegatinas de la app
  function asegurar() {
    const a = window.app;
    if (!a) return;
    const club = (Array.isArray(a.stickers) ? a.stickers : []).filter((s) => !(s && s.cvPropia));
    a.stickers = mias.map((p) => ({ id: 'propia-' + p.id, name: 'Mi pegatina', pack_name: MIS, url: p.url, cvPropia: p.id })).concat(club);
  }
  function cargar() {
    if (!puede()) return;
    api('').then((d) => {
      mias = Array.isArray(d.pegatinas) ? d.pegatinas : [];
      bloqueada = Number(d.desde) || 0;
      DIAS = Number(d.dias) || DIAS;
      asegurar();
    }).catch(() => { /* se pide de nuevo al recargar */ });
  }

  // ── El selector de pegatinas (el de Haven, momentos de cv-base.js) ──
  function selector() { const p = byId('emoji-picker'); return p && p.style.display === 'flex' ? p : null; }
  // Armarlo de nuevo, en Pegatinas (despues de hacer o quitar una)
  function refrescar() {
    const app = window.app, p = selector();
    if (!app || !p || app._emojiPickerSection !== 'sticker') return;
    const hojas = window.puenteHojas;
    if (p.classList.contains('puente-emoji-sheet') && hojas && hojas.abrirEmojis) {
      if (hojas.sinAnimacion) hojas.sinAnimacion();
      hojas.abrirEmojis(app, parseFloat(p.style.getPropertyValue('--puente-emojis-alto')) || 40, 'sticker');
    } else {
      p.style.display = 'none';
      app._toggleEmojiPicker(ancla && ancla.isConnected ? ancla : undefined);
    }
  }
  function arreglar(app) {
    const p = selector();
    if (!p || app._emojiPickerSection !== 'sticker' || !puede()) return;
    const grid = p.querySelector('.sticker-grid');
    if (!grid) return;
    if (!grid._cvPegatinas) {
      grid._cvPegatinas = true;
      // (Haven arma la grilla de nuevo al tocar un paquete o al buscar)
      new MutationObserver(() => marcar(app, p, grid)).observe(grid, { childList: true });
      conectar(grid);
    }
    let fila = p.querySelector('.sticker-pack-row');
    if (!fila) {
      // (Haven pone la fila con dos paquetes o mas. Solo las mias: sin fila. Ninguna mia y un solo paquete del club: la
      // fila con "Mis pegatinas" y ese paquete)
      if (mias.length) return marcar(app, p, grid);
      fila = el('div', 'sticker-pack-row');
      for (const pack of new Set((app.stickers || []).filter((s) => s && !s.cvPropia).map((s) => s.pack_name || 'General'))) {
        const b = el('button', 'sticker-pack-btn' + (app._activeStickerPack === MIS ? '' : ' active'), pack);
        b.type = 'button';
        b.title = pack;
        b.addEventListener('click', (e) => { e.stopPropagation(); app._activeStickerPack = pack; refrescar(); });
        fila.appendChild(b);
      }
      grid.before(fila);
    }
    let chip = [...fila.querySelectorAll('.sticker-pack-btn')].find((b) => b.textContent === MIS);
    if (!chip) {
      // Todavia ninguna: el boton igual, con lo que hay que hacer y "+ Nueva"
      chip = el('button', 'sticker-pack-btn', MIS);
      chip.type = 'button';
      chip.title = MIS;
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        app._activeStickerPack = MIS;
        fila.querySelectorAll('.sticker-pack-btn').forEach((b) => b.classList.toggle('active', b === chip));
        const q = p.querySelector('.emoji-search-input');
        if (q) q.value = '';
        grid.textContent = '';
        marcar(app, p, grid);
      });
    }
    if (fila.firstElementChild !== chip) fila.prepend(chip);
    fila.scrollLeft = 0;
    marcar(app, p, grid);
  }
  function marcar(app, p, grid) {
    const q = p.querySelector('.emoji-search-input');
    const enMias = app._activeStickerPack === MIS && !(q && q.value.trim());
    if (enMias && !mias.length && !grid.querySelector(':scope > .cv-peg-vacia')) {
      grid.textContent = '';
      grid.appendChild(el('p', 'cv-peg-vacia', 'Acá van a estar tus pegatinas. Hacelas desde una imagen del chat (⋯ → Convertir en pegatina) o con una tuya:'));
    }
    for (const b of grid.querySelectorAll(':scope > .sticker-picker-item:not(.cv-peg-mas)')) {
      const img = b.querySelector('img');
      const id = img && idDe(img.getAttribute('src'));
      if (!id) continue;
      if (!b.classList.contains('cv-peg-mia')) { b.classList.add('cv-peg-mia'); b.title = 'Mi pegatina'; b.dataset.cvPeg = String(id); }
      b.classList.toggle('cv-peg-nueva', nueva === id);
    }
    const mas = grid.querySelector(':scope > .cv-peg-mas');
    if (enMias && !mas) grid.appendChild(botonNueva());
    else if (!enMias && mas) mas.remove();
  }
  function botonNueva(clase) {
    const b = el('button', (clase || 'sticker-picker-item') + ' cv-peg-mas');
    b.type = 'button';
    b.title = 'Hacer una pegatina con una imagen';
    const t = el('span', 'cv-peg-mas-in');
    t.append(el('b', null, '+'), document.createTextNode('Nueva'));
    b.appendChild(t);
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); elegirArchivo(); });
    return b;
  }
  function elegirArchivo() {
    if (esperando()) { abrirBloqueo(); return; } // (antes de elegir la imagen)
    const i = el('input');
    i.type = 'file';
    i.accept = 'image/*';
    i.addEventListener('change', () => {
      const f = i.files && i.files[0];
      if (!f) return;
      if (!/^image\//.test(f.type)) { toast('Elegí una imagen.', 'error'); return; }
      const u = URL.createObjectURL(f);
      abrirHoja(u, () => URL.revokeObjectURL(u));
    });
    i.click();
  }

  // Al soltar el dedo despues de apretar fijo, el toque que sigue cae en lo que se abrio (el fondo de la pregunta: la
  // cerraba) o en la pegatina (la mandaba): ese toque no cuenta
  function tragarToque() {
    const f = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
    addEventListener('click', f, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', f, true), 700);
  }
  // Mantener apretada una mia (o clic derecho): quitarla. Tocarla la manda (lo de Haven); despues de apretarla fijo, no.
  function conectar(caja) {
    if (caja._cvPegQuitar) return;
    caja._cvPegQuitar = true;
    let tiempo = null, desde = null, fijo = 0, apretada = false;
    const mia = (t) => {
      const b = t instanceof Element ? t.closest('button') : null;
      const img = b && caja.contains(b) ? b.querySelector('img') : null;
      const id = img && idDe(img.getAttribute('src'));
      return id ? { b, id } : null;
    };
    const parar = () => { clearTimeout(tiempo); tiempo = null; };
    caja.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      const m = mia(e.target);
      if (!m) return;
      desde = { x: e.clientX, y: e.clientY };
      parar();
      tiempo = setTimeout(() => { tiempo = null; fijo = Date.now(); apretada = true; if (window.haptic) window.haptic('largo'); preguntarQuitar(m.id, m.b); }, 480);
    }, { passive: true });
    caja.addEventListener('pointermove', (e) => { if (tiempo && desde && Math.hypot(e.clientX - desde.x, e.clientY - desde.y) > 10) parar(); }, { passive: true });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
      // (al soltarla despues de apretarla fijo, el toque que sigue no la manda, aunque la haya tenido apretada un rato)
      caja.addEventListener(ev, () => { parar(); if (apretada) { apretada = false; fijo = Date.now(); if (ev !== 'pointerleave') tragarToque(); } }, { passive: true });
    }
    caja.addEventListener('contextmenu', (e) => {
      const m = mia(e.target);
      if (!m) return;
      e.preventDefault();
      e.stopPropagation();
      if (Date.now() - fijo < 1500) return; // (ya se pregunto al apretarla fijo)
      parar();
      fijo = Date.now();
      preguntarQuitar(m.id, m.b);
    });
    caja.addEventListener('click', (e) => {
      const m = mia(e.target);
      if (!m) return;
      if (Date.now() - fijo < 900) { e.preventDefault(); e.stopPropagation(); return; }
      if (nueva === m.id) nueva = null; // mandada: ya no es "Nueva"
    }, true);
  }
  function preguntarQuitar(id, boton) {
    const p = mias.find((x) => x.id === id);
    if (!p || byId('cv-peg-quitar')) return;
    // (encima de la hoja de emojis: las ventanas de la app quedan abajo de ella)
    const o = el('div', 'modal-overlay');
    o.id = 'cv-peg-quitar';
    o.style.display = 'flex';
    o.style.zIndex = '100050';
    const box = el('div', 'modal modal-confirm cv-peg-quitar');
    const img = el('img', 'cv-peg-quitar-img');
    img.src = p.url;
    img.alt = '';
    const acc = el('div', 'modal-actions');
    const no = el('button', 'btn-sm', 'Cancelar');
    const si = el('button', 'btn-sm btn-danger-fill', 'Quitar');
    no.type = si.type = 'button';
    acc.append(no, si);
    box.append(img, el('h3', null, '¿Quitar de Mis pegatinas?'), el('p', 'muted-text', 'Donde ya la mandaste se sigue viendo.'), acc);
    o.appendChild(box);
    const cerrar = () => { o.remove(); removeEventListener('keydown', tecla, true); };
    const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cerrar(); } };
    // (los toques aca no llegan a la pagina: si no, Haven cerraba el selector por tocar afuera)
    o.addEventListener('click', (e) => { e.stopPropagation(); if (e.target === o) cerrar(); });
    o.addEventListener('modal-dismiss', cerrar);
    no.addEventListener('click', cerrar);
    si.addEventListener('click', () => {
      cerrar();
      api('/quitar', { id }).then(() => {
        mias = mias.filter((x) => x.id !== id);
        if (nueva === id) nueva = null;
        asegurar();
        if (boton && boton.closest('#emoji-picker')) refrescar();
        else if (boton) boton.remove();
        toast('Pegatina quitada', 'success');
      }).catch((err) => toast(err.message, 'error'));
    });
    addEventListener('keydown', tecla, true);
    document.body.appendChild(o);
    si.focus();
  }

  // ── La hoja "Nueva pegatina" ──
  // La pegatina, 512 x 512 con fondo transparente: la imagen recortada en cuadrado (lo del medio) o entera, con las puntas
  // redondeadas y, si va, el borde blanco de las de WhatsApp
  function hacer(img, modo, borde) {
    const N = LADO, B = borde ? 18 : 0;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const x = c.getContext('2d');
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    let w = N - 2 * B, h = N - 2 * B;
    if (modo === 'entera') { const s = Math.min(w / iw, h / ih); w = iw * s; h = ih * s; }
    const X = (N - w) / 2, Y = (N - h) / 2;
    const R = Math.max(10, Math.min(64, (Math.min(w, h) + 2 * B) / 4));
    const redondo = (a, b, ww, hh, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + ww, b, a + ww, b + hh, r); x.arcTo(a + ww, b + hh, a, b + hh, r); x.arcTo(a, b + hh, a, b, r); x.arcTo(a, b, a + ww, b, r); x.closePath(); };
    if (B) { x.fillStyle = '#fff'; redondo(X - B, Y - B, w + 2 * B, h + 2 * B, R); x.fill(); }
    x.save();
    redondo(X, Y, w, h, B ? Math.max(4, R - B) : R);
    x.clip();
    if (modo === 'entera') x.drawImage(img, X, Y, w, h);
    else { const s = Math.max(w / iw, h / ih); x.drawImage(img, X + (w - iw * s) / 2, Y + (h - ih * s) / 2, iw * s, ih * s); }
    x.restore();
    return c;
  }
  function cargarImagen(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (!/^(blob|data):/i.test(src)) img.crossOrigin = 'anonymous'; // (las de otro sitio: solo si las deja usar)
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('carga'));
      img.src = src;
    });
  }
  function hora() { const d = new Date(); return 'hoy a las ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

  let hoja = null; // { cerrar }
  // "Todavia no podes": cuantos dias lleva en CV Chat y cuantos le faltan
  function abrirBloqueo() {
    if (hoja) hoja.cerrar();
    const faltan = Math.max(1, Math.ceil((bloqueada - Date.now()) / 864e5));
    const lleva = Math.max(0, DIAS - faltan);
    const fondo = el('div');
    fondo.id = 'cv-peg-fondo';
    const h = el('div', 'bloqueo');
    h.id = 'cv-peg-hoja';
    h.setAttribute('role', 'dialog');
    h.setAttribute('aria-modal', 'true');
    h.setAttribute('aria-label', 'Todavía no podés');
    const sub = el('div', 'cv-peg-sub', 'Para hacer pegatinas tenés que tener ');
    sub.append(el('b', null, DIAS + ' días'), document.createTextNode(' en CV Chat.'));
    const barra = el('div', 'cv-peg-barra');
    const i = el('i');
    i.style.width = Math.round((lleva / DIAS) * 100) + '%';
    barra.appendChild(i);
    const dias = el('div', 'cv-peg-dias');
    dias.append(el('span', null, lleva ? 'Llevás ' + lleva + (lleva === 1 ? ' día' : ' días') : 'Llevás menos de 1 día'),
      el('span', null, faltan === 1 ? 'Te falta 1 día' : 'Te faltan ' + faltan + ' días'));
    const pie = el('div', 'cv-peg-pie');
    const ok = el('button', 'cv-peg-pri', 'Entendido');
    ok.type = 'button';
    pie.appendChild(ok);
    h.append(el('div', 'cv-peg-asa'), el('div', 'cv-peg-ico', '⏳'), el('div', 'cv-peg-tit', 'Todavía no podés'), sub, barra, dias, pie);
    let cerrada = false;
    const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cerrar(); } };
    function cerrar() {
      if (cerrada) return;
      cerrada = true;
      hoja = null;
      removeEventListener('keydown', tecla, true);
      h.classList.remove('abierta');
      fondo.classList.remove('abierta');
      setTimeout(() => { h.remove(); fondo.remove(); }, 200);
    }
    ok.addEventListener('click', cerrar);
    fondo.addEventListener('click', (e) => { e.stopPropagation(); cerrar(); });
    h.addEventListener('click', (e) => e.stopPropagation());
    addEventListener('keydown', tecla, true);
    document.body.append(fondo, h);
    void h.offsetHeight;
    h.classList.add('abierta');
    fondo.classList.add('abierta');
    hoja = { cerrar };
  }
  function abrirHoja(src, alCerrar) {
    if (hoja) hoja.cerrar();
    if (!puede()) { toast('Para tener tus pegatinas necesitás una cuenta.', 'info'); if (alCerrar) alCerrar(); return; }
    if (esperando()) { abrirBloqueo(); if (alCerrar) alCerrar(); return; }
    // (una imagen del chat que todavia no cargo es un cuadro vacio: la pegatina saldria en blanco)
    if (/^data:image\/svg/i.test(String(src))) { toast('Esperá a que cargue la imagen y probá de nuevo.', 'info'); if (alCerrar) alCerrar(); return; }
    const app = window.app;
    const yo = (app && app.user) || {};
    const desdeSelector = !!selector();
    const fondo = el('div');
    fondo.id = 'cv-peg-fondo';
    const h = el('div');
    h.id = 'cv-peg-hoja';
    h.setAttribute('role', 'dialog');
    h.setAttribute('aria-modal', 'true');
    h.setAttribute('aria-label', 'Nueva pegatina');
    h.appendChild(el('div', 'cv-peg-asa'));
    h.appendChild(el('div', 'cv-peg-tit', 'Nueva pegatina'));
    h.appendChild(el('div', 'cv-peg-sub', 'Así se va a ver en el chat'));
    // Como un mensaje: la cara, el nombre, la hora y la pegatina del tamaño de las del chat
    const prev = el('div', 'cv-peg-prev');
    let av;
    if (yo.avatar) { av = el('img', 'cv-peg-av'); av.src = yo.avatar; av.alt = ''; } else av = el('div', 'cv-peg-av', String(yo.displayName || yo.username || '?').trim().charAt(0).toUpperCase());
    const cuerpo = el('div', 'cv-peg-cuerpo');
    const cab = el('div', 'cv-peg-cab');
    cab.append(el('span', 'cv-peg-quien', yo.displayName || yo.username || ''), el('span', 'cv-peg-hora', hora()));
    const caja = el('div', 'cv-peg-stk cargando');
    const stk = el('img');
    stk.alt = 'Vista previa de la pegatina';
    caja.appendChild(stk);
    cuerpo.append(cab, caja);
    prev.append(av, cuerpo);
    h.appendChild(prev);
    const seg = el('div', 'cv-peg-seg');
    seg.setAttribute('role', 'radiogroup');
    const modos = [['recortada', 'Recortada'], ['entera', 'Entera']].map(([m, t]) => {
      const b = el('button', null, t);
      b.type = 'button';
      b.dataset.m = m;
      b.setAttribute('role', 'radio');
      seg.appendChild(b);
      return b;
    });
    h.appendChild(seg);
    const fila = el('div', 'cv-peg-fila');
    const txt = el('span', null, 'Borde blanco');
    txt.appendChild(el('small', null, 'Como las de WhatsApp'));
    const sw = el('button', 'cv-peg-sw');
    sw.type = 'button';
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-label', 'Borde blanco');
    fila.append(txt, sw);
    h.appendChild(fila);
    const pie = el('div', 'cv-peg-pie');
    const no = el('button', 'cv-peg-gris', 'Cancelar');
    const si = el('button', 'cv-peg-pri', 'Crear pegatina');
    no.type = si.type = 'button';
    si.disabled = true;
    pie.append(no, si);
    h.appendChild(pie);
    h.appendChild(el('div', 'cv-peg-nota', 'Queda en Pegatinas → Mis pegatinas, para mandarla cuando quieras.'));

    let modo = 'recortada', borde = true, img = null, listo = null, cerrada = false;
    const pintar = () => {
      modos.forEach((b) => { const on = b.dataset.m === modo; b.classList.toggle('act', on); b.setAttribute('aria-checked', String(on)); });
      sw.classList.toggle('on', borde);
      sw.setAttribute('aria-checked', String(borde));
      if (!img) return;
      try {
        listo = hacer(img, modo, borde).toDataURL('image/png');
        stk.src = listo;
        caja.classList.remove('cargando', 'error');
        si.disabled = false;
      } catch {
        // (una imagen de otro sitio que no deja usarla)
        listo = null;
        caja.classList.remove('cargando');
        caja.classList.add('error');
        caja.textContent = 'Esta imagen no se puede convertir en pegatina.';
        si.disabled = true;
      }
    };
    modos.forEach((b) => b.addEventListener('click', () => { modo = b.dataset.m; pintar(); }));
    sw.addEventListener('click', () => { borde = !borde; pintar(); });
    const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cerrar(); } };
    function cerrar() {
      if (cerrada) return;
      cerrada = true;
      hoja = null;
      removeEventListener('keydown', tecla, true);
      h.classList.remove('abierta');
      fondo.classList.remove('abierta');
      setTimeout(() => { h.remove(); fondo.remove(); }, 200);
      if (alCerrar) alCerrar();
    }
    no.addEventListener('click', cerrar);
    fondo.addEventListener('click', (e) => { e.stopPropagation(); cerrar(); });
    // (los toques en la hoja no llegan a la pagina: ni la imagen abierta ni el selector se cierran por "tocar afuera")
    h.addEventListener('click', (e) => e.stopPropagation());
    si.addEventListener('click', () => {
      if (!listo || si.disabled) return;
      si.disabled = true;
      si.textContent = 'Creando…';
      api('', { imagen: listo }).then((d) => {
        const p = d.pegatina;
        mias = [p].concat(mias.filter((x) => x.id !== p.id));
        nueva = p.id;
        irAMias = true;
        asegurar();
        if (window.haptic) window.haptic('toque');
        cerrar();
        toast(d.repetida ? 'Ya la tenías: está en Pegatinas' : 'Pegatina creada · está en Pegatinas', 'success');
        if (desdeSelector) { if (window.app) window.app._activeStickerPack = MIS; refrescar(); }
      }).catch((err) => {
        if (cerrada) return;
        // (el servidor dice que todavia no: la hoja de los dias)
        if (err.datos && err.datos.desde) { bloqueada = Number(err.datos.desde) || 0; DIAS = Number(err.datos.dias) || DIAS; cerrar(); abrirBloqueo(); return; }
        si.disabled = false;
        si.textContent = 'Crear pegatina';
        toast(err.message, 'error');
      });
    });
    addEventListener('keydown', tecla, true);
    document.body.append(fondo, h);
    void h.offsetHeight; // (asi sube con la animacion)
    h.classList.add('abierta');
    fondo.classList.add('abierta');
    pintar();
    cargarImagen(src).then((i) => { if (!cerrada) { img = i; pintar(); } }).catch(() => {
      if (cerrada) return;
      caja.classList.remove('cargando');
      caja.classList.add('error');
      caja.textContent = 'No se pudo abrir la imagen.';
    });
    hoja = { cerrar };
  }

  window.cvPegatinas = {
    puede,
    asegurar,
    conectar,
    // Desde el menu de una imagen
    desdeImagen(src) { if (src) abrirHoja(src); },
    // "+ Nueva" (tambien en las pegatinas del cuadro de escribir de la compu, cv-pc.js)
    botonNueva,
    abierta: () => !!hoja || !!byId('cv-peg-quitar'),
    // atras de la app (cv-celu-atras.js): primero la pregunta, despues la hoja
    cerrar() { const q = byId('cv-peg-quitar'); if (q) { q.querySelector('.btn-sm')?.click(); return; } if (hoja) hoja.cerrar(); },
  };

  let t = 0;
  (function esperar() {
    const app = window.app;
    if (!app || !app.user || typeof app._toggleEmojiPicker !== 'function') { if (++t < 240) setTimeout(esperar, 500); return; }
    cargar();
    // (momentos '_toggleEmojiPicker' y '_toggleEmojiPicker:listo', cv-base.js)
    cvAl('_toggleEmojiPicker', function (a) {
      if (a instanceof Element) ancla = a;
      asegurar();
      if (this._emojiPickerSection === 'sticker' && mias.length && (irAMias || !this._activeStickerPack)) { this._activeStickerPack = MIS; irAMias = false; }
    });
    cvAl('_toggleEmojiPicker:listo', function () { try { arreglar(this); } catch (err) { console.warn('[pegatinas]', err); } });
  })();
});
