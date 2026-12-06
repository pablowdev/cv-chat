// ═══════════════════════════════════════════════════════════
// CV Chat: el foro, en su propia seccion.
//
// Los foros (los canales foro de Haven, is_forum) no se mezclan con los canales del chat: el boton "Foro" de la
// columna de la izquierda (el que abria el foro viejo; aviso.js lo pone y llama a _foroAbrir) abre la portada del
// foro, y la lista de la izquierda pasa a ser la de los foros, como si el foro fuera otro servidor. Entrar a un foro
// (desde la portada, la lista, un aviso o un enlace) es estar en la seccion; ir a un canal del chat o a un mensaje
// directo, o tocar el icono del servidor, es salir.
//
// La portada muestra cada foro con cuantos temas y respuestas tiene y lo ultimo que se escribio, y los temas con
// actividad mas reciente (src/socketHandlers/foro.js). Las direcciones del foro viejo (vBulletin: /node/123,
// /forum/.../123-titulo, ?p=456) llevan al tema (y a la respuesta) de aca.
// ═══════════════════════════════════════════════════════════

const ICONO_FORO = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M4 3h11a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3.5V14H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm15 5h1a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-1v3l-3.5-3H11a2 2 0 0 1-2-2v-1h6a4 4 0 0 0 4-4V8Z"/></svg>';
const ICONO_CANAL = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-6.6L7 21.4V18H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Zm1 4.5v1.8h10V8.5H7Zm0 3.6v1.8h7v-1.8H7Z"/></svg>';
const ICONO_CASA = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 3.2 2.5 11h2.8v9.3h5.2v-6h3v6h5.2V11h2.8L12 3.2Z"/></svg>';
const ICONO_COMPARTIR = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 13v5.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICONO_ENLACE = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const ICONO_WHATSAPP = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 2.5a9.4 9.4 0 0 0-8.1 14.2L2.6 21.5l4.9-1.3A9.4 9.4 0 1 0 12 2.5Zm0 17.1a7.7 7.7 0 0 1-3.9-1.1l-.3-.2-2.9.8.8-2.8-.2-.3A7.7 7.7 0 1 1 12 19.6Zm4.2-5.8c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.5.1l-.7.9c-.1.2-.3.2-.5.1a6.3 6.3 0 0 1-3.1-2.7c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.7-1.7c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.7.3 2.8 2.8 0 0 0-.9 2.1 4.9 4.9 0 0 0 1 2.6 11.2 11.2 0 0 0 4.3 3.8c1.6.7 2.2.7 3 .6a2.6 2.6 0 0 0 1.7-1.2 2.1 2.1 0 0 0 .2-1.2c-.1-.1-.2-.2-.4-.3Z"/></svg>';
const ICONO_TELEGRAM = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M21.4 4.2 18.3 19c-.2 1-.8 1.3-1.7.8l-4.6-3.4-2.2 2.1c-.3.3-.5.5-1 .5l.3-4.7 8.6-7.8c.4-.3-.1-.5-.6-.2L6.5 12.9l-4.6-1.4c-1-.3-1-1 .2-1.5L20 3c.8-.3 1.6.2 1.4 1.2Z"/></svg>';

