// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Marketplace (mercado.js): publicar cosas para vender, nuevas o usadas, y
// servicios. Se entra con el icono de la tienda, debajo del logo del servidor en
// la columna de la izquierda (en el celular y en la PC). Pantallas: la vidriera
// (busqueda, filtros, "Guardados" y "Mis publicaciones"), una publicacion (fotos,
// precio, quien vende y su reputacion, "Escribir al vendedor" por mensaje
// directo), publicar o editar, marcar como vendida, confirmar una compra y
// opinar, y la reputacion de cada persona. La app no cobra ni participa.
// Un enlace /app?mercado=<id> abre esa publicacion.
cvTemprano('mercado', function () {
  const CV_APP = window.cvConfig().app || 'CV Chat'; // (el nombre de la app; antes se escribia al servir aviso.js)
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
    // (la lupa de siempre; la de antes tenia el aro torcido y se veia como una mancha: el dueño, 6/12/2026, "la lupa se ve mal")
    buscar: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5Zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14Z',
    corazon: 'M12 21s-7.5-4.6-9.6-9.3C1 8.3 3.1 4.5 6.9 4.5c2 0 3.4 1.1 4.1 2.3.7-1.2 2.1-2.3 4.1-2.3 3.8 0 5.9 3.8 4.5 7.2C19.5 16.4 12 21 12 21Z',
    msj: 'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2Z',
    filtro: 'M3 5h18v2l-7 7v5l-4 2v-7L3 7V5Z',
    enlace: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7a5 5 0 0 0 0 10h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1ZM8 13h8v-2H8v2Zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4a5 5 0 0 0 0-10Z',
    foto: 'M9.4 4 8 6H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3l-1.4-2H9.4ZM12 17.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9Z',
  };
  const MONEDA = { ARS: '$', USD: 'US$', USDT: 'USDT' };
  const money = (p, m) => (p == null ? L('A convenir', 'Negotiable') : `${MONEDA[m] || '$'} ${Number(p).toLocaleString(L('es-AR', 'en-GB'), { maximumFractionDigits: 2 })}`);
  function ago(ms) {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    for (const [sec, one, many] of [[86400 * 365, L('año', 'year'), L('años', 'years')], [86400 * 30, L('mes', 'month'), L('meses', 'months')], [86400, L('día', 'day'), L('días', 'days')], [3600, L('hora', 'hour'), L('horas', 'hours')], [60, L('minuto', 'minute'), L('minutos', 'minutes')]]) {
      if (s >= sec) { const n = Math.floor(s / sec); return L(`hace ${n} ${n === 1 ? one : many}`, `${n} ${n === 1 ? one : many} ago`); }
    }
    return L('recién', 'just now');
  }
  async function api(path, body) {
    const opts = { headers: { Authorization: 'Bearer ' + token() } };
    if (body !== undefined) { opts.method = 'POST'; opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    let r;
    try { r = await fetch('/puente/api/mercado/' + path, opts); } catch { return { error: L('No hay conexión. Probá de nuevo.', 'No connection. Try again.') }; }
    let d = null;
    try { d = await r.json(); } catch { /* sin cuerpo */ }
    if (!r.ok) return { error: (d && d.error) || L('Algo salió mal. Probá de nuevo.', 'Something went wrong. Try again.') };
    return d || {};
  }
  const avatar = (p, cls = 'mk-av') => {
    const a = el('div', cls);
    if (p && p.avatar) { const i = el('img'); i.src = p.avatar; i.alt = ''; i.loading = 'lazy'; i.onerror = () => { i.remove(); a.textContent = (p.nombre || '?').charAt(0).toUpperCase(); }; a.appendChild(i); }
    else a.textContent = ((p && p.nombre) || '?').charAt(0).toUpperCase();
    return a;
  };
  const repLine = (r) => {
    if (!r || r.porcentaje == null) return L('Sin opiniones todavía', 'No reviews yet');
    return L(`${r.porcentaje}% positivas · ${r.positivas} 👍 · ${r.negativas} 👎`, `${r.porcentaje}% positive · ${r.positivas} 👍 · ${r.negativas} 👎`);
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
    b.setAttribute('aria-label', root ? L('Cerrar', 'Close') : L('Volver', 'Back'));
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
    pub.innerHTML = svg(I.mas, 18); pub.appendChild(el('span', '', L('Publicar', 'Post')));
    pub.addEventListener('click', () => {
      if (state && state.puedePublicar === false) { toast(L('Para publicar tenés que confirmar tu email (Configuración → Mi cuenta).', 'To post you need to confirm your email (Settings → My account).'), 'error'); return; }
      go('publicar');
    });
    const enlace = el('button', 'mk-icono'); enlace.type = 'button';
    enlace.title = mobile() ? L('Compartir el Marketplace', 'Share the Marketplace') : L('Copiar el enlace del Marketplace', 'Copy the Marketplace link'); enlace.setAttribute('aria-label', enlace.title);
    enlace.innerHTML = svg(I.enlace, 22);
    enlace.addEventListener('click', () => compartir(webMk(), 'Marketplace · ' + CV_APP));
    const der = el('div', 'mk-der'); der.append(enlace, pub);
    page.appendChild(head('Marketplace', { right: der }));
    const b = body(); page.appendChild(b);
    // Busqueda
    const sbox = el('label', 'mk-buscar');
    sbox.insertAdjacentHTML('beforeend', svg(I.buscar, 20));
    const q = el('input'); q.type = 'search'; q.placeholder = L('Buscar en el Marketplace', 'Search the Marketplace'); q.value = filters.q; q.enterKeyHint = 'search';
    let t = null;
    q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { filters.q = q.value.trim(); load(true); }, 400); });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); filters.q = q.value.trim(); q.blur(); load(true); } });
    sbox.appendChild(q);
    const fbtn = el('button', 'mk-icono mk-filtro-btn'); fbtn.type = 'button'; fbtn.innerHTML = svg(I.filtro, 20); fbtn.setAttribute('aria-label', L('Filtros', 'Filters'));
    sbox.appendChild(fbtn);
    b.appendChild(sbox);
    // Chips
    const chips = el('div', 'mk-chips');
    const CH = [['', '', L('Todo', 'All')], ['', 'producto', L('Productos', 'Products')], ['', 'servicio', L('Servicios', 'Services')], ['guardados', '', L('Guardados', 'Saved')], ['mias', '', L('Mis publicaciones', 'My listings')]];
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
      sel([['', L('Nuevo o usado', 'New or used')], ['nuevo', L('Nuevo', 'New')], ['usado', L('Usado', 'Used')]], 'condicion', L('Estado', 'Condition')),
      sel([['', L('Cualquier moneda', 'Any currency')], ['ARS', 'Pesos'], ['USD', L('Dólares', 'Dollars')], ['USDT', 'USDT']], 'moneda', L('Moneda', 'Currency')),
      sel([['', L('Más nuevos', 'Newest')], ['barato', L('Más baratos', 'Cheapest')], ['caro', L('Más caros', 'Most expensive')]], 'orden', L('Ordenar', 'Sort')));
    const zona = el('input'); zona.type = 'text'; zona.placeholder = L('Zona (barrio, ciudad)', 'Area or city'); zona.value = filters.zona;
    zona.addEventListener('change', () => { filters.zona = zona.value.trim(); load(true); });
    const minmax = el('div', 'mk-minmax'); minmax.hidden = !filters.moneda;
    for (const k of ['min', 'max']) {
      const i = el('input'); i.type = 'number'; i.inputMode = 'decimal'; i.min = '0'; i.placeholder = k === 'min' ? L('Desde', 'From') : L('Hasta', 'To'); i.value = filters[k];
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
    vsec.append(el('div', 'mk-vtitulo', L('Ya vencidas', 'Already expired')), el('div', 'mk-nota', L('No se renovaron en 90 días: puede que ya no estén disponibles.', "They weren't renewed in 90 days: they may no longer be available.")), vgrid);
    b.appendChild(vsec);
    const status = el('div', 'mk-estado', L('Cargando…', 'Loading…')); b.appendChild(status);

    let desde = 0, loading = false, more = true, seq = 0, fase = 'activas';
    async function load(reset) {
      if (reset) { desde = 0; more = true; fase = 'activas'; grid.textContent = ''; vgrid.textContent = ''; vsec.hidden = true; sinActivas.textContent = ''; status.textContent = L('Cargando…', 'Loading…'); }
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
        if (!grid.children.length) sinActivas.textContent = (filters.q || filters.zona || filters.condicion || filters.moneda) ? L('No hay publicaciones activas con esa búsqueda.', 'There are no active listings for that search.') : L('No hay publicaciones activas ahora.', 'There are no active listings right now.');
      }
      // Terminadas las activas (en "Todo", "Productos" o "Servicios"), siguen las vencidas
      if (!more && fase === 'activas' && !filters.ver) { fase = 'vencidas'; desde = 0; more = true; status.textContent = L('Cargando…', 'Loading…'); return load(false); }
      status.textContent = grid.children.length || vgrid.children.length ? (more ? L('Cargando…', 'Loading…') : '') :
        filters.ver === 'mias' ? L('Todavía no publicaste nada. Tocá "Publicar" para vender algo.', `You haven't posted anything yet. Tap "Post" to sell something.`) :
        filters.ver === 'guardados' ? L('Todavía no guardaste publicaciones. Tocá ♡ en una para tenerla acá.', "You haven't saved any listings yet. Tap ♡ on one to keep it here.") :
        (filters.q || filters.zona || filters.condicion || filters.moneda) ? L('No hay publicaciones con esa búsqueda.', 'There are no listings for that search.') : L('Todavía no hay publicaciones. ¡Sé el primero en publicar!', 'There are no listings yet. Be the first to post!');
    }
    page.addEventListener('scroll', () => { if (grid.isConnected && page.scrollTop + page.clientHeight > page.scrollHeight - 400) load(false); }, { passive: true });
    load(true);
  }

  function pend(box, n) {
    if (!box) return;
    box.textContent = '';
    if (!n) return;
    const p = el('button', 'mk-pendientes'); p.type = 'button';
    p.append(el('span', 'mk-pend-n', String(n)), el('span', '', n === 1 ? L('Tenés 1 cosa pendiente: confirmar una compra u opinar', 'You have 1 thing pending: a purchase to confirm or a review to leave') : L(`Tenés ${n} cosas pendientes: confirmar compras u opinar`, `You have ${n} things pending: purchases to confirm or reviews to leave`)));
    p.addEventListener('click', () => go('pendientes'));
    box.appendChild(p);
  }

  function tile(it) {
    const c = el('button', 'mk-tarjeta' + (it.vencida && it.estado === 'activa' ? ' mk-vencida' : '')); c.type = 'button';
    const ph = el('div', 'mk-tfoto');
    if (it.foto) { const i = el('img'); i.src = it.foto; i.alt = ''; i.loading = 'lazy'; ph.appendChild(i); }
    else ph.innerHTML = svg(it.tipo === 'servicio' ? I.tienda : I.foto, 34);
    if (it.estado === 'vendida') ph.appendChild(el('span', 'mk-sello', L('Vendido', 'Sold')));
    else if (it.vencida) ph.appendChild(el('span', 'mk-sello gris', L('Vencida', 'Expired')));
    else if (it.oculta) ph.appendChild(el('span', 'mk-sello rojo', L('Oculta', 'Hidden')));
    else if (it.destacada) ph.appendChild(el('span', 'mk-sello dorado', L('⭐ Destacada', '⭐ Featured')));
    c.append(ph, el('div', 'mk-tprecio', money(it.precio, it.moneda)), el('div', 'mk-ttitulo', it.titulo));
    const meta = [it.vencida ? ago(it.renovado) : it.tipo === 'servicio' ? L('Servicio', 'Service') : it.condicion === 'nuevo' ? L('Nuevo', 'New') : it.condicion === 'usado' ? L('Usado', 'Used') : '', it.zona || ''].filter(Boolean).join(' · ');
    if (meta) c.appendChild(el('div', 'mk-tmeta', meta));
    c.addEventListener('click', () => go('item', it.id));
    return c;
  }

  // ── Una publicacion ──
  async function item(id) {
    page.appendChild(head(L('Publicación', 'Listing')));
    const b = body(); page.appendChild(b);
    b.appendChild(el('div', 'mk-estado', L('Cargando…', 'Loading…')));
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
          strip.scrollTo({ left: x, behavior: cvDesplazamiento() });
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
        const ant = flecha('ant', 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12l4.6-4.6Z', L('Foto anterior', 'Previous photo'), -1);
        const sig = flecha('sig', 'M8.6 16.6 10 18l6-6-6-6-1.4 1.4 4.6 4.6-4.6 4.6Z', L('Foto siguiente', 'Next photo'), 1);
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
    for (const t of [it.tipo === 'servicio' ? L('Servicio', 'Service') : L('Producto', 'Product'), it.condicion === 'nuevo' ? L('Nuevo', 'New') : it.condicion === 'usado' ? L('Usado', 'Used') : '', it.zona ? '📍 ' + it.zona : ''].filter(Boolean)) tags.appendChild(el('span', 'mk-tag', t));
    info.appendChild(tags);
    let when = L('Publicado ' + ago(it.renovado), `Posted ${ago(it.renovado)}`);
    if (it.mia) when += it.vencida ? L(' · venció', ' · expired') : L(` · vence en ${Math.max(1, Math.round((it.vence - Date.now()) / 864e5))} días`, ` · expires in ${Math.max(1, Math.round((it.vence - Date.now()) / 864e5))} days`);
    info.appendChild(el('div', 'mk-cuando', when));
    if (it.estado === 'vendida') info.appendChild(el('div', 'mk-aviso', L('✅ Vendido', '✅ Sold')));
    // Vencida: sigue a la vista, pero se avisa. La de alguien del foro sin cuenta ya no se puede consultar
    const sinCuenta = !!(it.foro && it.foro.sinCuenta);
    if (it.vencida && it.estado === 'activa') {
      info.appendChild(el('div', 'mk-aviso gris', it.mia ? L('⏳ Venció: ya no aparece entre las activas. Republicala con un toque y vuelve arriba de todo, como nueva.', '⏳ Expired: it no longer shows among the active ones. Post it again with one tap and it goes back to the top, like new.')
        : sinCuenta ? L(`⏳ Publicado en el foro en ${new Date(it.creado).getFullYear()}: ya no está disponible.`, `⏳ Posted in the forum in ${new Date(it.creado).getFullYear()}: it's no longer available.`)
          : L('⏳ Vencida: no se renovó en 90 días, así que puede que ya no esté disponible. Preguntale a quien la publicó.', "⏳ Expired: it wasn't renewed in 90 days, so it may no longer be available. Ask the person who posted it.")));
    }
    if (it.oculta) info.appendChild(el('div', 'mk-aviso rojo', L('🙈 Oculta por un administrador: no la ve nadie más.', '🙈 Hidden by an administrator: nobody else can see it.')));
    if (it.venta && it.mia && it.venta.estado === 'pendiente' && it.venta.comprador) info.appendChild(el('div', 'mk-aviso', L(`Esperando que ${it.venta.comprador.nombre} confirme la compra.`, `Waiting for ${it.venta.comprador.nombre} to confirm the purchase.`)));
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
      if (it.estado === 'activa' && !sinCuenta) btn(L('Escribir al vendedor', 'Message the seller'), it.vencida ? '' : 'mk-primario', () => writeTo(it), I.msj);
      const g = btn(it.guardada ? L('Guardado', 'Saved') : L('Guardar', 'Save'), it.guardada ? 'on' : '', async () => {
        const si = !g.classList.contains('on');
        const r = await api('guardar', { id: it.id, si });
        if (r.error) return toast(r.error, 'error');
        g.classList.toggle('on', si); g.querySelector('span').textContent = si ? L('Guardado', 'Saved') : L('Guardar', 'Save');
      }, I.corazon);
    }
    btn(L('Compartir', 'Share'), '', () => share(it));
    if (it.mia && it.estado === 'activa' && it.vencida) btn(L('Republicar', 'Post again'), 'mk-primario', async () => {
      const r = await api('renovar', { id: it.id });
      if (r.error) return toast(r.error, 'error');
      toast(L('¡Listo! Volvió a estar publicada, arriba de todo', "Done! It's live again, at the top"), 'success'); show('item', it.id);
    });
    if (it.mia) {
      btn(L('Editar', 'Edit'), '', () => go('publicar', it));
      if (it.estado === 'activa') btn(it.tipo === 'servicio' ? L('Registrar una venta', 'Record a sale') : L('Marcar como vendido', 'Mark as sold'), 'mk-primario', () => go('vendido', it));
      if (it.estado === 'vendida') btn(L('Volver a publicar', 'Post again'), '', async () => { const r = await api('reactivar', { id: it.id }); if (r.error) return toast(r.error, 'error'); show('item', it.id); });
      // destacarla: sale primero 7 dias, por 30 monedas (mercado.js); si ya esta destacada, se suman 7 dias
      if (it.estado === 'activa' && !it.vencida && !it.oculta) btn(it.destacada ? L(`Destacada hasta el ${new Date(it.destacadaHasta).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' })}: sumar 7 días (30 CV Coins)`, `Featured until ${new Date(it.destacadaHasta).toLocaleDateString('en-GB', { day: 'numeric', month: 'numeric' })}: add 7 days (30 CV Coins)`) : L('Destacar 7 días (30 CV Coins)', 'Feature for 7 days (30 CV Coins)'), '', async () => {
        const r = await api('destacar', { id: it.id });
        if (r.error) return toast(r.error, 'error');
        toast(L('¡Listo! Tu publicación sale primero hasta el ' + new Date(r.hasta).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' }), `Done! Your listing comes first until ${new Date(r.hasta).toLocaleDateString('en-GB', { day: 'numeric', month: 'numeric' })}`), 'success'); show('item', it.id);
      });
      if (it.estado === 'activa' && !it.vencida && it.vence - Date.now() < 7 * 864e5) btn(L('Renovar 90 días', 'Renew for 90 days'), '', async () => { const r = await api('renovar', { id: it.id }); if (r.error) return toast(r.error, 'error'); toast(L('Publicación renovada', 'Listing renewed'), 'success'); show('item', it.id); });
    }
    if (it.mia || d.admin) btn(L('Borrar', 'Delete'), 'mk-peligro', async () => {
      if (!(await cvConfirmar(L('¿Borrar esta publicación? No se puede deshacer.', "Delete this listing? This can't be undone."), { danger: true, confirmLabel: L('Borrar', 'Delete') }))) return;
      const r = await api('borrar', { id: it.id });
      if (r.error) return toast(r.error, 'error');
      toast(L('Publicación borrada', 'Listing deleted'), 'success'); back();
    });
    if (d.admin && !it.mia) btn(it.oculta ? L('Mostrar de nuevo', 'Show again') : L('Ocultar (admin)', 'Hide (admin)'), 'mk-peligro', async () => {
      const r = await api('ocultar', { id: it.id, si: !it.oculta });
      if (r.error) return toast(r.error, 'error');
      show('item', it.id);
    });
    if (!it.mia) btn(it.denunciada ? L('Denunciada', 'Reported') : L('Denunciar', 'Report'), 'mk-suave', async (e) => {
      if (it.denunciada) return;
      const motivo = await cvPreguntar(L('Denunciar', 'Report'), L('¿Qué tiene de malo esta publicación? (lo ven solo los administradores)', "What's wrong with this listing? (only the administrators see this)"));
      if (motivo === null) return;
      const r = await api('denunciar', { id: it.id, motivo });
      if (r.error) return toast(r.error, 'error');
      it.denunciada = true; e.currentTarget.querySelector('span').textContent = L('Denunciada', 'Reported');
      toast(L('Gracias. Los administradores la van a revisar.', 'Thank you. The administrators will review it.'), 'success');
    });
    if (d.admin && it.denuncias) acts.appendChild(el('div', 'mk-nota', L(`🚩 ${it.denuncias} denuncia${it.denuncias === 1 ? '' : 's'}`, `🚩 ${it.denuncias} report${it.denuncias === 1 ? '' : 's'}`)));
    b.appendChild(acts);
    b.appendChild(el('div', 'mk-nota', L('CV Chat no participa de la compra ni cobra nada: el pago y la entrega los acuerdan ustedes. Encontrate en un lugar seguro y no pagues por adelantado a quien no conocés.', "CV Chat takes no part in the purchase and doesn't charge anything: you agree on payment and delivery between yourselves. Meet in a safe place and don't pay in advance to someone you don't know.")));
  }

  function linkOf(it) { return location.origin + '/app?mercado=' + it.id; }
  // Para compartir afuera: la pagina del Marketplace (su propio dominio, marketplace.<dominio>), que se ve sin
  // cuenta y con su vista previa; adentro del chat esos enlaces tambien se abren aca
  const webMk = (id) => 'https://marketplace.' + location.hostname.replace(/^chat\./, '') + '/' + (id ? '?id=' + id : '');
  // Enlace a la vidriera, para pasarlo por un canal, WhatsApp o donde sea
  function compartir(url, title) {
    if (navigator.share && mobile()) { navigator.share({ title, url }).catch(() => {}); return; }
    const done = () => toast(L('Enlace copiado: pegalo en un canal o en un mensaje', 'Link copied: paste it in a channel or a message'), 'success');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => cvCopiarAMano(url));
    else cvCopiarAMano(url);
  }
  function share(it) {
    const url = webMk(it.id), text = `${it.titulo} · ${money(it.precio, it.moneda)}`;
    if (navigator.share && mobile()) { navigator.share({ title: it.titulo, text, url }).catch(() => {}); return; }
    const done = () => toast(L('Enlace copiado: pegalo en un canal o en un mensaje', 'Link copied: paste it in a channel or a message'), 'success');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => cvCopiarAMano(url));
    else cvCopiarAMano(url);
  }

  // Mensaje directo con quien vende, con la publicacion ya escrita (sin mandar)
  function writeTo(it) {
    const app = window.app;
    if (!app || !app.socket || !it.vendedor) return;
    const text = L(`¡Hola! Te escribo por tu publicación "${it.titulo}" (${money(it.precio, it.moneda)}): ${linkOf(it)}`, `Hi! I'm writing to you about your listing "${it.titulo}" (${money(it.precio, it.moneda)}): ${linkOf(it)}`);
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
    page.appendChild(head(ed ? L('Editar publicación', 'Edit listing') : L('Nueva publicación', 'New listing')));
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
    const tipoSeg = seg([['producto', L('Producto', 'Product')], ['servicio', L('Servicio', 'Service')]], 'tipo', () => { if (condField) condField.hidden = data.tipo !== 'producto'; fotoAyuda.textContent = fotoHint(); });
    field(L('Qué publicás', "What you're posting"), tipoSeg);

    // Fotos
    const fotoHint = () => L(`Hasta 6. La primera es la portada.${data.tipo === 'producto' ? ' Al menos una.' : ''}`, `Up to 6. The first one is the cover.${data.tipo === 'producto' ? ' At least one.' : ''}`);
    const grid = el('div', 'mk-fgrid');
    const fotoAyuda = el('span', 'mk-ayuda', fotoHint());
    const fw = el('div', 'mk-campo'); fw.append(el('span', 'mk-etq', L('Fotos', 'Photos')), grid, fotoAyuda); f.appendChild(fw);
    const input = el('input'); input.type = 'file'; input.accept = 'image/*'; input.multiple = true; input.hidden = true;
    fw.appendChild(input);
    function drawFotos() {
      grid.textContent = '';
      data.fotos.forEach((p, k) => {
        const t = el('div', 'mk-fthumb');
        if (p.url) { const i = el('img'); i.src = p.url; i.alt = ''; t.appendChild(i); } else t.appendChild(el('span', 'mk-subiendo', L('Subiendo…', 'Uploading…')));
        if (k === 0 && p.url) t.appendChild(el('span', 'mk-portada', L('Portada', 'Cover')));
        const x = el('button', 'mk-fquitar'); x.type = 'button'; x.innerHTML = svg(I.cerrar, 16); x.setAttribute('aria-label', L('Quitar foto', 'Remove photo'));
        x.addEventListener('click', () => { data.fotos.splice(k, 1); drawFotos(); });
        t.appendChild(x);
        grid.appendChild(t);
      });
      if (data.fotos.length < 6) {
        const add = el('button', 'mk-fadd'); add.type = 'button'; add.innerHTML = svg(I.foto, 28); add.appendChild(el('span', '', L('Agregar', 'Add')));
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
        const r = dataUrl ? await api('foto', { imagen: dataUrl }) : { error: L('No se pudo leer la foto.', "Couldn't read the photo.") };
        if (r.error) { data.fotos.splice(data.fotos.indexOf(slot), 1); toast(r.error, 'error'); }
        else { slot.name = r.foto; slot.url = r.url; }
        if (page && grid.isConnected) drawFotos();
      }
    });
    drawFotos();

    const titulo = el('input'); titulo.type = 'text'; titulo.maxLength = 80; titulo.placeholder = L('Qué vendés u ofrecés', "What you're selling or offering"); titulo.value = ed ? ed.titulo : '';
    field(L('Título', 'Title'), titulo);
    const desc = el('textarea'); desc.maxLength = 2000; desc.rows = 5; desc.placeholder = L('Contá cómo está, qué incluye, cómo lo entregás…', "Say what condition it's in, what's included, how you hand it over…"); desc.value = ed ? ed.descripcion || '' : '';
    field(L('Descripción', 'Description'), desc);
    // Precio
    const pr = el('div', 'mk-precio-fila');
    const precio = el('input'); precio.type = 'text'; precio.inputMode = 'decimal'; precio.placeholder = '0'; precio.value = ed && ed.precio != null ? String(ed.precio).replace('.', ',') : '';
    const moneda = el('select');
    for (const [v, l] of [['ARS', '$ Pesos'], ['USD', L('US$ Dólares', 'US$ Dollars')], ['USDT', 'USDT']]) { const o = el('option', null, l); o.value = v; moneda.appendChild(o); }
    moneda.value = (ed && ed.moneda) || 'ARS';
    pr.append(moneda, precio);
    const conv = el('label', 'mk-check');
    const convI = el('input'); convI.type = 'checkbox'; convI.checked = !!(ed && ed.precio == null);
    conv.append(convI, el('span', '', L('A convenir', 'Negotiable')));
    const syncConv = () => { precio.disabled = moneda.disabled = convI.checked; };
    convI.addEventListener('change', syncConv); syncConv();
    const pw = field(L('Precio', 'Price'), pr); pw.appendChild(conv);
    condWrap.appendChild(seg([['nuevo', L('Nuevo', 'New')], ['usado', L('Usado', 'Used')]], 'condicion'));
    condField = field(L('Estado', 'Condition'), condWrap); condField.hidden = data.tipo !== 'producto';
    const zona = el('input'); zona.type = 'text'; zona.maxLength = 60; zona.placeholder = L('Barrio o ciudad (opcional)', 'Neighborhood or city (optional)'); zona.value = ed && ed.zona ? ed.zona : '';
    field(L('Zona', 'Area'), zona);
    const err = el('div', 'mk-error'); f.appendChild(err);
    f.appendChild(el('div', 'mk-nota', L('No se puede publicar nada ilegal. Las publicaciones duran 90 días y se renuevan con un toque. CV Chat no participa de la venta ni cobra comisión.', "You can't post anything illegal. Listings last 90 days and can be renewed with one tap. CV Chat takes no part in the sale and charges no commission.")));
    const send = el('button', 'mk-btn mk-primario mk-enviar'); send.type = 'button'; send.textContent = ed ? L('Guardar cambios', 'Save changes') : L('Publicar', 'Post');
    f.appendChild(send);
    for (const x of [titulo, desc, precio, zona]) x.addEventListener('input', () => { err.textContent = ''; });
    send.addEventListener('click', async () => {
      err.textContent = '';
      if (data.fotos.some(p => !p.name)) { err.textContent = L('Esperá a que terminen de subir las fotos.', 'Wait until the photos finish uploading.'); return; }
      if (titulo.value.trim().length < 3) { err.textContent = L('Poné un título (al menos 3 letras).', 'Add a title (at least 3 letters).'); titulo.focus(); return; }
      if (data.tipo === 'producto' && !data.fotos.length) { err.textContent = L('Agregá al menos una foto.', 'Add at least one photo.'); return; }
      let p = null;
      if (!convI.checked) {
        const raw = precio.value.trim().replace(/\./g, '').replace(',', '.');
        if (!raw || !Number.isFinite(Number(raw)) || Number(raw) < 0) { err.textContent = L('Poné un precio, o marcá "A convenir".', 'Add a price, or choose "Negotiable".'); precio.focus(); return; }
        p = Number(raw);
      }
      send.disabled = true;
      const r = await api('publicar', {
        id: ed ? ed.id : undefined, tipo: data.tipo, condicion: data.tipo === 'producto' ? data.condicion : null,
        titulo: titulo.value, descripcion: desc.value, precio: p, moneda: moneda.value, zona: zona.value, fotos: data.fotos.map(x => x.name),
      });
      send.disabled = false;
      if (r.error) { err.textContent = r.error; return; }
      toast(ed ? L('Cambios guardados', 'Changes saved') : L('¡Publicado!', 'Posted!'), 'success');
      stack.pop(); // sin volver al formulario con "atras"
      if (ed) { stack.pop(); }
      go('item', r.id);
    });
  }

  // ── Marcar como vendido ──
  function vendido(it) {
    page.appendChild(head(it.tipo === 'servicio' ? L('Registrar una venta', 'Record a sale') : L('Marcar como vendido', 'Mark as sold')));
    const b = body(); page.appendChild(b);
    b.appendChild(el('p', 'mk-texto', L('¿A quién se lo vendiste? Le llega un aviso para confirmar la compra, y después se pueden dejar una opinión entre ustedes.', 'Who did you sell it to? They get a notification to confirm the purchase, and then you can leave each other a review.')));
    const sbox = el('label', 'mk-buscar'); sbox.insertAdjacentHTML('beforeend', svg(I.buscar, 20));
    const q = el('input'); q.type = 'search'; q.placeholder = L('Buscar por nombre', 'Search by name'); sbox.appendChild(q); b.appendChild(sbox);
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
            if (!(await cvConfirmar(L(`¿Se lo vendiste a ${p.nombre}?`, `Did you sell it to ${p.nombre}?`)))) return;
            const res = await api('vendido', { id: it.id, comprador: p.id });
            if (res.error) return toast(res.error, 'error');
            toast(L(`Listo. Le avisamos a ${p.nombre} para que confirme.`, `Done. We asked ${p.nombre} to confirm it.`), 'success');
            back();
          });
          list.appendChild(r);
        }
        if (q.value.trim().length >= 2 && !(d.personas || []).length) list.appendChild(el('div', 'mk-estado', L('No encontramos a nadie con ese nombre.', "We couldn't find anyone with that name.")));
      }, 300);
    });
    if (it.tipo === 'producto') {
      const out = el('button', 'mk-btn mk-suave'); out.type = 'button'; out.textContent = L('Lo vendí fuera de CV Chat', 'I sold it outside CV Chat');
      out.addEventListener('click', async () => { const r = await api('vendido', { id: it.id, fuera: true }); if (r.error) return toast(r.error, 'error'); back(); });
      b.appendChild(out);
    }
    setTimeout(() => q.focus(), 100);
  }

  // ── Reputacion de una persona ──
  async function perfil(uid) {
    page.appendChild(head(L('Reputación', 'Reputation')));
    const b = body(); page.appendChild(b);
    b.appendChild(el('div', 'mk-estado', L('Cargando…', 'Loading…')));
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
    for (const [n, l] of [[r.porcentaje == null ? '–' : r.porcentaje + '%', L('positivas', 'positive')], [r.positivas, '👍'], [r.negativas, '👎'], [r.ventas, r.ventas === 1 ? L('venta', 'sale') : L('ventas', 'sales')], [r.compras, r.compras === 1 ? L('compra', 'purchase') : L('compras', 'purchases')]]) {
      const s = el('div', 'mk-stat'); s.append(el('div', 'mk-stat-n', String(n)), el('div', 'mk-stat-l', l)); stats.appendChild(s);
    }
    b.appendChild(stats);
    b.appendChild(el('div', 'mk-sub', L('Opiniones', 'Reviews')));
    if (!d.opiniones.length) b.appendChild(el('div', 'mk-estado', L('Todavía no tiene opiniones.', 'No reviews yet.')));
    const ops = el('div', 'mk-lista');
    for (const o of d.opiniones) {
      const row = el('div', 'mk-opinion' + (o.positiva ? '' : ' mala'));
      const h = el('div', 'mk-ophead');
      h.append(el('span', 'mk-opicon', o.positiva ? '👍' : '👎'), el('span', 'mk-vnombre', o.de ? o.de.nombre : L('Alguien', 'Someone')),
        el('span', 'mk-vrep', L(` · como ${o.rol === 'vendedor' ? 'vendedor' : 'comprador'} · ${ago(o.creado)}`, ` · as ${o.rol === 'vendedor' ? 'seller' : 'buyer'} · ${ago(o.creado)}`)));
      row.appendChild(h);
      if (o.comentario) row.appendChild(el('div', 'mk-optexto', o.comentario));
      row.appendChild(el('div', 'mk-vrep', o.titulo));
      ops.appendChild(row);
    }
    b.appendChild(ops);
    // Sus publicaciones
    const l = await api('lista?u=' + encodeURIComponent(uid));
    if (!page || !b.isConnected || l.error || !l.items.length) return;
    b.appendChild(el('div', 'mk-sub', L('Publicaciones', 'Listings')));
    const grid = el('div', 'mk-grilla'); for (const it of l.items) grid.appendChild(tile(it)); b.appendChild(grid);
  }

  // ── Pendientes: confirmar compras y opinar ──
  async function pendientes() {
    page.appendChild(head(L('Pendientes', 'Pending')));
    const b = body(); page.appendChild(b);
    const d = await api('pendientes');
    if (!page || !b.isConnected) return;
    if (d.error) { b.appendChild(el('div', 'mk-estado', d.error)); return; }
    setBadge(d.total);
    if (!d.total) { b.appendChild(el('div', 'mk-estado', L('No tenés nada pendiente.', 'You have nothing pending.'))); return; }
    for (const c of d.confirmar) {
      const box = el('div', 'mk-caja');
      box.appendChild(el('div', 'mk-texto', L(`${c.otro ? c.otro.nombre : 'Alguien'} dice que te vendió "${c.titulo}". ¿Se lo compraste?`, `${c.otro ? c.otro.nombre : 'Someone'} says they sold you "${c.titulo}". Did you buy it from them?`)));
      const row = el('div', 'mk-acciones');
      for (const [si, label, cls] of [[true, L('Sí, se lo compré', 'Yes, I bought it'), 'mk-primario'], [false, 'No', '']]) {
        const x = el('button', 'mk-btn ' + cls, label); x.type = 'button';
        x.addEventListener('click', async () => { const r = await api('confirmar', { venta: c.venta, si }); if (r.error) return toast(r.error, 'error'); show('pendientes'); });
        row.appendChild(x);
      }
      box.appendChild(row); b.appendChild(box);
    }
    for (const o of d.opinar) {
      const box = el('div', 'mk-caja');
      box.appendChild(el('div', 'mk-texto', L(`¿Cómo te fue con ${o.otro ? o.otro.nombre : 'esa persona'} ${o.rol === 'vendedor' ? 'como comprador' : 'como vendedor'}? ("${o.titulo}")`, `How did it go with ${o.otro ? o.otro.nombre : 'that person'} ${o.rol === 'vendedor' ? 'as the buyer' : 'as the seller'}? ("${o.titulo}")`)));
      let pos = null;
      const row = el('div', 'mk-seg');
      for (const [v, l] of [[true, L('👍 Bien', '👍 Good')], [false, L('👎 Mal', '👎 Bad')]]) {
        const x = el('button', 'mk-seg-op', l); x.type = 'button';
        x.addEventListener('click', () => { pos = v; row.querySelectorAll('.mk-seg-op').forEach(y => y.classList.toggle('on', y === x)); err.textContent = ''; });
        row.appendChild(x);
      }
      const com = el('textarea'); com.rows = 2; com.maxLength = 300; com.placeholder = L('Comentario (opcional, lo ve todo el mundo)', 'Comment (optional, everyone can see it)');
      const err = el('div', 'mk-error');
      const send = el('button', 'mk-btn mk-primario', L('Enviar opinión', 'Send review')); send.type = 'button';
      send.addEventListener('click', async () => {
        if (pos === null) { err.textContent = L('Elegí 👍 o 👎.', 'Choose 👍 or 👎.'); return; }
        const r = await api('opinar', { venta: o.venta, positiva: pos, comentario: com.value });
        if (r.error) { err.textContent = r.error; return; }
        toast(L('¡Gracias por tu opinión!', 'Thank you for your review!'), 'success'); show('pendientes');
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
      if (isNew()) b.appendChild(el('span', 'puente-mk-nuevo', L('NUEVO!', 'NEW!')));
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
    // (al ir a un canal o a los mensajes directos se cierra: momento 'antes-de-cambiar', cv-base.js)
   const dmOcultos = new Set();
let dmBar = null, dmSeq = 0;; 
const quitarDmBar = () => { if (dmBar) { dmBar.remove(); dmBar = null; } };
async function revisarDm() {
quitarDmBar();
const code = app.currentChannel;
const ch = (app.channels || []).find(c => c && c.code === code);
if (!ch || !ch.is_dm || ch.is_group || ch.is_self_dm || !ch.dm_target || !ch.dm_target.id) return;
const my = ++dmSeq, target = ch.dm_target;
// Los mensajes directos van cifrados (el servidor no los puede leer): las publicaciones del Marketplace que se ven en
// la conversacion, de los enlaces ya descifrados en pantalla (/app?mercado=<id>, marketplace.<dominio>/?id=<id>)
const ids = new Set();
const box = byId('messages');
if (box) for (const a of box.querySelectorAll('a[href]')) {
let x; try { x = new URL(a.href, location.href); } catch { continue; }
const web = /^marketplace\./.test(x.hostname) || /\/marketplace\/?$/.test(x.pathname);
const id = web ? x.searchParams.get('id') : (x.origin === location.origin ? x.searchParams.get('mercado') : null);
if (id && /^\d{1,9}$/.test(id)) ids.add(id);
if (ids.size >= 20) break;
}
const d = await api(`dm?u=${encodeURIComponent(target.id)}&code=${encodeURIComponent(code)}${ids.size ? '&ids=' + [...ids].join(',') : ''}`);
if (my !== dmSeq || app.currentChannel !== code) return;
const it = ((d && d.items) || []).find(x => !dmOcultos.has(`${code}:${x.id}`));
if (!it) return;
const form = byId('message-form') || byId('message-input-container');
if (!form || !form.parentNode) return;
dmBar = el('div', 'mk-dm-bar');
const nombre = target.display_name || target.username || L('esta persona', 'this person');
const handle = target.username ? '@' + target.username : nombre;
dmBar.appendChild(el('span', 'mk-dm-bar-t', `🛒 ${it.titulo}`));
const b = el('button', 'mk-dm-bar-btn', L(`Marcar como vendido a ${handle}`, `Mark as sold to ${handle}`)); b.type = 'button';
b.addEventListener('click', async () => {
if (!(await cvConfirmar(L(`¿Marcar "${it.titulo}" como vendido a ${nombre}?`, `Mark "${it.titulo}" as sold to ${nombre}?`)))) return;
b.disabled = true;
const r = await api('vendido', { id: it.id, comprador: target.id });
if (r && r.error) { b.disabled = false; return toast(r.error, 'error'); }
toast(L(`Listo. Le avisamos a ${nombre} para que confirme la compra.`, `Done. We asked ${nombre} to confirm the purchase.`), 'success');
quitarDmBar();
});
const x = el('button', 'mk-dm-bar-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', L('Ocultar', 'Hide'));
x.addEventListener('click', () => { dmOcultos.add(`${code}:${it.id}`); quitarDmBar(); });
dmBar.append(b, x);
form.parentNode.insertBefore(dmBar, form);
}
cvAl('antes-de-cambiar', () => { close(); quitarDmBar(); });
// (otra vez un rato despues: los mensajes directos se descifran y se dibujan de a poco)
cvAl('cambio', (code, anterior, promesa) => { Promise.resolve(promesa).finally(() => { setTimeout(revisarDm, 350); setTimeout(() => { if (!dmBar && app.currentChannel === code) revisarDm(); }, 2500); }); });
app.socket.on('dm-opened', () => setTimeout(revisarDm, 450));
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
});
