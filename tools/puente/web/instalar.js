// Cartel "Instalar <PUENTE_TITULO>" al entrar a Haven (/app), en lugar de los
// de Haven que recomiendan la app de Android y la de PC (instalable.js los
// apaga). Instala la pagina como app: con el boton del navegador donde existe
// (Chrome, Edge, Samsung Internet, en PC y celular) o con instrucciones donde no
// (iPhone/iPad, Safari en Mac). Tiene el mismo aspecto que los carteles de Haven.
//
// "Mas tarde" lo cierra hasta el proximo inicio de sesion; "No mostrar de nuevo"
// lo cierra para siempre en ese navegador. Nunca aparece dentro de la app ya
// instalada. Se carga en el <head> para no perderse el aviso "se puede
// instalar" del navegador, que llega temprano.
// Enlaces directos (/app?mercado, ?juegos, y las mesas: ?truco=, ?pool=...): si la persona todavia no inicio
// sesion, Haven la manda a la pantalla de inicio y se pierde a donde iba. Aca (corre antes que Haven)
// se guarda en la pestaña y, al volver a /app ya con la sesion, se repone en la direccion para que
// aviso.js abra esa pantalla.
(function () {
  'use strict';
  // (las mesas: el id de cada juego con mesas, de su ficha; lo pone vincular.js al servir este archivo)
  const J = /*__PUENTE_JUEGOS__*/null;
  const CLAVES = ['mercado', 'juegos'].concat(J ? J.mesas : ['truco', 'funball']);
  try {
    if (location.pathname !== '/app') return;
    const q = new URLSearchParams(location.search);
    const ir = new URLSearchParams();
    for (const k of CLAVES) if (q.has(k)) ir.set(k, q.get(k).slice(0, 40));
    const sesion = !!localStorage.getItem('haven_token');
    if ([...ir.keys()].length) { if (!sesion) sessionStorage.setItem('puente_ir', ir.toString()); return; }
    const guardado = sessionStorage.getItem('puente_ir');
    if (!guardado || !sesion) return;
    sessionStorage.removeItem('puente_ir');
    const limpio = new URLSearchParams();
    for (const [k, v] of new URLSearchParams(guardado)) if (CLAVES.includes(k)) limpio.set(k, v);
    const qs = limpio.toString().replace(/=(?=&|$)/g, '');
    if (qs) history.replaceState(history.state, '', '/app?' + qs + location.hash);
  } catch { /* sin almacenamiento: el enlace abre CV Chat sin mas */ }
})();

