// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// PC: la barrita que aparece al pasar el mouse por un mensaje y el menu del clic
// derecho, como en Discord de escritorio. La barrita: tres reacciones rapidas
// (las mas usadas), agregar reaccion, responder, citar y "mas" (abre el menu).
// Denunciar un mensaje (denuncias.js): la ventana con el motivo. Le llega a los administradores.
// Esta en el menu del mensaje de la PC y en la hoja del celular (no en los mensajes propios).
// En los privados (cifrados) el servidor no puede leer el texto: se manda el que se ve, si se quiere.
cvTemprano('barrita-pc', function () {
  const MOTIVOS = [
    ['menores', 'Abuso o explotación de menores'],
    ['acoso', 'Acoso o amenazas'],
    ['odio', 'Odio o violencia'],
    ['sexual', 'Contenido sexual no deseado'],
    ['spam', 'Spam o estafa'],
    ['otro', 'Otro motivo'],
  ];
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const css = el('style');
  css.textContent = '.puente-den-fondo{position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px}'
    + '.puente-den{width:min(440px,100%);max-height:calc(100vh - 32px);overflow:auto;background:#2b2b31;color:#dbdee1;border-radius:12px;padding:20px;box-shadow:0 8px 32px rgba(0,0,0,.5);font-size:14px}'
    + '.puente-den h2{margin:0 0 4px;font-size:18px;color:#fbfbfb}.puente-den p{margin:0 0 14px;color:#b5bac1;font-size:13px;line-height:1.4}'
    + '.puente-den-cita{margin:0 0 14px;padding:8px 10px;border-left:3px solid #4e5058;background:#232328;border-radius:4px;color:#b5bac1;font-size:13px;white-space:pre-wrap;word-break:break-word;max-height:90px;overflow:auto}'
    + '.puente-den label.puente-den-op{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:8px;cursor:pointer}.puente-den label.puente-den-op:hover{background:#35353c}'
    + '.puente-den input[type=radio]{accent-color:#f23f43;width:16px;height:16px;margin:0}'
    + '.puente-den textarea{width:100%;box-sizing:border-box;margin-top:10px;min-height:64px;resize:vertical;background:#1e1f22;color:#dbdee1;border:1px solid #3a3a40;border-radius:8px;padding:8px 10px;font:inherit}'
    + '.puente-den-incluir{display:flex;gap:8px;align-items:flex-start;margin-top:10px;font-size:13px;color:#b5bac1}'
    + '.puente-den-pie{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}.puente-den-pie button{border:0;border-radius:8px;padding:9px 16px;font:inherit;font-weight:600;cursor:pointer}'
    + '.puente-den-no{background:transparent;color:#dbdee1}.puente-den-si{background:#da373c;color:#fff}.puente-den-si:disabled{opacity:.5;cursor:default}'
    + '.puente-den-error{color:#f87171;font-size:13px;margin-top:10px}'
    + '#message-context-menu .puente-mm-peligro{color:#f23f43}';
  document.head.appendChild(css);

  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const propio = (app, msgEl) => !!(app && app.user && msgEl && String(msgEl.dataset.userId || '') === String(app.user.id));
  function textoVisible(msgEl) {
    const c = msgEl.querySelector('.message-content');
    return c ? c.innerText.trim().slice(0, 1000) : '';
  }
  function cerrar() { const o = document.getElementById('puente-denunciar'); if (o) { if (o.__off) o.__off(); o.remove(); } }

  function abrir(app, msgEl) {
    cerrar();
    const id = parseInt(msgEl && msgEl.dataset.msgId, 10);
    if (!id || !token()) return;
    const canal = app && (app.channels || []).find(c => c && c.code === app.currentChannel);
    const privado = !!(canal && canal.is_dm);
    const fondo = el('div', 'puente-den-fondo'); fondo.id = 'puente-denunciar';
    const caja = el('div', 'puente-den'); caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-modal', 'true');
    caja.appendChild(el('h2', '', 'Denunciar mensaje'));
    caja.appendChild(el('p', '', 'Les llega a los administradores de CV Chat, que lo revisan. Quien escribió el mensaje no se entera de que lo denunciaste.'));
    const visto = textoVisible(msgEl);
    if (visto) caja.appendChild(el('div', 'puente-den-cita', visto.length > 300 ? visto.slice(0, 300) + '…' : visto));
    const lista = el('div');
    let elegido = null;
    for (const [v, t] of MOTIVOS) {
      const l = el('label', 'puente-den-op'); const r = el('input'); r.type = 'radio'; r.name = 'puente-den-motivo'; r.value = v;
      r.addEventListener('change', () => { elegido = v; si.disabled = false; });
      l.append(r, el('span', '', t)); lista.appendChild(l);
    }
    caja.appendChild(lista);
    const det = el('textarea'); det.maxLength = 500; det.placeholder = 'Contanos más (opcional)';
    caja.appendChild(det);
    let incluir = null;
    if (privado && visto) {
      const l = el('label', 'puente-den-incluir'); incluir = el('input'); incluir.type = 'checkbox'; incluir.checked = true;
      l.append(incluir, el('span', '', 'Incluir el texto del mensaje (los mensajes privados están cifrados: sin esto, los administradores no pueden leerlo).'));
      caja.appendChild(l);
    }
    const error = el('div', 'puente-den-error'); error.hidden = true; caja.appendChild(error);
    const pie = el('div', 'puente-den-pie');
    const no = el('button', 'puente-den-no', 'Cancelar'); no.type = 'button';
    const si = el('button', 'puente-den-si', 'Denunciar'); si.type = 'button'; si.disabled = true;
    pie.append(no, si); caja.appendChild(pie);
    fondo.appendChild(caja);
    no.addEventListener('click', cerrar);
    fondo.addEventListener('mousedown', (e) => { if (e.target === fondo) cerrar(); });
    const tecla = (e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar(); } };
    document.addEventListener('keydown', tecla, true);
    fondo.__off = () => document.removeEventListener('keydown', tecla, true);
    si.addEventListener('click', async () => {
      if (!elegido) return;
      si.disabled = true; error.hidden = true;
      try {
        const r = await fetch('/puente/api/denunciar', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
          body: JSON.stringify({ mensaje: id, motivo: elegido, detalle: det.value, texto: incluir && incluir.checked ? visto : '' }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'No se pudo mandar la denuncia.');
        cerrar();
        if (app && app._showToast) app._showToast(d.ya ? 'Ya habías denunciado este mensaje' : 'Gracias: la denuncia les llegó a los administradores', 'success');
      } catch (err) { error.textContent = err.message || 'No se pudo mandar la denuncia.'; error.hidden = false; si.disabled = false; }
    });
    document.body.appendChild(fondo);
  }
  window.puenteDenunciar = { abrir, propio };
});

