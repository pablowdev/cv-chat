// La pagina de los juegos (juegos.html, en su propio dominio: juegos.<dominio>, Caddy la manda a /puente/juegos).
// Los juegos ya vienen en la pagina, como enlaces al chat (/app?juegos=<juego>): con sesion se juega directo;
// sin sesion afuera.js lleva a elegir el nombre de invitado (login.js). Aca se suma lo que pasa ahora (portada.js):
// en cada juego, cuantas partidas se estan jugando y cuantas mesas esperan rival (en Capa 2, cuanta gente hay en la
// ciudad), y abajo las mesas que esperan rival, que llevan a esa mesa. Se actualiza cada minuto mientras se ve.
(function () {
  'use strict';
  const chat = (document.querySelector('meta[name="chat"]') || {}).content || '';
  const box = document.getElementById('mesas');
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const plural = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);

  function lang() {
    try {
      const m = document.cookie.match(/(?:^|;\s*)cv_lang=([^;]+)/);
      if (m) {
        const c = decodeURIComponent(m[1]).trim().toLowerCase().split(/[-_]/)[0];
        if (c === 'en' || c === 'es') return c;
      }
    } catch (_) {}
    try {
      const n = ((navigator.languages && navigator.languages[0]) || navigator.language || '').toLowerCase().split(/[-_]/)[0];
      if (n === 'en') return 'en';
    } catch (_) {}
    return 'es';
  }
  const esEn = () => lang() === 'en';
  let conectado = false;

  const SUBS_EN = {
    truco: 'Argentine card game, 1v1',
    pool: '8-ball, 1v1',
    ajedrez: '1v1, with or without clock',
    globalsiege: 'Classic world conquest strategy',
    curveball: 'Neon, solo or 1v1, 5 lives',
    cs16: 'de_dust2 · up to 12 players',
    hotel: 'Rooms, Javos & furniture',
    bacity: 'Layer 1 of reality let you down. Time to move to Layer 2.',
    hanzi: 'Chinese from scratch · HSK 1 to 3',
    elasto: 'Elastic physics · levels & time ranking',
    worms: 'Turn-based battle · up to 6 players'
  };
  // (los juegos se llaman igual en los dos idiomas, menos el ajedrez)
  const NOMBRES_EN = { ajedrez: 'Chess' };
  // Un texto que viene en castellano en la pagina: en ingles va el otro, y el de la pagina queda guardado para volver
  const poner = (el, enIngles) => {
    if (!el) return;
    if (el.dataset.es === undefined) el.dataset.es = el.textContent;
    el.textContent = enIngles || el.dataset.es;
  };
  // El boton de cada tarjeta: se juega con un nombre, se prueba sin cuenta (CV Hotel) o hace falta la cuenta (vincular.js)
  const boton = (a, en) => (a.classList.contains('solo') ? (en ? 'Members only' : 'Solo usuarios')
    : a.classList.contains('prueba') ? (en ? 'Try as a guest' : 'Probar sin cuenta') : (en ? 'Play' : 'Jugar'));

  function aplicarIdioma() {
    const en = esEn();
    document.documentElement.lang = en ? 'en' : 'es';
    const rot = document.querySelector('.puente-sala-rotulo');
    if (rot) rot.innerHTML = en ? '<span>CV</span> Games' : '<span>CV</span> Juegos';
    const h = document.querySelector('.puente-sala-hero h1');
    const p = document.querySelector('.puente-sala-hero h1 + p');
    if (h) {
      h.textContent = conectado
        ? (en ? 'Choose a game' : 'Elegí un juego')
        : (en ? 'Play now, no account needed' : 'Jugá ahora, sin cuenta');
    }
    if (p) {
      p.textContent = conectado
        ? (en ? 'Against the CPU or club members, online or on the same device.' : 'Contra la compu, contra la gente del club, online o de a varios en el mismo dispositivo.')
        : (en ? 'Against the CPU or club members, online or on the same device. Pick a game and choose a nickname to play — no sign-up required.' : 'Contra la compu, contra la gente del club, online o de a varios en el mismo dispositivo. Elegí un juego y después un nombre para jugar: no hace falta registrarte.');
    }
    const pie = document.querySelector('.puente-sala-pie a');
    if (pie) {
      pie.textContent = en
        ? 'Explore the rest of the club: CV Chat, CV Forum & CV Marketplace →'
        : 'Conocé el resto del club: CV Chat, CV Foro y CV Marketplace →';
    }
    for (const a of document.querySelectorAll('.puente-sala-juego[data-juego]')) {
      const id = a.dataset.juego;
      poner(a.querySelector('.puente-sala-txt b'), en && NOMBRES_EN[id]);
      poner(a.querySelector('.puente-sala-txt small:not(.puente-sala-vivo)'), en && SUBS_EN[id]);
      const b = a.querySelector('.puente-sala-jugar');
      if (b) b.textContent = boton(a, en);
    }
  }

  // Lo que pasa en cada juego, en su tarjeta (si no pasa nada, queda solo su descripcion)
  function vivos(por) {
    const en = esEn();
    for (const a of document.querySelectorAll('.puente-sala-juego[data-juego]')) {
      const v = a.querySelector('.puente-sala-vivo');
      if (!v) continue;
      const d = por[a.dataset.juego] || {}, bits = [];
      if (d.ciudad > 0) bits.push(plural(d.ciudad, en ? 'person in the city' : 'persona en la ciudad', en ? 'people in the city' : 'personas en la ciudad'));
      if (d.jugando > 0) bits.push(plural(d.jugando, en ? 'match now' : 'partida ahora', en ? 'matches now' : 'partidas ahora'));
      if (d.esperando > 0) bits.push(plural(d.esperando, en ? 'table waiting' : 'mesa esperando', en ? 'tables waiting' : 'mesas esperando'));
      v.textContent = bits.join(' · ');
      v.hidden = !bits.length;
    }
  }
  function mesas(l) {
    if (!box) return;
    const en = esEn();
    box.textContent = '';
    if (!l.length) return;
    const ul = mk('ul', 'puente-mesas');
    for (const m of l) {
      if (!/^\/app\?[a-z]+=[\w-]+$/.test(m.enlace || '')) continue;
      const li = mk('li', 'puente-mesa');
      const t = mk('div', 'puente-mesa-txt');
      t.append(
        mk('b', '', ((en && NOMBRES_EN[m.juego]) || m.nombre) + (m.detalle ? ' ' + m.detalle : '')),
        mk('span', '', en ? (m.quien + ' is looking for an opponent') : (m.quien + ' busca rival'))
      );
      const a = mk('a', 'puente-sala-btn', en ? 'Play' : 'Jugar'); a.href = chat + m.enlace;
      li.append(t, a);
      ul.appendChild(li);
    }
    if (!ul.children.length) return;
    box.append(mk('h2', '', en ? 'Waiting for you to play' : 'Te están esperando para jugar'), ul);
  }
  let ultimo = 0, ultimoDato = null;
  function pedir() {
    ultimo = Date.now();
    fetch('/puente/api/portada').then(r => (r.ok ? r.json() : null)).then(d => {
      if (!d) return;
      ultimoDato = d;
      vivos(d.porJuego || {});
      mesas(d.abiertas || []);
    }).catch(() => {});
  }
  // Con la sesion abierta (la barra de CV lo cuenta: evento cv-yo), el titulo no dice "sin cuenta"
  document.addEventListener('cv-yo', (e) => {
    if (!e.detail || !e.detail.conectado) return;
    conectado = true;
    // CV Hotel: sin sesion su tarjeta va a su pagina, donde se prueba sin cuenta; con la sesion, al chat como las demas
    for (const a of document.querySelectorAll('.puente-sala-juego[data-chat]')) {
      a.href = a.dataset.chat; a.removeAttribute('data-chat');
      a.classList.replace('prueba', 'solo');
    }
    aplicarIdioma();
  });
  window.addEventListener('cv:idioma', () => {
    aplicarIdioma();
    if (ultimoDato) { vivos(ultimoDato.porJuego || {}); mesas(ultimoDato.abiertas || []); }
  });
  aplicarIdioma();
  pedir();
  setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - ultimo > 55e3) pedir(); }, 15e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - ultimo > 30e3) pedir(); });
})();