export default {

// En un foro no va el cuadro de escribir del canal: los temas se empiezan con "Nueva publicacion" y se responden
// adentro (_updateComposerVisibility)
_foroSinCuadro: true,

// Los foros que tiene esta persona en su lista
_foroCanales() {
  return (this.channels || []).filter(c => c && c.is_forum && !c.is_dm);
},

_foroHay() {
  return this._foroCanales().length > 0;
},

// Si un canal va en la lista de la izquierda (_renderChannels): en la seccion del foro, los foros; si no, todo lo
// demas
_foroEnLista(c) {
  return !!(c && c.is_forum) === !!this._foroSeccion;
},

// El orden de los foros: el de la lista de la izquierda (posicion y nombre)
_foroOrden(a, b) {
  return (a.position || 0) - (b.position || 0) || (a.id || 0) - (b.id || 0);
},

// Prende o apaga la seccion: que lista se ve a la izquierda y que icono de la columna queda marcado (el del foro o
// el del servidor; los mensajes directos los marca aviso.js)
_foroPoner(on) {
  on = !!on;
  const antes = !!this._foroSeccion;
  this._foroSeccion = on;
  // Cambiar de seccion (del chat al foro o al reves) termina la seleccion de temas o mensajes (_cvFueraDeLaSeleccion)
  if (antes !== on && this._moveSelectionActive) this._exitMoveSelectionMode?.();
  document.body.classList.toggle('cv-foro-seccion', on);
  const sb = document.querySelector('[data-haven-region="navigation-sidebar"]');
  if (on && sb) sb.classList.remove('puente-ver-dms');
  const dms = !!(sb && sb.classList.contains('puente-ver-dms'));
  document.querySelectorAll('.puente-fo-btn').forEach(b => b.classList.toggle('active', on));
  if (on) document.querySelectorAll('.puente-pc-dm, #puente-rail .puente-rail-dm').forEach(b => b.classList.remove('active'));
  const home = document.getElementById('home-server');
  if (home) home.classList.toggle('puente-inactivo', on || dms);
  document.querySelectorAll('#puente-rail .puente-rail-server').forEach(b => b.classList.toggle('active', !on && !dms));
  if (antes !== on && this._renderChannels) { this._renderChannels(); return true; }
  return false;
},

// Desde el 5/12/2026 los foros se ven solo en la web del foro (cv-foro-app.js, src/foroWeb.js), nunca aca con el
// diseño de antes (el dueño vio "# tech" asi: habia llegado tocando un aviso). Ir a un foro, venga de donde venga (un
// aviso, un enlace, la busqueda, el ultimo canal), abre la web del foro en ese foro, ese tema o esa respuesta
// (/ir de src/foroWeb.js), y el chat sigue en su canal. Devuelve true si code era un foro.
_foroWebIr(code, mensaje) {
  // (en la ventanita de mensajes de la web y del foro no: ahi los canales se abren en otra pestaña, cv-foro-dms.js)
  if (window.name === 'cv-ventana') return false;
  const ch = (this.channels || []).find(c => c && c.code === code);
  if (!ch || !ch.is_forum || ch.is_dm || !window.puenteForo) return false;
  const id = parseInt(mensaje, 10);
  const ruta = '/ir?' + (id > 0 ? 'mensaje=' + id : 'canal=' + encodeURIComponent(code));
  // (sin un canal abierto, primero uno del chat, abajo del foro: si no, al rato se elegia uno y eso cerraba el foro)
  if (!this.currentChannel) {
    const cual = this._cvCanalDelChat?.();
    const chat = cual && (this.channels || []).find(c => c && c.code === cual && !c.is_forum && !c.is_dm);
    if (chat) this.switchChannel(chat.code);
  }
  this._closeMobilePanels?.();
  window.puenteForo.abrir(ruta);
  return true;
},

// Al cambiar de canal (switchChannel, antes de nada): la seccion sigue al canal. Un canal del chat queda anotado
// como el ultimo, para volver ahi al salir del foro.
_foroAlCambiar(code) {
  const ch = (this.channels || []).find(c => c && c.code === code);
  if (!ch) return;
  this._foroPortadaCerrar();
  if (!ch.is_forum && !ch.is_dm) this._foroUltimoChat = code;
  if (!!(ch.is_forum && !ch.is_dm) !== !!this._foroSeccion) this._foroPoner(!!(ch.is_forum && !ch.is_dm));
},

// Si un hilo es un tema del foro que se esta viendo (se pide entero y se lee desde arriba)
_foroEsTema(id) {
  return !!(this._forumActive && this._forumTopics && this._forumTopics.has(Number(id)));
},

// El primer mensaje de un tema, arriba de las respuestas: como una respuesta mas (foto, nombre con su color y
// cuando), con el texto entero que arma _forumThreadRenderTopic. Quien escribio en el foro viejo sin cuenta de CV
// Chat se ve con su nombre y su foto de alla.
_foroTemaFila(topic, body) {
  if (!topic || !body) return null;
  const nombre = (this._getNickname && topic.user_id ? this._getNickname(topic.user_id, topic.username) : '') || topic.username || '?';
  const foto = topic.avatar || topic.persona_avatar || topic.webhook_avatar || null;
  const color = this._getUserColor ? this._getUserColor(topic.username || '?') : 'var(--accent)';
  const rol = topic.user_id && this._chatNameRole ? this._chatNameRole(topic.user_id) : null;
  const colorNombre = rol && this._roleLook ? this._roleLook(rol).c1 : color;
  const forma = this._threadAvatarShape ? this._threadAvatarShape(topic.avatar_shape) : '';
  const inicial = this._escapeHtml(String(nombre).charAt(0).toUpperCase());
  let av = foto
    ? `<img class="thread-msg-avatar${forma}" ${this._imgSrcAttr(foto)} alt="${inicial}">`
    : `<div class="thread-msg-avatar thread-msg-avatar-initial${forma}" style="background:${color}">${inicial}</div>`;
  av = (this._avatarWithBorder && this._avatarWithBorder(av, topic)) || av;
  const fila = document.createElement('div');
  fila.className = 'cv-foro-tema-inicio';
  fila.dataset.msgId = topic.id;
  if (topic.user_id) fila.dataset.userId = topic.user_id;
  fila.dataset.username = topic.username || '';
  const nombreHtml = rol && this._roleNameHtml ? this._roleNameHtml(rol, nombre) : this._escapeHtml(nombre);
  const cuando = this._formatTime ? this._formatTime(topic.created_at) : '';
  // Compartir: solo los temas que se ven en la web del foro (foro abierto, no NSFW)
  const compartir = this._foroEsPublico(this.currentChannel) && !topic.nsfw
    ? `<button type="button" class="cv-foro-compartir-btn" title="${this._escapeHtml(t('cv_foro.share'))}">${ICONO_COMPARTIR}<span>${this._escapeHtml(t('cv_foro.share'))}</span></button>` : '';
  fila.innerHTML = `<div class="thread-msg-row">${av}<div class="thread-msg-body"><div class="thread-msg-header"><span class="thread-msg-author" style="color:${colorNombre}">${nombreHtml}</span><span class="thread-msg-time"${this._timeAttr ? this._timeAttr(topic.created_at) : ''}>${this._escapeHtml(cuando)}</span>${compartir}</div></div></div>`;
  const bc = fila.querySelector('.cv-foro-compartir-btn');
  if (bc) bc.addEventListener('click', (e) => { e.stopPropagation(); this._foroCompartir(topic, bc); });
  body.classList.add('thread-msg-content');
  // La encuesta del tema (en el chat va con el mensaje; en el tema, aca)
  if (topic.poll && this._renderPollWidget) {
    body.insertAdjacentHTML('beforeend', this._renderPollWidget(topic.id, topic.poll));
    if (topic.poll.anonymous) fila.dataset.pollAnonymous = '1';
  }
  fila.querySelector('.thread-msg-body').appendChild(body);
  return fila;
},

// Al terminar de dibujarse la lista de temas de un foro (_renderForum): para abrir un tema que se pidio
_foroListaDibujada(code) {
  this._foroCargado = code;
},

// ── Compartir un tema ──────────────────────────────────────

// Un foro que se ve en la web del foro (src/foroWeb.js: abierto y sin roles)
_foroEsPublico(code) {
  const ch = (this.channels || []).find(c => c && c.code === code);
  if (!ch || !ch.is_forum || ch.is_dm || ch.is_private) return false;
  try { const g = ch.role_gate ? (typeof ch.role_gate === 'string' ? JSON.parse(ch.role_gate) : ch.role_gate) : null; return !(g && Array.isArray(g.roles) && g.roles.length); } catch { return false; }
},

// La direccion del tema en la web del foro, la que se comparte (la tarjeta de la vista previa la arma esa pagina).
// El nombre va como lo arma src/foroWeb.js (slug); si no coincide, la web lleva a la buena
_foroDireccionTema(topic) {
  const host = /^chat\./.test(location.hostname) ? 'foro.' + location.hostname.slice(5) : 'foro.circulovicioso.club';
  const linea = String(topic.content || '').split('\n').map(l => l.trim()).find(l => l && !/^\/uploads\//.test(l)) || '';
  const titulo = (topic.title && String(topic.title).trim()) || linea;
  const slug = String(titulo).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' y ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '') || 'tema';
  return { url: `https://${host}/tema/${topic.id}-${slug}`, titulo: titulo || t('cv_foro.title') };
},

// En el celular, el menu de compartir del telefono; en la PC (o si no hay), el de aca: copiar el enlace, X, WhatsApp,
// Telegram y Facebook
async _foroCompartir(topic, boton) {
  const { url, titulo } = this._foroDireccionTema(topic);
  if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: titulo, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  document.getElementById('cv-foro-compartir')?.remove();
  const abrir = (u) => { try { window.open(u, '_blank', 'noopener'); } catch { /* bloqueado */ } };
  const enc = encodeURIComponent;
  const opciones = [
    ['cvfc-copiar', ICONO_ENLACE, t('cv_foro.copy_link'), () => {
      const ok = () => this._showToast?.(t('cv_foro.link_copied'), 'success');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, () => this._showToast?.(url, 'info'));
      else this._showToast?.(url, 'info');
    }],
    ['cvfc-x', '𝕏', t('cv_foro.share_on', { red: 'X' }), () => abrir(`https://x.com/intent/post?text=${enc(titulo)}&url=${enc(url)}`)],
    ['cvfc-wa', ICONO_WHATSAPP, 'WhatsApp', () => abrir(`https://wa.me/?text=${enc(titulo + ' ' + url)}`)],
    ['cvfc-tg', ICONO_TELEGRAM, 'Telegram', () => abrir(`https://t.me/share/url?url=${enc(url)}&text=${enc(titulo)}`)],
    ['cvfc-fb', 'f', 'Facebook', () => abrir(`https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`)],
  ];
  const m = document.createElement('div');
  m.id = 'cv-foro-compartir';
  m.className = 'cv-foro-compartir';
  m.setAttribute('role', 'menu');
  for (const [clase, icono, texto, accion] of opciones) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.innerHTML = `<span class="cvfc-ic ${clase}">${icono}</span><span>${this._escapeHtml(texto)}</span>`;
    b.addEventListener('click', (e) => { e.stopPropagation(); cerrar(); accion(); });
    m.appendChild(b);
  }
  document.body.appendChild(m);
  const r = boton.getBoundingClientRect();
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
  m.style.top = (r.bottom + 6 + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
  const fuera = (e) => { if (!m.contains(e.target)) cerrar(); };
  const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
  function cerrar() { m.remove(); document.removeEventListener('pointerdown', fuera, true); document.removeEventListener('keydown', tecla, true); }
  setTimeout(() => { document.addEventListener('pointerdown', fuera, true); document.addEventListener('keydown', tecla, true); }, 0);
},

// Abre el foro: la portada o, con una ruta, lo que diga. La ruta puede ser del foro viejo ("/node/123",
// "/forum/.../123-titulo", con "?p=456" o "#post456" de una respuesta; tambien la direccion entera) o de aca
// ("/tema/<numero de mensaje>"). Si no hay foros (todavia), false: aviso.js abre lo de antes.
async _foroAbrir(ruta) {
  if (!this._foroHay()) return false;
  try { this._closeThread?.(); } catch { /* sigue */ }
  if (ruta) {
    const pedido = this._foroLeerRuta(ruta);
    const destino = pedido ? await this._foroPedir('foro-donde', pedido) : null;
    if (destino && destino.canal && this._foroCanales().some(c => c.code === destino.canal)) {
      await this._foroIr(destino);
      return true;
    }
  }
  this._closeMobilePanels?.();
  this._foroPortadaMostrar();
  return true;
},

// Lo que hay que pedirle al servidor para una ruta: { mensaje } | { nodo } | { foro } | null
_foroLeerRuta(ruta) {
  let u;
  try { u = new URL(String(ruta), 'https://foro.invalid'); } catch { return null; }
  const p = u.pathname.replace(/\/+$/, '');
  // (la web del foro: /tema/123-titulo; y ?pagina=N o #r456, una respuesta)
  let m = /^\/tema\/(\d+)(?:-[^/]*)?$/.exec(p);
  const resp = /^#r(\d+)$/.exec(u.hash);
  if (m && resp) return { mensaje: Number(resp[1]) };
  if (m) return { mensaje: Number(m[1]) };
  // Una respuesta del foro viejo: ?p=456 o #post456
  const post = /^\d+$/.test(u.searchParams.get('p') || '') ? u.searchParams.get('p') : (/^#post(\d+)$/.exec(u.hash) || [])[1];
  if (post) return { nodo: Number(post) };
  m = /^(?:\/foro)?\/node\/(\d+)/.exec(p);
  if (m) return { nodo: Number(m[1]) };
  m = /^(?:\/foro)?\/forum\/(.+)$/.exec(p);
  if (m) {
    const partes = m[1].split('/').filter(x => x && !/^page\d+$/.test(x));
    for (let i = partes.length - 1; i >= 0; i--) {
      const n = /^(\d+)(?:-|$)/.exec(partes[i]);
      if (n) return { nodo: Number(n[1]) };
    }
    const ultimo = partes[partes.length - 1];
    return ultimo ? { foro: ultimo.toLowerCase() } : null;
  }
  return null;
},

// Un pedido al servidor con su respuesta (o null a los 8 segundos)
_foroPedir(evento, datos) {
  return new Promise((ok) => {
    if (!this.socket) { ok(null); return; }
    let listo = false;
    const t0 = setTimeout(() => { if (!listo) { listo = true; ok(null); } }, 8000);
    try {
      this.socket.emit(evento, datos, (r) => { if (listo) return; listo = true; clearTimeout(t0); ok(r || null); });
    } catch { listo = true; clearTimeout(t0); ok(null); }
  });
},

// Ir a un foro y, si se pidio, a un tema (y a una respuesta de el)
async _foroIr({ canal, tema, respuesta } = {}) {
  if (!canal) return;
  this._closeMobilePanels?.();
  if (this.currentChannel !== canal) {
    this._foroCargado = null;
    await this.switchChannel(canal);
  } else {
    this._foroAlCambiar(canal);
    if (this._forumActive) this._foroCargado = canal;
  }
  if (!tema) return;
  // El tema se abre con su barra de foro (titulo, etiquetas, me gusta) cuando ya esta en la lista: se espera a que
  // llegue la lista; si el tema es viejo y no vino en la primera tanda, se pide la tanda de alrededor
  const id = Number(tema);
  if (!(await this._foroEsperar(() => this._foroCargado === canal && this.currentChannel === canal, 8000))) return;
  if (!this._forumTopics || !this._forumTopics.has(id)) {
    this._foroCargado = null;
    this.socket.emit('get-messages', { code: canal, around: id });
    await this._foroEsperar(() => this._foroCargado === canal && this._forumTopics && this._forumTopics.has(id), 8000);
  }
  if (this.currentChannel !== canal) return;
  if (respuesta) this._threadJumpTarget = Number(respuesta);
  this._openThread(id);
  const card = document.querySelector(`#forum-topics [data-msg-id="${id}"]`);
  if (card) card.scrollIntoView({ block: 'nearest' });
},

_foroEsperar(cond, ms) {
  return new Promise((ok) => {
    const t0 = Date.now();
    const mirar = () => {
      let listo = false;
      try { listo = !!cond(); } catch { listo = false; }
      if (listo) ok(true);
      else if (Date.now() - t0 > ms) ok(false);
      else setTimeout(mirar, 80);
    };
    mirar();
  });
},

// Salir del foro (el icono del servidor): al ultimo canal del chat
_foroSalir() {
  if (!this._foroSeccion) return;
  this._foroPortadaCerrar();
  const cur = (this.channels || []).find(c => c && c.code === this.currentChannel);
  const chat = (this.channels || []).filter(c => c && !c.is_dm && !c.is_forum);
  // (sin canales del chat no hay adonde ir: queda en el foro)
  if (cur && cur.is_forum && !cur.is_dm && !chat.length) return;
  this._foroPoner(false);
  if (cur && cur.is_forum && !cur.is_dm) {
    try { this._closeThread?.(); } catch { /* sigue */ }
    let ultimo = null;
    try { ultimo = localStorage.getItem('haven_last_channel'); } catch { /* sin almacenamiento */ }
    const destino = chat.find(c => c.code === this._foroUltimoChat) || chat.find(c => c.code === ultimo) || chat[0];
    if (destino) {
      this.switchChannel(destino.code);
      // En el celular, cambiar de canal cierra la lista: se vuelve a abrir, para que se vean los canales (como al
      // volver de un mensaje directo, aviso.js)
      if (window.matchMedia('(max-width: 768px)').matches) {
        const body = document.getElementById('app-body');
        const abrir = () => { if (body && !body.classList.contains('mobile-sidebar-open')) document.getElementById('mobile-menu-btn')?.click(); };
        setTimeout(abrir, 60); setTimeout(abrir, 400);
      }
    }
  }
},

// ── La lista de la izquierda ───────────────────────────────

// Arriba de los foros, la portada (_renderChannels la llama al final). Cada foro con el dibujo de los foros (en vez del
// emoji de carpeta) y sin el escudo de "no se borra solo" (todos los foros lo tienen)
_foroListaArriba(list) {
  if (!this._foroSeccion || !list) return;
  const foros = new Set(this._foroCanales().map(c => c.code));
  list.querySelectorAll('.channel-item[data-code]').forEach(item => {
    if (!foros.has(item.dataset.code)) return;
    const h = item.querySelector('.channel-hash');
    if (h && !h.classList.contains('cv-foro-icono')) { h.classList.add('cv-foro-icono'); h.innerHTML = ICONO_CANAL; }
    item.querySelectorAll('.channel-indicators > span').forEach(b => { if (b.textContent.trim() === '🛡️') b.remove(); });
    const ind = item.querySelector('.channel-indicators');
    if (ind && !ind.children.length) ind.remove();
  });
  const it = document.createElement('div');
  it.className = 'channel-item cv-foro-portada-item' + (this._foroPortadaAbierta() ? ' active' : '');
  it.setAttribute('role', 'button');
  it.tabIndex = 0;
  it.innerHTML = `<span class="channel-hash cv-foro-casa">${ICONO_CASA}</span><span class="channel-name">${this._escapeHtml(t('cv_foro.home'))}</span>`;
  const ir = () => { this._closeMobilePanels?.(); this._foroPortadaMostrar(); };
  it.addEventListener('click', ir);
  it.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ir(); } });
  if (this._foroPortadaAbierta()) list.querySelectorAll('.channel-item.active').forEach(x => x.classList.remove('active'));
  list.insertBefore(it, list.firstChild);
},

