// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Juegos (truco.js y ajedrez.js): el Truco argentino
// y el Ajedrez, 1 contra 1, contra otra persona o contra la compu. Se entra con el icono de las cartas, debajo del
// Marketplace en la columna de la izquierda. La sala: crear partida (a 15 o 30,
// con o sin flor; mesa abierta, desafiar a alguien o la compu), las que te
// desafiaron, tus partidas, las mesas que esperan rival, tu récord y el ranking
// del mes. La mesa: las cartas del rival boca abajo, las tres bazas en el paño,
// tus cartas abajo (se tocan para jugar) y los cantos que se pueden hacer en
// ese momento (los decide el servidor). Un enlace /app?truco=<id> abre la mesa, /app?juegos la
// biblioteca y /app?juegos=truco la sala de ese juego (el boton del enlace, arriba a la derecha).
// /app?ajedrez=<id> abre una mesa de ajedrez y /app?globalsiege=<id> una de GlobalSiege (su pantalla
// esta en web/misionrisk/juego.js y se carga aparte, la primera vez que se abre).
cvTemprano('juegos', function () {
  const CV_APP = window.cvConfig().app || 'CV Chat'; // (el nombre de la app; antes se escribia al servir aviso.js)
  const mobile = () => matchMedia('(max-width: 768px)').matches;
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; return n; };
  const toast = (t, k) => { try { window.app && window.app._showToast && window.app._showToast(t, k || 'info'); } catch { /* sin aviso */ } };
  const svg = (d, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  const I = {
    cartas: 'M7.5 3.6 15 2.1a2 2 0 0 1 2.35 1.57l2.9 14.6a2 2 0 0 1-1.57 2.35l-7.5 1.5a2 2 0 0 1-2.35-1.57L5.93 5.95A2 2 0 0 1 7.5 3.6Zm4.1 5.2-1.6 2.6 2.6 1.6 1.6-2.6-2.6-1.6ZM4.2 6.6l1.4 7.1-1.8-8.3c.1.4.2.8.4 1.2Z',
    atras: 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12l4.6-4.6Z',
    cerrar: 'M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z',
    buscar: 'M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5Zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9Z',
    msj: 'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2Z',
    puntos: 'M12 8a2 2 0 1 1 0-4 2 2 0 0 1 0 4Zm0 6a2 2 0 1 1 0-4 2 2 0 0 1 0 4Zm0 6a2 2 0 1 1 0-4 2 2 0 0 1 0 4Z',
    enlace: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7a5 5 0 0 0 0 10h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1ZM8 13h8v-2H8v2Zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4a5 5 0 0 0 0-10Z',
    abrir: 'M14 3h7v7h-2V6.4l-8.3 8.3-1.4-1.4L17.6 5H14V3ZM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
    biblio: 'M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z',
    campana: 'M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z',
    compartir: 'M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11A2.99 2.99 0 0 0 21 5a3 3 0 1 0-5.91.7L8.04 9.81A2.99 2.99 0 0 0 3 12a2.99 2.99 0 0 0 5.04 2.19l7.12 4.16c-.05.21-.08.43-.08.65A2.92 2.92 0 1 0 18 16.08Z',
  };
  const app = () => window.app;
  const emit = (ev, data) => new Promise((resolve) => {
    const a = app();
    if (!a || !a.socket) return resolve({ error: L('Sin conexión.', 'No connection.') });
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; resolve({ error: L('El servidor no contestó. Probá de nuevo.', "The server didn't answer. Try again.") }); } }, 10000);
    a.socket.emit(ev, data || {}, (r) => { if (done) return; done = true; clearTimeout(t); resolve(r || {}); });
  });
  const avatar = (p, cls = 'jg-av') => {
    const a = el('div', cls);
    if (p && p.compu) { a.textContent = '🤖'; return a; }
    if (p && p.avatar) { const i = el('img'); i.src = p.avatar; i.alt = ''; i.onerror = () => { i.remove(); a.textContent = (p.nombre || '?').charAt(0).toUpperCase(); }; a.appendChild(i); }
    else a.textContent = ((p && p.nombre) || '?').charAt(0).toUpperCase();
    return a;
  };
  // Un sonidito (sin archivos): al jugar una carta o cuando te cantan
  let actx = null;
  function beep(freq = 520, ms = 90) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = freq; o.type = 'triangle'; g.gain.value = 0.06;
      o.connect(g); g.connect(actx.destination); o.start();
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + ms / 1000); o.stop(actx.currentTime + ms / 1000 + 0.02);
    } catch { /* sin sonido */ }
  }
  // El aviso de la sala de espera (se sumo alguien a tu mesa, alguien marco que esta listo): dos notas que suben,
  // mas notorias que beep. Como mucho una vez cada 700 ms, por si llegan varios cambios juntos
  let campanitaT = 0;
  function campanita() {
    const t = Date.now(); if (t - campanitaT < 700) return; campanitaT = t;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume().catch(() => {});
      const nota = (freq, desde, dura) => {
        const o = actx.createOscillator(), g = actx.createGain(), t0 = actx.currentTime + desde;
        o.type = 'sine'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.13, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dura);
        o.connect(g); g.connect(actx.destination); o.start(t0); o.stop(t0 + dura + 0.02);
      };
      nota(880, 0, 0.22); nota(1318.5, 0.12, 0.32);
    } catch { /* sin sonido */ }
  }

  // ── La pantalla ──
  let page = null, stack = [], tickT = null, oculto = false;
  // La dirección de un enlace o de un aviso (/app?juegos=hanzi, /app?truco=<mesa>) vale mientras ese juego está en la
  // pantalla: si la página se recarga, vuelve al mismo lugar. Al irse de ahí, se limpia. Antes quedaba pegada, y cada vez
  // que el chat se recargaba solo por una versión nueva (cv-app.js) el juego se abría sin que nadie lo pidiera (el dueño,
  // 26/12/2026: Hanzi Quest cada vez que volvía a la app de Windows, que al cerrarla queda abierta junto al reloj)
  let entrada = null; // { id: el juego (null: la biblioteca), q: los parámetros de la dirección }
  function revisarDireccion() {
    if (!entrada || (page && !oculto && (!entrada.id || idActual() === entrada.id))) return;
    try {
      const u = new URL(location.href);
      if (!entrada.q.some((k) => u.searchParams.has(k))) return;
      for (const k of entrada.q) u.searchParams.delete(k);
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    } catch { /* queda como está */ }
  }
  // (en el celular, "atrás" puede traer de vuelta la dirección de antes)
  addEventListener('popstate', () => setTimeout(revisarDireccion, 0));
  // Lo ultimo que se movio en la mesa (mouse, dedo, rueda o tecla): ver zumbidoRecibido
  let ultimoMovimiento = 0;
  const marcarMovimiento = () => { ultimoMovimiento = Date.now(); };
  function close() {
    if (!page) return;
    soltarVentana();
    page.remove(); page = null; stack = []; clearInterval(tickT); oculto = false;
    salirJuegos();
    document.querySelectorAll('.puente-jg-btn').forEach(b => b.classList.remove('active', 'jg-corriendo'));
    document.querySelector('.jg-menu-rapido')?.remove();
    tituloBoton();
    revisarDireccion();
    refreshBadge();
  }
  // En segundo plano, como otro programa abierto: ir al chat (un canal, los mensajes directos, el inicio, el
  // Marketplace, el foro o tocar de nuevo Juegos) esconde la pantalla de Juegos en vez de cerrarla. El juego sigue
  // funcionando (la sala de CV Hotel, la mesa, la partida) y al volver esta donde se dejo. Los juegos en ventana
  // reciben { puente: 'segundo-plano', oculto } (por ejemplo, para ponerse inactivos). En la biblioteca, sin un juego
  // abierto, no hay nada que dejar corriendo: se cierra como siempre
  const hayJuego = () => { const t = stack[stack.length - 1]; return !!t && !(t[0] === 'inicio' && !t[1]); };
  function avisarVentanas(o) {
    for (const f of ventanas.values()) { try { if (f.isConnected) f.contentWindow.postMessage({ puente: 'segundo-plano', oculto: o }, location.origin); } catch { /* otro origen */ } }
  }
  function ocultar() {
    if (!page || oculto) return;
    if (!hayJuego()) { close(); return; }
    oculto = true;
    page.classList.add('jg-oculto');
    document.querySelectorAll('.puente-jg-btn').forEach(b => { b.classList.remove('active'); b.classList.add('jg-corriendo'); });
    tituloBoton();
    avisarVentanas(true);
    revisarDireccion();
    refreshBadge();
  }
  function mostrar() {
    if (!page || !oculto) return false;
    if (window.puenteMercado && window.puenteMercado.abierto()) { try { while (window.puenteMercado.abierto()) window.puenteMercado.atras(); } catch { /* sigue */ } }
    oculto = false;
    page.classList.remove('jg-oculto');
    const bar = byId('server-bar');
    if (!mobile() && bar) page.style.left = Math.round(bar.getBoundingClientRect().right) + 'px';
    document.querySelectorAll('.puente-jg-btn').forEach(b => { b.classList.add('active'); b.classList.remove('jg-corriendo'); });
    document.querySelector('.jg-menu-rapido')?.remove();
    tituloBoton();
    avisarVentanas(false);
    refreshBadge();
    return true;
  }
  // Atras: adentro de un juego (sus pantallas, como de la mesa a la sala) vuelve como siempre; desde el juego mismo,
  // a la lista de todos los juegos, que es la pantalla de antes (el dueño, 5/12/2026: antes iba al chat con el juego en
  // segundo plano y la lista tenia un boton arriba, "Todos los juegos", poco claro: se saco); desde la lista, se cierra.
  // Para dejar un juego corriendo de fondo, se va al chat (CV Chat o un canal): eso lo esconde en vez de cerrarlo
  function back() {
    const abajo = stack[stack.length - 2];
    if (hayJuego() && (!abajo || (abajo[0] === 'inicio' && !abajo[1]))) { biblio(); return; }
    if (stack.length > 1) { stack.pop(); const [v, a] = stack[stack.length - 1]; show(v, a); refreshBadge(); }
    else close();
  }
  // "Todos los juegos": a la biblioteca (cierra el juego que estaba abierto)
  function biblio() { stack = [['inicio']]; show('inicio'); revisarDireccion(); refreshBadge(); }
  // (juego: en cual se esta, para el tiempo de uso)
  const juegoActual = () => {
    const v = stack.length ? stack[stack.length - 1][0] : '', j = fichasYa.find((x) => x.vistas && x.vistas[v]);
    return !j ? 'juegos' : j.id === 'shoppa' ? usoWorgs() : j.id;
  };
  // (el juego que esta en la pantalla: su sala, ['inicio', id], o una vista suya, segun su ficha)
  const idActual = () => { const t = stack[stack.length - 1]; if (!t) return null; if (t[0] === 'inicio') return t[1] || null; const j = fichasYa.find((x) => x.vistas && x.vistas[t[0]]); return j ? j.id : null; };
  // Salir del juego abierto (en la pantalla o en segundo plano) sin tener que entrar: lo mismo que cerrar Juegos. Los
  // juegos en ventana se sueltan (CV Hotel deja la sala, Capa 2 la ciudad); en los de mesa (Truco, Pool...) se deja
  // de mirar la mesa, sin levantarse de una partida (para abandonarla esta el boton de adentro). Hay uno solo abierto
  // a la vez (abrir otro cierra el anterior), asi que es salir de todos
  function salirDelJuego() {
    if (!page) return false;
    const id = hayJuego() ? idActual() : null;
    close();
    toast(id ? L('Saliste de ' + nombreDe(id) + '.', `You left ${nombreDe(id)}.`) : L('Cerraste Juegos.', 'You closed Games.'), 'info');
    return true;
  }
  // El menu rapido del boton de Juegos, con un juego abierto (mantener apretado o clic derecho): volver o salir.
  // Se ve como el de los atajos de la columna (su estilo, .puente-at-menu, lo pone ese bloque) y sale al costado del
  // boton, no debajo del dedo
  function menuJuego(boton) {
    if (!page || !hayJuego()) return false;
    document.querySelector('.puente-at-menu')?.remove();
    const id = idActual(), nombre = id ? nombreDe(id) : L('el juego', 'the game');
    const m = el('div', 'puente-at-menu jg-menu-rapido'); m.setAttribute('role', 'menu');
    const fuera = (e) => { if (!m.contains(e.target)) cerrarMenu(); };
    const tecla = (e) => { if (e.key === 'Escape') cerrarMenu(); };
    function cerrarMenu() { m.remove(); document.removeEventListener('pointerdown', fuera, true); document.removeEventListener('keydown', tecla, true); }
    const op = (t, fn, rojo) => {
      const b = el('button', rojo ? 'rojo' : '', t); b.type = 'button'; b.setAttribute('role', 'menuitem');
      b.addEventListener('click', (e) => { e.stopPropagation(); cerrarMenu(); fn(); });
      m.append(b);
    };
    if (oculto) op(L('Volver a ' + nombre, `Back to ${nombre}`), () => mostrar());
    op(L('Salir de ' + nombre, `Leave ${nombre}`), () => salirDelJuego(), true);
    document.body.append(m);
    const r = boton.getBoundingClientRect(), mr = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(r.right + 8, innerWidth - mr.width - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(r.top, innerHeight - mr.height - 8)) + 'px';
    setTimeout(() => { document.addEventListener('pointerdown', fuera, true); document.addEventListener('keydown', tecla, true); }, 0);
    return true;
  }
  // (el titulo del boton de Juegos: con un juego en segundo plano, cual es y como salir)
  function tituloBoton() {
    const id = page && oculto && hayJuego() ? idActual() : null;
    const t = id ? L('Juegos · ' + nombreDe(id) + ' sigue abierto (clic derecho para salir)', `Games · ${nombreDe(id)} is still open (right-click to leave)`) : L('Juegos', 'Games');
    document.querySelectorAll('.puente-jg-btn').forEach(b => { b.title = t; });
  }
  window.puenteJuegos = { abierto: () => !!page && !oculto, enSegundoPlano: () => !!page && oculto, ocultar, mostrar, juego: juegoActual, atras: back,
    salir: salirDelJuego, actual: () => (page && hayJuego() ? idActual() : null), abrir: (id) => { if (!id && mostrar()) return; stack = []; id ? go('mesa', id) : go('inicio'); }, abrirJuego: (id) => { if (!/^[a-z0-9-]{2,24}$/.test(String(id || ''))) return; if (oculto && idActual() === id && mostrar()) return; if (hayJuego()) stack = []; go('inicio', id); }, /* (las mesas de juego de CV Hotel: Atrás vuelve al hotel) */ desafiar: (p, texto) => desafioDM(p, texto) };
  function frame() {
    if (page) { mostrar(); return page; }
    if (window.puenteMercado && window.puenteMercado.abierto()) { try { while (window.puenteMercado.abierto()) window.puenteMercado.atras(); } catch { /* sigue */ } }
    page = el('div', 'puente-jg');
    page.id = 'puente-juegos';
    for (const ev of ['pointermove', 'pointerdown', 'touchstart', 'touchmove', 'wheel', 'keydown']) page.addEventListener(ev, marcarMovimiento, { capture: true, passive: true });
    const bar = byId('server-bar');
    if (!mobile() && bar) page.style.left = Math.round(bar.getBoundingClientRect().right) + 'px';
    document.body.appendChild(page);
    document.querySelectorAll('.puente-jg-btn').forEach(b => b.classList.add('active'));
    return page;
  }
  function go(view, arg) { frame(); stack.push([view, arg]); show(view, arg); revisarDireccion(); refreshBadge(); }
  // Boton para pasar el enlace de la biblioteca (/app?juegos) o de un juego (/app?juegos=truco)
  function botonEnlace(ruta, titulo) {
    const b = el('button', 'jg-icono'); b.type = 'button';
    b.title = mobile() ? L('Compartir', 'Share') : L('Copiar enlace', 'Copy link'); b.setAttribute('aria-label', b.title);
    b.innerHTML = svg(I.enlace, 22);
    b.addEventListener('click', () => {
      const url = /^https?:\/\//.test(ruta) ? ruta : location.origin + ruta;
      if (navigator.share && mobile()) { navigator.share({ title: titulo, url }).catch(() => {}); return; }
      copiarEnlace(url);
    });
    return b;
  }
  // Los juegos con dominio propio (hotel., capa2., cs., hanzi.): su direccion, para copiarla desde el menu de la tapa (el
  // boton para abrirlos en el navegador se saco el 5/12/2026). La ficha puede decirlo con "dominio" (el subdominio); si no, esta lista
  const DOMINIOS = { hotel: 'hotel', bacity: 'capa2', cs16: 'cs', hanzi: 'hanzi' };
  const subDominio = (j) => (/^[a-z0-9-]{1,30}$/.test(String(j.dominio || '')) ? j.dominio : DOMINIOS[j.id]) || null;
  // (la direccion propia del juego, o null; tambien la copia el menu de la tapa)
  const urlDominio = (j) => { const sub = subDominio(j); return sub ? 'https://' + sub + '.' + location.hostname.replace(/^chat./, '') + '/' : null; };
  // La campanita de la biblioteca: "Avisame cuando alguien busque partida" de cada juego (busco-partida.js). Al
  // armar alguien una mesa abierta, llega el aviso (en la app o en el celular), como mucho unos pocos por dia
  function botonBusco() {
    const b = el('button', 'jg-icono'); b.type = 'button';
    b.title = L('Avisame cuando alguien busque partida', 'Let me know when someone is looking for a game'); b.setAttribute('aria-label', b.title);
    b.innerHTML = svg(I.campana, 22);
    const marcar = (n) => b.classList.toggle('jg-busco-on', n > 0);
    emit('busco:leer').then((d) => { if (d && d.mios) marcar(d.mios.length); });
    b.addEventListener('click', async () => {
      const d = await emit('busco:leer');
      if (!d || d.error || !d.juegos) return toast((d && d.error) || L('No se pudo cargar.', "Couldn't load it."), 'error');
      let mios = new Set(d.mios || []);
      const fondo = el('div', 'jg-aviso-fondo');
      const box = el('div', 'jg-aviso jg-busco'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
      box.append(el('div', 'jg-aviso-t', L('Avisame cuando alguien busque partida', 'Let me know when someone is looking for a game')),
        el('div', 'jg-aviso-s', L('Cuando alguien del club arme una mesa abierta de estos juegos, te llega un aviso para entrar (como mucho 4 por día).', 'When someone in the club opens a table for these games, you get a notification to join (4 a day at most).')));
      const lista = el('div', 'jg-busco-lista');
      for (const j of d.juegos) {
        const fila = el('label', 'jg-busco-fila');
        const c = el('input'); c.type = 'checkbox'; c.checked = mios.has(j.id);
        c.addEventListener('change', async () => {
          c.disabled = true;
          const r = await emit('busco:poner', { juego: j.id, si: c.checked });
          c.disabled = false;
          if (!r || r.error) { c.checked = !c.checked; return toast((r && r.error) || L('No se pudo guardar.', "Couldn't save it."), 'error'); }
          mios = new Set(r.mios || []); marcar(mios.size);
        });
        fila.append(c, el('span', '', j.nombre));
        lista.appendChild(fila);
      }
      const acc = el('div', 'jg-aviso-acc');
      const listo = el('button', 'jg-btn', L('Listo', 'Done')); listo.type = 'button';
      acc.appendChild(listo);
      // (en la app de Android los avisos los da la app: cv-escribiendo.js anota si tienen permiso)
      const sinAvisos = window.CVApp ? window.__cvAvisosApp !== 'granted' : 'Notification' in window && Notification.permission !== 'granted';
      const nota = sinAvisos ? el('div', 'jg-busco-nota', L('Para que te lleguen con la app cerrada, activá las notificaciones de CV Chat.', 'To get them with the app closed, turn on CV Chat notifications.')) : null;
      box.append(lista);
      if (nota) box.appendChild(nota);
      box.appendChild(acc);
      fondo.appendChild(box);
      const fin = () => { document.removeEventListener('keydown', kd, true); fondo.remove(); };
      const kd = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(); } };
      document.addEventListener('keydown', kd, true);
      listo.addEventListener('click', fin);
      fondo.addEventListener('click', (e) => { if (e.target === fondo) fin(); });
      (page || document.body).appendChild(fondo);
      listo.focus();
    });
    return b;
  }
  function copiarEnlace(url) {
    const done = () => toast(L('Enlace copiado: pegalo en un canal o en un mensaje', 'Link copied: paste it in a channel or a message'), 'success');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => cvCopiarAMano(url));
    else cvCopiarAMano(url);
  }
  // Clic derecho en la tapa de un juego (o mantenerla apretada con el dedo): su menu, para copiar el enlace sin abrirlo
  let tapaSinClic = 0, menuTapa = null;
  function cerrarMenuTapa() {
    if (!menuTapa) return;
    menuTapa.remove(); menuTapa = null;
    document.removeEventListener('pointerdown', fueraDelMenu, true);
    document.removeEventListener('keydown', escMenu, true);
    document.removeEventListener('scroll', cerrarMenuTapa, true);
    removeEventListener('resize', cerrarMenuTapa);
    removeEventListener('blur', cerrarMenuTapa);
  }
  function fueraDelMenu(e) {
    if (!menuTapa || menuTapa.contains(e.target)) return;
    cerrarMenuTapa();
    tapaSinClic = Date.now() + 400; // (el toque que cierra el menu no abre el juego que habia debajo)
  }
  function escMenu(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarMenuTapa(); } }
  function menuDeJuego(j, x, y, dedo) {
    cerrarMenuTapa();
    // (los que tienen dominio propio pasan esa direccion: hotel., capa2., cs., hanzi.)
    const url = urlDominio(j) || location.origin + '/app?juegos=' + ((j.enlace && j.enlace.param) || j.id);
    const m = el('div', 'jg-menu'); m.setAttribute('role', 'menu');
    const op = (txt, fn) => {
      const b = el('button', 'jg-menu-op', txt); b.type = 'button'; b.setAttribute('role', 'menuitem');
      b.addEventListener('click', (e) => { e.stopPropagation(); cerrarMenuTapa(); fn(); });
      m.appendChild(b);
    };
    op(L('Copiar enlace', 'Copy link'), () => copiarEnlace(url));
    if (navigator.share && mobile()) op(L('Compartir…', 'Share…'), () => navigator.share({ title: j.nombre + ' · ' + CV_APP, url }).catch(() => {}));
    op(L('Abrir ' + j.nombre, `Open ${j.nombre}`), () => go('inicio', j.id));
    m.style.visibility = 'hidden';
    document.body.appendChild(m);
    menuTapa = m;
    // donde se ve: junto al puntero; con el dedo, arriba de donde toco (si no entra, abajo)
    const r = m.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    let left = dedo ? x - r.width / 2 : x, top = dedo ? y - r.height - 16 : y;
    if (dedo && top < 8) top = y + 24;
    m.style.left = Math.round(Math.max(8, Math.min(left, W - r.width - 8))) + 'px';
    m.style.top = Math.round(Math.max(8, Math.min(top, H - r.height - 8))) + 'px';
    m.style.visibility = '';
    setTimeout(() => {
      if (menuTapa !== m) return;
      document.addEventListener('pointerdown', fueraDelMenu, true);
      document.addEventListener('keydown', escMenu, true);
      document.addEventListener('scroll', cerrarMenuTapa, true);
      addEventListener('resize', cerrarMenuTapa);
      addEventListener('blur', cerrarMenuTapa);
    }, 0);
  }
  function menuDeTapa(t, j) {
    let timer = null, x0 = 0, y0 = 0, abierto = 0;
    const abrir = (x, y, dedo) => {
      clearTimeout(timer); timer = null;
      tapaSinClic = Date.now() + 700;
      if (menuTapa && Date.now() - abierto < 800) return; // (el dedo: el del navegador llega despues que el propio)
      abierto = Date.now();
      menuDeJuego(j, x, y, dedo);
    };
    t.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); abrir(e.clientX, e.clientY, !!(timer || Date.now() - abierto < 800)); });
    t.addEventListener('touchstart', (e) => {
      clearTimeout(timer); timer = null;
      if (e.touches.length !== 1) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
      timer = setTimeout(() => { timer = null; if (!t.isConnected) return; if (navigator.vibrate) navigator.vibrate(15); abrir(x0, y0, true); }, 500);
    }, { passive: true });
    t.addEventListener('touchmove', (e) => {
      const p = e.touches[0];
      if (timer && p && (Math.abs(p.clientX - x0) > 10 || Math.abs(p.clientY - y0) > 10)) { clearTimeout(timer); timer = null; }
    }, { passive: true });
    const soltar = (e) => { clearTimeout(timer); timer = null; if (Date.now() < tapaSinClic && e.cancelable) e.preventDefault(); };
    t.addEventListener('touchend', soltar);
    t.addEventListener('touchcancel', soltar);
  }
  function head(title, right) {
    const h = el('div', 'jg-head');
    const b = el('button', 'jg-icono'); b.type = 'button';
    // (desde un juego, la flecha lleva a la lista de todos los juegos: back; la ✕ en la PC, solo en la lista)
    const abajo = stack[stack.length - 2], aLista = hayJuego() && (!abajo || (abajo[0] === 'inicio' && !abajo[1]));
    const cerrar = stack.length <= 1 && !hayJuego();
    b.innerHTML = svg(cerrar && !mobile() ? I.cerrar : I.atras, 24);
    b.setAttribute('aria-label', aLista ? L('Volver a todos los juegos', 'Back to all the games') : cerrar ? L('Cerrar', 'Close') : L('Volver', 'Back'));
    if (aLista) b.title = L('Todos los juegos', 'All the games');
    b.addEventListener('click', back);
    h.append(b, el('div', 'jg-titulo', title));
    if (right) h.appendChild(right);
    return h;
  }
  function show(view, arg) {
    clearInterval(tickT);
    soltarVentana();
    page.textContent = '';
    salirJuegos(view);
    const propias = { inicio };
    if (!propias[view]) { abrirJuego(null, view, arg); return; } // (una vista de un juego: la dice su ficha)
    try { propias[view](arg); } catch (err) { console.warn('[puente] juegos:', err); }
  }

  // ── El chat de la partida (chat-partida.js): Ajedrez y GlobalSiege ──
  // Para hablar con los rivales mientras se juega (el Truco tiene el suyo, al costado). La caja queda
  // fija debajo de la mesa, fuera de lo que se vuelve a dibujar en cada jugada (asi no se pierde lo
  // que se esta escribiendo), y solo cambia la lista. Es temporal: se borra cuando se cierra la mesa
  // El que mira una partida (no juega): un cartel arriba, para que se entienda por que no puede jugar
  function cartelMirando(b, s) {
    if (!s || s.soyJugador !== false || s.estado === 'esperando') return;
    const n = [s.yo, s.rival].filter(Boolean).map(p => p.nombre).join(L(' y ', ' and '));
    b.appendChild(el('div', 'jg-mirando', s.estado === 'terminada' ? L(`👀 Mirabas la partida de ${n}`, `👀 You were watching ${n}'s game`) : L(`👀 Estás mirando la partida de ${n}`, `👀 You're watching ${n}'s game`)));
  }
  window.puenteMirando = cartelMirando;
  // ── El zumbido (chat-partida.js): el boton 📳 al lado de Enviar, cuando le toca a otro ──
  const puedeZumbar = (s) => !!s && s.estado === 'jugando' && s.teToca === false && !s.compu && s.soyJugador !== false;
  function botonZumbido(juego, id) {
    const b = el('button', 'jg-btn jg-zumbido', '📳'); b.type = 'button';
    b.title = L('Zumbido: avisale que le toca jugar', "Nudge: tell them it's their turn"); b.setAttribute('aria-label', L('Mandar un zumbido', 'Send a nudge'));
    b.addEventListener('click', async () => {
      if (b.dataset.yendo) return;
      b.dataset.yendo = '1';
      const r = await emit(juego + ':accion', { id, tipo: 'zumbido' });
      delete b.dataset.yendo;
      if (r && r.error) toast(r.error, 'error');
      else if (r && r.ok) { toast(r.quedan > 0 ? L('Zumbido enviado', 'Nudge sent') : L('Zumbido enviado (es el último de este turno)', "Nudge sent (it's the last one for this turn)"), 'success'); sacudir(page); }
    });
    return b;
  }
  function sacudir(x) {
    if (!x) return;
    try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch { /* como siempre */ }
    x.classList.remove('puente-zumbido'); void x.offsetWidth; x.classList.add('puente-zumbido');
    setTimeout(() => x.classList.remove('puente-zumbido'), 700);
  }
  // el sonido: un bzz grave que tiembla (sintetizado)
  let zCtx = null;
  function sonarZumbido() {
    try {
      zCtx = zCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (zCtx.state === 'suspended') zCtx.resume();
      const t = zCtx.currentTime, o = zCtx.createOscillator(), lfo = zCtx.createOscillator(), lg = zCtx.createGain(), g = zCtx.createGain();
      o.type = 'sawtooth'; o.frequency.value = 95; lfo.frequency.value = 28; lg.gain.value = 18;
      lfo.connect(lg).connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.03); g.gain.setValueAtTime(0.2, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      o.connect(g).connect(zCtx.destination); o.start(t); lfo.start(t); o.stop(t + 0.7); lfo.stop(t + 0.7);
    } catch { /* sin sonido */ }
  }
  // Me llego un zumbido: si estoy en esa mesa, tiembla la mesa; si no, tiembla la pantalla. Siempre el sonido y el aviso.
  // En un juego de precision (apuntar y tirar), si estoy moviendo algo en la mesa no tiembla ni vibra: me puede
  // arruinar el tiro. Si estoy quieto un rato (ZUMBIDO_QUIETO_MS) si, como en los demas juegos (el dueño, 13/12/2026)
  const JUEGOS_PRECISION = new Set(['pool']);
  const ZUMBIDO_QUIETO_MS = 4000;
  function zumbidoRecibido(z) {
    if (!z) return;
    const abierta = page && stack.length ? String(stack[stack.length - 1][1] || '') : '';
    const aca = !!page && abierta === String(z.id);
    sonarZumbido();
    const apuntando = aca && JUEGOS_PRECISION.has(z.juego) && Date.now() - ultimoMovimiento < ZUMBIDO_QUIETO_MS;
    if (!apuntando) {
      try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch { /* sin vibrar */ }
      sacudir(aca ? page : document.body);
    }
    toast(aca ? L(`${z.de} te mandó un zumbido`, `${z.de} sent you a nudge`) : L(`${z.de} te mandó un zumbido: te toca en el ${z.titulo}`, `${z.de} sent you a nudge: it's your turn in ${z.titulo}`), 'info');
  }
  window.puenteZumbido = { recibido: zumbidoRecibido };
  // ── Los espectadores en el chat (chat-partida.js) ──
  // Al que juega: los pedidos ("X quiere participar en el chat", Aceptar / No). Al que mira y todavia no lo
  // aceptaron: el boton para pedirlo (o que ya lo pidio), en lugar de los mensajes y lo de escribir
  function espChat(c, s, juego) {
    const t = c.querySelector('.jg-chat-t');
    let pb = c.querySelector('.jg-chat-pedidos');
    if (!pb) { pb = el('div', 'jg-chat-pedidos'); if (t) t.after(pb); else c.prepend(pb); }
    const ped = s.pedidosChat || [];
    const kp = ped.map(p => p.uid).join(',');
    if (pb.dataset.k !== kp) {
      const habia = pb.dataset.k ? pb.dataset.k.split(',').length : 0;
      if (pb.dataset.k !== undefined && ped.length > habia) beep(660, 80);
      pb.dataset.k = kp; pb.textContent = '';
      for (const p of ped) {
        const r = el('div', 'jg-chat-pedido');
        r.appendChild(el('span', 'jg-chat-pedido-t', L(`👀 ${p.nombre} quiere participar en el chat`, `👀 ${p.nombre} wants to join the chat`)));
        const responder = (tipo) => emit(juego + ':accion', { id: s.id, tipo, uid: p.uid }).then(x => { if (x && x.error) toast(x.error, 'error'); });
        const si = el('button', 'jg-btn jg-primario', L('Aceptar', 'Accept')); si.type = 'button'; si.addEventListener('click', () => responder('aceptarChat'));
        const no = el('button', 'jg-btn', 'No'); no.type = 'button'; no.addEventListener('click', () => responder('rechazarChat'));
        r.append(si, no); pb.appendChild(r);
      }
    }
    const mira = s.soyJugador === false && !!s.chatEsp;
    const ver = !mira || s.chatEsp === 'ok';
    for (const x of c.querySelectorAll('.jg-chat-lista, .jg-chat-form, .jg-chat-rapidos')) x.style.display = ver ? '' : 'none';
    let pe = c.querySelector('.jg-chat-pedir');
    if (ver) { if (pe) pe.remove(); return; }
    if (!pe) { pe = el('div', 'jg-chat-pedir'); pb.after(pe); }
    if (pe.dataset.k === s.chatEsp) return;
    pe.dataset.k = s.chatEsp; pe.textContent = '';
    if (s.chatEsp === 'pedido') { pe.appendChild(el('div', 'jg-chat-pedir-t', L('Pediste participar en el chat. Cuando alguien de la partida te acepte, vas a poder escribir.', "You asked to join the chat. When someone in the game accepts you, you'll be able to write."))); return; }
    pe.appendChild(el('div', 'jg-chat-pedir-t', L('El chat es de los que juegan. Si querés, pedí participar: con que uno te acepte, podés escribir como espectador.', 'The chat is for the players. If you like, ask to join: once one of them accepts you, you can write as a spectator.')));
    const b = el('button', 'jg-btn jg-primario', L('Pedir participar en el chat', 'Ask to join the chat')); b.type = 'button';
    b.addEventListener('click', () => emit(juego + ':accion', { id: s.id, tipo: 'pedirChat' }).then(r => { if (r && r.error) toast(r.error, 'error'); else toast(L('Pedido enviado', 'Request sent'), 'success'); }));
    pe.appendChild(b);
  }
  // la hora de un mensaje del chat de la partida (el dueño, 12/12/2026: "los chats deberian tener la hora")
  const horaChat = (t) => { try { return new Date(t).toLocaleTimeString(L('es-AR', 'en-GB'), { hour: '2-digit', minute: '2-digit', hour12: false }); } catch { return ''; } };
  // el nombre en el chat: el espectador, "Nombre (espectador)"
  const nombreChat = (m, otro) => (m.esp ? L(`${m.quien || 'Alguien'} (espectador)`, `${m.quien || 'Someone'} (spectator)`) : m.mio ? (m.quien || L('Vos', 'You')) : (m.quien || otro || '?'));
  function chatPartida(padre, s, enviar, juego) {
    let c = padre.querySelector(':scope > .jg-chat-partida');
    if (!s || (!s.chat && !(s.chatEsp && juego))) { if (c) c.remove(); return; }
    if (!c || c.dataset.id !== String(s.id)) {
      if (c) c.remove();
      c = el('div', 'jg-chat jg-chat-partida'); c.dataset.id = String(s.id);
      const lista = el('div', 'jg-chat-lista');
      const form = el('form', 'jg-chat-form');
      const inp = el('input'); inp.type = 'text'; inp.maxLength = 200; inp.autocomplete = 'off'; inp.enterKeyHint = 'send';
      inp.placeholder = L('Escribí un mensaje', 'Write a message');
      const send = el('button', 'jg-btn jg-primario', L('Enviar', 'Send')); send.type = 'submit';
      form.append(inp);
      // (el zumbido, solo para los que juegan: el espectador no lo ve)
      if (juego && s.soyJugador !== false && !s.chatEsp) form.append(botonZumbido(juego, s.id));
      form.append(send);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const t = inp.value.trim();
        if (!t) return;
        inp.value = '';
        enviar(t).then(r => { if (r && r.error) { toast(r.error, 'error'); if (!inp.value) inp.value = t; } });
      });
      const nota = el('div', 'jg-chat-nota', L('Es solo para esta partida: se borra cuando se cierra la mesa.', "It's only for this game: it's deleted when the table closes."));
      nota.style.cssText = 'font-size: 0.75rem; color: #949ba4;';
      c.append(el('div', 'jg-chat-t', L('Chat de la partida', 'Game chat')), lista, form, nota);
      // debajo de la mesa, del ancho de la columna
      if (padre === page) c.style.cssText = 'box-sizing: border-box; width: calc(100% - 2rem); max-width: 40rem; margin: 0.25rem auto calc(1.5rem + env(safe-area-inset-bottom, 0px));';
      lista.style.height = '10rem';
      padre.appendChild(c);
    }
    const zb = c.querySelector('.jg-zumbido');
    if (zb) zb.style.display = puedeZumbar(s) ? '' : 'none';
    if (juego) espChat(c, s, juego);
    if (!s.chat) return;
    const lista = c.querySelector('.jg-chat-lista');
    const msgs = s.chat;
    // (los colores cuentan: en GlobalSiege llegan cuando empieza la guerra)
    const key = (msgs.length ? msgs.length + ':' + msgs[msgs.length - 1].t : '0') + msgs.map(m => m.color || '').join('');
    if (lista.dataset.key === key) return;
    const abajo = lista.scrollHeight - lista.scrollTop - lista.clientHeight < 40;
    const antes = Number((lista.dataset.key || '0').split(':')[0]);
    lista.textContent = '';
    if (!msgs.length) lista.appendChild(el('div', 'jg-chat-vacio', L('Todavía no hay mensajes. ¡Saludá!', 'No messages yet. Say hi!')));
    for (const m of msgs) {
      const x = el('div', 'jg-msg' + (m.mio ? ' mio' : '') + (m.esp ? ' esp' : ''));
      if (m.t) {
        const h = el('span', 'jg-chat-hora', horaChat(m.t));
        h.style.cssText = 'color: #949ba4; font-size: 0.75em; margin-right: 0.4em; font-variant-numeric: tabular-nums;';
        x.appendChild(h);
      }
      const b = el('b', '', nombreChat(m));
      if (m.color && !m.mio && !m.esp) b.style.color = m.color;
      x.append(b, document.createTextNode(': ' + m.text));
      lista.appendChild(x);
    }
    if (lista.dataset.key && msgs.length > antes && !msgs[msgs.length - 1].mio) beep(760, 60);
    if (abajo || !lista.dataset.key || (msgs.length && msgs[msgs.length - 1].mio)) lista.scrollTop = lista.scrollHeight;
    lista.dataset.key = key;
  }

  // ── Los juegos de pantalla (cada uno en su repositorio; sus fichas, juegos-registro.js) ──
  // Su pantalla esta aparte (/puente/<web>/ y lo que diga su ficha) y se baja recien la primera vez que se abre. La
  // ficha dice que vistas de la pila son suyas ('mesa', 'plMesa', 'mrCrear'...) y que funcion del juego abre cada una,
  // su vista de mesa, lo que hay que bajar antes (el mapa de GlobalSiege) y su hoja de estilo.
  let fichasP = null;
  let fichasYa = []; // (las que ya llegaron: para lo que no puede esperar, como el clic en un enlace)
  const fichas = () => fichasP || (fichasP = registroJuegos()
    .then((js) => js.filter((j) => j.cliente && (j.cliente.tipo === 'ventana' ? j.cliente.url && Object.keys(j.vistas || {}).length : j.web && j.cliente.global && j.cliente.js)))
    .then((js) => { fichasYa = js; return js; })
    .catch((e) => { fichasP = null; throw e; }));
  fichas().catch(() => { /* se vuelve a pedir al abrir un juego */ });
  const cargas = new Map(); // id del juego -> su pantalla lista
  const globales = new Set(); // los juegos ya cargados (para que suelten su mesa al cambiar de pantalla)
  const conScript = (src) => new Promise((ok, mal) => { const x = document.createElement('script'); x.src = src; x.onload = ok; x.onerror = mal; document.head.appendChild(x); });
  // las piezas del marco que se le prestan a cada juego (todas a todos: cada uno usa las suyas)
  function piezas(j) {
    return { el, emit, head, go, back, close, show, toast, avatar, botonEnlace, confirmar, svg, I, beep, campanita, mobile, setBadge, byId, app,
      cartelMirando, botonSalir, botonZumbido, puedeZumbar, espChat, nombreChat, ctaInvitado, chatPartida, chat: chatPartida, desafio: desafioDM, ajPieza,
      invitado: esInvitado, notaInvitado, botonCompartir, crearCuenta: cuentaDeInvitado,
      unirse: (id) => unirseA(j, id), page: () => page, stack: () => stack, nuevaPila: (p) => { stack = p; } };
  }
  function cargarJuego(j) {
    if (!cargas.has(j.id)) {
      const base = '/puente/' + j.web + '/', v = '?v=' + (j.version || 1), c = j.cliente;
      // su CSS (de su repositorio): se espera a que llegue, asi el juego no se ve un instante sin estilo (como mucho 4 s)
      let conCss = Promise.resolve();
      if (c.css && !document.querySelector(`link[data-juego="${j.id}"]`)) {
        const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = base + c.css + v; css.dataset.juego = j.id;
        conCss = new Promise((ok) => { css.onload = ok; css.onerror = ok; setTimeout(ok, 4000); });
        document.head.appendChild(css);
      }
      cargas.set(j.id, Promise.all([conCss, window[c.global] ? Promise.resolve() : (j.antes || []).reduce((p, a) => p.then(() => conScript(base + a + v)), Promise.resolve()).then(() => conScript(base + c.js + v))])
        .then(() => { window[c.global].usar(piezas(j)); globales.add(c.global); })
        .catch((e) => { cargas.delete(j.id); throw e; }));
    }
    return cargas.get(j.id);
  }
  const nombreDe = (id) => (fichasYa.find((x) => x.id === id) || {}).nombre || L('el juego', 'the game');
  // Abre una vista de un juego: el juego por su id (su sala: 'inicio') o, sin id, el que tenga esa vista en su ficha
  function abrirJuego(id, vista, arg) {
    const top = stack[stack.length - 1];
    if (!page.firstChild) { page.appendChild(head(id ? nombreDe(id) : L('Juegos', 'Games'))); page.appendChild(el('div', 'jg-estado', L('Cargando…', 'Loading…'))); }
    let j = null;
    fichas().then((js) => {
      j = id ? js.find((x) => x.id === id) : js.find((x) => x.vistas && x.vistas[vista]);
      if (!j) throw new Error('sin ficha para ' + (id || vista));
      return j.cliente.tipo === 'ventana' ? null : cargarJuego(j);
    }).then(() => {
      if (!page || stack[stack.length - 1] !== top) return;
      page.textContent = '';
      if (j.cliente.tipo === 'ventana') return ventana(j, arg);
      window[j.cliente.global][vista === 'inicio' ? 'inicio' : j.vistas[vista]](arg);
    }).catch((err) => { console.warn('[puente] juegos:', err); toast(L(`No se pudo abrir ${j ? j.nombre : id ? nombreDe(id) : 'el juego'}. Probá de nuevo.`, `Couldn't open ${j ? j.nombre : id ? nombreDe(id) : 'the game'}. Try again.`), 'error'); });
  }
  // Entrar a una mesa: el evento "unirse" del juego y su vista de mesa
  async function unirseA(j, id) {
    const r = await emit(j.eventos.unirse, { id });
    if (r.error) return toast(r.error, 'error');
    go(j.mesa, r.id);
  }
  // Al cambiar de pantalla (vista: la nueva) o al cerrar Juegos: cada juego cargado suelta su mesa
  function salirJuegos(vista) { for (const g of globales) { try { if (window[g] && window[g].salir) window[g].salir(vista); } catch (err) { console.warn('[puente] juegos:', err); } } }

  // Mensaje directo al desafiado, con el enlace ya escrito (sin mandar)
  function desafioDM(p, text) {
    const a = app();
    let done = false;
    const fill = () => {
      if (done) return; done = true;
      setTimeout(() => { const box = byId('message-input'); if (!box) return; box.value = text; box.dispatchEvent(new Event('input', { bubbles: true })); box.focus(); }, 900);
    };
    a.socket.once('dm-opened', fill);
    setTimeout(() => { if (!done) a.socket.off('dm-opened', fill); }, 8000);
    toast(L('Mandale el mensaje para que entre a la mesa', 'Send them the message so they can join the table'), 'success');
    ocultar();
    a.socket.emit('start-dm', { targetUserId: p.id });
  }

  // ── Sala ──
  // La biblioteca, como la de Steam: cada juego es una tarjeta con su tapa, de su ficha (juegos-registro.js). Un juego
  // nuevo trae su ficha en su repositorio y aparece solo.
  // Las tapas dibujadas aca, para los juegos sin imagen (el Ajedrez, con las piezas de ajPieza)
  const DIBUJOS = { ajedrez: () => AJ_TAPA() };
  // el nombre de una mesa segun su modo, si la ficha lo dice ("WORGS: Shoppa" o "WORGS: Normal")
  const nombreMesa = (j, m) => (j.modos && m ? j.modos[m.modo] || j.modos[''] || j.nombre : j.nombre);
  // Los que se juegan contra otra persona: solo a esos se les piden las mesas y las partidas en curso
  const enRed = (js) => js.filter((j) => j.eventos && j.eventos.inicio && !(j.tarjeta && j.tarjeta.aparte));
  // la tapa de un juego en una caja: su imagen, su dibujo o, si no hay ninguno, su nombre
  function ponerTapa(caja, j, sin) {
    const dib = !j.tapa && DIBUJOS[j.id];
    if (dib) { caja.innerHTML = dib(); return; }
    if (!j.tapa) { if (sin) caja.appendChild(el('div', 'jg-tapa-sin', j.nombre)); return; }
    const img = el('img'); img.alt = ''; img.draggable = false; img.src = j.tapa;
    if (j.ajuste) img.style.objectFit = j.ajuste;
    img.addEventListener('error', () => { img.remove(); if (sin) caja.insertBefore(el('div', 'jg-tapa-sin', j.nombre), caja.firstChild); });
    caja.appendChild(img);
  }
  // La tapa chica de un juego (para las filas de partidas y mesas), con la foto de quien (o un numero) encima
  function tapaChica(j, quien) {
    const c = el('div', 'jg-mini'); c.style.background = j.fondo;
    ponerTapa(c, j, false);
    if (quien) { const a = typeof quien === 'string' ? el('span', 'jg-mini-n', quien) : avatar(quien); a.classList.add('jg-mini-av'); c.appendChild(a); }
    return c;
  }
  const haceCuanto = (t) => {
    if (!(t > 0)) return '';
    const m = Math.max(0, Math.round((Date.now() - t) / 60e3));
    return m < 1 ? L('recién', 'just now') : m < 60 ? L(`hace ${m} min`, `${m} min ago`) : m < 48 * 60 ? L(`hace ${Math.round(m / 60)} h`, `${Math.round(m / 60)} h ago`) : L(`hace ${Math.round(m / 1440)} días`, `${Math.round(m / 1440)} days ago`);
  };
  let bibVez = 0; // (si se vuelve a armar mientras llegan las fichas, la vieja no se dibuja)
  async function biblioteca() {
    const top = stack[stack.length - 1], vez = ++bibVez;
    let JUEGOS;
    try { JUEGOS = await fichas(); } catch {
      if (page && stack[stack.length - 1] === top && vez === bibVez) { page.appendChild(head(L('Juegos', 'Games'))); page.appendChild(el('div', 'jg-estado', L('No se pudieron traer los juegos. Probá de nuevo.', "Couldn't load the games. Try again."))); }
      return;
    }
    if (!page || stack[stack.length - 1] !== top || vez !== bibVez) return;
    const JUEGOS_EN_RED = enRed(JUEGOS);
    // el enlace de la biblioteca es el de la pagina de los juegos (juegos.<dominio>, juegos.html): se ve sin cuenta
    const der = el('div', 'jg-head-der');
    if (!esInvitado()) der.appendChild(botonBusco());
    der.appendChild(botonEnlace('https://juegos.' + location.hostname.replace(/^chat\./, '') + '/', L('Juegos · ' + CV_APP, `Games · ${CV_APP}`)));
    page.appendChild(head(L('Juegos', 'Games'), der));
    const b = el('div', 'jg-bib'); page.appendChild(b);
    const seguir = el('div'); b.appendChild(seguir);
    const mesasBox = el('div'); b.appendChild(mesasBox); // las mesas que esperan rival, de todos los juegos (pintarMesas)
    // el torneo del fin de semana (torneo.js), arriba de las mesas
    const torneoBox = el('div'); b.insertBefore(torneoBox, mesasBox);
    if (!esInvitado()) pintarTorneo(torneoBox);
    const titulo = el('div', 'jg-bib-titulo', L(`Tus juegos (${JUEGOS.filter(j => !j.tarjeta.aparte).length})`, `Your games (${JUEGOS.filter(j => !j.tarjeta.aparte).length})`)); b.appendChild(titulo);
    // (el titulo cuenta las tarjetas que se ven: un juego que este servidor no tiene se saca, y los "aparte" se suman al aparecer)
    const contar = () => { titulo.textContent = L(`Tus juegos (${[...grilla.querySelectorAll('.jg-tapa:not(.pronto)')].filter(x => x.style.display !== 'none').length})`, `Your games (${[...grilla.querySelectorAll('.jg-tapa:not(.pronto)')].filter(x => x.style.display !== 'none').length})`); };
    const sacar = (id) => { tarjetas[id].t.remove(); contar(); };
    const grilla = el('div', 'jg-tapas'); b.appendChild(grilla);
    const tarjetas = {};
    for (const j of JUEGOS) {
      const t = el('button', 'jg-tapa'); t.type = 'button'; t.setAttribute('aria-label', j.nombre);
      const caja = el('div', 'jg-tapa-img'); caja.style.background = j.fondo;
      const badge = el('span', 'jg-tapa-badge'); badge.style.display = 'none';
      const vivo = el('span', 'jg-tapa-vivo'); vivo.style.display = 'none';
      // la tapa: una imagen del servidor, o un dibujo hecho aca
      ponerTapa(caja, j, true);
      caja.append(badge, vivo);
      t.append(caja, el('div', 'jg-tapa-n', j.nombre), el('div', 'jg-tapa-s', j.sub));
      t.addEventListener('click', () => { if (Date.now() < tapaSinClic) return; go('inicio', j.id); });
      menuDeTapa(t, j);
      if (j.tarjeta.aparte) t.style.display = 'none';
      // (quien entro como invitado ve todos los juegos: los que son solo con cuenta, con su cartel)
      else if (!j.invitados && esInvitado()) soloEnTapa(vivo);
      grilla.appendChild(t);
      tarjetas[j.id] = { t, badge, vivo };
    }
    const pronto = el('div', 'jg-tapa pronto');
    const pc = el('div', 'jg-tapa-img'); pc.appendChild(el('div', 'jg-tapa-sin', '＋'));
    pronto.append(pc, el('div', 'jg-tapa-n', L('Más juegos', 'More games')), el('div', 'jg-tapa-s', L('Muy pronto', 'Coming soon')));
    grilla.appendChild(pronto);
    // "aparte" (BACITY): su tarjeta nace oculta y se pide por separado, sin demorar a los demas; se muestra solo si su
    // "inicio" dice que esta cuenta puede entrar (si el juego no esta instalado, o esta en prueba, no se ve nada)
    for (const j of JUEGOS.filter(x => x.tarjeta.aparte && x.eventos.inicio)) emit(j.eventos.inicio).then((d) => {
      // (a quien entro como invitado, el que es solo con cuenta se le muestra igual: al tocarlo se le dice)
      // (no depende de esInvitado(): la biblioteca puede dibujarse antes de que
      // llegue el usuario; el servidor solo manda soloUsuarios a los invitados)
      const solo = !!(d && d.error && d.soloUsuarios);
      if (!page || !b.isConnected || !d || (d.error && !solo) || (d.tableros && !d.tableros.length)) return;
      tarjetas[j.id].t.style.display = ''; contar();
      if (solo) { soloEnTapa(tarjetas[j.id].vivo); return; }
      const vt = j.tarjeta.vivo, n = vt && d[vt.campo];
      const vv = n > 0 ? (n === 1 ? vt.uno : vt.varios.replace('{n}', n)) : '';
      if (vv) { tarjetas[j.id].vivo.textContent = vv; tarjetas[j.id].vivo.style.display = ''; }
    }).catch(() => { /* sin respuesta: queda oculta */ });
    // las partidas en curso de todos los juegos, primero las que te toca
    const datos = await Promise.all(JUEGOS_EN_RED.map(j => emit(j.eventos.inicio).catch(() => ({ error: true }))));
    if (!page || !b.isConnected) return;
    const curso = [];
    JUEGOS_EN_RED.forEach((j, i) => {
      const d = datos[i];
      if (!d || d.error) return;
      if (d.tableros && !d.tableros.length) { sacar(j.id); return; }
      const mias = (d.mias || []).filter(m => m.estado !== 'terminada');
      const n = mias.filter(m => m.teToca).length + (d.abiertas || []).filter(a => a.paraVos).length;
      if (n) { tarjetas[j.id].badge.textContent = n === 1 ? L('Te toca', 'Your turn') : L(`${n} pendientes`, `${n} pending`); tarjetas[j.id].badge.style.display = ''; }
      // lo que se esta jugando ahora (alguien jugo en la ultima media hora) o, si no, las mesas que esperan;
      // y para los juegos con "tarjeta.vivo" (CS 1.6: la gente en la sala), esa cuenta manda
      const vt = j.tarjeta && j.tarjeta.vivo, nv = vt && d[vt.campo];
      const act = d.activas || 0, esp = (d.abiertas || []).length;
      const vv = nv > 0 ? (nv === 1 ? vt.uno : vt.varios.replace('{n}', nv))
        : act ? L(`${act} ${act === 1 ? 'partida' : 'partidas'} ahora`, `${act} ${act === 1 ? 'game' : 'games'} now`) : esp ? `${esp} ${esp === 1 ? L('mesa esperando', 'table waiting') : L('mesas esperando', 'tables waiting')}` : '';
      if (vv) { tarjetas[j.id].vivo.textContent = vv; tarjetas[j.id].vivo.style.display = ''; }
      for (const m of mias) curso.push({ j, m });
    });
    pintarMesas(mesasBox, JUEGOS_EN_RED, datos);
    if (!curso.length) return;
    curso.sort((a, z) => (z.m.teToca ? 1 : 0) - (a.m.teToca ? 1 : 0));
    const st = el('div', 'jg-bib-titulo'); st.append(L('Seguir jugando', 'Keep playing'), el('small', null, L('tus partidas en curso', 'your games in progress')));
    seguir.appendChild(st);
    const l = el('div', 'jg-seguir'); seguir.appendChild(l);
    for (const { j, m } of curso.slice(0, 6)) {
      const who = m.rival || m.invitado || { nombre: '?' };
      const espera = m.estado === 'esperando';
      // en las de varios (GlobalSiege) la mesa que espera muestra cuantos hay; en las de dos, quien falta
      const varios = espera && m.flexible && m.sentados > 0;
      const r = el('button', 'jg-fila jg-fila-tapa' + (m.teToca ? ' toca' : '')); r.type = 'button';
      const tx = el('div', 'jg-ftexto');
      const que = espera ? (varios ? L(`${m.sentados} en la mesa, entran hasta ${m.total}`, `${m.sentados} at the table, room for ${m.total}`) : L(`armada ${haceCuanto(m.ult)}`, `opened ${haceCuanto(m.ult)}`)) : m.estado === 'jugando' && m.ult ? L(`última jugada ${haceCuanto(m.ult)}`, `last move ${haceCuanto(m.ult)}`) : '';
      const meta = el('div', 'jg-fmeta', nombreMesa(j, m)); if (que) meta.append(' · ', el('i', null, que));
      tx.append(el('div', 'jg-fnombre', espera ? (m.invitado ? L(`Esperando a ${m.invitado.nombre}`, `Waiting for ${m.invitado.nombre}`) : varios ? L('Esperando gente', 'Waiting for players') : L('Esperando rival', 'Waiting for an opponent')) : `vs ${who.nombre}`), meta);
      r.append(tapaChica(j, varios ? String(m.sentados) : espera && !m.invitado ? null : who), tx);
      r.appendChild(m.teToca ? el('span', 'jg-chip amarillo', L('Te toca', 'Your turn')) : el('span', 'jg-chip', L('Abrir', 'Open')));
      r.addEventListener('click', () => go(j.mesa || 'mesa', m.id));
      l.appendChild(r);
    }
  }
  // Las mesas que esperan rival en cualquier juego, como "Esperando rival" de El club hoy: primero los
  // desafios para vos. Tocar una entra a jugar (truco y ajedrez) o abre la sala de ese juego.
  function pintarMesas(box, JUEGOS_EN_RED, datos) {
    const lista = [];
    JUEGOS_EN_RED.forEach((j, i) => { const d = datos[i]; if (d && !d.error) for (const a of d.abiertas || []) lista.push({ j, a }); });
    lista.sort((x, y) => (y.a.paraVos ? 1 : 0) - (x.a.paraVos ? 1 : 0));
    const mt = el('div', 'jg-bib-titulo'); mt.append(L('Mesas esperando rival', 'Tables waiting for an opponent'), el('small', null, L('de todos los juegos', 'from all the games')));
    box.appendChild(mt);
    if (!lista.length) { box.appendChild(el('div', 'jg-vacio jg-mesas-vacio', L('Ninguna mesa esperando ahora. Elegí un juego abajo y armá una partida.', 'No tables waiting right now. Choose a game below and start one.'))); return; }
    const l = el('div', 'jg-seguir'); box.appendChild(l);
    for (const { j, a } of lista.slice(0, 8)) {
      const quien = a.creador || { nombre: '?' };
      const r = el('button', 'jg-fila jg-fila-tapa' + (a.paraVos ? ' toca' : '')); r.type = 'button';
      const tx = el('div', 'jg-ftexto');
      const meta = el('div', 'jg-fmeta');
      if (a.enLinea) { const p = el('span', 'jg-enlinea'); p.title = L('Conectado ahora', 'Online now'); meta.appendChild(p); }
      meta.append(nombreMesa(j, a));
      if (a.creado) meta.append(' · ', el('i', null, L(`armada ${haceCuanto(a.creado)}`, `opened ${haceCuanto(a.creado)}`)));
      tx.append(el('div', 'jg-fnombre', a.paraVos ? L(`${quien.nombre} te desafía`, `${quien.nombre} challenges you`) : quien.nombre), meta);
      r.append(tapaChica(j, quien), tx, el('span', 'jg-chip ' + (a.paraVos ? 'amarillo' : 'azul'), L('Jugar', 'Play')));
      r.addEventListener('click', () => {
        if (j.cliente.tipo === 'ventana' && j.mesa) { stack = []; go(j.mesa, a.id); }
        else if (j.lista === 'unirse' && j.eventos.unirse) unirseA(j, a.id);
        else go('inicio', j.id);
      });
      l.appendChild(r);
    }
    if (lista.length > 8) box.appendChild(el('div', 'jg-fmeta jg-mesas-mas', L(`y ${lista.length - 8} más: entrá a cada juego para verlas`, `and ${lista.length - 8} more: open each game to see them`)));
  }
  // ── Los juegos en ventana (WORGS, BACITY, Curveball...): un iframe del mismo origen, con su ficha ──
  // Su CSS y su JS no se mezclan con el chat. La ficha dice la direccion de su pagina, que puede pedir (microfono para
  // las voces de WORGS o el chat por cercania de BACITY, mando, pantalla completa), si toma el teclado al abrir y su
  // evento "salir" (Curveball: que el servidor deje de mandar la partida al dejar la mesa). Los eventos de adentro no
  // llegan al chat, asi que se le avisa al tiempo de uso (uso.js) para que cuente mientras se juega.
  const ventanas = new Map(); // id del juego -> su iframe (el ultimo que se abrio)
  // El juego en ventana puede pedir volver a CV Chat (su menú propio, "Salir del juego").
  // Se comprueba que el mensaje venga del iframe del juego y no de cualquier página.
  window.addEventListener('message', (e) => {
    if (!e.data || e.data.cv !== 'salir-juego') return;
    for (const f of ventanas.values()) {
      if (f && f.isConnected && f.contentWindow === e.source) { salirDelJuego(); return; }
    }
  });
  let ventanaSalir = null;    // { evento, id }: lo que hay que avisarle al servidor al dejar la ventana
  function soltarVentana() {
    const v = ventanaSalir; ventanaSalir = null;
    if (!v) return;
    try { const a = app(); if (a && a.socket) a.socket.emit(v.evento, { id: v.id }); } catch { /* sin socket */ }
  }
  // WORGS: el modo que se esta jugando (para el tiempo de uso: "WORGS: Shoppa" o "WORGS: Normal")
  const usoWorgs = () => { try { const f = ventanas.get('shoppa'), w = f && f.isConnected && f.contentWindow; return w && w.worgsModo && w.worgsModo() === 'normal' ? 'worgsnormal' : 'shoppa'; } catch { return 'shoppa'; } };
  function ventana(j, mesa) {
    const c = j.cliente;
    // (sin el boton de abrir el juego en el navegador con su direccion propia: el dueño no quiere "Abrir en el navegador" en
    // ningun lado, 5/12/2026; el enlace del juego se sigue copiando)
    const enlaceJ = botonEnlace('/app?juegos=' + ((j.enlace && j.enlace.param) || j.id), j.nombre + ' · ' + CV_APP);
    page.appendChild(head(j.nombre, enlaceJ));
    const b = el('div', c.clase), marco = el('div', c.clase + '-marco'), ifr = el('iframe', c.clase + '-iframe');
    ifr.src = c.url + '?v=' + (j.version || 1) + (mesa ? '&mesa=' + encodeURIComponent(mesa) : '');
    ventanas.set(j.id, ifr);
    if (mesa && j.eventos && j.eventos.salir) ventanaSalir = { evento: j.eventos.salir, id: mesa };
    ifr.title = j.nombre; ifr.allow = (c.permisos || []).join('; '); ifr.setAttribute('allowfullscreen', ''); ifr.loading = 'eager';
    let ultimo = 0;
    const marcar = () => { const t = Date.now(); if (t - ultimo < 2000) return; ultimo = t; try { window.__puenteUsoActivo && window.__puenteUsoActivo(); } catch { /* sin uso */ } };
    ifr.addEventListener('load', () => { if (oculto) { try { ifr.contentWindow.postMessage({ puente: 'segundo-plano', oculto: true }, location.origin); } catch { /* otro origen */ } } /* (si se recarga estando en segundo plano, que lo sepa) */ try { const w = ifr.contentWindow; for (const ev of ['pointerdown', 'pointermove', 'keydown', 'touchstart']) w.addEventListener(ev, marcar, { passive: true, capture: true }); if (c.foco) w.focus(); } catch { /* otro origen */ } });
    marco.appendChild(ifr); b.appendChild(marco); page.appendChild(b);
  }
  // El torneo del fin de semana (torneo.js; desde el 19/12/2026 dura el sabado y el domingo): en la biblioteca, arriba de
  // las mesas. Anotarse (hasta el final) y borrarse (antes de jugar una partida que cuente), la tabla mientras se juega y
  // el podio despues (hasta el lunes a las 12, cuando abre el de la semana que viene)
  function pintarTorneo(box) {
    let tok = ''; try { tok = localStorage.getItem('haven_token') || ''; } catch { /* sin almacenamiento */ }
    const pedir = (p, post) => fetch('/puente/api/torneo' + p, { method: post ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store' })
      .then((r) => r.json().catch(() => null).then((d) => (r.ok && d ? d : { error: (d && d.error) || L('No se pudo. Probá de nuevo.', "That didn't work. Try again.") })));
    const mon = (n) => '🪙 ' + Number(n || 0).toLocaleString(L('es-AR', 'en-GB'));
    const plural = (n, s) => `${n} ${s}${n === 1 ? '' : 's'}`;
    // Quienes estan anotados (el dueño eligio esta forma el 5/12/2026): las caras y los nombres en una linea y, tocandola,
    // la lista completa
    const cara = (p) => {
      const c = el('span', 'jg-torneo-cara'); c.title = p.nombre;
      const letra = () => { c.textContent = String(p.nombre || '?').charAt(0).toUpperCase(); };
      if (p.foto) { const i = el('img'); i.src = p.foto; i.alt = ''; i.loading = 'lazy'; i.onerror = () => { i.remove(); letra(); }; c.appendChild(i); } else letra();
      return c;
    };
    const verAnotados = (l) => {
      const fondo = el('div', 'jg-aviso-fondo');
      const box = el('div', 'jg-aviso jg-anotados'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
      box.appendChild(el('div', 'jg-aviso-t', L(`Anotados al torneo (${l.length})`, `Signed up for the tournament (${l.length})`)));
      const lista = el('div', 'jg-anotados-lista');
      for (const p of l) { const f = el('div', 'jg-anotados-fila' + (p.yo ? ' yo' : '')); f.append(cara(p), el('span', 'jg-anotados-n', p.nombre + (p.yo ? L(' (vos)', ' (you)') : ''))); lista.appendChild(f); }
      box.appendChild(lista);
      const acc = el('div', 'jg-aviso-acc'); const listo = el('button', 'jg-btn', L('Cerrar', 'Close')); listo.type = 'button'; acc.appendChild(listo); box.appendChild(acc);
      fondo.appendChild(box);
      const fin = () => { document.removeEventListener('keydown', kd, true); fondo.remove(); };
      const kd = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(); } };
      document.addEventListener('keydown', kd, true);
      listo.addEventListener('click', fin);
      fondo.addEventListener('click', (e) => { if (e.target === fondo) fin(); });
      (page || document.body).appendChild(fondo);
      listo.focus();
    };
    const anotadosFila = (t) => {
      const l = Array.isArray(t.lista) ? t.lista : [];
      if (!l.length) return null;
      const fila = el('button', 'jg-torneo-caras'); fila.type = 'button'; fila.title = L('Ver quiénes están anotados', "See who's signed up");
      const fotos = el('span', 'jg-torneo-fotos');
      for (const p of l.slice(0, 8)) fotos.appendChild(cara(p));
      // "Banpan, MEGA MONO y CAPITAN CORMI", "Vos, Banpan y 3 más"
      const otros = l.filter((p) => !p.yo), partes = [];
      if (l.some((p) => p.yo)) partes.push(document.createTextNode(L('Vos', 'You')));
      for (const p of otros.slice(0, 3)) partes.push(el('b', '', p.nombre));
      if (otros.length > 3) partes.push(document.createTextNode(L(`${otros.length - 3} más`, `${otros.length - 3} more`)));
      const txt = el('span', 'jg-torneo-nombres');
      partes.forEach((n, i) => { if (i > 0) txt.append(i === partes.length - 1 ? L(' y ', ' and ') : ', '); txt.append(n); });
      fila.append(fotos, txt, el('span', 'jg-torneo-ver', L('Ver anotados', 'See the list')));
      fila.addEventListener('click', () => verAnotados(l));
      return fila;
    };
    // Compartir el torneo (el dueño, 5/12/2026: "deberia ser facil de encontrar"): la pagina de la web del juego de esa
    // semana, con la tarjeta grande para X y WhatsApp (circulovicioso.club/torneo-truco o /torneo-pool, sin fecha: el
    // mismo enlace sirve todas las semanas de ese juego). En el celu, el menu de compartir del telefono; en la PC, copia
    // el enlace
    const compartir = (t) => {
      const b = el('button', 'jg-torneo-btn suave jg-torneo-compartir'); b.type = 'button';
      b.innerHTML = svg(I.compartir, 18); b.appendChild(document.createTextNode(L('Compartir', 'Share')));
      b.addEventListener('click', () => {
        const url = 'https://' + location.hostname.replace(/^chat\./, '') + '/torneo-' + t.juego;
        if (navigator.share && mobile()) {
          navigator.share({ title: L(`Torneo de ${t.nombre}`, `${t.nombre} tournament`), text: L(`Torneo de ${t.nombre} en CV Juegos: el sábado ${t.fecha} y el domingo ${t.domingo}, a la hora que quieras. Anotate y jugá por el pozo.`, `${t.nombre} tournament on CV Juegos: Saturday ${t.fecha} and Sunday ${t.domingo}, whenever you like. Sign up and play for the pot.`), url }).catch(() => {});
          return;
        }
        const listo = () => toast(L('Copiamos el enlace del torneo: pegalo en X, WhatsApp o donde quieras', 'We copied the tournament link: paste it on X, WhatsApp or anywhere you like'), 'success');
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(listo, () => cvCopiarAMano(url));
        else cvCopiarAMano(url);
      });
      return b;
    };
    // "Tu fixture" mientras se juega (el dueño, 5/12/2026: no se entendia como jugar el torneo; torneo.js fixture): cada uno
    // de los otros anotados con su estado, cuantas jugaron entre los dos que cuentan, y Desafiar (arma la mesa de desafio
    // y la abre), Entrar (si te desafio) o Ir a la mesa (si ya lo desafiaste)
    const JUEGO_T = { truco: { vista: 'mesa', crear: { puntos: 15, flor: false, libre: false } }, pool: { vista: 'plMesa', crear: {} } };
    const fixtureDe = (t, boton) => {
      const w = el('div', 'jg-fixture'), cfg = JUEGO_T[t.juego] || null;
      w.appendChild(el('div', 'jg-fixture-t', L('Tu fixture', 'Your fixtures')));
      if (!t.fixture.length) { w.appendChild(el('div', 'jg-torneo-s', L('Todavía no hay otros anotados.', 'Nobody else has signed up yet.'))); return w; }
      for (const p of t.fixture) {
        const r = el('div', 'jg-fixture-fila'), mid = el('div', 'jg-fixture-mid');
        const lleno = p.jugadas >= t.porPareja;
        const est = lleno ? L(`✓ ya jugaron las ${t.porPareja}`, `✓ all ${t.porPareja} played`) : L(`${p.teDesafio ? 'te desafió' : p.tuDesafio ? 'lo desafiaste' : p.jugando ? 'jugando ahora' : p.enLinea ? 'en línea' : 'desconectado'} · ${p.jugadas} de ${t.porPareja}`, `${p.teDesafio ? 'challenged you' : p.tuDesafio ? 'you challenged them' : p.jugando ? 'playing now' : p.enLinea ? 'online' : 'offline'} · ${p.jugadas} of ${t.porPareja}`);
        const sub = el('div', 'jg-fixture-s');
        sub.append(el('span', 'jg-fixture-punto' + (p.jugando ? ' jugando' : p.enLinea || p.teDesafio ? ' en-linea' : '')), el('span', 'jg-fixture-est', est));
        mid.append(el('div', 'jg-fixture-n', p.nombre), sub);
        r.append(cara(p), mid);
        if (cfg && !lleno) {
          if (p.teDesafio) r.appendChild(boton(L('Entrar', 'Join'), 'rosa', (b) => {
            b.disabled = true;
            emit(t.juego + ':unirse', { id: p.teDesafio }).then((d) => { b.disabled = false; if (d && d.error) { toast(d.error, 'error'); return; } go(cfg.vista, p.teDesafio); });
          }));
          else if (p.tuDesafio) r.appendChild(boton(L('Ir a la mesa', 'Go to the table'), 'suave', () => go(cfg.vista, p.tuDesafio)));
          else if (!p.jugando) r.appendChild(boton(L('Desafiar', 'Challenge'), '', (b) => {
            b.disabled = true;
            emit(t.juego + ':crear', { ...cfg.crear, modo: 'desafio', rival: p.uid, amistosa: false }).then((d) => {
              b.disabled = false;
              if (!d || d.error || !d.id) { toast((d && d.error) || L('No se pudo. Probá de nuevo.', "That didn't work. Try again."), 'error'); return; }
              toast(L(`Desafiaste a ${p.nombre}: en su torneo le aparece Entrar`, `You challenged ${p.nombre}: a Join button shows up in their tournament`), 'success');
              go(cfg.vista, d.id);
            });
          }));
        }
        w.appendChild(r);
      }
      return w;
    };
    // La tabla en vivo con todos los anotados (los que todavia no jugaron, en 0)
    const tablaVivo = (t) => {
      const w = el('div', 'jg-fixture');
      w.appendChild(el('div', 'jg-fixture-t', L('Tabla en vivo', 'Live standings')));
      const filas = (t.tabla || []).map((x) => ({ ...x }));
      for (const p of t.lista || []) if (!filas.some((x) => x.uid === p.uid)) filas.push({ uid: p.uid, nombre: p.nombre, ganadas: 0, perdidas: 0, yo: p.yo });
      const ol = el('ol', 'jg-torneo-tabla');
      for (const x of filas) ol.appendChild(el('li', x.yo ? 'yo' : '', `${x.yo ? L('Vos', 'You') : x.nombre} · ${plural(x.ganadas, L('ganada', 'win'))}, ${plural(x.perdidas, L('perdida', 'defeat'))}`));
      w.appendChild(ol);
      return w;
    };
    const pintar = (t) => {
      box.textContent = '';
      if (!t || t.error) return;
      const c = el('div', 'jg-torneo'), tx = el('div', 'jg-torneo-tx');
      c.append(el('div', 'jg-torneo-ico', '🏆'), tx);
      const linea = (cls, s) => tx.appendChild(el('div', cls, s));
      const boton = (txt, cls, fn) => { const b = el('button', 'jg-torneo-btn' + (cls ? ' ' + cls : ''), txt); b.type = 'button'; b.addEventListener('click', () => fn(b)); return b; };
      // Anotarme (se puede hasta que termina) o Borrarme (antes de jugar una partida que cuente), y Compartir
      const acciones = () => {
        const acc = el('div', 'jg-torneo-acc');
        if (t.yo) {
          acc.appendChild(el('span', 'jg-torneo-ok', L('✓ Estás anotado', "✓ You're signed up")));
          if (t.puedeBorrarse !== false) acc.appendChild(boton(L('Borrarme', 'Withdraw'), 'suave', (b) => {
            b.disabled = true;
            pedir('/borrarme', true).then((d) => { if (d.error) { toast(d.error, 'error'); b.disabled = false; return; } toast(L('Te borraste del torneo: se te devolvieron las CV Coins', 'You withdrew from the tournament: your CV Coins were refunded'), 'success'); pintar(d); });
          }));
        } else if (t.puedeAnotarse !== false) acc.append(boton(L(`Anotarme (${mon(t.precio)})`, `Sign up (${mon(t.precio)})`), '', (b) => {
          b.disabled = true;
          pedir('/anotarme', true).then((d) => { if (d.error) { toast(d.error, 'error'); b.disabled = false; return; } toast(L('¡Listo! Estás anotado en el torneo', "Done! You're signed up for the tournament"), 'success'); pintar(d); });
        }));
        if (t.juego === 'truco' || t.juego === 'pool') acc.appendChild(compartir(t));
        tx.appendChild(acc);
      };
      const dias = t.domingo ? L(`${t.fecha} y ${t.domingo}`, `${t.fecha} and ${t.domingo}`) : t.fecha;
      if (t.fase === 'inscripcion') {
        linea('jg-torneo-t', L(`Torneo del fin de semana: ${t.nombre}`, `Weekend tournament: ${t.nombre}`));
        linea('jg-torneo-s', L(`Sábado ${t.fecha} y domingo ${t.domingo} · ${plural(t.anotados, 'anotado')} · pozo ${mon(t.pozo)}`, `Saturday ${t.fecha} and Sunday ${t.domingo} · ${plural(t.anotados, 'player')} · pot ${mon(t.pozo)}`));
        const af = anotadosFila(t); if (af) tx.appendChild(af);
        linea('jg-torneo-s', L(`Se juega a la hora que quieras, hasta el domingo a las 23. Gana el que más partidas les gane a otros anotados (cuentan hasta ${t.porPareja} por pareja). Premios: ${mon(t.premios[0])} más el pozo, ${mon(t.premios[1])} y ${mon(t.premios[2])}.`, `Play whenever you like, until Sunday at 23:00 (Argentina time). The winner is whoever beats the other players the most times (up to ${t.porPareja} games per pair count). Prizes: ${mon(t.premios[0])} plus the pot, ${mon(t.premios[1])} and ${mon(t.premios[2])}.`));
        acciones();
      } else if (t.fase === 'jugando') {
        linea('jg-torneo-t', L(`Torneo de ${t.nombre}: se juega hasta el domingo a las 23`, `${t.nombre} tournament: open until Sunday at 23:00 (Argentina time)`));
        linea('jg-torneo-s', t.yo ? L(`Jugá contra los otros anotados cuando quieras: cada partida que les ganás suma 1 (con cada uno cuentan hasta ${t.porPareja}). Valen las que empiezan antes del domingo a las 23.`, `Play against the others who signed up whenever you like: each win counts as 1 (up to ${t.porPareja} games with each person). Games that start before Sunday at 23:00 (Argentina time) count.`) : L(`Van ${plural(t.anotados, 'anotado')} y el pozo es de ${mon(t.pozo)}.${t.puedeAnotarse ? ' Todavía te podés anotar: cuentan las partidas que juegues desde que te anotás.' : ''}`, `${plural(t.anotados, 'player')} so far, and the pot is ${mon(t.pozo)}.${t.puedeAnotarse ? ' You can still sign up: the games you play from then on count.' : ''}`));
        if (t.yo && Array.isArray(t.fixture)) tx.appendChild(fixtureDe(t, boton));
        else { const af = anotadosFila(t); if (af) tx.appendChild(af); }
        tx.appendChild(tablaVivo(t));
        // (anotarse sigue abierto mientras se juega; borrarse, solo antes de jugar una partida que cuente)
        if ((!t.yo && t.puedeAnotarse) || (t.yo && t.puedeBorrarse)) acciones();
        // (mientras se juega, se pone al dia sola: quien esta jugando, los desafios y la tabla. Con Juegos escondido o la
        // pestaña en segundo plano no pregunta: el torneo dura todo el fin de semana)
        clearTimeout(box.__refresco);
        const refrescar = () => {
          if (!box.isConnected) return;
          if (document.hidden || !box.offsetParent) { box.__refresco = setTimeout(refrescar, 15000); return; }
          pedir('').then((d) => { if (!box.isConnected) return; if (d && !d.error) pintar(d); else box.__refresco = setTimeout(refrescar, 15000); }).catch(() => { box.__refresco = setTimeout(refrescar, 15000); });
        };
        box.__refresco = setTimeout(refrescar, 15000);
      } else if (t.fase === 'pagado' && t.podio) {
        linea('jg-torneo-t', L(`Torneo de ${t.nombre} del ${dias}`, `${t.nombre} tournament of ${dias}`));
        linea('jg-torneo-s', t.podio.map((x, i) => `${['🥇', '🥈', '🥉'][i]} ${x.nombre} (${mon(x.premio)})`).join(' · '));
        linea('jg-torneo-s', L(`El fin de semana que viene: ${t.proximo}.`, `Next weekend: ${t.proximo}.`));
      } else if (t.fase === 'cancelado') {
        linea('jg-torneo-t', L(`El torneo del ${dias} no se jugó`, `The tournament of ${dias} wasn't played`));
        linea('jg-torneo-s', L(`Se devolvieron las inscripciones. El fin de semana que viene: ${t.proximo}.`, `The entry fees were refunded. Next weekend: ${t.proximo}.`));
      } else return;
      box.appendChild(c);
    };
    pedir('').then(pintar).catch(() => { /* sin torneo: no se muestra */ });
  }
  async function inicio(which) {
    // un juego con ficha: su sala (los de pantalla) o su ventana (la pila queda en la vista del juego, para que el
    // tiempo de uso diga "shoppa" y no "juegos"); si no, la biblioteca
    const fj = which ? (await fichas().catch(() => [])).find((j) => j.id === which) : null;
    if (fj && !page) return;
    // quien entro como invitado, a un juego que es solo con cuenta: se le dice y se lo invita a crearla. Lo dice la
    // ficha ("invitados"); los "aparte" lo confirman en su "inicio" (asi uno que si deja jugar sin cuenta, como Capa 2,
    // no se le cierra mientras su ficha no lo diga; y si no contesta, se abre y el juego dice lo suyo)
    if (fj && !fj.invitados && esInvitado()) {
      let solo = true;
      if (fj.tarjeta.aparte && fj.eventos.inicio) {
        const top = stack[stack.length - 1];
        const d = await emit(fj.eventos.inicio).catch(() => null);
        if (!page || stack[stack.length - 1] !== top) return;
        solo = !!(d && d.error && !/conexi|contest|connection|answer/i.test(d.error));
      }
      if (solo) return soloUsuarios(fj);
    }
    if (fj && fj.cliente.tipo === 'ventana') { const v = Object.keys(fj.vistas)[0]; if (stack.length) stack[stack.length - 1] = [v]; return abrirJuego(fj.id, v); }
    if (fj) return abrirJuego(which, 'inicio');
    if (!page) return;
    return biblioteca();
  }

  // ── La mesa ──
  // El boton de arriba a la derecha en una mesa: dice lo que hace segun el momento
  function botonSalir(b, s) {
    if (!b) return;
    // ("Abandonar" a secas: mas corto, el dueño 5/12/2026)
    const t = s.estado === 'esperando' && s.soyCreador ? L('Cancelar partida', 'Cancel game') : s.estado === 'jugando' && s.soyJugador ? L('Abandonar', 'Forfeit') : L('Copiar enlace', 'Copy link');
    b.textContent = t; b.style.visibility = '';
    b.classList.toggle('jg-peligro', t !== 'Copiar enlace');
  }
  // Un aviso dentro de CV Chat, en vez del cartel del navegador. Devuelve true si se acepta
  function confirmar(titulo, texto, si, no) {
    return new Promise((res) => {
      const fondo = el('div', 'jg-aviso-fondo');
      const box = el('div', 'jg-aviso'); box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-modal', 'true');
      const acc = el('div', 'jg-aviso-acc');
      const bNo = el('button', 'jg-btn', no || L('Cancelar', 'Cancel')); bNo.type = 'button';
      const bSi = el('button', 'jg-btn jg-peligro', si || L('Aceptar', 'Accept')); bSi.type = 'button';
      acc.append(bNo, bSi);
      box.append(el('div', 'jg-aviso-t', titulo), el('div', 'jg-aviso-s', texto), acc);
      fondo.appendChild(box);
      const fin = (v) => { document.removeEventListener('keydown', kd, true); fondo.remove(); res(v); };
      const kd = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(false); } };
      document.addEventListener('keydown', kd, true);
      bNo.addEventListener('click', () => fin(false));
      bSi.addEventListener('click', () => fin(true));
      fondo.addEventListener('click', (e) => { if (e.target === fondo) fin(false); });
      (page || document.body).appendChild(fondo);
      bNo.focus();
    });
  }
  // Quien entro como invitado (jugar sin cuenta, login.js)
  function esInvitado() { return !!(window.app && window.app.user && window.app.user.isGuest); }
  // El cartel de una tapa que es solo con cuenta (para el invitado)
  function soloEnTapa(vivo) { vivo.textContent = L('Solo usuarios', 'Members only'); vivo.classList.add('solo'); vivo.style.display = ''; }
  // Un juego que es solo con cuenta, para quien entro como invitado: su tapa, que es solo para usuarios y la invitacion
  // a crear la cuenta o a entrar con la suya. La temporal se borra al salir (como en ctaInvitado); al entrar, la
  // cuenta unica (puente_volver) lo trae de vuelta a este juego
  function soloUsuarios(j) {
    page.appendChild(head(j.nombre));
    const w = el('div', 'jg-cuerpo jg-solo');
    const hero = el('div', 'jg-hero jg-solo-hero');
    const img = el('img', 'jg-solo-tapa'); img.alt = ''; img.draggable = false;
    img.src = (j.enlace && j.enlace.imagen) || j.tapa || '';
    img.addEventListener('error', () => img.remove());
    if (img.src) hero.appendChild(img);
    hero.append(el('div', 'jg-hero-t', L(j.nombre + ' es solo para usuarios', `${j.nombre} is for members only`)),
      el('div', 'jg-hero-s', L('Para entrar necesitás tu cuenta. Es gratis: con ella quedan tus partidas y el ranking, y entrás al chat del club, al foro y al Marketplace.', "You need an account to play. It's free: it keeps your games and your ranking, and gets you into the club chat, the forum and the Marketplace.")));
    const volver = location.origin + '/app?juegos=' + encodeURIComponent((j.enlace && j.enlace.param) || j.id);
    const ir = (registro) => {
      try { ['haven_token', 'haven_user'].forEach(k => localStorage.removeItem(k)); sessionStorage.removeItem('puente_jugar'); } catch { /* sin almacenamiento */ }
      location.href = '/?' + (registro ? 'registro=1&' : '') + 'volver=' + encodeURIComponent(volver);
    };
    const acts = el('div', 'jg-acciones');
    const c = el('button', 'jg-btn jg-primario', L('Crear mi cuenta gratis', 'Create my free account')); c.type = 'button';
    // (quedarse con su nombre: despues de crear la cuenta vuelve aca y ya entra)
    c.addEventListener('click', () => { if (window.puenteInvitado) cuentaDeInvitado(); else ir(true); });
    const y = el('button', 'jg-btn', L('Ya tengo cuenta', 'I already have an account')); y.type = 'button';
    y.addEventListener('click', () => ir(false));
    acts.append(c, y);
    hero.appendChild(acts);
    const otro = el('button', 'jg-btn jg-suave jg-ancho', L('← Elegir otro juego', '← Choose another game')); otro.type = 'button';
    otro.addEventListener('click', back);
    w.append(hero, otro);
    page.appendChild(w);
  }
  // Al terminar una partida, quien jugo sin cuenta (invitado, login.js): la invitacion a hacerse la cuenta.
  // La temporal se borra al salir, asi que se sale de esa y se va a crear la nueva (truco, ajedrez)
  function ctaInvitado(w, acts) {
    if (!(window.app && window.app.user && window.app.user.isGuest)) return;
    w.appendChild(el('div', 'jg-hero-s', L('Jugaste como invitado. Con tu cuenta (gratis) quedan tus partidas y el ranking, y entrás al chat del club.', 'You played as a guest. A free account keeps your games and your ranking, and gets you into the club chat.')));
    const c = el('button', 'jg-btn jg-primario', L('Crear mi cuenta', 'Create my account')); c.type = 'button';
    c.addEventListener('click', cuentaDeInvitado);
    acts.insertBefore(c, acts.firstChild);
  }
  // "Crear mi cuenta" del invitado: quedarse con su nombre, sin salir de donde esta (window.puenteInvitado, el bloque del
  // invitado). Si no esta, como antes: sale de la cuenta temporal (se borra) y va a crear la suya
  function cuentaDeInvitado() {
    if (window.puenteInvitado && typeof window.puenteInvitado.crearCuenta === 'function') { window.puenteInvitado.crearCuenta(); return; }
    try { ['haven_token', 'haven_user'].forEach(k => localStorage.removeItem(k)); ['puente_jugar', 'puente_inv'].forEach(k => sessionStorage.removeItem(k)); } catch { /* sin almacenamiento */ }
    location.href = '/?registro=1';
  }
  // En la sala de un juego, para el invitado: en lugar de "Tu récord" (siempre en 0: sus partidas no se guardan), la
  // invitacion a quedarse con su nombre. La usa cada juego (A.notaInvitado) donde pone el récord
  function notaInvitado(box) {
    box.appendChild(el('div', 'jg-sub', L('Tu récord', 'Your record')));
    const w = el('div', 'jg-invitado-nota');
    w.append(el('div', 'jg-invitado-nota-t', L('Estás jugando como invitado', "You're playing as a guest")),
      el('div', 'jg-invitado-nota-s', L('Tus partidas no quedan guardadas ni suman al ranking. Con tu cuenta (gratis), sí: quedate con tu nombre y seguí jugando donde estás.', "Your games aren't saved and don't count for the ranking. With a free account they do: keep your name and carry on playing where you are.")));
    const b = el('button', 'jg-btn jg-primario', L('Crear mi cuenta', 'Create my account')); b.type = 'button';
    b.addEventListener('click', cuentaDeInvitado);
    w.appendChild(b);
    box.appendChild(w);
  }
  // "Compartir" para la mesa que espera rival, junto a "Copiar enlace": en el celular abre WhatsApp y los demas (el menu
  // del telefono). En la computadora no hace falta (null). La usa cada juego (A.botonCompartir)
  function botonCompartir(url, titulo, texto) {
    if (!navigator.share || !mobile()) return null;
    const b = el('button', 'jg-btn', L('Compartir', 'Share')); b.type = 'button';
    b.addEventListener('click', () => { navigator.share({ title: titulo || CV_APP, text: texto || '', url }).catch(() => { /* lo cerro */ }); });
    return b;
  }
  // ── Ajedrez (ajedrez.js) ──
  // La sala como las otras; la mesa: el tablero (de tu lado tus piezas), arriba el rival y abajo
  // vos, con las piezas comidas y el reloj; al costado las jugadas, las tablas y el final.
  // Se juega tocando la pieza y despues la casilla, o arrastrandola.
  // Las piezas, dibujadas aca (estilo clasico): blancas de relleno claro y borde oscuro, negras al reves
  const AJ_BASE = '<path d="M10 39.5h25v-3.5H10z"/>';
  const AJ_DIBUJO = {
    p: '<path d="M22.5 8.5a4.6 4.6 0 0 0-3.7 7.3c-2 1.2-3.3 3.3-3.3 5.7 0 2.1.9 3.9 2.4 5.1-3.3 1.4-7.4 5.4-7.4 12.9h24c0-7.5-4.1-11.5-7.4-12.9a6.6 6.6 0 0 0 2.4-5.1c0-2.4-1.3-4.5-3.3-5.7a4.6 4.6 0 0 0-3.7-7.3z"/>',
    r: '<path d="M9.5 39.5h26v-3.5h-26zM12.5 36v-4h20v4zM14 32l1-3h15l1 3z"/><path d="M15 29V17h15v12z"/><path d="M15 17l-3.5-3h22L30 17zM11.5 14V8.5h4.25v2.5h4V8.5h5.5v2.5h4V8.5h4.25V14z"/>',
    n: '<path d="M13.5 36c.4-5.8 3.6-9.2 7.6-12.4-2.5.7-4.6 1.8-7 2.6-2.3.8-4.6-.4-4.6-2.9 0-2.5 3-5.6 6-8.6.9-.9 1.3-2.2 1.3-3.6l.4-3.3 2.4 2.7c.7-.6 1.5-1 2.3-1.3l.6-2.6 1.9 2.4C33 9.6 35.8 18 35.2 36z"/>',
    b: '<path d="M14.5 36h16c-.6-2-1.6-3.5-3-4.5h-10c-1.4 1-2.4 2.5-3 4.5z"/><path d="M22.5 10.3c-5 3.6-8.2 8-8.2 12.3 0 3.7 2 6.5 3.7 8h9c1.7-1.5 3.7-4.3 3.7-8 0-4.3-3.2-8.7-8.2-12.3z"/><circle cx="22.5" cy="7.6" r="2.4"/>',
    q: '<path d="M11.5 36h22c0-2.8-1-5-2.6-6.4L34.4 16l-6.3 8.6-1.6-11.5-4 11.2-4-11.2-1.6 11.5-6.3-8.6 3.5 13.6c-1.6 1.4-2.6 3.6-2.6 6.4z"/><circle cx="10.5" cy="14.6" r="2.3"/><circle cx="16.8" cy="11.4" r="2.3"/><circle cx="22.5" cy="10.4" r="2.3"/><circle cx="28.2" cy="11.4" r="2.3"/><circle cx="34.5" cy="14.6" r="2.3"/>',
    k: '<path d="M12 36h21c0-3.3-1.4-5.4-2.8-6.8 2.6-1.9 4.6-4.4 4.6-7.6 0-3.4-2.8-5.6-6-5.6-2.7 0-4.8 1.6-6.3 3.7-1.5-2.1-3.6-3.7-6.3-3.7-3.2 0-6 2.2-6 5.6 0 3.2 2 5.7 4.6 7.6-1.4 1.4-2.8 3.5-2.8 6.8z"/><path d="M21.2 5.5h2.6v3.2H27v2.6h-3.2v5.6h-2.6v-5.6H18V8.7h3.2z"/>',
  };
  // detalles (lineas del otro color) para que se lean las formas
  const AJ_DETALLE = {
    p: '',
    r: '<path d="M12.5 32h20M15 29h15M15 17h15"/>',
    n: '<path d="M17.2 17.6h.01M24 12.7c3.3 2 5.8 6.2 6.6 12.3M10.6 24.2l.8-.6"/>',
    b: '<path d="M17.5 31.5h10M20.3 17.5h4.4M22.5 15.3v4.4"/>',
    q: '<path d="M14 29.6h17"/>',
    k: '<path d="M22.5 19.7v9.5M14.4 29.2h16.2"/>',
  };
  const ajPieza = (p) => {
    const blanca = p === p.toUpperCase(), t = p.toLowerCase();
    const relleno = blanca ? '#fdfdfd' : '#26272b', borde = blanca ? '#1b1c1f' : '#0b0b0d', det = blanca ? '#1b1c1f' : '#e9e9ec';
    return `<svg viewBox="0 0 45 45" aria-hidden="true"><g fill="${relleno}" stroke="${borde}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">${t === 'p' ? '' : AJ_BASE}${AJ_DIBUJO[t]}</g>`
      + (AJ_DETALLE[t] ? `<g fill="none" stroke="${det}" stroke-width="${t === 'n' ? 1.3 : 1.2}" stroke-linecap="round">${AJ_DETALLE[t]}${t === 'n' ? `<circle cx="17.4" cy="17.4" r="1.05" fill="${det}" stroke="none"/>` : ''}</g>` : '') + '</svg>';
  };
  const AJ_TAPA = () => `<div class="aj-tapa"><div class="aj-tapa-tab">${Array.from({ length: 16 }, (_, i) => `<span class="${(i + (i >> 2)) % 2 ? 'os' : 'cl'}"></span>`).join('')}</div><div class="aj-tapa-p">${ajPieza('n')}${ajPieza('K')}</div></div>`;
  // Su pantalla esta aparte (/puente/ajedrez/juego.js, con su propio repositorio): la carga abrirJuego, con su ficha.
  // Los dibujos de las piezas quedan aca: los usa la tapa de la biblioteca, y se le prestan al juego (ajPieza)

  // ── Icono y numerito ("te toca") ──
  function setBadge(n) {
    for (const x of document.querySelectorAll('.puente-jg-btn .puente-rail-badge')) { x.textContent = n ? String(n) : ''; x.style.display = n ? '' : 'none'; }
  }
  let badgeT = null;
  function refreshBadge() {
    // como mucho una vez cada 2 segundos: cada vez son 6 pedidos y el chat corta si llegan mas de 60 en 10 segundos
    // (jugando rapido, cada jugada pedia de nuevo y aparecia el cartel de demasiados pedidos)
    if (badgeT) return;
    badgeT = setTimeout(async () => {
      badgeT = null;
      // los juegos con mesas, segun su ficha (los que tienen "inicio" y "cambio"; BACITY no tiene mesas)
      const js = await fichas().catch(() => null);
      if (!js) return;
      const rs = await Promise.all(js.filter((j) => j.eventos && j.eventos.inicio && j.eventos.cambio).map((j) => emit(j.eventos.inicio)));
      // (sin contar la partida que esta abierta en la pantalla: ahi ya se esta jugando)
      const abierta = page && !oculto && stack.length ? String(stack[stack.length - 1][1] || '') : '';
      const cuenta = (r) => (r.error || !r.mias ? 0 : r.mias.filter(m => m.teToca && String(m.id) !== abierta).length);
      setBadge(rs.reduce((n, r) => n + cuenta(r), 0));
    }, 2000);
  }
  function addButtons() {
    const mk = (cls) => {
      const b = el('button', cls + ' puente-jg-btn'); b.type = 'button'; b.title = L('Juegos', 'Games'); b.setAttribute('aria-label', L('Juegos', 'Games'));
      // el icono propio del servidor (/puente/icono-juegos.webp, no va al repositorio); si no esta, el dibujo
      b.innerHTML = svg(I.cartas, 24);
      { const im = el('img', 'puente-ico-img'); im.alt = ''; im.draggable = false; im.addEventListener('load', () => { b.querySelector('svg')?.remove(); b.classList.add('con-icono'); b.prepend(im); }); im.src = '/puente/icono-juegos.webp?v=1'; }
      const badge = el('span', 'puente-rail-badge'); badge.style.display = 'none'; b.appendChild(badge);
      // (soltar el dedo despues de mantenerlo apretado no es un toque: cada toque nuevo empieza sin esa marca)
      let largo = null, porLargo = false, tocando = false;
      b.addEventListener('click', (e) => { e.stopPropagation(); if (porLargo) { porLargo = false; return; } if (page && !oculto) ocultar(); else if (page) mostrar(); else { stack = []; go('inicio'); } });
      // Con un juego abierto, mantener apretado (celular) o clic derecho (PC): volver a el o salir sin entrar. Sin
      // juego no pasa nada (y no sale el menu del navegador para la imagen del icono)
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); if (tocando) porLargo = true; if (!document.querySelector('.jg-menu-rapido')) menuJuego(b); });
      b.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') porLargo = false; });
      b.addEventListener('touchstart', () => {
        tocando = true; porLargo = false; clearTimeout(largo);
        largo = setTimeout(() => { porLargo = true; if (!document.querySelector('.jg-menu-rapido')) menuJuego(b); }, 550);
      }, { passive: true });
      b.addEventListener('touchmove', () => clearTimeout(largo), { passive: true });
      for (const ev of ['touchend', 'touchcancel']) b.addEventListener(ev, () => { clearTimeout(largo); setTimeout(() => { tocando = false; }, 0); }, { passive: true });
      b.style.webkitTouchCallout = 'none'; b.style.webkitUserSelect = 'none'; b.style.userSelect = 'none';
      return b;
    };
    const after = (sel, fallback) => document.querySelector(sel) || document.querySelector(fallback);
    const m1 = after('#puente-rail .puente-mk-btn', '#puente-rail .puente-rail-server');
    if (m1 && !document.querySelector('#puente-rail .puente-jg-btn')) m1.after(mk('puente-rail-btn'));
    const m2 = after('#server-bar .puente-mk-btn', '#server-bar #home-server');
    if (m2 && !document.querySelector('#server-bar .puente-jg-btn')) m2.after(mk('server-icon'));
    for (const sel of ['.puente-jg-btn.puente-rail-btn', '.puente-jg-btn.server-icon']) [...document.querySelectorAll(sel)].slice(1).forEach(x => x.remove());
    return !!(m1 || m2) && !!document.querySelector('.puente-mk-btn');
  }

  let tries = 0;
  (function wait() {
    const a = app();
    if (!a || !a.socket || !addButtons()) { setTimeout(wait, ++tries < 120 ? 500 : 3000); return; }
    setInterval(addButtons, 2000);
    refreshBadge();
    // Lo que llega de cada juego, segun su ficha (juegos-registro.js): su estado (a la mesa abierta, y el numerito si
    // cambio el turno), sus cambios (se arma de nuevo su sala o la biblioteca) y sus eventos propios, que van a la
    // funcion del juego con ese nombre (el apuntado del Pool: "apunta"). Si el registro no contesta, se reintenta.
    const visto = new Map(); // "juego:mesa" -> "estado:teToca" (para no pedir el numerito en cada jugada)
    let conectados = false;
    (function conectarJuegos() {
      fichas().then((js) => {
        if (conectados) return;
        conectados = true;
        for (const j of js) {
          const ev = j.eventos || {}, pantalla = j.cliente.tipo === 'pantalla';
          const juego = () => (pantalla ? window[j.cliente.global] : null);
          if (ev.estado && pantalla) a.socket.on(ev.estado, (st) => {
            const m = juego();
            if (page && m) m.estado(st);
            // (los que dicen "teToca", GlobalSiege y Pool: el numerito solo si cambio el turno; los demas lo dicen de
            // otra manera, "turno", y se pide siempre: refreshBadge ya espera 2 segundos entre pedido y pedido)
            if (st.teToca === undefined) { refreshBadge(); return; }
            const k = st.estado + ':' + !!st.teToca, id = j.id + ':' + st.id;
            if (visto.get(id) !== k) { visto.set(id, k); refreshBadge(); }
          });
          // (un juego en ventana arma su sala adentro: aca solo se arma de nuevo la biblioteca)
          if (ev.cambio) a.socket.on(ev.cambio, () => { refreshBadge(); const t = page && stack[stack.length - 1]; if (t && t[0] === 'inicio' && (!t[1] || (pantalla && t[1] === j.id))) show('inicio', t[1]); });
          if (pantalla) for (const [k, nombre] of Object.entries(ev)) {
            if (['inicio', 'estado', 'cambio', 'ver', 'unirse', 'salir'].includes(k)) continue;
            a.socket.on(nombre, (x) => { const m = juego(); if (page && m && typeof m[k] === 'function') m[k](x); });
          }
        }
      }).catch(() => setTimeout(conectarJuegos, 5000));
    })();
    // El zumbido de otro jugador (chat-partida.js), de cualquier juego
    a.socket.on('juego:zumbido', (z) => { if (window.puenteZumbido) window.puenteZumbido.recibido(z); });
    // Al reconectar: el juego que tenga una mesa abierta la pide de nuevo (sin animar lo que paso mientras tanto)
    a.socket.on('connect', () => {
      if (!page) return;
      fichas().then((js) => {
        for (const j of js) {
          const m = j.cliente.tipo === 'pantalla' && window[j.cliente.global], id = m && m.abierta && m.abierta();
          if (id && j.eventos && j.eventos.ver) { emit(j.eventos.ver, { id }).then((d) => d.partida && m.estado(d.partida, true)); return; }
        }
      }).catch(() => { /* sin registro: no hay mesa que pedir */ });
    });
    // (al cambiar de canal se esconde: momento 'antes-de-cambiar', cv-base.js)
    cvAl('antes-de-cambiar', () => { ocultar(); });
    document.addEventListener('click', (e) => {
      if (page && !oculto && e.target instanceof Element && e.target.closest('.puente-pc-dm, #home-server, #puente-rail .puente-rail-dm, #puente-rail .puente-rail-server, .puente-mk-btn')) ocultar();
    }, true);
    // Vista previa de los enlaces a los juegos en los mensajes (/app?juegos, /app?juegos=pool). Haven no arma la
    // de los enlaces a su misma direccion, asi que va aca la tarjeta de siempre (la de los demas enlaces), con
    // la tapa del juego y el texto que ven WhatsApp o X (vincular.js, JUEGOS_ENLACE). Al tocarla abre el juego.
    // (la de cada juego: su nombre y, de su ficha, el texto y la imagen apaisada del enlace; un juego sin imagen no
    // tiene vista previa)
    // (la biblioteca: nombra a los juegos que tienen la vista previa de su enlace, como vincular.js)
    const tarjetaJuegos = () => {
      const n = fichasYa.filter((j) => j.enlace && j.enlace.imagen && !j.tarjeta.aparte).map((j) => j.nombre);
      return n.length ? { nombre: L('Juegos', 'Games'), desc: L((n.length > 1 ? n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1] : n[0]) + ' para jugar con la gente del chat.', `${n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n[0]}, to play with the people in the chat.`), imagen: '/puente/tapas/juegos.jpg' } : null;
    };
    // el juego de un enlace (/app?juegos=worgs): por su parametro, sus nombres viejos o su id
    const fichaDeEnlace = (p) => fichasYa.find((j) => j.id === p || (j.enlace && (j.enlace.param === p || (j.enlace.alias || []).includes(p))));
    // desde un enlace a una mesa, "atras" cierra (los que se entran directo de la lista) o vuelve a la biblioteca
    const pilaDe = (j) => (j.cliente.tipo === 'pantalla' && j.lista === 'unirse' ? [] : [['inicio']]);
    const MESA = /^[a-f0-9]{6,20}$/;
    const escH = (t) => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const tarjetas = () => {
      for (const l of document.querySelectorAll('.message-content a[href], .thread-msg-content a[href]')) {
        // (lo mas barato primero: un enlace sin "juegos" no es de un juego; con % se mira entero, por si viene codificado)
        { const h = l.href; if (h.indexOf('juegos') < 0 && h.indexOf('%') < 0) continue; }
        if (l.closest('.link-preview')) continue;
        { const msg = l.closest('[data-msg-id]'); if (msg && (msg.dataset.sinVista === '1' || (window.puenteVistaQuitada && window.puenteVistaQuitada(msg.dataset.msgId)))) continue; } // (le quitaron la vista previa)
        let u; try { u = new URL(l.href); } catch { continue; }
        if (u.origin !== location.origin || !/^\/app\/?$/.test(u.pathname) || !u.searchParams.has('juegos')) continue;
        const p = u.searchParams.get('juegos'), f = p ? fichaDeEnlace(p) : null;
        const t = !p ? tarjetaJuegos() : f && f.enlace && f.enlace.imagen ? { nombre: f.nombre, desc: f.enlace.desc, imagen: f.enlace.imagen } : null;
        const box = t && l.closest('.message-content, .thread-msg-content');
        if (!box || [...box.querySelectorAll('.link-preview')].some(x => x.dataset.url === l.href)) continue;
        try {
          const url = l.href, cerrada = !!(a._collapsedEmbeds && a._collapsedEmbeds.has(url));
          const card = el('div', 'link-preview link-preview--rich jg-tarjeta-enlace' + (cerrada ? ' lp-collapsed' : ''));
          card.dataset.url = url;
          const cab = typeof a._embedHeaderHtml === 'function' ? a._embedHeaderHtml(CV_APP, cerrada) : '';
          card.innerHTML = cab + '<div class="lp-content">' +
            `<a class="lp-meta" href="${escH(url)}"><span class="link-preview-title">${escH(t.nombre)}</span><span class="lp-text">${escH(t.desc)}</span></a>` +
            `<a class="lp-media" href="${escH(url)}"><img class="lp-image" src="${escH(t.imagen)}" alt="" loading="lazy" width="1200" height="630"></a>` +
            '</div>';
          if (cab && typeof a._wireEmbedControls === 'function') a._wireEmbedControls(card, url);
          if (typeof a._applyEmbedSpoiler === 'function') a._applyEmbedSpoiler(card, l);
          const abajo = a._coupledToBottom;
          box.appendChild(card);
          if (abajo && typeof a._scrollToBottom === 'function') a._scrollToBottom(true);
        } catch (err) { console.warn('[puente] tarjeta del juego:', err); }
      }
    };
    // Se revisa solo cuando llegan enlaces a los mensajes (o se va una de estas tarjetas, para volver a ponerla). Antes
    // se revisaban todos los enlaces del chat con cualquier cambio de la pagina (el reloj de un juego cada segundo, la
    // barra...) y en un celular lento eso trababa las animaciones de los juegos (el dueño, 10/12/2026)
    const MENSAJE = '.message-content, .thread-msg-content', ENLACES = '.message-content a[href], .thread-msg-content a[href]';
    const traeEnlace = (n) => n.nodeType === 1 && !n.classList.contains('jg-tarjeta-enlace') && (((n.matches('a[href]') || n.querySelector('a[href]')) && n.closest(MENSAJE)) || n.querySelector(ENLACES));
    const sacaTarjeta = (n) => n.nodeType === 1 && (n.classList.contains('jg-tarjeta-enlace') || n.querySelector('.jg-tarjeta-enlace'));
    let tarjetasT = null;
    const revisar = () => { tarjetasT = setTimeout(() => { tarjetasT = null; tarjetas(); }, 150); };
    new MutationObserver((cambios) => {
      if (tarjetasT) return;
      for (const c of cambios) {
        for (const n of c.addedNodes) if (traeEnlace(n)) { revisar(); return; }
        for (const n of c.removedNodes) if (sacaTarjeta(n)) { revisar(); return; }
      }
    }).observe(document.body, { childList: true, subtree: true });
    tarjetas();
    fichas().then(tarjetas).catch(() => { /* sin fichas: sin vistas previas de los juegos */ });
    // Enlace a una mesa: se abre aca mismo
    document.addEventListener('click', (e) => {
      const l = e.target instanceof Element && e.target.closest('a[href]');
      if (!l || e.ctrlKey || e.metaKey) return;
      let u; try { u = new URL(l.href, location.href); } catch { return; }
      const ok = u.origin === location.origin && /^\/app/.test(u.pathname);
      // La biblioteca (/app?juegos), la sala de un juego (/app?juegos=truco) o una mesa (/app?juegos=worgs&mesa=<id>)
      if (ok && u.searchParams.has('juegos')) {
        const p = u.searchParams.get('juegos'), j = p ? fichaDeEnlace(p) : null, mesa = u.searchParams.get('mesa');
        if (p && !j) return;
        e.preventDefault(); e.stopPropagation();
        if (j && j.mesa && mesa && MESA.test(mesa)) { stack = pilaDe(j); go(j.mesa, mesa); return; }
        stack = []; go('inicio', j ? j.id : undefined); return;
      }
      // Una mesa por el id del juego (/app?truco=<id>, /app?pool=<id>...)
      if (!ok) return;
      for (const j of fichasYa) {
        const id = j.mesa && u.searchParams.get(j.id);
        if (!id || !MESA.test(id)) continue;
        e.preventDefault(); e.stopPropagation();
        stack = pilaDe(j); go(j.mesa, id); return;
      }
    }, true);
    // Lo mismo al entrar al chat por uno de esos enlaces. Salvo que la página se haya recargado sola, tapada: nadie está
    // esperando ese juego, queda el chat
    const q = new URLSearchParams(location.search);
    const sola = document.hidden && (performance.getEntriesByType('navigation')[0] || {}).type === 'reload';
    if ([...q.keys()].length) setTimeout(() => fichas().then((js) => {
      if (q.has('juegos')) {
        const p = q.get('juegos'), j = p ? fichaDeEnlace(p) : null, mesa = q.get('mesa');
        if (p && !j) return;
        entrada = { id: j ? j.id : null, q: ['juegos', 'mesa'] };
        if (sola) { revisarDireccion(); return; }
        if (j && j.mesa && mesa && MESA.test(mesa)) { stack = pilaDe(j); go(j.mesa, mesa); return; }
        stack = []; go('inicio', j ? j.id : undefined); return;
      }
      for (const j of js) {
        const id = j.mesa && q.get(j.id);
        if (id && MESA.test(id)) {
          entrada = { id: j.id, q: [j.id] };
          if (sola) { revisarDireccion(); return; }
          stack = pilaDe(j); go(j.mesa, id); return;
        }
      }
    }).catch(() => { /* sin fichas: queda el chat */ }), 1500);
    addEventListener('resize', () => { if (page && !mobile()) { const bar = byId('server-bar'); page.style.left = bar ? Math.round(bar.getBoundingClientRect().right) + 'px' : '0'; } else if (page) page.style.left = ''; });
  })();
});
