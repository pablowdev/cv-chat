// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Enlaces a mensajes, como en Discord (puente-enlaces-mensajes):
//  - "Copiar enlace del mensaje" en el menu del mensaje (PC y celular), en todos
//    los canales (el de Haven solo aparece en los publicos). Es el enlace de
//    Haven (/app?channel=...&message=...), mas &thread= si esta en un hilo.
//  - Tocar un enlace a un mensaje o canal, de CV Chat o de Discord, lo abre aca
//    mismo, en el mensaje (tambien dentro de un hilo), sin recargar. Nunca abre
//    Discord: si el mensaje no esta en CV Chat (o no lo podes ver), lo avisa.
//  - Esos enlaces se ven como "#canal › mensaje", como en Discord.
//  - Al entrar con un enlace de un mensaje de un hilo, se abre el hilo.
//  Al pasar a Discord, el puente cambia los enlaces de CV Chat por los de alla.
cvTemprano('enlaces-a-mensajes', function () {
  // (la direccion con la que se entro, leida ya: Haven la limpia apenas abre el canal del enlace, antes de que esto
  // termine de esperar al chat, y el hilo de un enlace a una respuesta no se abria; 10/12/2026)
  const entrada = new URLSearchParams(location.search);
  const DISCORD = /^https?:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/(\d+|@me)\/(\d+)(?:\/(\d+))?\/?$/i;
  const cache = new Map();
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };

  // Que enlace es: { key, q } para preguntarle al servidor, o null
  function parse(href) {
    let u;
    try { u = new URL(href, location.href); } catch { return null; }
    const d = DISCORD.exec(u.origin + u.pathname);
    if (d) return d[3] ? { key: 'd' + d[3], q: 'discord=' + d[3] + '&canal=' + d[2], discord: true } : { key: 'c' + d[2], q: 'canal=' + d[2], discord: true };
    if (u.origin === location.origin && /^\/app(?:\.html)?$/.test(u.pathname)) {
      const m = u.searchParams.get('message'), c = u.searchParams.get('channel');
      if (m && /^\d+$/.test(m)) return { key: 'm' + m, q: 'id=' + m };
      if (c && /^[a-f0-9]{8}$/i.test(c)) return { key: 'k' + c, q: 'codigo=' + c };
    }
    return null;
  }

  // A donde lleva: { data } si esta, { missing: true } si no esta (o no lo podes
  // ver), { failed: true } si el servidor no contesto. Solo se recuerdan las dos
  // primeras: un fallo (por ejemplo, mientras se reinicia el servidor) se vuelve a
  // intentar la proxima vez.
  function resolve(p) {
    if (cache.has(p.key)) return cache.get(p.key);
    const tk = token();
    if (!tk) return Promise.resolve({ failed: true });
    const pr = fetch('/puente/api/mensaje?' + p.q, { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => (r.ok ? r.json().then(data => ({ data })) : r.status === 404 ? { missing: true } : { failed: true }))
      .catch(() => ({ failed: true }))
      .then(res => { if (res.failed) cache.delete(p.key); return res; });
    cache.set(p.key, pr);
    return pr;
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function flash(el) {
    el.scrollIntoView({ block: 'center' });
    el.classList.add('highlight-flash');
    setTimeout(() => el.classList.remove('highlight-flash'), 2000);
  }

  // Cambiar de canal y esperar a que Haven dibuje sus mensajes. Antes se esperaba un tiempo fijo:
  // si el canal tardaba mas en llegar (en el celular, seguido), se dibujaba despues del salto y
  // dejaba todo abajo de todo, lejos del mensaje
  function switchAndWait(app, code) {
    return new Promise((done) => {
      const s = app.socket;
      let over = false, timer = null;
      const finish = () => { if (over) return; over = true; clearTimeout(timer); if (s) s.off('message-history', onHistory); setTimeout(done, 150); };
      const onHistory = (d) => { if (d && d.channelCode === code && !d.around) finish(); };
      if (s) s.on('message-history', onHistory);
      timer = setTimeout(finish, 8000);
      app.switchChannel(code);
    });
  }
  // Saltar al mensaje y fijarse que haya quedado a la vista: si no estaba dibujado, Haven trae los de
  // alrededor y lo marca; si algo lo volvio a mandar abajo, se lo vuelve a buscar
  async function jump(app, id) {
    app._jumpToMessage(id);
    let el = null;
    for (let i = 0; i < 40 && !el; i++) { await sleep(150); el = document.querySelector('#messages [data-msg-id="' + id + '"]'); }
    if (!el) return;
    await sleep(500);
    el = document.querySelector('#messages [data-msg-id="' + id + '"]');
    const box = document.getElementById('messages');
    if (!el || !box) return;
    const a = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (a.bottom > b.top + 20 && a.top < b.bottom - 20) return;
    app._coupledToBottom = false;
    flash(el);
  }

  // En la ventanita de mensajes de la web y del foro (cv-foro-dms.js) solo entran los mensajes directos: un canal o un
  // tema del foro va al chat completo, en otra pestaña y en ese mensaje
  const enVentanita = window.name === 'cv-ventana';
  const vaAfuera = (app, code) => { const ch = enVentanita && app && (app.channels || []).find(c => c && c.code === code); return !!ch && !ch.is_dm; };
  const enOtraPestana = (url) => window.open(url, '_blank', 'noopener');

  // Ir al canal y al mensaje (o al hilo y a su mensaje)
  async function open(app, r) {
    if (!r || !r.codigo) return;
    if (vaAfuera(app, r.codigo)) { enOtraPestana(location.origin + '/app?channel=' + r.codigo + (r.mensaje ? '&message=' + r.mensaje : '') + (r.hilo ? '&thread=' + r.hilo : '')); return; }
    // En el celular, el panel de los canales tapa el chat (al tocar una notificacion o un enlace desde ahi)
    try { if (document.getElementById('app-body')?.classList.contains('mobile-sidebar-open')) app._closeMobilePanels?.(); } catch { /* sigue */ }
    // Un foro (un tema o una respuesta): en la web del foro (cv-foro.js)
    if (app._foroWebIr && app._foroWebIr(r.codigo, r.mensaje)) return;
    if (app.currentChannel !== r.codigo) await switchAndWait(app, r.codigo);
    if (r.hilo) {
      app._jumpToMessage(r.hilo);
      // (si va a una respuesta, el hilo se abre en ella, con las de alrededor: app-threads.js, around; Haven la marca)
      if (r.mensaje && String(r.mensaje) !== String(r.hilo)) app._threadJumpTarget = Number(r.mensaje);
      if (typeof app._openThread === 'function') app._openThread(r.hilo);
      for (let i = 0; i < 40; i++) {
        const el = document.querySelector('#thread-panel [data-msg-id="' + r.mensaje + '"]');
        if (el) { flash(el); return; }
        await sleep(100);
      }
    } else if (r.mensaje) await jump(app, r.mensaje);
  }

  function messageLink(app, msgEl) {
    const id = msgEl && msgEl.dataset.msgId;
    if (!id || !app.currentChannel) return null;
    const inThread = msgEl.closest('#thread-panel');
    const root = inThread && app._activeThreadParent && String(app._activeThreadParent) !== String(id) ? app._activeThreadParent : null;
    return location.origin + '/app?channel=' + app.currentChannel + '&message=' + id + (root ? '&thread=' + root : '');
  }
  function copyLink(app, msgEl) {
    const url = messageLink(app, msgEl);
    if (!url) return;
    const done = () => { if (app._showToast) app._showToast(L('Enlace del mensaje copiado', 'Message link copied'), 'success'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => { if (app._copyTextFallback) app._copyTextFallback(url, done); });
    else if (app._copyTextFallback) app._copyTextFallback(url, done);
  }
  // abrir(url): ir a un mensaje de la app sin recargar (lo usa la ventana de "Tu historia")
  // Si el mensaje ya no esta (lo borraron), se abre el canal igual y se avisa
  function openUrl(href) {
    const p = parse(href); if (!p) return false;
    // (en la ventanita, si el enlace ya dice que es un canal, en el acto: el navegador deja abrir una pestaña solo un
    // ratito despues del toque, y si el servidor tardaba en contestar no pasaba nada)
    if (enVentanita && !p.discord) {
      const u = new URL(href, location.href);
      if (vaAfuera(window.app, u.searchParams.get('channel'))) { enOtraPestana(u.href); return true; }
    }
    resolve(p).then(res => {
      const app = window.app;
      if (!app) return;
      if (res.data) { open(app, res.data); return; }
      let code = null;
      try { code = new URL(href, location.href).searchParams.get('channel'); } catch { /* sin canal */ }
      const known = code && (app.channels || []).some(c => c && c.code === code);
      if (known) open(app, { codigo: code });
      if (app._showToast) app._showToast(res.failed ? L('No se pudo abrir el mensaje. Probá de nuevo en un momento.', "Couldn't open the message. Try again in a moment.") : L('Ese mensaje ya no está: lo borraron' + (known ? '' : ', o no tenés acceso a ese canal'), `That message is gone: it was deleted${known ? '' : ", or you don't have access to that channel"}`), 'error');
    });
    return true;
  }
  window.puenteEnlaces = { copiar: copyLink, abrir: openUrl };

  // El enlace pasa a ser el de CV Chat (asi tampoco lleva a Discord al abrirlo en
  // otra pestaña) y, si se veia la direccion tal cual, dice "#canal › mensaje"
  // En Discord un enlace entre < > se muestra sin vista previa; Haven dejaba los
  // signos a la vista ("<https://...>"): se sacan, como se ve en Discord
  function unbracket(a) {
    if (a.dataset.puenteSinSignos) return;
    a.dataset.puenteSinSignos = '1';
    const prev = a.previousSibling, next = a.nextSibling;
    if (!prev || prev.nodeType !== 3 || !prev.nodeValue.endsWith('<')) return;
    const raw = a.getAttribute('href') || '';
    if (/(>|%3E)$/i.test(raw)) {
      a.setAttribute('href', raw.replace(/(>|%3E)$/i, ''));
      if (/(>|%3E)$/i.test(a.textContent)) a.textContent = a.textContent.replace(/(>|%3E)$/i, '');
    } else if (next && next.nodeType === 3 && next.nodeValue.startsWith('>')) next.nodeValue = next.nodeValue.slice(1);
    // (Haven a veces ya se comio el ">" del final y deja solo el "<")
    else if (next && !(next.nodeType === 3 && /^\s/.test(next.nodeValue)) && next.nodeName !== 'BR') return;
    prev.nodeValue = prev.nodeValue.slice(0, -1);
  }

  // Debajo del mensaje, un pedacito del canal (o de alrededor del mensaje), como la vista previa de
  // cualquier enlace: uno por mensaje, solo en el chat y en los hilos. Tocarlo lleva ahi
  const vistas = new Map();
  // (el dia viene del servidor en castellano: "hoy 14:32", "27/11/2026")
  const diaEn = (s) => String(s || '').replace(/^hoy /, 'today ').replace(/^ayer /, 'yesterday ').replace(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/, (x, d, m, a) => new Date(+a, m - 1, +d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }));
  function vista(a, p, r) {
    const cont = a.closest('.message-content, .thread-msg-content');
    if (!cont || !cont.closest('#messages, #thread-panel, #puente-guia') || cont.dataset.puenteVista) return;
    cont.dataset.puenteVista = '1';
    const tk = token();
    if (!tk) return;
    if (!vistas.has(p.key)) {
      vistas.set(p.key, fetch('/puente/api/mensaje?' + p.q + '&vista=1' + (window.app && window.app._cvEnPide ? window.app._cvEnPide('&') : ''), { headers: { Authorization: 'Bearer ' + tk } })
        .then(x => (x.ok ? x.json() : null)).catch(() => null)
        .then(d => { if (!d) vistas.delete(p.key); return d; }));
    }
    vistas.get(p.key).then(d => {
      if (!d || !d.vista || !d.vista.length || !cont.isConnected || (cont.nextElementSibling && cont.nextElementSibling.classList.contains('puente-vista-chat'))) return;
      const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
      const box = el('div', 'puente-vista-chat');
      box.setAttribute('role', 'link'); box.tabIndex = 0; box.title = L('Abrir en CV Chat', 'Open in CV Chat');
      box.append(el('div', 'puente-vista-cab', '#' + r.canal));
      // El enlace a un mensaje muestra solo ese mensaje, entero (el de un canal, sus ultimos mensajes)
      const solo = d.vista.some(m => m.marcado);
      if (solo) box.classList.add('puente-vista-solo');
      // Los emojis del club (:cv1:) como en el chat
      const conEmojis = (t, e = el('div', 'puente-vista-texto')) => {
        const lista = (window.app && Array.isArray(window.app.customEmojis)) ? window.app.customEmojis : [];
        const re = /<a?:([a-zA-Z0-9_-]+):[0-9]+>|:([a-zA-Z0-9_-]+):/g;
        let k = 0, x;
        while ((x = re.exec(t))) {
          const ce = lista.find(c => c.name === (x[1] || x[2]));
          if (!ce) continue;
          if (x.index > k) e.append(document.createTextNode(t.slice(k, x.index)));
          const i = el('img', 'custom-emoji puente-vista-emoji'); i.src = ce.url; i.alt = ':' + ce.name + ':'; i.title = i.alt; e.append(i);
          k = x.index + x[0].length;
        }
        if (k < t.length) e.append(document.createTextNode(t.slice(k)));
        return e;
      };
      // El mensaje solo, si es de varios renglones: como en el chat, con sus renglones y sus **negritas**
      const conFormato = (t) => {
        const e = el('div', 'puente-vista-texto');
        String(t).split('\n').forEach((renglon, i) => {
          if (i) e.append(document.createElement('br'));
          renglon.split(/\*\*(.+?)\*\*/g).forEach((pedazo, k) => { if (pedazo) conEmojis(pedazo, k % 2 ? e.appendChild(el('b')) : e); });
        });
        return e;
      };
      for (const m of (solo ? d.vista.filter(m => m.marcado) : d.vista)) {
        const fila = el('div', 'puente-vista-fila' + (m.marcado ? ' marcado' : ''));
        if (m.foto) { const i = el('img', 'puente-vista-foto'); i.src = m.foto; i.alt = ''; i.loading = 'lazy'; fila.append(i); }
        else fila.append(el('span', 'puente-vista-foto', (m.autor || '?').trim().charAt(0).toUpperCase()));
        const der = el('div', 'puente-vista-der');
        const cab = el('div', 'puente-vista-quien');
        cab.append(el('b', '', m.autor), el('span', '', ' ' + L(m.hora || '', diaEn(m.hora))));
        der.append(cab);
        if (solo && m.renglones) der.append(conFormato(m.renglones));
        else if (m.texto) der.append(conEmojis(m.texto));
        if (m.imagen) { const i = el('img', 'puente-vista-imagen'); i.src = m.imagen; i.alt = ''; i.loading = 'lazy'; der.append(i); }
        // Un video: su primer cuadro con el ▶ (tocarlo lleva al mensaje, donde se mira)
        else if (m.video && /^https?:\/\//.test(m.video)) {
          const w = el('div', 'puente-vista-video');
          w.style.cssText = 'position:relative;display:inline-block;max-width:100%;margin-top:.25rem;border-radius:.25rem;overflow:hidden;background:#000;line-height:0';
          const v = document.createElement('video');
          v.src = m.video + '#t=0.1'; v.preload = 'metadata'; v.muted = true; v.playsInline = true;
          v.style.cssText = 'display:block;max-width:100%;max-height:12rem;pointer-events:none';
          const p = el('span', '', '▶');
          p.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:2.5rem;height:2.5rem;border-radius:50%;background:rgba(0,0,0,.6);color:#fff;font-size:1.1rem;line-height:2.5rem;text-align:center;padding-left:.15rem;box-sizing:border-box';
          w.append(v, p); der.append(w);
        }
        fila.append(der);
        box.append(fila);
      }
      const ir = (e) => { e.preventDefault(); e.stopPropagation(); if (window.app) open(window.app, r); };
      box.addEventListener('click', ir);
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter') ir(e); });
      cont.after(box);
      if (solo) sinCita(cont);
    });
  }

  // "Un día como hoy" (logros.js) trae el mensaje citado para Discord; en CV Chat ya se ve en la vista previa
  // de abajo, asi que la cita (quien lo dijo y el texto) no se muestra: queda el titulo y las reacciones
  function sinCita(cont) {
    const t = cont.textContent || '';
    if (!t.trim().startsWith('📅') || !t.includes('Un día como hoy') || !t.includes('⭐')) return;
    const cita = cont.querySelector('blockquote.chat-blockquote');
    if (!cita) return;
    const nodos = [...cont.childNodes];
    const iCita = nodos.indexOf(cita);
    const iFin = nodos.findIndex(n => n.nodeType === 3 && n.nodeValue.includes('⭐'));
    const iBr = nodos.findIndex(n => n.nodeName === 'BR');
    if (iCita < 0 || iFin < iCita || iBr < 0 || iBr > iCita) return;
    // lo que hay entre el titulo y las reacciones: si no es solo la cita, su autor y renglones vacios
    // (por ejemplo, enlaces a imagenes), se deja
    const medio = nodos.slice(iBr + 1, iFin);
    const vacio = (n) => n.nodeName === 'BR' || (n.nodeType === 3 && !n.nodeValue.trim());
    const autor = nodos.slice(iBr + 1, iCita).filter(n => !vacio(n));
    const soloCita = medio.every(n => vacio(n) || n === cita || autor.includes(n)) && autor.length <= 1;
    const quien = autor.length === 1 && autor[0].nodeName === 'STRONG' ? autor : [];
    // (si hay mas cosas, por ejemplo enlaces a imagenes: sale la cita con su autor y los renglones vacios hasta lo que sigue)
    const kSig = nodos.findIndex((n, k) => k > iCita && !vacio(n));
    const otra = quien.length || iCita === iBr + 1 ? nodos.slice(iBr + 1, kSig) : [cita];
    for (const n of soloCita ? medio : otra) {
      if (n.nodeType === 1) n.style.display = 'none';
      else if (n.nodeType === 3) n.nodeValue = '';
    }
  }

  function label(a) {
    unbracket(a);
    if (a.dataset.puenteEnlace) return;
    const p = parse(a.href);
    if (!p) return;
    const text = a.textContent.trim();
    const showsUrl = !!text && (text === a.href || text === a.getAttribute('href') || /^https?:\/\//.test(text));
    a.dataset.puenteEnlace = '1';
    resolve(p).then(res => {
      const r = res.data;
      if (!r || !a.isConnected) { if (res.failed) delete a.dataset.puenteEnlace; return; }
      if (p.discord) {
        a.dataset.discord = a.href;
        a.href = location.origin + '/app?channel=' + r.codigo + (r.mensaje ? '&message=' + r.mensaje : '') + (r.hilo ? '&thread=' + r.hilo : '');
      }
      if (r.canal) vista(a, p, r);
      if (!showsUrl) return;
      a.title = L('Abrir en CV Chat', 'Open in CV Chat');
      a.classList.add('puente-enlace-msj');
      a.textContent = (r.canal ? '#' + r.canal : L('Mensaje directo', 'Direct message')) + (r.mensaje ? L(' › mensaje', ' › message') : '');
    });
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    const box = document.getElementById('messages');
    if (!app || typeof app._jumpToMessage !== 'function' || typeof app.switchChannel !== 'function' || !box) { if (++tries < 120) setTimeout(wait, 500); return; }

    // Clic en un enlace a un mensaje: abrirlo aca mismo
    document.addEventListener('click', (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element && e.target.closest('a[href]');
      if (!a || !a.closest('#messages, #thread-panel, #search-panel, #pinned-panel, .puente-sr, .message-content')) return;
      const p = parse(a.href);
      if (!p) return;
      e.preventDefault();
      e.stopPropagation();
      resolve(p).then(res => {
        if (res.data) { open(app, res.data); return; }
        if (!app._showToast) return;
        if (res.failed) app._showToast(L('No se pudo abrir el enlace. Probá de nuevo en un momento.', "Couldn't open the link. Try again in a moment."), 'error');
        else app._showToast(p.discord ? L('Ese mensaje no está en CV Chat, o no tenés acceso a ese canal', "That message isn't in CV Chat, or you don't have access to that channel") : L('Ese mensaje no existe, o no tenés acceso a ese canal', "That message doesn't exist, or you don't have access to that channel"), 'error');
      });
    }, true);

    // Las etiquetas "#canal › mensaje", en lo que se va mostrando
    const scan = (root) => { for (const a of root.querySelectorAll('.message-content a[href], .thread-msg-content a[href], a.chat-link[href]')) label(a); };
    scan(document);
    new MutationObserver(muts => {
      for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches && n.matches('a[href]')) label(n); else scan(n); }
    }).observe(document.body, { childList: true, subtree: true });

    // Entrar con el enlace de un mensaje de un hilo: Haven abre el canal; aca, el hilo
    const th = entrada.get('thread'), msg = entrada.get('message');
    if (th && msg && /^\d+$/.test(th) && /^\d+$/.test(msg)) {
      resolve({ key: 'm' + msg, q: 'id=' + msg }).then(async res => {
        const r = res.data;
        // (un foro ya lo abrio Haven en la web del foro, cv-foro.js)
        const foro = () => (app.channels || []).some(c => c && c.code === r.codigo && c.is_forum && !c.is_dm);
        if (!r || foro()) return;
        for (let i = 0; i < 60 && app.currentChannel !== r.codigo; i++) await sleep(250); // que Haven cambie de canal
        if (foro()) return;
        await sleep(700);
        open(app, r);
      });
    }
  })();
});
