// CV Chat: lo que usan varias partes del chat (estaba suelto en tools/puente/web/aviso.js, entre sus modulos; unificacion,
// etapa 4). Quedan como antes, a mano de todos por su nombre (window): las partes que siguen en aviso.js las usan asi.
// Se carga antes que las demas partes (app.js).

// Vibracion cortita al abrir el perfil o el menu de una persona en el celular,
// como en la app de Discord (Android; en iPhone el navegador no lo permite)
window.haptic = function haptic() {
  try { if (navigator.vibrate && matchMedia('(pointer: coarse)').matches) navigator.vibrate(10); } catch { /* sin vibracion */ }
};

// Las fichas de los juegos (juegos-registro.js; cada juego tiene la suya en su repositorio), pedidas una sola vez
// para todo el chat. Si no contestan, se vuelven a pedir la proxima vez.
let registroJuegosP = null;
window.registroJuegos = function registroJuegos() {
  return registroJuegosP || (registroJuegosP = fetch('/puente/api/juegos/registro', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('registro ' + r.status))))
    .then((d) => (d.juegos || []).slice().sort((a, b) => a.orden - b.orden))
    .catch((e) => { registroJuegosP = null; throw e; }));
};

// Manija de las hojas que suben desde abajo (pantallas tactiles), igual en
// todas, como en Discord: arrastrando hacia arriba la hoja se agranda hasta casi
// toda la pantalla (y ahi el contenido se desplaza normal); hacia abajo se
// achica y, si se baja bastante, se cierra. El arrastre empieza solo con el
// contenido desplazado arriba del todo (o donde diga canStart).
//   sheet: la hoja; opts.close(): cerrarla; opts.scroller: lo que se desplaza
//   adentro (por defecto la hoja); opts.canStart(e): donde puede empezar;
//   opts.snap: al soltar queda abierta como al principio o agrandada del todo.
window.sheetDrag = function sheetDrag(sheet, opts) {
  'use strict';
  const scroller = opts.scroller || sheet;
  const canStart = opts.canStart || (() => scroller.scrollTop <= 0);
  const max = () => window.innerHeight * 0.95;
  let x0 = 0, y0 = null, dy = 0, h0 = 0, base = 0, active = false;
  sheet.addEventListener('touchstart', (e) => {
    y0 = null;
    if (e.touches.length !== 1 || !canStart(e)) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dy = 0; active = false;
    h0 = sheet.getBoundingClientRect().height;
    if (!sheet.__puenteBase) sheet.__puenteBase = h0; // el alto con el que se abrio
    base = sheet.__puenteBase;
    sheet.style.transition = 'none';
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (y0 === null) return;
    dy = e.touches[0].clientY - y0;
    if (!active && Math.abs(dy) < 6) return;
    // Para el costado (la barra de categorias, por ejemplo): no es arrastrar la hoja
    if (!active && Math.abs(e.touches[0].clientX - x0) > Math.abs(dy)) { y0 = null; sheet.style.transition = ''; return; }
    // Ya esta al maximo y sigue para arriba: que se desplace el contenido
    if (!active && dy < 0 && h0 >= max() - 1) { y0 = null; sheet.style.transition = ''; return; }
    active = true;
    const target = h0 - dy;
    if (target >= base) {
      sheet.style.maxHeight = '95vh';
      sheet.style.height = Math.min(max(), target) + 'px';
      sheet.style.transform = '';
    } else {
      sheet.style.height = base + 'px';
      sheet.style.transform = 'translateY(' + (base - target) + 'px)';
    }
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  const end = () => {
    if (y0 === null) return;
    sheet.style.transition = '';
    const h = h0 - dy;
    if (active && base - h > 90) opts.close();
    else {
      sheet.style.transform = '';
      if (active && opts.snap && h > base) {
        // Para arriba un poco: del todo; para abajo un poco: como se abrio
        const up = dy < 0 ? h - h0 > 40 : h0 - h < 40 && h0 >= max() - 1;
        sheet.style.height = (up ? max() : base) + 'px';
      }
    }
    y0 = null; active = false;
  };
  sheet.addEventListener('touchend', end, { passive: true });
  sheet.addEventListener('touchcancel', end, { passive: true });
};

// Las hojas de emojis y de GIFs en el celu se abren debajo del cuadro de escribir, como en Discord:
// el cuadro sube y queda arriba de la hoja (el chat se achica), asi se ve lo que se va escribiendo.
// vh: el alto de la hoja; null: se cerro (si no quedo abierta la otra, que la reemplaza).
window.puenteHojaAlto = function puenteHojaAlto(vh) {
  'use strict';
  const root = document.documentElement, sc = document.getElementById('messages'), area = document.getElementById('message-input-area');
  const e = document.getElementById('emoji-picker'), g = document.getElementById('gif-picker');
  const abierta = (e && e.style.display === 'flex') || (g && g.classList.contains('puente-gif-sheet') && g.style.display && g.style.display !== 'none');
  if (vh == null && abierta) return;
  const abajo = !!sc && sc.scrollHeight - sc.clientHeight - sc.scrollTop <= 40;
  if (vh == null) {
    root.classList.remove('puente-hoja-abierta');
    root.style.removeProperty('--puente-hoja-alto');
  } else {
    root.style.setProperty('--puente-hoja-alto', vh + 'vh');
    if (area) root.style.setProperty('--puente-cuadro-alto', area.offsetHeight + 'px');
    root.classList.add('puente-hoja-abierta');
  }
  // Si se estaba leyendo lo ultimo, sigue viendose (el chat se achico o se agrando por abajo)
  if (abajo) requestAnimationFrame(() => { sc.scrollTop = sc.scrollHeight; });
};
// Arrastrar una hoja (emojis o GIFs) tiene que ser fluido: cambiar su alto en cada movimiento del dedo
// vuelve a acomodar los miles de emojis y todo el chat (el cuadro de escribir sube con la hoja), y se
// traba. Mientras se arrastra, la hoja queda del alto maximo y se corre hacia abajo, y el cuadro de
// escribir la acompaña. Se corren con una animacion en pausa que el dedo adelanta o atrasa: no se toca
// el atributo style en cada movimiento (los estilos de Haven miran ese atributo y cada cambio cuesta).
// Al soltar, el alto de verdad, una sola vez.
window.puenteArrastre = {
  inicio(p, variable, vh, max) {
    if (p._puenteArrastre) return;
    const area = document.documentElement.classList.contains('puente-hoja-abierta') ? document.getElementById('message-input-area') : null;
    p.style.transition = 'none';
    p.style.setProperty(variable, max + 'vh');
    // translate (no transform: la hoja de GIFs tiene transform fijo en el tema). 1 ms = 0,1vh
    const hoja = p.animate([{ translate: '0 0' }, { translate: '0 ' + max + 'vh' }], { duration: max * 10, fill: 'both' });
    hoja.pause();
    const cuadro = area ? area.animate([{ translate: '0 -100vh' }, { translate: '0 100vh' }], { duration: 2000, fill: 'both' }) : null;
    if (cuadro) cuadro.pause();
    p._puenteArrastre = { max, h0: vh, hoja, cuadro };
    this.mover(p, vh);
  },
  mover(p, vh) {
    const a = p._puenteArrastre;
    if (!a) return;
    a.hoja.currentTime = (a.max - vh) * 10;
    if (a.cuadro) a.cuadro.currentTime = (a.h0 - vh + 100) * 10;
  },
  // Despues de esto, el que llama pone el alto final (setHeight); la animacion de alto vuelve despues
  fin(p) {
    const a = p._puenteArrastre;
    if (!a) return;
    p._puenteArrastre = null;
    a.hoja.cancel();
    if (a.cuadro) a.cuadro.cancel();
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!p._puenteArrastre) p.style.transition = ''; }));
  },
};
// Tocar el cuadro de escribir con una hoja abierta: se cierra y aparece el teclado, como en Discord
document.addEventListener('pointerdown', (ev) => {
  if (!document.documentElement.classList.contains('puente-hoja-abierta')) return;
  if (!(ev.target instanceof Element) || !ev.target.closest('#message-input')) return;
  const app = window.app;
  const e = document.getElementById('emoji-picker'), g = document.getElementById('gif-picker');
  if (e && e.style.display === 'flex' && app && typeof app._toggleEmojiPicker === 'function') app._toggleEmojiPicker();
  if (g && g.style.display && g.style.display !== 'none') { if (app && typeof app._closeGifPicker === 'function') app._closeGifPicker(); else g.style.display = 'none'; }
}, true);

