// CV Chat: los mensajes de los canales, en ingles, para quien usa el chat en ingles y no lee castellano (el dueño,
// 1/1/2027: "quiero que funcione para todo el ecosistema de cv chat entero, todas las partes"). Los traduce el servidor
// (tools/puente/chat-en.js, que dice a quien le toca): los que ya estan vienen con el historial, asi que salen en ingles de
// entrada; los que faltan se piden cuando estan a la vista y se cambian en su lugar apenas llegan. Al final de cada uno va un
// globito: al tocarlo se ve el original, y otra vez la traduccion. Responder, citar, copiar y editar usan siempre el original
// (dataset.rawContent). Se prende y se apaga en Configuracion, en "Language & time".
//
// El texto de cada mensaje va entre dos marcas (comentarios de HTML, que no cambian como se ve): asi se cambia solo el texto,
// y las tarjetas de los enlaces, las fotos y las etiquetas que lo rodean quedan como estan.

const EN = typeof window !== 'undefined' && typeof window.L === 'function' && window.L(false, true);
const ABRE = 'cv-tx', CIERRA = '/cv-tx';
const MAX = 60, REPITE = 60e3, GUARDA = 5000;

const textos = new Map();   // id -> el mensaje en ingles
const temas = new Map();    // la descripcion de un canal -> en ingles
const nada = new Set();     // los que no hace falta traducir (o no se pudo): no se piden
const original = new Set(); // los que la persona quiere ver como se escribieron
const pedidos = new Map();  // id -> cuando se pidio
const aLaVista = new Set(); // los mensajes sin traducir que se ven en la pantalla
let activo = false, mirador = null, turno = null;

const GLOBO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18M12 3c2.6 2.5 4 5.6 4 9s-1.4 6.5-4 9c-2.6-2.5-4-5.6-4-9s1.4-6.5 4-9z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
// (con un espacio que no se corta: el globito nunca queda solo en otro renglon)
const marca = (id) => '<span class="cv-en-pega">&nbsp;' + (original.has(id)
  ? `<button type="button" class="cv-en-marca cv-en-original" data-cv-en="${id}" title="Original message · see the translation" aria-label="See the translation">${GLOBO}</button>`
  : `<button type="button" class="cv-en-marca" data-cv-en="${id}" title="Auto-translated from Spanish · see the original" aria-label="See the original">${GLOBO}</button>`) + '</span>';

// 'si' o 'no', lo que eligio en Configuracion; nada: lo decide el servidor, segun su pais y su navegador
const elegida = () => { try { return localStorage.getItem('cv_traducir'); } catch { return null; } };

// El texto de un mensaje (no el de otro que tenga adentro)
function contenido(msgEl) {
  for (const c of msgEl.querySelectorAll('.message-content, .thread-msg-content')) if (c.closest('[data-msg-id]') === msgEl) return c;
  return null;
}
const dibujados = (id) => document.querySelectorAll(`#messages [data-msg-id="${id}"], #thread-messages [data-msg-id="${id}"]`);

// ── Un mensaje ya dibujado: se cambia el texto, en su lugar ──
// Las fotos, los enlaces y el codigo que ya estaban se mudan al texto nuevo: no se bajan de nuevo ni pierden lo que tenian
const SE_MUDAN = '.content-media-part, a[href], img, video, audio, iframe, pre';
const sueltos = (caja) => [...caja.querySelectorAll(SE_MUDAN)].filter((n) => !(n.parentElement && n.parentElement.closest(SE_MUDAN)));
const clave = (n) => (n.matches('.content-media-part') ? 'fotos' : [n.localName, n.getAttribute('href') || n.getAttribute('src') || '', /^(a|pre)$/.test(n.localName) ? n.textContent : ''].join('|'));
function cambiar(app, msgEl) {
  const cont = contenido(msgEl), id = msgEl.dataset.msgId;
  let a = null, b = null;
  for (const n of cont ? cont.childNodes : []) if (n.nodeType === 8) { if (n.data === ABRE) a = n; else if (n.data === CIERRA) b = n; }
  if (!a || !b) return;
  const molde = document.createElement('template');
  molde.innerHTML = app._cvTextoAdentro(id, msgEl.dataset.rawContent || '');
  const nuevo = document.importNode(molde.content, true), r = document.createRange();
  r.setStartAfter(a); r.setEndBefore(b);
  const abajo = app._coupledToBottom, viejo = r.extractContents(), ya = new Map();
  for (const n of sueltos(viejo)) { const k = clave(n); if (!ya.has(k)) ya.set(k, []); ya.get(k).push(n); }
  for (const n of sueltos(nuevo)) { const l = ya.get(clave(n)); if (l && l.length) n.replaceWith(l.shift()); }
  r.insertNode(nuevo);
  if (abajo && msgEl.closest('#messages') && typeof app._scrollToBottom === 'function') app._scrollToBottom(true);
}
function citas(app, id) {
  for (const q of document.querySelectorAll(`.reply-banner[data-reply-msg-id="${id}"] .reply-preview`)) {
    const x = app._replyPreviewText(textos.get(id));
    q.textContent = x.length > 80 ? x.substring(0, 80) + '…' : x;
  }
}

