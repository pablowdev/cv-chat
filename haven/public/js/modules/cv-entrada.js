// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Saca la pantalla de carga (vincular.js) cuando la app ya esta lista: canales
// cargados, mensajes del canal dibujados, la letra del tema lista y nada
// moviendose por un momento. Asi no se ve la pagina vacia de Haven ni el
// reacomodo del primer segundo.
cvTemprano('pantalla-de-carga', function () {
  const root = document.documentElement;
  // La app de Android (desde la 1.1.5) tapa todo con su logo girando hasta este momento: se le avisa por el puente
  // (CVAppNativo, Puente.java "lista"). Las mas viejas no conocen el aviso y no hacen nada
  let avisada = false;
  const done = () => {
    root.classList.add('puente-listo');
    if (avisada) return;
    avisada = true;
    try { if (window.CVAppNativo) window.CVAppNativo.postMessage(JSON.stringify({ id: 'lista', tipo: 'lista' })); } catch { /* sin la app */ }
  };
  let token = null;
  try { token = localStorage.getItem('haven_token'); } catch { /* sin almacenamiento */ }
  if (!token) { done(); return; }           // sin sesion: Haven lleva al inicio de sesion
  setTimeout(done, 8000);                    // pase lo que pase
  // Ya entro alguna vez en este navegador (no como invitado): la pantalla de entrar le muestra primero el
  // formulario en el celular (login.js)
  try { if (!/"isGuest":\s*true/.test(localStorage.getItem('haven_user') || '')) localStorage.setItem('cv_ya_entro', '1'); } catch { /* sin almacenamiento */ }
  const t0 = Date.now();
  let fonts = false, last = Date.now(), firstMsg = 0;
  try { document.fonts.ready.then(() => { fonts = true; }); } catch { fonts = true; }
  const watch = () => {
    for (const id of ['messages', 'channel-list', 'dm-list']) {
      const n = document.getElementById(id);
      if (n) new MutationObserver(() => { last = Date.now(); }).observe(n, { childList: true, subtree: true, characterData: true });
    }
  };
  if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch);
  (function check() {
    if (root.classList.contains('puente-listo')) return;
    const app = window.app;
    const msgs = document.getElementById('messages');
    const channels = !!(app && Array.isArray(app.channels) && app.channels.length);
    const hasMsgs = !!(msgs && msgs.querySelector('[data-msg-id]'));
    if (hasMsgs && !firstMsg) firstMsg = Date.now();
    const shown = !!(app && app.currentChannel && msgs && (hasMsgs || Date.now() - t0 > 3000));
    // Quieto un momento, o como mucho 0,2 s despues de que aparecen los mensajes (las vistas
    // previas de enlaces pueden seguir cargando, y no vale la pena hacer esperar mas; hasta el 10/12/2026
    // eran 0,3 s quieto o 1,2 s, y despues 0,2 s o 0,4 s: con los mensajes ya a la vista, el logo seguia girando;
    // el dueño, 10/12: "si hace eso")
    const settled = Date.now() - last > 150 || (firstMsg && Date.now() - firstMsg > 200);
    // El invitado (jugar sin cuenta, login.js) no tiene canales: listo cuando ya estan los juegos
    const invitado = !!(app && app.user && app.user.isGuest) && fonts && (!!document.querySelector('.puente-jg') || Date.now() - t0 > 1500);
    if ((channels && shown && fonts && settled) || invitado) {
      requestAnimationFrame(() => requestAnimationFrame(done));
      return;
    }
    setTimeout(check, 50); // (cada 50 ms: con 100, el logo se iba hasta 0,1 s tarde)
  })();
});

