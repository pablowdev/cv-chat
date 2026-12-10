// CV Chat: la conexion del chat empieza apenas carga la pagina, mientras el navegador lee los modulos del chat y las
// traducciones. Antes empezaba recien cuando estaba la app, y abrir la conexion (WebSocket: TCP, TLS y el pedido para
// pasarse) son varias idas y vueltas por la red; asi ya esta abierta cuando la app la necesita (10/12/2026).
//
// Es la misma conexion de siempre, con las mismas opciones que le daba app.js a io(); el chat se une recien cuando esta
// listo (app.js: window.__cvConexion.socket('/', { auth })), asi que no se pierde nada de lo que manda el servidor.
// Solo con la sesion abierta y si esta version de la pagina ya se abrio antes en este navegador (sus modulos estan
// guardados: la app arranca enseguida). Si la app no la toma en 8 s, se cierra y la app se conecta como siempre (el
// servidor corta a los 10 s una conexion que no se une al chat).
(function () {
  try {
    var src = document.currentScript && document.currentScript.src;
    var v = null;
    try { v = src ? new URL(src).searchParams.get('v') : null; } catch (e) { v = null; }
    window.__cvVersionPagina = v;
    if (location.pathname !== '/app' || typeof io !== 'function' || typeof io.Manager !== 'function') return;
    // (con la llave de CV Chat puesta, solo si tambien va por Manager.socket, tools/puente/llave.js: si no, el servidor
    // no la dejaria entrar; la app se conecta como siempre)
    if (io.__puente && !(io.Manager.prototype && io.Manager.prototype.socket && io.Manager.prototype.socket.__puente)) return;
    var token = null, ya = null;
    try { token = localStorage.getItem('haven_token'); ya = localStorage.getItem('cv_conexion_version'); } catch (e) { return; }
    if (!token || !v || ya !== v) return;
    var conexion = new io.Manager(location.origin, {
      transports: ['websocket', 'polling'],
      tryAllTransports: true,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 10000,
      randomizationFactor: 0.4,
    });
    window.__cvConexion = conexion;
    setTimeout(function () {
      if (window.__cvConexion !== conexion) return; // (ya la tomo la app)
      window.__cvConexion = null;
      try { conexion._close(); } catch (e) { /* ya cerrada */ }
    }, 8000);
  } catch (e) {
    window.__cvConexion = null;
  }
})();