// ── La portada ─────────────────────────────────────────────

_foroPortadaAbierta() {
  return !!document.getElementById('cv-foro-portada');
},

_foroPortadaMostrar() {
  if (this._moveSelectionActive) this._exitMoveSelectionMode?.();
  try { this._closeThread?.(); } catch { /* sigue */ }
  const main = document.querySelector('[data-haven-region="main"]');
  if (!main) return;
  let p = document.getElementById('cv-foro-portada');
  if (!p) {
    p = document.createElement('section');
    p.id = 'cv-foro-portada';
    p.className = 'cv-foro-portada';
    p.setAttribute('aria-label', t('cv_foro.title'));
    main.appendChild(p);
    main.classList.add('cv-con-portada');
  }
  p.innerHTML = `
    <header class="cvf-cab">
      <button type="button" class="cvf-volver" aria-label="${this._escapeHtml(t('cv_foro.forums'))}"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z"/></svg></button>
      <span class="cvf-cab-icono">${ICONO_FORO}</span>
      <h1 class="cvf-cab-titulo">${this._escapeHtml(t('cv_foro.title'))}</h1>
    </header>
    <div class="cvf-cuerpo"><div class="cvf-cargando">${this._escapeHtml(t('cv_foro.loading'))}</div></div>`;
  p.querySelector('.cvf-volver').addEventListener('click', () => document.getElementById('mobile-menu-btn')?.click());
  if (!this._foroPoner(true)) this._renderChannels?.();
  this._foroPortadaPedido = (this._foroPortadaPedido || 0) + 1;
  const pedido = this._foroPortadaPedido;
  const canales = this._foroCanales().map(c => c.code);
  this._foroPedir('foro-portada', { canales }).then((datos) => {
    if (pedido !== this._foroPortadaPedido || !document.getElementById('cv-foro-portada')) return;
    this._foroPortadaPintar(datos);
  });
},

