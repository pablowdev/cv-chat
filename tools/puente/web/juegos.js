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

  // La pagina ya viene en su idioma, con su direccion (en castellano en / y en ingles en /en: vincular.js y juegos-en.js)
  const en = document.documentElement.lang === 'en', L = (es, ingles) => (en ? ingles : es);
  const nombreDe = (m) => (en && m.juego === 'ajedrez' ? 'Chess' : m.nombre); // (los demas se llaman igual)

  // Con la sesion abierta, el titulo no dice "sin cuenta"
  function conSesion() {
    const h = document.querySelector('.puente-sala-hero h1'), p = document.querySelector('.puente-sala-hero h1 + p');
    if (h) h.textContent = L('Elegí un juego', 'Choose a game');
    if (p) p.textContent = L('Contra la compu, contra la gente del club, online o de a varios en el mismo dispositivo.', 'Against the computer or club members, online or on the same device.');
  }

  // Lo que pasa en cada juego, en su tarjeta (si no pasa nada, queda solo su descripcion)
  function vivos(por) {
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
    box.textContent = '';
    if (!l.length) return;
    const ul = mk('ul', 'puente-mesas');
    for (const m of l) {
      if (!/^\/app\?[a-z]+=[\w-]+$/.test(m.enlace || '')) continue;
      const li = mk('li', 'puente-mesa');
      const t = mk('div', 'puente-mesa-txt');
      t.append(
        mk('b', '', nombreDe(m) + (m.detalle ? ' ' + m.detalle : '')),
        mk('span', '', en ? (m.quien + ' is looking for an opponent') : (m.quien + ' busca rival'))
      );
      const a = mk('a', 'puente-sala-btn', en ? 'Play' : 'Jugar'); a.href = chat + m.enlace;
      li.append(t, a);
      ul.appendChild(li);
    }
    if (!ul.children.length) return;
    box.append(mk('h2', '', en ? 'Waiting for you to play' : 'Te están esperando para jugar'), ul);
  }
  let ultimo = 0;
  function pedir() {
    ultimo = Date.now();
    fetch('/puente/api/portada').then(r => (r.ok ? r.json() : null)).then(d => {
      if (!d) return;
      vivos(d.porJuego || {});
      mesas(d.abiertas || []);
    }).catch(() => {});
  }
  // Con la sesion abierta (la barra de CV lo cuenta: evento cv-yo), el titulo no dice "sin cuenta"
  document.addEventListener('cv-yo', (e) => {
    if (!e.detail || !e.detail.conectado) return;
    // CV Hotel: sin sesion su tarjeta va a su pagina, donde se prueba sin cuenta; con la sesion, al chat como las demas
    for (const a of document.querySelectorAll('.puente-sala-juego[data-chat]')) {
      a.href = a.dataset.chat; a.removeAttribute('data-chat');
      a.classList.replace('prueba', 'solo');
      const b = a.querySelector('.puente-sala-jugar');
      if (b) b.textContent = L('Solo usuarios', 'Members only');
    }
    conSesion();
  });
  pedir();
  setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - ultimo > 55e3) pedir(); }, 15e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - ultimo > 30e3) pedir(); });
})();
