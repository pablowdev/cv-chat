// La barra de CV: la misma arriba de todo el club (la web, CV Foro, CV Marketplace, CV Juegos, la pantalla de entrar y
// CV Chat). A la izquierda el escudo del club (el inicio) y las secciones (CV Chat, CV Foro, CV Juegos, CV Marketplace,
// CV Wiki y Full Fat Search); a la derecha el buscador de todo CV, las monedas, los mensajes, la campanita y quien
// entro (o Entrar y Crear cuenta). En el celular: arriba el escudo y el nombre de la seccion ("CV Foro"), y abajo la
// barra con las secciones (Chat, Foro, Juegos, Market y Más), la misma en todas las paginas y en el chat.
//
// Adentro de CV Chat (chat.<dominio>/app) es la misma barra: las secciones se abren ahi mismo, sin recargar (el foro,
// el Marketplace, los juegos y la web en sus paginas de adentro del chat), y las monedas y la campanita son las del
// chat. El foro y la web adentro del chat (el marco "cv-foro") no llevan barra: ya esta la del chat.

// En que idioma se ve la pagina. Lo usan la barra, el "ES · EN" y la traduccion de la web: una sola regla para los tres
window.__cvLang = window.__cvLang || (function () {
  // El que eligio la persona (la galleta de todo el club), o null si todavia no eligio
  function elegido() {
    try {
      var m = document.cookie.match(/(?:^|;\s*)cv_lang=([^;]+)/);
      if (m) { var c = decodeURIComponent(m[1]).trim().toLowerCase().split(/[-_]/)[0]; if (c === 'en' || c === 'es') return c; }
    } catch (_) {}
    return null;
  }
  // El que se esta viendo. Sin elegir, la web, Juegos y la pantalla de entrar salen en el idioma del navegador; el
  // Marketplace, el podcast y el chat, en castellano (con el navegador en ingles, ahi quedaba marcado EN con la pagina en
  // castellano, y tocarlo no hacia nada; 22/12/2026). El foro esta dos veces, cada una en sus direcciones: el de la pagina
  // (haven/src/foroWeb.js, que pone en data-otro adonde esta la misma en el otro idioma)
  function actual() {
    var h = document.documentElement;
    if (h.hasAttribute('data-otro')) return h.lang === 'en' ? 'en' : 'es';
    var c = elegido();
    if (c) return c;
    if (h.lang === 'en') return 'en'; // (el servidor ya la mando en ingles: entrar-en.js, por el pais)
    try {
      var entrar = document.body && document.body.getAttribute('data-haven-page') === 'auth';
      if (!entrar && !/^(www\.|juegos\.)?circulovicioso\.club$/.test(location.hostname || '')) return 'es';
      var nv = ((navigator.languages && navigator.languages[0]) || navigator.language || '').toLowerCase().split(/[-_]/)[0];
      if (nv === 'en') return 'en';
    } catch (_) {}
    return 'es';
  }
  return { elegido: elegido, actual: actual };
})();

