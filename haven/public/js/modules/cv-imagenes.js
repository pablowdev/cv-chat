// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Imagenes livianas en el chat, como Discord (puente-imagenes-livianas): las
// fotos subidas se ven en una version reducida (tools/puente/miniaturas.js) y al
// abrirlas, descargarlas o copiar su enlace se usa la original. Como pesan
// mucho menos, se cargan mas a la vez.
cvTemprano('imagenes-livianas', function () {
  const UP = /^\/uploads\/((?!deleted-attachments\/|stickers\/)(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp))$/i;
  const MINI = /\/puente\/mini\/\d+\/([^?#]+)/;
  function toMini(v) {
    if (!v || v.startsWith('data:')) return null;
    let u;
    try { u = new URL(v, location.href); } catch { return null; }
    if (u.origin !== location.origin || u.search) return null;
    const m = UP.exec(u.pathname);
    return m ? '/puente/mini/960/' + m[1] : null;
  }
  function toOriginal(v) {
    const m = typeof v === 'string' && MINI.exec(v);
    return m ? location.origin + '/uploads/' + m[1] : v;
  }
  function swap(img) {
    if (img.dataset.puenteMiniFallo) return;
    const attr = img.hasAttribute('data-lazy-src') ? 'data-lazy-src' : 'src';
    const mini = toMini(img.getAttribute(attr));
    if (!mini) return;
    img.setAttribute(attr, mini);
    if (!img.dataset.puenteMini) {
      img.dataset.puenteMini = '1';
      // Si la reducida no carga: la original, y no se vuelve a cambiar
      img.addEventListener('error', () => {
        const s = img.getAttribute('src') || '';
        if (!s.includes('/puente/mini/')) return;
        img.dataset.puenteMiniFallo = '1';
        img.setAttribute('src', toOriginal(s));
      });
    }
  }
  const scan = (root) => { if (root.matches && root.matches('img.chat-image')) swap(root); if (root.querySelectorAll) root.querySelectorAll('img.chat-image').forEach(swap); };
  scan(document);
  new MutationObserver(muts => {
    for (const m of muts) {
      if (m.type === 'attributes') { if (m.target.matches('img.chat-image')) swap(m.target); }
      else for (const n of m.addedNodes) if (n.nodeType === 1) scan(n);
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'data-lazy-src'] });

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._lazyRealSrc !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    // (Abrir, descargar y copiar: la original. Ahora es parte de _lazyRealSrc, app-media.js.)
    (function more(n) {
      if (app._lazyMedia) { app._lazyMedia.MAX_PARALLEL = 6; return; }
      if (n < 60) setTimeout(() => more(n + 1), 500);
    })(0);
  })();
});