(function () {
  'use strict';
  // La app de Android ya publicada en Google Play (tester-play.js: vincular.js escribe el dato al servir este
  // archivo): el cartel de Android lleva directo a Play, sin los pasos de la prueba. Queda para el resto del chat.
  const PLAY_LISTA = /*__PUENTE_PLAY__*/false;
  try { window.puentePlay = { publicada: PLAY_LISTA === true }; } catch { /* sin window */ }
  const TITLE = '__PUENTE_TITULO__';
  if (!TITLE || TITLE.indexOf('__PUENTE') === 0) return;
  let NEVER_KEY = 'puente_instalar_nunca'; // (en Android, el de la prueba de Play: mas abajo)
  const SESSION_KEY = 'puente_instalar_visto';
  const ICON = '/puente/icono-192.png';

  const store = (s, fn) => { try { return fn(s === 'l' ? localStorage : sessionStorage); } catch { return null; } };
  const installed = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches ||
    navigator.standalone === true || /Electron/i.test(navigator.userAgent) || !!window.puenteApp || !!window.havenDesktop ||
    // (la app de Android, de Play o de la pagina: abre /app?app=play|android y Android la nombra en el referrer)
    /[?&]app=(play|android)\b/.test(location.search) || /^android-app:\/\/club\.circulovicioso\.chat/.test(document.referrer || '') ||
    !!store('s', s => s.getItem('puente_app_play') || s.getItem('puente_app_android'));
  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isMacSafari = !isIOS && /Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|Edg|Firefox/i.test(ua);
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || isIOS;

  let deferred = null; // evento beforeinstallprompt guardado
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // sin la mini barra del navegador: se usa el cartel propio
    deferred = e;
    if (pending) { pending = false; show(); }
  });
  window.addEventListener('appinstalled', () => { deferred = null; close(); store('l', s => s.setItem(NEVER_KEY, '1')); });

  let pending = false;
  let overlay = null;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  // Instrucciones para los navegadores sin boton de instalar
  function manualSteps() {
    if (isIOS) return ['Tocá el botón Compartir (el cuadrado con la flecha) abajo o arriba.', 'Elegí "Agregar a inicio".', 'Tocá "Agregar".'];
    if (isMacSafari) return ['En la barra de menú, abrí Archivo.', 'Elegí "Agregar al Dock".'];
    if (/Android/i.test(ua)) return ['Abrí el menú del navegador (⋮).', 'Elegí "Instalar app" o "Agregar a pantalla principal".'];
    return null;
  }

  // En Android y Windows hay app para descargar (pagina /puente/descargar)
  const descarga = !isIOS && /Android/i.test(ua) ? 'Android' : /Windows/i.test(ua) ? 'Windows' : null;
  // Android: mientras la app esta en prueba en Google Play, el cartel invita a sumarse a la prueba, con los 3 pasos
  // a mano (cada uno su boton); ya publicada (PLAY_LISTA), un solo boton a Google Play (buildPlayPublicada).
  // Tiene su propio "No mostrar de nuevo": a quien habia cerrado el de antes le aparece
  if (descarga === 'Android') NEVER_KEY = 'puente_play_nunca';
  const GRUPO = 'https://groups.google.com/g/cv-chat-testers/about';
  const PRUEBA = 'https://play.google.com/apps/testing/club.circulovicioso.chat';
  const PLAY = 'https://play.google.com/store/apps/details?id=club.circulovicioso.chat';

  function buildPlay() {
    overlay = el('div', 'modal-overlay');
    overlay.id = 'puente-instalar-modal';
    overlay.style.display = 'flex';
    const card = el('div', 'modal android-beta-promo');
    const icon = el('div', 'android-beta-promo-icon');
    const img = el('img');
    img.src = ICON; img.alt = ''; img.width = 80; img.height = 80;
    img.style.cssText = 'width:100%;height:100%;border-radius:22%;display:block';
    icon.style.background = 'none';
    icon.appendChild(img);
    if (PLAY_LISTA) return buildPlayPublicada(card, icon);
    const badge = el('span', 'android-beta-promo-badge', 'APP DE ANDROID · EN PRUEBA');
    badge.style.background = 'var(--accent-bright,#5865f2)';
    const title = el('h3', 'android-beta-promo-title', 'Probá la app de ' + TITLE + ' para Android');
    const sub = el('p', 'android-beta-promo-subtitle', 'Está en prueba en Google Play: bajatela antes que nadie. Tocá el botón y seguilo hasta el final (con la cuenta de Google de tu celular).');
    // Un solo boton que va guiando: cada toque abre la pagina de Google de ese paso y, al volver, ya es el siguiente
    // (el paso se recuerda: cerrar el cartel y volver sigue donde iba)
    const PASOS = [['Paso 1 de 3: Unirme al grupo', GRUPO, 'En la página de Google tocá "Unirse al grupo" y volvé acá.'],
      ['Paso 2 de 3: Activar la prueba', PRUEBA, 'Tocá "Convertirse en verificador" y volvé acá.'],
      ['Paso 3 de 3: Instalar la app', PLAY, 'Se abre Google Play: tocá "Instalar" y entrá con tu cuenta.']];
    const K = 'puente_play_paso';
    let paso = Math.min(2, Math.max(0, parseInt(store('l', s => s.getItem(K)), 10) || 0));
    const pasos = el('div', 'android-beta-form');
    const a = el('a', 'btn btn-accent android-beta-submit');
    a.target = '_blank'; a.rel = 'noopener';
    a.style.cssText = 'display:block;text-align:center;text-decoration:none';
    const que = el('p', 'android-beta-promo-subtitle');
    que.style.cssText = 'font-size:.875rem;margin:.5rem 0 0';
    const pintar = () => { a.textContent = PASOS[paso][0]; a.href = PASOS[paso][1]; que.textContent = PASOS[paso][2]; };
    a.addEventListener('click', () => {
      // (por donde llego, para la pestaña App del panel: el cartel del chat, si no habia otra antes)
      try { if (!/(?:^|; )cv_tester_de=/.test(document.cookie)) document.cookie = 'cv_tester_de=cartel; domain=.circulovicioso.club; path=/; max-age=' + 60 * 60 * 24 * 60 + '; samesite=lax; secure'; } catch { /* sin cookies */ }
      if (paso === 2) { store('l', s => { s.setItem(NEVER_KEY, '1'); s.removeItem(K); }); setTimeout(close, 400); return; }
      const sig = paso + 1;
      setTimeout(() => { paso = sig; store('l', s => s.setItem(K, String(paso))); pintar(); }, 400);
    });
    pintar();
    pasos.append(a, que);
    const nota = el('p', 'android-beta-promo-subtitle', 'Te llevás la medalla 📱 Tester de la app. Si tenés la app que se baja de la página, desinstalala antes: es la misma, pero Play no la deja instalar encima.');
    nota.style.cssText = 'font-size:.8125rem;margin-top:.75rem';
    const actions = el('div', 'android-beta-promo-actions');
    const later = el('button', 'btn android-beta-promo-later', 'Más tarde');
    later.type = 'button';
    later.addEventListener('click', close);
    actions.appendChild(later);
    const label = el('label', 'android-beta-promo-dismiss-label');
    const check = el('input');
    check.type = 'checkbox';
    check.addEventListener('change', () => store('l', s => check.checked ? s.setItem(NEVER_KEY, '1') : s.removeItem(NEVER_KEY)));
    label.append(check, document.createTextNode(' No mostrar de nuevo'));
    card.append(icon, badge, title, sub, pasos, nota, actions, label);
    overlay.appendChild(card);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    return overlay;
  }

  // Con la app ya publicada en Google Play: un solo boton a su pagina de Play (mismo cartel, sin la prueba)
  function buildPlayPublicada(card, icon) {
    const badge = el('span', 'android-beta-promo-badge', 'APP DE ANDROID');
    badge.style.background = 'var(--accent-bright,#5865f2)';
    const title = el('h3', 'android-beta-promo-title', 'Instalá la app de ' + TITLE + ' para Android');
    const sub = el('p', 'android-beta-promo-subtitle', 'Ya está en Google Play: tené el chat en tu celular, con avisos cuando te escriben.');
    const accion = el('div', 'android-beta-form');
    const a = el('a', 'btn btn-accent android-beta-submit', 'Descargar en Google Play');
    a.href = PLAY; a.target = '_blank'; a.rel = 'noopener';
    a.style.cssText = 'display:block;text-align:center;text-decoration:none';
    a.addEventListener('click', () => { store('l', s => s.setItem(NEVER_KEY, '1')); setTimeout(close, 400); });
    accion.appendChild(a);
    const nota = el('p', 'android-beta-promo-subtitle', 'Si tenés la app que se baja de la página, desinstalala antes: es la misma, pero Play no la deja instalar encima.');
    nota.style.cssText = 'font-size:.8125rem;margin-top:.75rem';
    const actions = el('div', 'android-beta-promo-actions');
    const later = el('button', 'btn android-beta-promo-later', 'Más tarde');
    later.type = 'button';
    later.addEventListener('click', close);
    actions.appendChild(later);
    const label = el('label', 'android-beta-promo-dismiss-label');
    const check = el('input');
    check.type = 'checkbox';
    check.addEventListener('change', () => store('l', s => check.checked ? s.setItem(NEVER_KEY, '1') : s.removeItem(NEVER_KEY)));
    label.append(check, document.createTextNode(' No mostrar de nuevo'));
    card.append(icon, badge, title, sub, accion, nota, actions, label);
    overlay.appendChild(card);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    return overlay;
  }

  function build() {
    if (descarga === 'Android') return buildPlay();
    const steps = deferred || descarga ? null : manualSteps();
    if (!deferred && !steps && !descarga) return null; // navegador sin forma de instalar (por ejemplo Firefox en Mac)

    overlay = el('div', 'modal-overlay');
    overlay.id = 'puente-instalar-modal';
    overlay.style.display = 'flex';
    const card = el('div', 'modal android-beta-promo');

    const icon = el('div', 'android-beta-promo-icon');
    const img = el('img');
    img.src = ICON; img.alt = ''; img.width = 80; img.height = 80;
    img.style.cssText = 'width:100%;height:100%;border-radius:22%;display:block';
    icon.style.background = 'none';
    icon.appendChild(img);

    const badge = el('span', 'android-beta-promo-badge', isMobile ? 'APP PARA EL CELULAR' : 'APP PARA LA PC');
    badge.style.background = 'var(--accent-bright,#5865f2)';
    const title = el('h3', 'android-beta-promo-title', 'Instalá ' + TITLE);
    const sub = el('p', 'android-beta-promo-subtitle', isMobile
      ? 'Tené el chat en tu pantalla de inicio, como cualquier app.'
      : 'Abrilo en su propia ventana, sin buscar la pestaña del navegador.');

    const list = el('ul', 'android-beta-promo-features');
    const features = isMobile
      ? ['Se abre a pantalla completa, sin la barra del navegador', 'Con el mismo aspecto que acá', 'No ocupa casi espacio y se actualiza sola']
      : ['Ícono en el escritorio y en la barra de tareas', 'Con el mismo aspecto que acá', 'No ocupa casi espacio y se actualiza sola'];
    for (const f of features) {
      const li = el('li');
      li.append(el('span', 'promo-check', '✓'), document.createTextNode(' ' + f));
      list.appendChild(li);
    }

    const action = el('div', 'android-beta-form');
    if (descarga) {
      const a = el('a', 'btn btn-accent android-beta-submit', '⬇️ Descargar la app para ' + descarga);
      a.href = '/puente/descargar';
      a.style.cssText = 'display:block;text-align:center;text-decoration:none';
      a.addEventListener('click', () => store('l', s => s.setItem(NEVER_KEY, '1')));
      action.appendChild(a);
    } else if (deferred) {
      const btn = el('button', 'btn btn-accent android-beta-submit', '📲 Instalar ' + TITLE);
      btn.type = 'button';
      btn.addEventListener('click', async () => {
        const ev = deferred;
        if (!ev) return close();
        deferred = null;
        try {
          await ev.prompt();
          const choice = await ev.userChoice;
          if (choice && choice.outcome === 'accepted') store('l', s => s.setItem(NEVER_KEY, '1'));
        } catch { /* el navegador no lo dejo: queda para la proxima */ }
        close();
      });
      action.appendChild(btn);
    } else {
      const ol = el('ol');
      ol.style.cssText = 'text-align:left;margin:0 auto;padding-left:1.25rem;max-width:20rem;line-height:1.6';
      for (const s of steps) ol.appendChild(el('li', '', s));
      action.appendChild(ol);
    }

    const actions = el('div', 'android-beta-promo-actions');
    const later = el('button', 'btn android-beta-promo-later', 'Más tarde');
    later.type = 'button';
    later.addEventListener('click', close);
    actions.appendChild(later);

    const label = el('label', 'android-beta-promo-dismiss-label');
    const check = el('input');
    check.type = 'checkbox';
    check.addEventListener('change', () => store('l', s => check.checked ? s.setItem(NEVER_KEY, '1') : s.removeItem(NEVER_KEY)));
    label.append(check, document.createTextNode(' No mostrar de nuevo'));

    card.append(icon, badge, title, sub, list, action, actions, label);
    overlay.appendChild(card);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    return overlay;
  }

  function close() {
    if (overlay) { overlay.remove(); overlay = null; }
  }

  // Quien entro como invitado (a jugar una partida, login.js) no ve el cartel: recien con su cuenta
  const invitado = () => {
    try { const t = localStorage.getItem('haven_token') || ''; return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).isGuest === true; } catch { return false; }
  };
  function show() {
    if (overlay || installed() || invitado() || store('l', s => s.getItem(NEVER_KEY))) return;
    // No encima de otro cartel de Haven (por ejemplo el de codigos de recuperacion)
    const busy = [...document.querySelectorAll('.modal-overlay')].some(m => m.id !== 'puente-instalar-modal' && getComputedStyle(m).display !== 'none');
    if (busy) { setTimeout(show, 4000); return; }
    const node = build();
    if (!node) return;
    store('s', s => s.setItem(SESSION_KEY, '1'));
    document.body.appendChild(node);
  }

  // Una vez por inicio de sesion, unos segundos despues de entrar
  function start() {
    if (installed() || store('l', s => s.getItem(NEVER_KEY)) || store('s', s => s.getItem(SESSION_KEY))) return;
    let tries = 0;
    (function wait() {
      if (!store('l', s => s.getItem('haven_token'))) { if (++tries < 120) setTimeout(wait, 5000); return; }
      setTimeout(() => {
        // Chrome avisa que se puede instalar unos segundos despues de cargar:
        // se espera ese aviso (boton directo) y, en Android, si no llega, se
        // muestran las instrucciones del menu.
        if (deferred || isIOS || isMacSafari) return show();
        pending = true;
        setTimeout(() => { if (pending && /Android/i.test(ua)) { pending = false; show(); } }, 8000);
      }, 3000);
    })();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
