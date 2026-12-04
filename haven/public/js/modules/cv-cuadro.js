// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Cuando la barra de escribir crece (varias lineas, la barra de "respondiendo
// a", archivos adjuntos) o se achica, los mensajes se corren para arriba en vez
// de quedar tapados, como en Discord: lo que esta al final de la conversacion
// queda en el mismo lugar arriba de la barra.
cvTemprano('cuadro-crece', function () {
  let tries = 0;
  (function wait() {
    const msgs = document.getElementById('messages');
    const area = document.getElementById('message-input-area');
    if (!msgs || !area || typeof ResizeObserver !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    // Lo que crecio la barra es lo que se achico la lista: se corre exactamente eso
    // Solo mientras se usa la barra (escribir, Enter, pegar, adjuntar, responder): al
    // cargar la pagina o cambiar de canal la barra tambien cambia y ahi manda Haven
    let height = area.offsetHeight, used = 0, sucio = false;
    // (medir obliga al navegador a acomodar la pantalla: al desplazarse sin usar la barra, se mide recien al
    // empezar a usarla, antes de que crezca)
    const mark = () => { if (sucio || Date.now() - used >= 3000) { gap = gapNow(); sucio = false; } used = Date.now(); };
    for (const t of ['input', 'keydown', 'paste', 'drop', 'click']) area.addEventListener(t, mark, true);
    msgs.addEventListener('click', (e) => { if (e.target instanceof Element && e.target.closest('[data-action="reply"], [data-action="quote"], [data-action="edit"]')) mark(); }, true);
    // Al achicarse, el navegador ya corre la lista si estaba al final: ahi se vuelve a la
    // distancia al final que habia (al crecer, se corre lo que crecio)
    const gapNow = () => msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight;
    let gap = gapNow();
    msgs.addEventListener('scroll', () => { if (Date.now() - used < 3000) gap = gapNow(); else sucio = true; }, { passive: true });
    new ResizeObserver(() => {
      const h = area.offsetHeight;
      const d = h - height;
      height = h;
      if (!d || Date.now() - used > 3000) { gap = gapNow(); return; }
      // La barra solo mueve el chat si se estaba leyendo el final. Si la persona
      // subio a leer mas arriba, escribir o que aparezca la barra de "respondiendo
      // a" no le mueve nada de lo que esta mirando (antes se corria lo que crecia).
      if (gap > 40) { gap = gapNow(); return; }
      if (d > 0) msgs.scrollTop = Math.max(0, msgs.scrollTop + d);
      else msgs.scrollTop = Math.max(0, msgs.scrollHeight - msgs.clientHeight - Math.max(0, gap));
      gap = gapNow();
    }).observe(area);
  })();
});

// En el celular, abrir la app no abre el teclado. Si se salio de la app con el teclado abierto, la caja
// de escribir quedaba elegida y al volver Android lo volvia a abrir solo, tapando media pantalla. Al irse
// de la app (o al volver, sin haber tocado nada todavia) se suelta la caja: lo escrito queda, y el
// teclado sale al tocarla, como en Discord. En la PC no cambia nada.
cvTemprano('teclado-al-abrir', function () {
  const tactil = () => matchMedia('(pointer: coarse)').matches;
  const escribiendo = () => {
    const a = document.activeElement;
    return a && a !== document.body && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(button|checkbox|radio|range|submit|file|color)$/i.test(a.type)) || a.isContentEditable) ? a : null;
  };
  let toco = 0;
  for (const t of ['pointerdown', 'touchstart', 'keydown']) document.addEventListener(t, () => { toco = Date.now(); }, { capture: true, passive: true });
  const soltar = () => { if (!tactil()) return; const a = escribiendo(); if (a) try { a.blur(); } catch { /* sigue */ } };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { soltar(); return; }
    const vuelta = Date.now();
    // (al volver, Android puede elegirla de nuevo un instante despues)
    for (const ms of [0, 150, 500]) setTimeout(() => { if (toco < vuelta) soltar(); }, ms);
  });
  addEventListener('pagehide', soltar);
  // Al abrir la app desde cero, lo mismo durante el primer momento
  const inicio = Date.now();
  for (const ms of [300, 1000, 2500]) setTimeout(() => { if (toco < inicio) soltar(); }, ms);
});
