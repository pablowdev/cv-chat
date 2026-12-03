// CV Chat: cambiar de canal sin el momento en blanco.
//
// Haven vacia la lista de mensajes al cambiar de canal y la vuelve a dibujar cuando llega el historial: en un celular,
// entre un tercio y medio segundo despues, con la pantalla vacia en el medio. Aca se guarda lo que estaba dibujado en
// los ultimos canales que se vieron (los mismos elementos, sin copiarlos) y, al volver a uno, se muestra eso enseguida,
// abajo de todo, como estaba; cuando llega el historial, Haven dibuja todo de nuevo con lo que haya cambiado. Las fotos
// que ya se veian pasan directo a lo nuevo (estan en la memoria del navegador), para que no parpadeen: quedan como ya
// cargadas y el cargador de fotos de Haven (app-media.js, _lazyPump) no las vuelve a pedir.
//
// Solo los canales y los mensajes directos (un foro se dibuja como su lista de temas), los ultimos 8 y por 15 minutos.

const GUARDADOS = 8;
const VENCE_MS = 15 * 60 * 1000;

export default {

_setupCambioRapido() {
  const cambiar = this.switchChannel;
  const dibujar = this._renderMessages;
  if (typeof cambiar !== 'function' || typeof dibujar !== 'function') return;
  const guardados = new Map(); // codigo -> { frag, en, fotos: Map<direccion, { w, h }> }
  const caja = () => document.getElementById('messages');
  const sirve = (code) => {
    const ch = (this.channels || []).find((c) => c && c.code === code);
    return !!ch && !ch.is_forum;
  };

  this.switchChannel = function (code, ...resto) {
    const antes = this.currentChannel;
    const box = caja();
    if (box && antes && code && antes !== code && sirve(antes) && !box.classList.contains('forum-view')
        && box.querySelector('.message, .message-compact')) {
      try {
        const fotos = new Map();
        box.querySelectorAll('img[data-lazy="loaded"]').forEach((i) => {
          const u = i.dataset.lazySrc || i.getAttribute('src');
          if (u && !u.startsWith('data:') && !u.startsWith('blob:')) fotos.set(u, { w: i.dataset.lazyW, h: i.dataset.lazyH });
        });
        const frag = document.createDocumentFragment();
        while (box.firstChild) frag.appendChild(box.firstChild);
        guardados.delete(antes);
        guardados.set(antes, { frag, en: Date.now(), fotos });
        while (guardados.size > GUARDADOS) guardados.delete(guardados.keys().next().value);
      } catch (err) {
        console.warn('[CV Chat] cambio rapido: no se guardo el canal', err);
      }
    }
    const r = cambiar.call(this, code, ...resto);
    // Haven ya vacio la lista y pidio el historial (hasta ahi es todo de una vez): lo guardado de este canal, enseguida
    const g = guardados.get(code);
    if (g) {
      guardados.delete(code);
      if (this.currentChannel === code && box && !box.firstChild && Date.now() - g.en < VENCE_MS) {
        try {
          box.appendChild(g.frag);
          this._cvFotosGuardadas = g.fotos;
          box.scrollTop = box.scrollHeight;
        } catch (err) {
          console.warn('[CV Chat] cambio rapido: no se mostro lo guardado', err);
        }
      }
    }
    return r;
  };

  this._renderMessages = function (...a) {
    const fotos = this._cvFotosGuardadas;
    this._cvFotosGuardadas = null;
    const r = dibujar.apply(this, a);
    if (fotos && fotos.size) {
      try {
        const box = caja();
        if (box) box.querySelectorAll('img[data-lazy-src]').forEach((i) => {
          const f = fotos.get(i.dataset.lazySrc);
          if (!f || i.dataset.lazy) return; // (lo maneja el cargador de Haven)
          i.dataset.lazy = 'loaded';
          if (f.w) i.dataset.lazyW = f.w;
          if (f.h) i.dataset.lazyH = f.h;
          i.src = i.dataset.lazySrc;
        });
      } catch (err) {
        console.warn('[CV Chat] cambio rapido: fotos', err);
      }
    }
    return r;
  };
},

};