(function () {
  'use strict';
  if (window.__cvBarra) return;
  window.__cvBarra = true;
  const _esEn = (() => {
    try {
      if (document.documentElement.hasAttribute('data-otro')) return window.__cvLang.actual() === 'en';
      if (window.i18n && window.i18n.locale === 'en') return true;
      const c = window.__cvLang.elegido();
      if (c) return c === 'en';
      const ls = localStorage.getItem('haven_locale');
      if (ls && ls !== 'auto') return ls.toLowerCase().startsWith('en');
    } catch { /* nada */ }
    return window.__cvLang.actual() === 'en';
  })();
  const _L = (es, en) => (_esEn ? en : es);
  const me = document.currentScript;
  const CHAT = new URL(me.src).origin;
  const host = location.hostname.replace(/^www\./, '');
  // (en el foro, src/foroWeb.js, la barra tambien cuenta quien es: evento cv-yo, para publicar y responder)
  const enForo = host.startsWith('foro.');
  // el Marketplace y los juegos tienen su propio dominio (marketplace.<dominio>, juegos.<dominio>)
  const enMk = host.startsWith('marketplace.');
  const enJuegos = host.startsWith('juegos.');
  const enPodcast = host.startsWith('podcast.');
  const enChatHost = location.origin === CHAT;
  const DOM = new URL(CHAT).hostname.replace(/^chat\./, '');
  const WEB = 'https://' + DOM, FORO = 'https://foro.' + DOM, MK = 'https://marketplace.' + DOM, JUEGOS = 'https://juegos.' + DOM, PODCAST = 'https://podcast.' + DOM;
  // En ingles, las paginas del club estan en /en (el foro, la web, la wiki, el Marketplace; el podcast, en la web)
  const EN = _esEn ? '/en' : '', WEBI = WEB + EN, FOROI = FORO + (EN || '/'), POD = EN ? WEBI + '/podcast' : PODCAST + '/';
  const aca = location.href;
  // El foro adentro de CV Chat (el boton del foro), o la web en esa misma ventana (la wiki, Full Fat
  // Search): sin la barra (ya esta la de CV Chat)
  const enChat = window.name === 'cv-foro' && window.top !== window;
  // CV Chat mismo (chat.<dominio>/app, no la ventanita de mensajes ni un marco) y su pantalla de entrar
  const enApp = enChatHost && /^\/app\/?$/.test(location.pathname) && window.top === window && window.name !== 'cv-ventana' && !/[?&]ventana=1\b/.test(location.search);
  const enEntrar = enChatHost && location.pathname === '/' && window.top === window;
  if (enChatHost && !enApp && !enEntrar) return; // (otras paginas del chat: sin barra)
  // De donde llego la gente (origenes.js): la web y el foro tambien lo anotan (el chat ya lo hace solo)
  if (!enChat && !enChatHost) { const s = document.createElement('script'); s.src = CHAT + '/puente/origen.js'; s.async = true; document.head.appendChild(s); }
  // "Entrar" y "Crear cuenta" vuelven a la pagina que se esta viendo en el momento de tocarlos: en el foro se pasa de un
  // tema a otro sin recargar, y hasta el 21/12/2026 volvian a la primera que se habia abierto (la portada del foro)
  const enlaceCuenta = (clase, texto, crear) => {
    const a = el('a', clase, texto), poner = () => { a.href = CHAT + (crear ? '/?registro=1&volver=' : '/?volver=') + encodeURIComponent(location.href.split('#')[0]); };
    poner(); for (const ev of ['pointerdown', 'click']) a.addEventListener(ev, poner, true);
    return a;
  };
  const salir = CHAT + '/puente/cuenta/salir?volver=' + encodeURIComponent(enForo ? FOROI : enChatHost ? CHAT + '/' : aca);
  const ruta = location.pathname.replace(/^\/en(?=\/|$)/, '').replace(/\/+$/, '') || '/';
  // La seccion en la que se esta
  const actualDe = () => (enApp || enEntrar ? appActual() : enForo ? 'foro' : enMk ? 'market' : enJuegos ? 'juegos'
    : enPodcast || /^\/podcast/.test(ruta) || ruta.startsWith('/full-fat-search') ? 'podcast' : /^\/wiki/.test(ruta) ? 'wiki' : ruta === '/' ? 'inicio' : null);

  const svg = (cuerpo, relleno) => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" ${relleno ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}>${cuerpo}</svg>`;
  const ICO = {
    chat: svg('<path d="M20.5 11.5a8 8 0 0 1-11.7 7.1L4 20l1.3-4.3A8 8 0 1 1 20.5 11.5Z"/><path d="M8.5 11.5h.01M12.5 11.5h.01M16.5 11.5h.01" stroke-width="2.6"/>'),
    foro: svg('<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
    juegos: svg('<path d="M7.5 7h9a5 5 0 0 1 4.9 6l-.7 3.4a2.4 2.4 0 0 1-4.2 1l-1.8-2.2h-5.4l-1.8 2.2a2.4 2.4 0 0 1-4.2-1L2.6 13a5 5 0 0 1 4.9-6Z"/><path d="M8 10v3.5M6.25 11.75h3.5"/><path d="M15.5 10.6h.01M17.6 12.9h.01" stroke-width="2.6"/>'),
    market: svg('<path d="M5.5 8h13l-1.1 11.2a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8L5.5 8Z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/>'),
    wiki: svg('<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v-15Z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/><path d="M9 7.5h6"/>'),
    podcast: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21M8.5 21h7"/>'),
    ffs: svg('<circle cx="10.5" cy="10.5" r="7"/><path d="m20.5 20.5-4.9-4.9"/><path d="M9 7.8v5.4l4.4-2.7L9 7.8Z" fill="currentColor" stroke-width="1.4"/>'),
    inicio: svg('<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>'),
    bajar: svg('<path d="M12 4v11"/><path d="m7 10.5 5 5 5-5"/><path d="M5 20h14"/>'),
    mas: svg('<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>', true),
    lupa: svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.6-4.6"/>'),
    sobre: svg('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7.5 8 5.5 8-5.5"/>'),
    campana: svg('<path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z"/>', true),
    atras: svg('<path d="M15 5 8 12l7 7"/>'),
    cruz: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
    salir: svg('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 16l4-4-4-4"/><path d="M14 12H4"/>'),
    yo: svg('<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>'),
    ajustes: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1Z"/>'),
    // (para las hojas que eligen de una lista: abrirLista)
    tilde: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
    globo: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18Z"/>'),
  };
  // Las secciones del club, en el orden de la barra. cv: se llama "CV <nombre>"; abajo: va en la barra de abajo del
  // celular (con su nombre corto); las otras, en "Más"
  const SECCIONES = [
    { id: 'chat', nombre: 'Chat', cv: true, href: CHAT + '/app', abajo: 'Chat' },
    { id: 'foro', nombre: _L('Foro', 'Forum'), cv: true, href: FOROI, abajo: _L('Foro', 'Forum') },
    { id: 'juegos', nombre: _L('Juegos', 'Games'), cv: true, href: JUEGOS + (EN || '/'), abajo: _L('Juegos', 'Games') },
    { id: 'market', nombre: 'Marketplace', cv: true, href: MK + (EN || '/'), abajo: 'Market' },
    { id: 'podcast', nombre: 'Podcast', cv: true, href: POD },
    { id: 'wiki', nombre: 'Wiki', cv: true, href: WEBI + '/wiki' },
  ];
  const nombreDe = (id) => { const s = SECCIONES.find((x) => x.id === id); return s ? (s.cv ? 'CV ' : '') + s.nombre : 'Círculo Vicioso'; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const conIco = (tag, cls, ico, texto) => { const e = el(tag, cls); e.innerHTML = ico; if (texto != null) e.appendChild(el('span', null, texto)); return e; };
  // "CV Foro": el CV chiquito y fuerte, y el nombre
  function rotulo(s) {
    const f = document.createDocumentFragment();
    if (s.cv) f.appendChild(el('span', 'cvb-cv', 'CV'));
    f.appendChild(el('span', 'cvb-n', s.nombre));
    return f;
  }

  // ── Adentro de CV Chat: las secciones se abren ahi mismo ──
  const app = () => window.app || null;
  const abiertoEnApp = (x) => { try { return !!(x && x.abierto && x.abierto()); } catch { return false; } };
  let ultimaWeb = 'wiki';
  function appActual() {
    if (!enApp) return 'chat';
    if (abiertoEnApp(window.puenteMercado)) return 'market';
    if (abiertoEnApp(window.puenteJuegos)) return 'juegos';
    if (abiertoEnApp(window.puenteForo)) {
      const pg = document.getElementById('puente-foro-app');
      return pg && pg.dataset.web ? ultimaWeb : 'foro';
    }
    return 'chat';
  }
  function cerrarTodoEnApp() {
    try { if (abiertoEnApp(window.puenteForo)) window.puenteForo.cerrar(); } catch { /* sigue */ }
    try { if (abiertoEnApp(window.puenteJuegos)) { if (window.puenteJuegos.ocultar) window.puenteJuegos.ocultar(); else { let n = 0; while (window.puenteJuegos.abierto() && n++ < 20) window.puenteJuegos.atras(); } } } catch { /* sigue */ }
    try { if (abiertoEnApp(window.puenteMercado)) { let n = 0; while (window.puenteMercado.abierto() && n++ < 20) window.puenteMercado.atras(); } } catch { /* sigue */ }
  }
  // Viendo los mensajes directos (una conversacion privada o la lista), "CV Chat" vuelve a los canales: los mensajes se
  // abren solo con su boton (el dueño, 5/12/2026). El chat lo hace con puenteAlServidor (cv-menu-celu.js); si todavia
  // no lo tiene, como tocar el logo de CV Chat en la columna (anda aunque la columna no se vea)
  function viendoDms() {
    const a = app(), sb = document.querySelector('[data-haven-region="navigation-sidebar"]');
    const ch = a && Array.isArray(a.channels) ? a.channels.find((c) => c && c.code === a.currentChannel) : null;
    return !!(ch && ch.is_dm) || !!document.getElementById('puente-dm-home') || !!(sb && sb.classList.contains('puente-ver-dms'));
  }
  function alServidor() {
    if (!viendoDms()) return;
    if (typeof window.puenteAlServidor === 'function') { window.puenteAlServidor(); return; }
    const logo = document.getElementById('home-server');
    if (logo) logo.click();
  }
  function irEnApp(id) {
    try { const b = document.getElementById('app-body'); if (b && b.classList.contains('mobile-sidebar-open') && app() && app()._closeMobilePanels) app()._closeMobilePanels(); } catch { /* sigue */ }
    if (id === 'chat') { cerrarTodoEnApp(); try { alServidor(); } catch { /* sigue */ } }
    else if (id === 'foro') {
      if (window.puenteForo) {
        // Si ya estabas en el foro y volves a tocar "Foro", vuelve al inicio del feed;
        // si venis del chat u otra seccion, retoma el tema donde estabas
        if (appActual() === 'foro') window.puenteForo.abrir(FOROI);
        else window.puenteForo.abrir();
      }
    }
    else if (id === 'juegos') { cerrarTodoEnApp(); if (window.puenteJuegos) window.puenteJuegos.abrir(); }
    else if (id === 'market') { cerrarTodoEnApp(); if (window.puenteMercado) window.puenteMercado.abrir(); }
    else if (id === 'wiki' || id === 'ffs' || id === 'inicio' || id === 'podcast') {
      ultimaWeb = id;
      // (el podcast, adentro del chat, desde la web misma: /podcast es la misma pagina que podcast.<dominio>)
      if (window.puenteForo) window.puenteForo.abrir(WEBI + (id === 'wiki' ? '/wiki' : id === 'ffs' ? '/full-fat-search' : id === 'podcast' ? '/podcast' : '/'));
    }
    setTimeout(marcar, 60);
  }
  // Adelantarse a un enlace de la barra (al pasar el mouse o apoyar el dedo): la conexion con ese sitio y, si ese sitio
  // deja traerla desde otro (la web, el Marketplace, los juegos y el podcast; el chat y el foro solo desde el suyo), la
  // pagina misma. Una sola vez cada una; nada con "ahorro de datos" o 2G
  const traidas = new Set();
  const SE_TRAEN = [WEB, MK, JUEGOS, PODCAST];
  const conexionLenta = () => { const c = navigator.connection; return !!(c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))); };
  const poner = (rel, href) => { const l = document.createElement('link'); l.rel = rel; l.href = href; document.head.appendChild(l); };
  function traer(href) {
    if (!href || conexionLenta()) return;
    let u; try { u = new URL(href, location.href); } catch { return; }
    if (u.href.split('#')[0] === location.href.split('#')[0]) return;
    if (u.origin !== location.origin && !traidas.has(u.origin)) { traidas.add(u.origin); poner('preconnect', u.origin); }
    if ((u.origin === location.origin || SE_TRAEN.includes(u.origin)) && !traidas.has(u.href)) { traidas.add(u.href); poner('prefetch', u.href); }
  }
  // Un enlace de la barra: en el chat se abre ahi mismo; en la web, es un enlace comun (y se trae de antemano)
  function seccionClic(a, id) {
    if (!enApp) { for (const ev of ['pointerenter', 'touchstart', 'focus']) a.addEventListener(ev, () => traer(a.href), { passive: true, once: true }); return; }
    a.addEventListener('click', (e) => {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault(); irEnApp(id);
    });
  }
  // Las marcas de la seccion de ahora (cambia adentro del chat)
  // En el celular, adentro del chat: si se esta en una conversacion (no en el foro, los juegos o el Marketplace de adentro)
  // y si el menu de la izquierda esta abierto. Con eso barra.css esconde la barra de abajo en la conversacion y la muestra
  // con el menu (html.cvb-en-charla, cvb-panel-abierto)
  function charla() {
    if (!enApp) return;
    const h = document.documentElement, cuerpo = document.getElementById('app-body');
    const en = appActual() === 'chat', abierto = !!(cuerpo && cuerpo.classList.contains('mobile-sidebar-open'));
    if (h.classList.contains('cvb-en-charla') !== en) h.classList.toggle('cvb-en-charla', en);
    if (h.classList.contains('cvb-panel-abierto') !== abierto) h.classList.toggle('cvb-panel-abierto', abierto);
  }
  function marcar() {
    charla();
    let act = actualDe();
    // En la PC, viendo los mensajes directos: el sobre de arriba marcado y ninguna seccion (sin la columna de la izquierda,
    // el dueño 5/12/2026, no hay otra señal). En el celular sigue "Chat": los mensajes estan en su menu
    const dms = enApp && act === 'chat' && window.matchMedia('(min-width: 761px)').matches && viendoDms();
    const sobre = document.querySelector('#cvb-der .cvb-mensajes');
    if (sobre && sobre.classList.contains('es-actual') !== dms) { sobre.classList.toggle('es-actual', dms); if (dms) sobre.setAttribute('aria-current', 'page'); else sobre.removeAttribute('aria-current'); }
    if (dms) act = null;
    document.querySelectorAll('[data-cvb-sec]').forEach((a) => {
      const si = a.getAttribute('data-cvb-sec') === act || (act && a.getAttribute('data-cvb-sec') === 'mas' && !SECCIONES.some((s) => s.abajo && s.id === act) && act !== 'chat' && act !== 'inicio');
      a.classList.toggle('es-actual', si);
      if (si) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const t = document.querySelector('.cvb-titulo');
    if (t) { t.textContent = ''; const s = SECCIONES.find((x) => x.id === act); if (s) t.appendChild(rotulo(s)); else t.appendChild(el('span', 'cvb-n', act === 'inicio' || !act ? 'Círculo Vicioso' : nombreDe(act))); }
  }

  function avatar(yo, cls) {
    if (yo.avatar) { const i = el('img', 'cvb-av' + (cls ? ' ' + cls : '')); i.src = yo.avatar; i.alt = ''; return i; }
    return el('span', 'cvb-av cvb-av--letra' + (cls ? ' ' + cls : ''), (yo.nombre || '?').trim().charAt(0).toUpperCase());
  }

  // Los mensajes en una ventanita que baja desde la barra, con el chat adentro (aviso.js la
  // reconoce por el nombre "cv-ventana" y abre los mensajes directos): se abre y se cierra sin
  // dejar la pagina. Al cerrarla queda cargada, para volver a abrirla al toque.
  let ventana = null, alCerrar = null;
  function armarVentana() {
    if (!ventana) {
      ventana = el('div', 'cv-ventana'); ventana.setAttribute('role', 'dialog'); ventana.setAttribute('aria-label', _L('Mensajes', 'Messages'));
      const cab = el('div', 'cv-ventana__cab');
      const grande = el('a', 'cv-ventana__btn', _L('Abrir en CV Chat ↗', 'Open in CV Chat ↗')); grande.href = CHAT + '/app?mensajes=1'; grande.target = '_blank'; grande.rel = 'noopener';
      const x = el('button', 'cv-ventana__btn cv-ventana__x', '×'); x.type = 'button'; x.title = _L('Cerrar', 'Close'); x.setAttribute('aria-label', x.title);
      x.addEventListener('click', cerrarVentana);
      cab.append(el('b', null, _L('Mensajes', 'Messages')), grande, x);
      const marco = el('iframe', 'cv-ventana__marco'); marco.name = 'cv-ventana'; marco.title = _L('Mensajes', 'Messages'); marco.src = CHAT + '/app?ventana=1';
      ventana.append(cab, marco);
      ventana.addEventListener('click', (e) => e.stopPropagation());
      document.body.appendChild(ventana);
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ventana.classList.contains('es-abierta')) cerrarVentana(); });
      void ventana.offsetHeight; // para que se vea bajar
    }
  }
  // Con la sesion abierta, el chat de la ventanita se va cargando escondido apenas se puede: al tocar
  // "Mensajes" ya esta listo, sin esperar
  function precargar() {
    const ya = () => { try { armarVentana(); } catch { /* */ } };
    setTimeout(() => { if (window.requestIdleCallback) requestIdleCallback(ya, { timeout: 4000 }); else ya(); }, 1200);
  }
  function abrirVentana(desde) {
    armarVentana();
    if (ventana.classList.contains('es-abierta')) { cerrarVentana(); return; }
    const r = desde && desde.getBoundingClientRect();
    ventana.style.top = Math.max(0, Math.round(r ? r.bottom : 0)) + 'px';
    ventana.classList.add('es-abierta');
    ajustarAlto();
  }
  // El alto no pasa de lo que se ve de verdad: en Android 100vh puede ir por debajo de la barra de
  // abajo del sistema (y del teclado), y ahi quedaba tapado el cuadro de escribir
  function ajustarAlto() {
    if (!ventana || !ventana.classList.contains('es-abierta')) return;
    const vv = window.visualViewport;
    const visible = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const margen = window.innerWidth <= 560 ? 0 : 8;
    ventana.style.maxHeight = Math.max(200, Math.floor(visible - (parseFloat(ventana.style.top) || 0) - margen)) + 'px';
  }
  if (window.visualViewport) { visualViewport.addEventListener('resize', ajustarAlto); visualViewport.addEventListener('scroll', ajustarAlto); }
  window.addEventListener('resize', ajustarAlto);
  function cerrarVentana() {
    if (!ventana) return;
    ventana.classList.remove('es-abierta');
    if (alCerrar) alCerrar();
  }

  // En la pantalla de entrar: la pestaña (entrar o registrarse) y el formulario a la vista
  function alFormulario(tab) {
    const b = document.querySelector('.auth-tab[data-tab="' + tab + '"]'), card = document.querySelector('.auth-card');
    if (!b || !card) return false;
    if (!b.classList.contains('active')) b.click();
    setTimeout(() => card.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50);
    return true;
  }
  // Quien entro: su foto, y al tocarla su menu. Sin sesion: Entrar y Crear cuenta
  const cerrables = new Set();
  const cerrarMenus = (salvo) => { for (const c of cerrables) if (c !== salvo) c(); };
  document.addEventListener('click', () => cerrarMenus());
  function menuDe(boton, menu) {
    const cerrar = () => { menu.hidden = true; boton.setAttribute('aria-expanded', 'false'); };
    cerrables.add(cerrar);
    boton.addEventListener('click', (e) => { e.stopPropagation(); const abrir = menu.hidden; cerrarMenus(cerrar); menu.hidden = !abrir; boton.setAttribute('aria-expanded', String(abrir)); });
    menu.addEventListener('click', (e) => e.stopPropagation());
    return cerrar;
  }
  function usuario(yo) {
    const box = el('div', 'cvb-yo-caja');
    if (!yo || !yo.conectado) {
      const a = enlaceCuenta('cvb-entrar', _L('Entrar', 'Sign in'), false);
      const r = enlaceCuenta('cvb-crear', _L('Crear cuenta', 'Sign up'), true);
      // (en la pantalla de entrar misma: el formulario de ahi, con la pestaña que corresponde)
      if (enEntrar) for (const [b, tab] of [[a, 'login'], [r, 'register']]) b.addEventListener('click', (e) => { if (alFormulario(tab)) e.preventDefault(); });
      box.append(a, r);
      return box;
    }
    const b = el('button', 'cvb-yo'); b.type = 'button'; b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false'); b.title = yo.nombre;
    b.setAttribute('aria-label', _L('Tu cuenta: ', 'Your account: ') + yo.nombre);
    b.appendChild(avatar(yo));
    const menu = el('div', 'cvb-menu'); menu.hidden = true; menu.setAttribute('role', 'menu');
    const cab = el('div', 'cvb-menu-cab'); cab.append(avatar(yo, 'grande'));
    const q = el('div', 'cvb-menu-quien'); q.append(el('b', null, yo.nombre)); if (yo.usuario) q.append(el('span', null, '@' + String(yo.usuario).toLowerCase()));
    cab.append(q); menu.append(cab);
    const item = (ico, t, href, alTocar) => { const a = conIco('a', 'cvb-menu-it', ico, t); a.href = href; a.setAttribute('role', 'menuitem'); if (alTocar) a.addEventListener('click', alTocar); menu.appendChild(a); return a; };
    if (yo.usuario) item(ICO.foro, _L('Mis publicaciones en CV Foro', 'My posts in CV Forum'), FORO + EN + '/u/' + encodeURIComponent(String(yo.usuario).toLowerCase()),
      enApp ? (e) => { e.preventDefault(); cerrarMenus(); if (window.puenteForo) window.puenteForo.abrir(FORO + EN + '/u/' + encodeURIComponent(String(yo.usuario).toLowerCase())); } : null);
    item(ICO.yo, _L('Mi cuenta', 'My account'), WEBI + '/cuenta');
    if (enApp) item(ICO.ajustes, _L('Ajustes del chat', 'Chat settings'), '#', (e) => { e.preventDefault(); cerrarMenus(); const g = document.getElementById('open-settings-btn') || document.querySelector('[data-haven-region="user-panel"] .settings-btn, .user-bar .settings-btn, #settings-btn'); if (g) g.click(); });
    menu.appendChild(el('hr'));
    item(ICO.salir, _L('Salir', 'Sign out'), salir);
    menuDe(b, menu);
    box.append(b, menu);
    return box;
  }

  // Las monedas del club (monedas.js), como la pastilla del chat: el saldo, y al tocarla los ultimos
  // movimientos y el enlace al panel del chat (con los primeros pasos y como ganar mas)
  const TIPOS = { 'bienvenida': 'Bienvenida', 'primer-paso': 'Primeros pasos', 'partida': 'Partida', 'partida-ganada': 'Partida ganada',
    'compu': 'Contra la compu', 'compu-ganada': 'Le ganaste a la compu', 'desafio': 'Juego del día', 'tiempo-hotel': 'Tiempo en CV Hotel',
    'dia-activo': 'Día activo', 'racha': 'Racha', 'semanal': 'Días charlando', 'reacciones': 'Reacciones', 'podio': 'Podio de la semana',
    'invitacion': 'Invitaciones', 'ranking-primero': 'Primero en Curveball', 'cvclub': 'CV Club', 'conversion-hotel': 'Tus CV Coins del hotel',
    'conversion-capa2': 'Tu plata de Capa 2', 'foro-tema': 'Tema en el foro', 'foro-respuesta': 'Respuesta en el foro',
    'foro-respondido': 'Te respondieron en el foro', 'foro-megusta': 'Me gusta en el foro', 'foro-destacado': 'Tema destacado en el foro',
    'mercado-publicacion': 'Publicación en el Marketplace', 'mercado-venta': 'Venta en el Marketplace', 'mercado-compra': 'Compra en el Marketplace', 'mercado-opinion': 'Opinión en el Marketplace',
    'mercado-destacar': 'Destacar en el Marketplace', 'color-semana': 'Color del nombre (7 días)',
    'torneo-inscripcion': 'Inscripción al torneo', 'torneo-devolucion': 'Devolución del torneo', 'torneo-premio': 'Premio del torneo' };
  const TIPOS_EN = { 'bienvenida': 'Welcome', 'primer-paso': 'First steps', 'partida': 'Game played', 'partida-ganada': 'Game won',
    'compu': 'Against the CPU', 'compu-ganada': 'You beat the CPU', 'desafio': 'Game of the day', 'tiempo-hotel': 'Time in CV Hotel',
    'dia-activo': 'Active day', 'racha': 'Streak', 'semanal': 'Days chatting', 'reacciones': 'Reactions', 'podio': 'Weekly podium',
    'invitacion': 'Invitations', 'ranking-primero': 'First in Curveball', 'conversion-hotel': 'Your CV Coins from the hotel',
    'conversion-capa2': 'Your money from Capa 2', 'foro-tema': 'Forum topic', 'foro-respuesta': 'Forum reply',
    'foro-respondido': 'Someone replied to you in the forum', 'foro-megusta': 'Like in the forum', 'foro-destacado': 'Featured forum topic',
    'mercado-publicacion': 'Marketplace listing', 'mercado-venta': 'Marketplace sale', 'mercado-compra': 'Marketplace purchase', 'mercado-opinion': 'Marketplace review',
    'mercado-destacar': 'Featured in the Marketplace', 'color-semana': 'Name color (7 days)',
    'torneo-inscripcion': 'Tournament entry', 'torneo-devolucion': 'Tournament refund', 'torneo-premio': 'Tournament prize' };
  const JUEGOS_N = { truco: 'Truco', pool: 'Pool', ajedrez: _L('Ajedrez', 'Chess'), funball: 'Funball', curveball: 'Curveball', globalsiege: 'GlobalSiege' };
  const tipoDe = (t) => (_esEn && TIPOS_EN[t]) || TIPOS[t] || (/^capa2-/.test(t) ? 'Capa 2' : /^hotel-/.test(t) ? 'CV Hotel' : t);
  const num = (n) => Number(n || 0).toLocaleString(_L('es-AR', 'en-US'));
  // (la moneda del club, con "CV" como en el chat: el dueño, 6/12/2026)
  const moneda = (px) => '<svg viewBox="0 0 24 24" width="' + px + '" height="' + px + '" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#f0b232"/><circle cx="12" cy="12" r="7" fill="none" stroke="#c98a0b" stroke-width="1.6"/><path d="M11.8 10.1A2.7 2.7 0 1 0 11.8 13.9M13.4 9.4l1.7 5.2 1.7-5.2" fill="none" stroke="#7a4f00" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function monedas(yo) {
    const wrap = el('div', 'cvb-caja cvb-monedas-caja');
    const b = el('button', 'cvb-monedas'); b.type = 'button'; b.title = _L('Tus CV Coins', 'Your CV Coins'); b.setAttribute('aria-haspopup', 'true');
    b.innerHTML = moneda(18);
    const cuanto = el('span', null, num(yo.monedas)); b.appendChild(cuanto);
    b.setAttribute('aria-label', _L('Tus CV Coins: ', 'Your CV Coins: ') + num(yo.monedas));
    const panel = el('div', 'cvb-panel cvb-monedas-panel'); panel.hidden = true;
    async function abrir() {
      panel.textContent = '';
      panel.appendChild(el('div', 'cvb-panel-cab', _L('Tus CV Coins', 'Your CV Coins')));
      const lista = el('div', 'cvb-panel-lista'); panel.appendChild(lista);
      lista.appendChild(el('div', 'cvb-panel-vacio', _L('Cargando…', 'Loading…')));
      try {
        const d = await fetch(CHAT + '/puente/api/cuenta/monedas', { credentials: 'include', cache: 'no-store' }).then(r => r.json());
        lista.textContent = '';
        if (!d || !d.visible) { lista.appendChild(el('div', 'cvb-panel-vacio', _L('No se pudieron cargar.', 'Could not load them.'))); return; }
        cuanto.textContent = num(d.saldo); b.setAttribute('aria-label', _L('Tus CV Coins: ', 'Your CV Coins: ') + num(d.saldo));
        const top = el('div', 'cvb-monedas-saldo');
        const g = el('b'); g.innerHTML = moneda(24); g.appendChild(document.createTextNode(num(d.saldo)));
        top.append(g, el('small', null, _L('Ganaste ', 'Earned ') + num(d.ganado) + _L(' · gastaste ', ' · spent ') + num(d.gastado)));
        if (d.semana) top.appendChild(el('small', null, _L('Tu semana: ganaste ', 'This week: earned ') + num(d.semana.ganado) + _L(' por tu actividad y gastaste ', ' from your activity and spent ') + num(d.semana.gastado)));
        lista.appendChild(top);
        // La economia del club, en vivo (economia-publica.js), arriba de todo, como en Tus CV Coins del chat
        const eco = el('a', 'cvb-monedas-eco');
        eco.href = CHAT + '/puente/economia';
        const et = el('span', 'cvb-monedas-eco-t');
        et.append(el('b', null, _L('La economía del club, en vivo', 'The club economy, live')), el('small', null, _L('Cuántas hay, de dónde salen y en qué se gastan', 'How many there are, where they come from and what they are spent on')));
        eco.append(el('span', 'cvb-monedas-eco-ico', '📊'), et, el('span', 'cvb-monedas-eco-ir', '›'));
        lista.appendChild(eco);
        if (!d.movimientos || !d.movimientos.length) lista.appendChild(el('div', 'cvb-panel-vacio', _L('Todavía no hay movimientos.', 'No activity yet.')));
        for (const m of d.movimientos || []) {
          const it = el('div', 'cvb-monedas-mov');
          const tx = el('span', 'cvb-aviso-texto');
          const nombre = tipoDe(m.tipo), det = m.detalle ? (JUEGOS_N[m.detalle] || m.detalle) : '';
          tx.appendChild(el('b', null, nombre));
          if (det && det !== nombre) tx.appendChild(el('span', null, det));
          tx.appendChild(el('small', null, hace(m.t)));
          it.append(tx, el('span', 'cvb-monedas-delta ' + (m.delta >= 0 ? 'es-mas' : 'es-menos'), (m.delta >= 0 ? '+' : '−') + num(Math.abs(m.delta))));
          lista.appendChild(it);
        }
        const ir = el('a', 'cvb-panel-pie', _L('Cómo ganar más y todos tus movimientos, en CV Chat', 'How to earn more and view your activity in CV Chat'));
        ir.href = CHAT + '/app?monedas=1';
        panel.appendChild(ir);
      } catch { lista.textContent = ''; lista.appendChild(el('div', 'cvb-panel-vacio', _L('No se pudieron cargar.', 'Could not load them.'))); }
    }
    const cerrar = menuDe(b, panel);
    b.addEventListener('click', () => { if (!panel.hidden) abrir(); });
    void cerrar;
    wrap.append(b, panel);
    return wrap;
  }

  // La campanita: respuestas, citas y menciones del foro y de CV Chat (campana.js)
  function hace(t) {
    const s = Math.max(1, Math.round((Date.now() - t) / 1000));
    if (s < 60) return _L('recién', 'just now');
    if (s < 86400) { const n = s < 3600 ? Math.round(s / 60) + ' min' : Math.round(s / 3600) + ' h'; return _L('hace ' + n, n + ' ago'); }
    return _esEn ? new Date(t).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
      : new Date(t).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  const contador = (n) => el('b', 'cvb-contador', n > 99 ? '99+' : String(n));
  function campanita(yo) {
    const wrap = el('div', 'cvb-caja');
    const b = conIco('button', 'cvb-ico', ICO.campana); b.type = 'button'; b.title = _L('Avisos', 'Notifications'); b.setAttribute('aria-label', b.title); b.setAttribute('aria-haspopup', 'true');
    let cont = null;
    const pintar = (n) => { if (cont) cont.remove(); cont = null; if (n) { cont = contador(n); b.appendChild(cont); } };
    pintar(yo.avisos);
    const panel = el('div', 'cvb-panel'); panel.hidden = true;
    async function abrir() {
      panel.textContent = '';
      panel.appendChild(el('div', 'cvb-panel-cab', _L('Avisos', 'Notifications')));
      const lista = el('div', 'cvb-panel-lista'); panel.appendChild(lista);
      lista.appendChild(el('div', 'cvb-panel-vacio', _L('Cargando…', 'Loading…')));
      try {
        const d = await fetch(CHAT + '/puente/api/cuenta/avisos', { credentials: 'include', cache: 'no-store' }).then(r => r.json());
        lista.textContent = '';
        if (!d.avisos || !d.avisos.length) { lista.appendChild(el('div', 'cvb-panel-vacio', _L('Cuando te respondan, te citen o te mencionen en CV Foro o en CV Chat, aparece acá.', 'Replies, quotes, and mentions from CV Forum or CV Chat will appear here.'))); }
        for (const a of d.avisos || []) {
          const it = el('a', 'cvb-aviso' + (a.leido ? '' : ' es-nuevo')); it.href = a.url || '#';
          if (enApp && a.url) it.addEventListener('click', (e) => { if (e.button || e.ctrlKey || e.metaKey) return; e.preventDefault(); cerrarMenus(); abrirEnApp(a.url); });
          it.appendChild(el('span', 'cvb-aviso-origen', a.origen === 'foro' ? _L('Foro', 'Forum') : a.origen === 'wiki' ? 'Wiki' : 'Chat'));
          const tx = el('span', 'cvb-aviso-texto');
          tx.appendChild(el('b', null, a.titulo));
          if (a.texto) tx.appendChild(el('span', null, a.texto));
          tx.appendChild(el('small', null, hace(a.fecha)));
          it.appendChild(tx);
          lista.appendChild(it);
        }
        if (d.sinLeer) { fetch(CHAT + '/puente/api/cuenta/avisos/leer', { method: 'POST', credentials: 'include' }).catch(() => {}); pintar(0); }
      } catch { lista.textContent = ''; lista.appendChild(el('div', 'cvb-panel-vacio', _L('No se pudieron cargar.', 'Could not load them.'))); }
    }
    menuDe(b, panel);
    b.addEventListener('click', () => { if (!panel.hidden) abrir(); });
    wrap.append(b, panel);
    return wrap;
  }
  // Un enlace adentro del chat: un mensaje o un canal (puenteEnlaces), el foro o la web en su pagina de adentro
  function abrirEnApp(url) {
    let u; try { u = new URL(url, location.href); } catch { return; }
    if (u.origin === CHAT) { try { if (window.puenteEnlaces && window.puenteEnlaces.abrir(u.href)) return; } catch { /* abajo */ } location.href = u.href; return; }
    if (u.origin === FORO || u.origin === WEB) { if (window.puenteForo) { window.puenteForo.abrir(u.href); return; } }
    if (u.origin === MK && window.puenteMercado) { const id = u.searchParams.get('id'); window.puenteMercado.abrir(id ? Number(id) : undefined); return; }
    if (u.origin === JUEGOS && window.puenteJuegos) { window.puenteJuegos.abrir(); return; }
    location.href = u.href;
  }

  // Los mensajes privados (los de CV Chat, para todo el club), con cuantas conversaciones hay sin leer
  function mensajes(yo) {
    const m = conIco('a', 'cvb-ico cvb-mensajes', ICO.sobre); m.href = CHAT + '/app?mensajes=1'; m.title = _L('Mensajes', 'Messages'); m.setAttribute('aria-label', m.title);
    const contar = (n) => { const c = m.querySelector('.cvb-contador'); if (c) c.remove(); if (n) m.appendChild(contador(n)); };
    contar(yo.mensajes);
    // En el chat, el numero en vivo: los mensajes directos sin leer de Haven (#dm-unread-badge), el mismo que tenia el
    // boton de la columna de la izquierda, que en la PC ya no se ve (el dueño, 5/12/2026)
    if (enApp) {
      let fuente = null;
      const leer = () => {
        const t = fuente && fuente.style.display !== 'none' ? String(fuente.textContent || '').trim() : '';
        const n = t.endsWith('+') ? 100 : parseInt(t, 10) || 0;
        if (m.dataset.n !== String(n)) { m.dataset.n = String(n); contar(n); }
      };
      const enganchar = () => {
        fuente = document.getElementById('dm-unread-badge');
        if (!fuente) return false;
        new MutationObserver(leer).observe(fuente, { attributes: true, childList: true, characterData: true, subtree: true });
        leer();
        return true;
      };
      if (!enganchar()) { let k = 0; const iv = setInterval(() => { if (enganchar() || ++k > 120) clearInterval(iv); }, 1000); }
    }
    m.addEventListener('click', (e) => {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault(); e.stopPropagation(); cerrarMenus();
      // (en el chat: la lista de mensajes directos de ahi mismo)
      if (enApp) { cerrarTodoEnApp(); const d = document.querySelector('.puente-pc-dm, .puente-rail-dm'); if (d) d.click(); setTimeout(marcar, 60); return; }
      abrirVentana(document.getElementById('cv-barra'));
    });
    // Al cerrar la ventanita, cuantas quedaron sin leer
    alCerrar = () => fetch(CHAT + '/puente/api/cuenta/yo', { credentials: 'include', cache: 'no-store' }).then(r => r.json()).then(d => contar(d && d.mensajes)).catch(() => {});
    if (!enApp) precargar();
    return m;
  }

  // ── El buscador de todo CV: el foro, la gente, los canales del chat, la wiki y el Marketplace (buscar-todo.js) ──
  const GRUPO_ICO = { foro: ICO.foro, personas: ICO.yo, chat: ICO.chat, wiki: ICO.wiki, market: ICO.market, ffs: ICO.ffs };
  const GRUPO_EN = { foro: 'CV Forum', personas: 'People' };
  const enIngles = (g, it, q) => (g.id === 'ffs' ? { t: `Search "${q}" in the episodes`, s: 'Full Fat Search: what was said on the show, with the moment in the video' }
    : { t: it.t, s: it.s && it.s.replace(/^Canal de CV Chat$/, 'CV Chat channel').replace(/^Wiki del club$/, 'Club wiki').replace(/(\d) respuestas$/, '$1 replies').replace(/(\d) respuesta$/, '$1 reply') });
  function buscador(grande) {
    const f = el('form', 'cvb-buscar' + (grande ? ' cvb-buscar--grande' : '')); f.setAttribute('role', 'search'); f.action = FORO + _L('/buscar', '/en/search'); f.method = 'get';
    const campo = el('label', 'cvb-buscar-campo'); campo.innerHTML = ICO.lupa;
    const i = el('input'); i.type = 'search'; i.name = 'q'; i.placeholder = _L('Buscar en CV', 'Search CV'); i.autocomplete = 'off'; i.setAttribute('enterkeyhint', 'search'); i.maxLength = 120;
    i.setAttribute('aria-label', _L('Buscar en todo CV', 'Search all of CV'));
    campo.appendChild(i); f.appendChild(campo);
    const res = el('div', 'cvb-res'); res.hidden = true; f.appendChild(res);
    let t = 0, ultima = '', pedido = 0;
    const pintar = (d, q) => {
      res.textContent = '';
      const grupos = (d && d.grupos || []).filter((g) => g.items && g.items.length);
      if (!grupos.length) { res.appendChild(el('div', 'cvb-res-vacio', q.length < 2 ? _L('Escribí al menos 2 letras.', 'Type at least 2 letters.') : _L(`No encontramos nada con "${q}".`, `Nothing found for "${q}".`))); }
      for (const g of grupos) {
        const sec = el('div', 'cvb-res-grupo');
        const h = el('div', 'cvb-res-tit'); h.innerHTML = GRUPO_ICO[g.id] || ''; h.appendChild(el('span', null, (_esEn && GRUPO_EN[g.id]) || g.titulo)); sec.appendChild(h);
        for (const dato of g.items) {
          const it = _esEn ? { ...dato, ...enIngles(g, dato, q) } : dato;
          const a = el('a', 'cvb-res-it'); a.href = it.url;
          if (it.img) { const im = el('img', 'cvb-res-img' + (g.id === 'personas' ? ' es-cara' : '')); im.src = it.img; im.alt = ''; im.loading = 'lazy'; a.appendChild(im); }
          else if (g.id === 'personas') a.appendChild(el('span', 'cvb-res-img es-cara es-letra', (it.t || '?').charAt(0).toUpperCase()));
          const tx = el('span', 'cvb-res-tx'); tx.appendChild(el('b', null, it.t)); if (it.s) tx.appendChild(el('small', null, it.s)); a.appendChild(tx);
          if (enApp) a.addEventListener('click', (e) => { if (e.button || e.ctrlKey || e.metaKey) return; e.preventDefault(); cerrarBusqueda(); abrirEnApp(it.url); });
          sec.appendChild(a);
        }
        if (g.mas) { const m = el('a', 'cvb-res-mas', _L(g.masTexto || 'Ver más', 'See all in ' + (GRUPO_EN[g.id] || g.titulo))); m.href = g.mas; if (enApp) m.addEventListener('click', (e) => { e.preventDefault(); cerrarBusqueda(); abrirEnApp(g.mas); }); sec.appendChild(m); }
        res.appendChild(sec);
      }
      res.hidden = false;
    };
    const buscar = () => {
      const q = i.value.trim();
      if (q === ultima) return;
      ultima = q;
      if (q.length < 2) { res.hidden = true; return; }
      const n = ++pedido;
      fetch(CHAT + '/puente/api/buscar-todo?q=' + encodeURIComponent(q), { credentials: 'include' }).then((r) => r.json())
        .then((d) => { if (n === pedido) pintar(d, q); }).catch(() => { if (n === pedido) pintar(null, q); });
    };
    i.addEventListener('input', () => { clearTimeout(t); t = setTimeout(buscar, 180); });
    i.addEventListener('focus', () => { if (i.value.trim().length >= 2 && res.childNodes.length) res.hidden = false; });
    f.addEventListener('submit', (e) => {
      // (Enter: lo del foro, en su pagina de resultados; adentro del chat, en el foro de ahi)
      const q = i.value.trim(); if (!q) { e.preventDefault(); return; }
      if (enApp) { e.preventDefault(); cerrarBusqueda(); abrirEnApp(FORO + _L('/buscar', '/en/search') + '?q=' + encodeURIComponent(q)); }
    });
    f.addEventListener('click', (e) => e.stopPropagation());
    cerrables.add(() => { if (!grande) res.hidden = true; });
    f.__poner = (q) => { i.value = q; ultima = ''; buscar(); };
    f.__foco = () => setTimeout(() => i.focus(), 30);
    return f;
  }
  // En el celular, la lupa abre el buscador en toda la pantalla
  let capaBuscar = null;
  function abrirBusqueda() {
    if (!capaBuscar) {
      capaBuscar = el('div', 'cvb-capa-buscar'); capaBuscar.setAttribute('role', 'dialog'); capaBuscar.setAttribute('aria-label', _L('Buscar en CV', 'Search CV'));
      const cab = el('div', 'cvb-capa-cab');
      const x = conIco('button', 'cvb-ico', ICO.atras); x.type = 'button'; x.setAttribute('aria-label', _L('Volver', 'Back'));
      x.addEventListener('click', cerrarBusqueda);
      const f = buscador(true);
      cab.append(x, f);
      capaBuscar.append(cab);
      capaBuscar.appendChild(f.querySelector('.cvb-res'));
      capaBuscar.__form = f;
      // (los resultados van abajo de la cabecera, en toda la pantalla)
      document.body.appendChild(capaBuscar);
    }
    capaBuscar.hidden = false;
    document.documentElement.classList.add('cvb-buscando');
    capaBuscar.__form.__foco();
  }
  function cerrarBusqueda() {
    cerrarMenus();
    if (capaBuscar) capaBuscar.hidden = true;
    document.documentElement.classList.remove('cvb-buscando');
  }

  // ── La barra ──
  function lupa() { const b = conIco('button', 'cvb-ico cvb-lupa', ICO.lupa); b.type = 'button'; b.setAttribute('aria-label', _L('Buscar en CV', 'Search CV')); b.addEventListener('click', (e) => { e.stopPropagation(); abrirBusqueda(); }); return b; }
  function barra(yo) {
    let bar = document.getElementById('cv-barra');
    if (!bar) { bar = el('header', 'cv-barra cvb'); bar.id = 'cv-barra'; document.body.insertBefore(bar, document.body.firstChild); }
    bar.textContent = '';
    bar.classList.toggle('cvb--adentro', !!(yo && yo.conectado));
    bar.classList.toggle('cvb--en', _esEn);
    document.documentElement.classList.toggle('cvb-admin', !!(yo && yo.admin));
    const inner = el('div', 'cvb-in');
    // El escudo del club: el inicio de la web (en el celular, con el nombre de la seccion)
    const marca = el('a', 'cvb-marca'); marca.href = WEBI + '/'; marca.title = _L('Círculo Vicioso · Inicio', 'Círculo Vicioso · Home'); marca.setAttribute('aria-label', _L('Círculo Vicioso, inicio', 'Círculo Vicioso, home'));
    const esc = el('img', 'cvb-escudo'); esc.src = CHAT + '/puente/icono-96.png'; esc.alt = ''; esc.width = 34; esc.height = 34;
    marca.append(esc, el('span', 'cvb-titulo'));
    seccionClic(marca, 'inicio');
    inner.appendChild(marca);
    const nav = el('nav', 'cvb-secciones'); nav.setAttribute('aria-label', _L('Secciones de CV', 'CV sections'));
    for (const s of SECCIONES) {
      const a = el('a', 'cvb-sec'); a.href = s.href; a.setAttribute('data-cvb-sec', s.id);
      a.appendChild(rotulo(s));
      // Los administradores ven cuantas propuestas de la wiki hay por revisar
      if (s.id === 'wiki' && yo && yo.wikiPendientes) { a.appendChild(contador(yo.wikiPendientes)); a.href = WEBI + '/wiki?revisar=1'; }
      seccionClic(a, s.id);
      nav.appendChild(a);
    }
    inner.appendChild(nav);
    const der = el('div', 'cvb-der'); der.id = 'cvb-der';
    der.appendChild(buscador(false));
    der.appendChild(lupa());
    if (yo && yo.conectado) {
      // (en el chat, las monedas y la campanita son las del chat: traerDelChat)
      if (!enApp && yo.monedas != null) der.appendChild(monedas(yo));
      der.appendChild(mensajes(yo));
      if (!enApp) der.appendChild(campanita(yo));
    }
    der.appendChild(usuario(yo));
    inner.appendChild(der);
    bar.appendChild(inner);
    marcar();
    if (enApp) traerDelChat();
  }

  // La barra de abajo del celular: Chat, Foro, Juegos, Market y Más (lo demas)
  let abajo = null, hoja = null;
  function barraAbajo(yo) {
    if (!abajo) { abajo = el('nav', 'cvb-abajo'); abajo.id = 'cvb-abajo'; abajo.setAttribute('aria-label', _L('Secciones de CV', 'CV sections')); document.body.appendChild(abajo); }
    abajo.textContent = '';
    for (const s of SECCIONES.filter((x) => x.abajo)) {
      const a = el('a', 'cvb-ab'); a.href = s.href; a.setAttribute('data-cvb-sec', s.id);
      const ic = el('span', 'cvb-ab-ico'); ic.innerHTML = ICO[s.id]; a.append(ic, el('span', 'cvb-ab-t', s.abajo));
      seccionClic(a, s.id);
      abajo.appendChild(a);
    }
    const mas = el('button', 'cvb-ab'); mas.type = 'button'; mas.setAttribute('data-cvb-sec', 'mas'); mas.setAttribute('aria-haspopup', 'true');
    const ic = el('span', 'cvb-ab-ico'); ic.innerHTML = ICO.mas; mas.append(ic, el('span', 'cvb-ab-t', _L('Más', 'More')));
    mas.addEventListener('click', (e) => { e.stopPropagation(); abrirMas(yo); });
    abajo.appendChild(mas);
    document.documentElement.classList.add('cvb-con-abajo');
    marcar();
  }
  function abrirMas(yo) {
    if (hoja) hoja.remove();
    hoja = el('div', 'cvb-hoja'); hoja.setAttribute('role', 'dialog'); hoja.setAttribute('aria-label', _L('Más de CV', 'More from CV'));
    const caja = el('div', 'cvb-hoja-caja');
    caja.appendChild(el('div', 'cvb-hoja-asa'));
    const fila = (ico, t, sub, href, id) => {
      const a = el('a', 'cvb-hoja-it'); a.href = href;
      const i = el('span', 'cvb-hoja-ico'); i.innerHTML = ico; a.appendChild(i);
      const tx = el('span', 'cvb-hoja-tx'); tx.appendChild(el('b', null, t)); if (sub) tx.appendChild(el('small', null, sub)); a.appendChild(tx);
      if (id) { a.setAttribute('data-cvb-sec', id); seccionClic(a, id); a.addEventListener('click', () => cerrarMas()); }
      caja.appendChild(a); return a;
    };
    if (yo && yo.conectado) {
      const quien = el('div', 'cvb-hoja-quien'); quien.append(avatar(yo, 'grande'));
      const q = el('div', 'cvb-menu-quien'); q.append(el('b', null, yo.nombre)); if (yo.usuario) q.append(el('span', null, '@' + String(yo.usuario).toLowerCase())); quien.append(q);
      if (yo.monedas != null) { const m = el('span', 'cvb-monedas cvb-monedas--quieta'); m.innerHTML = moneda(18); m.appendChild(el('span', null, num(yo.monedas))); quien.append(m); }
      caja.appendChild(quien);
    }
    fila(ICO.inicio, _L('Inicio', 'Home'), _L('Todo el club en una mirada', 'The whole club at a glance'), WEBI + '/', 'inicio');
    fila(ICO.wiki, 'CV Wiki', _L('El lore, los efectos y los personajes del club', 'Club lore, inside jokes, and characters'), WEBI + '/wiki', 'wiki');
    fila(ICO.podcast, 'CV Podcast', _L('El programa del club: los episodios y Full Fat Search', 'The club show: episodes and Full Fat Search'), POD, 'podcast');
    fila(ICO.bajar, _L('Descargá la app', 'Get the app'), _L('Android, iPhone, Windows y más', 'Android, iPhone, Windows and more'), WEBI + '/descargar');
    caja.appendChild(el('hr'));
    if (yo && yo.conectado) {
      fila(ICO.yo, _L('Mi cuenta', 'My account'), null, WEBI + '/cuenta');
      filaIdioma(caja);
      fila(ICO.salir, _L('Salir', 'Sign out'), null, salir);
    } else {
      filaIdioma(caja);
      const b = el('div', 'cvb-hoja-botones');
      const a = enlaceCuenta('cvb-entrar', _L('Entrar', 'Sign in'), false);
      const r = enlaceCuenta('cvb-crear', _L('Crear cuenta', 'Sign up'), true);
      if (enEntrar) for (const [x, tab] of [[a, 'login'], [r, 'register']]) x.addEventListener('click', (e) => { cerrarMas(); if (alFormulario(tab)) e.preventDefault(); });
      b.append(a, r); caja.appendChild(b);
    }
    hoja.appendChild(caja);
    hoja.addEventListener('click', (e) => { if (e.target === hoja) cerrarMas(); });
    arrastrable(hoja, caja);
    document.body.appendChild(hoja);
    marcar(); // (en "Más" tambien se ve en que seccion se esta)
    requestAnimationFrame(() => hoja && hoja.classList.add('es-abierta'));
  }
  // El idioma en "Más": en el celular el ES · EN no siempre entra arriba (barra.css). Abre la misma hoja que en
  // Configuración del chat (abrirLista). En el chat no va: ahi se elige en Configuración
  function filaIdioma(caja) {
    const id = window.__cvIdioma;
    if (!id || enChatHost) return;
    const ahora = id.actual(), NOMBRES = { es: 'Español', en: 'English' };
    const b = el('button', 'cvb-hoja-it'); b.type = 'button'; b.setAttribute('aria-haspopup', 'dialog');
    const i = el('span', 'cvb-hoja-ico'); i.innerHTML = ICO.globo;
    const tx = el('span', 'cvb-hoja-tx'); tx.append(el('b', null, _L('Idioma', 'Language')), el('small', null, NOMBRES[ahora]));
    b.append(i, tx);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      abrirLista({ titulo: _L('Idioma', 'Language'), filas: Object.keys(NOMBRES).map((c) => ({ t: NOMBRES[c], letras: c.toUpperCase(), actual: c === ahora, elegir: () => id.elegir(c) })) });
    });
    caja.appendChild(b);
  }
  function cerrarMas() { if (hoja) { const h = hoja; hoja = null; h.classList.remove('es-abierta'); setTimeout(() => h.remove(), 200); } }
  // Una hoja como "Más" para elegir una cosa de una lista: el idioma en Configuración del chat (i18n.js; el dueño eligió
  // esa forma el 11/12/2026). op: { titulo, sub, filas: [{ t, sub, imagen (url) | icono (de ICO) | letras, actual,
  // elegir() }] }. Es la misma hoja que "Más": atrás (cv-celu-atras.js), tocar afuera y bajarla con el dedo la cierran
  function abrirLista(op) {
    if (hoja) hoja.remove();
    hoja = el('div', 'cvb-hoja cvb-hoja--lista'); hoja.setAttribute('role', 'dialog'); hoja.setAttribute('aria-label', (op && op.titulo) || _L('Elegir', 'Choose'));
    const caja = el('div', 'cvb-hoja-caja');
    caja.appendChild(el('div', 'cvb-hoja-asa'));
    if (op && op.titulo) caja.appendChild(el('div', 'cvb-hoja-tit', op.titulo));
    if (op && op.sub) caja.appendChild(el('div', 'cvb-hoja-sub', op.sub));
    let marcada = null;
    for (const f of (op && op.filas) || []) {
      const b = el('button', 'cvb-hoja-it' + (f.actual ? ' es-actual' : '')); b.type = 'button';
      const i = el('span', 'cvb-hoja-ico');
      if (f.imagen) { const im = el('img'); im.src = f.imagen; im.alt = ''; i.appendChild(im); } else if (f.icono && ICO[f.icono]) i.innerHTML = ICO[f.icono]; else if (f.letras) i.appendChild(el('span', 'cvb-hoja-letras', f.letras));
      const tx = el('span', 'cvb-hoja-tx'); tx.appendChild(el('b', null, f.t)); if (f.sub) tx.appendChild(el('small', null, f.sub));
      b.append(i, tx);
      if (f.actual) { b.setAttribute('aria-current', 'true'); const tl = el('span', 'cvb-hoja-tilde'); tl.innerHTML = ICO.tilde; b.appendChild(tl); marcada = b; }
      b.addEventListener('click', () => { cerrarMas(); if (!f.actual && typeof f.elegir === 'function') f.elegir(); });
      caja.appendChild(b);
    }
    hoja.appendChild(caja);
    hoja.addEventListener('click', (e) => { if (e.target === hoja) cerrarMas(); });
    arrastrable(hoja, caja);
    document.body.appendChild(hoja);
    // (con muchas filas, la elegida a la vista: la hoja muestra hasta el 85% de la pantalla)
    if (marcada) {
      const dentro = marcada.getBoundingClientRect().top - caja.getBoundingClientRect().top + caja.scrollTop;
      if (dentro + marcada.offsetHeight > caja.clientHeight) caja.scrollTop = dentro - (caja.clientHeight - marcada.offsetHeight) / 2;
    }
    requestAnimationFrame(() => hoja && hoja.classList.add('es-abierta'));
    // Con teclado (en la compu va en el medio de la pantalla, barra.css): Escape la cierra a ella sola, antes que la
    // ventana de atras (Configuracion tambien se cierra con Escape), y la elegida queda con el foco
    const h = hoja;
    const tecla = (e) => {
      if (hoja !== h) { window.removeEventListener('keydown', tecla, true); return; }
      if (e.key !== 'Escape') return;
      e.preventDefault(); e.stopImmediatePropagation();
      window.removeEventListener('keydown', tecla, true);
      cerrarMas();
    };
    window.addEventListener('keydown', tecla, true);
    if (marcada && window.matchMedia('(min-width: 769px)').matches) { try { marcada.focus({ preventScroll: true }); } catch { /* nada */ } }
  }
  // El boton atras del celular en el chat (cv-celu-atras.js): lo de la barra que este abierto (la hoja "Más", el
  // buscador, los menus y paneles de arriba), de a uno. Con la app 1.1.3 atras no lo cerraba (6/12/2026)
  const menuAbierto = () => document.querySelector('.cvb-menu:not([hidden]), .cvb-panel:not([hidden])');
  function hayAbierto() { return !!hoja || !!(capaBuscar && !capaBuscar.hidden) || !!menuAbierto(); }
  function atrasBarra() {
    if (hoja) { cerrarMas(); return true; }
    if (capaBuscar && !capaBuscar.hidden) { cerrarBusqueda(); return true; }
    if (menuAbierto()) { cerrarMenus(); return true; }
    return false;
  }
  // Bajar la hoja con el dedo, como las demas hojas del chat (el dueño, 5/12/2026: "no anda bien la manija"): desde la
  // manija y la parte de arriba siempre, y desde la lista cuando ya esta arriba de todo. Sigue al dedo; al soltar se
  // cierra si se bajo bastante (un tercio) o rapido, y si no vuelve a su lugar
  function arrastrable(h, caja) {
    let y0 = null, x0 = 0, t0 = 0, dy = 0, activo = false, desdeArriba = false;
    caja.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) { y0 = null; return; }
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0; activo = false;
      const t = e.target instanceof Element ? e.target : null;
      desdeArriba = y0 - caja.getBoundingClientRect().top < 64 || !!(t && t.closest('.cvb-hoja-asa, .cvb-hoja-quien'));
    }, { passive: true });
    caja.addEventListener('touchmove', (e) => {
      if (y0 === null) return;
      const y = e.touches[0].clientY, d = y - y0;
      if (!activo) {
        if (Math.abs(d) < 8) return;
        // (de costado, para arriba, o la lista todavia puede subir: no es para la hoja)
        if (Math.abs(e.touches[0].clientX - x0) > Math.abs(d) || d < 0 || (!desdeArriba && caja.scrollTop > 0)) { y0 = null; return; }
        activo = true; y0 = y; t0 = Date.now(); caja.style.transition = 'none';
      }
      dy = Math.max(0, y - y0);
      caja.style.transform = 'translateY(' + dy + 'px)';
      h.style.background = 'rgba(0, 0, 0, ' + (0.55 * Math.max(0, 1 - dy / Math.max(1, caja.offsetHeight))).toFixed(3) + ')';
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    const soltar = () => {
      const era = activo, rapido = dy / Math.max(1, Date.now() - t0);
      y0 = null; activo = false;
      if (!era) return;
      caja.style.transition = ''; caja.style.transform = ''; h.style.background = '';
      if (dy > caja.offsetHeight / 3 || (rapido > 0.5 && dy > 24)) cerrarMas();
    };
    caja.addEventListener('touchend', soltar, { passive: true });
    caja.addEventListener('touchcancel', soltar, { passive: true });
  }

  // En el chat (compu): las monedas y la campanita del chat pasan a la barra (sus paneles son los del chat). En el
  // celular quedan donde estaban (arriba de la lista de canales): ahi no hay barra de arriba
  const compu = () => window.matchMedia('(min-width: 761px)').matches;
  function traerDelChat() {
    const der = document.getElementById('cvb-der');
    if (!der) return;
    const yo = der.querySelector('.cvb-yo-caja');
    const mens = der.querySelector('.cvb-mensajes');
    // (el mismo orden que en la web: las monedas, los mensajes, la campanita y quien entro)
    const antesDe = { 'puente-monedas-btn': mens || yo, 'puente-campana-btn': yo };
    for (const id of ['puente-monedas-btn', 'puente-campana-btn']) {
      const b = document.getElementById(id);
      if (!b) continue;
      if (compu()) {
        if (b.parentNode !== der && !b.__cvbDe) b.__cvbDe = b.parentNode;
        if (b.parentNode !== der || b.nextSibling !== antesDe[id]) der.insertBefore(b, antesDe[id]);
        b.classList.add('cvb-del-chat');
      } else if (b.parentNode === der && b.__cvbDe && b.__cvbDe.isConnected) { b.__cvbDe.appendChild(b); b.classList.remove('cvb-del-chat'); }
    }
  }

  // Mientras se escribe en el celular (teclado abierto), la barra de abajo se va: deja lugar
  function escribiendo() {
    const a = document.activeElement;
    if (!a || a === document.body) return false;
    if (a.closest && a.closest('.cvb-capa-buscar')) return false;
    if (a.isContentEditable || a.tagName === 'TEXTAREA') return true;
    return a.tagName === 'INPUT' && !/^(button|checkbox|radio|range|color|file|submit|reset|image|hidden)$/i.test(a.type || '');
  }
  const mirarTeclado = () => document.documentElement.classList.toggle('cvb-escribiendo', escribiendo());
  document.addEventListener('focusin', mirarTeclado);
  document.addEventListener('focusout', () => setTimeout(mirarTeclado, 50));

  function start() {
    if (!enChat) {
      document.documentElement.classList.add('cvb-con-barra');
      if (enApp) document.documentElement.classList.add('cvb-app');
      barra(null); barraAbajo(null);
    }
    // (en el chat, quien es lo sabe el chat; igual se pregunta, para la barra y para la pagina)
    fetch(CHAT + '/puente/api/cuenta/yo', { credentials: 'include', cache: 'no-store' })
      .then(r => r.json()).catch(() => null)
      .then(yo => {
        if (!enChat) { barra(yo); barraAbajo(yo); }
        // Quien es, para la pagina (el foro: publicar y responder)
        window.__cvYo = yo || { conectado: false };
        try { document.dispatchEvent(new CustomEvent('cv-yo', { detail: window.__cvYo })); } catch { /* nada */ }
      });
    if (enApp) {
      // (abrir y cerrar el menu de la izquierda: la barra de abajo sube y baja con el en ese momento, barra.css)
      const cuerpo = document.getElementById('app-body');
      if (cuerpo) new MutationObserver(charla).observe(cuerpo, { attributes: true, attributeFilter: ['class'] });
      charla();
      // (lo que se ve adentro del chat cambia sin que la barra se entere: se mira seguido, es barato)
      setInterval(() => {
        marcar(); traerDelChat();
        // (adentro de un juego, en el celular, la barra de abajo deja toda la pantalla)
        let jugando = false; try { jugando = abiertoEnApp(window.puenteJuegos) && window.puenteJuegos.juego && window.puenteJuegos.juego() !== 'juegos'; } catch { /* no */ }
        document.documentElement.classList.toggle('cvb-jugando', jugando);
      }, 1200);
      window.addEventListener('resize', traerDelChat);
      // (los botones de la izquierda del chat tambien cambian de seccion)
      document.addEventListener('click', () => setTimeout(marcar, 80), true);
    }
    // Adentro de CV Chat: la web y el foro se abren ahi mismo, en la misma ventana (la web se deja mostrar
    // adentro de CV Chat y de ninguna otra pagina: Caddyfile). El Marketplace abre el de CV Chat, y lo que
    // lleva al chat lo abre CV Chat sin recargarse (un canal o un mensaje; si no, #circulo-vicioso)
    if (enChat) {
      const donde = () => {
        const p = location.pathname.replace(/^\/en(?=\/|$)/, '');
        const t = enForo ? 'CV Foro' : /^\/wiki/.test(p) ? 'CV Wiki' : enPodcast || /^\/podcast/.test(p) ? 'CV Podcast' : p.startsWith('/full-fat-search') ? 'Full Fat Search' : 'Círculo Vicioso';
        try { window.parent.postMessage({ cv: 'donde', titulo: t, url: location.href }, CHAT); } catch { /* nada */ }
      };
      donde();
      addEventListener('popstate', donde);
      // El boton atras del celular (la app de Android desde la 1.1.3, y Chrome): el chat le pregunta primero a esta
      // pagina (cv-foro-app.js). Cierra lo que haya abierto arriba (cvAtrasPagina: el editor grande, la lista de me
      // gusta, el menu de compartir, el buscador...), y si no hay nada vuelve a la pagina anterior de este marco (de un
      // tema al feed). Si tampoco hay, contesta que no: el chat cierra el foro (el dueño, 6/12/2026: atras con el
      // cuadro de responder o el editor abiertos llevaba a los canales del chat)
      addEventListener('message', (e) => {
        if (e.source !== window.parent || e.origin !== CHAT || !e.data || e.data.cv !== 'atras') return;
        let hecho = false;
        try { hecho = typeof window.cvAtrasPagina === 'function' && !!window.cvAtrasPagina(); } catch { /* sigue */ }
        // (solo la historia de este marco: con history.back() sin nada atras en el marco se iba el chat entero. Y el
        // inicio del foro o de la web es la pantalla principal: desde ahi se sale, aunque detras haya paginas de antes,
        // de cuando se volvio a tocar "Foro")
        if (!hecho && !(/^\/(?:en\/?)?$/.test(location.pathname) && !location.search)) {
          try {
            if (window.navigation && window.navigation.canGoBack) {
              const r = window.navigation.back();
              if (r && r.finished) { r.committed.catch(() => {}); r.finished.catch(() => {}); }
              hecho = true;
            } else if (!window.navigation && typeof window.cvForoPuedeVolver === 'function' && window.cvForoPuedeVolver()) {
              history.back();
              hecho = true;
            }
          } catch { /* sigue */ }
        }
        try { window.parent.postMessage({ cv: 'atras-listo', n: e.data.n, hecho }, CHAT); } catch { /* nada */ }
      });
      // Celular: deslizar desde el borde izquierdo abre el menu de CV Chat, como en el chat (desde ahi se sale del foro;
      // lo pidio el dueño el 4/12, en lugar de la ✕; vuelto a poner el 16/12/2026). No desde algo que se corre de costado
      // ni con el editor grande abierto (sin el "ir atras" del navegador al deslizar de costado: se iba el chat entero,
      // no solo esta pagina)
      try { document.documentElement.style.overscrollBehaviorX = 'none'; document.body.style.overscrollBehaviorX = 'none'; } catch { /* sigue */ }
      let x0 = null, y0 = 0;
      const corrido = (n) => { for (; n && n !== document.body; n = n.parentElement) if (n.scrollLeft > 0) return true; return false; };
      addEventListener('touchstart', (e) => {
        const t = e.touches[0];
        x0 = e.touches.length === 1 && t.clientX < 40 && !corrido(e.target) && !document.documentElement.classList.contains('ed-abierto') ? t.clientX : null;
        y0 = t.clientY;
      }, { passive: true });
      addEventListener('touchend', (e) => {
        if (x0 === null) return;
        const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
        x0 = null;
        if (dx >= 60 && Math.abs(dy) < Math.abs(dx)) { try { window.parent.postMessage({ cv: 'menu' }, CHAT); } catch { /* nada */ } }
      }, { passive: true });
      document.addEventListener('click', (e) => {
        const a = e.target.closest && e.target.closest('a[href]');
        if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
        let u; try { u = new URL(a.href, location.href); } catch { return; }
        if (u.origin === PODCAST) { e.preventDefault(); e.stopImmediatePropagation(); location.href = WEBI + '/podcast' + u.search; return; }
        if (u.origin === WEB || u.origin === 'https://www.' + DOM || u.origin === FORO || u.origin === MK) {
          if (u.origin === MK || (u.origin !== FORO && /^(?:\/en)?\/marketplace\/?$/.test(u.pathname))) { e.preventDefault(); e.stopImmediatePropagation(); window.parent.postMessage({ cv: 'marketplace' }, CHAT); return; }
          // (en una pestaña nueva no: aca mismo)
          if (a.target && a.target !== '_self') { e.preventDefault(); e.stopImmediatePropagation(); location.href = u.href; }
          return;
        }
        // la pagina de los Juegos (juegos.<dominio>): adentro de CV Chat, sus Juegos
        if (u.origin === JUEGOS) { e.preventDefault(); e.stopImmediatePropagation(); window.parent.postMessage({ cv: 'juegos' }, CHAT); return; }
        if (u.origin !== CHAT) return;
        e.preventDefault(); e.stopImmediatePropagation();
        window.parent.postMessage({ cv: 'chat', url: u.href }, CHAT);
      }, true);
    }
  }
  window.cvBarra = { buscar: (q) => { abrirBusqueda(); if (capaBuscar && capaBuscar.__form) capaBuscar.__form.__poner(q); }, ir: (id) => (enApp ? irEnApp(id) : null), marcar, abierto: hayAbierto, atras: atrasBarra, lista: abrirLista };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

// Traductor liviano de la biblioteca de Juegos y juegos en pantalla (#puente-juegos)
(function () {
  if (window.__cvJuegosI18n) return;
  var MAPA = {"Juegos": "Games", "Crear partida": "Create match", "Nueva partida": "New match", "Mesas abiertas": "Open tables", "Tus partidas": "Your matches", "Desafíos": "Challenges", "Ranking": "Ranking", "Ranking del mes": "Monthly ranking", "Reglas": "Rules", "Jugar contra la compu": "Play vs CPU", "Contra la compu": "vs CPU", "Mesa abierta": "Open table", "Desafiar a alguien": "Challenge someone", "Jugar": "Play", "Unirme": "Join", "Mirar": "Watch", "Volver": "Back", "Salir": "Exit", "Cancelar": "Cancel", "Copiar enlace": "Copy link", "Esperando rival": "Waiting for opponent", "En curso": "In progress", "Tu turno": "Your turn", "Turno del rival": "Opponent's turn", "¡Ganaste!": "You won!", "Perdiste": "You lost", "Empate": "Draw", "Revancha": "Rematch", "Rendirse": "Resign", "Ofrecer tablas": "Offer draw", "Aceptar": "Accept", "Rechazar": "Decline", "Cerrar": "Close", "Pasar": "Pass", "Listo": "Ready", "Empezar": "Start", "Argentino, 1 contra 1": "Argentine card game, 1v1", "8 bolas, 1 contra 1": "8-ball, 1v1", "1 contra 1, con o sin reloj": "1v1, with or without clock", "El MissionRisk de siempre": "Classic world conquest strategy", "Neón, solo o 1 contra 1, 5 vidas": "Neon, solo or 1v1, 5 lives", "CS 1.6 · hasta 12 jugadores": "CS 1.6 · up to 12 players", "Salas, Javos y muebles": "Rooms, Javos & furniture", "La capa 1 de la realidad te defraudó. Es momento de pasar a la capa 2.": "Layer 1 of reality let you down. Time to move to Layer 2.", "Chino desde cero · HSK 1 a 3": "Chinese from scratch · HSK 1 to 3", "Física elástica · niveles y ranking por tiempo": "Elastic physics · levels & time ranking", "Batalla por turnos · hasta 6 jugadores": "Turn-based battle · up to 6 players", "Irse al mazo": "Fold", "Quiero": "Accept", "No quiero": "Decline", "Lisas": "Solids", "Rayadas": "Stripes", "Bola blanca": "Cue ball", "Blancas": "White", "Negras": "Black", "Sin reloj": "No clock", "Jaque": "Check", "Jaque mate": "Checkmate", "Refuerzos": "Reinforcements", "Atacar": "Attack", "Reagrupar": "Regroup", "Terminar turno": "End turn", "Cartas": "Cards", "Misión": "Mission", "Jugar solo": "Play solo", "1 contra 1": "1v1", "5 vidas": "5 lives"};
  var PATRONES = [
    [/^1\s+en\s+la\s+ciudad$/, '1 in the city'],
    [/^(\d+)\s+en\s+la\s+ciudad$/, '$1 in the city'],
    [/^1\s+en\s+el\s+hotel$/, '1 in the hotel'],
    [/^(\d+)\s+en\s+el\s+hotel$/, '$1 in the hotel'],
    [/^1\s+jugando$/, '1 playing'],
    [/^(\d+)\s+jugando$/, '$1 playing'],
    [/^1\s+en\s+la\s+sala$/, '1 in lobby'],
    [/^(\d+)\s+en\s+la\s+sala$/, '$1 in lobby'],
    [/^1\s+partida\s+ahora$/, '1 match now'],
    [/^(\d+)\s+partidas\s+ahora$/, '$1 matches now'],
    [/^1\s+mesa\s+esperando$/, '1 table waiting'],
    [/^(\d+)\s+mesas\s+esperando$/, '$1 tables waiting'],
    [/^(.+)\s+busca\s+rival$/, '$1 is looking for an opponent'],
    [/^Turno\s+de\s+(.+)$/, "$1's turn"]
  ];
  var aplicando = false;
  function langActual() {
    try {
      if (window.i18n && typeof window.i18n.getLocale === 'function') {
        var l = String(window.i18n.getLocale() || '').toLowerCase().split(/[-_]/)[0];
        if (l === 'en' || l === 'es') return l;
      }
    } catch (_) {}
    try {
      var m = document.cookie.match(/(?:^|;\s*)cv_lang=([^;]+)/);
      if (m) { var c = decodeURIComponent(m[1]).trim().toLowerCase().split(/[-_]/)[0]; if (c === 'en' || c === 'es') return c; }
    } catch (_) {}
    return 'es';
  }
  function tr(str, lang) {
    if (!str || lang !== 'en') return str;
    var t = str.trim();
    if (MAPA[t]) return str.replace(t, MAPA[t]);
    for (var i = 0; i < PATRONES.length; i++) if (PATRONES[i][0].test(t)) return t.replace(PATRONES[i][0], PATRONES[i][1]);
    return str;
  }
  function aplicar() {
    var root = document.getElementById('puente-juegos');
    if (!root || aplicando) return;
    var lang = langActual();
    aplicando = true;
    try {
      var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), n;
      while ((n = w.nextNode())) {
        var p = n.parentElement;
        if (!p || p.tagName === 'SCRIPT' || p.tagName === 'STYLE') continue;
        if (lang === 'es') { if (n._cvJgEs !== undefined && n.nodeValue !== n._cvJgEs) n.nodeValue = n._cvJgEs; }
        else { var cur = n.nodeValue || '', out = tr(cur, lang); if (out !== cur) { if (n._cvJgEs === undefined) n._cvJgEs = cur; n.nodeValue = out; } }
      }
    } finally { aplicando = false; }
  }
  var tm = null;
  function iniciar() {
    if (!document.body) return;
    new MutationObserver(function () {
      if (aplicando || !document.getElementById('puente-juegos')) return;
      clearTimeout(tm); tm = setTimeout(aplicar, 45);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    aplicar();
  }
  window.addEventListener('i18n:changed', aplicar);
  window.addEventListener('cv:idioma', aplicar);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
  window.__cvJuegosI18n = { aplicar: aplicar };
})();

// Selector de idioma ES/EN en la barra del club (web, foro y juegos) + traduccion de circulovicioso.club
(function () {
  if (window.__cvSitioI18n) return;
  window.__cvSitioI18n = true;
  var MAPA = {"Ir al contenido": "Skip to content", "Club social de gordos internet del tipo GGG": "An internet social club for the terminally online", "El chat, el foro, los juegos, el Marketplace, el podcast y la wiki del club, con una sola cuenta.": "The club's chat, forum, games, Marketplace, podcast, and wiki — all with one account.", "Crear cuenta": "Create account", "Entrar": "Sign in", "Todo CV": "All of CV", "El chat del club, en vivo": "The club chat, live", "Los canales del club, los mensajes directos, los juegos y la gente, en vivo durante el programa y toda la semana.": "Club channels, direct messages, games, and the community — live during the show and all week long.", "Entrar a CV Chat →": "Open CV Chat →", "Foro": "Forum", "Lo que se está hablando": "What everyone's talking about", "Temas, debates, artículos y años de historia del club. Con la misma cuenta que el chat.": "Topics, debates, articles, and years of club history. Same account as the chat.", "Ir a CV Foro →": "Go to CV Forum →", "Juegos": "Games", "Contra la compu o contra la gente del club": "Play against the CPU or club members", "Truco, Pool, Ajedrez, GlobalSiege, Curveball y más. Se puede jugar sin cuenta.": "Truco, Pool, Chess, GlobalSiege, Curveball, and more. Play with no account required.", "Ver CV Juegos →": "Browse CV Games →", "Armá tu Javo y tu sala. Se puede probar sin cuenta.": "Make your Javo and your room. You can try it without an account.", "Compra, venta y servicios del club": "Club classifieds, goods & services", "Lo que publican los miembros, sin comisiones: se arregla por mensaje en el chat.": "Posted by club members with zero fees: arrange everything directly via chat message.", "Ver CV Marketplace →": "Open CV Marketplace →", "El programa del club, en pausa": "The club's show, on hiatus", "Buscar": "Search", "Ir a CV Podcast →": "Go to CV Podcast →", "El lore, los efectos y los personajes": "The lore, sound effects & characters", "La wiki del club, escrita por la comunidad.": "The club encyclopedia, written by the community.", "Ver CV Wiki →": "Open CV Wiki →", "la app": "the app", "CV Chat en tu celular y tu PC": "CV Chat on your phone and PC", "El chat, el foro y los juegos del club, con avisos cuando te escriben.": "The club's chat, forum, and games with instant message notifications.", "El podcast se encuentra en pausa indefinida, podés ver los episodios en": "The podcast is currently on indefinite hiatus — you can watch past episodes on", "Ir al canal": "Visit channel", "Entrar a CV Chat": "Open CV Chat", "último episodio": "latest episode", "Todos los episodios ↗": "All episodes ↗", "¿En qué episodio se dijo…?": "Which episode was it said in…?", "Buscá cualquier palabra en todo lo que se habló en el programa.": "Search any word across everything ever said on the show.", "redes": "socials", "compra, venta y servicios del club": "club classifieds, goods & services", "Lo que publican los miembros en CV Chat. La compra, el pago y la entrega quedan entre ustedes: se arregla por mensaje en el chat.": "Items and services posted by members on CV Chat. Purchase, payment, and delivery are arranged directly between you via chat.", "Para escribirle a alguien o publicar lo tuyo, hacete una cuenta en CV Chat: es gratis y sin comisiones.": "To message a seller or post your own listing, create a free CV Chat account — zero fees.", "Crear mi cuenta": "Create my account", "Publicar en CV Chat": "Post on CV Chat", "Mis publicaciones": "My listings", "Todo": "All", "Productos": "Products", "Servicios": "Services", "Lo más nuevo": "Newest", "Más barato": "Lowest price", "Más caro": "Highest price", "ya vencidas": "expired", "No se renovaron en 90 días: puede que ya no estén disponibles.": "Not renewed in 90 days — may no longer be available.", "Ver más": "See more", "Escribirle en CV Chat": "Message on CV Chat", "Ver en CV Chat": "View on CV Chat", "Solo para miembros": "Members only", "La compra y venta del club es para los que tienen cuenta. Entrá con tu cuenta de CV Chat (la misma del foro) para verlo.": "The club marketplace is for registered members. Sign in with your CV Chat account (same as the forum) to view it.", "Iniciar sesión": "Sign in", "Crear una cuenta": "Create an account", "cv coins · en vivo": "cv coins · live", "La economía del club": "The club economy", "Las CV Coins de todas las cuentas juntas: cuántas hay, cuántas se crearon y se gastaron esta semana, y cómo está la economía. Nunca se muestra lo de nadie en particular.": "Combined CV Coins across all accounts: total supply, weekly minted and spent, and overall economic health. Individual balances are never shown.", "Cómo está": "Current status", "Juntando los números…": "Gathering numbers…", "Ver el panel completo en CV Chat": "View full dashboard in CV Chat", "Descargá CV Chat": "Download CV Chat", "iPhone, Mac y más": "iPhone, Mac and more", "Buscar en los episodios (Full Fat Search)": "Search the episodes (Full Fat Search)", "Los integrantes de Círculo Vicioso": "The members of Círculo Vicioso", "Lo tuyo": "Your stuff", "celular": "mobile", "Bajala de Google Play": "Get it on Google Play", "iPhone y iPad": "iPhone & iPad", "Bajala de Microsoft Store": "Get it on Microsoft Store", "¿Preferís el instalador?": "Prefer the standalone installer?", "Bajalo de acá": "Download it here", "Cargando…": "Loading…", "La app": "The app", "Privacidad": "Privacy", "Contacto": "Contact"};
  var langElegido = window.__cvLang.elegido, leerLang = window.__cvLang.actual;
  function guardarLang(lang) {
    try {
      var h = location.hostname || '';
      var dom = h === 'circulovicioso.club' || h.endsWith('.circulovicioso.club') ? '; Domain=.circulovicioso.club' : '';
      var sec = location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = 'cv_lang=' + encodeURIComponent(lang) + '; Path=/; Max-Age=31536000; SameSite=Lax' + dom + sec;
      localStorage.setItem('cv_lang', lang);
    } catch (_) {}
    try {
      fetch('https://chat.circulovicioso.club/puente/api/idioma', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idioma: lang })
      }).catch(function () {});
    } catch (_) {}
  }
  function elegirLang(c) {
    var otro = document.documentElement.getAttribute('data-otro');
    if (otro) { // (el foro: la misma pagina, en ese idioma)
      if (langElegido() !== c) guardarLang(c);
      if (leerLang() !== c) location.href = otro;
      return;
    }
    if (langElegido() === c) return;
    guardarLang(c);
    location.reload();
  }
  // (para la fila "Idioma" de "Más", arriba)
  window.__cvIdioma = { actual: leerLang, elegir: elegirLang };
  function montarPillBarra() {
    var h = location.hostname || '';
    if (h.indexOf('chat.') === 0) return;
    var der = document.getElementById('cvb-der');
    if (!der || der.querySelector('.cvb-lang-pill')) return;
    var actual = leerLang();
    var wrap = document.createElement('div');
    wrap.className = 'cvb-lang-pill';
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', 'Idioma / Language');
    ['es', 'en'].forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button'; b.dataset.lang = c; b.textContent = c.toUpperCase();
      b.classList.toggle('activo', c === actual);
      b.addEventListener('click', function () { elegirLang(c); });
      wrap.appendChild(b);
    });
    der.insertBefore(wrap, der.firstChild);
  }
  function traducirSitio() {
    var h = location.hostname || '';
    if (h !== 'circulovicioso.club' && h !== 'www.circulovicioso.club') return;
    if (leerLang() !== 'en' || !document.body) return;
    document.documentElement.lang = 'en';
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null), n;
    while ((n = w.nextNode())) {
      var p = n.parentElement;
      if (!p || p.tagName === 'SCRIPT' || p.tagName === 'STYLE' || p.closest('#cvb, .cvb-lang-pill')) continue;
      var cur = n.nodeValue || '';
      var t = cur.replace(/\s+/g, ' ').trim();
      if (MAPA[t]) n.nodeValue = cur.replace(t, MAPA[t]);
    }
    // Y lo escrito adentro de un campo, o lo que se lee en voz alta (el buscador del podcast, las fotos)
    ['placeholder', 'aria-label', 'alt', 'title'].forEach(function (a) {
      document.querySelectorAll('[' + a + ']').forEach(function (e) { var t = MAPA[e.getAttribute(a).trim()]; if (t && !e.closest('#cvb, .cvb-lang-pill')) e.setAttribute(a, t); });
    });
  }
  function arrancar() {
    montarPillBarra();
    traducirSitio();
    if (document.body) {
      new MutationObserver(function () { montarPillBarra(); }).observe(document.body, { childList: true, subtree: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar);
  else arrancar();
})();
