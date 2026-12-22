// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Boton "atras" del celular:
//  1. si hay algo abierto encima (menu de un mensaje, perfil, emojis/GIFs, una
//     imagen, una ventana, el panel de miembros...), lo cierra;
//  2. si estas en un hilo, vuelve al canal;
//  3. en una conversacion privada, abre la lista de mensajes directos; desde esa lista, los canales de CV Chat (con el
//     menu de la izquierda abierto);
//  4. en un canal abre el menu de canales, y con el menu abierto lo cierra y queda el canal. En la app de Android atras
//     nunca la cierra (el dueño, 6/12/2026: "es mejor que el boton atras nunca la cierre"); en el navegador, desde el
//     menu de canales sale de la pagina (el navegador no deja atrapar el boton atras).
// En la app instalada (y en el navegador) el boton atras es el historial: se
// deja una entrada "de mas" mientras haya algo que deshacer y se la usa al
// apretar atras. Con la app nativa de Haven (Capacitor) se engancha su manejo.
cvTemprano('atras-celu', function () {
  const mobile = () => matchMedia('(max-width: 768px)').matches;
  const shown = (el) => !!(el && el.isConnected && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length);
  const byId = (id) => document.getElementById(id);
  const body = () => byId('app-body');
  const drawerOpen = () => !!(body() && body().classList.contains('mobile-sidebar-open'));
  const rightOpen = () => !!(body() && body().classList.contains('mobile-right-open'));
  // Al cerrar del todo el foro, Juegos o el Marketplace (se abren desde el panel de canales): de vuelta ahi
  const alCanales = () => { if (mobile() && !drawerOpen()) byId('mobile-menu-btn')?.click(); };

  // Lo que se puede cerrar, de lo mas "arriba" a lo mas "abajo": [esta abierto, cerrarlo]
  // (una ventana con su ✕ o su "Cancelar": atras es como tocarlo; si no esta el boton, se saca)
  const conBoton = (raiz, boton) => [() => document.querySelector(raiz), () => { const r = document.querySelector(raiz); const b = r && r.querySelector(boton); if (b) b.click(); else if (r) r.remove(); }];
  const LAYERS = [
    [() => byId('puente-medalla-globo'), () => byId('puente-medalla-globo').remove()],
    // la hoja "Agregar al club" y "Todavía no podés" (cv-pegatinas.js), encima de la imagen abierta y del selector
    [() => !!(window.cvPegatinas && window.cvPegatinas.abierta()), () => window.cvPegatinas.cerrar()],
    // el menu de una imagen (en el celular, la hoja de abajo: cv-foro-app.js), encima de la imagen abierta
    // "Funciones del canal" (la hoja encima del menu del canal) y el menu del canal (mantener apretado un canal)
    [() => shown(byId('channel-functions-panel')), () => { byId('channel-functions-panel').style.display = 'none'; }],
    [() => shown(byId('channel-ctx-menu')), (app) => { if (app._closeChannelCtxMenu) app._closeChannelCtxMenu(); else byId('channel-ctx-menu').style.display = 'none'; }],
    [() => shown(byId('image-context-menu')), (app) => { if (app._hideImageContextMenu) app._hideImageContextMenu(); else byId('image-context-menu').remove(); }],
    // Lo que se abre encima de todo y atras no cerraba con la app 1.1.3 (el dueño, 6/12/2026: "en toda la app que tenga
    // sentido"): la hoja "Más", el buscador y los menus de la barra (barra.js), y las ventanas de abajo
    [() => !!(window.cvBarra && typeof window.cvBarra.abierto === 'function' && window.cvBarra.abierto()), () => window.cvBarra.atras()],
    conBoton('#puente-denunciar', '.puente-den-no'), // denunciar un mensaje
    conBoton('#puente-ver-reacciones', '.puente-vr-close'), // las reacciones de un mensaje (la ventana grande)
    [() => document.querySelector('.pop-fondo'), () => document.querySelector('.pop-fondo').click()], // mandar mi opinion (tocar el fondo la cierra)
    conBoton('#puente-campana-panel', '.pc-cerrar'), // la campanita
    conBoton('.puente-monedas-panel', '.pc-cerrar'), // tus CV Coins
    [() => byId('puente-react-picker') || byId('puente-react-backdrop'), () => { byId('puente-react-picker')?.remove(); byId('puente-react-backdrop')?.remove(); }], // elegir una reaccion
    [() => window.puenteForoBuscar && window.puenteForoBuscar.abierto(), () => window.puenteForoBuscar.cerrar()],
    conBoton('#puente-guardados', '.pm-cerrar'), // Guardados
    conBoton('#puente-actividad', '.pm-cerrar'), // Actividad
    [() => document.querySelector('.puente-hoja-fondo'), () => window.puenteClub && window.puenteClub.cerrar()], // la Guia, El club hoy
    [() => byId('puente-sumar-foro'), () => byId('puente-sumar-foro').remove()], // sumar la cuenta del foro viejo (cv-configuracion.js)
    [() => byId('puente-who-sheet'), () => { byId('puente-who-sheet')?.remove(); byId('puente-who-backdrop')?.remove(); }], // quien reacciono
    [() => shown(byId('image-lightbox')), (app) => app._closeLightbox ? app._closeLightbox() : (byId('image-lightbox').style.display = 'none')],
    [() => byId('puente-tema-hoja'), () => { byId('puente-tema-hoja')?.remove(); byId('puente-tema-fondo')?.remove(); }],
    [() => byId('puente-solicitudes-caja'), () => byId('puente-solicitudes-caja').remove()], // solicitudes de mensajes (cv-final.js)
    [() => byId('puente-perfil-capa'), () => byId('puente-perfil-capa').remove()],
    [() => byId('puente-invitar-capa'), () => byId('puente-invitar-capa').remove()],
    [() => byId('puente-historia-capa'), () => byId('puente-historia-capa').remove()],
    [() => byId('puente-vincular-capa'), () => byId('puente-vincular-capa').querySelector('.pv-luego')?.click()],
    [() => window.puenteAdjuntar && window.puenteAdjuntar.abierto(), () => window.puenteAdjuntar.cerrar()],
    [() => window.puenteAjustes && window.puenteAjustes.enDetalle(), () => window.puenteAjustes.volver()], // configuracion: de una categoria a la lista
    [() => [...document.querySelectorAll('.modal-overlay')].find(shown), () => { const m = [...document.querySelectorAll('.modal-overlay')].find(shown); if (m) m.style.display = 'none'; }],
    // Si el panel izquierdo está abierto encima de Foro, Juegos o Market, "atrás" cierra el panel (o vuelve de DMs a canales) sin cerrar la pantalla de atrás
    [() => drawerOpen() && ((window.puenteJuegos && window.puenteJuegos.abierto()) || (window.puenteMercado && window.puenteMercado.abierto()) || (window.puenteForo && window.puenteForo.abierto())), (app) => {
      if (enDms() && typeof window.puenteVolverACanales === 'function') { window.puenteVolverACanales(); return; }
      if (app._closeMobilePanels) app._closeMobilePanels();
    }],
    [() => window.puenteJuegos && window.puenteJuegos.abierto() && !shown(byId('profile-popup')), () => { window.puenteJuegos.atras(); if (!window.puenteJuegos.abierto()) alCanales(); }],
    [() => window.puenteMercado && window.puenteMercado.abierto() && !shown(byId('profile-popup')) && !shown(byId('image-lightbox')), () => { window.puenteMercado.atras(); if (!window.puenteMercado.abierto()) alCanales(); }],
    // (el foro: primero lo de su pagina, que cierra lo que tenga abierto o vuelve a su pagina anterior; si no queda
    // nada, se cierra y quedan los canales. cv-foro-app.js)
    [() => window.puenteForo && window.puenteForo.abierto() && !shown(byId('profile-popup')), () => {
      const salir = () => { window.puenteForo.cerrar(); alCanales(); };
      if (typeof window.puenteForo.atras === 'function') window.puenteForo.atras(salir); else salir();
    }],
    [() => window.puenteLupa && window.puenteLupa.abierta() && !shown(byId('profile-popup')), () => window.puenteLupa.cerrar()],
    [() => shown(byId('message-context-menu')), (app) => app._hideMessageContextMenu && app._hideMessageContextMenu()],
    [() => shown(byId('user-context-menu')), (app) => app._hideUserContextMenu && app._hideUserContextMenu()],
    [() => shown(byId('profile-popup')), (app) => app._closeProfilePopup && app._closeProfilePopup()],
    // (las hojas de GIFs y de emojis del celular: se reconocen tambien por su fondo oscuro, y si Haven no las
    // cierra del todo, se esconden igual; si no, atras abria los canales y la hoja quedaba encima)
    [() => shown(byId('gif-picker')) || !!byId('puente-gif-backdrop'), (app) => {
      const g = byId('gif-picker');
      if (shown(g)) { if (app._closeGifPicker) app._closeGifPicker(); else g.style.display = 'none'; }
      if (shown(g)) g.style.display = 'none';
      byId('puente-gif-backdrop')?.remove();
    }],
    [() => shown(byId('emoji-picker')) || !!byId('puente-emoji-backdrop'), (app) => {
      const p = byId('emoji-picker');
      if (shown(p) && app._toggleEmojiPicker) app._toggleEmojiPicker();
      if (shown(p)) p.style.display = 'none';
      byId('puente-emoji-backdrop')?.remove();
    }],
    [() => shown(byId('search-panel')), () => { byId('search-panel').style.display = 'none'; }],
    [() => byId('puente-miembros'), () => byId('puente-miembros').querySelector('.pm-cerrar')?.click()],
    conBoton('#puente-gente', '.pm-cerrar'), // la lista de miembros para todos (cv-gente.js)
    [() => rightOpen(), (app) => app._closeMobilePanels && app._closeMobilePanels()],
    [() => shown(byId('thread-panel')) && !drawerOpen(), (app) => app._closeThread && app._closeThread()],
  ];
  // La pagina "Miembros" del celular maneja su propio atras (aviso.js, mas arriba)
  // (y Actividad y Guardados, que son del mismo tipo: cv-actividad.js)
  const membersPage = () => !!(byId('puente-miembros') || byId('puente-actividad') || byId('puente-guardados') || byId('puente-gente'));

  function topLayer() { for (const l of LAYERS) { try { if (l[0]()) return l; } catch { /* sigue */ } } return null; }

  // Los botones del costado del mouse, en la compu (app-nav-history.js): atras tambien cierra primero lo que haya encima.
  // Devuelve si habia algo; con soloVer no lo cierra. El hilo (el ultimo de LAYERS) no cuenta: es uno de los lugares por
  // los que se pasa, y volver de el es un paso como los demas
  window.cvCerrarEncima = function (soloVer) {
    const l = window.app && topLayer();
    if (!l || l === LAYERS[LAYERS.length - 1]) return false;
    if (!soloVer) { try { l[1](window.app); } catch (err) { console.warn('[puente] atras:', err); } }
    return true;
  };

  // El menu de la izquierda con los mensajes directos (cv-menu-celu.js)
  const enDms = () => { const sb = document.querySelector('[data-haven-region="navigation-sidebar"]'); return !!(sb && sb.classList.contains('puente-ver-dms')); };

  // La app de Android (desde la 1.1.0 un WebView propio: window.CVApp, "CVChatApp/" en el navegador)
  const enLaApp = !!window.CVApp || /CVChatApp\//.test(navigator.userAgent || '');
  // La app de Android desde la 1.1.3 (CVApp.atras): su boton atras le pregunta a la pagina (window.cvAppAtras, abajo)
  // antes de volver o salir (Lanzador.volver). Ahi no se usa el historial: el WebView saltea las entradas que la pagina
  // agrega sin un toque en el medio, y con el menu de canales cerrado atras no hacia nada (el dueño, 6/12/2026)
  const atrasNativo = !!(window.CVApp && window.CVApp.atras);

  // Un paso de "atras". Devuelve true si hizo algo (y la app no se tiene que cerrar).
  function step(app) {
    const l = topLayer();
    if (l) { try { l[1](app); } catch (err) { console.warn('[puente] atras:', err); } return true; }
    // Menu cerrado: se abre (en una conversacion privada, con la lista de mensajes directos; en un canal, con los canales)
    if (!drawerOpen()) { const b = byId('mobile-menu-btn'); if (b) { b.click(); return true; } return false; }
    // La lista de mensajes directos: cambia en el lugar a la lista de canales sin cerrar/reabrir el panel
    if (enDms()) {
      if (typeof window.puenteVolverACanales === 'function') { window.puenteVolverACanales(); return true; }
      const s = document.querySelector('#puente-rail .puente-rail-server'); if (s) { s.click(); return true; }
    }
    // El menu de canales: en la app se cierra y queda el canal (nunca se sale); en el navegador, sale de la pagina
    if (enLaApp && app._closeMobilePanels) { app._closeMobilePanels(); return true; }
    return false;
  }

  // Hay algo que deshacer con atras: en la app, siempre (nunca se cierra); en el navegador, salvo en el menu de canales
  const shouldArm = () => !atrasNativo && mobile() && (enLaApp || !!topLayer() || !drawerOpen() || enDms());
  const onBack = () => { const app = window.app; if (app && mobile()) step(app); setTimeout(arm, 0); };
  // El atras de la app (1.1.3+): true si se hizo algo, y en la app atras nunca la cierra: en el celular, un paso (step);
  // en pantallas anchas (el plegable abierto), cierra lo que haya encima y si no hay nada, no hace nada
  window.cvAppAtras = function () {
    const app = window.app;
    if (!app || !body() || typeof app.switchChannel !== 'function') return false;
    if (topLayer() || mobile()) { try { step(app); } catch (err) { console.warn('[puente] atras:', err); } }
    return true;
  };

  // La app de Android desde la 1.1.6 (Lanzador.guardarFoto): al irse, pregunta si lo que se ve es lo que va a aparecer
  // la proxima vez que se abra: un canal comun, el ultimo que se abrio (cv-ventana.js entra a ese), abajo de todo, sin
  // nada abierto encima, sin el menu y sin el teclado. Si es asi, guarda una foto de la pantalla y al abrirla de nuevo
  // la muestra mientras carga el chat, en vez del logo. Nunca un mensaje directo, un grupo, el foro, un invitado ni
  // nada abierto encima (19/12/2026)
  window.cvAppFotoOk = function () {
    try {
      const app = window.app;
      const html = document.documentElement;
      if (!app || !html.classList.contains('puente-listo') || html.classList.contains('puente-invitado')) return false;
      const code = app.currentChannel;
      const ch = code && (app.channels || []).find((c) => c && c.code === code);
      if (!ch || ch.is_dm || ch.is_group || ch.is_self_dm || ch.is_forum) return false;
      if (localStorage.getItem('puente_ultimo_canal') !== String(code)) return false;
      if (topLayer() || drawerOpen() || rightOpen() || enDms() || membersPage() || shown(byId('thread-panel'))) return false;
      const caja = byId('messages');
      if (!caja || caja.scrollHeight - caja.scrollTop - caja.clientHeight > 48) return false;
      const a = document.activeElement;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return false;
      const vv = window.visualViewport;
      if (vv && vv.height < window.innerHeight - 80) return false;
      return true;
    } catch { return false; }
  };

  // ── Android (Chrome y la app instalada): CloseWatcher ──
  // Es la forma de Chrome para el boton atras. Con el historial no alcanza: Chrome
  // saltea las entradas que una pagina agrega sin que la persona haya tocado nada,
  // asi que al abrir la app (con un chat ya abierto) atras la cerraba de una.
  // Un CloseWatcher si recibe ese primer atras; los siguientes se arman con cada
  // toque, como pide Chrome.
  // En la app de Android (desde la 1.1.0 un WebView propio: window.CVApp, "CVChatApp/" en el navegador) el boton atras
  // lo maneja la app, que vuelve en el historial de la pagina (WebView.goBack) o, si no hay, se cierra. El CloseWatcher
  // existe en el WebView pero nunca recibe ese atras: con el, la pagina no dejaba entradas y atras cerraba la app desde
  // cualquier pantalla (el dueño, 5/12/2026, desde la sala del Truco). Ahi va el historial (enLaApp, mas arriba)
  const hasWatcher = typeof window.CloseWatcher === 'function' && !enLaApp;
  let watcher = null;
  function armWatcher() {
    if (!shouldArm()) { if (watcher) { const w = watcher; watcher = null; w.onclose = null; try { w.destroy(); } catch { /* ya no estaba */ } } return; }
    if (watcher) return;
    try {
      const w = new CloseWatcher();
      w.onclose = () => { if (watcher === w) watcher = null; onBack(); };
      watcher = w;
    } catch { /* sin permiso para otro todavia: se arma con el proximo toque */ }
  }

  // ── Otros navegadores (y Safari con el gesto de volver): el historial ──
  let armed = false, desarmando = false;
  function armHistory() {
    // Ya no queda nada que deshacer (p. ej. se eligio un canal en el menu) y quedo la entrada de mas: se saca, asi el
    // proximo atras sale de la app de una (si no, ese atras no hacia nada)
    if (armed && !shouldArm() && !membersPage()) {
      armed = false; desarmando = true;
      try { history.back(); } catch { desarmando = false; }
      return;
    }
    if (armed || !shouldArm() || membersPage()) return;
    // Sin un toque antes, Chrome ignora la entrada: se espera al primero
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try { history.pushState({ puenteAtras: 1 }, ''); armed = true; } catch { /* sin historial */ }
  }
  if (!hasWatcher) {
    addEventListener('popstate', (e) => {
      if (desarmando) { desarmando = false; return; } // (la entrada de mas que se saco: armHistory)
      if (e.state && e.state.puenteAtras) return; // se cerro algo de mas arriba (p. ej. "Miembros"): seguimos armados
      if (!armed) return;
      armed = false;
      onBack();
    });
  }
  const arm = () => (hasWatcher ? armWatcher() : armHistory());

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || !body() || typeof app.switchChannel !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    // App nativa de Haven: su atras pasa por aca (sin historial)
    // (si hay algo que cerrar, se cierra y Haven no hace nada; si no, Haven: que la app se cierre. Momento
    // '_handleMobileBack', cv-base.js)
    cvAl('_handleMobileBack', function () { if (step(this)) return false; });
    // Armar cada vez que cambia algo (se abre o cierra un panel, una hoja, una ventana)
    let pending = false;
    const later = () => { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; arm(); }); };
    new MutationObserver(later).observe(body(), { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(later).observe(document.body, { childList: true, subtree: false, attributes: true, attributeFilter: ['style', 'class'] });
    // (lo que abre un toque puede tardar en aparecer: se vuelve a mirar, mientras dure el permiso del toque)
    const despues = () => { setTimeout(arm, 50); setTimeout(arm, 400); setTimeout(arm, 1500); };
    document.addEventListener('click', despues, true);
    document.addEventListener('pointerdown', despues, true);
    arm();
  })();
});