_foroPortadaCerrar() {
  const p = document.getElementById('cv-foro-portada');
  if (!p) return;
  p.remove();
  document.querySelector('[data-haven-region="main"]')?.classList.remove('cv-con-portada');
  document.querySelector('#channel-list .cv-foro-portada-item')?.classList.remove('active');
  if (this.currentChannel) document.querySelector('#channel-list .channel-item[data-code="' + CSS.escape(this.currentChannel) + '"]')?.classList.add('active');
},

_foroPortadaPintar(datos) {
  const p = document.getElementById('cv-foro-portada');
  const cuerpo = p && p.querySelector('.cvf-cuerpo');
  if (!cuerpo) return;
  if (!datos || datos.error) {
    cuerpo.innerHTML = `<div class="cvf-cargando">${this._escapeHtml((datos && datos.error) || t('cv_foro.error'))} <button type="button" class="cvf-reintentar">${this._escapeHtml(t('cv_foro.retry'))}</button></div>`;
    cuerpo.querySelector('.cvf-reintentar').addEventListener('click', () => this._foroPortadaMostrar());
    return;
  }
  const esc = (s) => this._escapeHtml(String(s == null ? '' : s));
  const num = (n) => Number(n || 0).toLocaleString('es-AR');
  const hace = (s) => { const d = s ? new Date(s) : null; return d && !isNaN(d) ? this._forumAgo(d) : ''; };
  const orden = new Map(this._foroCanales().sort((a, b) => this._foroOrden(a, b)).map((c, i) => [c.code, i]));
  const foros = (datos.foros || []).filter(f => orden.has(f.code)).sort((a, b) => orden.get(a.code) - orden.get(b.code));
  const nombreDe = new Map(foros.map(f => [f.code, f.nombre]));
  const filasForos = foros.map(f => `
    <button type="button" class="cvf-foro" data-code="${esc(f.code)}">
      <span class="cvf-foro-icono">${ICONO_CANAL}</span>
      <span class="cvf-foro-texto">
        <span class="cvf-foro-nombre">${esc(f.nombre)}</span>
        ${f.descripcion ? `<span class="cvf-foro-desc">${esc(f.descripcion)}</span>` : ''}
        ${f.ultimo ? `<span class="cvf-foro-ultimo" data-tema="${esc(f.ultimo.tema)}"><span class="cvf-foro-ultimo-titulo">${esc(f.ultimo.titulo)}</span><span class="cvf-sep">·</span>${esc(f.ultimo.autor)}<span class="cvf-sep">·</span><span title="${esc(this._fmtDateTime(new Date(f.ultimo.fecha)))}">${esc(hace(f.ultimo.fecha))}</span></span>` : ''}
      </span>
      <span class="cvf-foro-nums"><span><b>${num(f.temas)}</b> ${esc(t(f.temas === 1 ? 'cv_foro.topic_one' : 'cv_foro.topics'))}</span><span><b>${num(f.respuestas)}</b> ${esc(t(f.respuestas === 1 ? 'cv_foro.reply_word_one' : 'cv_foro.reply_word'))}</span></span>
    </button>`).join('');
  const ocultarNsfw = typeof this._hideNsfw === 'function' && this._hideNsfw();
  const temas = (datos.recientes || []).filter(r => nombreDe.has(r.code) && !(r.nsfw && ocultarNsfw));
  const filasTemas = temas.map(r => {
    const av = r.avatar ? `<img ${this._imgSrcAttr(r.avatar)} alt="">` : esc(String(r.autor || '?').charAt(0).toUpperCase());
    const color = !r.avatar && this._getUserColor ? ` style="background:${esc(this._getUserColor(r.autor || '?'))}"` : '';
    const foto = r.foto && !r.nsfw ? `<span class="cvf-tema-foto"><img ${this._lazySrcAttr ? this._lazySrcAttr(this._imgSrcAttr(r.foto)) : this._imgSrcAttr(r.foto)} class="chat-image" alt=""></span>` : '';
    return `
    <button type="button" class="cvf-tema" data-code="${esc(r.code)}" data-id="${esc(r.id)}">
      <span class="cvf-tema-av"${color}>${av}</span>
      <span class="cvf-tema-texto">
        <span class="cvf-tema-titulo">${r.cerrado ? '<span class="cvf-cerrado" aria-hidden="true">🔒</span>' : ''}${esc(r.titulo)}</span>
        ${r.resumen ? `<span class="cvf-tema-resumen">${esc(r.resumen)}</span>` : ''}
        <span class="cvf-tema-meta"><span class="cvf-tema-foro"># ${esc(nombreDe.get(r.code))}</span><span class="cvf-sep">·</span>${esc(r.autor)}<span class="cvf-sep">·</span>💬 ${esc(num(r.respuestas))}<span class="cvf-sep">·</span><span title="${esc(this._fmtDateTime(new Date(r.actividad)))}">${esc(hace(r.actividad))}</span></span>
      </span>
      ${foto}
    </button>`;
  }).join('');
  cuerpo.innerHTML = `
    <section class="cvf-seccion">
      <h2 class="cvf-h2">${esc(t('cv_foro.forums'))}</h2>
      <div class="cvf-foros">${filasForos || `<div class="cvf-cargando">${esc(t('cv_foro.none'))}</div>`}</div>
    </section>
    ${filasTemas ? `<section class="cvf-seccion">
      <h2 class="cvf-h2">${esc(t('cv_foro.recent'))}</h2>
      <div class="cvf-temas">${filasTemas}</div>
    </section>` : ''}`;
  cuerpo.querySelectorAll('.cvf-foro').forEach(b => b.addEventListener('click', (e) => {
    const ult = e.target.closest('.cvf-foro-ultimo');
    this._foroIr({ canal: b.dataset.code, tema: ult ? Number(ult.dataset.tema) : null });
  }));
  cuerpo.querySelectorAll('.cvf-tema').forEach(b => b.addEventListener('click', () => this._foroIr({ canal: b.dataset.code, tema: Number(b.dataset.id) })));
  this._lazyMedia && this._lazyPump && this._lazyPump();
},