// Vistas previas de enlaces como en Discord, y al instante (puente-embeds): el
// embed que armo Discord para cada enlace lo guarda el puente
// (tools/puente/embeds.js) y aca se dibuja igual que en Discord: franja de color,
// sitio, autor con su foto, titulo, texto, imagen o video, y el pie con logo y
// fecha. Donde no hay embed de Discord (mensajes directos, canales que no se
// sincronizan) queda la vista previa de Haven.
cvTemprano('vistas-previas', function () {
  const known = new Map(); // id del mensaje -> [embeds]  (sin entrada: lo maneja Haven)
  const asked = new Set();
  const sinDiscord = new Set(); // mensajes que no estan en Discord: la vista previa de Haven, sin esperar
  // Lo que viene con el historial (embeds.js), antes de que Haven lo dibuje (lo pone la parte de las previas)
  // (para la tarjeta de los enlaces a juegos: un mensaje con la lista vacia es uno al que le quitaron la vista previa)
  window.puenteVistaQuitada = (id) => { const l = known.get(String(id)); return Array.isArray(l) && l.length === 0; };
  window.puenteEmbedsDatos = (embeds, sin) => {
    if (embeds && typeof embeds === 'object') for (const [id, list] of Object.entries(embeds)) if (Array.isArray(list)) known.set(String(id), list);
    if (Array.isArray(sin)) for (const id of sin) { sinDiscord.add(String(id)); if (sinDiscord.size > 5000) sinDiscord.clear(); }
  };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const okUrl = u => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : null);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // Enlaces que tendrian vista previa (como decide Haven)
  function previewLinks(msgEl) {
    return [...msgEl.querySelectorAll('.message-content a[href], .thread-msg-content a[href]')].filter(a => {
      if (a.closest('.puente-embeds')) return false; // los de adentro de la tarjeta
      const u = a.href;
      if (!/^https?:/i.test(u) || u.startsWith(location.origin)) return false;
      if (/\.(jpg|jpeg|png|gif|webp)(\?.*)?$/i.test(u)) return false;
      if (/^https:\/\/(media\d*\.giphy\.com|media\.tenor\.com|c\.tenor\.com)\//i.test(u)) return false;
      if (/^https?:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\//i.test(u)) return false; // enlace a un mensaje
      if (a.dataset.embedDeferred === 'foro') return false; // un tema del foro: su conversacion (abajo)
      return true;
    });
  }

  // Un enlace a un tema o una respuesta del foro: en lugar de la vista previa (la de Discord repetia el
  // texto, escrito y en la imagen), el tema con su conversacion, como el pedacito de un canal: el primer
  // mensaje y las ultimas respuestas (foro-lector.js). Uno por mensaje, en el chat y en los hilos. Si no
  // se puede (un tema que no es publico, el foro que no contesta), queda la vista previa de siempre
  const FORO_TEMA = /^https?:\/\/foro\.[^/]+\/(?:node\/\d+|forum\/.+\/\d+-[^/?#]*)\/?(?:[?#].*)?$/i;
  const sinHash = u => String(u || '').split('#')[0].replace(/\/+$/, '');
  const foroDatos = new Map(); // enlace -> promesa con la conversacion (null si no hay)
  function foroEnlace(msgEl) {
    if (msgEl.dataset.foroSin === '1' || !msgEl.closest('#messages, #thread-panel')) return null;
    return [...msgEl.querySelectorAll('.message-content a[href], .thread-msg-content a[href]')].find(a => !a.closest('.puente-embeds, .puente-vista-chat') && FORO_TEMA.test(a.href)) || null;
  }
  const deForo = (msgEl, e) => !!(msgEl.dataset.foroUrl && e && e.url && sinHash(e.url) === msgEl.dataset.foroUrl);
  const cuando = (ms) => {
    const d = new Date(ms); if (isNaN(d)) return '';
    const hoy = new Date(), ayer = new Date(Date.now() - 864e5);
    const hm = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === hoy.toDateString()) return 'hoy ' + hm;
    if (d.toDateString() === ayer.toDateString()) return 'ayer ' + hm;
    return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric', year: 'numeric' });
  };
  // Marca el enlace (Haven no busca su vista previa) y dibuja la conversacion; devuelve true si lo tomo
  function foroVista(app, msgEl) {
    const a = foroEnlace(msgEl);
    if (!a) return false;
    const url = sinHash(a.href);
    msgEl.dataset.foroUrl = url;
    a.dataset.embedDeferred = 'foro';
    const cont = a.closest('.message-content, .thread-msg-content');
    if (!cont || (cont.nextElementSibling && cont.nextElementSibling.classList.contains('puente-vista-foro'))) return true;
    const tk = token();
    if (!foroDatos.has(url)) {
      foroDatos.set(url, !tk ? Promise.resolve(null) : fetch('/puente/api/foro/vista?url=' + encodeURIComponent(a.href), { headers: { Authorization: 'Bearer ' + tk } })
        .then(r => (r.ok ? r.json() : r.status === 404 ? { no: true } : null)).catch(() => null)
        .then(d => { if (!d) foroDatos.delete(url); return d && !d.no && Array.isArray(d.filas) && d.filas.length ? d : null; }));
    }
    foroDatos.get(url).then(d => {
      if (!msgEl.isConnected) return;
      if (!d) {
        // Sin la conversacion: la vista previa de siempre
        msgEl.dataset.foroSin = '1'; delete msgEl.dataset.foroUrl;
        if (a.dataset.embedDeferred === 'foro') delete a.dataset.embedDeferred;
        const list = known.get(msgEl.dataset.msgId);
        if (list) { defer(msgEl, true); render(app, msgEl, list); } else try { app._fetchLinkPreviews(msgEl); } catch { /* sin vista previa */ }
        return;
      }
      if (cont.nextElementSibling && cont.nextElementSibling.classList.contains('puente-vista-foro')) return;
      const box = el('div', 'puente-vista-chat puente-vista-foro');
      box.setAttribute('role', 'link'); box.tabIndex = 0; box.title = 'Abrir el tema';
      box.append(el('div', 'puente-vista-cab', 'Foro · ' + d.canal), el('div', 'puente-vista-tema', d.tema));
      for (const m of d.filas) {
        const fila = el('div', 'puente-vista-fila' + (m.marcado ? ' marcado' : ''));
        if (okUrl(m.foto)) { const i = el('img', 'puente-vista-foto'); i.src = m.foto; i.alt = ''; i.loading = 'lazy'; fila.append(i); }
        else fila.append(el('span', 'puente-vista-foto', (m.autor || '?').trim().charAt(0).toUpperCase()));
        const der = el('div', 'puente-vista-der');
        const cab = el('div', 'puente-vista-quien');
        cab.append(el('b', '', m.autor), el('span', '', ' ' + cuando(m.fecha)));
        der.append(cab);
        if (m.texto) der.append(el('div', 'puente-vista-texto', m.texto));
        fila.append(der);
        box.append(fila);
      }
      if (d.respuestas) box.append(el('div', 'puente-vista-pie', d.respuestas + (d.respuestas === 1 ? ' respuesta' : ' respuestas') + ' · Ver el tema'));
      // Tocarlo abre el tema adentro de CV Chat (como el boton del foro); si no se puede, como el enlace
      const ir = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (window.puenteForo) { try { const u = new URL(a.href); window.puenteForo.abrir(u.pathname + u.search + u.hash); return; } catch { /* como el enlace */ } }
        a.click();
      };
      box.addEventListener('click', ir);
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter') ir(e); });
      cont.after(box);
    });
    return true;
  }
  const msgsIn = (root) => {
    const list = root.matches && root.matches('[data-msg-id]') ? [root] : [...root.querySelectorAll('[data-msg-id]')];
    return list.filter(m => /^\d+$/.test(m.dataset.msgId || '') && previewLinks(m).length);
  };

  async function load(ids) {
    const want = ids.filter(id => !known.has(id) && !asked.has(id));
    if (!want.length) return;
    want.forEach(id => asked.add(id));
    const tk = token();
    if (!tk) return;
    for (let i = 0; i < want.length; i += 100) {
      try {
        const r = await fetch('/puente/api/embeds?ids=' + want.slice(i, i + 100).join(','), { headers: { Authorization: 'Bearer ' + tk } });
        if (!r.ok) { want.forEach(id => asked.delete(id)); return; }
        const data = await r.json();
        for (const [id, list] of Object.entries(data)) if (Array.isArray(list)) known.set(id, list);
      } catch { want.forEach(id => asked.delete(id)); return; }
    }
  }

  // ── Texto con el formato de Discord (negrita, cursiva, citas, enlaces...) ──
  function md(raw) {
    const keep = [];
    let s = String(raw || '').replace(/[\u0000-\u0002]/g, '').replace(/\\([\\`*_{}[\]()#+\-.!~|>:@<='"])/g, (m, c) => { keep.push(c); return '\u0000' + (keep.length - 1) + '\u0000'; });
    s = esc(s);
    const code = [];
    s = s.replace(/`([^`\n]+)`/g, (m, c) => { code.push(c); return '\u0001' + (code.length - 1) + '\u0001'; });
    // Los enlaces ya armados se guardan aparte (marcador \u0002): asi el paso de las direcciones sueltas y la
    // negrita no se meten adentro de un atributo (una direccion dentro de otra rompia las comillas del href).
    const hechos = [];
    const guardar = html => '\u0002' + (hechos.push(html) - 1) + '\u0002';
    const enf = x => x.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_\n]+)__/g, '<u>$1</u>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>').replace(/(^|[^\w_])_([^_\n]+)_(?!\w)/g, '$1<em>$2</em>')
      .replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)\u0002]+)\)/g, (m, t, u) => guardar(`<a href="${u}" target="_blank" rel="noopener noreferrer" data-embed-deferred="puente">${enf(t)}</a>`));
    s = s.replace(/(^|[\s(>])(https?:\/\/[^\s<)\u0002]+)/g, (m, p, u) => p + guardar(`<a href="${u}" target="_blank" rel="noopener noreferrer" data-embed-deferred="puente">${u}</a>`));
    s = enf(s);
    // Citas: lineas que empiezan con "> "
    s = s.split('\n').map(l => (/^&gt; ?/.test(l) ? '<span class="pe-quote">' + l.replace(/^&gt; ?/, '') + '</span>' : l)).join('\n');
    s = s.replace(/\n/g, '<br>').replace(/<\/span><br><span class="pe-quote">/g, '<br>');
    for (let v = 0; v < 4 && s.includes('\u0002'); v++) s = s.replace(/\u0002(\d+)\u0002/g, (m, i) => hechos[Number(i)] || '');
    s = s.replace(/\u0001(\d+)\u0001/g, (m, i) => '<code>' + code[i] + '</code>');
    return s.replace(/\u0000(\d+)\u0000/g, (m, i) => esc(keep[i]));
  }

  function when(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const hm = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((today - day) / 86400000);
    if (diff === 0) return 'Hoy a las ' + hm;
    if (diff === 1) return 'Ayer a las ' + hm;
    return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + hm;
  }
  // Las imagenes del proxy de Discord, al tamaño que se ve (como hace Discord)
  function sized(u, w, h, maxW, maxH) {
    const src = okUrl(u);
    if (!src) return null;
    if (!/^https:\/\/(images-ext-\d+|media)\.discordapp\.net\//.test(src) || !w || !h) return src;
    const k = Math.min(1, maxW / w, maxH / h), dpr = Math.min(2, window.devicePixelRatio || 1);
    return src + (src.includes('?') ? '&' : '?') + 'format=webp&width=' + Math.round(w * k * dpr) + '&height=' + Math.round(h * k * dpr);
  }
  function link(cls, text, href) {
    const h = okUrl(href);
    const a = el(h ? 'a' : 'span', cls, text);
    if (h) { a.href = h; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.dataset.embedDeferred = 'puente'; } // sin vista previa de Haven
    return a;
  }
  function image(app, m, cls, maxW, maxH) {
    const img = el('img', cls);
    img.src = sized(m.url, m.w, m.h, maxW, maxH);
    img.alt = '';
    img.loading = 'lazy';
    if (m.w && m.h) { const k = Math.min(1, maxW / m.w, maxH / m.h); img.width = Math.round(m.w * k); img.height = Math.round(m.h * k); }
    img.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (app._openLightbox) app._openLightbox(okUrl(m.url), img); });
    return img;
  }
  // Video: la miniatura con el boton de play; al tocarla, el video (YouTube adentro, o el archivo)
  function video(app, e) {
    const thumb = e.thumbnail || e.image;
    const box = el('div', 'pe-video');
    const ratio = (e.video.w && e.video.h) ? e.video.h / e.video.w : (thumb && thumb.w && thumb.h ? thumb.h / thumb.w : 9 / 16);
    box.style.aspectRatio = String(1 / ratio);
    // Los verticales, como en Discord: hasta 20rem de alto (mas angostos, con la misma proporcion)
    if (ratio > 1) box.style.width = 'min(25rem, 100%, ' + (20 / ratio).toFixed(2) + 'rem)';
    if (thumb) { const t = el('img', 'pe-video-thumb'); t.src = sized(thumb.url, thumb.w, thumb.h, 400, 300); t.alt = ''; t.loading = 'lazy'; box.appendChild(t); }
    const play = el('button', 'pe-play'); play.type = 'button'; play.title = 'Reproducir';
    play.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l10.5-6.5z"/></svg>';
    box.appendChild(play);
    box.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const yt = okUrl(e.video.url) && /youtube(-nocookie)?\.com\/embed\//.test(e.video.url) ? e.video.url : null;
      box.textContent = '';
      if (yt) {
        const f = el('iframe'); f.src = yt + (yt.includes('?') ? '&' : '?') + 'autoplay=1&rel=0';
        f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin';
        box.appendChild(f);
      } else {
        const v = el('video'); v.src = okUrl(e.video.proxy) || okUrl(e.video.url); v.controls = true; v.autoplay = true; v.playsInline = true;
        // Pantalla completa a mano (en un video angosto el navegador la esconde en los tres puntitos)
        const grande = el('button', 'pe-grande'); grande.type = 'button'; grande.title = 'Pantalla completa';
        grande.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M4 4h6v2H6v4H4V4Zm10 0h6v6h-2V6h-4V4ZM4 14h2v4h4v2H4v-6Zm14 0h2v6h-6v-2h4v-4Z"/></svg>';
        // Donde no hay pantalla completa (la app de Android): el video ocupa toda la ventana, y el mismo boton lo cierra
        const fijo = (si) => { box.classList.toggle('pe-fijo', si); grande.title = si ? 'Achicar' : 'Pantalla completa'; };
        grande.addEventListener('click', (ev) => {
          ev.preventDefault(); ev.stopPropagation();
          if (box.classList.contains('pe-fijo')) { fijo(false); return; }
          const sinNativa = () => (v.webkitEnterFullscreen ? v.webkitEnterFullscreen() : fijo(true));
          try {
            if (v.requestFullscreen && document.fullscreenEnabled !== false) v.requestFullscreen().catch(sinNativa);
            else sinNativa();
          } catch { fijo(true); }
        });
        document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && box.classList.contains('pe-fijo')) fijo(false); });
        box.append(v, grande);
      }
    }, { once: true });
    return box;
  }
  function gifv(e) {
    const v = el('video', 'pe-gifv');
    v.src = okUrl(e.video.proxy) || okUrl(e.video.url); v.autoplay = true; v.loop = true; v.muted = true; v.playsInline = true;
    if (e.video.w && e.video.h) { const k = Math.min(1, 400 / e.video.w, 300 / e.video.h); v.width = Math.round(e.video.w * k); v.height = Math.round(e.video.h * k); }
    return v;
  }

  function card(app, e, extraImages) {
    // Un enlace a una imagen o un gif sueltos: como en Discord, solo la imagen
    if (e.type === 'gifv' && e.video) { const w = el('div', 'puente-embed-media'); w.appendChild(gifv(e)); return w; }
    if (e.type === 'image' && (e.thumbnail || e.image)) { const w = el('div', 'puente-embed-media'); w.appendChild(image(app, e.image || e.thumbnail, 'pe-solo', 400, 300)); return w; }
    const c = el('article', 'puente-embed');
    if (Number.isInteger(e.color)) c.style.setProperty('--pe-color', '#' + e.color.toString(16).padStart(6, '0'));
    const body = el('div', 'pe-body');
    if (e.provider) body.appendChild(link('pe-provider', e.provider.name, e.provider.url));
    if (e.author) {
      const a = el('div', 'pe-author');
      if (okUrl(e.author.icon)) { const i = el('img', 'pe-author-icon'); i.src = sized(e.author.icon, 64, 64, 24, 24); i.alt = ''; a.appendChild(i); }
      a.appendChild(link('pe-author-name', e.author.name, e.author.url));
      body.appendChild(a);
    }
    if (e.title) body.appendChild(link('pe-title', e.title, e.url));
    if (e.description) { const d = el('div', 'pe-desc'); d.innerHTML = md(e.description); body.appendChild(d); }
    if (e.fields && e.fields.length) {
      const fs = el('div', 'pe-fields');
      for (const f of e.fields) { const x = el('div', 'pe-field' + (f.inline ? ' inline' : '')); const n = el('div', 'pe-field-name'); n.innerHTML = md(f.name); const v = el('div', 'pe-field-value'); v.innerHTML = md(f.value); x.append(n, v); fs.appendChild(x); }
      body.appendChild(fs);
    }
    const bigThumb = e.thumbnail && (e.type === 'article' || e.type === 'link') && (e.thumbnail.w || 0) >= 300;
    if (e.type === 'video' && e.video) body.appendChild(video(app, e));
    else if (e.image || bigThumb) {
      const imgs = [e.image || e.thumbnail, ...(extraImages || [])];
      const g = el('div', 'pe-images' + (imgs.length > 1 ? ' pe-grid-' + Math.min(imgs.length, 4) : ''));
      imgs.slice(0, 4).forEach(m => g.appendChild(image(app, m, 'pe-image', imgs.length > 1 ? 200 : 400, imgs.length > 1 ? 200 : 300)));
      body.appendChild(g);
    } else if (e.thumbnail) {
      c.classList.add('pe-has-thumb');
      const t = image(app, e.thumbnail, 'pe-thumb', 80, 80);
      c.appendChild(t);
    }
    if (e.footer || e.timestamp) {
      const f = el('div', 'pe-footer');
      if (e.footer && okUrl(e.footer.icon)) { const i = el('img', 'pe-footer-icon'); i.src = sized(e.footer.icon, 64, 64, 20, 20); i.alt = ''; f.appendChild(i); }
      f.appendChild(el('span', '', [e.footer && e.footer.text, e.timestamp && when(e.timestamp)].filter(Boolean).join(' • ')));
      body.appendChild(f);
    }
    c.insertBefore(body, c.firstChild);
    if (e.type !== 'video') conVideo(app, c, e);
    return c;
  }

  // Los tuits con video: Discord guarda solo la foto, asi que el video se busca aparte (la vista previa de
  // tuits del puente, vincular.js) y va en la tarjeta en lugar de la foto, para verlo aca mismo
  const TUIT = /^https?:\/\/(?:(?:www\.|mobile\.)?(?:twitter|x)\.com|(?:[a-z0-9-]+\.)?(?:fxtwitter|fixupx|vxtwitter|fixvx|faggotx)\.com)\/[A-Za-z0-9_]{1,20}\/status(?:es)?\/\d+/i;
  const tuits = new Map(); // enlace -> promesa con la vista previa
  function conVideo(app, c, e) {
    const u = okUrl(e.url);
    if (!u || !TUIT.test(u)) return;
    const tk = token();
    if (!tk) return;
    if (!tuits.has(u)) {
      tuits.set(u, fetch('/api/link-preview?url=' + encodeURIComponent(u), { headers: { Authorization: 'Bearer ' + tk } })
        .then(r => (r.ok ? r.json() : null)).catch(() => null)
        .then(d => { if (!d) tuits.delete(u); return d; }));
    }
    tuits.get(u).then(d => {
      if (!d || !okUrl(d.video) || !c.isConnected || c.querySelector('.pe-video')) return;
      const v = video(app, { video: { url: d.video, w: d.videoW, h: d.videoH }, thumbnail: okUrl(d.image) ? { url: d.image, w: d.videoW, h: d.videoH } : null });
      c.querySelectorAll('.pe-thumb, .pe-images').forEach(n => n.remove());
      c.classList.remove('pe-has-thumb');
      const body = c.querySelector('.pe-body'), pie = body && body.querySelector('.pe-footer');
      if (body) body.insertBefore(v, pie || null);
    });
  }

  function render(app, msgEl, list) {
    const content = msgEl.querySelector('.message-content, .thread-msg-content');
    if (!content) return;
    content.querySelectorAll(':scope .link-preview, :scope > .puente-embeds').forEach(n => n.remove());
    // (una lista vacia es una vista previa quitada con la ✕: la tarjeta de los enlaces a juegos tampoco va)
    if (!list.length) msgEl.dataset.sinVista = '1'; else delete msgEl.dataset.sinVista;
    list = list.filter(e => !deForo(msgEl, e)); // (el tema del foro ya tiene su conversacion)
    if (!list.length) return;
    const box = el('div', 'puente-embeds');
    // Varias imagenes del mismo enlace (un tweet con 4 fotos): una tarjeta con la grilla, como Discord
    for (let i = 0; i < list.length; i++) {
      const e = list[i], extra = [];
      while (list[i + 1] && e.url && list[i + 1].url === e.url && list[i + 1].image && !list[i + 1].title && !list[i + 1].description) { extra.push(list[i + 1].image); i++; }
      try { box.appendChild(card(app, e, extra)); } catch (err) { console.warn('[puente] embed:', err); }
    }
    content.appendChild(box);
  }

  // Haven no dibuja su vista previa en los enlaces de los mensajes que tienen embed de Discord
  function defer(msgEl, on) {
    for (const a of previewLinks(msgEl)) {
      if (on && !a.dataset.embedDeferred) a.dataset.embedDeferred = 'puente';
      else if (!on && a.dataset.embedDeferred === 'puente') delete a.dataset.embedDeferred;
    }
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._fetchLinkPreviews !== 'function' || !app.socket) { if (++tries < 120) setTimeout(wait, 500); return; }
    // (momento '_fetchLinkPreviews', cv-base.js: lo toma y llama a lo de Haven, _fetchLinkPreviewsHaven, cuando hace falta)
    cvAl('_fetchLinkPreviews', function (containerEl, ...rest) {
      const self = this;
      let msgs = [];
      // Los enlaces a temas del foro: su conversacion, antes de que Haven elija sus vistas previas
      try {
        if (containerEl) for (const m of (containerEl.matches && containerEl.matches('[data-msg-id]') ? [containerEl] : containerEl.querySelectorAll('[data-msg-id]'))) foroVista(self, m);
      } catch (err) { console.warn('[puente] foro:', err); }
      try { msgs = containerEl ? msgsIn(containerEl) : []; } catch { msgs = []; }
      if (!msgs.length) return; // lo de Haven
      // Lo que ya se sabe (vino con el historial, o de antes) se dibuja ya, con el mensaje; solo se
      // espera por los que faltan, y los demas no esperan por ellos
      const pend = [];
      for (const m of msgs) {
        const id = m.dataset.msgId, list = known.get(id);
        if (list) { defer(m, true); render(self, m, list); }
        else if (sinDiscord.has(id)) defer(m, false); // sin embed de Discord: la vista previa de Haven
        else { defer(m, true); pend.push(m); }
      }
      self._fetchLinkPreviewsHaven(containerEl, ...rest);
      if (!pend.length) return false;
      load(pend.map(m => m.dataset.msgId)).finally(() => {
        for (const m of pend) {
          const list = known.get(m.dataset.msgId);
          if (list) render(self, m, list);
          else { defer(m, false); self._fetchLinkPreviewsHaven(m); }
        }
      });
      return false;
    });
    // El embed de Discord llega un instante despues del mensaje: se reemplaza al vuelo
    app.socket.on('puente-embeds', (d) => {
      if (!d || !d.messageId || !Array.isArray(d.embeds)) return;
      const id = String(d.messageId);
      // Discord no armo nada (pasa con los enlaces a X): la vista previa de Haven, como en los que no estan en Discord
      if (d.haven) {
        known.delete(id); sinDiscord.add(id);
        document.querySelectorAll('[data-msg-id="' + id + '"]').forEach(m => {
          m.querySelectorAll('.puente-embeds').forEach(n => n.remove());
          defer(m, false);
          if (!m.querySelector('.link-preview')) { try { app._fetchLinkPreviews(m); } catch (err) { console.warn('[puente] vista previa:', err); } }
        });
        return;
      }
      known.set(id, d.embeds);
      // (igual que al abrir el canal: solo si el mensaje tiene un enlace de afuera; un enlace al mismo chat ya tiene su tarjeta)
      document.querySelectorAll('[data-msg-id="' + id + '"]').forEach(m => { if (!previewLinks(m).length) return; defer(m, true); render(app, m, d.embeds); });
    });
    // Al abrir la app Haven puede pedir sus vistas previas antes de que esto este listo, y llegan
    // despues de la de Discord: en un mensaje que ya tiene la de Discord, la de Haven no queda
    const sobra = (lp) => { const m = lp.closest('[data-msg-id]'); if (m && m.querySelector('.puente-embeds')) lp.remove(); };
    new MutationObserver((muts) => {
      for (const mu of muts) for (const n of mu.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.classList.contains('link-preview')) sobra(n);
        else if (n.firstElementChild) n.querySelectorAll('.link-preview').forEach(sobra);
      }
    }).observe(document.body, { childList: true, subtree: true });
  })();
});
