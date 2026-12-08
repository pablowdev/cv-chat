// "Tu historia" (/puente/historia): los datos vienen de
// logros.js (/puente/api/logros/historia) y la tarjeta para compartir se dibuja
// aca, en un canvas, como imagen.
(function () {
  'use strict';
  const APP = '__PUENTE_APP__';
  const main = document.getElementById('historia');
  const token = (() => { try { return localStorage.getItem('haven_token'); } catch { return null; } })();
  if (!token) { location.replace('/'); return; }
  // Abierta en una ventana sobre la app (aviso.js): "Cerrar" y los enlaces a
  // mensajes los maneja la app, sin volver a cargarla
  const EMBED = new URLSearchParams(location.search).has('embebida') && window.parent !== window;
  const tell = (msg) => window.parent.postMessage({ puente: 'historia', ...msg }, location.origin);
  let enStories = false;
 const back = document.querySelector('.volver');
 const setBack = (txt) => { if (!back) return; back.querySelector('span').textContent = txt; back.setAttribute('aria-label', txt); };
  if (back) {
    back.addEventListener('click', (e) => {
      if (enStories) { e.preventDefault(); enStories = false; vistaLista = false; cargar(null); return; }
      if (EMBED) { e.preventDefault(); tell({ accion: 'cerrar' }); }
      });
  }
  if (EMBED) {
    document.documentElement.classList.add('embebida');
    setBack('Cerrar');
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') tell({ accion: 'cerrar' }); });
    document.addEventListener('click', (e) => {
      const a = e.target instanceof Element && e.target.closest('a[href]');
      if (!a || a.classList.contains('volver') || a.hasAttribute('download')) return;
      const u = new URL(a.href, location.href);
      // Un mensaje de la app (aunque el enlace tenga la direccion publica): se abre en la app
      const msg = /^\/app(?:\.html)?$/.test(u.pathname) && u.searchParams.has('message');
      if (u.origin !== location.origin && !msg) return; // enlaces de afuera: como siempre
      e.preventDefault();
      tell({ accion: 'abrir', url: location.origin + u.pathname + u.search });
    });
  }

  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIAS = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];
  const num = n => Number(n || 0).toLocaleString('es-AR');
  const parse = s => new Date(String(s).replace(' ', 'T') + (/[zZ]$/.test(s) ? '' : 'Z'));
  const fecha = s => { const d = parse(s); return `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  // Un emoji: el normal como texto, el personalizado como su imagen
  const emojiEl = (x) => {
    if (!x.url) return el('span', null, x.e);
    const i = el('img', 'emoji-img'); i.src = x.url; i.alt = ':' + x.nombre + ':'; i.title = ':' + x.nombre + ':';
    return i;
  };
  // Texto de una cita, con los :nombre: de los emojis personalizados como imagen
  const rich = (box, text, map) => {
    let last = 0;
    for (const m of text.matchAll(/:([\w~-]+):/g)) {
      if (!map || !map[m[1]]) continue;
      box.appendChild(document.createTextNode(text.slice(last, m.index)));
      box.appendChild(emojiEl({ nombre: m[1], url: map[m[1]] }));
      last = m.index + m[0].length;
    }
    box.appendChild(document.createTextNode(text.slice(last)));
    return box;
  };
  const card = (title) => { const c = el('section', 'tarjeta'); c.appendChild(el('h2', null, title)); main.appendChild(c); return c; };
  function momento(horas) {
    const franjas = [['de la madrugada', [0, 1, 2, 3, 4, 5]], ['de la mañana', [6, 7, 8, 9, 10, 11]], ['de la tarde', [12, 13, 14, 15, 16, 17, 18, 19]], ['de la noche', [20, 21, 22, 23]]];
    let best = franjas[0], max = -1;
    for (const f of franjas) { const n = f[1].reduce((a, h) => a + horas[h], 0) / f[1].length; if (n > max) { max = n; best = f; } }
    return best[0];
  }

  let anioActual = new URLSearchParams(location.search).get('anio') === '2026' ? 2026 : null;
  function cargar(anio) {
    anioActual = anio;
    main.textContent = '';
    const st = el('p', 'cargando', anio ? `Armando tu Resumen ${anio}…` : 'Cargando tu historia…');
    st.id = 'estado'; main.appendChild(st);
    fetch('/puente/api/logros/historia' + (anio ? '?anio=' + anio : ''), { headers: { Authorization: 'Bearer ' + token } })
      .then(r => { if (r.status === 401) { location.replace('/'); throw new Error('sin sesion'); } return r.json(); })
      .then(render)
      .catch(err => { if (err.message !== 'sin sesion') st.textContent = 'No se pudo cargar tu historia. Probá de nuevo en un rato.'; });
  }
  cargar(anioActual);

  let vistaLista = false, stopStory = null;
  function render(d) {
    if (stopStory) { stopStory(); stopStory = null; }
    main.textContent = '';
   if (d.resumenAnio && d.mensajes && !vistaLista) {
     enStories = true;
     setBack('Tu tarjeta');
     renderStories(d);
     return;
   }
    enStories = false;
    if (EMBED) setBack('Cerrar');
    const tabs = el('div', 'botones'); tabs.style.margin = '4px 0 14px';
    const b2026 = el('button', 'boton', '✨ Ver Resumen 2026'); b2026.type = 'button';
    b2026.addEventListener('click', () => { vistaLista = false; if (d.anio !== 2026) cargar(2026); else render(d); });
    tabs.appendChild(b2026);
    if (d.anio) {
      const bTodo = el('button', 'boton gris', 'Toda tu historia'); bTodo.type = 'button';
      bTodo.addEventListener('click', () => { vistaLista = false; cargar(null); });
      tabs.appendChild(bTodo);
    }
    main.appendChild(tabs);
    // Portada
    const top = el('section', 'portada');
    if (d.avatar) { const img = el('img'); img.src = d.avatar; img.alt = ''; top.appendChild(img); }
    else top.appendChild(el('div', 'inicial', (d.nombre || '?').slice(0, 1).toUpperCase()));
    top.appendChild(el('h1', null, d.nombre));
    const ra = d.resumenAnio;
    top.appendChild(el('p', 'sub', ra ? `${ra.arquetipo.emoji} ${ra.arquetipo.titulo} · Resumen ${ra.anio} en ${d.comunidad}` : (d.desde ? `En ${d.comunidad} desde el ${fecha(d.desde)}` : `Tu historia en ${APP} recién empieza`)));
    if (d.medallas && d.medallas.length) {
      const ul = el('ul', 'medallas');
      for (const m of d.medallas) { const li = el('li', 'medalla'); li.title = m.detalle; li.append(el('span', null, m.emoji), el('span', null, m.nombre)); ul.appendChild(li); }
      top.appendChild(ul);
    }
    main.appendChild(top);

    if (!d.vinculado) {
      const c = card('¿Ya escribías en Discord?');
      c.classList.add('aviso');
      c.appendChild(el('p', null, `Vinculá tu cuenta de Discord y acá aparecen todos tus mensajes de ${d.comunidad}, desde el primero.`));
      const a = el('a', 'boton', 'Vincular Discord'); a.href = '/puente/vincular'; c.appendChild(a);
    }

    if (!d.mensajes) { main.appendChild(el('p', 'cargando', 'Todavía no escribiste nada. ¡Mandá tu primer mensaje!')); return buttons(d); }

    if (ra) {
      const c26 = card(`Tu ${ra.anio} en el club`);
      const cf = el('div', 'cifras');
      const addC = (b, s) => { const x = el('div', 'cifra'); x.append(el('b', null, b), el('span', null, s)); cf.appendChild(x); };
      addC(num(ra.diasActivos), 'días activos');
      if (ra.monedasGanadas) addC('🪙 ' + num(ra.monedasGanadas), 'CV Coins ganadas');
      if (ra.partidas) addC(num(ra.partidas), `partidas (${num(ra.ganadas)} ganadas)`);
      if (ra.foroPosts) addC(num(ra.foroPosts), 'aportes en el foro');
      c26.appendChild(cf);
    }
    // Cuanto
    let c = card(ra ? `Lo que escribiste en ${ra.anio}` : 'Lo que escribiste');
    const big = el('div', 'grande'); big.append(num(d.mensajes) + ' ', el('small', null, 'mensajes')); c.appendChild(big);
    const cifras = el('div', 'cifras');
    const cifra = (b, s) => { const x = el('div', 'cifra'); x.append(el('b', null, b), el('span', null, s)); cifras.appendChild(x); };
    cifra(`#${num(d.puesto)}`, `de ${num(d.de)} personas que escribieron`);
    cifra(num(d.palabras), 'palabras');
    cifra(num(d.reacciones), 'reacciones que recibiste');
    if (d.desdeApp) cifra(num(d.desdeApp), `desde ${APP}`);
    c.appendChild(cifras);

    // El primero
    if (d.primero) {
      c = card('Tu primer mensaje');
      c.appendChild(rich(el('div', 'cita'), d.primero.texto || '(una imagen o un archivo)', d.personalizados));
      const meta = el('div', 'meta', `#${d.primero.canal} · ${fecha(d.primero.fecha)} · `);
      const a = el('a', null, 'ver mensaje'); a.href = d.primero.url; meta.appendChild(a); c.appendChild(meta);
    }

    // Canales
    if (d.canales.length) {
      c = card('Tus canales');
      const ul = el('ul', 'lista');
      for (const x of d.canales) { const li = el('li'); li.append(el('span', null, '#' + x.nombre), el('span', null, num(x.n) + ' mensajes')); ul.appendChild(li); }
      c.appendChild(ul);
    }

    // Por año
    if (d.anios.length > 1) {
      c = card('Año por año');
      const max = Math.max(...d.anios.map(a => a.n));
      const bars = el('div', 'barras'), axis = el('div', 'ejes');
      for (const a of d.anios) {
        const b = el('div', a.n === max ? 'top' : ''); b.style.height = Math.max(2, Math.round(100 * a.n / max)) + '%'; b.title = `${a.anio}: ${num(a.n)} mensajes`;
        bars.appendChild(b); axis.appendChild(el('span', null, "'" + String(a.anio).slice(2)));
      }
      c.append(bars, axis);
      const best = d.anios.find(a => a.n === max);
      c.appendChild(el('p', 'meta', `Tu año: ${best.anio}, con ${num(best.n)} mensajes.`));
    }

    // Cuando
    c = card('Cuándo escribís');
    const dmax = Math.max(...d.dias);
    c.appendChild(el('p', null, `Sos ${momento(d.horas)}, y los ${DIAS[d.dias.indexOf(dmax)]} son tu día.`));
    const hmax = Math.max(...d.horas);
    const bars = el('div', 'barras'), axis = el('div', 'ejes');
    d.horas.forEach((n, h) => {
      const b = el('div', n === hmax ? 'top' : ''); b.style.height = Math.max(2, Math.round(100 * n / (hmax || 1))) + '%'; b.title = `${h} h: ${num(n)}`;
      bars.appendChild(b); axis.appendChild(el('span', null, h % 6 === 0 ? String(h) : ''));
    });
    c.append(bars, axis);

    // Con quien
    if (d.respuestas.length) {
      c = card('A quién más le respondés');
      const ul = el('ul', 'lista');
      for (const x of d.respuestas) { const li = el('li'); li.append(el('span', null, x.nombre), el('span', null, num(x.n) + ' respuestas')); ul.appendChild(li); }
      c.appendChild(ul);
    }

    if (d.emojis.length) {
      c = card('Tus emojis');
      const row = el('div', 'grande emojis-fila');
      for (const e of d.emojis) row.appendChild(emojiEl(e));
      c.appendChild(row);
    }

    if (d.masReaccionado) {
      c = card('Tu mensaje más reaccionado');
      c.appendChild(rich(el('div', 'cita'), d.masReaccionado.texto || '(una imagen o un archivo)', d.personalizados));
      const meta = el('div', 'meta', `${num(d.masReaccionado.n)} reacciones · #${d.masReaccionado.canal} · `);
      const a = el('a', null, 'ver mensaje'); a.href = d.masReaccionado.url; meta.appendChild(a); c.appendChild(meta);
    }

    // Racha
    c = card(`Tu racha en ${APP}`);
    const r = el('div', 'racha');
    const r2 = el('div');
    r2.appendChild(el('div', 'grande', d.racha.actual ? `${d.racha.actual} ${d.racha.actual === 1 ? 'día' : 'días'}` : '0 días'));
    r2.appendChild(el('div', 'meta', d.racha.actual && !d.racha.hoy ? '¡Escribí algo hoy para no perderla!' : `Tu mejor racha: ${d.racha.mejor} ${d.racha.mejor === 1 ? 'día' : 'días'} seguidos`));
    r.append(el('div', 'fuego', '🔥'), r2);
    c.appendChild(r);

    buttons(d);
  }

  const linkCache = new WeakMap();
  async function subirTarjeta(blob, titulo, descripcion) {
    if (linkCache.has(blob)) return linkCache.get(blob);
    const png = await new Promise((ok, mal) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result || ''));
      fr.onerror = () => mal(new Error('No se pudo leer la imagen'));
      fr.readAsDataURL(blob);
    });
    const r = await fetch('/puente/api/logros/compartir', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ png, titulo, descripcion }),
    });
    const j = await r.json();
    if (!r.ok || !j.url) throw new Error(j.error || 'No se pudo generar el enlace');
    linkCache.set(blob, j);
    return j;
  }

  const ICO_COMP = {
    share: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13"/></svg>',
    link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.3-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg>',
    wa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 13.9c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.6-.1a14 14 0 0 1-1.5-.5 11.4 11.4 0 0 1-4.4-3.9 5 5 0 0 1-1-2.7 2.9 2.9 0 0 1 .9-2.2c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.1.1.3 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6a8.4 8.4 0 0 0 1.6 2 7.6 7.6 0 0 0 2.3 1.4c.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.1.1.6-.1 1.2z"/></svg>',
    tg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.9 4.3 18.7 19.5c-.2 1-.9 1.3-1.7.8l-4.8-3.6-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2 1.8 11.7c-1-.3-1-1 .2-1.5L20.6 3c.9-.3 1.6.2 1.3 1.3z"/></svg>',
    fb: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 8V6.5c0-.8.2-1.3 1.4-1.3H17V2.2C16.7 2.1 15.7 2 14.6 2 12.2 2 10.6 3.4 10.6 6.1V8H8v3.3h2.6V22H14V11.3h2.6L17 8z"/></svg>',
    dl: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
  };

  function barraCompartir(getBlob, getMeta, nombreFn) {
    const row = el('div', 'st-share');
    const note = el('p', 'st-note');
    const say = (t) => { note.textContent = t; };
    const abrirHoja = () => {
      const fondo = el('div', 'mc-fondo');
      const hoja = el('div', 'mc-hoja'); hoja.setAttribute('role', 'menu');
      const cerrar = () => fondo.remove();
      fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(); });
      const conLink = async () => {
        say('Preparando enlace con tarjeta…');
        const blob = await getBlob(), meta = getMeta();
        const up = await subirTarjeta(blob, meta.titulo, meta.texto);
        say('');
        return { blob, meta, up };
      };
      const addIt = (bg, ico, label, fn) => {
        const b = el('button', 'mc-it'); b.type = 'button';
        const ic = el('span', 'mc-ic'); ic.style.background = bg; ic.innerHTML = ico;
        b.append(ic, document.createTextNode(label));
        b.addEventListener('click', async () => {
          b.disabled = true;
          try { await fn(); cerrar(); }
          catch { say('No se pudo compartir: probá con "Descargar imagen".'); }
          finally { b.disabled = false; }
        });
        hoja.appendChild(b);
      };
      addIt('#2f3136', ICO_COMP.link, 'Copiar enlace', async () => {
        const { up } = await conLink();
        if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(up.url); say('¡Enlace copiado con vista previa!'); }
        else say(up.url);
      });
      addIt('#000000', ICO_COMP.x, 'Compartir en X', async () => {
        const { meta, up } = await conLink();
        window.open(`https://x.com/intent/post?text=${encodeURIComponent(meta.texto)}&url=${encodeURIComponent(up.url)}`, '_blank', 'noopener,noreferrer');
      });
      addIt('#25d366', ICO_COMP.wa, 'WhatsApp', async () => {
        const { meta, up } = await conLink();
        window.open(`https://wa.me/?text=${encodeURIComponent(meta.texto + ' ' + up.url)}`, '_blank', 'noopener,noreferrer');
      });
      addIt('#229ed9', ICO_COMP.tg, 'Telegram', async () => {
        const { meta, up } = await conLink();
        window.open(`https://t.me/share/url?url=${encodeURIComponent(up.url)}&text=${encodeURIComponent(meta.texto)}`, '_blank', 'noopener,noreferrer');
      });
      addIt('#1877f2', ICO_COMP.fb, 'Facebook', async () => {
        const { up } = await conLink();
        window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(up.url)}`, '_blank', 'noopener,noreferrer');
      });
      addIt('#4e5058', ICO_COMP.dl, 'Descargar imagen (PNG)', async () => {
        const blob = await getBlob();
        const a = el('a'); a.href = URL.createObjectURL(blob); a.download = nombreFn();
        document.body.appendChild(a); a.click(); a.remove();
        say('Listo, quedó en tus descargas.');
      });
      if (navigator.share) {
        addIt('#3a3b41', ICO_COMP.link, 'Más opciones…', async () => {
          const blob = await getBlob(), meta = getMeta();
          const file = new File([blob], nombreFn(), { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            try { await navigator.share({ files: [file], title: meta.titulo, text: meta.texto }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
          }
          const up = await subirTarjeta(blob, meta.titulo, meta.texto);
          try { await navigator.share({ title: meta.titulo, text: meta.texto, url: up.url }); } catch { /* cancelado */ }
        });
      }
      fondo.appendChild(hoja);
      document.body.appendChild(fondo);
    };
    const bComp = el('button', 'st-sbtn pri'); bComp.type = 'button';
    bComp.innerHTML = ICO_COMP.share + '<span>Compartir</span>';
    bComp.addEventListener('click', abrirHoja);
    const bDl = el('button', 'st-sbtn', 'Descargar'); bDl.type = 'button';
    bDl.addEventListener('click', async () => {
      bDl.disabled = true;
      try {
        const blob = await getBlob();
        const a = el('a'); a.href = URL.createObjectURL(blob); a.download = nombreFn();
        document.body.appendChild(a); a.click(); a.remove();
        say('Listo, quedó en tus descargas.');
      } finally { bDl.disabled = false; }
    });
    row.append(bComp, bDl);
    return { row, note };
  }
  const SVG_CONEJO = '<svg viewBox="0 0 80 80" width="68" height="68" aria-hidden="true"><g fill="none" stroke="#ff5fa2" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M28 34 C23 18 25 9 31 10 C36 11 37 22 37 31"/><path d="M52 34 C57 18 55 9 49 10 C44 11 43 22 43 31"/><path d="M22 45 C22 34 30 29 40 29 C50 29 58 34 58 45 C58 55 50 61 40 61 C30 61 22 55 22 45 Z"/><circle cx="33" cy="43" r="2.2" fill="#ff5fa2"/><circle cx="47" cy="43" r="2.2" fill="#ff5fa2"/><path d="M37 49 L40 52 L43 49"/></g><rect x="29" y="64" width="22" height="9" rx="4.5" fill="#ee2d6f" stroke="#ffd1e6" stroke-width="1.4"/><line x1="40" y1="64" x2="40" y2="73" stroke="#ffd1e6" stroke-width="1.4"/></svg>';
    const SVG_COIN = '<svg viewBox="0 0 80 80" width="76" height="76" aria-hidden="true"><defs><linearGradient id="cvcg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff0a8"/><stop offset="50%" stop-color="#f7c96e"/><stop offset="100%" stop-color="#c9851e"/></linearGradient></defs><circle cx="40" cy="40" r="34" fill="url(#cvcg)" stroke="#fff3c4" stroke-width="3"/><circle cx="40" cy="40" r="26" fill="none" stroke="#8f580a" stroke-width="2" stroke-dasharray="4 3"/><text x="40" y="48" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="900" font-size="24" fill="#4a2b04">CV</text></svg>';
  function renderStories(d) {
    const ra = d.resumenAnio, yr = ra.anio;
    const summaryReady = drawCard(d);
    const slides = [];
    // 1. Portada
    slides.push({
      pal: 'pal-0', kicker: `MI ${yr} EN ${String(d.comunidad).toUpperCase()}`,
      titulo: `${d.nombre} · ${ra.arquetipo.emoji} ${ra.arquetipo.titulo}`,
      sub: `Estuviste activo ${num(ra.diasActivos)} días en ${yr}.`,
      render(box) {
           const emb = el('div', 'st-emblem'); emb.innerHTML = SVG_CONEJO; box.appendChild(emb);
           box.appendChild(el('h1', 'st-h st-h-neon', `MI ${yr} EN ${String(d.comunidad).toUpperCase()}`));
           const usr = el('div', 'st-pill');
           if (d.avatar) { const im = el('img'); im.src = d.avatar; im.alt = ''; im.style.cssText = 'width:26px;height:26px;border-radius:50%;object-fit:cover;'; usr.appendChild(im); }
           usr.appendChild(el('span', null, `${d.nombre} · ${ra.arquetipo.emoji} ${ra.arquetipo.titulo}`));
           box.append(usr, el('p', 'st-sub', `Estuviste presente ${num(ra.diasActivos)} ${ra.diasActivos === 1 ? 'día' : 'días'} durante ${yr} en ${d.comunidad}.`));
      },
      pngLines: () => ({ accent: '#ee2d6f', kicker: `MI ${yr} EN ${String(d.comunidad).toUpperCase()}`, big: d.nombre, sub: `${ra.arquetipo.emoji} ${ra.arquetipo.titulo}`, stats: [[num(ra.diasActivos), 'días activos'], [num(d.mensajes), 'mensajes']], colors: ['#1b1029', '#5b183a', '#e0a83a'] }),
    });
    // 2. Numeros en grande
    slides.push({
      pal: 'pal-1', kicker: `LO QUE ESCRIBISTE EN ${yr}`,
      titulo: `${num(d.mensajes)} mensajes en ${yr}`,
      sub: `${num(d.palabras)} palabras y ${num(d.reacciones)} reacciones recibidas.`,
      render(box) {
        const coin = el('div', 'st-coin'); coin.innerHTML = SVG_COIN; box.appendChild(coin);
        box.append(el('div', 'st-kicker', `LO QUE ESCRIBISTE EN ${yr}`), el('div', 'st-big', num(d.mensajes)), el('p', 'st-sub', 'mensajes en el club'));
        const g = el('div', 'st-grid');
        const st = (b, s) => { const c = el('div', 'st-stat'); c.append(el('b', null, b), el('span', null, s)); g.appendChild(c); };
        st(num(d.palabras), 'palabras'); st(num(d.reacciones), 'reacciones');
        st(num(ra.diasActivos), 'días activos'); st(`#${num(d.puesto)}`, `de ${num(d.de)} personas`);
        box.appendChild(g);
      },
      pngLines: () => ({ accent: '#14d66b', kicker: `LO QUE ESCRIBISTE EN ${yr}`, big: num(d.mensajes), sub: 'mensajes en el club', stats: [[num(d.palabras), 'palabras'], [num(d.reacciones), 'reacciones'], [num(ra.diasActivos), 'días activos'], [`#${num(d.puesto)}`, `de ${num(d.de)} personas`]], colors: ['#21101d', '#ee2d6f', '#f8715f'] }),
    });
    // 3. Top canales y horario
    if (d.canales && d.canales.length) {
      const top5 = d.canales.slice(0, 5), ritmo = `${momento(d.horas)}, los ${DIAS[d.dias.indexOf(Math.max(...d.dias))]}`;
      slides.push({
        pal: 'pal-2', kicker: `TUS CANALES TOP DE ${yr}`,
        titulo: `Mi canal #1 de ${yr}: #${top5[0].nombre}`,
        sub: `Escribo más ${ritmo}.`,
        render(box) {
          box.append(el('div', 'st-kicker', `TUS CANALES TOP DE ${yr}`), el('h2', 'st-h', `#${top5[0].nombre}`));
          const ul = el('ol', 'st-rank');
          top5.forEach((c, i) => {
            const li = el('li');
            li.append(el('span', 'rk-n', String(i + 1)), el('span', 'rk-t', '#' + c.nombre), el('span', 'rk-v', num(c.n)));
            ul.appendChild(li);
          });
          box.append(ul, el('p', 'st-sub', `Tu horario: ${ritmo}.`));
        },
        pngLines: () => ({ accent: '#c084fc', kicker: `TUS CANALES TOP DE ${yr}`, big: '#' + top5[0].nombre, sub: `Tu horario: ${ritmo}`, list: top5.map((c, i) => `${i + 1}. #${c.nombre}  (${num(c.n)})`), colors: ['#0d1d24', '#143d48', '#14d66b'] }),
      });
    }
    // 4. Tribu y emojis
    if ((d.respuestas && d.respuestas.length) || (d.emojis && d.emojis.length)) {
      const topR = (d.respuestas || []).slice(0, 3);
      slides.push({
        pal: 'pal-3', kicker: `TU TRIBU EN ${yr}`,
        titulo: topR.length ? `A quien más le respondí: ${topR[0].nombre}` : `Mis emojis de ${yr}`,
        sub: topR.length ? `${num(topR[0].n)} respuestas en ${yr}.` : `Mis reacciones favoritas en ${d.comunidad}.`,
        render(box) {
          box.append(el('div', 'st-kicker', `TU TRIBU EN ${yr}`));
          if (topR.length) {
            box.appendChild(el('h2', 'st-h', topR[0].nombre));
            const ul = el('ol', 'st-rank');
            topR.forEach((r, i) => {
              const li = el('li');
              li.append(el('span', 'rk-n', String(i + 1)), el('span', 'rk-t', r.nombre), el('span', 'rk-v', `${num(r.n)} resp.`));
              ul.appendChild(li);
            });
            box.appendChild(ul);
          }
          if (d.emojis && d.emojis.length) {
            const row = el('div', 'emojis-fila'); row.style.justifyContent = 'center'; row.style.marginTop = '8px';
            for (const e of d.emojis.slice(0, 5)) row.appendChild(emojiEl(e));
            box.appendChild(row);
          }
        },
        pngLines: () => ({ accent: '#38bdf8', kicker: `TU TRIBU EN ${yr}`, big: topR.length ? topR[0].nombre : 'Tus emojis', sub: topR.length ? 'A quien más le respondiste' : `Tus favoritos de ${yr}`, list: topR.map((r, i) => `${i + 1}. ${r.nombre}  (${num(r.n)} resp.)`), colors: ['#17162e', '#322f68', '#a0a0f4'] }),
      });
    }
    // 5. Juegos, Foro, Coins y Racha
    if (ra.partidas || ra.monedasGanadas || ra.foroPosts || (d.racha && d.racha.mejor)) {
      slides.push({
        pal: 'pal-4', kicker: `TU AÑO EN EL CLUB`,
        titulo: `Mejor racha: ${d.racha.mejor} días · ${ra.partidas ? num(ra.partidas) + ' partidas' : num(ra.diasActivos) + ' días activos'}`,
        sub: `Mi ${yr} en ${d.comunidad}.`,
        render(box) {
          const coin = el('div', 'st-coin'); coin.innerHTML = SVG_COIN; box.appendChild(coin);
          box.append(el('div', 'st-kicker', `TU ${yr} EN EL CLUB`), el('h2', 'st-h', `${ra.arquetipo.emoji} ${ra.arquetipo.titulo}`));
          const g = el('div', 'st-grid');
          const st = (b, s) => { const c = el('div', 'st-stat'); c.append(el('b', null, b), el('span', null, s)); g.appendChild(c); };
          st(`🔥 ${d.racha.mejor} d`, 'mejor racha');
          if (ra.partidas) st(num(ra.partidas), `partidas (${num(ra.ganadas)} gan.)`);
          if (ra.monedasGanadas) st('🪙 ' + num(ra.monedasGanadas), 'CV Coins ganadas');
          if (ra.foroPosts) st(num(ra.foroPosts), 'aportes en el foro');
          box.appendChild(g);
        },
        pngLines: () => ({ accent: '#f7c96e', kicker: `TU ${yr} EN EL CLUB`, big: `🔥 ${d.racha.mejor} días`, sub: 'tu mejor racha seguida', stats: [[ra.partidas ? num(ra.partidas) : num(ra.diasActivos), ra.partidas ? `partidas (${num(ra.ganadas)} gan.)` : 'días activos'], [ra.monedasGanadas ? '🪙 ' + num(ra.monedasGanadas) : num(ra.foroPosts), ra.monedasGanadas ? 'CV Coins ganadas' : 'aportes en el foro']], colors: ['#24190d', '#543314', '#f7c96e'] }),
      });
    }
    // 6. Mensaje mas reaccionado
    if (d.masReaccionado) {
      slides.push({
        pal: 'pal-5', kicker: `TU MENSAJE MÁS REACCIONADO`,
        titulo: `${num(d.masReaccionado.n)} reacciones en #${d.masReaccionado.canal}`,
        sub: String(d.masReaccionado.texto || '').slice(0, 120),
        render(box) {
          box.append(el('div', 'st-kicker', 'TU MENSAJE MÁS REACCIONADO'),
            rich(el('div', 'st-quote'), d.masReaccionado.texto || '(una imagen o un archivo)', d.personalizados),
            el('div', 'st-pill', `✨ ${num(d.masReaccionado.n)} reacciones · #${d.masReaccionado.canal}`));
        },
        pngLines: () => ({ accent: '#ee2d6f', kicker: 'TU MENSAJE MÁS REACCIONADO', big: `✨ ${num(d.masReaccionado.n)}`, sub: `reacciones en #${d.masReaccionado.canal}`, quote: d.masReaccionado.texto || '(una imagen o un archivo)', colors: ['#161026', '#3b1b59', '#ee2d6f'] }),
      });
    }
    // 7. Tarjeta resumen final
    slides.push({
      pal: 'pal-6', kicker: `TU TARJETA ${yr}`,
      titulo: `Mi ${yr} en ${d.comunidad}`,
      sub: `${num(d.mensajes)} mensajes, ${num(ra.diasActivos)} días activos · ${ra.arquetipo.emoji} ${ra.arquetipo.titulo}`,
      isSummary: true,
      render(box) {
        const im = el('img', 'st-prev'); im.alt = `Mi ${yr} en ${d.comunidad}`;
        summaryReady.then((blob) => { im.src = URL.createObjectURL(blob); });
        box.append(el('div', 'st-kicker', `TU RESUMEN ${yr} LISTO`), im);
      },
    });

    const wrap = el('div', 'st-wrap');
    const stage = el('div', 'st-stage pal-0');
    const bars = el('div', 'st-bars');
    const barEls = slides.map(() => { const b = el('div', 'st-bar'); b.appendChild(el('i')); bars.appendChild(b); return b; });
    const top = el('div', 'st-top');
    const topLbl = el('span', null, `${String(d.comunidad).toUpperCase()} // ${yr} · 1/${slides.length}`);
    const ctrl = el('div', 'st-ctrl');
    const bPausa = el('button', 'st-ic', '⏸'); bPausa.type = 'button'; bPausa.title = 'Pausar';
    const bLista = el('button', 'st-ic', 'Ver en lista'); bLista.type = 'button';
    bLista.addEventListener('click', () => { vistaLista = true; render(d); });
    ctrl.append(bPausa, bLista);
    top.append(topLbl, ctrl);
    const body = el('div', 'st-body');
    const tapL = el('button', 'st-tap-l'); tapL.type = 'button'; tapL.setAttribute('aria-label', 'Anterior');
    const tapR = el('button', 'st-tap-r'); tapR.type = 'button'; tapR.setAttribute('aria-label', 'Siguiente');
    stage.append(bars, top, body, tapL, tapR);

    const DUR = 6500;
    let idx = 0, pausado = false, holding = false, tmr = null, rem = DUR, t0 = 0;
    let downT = 0, downX = 0, suppressClick = false;
    const slideBlobs = new Map();
    const currentBlob = () => {
      const s = slides[idx];
      if (s.isSummary) return summaryReady;
      if (!slideBlobs.has(idx)) slideBlobs.set(idx, drawSlideCard(d, s.pngLines()));
      return slideBlobs.get(idx);
    };
    const currentMeta = () => {
      const s = slides[idx];
      return { titulo: `Mi ${yr} en ${d.comunidad} · ${d.nombre}`, texto: `${s.titulo} — ${s.sub}` };
    };
    const share = barraCompartir(currentBlob, currentMeta, () => slides[idx].isSummary ? `mi-${yr}-cv.png` : `mi-${yr}-cv-${idx + 1}.png`);

    const syncPausa = () => stage.classList.toggle('pausa', pausado || holding);
    const frenar = () => {
      if (tmr) { clearTimeout(tmr); tmr = null; rem = Math.max(200, rem - (Date.now() - t0)); }
    };
    const correr = () => {
      clearTimeout(tmr); tmr = null;
      if (!pausado && !holding && idx < slides.length - 1) {
        t0 = Date.now();
        tmr = setTimeout(() => go(idx + 1), rem);
      }
    };

    function go(n) {
      clearTimeout(tmr); tmr = null;
      idx = Math.max(0, Math.min(slides.length - 1, n));
      rem = DUR;
      const s = slides[idx];
      stage.className = 'st-stage ' + s.pal + ((pausado || holding) ? ' pausa' : '');
      topLbl.textContent = `${String(d.comunidad).toUpperCase()} // ${yr} · ${idx + 1}/${slides.length}`;
      barEls.forEach((b, i) => {
        b.className = 'st-bar' + (i < idx ? ' done' : i === idx ? ' act' : '');
        if (i === idx) { void b.offsetWidth; }
      });
      body.textContent = '';
      s.render(body);
      share.note.textContent = '';
      correr();
    }
    const togglePausa = () => {
      pausado = !pausado;
      bPausa.textContent = pausado ? '▶' : '⏸';
      syncPausa();
      if (pausado) frenar(); else correr();
    };
    bPausa.addEventListener('click', togglePausa);
    tapL.addEventListener('click', () => { if (suppressClick) { suppressClick = false; return; } go(idx - 1); });
    tapR.addEventListener('click', () => { if (suppressClick) { suppressClick = false; return; } go(idx < slides.length - 1 ? idx + 1 : 0); });
    stage.addEventListener('contextmenu', (e) => e.preventDefault());
    stage.addEventListener('pointerdown', (e) => {
      if (e.target instanceof Element && e.target.closest('.st-top')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      downT = Date.now();
      downX = e.clientX;
      suppressClick = false;
      holding = true;
      frenar();
      syncPausa();
    });
    const soltar = (e) => {
      if (!holding) return;
      const dur = Date.now() - downT;
      const dx = typeof e.clientX === 'number' ? e.clientX - downX : 0;
      holding = false;
      syncPausa();
      if (e.type === 'pointerup' && Math.abs(dx) > 45) {
        suppressClick = true;
        go(idx + (dx < 0 ? 1 : -1));
      } else if (e.type === 'pointerup' && dur >= 200) {
        suppressClick = true;
        correr();
      } else {
        correr();
      }
    };
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
    const onKey = (e) => {
      if (e.key === 'ArrowRight') go(idx + 1);
      else if (e.key === 'ArrowLeft') go(idx - 1);
      else if (e.key === ' ') { e.preventDefault(); togglePausa(); }
    };
    document.addEventListener('keydown', onKey);
    stopStory = () => {
      clearTimeout(tmr);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', soltar);
    };

    wrap.append(stage, share.row, share.note);
    main.appendChild(wrap);
    go(0);
  }

  async function drawSlideCard(d, spec) {
    const W = 1080, H = 1920, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    const font = (w, s) => `normal ${w} ${s}px "gg sans",system-ui,"Haven Emoji","Segoe UI",Roboto,Arial,sans-serif`;
    const acc = spec.accent || '#ee2d6f';
    const g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#0d0e14'); g.addColorStop(0.55, spec.colors[1]); g.addColorStop(1, '#0d0e14');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(255,255,255,.045)'; x.lineWidth = 2;
    for (let gx = 0; gx < W; gx += 54) { x.beginPath(); x.moveTo(gx, 0); x.lineTo(gx, H); x.stroke(); }
    for (let gy = 0; gy < H; gy += 54) { x.beginPath(); x.moveTo(0, gy); x.lineTo(W, gy); x.stroke(); }
    x.strokeStyle = 'rgba(255,255,255,.1)'; x.lineWidth = 3;
    for (let r = 180; r <= 660; r += 120) { x.beginPath(); x.arc(W / 2, H * 0.48, r, 0, Math.PI * 2); x.stroke(); }
    x.save();
    x.fillStyle = 'rgba(13,14,20,.78)'; roundRect(x, 54, 110, W - 108, H - 220, 48); x.fill();
    x.shadowColor = acc; x.shadowBlur = 28; x.strokeStyle = acc; x.lineWidth = 5;
    roundRect(x, 54, 110, W - 108, H - 220, 48); x.stroke();
    x.restore();
    x.textAlign = 'center';
    x.fillStyle = '#f7c96e'; x.font = font(800, 34); fitText(x, spec.kicker, W / 2, 240, W - 200);
    x.fillStyle = '#ffffff'; x.font = font(900, 118); fitText(x, spec.big, W / 2, 540, W - 180);
    x.fillStyle = 'rgba(255,255,255,.86)'; x.font = font(600, 42); fitText(x, spec.sub, W / 2, 630, W - 200);
    let y = 760;
    if (spec.stats && spec.stats.length) {
      const cw = 430, ch = 200, gap = 28, sx = (W - cw * 2 - gap) / 2;
      spec.stats.forEach((st, i) => {
        const cx = sx + (i % 2) * (cw + gap), cy = y + Math.floor(i / 2) * (ch + gap);
        x.fillStyle = 'rgba(255,255,255,.09)'; roundRect(x, cx, cy, cw, ch, 26); x.fill();
        x.fillStyle = '#fff'; x.font = font(800, 56); fitText(x, st[0], cx + cw / 2, cy + 96, cw - 36);
        x.fillStyle = 'rgba(255,255,255,.78)'; x.font = font(500, 30); fitText(x, st[1], cx + cw / 2, cy + 150, cw - 36);
      });
    } else if (spec.list && spec.list.length) {
      x.textAlign = 'left';
      spec.list.forEach((line, i) => {
        const cy = y + i * 118;
        x.fillStyle = 'rgba(255,255,255,.09)'; roundRect(x, 120, cy, W - 240, 96, 22); x.fill();
        x.fillStyle = '#fff'; x.font = font(700, 38); fitText(x, line, 160, cy + 62, W - 320);
      });
      x.textAlign = 'center';
    } else if (spec.quote) {
      x.fillStyle = 'rgba(255,255,255,.09)'; roundRect(x, 120, y, W - 240, 420, 32); x.fill();
      x.fillStyle = '#fff'; x.font = font(600, 40);
      const words = String(spec.quote).slice(0, 220).split(/\s+/);
      let line = '', ly = y + 90;
      for (const w of words) {
        const test = line ? line + ' ' + w : w;
        if (x.measureText(test).width > W - 320) { x.fillText(line, W / 2, ly); line = w; ly += 58; if (ly > y + 360) break; }
        else line = test;
      }
      if (line && ly <= y + 380) x.fillText(line, W / 2, ly);
    }
    x.fillStyle = 'rgba(255,255,255,.65)'; x.font = font(600, 30);
    x.fillText(`${d.nombre} · ${location.host}`, W / 2, H - 170);
    return new Promise((ok) => cv.toBlob(ok, 'image/png'));
  }

  function buttons(d) {
    const preview = el('img', 'vista-tarjeta'); preview.alt = 'Tu tarjeta para compartir'; preview.hidden = true;
    const ready = drawCard(d);
    ready.then((blob) => { preview.src = URL.createObjectURL(blob); preview.hidden = false; });
    const share = barraCompartir(
      () => ready,
      () => ({ titulo: d.anio ? `Mi ${d.anio} en ${d.comunidad}` : `Mi historia en ${d.comunidad}`, texto: d.resumenAnio ? `Mi ${d.anio} en ${d.comunidad}: ${num(d.mensajes)} mensajes y ${num(d.resumenAnio.diasActivos)} días activos (${d.resumenAnio.arquetipo.emoji} ${d.resumenAnio.arquetipo.titulo})` : `Mi historia en ${d.comunidad}: ${num(d.mensajes)} mensajes` }),
      () => d.anio ? `mi-${d.anio}-cv.png` : 'mi-historia-cv.png'
    );
    if (!EMBED) { const back = el('a', 'st-sbtn', `Volver a ${APP}`); back.href = '/app'; share.row.appendChild(back); }
    main.append(el('h2', 'titulo-tarjeta', 'Tu tarjeta para compartir'), share.row, share.note, preview);
  }
 
  // La tarjeta, en formato de historia (1080 x 1920), con lo mas lindo de todo
  async function drawCard(d) {
    const W = 1080, H = 1920, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    const font = (w, s) => `normal ${w} ${s}px "gg sans",system-ui,"Haven Emoji","Segoe UI",Roboto,Arial,sans-serif`;
    // Los emojis de la tarjeta con Twemoji: la fuente tiene que estar cargada antes de dibujar
    try { await document.fonts.load('60px "Haven Emoji"', [d.medallas.map(m => m.emoji).join(''), d.emojis.map(e => e.e || '').join(''), d.nombre, (d.respuestas[0] || {}).nombre || ''].join('')); } catch { /* sin la fuente: los del sistema */ }
    const g = x.createLinearGradient(0, 0, W, H);
    if (d.anio) { g.addColorStop(0, '#ee2d6f'); g.addColorStop(0.5, '#7c3aed'); g.addColorStop(1, '#e0a83a'); }
    else { g.addColorStop(0, '#5865f2'); g.addColorStop(0.55, '#9b51e0'); g.addColorStop(1, '#eb459e'); }
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = 'rgba(24,25,28,.9)'; roundRect(x, 50, 50, W - 100, H - 100, 44); x.fill();
    x.textAlign = 'center';
    x.fillStyle = d.anio ? '#f7c96e' : '#b5bac1'; x.font = font(700, 32);
    fitText(x, d.anio ? `MI ${d.anio} EN ${String(d.comunidad).toUpperCase()}` : `MI HISTORIA EN ${String(d.comunidad).toUpperCase()}`, W / 2, 135, W - 200);
    // Foto y nombre
    const img = d.avatar ? await load(d.avatar) : null;
    x.save(); x.beginPath(); x.arc(W / 2, 320, 125, 0, Math.PI * 2); x.closePath(); x.clip();
    if (img) x.drawImage(img, W / 2 - 125, 195, 250, 250);
    else { x.fillStyle = '#5865f2'; x.fillRect(W / 2 - 125, 195, 250, 250); x.fillStyle = '#fff'; x.font = font(800, 120); x.fillText((d.nombre || '?')[0].toUpperCase(), W / 2, 363); }
    x.restore();
    x.fillStyle = '#f2f3f5'; x.font = font(800, 70); fitText(x, d.nombre, W / 2, 530, W - 180);
    x.fillStyle = '#b5bac1'; x.font = font(500, 34);
    if (d.resumenAnio) x.fillText(`${d.resumenAnio.arquetipo.emoji} ${d.resumenAnio.arquetipo.titulo}`, W / 2, 585);
    else if (d.desde) x.fillText(`Desde el ${fecha(d.desde)}`, W / 2, 585);
    // Medallas, en una o dos filas
    let y = 650;
    if (d.medallas.length) {
      x.font = font(700, 30);
      const pills = d.medallas.map(m => ({ t: m.emoji + ' ' + m.nombre, w: x.measureText(m.emoji + ' ' + m.nombre).width + 44 }));
      const rows = []; let row = [], rw = 0;
      for (const p of pills) { if (rw + p.w > W - 180 && row.length) { rows.push(row); row = []; rw = 0; } row.push(p); rw += p.w + 14; }
      if (row.length) rows.push(row);
      for (const r of rows.slice(0, 2)) {
        const total = r.reduce((a, p) => a + p.w, 0) + 14 * (r.length - 1);
        let px = (W - total) / 2;
        for (const p of r) {
          x.fillStyle = 'rgba(255,255,255,.09)'; roundRect(x, px, y, p.w, 56, 28); x.fill();
          x.fillStyle = '#f2f3f5'; x.textAlign = 'left'; x.fillText(p.t, px + 22, y + 39); x.textAlign = 'center';
          px += p.w + 14;
        }
        y += 70;
      }
    }
    // Cifras: 3 filas de 2
    const best = d.anios.length ? d.anios.reduce((a, b) => (b.n > a.n ? b : a)) : null;
    const cells = d.resumenAnio ? [
      [num(d.mensajes), `mensajes en ${d.anio}`], [num(d.resumenAnio.diasActivos), 'días activos'],
      [num(d.palabras), 'palabras'], [num(d.reacciones), 'reacciones recibidas'],
      [d.resumenAnio.monedasGanadas ? '🪙 ' + num(d.resumenAnio.monedasGanadas) : `${d.racha.mejor} d`, d.resumenAnio.monedasGanadas ? 'CV Coins ganadas' : 'mejor racha'],
      [d.resumenAnio.partidas ? num(d.resumenAnio.partidas) : `#${num(d.puesto)}`, d.resumenAnio.partidas ? `partidas (${num(d.resumenAnio.ganadas)} ganadas)` : `de ${num(d.de)} personas`],
    ] : [
      [num(d.mensajes), 'mensajes'], [`#${num(d.puesto)}`, `de ${num(d.de)} personas`],
      [num(d.palabras), 'palabras'], [num(d.reacciones), 'reacciones recibidas'],
      [`${d.racha.mejor} ${d.racha.mejor === 1 ? 'día' : 'días'}`, 'mejor racha'], [best ? String(best.anio) : '-', best ? `mi año: ${num(best.n)} mensajes` : 'mi año'],
    ];
    const top = Math.max(y + 20, 800);
    cells.forEach(([big, small], i) => {
      const cx = i % 2 ? W * 0.735 : W * 0.265, cy = top + Math.floor(i / 2) * 185;
      x.fillStyle = 'rgba(255,255,255,.07)'; roundRect(x, cx - 225, cy, 450, 165, 26); x.fill();
      x.fillStyle = '#f2f3f5'; x.font = font(800, 62); fitText(x, big, cx, cy + 82, 410);
      x.fillStyle = '#b5bac1'; x.font = font(500, 29); fitText(x, small, cx, cy + 128, 410);
    });
    // Lista
    const dmax = Math.max(...d.dias);
    const lines = [
      ['Mi canal', d.canales[0] ? `#${d.canales[0].nombre}` : null],
      ['Escribo', `${momento(d.horas)}, los ${DIAS[d.dias.indexOf(dmax)]}`],
      ['Le respondo más a', d.respuestas[0] ? d.respuestas[0].nombre : null],
      ['Mis emojis', d.emojis.length ? d.emojis : null],
    ].filter(l => l[1]);
    // Las imagenes de los emojis personalizados, antes de dibujar
    const pics = new Map();
    for (const e of d.emojis) if (e.url) pics.set(e.url, await load(e.url));
    let ly = top + 3 * 185 + 30;
    x.fillStyle = 'rgba(255,255,255,.07)'; roundRect(x, 90, ly, W - 180, lines.length * 82 + 26, 26); x.fill();
    ly += 68;
    for (const [k, v] of lines) {
      x.textAlign = 'left'; x.fillStyle = '#b5bac1'; x.font = font(600, 32); x.fillText(k, 130, ly);
      x.textAlign = 'right'; x.fillStyle = '#f2f3f5'; x.font = font(700, 36);
      if (Array.isArray(v)) {
        // Emojis de derecha a izquierda: los normales como texto, los personalizados como imagen
        let rx = W - 130;
        x.font = font(700, 44);
        for (const e of v.slice().reverse()) {
          const pic = e.url && pics.get(e.url);
          if (pic) {
            const h = 52, w = Math.min(90, h * (pic.naturalWidth / pic.naturalHeight || 1));
            x.drawImage(pic, rx - w, ly - h + 10, w, h); rx -= w + 18;
          } else if (e.e) { x.fillText(e.e, rx, ly + 4); rx -= x.measureText(e.e).width + 18; }
        }
        ly += 82;
        continue;
      }
      let s = String(v); while (x.measureText(s).width > 500 && s.length > 1) s = s.slice(0, -2) + '…';
      x.fillText(s, W - 130, ly);
      ly += 82;
    }
    x.textAlign = 'center';
    x.fillStyle = '#80848e'; x.font = font(600, 32); x.fillText(location.host, W / 2, H - 82);
    return await new Promise(r => cv.toBlob(r, 'image/png'));
  }
  function load(src) { return new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; }); }
  function fitText(x, t, cx, y, max) { let s = String(t); while (x.measureText(s).width > max && s.length > 1) s = s.slice(0, -2) + '…'; x.fillText(s, cx, y); }
  function roundRect(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
})();