// ── Lo que llega del servidor ──
function guardar(t) {
  const ids = Object.keys(t || {});
  for (const id of ids) { textos.delete(id); textos.set(id, String(t[id])); nada.delete(id); pedidos.delete(id); }
  while (textos.size > GUARDA) textos.delete(textos.keys().next().value);
  return ids;
}
function pintar(app, ids) {
  for (const id of ids) {
    for (const el of dibujados(id)) { dejarDeMirar(el); try { cambiar(app, el); } catch (err) { console.warn('[CV Chat] en ingles:', err); } }
    citas(app, id);
  }
}
const olvidar = (id) => { const k = String(id); textos.delete(k); nada.delete(k); pedidos.delete(k); original.delete(k); };

// ── Los que faltan y se ven ──
const dejarDeMirar = (el) => { aLaVista.delete(el); if (mirador) mirador.unobserve(el); };
const falta = (app, el) => /^\d+$/.test(el.dataset.msgId || '') && !textos.has(el.dataset.msgId) && !nada.has(el.dataset.msgId) && !el.dataset.e2e
  && Number(el.dataset.userId) !== (app.user && app.user.id) && /\p{L}{2}/u.test(el.dataset.rawContent || '') && !!contenido(el);
function anotar(app, n) {
  if (!mirador || n.nodeType !== 1) return;
  for (const el of n.matches('[data-msg-id]') ? [n] : n.querySelectorAll('[data-msg-id]')) if (falta(app, el)) mirador.observe(el);
}
async function pedir(app) {
  if (document.hidden || !activo) return;
  const ahora = Date.now(), ids = [];
  for (const el of aLaVista) {
    const id = el.dataset.msgId;
    if (!el.isConnected || !falta(app, el)) dejarDeMirar(el);
    else if (ahora - (pedidos.get(id) || 0) >= REPITE) ids.push(id);
  }
  if (!ids.length) return;
  const van = [...new Set(ids)].sort((x, y) => y - x).slice(0, MAX); // (primero los de abajo, que son los nuevos)
  for (const id of van) pedidos.set(id, ahora);
  let d = null;
  try {
    const r = await fetch('/puente/api/chat-en?ids=' + van.join(','), { headers: { Authorization: 'Bearer ' + (localStorage.getItem('haven_token') || '') } });
    if (r.ok) d = await r.json();
  } catch { /* sin conexion: se pide de nuevo en un rato */ }
  if (!d || !d.t || !Array.isArray(d.faltan)) return;
  pintar(app, guardar(d.t));
  const faltan = new Set(d.faltan.map(String));
  for (const id of van) if (!textos.has(id) && !faltan.has(id)) { nada.add(id); pedidos.delete(id); }
}
const enUnRato = (app) => { if (!turno) turno = setTimeout(() => { turno = null; pedir(app); }, 500); };
function empezar(app) {
  if (!activo) { activo = true; document.dispatchEvent(new CustomEvent('cv-en-ingles')); }
  if (mirador || typeof IntersectionObserver !== 'function') return;
  mirador = new IntersectionObserver((es) => {
    for (const e of es) { if (e.isIntersecting) aLaVista.add(e.target); else aLaVista.delete(e.target); }
    enUnRato(app);
  }, { rootMargin: '150px 0px' });
  for (const lista of ['messages', 'thread-messages'].map((x) => document.getElementById(x)).filter(Boolean)) {
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) anotar(app, n); }).observe(lista, { childList: true });
    anotar(app, lista);
  }
  setInterval(() => pedir(app), 30e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) enUnRato(app); });
}

// ── El globito ──
if (EN) document.addEventListener('click', (e) => {
  const b = e.target && e.target.closest && e.target.closest('.cv-en-marca');
  if (!b || !window.app) return;
  e.preventDefault(); e.stopPropagation();
  const id = b.dataset.cvEn;
  if (original.has(id)) original.delete(id); else original.add(id);
  for (const el of dibujados(id)) cambiar(window.app, el);
}, true);