// Canal sin chat de voz (el admin la apago en la configuracion del canal): Haven ya saca el boton
// "Unirse al chat de voz", y aca se esconde tambien lo de voz del panel de la derecha ("Voz",
// "Nadie en voz"). La ✕ que cierra ese panel en el celular queda. En los privados (llamadas) y en
// los canales con voz, todo sigue igual. Marca html.puente-sin-voz solo cuando cambia.
cvTemprano('canal-sin-voz', function () {
  const css = document.createElement('style');
  css.textContent = 'html.puente-sin-voz #right-sidebar-voice .panel-title,html.puente-sin-voz #right-sidebar-voice .voice-header-actions,'
    + 'html.puente-sin-voz #voice-users,html.puente-sin-voz #voice-join-mobile,html.puente-sin-voz #voice-join-btn{display:none!important}';
  document.head.appendChild(css);
  let antes = null;
  function revisar() {
    const app = window.app;
    const ch = app && (app.channels || []).find(c => c && c.code === app.currentChannel);
    const sinVoz = !!(ch && !ch.is_dm && ch.voice_enabled === 0);
    if (sinVoz !== antes) { antes = sinVoz; document.documentElement.classList.toggle('puente-sin-voz', sinVoz); }
  }
  setInterval(revisar, 1000);
  revisar();
});

// Panel de la derecha: los grupos dicen "En línea — 4" como en Discord (Haven pone "En línea (4)")
cvTemprano('en-linea', function () {
  function grupos() {
    const box = document.getElementById('online-users');
    if (!box) return;
    for (const g of box.querySelectorAll('.user-group-label')) {
      const m = /^(.*\S)\s*\((\d+)\)\s*$/.exec(g.textContent);
      if (m) g.textContent = m[1] + ' — ' + m[2];
    }
  }
  let tries = 0;
  (function wait() {
    const box = document.getElementById('online-users');
    if (!box) { if (++tries < 120) setTimeout(wait, 500); return; }
    new MutationObserver(grupos).observe(box, { childList: true });
    grupos();
  })();
});

// Ventanas de Haven sin el emoji del título ("📊 Crear encuesta" -> "Crear encuesta"), como las de
// CV Chat; tambien el 📌 de "Mensajes fijados". Las que se arman despues tambien.
cvTemprano('ventanas-sin-emoji', function () {
  const EMOJI = /^[\s\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\uFE0F\u200D]+/u;
  function limpiar(raiz) {
    const titulos = raiz.querySelectorAll ? raiz.querySelectorAll('.modal-overlay > .modal > h3, #pinned-count') : [];
    for (const h of titulos) {
      const t = h.firstChild;
      if (t && t.nodeType === 3 && EMOJI.test(t.nodeValue) && h.textContent.replace(EMOJI, '').trim()) t.nodeValue = t.nodeValue.replace(EMOJI, '');
    }
  }
  function empezar() {
    limpiar(document);
    new MutationObserver((muts) => {
      for (const mu of muts) for (const n of mu.addedNodes) if (n.nodeType === 1 && (n.classList.contains('modal-overlay') || n.querySelector('.modal-overlay, #pinned-count'))) limpiar(n.parentNode || document);
    }).observe(document.body, { childList: true });
    // El contador de fijados se reescribe al cambiar de canal ("📌 3 mensajes fijados")
    const pc = document.getElementById('pinned-count');
    if (pc) new MutationObserver(() => limpiar(pc.parentNode)).observe(pc, { childList: true, characterData: true, subtree: true });
  }
  if (document.body) empezar(); else document.addEventListener('DOMContentLoaded', empezar);
});

