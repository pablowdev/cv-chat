// CV Chat: lo de cada persona en la web del foro (src/foroWeb.js arma las paginas, iguales para todos). Con la sesion de
// la cuenta (la misma barra de arriba, barra.js, dice quien es): el cuadro para publicar, el de responder, los me gusta y
// "Mis publicaciones". Para escribir abre escondida la pagina puente del chat (/foro-puente, foroPuente.cliente.js), que
// publica por la misma conexion que la app. Sin sesion, "Entrar" lleva al chat y vuelve aca.
// Tambien: el menu de compartir, los fijados (ocultarlos, ver los otros) y el cuadro de publicar en el celu (el +).
// Los textos, en el idioma de la pagina (foroWeb.js: en castellano, y en ingles en /en/...).
(function () {
  'use strict';
  // Mercado Libre (foroWeb.js tarjetaEnlace): si la foto de un meli.la no carga, se esconde y queda la bolsa de abajo
  // (si no, Chrome dibuja encima el icono de foto rota). Para todas las paginas, con o sin sesion
  const fotoRota = (i) => { if (i && i.tagName === 'IMG' && i.closest && i.closest('.ml-foto')) i.classList.add('rota'); };
  document.addEventListener('error', (e) => fotoRota(e.target), true);
  document.querySelectorAll('.ml-foto img').forEach((i) => { if (i.complete && !i.naturalWidth) fotoRota(i); });
  const EN = document.documentElement.lang === 'en';
  const L = (es, en) => (EN ? en : es);
  // Una direccion del foro en el idioma de la pagina (como R en foroWeb.js)
  const EN_INGLES = { tema: 'topic', buscar: 'search', siguiendo: 'following' };
  const R = (dir) => (EN ? '/en' + dir.replace(/^\/(tema|buscar|siguiendo)(?=[/?#]|$)/, (_, x) => '/' + EN_INGLES[x]) : dir);
  let C = {};
  try { C = JSON.parse(document.body.getAttribute('data-foro') || '{}'); } catch { C = {}; }
  if (!C.chat) return;
  // Lo que escucha cada pagina en window o document (el scroll del indice, guardar el borrador, ...): con la señal de su
  // pagina. Las paginas por las que se paso quedan guardadas para volver con "atras" (irA, mas abajo) y siguen
  // escuchando; cuando una sale de lo guardado, se apaga todo lo suyo
  let pagAc = new AbortController();
  const conSenal = (o) => Object.assign({}, o || {}, { signal: pagAc.signal });
  const $ = (s, r) => (r || document).querySelector(s);
  // El indice del articulo (columna de la derecha de un tema): marca el titulo que se esta leyendo; tocar uno va hasta ahi
  function indice() {
    const links = Array.from(document.querySelectorAll('[data-indice]'));
    if (!links.length) return;
    const titulos = links.map((a) => document.getElementById(a.dataset.indice)).filter(Boolean);
    const marcar = () => {
      let actual = null;
      for (const h of titulos) { if (h.getBoundingClientRect().top <= 110) actual = h; else break; }
      for (const a of links) a.classList.toggle('activo', !!actual && a.dataset.indice === actual.id);
    };
    let pedido = false;
    addEventListener('scroll', () => { if (pedido) return; pedido = true; requestAnimationFrame(() => { pedido = false; marcar(); }); }, conSenal({ passive: true }));
    for (const a of links) a.addEventListener('click', (e) => {
      const h = document.getElementById(a.dataset.indice);
      if (!h) return;
      e.preventDefault();
      h.scrollIntoView({ behavior: 'smooth', block: 'start' });
      try { history.replaceState(history.state, '', '#' + h.id); } catch { /* sin historial */ }
    });
    marcar();
  }
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const el = (tag, attrs, ...hijos) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    }
    for (const h of hijos) if (h != null) e.append(h);
    return e;
  };
  const num = (n) => Number(n || 0).toLocaleString(L('es-AR', 'en-US'));
  // Adentro de CV Chat (el boton Foro de la app): sin la barra de la pagina (la de arriba es la de la app)
  const enChat = window.name === 'cv-foro' && window.top !== window;
  if (enChat) document.documentElement.classList.add('en-chat');
  const entrarUrl = () => C.chat + '/?volver=' + encodeURIComponent(location.href.split('#')[0]);
  const ICO = {
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 11.5a8 8 0 0 1-11.7 7.1L4 20l1.3-4.3A8 8 0 1 1 20.5 11.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8.5 11.5h.01M12.5 11.5h.01M16.5 11.5h.01" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
    agrandar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    foto:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 12h14l-4.5-6-3.5 4.5-2.5-3z" fill="currentColor"/><circle cx="8.5" cy="8.5" r="1.6" fill="currentColor"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>',
    link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.3-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg>',
    wa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 13.9c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.6-.1a14 14 0 0 1-1.5-.5 11.4 11.4 0 0 1-4.4-3.9 5 5 0 0 1-1-2.7 2.9 2.9 0 0 1 .9-2.2c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.1.1.3 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6a8.4 8.4 0 0 0 1.6 2 7.6 7.6 0 0 0 2.3 1.4c.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.1.1.6-.1 1.2z"/></svg>',
    tg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.9 4.3 18.7 19.5c-.2 1-.9 1.3-1.7.8l-4.8-3.6-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2 1.8 11.7c-1-.3-1-1 .2-1.5L20.6 3c.9-.3 1.6.2 1.3 1.3z"/></svg>',
    fb: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 8V6.5c0-.8.2-1.3 1.4-1.3H17V2.2C16.7 2.1 15.7 2 14.6 2 12.2 2 10.6 3.4 10.6 6.1V8H8v3.3h2.6V22H14V11.3h2.6L17 8z"/></svg>',
  };

  // ── Avisos cortos y errores (el servidor los manda en ingles), con nuestras palabras ──
  function aviso(txt, ms = 2600) {
    for (const otro of $$('.aviso-flota')) otro.remove();
    const a = el('div', { class: 'aviso-flota', role: 'status' }, txt);
    document.body.appendChild(a);
    setTimeout(() => a.remove(), ms);
  }
  const ERRORES = [
    [/slow down|too fast/i, L('Despacio: estás mandando muy rápido. Esperá unos segundos y probá de nuevo.', 'Slow down: you\'re sending too fast. Wait a few seconds and try again.')],
    [/read-only/i, L('Esta categoría es de solo lectura.', 'This category is read-only.')],
    [/not a member/i, L('No podés escribir en esta categoría.', 'You can\'t post in this category.')],
    [/topic is closed/i, L('Este tema está cerrado: no se puede responder.', 'This topic is closed: no more replies.')],
    [/too long|max \d+ characters/i, L('El texto es demasiado largo.', 'The text is too long.')],
    [/^file too large/i, L('Ese archivo pesa demasiado. Probá con uno más liviano.', 'That file is too big. Try a smaller one.')],
    [/too large/i, L('La foto es demasiado grande.', 'The photo is too big.')],
    [/upload rate limit/i, L('Subiste muchos archivos seguidos. Esperá un minuto y probá de nuevo.', 'You uploaded many files in a row. Wait a minute and try again.')],
    [/low on disk space|failed to store/i, L('Ahora no se pueden subir archivos. Probá de nuevo más tarde.', 'Files can\'t be uploaded right now. Try again later.')],
    [/muted|timed? ?out|timeout/i, L('Ahora no podés escribir: estás silenciado por un rato.', 'You can\'t write right now: you are muted for a while.')],
    [/permission/i, L('Tu cuenta no tiene permiso para eso.', 'Your account doesn\'t have permission for that.')],
    [/role/i, L('Esta categoría es solo para algunos roles.', 'This category is only for some roles.')],
    [/new accounts?|account is too new|wait/i, L('Las cuentas nuevas tienen que esperar un poco antes de publicar.', 'New accounts have to wait a bit before posting.')],
    [/sin sesion/i, L('Se cerró tu sesión: entrá de nuevo.', 'Your session ended: sign in again.')],
    [/only edit your own/i, L('Solo podés editar lo que escribiste vos.', 'You can only edit what you wrote.')],
    [/protected/i, L('Este mensaje está protegido: no se puede cambiar.', 'This message is protected: it can\'t be changed.')],
    [/text message into an image/i, L('Si queda una sola foto, agregale algo de texto.', 'If only one photo is left, add some text.')],
    [/not a forum topic/i, L('Ese tema ya no está.', 'That topic is no longer here.')],
  ];
  const queError = (m) => { const t = String(m || ''); for (const [re, txt] of ERRORES) if (re.test(t)) return txt; return t || L('No se pudo. Probá de nuevo.', 'That didn\'t work. Try again.'); };

  // ── Quien es (lo cuenta barra.js; si no llega, se pregunta) ──
  let yo = null;
  const alYo = [];
  function conYo(fn) { if (yo) fn(yo); else alYo.push(fn); }
  function tengoYo(d) {
    if (yo) return;
    yo = d && typeof d === 'object' ? d : { conectado: false };
    for (const fn of alYo.splice(0)) { try { fn(yo); } catch (err) { console.warn('[foro]', err); } }
  }
  // Quien es, de la pagina anterior (esta pestaña, media hora): el cuadro de responder, "Seguir" y lo propio aparecen con
  // la pagina y no un momento despues (el dueño, 6/12/2026: que no "pestañee"). Despues llega el de verdad (barra.js): se
  // guarda, y si cambio la cuenta (se salio, entro otra), la pagina se vuelve a armar
  const YO_K = 'cvforo-yo';
  let yoReal = false, yoGuardado = false;
  function yoDeVerdad(d) {
    if (yoReal) return;
    yoReal = true;
    const r = d && typeof d === 'object' ? d : { conectado: false };
    try { sessionStorage.setItem(YO_K, JSON.stringify({ en: Date.now(), yo: r })); } catch { /* sin guardar */ }
    if (!yo) { tengoYo(r); return; }
    if (yoGuardado && (!!yo.conectado !== !!r.conectado || String(yo.id || '') !== String(r.id || ''))) { location.reload(); return; }
    Object.assign(yo, r); // (monedas, avisos: al dia)
  }
  document.addEventListener('cv-yo', (e) => yoDeVerdad(e.detail));
  if (window.__cvYo) yoDeVerdad(window.__cvYo);
  if (!yo) {
    try {
      const g = JSON.parse(sessionStorage.getItem(YO_K) || 'null');
      if (g && g.yo && Date.now() - Number(g.en || 0) < 30 * 60e3) { yoGuardado = true; tengoYo(g.yo); }
    } catch { /* sin lo guardado */ }
  }
  setTimeout(() => {
    if (yoReal) return;
    fetch(C.chat + '/puente/api/cuenta/yo', { credentials: 'include', cache: 'no-store' }).then((r) => r.json()).catch(() => null).then((d) => yoDeVerdad(d || { conectado: false }));
  }, 4000);

  // ── Ir de una pagina del foro a otra sin recargar, como en X (el dueño, 6/12/2026: "cada vez que toco una sección en
  // el foro toda la página entera pestañea y recarga... las transiciones entre páginas deberían verse como son en la red
  // social X") ──
  // Al tocar un enlace del foro no se recarga la pagina: se pide la nueva (casi siempre ya llego: se empieza a pedir al
  // apoyar el dedo o al dejar el mouse un momento encima) y se cambia de una su contenido (#cvf, foroWeb.js pagina()).
  // La barra de arriba, la conexion con el chat y lo de la sesion quedan como estaban, y lo de la pagina nueva (el cuadro
  // de responder, "Ahora en CV Chat", lo propio) se arma antes de que se vea. Las paginas por las que se paso quedan
  // guardadas tal cual (con lo que se cargo bajando y la altura): "atras" vuelve al toque y al mismo lugar. Si algo no se
  // puede (otra version del foro, un error), se va como siempre, recargando
  const PRECARGA_MS = 30e3, PRECARGA_PRIVADA_MS = 10e3, GUARDADAS = 8;
  // (lo que no es una pagina del foro, y /ir: redirige a una respuesta con su #, que pidiendo la pagina se pierde)
  const SIN_ESTO = /^\/(?:en\/)?(?:(?:uploads|mini|me-gusta|mios|fuente|vista|previa-foto|tarjeta|fuentes|foro-puente)(?:[\/.]|$)|(?:ir|editor\.js|foro\.js|estilo\.css|robots\.txt|sitemap\.xml|favicon\.ico)$|google)/;
  const precargas = new Map(); // direccion -> { en, p: Promise<{ url, estado, html }> }
  function navegable(href) {
    let u; try { u = new URL(href, location.href); } catch { return null; }
    if (u.origin !== location.origin || !/^https?:$/.test(u.protocol) || SIN_ESTO.test(u.pathname)) return null;
    // (recien publicado o "Crear publicación" desde otra pagina: eso lo hace la pagina al cargar)
    if (u.searchParams.has('nuevo') || u.searchParams.has('crear')) return null;
    // (la misma pagina en el otro idioma, o su original: entera, porque cambia todo, tambien la barra)
    if (/^\/en(?:\/|$)/.test(u.pathname) !== EN || u.searchParams.has('original')) return null;
    return u;
  }
  function traer(href) {
    const k = href.split('#')[0];
    const g = precargas.get(k);
    const vida = /^\/(?:siguiendo|en\/following)\b/.test(new URL(k).pathname) ? PRECARGA_PRIVADA_MS : PRECARGA_MS;
    if (g && Date.now() - g.en < vida) return g.p;
    const p = fetch(k, { credentials: 'same-origin' })
      .then(async (r) => ({ url: r.url || k, estado: r.status, html: /text\/html/.test(r.headers.get('content-type') || '') ? await r.text() : null }));
    precargas.set(k, { en: Date.now(), p });
    p.catch(() => precargas.delete(k));
    if (precargas.size > 40) precargas.delete(precargas.keys().next().value);
    return p;
  }
  function adelantar(a) {
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    const u = navegable(a.getAttribute('href'));
    if (!u) return;
    u.hash = '';
    if (u.href === location.href.split('#')[0]) return;
    traer(u.href).catch(() => {});
  }
  addEventListener('pointerdown', (e) => { const a = e.target instanceof Element && e.target.closest('a[href]'); if (a) adelantar(a); }, { capture: true, passive: true });
  let tEncima = null;
  addEventListener('mouseover', (e) => { clearTimeout(tEncima); const a = e.target instanceof Element && e.target.closest('a[href]'); if (a) tEncima = setTimeout(() => adelantar(a), 80); }, { passive: true });

  // Las paginas: la que se ve (actual) y las guardadas para volver (id -> { id, ruta, nodo, C, titulo, clase, y, ac })
  const guardadas = new Map();
  // Pila interna de ids para saber si se puede volver atras en navegadores sin window.navigation (iOS/Safari/Firefox)
  const pilaNav = [];
  let posNav = -1;
  window.cvForoPuedeVolver = () => posNav > 0;
  function limpiarCacheForo() {
    precargas.clear();
    for (const [k, v] of guardadas) {
      if (v !== actual) {
        try { v.ac.abort(); } catch { /* nada */ }
        guardadas.delete(k);
      }
    }
  }
  let actual = null, idPag = 0, navegando = 0;
  const nuevoId = () => 'p' + Date.now().toString(36) + '-' + (++idPag);
  function guardar(pag) {
    guardadas.delete(pag.id);
    guardadas.set(pag.id, pag);
    for (const [k, v] of guardadas) {
      if (guardadas.size <= GUARDADAS) break;
      if (v === actual) continue;
      guardadas.delete(k);
      try { v.ac.abort(); } catch { /* nada */ }
    }
  }
  // Cerrar lo que este abierto arriba de la pagina (sin tocar el historial)
  function cerrarTodo() {
    try { cerrarMenu(); } catch { /* sigue */ }
    try { cerrarGustan(); } catch { /* sigue */ }
    try { if (visor) cerrarVisor(); } catch { /* sigue */ }
    try { cerrarMenciones(); } catch { /* sigue */ }
    try { cerrarHoja(); } catch { /* sigue */ }
    try {
      if (busCel && !busCel.hidden) { busCel.hidden = true; document.documentElement.classList.remove('con-bus-cel'); }
      // (vacia para la proxima, como cuando cada pagina recargaba)
      if (busCel) { const i = $('input', busCel), s = $('.bus-sug', busCel); if (i) i.value = ''; if (s) { s.hidden = true; s.textContent = ''; } }
    } catch { /* sigue */ }
    const mano = $('.enlace-mano'); if (mano) mano.remove();
  }
  function ponerPagina(pag) {
    actual = pag;
    C = pag.C;
    pagAc = pag.ac;
    document.title = pag.titulo;
    document.body.className = pag.clase;
    try { document.body.setAttribute('data-foro', JSON.stringify(pag.C)); } catch { /* sigue */ }
    if (C.otro) document.documentElement.setAttribute('data-otro', C.otro); // (la misma, en el otro idioma: barra.js)
    document.documentElement.classList.remove('dock-escribiendo');
  }
  // Lo corrido de costado de las categorias del celu (y lo de la columna de la izquierda): al cambiar de pagina queda
  // como estaba, con la categoria elegida a la vista (si no, la fila volvia al principio al tocar una del final)
  const tirasDe = () => { const c = $('.chips-m'), n = $('.nav'); return { c: c ? c.scrollLeft : 0, n: n ? n.scrollTop : 0 }; };
  function ponerTiras(t) {
    const c = $('.chips-m'), n = $('.nav');
    if (c && t) c.scrollLeft = t.c || 0;
    if (n && t) n.scrollTop = t.n || 0;
    const a = c && $('.chip.activa', c);
    if (a) { const r = a.getBoundingClientRect(), k = c.getBoundingClientRect(); if (r.left < k.left || r.right > k.right) c.scrollLeft += r.left - k.left - 12; }
  }
  function dejarActual() {
    actual.y = Math.round(scrollY);
    actual.tiras = tirasDe();
    actual.C = C;
    actual.titulo = document.title;
    actual.clase = document.body.className;
  }
  // La altura de la pagina nueva: arriba, o lo que dice el # (una respuesta: marcada como si se hubiera ido a ella)
  function alLugar(hash) {
    for (const x of $$('.es-objetivo')) x.classList.remove('es-objetivo');
    let id = ''; try { id = hash ? decodeURIComponent(hash.slice(1)) : ''; } catch { id = ''; }
    const x = id && document.getElementById(id);
    if (x) { x.classList.add('es-objetivo'); x.scrollIntoView({ block: 'start' }); } else scrollTo(0, 0);
  }
  // Adentro de CV Chat: donde esta el foro ahora (como barra.js al cargar)
  function avisarDonde() {
    if (!enChat) return;
    try { window.parent.postMessage({ cv: 'donde', titulo: 'CV Foro', url: location.href }, C.chat); } catch { /* nada */ }
  }
  const verDe = (d, sel, at) => { const e = d.querySelector(sel); return e ? e.getAttribute(at) : ''; };
  async function irA(href, { empujar = true } = {}) {
    if (!actual) { location.assign(href); return; }
    const mia = ++navegando;
    const lento = setTimeout(() => { if (mia === navegando) document.documentElement.classList.add('cvf-cargando'); }, 150);
    let r = null;
    try { r = await traer(href); } catch { r = null; }
    clearTimeout(lento);
    if (mia !== navegando) return; // (mientras tanto se toco otra cosa)
    document.documentElement.classList.remove('cvf-cargando');
    if (!r || !r.html || (r.estado !== 200 && r.estado !== 404) || navegable(r.url) === null) { location.assign(href); return; }
    let doc = null, nodo = null, nuevoC = null;
    try {
      doc = new DOMParser().parseFromString(r.html, 'text/html');
      nodo = doc.getElementById('cvf');
      nuevoC = JSON.parse(doc.body.getAttribute('data-foro') || 'null');
    } catch { doc = null; }
    // (otra version del foro, o algo raro: como siempre, recargando)
    if (!doc || !nodo || !nuevoC || !nuevoC.chat
      || verDe(doc, 'script[src^="/foro.js"]', 'src') !== verDe(document, 'script[src^="/foro.js"]', 'src')
      || verDe(doc, 'link[href^="/estilo.css"]', 'href') !== verDe(document, 'link[href^="/estilo.css"]', 'href')) { location.assign(href); return; }
    const destino = new URL(r.url, location.href);
    destino.hash = new URL(href, location.href).hash;
    // (la busqueda del celu abierta tiene su propio paso en el historial: la pagina nueva va en ese lugar)
    const sobreBusqueda = !!(history.state && history.state.cvBusca);
    cerrarTodo();
    dejarActual();
    const pag = { id: nuevoId(), ruta: destino.pathname + destino.search, nodo: document.adoptNode(nodo), C: nuevoC, titulo: doc.title, clase: doc.body.className, ac: new AbortController(), y: 0 };
    try {
      if (empujar && !sobreBusqueda) {
        history.pushState({ cvf: pag.id }, '', destino.href);
        pilaNav.splice(posNav + 1);
        pilaNav.push(pag.id);
        posNav = pilaNav.length - 1;
      } else {
        history.replaceState({ cvf: pag.id }, '', destino.href);
        if (posNav >= 0) pilaNav[posNav] = pag.id;
        else { pilaNav.push(pag.id); posNav = 0; }
      }
    } catch { location.assign(destino.href); return; }
    const tiras = actual.tiras;
    actual.nodo.replaceWith(pag.nodo);
    ponerPagina(pag);
    guardar(pag);
    ponerTiras(tiras);
    alLugar(destino.hash);
    try { iniciarPagina(false); } catch (err) { console.warn('[foro]', err); }
    avisarDonde();
  }
  // Volver con "atras" (o "adelante") a una pagina guardada: tal cual quedo, a la misma altura
  function volverA(g) {
    cerrarTodo();
    dejarActual();
    actual.nodo.replaceWith(g.nodo);
    ponerPagina(g);
    guardar(g);
    ponerTiras(g.tiras);
    scrollTo(0, g.y || 0);
    // (lo que pudo cambiar mientras tanto: a quien seguis, "Ahora en CV Chat")
    try { pintarAhora(); conYo((y) => { if (y.conectado) marcarSeguidos(y); }); } catch { /* sigue */ }
    avisarDonde();
  }
  addEventListener('popstate', (e) => {
    if (!actual) return;
    // (el mismo lugar de la misma pagina: un # o la busqueda del celu)
    if (location.pathname + location.search === actual.ruta) return;
    ++navegando;
    document.documentElement.classList.remove('cvf-cargando');
    if (e.state && e.state.cvf) {
      const idx = pilaNav.lastIndexOf(e.state.cvf);
      if (idx >= 0) posNav = idx;
    } else if (posNav > 0) {
      posNav--;
    }
    const g = e.state && e.state.cvf && guardadas.get(e.state.cvf);
    if (g && g.nodo && g !== actual) volverA(g);
    else irA(location.href, { empujar: false });
  });
  // Ir a una direccion desde el codigo (Enter en una sugerencia del buscador): sin recargar si se puede
  function ir(href) {
    const u = navegable(href);
    if (u && actual) irA(u.href); else location.href = href;
  }

  // ── La pagina puente (para escribir) ──
  let puente = null;
  function abrirPuente() {
    if (puente) return puente.listo;
    const frame = el('iframe', { title: 'CV Chat', 'aria-hidden': 'true', tabindex: '-1', src: C.chat + '/foro-puente' + L('', '?idioma=en') });
    frame.style.cssText = 'position:absolute;left:-9999px;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
    puente = { frame, pend: new Map(), n: 0 };
    puente.listo = new Promise((ok, mal) => {
      puente.ok = ok; puente.mal = mal;
      setTimeout(() => mal(new Error(L('El chat no contestó. Revisá la conexión y probá de nuevo.', 'The chat didn\'t answer. Check your connection and try again.'))), 30000);
    });
    puente.listo.catch(() => { const p = puente; puente = null; setTimeout(() => p.frame.remove(), 0); });
    document.body.appendChild(frame);
    return puente.listo;
  }
  window.addEventListener('message', (e) => {
    if (e.origin !== C.chat || !puente || e.source !== puente.frame.contentWindow) return;
    const d = e.data;
    if (!d || !d.cvForo) return;
    if (d.tipo === 'listo') {
      if (d.sesion) puente.ok(d); else { const err = new Error('sin sesion'); err.sinSesion = true; puente.mal(err); }
      return;
    }
    if (d.tipo === 'caido') { for (const p of puente.pend.values()) p.mal(new Error(d.error || L('Se cortó la conexión con el chat.', 'The connection to the chat was lost.'))); puente.pend.clear(); return; }
    const p = d.id && puente.pend.get(d.id);
    if (!p) return;
    if (d.tipo === 'avance') { p.esperar(); if (p.avance) p.avance(Number(d.parte) || 0); return; }
    clearTimeout(p.reloj);
    puente.pend.delete(d.id);
    if (d.error) p.mal(new Error(d.error)); else p.ok(d);
  });
  // Las fotos van leidas (bytes, no el archivo elegido): un archivo del disco no se puede leer desde la pagina del chat
  // (otro proceso del navegador) y la subida fallaba ("Failed to fetch")
  const leer = async (f) => ({ nombre: f.name || 'foto', tipo: f.type || 'image/jpeg', video: esVideo(f), datos: await f.arrayBuffer() });
  // Los videos pesan: se suben de a uno y en su lugar va su renglon ({ linea }). Si despues hay que probar de nuevo, el que
  // ya se subio no se sube otra vez
  const subidos = new WeakMap();
  async function leidas(lista, avance) {
    const r = [];
    for (const f of lista) {
      if (!esVideo(f)) { r.push(await leer(f)); continue; }
      if (!subidos.has(f)) subidos.set(f, (await pedir('subir', { fotos: [f] }, 90000, avance)).linea);
      r.push({ linea: subidos.get(f) });
    }
    return r;
  }
  // avance: con un video, se llama con cuanto va subido (de 0 a 1); la espera (ms) cuenta desde la ultima noticia
  async function pedir(tipo, datos, ms = 90000, avance = null) {
    await abrirPuente();
    if (datos && Array.isArray(datos.fotos)) datos = Object.assign({}, datos, { fotos: tipo === 'subir' ? [await leer(datos.fotos[0])] : await leidas(datos.fotos, avance) });
    const pasar = datos && Array.isArray(datos.fotos) ? datos.fotos.map((f) => f.datos).filter(Boolean) : [];
    return new Promise((ok, mal) => {
      const id = ++puente.n;
      const p = { ok, mal, avance, reloj: null };
      p.esperar = () => {
        clearTimeout(p.reloj);
        p.reloj = setTimeout(() => { if (puente && puente.pend.has(id)) { puente.pend.delete(id); mal(new Error(L('Tardó demasiado. Fijate si se publicó antes de probar de nuevo.', 'This is taking longer than expected. Check whether it was posted before trying again.'))); } }, ms);
      };
      puente.pend.set(id, p);
      p.esperar();
      puente.frame.contentWindow.postMessage(Object.assign({ cvForo: 1, id, tipo }, datos), C.chat, pasar);
    });
  }
  const sinSesion = (err) => err && (err.sinSesion || /sin sesion/i.test(err.message));
  function irAEntrar() { if (enChat) { aviso(L('Volvé a entrar a CV Chat.', 'Sign in to CV Chat again.')); return; } location.href = entrarUrl(); }

  // ── Fotos y videos para publicar o responder (los videos, desde el 31/12/2026) ──
  // Un video pesa hasta lo mismo que cualquier archivo del chat (C.maxMb): si se pasa, se dice antes de subirlo
  const MAX_FOTOS = 10;
  const ACEPTA = 'image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,video/quicktime,video/x-m4v';
  const esVideo = (f) => /^video\/(?:mp4|webm|quicktime|x-m4v)$/.test(f.type) || (!f.type && /\.(?:mp4|m4v|mov|webm)$/i.test(f.name || ''));
  function sirve(f) {
    if (/^image\/(jpeg|png|gif|webp)$/.test(f.type)) return true;
    if (!esVideo(f)) { aviso(L('Solo fotos (JPG, PNG, GIF o WEBP) y videos (MP4, MOV o WEBM).', 'Only photos (JPG, PNG, GIF or WEBP) and videos (MP4, MOV or WEBM).'), 4500); return false; }
    const max = Number(C.maxMb) || 25;
    if (f.size <= max * 1048576) return true;
    const mb = Math.ceil(f.size / 1048576);
    aviso(L(`Ese video pesa ${mb} MB y el máximo es ${max} MB. Probá con uno más corto o de menor calidad.`, `That video is ${mb} MB and the limit is ${max} MB. Try a shorter one, or one of lower quality.`), 7000);
    return false;
  }
  // Lo que se lee mientras se manda, y con un video, cuanto va subido
  const alMandar = (lista, sinNada) => (lista.some(esVideo) ? L('Subiendo el video…', 'Uploading the video…') : lista.length ? L('Subiendo las fotos…', 'Uploading the photos…') : sinNada);
  const cuantoVa = (parte) => (parte < 1 ? L('Subiendo el video…', 'Uploading the video…') + ` ${Math.floor(parte * 100)} %` : L('Preparando el video…', 'Preparing the video…'));
  function selectorFotos(caja, lista) {
    const input = el('input', { type: 'file', accept: ACEPTA, multiple: true, hidden: true });
    let videos = []; // (las direcciones de los que se estan mostrando)
    input.addEventListener('change', () => {
      for (const f of Array.from(input.files || [])) {
        if (lista.length >= MAX_FOTOS) { aviso(L(`Hasta ${MAX_FOTOS} fotos o videos por vez.`, `Up to ${MAX_FOTOS} photos or videos at a time.`)); break; }
        if (sirve(f)) lista.push(f);
      }
      input.value = '';
      pintar();
    });
    function pintar() {
      caja.textContent = '';
      for (const u of videos.splice(0)) URL.revokeObjectURL(u);
      lista.forEach((f, i) => {
        const url = URL.createObjectURL(f), video = esVideo(f);
        let vista;
        if (video) {
          // (un cuadro del video, con ▶ y cuanto dura en la esquina)
          videos.push(url);
          const v = el('video', { src: url + '#t=0.1', preload: 'metadata', playsinline: true, tabindex: '-1', 'aria-hidden': 'true' }), dura = el('span', { class: 'cf-dura', html: ICO.play });
          v.muted = true;
          v.onloadedmetadata = () => { if (isFinite(v.duration)) dura.append(`${Math.floor(v.duration / 60)}:${String(Math.floor(v.duration % 60)).padStart(2, '0')}`); };
          vista = [v, dura];
        } else {
          const img = el('img', { src: url, alt: '' });
          img.onload = () => URL.revokeObjectURL(url);
          vista = [img];
        }
        caja.append(el('div', { class: 'comp-foto' + (video ? ' cf-video' : '') }, ...vista, el('button', { type: 'button', title: L('Sacar', 'Remove'), 'aria-label': video ? L('Sacar el video', 'Remove the video') : L('Sacar la foto', 'Remove the photo'), onclick: () => { lista.splice(i, 1); pintar(); } }, '×')));
      });
      caja.dispatchEvent(new Event('fotos'));
    }
    // Tambien pegar una foto o un video (Ctrl+V) en el texto
    return { input, abrir: () => input.click(), pintar, agregar(files) { for (const f of files) if (lista.length < MAX_FOTOS && sirve(f)) lista.push(f); pintar(); } };
  }
  // ── Nombrar a alguien con @ (el dueño, 6/12/2026: "Quisiera que se pueda taggear a los usuarios en posts del foro y les
  // notifique a estos desde la campanita y notificación push") ──
  // Al escribir @ (y el comienzo de un nombre) aparece la lista de la gente (/menciones de esta web: primero la del
  // tema, despues a quien seguis); tocar a alguien (o Enter o Tab) deja @usuario y un espacio. Sirve en los cuadros de
  // texto y en el editor grande (contenteditable: foroEditor.cliente.js la usa con api.menciones). Con la lista
  // abierta, las flechas la recorren y Escape (o atras) la cierra. Quien queda nombrado recibe el aviso en la campanita
  // y en el celular cuando se publica (tools/puente/campana.js); en el texto publicado es un enlace a su pagina
  const MENC_ANTES = /(?:^|[\s([{¡¿"'«])@([\p{L}\p{N}_-]{0,32})$/u;
  let mencLista = null; // la lista abierta: { caja, campo, personas, i, quitar }
  const mencMemo = new Map();
  let mencNo = false; // (sin la sesion: nada)
  function cerrarMenciones() {
    if (!mencLista) return;
    mencLista.caja.remove();
    if (mencLista.campo) mencLista.campo.removeAttribute('aria-expanded');
    mencLista = null;
  }
  function pedirMenciones(q) {
    const k = q.toLowerCase();
    if (mencMemo.has(k)) return mencMemo.get(k);
    const p = fetch('/menciones?q=' + encodeURIComponent(q) + (C.tema ? '&tema=' + encodeURIComponent(C.tema) : ''), { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => { if (r.status === 401) mencNo = true; if (!r.ok) { mencMemo.delete(k); return null; } return r.json(); })
      .then((d) => (d && Array.isArray(d.personas) ? d.personas : []))
      .catch(() => { mencMemo.delete(k); return []; });
    mencMemo.set(k, p);
    if (mencMemo.size > 150) mencMemo.delete(mencMemo.keys().next().value);
    return p;
  }
  // Lo escrito justo antes del cursor, si es "@algo": { q, quitar(texto) } (quitar reemplaza "@algo" por el texto)
  function mencionEnCurso(campo) {
    if (campo.isContentEditable) {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || !sel.isCollapsed) return null;
      const r = sel.getRangeAt(0);
      const nodo = r.startContainer;
      if (!nodo || nodo.nodeType !== 3 || !campo.contains(nodo)) return null;
      const m = MENC_ANTES.exec(nodo.data.slice(0, r.startOffset).replace(/\u00a0/g, ' '));
      if (!m) return null;
      const fin = r.startOffset, inicio = fin - m[1].length - 1;
      return {
        q: m[1],
        rect: () => { const x = document.createRange(); x.setStart(nodo, inicio); x.setEnd(nodo, fin); return x.getBoundingClientRect(); },
        quitar(texto) {
          const x = document.createRange(); x.setStart(nodo, inicio); x.setEnd(nodo, Math.min(fin, nodo.data.length));
          sel.removeAllRanges(); sel.addRange(x);
          if (!document.execCommand('insertText', false, texto)) {
            x.deleteContents(); const t = document.createTextNode(texto.replace(/ $/, '\u00a0')); x.insertNode(t);
            const c = document.createRange(); c.setStartAfter(t); c.collapse(true); sel.removeAllRanges(); sel.addRange(c);
            campo.dispatchEvent(new Event('input', { bubbles: true }));
          }
        },
      };
    }
    if (campo.selectionStart == null || campo.selectionStart !== campo.selectionEnd) return null;
    const fin = campo.selectionStart;
    const antes = campo.value.slice(0, fin);
    const m = MENC_ANTES.exec(antes.slice(antes.lastIndexOf('\n') + 1));
    if (!m) return null;
    const inicio = fin - m[1].length - 1;
    return {
      q: m[1],
      rect: null,
      quitar(texto) {
        campo.focus();
        campo.setSelectionRange(inicio, fin);
        if (!document.execCommand('insertText', false, texto)) {
          campo.setRangeText(texto, inicio, fin, 'end');
          campo.dispatchEvent(new Event('input', { bubbles: true }));
        }
      },
    };
  }
  function pintarMenciones() {
    const L = mencLista;
    if (!L) return;
    L.caja.textContent = '';
    L.caja.append(el('div', { class: 'menc-t' }, L('Mencionar a', 'Mention')));
    L.personas.forEach((p, i) => {
      const fila = el('div', { class: 'menc-i' + (i === L.i ? ' activo' : ''), role: 'option', 'aria-selected': i === L.i ? 'true' : 'false' });
      fila.innerHTML = p.av || '';
      fila.append(el('span', { class: 't' }, el('b', null, p.nombre || p.usuario), el('small', null, '@' + p.usuario)));
      // (sin sacarle el foco al texto: el teclado del celu queda abierto)
      fila.addEventListener('mousedown', (e) => e.preventDefault());
      fila.addEventListener('click', () => { L.i = i; elegirMencion(); });
      L.caja.append(fila);
    });
    // (el alto que necesita, medido una vez por lista: al moverse no se toca, asi no se pierde lo recorrido)
    L.caja.style.maxHeight = '';
    L.alto = Math.min(L.caja.scrollHeight, 330);
    ubicarMenciones();
    const act = L.caja.querySelector('.menc-i.activo');
    if (act) act.scrollIntoView({ block: 'nearest' });
  }
  // Pegada al texto: arriba si abajo no entra (la barra de responder esta abajo de todo), si no abajo
  function ubicarMenciones() {
    const L = mencLista;
    if (!L) return;
    const ancla = (L.ancla || L.campo).getBoundingClientRect();
    let r = ancla;
    if (L.rect) { try { const x = L.rect(); if (x && (x.width || x.height || x.top)) r = x; } catch { /* el del cuadro */ } }
    const alto = window.innerHeight, ancho = window.innerWidth;
    const w = Math.min(360, ancho - 16);
    L.caja.style.width = w + 'px';
    L.caja.style.left = Math.round(Math.max(8, Math.min(r.left, ancho - w - 8))) + 'px';
    const h = L.alto || 330;
    const arriba = L.rect ? r.top : ancla.top;
    const abajo = L.rect ? r.bottom : ancla.bottom;
    const hayAbajo = alto - abajo - 10, hayArriba = arriba - 10;
    if (hayAbajo >= h || hayAbajo >= hayArriba) {
      L.caja.style.top = Math.round(abajo + 6) + 'px';
      L.caja.style.maxHeight = Math.max(120, Math.min(330, hayAbajo - 4)) + 'px';
    } else {
      const hh = Math.min(h, Math.max(120, hayArriba - 4));
      L.caja.style.maxHeight = hh + 'px';
      L.caja.style.top = Math.round(Math.max(8, arriba - 6 - hh)) + 'px';
    }
  }
  function elegirMencion() {
    const L = mencLista;
    if (!L || !L.personas[L.i]) return;
    const p = L.personas[L.i];
    const actual = mencionEnCurso(L.campo);
    cerrarMenciones();
    if (actual) actual.quitar('@' + p.usuario + ' ');
  }
  let mencVuelta = 0, mencT = null;
  function revisarMencion(campo, ancla) {
    clearTimeout(mencT);
    if (mencNo) return;
    const m = mencionEnCurso(campo);
    if (!m) { if (mencLista && mencLista.campo === campo) cerrarMenciones(); return; }
    const vuelta = ++mencVuelta;
    mencT = setTimeout(async () => {
      const personas = await pedirMenciones(m.q);
      if (vuelta !== mencVuelta || document.activeElement !== campo) return;
      const ahora = mencionEnCurso(campo);
      if (!ahora || ahora.q !== m.q) return;
      if (!personas.length) { cerrarMenciones(); return; }
      if (!mencLista || mencLista.campo !== campo) {
        cerrarMenciones();
        const caja = el('div', { class: 'menc', role: 'listbox', 'aria-label': L('Mencionar a', 'Mention') });
        document.body.append(caja);
        mencLista = { caja, campo, ancla, personas, i: 0, rect: null };
        campo.setAttribute('aria-expanded', 'true');
      }
      mencLista.personas = personas;
      mencLista.i = Math.min(mencLista.i, personas.length - 1);
      mencLista.rect = ahora.rect;
      pintarMenciones();
    }, mencMemo.has(m.q.toLowerCase()) ? 0 : 120);
  }
  // Un cuadro de texto (o el editor grande) con las menciones. ancla: lo que se toma para ubicar la lista en un cuadro
  // de texto (la barra de responder entera); en el editor grande va pegada al @
  function conMenciones(campo, ancla) {
    if (!campo || campo.__menciones) return;
    campo.__menciones = true;
    campo.setAttribute('aria-autocomplete', 'list');
    const revisar = () => revisarMencion(campo, ancla || null);
    campo.addEventListener('input', revisar);
    campo.addEventListener('click', revisar);
    campo.addEventListener('keyup', (e) => { if (/^Arrow(Left|Right)$|^Home$|^End$/.test(e.key)) revisar(); });
    campo.addEventListener('blur', () => setTimeout(() => { if (mencLista && mencLista.campo === campo && document.activeElement !== campo) cerrarMenciones(); }, 150));
    // (antes que lo demas del cuadro: Enter no manda ni hace un renglon, Escape no cierra la barra)
    campo.addEventListener('keydown', (e) => {
      const L = mencLista;
      if (!L || L.campo !== campo || e.isComposing) return;
      const solo = !e.ctrlKey && !e.metaKey && !e.altKey;
      let hecho = true;
      if (e.key === 'ArrowDown' && solo) { L.i = (L.i + 1) % L.personas.length; pintarMenciones(); }
      else if (e.key === 'ArrowUp' && solo) { L.i = (L.i - 1 + L.personas.length) % L.personas.length; pintarMenciones(); }
      else if ((e.key === 'Enter' || e.key === 'Tab') && solo && !e.shiftKey) elegirMencion();
      else if (e.key === 'Escape') cerrarMenciones();
      else hecho = false;
      if (hecho) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
  }
  let mencMover = false;
  const moverMenciones = () => { if (!mencLista || mencMover) return; mencMover = true; requestAnimationFrame(() => { mencMover = false; ubicarMenciones(); }); };
  addEventListener('resize', moverMenciones, { passive: true });
  addEventListener('scroll', (e) => { if (mencLista && e.target instanceof Node && mencLista.caja.contains(e.target)) return; moverMenciones(); }, { passive: true, capture: true });

  const avatar = (yo, clase = 'av') => (yo.avatar ? el('img', { class: clase, src: yo.avatar, alt: '' })
    : el('span', { class: clase + ' letra', style: 'background:#5865f2', 'aria-hidden': 'true' }, String(yo.nombre || '?').charAt(0).toUpperCase()));
  function crecer(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, window.innerHeight * 0.5) + 'px'; }

  // ── Las vistas previas de los enlaces, mientras se escribe ──
  // Cada renglon que es solo un enlace se ve abajo como va a quedar publicado (la cita de un mensaje del chat o la
  // tarjeta del enlace: /vista de esta web). Si el chat todavia no tiene la vista previa, la pagina puente se la pide
  // (y queda guardada para el tema) y se vuelve a mirar.
  const VISTAS_MAX = 4;
  const ENLACE_SOLO = /^https?:\/\/[^\s<>"'`]+$/i;
  function vistasEnlaces(caja) {
    const memo = new Map(); // url -> html ('' = no hay)
    let t = null, ultimo = null, vuelta = 0;
    const traer = (u) => fetch(R('/vista?u=') + encodeURIComponent(u), { cache: 'no-store' }).then((r) => r.json()).catch(() => ({ html: '' }));
    async function pintar(urls) {
      const mia = ++vuelta;
      const piezas = [];
      for (const u of urls) {
        let html = memo.get(u);
        if (html === undefined) {
          const d = await traer(u);
          html = d.html || '';
          if (!html && !d.cita && yo && yo.conectado) {
            try { await pedir('vista', { url: u }, 25000); html = (await traer(u)).html || ''; } catch { /* sin vista previa */ }
          }
          memo.set(u, html);
        }
        if (mia !== vuelta) return; // (ya cambio el texto)
        if (html) piezas.push(html);
      }
      caja.innerHTML = piezas.join('');
      caja.hidden = !piezas.length;
    }
    return (texto) => {
      const urls = [...new Set(String(texto || '').split('\n').map((l) => l.trim()).filter((l) => ENLACE_SOLO.test(l)))].slice(0, VISTAS_MAX);
      const clave = urls.join('\n');
      if (clave === ultimo) return;
      ultimo = clave;
      clearTimeout(t);
      if (!urls.length) { vuelta++; caja.innerHTML = ''; caja.hidden = true; return; }
      t = setTimeout(() => pintar(urls), 450);
    };
  }

  // ── El cuadro para publicar (el feed) ──
  function compositor() {
    const caja = $('[data-compositor]');
    if (!caja) return;
    conYo((yo) => {
      caja.textContent = '';
      if (!yo.conectado) {
        caja.append(el('div', { class: 'comp-entrar' }, el('p', null, L('Entrá con tu cuenta de CV Chat para publicar y responder.', 'Sign in with your CV Chat account to post and reply.')), el('a', { class: 'btn-pub', href: entrarUrl() }, L('Entrar', 'Sign in'))));
        return;
      }
      const fotos = [];
      const titulo = el('input', { class: 'campo', type: 'text', maxlength: '120', placeholder: L('¿De qué querés hablar?', 'What do you want to talk about?'), 'aria-label': L('Título', 'Title') });
      const texto = el('textarea', { class: 'comp-texto', rows: '3', maxlength: '50000', placeholder: L('Contá más (opcional)…', 'Tell us more (optional)…'), 'aria-label': L('Texto', 'Text'), hidden: true });
      const cajaFotos = el('div', { class: 'comp-fotos' });
      const sel = selectorFotos(cajaFotos, fotos);
      // Encuesta nativa opcional al crear un tema
      let encOn = false;
      const encBox = el('div', { class: 'comp-enc', hidden: true });
      const encPreg = el('input', { type: 'text', maxlength: '200', placeholder: L('Pregunta de la encuesta (opcional: usa el título)', 'Poll question (optional: the title is used)') });
      const encOps = el('div', { class: 'comp-enc-ops' });
      const encMulti = el('input', { type: 'checkbox' });
      const addOp = (n) => { const i = el('input', { type: 'text', maxlength: '100', placeholder: L('Opción ', 'Option ') + n }); i.addEventListener('input', () => listo()); encOps.append(i); };
      addOp(1); addOp(2);
      const btnMasOp = el('button', { class: 'comp-enc-add', type: 'button', onclick: () => { const n = encOps.children.length + 1; if (n <= 8) addOp(n); if (n >= 8) btnMasOp.hidden = true; } }, L('+ Agregar opción', '+ Add option'));
      encBox.append(encPreg, encOps, el('div', { class: 'comp-enc-pie' }, el('label', null, encMulti, L(' Permitir varias opciones', ' Allow multiple choices')), btnMasOp));
      const leerEncuesta = () => {
        if (!encOn) return null;
        const opciones = Array.from(encOps.querySelectorAll('input')).map((i) => i.value.trim()).filter(Boolean);
        return { pregunta: encPreg.value.trim() || titulo.value.trim(), opciones, multi: encMulti.checked };
      };
      const cat = el('select', { class: 'chip-sel', 'aria-label': L('Categoría', 'Category') }, el('option', { value: '' }, L('Elegí la categoría', 'Choose a category')),
        ...(C.foros || []).map((f) => el('option', { value: f.code }, f.nombre)));
      if (C.categoria) cat.value = C.categoria;
      const publicar = el('button', { class: 'btn-pub', type: 'button', disabled: true }, L('Publicar', 'Post'));
      const cancelar = el('button', { class: 'btn-gris', type: 'button', hidden: true }, L('Cancelar', 'Cancel'));
      const msg = el('div', { class: 'comp-aviso', role: 'status' });
      const abrir = () => { texto.hidden = false; cancelar.hidden = !caja.classList.contains('es-hoja'); };
      const listo = () => { const e = leerEncuesta(); publicar.disabled = !titulo.value.trim() || !cat.value || publicando || (!!e && e.opciones.length < 2); };
      let publicando = false;
      titulo.addEventListener('focus', abrir);
      titulo.addEventListener('input', () => { abrir(); listo(); });
      titulo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); texto.focus(); } });
      const vistas = el('div', { class: 'comp-vistas', hidden: true });
      const ver = vistasEnlaces(vistas);
      texto.addEventListener('input', () => { crecer(texto); ver(texto.value); });
      texto.addEventListener('paste', (e) => { const fs = Array.from((e.clipboardData && e.clipboardData.files) || []); if (fs.length) { e.preventDefault(); sel.agregar(fs); } });
      conMenciones(texto);
      cat.addEventListener('change', listo);
      cajaFotos.addEventListener('fotos', () => { abrir(); listo(); });
      cancelar.addEventListener('click', cerrarHoja);
      publicar.addEventListener('click', async () => {
        if (publicar.disabled) return;
        publicando = true; listo();
        msg.className = 'comp-aviso'; msg.textContent = alMandar(fotos, L('Publicando…', 'Posting…'));
        // La pagina puente se abre recien ahora: lo primero que se escribe tarda un poco mas
        abrirPuente().catch(() => {});
        try {
          const r = await pedir('publicar', { canal: cat.value, titulo: titulo.value.trim(), texto: texto.value, fotos: fotos.slice(), encuesta: leerEncuesta() }, 90000, (parte) => { msg.textContent = cuantoVa(parte); });
          limpiarCacheForo();
          msg.textContent = L('¡Listo! Abriendo tu publicación…', 'Done! Opening your post…');
          location.href = C.foro + R('/tema/') + r.tema + '?nuevo=1';
        } catch (err) {
          publicando = false; listo();
          if (sinSesion(err)) { msg.className = 'comp-aviso error'; msg.textContent = L('Se cerró tu sesión: entrá de nuevo.', 'Your session ended: sign in again.'); irAEntrar(); return; }
          msg.className = 'comp-aviso error'; msg.textContent = queError(err.message);
        }
      });
      // (la foto lleva a su perfil del foro)
      const miFoto = yo.usuario ? el('a', { class: 'av-enlace', href: R('/u/') + encodeURIComponent(String(yo.usuario).toLowerCase()), title: L('Tu perfil del foro', 'Your forum profile'), 'aria-label': L('Tu perfil del foro', 'Your forum profile') }, avatar(yo)) : avatar(yo);
      const btnEnc = el('button', { class: 'ico', type: 'button', title: L('Agregar encuesta', 'Add a poll'), 'aria-label': L('Agregar encuesta', 'Add a poll'), onclick: () => { encOn = !encOn; encBox.hidden = !encOn; btnEnc.classList.toggle('activo', encOn); if (encOn) { abrir(); encOps.querySelector('input').focus(); } listo(); } }, '📊');
      // "Editor completo" (el dueño, 12/12/2026: desde este cuadro nadie se enteraba de que hay un editor con mas formatos y
      // opciones): lo escrito aca (titulo, categoria, texto, fotos y encuesta) pasa al editor grande, queda como borrador
      // y el cuadro se vacia. Con el cuadro vacio es lo mismo que "Crear publicación" (ofrece seguir el ultimo borrador)
      const vaciar = () => {
        // (primero las fotos: pintarlas abre el cuadro, que despues se cierra)
        fotos.splice(0); sel.pintar();
        titulo.value = ''; texto.value = ''; texto.style.height = ''; texto.hidden = true; ver('');
        encOn = false; encBox.hidden = true; btnEnc.classList.remove('activo');
        encPreg.value = ''; encMulti.checked = false; encOps.textContent = ''; addOp(1); addOp(2); btnMasOp.hidden = false;
        cat.value = C.categoria || '';
        msg.className = 'comp-aviso'; msg.textContent = '';
        cancelar.hidden = true;
        listo();
      };
      const completo = el('button', { class: 'comp-completo', type: 'button', title: L('Portada, títulos, negritas, colores, listas, encuestas y más', 'Cover, headings, bold, colors, lists, polls and more'), html: ICO.agrandar + `<span>${L('Editor completo', 'Full editor')}</span>` });
      completo.addEventListener('click', () => {
        if (publicando) return;
        const opciones = Array.from(encOps.querySelectorAll('input')).map((i) => i.value);
        if (!titulo.value.trim() && !texto.value.trim() && !fotos.length && !encOn) { abrirCompositor(); return; }
        abrirEditor({ desdeCuadro: {
          titulo: titulo.value.trim(), categoria: cat.value, texto: texto.value,
          encuesta: encOn ? { pregunta: encPreg.value.trim(), opciones, multi: encMulti.checked } : null,
          tomarFotos: () => { const p = fotos.splice(0); sel.pintar(); return p; },
          alGuardar: vaciar,
        } });
      });
      caja.append(miFoto, el('div', { class: 'comp-der' }, el('div', { class: 'comp-tit' }, titulo, completo), texto, encBox, vistas, cajaFotos,
        el('div', { class: 'fila' }, cat, el('button', { class: 'ico', type: 'button', title: L('Agregar fotos o videos', 'Add photos or videos'), 'aria-label': L('Agregar fotos o videos', 'Add photos or videos'), html: ICO.foto, onclick: sel.abrir }), btnEnc, sel.input, cancelar, publicar), msg));
      // Al tocar "Crear publicación" o el +: el cuadro (en el celu, arriba de todo)
      caja.__abrir = () => { abrir(); titulo.focus(); };
      // "Publicar en el foro" desde un mensaje del chat: el enlace al mensaje va en el texto (se ve como una cita)
      caja.__citar = (url) => { abrir(); if (!texto.value.includes(url)) texto.value = url + '\n\n' + texto.value; crecer(texto); ver(texto.value); titulo.focus(); };
    });
  }
  // ── El editor grande ("Crear publicación" y "Editar" un tema): foroEditor.cliente.js, que se baja recien al abrirlo ──
  let editorCargando = null;
  function cargarEditor() {
    if (window.cvForoEditor) return Promise.resolve(window.cvForoEditor);
    if (editorCargando) return editorCargando;
    editorCargando = new Promise((ok, mal) => {
      const sc = document.createElement('script');
      sc.src = C.editor || '/editor.js';
      sc.onload = () => (window.cvForoEditor ? ok(window.cvForoEditor) : mal(new Error(L('No se pudo abrir el editor.', 'The editor couldn\'t be opened.'))));
      sc.onerror = () => { editorCargando = null; mal(new Error(L('No se pudo abrir el editor. Revisá la conexión.', 'The editor couldn\'t be opened. Check your connection.'))); };
      document.head.appendChild(sc);
    });
    return editorCargando;
  }
  function abrirEditor(extra) {
    conYo((y) => {
      if (!y.conectado) { irAEntrar(); return; }
      cerrarHoja();
      cargarEditor()
        .then((ed) => ed.abrir(Object.assign({ api: { C, yo: y, pedir, aviso, queError, sinSesion, irAEntrar, abrirPuente, vistasEnlaces, menciones: conMenciones, ACEPTA, esVideo, sirve, cuantoVa } }, extra || {})))
        .catch((err) => aviso(err.message));
    });
  }
  function abrirCompositor(cita) {
    abrirEditor(cita ? { cita } : null);
  }
  // "Pasarlo al foro" (el cartel de los mensajes largos del chat, 4/12/2026): el chat que tiene a este foro en su marco
  // pasa lo escrito por mensaje (postMessage; nada por la direccion) y el editor grande se abre con eso. Cuando ya quedo
  // guardado como borrador, se le avisa al chat para que lo borre de su cuadro. Si el chat no contesta, el editor vacio
  function pedirTextoAlChat() {
    let listo = false;
    const recibir = (e) => {
      if (listo || e.origin !== C.chat || e.source !== window.parent || !e.data || e.data.cv !== 'texto') return;
      listo = true; removeEventListener('message', recibir);
      const texto = String(e.data.texto || '').slice(0, 50000);
      if (!texto.trim()) { abrirCompositor(); return; }
      abrirEditor({ texto, alGuardar: () => { try { window.parent.postMessage({ cv: 'texto-guardado' }, C.chat); } catch { /* sigue */ } } });
    };
    addEventListener('message', recibir);
    try { window.parent.postMessage({ cv: 'quiero-texto' }, C.chat); } catch { /* abajo */ }
    setTimeout(() => { if (!listo) { listo = true; removeEventListener('message', recibir); abrirCompositor(); } }, 4000);
  }
  function cerrarHoja() {
    const caja = $('[data-compositor]');
    if (caja) caja.classList.remove('es-hoja');
    const f = $('.hoja-fondo'); if (f) f.remove();
  }

  // ── Responder un tema: la barra de abajo (como en X; 4/12) ──
  // Mientras se lee el tema queda siempre abajo: un renglon con la foto, "Escribí tu respuesta…", fotos y agrandar. Al
  // tocarla se abre con lo demas (las fotos elegidas, las vistas previas de los enlaces y "Responder"). Agrandar (⤢)
  // pasa lo escrito al editor grande, con formato. "Responder" en una respuesta la abre respondiendo a esa. Lo escrito
  // queda guardado en este navegador (por tema) hasta que se manda. Sin la sesion, o con el tema cerrado, el aviso de
  // siempre arriba de las respuestas.
  function responder() {
    const caja = $('[data-responder]');
    if (!caja) return;
    // (lo de este tema, aunque despues se pase a otra pagina sin recargar: lo que se manda va a este tema)
    const P = C, senal = pagAc.signal;
    conYo((yo) => {
      caja.textContent = '';
      if (!yo.conectado) {
        caja.append(el('div', { class: 'comp-entrar' }, el('p', null, L('Entrá con tu cuenta de CV Chat para responder.', 'Sign in with your CV Chat account to reply.')), el('a', { class: 'btn-pub', href: entrarUrl() }, L('Entrar', 'Sign in'))));
        return;
      }
      if (P.cerrado && !yo.admin) { caja.append(el('div', { class: 'comp-entrar' }, el('p', null, L('🔒 Este tema está cerrado: no se puede responder.', '🔒 This topic is closed: no more replies.')))); return; }
      const fotos = [];
      let respondeA = null, autorA = '', mandando = false, enfocada = false, terminado = false;
      const clave = 'cvforo_respuesta:' + (yo.id || 'x') + ':' + P.tema;
      const cita = el('div', { class: 'cita-resp', hidden: true });
      const texto = el('textarea', { class: 'dock-texto', rows: '1', maxlength: '50000', placeholder: L('Escribí tu respuesta…', 'Write your reply…'), 'aria-label': L('Tu respuesta', 'Your reply') });
      const cajaFotos = el('div', { class: 'comp-fotos' });
      const sel = selectorFotos(cajaFotos, fotos);
      const vistas = el('div', { class: 'comp-vistas', hidden: true });
      const ver = vistasEnlaces(vistas);
      const boton = el('button', { class: 'btn-pub', type: 'button', disabled: true }, L('Responder', 'Reply'));
      const msg = el('div', { class: 'comp-aviso', role: 'status' });
      // (los botones no le sacan el foco al texto: si no, la barra se cerraba antes del toque)
      const sinFoco = (e) => e.preventDefault();
      const bFoto = (clase) => el('button', { class: 'ico ' + clase, type: 'button', title: L('Agregar fotos o videos', 'Add photos or videos'), 'aria-label': L('Agregar fotos o videos', 'Add photos or videos'), html: ICO.foto, onmousedown: sinFoco, onclick: () => sel.abrir() });
      const bGrande = el('button', { class: 'ico dock-grande', type: 'button', title: L('Abrir el editor grande (con formato)', 'Open the big editor (with formatting)'), 'aria-label': L('Abrir el editor grande', 'Open the big editor'), html: ICO.agrandar, onmousedown: sinFoco, onclick: () => agrandar() });
      const dock = el('div', { class: 'dock', role: 'region', 'aria-label': L('Responder', 'Reply') },
        el('div', { class: 'dock-fila' }, avatar(yo, 'av dock-av'), el('div', { class: 'dock-area' }, cita, texto, vistas, cajaFotos), bFoto('dock-foto-c'), bGrande),
        el('div', { class: 'dock-herr' }, bFoto('dock-foto'), sel.input, el('span', { class: 'dock-esp' }), boton), msg);
      boton.addEventListener('mousedown', sinFoco);
      (caja.closest('main') || caja.parentNode).append(dock);

      const tieneAlgo = () => !!(texto.value.trim() || fotos.length || respondeA);
      function pintar() {
        dock.classList.toggle('abierta', enfocada || tieneAlgo());
        document.documentElement.classList.toggle('dock-escribiendo', enfocada);
        boton.disabled = (!texto.value.trim() && !fotos.length) || mandando;
      }
      // Lo escrito, guardado (por tema) hasta que se manda
      let tGuardar = null;
      function guardar() {
        clearTimeout(tGuardar); tGuardar = null;
        if (terminado) return;
        try {
          if (texto.value.trim() || respondeA) localStorage.setItem(clave, JSON.stringify({ texto: texto.value, respondeA, autorA, en: Date.now() }));
          else localStorage.removeItem(clave);
        } catch { /* sin guardar en este navegador */ }
      }
      const tocar = () => { clearTimeout(tGuardar); tGuardar = setTimeout(guardar, 600); };
      addEventListener('pagehide', guardar, { signal: senal });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') guardar(); }, { signal: senal });
      function ponerCita(id, autor) {
        respondeA = id; autorA = autor || '';
        cita.hidden = false; cita.textContent = '';
        cita.append(document.createTextNode(L('Respondiendo a ', 'Replying to ')), el('b', null, autorA || L('esa respuesta', 'that reply')), el('button', { type: 'button', title: L('No responder a esa', 'Don\'t reply to that one'), 'aria-label': L('No responder a esa', 'Don\'t reply to that one'), onmousedown: sinFoco, onclick: () => { respondeA = null; autorA = ''; cita.hidden = true; tocar(); pintar(); } }, '✕'));
      }
      try {
        const b = JSON.parse(localStorage.getItem(clave) || 'null');
        if (b && Date.now() - Number(b.en || 0) < 30 * 86400e3) { texto.value = String(b.texto || ''); if (Number(b.respondeA) > 0) ponerCita(Number(b.respondeA), b.autorA); }
      } catch { /* sin borrador */ }

      texto.addEventListener('focus', () => { enfocada = true; pintar(); crecer(texto); });
      const soltada = () => setTimeout(() => { if (!enfocada || dock.contains(document.activeElement)) return; enfocada = false; pintar(); }, 150);
      dock.addEventListener('focusout', soltada);
      // (y por las dudas, un toque afuera de la barra: que no quede "escribiendo" sin el foco)
      document.addEventListener('pointerdown', (e) => { if (!dock.contains(e.target)) soltada(); }, { capture: true, signal: senal });
      texto.addEventListener('input', () => { crecer(texto); pintar(); ver(texto.value); tocar(); });
      texto.addEventListener('paste', (e) => { const fs = Array.from((e.clipboardData && e.clipboardData.files) || []); if (fs.length) { e.preventDefault(); sel.agregar(fs); } });
      texto.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); boton.click(); }
        if (e.key === 'Escape') { e.preventDefault(); texto.blur(); }
      });
      conMenciones(texto, dock);
      cajaFotos.addEventListener('fotos', pintar);
      pintar();
      if (texto.value) { crecer(texto); ver(texto.value); }

      // Mandar (desde la barra o desde el editor grande)
      const irALaNueva = () => {
        const pag = Math.max(1, Math.ceil((Number(P.respuestas || 0) + 1) / Number(P.porPagina || 40)));
        // (en lugar del tema de antes: asi atras vuelve al feed y no al mismo tema sin la respuesta; 6/12/2026)
        location.replace(P.foro + P.dir + '?' + (pag > 1 ? 'pagina=' + pag + '&' : '') + 'nuevo=1#final');
      };
      async function mandar(t, fs) {
        await pedir('responder', { tema: P.tema, texto: t, fotos: fs, respondeA }, 90000, (parte) => { msg.textContent = cuantoVa(parte); });
        limpiarCacheForo();
        terminado = true;
        try { localStorage.removeItem(clave); } catch { /* sin borrador */ }
        irALaNueva();
      }
      boton.addEventListener('click', async () => {
        if (boton.disabled) return;
        mandando = true; pintar();
        msg.className = 'comp-aviso'; msg.textContent = alMandar(fotos, L('Mandando…', 'Sending…'));
        try { await mandar(texto.value, fotos.slice()); } catch (err) {
          mandando = false; pintar();
          if (sinSesion(err)) { msg.className = 'comp-aviso error'; msg.textContent = L('Se cerró tu sesión: entrá de nuevo.', 'Your session ended: sign in again.'); irAEntrar(); return; }
          msg.className = 'comp-aviso error'; msg.textContent = queError(err.message);
        }
      });
      // Agrandar: lo escrito (y las fotos elegidas) pasan al editor grande; al cerrarlo vuelve a la barra
      function agrandar() {
        abrirEditor({ respuesta: {
          titulo: P.titulo || '', autorA: respondeA ? (autorA || L('esa respuesta', 'that reply')) : '', texto: texto.value,
          tomarFotos: () => { const p = fotos.splice(0); sel.pintar(); pintar(); return p; },
          guardar: (t) => { if (terminado) return; texto.value = t; tocar(); },
          cerrar: (t) => { if (terminado) return; texto.value = t; crecer(texto); guardar(); pintar(); ver(texto.value); },
          publicar: (t) => mandar(t, []),
        } });
      }
      // "Responder" en una respuesta: la barra se abre respondiendo a esa
      caja.__citar = (id, autor) => {
        ponerCita(id, autor);
        tocar();
        texto.focus();
        enfocada = enfocada || document.activeElement === texto;
        pintar();
      };
    });
  }

  // ── Me gusta (temas) y 👍 (respuestas) ──
  const mios = new Set();
  const tocados = new Set(); // los que se tocaron antes de saber cuales eran propios (eso gana)
  // Al abrir la pagina (y al volver a ella con "atras"): los propios se ven apretados, con los numeros, las caritas y el
  // cartelito al dia (la pagina puede ser de hace un minuto; /mios de esta web). raices: solo lo de ahi adentro (las
  // publicaciones que se acaban de agregar al final del feed)
  function marcarMios(raices) {
    const en = (sel) => (raices ? raices.flatMap((r) => $$(sel, r)) : $$(sel));
    const temas = [...new Set(en('[data-megusta]').map((b) => b.dataset.megusta))];
    const resps = [...new Set(en('[data-reaccion]').map((b) => b.dataset.reaccion))];
    if (!temas.length && !resps.length) return;
    fetch(R('/mios?temas=') + temas.join(',') + '&respuestas=' + resps.join(','), { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => {
        if (!d) return;
        const poner = (k, sel, x) => {
          if (tocados.has(k) || !x) return;
          x.mio ? mios.add(k) : mios.delete(k);
          for (const b of $$(sel)) {
            b.dataset.n = String(Number(x.n) || 0); b.classList.toggle('mio', !!x.mio);
            const s = $('.n', b); if (s) s.textContent = num(x.n);
            if (typeof x.titulo === 'string') b.title = x.titulo;
            const c = $('.caras', b);
            if (c && typeof x.caras === 'string') { const t = document.createElement('template'); t.innerHTML = x.caras; const nueva = t.content.firstElementChild; if (nueva) c.replaceWith(nueva); }
          }
        };
        for (const [id, x] of Object.entries(d.temas || {})) poner('t' + id, `[data-megusta="${Number(id)}"]`, x);
        for (const [id, x] of Object.entries(d.respuestas || {})) poner('r' + id, `[data-reaccion="${Number(id)}"]`, x);
        // (las encuestas: los votos al dia y las opciones propias marcadas)
        for (const [id, x] of Object.entries(d.encuestas || {})) for (const box of en(`.encuesta[data-encuesta="${Number(id)}"]`)) pintarEncuesta(box, x.votos, x.total, x.mios);
      });
  }
  window.addEventListener('pageshow', (e) => { if (e.persisted && yo && yo.conectado) { tocados.clear(); marcarMios(); } });
  function pintarMg(sel, n, mio) {
    for (const b of $$(sel)) {
      b.dataset.n = String(n); b.classList.toggle('mio', !!mio);
      const s = $('.n', b) || $('span', b); if (s) s.textContent = num(n);
      // la carita propia, primera en la pila (o fuera, si lo saco)
      const c = $('.caras', b);
      if (!c || !yo || !yo.usuario) continue;
      const u = String(yo.usuario).toLowerCase();
      const ya = $$('[data-u]', c).find((x) => x.dataset.u === u);
      if (mio && !ya) { const cara = avatar(yo, 'cara'); cara.dataset.u = u; c.prepend(cara); while (c.children.length > 3) c.lastElementChild.remove(); }
      else if (!mio && ya) ya.remove();
      c.hidden = !c.children.length;
    }
  }
  async function meGusta(b) {
    const id = Number(b.dataset.megusta);
    const sel = `[data-megusta="${id}"]`;
    const antes = Number(b.dataset.n || 0), eraMio = mios.has('t' + id);
    const valor = eraMio ? 0 : 1;
    tocados.add('t' + id);
    listasGustan.delete(id); // (la lista de quienes dieron me gusta cambia)
    pintarMg(sel, Math.max(0, antes + (valor ? 1 : -1)), !!valor);
    valor ? mios.add('t' + id) : mios.delete('t' + id);
    try {
      const r = await pedir('megusta', { tema: id, valor }, 30000);
      if (typeof r.likes === 'number') pintarMg(sel, r.likes, r.mine === 1);
      r.mine === 1 ? mios.add('t' + id) : mios.delete('t' + id);
    } catch (err) {
      pintarMg(sel, antes, eraMio); eraMio ? mios.add('t' + id) : mios.delete('t' + id);
      if (sinSesion(err)) return irAEntrar();
      aviso(queError(err.message));
    }
  }
  async function reaccion(b) {
    const id = Number(b.dataset.reaccion);
    const antes = Number(b.dataset.n || 0), eraMio = mios.has('r' + id);
    tocados.add('r' + id);
    pintarMg(`[data-reaccion="${id}"]`, Math.max(0, antes + (eraMio ? -1 : 1)), !eraMio);
    eraMio ? mios.delete('r' + id) : mios.add('r' + id);
    try { await pedir('reaccion', { mensaje: id, emoji: '👍', quitar: eraMio }, 30000); } catch (err) {
      pintarMg(`[data-reaccion="${id}"]`, antes, eraMio); eraMio ? mios.add('r' + id) : mios.delete('r' + id);
      if (sinSesion(err)) return irAEntrar();
      aviso(queError(err.message));
    }
  }

  // ── Seguir a una persona (seguir.js del chat): sus temas nuevos avisan en la campanita, el celular y el mail ──
  let seguidos = new Set();
  function pintarSeguir(usuario, sigo) {
    for (const b of $$(`[data-seguir="${CSS.escape(usuario)}"]`)) {
      b.classList.toggle('sigo', !!sigo);
      b.textContent = sigo ? L('Siguiendo', 'Following') : L('Seguir', 'Follow');
      b.setAttribute('aria-pressed', String(!!sigo));
    }
  }
  function marcarSeguidos(yo) {
    const mio = String(yo.usuario || '').toLowerCase();
    for (const b of $$('[data-seguir]')) {
      const u = b.dataset.seguir;
      if (u === mio) { b.hidden = true; const fila = b.closest('[data-persona]'); if (fila) fila.hidden = true; continue; }
      pintarSeguir(u, seguidos.has(u));
      // (en "Para seguir" quedan los que todavia no sigue)
      const fila = b.closest('[data-persona]'); if (fila && seguidos.has(u)) fila.hidden = true;
    }
    for (const bloque of $$('[data-para-seguir]')) if (!$$('[data-persona]', bloque).some((f) => !f.hidden)) bloque.hidden = true;
  }
  document.addEventListener('mouseover', (e) => { const b = e.target.closest && e.target.closest('.btn-seguir.sigo'); if (b) b.textContent = L('Dejar de seguir', 'Unfollow'); });
  document.addEventListener('mouseout', (e) => { const b = e.target.closest && e.target.closest('.btn-seguir.sigo'); if (b && !b.contains(e.relatedTarget)) b.textContent = L('Siguiendo', 'Following'); });
  async function seguir(b) {
    const usuario = b.dataset.seguir;
    const quiero = !seguidos.has(usuario);
    b.disabled = true;
    try {
      const r = await fetch(C.chat + '/puente/api/seguir', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario, seguir: quiero }) });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) { irAEntrar(); return; }
      if (!r.ok) throw new Error(d.error || L('No se pudo.', 'That didn\'t work.'));
      d.sigo ? seguidos.add(usuario) : seguidos.delete(usuario);
      pintarSeguir(usuario, d.sigo);
      for (const n of $$(`[data-seguidores="${CSS.escape(usuario)}"]`)) n.textContent = num(d.seguidores);
      aviso(d.sigo ? L('Te vamos a avisar cuando publique algo nuevo.', 'We\'ll let you know when they post something new.') : L('Ya no lo seguís.', 'You no longer follow them.'));
    } catch (err) { aviso(queError(err.message)); } finally { b.disabled = false; }
  }

  // ── Los avisos de las respuestas de un tema (el dueño, 5/12/2026: "X respondió tu tema", poder desuscribirse, y quien
  // escribe un tema queda suscripto): la campanita de la barra del tema. Lo guarda el chat (campana.js), como seguir ──
  function marcarAvisos(si) {
    for (const b of $$('[data-avisos]')) {
      b.hidden = false;
      b.classList.toggle('activo', !!si);
      b.setAttribute('aria-pressed', String(!!si));
      const s = $('span', b);
      if (s) s.textContent = si ? L('Suscripto', 'Subscribed') : L('Suscribirme', 'Subscribe');
      b.title = si ? L('Te avisamos cuando alguien responde en este tema. Tocá para dejar de recibir esos avisos.', 'We let you know when someone replies to this topic. Tap to stop those notices.') : L('Recibí un aviso cuando alguien responda en este tema', 'Get a notice when someone replies to this topic');
      b.setAttribute('aria-label', si ? L('Suscripto a las respuestas de este tema: tocá para dejar de recibir avisos', 'Subscribed to the replies to this topic: tap to stop the notices') : L('Suscribirme a las respuestas de este tema', 'Subscribe to the replies to this topic'));
    }
  }
  function pintarAvisos() {
    fetch(C.chat + '/puente/api/campana/tema?tema=' + encodeURIComponent(C.tema), { credentials: 'include', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { if (d && d.sesion) marcarAvisos(d.suscripto); });
  }
  async function avisos(b) {
    const si = !b.classList.contains('activo');
    b.disabled = true;
    try {
      const r = await fetch(C.chat + '/puente/api/campana/tema', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tema: Number(C.tema), activa: si }) });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) { irAEntrar(); return; }
      if (!r.ok) throw new Error(d.error || L('No se pudo.', 'That didn\'t work.'));
      marcarAvisos(d.suscripto);
      aviso(d.suscripto ? L('Listo: te vamos a avisar cuando alguien responda en este tema.', 'Done: we\'ll let you know when someone replies to this topic.') : L('Listo: ya no te vamos a avisar de las respuestas de este tema.', 'Done: we won\'t tell you about replies to this topic anymore.'));
    } catch (err) { aviso(queError(err.message)); } finally { b.disabled = false; }
  }

  // ── Editar lo propio (el tema o una respuesta) ──
  // El texto tal cual (la web lo da en /fuente/ID); las fotos y los videos que ya tiene quedan como [foto 1], [video 2]... en su lugar
  // del texto, y abajo se ven, con una × para sacarlas. Las nuevas van al final. Lo cambia el chat (edit-message y, el
  // titulo, set-topic-meta: foroPuente.cliente.js), con sus mismos controles, y la pagina dice "editado el ..."
  const FOTO_LINEA = /^\s*((?:spoiler-img:)?\/uploads\/[^\s?#]+\.(?:jpe?g|png|gif|webp|avif))\s*$/i;
  const VIDEO_LINEA = /^\s*(\[file:[^\]\n]+\.(?:mp4|webm|mov|m4v|ogv)\]\(\/uploads\/([^\s|)]+)\|[^)\n]*\))\s*$/i;
  function mostrarEditar(yo) {
    if (!yo || !yo.conectado || !yo.id) return;
    for (const b of $$('[data-editar]')) if (Number(b.dataset.uid) === Number(yo.id)) b.hidden = false;
  }
  async function editar(b) {
    const id = Number(b.dataset.editar), esTema = b.dataset.tema === '1';
    const resp = esTema ? null : b.closest('.resp');
    const zona = esTema ? $('.art-texto') : resp && $('.resp-t', resp);
    if (!zona || zona.__editando) return;
    b.disabled = true;
    let d;
    try {
      const r = await fetch('/fuente/' + id, { cache: 'no-store' });
      d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || L('No se pudo abrir para editar.', 'It couldn\'t be opened for editing.'));
    } catch (err) { aviso(queError(err.message)); return; } finally { b.disabled = false; }
    // Un tema se edita en el editor grande (con su portada y las herramientas); una respuesta, aca mismo
    if (esTema && d.tema) {
      abrirEditor({ editar: { id, canal: d.canal, titulo: d.titulo, tituloDerivado: d.tituloDerivado, etiquetas: d.etiquetas, texto: d.texto, portada: d.portada || '' } });
      return;
    }
    zona.__editando = true;
    // Las fotos y los videos que ya tiene, como [foto N] (en ingles, [photo N]) o [video N]
    const viejas = []; // { linea, nombre: 'foto 1', img }
    const lineas = String(d.texto || '').replace(/\r\n?/g, '\n').split('\n').map((l) => {
      const m = FOTO_LINEA.exec(l), v = m ? null : VIDEO_LINEA.exec(l);
      if (!m && !v) return l;
      const nombre = (v ? 'video ' : L('foto ', 'photo ')) + (viejas.length + 1);
      viejas.push({ linea: v ? v[1] : m[1], nombre, img: v ? `/video/${v[2]}.jpg` : m[1].replace(/^spoiler-img:/, '') });
      return `[${nombre}]`;
    });
    const quitadas = new Set();
    const nuevas = [];
    const titulo = esTema ? el('input', { class: 'campo', type: 'text', maxlength: '120', 'aria-label': L('Título', 'Title') }) : null;
    if (titulo) titulo.value = d.titulo || d.tituloDerivado || '';
    const texto = el('textarea', { class: 'comp-texto', rows: '6', maxlength: '50000', 'aria-label': L('Texto', 'Text') });
    texto.value = lineas.join('\n');
    const cajaViejas = el('div', { class: 'comp-fotos' });
    const pintarViejas = () => {
      cajaViejas.textContent = '';
      viejas.forEach(({ nombre, img }, i) => {
        if (quitadas.has(i + 1)) return;
        cajaViejas.append(el('div', { class: 'comp-foto' }, el('img', { src: img, alt: '' }), el('span', { class: 'ef-n' }, nombre),
          el('button', { type: 'button', title: L('Sacar', 'Remove'), 'aria-label': L('Sacar ', 'Remove ') + nombre, onclick: () => {
            quitadas.add(i + 1);
            texto.value = texto.value.split('\n').filter((l) => l.trim() !== `[${nombre}]`).join('\n').split(`[${nombre}]`).join('');
            pintarViejas();
          } }, '×')));
      });
    };
    pintarViejas();
    const cajaNuevas = el('div', { class: 'comp-fotos' });
    const sel = selectorFotos(cajaNuevas, nuevas);
    texto.addEventListener('input', () => crecer(texto));
    texto.addEventListener('paste', (e) => { const fs = Array.from((e.clipboardData && e.clipboardData.files) || []); if (fs.length) { e.preventDefault(); sel.agregar(fs); } });
    conMenciones(texto);
    const msg = el('div', { class: 'comp-aviso', role: 'status' });
    const guardar = el('button', { class: 'btn-pub', type: 'button' }, L('Guardar', 'Save'));
    const cancelar = el('button', { class: 'btn-gris', type: 'button' }, L('Cancelar', 'Cancel'));
    const ayuda = viejas.length ? el('div', { class: 'ed-ayuda' }, viejas.some((x) => x.nombre.startsWith('video'))
      ? ((donde) => L(`Las fotos y los videos van donde dice ${donde}: podés moverlos en el texto. Para sacar uno, tocá su ×.`, `Photos and videos go where it says ${donde}: you can move them in the text. To remove one, tap its ×.`))(viejas.slice(0, 2).map((x) => `[${x.nombre}]`).join(', ') + (viejas.length > 2 ? '…' : ''))
      : L('Las fotos van donde dice [foto 1], [foto 2]…: podés moverlas en el texto. Para sacar una, tocá su ×.', 'Photos go where it says [photo 1], [photo 2]…: you can move them in the text. To remove one, tap its ×.')) : null;
    const editor = el('div', { class: 'editor' + (esTema ? ' ed-tema' : '') }, titulo, texto, ayuda, cajaViejas, cajaNuevas,
      el('div', { class: 'fila' }, el('button', { class: 'ico', type: 'button', title: L('Agregar fotos o videos', 'Add photos or videos'), 'aria-label': L('Agregar fotos o videos', 'Add photos or videos'), html: ICO.foto, onclick: sel.abrir }), sel.input, cancelar, guardar), msg);
    zona.hidden = true;
    zona.after(editor);
    const cerrar = () => { editor.remove(); zona.hidden = false; zona.__editando = false; };
    cancelar.addEventListener('click', cerrar);
    let guardando = false;
    guardar.addEventListener('click', async () => {
      if (guardando) return;
      // Cada [foto N] o [video N] vuelve a ser lo que era (en su propio renglon); lo que se saco, fuera
      const salida = [];
      for (const l of texto.value.replace(/\r\n?/g, '\n').split('\n')) {
        const sola = /^\s*\[(?:foto|photo|video) (\d+)\]\s*$/.exec(l);
        if (sola) { const n = Number(sola[1]); if (viejas[n - 1] && !quitadas.has(n)) salida.push(viejas[n - 1].linea); continue; }
        const sueltas = [];
        const resto = l.replace(/\[(?:foto|photo|video) (\d+)\]/g, (x, n) => { n = Number(n); if (viejas[n - 1] && !quitadas.has(n)) sueltas.push(viejas[n - 1].linea); return ''; });
        if (resto.trim() || !sueltas.length) salida.push(resto);
        salida.push(...sueltas);
      }
      const cuerpo = salida.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      if (!cuerpo && !nuevas.length) { msg.className = 'comp-aviso error'; msg.textContent = L('Escribí algo o dejá una foto o un video.', 'Write something, or leave a photo or a video.'); return; }
      const datos = { mensaje: id, canal: d.canal, texto: cuerpo, fotos: nuevas.slice() };
      if (esTema) {
        const t = titulo.value.trim();
        if (!t) { msg.className = 'comp-aviso error'; msg.textContent = L('Poné un título.', 'Add a title.'); titulo.focus(); return; }
        // (un tema sin titulo propio lo toma de su primer renglon: si no se cambio, queda asi)
        if (d.titulo || t !== d.tituloDerivado) { datos.titulo = t; datos.etiquetas = d.etiquetas || []; }
      }
      guardando = true; guardar.disabled = true;
      msg.className = 'comp-aviso'; msg.textContent = alMandar(nuevas, L('Guardando…', 'Saving…'));
      try {
        await pedir('editar', datos, 90000, (parte) => { msg.textContent = cuantoVa(parte); });
        msg.textContent = L('¡Listo!', 'Done!');
        // La pagina de nuevo (sin la copia de un minuto), en el mismo lugar
        const u = new URL(location.href);
        u.searchParams.set('nuevo', String(Date.now()));
        u.hash = esTema ? '' : 'r' + id;
        location.replace(u.toString());
      } catch (err) {
        guardando = false; guardar.disabled = false;
        if (sinSesion(err)) { msg.className = 'comp-aviso error'; msg.textContent = L('Se cerró tu sesión: entrá de nuevo.', 'Your session ended: sign in again.'); irAEntrar(); return; }
        msg.className = 'comp-aviso error'; msg.textContent = queError(err.message);
      }
    });
    (titulo || texto).focus();
    crecer(texto);
    editor.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  // ── Los videos ──
  // De a uno: al darle play a uno, se frenan los demas. Y si el navegador no lo puede mostrar (algunos no ven los videos
  // de ciertos celulares), en su lugar queda para bajarlo. (si lo que se corto es la conexion, no: se puede seguir)
  document.addEventListener('play', (e) => { for (const v of $$('.video video')) if (v !== e.target && !v.paused) v.pause(); }, true);
  document.addEventListener('error', (e) => {
    const v = e.target, caja = v && v.tagName === 'VIDEO' && v.closest('.video');
    if (!caja || !v.error || v.error.code === 2) return;
    caja.textContent = '';
    caja.append(el('p', { class: 'video-no' }, L('Este video no se puede ver acá. ', 'This video can\'t be played here. '), el('a', { href: v.getAttribute('src'), download: v.dataset.nombre || '' }, L('Bajarlo', 'Download it'))));
  }, true);

  // ── Compartir ──
  let menu = null;
  function cerrarMenu() { if (menu) { menu.remove(); menu = null; } }
  // Copiar: el portapapeles del navegador; adentro de la app (el foro va en un marco) puede no estar permitido, y ahi
  // se copia a la vieja usanza (un texto elegido y "copiar"). Si nada anda, el enlace queda a la vista para copiarlo a mano
  async function copiar(txt) {
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(txt); return true; } } catch { /* sigue */ }
    try {
      const ta = el('textarea', { readonly: true, 'aria-hidden': 'true', style: 'position:fixed;top:0;left:0;width:2px;height:2px;padding:0;border:0;opacity:0' });
      ta.value = txt;
      document.body.appendChild(ta);
      ta.focus(); ta.select(); ta.setSelectionRange(0, txt.length);
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) return true;
    } catch { /* sigue */ }
    return false;
  }
  function enlaceAMano(url) {
    const vieja = $('.enlace-mano'); if (vieja) vieja.remove();
    const campo = el('input', { type: 'text', readonly: true, value: url, 'aria-label': L('Enlace', 'Link') });
    const caja = el('div', { class: 'enlace-mano', role: 'dialog', 'aria-label': L('Copiá el enlace', 'Copy the link') },
      el('div', { class: 'em-tit' }, L('Copiá el enlace', 'Copy the link')), campo,
      el('button', { class: 'btn-gris', type: 'button', onclick: () => caja.remove() }, L('Listo', 'Done')));
    document.body.appendChild(caja);
    campo.focus(); campo.select();
  }
  async function copiarEnlace(url) {
    if (await copiar(url)) aviso(L('Enlace copiado', 'Link copied')); else enlaceAMano(url);
  }
  function compartirEnChat(url) {
    if (window.name === 'cv-foro' && window.parent !== window) { try { window.parent.postMessage({ cv: 'compartir', texto: url }, C.chat); return; } catch { /* abajo */ } }
    location.href = C.chat + '/app?compartir=' + encodeURIComponent(url);
  }
  function compartir(b) {
    const url = b.dataset.compartir, titulo = b.dataset.titulo || document.title;
    // (en el celular tambien el de aca, que tiene CV Chat primero; el menu de compartir del telefono, en "Más opciones")
    abrirMenu(b, url, titulo);
  }
  function abrirMenu(b, url, titulo) {
    if (menu) { const era = menu.__de === b; cerrarMenu(); if (era) return; }
    const ir = (u) => { window.open(u, '_blank', 'noopener,width=640,height=560'); cerrarMenu(); };
    const it = (fondo, icono, txt, fn) => el('button', { class: 'mc-it', type: 'button', onclick: fn }, el('span', { class: 'mc-ic', style: 'background:' + fondo, html: icono }), txt);
    const t = encodeURIComponent(titulo), u = encodeURIComponent(url);
    const telefono = navigator.share && matchMedia('(pointer: coarse)').matches;
    menu = el('div', { class: 'menu-comp', role: 'menu' },
      it('#5865f2', ICO.chat, L('Compartir en CV Chat', 'Share on CV Chat'), () => { cerrarMenu(); compartirEnChat(url); }),
      it('#2f3136', ICO.link, L('Copiar enlace', 'Copy link'), () => { cerrarMenu(); copiarEnlace(url); }),
      it('#000', ICO.x, L('Compartir en X', 'Share on X'), () => ir('https://x.com/intent/post?text=' + t + '&url=' + u)),
      it('#25d366', ICO.wa, 'WhatsApp', () => ir('https://wa.me/?text=' + encodeURIComponent(titulo + ' ' + url))),
      it('#229ed9', ICO.tg, 'Telegram', () => ir('https://t.me/share/url?url=' + u + '&text=' + t)),
      it('#1877f2', ICO.fb, 'Facebook', () => ir('https://www.facebook.com/sharer/sharer.php?u=' + u)),
      telefono ? it('#3a3b41', ICO.link, L('Más opciones…', 'More options…'), () => { cerrarMenu(); navigator.share({ title: titulo, url }).catch(() => {}); }) : null);
    menu.__de = b;
    document.body.appendChild(menu);
    const r = b.getBoundingClientRect();
    const ancho = menu.offsetWidth, alto = menu.offsetHeight;
    let left = r.right - ancho + window.scrollX, top = r.bottom + 8 + window.scrollY;
    if (left < 8) left = 8;
    if (r.bottom + 8 + alto > window.innerHeight) top = r.top - alto - 8 + window.scrollY;
    menu.style.left = left + 'px'; menu.style.top = top + 'px';
    const primero = $('.mc-it', menu); if (primero) primero.focus();
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { cerrarMenu(); cerrarHoja(); if (typeof cerrarGustan === 'function') cerrarGustan(); } });

  // ── Los fijados: ocultarlos (se recuerda cuales) y ver los otros ──
  function fijados() {
    const f = $('[data-fijados]');
    if (!f) return;
    let ocultos = '';
    try { ocultos = localStorage.getItem('cvforo_fijados_ocultos') || ''; } catch { /* sin guardar */ }
    if (ocultos && ocultos === f.dataset.fijados) f.hidden = true;
    const otros = $('.fij-otros', f), mas = $('[data-fijados-mas]', f);
    if (mas && otros) mas.addEventListener('click', (e) => { e.stopPropagation(); otros.hidden = !otros.hidden; mas.setAttribute('aria-expanded', String(!otros.hidden)); });
    document.addEventListener('click', (e) => { if (otros && !otros.hidden && !f.contains(e.target)) { otros.hidden = true; if (mas) mas.setAttribute('aria-expanded', 'false'); } }, conSenal());
    const x = $('[data-fijados-cerrar]', f);
    if (x) x.addEventListener('click', () => { f.hidden = true; try { localStorage.setItem('cvforo_fijados_ocultos', f.dataset.fijados); } catch { /* sin guardar */ } });
  }

  // ── Quienes dieron me gusta: tocando las caras o el numero del 👍, o manteniendolo apretado (con el dedo o el mouse) ──
  // En la PC, al lado del boton; en el celular, una hoja que sube desde abajo, como "Más" de la barra, con una vibracion
  // cortita (el dueño, 6/12/2026: "la animación de como se abre este menú es fea... que también tenga haptic"). Se abre
  // ya con su alto: un renglon gris por persona hasta que llega la lista, que se pide apenas se apoya el dedo en las
  // caras (antes decia "Cargando…" y despues crecia). El me gusta no se marca por haberlo mantenido apretado.
  let gustan = null, fondoGustan = null;
  function cerrarGustan() {
    const g = gustan, f = fondoGustan;
    gustan = null; fondoGustan = null;
    // (en el celular baja, y despues se va)
    if (g && g.classList.contains('hoja')) {
      g.classList.remove('es-abierta'); if (f) f.classList.remove('es-abierta');
      setTimeout(() => { g.remove(); if (f) f.remove(); }, 200);
      return;
    }
    if (g) g.remove();
    if (f) f.remove();
  }
  const vibrar = (ms) => { try { if (navigator.vibrate && matchMedia('(pointer: coarse)').matches) navigator.vibrate(ms); } catch { /* sin vibracion */ } };
  // La lista de cada tema: una vez por minuto (y de nuevo si se toca el me gusta: meGusta)
  const listasGustan = new Map(); // id -> { en, promesa }
  function pedirGustan(id) {
    const g = listasGustan.get(id);
    if (g && Date.now() - g.en < 60000) return g.promesa;
    const e = { en: Date.now(), promesa: fetch(R('/me-gusta/') + id, { cache: 'no-store' }).then((r) => r.json()) };
    e.promesa.catch(() => { if (listasGustan.get(id) === e) listasGustan.delete(id); });
    listasGustan.set(id, e);
    return e.promesa;
  }
  const textoGustan = (n) => (n === 1 ? L('Le gusta a 1 persona', 'Liked by 1 person') : L(`Les gusta a ${num(n)} personas`, `Liked by ${num(n)} people`));
  function abrirGustan(b, largo) {
    cerrarGustan(); cerrarMenu();
    const id = Number(b.dataset.megusta);
    const n = Number(b.dataset.n || 0);
    const celu = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
    const lista = el('div', { class: 'gu-lista' });
    for (let i = 0; i < Math.min(Math.max(n, 1), 12); i++) lista.append(el('div', { class: 'gu-fila gu-gris', 'aria-hidden': 'true' }, el('span', { class: 'av' }), el('span', { class: 'gu-t' }, el('i'), el('i'))));
    const g = el('div', { class: 'gustan' + (celu ? ' hoja' : ''), role: 'dialog', 'aria-label': L('Quienes dieron me gusta', 'People who liked this'), 'aria-busy': 'true' },
      el('div', { class: 'gu-cab' }, el('b', null, textoGustan(n)),
        el('button', { type: 'button', class: 'gu-x', title: L('Cerrar', 'Close'), 'aria-label': L('Cerrar', 'Close'), onclick: cerrarGustan }, '×')), lista);
    gustan = g;
    g.__b = b; // (de que boton es: tocar otra vez sus caras la cierra)
    if (celu) { fondoGustan = el('div', { class: 'gu-fondo', onclick: cerrarGustan }); document.body.appendChild(fondoGustan); }
    document.body.appendChild(g);
    if (celu) {
      vibrar(largo ? 15 : 10);
      // (primero abajo, y recien ahi sube: con la clase puesta de entrada aparecia de golpe)
      getComputedStyle(g).transform;
      g.classList.add('es-abierta'); if (fondoGustan) fondoGustan.classList.add('es-abierta');
    } else {
      const r = b.getBoundingClientRect();
      const ancho = g.offsetWidth, alto = g.offsetHeight;
      let left = r.left + window.scrollX, top = r.bottom + 8 + window.scrollY;
      if (left + ancho > window.scrollX + document.documentElement.clientWidth - 8) left = window.scrollX + document.documentElement.clientWidth - ancho - 8;
      if (r.bottom + 8 + alto > window.innerHeight) top = r.top - alto - 8 + window.scrollY;
      g.style.left = Math.max(8, left) + 'px'; g.style.top = top + 'px';
    }
    pedirGustan(id).then((d) => {
      if (gustan !== g) return;
      lista.innerHTML = (d && d.html) || '';
      if (!d || !d.total) lista.append(el('div', { class: 'gu-cargando' }, L('Todavía nadie dio me gusta.', 'No likes yet.')));
      const cab = $('.gu-cab b', g);
      if (cab && d && typeof d.total === 'number' && d.total) cab.textContent = textoGustan(d.total);
      g.removeAttribute('aria-busy');
    }, () => {
      if (gustan !== g) return;
      lista.textContent = ''; lista.append(el('div', { class: 'gu-cargando' }, L('No se pudo cargar. Probá de nuevo.', 'It couldn\'t be loaded. Try again.')));
      g.removeAttribute('aria-busy');
    });
  }
  // Mantener apretado: medio segundo sin moverse
  let apretado = null;
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest && e.target.closest('[data-megusta]');
    if (!b || (e.pointerType === 'mouse' && e.button !== 0)) return;
    // (las caras o el numero abren la lista: se pide desde ya)
    if (Number(b.dataset.n || 0) > 0 && e.target.closest('.caras, .n')) pedirGustan(Number(b.dataset.megusta)).catch(() => {});
    const x0 = e.clientX, y0 = e.clientY;
    const t = setTimeout(() => { apretado = null; b.__largo = Date.now(); abrirGustan(b, true); }, 480);
    apretado = { b, t, x0, y0 };
  });
  const soltarApretado = () => { if (apretado) { clearTimeout(apretado.t); apretado = null; } };
  document.addEventListener('pointermove', (e) => { if (apretado && Math.hypot(e.clientX - apretado.x0, e.clientY - apretado.y0) > 10) soltarApretado(); });
  for (const ev of ['pointerup', 'pointercancel', 'scroll']) document.addEventListener(ev, soltarApretado, true);
  // (en el celular, mantener apretado no abre el menu del navegador sobre el boton)
  document.addEventListener('contextmenu', (e) => { const b = e.target.closest && e.target.closest('[data-megusta]'); if (b) e.preventDefault(); });

  // ── "← categoria" arriba de un tema: si se llego desde otra pagina del foro (el feed general, otra categoria, un
  // perfil, la busqueda, otro tema), vuelve ahi, donde se estaba (el feed con la misma publicacion arriba), y dice a
  // donde. Si se entro directo al tema (un enlace del chat, uno compartido), a la categoria como siempre. El enlace sigue
  // siendo el de la categoria (lo usa moderar al borrar el tema). El dueño, 6/12/2026: "debería llevarme hacia atrás en
  // dónde estaba previamente que es el timeline general y no solamente la categoría" ──
  function volverDondeEstaba() {
    const v = $('.art .volver');
    // Adentro de CV Chat, un tema abierto desde el chat (la fila de CV Foro, un enlace, un aviso): vuelve al inicio del
    // foro, con todas las categorias, en el lugar del tema (asi el atras siguiente sale del foro). El dueño, 17/12/2026:
    // "debería ir atrás hacia el timeline con todas las categorías completas". En el navegador, a la categoria como siempre
    if (v && enChat && !(posNav > 0)) {
      const s = $('span', v); if (s) s.textContent = L('Inicio', 'Home');
      v.setAttribute('aria-label', L('Volver a Inicio', 'Back to Home'));
      v.addEventListener('click', (e) => {
        if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        irA(R('/'), { empujar: false });
      });
      return;
    }
    const nav = window.navigation;
    if (!v || !nav || !nav.currentEntry || !nav.canGoBack) return;
    const antes = nav.entries()[nav.currentEntry.index - 1];
    let u; try { u = new URL(antes && antes.url); } catch { return; }
    if (u.origin !== location.origin) return;
    if (/^\/en(?:\/|$)/.test(u.pathname) !== EN) return;
    const p = u.pathname.replace(EN ? /^\/en/ : /^$/, '').replace(/\/+$/, '') || '/';
    const cat = (C.foros || []).find((f) => '/' + f.slug === p);
    const nombre = p === '/' ? L('Inicio', 'Home') : p === L('/siguiendo', '/following') ? L('Siguiendo', 'Following') : p === L('/buscar', '/search') ? L('Búsqueda', 'Search')
      : /^\/u\//.test(p) ? '@' + decodeURIComponent(p.slice(3)) : cat ? cat.nombre : L('Volver', 'Back');
    const s = $('span', v); if (s) s.textContent = nombre;
    v.setAttribute('aria-label', L('Volver a ', 'Back to ') + nombre);
    v.addEventListener('click', (e) => {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      try { const r = nav.back(); if (r && r.finished) { r.committed.catch(() => {}); r.finished.catch(() => {}); } } catch { location.href = v.href; }
    });
  }
  // ── Todo junto ──
  document.addEventListener('click', (e) => {
    // Las caras y el numero del 👍 abren la lista de quienes dieron me gusta (y si ya esta abierta, la cierran); el me
    // gusta se pone solo con la manito (el dueño, 5/12/2026: mantener apretado en la PC no se entendia)
    const mgB = e.target.closest && e.target.closest('[data-megusta]');
    const enCaras = !!(mgB && e.target.closest('.caras, .n'));
    const listaDeEste = !!(enCaras && gustan && gustan.__b === mgB);
    if (gustan && !gustan.contains(e.target)) {
      // (el toque que suelta un mantener apretado no cierra la lista que acaba de abrirse)
      const lb = e.target.closest && e.target.closest('[data-megusta]');
      if (!(lb && lb.__largo && Date.now() - lb.__largo < 1500)) cerrarGustan();
    }
    const t = e.target.closest && e.target.closest('[data-megusta],[data-reaccion],[data-compartir],[data-crear],[data-citar],[data-seguir],[data-editar],[data-avisos]');
    if (!t) { if (menu && !menu.contains(e.target)) cerrarMenu(); return; }
    // Un 👍 que se mantuvo apretado abrio la lista: no se marca el me gusta
    if (t.__largo && Date.now() - t.__largo < 1500) { t.__largo = 0; e.preventDefault(); return; }
    if (enCaras && t === mgB) { e.preventDefault(); if (!listaDeEste) abrirGustan(mgB); return; }
    if (t.matches('[data-compartir]')) { e.preventDefault(); e.stopPropagation(); compartir(t); return; }
    cerrarMenu();
    if (t.matches('[data-crear]')) { e.preventDefault(); abrirCompositor(); return; }
    e.preventDefault();
    conYo((yo) => {
      if (!yo.conectado) { irAEntrar(); return; }
      if (t.matches('[data-seguir]')) seguir(t);
      else if (t.matches('[data-avisos]')) avisos(t);
      else if (t.matches('[data-editar]')) editar(t);
      else if (t.matches('[data-megusta]')) meGusta(t);
      else if (t.matches('[data-reaccion]')) reaccion(t);
      else if (t.matches('[data-citar]')) { const c = $('[data-responder]'); if (c && c.__citar) c.__citar(Number(t.dataset.citar), t.dataset.autor); }
    });
  });

  // Lo de la sesion en cada pagina (al cargar y en cada pagina que se abre sin recargar: iniciarPagina)
  function paginaConYo() {
  conYo((yo) => {
    // "Siguiendo" sin la sesion: entrar
    if (C.siguiendo && !yo.conectado) {
      const v = $('.vacio');
      if (v) { v.textContent = L('Entrá con tu cuenta de CV Chat para ver lo que publican las personas que seguís. ', 'Sign in with your CV Chat account to see what the people you follow post. '); v.append(el('a', { class: 'btn-pub', href: entrarUrl() }, L('Entrar', 'Sign in'))); }
    }
    // "Editar" en lo propio
    mostrarEditar(yo);
    // La campanita del tema: suscripto o no a las respuestas
    if (yo.conectado && C.vista === 'tema' && C.tema) pintarAvisos();
    // "Siguiendo" (en la columna y en las pestañas) y a quien sigue
    if (yo.conectado) {
      for (const a of $$('[data-siguiendo]')) a.hidden = false;
      // (lo que ya se sabe, al toque; despues, al dia)
      if (seguidos.size) marcarSeguidos(yo);
      fetch(C.chat + '/puente/api/seguir', { credentials: 'include', cache: 'no-store' }).then((r) => r.json()).catch(() => null)
        .then((d) => { seguidos = new Set((d && d.seguidos) || []); marcarSeguidos(yo); });
      // Sus me gusta, apretados
      marcarMios();
    }
    // "Mis publicaciones"
    const mias = $('[data-mias]');
    if (mias && yo.conectado && yo.usuario) {
      mias.href = R('/u/') + encodeURIComponent(String(yo.usuario).toLowerCase());
      mias.hidden = false;
      if (C.autor && C.autor === String(yo.usuario).toLowerCase()) { mias.classList.add('activo'); const ini = $('.nav .item'); if (ini && ini !== mias) ini.classList.remove('activo'); }
    }
    // Con la sesion, la pagina puente se va abriendo de a poco (asi publicar y los me gusta andan al toque)
    if (yo.conectado && (C.vista === 'feed' || C.vista === 'tema')) {
      const ya = () => abrirPuente().catch(() => {});
      setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(ya, { timeout: 5000 }) : ya()), 2500);
    }
  });
  }

  // ── El feed sin paginas (el dueño, 4/12/2026: "quisiera que sea un scroll infinito hasta que realmente se acaben los
  // posts para ver") ──
  // Al acercarse al final se trae la pagina siguiente (la misma direccion ?pagina=N que siguen los buscadores) y se
  // agregan sus publicaciones, hasta la ultima. Los numeros de pagina siguen en la pagina, escondidos (para los
  // buscadores y sin JavaScript). Al volver con "atras" desde un tema se vuelven a traer las que se habian cargado y se
  // vuelve a la misma altura (si el navegador no guardo la pagina entera)
  function sinPaginas(inicial) {
    const centro = $('.centro');
    const nav = centro && $(':scope > .paginas', centro);
    if (!nav || (C.vista !== 'feed' && C.vista !== 'buscar')) return;
    let sig = $('a[rel="next"]', nav);
    const fin = !sig;
    nav.hidden = true;
    // (en la busqueda, los resultados: temas, respuestas o personas)
    const busca = C.vista === 'buscar';
    const ITEMS = busca ? ':scope > article.res' : ':scope > article.post';
    const clave = (x) => x.getAttribute(busca ? 'data-res' : 'data-tema');
    const vistos = new Set($$(ITEMS, centro).map(clave).filter(Boolean));
    const estado = el('div', { class: 'mas-feed', 'aria-live': 'polite' });
    nav.before(estado);
    let cargando = false, extra = 0;
    const alFinal = () => {
      estado.textContent = '';
      estado.append(el('span', {}, busca ? L('No hay más resultados', 'No more results') : L('No hay más publicaciones', 'No more posts')), ' · ',
        el('button', { type: 'button', class: 'lnk', onclick: () => scrollTo({ top: 0, behavior: 'smooth' }) }, L('Volver arriba', 'Back to top')));
    };
    if (fin) { alFinal(); return; }
    const cerca = () => estado.getBoundingClientRect().top < innerHeight + 1500;
    async function cargar() {
      if (cargando || !sig) return false;
      cargando = true;
      estado.textContent = '';
      estado.append(el('span', { class: 'girando', 'aria-hidden': 'true' }), el('span', {}, L('Cargando más…', 'Loading more…')));
      try {
        const corte = new AbortController();
        const reloj = setTimeout(() => corte.abort(), 20000);
        const r = await fetch(sig.href, { credentials: 'same-origin', signal: corte.signal }).finally(() => clearTimeout(reloj));
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
        const c2 = doc.querySelector('.centro');
        const nuevos = c2 ? $$(ITEMS, c2).filter((x) => { const k = clave(x); if (!k || vistos.has(k)) return false; vistos.add(k); return true; }) : [];
        for (const x of nuevos) estado.before(x);
        sig = c2 ? $(':scope > .paginas a[rel="next"]', c2) : null;
        extra++;
        if (nuevos.length) conYo((yo) => { if (yo.conectado) { marcarMios(nuevos); if (busca && seguidos) marcarSeguidos(yo); } });
        if (!sig) alFinal(); else estado.textContent = '';
        cargando = false;
        return true;
      } catch {
        cargando = false;
        estado.textContent = '';
        estado.append(el('span', {}, busca ? L('No se pudieron cargar más resultados. ', 'More results couldn\'t be loaded. ') : L('No se pudieron cargar más publicaciones. ', 'More posts couldn\'t be loaded. ')), el('button', { type: 'button', class: 'lnk', onclick: () => cargar().then((ok) => { if (ok && cerca()) cargar(); }) }, L('Reintentar', 'Try again')));
        return false;
      }
    }
    // (un poco antes de llegar: cuando faltan unos 1500 px; si lo que llego no alcanza a llenar la pantalla, otra mas)
    const io = new IntersectionObserver((es) => {
      if (es.some((x) => x.isIntersecting)) cargar().then((ok) => { if (ok && sig && cerca()) io.unobserve(estado), io.observe(estado); });
    }, { rootMargin: '0px 0px 1500px 0px' });
    io.observe(estado);
    // Volver con "atras" (de un tema al feed): la misma lista, con la misma publicacion arriba, al toque. Al irse se
    // guarda lo que se veia (las publicaciones, hasta ~2 MB, y cual estaba arriba); al volver se pone eso mismo, sin
    // esperar a la red, y se la deja en su lugar mientras terminan de cargar las fotos (que cambian el alto). Antes se
    // volvian a pedir las paginas una por una y recien despues se bajaba: mientras tanto se veia el principio, y si se
    // tocaba la pantalla quedaba ahi (el dueño, 6/12/2026: "me vuelve al timeline todo scrolleado para arriba")
    const k = 'cvforo-feed:' + location.pathname + location.search;
    try { history.scrollRestoration = 'manual'; } catch { /* sin eso */ }
    const enPantalla = () => {
      for (const x of $$(ITEMS, centro)) { const r = x.getBoundingClientRect(); if (r.bottom > 56) return { id: clave(x), top: Math.round(r.top) }; }
      return null;
    };
    // (solo cuando el navegador deja la pagina; al pasar a otra sin recargar, esta queda guardada tal cual: irA)
    addEventListener('pagehide', () => {
      if (!centro.isConnected) return;
      const d = { extra, y: Math.round(scrollY), ancla: enPantalla(), sig: sig ? sig.href : null };
      try { const html = $$(ITEMS, centro).map((x) => x.outerHTML).join(''); if (html.length < 2e6) d.html = html; } catch { /* sin la lista */ }
      const guardar = () => sessionStorage.setItem(k, JSON.stringify(d));
      // (si no entra: se borran las de otras listas, y si igual no, sin la lista)
      try { guardar(); } catch {
        try { for (let i = sessionStorage.length - 1; i >= 0; i--) { const kk = sessionStorage.key(i); if (kk && kk !== k && kk.startsWith('cvforo-feed:')) sessionStorage.removeItem(kk); } guardar(); } catch {
          try { delete d.html; guardar(); } catch { /* sin guardar */ }
        }
      }
    }, conSenal());
    let como = '';
    try { como = (performance.getEntriesByType('navigation')[0] || {}).type || ''; } catch { /* sin eso */ }
    let antes = null;
    // (solo la pagina que cargo el navegador: las que se abren sin recargar vuelven con "atras" tal cual, irA)
    try { antes = inicial && como === 'back_forward' ? JSON.parse(sessionStorage.getItem(k) || 'null') : null; } catch { antes = null; }
    if (antes && antes.y > 0) {
      // (si mientras tanto la persona ya se movio, no se la lleva a ningun lado)
      let movio = false;
      for (const ev of ['wheel', 'touchstart', 'keydown', 'mousedown']) addEventListener(ev, () => { movio = true; }, { once: true, passive: true });
      const alLugar = () => {
        const id = antes.ancla && antes.ancla.id;
        const a = id ? $$(ITEMS, centro).find((x) => clave(x) === String(id)) : null;
        if (a) scrollTo(0, scrollY + a.getBoundingClientRect().top - antes.ancla.top);
        else scrollTo(0, antes.y);
      };
      // (unos segundos, mientras cargan las fotos de arriba, que la publicacion no se corra)
      const sostener = () => {
        if (typeof ResizeObserver !== 'function') return;
        const hasta = Date.now() + 4000;
        const ro = new ResizeObserver(() => { if (movio || Date.now() > hasta) { ro.disconnect(); return; } alLugar(); });
        ro.observe(centro);
        setTimeout(() => ro.disconnect(), 4200);
      };
      let puestos = [];
      if (antes.html) {
        const molde = document.createElement('template');
        molde.innerHTML = antes.html;
        puestos = Array.from(molde.content.children).filter((x) => x.matches(busca ? 'article.res' : 'article.post'));
      }
      if (puestos.length) {
        const viejos = $$(ITEMS, centro);
        const marca = document.createComment('');
        (viejos[0] || estado).before(marca);
        for (const x of viejos) x.remove();
        marca.after(...puestos);
        marca.remove();
        vistos.clear();
        for (const x of puestos) { const c = clave(x); if (c) vistos.add(c); }
        extra = antes.extra || 0;
        sig = antes.sig ? { href: antes.sig } : null;
        if (!sig) alFinal();
        conYo((yo) => { if (yo.conectado) { marcarMios(puestos); if (busca && seguidos) marcarSeguidos(yo); } });
        alLugar();
        sostener();
      } else {
        // (sin la lista guardada: se vuelven a pedir las paginas, como antes)
        (async () => {
          for (let i = 0; i < Math.min(30, antes.extra || 0) && sig; i++) if (!(await cargar())) break;
          if (!movio) { alLugar(); sostener(); }
        })();
      }
    }
  }

  // ── El buscador (foroWeb.js buscadorHtml; lo que encuentra, foroBuscar.js) ──
  // Mientras se escribe, las sugerencias (/buscar/sugerencias): temas, personas y categorias, con lo buscado marcado;
  // con las flechas y Enter se elige una, y Enter solo (o "Buscar «...»") lleva a la pagina de resultados. En el celu,
  // la lupa abre la busqueda en toda la pantalla (y "atras" la cierra)
  const LUPA = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="m15.5 15.5 5 5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  const FLECHA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const escTxt = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function engancharBuscador(form) {
    const input = $('input[name="q"]', form), caja = $('.bus-sug', form);
    if (!input || !caja || form.__bus) return;
    form.__bus = true;
    let reloj = 0, pedido = 0, activo = -1;
    const items = () => $$('.bus-i', caja);
    const cerrar = () => { caja.hidden = true; activo = -1; for (const x of items()) x.classList.remove('activo'); };
    const mover = (n) => {
      const l = items();
      if (!l.length) return;
      activo = activo < 0 ? (n > 0 ? 0 : l.length - 1) : (activo + n + l.length) % l.length;
      l.forEach((x, i) => x.classList.toggle('activo', i === activo));
      l[activo].scrollIntoView({ block: 'nearest' });
    };
    function pintar(d, q) {
      caja.textContent = '';
      const grupo = (txt) => caja.append(el('div', { class: 'bus-g' }, txt));
      if (d.temas.length) {
        grupo(L('Temas', 'Topics'));
        for (const t of d.temas) caja.append(el('a', { class: 'bus-i', href: t.url }, el('span', { class: 'dot', style: '--c:' + t.color }), el('span', { class: 't' }, el('b', { html: t.html }), t.x ? el('small', { class: 'x', html: t.x }) : el('small', {}, t.cat))));
      }
      if (d.personas.length) {
        grupo(L('Personas', 'People'));
        for (const p of d.personas) caja.append(el('a', { class: 'bus-i', href: p.url, html: p.av + '<span class="t"><b>' + p.html + '</b><small>@' + escTxt(p.usuario) + '</small></span>' }));
      }
      if (d.categorias.length) {
        grupo(L('Categorías', 'Categories'));
        for (const c of d.categorias) caja.append(el('a', { class: 'bus-i', href: c.url }, el('span', { class: 'dot', style: '--c:' + c.color }), el('span', { class: 't' }, el('b', {}, c.nombre))));
      }
      if (!d.temas.length && !d.personas.length && !d.categorias.length) caja.append(el('div', { class: 'bus-nada' }, d.total ? L('Ningún título con eso: está en algunas respuestas.', 'No titles with that: it\'s in some replies.') : L('No hay nada con eso en el foro.', 'Nothing with that on the forum.')));
      caja.append(el('a', { class: 'bus-i bus-todo', href: R('/buscar?q=') + encodeURIComponent(q) }, el('span', { class: 'lupa', html: LUPA }), el('span', { class: 't' }, el('b', {}, L('Buscar «' + q + '»', 'Search “' + q + '”')), d.total ? el('small', {}, num(d.total) + (d.total === 1 ? L(' resultado', ' result') : L(' resultados', ' results')) + L(' en temas y respuestas', ' in topics and replies')) : null)));
      activo = -1;
      caja.hidden = false;
    }
    async function pedir(q) {
      const n = ++pedido;
      try {
        const r = await fetch(R('/buscar/sugerencias?q=') + encodeURIComponent(q), { credentials: 'same-origin' });
        const d = await r.json().catch(() => null);
        if (n !== pedido || input.value.trim() !== q) return;
        if (!r.ok || !d) { cerrar(); return; }
        pintar(d, q);
      } catch { /* sin conexion: sin sugerencias */ }
    }
    input.addEventListener('input', () => {
      clearTimeout(reloj);
      const q = input.value.trim();
      if (q.length < 2) { pedido++; cerrar(); return; }
      reloj = setTimeout(() => pedir(q), 150);
    });
    input.addEventListener('focus', () => { if (caja.childElementCount && input.value.trim().length >= 2) caja.hidden = false; });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && !caja.hidden) { e.preventDefault(); mover(1); }
      else if (e.key === 'ArrowUp' && !caja.hidden) { e.preventDefault(); mover(-1); }
      else if (e.key === 'Escape') { if (!caja.hidden) { e.stopPropagation(); cerrar(); } else if (form.closest('.bus-cel')) cerrarBusquedaCel(); else input.blur(); }
      else if (e.key === 'Enter' && activo >= 0 && !caja.hidden) { const a = items()[activo]; if (a) { e.preventDefault(); cerrar(); ir(a.href); } }
    });
    // (la busqueda del celu queda para todas las paginas; la de cada pagina, con su señal)
    document.addEventListener('pointerdown', (e) => { if (!form.contains(e.target)) cerrar(); }, form.closest('.bus-cel') ? undefined : conSenal());
    form.addEventListener('submit', (e) => { if (input.value.trim().length < 2) { e.preventDefault(); input.focus(); } });
  }
  let busCel = null;
  function abrirBusquedaCel() {
    if (!busCel) {
      busCel = el('div', { class: 'bus-cel', role: 'dialog', 'aria-modal': 'true', 'aria-label': L('Buscar en el foro', 'Search the forum') });
      const volver = el('button', { type: 'button', class: 'bus-volver', 'aria-label': L('Volver', 'Back'), html: FLECHA });
      const form = el('form', { class: 'buscador grande', action: R('/buscar'), method: 'get', role: 'search', 'data-buscador': '' });
      form.innerHTML = '<label class="bus-campo">' + LUPA + `<input type="search" name="q" placeholder="${L('Buscar en el foro', 'Search the forum')}" autocomplete="off" enterkeyhint="search" maxlength="120" aria-label="${L('Buscar en el foro', 'Search the forum')}"></label>`
        + '<div class="bus-sug" hidden></div>';
      busCel.append(el('div', { class: 'bus-cel-cab' }, volver, form));
      document.body.append(busCel);
      engancharBuscador(form);
      volver.addEventListener('click', cerrarBusquedaCel);
    }
    busCel.hidden = false;
    document.documentElement.classList.add('con-bus-cel');
    try { history.pushState({ cvBusca: 1 }, ''); } catch { /* sin historial */ }
    // (en el mismo toque, asi se abre el teclado)
    $('input', busCel).focus();
  }
  function cerrarBusquedaCel() {
    if (!busCel || busCel.hidden) return;
    if (history.state && history.state.cvBusca) { history.back(); return; }
    busCel.hidden = true;
    document.documentElement.classList.remove('con-bus-cel');
  }
  addEventListener('popstate', () => { if (busCel && !busCel.hidden) { busCel.hidden = true; document.documentElement.classList.remove('con-bus-cel'); } });

  // ── Las fotos en grande (el dueño, 6/12/2026: "Debería abrirme la foto en grande para ir scrolleando horizontalmente
  // todas las fotos del post para verlas y haciendo haptic como hace en X") ──
  // Tocar una foto de un tema o de una respuesta (o la grilla de fotos de una publicacion en el feed) abre todas las
  // fotos de esa publicacion en toda la pantalla: se pasa de una a otra deslizando de costado (con una vibracion cortita
  // en cada una) y se cierra con la ✕, con atras, tocando lo negro o deslizando la foto hacia arriba o abajo. Primero se
  // ve la achicada (ya bajada) y enseguida la original. Antes el enlace abria la foto sola en la pagina, y adentro de CV
  // Chat no se podia (ERR_BLOCKED_BY_RESPONSE: las fotos no se dejan mostrar como pagina en un marco)
  let visor = null;
  const X_VISOR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  // (adentro de CV Chat, la barra de abajo del chat se esconde mientras tanto: cv-foro-app.js)
  const avisarVisor = (si) => { if (enChat) { try { window.parent.postMessage({ cv: 'visor', abierto: si }, C.chat); } catch { /* nada */ } } };
  function cerrarVisor() {
    const v = visor;
    if (!v) return;
    visor = null;
    v.__fin();
    v.classList.remove('es-abierto');
    document.documentElement.classList.remove('con-visor');
    avisarVisor(false);
    setTimeout(() => v.remove(), 180);
  }
  // fotos: [{ chica: la que ya se ve (achicada), grande: la original }]
  function abrirVisor(fotos, desde) {
    if (!fotos.length) return;
    cerrarVisor(); cerrarMenu(); cerrarGustan();
    let actual = Math.max(0, Math.min(fotos.length - 1, desde || 0));
    const varias = fotos.length > 1;
    const cuenta = el('span', { class: 'vs-n' }, varias ? `${actual + 1} / ${fotos.length}` : '');
    const tira = el('div', { class: 'vs-tira' });
    const hojas = fotos.map((f) => { const im = el('img', { alt: '', decoding: 'async', draggable: 'false' }); const h = el('div', { class: 'vs-hoja' }, im); h.__f = f; h.__im = im; tira.append(h); return h; });
    const ir = (d) => tira.scrollTo({ left: (actual + d) * tira.clientWidth, behavior: 'smooth' });
    const v = el('div', { class: 'visor' + (varias ? ' varias' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': L('Fotos', 'Photos') }, tira,
      el('div', { class: 'vs-cab' }, el('button', { type: 'button', class: 'vs-x', title: L('Cerrar', 'Close'), 'aria-label': L('Cerrar', 'Close'), html: X_VISOR, onclick: cerrarVisor }), cuenta),
      varias ? el('button', { type: 'button', class: 'vs-ant', 'aria-label': L('Foto anterior', 'Previous photo'), onclick: () => ir(-1) }, '‹') : null,
      varias ? el('button', { type: 'button', class: 'vs-sig', 'aria-label': L('Foto siguiente', 'Next photo'), onclick: () => ir(1) }, '›') : null);
    visor = v;
    // (la achicada, que ya esta bajada, y cuando llega la original, esa; tambien las de al lado, para pasar sin esperar)
    const cargar = (i) => {
      const h = hojas[i];
      if (!h || h.__puesta) return;
      h.__puesta = true;
      const { chica, grande } = h.__f;
      h.__im.src = chica || grande;
      if (grande && grande !== chica) { const g = new Image(); g.decoding = 'async'; g.onload = () => { h.__im.src = grande; }; g.src = grande; }
    };
    const alrededor = () => { cargar(actual); cargar(actual + 1); cargar(actual - 1); };
    alrededor();
    document.body.appendChild(v);
    document.documentElement.classList.add('con-visor');
    avisarVisor(true);
    tira.scrollLeft = actual * tira.clientWidth;
    getComputedStyle(v).opacity; // (se ve aparecer)
    v.classList.add('es-abierto');
    vibrar(10);
    // Otra foto: cuando la tira se acomoda en otra (vibra cortito, como en X)
    const acomodada = () => {
      const i = Math.round(tira.scrollLeft / Math.max(1, tira.clientWidth));
      if (i === actual || i < 0 || i >= hojas.length) return;
      const antes = hojas[actual].__im; antes.style.transform = ''; antes.style.transition = '';
      actual = i;
      cuenta.textContent = `${actual + 1} / ${fotos.length}`;
      vibrar(8);
      alrededor();
    };
    let tm = null;
    tira.addEventListener('scroll', () => { clearTimeout(tm); tm = setTimeout(acomodada, 120); }, { passive: true });
    if ('onscrollend' in window) tira.addEventListener('scrollend', () => { clearTimeout(tm); acomodada(); });
    // Deslizar hacia arriba o abajo: la foto sigue al dedo y, si se fue lejos, se cierra
    let y0 = null, x0 = 0, dy = 0, vertical = null;
    tira.addEventListener('touchstart', (e) => { if (e.touches.length !== 1) { y0 = null; return; } y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0; vertical = null; }, { passive: true });
    tira.addEventListener('touchmove', (e) => {
      if (y0 === null || e.touches.length !== 1) return;
      const p = e.touches[0], dx = p.clientX - x0;
      dy = p.clientY - y0;
      if (vertical === null && (Math.abs(dy) > 10 || Math.abs(dx) > 10)) vertical = Math.abs(dy) > Math.abs(dx);
      if (!vertical) return;
      const im = hojas[actual].__im;
      im.style.transition = 'none'; im.style.transform = `translateY(${dy}px)`;
      v.style.backgroundColor = `rgba(0, 0, 0, ${Math.max(0.35, 0.96 - Math.abs(dy) / 600)})`;
    }, { passive: true });
    const soltar = () => {
      if (y0 === null) return;
      y0 = null;
      if (!vertical) return;
      if (Math.abs(dy) > 110) { cerrarVisor(); return; }
      const im = hojas[actual].__im;
      im.style.transition = 'transform .18s ease-out'; im.style.transform = '';
      v.style.backgroundColor = '';
    };
    tira.addEventListener('touchend', soltar, { passive: true });
    tira.addEventListener('touchcancel', soltar, { passive: true });
    // Tocar lo negro (afuera de la foto): se cierra
    tira.addEventListener('click', (e) => { if (e.target === tira || e.target.classList.contains('vs-hoja')) cerrarVisor(); });
    // Con teclado: las flechas y Escape; al girar o abrir el plegable, la misma foto
    const tecla = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarVisor(); }
      else if (e.key === 'ArrowRight' && actual < hojas.length - 1) { e.preventDefault(); ir(1); }
      else if (e.key === 'ArrowLeft' && actual > 0) { e.preventDefault(); ir(-1); }
    };
    const medida = () => { tira.scrollLeft = actual * tira.clientWidth; };
    document.addEventListener('keydown', tecla, true);
    addEventListener('resize', medida);
    v.__fin = () => { document.removeEventListener('keydown', tecla, true); removeEventListener('resize', medida); };
  }
  // Tocar una foto (antes que barra.js, que abre los enlaces del marco en la misma pagina: por eso en window)
  addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const t = e.target instanceof Element ? e.target : null;
    if (!t || t.closest('.visor')) return;
    // una foto de un tema o de una respuesta: todas las de ese texto
    const fig = t.closest('figure.foto');
    if (fig && $('a[href]', fig)) {
      // (con spoiler, en el celu: el primer toque la deja ver)
      if (fig.classList.contains('con-spoiler') && !fig.classList.contains('visto') && matchMedia('(hover: none)').matches) { e.preventDefault(); e.stopPropagation(); fig.classList.add('visto'); return; }
      const figs = $$('figure.foto', fig.closest('.texto') || fig.parentElement).filter((f) => $('a[href]', f));
      const fotos = figs.map((f) => { const im = $('img', f); return { chica: im ? im.currentSrc || im.src : null, grande: $('a[href]', f).href }; });
      e.preventDefault(); e.stopPropagation();
      abrirVisor(fotos, figs.indexOf(fig));
      return;
    }
    // la portada de un tema y cualquier otra foto con enlace a su archivo: adentro de la app ese enlace no se abre como
    // pagina (ERR_BLOCKED_BY_RESPONSE; el dueño, 6/12/2026), asi que va al visor como las demas. La portada, con las
    // fotos del texto del tema despues (no las de las respuestas)
    const enlace = t.closest('a[href]');
    const imEnl = enlace && $('img', enlace);
    if (imEnl && /\/uploads\/[^?#]+\.(?:jpe?g|png|gif|webp|avif)$/i.test(new URL(enlace.href, location.href).pathname)) {
      let fotos = [{ chica: imEnl.currentSrc || imEnl.src, grande: enlace.href }];
      const portada = enlace.closest('figure.portada');
      const main = portada && portada.closest('main');
      if (main) {
        const figs = $$('figure.foto', main).filter((f) => !f.closest('article.resp') && $('a[href]', f));
        fotos = fotos.concat(figs.map((f) => { const im = $('img', f); return { chica: im ? im.currentSrc || im.src : null, grande: $('a[href]', f).href }; }));
      }
      e.preventDefault(); e.stopPropagation();
      abrirVisor(fotos, 0);
      return;
    }
    // la grilla de fotos de una publicacion en el feed (data-fotos: todas, tambien las del "+N")
    const grilla = t.closest('.post-fotos[data-fotos]');
    if (grilla) {
      let lista = [];
      try { lista = JSON.parse(grilla.dataset.fotos || '[]'); } catch { lista = []; }
      if (!Array.isArray(lista) || !lista.length) return;
      const pfs = $$('.pf', grilla), pf = t.closest('.pf');
      const chicas = pfs.map((p) => { const im = $('img', p); return im ? im.currentSrc || im.src : null; });
      e.preventDefault(); e.stopPropagation();
      abrirVisor(lista.map((g, i) => ({ chica: chicas[i] || null, grande: new URL(g, location.href).href })), Math.max(0, pfs.indexOf(pf)));
    }
  }, true);

  // ── El boton atras adentro de CV Chat (el marco "cv-foro": barra.js le pregunta a esta pagina antes de volver a la
  // anterior): cierra lo que este abierto arriba, de a uno, y dice si cerro algo. Con el editor grande, el de crear un
  // tema o la lista de me gusta abiertos, atras llevaba a los canales del chat (el dueño, 6/12/2026) ──
  window.cvAtrasPagina = function () {
    if (mencLista) { cerrarMenciones(); return true; } // (la lista de a quien nombrar con @)
    if (visor) { cerrarVisor(); return true; } // (las fotos en grande)
    const velo = $('.mod-velo'); if (velo) { velo.click(); return true; } // (moderar: "Cancelar")
    try { if (window.cvForoEditor && window.cvForoEditor.atras && window.cvForoEditor.atras()) return true; } catch { /* sigue */ }
    if (gustan) { cerrarGustan(); return true; }
    if (menu) { cerrarMenu(); return true; }
    const mano = $('.enlace-mano'); if (mano) { mano.remove(); return true; }
    if (busCel && !busCel.hidden) { cerrarBusquedaCel(); return true; }
    if ($('.hoja-fondo')) { cerrarHoja(); return true; }
    const otros = $('[data-fijados] .fij-otros');
    if (otros && !otros.hidden) { otros.hidden = true; const m = $('[data-fijados-mas]'); if (m) m.setAttribute('aria-expanded', 'false'); return true; }
    // (un tema abierto desde el chat: como su flecha de arriba, al inicio del foro; desde ahi atras sale del foro)
    if (enChat && !(posNav > 0) && C.vista === 'tema') { irA(R('/'), { empujar: false }); return true; }
    return false;
  };
  // (la lupa del celu: una sola vez para todas las paginas)
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('[data-buscar-cel]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    abrirBusquedaCel();
  });
  function buscadores() {
    for (const f of $$('[data-buscador]')) if (!f.closest('.bus-cel')) engancharBuscador(f);
    // La categoria de los resultados: al elegirla, ya busca
    for (const f of $$('[data-filtros]')) { const sel = $('select', f); if (sel) sel.addEventListener('change', () => (f.requestSubmit ? f.requestSubmit() : f.submit())); }
    // Sin nada buscado todavia: la caja lista para escribir
    if (C.vista === 'buscar' && !C.q) { const i = $('.busca-cab input[name="q"]'); if (i) i.focus(); }
  }

  // ── Ahora en CV Chat (la columna de la derecha; en el celular, un renglon arriba del feed): lo cuenta el chat
  // (/puente/api/ahora). Sin sesion, solo los numeros ──
  // Lo ultimo que se supo queda guardado (en esta pestaña, 10 minutos): cada pagina lo muestra al armarse, sin esperar a
  // la red (antes, por un momento, arriba de la columna se veia "Los más comentados" y despues bajaba; el dueño, 6/12/2026)
  const AHORA_K = 'cvforo-ahora';
  let ahora = null;
  try { const g = JSON.parse(sessionStorage.getItem(AHORA_K) || 'null'); if (g && g.d && Date.now() - g.en < 10 * 60e3) ahora = g; } catch { ahora = null; }
  const hayAhora = () => !!($('[data-ahora-chat]') || $('[data-ahora-chat-m]'));
  function pintarAhora() {
    const caja = $('[data-ahora-chat]'), renglon = $('[data-ahora-chat-m]');
    const d = ahora && ahora.d;
    if ((!caja && !renglon) || !d) return;
    {
      const gente = d.conectados === 1 ? L('1 persona', '1 person') : num(d.conectados) + L(' personas', ' people');
      // Los numeros que no son cero (recien pasada la medianoche, "0 mensajes hoy" no dice nada)
      const numeros = (dondeChat) => {
        const partes = [];
        if (d.conectados) partes.push([gente, dondeChat]);
        if (d.mensajesHoy) partes.push([num(d.mensajesHoy), d.mensajesHoy === 1 ? L(' mensaje hoy', ' message today') : L(' mensajes hoy', ' messages today')]);
        if (d.partidas) partes.push([num(d.partidas), d.partidas === 1 ? L(' partida', ' game') : L(' partidas', ' games')]);
        const f = document.createDocumentFragment();
        if (!partes.length) { f.append(L('El chat del club, en vivo', 'The club\'s live chat')); return f; }
        partes.forEach(([n, t], i) => { if (i) f.append(' · '); f.append(el('b', {}, n), t); });
        return f;
      };
      if (caja) {
        caja.textContent = '';
        caja.append(el('h3', {}, el('span', { class: 'ac-punto' }), L('Ahora en CV Chat', 'Now on CV Chat')));
        caja.append(el('p', { class: 'ac-num' }, numeros(L(' en el chat', ' in the chat'))));
        if (d.caras && d.caras.length) {
          const fila = el('div', { class: 'ac-caras' });
          for (const p of d.caras) fila.append(p.foto ? el('img', { src: p.foto, alt: '', title: p.nombre, loading: 'lazy' }) : el('span', { class: 'ac-letra', title: p.nombre }, String(p.nombre || '?').charAt(0).toUpperCase()));
          if (d.conectados > d.caras.length) fila.append(el('span', { class: 'ac-mas' }, '+' + num(d.conectados - d.caras.length)));
          caja.append(fila);
        }
        for (const c of d.canales || []) caja.append(el('a', { class: 'ac-canal', href: c.url }, el('b', {}, '# ' + c.nombre), el('span', {}, num(c.n) + (c.n === 1 ? L(' mensaje', ' message') : L(' mensajes', ' messages')) + L(' en la última hora', ' in the last hour'))));
        caja.append(el('a', { class: 'ac-entrar', href: C.chat + '/app' }, L('Entrar a CV Chat', 'Open CV Chat')));
        caja.hidden = false;
      }
      if (renglon) {
        renglon.textContent = '';
        renglon.append(el('span', { class: 'ac-punto' }), el('span', { class: 'ac-txt' }, d.conectados || d.mensajesHoy || d.partidas ? 'CV Chat: ' : '', numeros(L(' ahora', ' now'))), el('span', { class: 'ac-ir' }, L('Entrar ›', 'Open ›')));
        renglon.href = C.chat + '/app';
        renglon.hidden = false;
      }
    }
  }
  let pidiendoAhora = false;
  function pedirAhora() {
    if (pidiendoAhora || !hayAhora()) return;
    pidiendoAhora = true;
    fetch(C.chat + '/puente/api/ahora', { credentials: 'include', cache: 'no-store' }).then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        ahora = { en: Date.now(), d };
        try { sessionStorage.setItem(AHORA_K, JSON.stringify(ahora)); } catch { /* sin guardar */ }
        pintarAhora();
      }).catch(() => {}).finally(() => { pidiendoAhora = false; });
  }
  // (una sola vez: cada minuto, con la pagina a la vista, se pide de nuevo; cada pagina se pinta al armarse, iniciarPagina)
  function ahoraChat() {
    setInterval(() => { if (document.visibilityState === 'visible') pedirAhora(); }, 60e3);
  }
  function ahoraDePagina() {
    pintarAhora();
    if (!ahora || Date.now() - ahora.en > 30e3) pedirAhora();
  }

  // ── Moderar (los administradores): "Moderar" prende los botones extra en la misma interfaz del foro ──
  // (moderarPagina: los botones en cada pagina nueva que se abre sin recargar)
  let moderarPagina = () => {};
  function moderar() {
    const ESCUDO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.6-3 8.6-7 10-4-1.4-7-5.4-7-10V6l7-3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 12l2 2 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    let activo = false, vigia = null;
    try { activo = localStorage.getItem('cvforo_moderar') === '1'; } catch { /* sin guardar */ }
    const fila = (mensaje, canal, fijado, cerrado) => el('div', { class: 'mod-fila', 'data-mod-tema': mensaje, 'data-mod-canal': canal },
      el('span', { class: 'mod-t' }, L('Moderar', 'Moderate')),
      el('button', { type: 'button', 'data-mod': fijado ? 'desfijar' : 'fijar' }, fijado ? L('📌 Desfijar', '📌 Unpin') : L('📌 Fijar', '📌 Pin')),
      el('button', { type: 'button', 'data-mod': cerrado ? 'abrir' : 'cerrar' }, cerrado ? L('🔓 Abrir', '🔓 Open') : L('🔒 Cerrar', '🔒 Close')),
      el('button', { type: 'button', 'data-mod': 'mover' }, L('📁 Mover', '📁 Move')),
      el('button', { type: 'button', class: 'peligro', 'data-mod': 'borrar' }, L('🗑 Borrar', '🗑 Delete')));
    function armar() {
      // El feed (tambien lo que llega bajando)
      for (const p of $$('article.post[data-tema]')) {
        if (p.querySelector('.mod-fila') || !p.dataset.canal) continue;
        const pie = p.querySelector('footer.acciones');
        const f = fila(p.dataset.tema, p.dataset.canal, !!p.dataset.fijado, !!p.dataset.cerrado);
        if (pie) pie.insertAdjacentElement('beforebegin', f); else p.appendChild(f);
      }
      // Un tema: arriba, abajo de quien lo escribio; y en cada respuesta, Borrar
      if (C.vista === 'tema' && C.tema && C.categoria && !$('.art > .mod-fila')) {
        const ancla = $('.art .barra-acc') || $('.art .byline');
        if (ancla) ancla.insertAdjacentElement('afterend', fila(C.tema, C.categoria, !!C.fijado, !!C.cerrado));
      }
      for (const r of $$('article.resp[data-msg]')) {
        const mini = r.querySelector('.resp-mini');
        if (!mini || mini.querySelector('.mod-borrar')) continue;
        mini.append(el('button', { type: 'button', class: 'acc chico mod-borrar', 'data-mod-resp': r.dataset.msg }, L('🗑 Borrar', '🗑 Delete')));
      }
    }
    function poner(si) {
      activo = si;
      document.documentElement.classList.toggle('moderando', si);
      try { localStorage.setItem('cvforo_moderar', si ? '1' : '0'); } catch { /* sin guardar */ }
      for (const b of $$('[data-moderar]')) { b.classList.toggle('activo', si); b.setAttribute('aria-pressed', String(si)); const s = b.querySelector('span'); if (s) s.textContent = si ? L('Moderando', 'Moderating') : L('Moderar', 'Moderate'); }
      if (si) {
        armar();
        // (lo que agrega el scroll infinito o una respuesta nueva, tambien)
        if (!vigia) { vigia = new MutationObserver(() => { if (activo) armar(); }); vigia.observe(document.body, { childList: true, subtree: true }); }
      }
    }
    function empezar(yo) {
      if (!yo || !yo.admin || $('[data-moderar]')) return;
      const boton = (cls) => el('button', { type: 'button', class: cls, 'data-moderar': '', 'aria-pressed': 'false', title: L('Mostrar los botones para moderar el foro', 'Show the buttons to moderate the forum'), html: ESCUDO + `<span>${L('Moderar', 'Moderate')}</span>` });
      const nav = $('.nav .item[data-mias]') || $('.nav .item[data-siguiendo]') || $('.nav .item');
      if (nav) nav.insertAdjacentElement('afterend', boton('item mod-boton'));
      const chips = $('.chips-m');
      if (chips) chips.append(boton('chip mod-chip'));
      const volver = $('.art .volver');
      if (volver) volver.insertAdjacentElement('afterend', boton('mod-pill'));
      for (const b of $$('[data-moderar]')) b.addEventListener('click', (e) => { e.preventDefault(); poner(!activo); });
      poner(activo);
    }
    // Una ventanita propia (no la del navegador), con el estilo del foro: confirmar, o elegir la categoria
    function preguntar(titulo, texto, boton, select) {
      return new Promise((ok) => {
        const velo = el('div', { class: 'mod-velo' });
        const cerrar = (v) => { velo.remove(); document.removeEventListener('keydown', tecla); ok(v); };
        const tecla = (e) => { if (e.key === 'Escape') cerrar(null); };
        const sel = select ? el('select', { class: 'chip-sel mod-sel' }, ...select.map((f) => el('option', { value: f.code }, f.nombre))) : null;
        const caja = el('div', { class: 'mod-caja', role: 'dialog', 'aria-label': titulo },
          el('b', {}, titulo), el('p', {}, texto), sel,
          el('div', { class: 'mod-botones' },
            el('button', { type: 'button', class: 'btn-gris', onclick: () => cerrar(null) }, L('Cancelar', 'Cancel')),
            el('button', { type: 'button', class: 'btn-pub' + (select ? '' : ' peligro'), onclick: () => cerrar(sel ? sel.value : true) }, boton)));
        velo.addEventListener('click', (e) => { if (e.target === velo) cerrar(null); });
        document.addEventListener('keydown', tecla);
        velo.appendChild(caja);
        document.body.appendChild(velo);
        (sel || caja.querySelector('.btn-gris')).focus();
      });
    }
    const recargar = (ruta) => { const u = new URL(ruta || location.href, location.href); u.searchParams.set('nuevo', String(Date.now())); location.replace(u.pathname + u.search + u.hash); };
    const HECHO = { fijar: L('Tema fijado.', 'Topic pinned.'), desfijar: L('Tema desfijado.', 'Topic unpinned.'), cerrar: L('Tema cerrado: ya no se puede responder.', 'Topic closed: no more replies.'), abrir: L('Tema abierto de nuevo.', 'Topic open again.'), mover: L('Tema movido.', 'Topic moved.'), borrar: L('Borrado.', 'Deleted.') };
    document.addEventListener('click', async (e) => {
      const b = e.target.closest && e.target.closest('[data-mod], [data-mod-resp]');
      if (!b || !activo) return;
      e.preventDefault(); e.stopPropagation();
      const caja = b.closest('[data-mod-tema]');
      const resp = b.dataset.modResp ? Number(b.dataset.modResp) : 0;
      const mensaje = resp || Number(caja && caja.dataset.modTema);
      const canal = caja ? caja.dataset.modCanal : C.categoria;
      const op = resp ? 'borrar' : b.dataset.mod;
      if (!mensaje || !canal || !op) return;
      const datos = { op, mensaje, canal };
      if (op === 'borrar' && !(await preguntar(resp ? L('¿Borrar esta respuesta?', 'Delete this reply?') : L('¿Borrar este tema?', 'Delete this topic?'), resp ? L('Se borra para todos, también en CV Chat.', 'It\'s deleted for everyone, on CV Chat too.') : L('Se borra el tema para todos, también en CV Chat.', 'The topic is deleted for everyone, on CV Chat too.'), L('Borrar', 'Delete')))) return;
      if (op === 'mover') {
        const otras = (C.foros || []).filter((f) => f.code !== canal);
        if (!otras.length) { aviso(L('No hay otra categoría.', 'There\'s no other category.')); return; }
        const destino = await preguntar(L('Mover el tema', 'Move the topic'), L('Se mueve con todas sus respuestas.', 'It moves with all its replies.'), L('Mover', 'Move'), otras);
        if (!destino) return;
        datos.destino = destino;
      }
      if (op === 'cerrar' || op === 'abrir') {
        // (el titulo y las etiquetas, como estan: cerrar los vuelve a escribir)
        const f = await fetch('/fuente/' + mensaje, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (!f || !f.tema) { aviso(L('No se pudo leer el tema. Probá de nuevo.', 'The topic couldn\'t be read. Try again.')); return; }
        datos.titulo = f.titulo || ''; datos.etiquetas = Array.isArray(f.etiquetas) ? f.etiquetas : [];
      }
      b.disabled = true;
      try {
        await pedir('moderar', datos, 30000);
        aviso(HECHO[op] || L('Listo.', 'Done.'));
        if (op === 'borrar' && resp) { const r = document.getElementById('r' + resp); if (r) r.remove(); return; }
        if (op === 'borrar' && C.vista === 'tema' && Number(C.tema) === mensaje) { const v = $('.art .volver'); recargar(v ? v.getAttribute('href') : R('/')); return; }
        if (op === 'borrar') { const p = b.closest('article.post'); if (p) p.remove(); return; }
        setTimeout(() => recargar(), 600);
      } catch (err) {
        if (sinSesion(err)) { irAEntrar(); return; }
        aviso(err.message || L('No se pudo.', 'That didn\'t work.'));
      } finally { b.disabled = false; }
    }, true);
    document.addEventListener('cv-yo', (e) => empezar(e.detail));
    if (window.__cvYo) empezar(window.__cvYo);
    moderarPagina = empezar;
  }

  moderar();

  // ── El perfil unico: con la sesion, sus medallas, sus partidas, desde cuando esta y "Mandar mensaje" (lo cuenta el
  // chat: /puente/api/perfil-completo; sin sesion no se muestra, como en el chat) ──
  function perfilCompleto(yo) {
    const cab = $('[data-perfil]');
    if (!cab || !yo || !yo.conectado || cab.dataset.cargado) return;
    cab.dataset.cargado = '1';
    fetch(C.chat + '/puente/api/perfil-completo?usuario=' + encodeURIComponent(cab.dataset.perfil), { credentials: 'include', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null)).then((d) => {
        if (!d) return;
        const dm = $('[data-perfil-dm]', cab);
        if (dm && !d.yo) dm.hidden = false;
        const extra = $('[data-perfil-extra]', cab);
        if (!extra) return;
        extra.textContent = '';
        const bits = [];
        if (d.desde) { const f = new Date(String(d.desde).replace(' ', 'T') + (/Z$|[+-]\d\d:?\d\d$/.test(d.desde) ? '' : 'Z')); if (!isNaN(f)) bits.push(L('En CV Chat desde ', 'On CV Chat since ') + f.toLocaleDateString(L('es-AR', 'en-US'), { month: 'long', year: 'numeric' })); }
        if (d.racha) bits.push('🔥 ' + L(d.racha + ' días seguidos escribiendo', 'writing ' + d.racha + ' days in a row'));
        if (bits.length) extra.append(el('div', { class: 'perfil-linea' }, bits.join(' · ')));
        if (d.medallas && d.medallas.length) extra.append(el('div', { class: 'perfil-medallas' }, ...d.medallas.map((m) => el('span', { class: 'perfil-medalla', title: m.detalle || '' }, (m.emoji || '🏅') + ' ' + m.nombre))));
        if (d.juegos && d.juegos.juegos && d.juegos.juegos.length) extra.append(el('div', { class: 'perfil-juegos' }, ...d.juegos.juegos.slice(0, 6).map((j) => el('span', { class: 'perfil-juego' }, el('b', {}, j.nombre), ' · ' + j.partidas + (j.partidas === 1 ? L(' partida', ' game') : L(' partidas', ' games')) + (j.ganadas ? ' · ' + j.ganadas + (j.ganadas === 1 ? L(' ganada', ' win') : L(' ganadas', ' wins')) : '')))));
        extra.hidden = !extra.childNodes.length;
      }).catch(() => {});
  }
  document.addEventListener('cv-yo', (e) => perfilCompleto(e.detail));
  if (window.__cvYo) perfilCompleto(window.__cvYo);
  // ── Las encuestas de un tema (foroWeb.js: cada opcion es un boton): votar o sacar el voto por la pagina puente. (Hasta
  // el 9/12/2026 decia $(...) en vez de $$(...): tiraba un error en todas las paginas del foro y cortaba lo que venia despues,
  // como "Crear publicación" desde otra pagina y "Pasarlo al foro") ──
  // Los votos de una encuesta en pantalla: las barras, los numeros, el total y las opciones propias marcadas
  function pintarEncuesta(box, votos, total, propios) {
    const multi = box.dataset.multi === '1', tot = Number(total) || 0;
    for (const x of $$('button.opcion[data-op]', box)) {
      const i = Number(x.dataset.op), n = Number((votos || {})[i] || 0), pct = tot ? Math.round((n / tot) * 100) : 0;
      const bar = $('.barra-opcion', x), vt = $('.opcion-votos', x);
      if (bar) bar.style.width = pct + '%';
      if (vt) vt.textContent = `${num(n)} (${pct}%)`;
      x.classList.toggle('votada', Array.isArray(propios) && propios.includes(i));
    }
    const pie = $('.encuesta-total', box);
    if (pie) pie.textContent = `${num(tot)} ${tot === 1 ? L('voto', 'vote') : L('votos', 'votes')}${multi ? L(' · varias opciones', ' · multiple choice') : ''}`;
  }
  function encuestas() {
    for (const box of $$('.encuesta[data-encuesta]')) {
      if (box.__encuesta) continue; // (una sola vez por encuesta, tambien en las paginas que vuelven con "atras")
      box.__encuesta = true;
      const tema = Number(box.dataset.encuesta), canal = box.dataset.canal;
      if (!tema || !canal) continue;
      const botones = $$('button.opcion[data-op]', box);
      for (const b of botones) {
        b.addEventListener('click', () => {
          conYo(async (y) => {
            if (!y.conectado) { irAEntrar(); return; }
            const op = Number(b.dataset.op), quitar = b.classList.contains('votada');
            botones.forEach((x) => { x.disabled = true; });
            try {
              const r = await pedir('votarEncuesta', { tema, canal, opcion: op, quitar });
              const tot = r.total || Object.values(r.votos || {}).reduce((a, n) => a + Number(n || 0), 0);
              pintarEncuesta(box, r.votos, tot, r.mios);
            } catch (err) {
              if (sinSesion(err)) irAEntrar(); else aviso(queError(err.message));
            } finally { botones.forEach((x) => { x.disabled = false; }); }
          });
        });
      }
    }
  }
  // ── Lo de cada pagina: al cargar (inicial) y en cada pagina que se abre sin recargar (irA) ──
  function iniciarPagina(inicial) {
    if (C.vista === 'tema') volverDondeEstaba();
    paginaConYo();
    if (!inicial) { conYo(perfilCompleto); conYo((y) => moderarPagina(y)); }
    ahoraDePagina();
    compositor();
    responder();
    encuestas();
    fijados();
    indice();
    sinPaginas(inicial);
    buscadores();
  }
  ahoraChat();
  iniciarPagina(true);
  // Recien publicado: la direccion queda limpia (sin ?nuevo=1) y, si vino de "Crear publicación" de otra pagina, el cuadro
  try {
    const u = new URL(location.href);
    if (u.searchParams.has('nuevo') || u.searchParams.has('crear')) {
      const crear = u.searchParams.has('crear');
      // (la cita: solo un enlace a un mensaje del chat o de Discord)
      let cita = u.searchParams.get('cita') || '';
      try { const c = new URL(cita); if (!((c.origin === C.chat && /^\/app/.test(c.pathname) && c.searchParams.get('message')) || /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/\d+\/\d+\/\d+$/.test(cita))) cita = ''; } catch { cita = ''; }
      const conTexto = u.searchParams.get('texto') === '1' && window.parent !== window;
      u.searchParams.delete('nuevo'); u.searchParams.delete('crear'); u.searchParams.delete('cita'); u.searchParams.delete('texto');
      history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
      if (crear && conTexto) pedirTextoAlChat();
      else if (crear) abrirCompositor(cita || null);
    }
  } catch { /* nada */ }

  // ── Ir sin recargar (irA, arriba): esta pagina es la primera de las guardadas; los enlaces y la busqueda del foro
  // cambian solo el contenido. Al final de todo, asi lo que hace cada boton o enlace propio (preventDefault) va antes ──
  (function () {
    const nodo = document.getElementById('cvf');
    if (!nodo || !window.DOMParser || !window.history || !history.pushState) return;
    actual = { id: nuevoId(), ruta: location.pathname + location.search, nodo, C, titulo: document.title, clase: document.body.className, ac: pagAc, y: 0 };
    try {
      history.replaceState(Object.assign({}, history.state || {}, { cvf: actual.id }), '');
      history.scrollRestoration = 'manual';
    } catch { actual = null; return; }
    guardar(actual);
    pilaNav.push(actual.id);
    posNav = 0;
    document.addEventListener('click', (e) => {
      if (!actual || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element && e.target.closest('a[href]');
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download') || a.closest('.ed-fondo, .visor')) return;
      const u = navegable(a.getAttribute('href'));
      if (!u) return;
      // (un # de la misma pagina: lo hace el navegador)
      if (u.pathname + u.search === location.pathname + location.search && u.hash) return;
      e.preventDefault();
      irA(u.href);
    });
    document.addEventListener('submit', (e) => {
      const f = e.target;
      if (!actual || e.defaultPrevented || !(f instanceof HTMLFormElement) || String(f.getAttribute('method') || 'get').toLowerCase() !== 'get') return;
      const u = navegable(f.getAttribute('action') || location.href);
      if (!u) return;
      const datos = new URLSearchParams();
      for (const [k, v] of new FormData(f)) if (typeof v === 'string') datos.append(k, v);
      u.search = datos.toString();
      e.preventDefault();
      irA(u.href);
    });
  })();
})();
