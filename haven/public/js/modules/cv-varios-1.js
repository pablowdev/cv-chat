// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Al volver a CV Chat (Alt+Tab, otra pestaña, la ventana que estaba tapada): el que estaba leyendo lo ultimo
// sigue pegado abajo, sin el saltito para arriba. Haven descarga las imagenes cuando la pagina queda oculta un
// rato (en Windows, una ventana tapada por otra cuenta como oculta) y al volver las carga de nuevo; mientras se
// reacomoda, esto lo deja abajo en el mismo cuadro (antes de que se dibuje), durante 2 segundos. Si la persona
// scrollea en ese rato, se deja de hacer.
cvTemprano('volver-a-cv-chat', function () {
  const VENTANA = 2000;
  let hasta = 0, ro = null, abajo = false, alto = 0;
  const msgs = () => document.getElementById('messages');
  const pegado = () => { const a = window.app, m = msgs(); return !!(a && a._coupledToBottom) || !!(m && m.scrollHeight - m.scrollTop - m.clientHeight <= 4); };
  const bajar = () => { const m = msgs(); if (m && Date.now() < hasta) { m.scrollTop = m.scrollHeight; alto = m.scrollTop; } };
  function anotar() { abajo = pegado(); }
  function volver() {
    const m = msgs();
    if (!m || !window.ResizeObserver || (!abajo && !pegado())) return;
    hasta = Date.now() + VENTANA;
    if (!ro) ro = new ResizeObserver(bajar);
    ro.disconnect(); ro.observe(m); for (const c of m.children) ro.observe(c);
    bajar();
    setTimeout(() => { if (Date.now() >= hasta && ro) ro.disconnect(); }, VENTANA + 100);
  }
  const cortar = () => { hasta = 0; if (ro) ro.disconnect(); };
  addEventListener('blur', anotar);
  addEventListener('focus', volver);
  document.addEventListener('visibilitychange', () => { if (document.hidden) anotar(); else volver(); });
  // la persona scrollea: se deja de hacer
  addEventListener('wheel', cortar, { passive: true, capture: true });
  addEventListener('touchmove', cortar, { passive: true, capture: true });
  addEventListener('keydown', (e) => { if (/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End)$/.test(e.key)) cortar(); }, { capture: true });
  // algo que lo sube sin cambiar de tamaño (un reacomodo de Haven): vuelve abajo
  document.addEventListener('scroll', (e) => { const m = msgs(); if (m && e.target === m && Date.now() < hasta && m.scrollTop < alto - 1) bajar(); }, { capture: true, passive: true });
});

// Sin el temblor de los emojis animados al abrir: cuando la animacion esta en
// "al pasar el mouse", Haven deja quieto cada GIF recien despues de que carga, y
// en ese ratito se lo ve moverse. Mientras tanto queda invisible (ocupando su
// lugar, asi no se mueve el texto). Si Haven no lo pudo frenar, a los 1,5 s se
// muestra igual.
cvTemprano('emojis-quietos', function () {
  const SEL = 'img.custom-emoji, img.chat-image, img.reaction-custom-emoji';
  const timers = new WeakMap();
  function update(img) {
    const src = img.getAttribute('src') || '';
    const waiting = img.dataset.chatAnimatedSrc && img.dataset.chatAnimPlaying !== '1' && !src.startsWith('data:');
    if (waiting && !img.classList.contains('puente-congelando')) {
      img.classList.add('puente-congelando');
      timers.set(img, setTimeout(() => img.classList.remove('puente-congelando'), 1500));
    } else if (!waiting && img.classList.contains('puente-congelando')) {
      img.classList.remove('puente-congelando');
      clearTimeout(timers.get(img));
    }
  }
  function start() {
    new MutationObserver((muts) => {
      for (const m of muts) if (m.target.nodeType === 1 && m.target.matches(SEL)) update(m.target);
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-chat-animated-src', 'data-chat-anim-playing', 'src'] });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
});