// ── Al arrancar ────────────────────────────────────────────

// El icono del servidor (en la PC y en el celular) saca del foro; el mismo click hace lo suyo en aviso.js
_setupForo() {
  // Un foro nunca se abre aca: la web del foro (_foroWebIr). Va primero: frena el cambio antes de que nadie haga lo
  // suyo (ni se anota como el ultimo canal). Momentos de cv-base.js
  this.cvAl('antes-de-cambiar', function (code) { if (this._foroWebIr(code)) return false; }, { primero: true });
  // Votar en la encuesta de un tema (la del chat la atiende #messages: app-message-actions.js)
  document.getElementById('thread-messages')?.addEventListener('click', (e) => {
    const op = e.target instanceof Element && e.target.closest('.cv-foro-tema-inicio .poll-option');
    if (!op) return;
    const msgId = parseInt(op.dataset.msgId, 10);
    const optionIndex = parseInt(op.dataset.option, 10);
    if (!msgId || isNaN(optionIndex)) return;
    this.socket.emit(op.classList.contains('poll-voted') ? 'unvote-poll' : 'vote-poll', { messageId: msgId, optionIndex });
  });
  document.addEventListener('click', (e) => {
    if (!this._foroSeccion || !(e.target instanceof Element)) return;
    if (e.target.closest('#home-server, #puente-rail .puente-rail-server')) this._foroSalir();
  }, true);
  // La seleccion para mover o borrar varios (la de Haven, solo administradores y moderadores) termina al irse a otro
  // lado: Juegos, el Marketplace o, en el celular, la lista de canales. Si no, su barra quedaba flotando encima de
  // todo (tambien del panel de canales) y parecia trabada.
  const body = document.getElementById('app-body');
  const fuera = () => {
    if (!this._moveSelectionActive) return;
    let otro = false;
    try {
      otro = !!(body && body.classList.contains('mobile-sidebar-open'))
        || !!(window.puenteJuegos && window.puenteJuegos.abierto && window.puenteJuegos.abierto())
        || !!(window.puenteMercado && window.puenteMercado.abierto && window.puenteMercado.abierto());
    } catch { otro = false; }
    if (otro) this._exitMoveSelectionMode?.();
  };
  this._cvFueraDeLaSeleccion = fuera;
  if (body) new MutationObserver(fuera).observe(body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('click', () => setTimeout(fuera, 350), true);
},

};
