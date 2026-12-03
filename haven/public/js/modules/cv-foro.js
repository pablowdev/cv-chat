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
  fila.innerHTML = `<div class="thread-msg-row">${av}<div class="thread-msg-body"><div class="thread-msg-header"><span class="thread-msg-author" style="color:${colorNombre}">${nombreHtml}</span><span class="thread-msg-time"${this._timeAttr ? this._timeAttr(topic.created_at) : ''}>${this._escapeHtml(cuando)}</span></div></div></div>`;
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
