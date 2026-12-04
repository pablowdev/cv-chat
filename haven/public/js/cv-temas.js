// CV Chat: los temas de CV Chat (desde el 4/12/2026; los de Haven no existen mas).
//
// Un tema solo cambia colores. Es un bloque en css/cv-temas.css:
//
//   :root[data-cv-tema="claro"] {
//     color-scheme: light;
//     --bg-primary: #ffffff;
//     ...
//   }
//
// con las variables de color que usa el chat, y nada mas (lo comprueba test/cvTemas.test.js). Asi un tema no puede
// romper la disposicion de nada: los temas de Haven cambiaban reglas de todo tipo y desarmaban la app.
// El tema "oscuro" es el aspecto de siempre (css/cv-chat.css) y no necesita bloque.
//
// Para agregar un tema: su entrada en TEMAS (id, nombre, esquema claro u oscuro y la muestra: tres colores, el fondo,
// la superficie y el acento, que se ven en Configuracion -> Tema) y su bloque en css/cv-temas.css. Con dos temas o mas
// aparece la pantalla "Tema" en Configuracion (cv-configuracion.js).
//
// Este archivo va en el <head> de app.html e index.html: pone el tema elegido antes de pintar, sin parpadeo. Lo elegido
// se guarda en el navegador y en la cuenta (la preferencia cv_tema), asi sigue en todos los dispositivos.
(function () {
  var TEMAS = [
    { id: 'oscuro', nombre: 'Oscuro', esquema: 'dark', muestra: ['#121214', '#1e1e22', '#5865f2'] },
  ];
  var CLAVE = 'cv_tema';
  var raiz = document.documentElement;
  function buscar(id) {
    for (var i = 0; i < TEMAS.length; i++) if (TEMAS[i].id === id) return TEMAS[i];
    return null;
  }
  function leer() {
    try { return localStorage.getItem(CLAVE); } catch (e) { return null; } // sin almacenamiento: el de siempre
  }
  function guardar(id) {
    try { localStorage.setItem(CLAVE, id); } catch (e) { /* sin almacenamiento: dura lo que la pagina */ }
  }
  function avisar(id) {
    try { document.dispatchEvent(new CustomEvent('cv:tema', { detail: { tema: id } })); } catch (e) { /* navegador viejo */ }
  }
  function aplicar(id) {
    var t = buscar(id) || TEMAS[0];
    raiz.setAttribute('data-cv-tema', t.id);
    // Los controles del navegador (listas, barras de desplazamiento, calendarios) claros u oscuros como el tema
    raiz.setAttribute('data-color-scheme', t.esquema);
    return t;
  }
  var actual = aplicar(leer());

  window.cvTemas = {
    lista: function () { return TEMAS.map(function (t) { return { id: t.id, nombre: t.nombre, esquema: t.esquema, muestra: (t.muestra || []).slice() }; }); },
    actual: function () { return actual.id; },
    // Elegir un tema (desde Configuracion): se ve enseguida y se guarda aca y en la cuenta
    poner: function (id) {
      if (!buscar(id)) return false;
      actual = aplicar(id);
      guardar(actual.id);
      try {
        var app = window.app;
        if (app && app.socket && app.socket.connected) app.socket.emit('set-preference', { key: 'cv_tema', value: actual.id });
      } catch (e) { /* sin conexion: queda en este navegador */ }
      avisar(actual.id);
      return true;
    },
    // El guardado en la cuenta (llega con las preferencias, app-socket-events.js)
    desdeServidor: function (id) {
      if (!buscar(id) || id === actual.id) return;
      actual = aplicar(id);
      guardar(actual.id);
      avisar(actual.id);
    },
  };
})();
