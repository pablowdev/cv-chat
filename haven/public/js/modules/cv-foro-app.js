// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// El foro adentro de CV Chat: un boton debajo del Marketplace y los Juegos (en la columna de la izquierda)
// lo abre aca mismo, como esas dos paginas. Desde el 3/12/2026 es la web del foro de CV Chat (src/foroWeb.js: el
// feed, los temas como articulo, publicar y responder), la misma que en el navegador; el foro de la app (los foros
// de haven/public/js/modules/cv-foro.js) ya no se abre desde aca: se modera en el foro mismo. Las direcciones del
// foro (las del foro viejo tambien) y los enlaces a temas en los mensajes van aca. El foro se ve sin la barra de la web (barra.js lo reconoce por
// el nombre "cv-foro"); "Mensajes" del foro abre los mensajes directos de aca. En la misma ventana se ven
// la wiki, Full Fat Search y el resto de la web (los enlaces del foro, de la web y de los mensajes), y lo
// que en esas paginas lleva al chat se abre aca sin recargar: un canal o un mensaje, o #circulo-vicioso.
cvTemprano('foro', function () {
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
    + '#puente-foro-app .jg-head a:first-of-type{margin-left:auto}'
    + '#puente-foro-app iframe{flex:1 1 auto;width:100%;border:0;background:#1a191e}'
    + '#server-bar .puente-fo-btn:hover,#server-bar .puente-fo-btn.active{background:#5865f2;color:#fff;border-radius:16px}'
    + '#puente-rail .puente-fo-btn{color:#dbdee1}#puente-rail .puente-fo-btn.active{background:#5865f2;color:#fff}'
    // Con su icono propio: redondo y sin fondo, como el Marketplace y los Juegos
    + '.puente-fo-btn.con-icono,#server-bar .puente-fo-btn.con-icono,.puente-pc-dm.con-icono,#server-bar .puente-pc-dm.con-icono,.puente-rail-dm.con-icono{background:transparent!important;border-radius:50%!important;padding:0}'
    // Celular: sin la ✕ (se sale abriendo el menu de la izquierda, deslizando desde el borde: barra.js avisa "menu"), y
    // con el menu abierto el foro queda abajo de el (4/12)
    + '@media (max-width:768px){#puente-foro-app .jg-head .jg-icono{display:none}#puente-foro-app .jg-head .jg-titulo{padding-left:.5rem}}'
    + '#puente-foro-app.bajo-menu{z-index:99990!important}'
    // Sin la barra de arriba ("CV Foro" y "Abrir en el navegador"): en la PC ya no se veia y en el celular se saco (el
    // dueño, 5/12/2026). La seccion se marca en la barra de abajo; se sale con ella o con el menu de la izquierda
    + '#puente-foro-app>.jg-head{display:none!important}';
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
    document.documentElement.classList.remove('cvb-visor');
    const enForo = !!(window.app && window.app._foroSeccion);
    document.querySelectorAll('.puente-fo-btn').forEach(b => b.classList.toggle('active', enForo));
  }
  // ruta: del foro ("/node/123") o una direccion entera del foro o de la web. Desde el 3/12 a la noche el foro se ve
  // aca como en el navegador: la web del foro (el feed, los temas como articulo, publicar y responder; src/foroWeb.js).
  // El foro de la app (cv-foro.js) queda para moderar: "Moderar" arriba, solo para los administradores (moderar=true)
  function abrir(ruta, moderar) {
    // (en el celular, desde el menu de la izquierda abierto: la fila de CV Foro, un enlace del club. El menu se cierra y el
    // foro queda a la vista; antes se abria abajo del menu, sin poder verlo. El dueño, 17/12/2026)
    if (mobile() && menuAbierto()) { try { window.app._closeMobilePanels(); } catch { /* sigue */ } }
    let delForo = !ruta || (typeof ruta === 'string' && ruta.startsWith('/'));
    if (ruta && /^https:\/\//.test(ruta)) { try { delForo = new URL(ruta).origin === FORO; } catch { delForo = false; } }
    // Solo marca el foro como "visto" al entrar al feed (no al abrir un enlace directo a un tema puntual)
    const esFeed = !ruta || ruta === '/' || ruta === FORO || ruta === FORO + '/';
    if (delForo && esFeed) { try { localStorage.setItem('cv_foro_visto', String(Date.now())); document.dispatchEvent(new CustomEvent('cv-foro-visto')); } catch { /* sin almacenamiento */ } }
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
      // (moderar se hace en el foro mismo: "Moderar" prende los botones extra para los administradores, foroWeb.cliente.js)
      head.append(x, el('div', 'jg-titulo', 'Foro'));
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
  // El titulo (de la barra escondida y del marco) y si es la web o el foro: lo que se esta viendo (lo dice la pagina, barra.js)
  function titular(t, url) {
    if (!page) return;
    const tt = page.querySelector('.jg-titulo'), a = page.querySelector('.jg-head a'), m = page.querySelector('iframe');
    if (tt && t) tt.textContent = t;
    if (m && t) m.title = t;
    if (a && url) a.href = url;
    if (url) page.dataset.web = url.startsWith(FORO) ? '' : '1';
  }
  // "Compartir en CV Chat" (el menu de compartir del foro): el enlace queda escrito en el cuadro del canal que se esta
  // viendo, listo para mandar (como si se hubiera escrito: en la compu #puente-editor, en el celular #message-input).
  // Solo enlaces de las paginas del club
  const MK = 'https://marketplace.' + DOM;
  function delClub(texto) { try { const u = new URL(texto); return u.protocol === 'https:' && (nuestro(u.origin) || u.origin === MK) ? u.href : null; } catch { return null; } }
  function alCuadro(texto) {
    const pc = byId('puente-editor'), ta = byId('message-input');
    const destino = pc && pc.offsetParent !== null ? pc : ta;
    if (!destino) return false;
    destino.focus();
    const antes = destino === ta ? ta.value : destino.textContent;
    const pegar = (antes && !/\s$/.test(antes) ? ' ' : '') + texto + ' ';
    try { if (document.execCommand('insertText', false, pegar)) return true; } catch { /* abajo */ }
    if (destino === ta) { ta.value = antes + pegar; ta.dispatchEvent(new Event('input', { bubbles: true })); return true; }
    return false;
  }
  function compartirAca(texto) {
    const url = delClub(texto);
    if (!url) return;
    cerrar();
    try { if (document.getElementById('app-body')?.classList.contains('mobile-sidebar-open')) window.app._closeMobilePanels?.(); } catch { /* sigue */ }
    setTimeout(() => { if (!alCuadro(url)) { try { navigator.clipboard.writeText(url); window.app._showToast('Enlace copiado: pegalo en el canal', 'success'); } catch { /* nada */ } } }, 120);
  }
  // "Mandar mensaje" (el perfil unico, ?dm=<id>): la conversacion con esa persona, o la nueva si no habia
  function abrirDM(id) {
    const app = window.app;
    if (!app || !Number.isInteger(id) || id <= 0 || (app.user && app.user.id === id)) return false;
    cerrar();
    try { if (document.getElementById('app-body')?.classList.contains('mobile-sidebar-open')) app._closeMobilePanels?.(); } catch { /* sigue */ }
    const ya = (app.channels || []).find((c) => c && c.is_dm && c.dm_target && Number(c.dm_target.id) === id);
    if (ya) { app.switchChannel(ya.code); return true; }
    if (!app.socket) return false;
    app.socket.emit('start-dm', { targetUserId: id });
    return true;
  }
  // Lo que lleva al chat: un canal o un mensaje (los enlaces de siempre); si no, #círculo-vicioso
  function alChat(url) {
    cerrar();
    const app = window.app;
    if (!app) return;
    let u = null; try { u = new URL(url); } catch { /* el canal de siempre */ }
    if (u && u.origin === location.origin && /^\/app/.test(u.pathname) && u.searchParams.get('dm') && abrirDM(Number(u.searchParams.get('dm')))) return;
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
  // El boton atras (cv-celu-atras.js): primero le pregunta a la pagina del marco (barra.js), que cierra lo que tenga
  // abierto (el editor grande, la lista de me gusta...) o vuelve a su pagina anterior (de un tema al feed). Si no tiene
  // nada, o no contesta enseguida (todavia cargando), siNada(): el chat cierra el foro. Antes lo cerraba de una, y con
  // la app 1.1.3 atras desde el cuadro de responder o el editor llevaba a los canales (el dueño, 6/12/2026)
  let origenMarco = FORO, nAtras = 0;
  const atrasEsperando = new Map(); // n -> { nada, t }
  function atras(siNada) {
    const nada = () => { if (typeof siNada === 'function') siNada(); else cerrar(); };
    const f = page && page.querySelector('iframe');
    if (!abierto() || !f || !f.contentWindow) { nada(); return; }
    const n = ++nAtras;
    atrasEsperando.set(n, { nada, t: setTimeout(() => { if (atrasEsperando.delete(n)) nada(); }, 900) });
    try { f.contentWindow.postMessage({ cv: 'atras', n }, origenMarco); } catch { const p = atrasEsperando.get(n); if (p) { clearTimeout(p.t); atrasEsperando.delete(n); } nada(); }
  }
  function atrasListo(d) {
    const p = atrasEsperando.get(d.n);
    if (!p) return;
    clearTimeout(p.t); atrasEsperando.delete(d.n);
    if (!d.hecho) p.nada();
  }
  window.puenteForo = { abierto, abrir, cerrar, atras, puedeCitar, citar, enSeccion: () => !!(window.app && window.app._foroSeccion) };

  // Un mensaje muy largo: un cartel arriba del cuadro sugiere escribirlo en el foro (el dueño, 4/12/2026: "quiero que
  // cuando alguien esté escribiendo algo muy largo en cv chat, le aparezca un cartel sugiriendo escribirlo en el
  // foro"). Desde 700 letras, en los canales comunes (no en los mensajes directos ni en el foro) y con cuenta (los
  // invitados no publican en el foro). "Pasarlo al foro" abre el editor grande del foro con lo escrito: el foro se lo
  // pide al chat por mensaje ('quiero-texto' / 'texto', nada por la direccion) y, cuando ya lo guardo como borrador,
  // avisa ('texto-guardado'): recien ahi se borra del cuadro del chat. La ✕ lo esconde hasta que el cuadro quede
  // vacio o se cambie de canal
  const LARGO = 700, TOPE = 2000;
  let paraElForo = null, cartelCerrado = false, tCartel = null;
  function enCanalComun() {
    const app = window.app;
    if (window.name === 'cv-ventana' || !app || !app.user || app.user.isGuest) return false;
    const ch = (app.channels || []).find(c => c && c.code === app.currentChannel);
    return !!(ch && !ch.is_dm && !ch.is_group && !ch.is_forum);
  }
  function cartel() {
    let c = byId('puente-largo');
    if (c) return c;
    const area = byId('message-input-area');
    if (!area || !area.parentNode) return null;
    c = el('div'); c.id = 'puente-largo'; c.hidden = true; c.setAttribute('role', 'status');
    const ir = el('button', 'pl-ir', 'Pasarlo al foro'); ir.type = 'button';
    ir.addEventListener('click', pasarAlForo);
    const x = el('button', 'pl-x', '×'); x.type = 'button'; x.title = 'Ahora no'; x.setAttribute('aria-label', 'Cerrar el aviso');
    x.addEventListener('click', () => { cartelCerrado = true; revisarLargo(); });
    c.append(el('span', 'pl-texto'), ir, x);
    area.parentNode.insertBefore(c, area);
    return c;
  }
  function revisarLargo() {
    const ta = byId('message-input');
    const n = ta ? String(ta.value || '').trim().length : 0;
    if (!n) cartelCerrado = false;
    const ver = n >= LARGO && !cartelCerrado && enCanalComun();
    const c = ver ? cartel() : byId('puente-largo');
    if (c) {
      if (ver) c.querySelector('.pl-texto').textContent = n >= TOPE - 100
        ? '✍️ Un mensaje del chat llega hasta 2.000 letras. En el foro entra completo, queda como artículo con su link y da CV Coins.'
        : '✍️ Está quedando largo. En el foro entra completo, queda como artículo con su link y da CV Coins.';
      c.hidden = !ver;
    }
    // (mientras se ve, por si el cuadro se vacia sin avisar: al mandar el mensaje)
    if (ver && !tCartel) tCartel = setInterval(revisarLargo, 1000);
    else if (!ver && tCartel) { clearInterval(tCartel); tCartel = null; }
  }
  function pasarAlForo() {
    const ta = byId('message-input');
    const t = ta ? String(ta.value || '') : '';
    if (!t.trim()) return;
    paraElForo = t;
    abrir('/?crear=1&texto=1');
  }
  // El foro ya lo tiene, guardado como borrador: se borra del cuadro (si no cambio mientras tanto)
  function textoEnElForo() {
    const ta = byId('message-input');
    if (ta && paraElForo != null && ta.value === paraElForo) {
      ta.value = '';
      try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch { /* nada */ }
    }
    paraElForo = null;
    revisarLargo();
  }
  // (en la PC se escribe en #puente-editor, que pasa lo escrito a #message-input: se mira despues)
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t && (t.id === 'message-input' || t.id === 'puente-editor')) setTimeout(revisarLargo, 0);
  }, true);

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
    // (cambiar de canal lo cierra: momento 'antes-de-cambiar', cv-base.js; antes, si la app no estaba, no se enganchaba)
    cvAl('antes-de-cambiar', () => { cerrar(); });
    // (otro canal: el cartel de los mensajes largos se vuelve a mirar con lo que quede en el cuadro)
    cvAl('antes-de-cambiar', () => { cartelCerrado = false; setTimeout(revisarLargo, 400); });
    // El foro (o la web) pide abrir los mensajes directos (su "Mensajes"), el Marketplace (el de aca) o el
    // chat, y dice que pagina se esta viendo
    window.addEventListener('message', (e) => {
      if (!nuestro(e.origin) || !e.data || !page || e.source !== page.querySelector('iframe')?.contentWindow) return;
      // (las fotos de una publicacion en grande: en toda la pantalla, sin la barra de abajo; barra.css cvb-visor)
      if (e.data.cv === 'visor') { document.documentElement.classList.toggle('cvb-visor', !!e.data.abierto && abierto()); return; }
      if (e.data.cv === 'donde') { document.documentElement.classList.remove('cvb-visor'); origenMarco = e.origin; titular(String(e.data.titulo || '').slice(0, 40), typeof e.data.url === 'string' && /^https:\/\//.test(e.data.url) ? e.data.url : null); return; }
      if (e.data.cv === 'atras-listo') { atrasListo(e.data); return; }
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
      // "Pasarlo al foro" (el cartel de los mensajes largos): el foro pide lo escrito y avisa cuando ya lo guardo
      if (e.data.cv === 'quiero-texto') { if (e.origin === FORO && paraElForo != null) e.source.postMessage({ cv: 'texto', texto: paraElForo }, FORO); return; }
      if (e.data.cv === 'texto-guardado') { if (e.origin === FORO) textoEnElForo(); return; }
      if (e.data.cv === 'compartir') { compartirAca(String(e.data.texto || '').slice(0, 600)); return; }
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
    // /app?compartir=<enlace del club> (Compartir en CV Chat, desde el foro en el navegador): el enlace en el cuadro
    const q = new URLSearchParams(location.search);
    // /app?dm=<id> ("Mandar mensaje" de un perfil, en el navegador): la conversacion, apenas estan los canales
    if (q.has('dm')) {
      const id = Number(q.get('dm'));
      try { const u = new URL(location.href); u.searchParams.delete('dm'); history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash); } catch { /* queda */ }
      const ir = (n) => { const app = window.app; if (app && app.socket && Array.isArray(app.channels) && app.channels.length) abrirDM(id); else if (n < 40) setTimeout(() => ir(n + 1), 500); };
      setTimeout(() => ir(0), 1200);
    }
    if (q.has('compartir')) {
      const texto = q.get('compartir');
      try { const u = new URL(location.href); u.searchParams.delete('compartir'); history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash); } catch { /* queda */ }
      const ir = (n) => { const app = window.app; if (app && app.currentChannel && (byId('puente-editor') || byId('message-input'))) compartirAca(texto); else if (n < 40) setTimeout(() => ir(n + 1), 500); };
      setTimeout(() => ir(0), 1200);
    }
    // /app?foro (o ?foro=/node/123): abre el foro aca (el de CV Chat apenas llegan los canales)
    if (q.has('foro')) {
      const r = q.get('foro');
      const ir = (n) => { if (document.getElementById('server-bar') || n > 20) abrir(r && r.startsWith('/') ? r : '/'); else setTimeout(() => ir(n + 1), 500); };
      setTimeout(() => ir(0), 1500);
    }
  })();
});