// ── Configuracion, "Language & time": prenderlo o apagarlo (como el idioma, se aplica al recargar) ──
function interruptor() {
  const sel = document.querySelector('#section-language #language-select'), donde = sel && sel.closest('.select-row');
  if (!donde || document.getElementById('cv-traducir')) return;
  const ayuda = donde.nextElementSibling && donde.nextElementSibling.matches('.settings-hint') ? donde.nextElementSibling : donde;
  ayuda.insertAdjacentHTML('afterend', `<label class="toggle-row" style="margin-top:0.75rem"><span>Translate messages into English</span><input type="checkbox" id="cv-traducir"></label>
    <small class="settings-hint">Messages written in Spanish are shown in English. Tap the globe at the end of one to see the original.</small>`);
  const c = document.getElementById('cv-traducir');
  c.checked = activo;
  c.addEventListener('change', () => { try { localStorage.setItem('cv_traducir', c.checked ? 'si' : 'no'); } catch { /* sin donde guardarlo */ } location.reload(); });
}

export default {
  // Lo que dice la app al conectarse (app.js): si se le puede traducir
  _cvEnAuth() { const q = elegida(); return EN && q !== 'no' ? { cvEn: q === 'si' ? 'si' : 'auto' } : {}; },

  // Lo que viene con el historial, antes de que se dibuje (app.js, apenas esta la conexion)
  _cvEnEscuchar() {
    const s = this.socket, app = this;
    if (!EN || !s || s.__cvEnIngles || typeof s.onevent !== 'function') return;
    s.__cvEnIngles = true;
    const orig = s.onevent;
    s.onevent = function (packet) {
      try {
        const d = packet && packet.data, p = d && d[1];
        if (p && (d[0] === 'message-history' || d[0] === 'thread-messages') && p.cvEn) {
          const faltan = new Set((p.cvEn.faltan || []).map(String));
          if (p.cvEn.temas) {
            for (const [es, en] of Object.entries(p.cvEn.temas)) temas.set(es, String(en));
            const c = (app.channels || []).find((x) => x.code === app.currentChannel);
            if (c && temas.has(c.topic) && typeof app._updateTopicBar === 'function') setTimeout(() => app._updateTopicBar(c.topic), 0);
          }
          guardar(p.cvEn.t);
          for (const m of p.messages || []) { const id = String(m && m.id); if (!textos.has(id)) { if (faltan.has(id)) nada.delete(id); else nada.add(id); } }
          empezar(app);
        } else if (p && d[0] === 'message-edited') {
          olvidar(p.messageId);
          setTimeout(() => { for (const el of dibujados(Number(p.messageId) || 0)) anotar(app, el); }, 300);
        }
      } catch (err) { console.warn('[CV Chat] en ingles:', err); }
      return orig.apply(this, arguments);
    };
    s.on('cv-en', (d) => { if (d && d.t) pintar(app, guardar(d.t)); });
    interruptorAlAbrir();
  },

  // El texto de un mensaje, como se dibuja: en ingles si ya esta. opciones: las de _formatContent
  _cvTexto(id, texto, opciones) {
    if (!EN || !id || (opciones && opciones.e2e)) return this._formatContent(this._roleMenuText(id, texto), opciones);
    return `<!--${ABRE}-->${this._cvTextoAdentro(String(id), texto)}<!--${CIERRA}-->`;
  },
  _cvTextoAdentro(id, texto) {
    const hay = textos.has(id), html = this._formatContent(this._roleMenuText(id, hay && !original.has(id) ? textos.get(id) : texto), { e2e: false });
    if (!hay) return html;
    // (el globito va al final de lo escrito; si despues hay fotos, antes de las fotos)
    const molde = document.createElement('template');
    molde.innerHTML = html;
    const partes = molde.content.querySelectorAll('.content-text-part');
    if (!partes.length) return html + marca(id);
    partes[partes.length - 1].insertAdjacentHTML('beforeend', marca(id));
    return molde.innerHTML;
  },
  // La descripcion de un canal, para mostrarla (al editarla, siempre la original)
  _cvTema(texto) { return temas.get(texto) || texto; },
  // Para pedirle algo al servidor con los textos en ingles, si a esta persona le tocan: '?en=1' o '&en=1'
  _cvEnPide(con) { return activo ? con + 'en=1' : ''; },
  // Un mensaje citado (arriba de una respuesta o de un hilo): en ingles si ya esta
  _cvCita(id, texto) { const k = String(id); return EN && textos.has(k) && !original.has(k) ? textos.get(k) : texto; },
};

// (el interruptor se pone al abrir Configuracion)
let mirandoConfig = false;
function interruptorAlAbrir() {
  const m = document.getElementById('settings-modal');
  if (!m || mirandoConfig) return;
  mirandoConfig = true;
  new MutationObserver(() => { if (m.style.display === 'flex') interruptor(); }).observe(m, { attributes: true, attributeFilter: ['style'] });
}