// Celular: en un hilo, deslizar hacia la derecha vuelve al canal (como en la app
// de Discord para iPhone, donde no hay boton atras). El hilo sigue al dedo; al
// soltar se cierra si se deslizo bastante o rapido, y si no vuelve a su lugar.
cvTemprano('hilo-deslizar', function () {
  const SKIP = 'input, textarea, select, [contenteditable="true"], video, audio, pre, table, .gif-picker, .emoji-picker, [role="slider"]';
  const LOCK_PX = 10, CLOSE_PX = 90, FLICK = 0.45;
  let g = null;
  const panel = () => document.getElementById('thread-panel');
  const sideways = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { if (n.scrollWidth > n.clientWidth + 2) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll') return true; } } return false; };

  document.addEventListener('touchstart', (e) => {
    g = null;
    const p = panel();
    if (e.touches.length !== 1 || window.innerWidth > 768 || !p || getComputedStyle(p).display === 'none') return;
    const t = e.target instanceof Element ? e.target : null;
    if (!t || !p.contains(t) || t.closest(SKIP) || sideways(t)) return;
    g = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), locked: false, dx: 0 };
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!g) return;
    const dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
    if (!g.locked) {
      if (Math.abs(dx) < LOCK_PX && Math.abs(dy) < LOCK_PX) return;
      if (Math.abs(dy) > Math.abs(dx) || dx < 0) { g = null; return; } // vertical o hacia la izquierda: no es esto
      g.locked = true;
      panel().style.transition = 'none';
    }
    g.dx = Math.max(0, dx);
    panel().style.transform = `translateX(${g.dx}px)`;
    if (e.cancelable) e.preventDefault();
  }, { passive: false });

  document.addEventListener('touchend', () => {
    if (!g || !g.locked) { g = null; return; }
    const p = panel(), speed = g.dx / Math.max(1, Date.now() - g.t);
    const close = g.dx > CLOSE_PX || speed > FLICK;
    g = null;
    p.style.transition = 'transform .18s ease-out';
    if (close) {
      p.style.transform = 'translateX(100%)';
      setTimeout(() => {
        try { window.app && window.app._closeThread && window.app._closeThread(); } catch { /* nada */ }
        p.style.transition = ''; p.style.transform = '';
      }, 180);
    } else {
      p.style.transform = '';
      setTimeout(() => { p.style.transition = ''; }, 200);
    }
  }, { passive: true });
});
