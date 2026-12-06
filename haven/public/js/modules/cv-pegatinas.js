// CV Chat: agregar emojis y pegatinas al club, con CV Coins (el dueño, 6/12/2026; servidor: tools/puente/agregar.js). Todo
// lo que se agrega es para todos: "Cuando uno crea una pegatina y la paga con sus CV Coins, debería quedar disponible para
// todos. No quiero que haya pegatinas que solamente uno mismo vea y pueda usar." (Antes se proponian, se votaban en
// #que-paso y las aprobaba un admin; y hubo unas horas de pegatinas de una sola persona, "Mis pegatinas", que nadie llego a
// usar.)
//  - Desde una imagen del chat: "Convertir en pegatina" en su menu (abierta en grande: ⋯; o clic derecho; cv-foro-app.js).
//  - Desde el "＋ Agregar" de los selectores de emojis y de GIFs (cv-club-2.js, cv-hojas.js), con una imagen propia.
// Las dos abren la misma hoja: emoji (50) o pegatina (75), como se va a ver en el chat, Recortada o Entera, "Borde blanco"
// (pegatinas), el nombre, cuantas CV Coins hay y "Agregar por N". Queda en el panel de todos (la pegatina en «Del club») y
// se avisa en #que-paso. Con menos de 5 dias en CV Chat: "Todavia no podes", con los dias que lleva y los que le faltan.
cvTemprano('pegatinas', function () {
  const PACK = 'Del club';
  const MAX = { emoji: 30, sticker: 40 };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const byId = (id) => document.getElementById(id);
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const toast = (t, k) => { try { window.app && window.app._showToast && window.app._showToast(t, k || 'info'); } catch { /* sin aviso */ } };
  const api = (cuerpo) => fetch('/puente/api/agregar', cuerpo === undefined
    ? { headers: { Authorization: 'Bearer ' + token() } }
    : { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
    .then((r) => r.json().catch(() => ({})).then((d) => {
      if (!r.ok) throw Object.assign(new Error(d.error || (r.status === 413 ? 'La imagen es muy pesada.' : 'No se pudo. Probá de nuevo en un rato.')), { datos: d });
      return d;
    }));
  const puede = () => { const a = window.app; return !!(a && a.user && !a.user.isGuest && token()); };
  // Nombre como en el chat: [a-z0-9_-], sin tildes
  const sanear = (t, tipo) => String(t || '').replace(/\.[a-z0-9]{2,5}$/i, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[\s.]+/g, '_').replace(/[^a-z0-9_-]/g, '').replace(/_+/g, '_').replace(/^[_-]+|[_-]+$/g, '').slice(0, MAX[tipo] || 30);
  const cuantas = (n) => Number(n || 0).toLocaleString('es-AR');

  // La imagen como va a quedar: la pegatina de 512 x 512 (recortada en cuadrado, lo del medio, o entera; con las puntas
  // redondeadas y, si va, el borde blanco de las de WhatsApp) o el emoji de 128 x 128 (recortado o entero). lado: otro tamaño,
  // igual en chico (los dibujitos de los botones Recortada y Entera)
  function hacer(img, tipo, modo, borde, lado) {
    const N = lado || (tipo === 'sticker' ? 512 : 128), k = N / 512, B = tipo === 'sticker' && borde ? 18 * k : 0;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const x = c.getContext('2d');
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    let w = N - 2 * B, h = N - 2 * B;
    if (modo === 'entera') { const s = Math.min(w / iw, h / ih); w = iw * s; h = ih * s; }
    const X = (N - w) / 2, Y = (N - h) / 2;
    const pintar = () => {
      if (modo === 'entera') x.drawImage(img, X, Y, w, h);
      else { const s = Math.max(w / iw, h / ih); x.drawImage(img, X + (w - iw * s) / 2, Y + (h - ih * s) / 2, iw * s, ih * s); }
    };
    if (tipo !== 'sticker') { pintar(); return c; }
    const R = Math.max(10 * k, Math.min(64 * k, (Math.min(w, h) + 2 * B) / 4));
    const redondo = (a, b, ww, hh, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + ww, b, a + ww, b + hh, r); x.arcTo(a + ww, b + hh, a, b + hh, r); x.arcTo(a, b + hh, a, b, r); x.arcTo(a, b, a + ww, b, r); x.closePath(); };
    if (B) { x.fillStyle = '#fff'; redondo(X - B, Y - B, w + 2 * B, h + 2 * B, R); x.fill(); }
    x.save();
    redondo(X, Y, w, h, B ? Math.max(4, R - B) : R);
    x.clip();
    pintar();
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
  let ancla = null; // donde se abrio el selector de emojis (para armarlo de nuevo igual)
  // Las hojas de abajo: el fondo oscuro, subir, cerrar (tocar afuera, Escape o el atras de la app: cv-celu-atras.js)
  function armarHoja(clase, etiqueta) {
    if (hoja) hoja.cerrar();
    const fondo = el('div');
    fondo.id = 'cv-peg-fondo';
    const h = el('div', clase);
    h.id = 'cv-peg-hoja';
    h.setAttribute('role', 'dialog');
    h.setAttribute('aria-modal', 'true');
    h.setAttribute('aria-label', etiqueta);
    h.appendChild(el('div', 'cv-peg-asa'));
    const o = { h, cerrada: false, alCerrar: null };
    const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); o.cerrar(); } };
    o.cerrar = () => {
      if (o.cerrada) return;
      o.cerrada = true;
      if (hoja === o) hoja = null;
      removeEventListener('keydown', tecla, true);
      h.classList.remove('abierta');
      fondo.classList.remove('abierta');
      setTimeout(() => { h.remove(); fondo.remove(); }, 200);
      if (o.alCerrar) o.alCerrar();
    };
    o.mostrar = () => {
      addEventListener('keydown', tecla, true);
      document.body.append(fondo, h);
      void h.offsetHeight; // (asi sube con la animacion)
      h.classList.add('abierta');
      fondo.classList.add('abierta');
    };
    fondo.addEventListener('click', (e) => { e.stopPropagation(); o.cerrar(); });
    // (los toques en la hoja no llegan a la pagina: ni la imagen abierta ni el selector se cierran por "tocar afuera")
    h.addEventListener('click', (e) => e.stopPropagation());
    hoja = o;
    return o;
  }

  // "Todavia no podes": cuantos dias lleva en CV Chat y cuantos le faltan
  function abrirBloqueo(e) {
    const dias = Number(e && e.dias) || 5;
    const faltan = Math.max(1, Math.ceil((Number(e && e.desde) - Date.now()) / 864e5) || 1);
    const lleva = Math.max(0, dias - faltan);
    const o = armarHoja('bloqueo', 'Todavía no podés');
    const sub = el('div', 'cv-peg-sub', 'Para agregar emojis y pegatinas al club tenés que tener ');
    sub.append(el('b', null, dias + ' días'), document.createTextNode(' en CV Chat.'));
    const barra = el('div', 'cv-peg-barra');
    const i = el('i');
    i.style.width = Math.round((lleva / dias) * 100) + '%';
    barra.appendChild(i);
    const fila = el('div', 'cv-peg-dias');
    fila.append(el('span', null, lleva ? 'Llevás ' + lleva + (lleva === 1 ? ' día' : ' días') : 'Llevás menos de 1 día'),
      el('span', null, faltan === 1 ? 'Te falta 1 día' : 'Te faltan ' + faltan + ' días'));
    const pie = el('div', 'cv-peg-pie');
    const ok = el('button', 'cv-peg-pri', 'Entendido');
    ok.type = 'button';
    ok.addEventListener('click', () => o.cerrar());
    pie.appendChild(ok);
    o.h.append(el('div', 'cv-peg-ico', '⏳'), el('div', 'cv-peg-tit', 'Todavía no podés'), sub, barra, fila, pie);
    o.mostrar();
  }

  // Despues de agregar desde un selector abierto: de nuevo ahi, en lo nuevo (la pegatina en «Del club»), cuando la lista ya la tiene
  function mostrarEnSelector(tipo, url) {
    const app = window.app, p = byId('emoji-picker');
    if (!app || !p || p.style.display !== 'flex') return;
    let n = 0;
    (function esperar() {
      const ya = tipo !== 'sticker' || (Array.isArray(app.stickers) && app.stickers.some((s) => s && s.url === url));
      if (!ya && ++n < 25) { setTimeout(esperar, 150); return; }
      if (p.style.display !== 'flex') return;
      app._emojiPickerSection = tipo === 'sticker' ? 'sticker' : 'emoji';
      if (tipo === 'sticker') app._activeStickerPack = PACK;
      const hojas = window.puenteHojas;
      if (p.classList.contains('puente-emoji-sheet') && hojas && hojas.abrirEmojis) {
        if (hojas.sinAnimacion) hojas.sinAnimacion();
        hojas.abrirEmojis(app, parseFloat(p.style.getPropertyValue('--puente-emojis-alto')) || 40, app._emojiPickerSection);
      } else {
        p.style.display = 'none';
        app._toggleEmojiPicker(ancla && ancla.isConnected ? ancla : undefined);
      }
    })();
  }

  // ── La hoja "Agregar al club" ──
  function abrir({ src = null, tipo: tipo0 = 'sticker' } = {}) {
    if (!puede()) { toast('Para agregar emojis y pegatinas necesitás una cuenta.', 'info'); return; }
    // (una imagen del chat que todavia no cargo es un cuadro vacio: saldria en blanco)
    if (src && /^data:image\/svg/i.test(String(src))) { toast('Esperá a que cargue la imagen y probá de nuevo.', 'info'); return; }
    const app = window.app;
    const yo = (app && app.user) || {};
    const o = armarHoja('club', 'Agregar al club');
    let tipo = tipo0 === 'emoji' ? 'emoji' : 'sticker';
    let modo = 'recortada', borde = true, img = null, crudo = null, listo = null, estado = null, nombreTocado = false, mandando = false;
    const precio = () => (estado && estado.precios ? estado.precios[tipo] : (tipo === 'sticker' ? 75 : 50));

    o.h.appendChild(el('div', 'cv-peg-tit', 'Agregar al club'));
    o.h.appendChild(el('div', 'cv-peg-sub', 'Va a estar en el panel de todos'));
    const segTipo = el('div', 'cv-peg-seg');
    segTipo.setAttribute('role', 'radiogroup');
    const bTipo = {};
    for (const t of ['emoji', 'sticker']) {
      const b = el('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.addEventListener('click', () => { if (tipo === t) return; tipo = t; if (nombre.value.length > MAX[tipo]) nombre.value = nombre.value.slice(0, MAX[tipo]); pintar(); });
      segTipo.appendChild(b);
      bTipo[t] = b;
    }
    o.h.appendChild(segTipo);
    // Como un mensaje: la cara, el nombre, la hora y lo nuevo del tamaño del chat
    const prev = el('div', 'cv-peg-prev');
    let av;
    if (yo.avatar) { av = el('img', 'cv-peg-av'); av.src = yo.avatar; av.alt = ''; } else av = el('div', 'cv-peg-av', String(yo.displayName || yo.username || '?').trim().charAt(0).toUpperCase());
    const cuerpo = el('div', 'cv-peg-cuerpo');
    const cab = el('div', 'cv-peg-cab');
    cab.append(el('span', 'cv-peg-quien', yo.displayName || yo.username || ''), el('span', 'cv-peg-hora', hora()));
    const caja = el('div', 'cv-peg-stk');
    const vista = el('img');
    vista.alt = 'Vista previa';
    caja.appendChild(vista);
    const grande = el('img', 'cv-peg-emo-grande');
    grande.alt = '';
    const linea = el('div', 'cv-peg-linea');
    const chica = el('img');
    chica.alt = '';
    linea.append(document.createTextNode('jaja '), chica);
    const elegir = el('button', 'cv-peg-elegir');
    elegir.type = 'button';
    elegir.append(el('b', null, '+'), document.createTextNode('Elegí una imagen'));
    elegir.addEventListener('click', () => elegirArchivo());
    cuerpo.append(cab, caja, grande, linea, elegir);
    prev.append(av, cuerpo);
    o.h.appendChild(prev);
    const otra = el('button', 'cv-peg-otra', 'Elegir otra imagen');
    otra.type = 'button';
    otra.addEventListener('click', () => elegirArchivo());
    o.h.appendChild(otra);
    // (cada boton con el dibujito de como queda: el dueño lo eligio con fotos el 6/12/2026, "Recortada" y "Entera" solas no se entendian)
    const segModo = el('div', 'cv-peg-seg con-mini');
    segModo.setAttribute('role', 'radiogroup');
    const bModo = [['recortada', 'Recortada'], ['entera', 'Entera']].map(([m, t]) => {
      const b = el('button');
      const mini = el('img', 'cv-peg-mini');
      mini.alt = '';
      b.append(mini, document.createTextNode(t));
      b.type = 'button';
      b.dataset.m = m;
      b.setAttribute('role', 'radio');
      b.addEventListener('click', () => { modo = m; pintar(); });
      segModo.appendChild(b);
      return b;
    });
    o.h.appendChild(segModo);
    const filaBorde = el('div', 'cv-peg-fila');
    const txt = el('span', null, 'Borde blanco');
    txt.appendChild(el('small', null, 'Como las de WhatsApp'));
    const sw = el('button', 'cv-peg-sw');
    sw.type = 'button';
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-label', 'Borde blanco');
    sw.addEventListener('click', () => { borde = !borde; pintar(); });
    filaBorde.append(txt, sw);
    o.h.appendChild(filaBorde);
    const lbl = el('div', 'cv-peg-lbl');
    const filaNombre = el('label', 'cv-peg-nombre');
    const pre = el('span', 'dos', ':'), post = el('span', 'dos', ':');
    const nombre = el('input');
    nombre.type = 'text';
    nombre.autocomplete = 'off';
    nombre.spellcheck = false;
    nombre.setAttribute('autocapitalize', 'off');
    nombre.addEventListener('input', () => {
      nombreTocado = true;
      const s = nombre.value.toLowerCase().replace(/\s/g, '_').replace(/[^a-z0-9_-]/g, '').slice(0, MAX[tipo]);
      if (s !== nombre.value) nombre.value = s;
      error.textContent = '';
    });
    filaNombre.append(pre, nombre, post);
    o.h.append(lbl, filaNombre);
    const saldo = el('div', 'cv-peg-saldo');
    o.h.appendChild(saldo);
    const error = el('div', 'cv-peg-error');
    o.h.appendChild(error);
    const pie = el('div', 'cv-peg-pie');
    const no = el('button', 'cv-peg-gris', 'Cancelar');
    const si = el('button', 'cv-peg-pri oro');
    no.type = si.type = 'button';
    no.addEventListener('click', () => o.cerrar());
    pie.append(no, si);
    o.h.appendChild(pie);
    const nota = el('div', 'cv-peg-nota');
    o.h.appendChild(nota);

    function pintar() {
      const esPeg = tipo === 'sticker';
      for (const t of ['emoji', 'sticker']) {
        const p = estado && estado.precios ? estado.precios[t] : (t === 'sticker' ? 75 : 50);
        bTipo[t].textContent = (t === 'sticker' ? 'Pegatina' : 'Emoji') + ' · ' + p;
        bTipo[t].classList.toggle('act', t === tipo);
        bTipo[t].setAttribute('aria-checked', String(t === tipo));
      }
      bModo.forEach((b) => { const on = b.dataset.m === modo; b.classList.toggle('act', on); b.setAttribute('aria-checked', String(on)); });
      sw.classList.toggle('on', borde);
      sw.setAttribute('aria-checked', String(borde));
      // (una GIF va tal cual, animada: sin recortar ni borde)
      segModo.hidden = !img || !!crudo;
      filaBorde.hidden = !img || !!crudo || !esPeg;
      lbl.textContent = esPeg ? 'Nombre (para buscarla)' : 'Nombre del emoji (lo que se escribe entre los dos puntos)';
      pre.hidden = post.hidden = esPeg;
      nombre.maxLength = MAX[tipo];
      nombre.placeholder = esPeg ? 'nombre-de-la-pegatina' : 'nombre_del_emoji';
      nota.textContent = (esPeg ? 'Queda para todos en «' + PACK + '»' : 'Queda para todos') + ', con tu nombre. Si rompe las reglas, un admin la saca y no se devuelven las monedas.';
      listo = null;
      if (img) {
        try {
          listo = crudo || hacer(img, tipo, modo, borde).toDataURL('image/png');
          // los dibujitos de los botones: como queda con cada una (en chico, con el mismo borde)
          if (!crudo) for (const b of bModo) b.firstChild.src = hacer(img, tipo, b.dataset.m, borde, 96).toDataURL('image/png');
        } catch {
          // (una imagen de otro sitio que no deja usarla)
          error.textContent = 'Esta imagen no se puede usar. Probá con otra.';
        }
      }
      const vacio = !listo, cargando = caja.classList.contains('cargando');
      caja.hidden = !(esPeg || cargando) || (vacio && !cargando);
      grande.hidden = linea.hidden = esPeg || vacio;
      if (listo) { vista.src = listo; grande.src = listo; chica.src = listo; }
      elegir.hidden = !vacio || cargando;
      otra.hidden = vacio;
      // las monedas: las que hay y las que quedan, o cuantas faltan
      const p = precio();
      saldo.textContent = '';
      saldo.classList.remove('falta');
      if (estado && typeof estado.saldo === 'number') {
        const izq = el('span');
        izq.append(el('span', 'cv-peg-moneda', 'CV'), document.createTextNode('Tenés ' + cuantas(estado.saldo) + ' CV Coins'));
        saldo.appendChild(izq);
        if (estado.saldo >= p) saldo.appendChild(el('small', null, 'te quedan ' + cuantas(estado.saldo - p)));
        else { saldo.classList.add('falta'); saldo.appendChild(el('small', null, 'te faltan ' + cuantas(p - estado.saldo))); }
      } else saldo.appendChild(el('span', null, 'Fijándome cuántas CV Coins tenés…'));
      if (estado && !estado.puede && estado.motivo && !error.textContent) error.textContent = estado.motivo;
      si.textContent = mandando ? 'Agregando…' : 'Agregar por ' + p;
      si.disabled = mandando || !listo || !estado || !estado.puede || estado.saldo < p;
    }

    function elegirArchivo() {
      const i = el('input');
      i.type = 'file';
      i.accept = 'image/png,image/gif,image/webp,image/jpeg';
      i.addEventListener('change', () => {
        const f = i.files && i.files[0];
        if (!f) return;
        error.textContent = '';
        if (!/^image\/(png|gif|webp|jpeg)$/.test(f.type)) { error.textContent = 'La imagen tiene que ser PNG, GIF, WebP o JPG.'; return; }
        if (f.size > 4 * 1024 * 1024) { error.textContent = 'Esa imagen es muy pesada (hasta 4 MB).'; return; }
        const r = new FileReader();
        r.onload = () => {
          const data = String(r.result || '');
          cargarImagen(data).then((i2) => {
            if (o.cerrada) return;
            img = i2;
            crudo = f.type === 'image/gif' ? data : null;
            if (!nombreTocado || !nombre.value) nombre.value = sanear(f.name, tipo);
            pintar();
          }).catch(() => { error.textContent = 'No pude abrir esa imagen.'; });
        };
        r.onerror = () => { error.textContent = 'No pude leer la imagen.'; };
        r.readAsDataURL(f);
      });
      i.click();
    }

    si.addEventListener('click', () => {
      if (si.disabled) return;
      const n = nombre.value.trim();
      if (n.length < 2) { error.textContent = 'Poné un nombre (al menos 2 letras).'; nombre.focus(); return; }
      mandando = true;
      error.textContent = '';
      pintar();
      api({ tipo, nombre: n, imagen: listo }).then((d) => {
        if (window.haptic) window.haptic('toque');
        o.cerrar();
        toast(d.tipo === 'sticker' ? '¡Listo! Tu pegatina ya está en «' + PACK + '» para todos' : '¡Listo! Ya todos pueden usar :' + d.nombre + ':', 'success');
        mostrarEnSelector(d.tipo, d.url);
      }).catch((err) => {
        if (o.cerrada) return;
        mandando = false;
        // (el servidor dice que todavia no: la hoja de los dias)
        if (err.datos && err.datos.desde) { o.cerrar(); abrirBloqueo(err.datos); return; }
        error.textContent = err.message;
        // (si faltan monedas o se lleno el dia, lo que dice el servidor queda a la vista)
        api().then((e) => { if (!o.cerrada) { estado = e; pintar(); } }).catch(() => { /* queda como estaba */ });
        pintar();
      });
    });

    o.mostrar();
    pintar();
    if (src) {
      caja.classList.add('cargando');
      pintar();
      cargarImagen(src).then((i) => { if (!o.cerrada) { caja.classList.remove('cargando'); img = i; pintar(); } }).catch(() => {
        if (o.cerrada) return;
        caja.classList.remove('cargando');
        error.textContent = 'No se pudo abrir la imagen.';
        pintar();
      });
    }
    api().then((e) => {
      if (o.cerrada) return;
      if (!e.puede && e.desde) { o.cerrar(); abrirBloqueo(e); return; }
      estado = e;
      pintar();
    }).catch((err) => { if (!o.cerrada) { error.textContent = err.message; pintar(); } });
  }

  window.cvPegatinas = {
    puede,
    // Desde el menu de una imagen ("Convertir en pegatina")
    desdeImagen(src) { if (src) abrir({ src, tipo: 'sticker' }); },
    // Desde el "＋ Agregar" de los selectores ('emoji' o 'sticker')
    agregar(tipo) { abrir({ tipo }); },
    abierta: () => !!hoja,
    // atras de la app (cv-celu-atras.js)
    cerrar() { if (hoja) hoja.cerrar(); },
  };

  let t = 0;
  (function esperar() {
    const app = window.app;
    if (!app || typeof app._toggleEmojiPicker !== 'function') { if (++t < 240) setTimeout(esperar, 500); return; }
    // (momento '_toggleEmojiPicker', cv-base.js: donde se abrio, para volver a abrirlo igual despues de agregar)
    cvAl('_toggleEmojiPicker', function (a) { if (a instanceof Element) ancla = a; });
  })();
});
