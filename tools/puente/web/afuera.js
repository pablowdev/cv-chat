// Enlaces del chat abiertos sin la sesion de CV Chat (alguien que llega desde X, WhatsApp...):
//  - Al Marketplace (/app?mercado o /app?mercado=<id>): en vez de la pantalla de entrar, el Marketplace en
//    la web, que se ve sin cuenta (y "Escribirle" hace la cuenta y vuelve a la publicacion en el chat).
//  - A los juegos (/app?juegos): a su pagina, juegos.<dominio> (juegos.html), donde se elige uno.
//  - A la invitacion de X (/app?hola=<usuario>&invita=<quien>): a la pantalla de entrar, con "<quien> te invitó".
//  - A un juego o una mesa (/app?juegos=truco, /app?juegos=worgs, ?truco=<id>, ?pool=<id>...: las mesas, por el id de
//    cada juego con mesas, de su ficha): a la pantalla de entrar, a poner el nombre de invitado (login.js); despues vuelve ahi.
//    Si hay sesion en la web o el foro, primero entra con esa (como el login, cuenta.js) y sigue en el chat.
//  - A saludar o a buscar rivales (/app?channel=...&saludo=<juego>, &rivales=1: los botones de las salas de los juegos): si
//    hay sesion en el juego, entra con esa en esta misma carga; si no, a la pantalla de entrar.
//  - A cualquier otra parte (un canal, un mensaje, una invitacion, la app de Android la primera vez), desde el 22/12/2026: a
//    la pantalla de entrar, sin bajar antes el chat entero (../sin-sesion.js); con la cuenta, vuelve a donde iba.
// Va en la cabeza de /app, siempre despues de origen.js (asi cuenta de donde llego): en los enlaces de los juegos, el
// Marketplace y la invitacion lo pone vincular.js para todos; en los demas, sin-sesion.js solo a quien no trae la cookie
// de la cuenta.
(function () {
  'use strict';
  var q = new URLSearchParams(location.search);
  // (los juegos con mesas, de sus fichas: lo pone vincular.js al servir este archivo)
  var J = /*__PUENTE_JUEGOS__*/null || { mesas: [], invitados: {} };
  var mesa = J.mesas.some(function (k) { return q.has(k); });
  var juegos = q.has('juegos') || mesa;
  if (window.name === 'cv-ventana' || window.top !== window) return;
  try { if (localStorage.getItem('haven_token')) return; } catch (e) { return; }
  var deUnaSala = q.has('saludo') || q.has('rivales');
  if (!q.has('mercado') && !juegos && !q.has('hola') && !deUnaSala) { guardar(); location.replace('/'); return; }
  // la sesion de la web o el foro (la cookie del dominio): sincronico, para llegar antes que Haven
  try {
    var x = new XMLHttpRequest();
    x.open('POST', '/puente/api/cuenta/token', false);
    x.send();
    if (x.status === 200) {
      var d = JSON.parse(x.responseText);
      if (d && d.token) { localStorage.setItem('haven_token', d.token); localStorage.setItem('haven_user', JSON.stringify(d.user)); listo(); return; }
    }
  } catch (e) { /* sin la cuenta de la web */ }
  if (deUnaSala) { guardar(); location.replace('/'); return; }
  // la invitacion de X (/app?hola=<usuario>&invita=<quien>): a la pantalla de entrar, con "<quien> te invitó" (login.js)
  if (q.has('hola')) { var inv = q.get('invita') || ''; location.replace('/' + (/^[\w.-]{1,40}$/.test(inv) ? '?invita=' + encodeURIComponent(inv) : '')); return; }
  var dom = location.hostname.replace(/^chat\./, '');
  // a los juegos en general: su pagina (juegos.<dominio>); a un juego o una mesa: a poner el nombre de invitado
  var uno = q.get('juegos') || mesa;
  if (juegos && !uno) { location.replace('https://juegos.' + dom + '/'); return; }
  if (juegos) { location.replace('/?jugar=' + (q.has('truco') || q.get('juegos') === 'truco' ? 'truco' : 'juegos') + '&volver=' + encodeURIComponent(location.href)); return; }
  var id = q.get('mercado');
  location.replace('https://marketplace.' + dom + '/' + (/^\d+$/.test(id || '') ? '?id=' + id : ''));

  // Entro con la sesion de la web y el juego se abre ya, en esta misma carga: lo que guardo instalar.js para despues de
  // entrar no hace falta (si quedaba, la proxima vez que se cargaba el chat volvia a abrir el juego)
  function listo() { try { sessionStorage.removeItem('puente_ir'); } catch (e) { /* sin almacenamiento */ } }

  // A donde iba y desde que app, en la pestaña: lo mismo que guarda el chat cuando el que lo manda a entrar es el (con la
  // cookie de la cuenta y sin la sesion del chat): cv-inicio.js ('enlace-sin-sesion'), cv-app.js ('version-app') y app.js.
  // Lo leen la pantalla de entrar (auth.js, instalar.js) y el chat al volver
  function guardar() {
    try {
      var s = sessionStorage, canal = q.get('channel') || '', mensaje = q.get('message') || '';
      if (q.get('invite')) s.setItem('haven_pending_invite', q.get('invite'));
      if (q.get('foro-viejo') === '1') s.setItem('puente_volver', location.origin + '/app?foro-viejo=1');
      if (/^[a-f0-9]{8}$/i.test(canal)) {
        s.setItem('haven_pending_channel', canal);
        if (/^\d+$/.test(mensaje)) s.setItem('haven_pending_message', mensaje); else s.removeItem('haven_pending_message');
        // (el saludo de quien viene de un juego o del mail de bienvenida: cv-saludo.js)
        if (q.has('saludo')) s.setItem('puente_saludo', /^[a-z0-9]{1,20}$/.test(q.get('saludo')) ? q.get('saludo') : 'cv');
      }
      if (/CVChat\/[\d.]+/.test(navigator.userAgent)) return; // (la app de Windows se reconoce por el navegador)
      if (q.get('app') === 'play') s.setItem('puente_app_play', '1');
      if (s.getItem('puente_app_play')) return;
      if (q.get('app') === 'android') s.setItem('puente_app_android', q.get('v') || '1.0.0');
      else if (/^android-app:\/\/club\.circulovicioso\.chat/.test(document.referrer || '') && !s.getItem('puente_app_android')) s.setItem('puente_app_android', '1.0.0');
    } catch (e) { /* sin almacenamiento: a entrar igual */ }
  }
})();
