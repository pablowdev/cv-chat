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
    cifra(`#${num(d.puesto)}`, `de ${num(d.de)} personas que escribieron${ra ? ' en ' + ra.anio : ''}`);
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
    if (d.mesTop || d.diaTop) {
      const bits = [];
      if (d.mesTop) bits.push(`Tu mes más activo: ${MESES[d.mesTop.k]} (${num(d.mesTop.n)} mensajes)`);
      if (d.diaTop) { const p = d.diaTop.k.split('-').map(Number); bits.push(`tu día récord: ${p[2]} de ${MESES[p[1] - 1]} (${num(d.diaTop.n)} mensajes)`); }
      c.appendChild(el('p', 'meta', bits.join(' · ') + '.'));
    }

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
  async function aJpegDataUrl(blob) {
    try {
      const bmp = await createImageBitmap(blob);
      const cv = document.createElement('canvas');
      cv.width = bmp.width; cv.height = bmp.height;
      const cx = cv.getContext('2d');
      cx.fillStyle = '#0d0e14'; cx.fillRect(0, 0, cv.width, cv.height);
      cx.drawImage(bmp, 0, 0);
      if (bmp.close) bmp.close();
      return cv.toDataURL('image/jpeg', 0.85);
    } catch {
      return new Promise((ok, mal) => {
        const fr = new FileReader();
        fr.onload = () => ok(String(fr.result || ''));
        fr.onerror = () => mal(new Error('No se pudo leer la imagen'));
        fr.readAsDataURL(blob);
      });
    }
  }
  async function subirTarjeta(blob, titulo, descripcion) {
    if (linkCache.has(blob)) return linkCache.get(blob);
    const img = await aJpegDataUrl(blob);
    const r = await fetch('/puente/api/logros/compartir', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ img, titulo, descripcion }),
    });
    const j = await r.json();
    if (!r.ok || !j.url) throw new Error(j.error || 'No se pudo generar el enlace');
    linkCache.set(blob, j);
    return j;
  }
  // El video HD se sube recien cuando hace falta (9/12/2026: antes se armaba y se subia solo al abrir la historia, 12 a
  // 21 MB de datos y bateria por persona): para publicarlo en #cosas, o para bajarlo dentro de la app de Android (su
  // navegador interno, "; wv", no guarda los blob:, hace falta la direccion del servidor)
  const enWebView = /; wv\)/.test(navigator.userAgent);
  async function subirVideo(v) {
    if (v.id) return v;
    const up = await fetch('/puente/api/logros/video', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': (v.file && v.file.type) || 'video/mp4' },
      body: v.blob,
    });
    const uj = await up.json().catch(() => ({}));
    if (!up.ok || !uj.id) throw new Error(uj.error || 'No se pudo subir el video');
    v.id = uj.id; v.ext = uj.ext || v.ext; v.dlUrl = uj.dlUrl || '';
    return v;
  }
  async function urlParaBajar(v) {
    if (v.dlUrl) return v.dlUrl;
    if (enWebView) return (await subirVideo(v)).dlUrl || URL.createObjectURL(v.blob);
    return URL.createObjectURL(v.blob);
  }

  const ICO_COMP = {
    share: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13"/></svg>',
    link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.3-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg>',
    wa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 13.9c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.6-.1a14 14 0 0 1-1.5-.5 11.4 11.4 0 0 1-4.4-3.9 5 5 0 0 1-1-2.7 2.9 2.9 0 0 1 .9-2.2c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.1.1.3 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6a8.4 8.4 0 0 0 1.6 2 7.6 7.6 0 0 0 2.3 1.4c.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.1.1.6-.1 1.2z"/></svg>',
    tg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.9 4.3 18.7 19.5c-.2 1-.9 1.3-1.7.8l-4.8-3.6-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2 1.8 11.7c-1-.3-1-1 .2-1.5L20.6 3c.9-.3 1.6.2 1.3 1.3z"/></svg>',
    fb: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 8V6.5c0-.8.2-1.3 1.4-1.3H17V2.2C16.7 2.1 15.7 2 14.6 2 12.2 2 10.6 3.4 10.6 6.1V8H8v3.3h2.6V22H14V11.3h2.6L17 8z"/></svg>',
    dl: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
     cv: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2z"/></svg>',
  };

  function barraCompartir(getBlob, getMeta, nombreFn, getVideo) {
    const row = el('div', 'st-share');
    const note = el('p', 'st-note');
    const say = (t) => { note.textContent = t; };
    const abrirHoja = () => {
      const fondo = el('div', 'mc-fondo');
      const hoja = el('div', 'mc-hoja'); hoja.setAttribute('role', 'menu');
      const cerrar = () => fondo.remove();
      const busy = el('div', 'mc-busy'); busy.hidden = true;
      const busyTxt = el('span', null, '');
      busy.append(el('i', 'mc-spin'), busyTxt);
      const setBusy = (msg) => {
        if (msg) { busyTxt.textContent = msg; busy.hidden = false; }
        else { busy.hidden = true; }
      };
      fondo.addEventListener('click', (e) => { if (e.target === fondo && busy.hidden) cerrar(); });
      const conLink = async () => {
        setBusy('Preparando enlace con tarjeta…');
        say('Preparando enlace con tarjeta…');
        const blob = await getBlob(), meta = getMeta();
        const up = await subirTarjeta(blob, meta.titulo, meta.texto);
        say(''); setBusy('');
        return { blob, meta, up };
      };
      const addIt = (bg, ico, label, fn) => {
        const b = el('button', 'mc-it'); b.type = 'button';
        const ic = el('span', 'mc-ic'); ic.style.background = bg; ic.innerHTML = ico;
        b.append(ic, document.createTextNode(label));
        b.addEventListener('click', async () => {
          b.disabled = true;
          try { await fn(); cerrar(); }
          catch (err) { const m = err && err.message; say(m && !/fetch|network|json|failed/i.test(m) ? m : 'No se pudo compartir: probá con "Descargar imagen".'); }
          finally { b.disabled = false; setBusy(''); }
        });
        hoja.appendChild(b);
      };
     if (getVideo) {
       addIt('#ee2d6f', ICO_COMP.cv, 'Compartir en #cosas (CV Chat)', async () => {
         const meta = getMeta();
        setBusy(getVideo.listo() ? 'Publicando tu video en #cosas…' : 'Preparando tu video HD para #cosas…');
        const v = await getVideo();
        if (!v.id) setBusy('Subiendo tu video HD a CV Chat…');
        await subirVideo(v);
        setBusy('Publicando en #cosas…');
        const r = await fetch('/puente/api/logros/publicar-chat', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ videoId: v.id, ext: v.ext, texto: meta.texto }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) { say(j.error || 'No se pudo publicar en #cosas'); throw new Error(j.error || 'No se pudo publicar en #cosas'); }
        setBusy('¡Publicado! Llevándote a #cosas…');
         if (typeof stopStory === 'function') stopStory();
         if (j.url) {
           if (EMBED) tell({ accion: 'abrir', url: location.origin + j.url });
           else location.href = j.url;
         }
      });
     }
      addIt('#2f3136', ICO_COMP.link, 'Copiar enlace', async () => {
        const { up } = await conLink();
        if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(up.url); say('¡Enlace corto copiado con vista previa!'); }
        else say(up.url);
      });
      const bajarVid = async (v) => {
        const a = el('a'); a.href = await urlParaBajar(v); a.download = v.fname;
        document.body.appendChild(a); a.click(); a.remove();
      };
      addIt('#000000', ICO_COMP.x, 'Compartir en X', async () => {
        const meta = getMeta(), link = meta.link || location.href;
        if (getVideo) {
          if (!getVideo.listo()) say('Terminando de preparar tu video HD…');
          setBusy(getVideo.listo() ? 'Preparando descarga de tu video HD…' : 'Preparando y descargando tu video HD…');
          const v = await getVideo();
          say(''); setBusy('');
          if (navigator.share && navigator.canShare && navigator.canShare({ files: [v.file] })) {
            try { await navigator.share({ files: [v.file], title: meta.titulo, text: `${meta.texto} ${link}` }); return; }
            catch (e) { if (e && e.name === 'AbortError') return; }
          }
          await bajarVid(v);
          say('Video HD guardado: adjuntalo en X.');
          window.open(`https://x.com/intent/post?text=${encodeURIComponent(meta.texto)}&url=${encodeURIComponent(link)}`, '_blank', 'noopener,noreferrer');
          return;
        }
        const { up } = await conLink();
        window.open(`https://x.com/intent/post?text=${encodeURIComponent(meta.texto)}&url=${encodeURIComponent(up.url)}`, '_blank', 'noopener,noreferrer');
      });
      addIt('#25d366', ICO_COMP.wa, 'WhatsApp', async () => {
        const meta = getMeta(), link = meta.link || location.href;
        if (getVideo) {
          if (!getVideo.listo()) say('Terminando de preparar tu video HD…'); setBusy(getVideo.listo() ? 'Preparando descarga de tu video HD…' : 'Preparando y descargando tu video HD…');
          const v = await getVideo();
          say(''); setBusy('');
          if (navigator.share && navigator.canShare && navigator.canShare({ files: [v.file] })) {
            try { await navigator.share({ files: [v.file], title: meta.titulo, text: `${meta.texto} ${link}` }); return; }
            catch (e) { if (e && e.name === 'AbortError') return; }
          }
          await bajarVid(v);
          say('Video HD guardado: adjuntalo en WhatsApp.');
          window.open(`https://wa.me/?text=${encodeURIComponent(meta.texto + ' ' + link)}`, '_blank', 'noopener,noreferrer');
          return;
        }
        const blob = await getBlob();
        const file = new File([blob], nombreFn(), { type: 'image/png' });
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: meta.titulo, text: meta.waTexto || meta.texto }); return; }
          catch (e) { if (e && e.name === 'AbortError') return; }
        }
        const up = await subirTarjeta(blob, meta.titulo, meta.texto);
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
            try { await navigator.share({ files: [file], title: meta.titulo, text: meta.waTexto || meta.texto }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
          }
          const up = await subirTarjeta(blob, meta.titulo, meta.texto);
          try { await navigator.share({ title: meta.titulo, text: meta.texto, url: up.url }); } catch { /* cancelado */ }
        });
      }
      hoja.appendChild(busy);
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

  const NOM_ORIGEN = { juegos: 'Juegos', chat: 'Charlar en el club', foro: 'Foro', mercado: 'Marketplace', racha: 'Racha diaria', hanzi: 'Hanzi Quest', regalo: 'Regalos', hotel: 'CV Hotel', admin: 'Premios del club', torneo: 'Torneos', capa2: 'Capa 2' };
  const fmtMin = (m) => m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
  const logoEl = () => { const im = el('img', 'st-logo'); im.src = '/puente/logo-carga.png?w=240'; im.alt = 'Círculo Vicioso'; return im; };
  const artEl = (src, alt, wide) => { const w = el('div', 'st-art' + (wide ? ' wide' : '')); const im = el('img'); im.src = src; im.alt = alt || ''; w.appendChild(im); return w; };

  function renderStories(d) {
    const ra = d.resumenAnio, yr = ra.anio;
    const summaryReady = drawCard(d);
    const slides = [];
    const pctAnio = Math.min(100, Math.round((ra.diasActivos / 365) * 100));
    // 1. Portada (logo oficial CV)
    const spec1 = {
      bg: '/puente/bosque-oregon.webp', accent: '#ee2d6f', logo: true,
      kicker: `TU RESUMEN ${yr}`,
      big: `MI ${yr} EN ${String(d.comunidad).toUpperCase()}`, bigSmall: true,
      sub: 'Así fue tu año en el club',
      pill: `${d.nombre} · ${ra.arquetipo.emoji} ${ra.arquetipo.titulo}`,
      pillAvatar: d.avatar || null,
      quirk: `📅 Entraste ${num(ra.diasActivos)} días en ${yr} (${pctAnio}% del año)`,
      colors: ['#1b1029', '#5b183a', '#e0a83a'],
    };
    slides.push({
      pal: 'pal-0', bg: spec1.bg, kicker: spec1.kicker, titulo: spec1.big, sub: spec1.sub,
      render(box) {
        box.append(logoEl(), el('div', 'st-kicker', spec1.kicker), el('h1', 'st-h st-h-neon', spec1.big), el('p', 'st-sub', spec1.sub));
        const usr = el('div', 'st-pill');
        if (d.avatar) { const im = el('img'); im.src = d.avatar; im.alt = ''; im.style.cssText = 'width:26px;height:26px;border-radius:50%;object-fit:cover;'; usr.appendChild(im); }
        usr.appendChild(el('span', null, spec1.pill));
        box.append(usr, el('div', 'st-quirk', spec1.quirk));
      },
      pngLines: () => spec1,
    });
    // 2. Numeros en grande (logo oficial CV)
    const promPal = Math.max(1, Math.round(d.palabras / Math.max(1, d.mensajes)));
    const paginas = Math.max(1, Math.round(d.palabras / 250));
    const topPct = Math.max(0.1, (d.puesto / Math.max(1, d.de)) * 100);
    const topTxt = topPct < 1 ? topPct.toFixed(1) : Math.round(topPct);
    const spec2 = {
      bg: '/puente/ingeniero.webp?v=hd2', accent: '#14d66b', logo: true,
      kicker: `TODO LO QUE ESCRIBISTE EN ${yr}`,
      big: num(d.mensajes),
      sub: 'mensajes enviados en el club',
      stats: [
        [num(d.palabras), 'palabras escritas'],
        [num(d.reacciones), 'reacciones recibidas'],
        [`${promPal} pal.`, 'promedio por mensaje'],
        [`#${num(d.puesto)}`, `Top ${topTxt}% en ${yr}`],
      ],
      quirk: `📖 Equivale a escribir un libro de ~${num(paginas)} páginas`,
      colors: ['#0b1613', '#0f261e', '#14d66b'],
    };
    slides.push({
      pal: 'pal-1', bg: spec2.bg, vid: '/puente/ingeniero.mp4?v=hd2', kicker: spec2.kicker, titulo: spec2.big, sub: spec2.sub,
      render(box) {
        box.append(logoEl(), el('div', 'st-kicker', spec2.kicker), el('div', 'st-big', spec2.big), el('p', 'st-sub', spec2.sub));
        const g = el('div', 'st-grid');
        for (const [b, s] of spec2.stats) { const c = el('div', 'st-stat'); c.append(el('b', null, b), el('span', null, s)); g.appendChild(c); }
        box.append(g, el('div', 'st-quirk', spec2.quirk));
      },
      pngLines: () => spec2,
    });
    // 3. Top canales y horario (logo oficial CV)
    if (d.canales && d.canales.length) {
      const top5 = d.canales.slice(0, 5);
      const horaPico = d.horas.indexOf(Math.max(...d.horas));
      const pctTop = Math.round((top5[0].n / Math.max(1, d.mensajes)) * 100);
      const spec3 = {
        bg: '/puente/canales-mono.webp?v=hd3', accent: '#c084fc', logo: true,
        kicker: `DONDE MÁS CHARLASTE EN ${yr}`,
        big: '#' + top5[0].nombre, bigSmall: true,
        sub: `Tu canal #1 con ${num(top5[0].n)} mensajes`,
        rank: top5.slice(0, 4).map((c, i) => [String(i + 1), '#' + c.nombre, `${num(c.n)} msg`]),
        list: top5.slice(0, 4).map((c, i) => `${i + 1}. #${c.nombre}  (${num(c.n)})`),
        quirk: `⚡ El ${pctTop}% de tus mensajes fue acá · hora pico: ${horaPico} hs`,
        colors: ['#130e22', '#241338', '#c084fc'],
      };
      slides.push({
        pal: 'pal-2', bg: spec3.bg, vid: '/puente/canales-mono.mp4?v=hd3', kicker: spec3.kicker, titulo: spec3.big, sub: spec3.sub,
        render(box) {
          box.append(logoEl(), el('div', 'st-kicker', spec3.kicker), el('h2', 'st-h', spec3.big), el('p', 'st-sub', spec3.sub));
          const ul = el('ol', 'st-rank');
          for (const [n, t, v] of spec3.rank) { const li = el('li'); li.append(el('span', 'rk-n', n), el('span', 'rk-t', t), el('span', 'rk-v', v)); ul.appendChild(li); }
          box.append(ul, el('div', 'st-quirk', spec3.quirk));
        },
        pngLines: () => spec3,
      });
    }
    // 4. Tribu y emojis (monos místicos en el bosque de hongos de Oregon)
    if ((d.respuestas && d.respuestas.length) || (d.emojis && d.emojis.length)) {
      const topR = (d.respuestas || []).slice(0, 3);
      const spec4 = {
        bg: '/puente/monos-tribu.webp?v=hd2', accent: '#38bdf8',
        kicker: `CON QUIÉN MÁS HABLASTE EN ${yr}`,
        big: topR.length ? topR[0].nombre : 'Tus emojis favoritos', bigSmall: true,
        sub: topR.length ? 'Tu dupla oficial en el club' : `Tus reacciones favoritas de ${yr}`,
        rank: topR.map((r, i) => [String(i + 1), r.nombre, `${num(r.n)} resp.`]),
        list: topR.map((r, i) => `${i + 1}. ${r.nombre}  (${num(r.n)} resp.)`),
        quirk: topR.length ? `🐒 Se respondieron ${num(topR[0].n)} veces durante el año` : `✨ Tus emojis más usados de ${yr}`,
        colors: ['#0d1526', '#182342', '#38bdf8'],
      };
      slides.push({
        pal: 'pal-3', bg: spec4.bg, vid: '/puente/monos-tribu.mp4?v=hd2', kicker: spec4.kicker, titulo: spec4.big, sub: spec4.sub,
        render(box) {
          box.append(el('div', 'st-kicker', spec4.kicker), el('h2', 'st-h', spec4.big), el('p', 'st-sub', spec4.sub));
          if (spec4.rank.length) {
            const ul = el('ol', 'st-rank');
            for (const [n, t, v] of spec4.rank) { const li = el('li'); li.append(el('span', 'rk-n', n), el('span', 'rk-t', t), el('span', 'rk-v', v)); ul.appendChild(li); }
            box.appendChild(ul);
          }
          if (d.emojis && d.emojis.length) {
            const row = el('div', 'emojis-fila'); row.style.justifyContent = 'center'; row.style.marginTop = '4px';
            for (const e of d.emojis.slice(0, 5)) row.appendChild(emojiEl(e));
            box.appendChild(row);
          }
          box.appendChild(el('div', 'st-quirk', spec4.quirk));
        },
        pngLines: () => spec4,
      });
    }
    // 5. Economía y CV Coins (conejo blanco místico con moneda 3D CV en el bosque de Oregon)
    if (ra.monedasGanadas || ra.monedasGastadas || ra.monedasSaldo) {
      const fuente = ra.monedasTopOrigen ? (NOM_ORIGEN[ra.monedasTopOrigen.origen] || ra.monedasTopOrigen.origen) : 'El club';
      const mesesClub = Math.floor((ra.monedasSaldo || 0) / 200);
      const ahorro = ra.monedasGanadas > 0 ? Math.max(0, Math.round(((ra.monedasGanadas - (ra.monedasGastadas || 0)) / ra.monedasGanadas) * 100)) : 0;
      const datoEco = mesesClub >= 1 ? `✨ Tu saldo alcanza para ${mesesClub} ${mesesClub === 1 ? 'mes' : 'meses'} de CV Club`
        : ahorro >= 40 ? `🏦 Ahorraste el ${ahorro}% de las monedas que ganaste`
        : `🪙 Donde más monedas ganaste: ${fuente}`;
      const spec5 = {
        bg: '/puente/conejo-cvcoin.webp?v=hd2', accent: '#f7c96e',
        kicker: `TU ECONOMÍA EN CV COINS (${yr})`,
        big: '+' + num(ra.monedasGanadas),
        sub: 'CV Coins ganadas este año',
        stats: [
          [num(ra.monedasSaldo || 0), 'tu saldo actual'],
          [num(ra.monedasGastadas || 0), 'monedas gastadas'],
          [fuente, 'donde más ganaste'],
          [num(ra.monedasMovs || 0), 'movimientos en el año'],
        ],
        quirk: datoEco,
        colors: ['#1a130b', '#2e2010', '#f7c96e'],
      };
      slides.push({
        pal: 'pal-4', bg: spec5.bg, vid: '/puente/conejo-cvcoin.mp4?v=hd2', kicker: spec5.kicker, titulo: spec5.big, sub: spec5.sub,
        render(box) {
          box.append(el('div', 'st-kicker', spec5.kicker), el('div', 'st-big', spec5.big), el('p', 'st-sub', spec5.sub));
          const g = el('div', 'st-grid');
          for (const [b, s] of spec5.stats) { const c = el('div', 'st-stat'); c.append(el('b', null, b), el('span', null, s)); g.appendChild(c); }
          box.append(g, el('div', 'st-quirk', spec5.quirk));
        },
        pngLines: () => spec5,
      });
    }
    // 6. Tiempo en juegos de CV Chat (con la tapa oficial de tu juego #1)
    if (ra.juegos && ra.juegos.length) {
      const topJ = ra.juegos[0];
      const winPct = ra.partidas ? Math.round((ra.ganadas / ra.partidas) * 100) : 0;
      const spec6 = {
        bg: '/puente/bosque-oregon.webp', accent: '#c084fc',
        wideArt: `/puente/tapas/${topJ.tapa}.jpg`,
        kicker: `TIEMPO JUGANDO EN CV CHAT (${yr})`,
        big: fmtMin(ra.minutosJuegos), bigSmall: true,
        sub: `Tu juego favorito fue ${topJ.nombre}`,
        rank: ra.juegos.slice(0, 3).map((j, i) => [String(i + 1), j.nombre, `${fmtMin(j.minutos)} · ${j.partidas} part.`]),
        list: ra.juegos.slice(0, 3).map((j, i) => `${i + 1}. ${j.nombre} — ${fmtMin(j.minutos)}`),
        quirk: `🎮 Ganaste el ${winPct}% de tus partidas · mejor racha: ${d.racha.mejor} días`,
        colors: ['#130e22', '#241338', '#c084fc'],
      };
      slides.push({
        pal: 'pal-2', bg: spec6.bg, kicker: spec6.kicker, titulo: spec6.big, sub: spec6.sub,
        render(box) {
          box.append(artEl(spec6.wideArt, topJ.nombre, true), el('div', 'st-kicker', spec6.kicker), el('h2', 'st-h', spec6.big), el('p', 'st-sub', spec6.sub));
          const ul = el('ol', 'st-rank');
          for (const [n, t, v] of spec6.rank) { const li = el('li'); li.append(el('span', 'rk-n', n), el('span', 'rk-t', t), el('span', 'rk-v', v)); ul.appendChild(li); }
          box.append(ul, el('div', 'st-quirk', spec6.quirk));
        },
        pngLines: () => spec6,
      });
    }
    // 7. Mensaje mas reaccionado (lagarto rojo overo místico estilo Magaiba en Oregon)
    if (d.masReaccionado) {
      const promReac = d.reacciones / Math.max(1, d.mensajes);
      const mult = promReac > 0 ? Math.max(2, Math.round(d.masReaccionado.n / promReac)) : d.masReaccionado.n;
      const spec7 = {
        bg: '/puente/lagarto-overo.webp?v=hd2', accent: '#ee2d6f',
        kicker: `TU MENSAJE MÁS FESTEJADO DE ${yr}`,
        big: '', sub: '',
        quote: d.masReaccionado.texto || '(una imagen o un archivo)',
        quirk: `🦎 Recibió ${num(d.masReaccionado.n)} reacciones en #${d.masReaccionado.canal} (${mult}× tu promedio)`,
        colors: ['#150e24', '#2b1342', '#ee2d6f'],
      };
      slides.push({
        pal: 'pal-5', bg: spec7.bg, vid: '/puente/lagarto-overo.mp4?v=hd2', kicker: spec7.kicker, titulo: spec7.kicker, sub: spec7.quirk,
        render(box) {
          box.append(el('div', 'st-kicker', spec7.kicker),
            rich(el('div', 'st-quote'), spec7.quote, d.personalizados),
            el('div', 'st-quirk', spec7.quirk));
        },
        pngLines: () => spec7,
      });
    }
    // 8. Tarjeta resumen final
    slides.push({
      pal: 'pal-6', bg: '/puente/bosque-oregon.webp', kicker: `TU TARJETA ${yr}`,
      titulo: `${num(d.mensajes)} mensajes, ${num(ra.diasActivos)} días activos · ${ra.arquetipo.emoji} ${ra.arquetipo.titulo}`,
      sub: `Armá tu Resumen ${yr} en ${d.comunidad}.`,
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
    let silenciado = false, audioBloqueado = false;
    const bgm = new Audio('/puente/historia-musica.mp3?v=1');
    bgm.loop = true; bgm.preload = 'auto'; bgm.volume = 0.72;
    const bAudio = el('button', 'st-ic', '🔊'); bAudio.type = 'button'; bAudio.title = 'Silenciar música';
    const bPausa = el('button', 'st-ic', '⏸'); bPausa.type = 'button'; bPausa.title = 'Pausar';
    const bLista = el('button', 'st-ic', 'Ver en lista'); bLista.type = 'button';
    bLista.addEventListener('click', () => { vistaLista = true; render(d); });
    ctrl.append(bAudio, bPausa, bLista);
    top.append(topLbl, ctrl);
    const body = el('div', 'st-body');
    const tapL = el('button', 'st-tap-l'); tapL.type = 'button'; tapL.setAttribute('aria-label', 'Anterior');
    const tapR = el('button', 'st-tap-r'); tapR.type = 'button'; tapR.setAttribute('aria-label', 'Siguiente');
    const bgWrap = el('div', 'st-bg-wrap'); const bgImg = el('img', 'st-bg-img'); bgImg.alt = ''; const bgVid = el('video', 'st-bg-vid'); bgVid.muted = true; bgVid.loop = false; bgVid.playsInline = true; bgVid.autoplay = true; bgVid.preload = 'auto'; bgVid.style.opacity = '0'; bgVid.style.transition = 'opacity .18s ease'; bgVid.addEventListener('error', () => { bgVid.style.opacity = '0'; }); bgVid.addEventListener('playing', () => { bgVid.style.opacity = '1'; }); bgWrap.append(bgImg, bgVid); const scrim = el('div', 'st-scrim'); stage.append(bgWrap, scrim, bars, top, body, tapL, tapR);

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
      const textoShare = `Mirá mi #CVChat${yr} en ${d.comunidad} 🐰⭕`;
    const linkShare = `${location.origin}/historia${yr}`;
    const currentMeta = () => ({
      titulo: textoShare,
      texto: textoShare,
      waTexto: `${textoShare} ${linkShare}`,
      link: linkShare,
    });
    let videoCache = null, videoProm = null, cancelado = false;
    const generarVideoHistoria = () => {
      if (videoCache) return Promise.resolve(videoCache);
      if (videoProm) return videoProm;
      videoProm = (async () => {
        if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) throw new Error('Sin MediaRecorder');
        const VW = 720, VH = 1280, vc = document.createElement('canvas');
        vc.width = VW; vc.height = VH;
        const vx = vc.getContext('2d');
        const drawCover = (src, sw, sh, sc) => {
          if (!src || !sw || !sh) return;
          const ir = sw / sh, cr = VW / VH;
          let dw = VW, dh = VH;
          if (ir > cr) dw = VH * ir; else dh = VW / ir;
          vx.save();
          vx.translate(VW / 2, VH / 2);
          if (sc && sc !== 1) vx.scale(sc, sc);
          vx.drawImage(src, -dw / 2, -dh / 2, dw, dh);
          vx.restore();
        };
        const items = [];
        for (let i = 0; i < slides.length; i++) {
          if (cancelado) throw new Error('cancelado');
          const sl = slides[i];
          if (sl.isSummary) {
            const sb = await summaryReady;
            items.push({ isSummary: true, img: await createImageBitmap(sb), dur: 3800 });
          } else {
            const spec = sl.pngLines();
            const ov = await drawSlideOverlay(d, spec, i, slides.length);
            const bgI = sl.bg ? await load(sl.bg) : null;
            items.push({ vid: sl.vid || null, bgI, ov, dur: sl.vid ? 5200 : 3500 });
          }
        }
        let actx = null, srcNode = null, audioTracks = [];
        try {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) {
            const resp = await fetch('/puente/historia-musica.mp3?v=1');
            if (resp.ok) {
              actx = new AudioCtx();
              if (actx.state === 'suspended') await actx.resume().catch(() => {});
              const abuf = await actx.decodeAudioData(await resp.arrayBuffer());
              srcNode = actx.createBufferSource();
              srcNode.buffer = abuf;
              srcNode.loop = true;
              const dest = actx.createMediaStreamDestination();
              srcNode.connect(dest);
              audioTracks = dest.stream.getAudioTracks();
            }
          }
        } catch { /* sin pista de audio: sigue con video HD */ }
        const mime = [
          'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
          'video/mp4;codecs=avc1,mp4a.40.2',
          'video/mp4',
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ].find((t) => MediaRecorder.isTypeSupported(t)) || '';
        const ext = mime.includes('mp4') ? 'mp4' : 'webm';
        const cleanMime = ext === 'mp4' ? 'video/mp4' : 'video/webm';
        const stream = new MediaStream([...vc.captureStream(30).getVideoTracks(), ...audioTracks]);
        const opts = mime ? { mimeType: mime, videoBitsPerSecond: 4500000, audioBitsPerSecond: 128000 } : { videoBitsPerSecond: 4500000 };
        const rec = new MediaRecorder(stream, opts);
        const chunks = [];
        rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
        const done = new Promise((ok) => { rec.onstop = () => ok(new Blob(chunks, { type: cleanMime })); });
        const vEl = document.createElement('video');
        vEl.muted = true; vEl.playsInline = true; vEl.preload = 'auto'; vEl.crossOrigin = 'anonymous';
        const loadVid = (url) => new Promise((ok) => {
          let fin = false;
          const listo = () => { if (fin) return; fin = true; ok(vEl.readyState >= 2); };
          const to = setTimeout(listo, 1800);
          vEl.onloadeddata = () => { clearTimeout(to); listo(); };
          vEl.onerror = () => { clearTimeout(to); listo(); };
          vEl.src = url; vEl.currentTime = 0; vEl.load();
          vEl.play().catch(() => {});
        });
        try {
          if (srcNode) srcNode.start(0);
          rec.start();
          for (let i = 0; i < items.length; i++) {
            if (cancelado) break;
            const it = items[i];
            let hasVid = false;
            if (it.vid) { hasVid = await loadVid(it.vid); if (hasVid) vEl.play().catch(() => {}); }
            const tIni = performance.now();
            while (!cancelado) {
              const dt = performance.now() - tIni;
              if (dt >= it.dur) break;
              const p = dt / it.dur;
              vx.fillStyle = '#0d0e14'; vx.fillRect(0, 0, VW, VH);
              if (it.isSummary) {
                drawCover(it.img, it.img.width, it.img.height, 1 + p * 0.04);
              } else {
                if (hasVid && vEl.readyState >= 2 && vEl.videoWidth) {
                  drawCover(vEl, vEl.videoWidth, vEl.videoHeight, 1);
                } else if (it.bgI) {
                  drawCover(it.bgI, it.bgI.naturalWidth || it.bgI.width, it.bgI.naturalHeight || it.bgI.height, 1 + p * 0.05);
                }
                vx.drawImage(it.ov, 0, 0, VW, VH);
              }
              const bgap = 8, bw = (VW - 48 - bgap * (items.length - 1)) / items.length;
              for (let k = 0; k < items.length; k++) {
                const bx = 24 + k * (bw + bgap);
                vx.fillStyle = 'rgba(255,255,255,.28)';
                roundRect(vx, bx, 22, bw, 5, 3); vx.fill();
                const fill = k < i ? 1 : k === i ? Math.min(1, p) : 0;
                if (fill > 0) {
                  vx.fillStyle = '#ffffff';
                  roundRect(vx, bx, 22, Math.max(5, bw * fill), 5, 3); vx.fill();
                }
              }
              await new Promise((r) => requestAnimationFrame(r));
            }
            vEl.pause();
          }
          rec.stop();
          const vBlob = await done;
          if (cancelado) throw new Error('cancelado');
          const fname = `mi-${yr}-circulo-vicioso.${ext}`;
          const file = new File([vBlob], fname, { type: cleanMime });
          // (no se sube solo: recien si la persona lo comparte en #cosas o lo baja en la app de Android: subirVideo)
          videoCache = { blob: vBlob, file, fname, dlUrl: '', id: '', ext };
          return videoCache;
        } finally {
          try { vEl.pause(); vEl.removeAttribute('src'); } catch { /* limpio */ }
          try { if (srcNode) srcNode.stop(); } catch { /* ya parado */ }
          try { if (actx) await actx.close(); } catch { /* cerrado */ }
          items.forEach((it) => { if (it.img && it.img.close) it.img.close(); });
        }
      })().catch((err) => { videoProm = null; throw err; });
      return videoProm;
    };
    generarVideoHistoria.listo = () => !!videoCache;
    const share = barraCompartir(currentBlob, currentMeta, () => slides[idx].isSummary ? `mi-${yr}-cv.png` : `mi-${yr}-cv-${idx + 1}.png`, generarVideoHistoria);

    const bVid = el('button', 'st-sbtn vid', '🎬 Video'); bVid.type = 'button';
    bVid.addEventListener('click', async () => {
      if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) { share.note.textContent = 'Tu navegador no soporta exportar video: probá desde Chrome o Safari actualizado.'; return; }
      bVid.disabled = true; const origTxt = bVid.textContent;
      bVid.textContent = videoCache ? 'Descargando…' : 'Preparando…';
      share.note.classList.add('busy');
      share.note.innerHTML = '<i class="mc-spin sm"></i><span>' + (videoCache ? 'Descargando tu video HD…' : 'Preparando y descargando tu video HD con música…') + '</span>';
      try {
        const v = await generarVideoHistoria();
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [v.file] })) {
          try { await navigator.share({ files: [v.file], title: textoShare, text: `${textoShare} ${linkShare}` }); share.note.textContent = '¡Video HD listo!'; return; }
          catch (e) { if (e && e.name === 'AbortError') { share.note.textContent = ''; return; } }
        }
        const a = el('a'); a.href = await urlParaBajar(v); a.download = v.fname; document.body.appendChild(a); a.click(); a.remove();
        share.note.textContent = `¡Video HD guardado (${v.fname})!`;
      } catch { share.note.textContent = 'No se pudo armar el video en este navegador.'; }
      finally { share.note.classList.remove('busy'); bVid.disabled = false; bVid.textContent = origTxt; }
    });
    share.row.appendChild(bVid);
      const syncAudio = () => {
      const p = pausado || holding || document.hidden;
      bAudio.textContent = (silenciado || audioBloqueado) ? '🔇' : '🔊';
      bAudio.title = (silenciado || audioBloqueado) ? 'Activar música' : 'Silenciar música';
      if (silenciado || p) { bgm.pause(); return; }
      bgm.play().then(() => {
        if (audioBloqueado) { audioBloqueado = false; bAudio.textContent = '🔊'; bAudio.title = 'Silenciar música'; }
      }).catch(() => { audioBloqueado = true; bAudio.textContent = '🔇'; bAudio.title = 'Activar música'; });
    };
    bAudio.addEventListener('click', () => {
      if (audioBloqueado) { audioBloqueado = false; silenciado = false; } else { silenciado = !silenciado; }
      syncAudio();
    });
    const syncPausa = () => {
      const p = pausado || holding;
      stage.classList.toggle('pausa', p);
      if (bgVid.src) { if (p) bgVid.pause(); else bgVid.play().catch(() => {}); }
      syncAudio();
    };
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
      stage.className = 'st-stage ' + s.pal + (s.bg ? ' has-bg' : '') + ((pausado || holding) ? ' pausa' : ''); if (s.bg) { bgImg.src = s.bg; bgImg.hidden = false; bgImg.style.animation = s.vid ? 'none' : ''; } else { bgImg.hidden = true; } bgVid.style.opacity = '0'; if (s.vid) { bgVid.poster = s.bg || ''; bgVid.src = s.vid; bgVid.currentTime = 0; bgVid.load(); if (!(pausado || holding)) bgVid.play().catch(() => {}); } else { bgVid.pause(); bgVid.removeAttribute('src'); bgVid.removeAttribute('poster'); }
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
    const onVis = () => syncAudio();
    document.addEventListener('visibilitychange', onVis);
    const unlockAudio = () => { if (!silenciado && audioBloqueado && !pausado && !holding) { audioBloqueado = false; syncAudio(); } };
    stage.addEventListener('pointerdown', unlockAudio, { passive: true });
    stopStory = () => {
      cancelado = true;
      clearTimeout(tmr);
      bgm.pause(); bgm.currentTime = 0;
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVis);
      stage.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', soltar);
    };

    wrap.append(stage, share.row, share.note);
    main.appendChild(wrap);
    syncAudio();
    go(0);
  }
  async function drawSlideOverlay(d, spec, idxSlide, totalSlides) {
    const W = 720, H = 1280, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    const font = (w, s) => `normal ${w} ${s}px "gg sans",system-ui,"Haven Emoji","Segoe UI",Roboto,Arial,sans-serif`;
    const acc = spec.accent || '#ee2d6f';
    const vg = x.createLinearGradient(0, 0, 0, H);
    vg.addColorStop(0, 'rgba(8,9,14,.62)');
    vg.addColorStop(0.36, 'rgba(8,9,14,.22)');
    vg.addColorStop(0.68, 'rgba(8,9,14,.62)');
    vg.addColorStop(1, 'rgba(8,9,14,.88)');
    x.fillStyle = vg; x.fillRect(0, 0, W, H);
    x.textAlign = 'left'; x.fillStyle = 'rgba(255,255,255,.9)'; x.font = font(700, 20);
    x.fillText(`${String(d.comunidad).toUpperCase()} // ${d.anio || 2026} · ${idxSlide + 1}/${totalSlides}`, 24, 58);
    // Medimos bloques de abajo hacia arriba para que quede alineado abajo igual que en la app
    const logoImg = spec.logo ? await load('/puente/logo-carga.png?w=240') : null;
    const wideImg = spec.wideArt ? await load(spec.wideArt) : null;
    const avImg = spec.pillAvatar ? await load(spec.pillAvatar) : null;
    const wrapLines = (txt, maxW, maxL, fnt) => {
      x.font = fnt;
      const words = String(txt || '').split(/\s+/), out = []; let cur = '';
      for (const w of words) {
        const t = cur ? cur + ' ' + w : w;
        if (x.measureText(t).width > maxW && cur) { out.push(cur); cur = w; if (out.length >= maxL) break; }
        else cur = t;
      }
      if (cur && out.length < maxL) out.push(cur);
      return out;
    };
    const quirkLines = spec.quirk ? wrapLines(spec.quirk, W - 120, 2, font(700, 21)) : [];
    const quoteLines = spec.quote ? wrapLines(spec.quote, W - 136, 5, font(600, 25)) : [];
    const hQuirk = quirkLines.length ? (quirkLines.length * 28 + 26) : 0;
    const hStats = (spec.stats && spec.stats.length) ? (Math.ceil(spec.stats.length / 2) * 116 + 14) : 0;
    const hRank = (spec.rank && spec.rank.length) ? (spec.rank.length * 70 + 10) : 0;
    const hQuote = quoteLines.length ? (quoteLines.length * 36 + 44) : 0;
    const hPill = spec.pill ? 62 : 0;
    const hSub = spec.sub ? 36 : 0;
    const hBig = spec.big ? (spec.bigSmall ? 62 : 104) : 0;
    const hKicker = spec.kicker ? 32 : 0;
    const hLogo = logoImg ? 136 : 0;
    const hWide = wideImg ? 206 : 0;
    const totalH = hWide + hLogo + hKicker + hBig + hSub + hPill + hStats + hRank + hQuote + hQuirk + 48;
    let y = Math.max(100, H - 38 - totalH);
    x.textAlign = 'center';
    if (wideImg) {
      const aw = 340, ah = 190, ax = (W - aw) / 2;
      x.save(); roundRect(x, ax, y, aw, ah, 22); x.clip();
      const ir = wideImg.width / wideImg.height, cr = aw / ah;
      let dw = aw, dh = ah, dx = ax, dy = y;
      if (ir > cr) { dw = ah * ir; dx = ax + (aw - dw) / 2; } else { dh = aw / ir; dy = y + (ah - dh) / 2; }
      x.drawImage(wideImg, dx, dy, dw, dh); x.restore();
      x.strokeStyle = 'rgba(56,189,248,.75)'; x.lineWidth = 3; roundRect(x, ax, y, aw, ah, 22); x.stroke();
      y += ah + 18;
    }
    if (logoImg) {
      const r = 58, cx = W / 2, cy = y + r;
      x.save(); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.closePath(); x.clip();
      x.drawImage(logoImg, cx - r, cy - r, r * 2, r * 2); x.restore();
      x.strokeStyle = acc; x.lineWidth = 4; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke();
      y += r * 2 + 20;
    }
    if (spec.kicker) {
      x.save(); x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 12;
      x.fillStyle = '#f7c96e'; x.font = font(800, 21); fitText(x, spec.kicker, W / 2, y + 20, W - 76);
      x.restore(); y += 34;
    }
    if (spec.big) {
      x.save(); x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 16;
      x.fillStyle = '#ffffff';
      if (spec.bigSmall) { x.font = font(900, 48); fitText(x, spec.big, W / 2, y + 44, W - 72); y += 60; }
      else { x.font = font(900, 92); fitText(x, spec.big, W / 2, y + 82, W - 72); y += 98; }
      x.restore();
    }
    if (spec.sub) {
      x.save(); x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 12;
      x.fillStyle = 'rgba(255,255,255,.9)'; x.font = font(600, 24); fitText(x, spec.sub, W / 2, y + 24, W - 80);
      x.restore(); y += 38;
    }
    if (spec.pill) {
      x.font = font(700, 23);
      const tw = Math.min(W - 140, x.measureText(spec.pill).width);
      const pw = tw + (avImg ? 82 : 48), ph = 52, px = (W - pw) / 2;
      x.fillStyle = 'rgba(10,11,16,.72)'; roundRect(x, px, y, pw, ph, 26); x.fill();
      x.strokeStyle = 'rgba(255,255,255,.24)'; x.lineWidth = 1.5; roundRect(x, px, y, pw, ph, 26); x.stroke();
      if (avImg) {
        x.save(); x.beginPath(); x.arc(px + 28, y + ph / 2, 18, 0, Math.PI * 2); x.closePath(); x.clip();
        x.drawImage(avImg, px + 10, y + ph / 2 - 18, 36, 36); x.restore();
        x.textAlign = 'left'; x.fillStyle = '#fff'; fitText(x, spec.pill, px + 56, y + 34, pw - 74); x.textAlign = 'center';
      } else {
        x.fillStyle = '#fff'; fitText(x, spec.pill, W / 2, y + 34, pw - 36);
      }
      y += ph + 16;
    }
    if (spec.stats && spec.stats.length) {
      const cw = 304, ch = 104, gap = 14, sx = (W - cw * 2 - gap) / 2;
      spec.stats.forEach((st, i) => {
        const cx = sx + (i % 2) * (cw + gap), cy = y + Math.floor(i / 2) * (ch + gap);
        x.fillStyle = 'rgba(10,11,16,.72)'; roundRect(x, cx, cy, cw, ch, 18); x.fill();
        x.strokeStyle = 'rgba(255,255,255,.15)'; x.lineWidth = 1.5; roundRect(x, cx, cy, cw, ch, 18); x.stroke();
        x.fillStyle = '#fff'; x.font = font(800, 34); fitText(x, st[0], cx + cw / 2, cy + 50, cw - 24);
        x.fillStyle = 'rgba(255,255,255,.82)'; x.font = font(500, 19); fitText(x, st[1], cx + cw / 2, cy + 82, cw - 24);
      });
      y += Math.ceil(spec.stats.length / 2) * (ch + gap) + 6;
    }
    if (spec.rank && spec.rank.length) {
      const rCols = ['#ee2d6f', '#38bdf8', '#c084fc', '#f7c96e'];
      const rw = W - 96, rh = 58, rx = 48;
      spec.rank.forEach(([rn, rt, rv], i) => {
        const cy = y + i * (rh + 10);
        x.fillStyle = 'rgba(10,11,16,.72)'; roundRect(x, rx, cy, rw, rh, 15); x.fill();
        x.strokeStyle = i < 3 ? rCols[i] + '88' : 'rgba(255,255,255,.15)'; x.lineWidth = 1.5; roundRect(x, rx, cy, rw, rh, 15); x.stroke();
        x.textAlign = 'center'; x.fillStyle = rCols[i] || '#f7c96e'; x.font = font(900, 26); x.fillText(rn, rx + 30, cy + 38);
        x.textAlign = 'right'; x.fillStyle = 'rgba(255,255,255,.82)'; x.font = font(600, 20);
        const vw = Math.min(200, x.measureText(rv).width);
        fitText(x, rv, rx + rw - 18, cy + 37, 200);
        x.textAlign = 'left'; x.fillStyle = '#ffffff'; x.font = font(700, 24);
        fitText(x, rt, rx + 58, cy + 38, rw - 88 - vw);
      });
      x.textAlign = 'center';
      y += spec.rank.length * (rh + 10) + 6;
    }
    if (quoteLines.length) {
      const qx = 48, qw = W - 96, qh = quoteLines.length * 36 + 38;
      x.fillStyle = 'rgba(10,11,16,.76)'; roundRect(x, qx, y, qw, qh, 20); x.fill();
      x.strokeStyle = 'rgba(255,255,255,.2)'; x.lineWidth = 1.5; roundRect(x, qx, y, qw, qh, 20); x.stroke();
      x.fillStyle = '#ffffff'; x.font = font(600, 25);
      quoteLines.forEach((ln, i) => x.fillText(ln, W / 2, y + 40 + i * 36));
      y += qh + 14;
    }
    if (quirkLines.length) {
      const qh = quirkLines.length * 28 + 24, qw = W - 84, qx = 42;
      x.fillStyle = 'rgba(14,15,22,.82)'; roundRect(x, qx, y, qw, qh, 16); x.fill();
      x.strokeStyle = 'rgba(247,201,110,.42)'; x.lineWidth = 1.5; roundRect(x, qx, y, qw, qh, 16); x.stroke();
      x.fillStyle = '#fde6a8'; x.font = font(700, 21);
      quirkLines.forEach((ln, i) => x.fillText(ln, W / 2, y + 32 + i * 28));
    }
    x.strokeStyle = acc; x.lineWidth = 4; roundRect(x, 4, 4, W - 8, H - 8, 22); x.stroke();
    return cv;
  }
  
  async function drawSlideCard(d, spec) {
    const W = 1080, H = 1920, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    const font = (w, s) => `normal ${w} ${s}px "gg sans",system-ui,"Haven Emoji","Segoe UI",Roboto,Arial,sans-serif`;
    const acc = spec.accent || '#ee2d6f';
    const g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#0d0e14'); g.addColorStop(0.55, spec.colors[1]); g.addColorStop(1, '#0d0e14');
    x.fillStyle = g; x.fillRect(0, 0, W, H); if (spec.bg) { const bgI = await load(spec.bg); if (bgI) { const ir = bgI.width / bgI.height, cr = W / H; let dw = W, dh = H, dx = 0, dy = 0; if (ir > cr) { dw = H * ir; dx = (W - dw) / 2; } else { dh = W / ir; dy = (H - dh) / 2; } x.drawImage(bgI, dx, dy, dw, dh); const vg = x.createLinearGradient(0, 0, 0, H); vg.addColorStop(0, 'rgba(8,9,14,.52)'); vg.addColorStop(0.45, 'rgba(8,9,14,.25)'); vg.addColorStop(1, 'rgba(8,9,14,.85)'); x.fillStyle = vg; x.fillRect(0, 0, W, H); } }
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
      () => ({ titulo: d.anio ? `Mirá mi #CVChat${d.anio} en ${d.comunidad} 🐰⭕` : `Mi historia en ${d.comunidad} 🐰⭕`, texto: d.anio ? `Mirá mi #CVChat${d.anio} en ${d.comunidad} 🐰⭕` : `Mi historia en ${d.comunidad} 🐰⭕`, waTexto: d.anio ? `Mirá mi #CVChat${d.anio} en ${d.comunidad} 🐰⭕ ${location.origin}/historia${d.anio}` : `Mi historia en ${d.comunidad} 🐰⭕`, link: d.anio ? `${location.origin}/historia${d.anio}` : location.href }),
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
