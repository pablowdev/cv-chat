// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Pantallas tactiles: Enter del teclado del celular hace un salto de linea, como
// en la app de Discord; el mensaje se manda con el boton de enviar. Vale para el
// cuadro de escribir, los hilos, los mensajes directos y al editar un mensaje.
// Si esta abierta una lista de sugerencias (@, #, :, /) con una marcada, Enter la elige.
// (puente-enter-salto)
cvTemprano('enter-celu', function () {
  if (!matchMedia('(pointer: coarse)').matches) return;
  const BOXES = '#message-input, #thread-input, #dm-pip-input, textarea.edit-textarea';
  const LISTS = ['mention-dropdown', 'channel-dropdown', 'emoji-dropdown', 'slash-dropdown', 'persona-dropdown', 'ferry-dropdown'];
  const listOpen = () => LISTS.some(id => { const d = document.getElementById(id); return d && d.style.display !== 'none' && d.getClientRects().length > 0 && !!d.querySelector('.active'); });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const t = e.target;
    if (!(t instanceof HTMLTextAreaElement) || !t.matches(BOXES)) return;
    if (listOpen()) return;
    // Que no lo vea Haven (que lo manda): el navegador escribe el salto de linea solo
    e.stopImmediatePropagation();
  }, true);
});

// El buscador de GIFs decia siempre "Buscar en GIPHY..." (texto fijo de Haven),
// aunque los GIFs salgan de KLIPY. Ahora dice el mismo que la linea de abajo
// ("Powered by KLIPY"), que Haven actualiza con cada busqueda. (puente-gif-texto)
cvTemprano('buscar-gifs', function () {
  const LABELS = { klipy: 'KLIPY', giphy: 'GIPHY', tenor: 'Tenor' };
  function setPlaceholder(text) {
    const input = document.getElementById('gif-search-input');
    if (!input) return;
    input.removeAttribute('data-i18n-placeholder'); // si no, Haven le vuelve a poner el texto fijo
    input.placeholder = text;
  }
  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._setGifFooter !== 'function' || !document.getElementById('gif-search-input')) { if (++tries < 120) setTimeout(wait, 500); return; }
    setPlaceholder('Buscar GIFs...');
    const orig = app._setGifFooter;
    app._setGifFooter = function (provider) {
      const r = orig.apply(this, arguments);
      try { if (LABELS[provider]) setPlaceholder('Buscar en ' + LABELS[provider] + '...'); } catch { /* queda el texto anterior */ }
      return r;
    };
  })();
});