// Fechas siempre dd/mm/aaaa (31/10/2026), como se escriben aca. Haven las armaba segun el idioma
// del navegador ("Oct 31, 2026", "5/15/2024 11:02 PM"); todas pasan por _fmtDate y _fmtDateTime, y
// las pocas que llaman a toLocaleString() sin nada tambien. La hora sigue la preferencia de 12/24 h.
cvTemprano('fechas', function () {
  const FECHA = { day: '2-digit', month: '2-digit', year: 'numeric' };
  // Solo la fecha: sin año si Haven pidio dia y mes nada mas (los cumpleaños: "31/10")
  function soloFecha(o) {
    const r = { ...FECHA };
    if (o && o.month && o.day && o.year === undefined && !o.dateStyle) delete r.year;
    if (o && o.weekday) r.weekday = o.weekday;
    if (o && o.timeZone) r.timeZone = o.timeZone;
    return r;
  }
  function fechaHora(o) {
    const r = soloFecha(o);
    r.hour = '2-digit'; r.minute = '2-digit';
    if (o && (o.second || o.timeStyle === 'medium' || o.timeStyle === 'long')) r.second = '2-digit';
    for (const k of ['hour12', 'hourCycle']) if (o && o[k] !== undefined) r[k] = o[k];
    return r;
  }
  const comoFecha = (v) => (v instanceof Date ? v : new Date(v));
  const tls = Date.prototype.toLocaleString, tlds = Date.prototype.toLocaleDateString;
  Date.prototype.toLocaleString = function (...a) { return a.length ? tls.apply(this, a) : tls.call(this, 'es-AR', fechaHora()); };
  Date.prototype.toLocaleDateString = function (...a) { return a.length ? tlds.apply(this, a) : tlds.call(this, 'es-AR', FECHA); };
  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._fmtDate !== 'function' || typeof app._dtOpts !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    app._fmtDate = function (value, opts = {}) { return tlds.call(comoFecha(value), 'es-AR', this._dtOpts(soloFecha(opts))); };
    app._fmtDateTime = function (value, opts = {}) { return tls.call(comoFecha(value), 'es-AR', this._dtOpts(fechaHora(opts))); };
    rapidas(app);
  })();
  // Cada fecha y hora de cada mensaje armaba un formateador nuevo (lo mas lento al abrir un canal en un celular
  // lento): se guardan y se reusan. Se completan las opciones como lo hace el navegador, y antes de usarlos se
  // comprueba que den exactamente lo mismo; si no, queda todo como estaba
  function rapidas(app) {
    const FECHA_K = ['weekday', 'year', 'month', 'day', 'dateStyle'], HORA_K = ['dayPeriod', 'hour', 'minute', 'second', 'fractionalSecondDigits', 'timeStyle'];
    const tiene = (o, ks) => ks.some(k => o[k] !== undefined);
    function completar(tipo, o) {
      const r = { ...(o || {}) };
      if (r.dateStyle || r.timeStyle) return r;
      const f = tiene(r, FECHA_K), h = tiene(r, HORA_K);
      if (tipo === 'fecha' && !f) Object.assign(r, { year: 'numeric', month: 'numeric', day: 'numeric' });
      if (tipo === 'hora' && !h) Object.assign(r, { hour: 'numeric', minute: 'numeric', second: 'numeric' });
      if (tipo === 'todo' && !f && !h) Object.assign(r, { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
      return r;
    }
    const guardados = new Map();
    function formato(tipo, loc, o) {
      const k = tipo + '|' + (loc || '') + '|' + JSON.stringify(o || {});
      let x = guardados.get(k);
      if (!x) { if (guardados.size > 300) guardados.clear(); x = new Intl.DateTimeFormat(loc, completar(tipo, o)); guardados.set(k, x); }
      return x;
    }
    const tlts = Date.prototype.toLocaleTimeString;
    const viejo = { fecha: (d, l, o) => tlds.call(d, l, o), hora: (d, l, o) => tlts.call(d, l, o), todo: (d, l, o) => tls.call(d, l, o) };
    const nuevo = (tipo) => (d, l, o) => (isNaN(d) ? viejo[tipo](d, l, o) : formato(tipo, l, o).format(d));
    try {
      const fechas = [new Date(), new Date('2024-02-29T03:04:05Z'), new Date('2026-12-31T23:59:59Z')];
      const opciones = [{}, { hour: '2-digit', minute: '2-digit' }, app._dtOpts({ hour: '2-digit', minute: '2-digit' }), app._dtOpts(soloFecha({})), app._dtOpts(fechaHora({})), { weekday: 'long', day: 'numeric', month: 'long' }, { month: 'short', day: 'numeric' }, { hour: 'numeric' }];
      for (const tipo of ['fecha', 'hora', 'todo']) for (const loc of [undefined, 'es-AR']) for (const o of opciones) for (const d of fechas) {
        if (viejo[tipo](d, loc, o) !== nuevo(tipo)(d, loc, o)) throw new Error(tipo + ' ' + JSON.stringify(o));
      }
    } catch (err) { console.warn('[puente] fechas rapidas: quedan como estaban', err.message); return; }
    const f = nuevo('fecha'), h = nuevo('hora'), t = nuevo('todo');
    app._fmtDate = function (value, opts = {}) { return f(comoFecha(value), 'es-AR', this._dtOpts(soloFecha(opts))); };
    app._fmtDateTime = function (value, opts = {}) { return t(comoFecha(value), 'es-AR', this._dtOpts(fechaHora(opts))); };
    if (typeof app._fmtTime === 'function') app._fmtTime = function (value, opts = { hour: '2-digit', minute: '2-digit' }, locale) { return h(comoFecha(value), locale, this._dtOpts(opts)); };
  }
});

