// El Marketplace en la web (marketplace.circulovicioso.club, su propio dominio): las publicaciones de CV Chat (mercado.js del
// puente). La ve cualquiera, sin cuenta tambien; con la cuenta unica, ademas sus publicaciones. Publicar y
// escribirle se hace en la app (sin cuenta, primero se la hace y despues sigue en esa publicacion).
(function () {
  'use strict';
  var CHAT = 'https://chat.circulovicioso.club';
  // (la pagina esta dos veces: / en castellano y /en en ingles, con las publicaciones traducidas: mercado.js, traducciones.js)
  var EN = document.documentElement.lang === 'en', L = function (es, en) { return EN ? en : es; }, B = EN ? '/en' : '/';
  var DICHO = { servicio: 'service', producto: 'item', nuevo: 'new', usado: 'used' }, dicho = function (s) { return EN ? DICHO[s] || s : s; };
  var $ = function (id) { return document.getElementById(id); };
  var PRECIO = { ARS: L('$', 'AR$'), USD: 'US$', USDT: 'USDT ' };
  // La foto achicada (la velocidad: tools/puente/miniaturas.js, en el chat): las del Marketplace por /puente/mini/<ancho>/...;
  // si no carga, la original
  var FOTO_MK = /^(?:https:\/\/chat\.circulovicioso\.club)?\/uploads\/(puente-mercado\/[\w.-]+\.(?:png|jpe?g|webp))$/i;
  function mini(u, ancho) { var m = FOTO_MK.exec(String(u || '')); return m ? CHAT + '/puente/mini/' + ancho + '/' + m[1] : u; }
  function fotoCon(img, u, ancho) { var chica = mini(u, ancho); if (chica !== u) img.onerror = function () { img.onerror = null; img.removeAttribute('srcset'); img.src = u; }; img.src = chica; }
  // La de una tarjeta: 320 y 640, el navegador elige (igual que la lista que arma el chat, mercado.js)
  function fotoTarjeta(img, u) { var b = mini(u, 640); if (b !== u) { img.srcset = mini(u, 320) + ' 320w, ' + b + ' 640w'; img.sizes = '(max-width: 480px) 92vw, 260px'; } fotoCon(img, u, 640); }
  var desde = 0, fase = 'activas';
  var galeria = [], fotoActual = 0;
  // Las fotos de la publicacion estan una al lado de la otra en una tira que se desliza con el dedo (y se
  // acomoda en cada foto, marketplace.css). Ir a la foto n (da la vuelta en las puntas): la tira se mueve hasta ahi
  function verFoto(n, suave) {
    if (!galeria.length) return;
    n = (n + galeria.length) % galeria.length;
    var p = $('mk-i-pista');
    p.scrollTo({ left: n * p.clientWidth, behavior: suave === false ? 'auto' : 'smooth' });
    marcarFoto(n);
  }
  // La foto que se ve: el "2 / 5" y su miniatura marcada y a la vista
  function marcarFoto(n) {
    fotoActual = n;
    $('mk-i-cuenta').textContent = (n + 1) + ' / ' + galeria.length;
    var bs = $('mk-i-minis').querySelectorAll('button');
    for (var i = 0; i < bs.length; i++) bs[i].className = i === fotoActual ? 'is-actual' : '';
    var b = bs[fotoActual];
    if (b) { var m = $('mk-i-minis'); m.scrollTo({ left: b.offsetLeft - (m.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }); }
  }

  function api(p) {
    return fetch(CHAT + p, { credentials: 'include', cache: 'no-store' }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.error || L('No se pudo.', "That didn't work.")); e.status = r.status; throw e; } return d; });
    });
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function precio(it) { return it.estado === 'vendida' ? L('Vendido', 'Sold') : it.precio == null ? L('A convenir', 'Price on request') : PRECIO[it.moneda || 'ARS'] + Number(it.precio).toLocaleString(L('es-AR', 'en-US')); }
  function hace(ms) {
    var d = Math.floor((Date.now() - ms) / 864e5);
    if (EN) { var v = function (n, x) { return n + ' ' + x + (n === 1 ? '' : 's') + ' ago'; }; return d >= 365 ? v(Math.floor(d / 365), 'year') : d >= 60 ? v(Math.floor(d / 30), 'month') : d < 1 ? 'today' : d === 1 ? 'yesterday' : v(d, 'day'); }
    if (d >= 365) { var a = Math.floor(d / 365); return 'hace ' + a + (a === 1 ? ' año' : ' años'); }
    if (d >= 60) return 'hace ' + Math.floor(d / 30) + ' meses';
    return d < 1 ? 'hoy' : d === 1 ? 'ayer' : 'hace ' + d + ' días';
  }
  var app = function (id) { return CHAT + '/app?mercado=' + (id || ''); };
  var sesion = true;
  // sin cuenta: crearla (o entrar) y despues, ahi en el chat
  var conCuenta = function (url) { return sesion ? url : CHAT + '/?registro=1&volver=' + encodeURIComponent(url); };
  function cuenta(s) {
    sesion = s !== false;
    $('mk-mias').hidden = !sesion;
    $('mk-sin-cuenta').hidden = sesion;
    $('mk-publicar').href = conCuenta(app());
    $('mk-registro').href = CHAT + '/?registro=1&volver=' + encodeURIComponent(app());
  }

  function sinSesion() {
    $('cargando').hidden = true; $('mk').hidden = true; $('mk-item').hidden = true; $('sin-sesion').hidden = false;
    var aca = encodeURIComponent(location.href);
    $('s-entrar').href = CHAT + '/?volver=' + aca;
    $('s-registro').href = CHAT + '/?registro=1&volver=' + aca;
  }
  function fallo(e) {
    if (e.status === 401) return sinSesion();
    $('cargando').hidden = true;
    $('mk').hidden = false;
    $('mk-estado').textContent = e.message === 'Failed to fetch' ? L('No hay conexión con el chat. Probá de nuevo en un rato.', "Can't reach the chat right now. Try again in a while.") : e.message;
  }

  // ── La lista ──
  function tarjeta(it) {
    var li = el('li', 'mk-card' + (it.estado === 'vendida' ? ' is-vendida' : it.vencida ? ' is-vencida' : ''));
    var a = el('a'); a.href = B + '?id=' + it.id;
    a.addEventListener('click', function (ev) { if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); history.pushState(null, '', a.href); ver(); });
    var f = el('div', 'mk-card__foto');
    if (it.foto) { var i = el('img'); i.alt = ''; i.loading = 'lazy'; fotoTarjeta(i, it.foto); f.appendChild(i); }
    else f.appendChild(el('span', '', it.tipo === 'servicio' ? L('servicio', 'service') : L('sin foto', 'no photo')));
    if (it.vencida && it.estado === 'activa') f.appendChild(el('span', 'mk-card__sello', L('vencida', 'expired')));
    a.appendChild(f);
    var b = el('div', 'mk-card__datos');
    b.appendChild(el('p', 'mk-card__precio', precio(it)));
    b.appendChild(el('p', 'mk-card__titulo', it.titulo));
    b.appendChild(el('p', 'chico', [it.zona, hace(it.renovado)].filter(Boolean).join(' · ')));
    a.appendChild(b);
    li.appendChild(a);
    return li;
  }
  function pedirLista(mas) {
    var q = new URLSearchParams(location.search), p = new URLSearchParams();
    var mias = q.get('ver') === 'mias';
    ['q', 'tipo', 'orden', 'ver'].forEach(function (k) { if (q.get(k)) p.set(k, q.get(k)); });
    if (!mas) { desde = 0; fase = 'activas'; }
    if (fase === 'vencidas') p.set('ver', 'vencidas');
    p.set('desde', String(desde));
    if (EN) p.set('en', '1');
    return api('/puente/api/mercado/web/lista?' + p).then(function (d) {
      cuenta(d.sesion);
      $('cargando').hidden = true; $('mk').hidden = false; $('mk-item').hidden = true;
      var g = $('mk-grilla'), vg = $('mk-vgrilla');
      if (!mas) { g.textContent = ''; vg.textContent = ''; $('mk-vencidas').hidden = true; }
      d.items.forEach(function (it) { (fase === 'vencidas' ? vg : g).appendChild(tarjeta(it)); });
      desde += d.items.length;
      if (fase === 'vencidas' && vg.children.length) $('mk-vencidas').hidden = false;
      // Terminadas las activas, siguen las vencidas (no en "Mis publicaciones", que ya las muestra)
      if (!d.mas && fase === 'activas' && !mias) { fase = 'vencidas'; desde = 0; return pedirLista(true); }
      $('mk-mas').hidden = !d.mas;
      $('mk-mias').textContent = mias ? L('Ver todo', 'See all') : L('Mis publicaciones', 'My listings');
      $('mk-mias').href = mias ? B : '?ver=mias';
      var activas = g.children.length;
      $('mk-estado').textContent = activas ? '' : mias ? L('Todavía no publicaste nada. Se publica desde CV Chat.', "You haven't listed anything yet. You can do it from CV Chat.")
        : q.get('q') || q.get('tipo') ? L('No hay publicaciones activas con eso.', 'No active listings match that.') : vg.children.length ? L('No hay publicaciones activas ahora.', 'There are no active listings right now.') : L('Todavía no hay publicaciones.', 'There are no listings yet.');
      document.title = (mias ? L('Mis publicaciones · ', 'My listings · ') : '') + 'Marketplace - Círculo Vicioso Club';
    });
  }

  // ── Una publicacion ──
  function verItem(id) {
    return api('/puente/api/mercado/web/item?id=' + encodeURIComponent(id) + (EN ? '&en=1' : '')).then(function (d) {
      var it = d.item;
      cuenta(d.sesion);
      $('cargando').hidden = true; $('mk').hidden = true; $('mk-item').hidden = false;
      document.title = it.titulo + ' · Marketplace - Círculo Vicioso Club';
      $('mk-i-tipo').textContent = dicho(it.tipo === 'servicio' ? 'servicio' : it.condicion || 'producto');
      $('mk-i-titulo').textContent = it.titulo;
      $('mk-i-precio').textContent = precio(it);
      $('mk-i-linea').textContent = [it.zona, L('publicado ', 'listed ') + hace(it.renovado)].filter(Boolean).join(' · ');
      // Vencida: sigue a la vista, con su aviso. La de alguien del foro sin cuenta ya no se puede consultar
      var vencida = it.vencida && it.estado === 'activa', sinCuenta = !!(it.foro && it.foro.sinCuenta);
      $('mk-i-aviso').hidden = !vencida;
      $('mk-i-aviso').textContent = !vencida ? '' : it.mia ? L('Venció: ya no aparece entre las activas. Republicala con un toque desde CV Chat y vuelve arriba de todo.', 'It expired: it no longer shows among the active ones. Relist it with one tap from CV Chat and it goes back to the top.')
        : sinCuenta ? L('Publicado en el foro en ', 'Posted on the forum in ') + new Date(it.creado).getFullYear() + L(': ya no está disponible.', ': no longer available.')
          : L('Vencida: no se renovó en 90 días, así que puede que ya no esté disponible. Preguntale a quien la publicó.', 'Expired: it was not renewed in 90 days, so it may no longer be available. Ask whoever listed it.');
      document.querySelector('.mk-item').classList.toggle('is-vencida', vencida);
      var t = $('mk-i-texto'); t.textContent = '';
      // En ingles: que la traduccion es automatica, con el original a mano (o que todavia falta)
      if (EN && it.tr !== 'igual') { var av0 = el('p', 'chico mk-item__tr', it.tr === 'si' ? 'Auto-translated from Spanish · ' : 'Not translated yet: this is the original, in Spanish'); if (it.tr === 'si') { var o0 = el('a', '', 'See original'); o0.href = '/?id=' + it.id + '&original=1'; o0.hreflang = 'es'; av0.appendChild(o0); } t.appendChild(av0); }
      (it.descripcion || '').split(/\n{2,}/).forEach(function (par) { if (par.trim()) t.appendChild(el('p', '', par)); });
      var foto = $('mk-i-foto'), minis = $('mk-i-minis'), pista = $('mk-i-pista'); minis.textContent = '';
      var fotos = it.fotos || [];
      foto.hidden = !fotos.length;
      document.querySelector('.mk-item__cuerpo').classList.toggle('sin-fotos', !fotos.length);
      galeria = fotos;
      // la primera es la que ya estaba (la pagina puede venir con ella puesta); las demas, al lado
      while (pista.lastElementChild && pista.lastElementChild !== foto) pista.removeChild(pista.lastElementChild);
      if (fotos.length) foto.src = fotos[0];
      fotos.slice(1).forEach(function (src) { var i = el('img'); i.src = src; i.alt = ''; i.draggable = false; pista.appendChild(i); });
      if (fotos.length > 1) fotos.forEach(function (src, n) {
        var b = el('button'); b.type = 'button'; b.setAttribute('aria-label', L('Foto ', 'Photo ') + (n + 1));
        var i = el('img'); i.alt = ''; i.loading = 'lazy'; fotoCon(i, src, 160); b.appendChild(i);
        b.addEventListener('click', function () { verFoto(n); });
        minis.appendChild(b);
      });
      $('mk-i-ant').hidden = $('mk-i-sig').hidden = $('mk-i-cuenta').hidden = fotos.length < 2;
      if (fotos.length) verFoto(0, false);
      var v = $('mk-i-vendedor'); v.textContent = '';
      if (it.vendedor) {
        var av = el('div', 'mk-item__avatar');
        if (it.vendedor.avatar) { var im = el('img'); im.alt = ''; fotoCon(im, it.vendedor.avatar, 160); av.appendChild(im); } else av.textContent = (it.vendedor.nombre || '?').charAt(0).toUpperCase();
        v.appendChild(av);
        var info = el('div');
        // (su nombre lleva a su perfil: la pagina de cada persona, en el foro)
        var nom = el('p', 'mk-item__nombre');
        if (it.vendedor.usuario) {
          var lk = el('a', null, it.vendedor.nombre + ' (@' + it.vendedor.usuario + ')');
          lk.href = CHAT.replace('://chat.', '://foro.') + L('', '/en') + '/u/' + encodeURIComponent(String(it.vendedor.usuario).toLowerCase());
          lk.title = L('Ver su perfil', 'See their profile');
          nom.appendChild(lk);
        } else nom.textContent = it.vendedor.nombre;
        info.appendChild(nom);
        var r = it.vendedor.reputacion;
        info.appendChild(el('p', 'chico', !r ? '' : r.porcentaje == null ? L('Sin opiniones todavía', 'No reviews yet') : r.porcentaje + L('% positivas · ', '% positive · ') + r.positivas + ' 👍 · ' + r.negativas + ' 👎' + (r.ventas ? ' · ' + r.ventas + (r.ventas === 1 ? L(' venta', ' sale') : L(' ventas', ' sales')) : '')));
        v.appendChild(info);
      }
      $('mk-i-escribir').hidden = it.mia || it.estado !== 'activa' || sinCuenta;
      $('mk-i-escribir').href = conCuenta(app(it.id));
      $('mk-i-escribir').textContent = sesion ? L('Escribirle en CV Chat', 'Message on CV Chat') : L('Escribirle (creá tu cuenta)', 'Message them (create your account)');
      $('mk-i-abrir').hidden = !sesion;
      $('mk-i-abrir').href = app(it.id);
      $('mk-i-abrir').textContent = it.mia ? (vencida ? L('Republicar en CV Chat', 'Relist on CV Chat') : L('Editar en CV Chat', 'Edit on CV Chat')) : L('Ver en CV Chat', 'View on CV Chat');
      $('mk-i-abrir').className = 'btn' + (it.mia && vencida ? ' btn--degrade' : '');
      window.scrollTo(0, 0);
    });
  }

  function ver() {
    var q = new URLSearchParams(location.search), otra = new URLSearchParams(location.search); otra.delete('original');
    document.documentElement.setAttribute('data-otro', location.origin + (EN ? '/' : '/en') + (String(otra) ? '?' + otra : ''));
    $('mk-q').value = q.get('q') || ''; $('mk-tipo').value = q.get('tipo') || ''; $('mk-orden').value = q.get('orden') || '';
    return (/^\d+$/.test(q.get('id') || '') ? verItem(q.get('id')) : pedirLista(false)).catch(fallo);
  }

  $('mk-filtros').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var p = new URLSearchParams();
    if ($('mk-q').value.trim()) p.set('q', $('mk-q').value.trim());
    if ($('mk-tipo').value) p.set('tipo', $('mk-tipo').value);
    if ($('mk-orden').value) p.set('orden', $('mk-orden').value);
    history.pushState(null, '', B + (p.toString() ? '?' + p : ''));
    ver();
  });
  ['mk-tipo', 'mk-orden'].forEach(function (id) { $(id).addEventListener('change', function () { $('mk-filtros').requestSubmit(); }); });
  $('mk-mas').addEventListener('click', function () { $('mk-mas').disabled = true; pedirLista(true).catch(fallo).then(function () { $('mk-mas').disabled = false; }); });
  $('mk-mias').addEventListener('click', function (ev) { ev.preventDefault(); history.pushState(null, '', $('mk-mias').getAttribute('href')); ver(); });
  $('mk-volver').addEventListener('click', function (ev) {
    ev.preventDefault();
    history.pushState(null, '', B); ver();
  });
  window.addEventListener('popstate', ver);
  // Las fotos de la publicacion: deslizando la tira con el dedo, con las flechas o con las flechas del teclado
  $('mk-i-ant').addEventListener('click', function () { verFoto(fotoActual - 1); });
  $('mk-i-sig').addEventListener('click', function () { verFoto(fotoActual + 1); });
  $('mk-i-pista').addEventListener('scroll', function () {
    var p = $('mk-i-pista'), n = Math.round(p.scrollLeft / Math.max(1, p.clientWidth));
    if (galeria.length && n !== fotoActual && n < galeria.length) marcarFoto(n);
  }, { passive: true });
  // (si cambia el ancho, por ejemplo al girar el celular, que quede en la misma foto)
  window.addEventListener('resize', function () { if (galeria.length) verFoto(fotoActual, false); });
  document.addEventListener('keydown', function (ev) {
    if ($('mk-item').hidden || galeria.length < 2 || /^(INPUT|TEXTAREA|SELECT)$/.test((ev.target && ev.target.tagName) || '')) return;
    if (ev.key === 'ArrowLeft') verFoto(fotoActual - 1);
    else if (ev.key === 'ArrowRight') verFoto(fotoActual + 1);
  });
  ver();
})();