// Crear un canal desde su categoria, como en Discord: un "+" al lado del nombre de la categoria (solo para
// administradores), que pide el nombre y si es privado, y lo crea ya adentro de esa categoria.
cvTemprano('crear-canal-categoria', function () {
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
});

// El "+" de los mensajes directos (y de la ventanita de la web y del foro): con una persona abre el
// mensaje directo con ella; con dos o mas, el grupo (lo de Haven). Haven pedia minimo dos.
// La ventana (y la de "Agregar personas" a un grupo) con el aspecto del club: lo pidio el dueño el 9/12/2026 ("tiene un
// estilo medio feo que no concuerda con el aspecto visual del resto de la app"). La ✕ arriba, la ayuda debajo del titulo,
// el buscador con su lupa, cada persona con su foto (y su usuario, si se ve con otro nombre) y la casilla a la derecha,
// el nombre del grupo debajo de la lista y el boton rosa (cv-chat.css, .cv-gp). Quienes estan elegidos y como se arma el
// grupo siguen siendo lo de Haven.
cvTemprano('mas-mensajes-directos', function () {
  const AYUDA_UNO = 'Elegí a una persona para mandarle un mensaje directo (cifrado), o a varias para armar un grupo.';
  const AYUDA_GRUPO = 'Los grupos van cifrados. Cada persona recibe una invitación y entra cuando la acepta.';
  // (la primera letra que se ve, aunque sea un emoji)
  const inicial = (s) => (Array.from(String(s || '').trim())[0] || '?').toUpperCase();

  function vestir(app, modal) {
    const caja = modal.querySelector('.group-picker');
    if (!caja || caja.classList.contains('cv-gp')) return;
    caja.classList.add('cv-gp');
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'cv-gp-x';
    x.title = 'Cerrar';
    x.setAttribute('aria-label', 'Cerrar');
    x.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
    x.addEventListener('click', () => modal.remove());
    caja.appendChild(x);
    // (la ayuda de sumar gente a un grupo, groups.add_people_hint, la pone app-groups.js desde el 18/12/2026)
    const bus = caja.querySelector('.gp-search');
    if (bus) bus.setAttribute('aria-label', bus.placeholder || 'Buscar personas');
    // Las fotos: la lista de miembros (la misma que usa Haven para armar la lista) y los mensajes directos
    const lista = caja.querySelector('.gp-list');
    if (!lista) return;
    const caras = new Map(); // el nombre que se ve -> { id, avatar, usuario }
    const visto = (id, nombre) => (typeof app._getNickname === 'function' ? app._getNickname(id, nombre) : nombre);
    const pintar = () => {
      for (const row of lista.querySelectorAll('.gp-row')) {
        let cara = row.querySelector('.cv-gp-cara');
        if (!cara) {
          const nom = row.querySelector('input ~ span');
          row.dataset.nombre = nom ? nom.textContent : '';
          if (nom) nom.classList.add('cv-gp-nombre');
          cara = document.createElement('span');
          cara.className = 'cv-gp-cara';
          cara.setAttribute('aria-hidden', 'true');
          cara.textContent = inicial(row.dataset.nombre);
          row.insertBefore(cara, row.firstChild);
        }
        const p = caras.get(row.dataset.nombre);
        if (!p || row.dataset.uid) continue;
        row.dataset.uid = String(p.id);
        if (p.avatar) { const i = document.createElement('img'); i.src = p.avatar; i.alt = ''; i.loading = 'lazy'; i.decoding = 'async'; cara.textContent = ''; cara.appendChild(i); }
        const nom = row.querySelector('.cv-gp-nombre');
        if (nom && p.usuario && p.usuario.toLowerCase() !== row.dataset.nombre.toLowerCase()) {
          const u = document.createElement('span');
          u.className = 'cv-gp-usuario';
          u.textContent = p.usuario;
          nom.after(u);
        }
      }
    };
    // (Haven vuelve a armar las filas con cada letra del buscador)
    new MutationObserver(pintar).observe(lista, { childList: true });
    pintar();
    const home = (app.channels || []).find(c => c.code === app.currentChannel && !c.is_dm) || (app.channels || []).find(c => !c.is_dm);
    try {
      app.socket.emit('get-all-members', home ? { channelCode: home.code } : {}, (d) => {
        for (const u of (d && d.members) || []) {
          const k = visto(u.id, u.displayName || u.username);
          if (!caras.has(k)) caras.set(k, { id: u.id, avatar: u.avatar || null, usuario: u.username });
        }
        for (const ch of app.channels || []) {
          const tg = ch && ch.is_dm && !ch.is_group && ch.dm_target;
          if (!tg || !tg.id) continue;
          const k = visto(tg.id, tg.username);
          if (!caras.has(k)) caras.set(k, { id: tg.id, avatar: tg.avatar || null, usuario: tg.username });
        }
        if (modal.isConnected) pintar();
      });
    } catch { /* sin fotos: quedan las iniciales */ }
  }

  let t = 0;
  (function esperar() {
    const app = window.app;
    if (!app || !app.socket || typeof app._openGroupPicker !== 'function') { if (++t < 120) setTimeout(esperar, 1000); return; }
    // (momento '_openGroupPicker:listo', cv-base.js)
    cvAl('_openGroupPicker:listo', function (r, opts) {
      const modal = document.getElementById('group-picker-modal');
      if (!modal) return;
      const sumar = !!(opts && opts.code);
      try { vestir(app, modal); } catch { /* queda como estaba */ }
      if (sumar) return; // sumar gente a un grupo: como siempre
      const q = (sel) => modal.querySelector(sel);
      const nombre = q('.gp-name'), hint = q('.gp-hint'), viejo = q('.gp-go');
      if (!viejo) return;
      // (el titulo "Nuevo mensaje", groups.new_message, y el texto del nombre del grupo vienen de app-groups.js y es.json
      // desde el 18/12/2026; antes se ponian aca)
      // el boton propio: el de Haven tiene sus manejadores (exige dos)
      const go = viejo.cloneNode(true); viejo.replaceWith(go);
      const marcados = () => [...modal.querySelectorAll('.gp-list input[type=checkbox]:checked')];
      const pintar = () => {
        const n = marcados().length;
        go.disabled = n < 1 || n > 49;
        go.textContent = n <= 1 ? 'Abrir mensaje' : 'Crear grupo';
        if (nombre) nombre.style.display = n >= 2 ? '' : 'none';
        if (hint) hint.textContent = n >= 2 ? AYUDA_GRUPO : AYUDA_UNO;
      };
      // despues del de Haven (que va en cada casilla): los cambios llegan aca por burbujeo
      q('.gp-list').addEventListener('change', pintar);
      q('.gp-search').addEventListener('input', () => setTimeout(pintar, 0));
      go.addEventListener('click', () => {
        const ids = marcados().map(b => b.closest('.gp-row')).filter(Boolean);
        const n = ids.length;
        if (n < 1) return;
        if (n === 1) {
          // el id: la lista de Haven no lo guarda en la fila (vestir lo anota cuando llega la lista de miembros); si
          // no, se busca por el nombre
          const uid = Number(ids[0].dataset.uid || 0);
          const nom = ids[0].dataset.nombre || ((ids[0].querySelector('input ~ span') || {}).textContent || '');
          const abrir = (id, quien) => { app.socket.emit('start-dm', { targetUserId: id }); if (app._showToast) app._showToast('Abriendo el mensaje con ' + quien, 'info'); };
          if (uid > 0) abrir(uid, nom);
          else app._groupCandidates().then((ps) => { const p = ps.find(x => x.username === nom); if (p) abrir(p.id, p.username); });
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
    });
  })();
});

// Arriba de cada canal y mensaje directo, sin la fila de iconos de Haven (mensajes fijados, archivos, hilos,
// cifrado, codigo del canal, mover mensajes)
cvTemprano('sin-iconos-arriba', function () {
  const st = document.createElement('style');
  st.textContent = '#header-actions-box{display:none!important}';
  document.head.appendChild(st);
});

// Imagenes y vistas previas como en Discord (puente-imagenes-discord):
//  - El menu del clic derecho en una imagen, con el mismo aspecto que el de los mensajes (texto a la
//    izquierda, icono a la derecha, separadores) y "Copiar enlace de la imagen".
//  - En la imagen abierta, arriba a la derecha: acercar, reenviar, mas
//    opciones y cerrar.
//  - Al pasar el mouse por la vista previa de un enlace, una ✕ para quitarla (solo quien escribio el
//    mensaje, o un admin): queda el enlace solo, para todos (embeds.js), y tambien en Discord.
cvTemprano('imagenes-discord', function () {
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
    // (la pegatina con la carita: se dibuja con lineas, va entera)
    pegatina: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M20 13.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7.5L20 13.5Z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M13.5 20v-4.5a2 2 0 0 1 2-2H20"/><circle cx="9.3" cy="10" r="1.15" fill="currentColor"/><circle cx="14.7" cy="10" r="1.15" fill="currentColor"/><path d="M9 13.3c.9.8 1.9 1.1 3 1.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    cerrar: 'M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z',
  };
  const toast = (t, k) => { try { window.app && window.app._showToast && window.app._showToast(t, k || 'info'); } catch { /* sin aviso */ } };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const absoluta = (src) => { try { const u = new URL(src, location.href); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } };
  const copiar = (t) => (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t) : Promise.reject(new Error('sin portapapeles')));

  // ── El menu de la imagen ──
  const ITEMS = {
    view: ['Ver imagen', I.ver, 0], 'puente-abrir-img': ['Abrir imagen', I.abrir, 0],
    copy: ['Copiar imagen', I.imagen, 1], save: ['Guardar imagen', I.guardar, 1], 'cv-pegatina': ['Convertir en pegatina', I.pegatina, 1],
    'puente-copiar-enlace': ['Copiar enlace de la imagen', I.enlace, 2],
    'edit-tags': ['Editar etiquetas', I.etiqueta, 3], hide: ['Ocultar imagen', I.ocultar, 3],
  };
  // En el celular, el menu es una hoja como la del menu de un mensaje (cv-toques.js): sube desde abajo, con la rayita,
  // los iconos a la izquierda y "Ocultar imagen" aparte, al final. El menucito flotante "se ve muy de haven" (el dueño,
  // 18/12/2026, con fotos de la imagen abierta: el boton ⋯ y mantenerla apretada). En la compu sigue el de siempre.
  // (el de una foto de un mensaje ya va adentro de la hoja del mensaje: ahi el menu llega escondido y no se toca)
  const EMOJI = { view: '🔍', 'puente-abrir-img': '🖼️', copy: '📋', save: '💾', 'cv-pegatina': '✨', 'puente-copiar-enlace': '🔗', 'edit-tags': '🏷️', hide: '🙈' };
  const enHoja = (menu) => matchMedia('(pointer: coarse)').matches && menu.style.display !== 'none';
  function hoja(app, menu, botones) {
    menu.classList.add('cv-img-hoja');
    menu.classList.remove('puente-pc-msgmenu');
    menu.style.left = ''; menu.style.top = '';
    menu.appendChild(el('div', 'puente-sheet-handle'));
    for (const lista of [botones.filter((b) => !b.classList.contains('danger')), botones.filter((b) => b.classList.contains('danger'))]) {
      if (!lista.length) continue;
      const g = el('div', 'puente-sheet-group');
      lista.forEach((b) => g.appendChild(b));
      menu.appendChild(g);
    }
    if (!document.getElementById('cv-img-hoja-fondo')) { const f = el('div'); f.id = 'cv-img-hoja-fondo'; document.body.appendChild(f); }
    // (tocar el fondo cierra: Haven cierra su menu con cualquier toque afuera; cuando el menu se va, el fondo tambien)
    const vigia = new MutationObserver(() => { if (!menu.isConnected) { vigia.disconnect(); document.getElementById('cv-img-hoja-fondo')?.remove(); } });
    vigia.observe(document.body, { childList: true });
    if (typeof window.sheetDrag === 'function') window.sheetDrag(menu, { close: () => app._hideImageContextMenu() });
  }
  function arreglarMenu(app, src) {
    const menu = document.getElementById('image-context-menu');
    if (!menu || menu.classList.contains('puente-img-menu')) return;
    menu.classList.add('puente-img-menu', 'puente-pc-msgmenu');
    const by = new Map([...menu.querySelectorAll('button[data-action]')].map(b => [b.dataset.action, b]));
    const url = absoluta(src);
    if (url) {
      const b = el('button'); b.type = 'button'; b.dataset.action = 'puente-copiar-enlace';
      b.addEventListener('click', (e) => { e.stopPropagation(); app._hideImageContextMenu(); copiar(url).then(() => toast('Enlace copiado', 'success'), () => cvCopiarAMano(url)); });
      by.set('puente-copiar-enlace', b);
    }
    // "Convertir en pegatina", como en WhatsApp (cv-pegatinas.js; el dueño lo aprobo con fotos el 6/12/2026): con cuenta, no invitados
    if (window.cvPegatinas && window.cvPegatinas.puede()) {
      const b = el('button'); b.type = 'button'; b.dataset.action = 'cv-pegatina';
      b.addEventListener('click', (e) => { e.stopPropagation(); app._hideImageContextMenu(); window.cvPegatinas.desdeImagen(src); });
      by.set('cv-pegatina', b);
    }
    // (sin "Abrir en el navegador": el dueño no lo quiere en ningun lado, 5/12/2026)
    const abrirB = by.get('open');
    if (abrirB) { abrirB.remove(); by.delete('open'); }
    const grupos = [[], [], [], []];
    const comoHoja = enHoja(menu);
    for (const [a, b] of by) {
      const it = ITEMS[a] || [null, I.imagen, 3];
      const nombre = it[0] || b.textContent.replace(/^\s*[^\p{L}\p{N}\s]+\s*/u, '').trim();
      b.textContent = '';
      b.classList.add('channel-ctx-item', 'puente-mm-item');
      if (a === 'hide') b.classList.add('danger');
      if (comoHoja) b.append(el('span', 'puente-sheet-icon', EMOJI[a] || '🖼️'), el('span', 'puente-mm-label', nombre));
      else {
        b.append(el('span', 'puente-mm-label', nombre));
        const ic = el('span', 'puente-mm-icon'); ic.innerHTML = it[1].charAt(0) === '<' ? it[1] : svg(it[1]); b.appendChild(ic);
      }
      grupos[it[2]].push(b);
    }
    menu.textContent = '';
    if (comoHoja) { hoja(app, menu, grupos.flat()); return; }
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
    const mas = boton(I.mas, 'Más', (e, x) => {
      const r = x.getBoundingClientRect();
      app._showImageContextMenu({ clientX: r.left, clientY: r.bottom + 6, preventDefault() {}, stopPropagation() {} }, img.src, {});
    });
    const cerrar = boton(I.cerrar, 'Cerrar', () => app._closeLightbox());
    cerrar.classList.add('puente-lb-cerrar');
    const grupo = el('div', 'puente-lb-grupo'); grupo.append(zoom, reenviar, mas);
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
    // (momento '_showImageContextMenu:listo', cv-base.js)
    cvAl('_showImageContextMenu:listo', function (r, e, src) { try { arreglarMenu(this, src); } catch (err) { console.warn('[puente] menu de imagen:', err); } });
    barra(app);
    if (!matchMedia('(pointer: coarse)').matches) {
      document.addEventListener('mouseover', (e) => {
        const m = e.target instanceof Element && e.target.closest('#messages [data-msg-id], #thread-messages [data-msg-id]');
        if (m && m.querySelector('.puente-embeds, .link-preview, .puente-cotiza')) ponerX(app, m);
      });
    }
  })();
});