// Quien entro como invitado (jugar sin cuenta, login.js) no tiene canales: Haven le dejaba la bienvenida vacia ("Bienvenido
// a CV Chat", con el banner viejo) y la columna de la izquierda sin nada. En su lugar (html.puente-invitado; el tema
// esconde lo de Haven):
// - al cerrar Juegos, su pantalla de inicio: la invitacion a crear la cuenta y lo que pasa en el club para que se quede
//   (el desafio del dia, las mesas que esperan rival, los rankings del mes, jugar con un amigo, un pedacito del chat, el
//   Marketplace y el foro);
// - en la columna de la izquierda: lo que pasa ahora en el club y los juegos, con cuanta gente hay en cada uno.
// Los datos: /puente/api/portada (lo mismo que ve la pantalla de entrar), la sala de cada juego (su "inicio", como la
// biblioteca) y /puente/api/juegos/desafio (desafio.js). Se actualizan cada minuto mientras se ven. Los enlaces a los
// juegos y a las mesas son enlaces comunes (/app?juegos=pool, /app?truco=<id>): los abre aca mismo el de Juegos.
cvTemprano('invitados', function () {
  const CV_APP = window.cvConfig().app || 'CV Chat'; // (el nombre de la app; antes se escribia al servir aviso.js)
  if (window.name === 'cv-ventana') return;
  let tok = '';
  try { tok = localStorage.getItem('haven_token') || ''; } catch { return; }
  let invitado = false;
  try { invitado = JSON.parse(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).isGuest === true; } catch { /* no es */ }
  if (!invitado) return;
  document.documentElement.classList.add('puente-invitado');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const num = (n) => (Number(n) || 0).toLocaleString(L('es-AR', 'en-GB'));
  const dominio = location.hostname.replace(/^chat\./, '');
  const MERCADO = 'https://marketplace.' + dominio + '/', FORO = 'https://foro.' + dominio + '/';
  const toast = (t) => { try { if (window.app && window.app._showToast) window.app._showToast(t, 'success'); } catch { /* sin aviso */ } };
  // Sale de la cuenta temporal (se borra al irse) y va a crear la suya o a entrar con la que tiene
  const salirA = (url) => {
    try { ['haven_token', 'haven_user'].forEach((k) => localStorage.removeItem(k)); ['puente_jugar', 'puente_inv'].forEach((k) => sessionStorage.removeItem(k)); } catch { /* sin almacenamiento */ }
    location.href = url;
  };
  // Donde esta: la mesa abierta (/app?truco=<mesa>), el juego (/app?juegos=pool) o el chat. Para volver ahi despues de
  // quedarse con el nombre, o si se le corto la sesion (login.js lo hace entrar de nuevo, con el mismo nombre)
  // (la mesa va con el id del juego, como las de portada.js; la sala, con el de su enlace)
  function lugar() {
    try {
      const J = window.puenteJuegos;
      if (!J || !J.abierto()) return { donde: '/app', sala: '/app' };
      const f = (fichas || []).find((x) => x.id === J.juego());
      if (!f) return { donde: '/app?juegos', sala: '/app?juegos' };
      const sala = '/app?juegos=' + encodeURIComponent((f.enlace && f.enlace.param) || f.id);
      const g = f.cliente && f.cliente.tipo === 'pantalla' && window[f.cliente.global];
      const mesa = g && typeof g.abierta === 'function' && g.abierta();
      return { donde: mesa ? '/app?' + f.id + '=' + encodeURIComponent(mesa) : sala, sala };
    } catch { return { donde: '/app', sala: '/app' }; }
  }
  const donde = () => lugar().donde;
  // Para login.js: con que nombre y donde estaba (solo en esta pestaña: si cierra y vuelve otro dia, elige de nuevo)
  const anotar = () => {
    try {
      const u = (window.app && window.app.user) || JSON.parse(localStorage.getItem('haven_user') || '{}');
      if (u && u.username && sessionStorage.getItem('puente_jugar')) sessionStorage.setItem('puente_inv', JSON.stringify({ nombre: u.username, ...lugar(), at: Date.now() }));
    } catch { /* sin almacenamiento */ }
  };
  setInterval(anotar, 20e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') anotar(); });
  addEventListener('pagehide', anotar);
  // Salir (el boton de la cuenta): se va de verdad, sin volver a entrar solo
  document.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('#logout-btn')) { try { ['puente_jugar', 'puente_inv'].forEach((k) => sessionStorage.removeItem(k)); } catch { /* sin almacenamiento */ } }
  }, true);

  // ── "Quedate con tu nombre" (invitados.js): su nombre de invitado pasa a ser su cuenta, sin salir de donde esta ──
  // La abren todos los "Crear mi cuenta" del invitado (aca, en Juegos y en Configuración). "Prefiero otro nombre" es el
  // registro de siempre
  let cuentaAbierta = null;
  function crearCuenta() {
    if (cuentaAbierta) return;
    let yo = {};
    try { yo = (window.app && window.app.user) || JSON.parse(localStorage.getItem('haven_user') || '{}'); } catch { yo = {}; }
    const velo = el('div', 'puente-inv-cuenta-velo');
    const c = el('div', 'puente-inv-cuenta');
    c.setAttribute('role', 'dialog'); c.setAttribute('aria-modal', 'true'); c.setAttribute('aria-labelledby', 'pic-cuenta-t');
    const x = el('button', 'pic-cuenta-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', L('Cerrar', 'Close'));
    const t = el('h2', 'pic-cuenta-t', L('Quedate con tu nombre', 'Keep your name')); t.id = 'pic-cuenta-t';
    const s = el('p', 'pic-cuenta-s');
    s.append(L('Tu nombre de invitado, ', 'Your guest name, '), el('b', '', yo.username || ''), L(', pasa a ser tu cuenta. Es gratis: seguís donde estás, con tus mesas, y desde ahora tus partidas quedan guardadas.', ", becomes your account. It's free: you stay where you are, with your tables, and from now on your games are saved."));
    const f = el('form', 'pic-cuenta-form'); f.noValidate = true;
    const campo = (id, label, tipo, ayuda, auto) => {
      const w = el('div', 'pic-campo'), l = el('label', '', label), i = el('input');
      l.htmlFor = id; i.id = id; i.type = tipo; i.autocomplete = auto; i.required = true;
      w.append(l, i, el('small', '', ayuda));
      f.appendChild(w);
      return i;
    };
    const em = campo('pic-email', 'Email', 'email', L('Para recuperar la contraseña si la olvidás. No se muestra a nadie.', 'To recover your password if you forget it. Nobody else sees it.'), 'email'); em.maxLength = 200;
    const cl = campo('pic-clave', L('Contraseña', 'Password'), 'password', L('8 caracteres o más.', '8 characters or more.'), 'new-password'); cl.maxLength = 128;
    const err = el('div', 'pic-cuenta-error'); err.setAttribute('role', 'alert');
    const ok = el('button', 'puente-inv-btn primario', L('Crear mi cuenta', 'Create my account')); ok.type = 'submit';
    f.append(err, ok);
    const otros = el('div', 'pic-cuenta-otros');
    const otro = el('button', 'puente-inv-ya', L('Prefiero otro nombre', "I'd rather use another name")); otro.type = 'button';
    otro.addEventListener('click', () => salirA('/?registro=1'));
    const ya = el('button', 'puente-inv-ya', L('Ya tengo cuenta', 'I already have an account')); ya.type = 'button';
    ya.addEventListener('click', () => salirA('/?volver=' + encodeURIComponent(location.origin + donde())));
    otros.append(otro, ya);
    c.append(x, t, s, f, otros);
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); } };
    function cerrar() { if (!cuentaAbierta) return; velo.remove(); c.remove(); cuentaAbierta = null; document.removeEventListener('keydown', esc, true); }
    x.addEventListener('click', cerrar);
    velo.addEventListener('click', cerrar);
    document.addEventListener('keydown', esc, true);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const correo = em.value.trim(), clave = cl.value;
      if (!correo) { err.textContent = L('Poné tu email.', 'Enter your email.'); em.focus(); return; }
      if (clave.length < 8) { err.textContent = L('La contraseña tiene que tener 8 caracteres o más.', 'The password must be at least 8 characters.'); cl.focus(); return; }
      ok.disabled = true; ok.textContent = L('Creando tu cuenta…', 'Creating your account…');
      let d = null;
      try {
        const r = await fetch('/puente/api/invitado/cuenta', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: correo, clave }) });
        d = await r.json().catch(() => null);
      } catch { d = null; }
      if (!d || !d.ok || !d.token) {
        ok.disabled = false; ok.textContent = L('Crear mi cuenta', 'Create my account');
        err.textContent = (d && d.error) || L('No se pudo crear la cuenta. Probá de nuevo en un momento.', "Couldn't create the account. Try again in a moment.");
        if (d && d.campo === 'email') em.focus(); else if (d && d.campo === 'clave') cl.focus();
        return;
      }
      // Ya es una cuenta: con su sesion nueva, de vuelta a donde estaba (ahi ya ve los canales y sus partidas cuentan)
      const ir = donde();
      try {
        localStorage.setItem('haven_token', d.token);
        localStorage.setItem('haven_user', JSON.stringify(d.user));
        localStorage.setItem('cv_ya_entro', '1');
        ['puente_jugar', 'puente_inv'].forEach((k) => sessionStorage.removeItem(k));
      } catch { /* sin almacenamiento */ }
      location.replace(ir);
    });
    document.body.append(velo, c);
    cuentaAbierta = c;
    setTimeout(() => { try { em.focus(); } catch { /* sin foco */ } }, 30);
  }
  window.puenteInvitado = { crearCuenta, donde };
  // Un enlace afuera del chat (el foro, el Marketplace): en otra pestaña, asi el invitado no pierde su lugar
  const afuera = (cls, texto, url) => { const a = el('a', cls, texto); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a; };
  // La foto de alguien, o su inicial
  function avatar(nombre, foto, cls) {
    const a = el('span', cls || 'pic-av');
    const inicial = () => { a.textContent = String(nombre || '?').trim().charAt(0).toUpperCase() || '?'; };
    if (foto) { const i = el('img'); i.src = foto; i.alt = ''; i.loading = 'lazy'; i.referrerPolicy = 'no-referrer'; i.onerror = () => { i.remove(); inicial(); }; a.appendChild(i); } else inicial();
    return a;
  }

  // ── El armado ──
  const S = {};
  let estadoRanking = '';
  function tarjeta(titulo, cls) {
    const c = el('section', 'pic-card ' + cls), h = el('h3', 'pic-card-t', titulo), b = el('div', 'pic-card-b');
    c.append(h, b); c.hidden = true;
    return { c, h, b };
  }
  function armarCasa() {
    const w = document.getElementById('no-channel-msg');
    if (!w) return false;
    if (document.getElementById('puente-invitado-casa')) return true;
    const box = el('div', 'puente-inv-casa'); box.id = 'puente-invitado-casa';
    // La invitacion a crear la cuenta
    const hero = el('section', 'pic-hero'), txt = el('div', 'pic-hero-txt');
    txt.append(el('div', 'puente-inv-ico', '🎮'), el('h2', 'puente-inv-t', L('Estás jugando como invitado', "You're playing as a guest")),
      el('p', 'puente-inv-s', L('Tu nombre de invitado es temporal: cuando te vas, se borra. Con tu cuenta, que es gratis:', "Your guest name is temporary: it's deleted when you leave. With an account, which is free:")));
    const ul = el('ul', 'puente-inv-lista');
    for (const [ico, t] of [
      ['🏆', L('Tus partidas quedan guardadas y entrás al ranking de cada juego', "Your games are saved and you join each game's ranking")],
      ['💬', L('Entrás al chat del club', 'You get into the club chat')],
      ['📚', L('Leés y escribís en el foro', 'You can read and write in the forum')],
      ['🛍️', L('Comprás y vendés en el Marketplace, sin comisiones', 'You can buy and sell on the Marketplace, with no fees')],
    ]) { const li = el('li'); li.append(el('span', 'puente-inv-li-ico', ico), el('span', null, t)); ul.appendChild(li); }
    txt.appendChild(ul);
    const bot = el('div', 'pic-hero-btns');
    const crear = el('button', 'puente-inv-btn primario', L('Crear mi cuenta gratis', 'Create my free account')); crear.type = 'button';
    crear.addEventListener('click', crearCuenta);
    const juegos = el('button', 'puente-inv-btn', L('Volver a los juegos', 'Back to the games')); juegos.type = 'button';
    juegos.addEventListener('click', () => { if (window.puenteJuegos) window.puenteJuegos.abrir(); });
    const ya = el('button', 'puente-inv-ya', L('Ya tengo cuenta', 'I already have an account')); ya.type = 'button';
    ya.addEventListener('click', () => salirA('/'));
    bot.append(crear, juegos, ya);
    hero.append(txt, bot);
    // Lo que pasa en el club
    const g = el('div', 'pic-grilla');
    S.desafio = tarjeta(L('🏆 Desafío del día', '🏆 Challenge of the day'), 'pic-desafio');
    S.mesas = tarjeta(L('🎲 Te están esperando para jugar', "🎲 They're waiting for you to play"), 'pic-mesas');
    S.ranking = tarjeta(L('🥇 Rankings del mes', '🥇 Rankings of the month'), 'pic-ranking');
    S.amigo = tarjeta(L('👥 Jugá con un amigo', '👥 Play with a friend'), 'pic-amigo');
    S.chat = tarjeta(L('💬 Ahora en el chat', '💬 In the chat now'), 'pic-chat');
    S.mk = tarjeta(L('🛍️ En el Marketplace', '🛍️ On the Marketplace'), 'pic-mk');
    S.foro = tarjeta(L('📚 En el foro', '📚 In the forum'), 'pic-foro');
    g.append(S.desafio.c, S.mesas.c, S.ranking.c, S.amigo.c, S.chat.c, S.mk.c, S.foro.c);
    box.append(hero, g);
    w.appendChild(box);
    return true;
  }
  function armarLado() {
    const list = document.getElementById('channel-list');
    if (!list) return false;
    if (document.getElementById('puente-inv-lado')) return true;
    const lado = el('div'); lado.id = 'puente-inv-lado';
    S.ahora = el('div', 'pil-ahora'); S.ahora.hidden = true;
    S.lista = el('div', 'pil-juegos');
    const c = el('button', 'pil-cuenta', L('Crear mi cuenta gratis', 'Create my free account')); c.type = 'button';
    c.addEventListener('click', crearCuenta);
    lado.append(S.ahora, el('div', 'pil-tit', L('Juegos', 'Games')), S.lista, c, el('div', 'pil-nota', L('Con tu cuenta entrás al chat del club, tus partidas quedan guardadas y aparecés en los rankings.', 'With an account you get into the club chat, your games are saved and you appear in the rankings.')));
    list.parentElement.insertBefore(lado, list);
    return true;
  }

  // ── Los datos ──
  let fichas = null, ultimo = 0, pidiendo = false;
  const json = (url, conSesion) => fetch(url, conSesion ? { headers: { Authorization: 'Bearer ' + tok } } : undefined).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // La sala de un juego (su "inicio"), como la biblioteca; sin respuesta en 8 s, nada
  function sala(ev) {
    return new Promise((res) => {
      const a = window.app;
      if (!a || !a.socket) { res(null); return; }
      let listo = false;
      const t = setTimeout(() => { if (!listo) { listo = true; res(null); } }, 8000);
      try { a.socket.emit(ev, {}, (r) => { if (listo) return; listo = true; clearTimeout(t); res(r || null); }); } catch { clearTimeout(t); res(null); }
    });
  }
  async function actualizar() {
    if (pidiendo) return;
    pidiendo = true;
    try {
      if (!fichas) { const r = await json('/puente/api/juegos/registro'); fichas = r && Array.isArray(r.juegos) ? r.juegos.filter((j) => j.enlace) : null; }
      const js = fichas || [];
      const [portada, desafio, salas] = await Promise.all([json('/puente/api/portada' + L('', '?en=1')), json('/puente/api/juegos/desafio', true),
        Promise.all(js.map((j) => (j.eventos && j.eventos.inicio ? sala(j.eventos.inicio) : Promise.resolve(null))))]);
      ultimo = Date.now();
      pintarLado(js, salas, portada);
      pintarDesafio(desafio);
      pintarMesas(portada);
      pintarRanking(js, salas);
      pintarAmigo(js);
      pintarChat(portada);
      pintarMercado(portada);
      pintarForo(portada);
    } catch (err) { console.warn('[puente] invitado:', err); }
    pidiendo = false;
  }

  // ── La columna de la izquierda: el club ahora y los juegos ──
  // Lo que se lee en la fila de un juego (y si esta "en vivo"), con lo que contesto su sala; null: no se muestra
  function estadoDe(j, d) {
    if (j.tarjeta && j.tarjeta.aparte) {
      if (!d || (d.error && !d.soloUsuarios)) return null; // (en prueba, solo para administradores: no se ve)
      if (d.soloUsuarios) return { t: L('🔒 Solo usuarios', '🔒 Members only') };
      const vt = j.tarjeta.vivo, n = vt && d[vt.campo];
      return n > 0 ? { t: n === 1 ? vt.uno : vt.varios.replace('{n}', n), vivo: true } : { t: j.sub };
    }
    if (d && d.tableros && !d.tableros.length) return null; // (este servidor no lo tiene)
    if (!j.invitados) return { t: L('🔒 Solo usuarios', '🔒 Members only') };
    const act = (d && d.activas) || 0, esp = (d && d.abiertas || []).length;
    if (esp) return { t: esp === 1 ? L('1 mesa esperando rival', '1 table waiting for an opponent') : L(num(esp) + ' mesas esperando', `${num(esp)} tables waiting`), vivo: true };
    if (act) return { t: act === 1 ? L('1 partida ahora', '1 game now') : L(num(act) + ' partidas ahora', `${num(act)} games now`), vivo: true };
    return { t: j.sub };
  }
  function pintarLado(js, salas, portada) {
    if (!S.lista && !armarLado()) return;
    const bits = [];
    if (portada) {
      if (portada.conectados) bits.push(num(portada.conectados) + (portada.conectados === 1 ? L(' conectado', ' online') : L(' conectados', ' online')));
      if (portada.partidas) bits.push(num(portada.partidas) + (portada.partidas === 1 ? L(' partida en juego', ' game in progress') : L(' partidas en juego', ' games in progress')));
      if (portada.mensajesHoy) bits.push(num(portada.mensajesHoy) + (portada.mensajesHoy === 1 ? L(' mensaje hoy', ' message today') : L(' mensajes hoy', ' messages today')));
    }
    S.ahora.textContent = '';
    if (bits.length) { S.ahora.append(el('b', null, L('Ahora en el club', 'In the club now')), el('span', null, bits.join(' · '))); S.ahora.hidden = false; } else S.ahora.hidden = true;
    S.lista.textContent = '';
    js.forEach((j, i) => {
      const e = estadoDe(j, salas[i]);
      if (!e) return;
      const a = el('a', 'pil-juego'); a.href = '/app?juegos=' + encodeURIComponent(j.enlace.param);
      const img = el('img', 'pil-tapa'); img.alt = ''; img.loading = 'lazy'; img.src = j.enlace.imagen || j.tapa || ''; img.onerror = () => { img.style.visibility = 'hidden'; };
      const tx = el('span', 'pil-txt');
      tx.append(el('b', null, j.nombre), el('small', e.vivo ? 'vivo' : null, e.t || ''));
      a.append(img, tx);
      S.lista.appendChild(a);
    });
  }

  // ── La pantalla de inicio ──
  function pintarDesafio(d) {
    const T = S.desafio;
    if (!T) return;
    if (!d || !d.juego) { T.c.hidden = true; return; }
    T.b.textContent = '';
    const j = d.juego, enlace = '/app?juegos=' + encodeURIComponent(j.param);
    if (j.imagen) { const a = el('a', 'pic-desafio-tapa'); a.href = enlace; const i = el('img'); i.src = j.imagen; i.alt = j.nombre; i.loading = 'lazy'; a.appendChild(i); T.b.appendChild(a); }
    T.b.appendChild(el('div', 'pic-desafio-t', L('Ganale a la compu al ' + j.nombre, `Beat the computer at ${j.nombre}`)));
    if (d.total) {
      T.b.appendChild(el('div', 'pic-s', d.total === 1 ? L('Hoy ya lo logró 1 persona:', '1 person already did it today:') : L('Hoy ya lo lograron ' + num(d.total) + ' personas:', `${num(d.total)} people already did it today:`)));
      const fila = el('div', 'pic-desafio-gente');
      for (const g of d.ganadores.slice(0, 8)) {
        const p = el('span', 'pic-persona'); p.title = g.nombre + (g.victorias > 1 ? L(' (' + g.victorias + ' veces)', ` (${g.victorias} times)`) : '');
        p.append(avatar(g.nombre, g.avatar), el('span', null, g.nombre));
        fila.appendChild(p);
      }
      T.b.appendChild(fila);
    } else T.b.appendChild(el('div', 'pic-s', L('Nadie lo logró todavía hoy. ¿Sos el primero?', 'Nobody has done it yet today. Will you be the first?')));
    const acc = el('div', 'pic-acc');
    const jugar = el('a', 'pic-btn primario', L('Jugar ahora', 'Play now')); jugar.href = enlace;
    acc.appendChild(jugar);
    T.b.append(acc, el('div', 'pic-nota', L('Como invitado, tu victoria no queda anotada: con tu cuenta entrás a la lista de hoy. Mañana, otro juego.', "As a guest, your win isn't recorded: with an account you get on today's list. Tomorrow, another game.")));
    T.c.hidden = false;
  }
  function pintarMesas(portada) {
    const T = S.mesas;
    if (!T) return;
    if (!portada) { T.c.hidden = true; return; }
    T.b.textContent = '';
    const ab = (portada.abiertas || []).slice(0, 6);
    if (!ab.length) {
      T.b.appendChild(el('div', 'pic-s', L('Ninguna mesa esperando ahora. Armá una en cualquier juego: aparece acá y en la página de los juegos, y se suma alguien del club.', 'No tables waiting right now. Open one in any game: it shows up here and on the games page, and someone from the club joins.')));
      const acc = el('div', 'pic-acc'), b = el('button', 'pic-btn', L('Ver los juegos', 'See the games')); b.type = 'button';
      b.addEventListener('click', () => { if (window.puenteJuegos) window.puenteJuegos.abrir(); });
      acc.appendChild(b); T.b.appendChild(acc);
    } else {
      const ul = el('ul', 'pic-lista');
      for (const m of ab) {
        const li = el('li', 'pic-fila');
        const t = el('div', 'pic-fila-txt');
        t.append(el('b', null, m.nombre + (m.detalle ? ' ' + m.detalle : '')), el('span', null, L((m.quien || 'Alguien') + ' busca rival', `${m.quien || 'Someone'} is looking for an opponent`)));
        const a = el('a', 'pic-btn chico primario', L('Jugar', 'Play')); a.href = m.enlace;
        li.append(t, a); ul.appendChild(li);
      }
      T.b.appendChild(ul);
    }
    T.c.hidden = false;
  }
  function pintarRanking(js, salas) {
    const T = S.ranking;
    if (!T) return;
    const conRanking = [];
    js.forEach((j, i) => {
      const r = salas[i] && salas[i].ranking;
      if (!r) return;
      const mes = Array.isArray(r.mes) ? r.mes : [], total = Array.isArray(r.total) ? r.total : [];
      if (mes.length) conRanking.push({ j, filas: mes, de: L('del mes', 'this month') });
      else if (total.length) conRanking.push({ j, filas: total, de: L('de siempre', 'of all time') });
    });
    if (!conRanking.length) { T.c.hidden = true; return; }
    if (!conRanking.some((x) => x.j.id === estadoRanking)) estadoRanking = conRanking[0].j.id;
    T.b.textContent = '';
    const chips = el('div', 'pic-chips');
    for (const x of conRanking) {
      const b = el('button', 'pic-chip' + (x.j.id === estadoRanking ? ' actual' : ''), x.j.nombre); b.type = 'button';
      b.setAttribute('aria-pressed', String(x.j.id === estadoRanking));
      b.addEventListener('click', () => { estadoRanking = x.j.id; pintarRanking(js, salas); });
      chips.appendChild(b);
    }
    T.b.appendChild(chips);
    const x = conRanking.find((y) => y.j.id === estadoRanking);
    const ol = el('ol', 'pic-ranking-l');
    x.filas.slice(0, 5).forEach((f, i) => {
      const li = el('li');
      li.append(el('span', 'pic-pos', String(i + 1)), avatar(f.nombre, f.avatar), el('span', 'pic-nom', f.nombre || L('Alguien', 'Someone')),
        el('span', 'pic-val', num(f.ganadas) + (f.ganadas === 1 ? L(' ganada', ' win') : L(' ganadas', ' wins'))));
      ol.appendChild(li);
    });
    T.b.append(ol, el('div', 'pic-nota', L('Partidas ganadas ' + x.de + ' entre personas. Con tu cuenta, las tuyas cuentan.', `Games won ${x.de} between people. With an account, yours count.`)));
    T.c.hidden = false;
  }
  // Jugar con un amigo: el enlace de un juego, para mandarselo (entra con un nombre, sin registrarse)
  function pasarEnlace(j) {
    const url = location.origin + '/app?juegos=' + encodeURIComponent(j.enlace.param);
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { navigator.share({ title: j.nombre + ' · ' + CV_APP, text: L('¿Jugamos ' + j.nombre + '?', `Shall we play ${j.nombre}?`), url }).catch(() => {}); return; }
    const listo = () => toast(L('Enlace de ' + j.nombre + ' copiado: mandáselo y armá una mesa', `${j.nombre} link copied: send it to them and open a table`));
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(listo, () => cvCopiarAMano(url));
    else cvCopiarAMano(url);
  }
  function pintarAmigo(js) {
    const T = S.amigo;
    if (!T || T.b.childNodes.length) return; // (no cambia: se arma una vez)
    const para = js.filter((j) => j.invitados);
    if (!para.length) return;
    T.b.appendChild(el('div', 'pic-s', L('Mandale a quien quieras el enlace de un juego: entra con un nombre, sin registrarse. Armá una mesa y, cuando entre, la ve en «Mesas esperando rival» y se suma.', "Send anyone the link to a game: they come in with just a name, without signing up. Open a table and, when they come in, they'll see it under “Tables waiting for an opponent” and join.")));
    const chips = el('div', 'pic-chips');
    for (const j of para) {
      const b = el('button', 'pic-chip', '🔗 ' + j.nombre); b.type = 'button';
      b.title = L('Copiar el enlace de ' + j.nombre, `Copy the ${j.nombre} link`);
      b.addEventListener('click', () => pasarEnlace(j));
      chips.appendChild(b);
    }
    T.b.appendChild(chips);
    T.c.hidden = false;
  }
  function pintarChat(portada) {
    const T = S.chat;
    if (!T) return;
    const ch = portada && portada.chat;
    if (!ch || !ch.mensajes || !ch.mensajes.length) { T.c.hidden = true; return; }
    T.h.textContent = L('📣 Novedades del club', '📣 Club news'); // (son los anuncios de #círculo-vicioso, portada.js)
    T.b.textContent = '';
    const ul = el('ul', 'pic-msjs');
    for (const m of ch.mensajes.slice(-5)) {
      const li = el('li', 'pic-msj'), cuerpo = el('div', 'pic-msj-c'), cab = el('div', 'pic-msj-cab');
      cab.append(el('b', null, m.autor || '?'), el('span', null, m.hora || ''));
      cuerpo.appendChild(cab);
      if (m.texto) {
        // los emojis del club (:cv1:) con su imagen, como en el chat
        const tx = el('div', 'pic-msj-t'), em = m.emojis && typeof m.emojis === 'object' ? m.emojis : {};
        String(m.texto).split(/(:[A-Za-z0-9_]{1,40}:)/).forEach((parte) => {
          const n = /^:([A-Za-z0-9_]{1,40}):$/.exec(parte), u = n && em[n[1]];
          if (u && /^https?:\/\//.test(u)) { const i = el('img', 'pic-emoji'); i.src = u; i.alt = parte; i.title = parte; i.loading = 'lazy'; tx.appendChild(i); }
          else if (parte) tx.appendChild(document.createTextNode(parte));
        });
        cuerpo.appendChild(tx);
      }
      if (m.imagen) { const i = el('img', 'pic-msj-img'); i.src = m.imagen; i.alt = ''; i.loading = 'lazy'; cuerpo.appendChild(i); }
      li.append(avatar(m.autor, m.foto), cuerpo);
      ul.appendChild(li);
    }
    const acc = el('div', 'pic-acc'), b = el('button', 'pic-btn primario', L('Sumate a la charla: creá tu cuenta', 'Join the conversation: create your account')); b.type = 'button';
    b.addEventListener('click', crearCuenta);
    acc.appendChild(b);
    T.b.append(ul, acc);
    T.c.hidden = false;
  }
  function pintarMercado(portada) {
    const T = S.mk;
    if (!T) return;
    const it = (portada && portada.mercado) || [];
    if (!it.length) { T.c.hidden = true; return; }
    T.b.textContent = '';
    const g = el('div', 'pic-tienda');
    for (const x of it.slice(0, 4)) {
      const a = afuera('pic-tienda-item', null, x.url);
      const f = el('span', 'pic-tienda-foto'), i = el('img'); i.src = x.foto; i.alt = ''; i.loading = 'lazy'; f.appendChild(i);
      a.append(f, el('b', null, x.precio), el('span', 'pic-tienda-t', x.titulo));
      g.appendChild(a);
    }
    const acc = el('div', 'pic-acc');
    acc.appendChild(afuera('pic-btn', L('Ver todo el Marketplace', 'See the whole Marketplace'), MERCADO));
    T.b.append(g, acc);
    T.c.hidden = false;
  }
  function pintarForo(portada) {
    const T = S.foro;
    if (!T) return;
    const ts = (portada && portada.foro) || [];
    if (!ts.length) { T.c.hidden = true; return; }
    T.b.textContent = '';
    const ul = el('ul', 'pic-foro');
    for (const t of ts.slice(0, 5)) {
      const li = el('li');
      const r = t.respuestas == null ? '' : ' · ' + num(t.respuestas) + (t.respuestas === 1 ? L(' respuesta', ' reply') : L(' respuestas', ' replies'));
      li.append(afuera('pic-foro-tema', t.tema, t.url), el('span', 'pic-s', L((t.canal ? t.canal + ' · ' : '') + 'de ' + (t.autor || '?') + r, `${t.canal ? t.canal + ' · ' : ''}by ${t.autor || '?'}${r}`)));
      ul.appendChild(li);
    }
    const acc = el('div', 'pic-acc');
    acc.appendChild(afuera('pic-btn', L('Leer el foro', 'Read the forum'), FORO));
    T.b.append(ul, acc);
    T.c.hidden = false;
  }

  // ── Arranque y actualizacion ──
  let n = 0;
  (function esperar() {
    const casa = armarCasa(), app = window.app;
    if (!casa || !app || !app.socket) { if (++n < 150) setTimeout(esperar, 200); return; }
    armarLado(); // (la columna puede llegar un poco despues: pintarLado la vuelve a buscar)
    actualizar();
  })();
  // cada minuto, mientras se ve (la ventana de Juegos tapa las dos cosas)
  const seVe = () => document.visibilityState === 'visible' && !(window.puenteJuegos && window.puenteJuegos.abierto());
  setInterval(() => { if (seVe() && Date.now() - ultimo > 55e3) actualizar(); }, 15e3);
  document.addEventListener('visibilitychange', () => { if (seVe() && Date.now() - ultimo > 30e3) actualizar(); });
  // (al cerrar Juegos, lo de antes de abrirlos puede tener un rato: se pide de nuevo)
  document.addEventListener('click', () => setTimeout(() => { if (seVe() && ultimo && Date.now() - ultimo > 30e3) actualizar(); }, 300), true);
  // El panel de la derecha (el viejo de "Unirse al chat de voz") no se le muestra (el tema lo esconde): si Haven lo
  // abre igual en el celular (deslizando desde el borde), se cierra, asi no queda la pantalla oscurecida sin nada
  let m = 0;
  (function cuerpo() {
    const b = document.getElementById('app-body');
    if (!b) { if (++m < 100) setTimeout(cuerpo, 200); return; }
    new MutationObserver(() => {
      if (!b.classList.contains('mobile-right-open')) return;
      b.classList.remove('mobile-right-open');
      const o = document.getElementById('mobile-overlay');
      if (o && !b.classList.contains('mobile-sidebar-open')) o.classList.remove('active');
    }).observe(b, { attributes: true, attributeFilter: ['class'] });
  })();
  // Arriba, en el encabezado, Haven le pone "Seleccioná un canal", pero no tiene canales: ahi va el nombre del chat.
  // Haven lo vuelve a escribir (al mostrar la bienvenida, al cambiar el idioma): se pone de nuevo. Con un canal
  // abierto (no le pasa), queda el nombre del canal.
  let q = 0;
  (function encabezado() {
    const h = document.getElementById('channel-header-name');
    if (!h) { if (++q < 100) setTimeout(encabezado, 200); return; }
    const poner = () => {
      if ((window.app && window.app.currentChannel) || h._scrambling || h.textContent === 'CV Chat') return;
      h.textContent = 'CV Chat';
      delete h.dataset.originalText; // (el efecto de letras mezcladas de algunos temas se guarda el texto de antes)
    };
    new MutationObserver(poner).observe(h, { childList: true, characterData: true, subtree: true });
    poner();
  })();
});

// Marca html.puente-con-canal mientras hay un canal abierto (la bienvenida de
// Haven esta oculta). El tema la usa en vez de un selector :has() sobre toda la
// app, que hacia recalcular los estilos de la pagina entera en cada letra.
cvTemprano('con-canal', function () {
  function start() {
    const w = document.getElementById('no-channel-msg');
    if (!w) return;
    const sync = () => document.documentElement.classList.toggle('puente-con-canal', w.style.display === 'none');
    new MutationObserver(sync).observe(w, { attributes: true, attributeFilter: ['style'] });
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
});
