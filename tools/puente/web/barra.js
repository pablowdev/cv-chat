// La barra de arriba de la web y del foro (cuenta.js), como la del foro: a la derecha
// quien entro (nombre y foto) y su menu. En la web no repite el menu de la pagina (solo
// el nombre del club); en el foro se le agregan a la barra del foro los accesos a la web,
// el chat, la wiki y Full Fat Search, que el foro no tiene.
//
// Cuenta unica en el foro: si hay sesion en CV Chat y no en el foro, entra solo
// (/puente/foro/sso); si hay sesion en el foro y no en CV Chat, entra tambien a CV
// Chat (/puente/foro/auto). Una vez por pestaña, para no dar vueltas.
(function () {
  'use strict';
  if (window.__cvBarra) return;
  window.__cvBarra = true;
  const me = document.currentScript;
  const CHAT = new URL(me.src).origin;
  const host = location.hostname.replace(/^www\./, '');
  const enForo = host.startsWith('foro.');
  // El foro propio de CV Chat (src/foroWeb.js, desde el 3/12): sin nada del vBulletin (su barra, sus cuentas, entrar y
  // salir por cvchat.php); la barra es la misma de la web y cuenta quien es (evento cv-yo) para publicar y responder
  const foroNativo = enForo && document.documentElement.getAttribute('data-cv-foro') === 'nativo';
  // el Marketplace tiene su propio dominio (marketplace.<dominio>)
  const enMk = host.startsWith('marketplace.');
  const DOM = enForo ? host.slice('foro.'.length) : enMk ? host.slice('marketplace.'.length) : host;
  const WEB = 'https://' + DOM, FORO = 'https://foro.' + DOM, MK = 'https://marketplace.' + DOM;
  if (enForo && location.pathname.startsWith('/cvchat.php')) return;
  const aca = location.href;
  // El foro adentro de CV Chat (el boton del foro), o la web en esa misma ventana (la wiki, Full Fat
  // Search): sin la barra (ya esta la de CV Chat)
  const enChat = window.name === 'cv-foro' && window.top !== window;
  // De donde llego la gente (origenes.js): la web y el foro tambien lo anotan
  if (!enChat) { const s = document.createElement('script'); s.src = CHAT + '/puente/origen.js'; s.async = true; document.head.appendChild(s); }
  const entrar = CHAT + '/?volver=' + encodeURIComponent(aca);
  const registrarse = CHAT + '/?registro=1&volver=' + encodeURIComponent(aca);
  const salir = CHAT + '/puente/cuenta/salir?volver=' + encodeURIComponent(enForo ? FORO + '/' : aca);
  // La misma en la web y en el foro: el nombre del club, y los mismos enlaces que el menu de la web.
  // [texto, direccion, cuando es la seccion en la que se esta]
  const ruta = location.pathname.replace(/\/+$/, '') || '/';
  const LINKS = [
    ['Círculo Vicioso', WEB + '/', false],
    ['Inicio', WEB + '/', !enForo && !enMk && ruta === '/'],
    ['Wiki', WEB + '/wiki', !enForo && /^\/wiki/.test(ruta)],
    ['Full Fat Search', WEB + '/full-fat-search', !enForo && ruta.startsWith('/full-fat-search')],
    ['Marketplace', MK + '/', enMk],
    ['Juegos', 'https://juegos.' + DOM + '/', false],
    ['Foro', FORO + '/', enForo],
    ['Chat', CHAT + '/app', false],
  ];
  const ss = { get: k => { try { return sessionStorage.getItem(k); } catch { return '1'; } }, set: k => { try { sessionStorage.setItem(k, '1'); } catch { /* */ } }, del: k => { try { sessionStorage.removeItem(k); } catch { /* */ } } };

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  function links(yo) {
    const nav = el('nav', 'cv-barra__links');
    LINKS.forEach(([t, href, actual], i) => {
      const a = el('a', 'cv-barra__link', t); a.href = href;
      if (actual) { a.classList.add('is-actual'); a.setAttribute('aria-current', 'page'); }
      // Los administradores ven cuantas propuestas de la wiki hay por revisar
      if (t === 'Wiki' && yo && yo.wikiPendientes) { a.textContent = `Wiki (${yo.wikiPendientes})`; a.href = WEB + '/wiki?revisar=1'; }
      // El nombre del club, chiquito, y despues los enlaces
      if (i === 0) a.classList.add('cv-barra__marca');
      nav.appendChild(a);
    });
    return nav;
  }
  function avatar(yo) {
    if (yo.avatar) { const i = el('img', 'cv-barra__avatar'); i.src = yo.avatar; i.alt = ''; return i; }
    const s = el('span', 'cv-barra__avatar cv-barra__avatar--letra', (yo.nombre || '?').trim().charAt(0).toUpperCase());
    return s;
  }
  // Los mensajes en una ventanita que baja desde la barra, con el chat adentro (aviso.js la
  // reconoce por el nombre "cv-ventana" y abre los mensajes directos): se abre y se cierra sin
  // dejar la pagina. Al cerrarla queda cargada, para volver a abrirla al toque.
  let ventana = null, alCerrar = null;
  function armarVentana() {
    if (!ventana) {
      ventana = el('div', 'cv-ventana'); ventana.setAttribute('role', 'dialog'); ventana.setAttribute('aria-label', 'Mensajes');
      const cab = el('div', 'cv-ventana__cab');
      const grande = el('a', 'cv-ventana__btn', 'Abrir en el chat ↗'); grande.href = CHAT + '/app?mensajes=1'; grande.target = '_blank'; grande.rel = 'noopener';
      const x = el('button', 'cv-ventana__btn cv-ventana__x', '×'); x.type = 'button'; x.title = 'Cerrar'; x.setAttribute('aria-label', 'Cerrar');
      x.addEventListener('click', cerrarVentana);
      cab.append(el('b', null, 'Mensajes'), grande, x);
      const marco = el('iframe', 'cv-ventana__marco'); marco.name = 'cv-ventana'; marco.title = 'Mensajes'; marco.src = CHAT + '/app?ventana=1';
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

  // En el foro, a quien tiene solo cuenta del foro: los mensajes privados son los de CV Chat
  function avisoUnir(unirUrl) {
    if (document.querySelector('.cv-unir')) return;
    const o = el('div', 'cv-unir'), box = el('div', 'cv-unir__caja');
    o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Mensajes privados');
    const x = el('button', 'cv-unir__x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar');
    const ir = el('a', 'cv-unir__btn', 'Unir mis cuentas'); ir.href = unirUrl;
    box.append(x, el('b', null, 'Mensajes privados'),
      el('p', null, 'Los mensajes privados ahora son los de CV Chat: los mismos en la página, el foro y el chat, y cifrados.'),
      el('p', null, 'Para usarlos, uní tu cuenta del foro con la de la página. Tus mensajes del foro de antes siguen ahí.'), ir);
    o.appendChild(box); document.body.appendChild(o);
    const cerrar = () => o.remove();
    x.addEventListener('click', cerrar); o.addEventListener('click', (e) => { if (e.target === o) cerrar(); });
  }

  // Lo del foro que estaba en su barra (que queda escondida): perfil, ajustes y panel
  const delForo = (sel) => { const a = enForo && document.querySelector('nav.js-top-menu-user ' + sel); return a && a.href ? a.href : null; };
  function itemsForo(item) {
    if (!enForo) return;
    for (const [t, sel] of [['Mi perfil del foro', 'a[href*="/member/"]'], ['Ajustes del foro', 'a[href*="/settings"]'], ['Panel del foro', 'a[href*="admincp"]']]) {
      const h = delForo(sel); if (h) item(t, h);
    }
  }
  function usuario(yo) {
    const box = el('div', 'cv-barra__user');
    const vbId = enForo ? Number((window.pageData && window.pageData.userid) || 0) : 0;
    if ((!yo || !yo.conectado) && vbId) {
      const nombre = String((window.pageData && (window.pageData.musername || window.pageData.username)) || 'Mi cuenta').replace(/<[^>]*>/g, '');
      const b = el('button', 'cv-barra__yo'); b.type = 'button'; b.setAttribute('aria-haspopup', 'true');
      const foto = document.querySelector('nav.js-top-menu-user img');
      b.appendChild(foto && foto.src ? Object.assign(el('img', 'cv-barra__avatar'), { src: foto.src, alt: '' }) : el('span', 'cv-barra__avatar cv-barra__avatar--letra', nombre.charAt(0).toUpperCase()));
      b.appendChild(el('span', 'cv-barra__nombre', nombre)); b.appendChild(el('span', 'cv-barra__flecha'));
      const menu = el('div', 'cv-barra__menu'); menu.hidden = true;
      const item = (t, href) => { const a = el('a', null, t); a.href = href; menu.appendChild(a); return a; };
      item('Unir mi cuenta', CHAT + '/?volver=' + encodeURIComponent(aca));
      itemsForo(item);
      item('Salir', salir).addEventListener('click', () => { ss.del('cv_sso'); ss.del('cv_auto'); });
      b.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; });
      document.addEventListener('click', () => { menu.hidden = true; });
      box.append(b, menu);
      return box;
    }
    if (!yo || !yo.conectado) {
      const a = el('a', 'cv-barra__entrar', 'Inicio de Sesión o Registro'); a.href = entrar;
      box.appendChild(a);
      return box;
    }
    const b = el('button', 'cv-barra__yo'); b.type = 'button'; b.setAttribute('aria-haspopup', 'true');
    b.appendChild(avatar(yo)); b.appendChild(el('span', 'cv-barra__nombre', yo.nombre)); b.appendChild(el('span', 'cv-barra__flecha'));
    const menu = el('div', 'cv-barra__menu'); menu.hidden = true;
    const item = (t, href) => { const a = el('a', null, t); a.href = href; menu.appendChild(a); return a; };
    item('Mi cuenta', WEB + '/cuenta');
    // Lo suyo en el foro (el foro propio: ya no hay perfil ni ajustes del vBulletin)
    if (yo.usuario) item('Mis publicaciones en el foro', FORO + '/u/' + encodeURIComponent(String(yo.usuario).toLowerCase()));
    item('Salir', salir).addEventListener('click', () => { ss.del('cv_sso'); ss.del('cv_auto'); });
    b.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; });
    document.addEventListener('click', () => { menu.hidden = true; });
    box.appendChild(accesos(yo, bar));
    box.appendChild(b); box.appendChild(menu);
    return box;
  }
  // Los mensajes privados (los de CV Chat, para todo el sistema), con cuantas conversaciones hay sin leer,
  // y la campanita: los mismos en la web y en el foro. desde(): de donde baja la ventanita
  function accesos(yo, desde) {
    const box = el('div', 'cv-barra__accesos');
    const m = el('a', 'cv-barra__mensajes'); m.href = CHAT + '/app?mensajes=1'; m.title = 'Mensajes'; m.setAttribute('aria-label', 'Mensajes');
    m.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2Z"/></svg><span>Mensajes</span>';
    const contar = (n) => { const c = m.querySelector('.cv-barra__contador'); if (c) c.remove(); if (n) m.appendChild(el('b', 'cv-barra__contador', String(n > 99 ? '99+' : n))); };
    contar(yo.mensajes);
    m.addEventListener('click', (e) => { if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); e.stopPropagation(); abrirVentana(desde()); });
    // Al cerrar la ventanita, cuantas quedaron sin leer
    alCerrar = () => fetch(CHAT + '/puente/api/cuenta/yo', { credentials: 'include', cache: 'no-store' }).then(r => r.json()).then(d => contar(d && d.mensajes)).catch(() => {});
    if (yo.monedas != null) box.append(monedas(yo));
    box.append(m, campanita(yo));
    precargar();
    return box;
  }

  // Las monedas del club (monedas.js), como la pastilla del chat: el saldo, y al tocarla los ultimos
  // movimientos y el enlace al panel del chat (con los primeros pasos y como ganar mas)
  const TIPOS = { 'bienvenida': 'Bienvenida', 'primer-paso': 'Primeros pasos', 'partida': 'Partida', 'partida-ganada': 'Partida ganada',
    'compu': 'Contra la compu', 'compu-ganada': 'Le ganaste a la compu', 'desafio': 'Juego del día', 'tiempo-hotel': 'Tiempo en CV Hotel',
    'dia-activo': 'Día activo', 'racha': 'Racha', 'semanal': 'Días charlando', 'reacciones': 'Reacciones', 'podio': 'Podio de la semana',
    'invitacion': 'Invitaciones', 'ranking-primero': 'Primero en Curveball', 'cvclub': 'CV Club', 'conversion-hotel': 'Tus monedas del hotel',
    'conversion-capa2': 'Tu plata de Capa 2', 'foro-tema': 'Tema en el foro', 'foro-respuesta': 'Respuesta en el foro',
    'foro-respondido': 'Te respondieron en el foro', 'foro-megusta': 'Me gusta en el foro', 'foro-destacado': 'Tema destacado en el foro',
    'mercado-publicacion': 'Publicación en el Marketplace', 'mercado-venta': 'Venta en el Marketplace', 'mercado-compra': 'Compra en el Marketplace', 'mercado-opinion': 'Opinión en el Marketplace',
    'mercado-destacar': 'Destacar en el Marketplace', 'color-semana': 'Color del nombre (7 días)',
    'torneo-inscripcion': 'Inscripción al torneo', 'torneo-devolucion': 'Devolución del torneo', 'torneo-premio': 'Premio del torneo' };
  const JUEGOS = { truco: 'Truco', pool: 'Pool', ajedrez: 'Ajedrez', funball: 'Funball', curveball: 'Curveball', globalsiege: 'GlobalSiege' };
  const tipoDe = (t) => TIPOS[t] || (/^capa2-/.test(t) ? 'Capa 2' : /^hotel-/.test(t) ? 'CV Hotel' : t);
  const num = (n) => Number(n || 0).toLocaleString('es-AR');
  const moneda = (px) => '<svg viewBox="0 0 24 24" width="' + px + '" height="' + px + '" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#f0b232"/><circle cx="12" cy="12" r="7" fill="none" stroke="#c98a0b" stroke-width="1.6"/><path d="M12 8.2v7.6" stroke="#c98a0b" stroke-width="1.8" stroke-linecap="round"/></svg>';
  function monedas(yo) {
    const wrap = el('div', 'cv-barra__campana cv-barra__monedas-caja');
    const b = el('button', 'cv-barra__monedas'); b.type = 'button'; b.title = 'Tus monedas'; b.setAttribute('aria-haspopup', 'true');
    b.innerHTML = moneda(16);
    const cuanto = el('span', null, num(yo.monedas)); b.appendChild(cuanto);
    b.setAttribute('aria-label', 'Tus monedas: ' + num(yo.monedas));
    const panel = el('div', 'cv-barra__avisos cv-barra__monedas-panel'); panel.hidden = true;
    panel.addEventListener('click', (e) => e.stopPropagation());
    async function abrir() {
      panel.textContent = '';
      panel.appendChild(el('div', 'cv-barra__avisos-cab', 'Tus monedas'));
      const lista = el('div', 'cv-barra__avisos-lista'); panel.appendChild(lista);
      lista.appendChild(el('div', 'cv-barra__avisos-vacio', 'Cargando…'));
      try {
        const d = await fetch(CHAT + '/puente/api/cuenta/monedas', { credentials: 'include', cache: 'no-store' }).then(r => r.json());
        lista.textContent = '';
        if (!d || !d.visible) { lista.appendChild(el('div', 'cv-barra__avisos-vacio', 'No se pudieron cargar.')); return; }
        cuanto.textContent = num(d.saldo); b.setAttribute('aria-label', 'Tus monedas: ' + num(d.saldo));
        const top = el('div', 'cv-barra__monedas-saldo');
        const g = el('b'); g.innerHTML = moneda(22); g.appendChild(document.createTextNode(num(d.saldo)));
        top.append(g, el('small', null, 'Ganaste ' + num(d.ganado) + ' · gastaste ' + num(d.gastado)));
        lista.appendChild(top);
        if (!d.movimientos || !d.movimientos.length) lista.appendChild(el('div', 'cv-barra__avisos-vacio', 'Todavía no hay movimientos.'));
        for (const m of d.movimientos || []) {
          const it = el('div', 'cv-barra__monedas-mov');
          const tx = el('span', 'cv-barra__aviso-texto');
          const nombre = tipoDe(m.tipo), det = m.detalle ? (JUEGOS[m.detalle] || m.detalle) : '';
          tx.appendChild(el('b', null, nombre));
          if (det && det !== nombre) tx.appendChild(el('span', null, det));
          tx.appendChild(el('small', null, hace(m.t)));
          it.append(tx, el('span', 'cv-barra__monedas-delta ' + (m.delta >= 0 ? 'es-mas' : 'es-menos'), (m.delta >= 0 ? '+' : '−') + num(Math.abs(m.delta))));
          lista.appendChild(it);
        }
        const ir = el('a', 'cv-barra__monedas-ir', 'Cómo ganar más y todos tus movimientos, en el chat ↗');
        ir.href = CHAT + '/app?monedas=1'; ir.target = '_blank'; ir.rel = 'noopener';
        panel.appendChild(ir);
      } catch { lista.textContent = ''; lista.appendChild(el('div', 'cv-barra__avisos-vacio', 'No se pudieron cargar.')); }
    }
    b.addEventListener('click', (e) => { e.stopPropagation(); panel.hidden = !panel.hidden; if (!panel.hidden) abrir(); });
    document.addEventListener('click', () => { panel.hidden = true; });
    wrap.append(b, panel);
    return wrap;
  }

  // La campanita: respuestas, citas y menciones del foro y de CV Chat (campana.js)
  function hace(t) {
    const s = Math.max(1, Math.round((Date.now() - t) / 1000));
    if (s < 60) return 'recién'; if (s < 3600) return 'hace ' + Math.round(s / 60) + ' min'; if (s < 86400) return 'hace ' + Math.round(s / 3600) + ' h';
    return new Date(t).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function campanita(yo) {
    const wrap = el('div', 'cv-barra__campana');
    const b = el('button', 'cv-barra__icono'); b.type = 'button'; b.title = 'Avisos'; b.setAttribute('aria-label', 'Avisos'); b.setAttribute('aria-haspopup', 'true');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z"/></svg>';
    let contador = null;
    const pintar = (n) => { if (contador) contador.remove(); contador = null; if (n) { contador = el('b', 'cv-barra__contador', n > 99 ? '99+' : String(n)); b.appendChild(contador); } };
    pintar(yo.avisos);
    const panel = el('div', 'cv-barra__avisos'); panel.hidden = true;
    panel.addEventListener('click', (e) => e.stopPropagation());
    async function abrir() {
      panel.textContent = '';
      panel.appendChild(el('div', 'cv-barra__avisos-cab', 'Avisos'));
      const lista = el('div', 'cv-barra__avisos-lista'); panel.appendChild(lista);
      lista.appendChild(el('div', 'cv-barra__avisos-vacio', 'Cargando…'));
      try {
        const d = await fetch(CHAT + '/puente/api/cuenta/avisos', { credentials: 'include', cache: 'no-store' }).then(r => r.json());
        lista.textContent = '';
        if (!d.avisos || !d.avisos.length) { lista.appendChild(el('div', 'cv-barra__avisos-vacio', 'Cuando te respondan, te citen o te mencionen en el foro o en el chat, aparece acá.')); }
        for (const a of d.avisos || []) {
          const it = el('a', 'cv-barra__aviso' + (a.leido ? '' : ' es-nuevo')); it.href = a.url || '#';
          if (a.origen === 'foro') { it.target = '_blank'; it.rel = 'noopener'; }
          it.appendChild(el('span', 'cv-barra__aviso-origen', a.origen === 'foro' ? 'foro' : 'chat'));
          const tx = el('span', 'cv-barra__aviso-texto');
          tx.appendChild(el('b', null, a.titulo));
          if (a.texto) tx.appendChild(el('span', null, a.texto));
          tx.appendChild(el('small', null, hace(a.fecha)));
          it.appendChild(tx);
          lista.appendChild(it);
        }
        if (d.sinLeer) { fetch(CHAT + '/puente/api/cuenta/avisos/leer', { method: 'POST', credentials: 'include' }).catch(() => {}); pintar(0); }
      } catch { lista.textContent = ''; lista.appendChild(el('div', 'cv-barra__avisos-vacio', 'No se pudieron cargar.')); }
    }
    b.addEventListener('click', (e) => { e.stopPropagation(); panel.hidden = !panel.hidden; if (!panel.hidden) abrir(); });
    document.addEventListener('click', () => { panel.hidden = true; });
    wrap.append(b, panel);
    return wrap;
  }

  const bar = () => document.getElementById('cv-barra');
  function webBar(yo) {
    let bar = document.getElementById('cv-barra');
    if (!bar) { bar = el('div', 'cv-barra'); bar.id = 'cv-barra'; document.body.insertBefore(bar, document.body.firstChild); }
    bar.textContent = '';
    const inner = el('div', 'cv-barra__in');
    // En el celular los enlaces van en un menu (☰, con el nombre de la seccion en la que se esta)
    const nav = links(yo);
    const hamb = el('button', 'cv-barra__hamb'); hamb.type = 'button'; hamb.setAttribute('aria-label', 'Menú'); hamb.setAttribute('aria-expanded', 'false');
    hamb.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 6.5h16M4 12h16M4 17.5h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    const actual = LINKS.find(l => l[2]);
    if (actual) hamb.appendChild(el('span', 'cv-barra__hamb-txt', actual[0]));
    hamb.addEventListener('click', (e) => { e.stopPropagation(); const ab = nav.classList.toggle('is-abierto'); hamb.setAttribute('aria-expanded', String(ab)); });
    document.addEventListener('click', () => { nav.classList.remove('is-abierto'); hamb.setAttribute('aria-expanded', 'false'); });
    inner.appendChild(hamb);
    inner.appendChild(nav);
    inner.appendChild(usuario(yo));
    bar.appendChild(inner);
  }

  // En el foro: los accesos a la izquierda de la barra del foro, y entrar y salir por la cuenta unica
  function foroBar(yo) {
    const cont = document.querySelector('nav.js-top-menu-user .b-top-menu__container');
    const vbId = Number((window.pageData && window.pageData.userid) || 0);
    // Los mensajes privados son los de CV Chat (cifrados), los mismos en la web, el foro y el chat. Con la
    // cuenta del foro unida: el "Mensajes" del foro y sus paginas de privados abren la ventanita ahi mismo.
    // Con solo cuenta del foro no hay mensajes privados: se avisa como unir las cuentas.
    // (si no se pudo saber quien es, no se toca nada)
    const unida = !!(vbId && yo && yo.conectado && Number(yo.foro) === vbId);
    const sinUnir = !!(vbId && yo && !unida);
    const arriba = () => bar() || cont;
    // Unir: con sesion en CV Chat, directo; sin sesion, entrando (ahi esta "Entrar con el foro")
    const unirUrl = yo && yo.conectado ? CHAT + '/puente/foro/sso?volver=' + encodeURIComponent(location.href.split('#')[0]) : entrar;
    // (adentro de CV Chat, los mensajes directos son los de ahi mismo)
    const mensajes = () => (enChat && unida ? window.parent.postMessage({ cv: 'mensajes' }, CHAT) : unida ? abrirVentana(arriba()) : avisoUnir(unirUrl));
    if ((unida || sinUnir) && /^\/(privatemessage|pmchat)/.test(location.pathname)) { location.replace(FORO + '/#mensajes'); return; }
    if (cont && (unida || sinUnir)) {
      for (const li of cont.querySelectorAll('li')) {
        const t = li.querySelector('.b-comp-menu-dropdown__trigger, a');
        if (t && !li.closest('.cv-barra__foro-accesos') && /^\s*mensajes\s*$/i.test(t.textContent || '')) {
          li.addEventListener('click', (e) => { e.preventDefault(); e.stopImmediatePropagation(); mensajes(); }, true);
          // Con la cuenta unida, lo reemplazan los accesos de la barra (los mismos que en la web)
          if (unida) li.style.display = 'none';
        }
        // Y las notificaciones del foro: con la cuenta unida estan en la campanita (con las del chat)
        const tr = li.querySelector('.b-comp-menu-dropdown__trigger') || t;
        if (unida && tr && !li.closest('.cv-barra__foro-accesos') && /^\s*notificaciones\b/i.test(tr.textContent || '')) li.style.display = 'none';
      }
    }
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href*="/privatemessage"], a[href*="/pmchat"]');
      if (a && (unida || sinUnir)) { e.preventDefault(); e.stopImmediatePropagation(); mensajes(); }
    }, true);
    if ((unida || sinUnir) && location.hash === '#mensajes') { history.replaceState(null, '', location.pathname + location.search); mensajes(); }
    // Iniciar sesion y registrarse: por la cuenta unica
    document.addEventListener('click', (e) => {
      const t = e.target.closest && e.target.closest('#lnkLoginSignupMenu, a[href$="/register"], a[href*="/register?"], a[href*="auth/logout"]');
      if (!t) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (t.id === 'lnkLoginSignupMenu') location.href = entrar;
      else if (/logout/.test(t.getAttribute('href') || '')) { ss.del('cv_sso'); ss.del('cv_auto'); location.href = salir; }
      else location.href = registrarse;
    }, true);
    if (/^\/(login|register)\/?$/.test(location.pathname) && !vbId) { location.replace(location.pathname.startsWith('/register') ? CHAT + '/?registro=1&volver=' + encodeURIComponent(FORO + '/') : CHAT + '/?volver=' + encodeURIComponent(FORO + '/')); return; }
    if (!yo) return;
    if (yo.conectado && !vbId && !ss.get('cv_sso')) { ss.set('cv_sso'); location.replace(CHAT + '/puente/foro/sso?volver=' + encodeURIComponent(aca)); return; }
    if (!yo.conectado && vbId && !ss.get('cv_auto')) { ss.set('cv_auto'); location.replace(CHAT + '/puente/foro/auto?volver=' + encodeURIComponent(aca)); return; }
    // Adentro de los dos, con cuentas sin unir: el foro pregunta una vez si se unen ("Ahora no" se recuerda)
    let noUnir = false; try { noUnir = !!localStorage.getItem('cv_unir_no'); } catch { /* */ }
    if (yo.conectado && vbId && !yo.foro && !noUnir && !ss.get('cv_sso')) { ss.set('cv_sso'); location.replace(CHAT + '/puente/foro/sso?volver=' + encodeURIComponent(aca)); }
  }

  function start() {
    // En el foro, la barra del foro queda escondida (barra.css): esta va en su lugar. Adentro de CV Chat,
    // ninguna de las dos (arriba ya esta la de CV Chat)
    if (enForo && !foroNativo) document.documentElement.classList.add(enChat ? 'cv-foro-en-chat' : 'cv-en-foro');
    if (!enChat) webBar(null);
    fetch(CHAT + '/puente/api/cuenta/yo', { credentials: 'include', cache: 'no-store' })
      .then(r => r.json()).catch(() => null)
      .then(yo => {
        if (!enChat) webBar(yo);
        if (enForo && !foroNativo) foroBar(yo);
        // Quien es, para la pagina (el foro: publicar y responder)
        window.__cvYo = yo || { conectado: false };
        try { document.dispatchEvent(new CustomEvent('cv-yo', { detail: window.__cvYo })); } catch { /* nada */ }
      });
    // Adentro de CV Chat: la web y el foro se abren ahi mismo, en la misma ventana (la web se deja mostrar
    // adentro de CV Chat y de ninguna otra pagina: Caddyfile). El Marketplace abre el de CV Chat, y lo que
    // lleva al chat lo abre CV Chat sin recargarse (un canal o un mensaje; si no, #circulo-vicioso)
    if (enChat) {
      const donde = () => {
        const p = location.pathname;
        const t = enForo ? 'Foro' : /^\/wiki/.test(p) ? 'Wiki' : p.startsWith('/full-fat-search') ? 'Full Fat Search' : 'Círculo Vicioso';
        try { window.parent.postMessage({ cv: 'donde', titulo: t, url: location.href }, CHAT); } catch { /* nada */ }
      };
      donde();
      addEventListener('popstate', donde);
      // Celular: deslizar desde el borde izquierdo abre el menu de CV Chat, como en el chat (desde ahi se sale del foro;
      // lo pidio el dueño el 4/12, en lugar de la ✕). No desde algo que se corre de costado ni con el editor grande abierto
      // (sin el "ir atras" del navegador al deslizar de costado: se iba el chat entero, no solo esta pagina)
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
        if (u.origin === WEB || u.origin === 'https://www.' + DOM || u.origin === FORO || u.origin === MK) {
          if (u.origin === MK || (u.origin !== FORO && /^\/marketplace\/?$/.test(u.pathname))) { e.preventDefault(); e.stopImmediatePropagation(); window.parent.postMessage({ cv: 'marketplace' }, CHAT); return; }
          // (en una pestaña nueva no: aca mismo)
          if (a.target && a.target !== '_self') { e.preventDefault(); e.stopImmediatePropagation(); location.href = u.href; }
          return;
        }
        // la pagina de los Juegos (juegos.<dominio>): adentro de CV Chat, sus Juegos
        if (u.origin === 'https://juegos.' + DOM) { e.preventDefault(); e.stopImmediatePropagation(); window.parent.postMessage({ cv: 'juegos' }, CHAT); return; }
        if (u.origin !== CHAT) return;
        e.preventDefault(); e.stopImmediatePropagation();
        window.parent.postMessage({ cv: 'chat', url: u.href }, CHAT);
      }, true);
    }
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
