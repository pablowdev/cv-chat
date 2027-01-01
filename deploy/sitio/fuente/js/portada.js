// La portada del club (circulovicioso.club): lo que pasa ahora en todo CV, una tarjeta viva por seccion. Lo cuenta el
// chat (/puente/api/ahora: sin sesion solo lo que se puede ver de afuera) y quien entro lo dice la barra de CV
// (barra.js, evento cv-yo): con la sesion, "Hola" con sus mensajes, avisos y monedas, y los botones llevan al chat
(function () {
  'use strict';
  var CHAT = 'https://chat.circulovicioso.club', JUEGOS = 'https://juegos.circulovicioso.club';
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  // Los textos que pone este archivo, en el idioma en que se ve la pagina (barra.js, __cvLang; lo que ya viene escrito lo
  // traduce la barra). Los nombres de los juegos son los mismos, menos el ajedrez
  var en = !!window.__cvLang && window.__cvLang.actual() === 'en';
  var L = function (es, ingles) { return en ? ingles : es; }, B = en ? '/en' : ''; // (la misma pagina esta en / y en /en/)
  var juego = function (n) { return en && n === 'Ajedrez' ? 'Chess' : n; };
  var num = function (n) { return Number(n || 0).toLocaleString(L('es-AR', 'en-US')); };
  var plural = function (n, uno, varios) { return num(n) + ' ' + (n === 1 ? uno : varios); };
  // La foto achicada al tamaño en que se ve (la velocidad: tools/puente/miniaturas.js, en el chat): las subidas al chat
  // (no los GIF) por /puente/mini/<ancho>/..., las tapas de los juegos con ?w=<ancho>; las demas tal cual. Si la
  // achicada no carga, va la original
  var SUBIDA = /^\/uploads\/((?!deleted-attachments\/)(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp))$/i;
  function mini(u, ancho) {
    var s = String(u || '');
    if (s.indexOf(CHAT + '/') !== 0) return u;
    s = s.slice(CHAT.length);
    var m = SUBIDA.exec(s);
    if (m) return CHAT + '/puente/mini/' + ancho + '/' + m[1];
    if (/^\/puente\/tapas\/[a-z0-9-]{2,24}\.jpg(?:\?v=[\w.-]+)?$/.test(s)) return CHAT + s + (s.indexOf('?') >= 0 ? '&' : '?') + 'w=' + ancho;
    return u;
  }
  function fotoCon(img, u, ancho) {
    var chica = mini(u, ancho);
    if (chica !== u) img.onerror = function () { img.onerror = null; img.src = u; };
    img.src = chica;
  }
  function cara(nombre, foto, cls) {
    if (foto) { var i = el('img', cls || 'pt-av'); i.alt = ''; i.loading = 'lazy'; i.title = nombre || ''; fotoCon(i, foto, 160); return i; }
    var s = el('span', (cls || 'pt-av') + ' pt-letra', String(nombre || '?').trim().charAt(0).toUpperCase()); s.title = nombre || ''; return s;
  }
  function pintar(d) {
    if (!d) return;
    // Arriba, los numeros en vivo
    // (sin nadie conectado en ese momento, no se dice "0 personas": van los otros numeros)
    var bits = [];
    if (d.conectados) bits.push(plural(d.conectados, L('persona en CV Chat ahora', 'person on CV Chat now'), L('personas en CV Chat ahora', 'people on CV Chat now')));
    if (d.mensajesHoy) bits.push(plural(d.mensajesHoy, L('mensaje hoy', 'message today'), L('mensajes hoy', 'messages today')));
    if (d.partidas) bits.push(plural(d.partidas, L('partida en juego', 'game in progress'), L('partidas en juego', 'games in progress')));
    if (d.miembros) bits.push(plural(d.miembros, L('miembro', 'member'), L('miembros', 'members')));
    $('pt-vivo-t').textContent = bits.join(' · ');
    $('pt-vivo').classList.add('es-vivo');

    // CV Chat: los ultimos mensajes del canal que se puede ver de afuera, y (con la sesion) quienes estan
    var chat = $('pt-chat');
    if (d.chatPublico && d.chatPublico.mensajes && d.chatPublico.mensajes.length) {
      chat.textContent = '';
      chat.appendChild(el('p', 'pt-canal', '# ' + d.chatPublico.canal));
      d.chatPublico.mensajes.slice(-3).forEach(function (m) {
        var f = el('div', 'pt-msj');
        f.appendChild(cara(m.autor, m.foto));
        var t = el('div', 'pt-msj-t'); t.appendChild(el('b', null, m.autor)); t.appendChild(el('span', null, m.texto));
        f.appendChild(t); chat.appendChild(f);
      });
    }
    if (d.caras && d.caras.length) {
      var fila = el('div', 'pt-caras');
      d.caras.forEach(function (p) { fila.appendChild(cara(p.nombre, p.foto, 'pt-cara')); });
      if (d.conectados > d.caras.length) fila.appendChild(el('span', 'pt-cara pt-mas', '+' + num(d.conectados - d.caras.length)));
      chat.appendChild(fila);
    }
    $('pt-chat-sub').textContent = d.conectados ? plural(d.conectados, L('conectado ahora', 'online now'), L('conectados ahora', 'online now')) : L('El chat del club, en vivo', 'The club chat, live');

    // CV Foro: los temas con movimiento
    if (d.foro && d.foro.length) {
      var foro = $('pt-foro'); foro.textContent = '';
      d.foro.slice(0, 4).forEach(function (t) {
        var a = el('a', 'pt-tema'); a.href = t.url;
        a.appendChild(el('b', null, t.tema));
        a.appendChild(el('span', null, [t.canal, t.respuestas ? plural(t.respuestas, L('respuesta', 'reply'), L('respuestas', 'replies')) : L('nuevo', 'new')].filter(Boolean).join(' · ')));
        foro.appendChild(a);
      });
    }

    // CV Juegos: las tapas, lo que se esta jugando y las mesas que esperan rival
    if (d.juegos && d.juegos.length) {
      var jg = $('pt-juegos'); jg.textContent = '';
      var g = el('div', 'pt-tapas');
      d.juegos.slice(0, 6).forEach(function (j) {
        var a = el('a', 'pt-tapa'); a.href = CHAT + '/app?juegos=' + encodeURIComponent(j.param); a.title = juego(j.nombre);
        var im = el('img'); im.alt = juego(j.nombre); im.loading = 'lazy'; fotoCon(im, j.tapa, 320); a.appendChild(im);
        var p = d.porJuego && d.porJuego[j.id]; var n = p ? (p.jugando || 0) + (p.esperando || 0) : 0;
        if (n) a.appendChild(el('span', 'pt-tapa-vivo', String(n)));
        g.appendChild(a);
      });
      jg.appendChild(g);
      (d.mesas || []).slice(0, 2).forEach(function (m) {
        if (!/^\/app\?[a-z]+=[\w-]+$/.test(m.enlace || '')) return;
        var a = el('a', 'pt-mesa'); a.href = CHAT + m.enlace;
        a.appendChild(el('span', 'pt-punto'));
        a.appendChild(el('span', null, m.quien + L(' busca rival en ', ' is looking for an opponent in ') + juego(m.nombre)));
        a.appendChild(el('b', null, L('Jugar', 'Play')));
        jg.appendChild(a);
      });
    }
    if (d.partidas) $('pt-juegos-sub').textContent = plural(d.partidas, L('partida ahora', 'game now'), L('partidas ahora', 'games now')) + ((d.mesas || []).length ? ' · ' + plural(d.mesas.length, L('mesa esperando', 'table waiting'), L('mesas esperando', 'tables waiting')) : '');

    // CV Marketplace: lo ultimo, con foto y precio
    if (d.mercado && d.mercado.length) {
      var mk = $('pt-market'); mk.textContent = '';
      var gm = el('div', 'pt-mk');
      d.mercado.slice(0, 4).forEach(function (x) {
        var a = el('a', 'pt-mk-it'); a.href = x.url;
        var im = el('img'); im.alt = ''; im.loading = 'lazy'; fotoCon(im, x.foto, 320); a.appendChild(im);
        a.appendChild(el('b', null, x.precio === 'A convenir' ? L(x.precio, 'Price on request') : x.precio)); a.appendChild(el('span', null, x.titulo));
        gm.appendChild(a);
      });
      mk.appendChild(gm);
    }

    // CV Wiki: lo ultimo
    if (d.wiki && d.wiki.length) {
      var wk = $('pt-wiki'); wk.textContent = '';
      d.wiki.slice(0, 4).forEach(function (w) {
        var a = el('a', 'pt-tema'); a.href = B + '/wiki/' + encodeURIComponent(w.slug);
        a.appendChild(el('b', null, w.titulo)); a.appendChild(el('span', null, w.categoria || L('Wiki del club', 'Club wiki')));
        wk.appendChild(a);
      });
    }
  }
  // Con la sesion: "Hola", sus mensajes, avisos y monedas; y los botones de arriba llevan al chat
  function conSesion(yo) {
    if (!yo || !yo.conectado) return;
    var box = $('pt-yo'); box.textContent = '';
    box.appendChild(cara(yo.nombre, yo.avatar, 'pt-yo-av'));
    var t = el('div', 'pt-yo-t'); t.appendChild(el('b', null, L('Hola, ', 'Hi, ') + yo.nombre)); t.appendChild(el('span', null, L('Esto es lo que pasa en el club ahora.', "Here's what's happening in the club right now.")));
    box.appendChild(t);
    var chips = el('div', 'pt-yo-chips');
    var chip = function (href, texto, n, cls) { var a = el('a', 'pt-chip' + (cls ? ' ' + cls : '')); a.href = href; a.appendChild(el('span', null, texto)); if (n) a.appendChild(el('b', null, num(n))); chips.appendChild(a); };
    chip(CHAT + '/app?mensajes=1', L('Mensajes', 'Messages'), yo.mensajes);
    chip(CHAT + '/app', L('Avisos', 'Notifications'), yo.avisos);
    if (yo.monedas != null) chip(CHAT + '/app?monedas=1', '🪙 ' + num(yo.monedas) + ' CV Coins', 0, 'pt-chip--oro');
    box.appendChild(chips);
    box.hidden = false;
    var acc = $('pt-acciones'); acc.textContent = '';
    var a1 = el('a', 'btn btn--azul', L('Abrir CV Chat', 'Open CV Chat')); a1.href = CHAT + '/app'; acc.appendChild(a1);
    var a2 = el('a', 'btn', L('Ir a CV Foro', 'Go to CV Forum')); a2.href = 'https://foro.circulovicioso.club/' + L('', 'en'); acc.appendChild(a2);
  }
  document.addEventListener('cv-yo', function (e) { conSesion(e.detail); });
  if (window.__cvYo) conSesion(window.__cvYo);
  var pedir = function () { fetch(CHAT + '/puente/api/ahora' + L('', '?en=1'), { credentials: 'include', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(pintar).catch(function () {}); };
  pedir();
  setInterval(function () { if (document.visibilityState === 'visible') pedir(); }, 60e3);
  void JUEGOS;
})();