// La columna de la izquierda, siempre en el mismo orden: Foro, Juegos y Marketplace (la usan la parte del orden de la
// columna y la de los atajos; estaba suelta en aviso.js)
window.PUENTE_ORDEN_COLUMNA = ['puente-fo-btn', 'puente-jg-btn', 'puente-mk-btn'];

// Preguntar con las ventanas de la app (con el aspecto de CV Chat), nunca con las del navegador: confirmar (si o no),
// preguntar un texto (null si se cancela) y, cuando no se pudo copiar un enlace solo, mostrarlo para copiarlo a mano
window.cvConfirmar = function cvConfirmar(mensaje, opciones) {
  const a = window.app;
  return a && typeof a._confirm === 'function' ? a._confirm(mensaje, opciones || {}) : Promise.resolve(false);
};
window.cvPreguntar = function cvPreguntar(titulo, mensaje, porDefecto) {
  const a = window.app;
  return a && typeof a._showPromptModal === 'function' ? a._showPromptModal(titulo, mensaje || '', porDefecto || '') : Promise.resolve(null);
};
window.cvCopiarAMano = function cvCopiarAMano(url) {
  const a = window.app;
  if (a && typeof a._showPromptModal === 'function') a._showPromptModal('Copiá el enlace', '', url);
};
// Desplazarse suave, salvo que se haya pedido menos movimiento (Accesibilidad: app._scrollBehavior)
window.cvDesplazamiento = function cvDesplazamiento() {
  const a = window.app;
  return a && typeof a._scrollBehavior === 'function' ? a._scrollBehavior() : 'auto';
};