// Configuración → Miembros y moderación (solo administradores): "Descargar emails" baja una planilla
// con los emails de todas las cuentas. Estaba en la página Admin y se tocaba sin querer.
cvTemprano('descargar-emails', function () {
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  function poner() {
    const app = window.app;
    const grilla = document.querySelector('#section-members .settings-btn-grid');
    if (!app || !app.user || !grilla) return false;
    if (!app.user.isAdmin || document.getElementById('puente-emails-btn')) return true;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn-sm btn-accent'; b.id = 'puente-emails-btn';
    b.textContent = '📧 Descargar emails'; // con su icono, como los demas botones de esa fila
    b.title = 'Una planilla con los emails de todas las cuentas';
    b.addEventListener('click', () => {
      b.disabled = true;
      fetch('/puente/api/miembros/emails.csv', { headers: { Authorization: 'Bearer ' + token() } })
        .then(r => (r.ok ? r.blob() : Promise.reject(r.status)))
        .then(blob => {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'emails-' + new Date().toISOString().slice(0, 10) + '.csv';
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        })
        .catch(() => { if (window.app && window.app._showToast) window.app._showToast('No se pudo descargar la lista', 'error'); })
        .finally(() => { b.disabled = false; });
    });
    grilla.appendChild(b);
    return true;
  }
  let tries = 0;
  (function wait() { if (!poner() && ++tries < 120) setTimeout(wait, 500); })();
});

// El español con la bandera argentina: el selector de idioma de Haven le pone la de España
// (/emoji/flags/es.svg); aca va la de Argentina (ar.svg, que Haven tambien trae)
cvTemprano('bandera', function () {
  const cambiar = (raiz) => {
    for (const i of raiz.querySelectorAll('img.lang-flag[src$="/emoji/flags/es.svg"]')) i.src = '/emoji/flags/ar.svg';
  };
  function empezar() {
    cambiar(document);
    new MutationObserver((muts) => {
      for (const mu of muts) for (const n of mu.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.matches('img.lang-flag')) cambiar(n.parentNode || document);
        else if (n.firstElementChild) cambiar(n);
      }
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) empezar(); else document.addEventListener('DOMContentLoaded', empezar);
});

// Celular: el menu del canal (mantener apretado) es una hoja desde abajo, como en la app de Discord,
// sin los emojis de Haven delante de cada opcion (el de la PC esta mas arriba)
cvTemprano('menu-canal-celu', function () {
  if (!matchMedia('(pointer: coarse)').matches) return;
  function sinIconos(menu) {
    for (const b of menu.querySelectorAll('.channel-ctx-item')) {
      const t = b.firstChild;
      if (t && t.nodeType === 3) {
        const m = /^\s*(\S+)\s*([\s\S]*)$/.exec(t.nodeValue);
        if (m && !/[a-z0-9áéíóúñ]/i.test(m[1])) t.nodeValue = m[2];
      }
    }
  }
  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._openChannelCtxMenu !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    const abrir = app._openChannelCtxMenu;
    app._openChannelCtxMenu = function (...a) {
      const r = abrir.apply(this, a);
      const menu = document.getElementById('channel-ctx-menu');
      if (menu && window.innerWidth <= 768) { menu.classList.add('puente-canal-hoja'); sinIconos(menu); }
      else if (menu) menu.classList.remove('puente-canal-hoja');
      return r;
    };
  })();
});

