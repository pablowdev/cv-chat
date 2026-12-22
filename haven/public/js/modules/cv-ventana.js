// CV Chat: la ventana (venian de tools/puente/web/aviso.js; unificacion, etapa 4).
//  - El titulo de la pestaña como Discord: "#canal | <servidor>" (o "@persona" en un mensaje directo), con los no leidos
//    adelante en el navegador ("(3) #canal | ...") y sin ellos en la app instalada, donde van en el icono. Lo arma
//    _updateTabTitle (app-channel-unread.js) con _cvLugar; al cambiar de canal se vuelve a poner (Haven no lo hacia).
//  - App instalada (PC o celular): los no leidos en el icono, como Discord: un numero con los mensajes directos sin leer
//    y, si solo hay canales sin leer, un punto. Los canales silenciados no cuentan. Lo llama _updateDesktopBadge.
//  - Al entrar, un canal en vez de la pantalla "Bienvenido a Haven": el ultimo que se abrio en este navegador (nunca un
//    mensaje privado) o, si no, el canal de inicio (PUENTE_CANAL_INICIO en .env: nombres separados por comas, el primero
//    que la persona puede ver). Los enlaces a un canal (?channel=) o de invitacion (?invite=) siguen mandando, y si el
//    canal ya no esta, el de inicio. Si mas tarde Haven vuelve a la bienvenida (borraron el canal abierto o le sacaron el
//    acceso), se abre otro. La bienvenida de Haven queda escondida hasta que html.puente-bienvenida diga lo contrario
//    (solo si de verdad no hay ningun canal).

const ULTIMO = 'puente_ultimo_canal';
const guardado = (fn) => { try { return fn(localStorage); } catch { return null; } };
const normal = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^#/, '');

