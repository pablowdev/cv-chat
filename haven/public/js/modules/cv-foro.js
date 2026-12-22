// CV Chat: ir a un foro, desde cualquier lado, abre la web del foro (cv-foro-app.js la muestra aca adentro, en un marco).
// Los foros son canales foro (is_forum): no van en la lista de canales (_renderChannels, app-channels.js) y nunca se
// dibujan aca. Y cuando termina la seleccion de mensajes al irse a otro lado.

export default {

// Desde el 5/12/2026 los foros se ven solo en la web del foro (cv-foro-app.js, src/foroWeb.js), nunca aca con el
// diseño de antes (el dueño vio "# tech" asi: habia llegado tocando un aviso). Ir a un foro, venga de donde venga (un
// aviso, un enlace, la busqueda, el ultimo canal), abre la web del foro en ese foro, ese tema o esa respuesta
// (/ir de src/foroWeb.js), y el chat sigue en su canal. Devuelve true si code era un foro.
_foroWebIr(code, mensaje) {
  // (en la ventanita de mensajes de la web y del foro no: ahi los canales se abren en otra pestaña, cv-foro-dms.js)
  if (window.name === 'cv-ventana') return false;
  const ch = (this.channels || []).find(c => c && c.code === code);
  if (!ch || !ch.is_forum || ch.is_dm || !window.puenteForo) return false;
  const id = parseInt(mensaje, 10);
  const ruta = '/ir?' + (id > 0 ? 'mensaje=' + id : 'canal=' + encodeURIComponent(code));
  // (sin un canal abierto, primero uno del chat, abajo del foro: si no, al rato se elegia uno y eso cerraba el foro)
  if (!this.currentChannel) {
    const cual = this._cvCanalDelChat?.();
    const chat = cual && (this.channels || []).find(c => c && c.code === cual && !c.is_forum && !c.is_dm);
    if (chat) this.switchChannel(chat.code);
  }
  this._closeMobilePanels?.();
  window.puenteForo.abrir(ruta);
  return true;
},

// ── Al arrancar ────────────────────────────────────────────

_setupForo() {
  // Un foro nunca se abre aca: la web del foro (_foroWebIr). Va primero: frena el cambio antes de que nadie haga lo
  // suyo (ni se anota como el ultimo canal). Momentos de cv-base.js
  this.cvAl('antes-de-cambiar', function (code) {
    if (this._foroWebIr(code)) return false;
    // (en la ventanita de mensajes, donde _foroWebIr no abre nada, tampoco se dibuja)
    const ch = (this.channels || []).find(c => c && c.code === code);
    if (ch && ch.is_forum && !ch.is_dm) return false;
  }, { primero: true });
  // La seleccion para mover o borrar varios (solo administradores y moderadores) termina al irse a otro lado: Juegos,
  // el Marketplace o, en el celular, la lista de canales. Si no, su barra quedaba flotando encima de todo (tambien del
  // panel de canales) y parecia trabada.
  const body = document.getElementById('app-body');
  const fuera = () => {
    if (!this._moveSelectionActive) return;
    let otro = false;
    try {
      otro = !!(body && body.classList.contains('mobile-sidebar-open'))
        || !!(window.puenteJuegos && window.puenteJuegos.abierto && window.puenteJuegos.abierto())
        || !!(window.puenteMercado && window.puenteMercado.abierto && window.puenteMercado.abierto());
    } catch { otro = false; }
    if (otro) this._exitMoveSelectionMode?.();
  };
  this._cvFueraDeLaSeleccion = fuera;
  if (body) new MutationObserver(fuera).observe(body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('click', () => setTimeout(fuera, 350), true);
},

};