// Lista de hilos: el comienzo de cada uno se ve sin las marcas de formato ("**Juntadas**", "> cita"),
// como en Discord, en vez del texto crudo
cvTemprano('lista-hilos', function () {
  const limpio = (t) => t.replace(/\*\*|__|~~|\|\||`/g, '').replace(/(^|\n)\s*>\s?/g, '$1').replace(/\s+/g, ' ').trim();
  function arreglar(raiz) {
    for (const p of raiz.querySelectorAll('.thread-list-preview')) {
      if (p.dataset.puenteLimpio === p.textContent) continue;
      const t = limpio(p.textContent);
      if (t !== p.textContent) p.textContent = t;
      p.dataset.puenteLimpio = t;
    }
  }
  let tries = 0;
  (function wait() {
    const m = document.getElementById('threads-list-modal');
    if (!m) { if (++tries < 120) setTimeout(wait, 500); return; }
    new MutationObserver(() => arreglar(m)).observe(m, { childList: true, subtree: true });
  })();
});

// El menu: reacciones rapidas arriba, "Agregar reaccion", y las opciones de Haven
// ordenadas como en Discord, con su icono a la derecha y "Copiar texto". Son las
// mismas acciones y permisos de Haven; solo cambian el aspecto y el orden.
cvTemprano('menu-reacciones', function () {
  if (matchMedia('(pointer: coarse)').matches) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const svg = (d) => '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="' + d + '"/></svg>';
  const I = {
    react: svg('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm-3.5-9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm7 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM12 17.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5Z'),
    reply: svg('M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11Z'),
    quote: svg('M6 17h3l2-4V7H5v6h3l-2 4Zm8 0h3l2-4V7h-6v6h3l-2 4Z'),
    thread: svg('M5 3h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-4 4v-4H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 5v2h10V8H7Zm0 4v2h7v-2H7Z'),
    copy: svg('M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1Zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Zm0 16H8V7h11v14Z'),
    pin: svg('M16 3a1 1 0 0 1 .7 1.7L15 6.4v4.1l2.7 2.7A1 1 0 0 1 17 15h-4v6l-1 1-1-1v-6H7a1 1 0 0 1-.7-1.7L9 10.5V6.4L7.3 4.7A1 1 0 0 1 8 3h8Z'),
    link: svg('M10.6 13.4a1 1 0 0 0 1.4 0l4-4a3 3 0 0 0-4.2-4.2l-1.5 1.5 1.4 1.4 1.5-1.5a1 1 0 0 1 1.4 1.4l-4 4a1 1 0 0 0 0 1.4Zm2.8-2.8a1 1 0 0 0-1.4 0l-4 4a3 3 0 0 0 4.2 4.2l1.5-1.5-1.4-1.4-1.5 1.5a1 1 0 0 1-1.4-1.4l4-4a1 1 0 0 0 0-1.4Z'),
    edit: svg('M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83Z'),
    trash: svg('M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 12H7L6 9Zm4 2v8h2v-8h-2Zm4 0v8h2v-8h-2Z'),
    shield: svg('M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3Z'),
    tag: svg('M21.4 11.6 12.4 2.6A2 2 0 0 0 11 2H4a2 2 0 0 0-2 2v7c0 .55.22 1.05.59 1.42l9 9a2 2 0 0 0 2.82 0l7-7a2 2 0 0 0-.01-2.82ZM6.5 8A1.5 1.5 0 1 1 6.5 5a1.5 1.5 0 0 1 0 3Z'),
    megaphone: svg('M18 3v18l-6-4H6a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3h6l6-4Zm2 6h2v6h-2V9Z'),
    more: svg('M5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z'),
    eyes: svg('M12 4.5C7 4.5 2.7 7.6 1 12c1.7 4.4 6 7.5 11 7.5s9.3-3.1 11-7.5c-1.7-4.4-6-7.5-11-7.5Zm0 12.5a5 5 0 1 1 0-10 5 5 0 0 1 0 10Zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'),
    close: svg('M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z'),
    bookmark: svg('M6 2h12a1 1 0 0 1 1 1v19l-7-4.5L5 22V3a1 1 0 0 1 1-1Zm1 2v14.3l5-3.2 5 3.2V4H7Z'),
    flag: svg('M5 2h2v1.2C8.6 2.5 10.4 2.3 12.3 3c1.6.6 3.2.7 4.9.2L19 2.7V14l-1.4.5c-2.1.7-4.1.6-6-.1-1.6-.6-3.1-.6-4.6 0V22H5V2Z'),
    chevron: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M9.3 5.3a1 1 0 0 1 1.4 0l6 6a1 1 0 0 1 0 1.4l-6 6a1 1 0 1 1-1.4-1.4L14.6 12 9.3 6.7a1 1 0 0 1 0-1.4Z"/></svg>',
  };
  // Opciones de Haven: nombre como en Discord, icono y grupo
  const ITEMS = {
    edit: ['Editar mensaje', I.edit, 1], reply: ['Responder', I.reply, 1], quote: ['Citar', I.quote, 1], thread: ['Crear hilo', I.thread, 1],
    'puente-copiar': ['Copiar texto', I.copy, 2], 'puente-guardar': [null, I.bookmark, 2], pin: ['Fijar mensaje', I.pin, 2], unpin: ['Desfijar mensaje', I.pin, 2],
    'copy-link': ['Copiar enlace del mensaje', I.link, 2], 'copy-href': ['Copiar dirección del enlace', I.link, 2],
    'puente-foro': ['Publicar en el foro', '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M4 3h11a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3.5V14H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm15 5h1a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-1v3l-3.5-3H11a2 2 0 0 1-2-2v-1h6a4 4 0 0 0 4-4V8Z"/></svg>', 1],
    archive: [null, I.shield, 3], unarchive: [null, I.shield, 3], 'edit-tags': [null, I.tag, 3], 'edit-role-menu': [null, I.tag, 3],
    'highlight-on': [null, I.megaphone, 3], 'highlight-off': [null, I.megaphone, 3],
    'puente-denunciar': ['Denunciar mensaje', I.flag, 4], delete: ['Eliminar mensaje', I.trash, 4],
  };
  const ORDER = ['edit', 'reply', 'quote', 'thread', 'puente-foro', 'puente-copiar', 'puente-guardar', 'pin', 'unpin', 'copy-link', 'copy-href'];

  let quick = null;
  function loadQuick() {
    let tk = null;
    try { tk = localStorage.getItem('haven_token'); } catch { /* sin almacenamiento */ }
    if (!tk) return;
    fetch('/puente/api/reacciones-frecuentes?n=4', { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => (r.ok ? r.json() : null)).then(d => { if (d && Array.isArray(d.emojis)) quick = d.emojis; }).catch(() => {});
  }
  function emojiNode(q) {
    if (q.url) { const img = el('img'); img.src = q.url; img.alt = q.emoji; img.draggable = false; return img; }
    return el('span', 'puente-tb-emoji', q.emoji);
  }
  function toggleReaction(app, msgEl, emoji) {
    const msgId = parseInt(msgEl.dataset.msgId, 10);
    if (!msgId || !app.socket) return;
    const own = [...msgEl.querySelectorAll('.reaction-badge.own')].some(b => b.dataset.emoji === emoji);
    app.socket.emit(own ? 'remove-reaction' : 'add-reaction', { messageId: msgId, emoji });
  }
  // sin las lineas que son solo una imagen o un archivo subido (/uploads/...): eso no es texto
  const sinAdjuntos = (t) => String(t || '').split('\n').filter(l => !/^\s*(\S*\/uploads\/\S+|\[file:[^\]]*\]\([^)]*\))\s*$/.test(l)).join('\n').trim();
  function rawText(app, msgEl) {
    const id = parseInt(msgEl.dataset.msgId, 10);
    const m = (app._lastRenderedMessages || []).find(x => x && x.id === id);
    if (m && typeof m.content === 'string') return sinAdjuntos(m.content);
    const c = msgEl.querySelector('.message-content');
    return c ? sinAdjuntos(c.innerText) : '';
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {});
  }

  // ── Ventana "Reacciones", como Discord: los emojis con su numero a la
  // izquierda y quienes reaccionaron con ese a la derecha ─────────────
  let lastBadgeEmoji = null; // la reaccion sobre la que se hizo clic derecho
  document.addEventListener('contextmenu', (e) => {
    const b = e.target instanceof Element && e.target.closest('.reaction-badge');
    lastBadgeEmoji = b ? b.dataset.emoji || null : null;
  }, true);
  function emojiFace(app, emoji) {
    const m = /^:([a-zA-Z0-9_-]+):$/.exec(emoji || '');
    const ce = m && typeof app._findNamedEmoji === 'function' ? app._findNamedEmoji(m[1]) : null;
    if (ce) { const img = el('img', 'puente-vr-emoji-img'); img.src = ce.url; img.alt = emoji; img.draggable = false; return img; }
    return el('span', 'puente-vr-emoji-txt', emoji);
  }
  function closeReactions() {
    const o = document.getElementById('puente-ver-reacciones');
    if (o) { if (o.__off) o.__off(); o.remove(); }
  }
  function viewReactions(app, msgEl, startEmoji) {
    closeReactions();
    const msgId = parseInt(msgEl.dataset.msgId, 10);
    let tk = null;
    try { tk = localStorage.getItem('haven_token'); } catch { /* sin almacenamiento */ }
    if (!msgId || !tk) return;
    const overlay = el('div', 'puente-vr-fondo');
    overlay.id = 'puente-ver-reacciones';
    const box = el('div', 'puente-vr');
    box.setAttribute('role', 'dialog');
    const head = el('div', 'puente-vr-head');
    head.appendChild(el('h2', 'puente-vr-title', 'Reacciones'));
    const x = el('button', 'puente-vr-close'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.innerHTML = I.close;
    x.addEventListener('click', closeReactions);
    head.appendChild(x);
    const body = el('div', 'puente-vr-body');
    const left = el('div', 'puente-vr-emojis');
    const right = el('div', 'puente-vr-users');
    body.append(left, right);
    box.append(head, body);
    overlay.appendChild(box);
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) closeReactions(); });
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeReactions(); } };
    document.addEventListener('keydown', key, true);
    overlay.__off = () => document.removeEventListener('keydown', key, true);
    right.appendChild(el('div', 'puente-vr-empty', 'Cargando…'));
    document.body.appendChild(overlay);

    const showUsers = (group) => {
      right.textContent = '';
      for (const u of group.users) {
        const row = el('div', 'puente-vr-user');
        const av = el('div', 'puente-vr-avatar');
        if (u.avatar) { const img = el('img'); img.src = u.avatar; img.alt = ''; img.loading = 'lazy'; av.appendChild(img); }
        else av.textContent = String(u.name || '?').trim().charAt(0).toUpperCase();
        const names = el('div', 'puente-vr-names');
        names.appendChild(el('div', 'puente-vr-name', u.name || 'Alguien'));
        const sub = el('div', 'puente-vr-sub');
        if (u.usuario && u.usuario !== u.name) sub.appendChild(el('span', '', u.usuario));
        if (u.discord) sub.appendChild(el('span', 'puente-vr-tag', 'DISCORD'));
        if (sub.children.length) names.appendChild(sub);
        row.append(av, names);
        right.appendChild(row);
      }
    };
    fetch('/puente/api/reacciones?mensaje=' + msgId, { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => (r.ok ? r.json() : null)).then(d => {
        const list = d && Array.isArray(d.reacciones) ? d.reacciones : [];
        if (!document.body.contains(overlay)) return;
        if (!list.length) { right.textContent = ''; right.appendChild(el('div', 'puente-vr-empty', 'Este mensaje no tiene reacciones.')); return; }
        let first = null;
        for (const g of list) {
          const b = el('button', 'puente-vr-pill'); b.type = 'button';
          b.append(emojiFace(app, g.emoji), el('span', 'puente-vr-count', String(g.users.length)));
          b.addEventListener('click', () => {
            left.querySelectorAll('.puente-vr-pill').forEach(p => p.classList.toggle('actual', p === b));
            showUsers(g);
          });
          left.appendChild(b);
          if (g.emoji === startEmoji) first = b;
        }
        (first || left.firstChild).click();
      }).catch(() => { right.textContent = ''; right.appendChild(el('div', 'puente-vr-empty', 'No se pudieron cargar las reacciones.')); });
  }

  // ── Barrita al pasar el mouse ───────────────────────────
  function decorate(app, msgEl) {
    const tb = msgEl.querySelector('.msg-toolbar');
    if (!tb || tb.classList.contains('puente-tb')) return;
    const row = el('div', 'puente-tb-row');
    const btn = (cls, tip, html) => { const b = el('button', 'puente-tb-btn ' + cls); b.type = 'button'; b.dataset.tip = tip; if (html) b.innerHTML = html; return b; };
    for (const q of (quick || []).slice(0, 3)) {
      const b = btn('puente-tb-quick', q.emoji);
      b.appendChild(emojiNode(q));
      b.addEventListener('click', (e) => { e.stopPropagation(); toggleReaction(app, msgEl, q.emoji); });
      row.appendChild(b);
    }
    if (row.children.length) row.appendChild(el('span', 'puente-tb-sep'));
    // Botones con la accion de Haven: el chat ya sabe que hacer con cada una
    const react = btn('', 'Agregar reacción', I.react); react.dataset.action = 'react'; row.appendChild(react);
    // Editar, solo en los mensajes propios (Haven pone su boton de editar solo en esos)
    if (tb.querySelector('[data-action="edit"]')) { const edit = btn('', 'Editar', I.edit); edit.dataset.action = 'edit'; row.appendChild(edit); }
    const reply = btn('', 'Responder', I.reply); reply.dataset.action = 'reply'; row.appendChild(reply);
    const quote = btn('', 'Citar', I.quote); quote.dataset.action = 'quote'; row.appendChild(quote);
    // Guardar (como el marcador de X): lleno si ya esta guardado
    if (window.puenteGuardados && msgEl.dataset.msgId) {
      const g = btn('puente-tb-guardar', 'Guardar');
      g.dataset.guardarId = msgEl.dataset.msgId;
      window.puenteGuardados.pintar(g);
      g.addEventListener('click', (e) => { e.stopPropagation(); window.puenteGuardados.alternar(msgEl.dataset.msgId); });
      row.appendChild(g);
    }
    const more = btn('puente-tb-more', 'Más', I.more);
    more.addEventListener('click', (e) => {
      e.stopPropagation();
      const r = more.getBoundingClientRect();
      app._showMessageContextMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {}, target: more, puenteDesde: more }, msgEl);
      const menu = document.getElementById('message-context-menu');
      if (menu) {
        const mr = menu.getBoundingClientRect();
        let left = r.right - mr.width, top = r.bottom + 4;
        if (top + mr.height > innerHeight - 8) top = Math.max(8, r.top - mr.height - 4);
        menu.style.left = Math.max(8, left) + 'px'; menu.style.top = top + 'px';
      }
    });
    row.appendChild(more);
    tb.classList.add('puente-tb');
    tb.appendChild(row);
  }

  // ── Menu del clic derecho ───────────────────────────────
  function restyle(app, msgEl) {
    const menu = document.getElementById('message-context-menu');
    if (!menu || menu.classList.contains('puente-pc-msgmenu')) return;
    menu.classList.add('puente-pc-msgmenu');
    const buttons = [...menu.querySelectorAll('button[data-action]')];
    const by = new Map(buttons.map(b => [b.dataset.action, b]));
    // Copiar texto (Discord lo tiene; Haven no)
    const copyBtn = el('button', 'channel-ctx-item');
    copyBtn.dataset.action = 'puente-copiar';
    copyBtn.addEventListener('click', () => copy(rawText(app, msgEl)));
    by.set('puente-copiar', copyBtn);
    // Copiar enlace del mensaje (el de Haven solo aparece en canales publicos)
    if (window.puenteEnlaces) {
      const linkBtn = el('button', 'channel-ctx-item');
      linkBtn.dataset.action = 'puente-enlace'; // con 'copy-link' Haven hace lo suyo (y avisa que el canal no es publico)
      linkBtn.addEventListener('click', (e) => { e.stopPropagation(); app._hideMessageContextMenu(); window.puenteEnlaces.copiar(app, msgEl); });
      by.set('copy-link', linkBtn);
    }
    // Publicar en el foro: un tema nuevo con este mensaje citado (en los canales; no en los mensajes directos)
    if (window.puenteForo && window.puenteForo.puedeCitar && window.puenteForo.puedeCitar(app, msgEl)) {
      const fb = el('button', 'channel-ctx-item');
      fb.dataset.action = 'puente-foro';
      fb.addEventListener('click', (e) => { e.stopPropagation(); app._hideMessageContextMenu(); window.puenteForo.citar(app, msgEl); });
      by.set('puente-foro', fb);
    }
    // Denunciar (no en los mensajes propios)
    if (window.puenteDenunciar && !window.puenteDenunciar.propio(app, msgEl)) {
      const den = el('button', 'channel-ctx-item puente-mm-peligro');
      den.dataset.action = 'puente-denunciar';
      den.addEventListener('click', (e) => { e.stopPropagation(); app._hideMessageContextMenu(); window.puenteDenunciar.abrir(app, msgEl); });
      by.set('puente-denunciar', den);
    }
    // Guardar (como el marcador de X) o quitar de guardados
    if (window.puenteGuardados && msgEl.dataset.msgId) {
      const g = el('button', 'channel-ctx-item');
      g.dataset.action = 'puente-guardar';
      g.appendChild(el('span', '', window.puenteGuardados.es(msgEl.dataset.msgId) ? 'Quitar de guardados' : 'Guardar mensaje'));
      g.addEventListener('click', (e) => { e.stopPropagation(); app._hideMessageContextMenu(); window.puenteGuardados.alternar(msgEl.dataset.msgId); });
      by.set('puente-guardar', g);
    }
    // El nombre de Haven esta en su <span>; sin <span>, se le saca el emoji del principio
    const label = (b, a) => {
      const it = ITEMS[a];
      if (it && it[0]) return it[0];
      const span = b.querySelector('span');
      return span ? span.textContent.trim() : b.textContent.replace(/^\s*[^\p{L}\p{N}\s]+\s*/u, '').trim();
    };
    const row = (b, a, extraIcon) => {
      const it = ITEMS[a] || [null, '', 3];
      const name = label(b, a);
      b.textContent = '';
      b.classList.add('puente-mm-item');
      b.append(el('span', 'puente-mm-label', name));
      const ic = el('span', 'puente-mm-icon'); ic.innerHTML = extraIcon || it[1] || ''; b.appendChild(ic);
      return b;
    };
    menu.textContent = '';
    // Reacciones rapidas arriba
    if (quick && quick.length) {
      const qr = el('div', 'puente-mm-quick');
      for (const q of quick.slice(0, 4)) {
        const b = el('button', 'puente-mm-quick-btn'); b.type = 'button'; b.title = q.emoji;
        b.appendChild(emojiNode(q));
        b.addEventListener('click', (e) => { e.stopPropagation(); toggleReaction(app, msgEl, q.emoji); app._hideMessageContextMenu(); });
        qr.appendChild(b);
      }
      menu.appendChild(qr);
    }
    const groups = [[], [], [], []];
    if (by.has('react')) {
      const b = row(by.get('react'), 'react', I.chevron);
      b.querySelector('.puente-mm-label').textContent = 'Agregar reacción';
      groups[0].push(b);
    }
    // Ver reacciones (si el mensaje tiene)
    if (msgEl.querySelector('.reaction-badge')) {
      const vb = el('button', 'channel-ctx-item puente-mm-item');
      vb.type = 'button';
      vb.dataset.action = 'puente-ver-reacciones';
      vb.append(el('span', 'puente-mm-label', 'Ver reacciones'));
      const ic = el('span', 'puente-mm-icon'); ic.innerHTML = I.eyes; vb.appendChild(ic);
      const start = lastBadgeEmoji;
      vb.addEventListener('click', (e) => { e.stopPropagation(); app._hideMessageContextMenu(); viewReactions(app, msgEl, start); });
      groups[0].push(vb);
    }
    const used = new Set(['react', 'puente-denunciar']);
    for (const a of ORDER) if (by.has(a)) { used.add(a); groups[(ITEMS[a] || [0, 0, 3])[2] - 1].push(row(by.get(a), a)); }
    for (const [a, b] of by) if (!used.has(a) && a !== 'delete') groups[2].push(row(b, a));
    if (by.has('puente-denunciar')) groups[3].push(row(by.get('puente-denunciar'), 'puente-denunciar'));
    if (by.has('delete')) groups[3].push(row(by.get('delete'), 'delete'));
    groups.filter(g => g.length).forEach((g, i) => {
      if (i) menu.appendChild(el('div', 'puente-mm-sep'));
      g.forEach(b => menu.appendChild(b));
    });
    // Que entre en la pantalla con su tamano nuevo
    const mr = menu.getBoundingClientRect();
    if (mr.right > innerWidth - 8) menu.style.left = Math.max(8, innerWidth - mr.width - 8) + 'px';
    if (mr.bottom > innerHeight - 8) menu.style.top = Math.max(8, innerHeight - mr.height - 8) + 'px';
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    const box = document.getElementById('messages');
    if (!app || !box || typeof app._showMessageContextMenu !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    loadQuick();
    setInterval(loadQuick, 10 * 60 * 1000);
    box.addEventListener('mouseover', (e) => {
      const msgEl = e.target instanceof Element && e.target.closest('.message, .message-compact');
      if (msgEl && msgEl.dataset.msgId) { try { decorate(app, msgEl); } catch (err) { console.warn('[puente] barrita del mensaje:', err); } }
    });
    const show = app._showMessageContextMenu;
    app._showMessageContextMenu = function (e, msgEl, ...rest) {
      const r = show.call(this, e, msgEl, ...rest);
      try { if (msgEl) restyle(this, msgEl); } catch (err) { console.warn('[puente] menu del mensaje:', err); }
      return r;
    };
  })();
});