export default {

// ── El titulo ──
// Donde se esta: "#canal" o "@persona" ('' si no hay canal)
_cvLugar() {
  if (!this.currentChannel) return '';
  const ch = (this.channels || []).find(c => c.code === this.currentChannel);
  if (!ch) return '';
  if (ch.is_dm) {
    const quien = ch.dm_target && (ch.dm_target.display_name || ch.dm_target.username);
    const arriba = ((document.getElementById('channel-header-name') || {}).textContent || '').trim().replace(/^@/, '');
    return (quien || arriba) ? '@' + (quien || arriba) : '';
  }
  return ch.name ? '#' + ch.name : '';
},

_cvAppInstalada() {
  try { return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches; } catch { return false; }
},

_cvTitulo() {
  // Al cambiar de canal: enseguida y un rato despues (el nombre de la otra persona de un mensaje directo llega despues)
  this.cvAl('cambio', (codigo, anterior, promesa) => {
    const otra = () => { try { this._updateTabTitle(); } catch { /* despues */ } };
    const luego = () => { setTimeout(otra, 0); setTimeout(otra, 800); };
    Promise.resolve(promesa).then(luego, luego);
  });
  try { this._updateTabTitle(); } catch { /* despues */ }
},

// Un canal que en la lista no se ve: los de la Guia y SERVER STATS (cv-club.js) y los de una categoria cerrada en este
// dispositivo (cerrada no dice que adentro hay algo sin leer: cv-chat.css). Lo que tengan sin leer no prende el icono de la
// app ni suma en el titulo de la pestaña: quedaba el punto blanco sin nada para leer (el dueño, 6/12 y 22/12/2026)
_cvFueraDeVista(code) {
  try {
    if (window.puenteClub && window.puenteClub.oculto(code)) return true;
    const canales = this.channels || [];
    let ch = canales.find(c => c && c.code === code);
    if (ch && ch.parent_channel_id) ch = canales.find(c => c && c.id === ch.parent_channel_id) || ch;
    const categoria = ch && !ch.is_dm && ch.category;
    return !!categoria && localStorage.getItem('haven_cat_collapsed_' + String(categoria).toLowerCase()) === 'true';
  } catch { return false; }
},

// ── Los no leidos en el icono de la app instalada ──
_cvGlobitoPoner() {
  if (!('setAppBadge' in navigator)) return;
  const silenciados = new Set(this._mutedChannels());
  const servidorCallado = (typeof this._serverMuteMode === 'function' && this._serverMuteMode()) || 'off';
  // (los foros se leen en la web del foro: no cuentan, y tampoco los canales que en la lista no se ven)
  let directos = 0, canales = 0;
  for (const ch of this.channels || []) {
    const n = (this.unreadCounts || {})[ch.code] || 0;
    if (!n || silenciados.has(ch.code)) continue;
    if (ch.is_dm) directos += n;
    else if (servidorCallado === 'off' && !ch.is_forum && !this._cvFueraDeVista(ch.code)) canales += n;
  }
  const valor = directos > 0 ? directos : canales > 0 ? 0 : -1; // 0 = punto, -1 = nada
  if (valor === this._cvGlobitoUltimo) return;
  this._cvGlobitoUltimo = valor;
  try {
    const p = valor < 0 ? navigator.clearAppBadge() : valor === 0 ? navigator.setAppBadge() : navigator.setAppBadge(valor);
    if (p && p.catch) p.catch(() => {});
  } catch { /* el navegador no lo deja */ }
},

_cvGlobito() {
  try { this._cvGlobitoPoner(); } catch { /* despues */ }
},

// ── Al entrar, un canal ──
_cvCanalAlEntrar() {
  const app = this;
  const inicio = String(this.cvConfig().canalInicio || '');
  const params = new URLSearchParams(location.search);
  let abierto = !!(params.get('channel') || params.get('invite'));
  let listo = false;
  const bienvenida = () => document.documentElement.classList.add('puente-bienvenida');
  // (Haven reabria al entrar la ventanita del ultimo mensaje privado; ya no la abre, pero quedaba anotada)
  guardado(s => s.removeItem('haven_active_dm_pip'));

  // Mensaje privado (de a dos o en grupo): al entrar nunca se abre uno. Un foro tampoco: se ven en la web del foro
  // (cv-foro.js _foroWebIr; antes del 5/12/2026 podia haber quedado anotado como el ultimo)
  const privado = (code) => { const ch = app.channels.find(c => c && c.code === code); return !!(ch && (ch.is_dm || ch.is_group || ch.is_self_dm || ch.is_forum)); };
  function elegir() {
    const fuera = (code) => !!(window.puenteClub && window.puenteClub.oculto(code)); // (club: la Guia y SERVER STATS)
    const esta = (code) => app.channels.some(c => c && c.code === code) && !fuera(code);
    const ultimo = guardado(s => s.getItem(ULTIMO));
    if (ultimo && esta(ultimo) && !privado(ultimo)) return ultimo;
    if (inicio) {
      for (const nombre of inicio.split(',')) {
        const ch = app.channels.find(c => c && !c.is_dm && !c.is_forum && normal(c.name) === normal(nombre) && !fuera(c.code));
        if (ch) return ch.code;
      }
    }
    const primero = app.channels.find(c => c && !c.is_dm && !c.is_group && !c.is_forum && !fuera(c.code)) || app.channels.find(c => c && !c.is_dm && !c.is_group && !c.is_forum);
    return primero ? primero.code : null;
  }
  // (el canal del chat que va abajo cuando se abre un foro sin ningun canal abierto: cv-foro.js _foroWebIr)
  app._cvCanalDelChat = elegir;

  // Cada canal que se abre queda anotado
  this.cvAl('antes-de-cambiar', (code) => { if (code) guardado(s => s.setItem(ULTIMO, String(code))); });
  // Si mas tarde Haven vuelve a la bienvenida: otro canal
  this.cvAl('bienvenida-mostrada', () => {
    if (!listo || app.currentChannel) return;
    const destino = Array.isArray(app.channels) && app.channels.length ? elegir() : null;
    if (destino) app.switchChannel(destino); else bienvenida();
  });

  const desde = Date.now();
  (function esperar() {
    if (!Array.isArray(app.channels) || !app.channels.length) {
      // 30 s sin canales: la bienvenida. Los primeros 5 s se mira cada 25 ms (con 100, el canal se abria hasta 0,1 s
      // despues de que llegaba la lista; 10/12/2026), despues cada 100
      const pasaron = Date.now() - desde;
      if (pasaron < 30000) setTimeout(esperar, pasaron < 5000 ? 25 : 100); else bienvenida();
      return;
    }
    listo = true;
    if (app.currentChannel) guardado(s => s.setItem(ULTIMO, String(app.currentChannel)));
    if (!abierto && !app.currentChannel) {
      abierto = true;
      const destino = elegir();
      if (destino) app.switchChannel(destino); else bienvenida();
    }
    // Por si un enlace (?channel= / ?invite=) no llego a abrir nada
    setTimeout(() => {
      if (app.currentChannel) return;
      const destino = elegir();
      if (destino) app.switchChannel(destino); else bienvenida();
    }, 5000);
  })();
},

};
