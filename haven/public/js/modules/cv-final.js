// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// iPhone y iPad (la app web y Safari): con el teclado abierto, el cuadro de escribir quedaba tapado por el teclado y
// aparecia y desaparecia mientras se escribia. La app seguia del alto de la pantalla entera: el arreglo de Haven
// (_setupIOSKeyboard) la achica solo si window.innerHeight no cambia con el teclado, y en los iOS nuevos tambien
// cambia; iOS corria la pagina para mostrar el cuadro y despues la volvia a su lugar. Ahora, mientras el teclado esta
// abierto, la app queda exactamente del tamaño y en el lugar del area que se ve (visualViewport): arriba el
// encabezado, abajo el cuadro, justo encima del teclado. Si Haven le cambia el alto en el medio, se vuelve a poner
// antes de que se vea. Al cerrar el teclado, todo vuelve a como estaba.
// (puente-teclado-iphone)
cvTemprano('teclado-iphone', function () {
  const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const vv = window.visualViewport;
  if (!IOS || !vv) return;
  let alto = vv.height, ancho = vv.width; // el area visible sin teclado
  let fijo = null; // { top, height } mientras la app esta pegada al area visible
  let vigia = null;
  const escribiendo = () => {
    const a = document.activeElement;
    if (!a || a === document.body) return false;
    if (a.isContentEditable || a.tagName === 'TEXTAREA') return true;
    return a.tagName === 'INPUT' && !/^(button|checkbox|radio|range|color|file|submit|reset|image|hidden)$/i.test(a.type || '');
  };
  // la lista que se esta viendo: si estaba abajo del todo, queda abajo (se ven los ultimos mensajes al escribir)
  const lista = () => (document.activeElement && document.activeElement.id === 'thread-input' ? document.getElementById('thread-messages') : document.getElementById('messages'));
  const abajo = (m) => !!m && m.scrollHeight - m.scrollTop - m.clientHeight < 80;
  function aplicar(app) {
    if (!fijo) return;
    const s = app.style;
    for (const [p, v] of [['position', 'fixed'], ['left', '0px'], ['right', '0px'], ['top', fijo.top], ['height', fijo.height]]) {
      if (s.getPropertyValue(p) !== v || s.getPropertyPriority(p) !== 'important') s.setProperty(p, v, 'important');
    }
    if (!document.body.classList.contains('ios-keyboard-open')) document.body.classList.add('ios-keyboard-open'); // (Haven: sin el margen de abajo)
  }
  function acomodar() {
    const app = document.getElementById('app');
    if (!app) return;
    if (Math.abs(vv.width - ancho) > 40) { ancho = vv.width; if (!escribiendo()) alto = vv.height; } // se giro el telefono
    if (!escribiendo()) alto = Math.max(alto, vv.height);
    if (escribiendo() && vv.height < alto - 100) {
      const m = lista(), seguir = abajo(m);
      fijo = { top: Math.round(vv.offsetTop) + 'px', height: Math.round(vv.height) + 'px' };
      aplicar(app);
      if (seguir && m) m.scrollTop = m.scrollHeight;
      if (!vigia) {
        // (Haven le cambia el alto a la app con cada movimiento del teclado: se corrige antes de que se vea)
        vigia = new MutationObserver(() => { const a = document.getElementById('app'); if (fijo && a) aplicar(a); });
        vigia.observe(app, { attributes: true, attributeFilter: ['style'] });
      }
    } else if (fijo) {
      fijo = null;
      for (const p of ['position', 'top', 'left', 'right', 'height']) app.style.removeProperty(p);
      document.body.classList.remove('ios-keyboard-open');
      // (a veces iOS deja la pagina corrida al cerrar el teclado)
      if (window.scrollY || document.documentElement.scrollTop) window.scrollTo(0, 0);
    }
  }
  vv.addEventListener('resize', acomodar);
  vv.addEventListener('scroll', acomodar);
  window.addEventListener('resize', acomodar);
  document.addEventListener('focusin', acomodar, true);
  document.addEventListener('focusout', () => setTimeout(acomodar, 120), true);
});

// (Las fotos de perfil que se pueden mover, copiadas chicas: ahora es parte de _frozenFrame y _freezePfpImg,
// app-appearance.js.)

// (puente-aviso-eliminar-cuenta) En la ventana para eliminar la cuenta, la nota de que pasa con los mensajes privados
// ("Usuario eliminado" sin tildar "Eliminar todos mis mensajes", o que se borran tambien de las conversaciones de los
// demas) la pone app-settings.js con sus textos de es.json desde el 18/12/2026; antes se ponia aca, tapando la de Haven.

// (puente-solicitudes) Solicitudes de mensajes y bloqueos (servidor: solicitudes.js).
//  - Lo que es solicitud recibida no aparece en la lista de mensajes directos: arriba se ve
//    "Solicitudes de mensajes (N)", que abre la lista con quien escribe y lo que ayuda a decidir.
//  - Una solicitud no suena ni cuenta como no leida: para el chat esa conversacion esta silenciada
//    (app._mutedChannels la suma a las silenciadas al leerlas; nunca se guarda: app._saveMutedChannels).
//  - Adentro de una solicitud: los mensajes tapados hasta "Mostrar los mensajes", los links sin tocar y
//    las fotos sin cargar hasta aceptar; Aceptar, Rechazar o Bloquear. Contestar tambien acepta.
//  - Quien escribe ve "Solicitud enviada" y cuantos mensajes puede mandar hasta que la acepten.
//  - Bloquear y desbloquear desde la tarjeta de perfil, y la lista de bloqueados en Mi cuenta.
cvTemprano('solicitudes', function () {
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const token = () => { try { return localStorage.getItem('haven_token') || ''; } catch { return ''; } };

  let datos = { recibidas: [], enviadas: [], mercado: [], bloqueados: [], max: 3 };
  const silenciadas = new Set();   // las solicitudes recibidas (pendientes, rechazadas o vencidas)
  // (para la consola del hotel, puente-privados)
  window.puenteSolicitudes = {
    ocultas: () => new Set(silenciadas),
    recibida: (code) => datos.recibidas.find(s => s.code === code) || null,
    enviada: (code) => datos.enviadas.find(s => s.code === code) || null,
    bloqueados: () => datos.bloqueados.map(b => b.id),
    async responder(code, accion) {
      if (accion !== 'aceptar' && accion !== 'rechazar') return { error: L('No se puede.', "That can't be done.") };
      try {
        const r = await fetch('/puente/api/dm/solicitudes/responder', { method: 'POST', cache: 'no-store', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ code, accion }) });
        if (!r.ok) return { error: r.status === 404 ? L('Esa solicitud ya no está.', 'That request is no longer there.') : L('No se pudo.', "That didn't work.") };
        await pedir();
        return { ok: true };
      } catch { return { error: L('Sin conexión.', 'No connection.') }; }
    },
  };
  const vistas = new Set();        // solicitudes cuyos mensajes ya se destaparon (hasta recargar)

  async function pedir() {
    try {
      const r = await fetch('/puente/api/dm/solicitudes', { headers: { Authorization: 'Bearer ' + token() }, cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      datos = Object.assign({ recibidas: [], enviadas: [], mercado: [], bloqueados: [], max: 3 }, d || {});
      silenciadas.clear();
      for (const s of datos.recibidas) silenciadas.add(s.code);
      pintar();
      try { document.dispatchEvent(new Event('puente-solicitudes')); } catch { /* sin DOM */ }
    } catch { /* sin red */ }
  }
  async function post(ruta, cuerpo) {
    try {
      const r = await fetch(ruta, { method: 'POST', cache: 'no-store', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { if (d && d.error && d.error.length > 12) alerta(d.error); return false; }
      return true;
    } catch { return false; }
  }
  function alerta(t) { try { (window.app && window.app._showToast) ? window.app._showToast(t, 'error') : console.warn(t); } catch { /* nada */ } }

  const recibida = (code) => datos.recibidas.find(s => s.code === code) || null;
  const pendientes = () => datos.recibidas.filter(s => s.estado === 'pendiente' && !s.vencida);
  const enviada = (code) => datos.enviadas.find(s => s.code === code) || null;
  const deMercado = (code) => datos.mercado.find(s => s.code === code) || null;
  const bloqueado = (id) => datos.bloqueados.some(b => b.id === Number(id));

  async function responder(code, accion) {
    if (!(await post('/puente/api/dm/solicitudes/responder', { code, accion }))) return;
    await pedir();
    const caja = byId('puente-solicitudes-caja');
    if (caja) abrirLista();
    if (accion !== 'aceptar' && window.app && window.app.currentChannel === code) irAMensajes();
  }
  async function bloquear(id, si) {
    if (!(await post('/puente/api/dm/bloquear', { userId: Number(id), bloquear: si }))) return;
    await pedir();
  }
  function irAMensajes() {
    // A la pantalla de mensajes directos (como tocar el boton de mensajes de la izquierda)
    const b = document.querySelector('#dm-section-header, .dm-section-header, [data-puente-dms]');
    if (b) b.click();
  }

  // ── Señales para decidir ──
  function senalesPartes(s) {
    const x = s.senales || {};
    const partes = [];
    if (x.dias != null) partes.push(x.dias < 1 ? L('Cuenta creada hoy', 'Account created today') : x.dias === 1 ? L('Cuenta de 1 día', 'Account created 1 day ago') : x.dias < 60 ? L(`Cuenta de ${x.dias} días`, `Account created ${x.dias} days ago`) : L(`Cuenta de ${Math.round(x.dias / 30)} meses`, `Account created ${Math.round(x.dias / 30)} months ago`));
    if (x.discord) partes.push(L('Discord unido', 'Discord linked'));
    if (x.foro) partes.push(L('Foro unido', 'Forum linked'));
    partes.push(x.activo ? L(`Activo ${x.activo} ${x.activo === 1 ? 'día' : 'días'} en el club`, `Active ${x.activo} ${x.activo === 1 ? 'day' : 'days'} in the club`) : L('Todavía no participó en el club', "Hasn't taken part in the club yet"));
    return partes;
  }
  const senales = (s) => senalesPartes(s).join(' · ');

  // ── La lista de solicitudes ──
  // Una ventana en la PC; en el celular, una hoja que sube desde abajo, como "Más", y se baja con el dedo (el dueño eligio
  // este diseño el 5/12/2026, con los colores de CV Chat)
  const celu = () => matchMedia('(max-width: 768px)').matches;
  function cerrarLista() { const c = byId('puente-solicitudes-caja'); if (c) c.remove(); }
  // (cerrarla a mano: la hoja baja y el fondo se apaga)
  function cerrarListaSuave() {
    const c = byId('puente-solicitudes-caja');
    if (!c) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { c.remove(); return; }
    c.id = ''; c.classList.add('puente-sol-saliendo');
    const k = c.querySelector('.puente-sol-caja');
    if (k && celu()) { k.style.transition = 'transform .18s ease-in'; k.style.transform = 'translateY(100%)'; }
    setTimeout(() => c.remove(), 200);
  }
  // Bajar la hoja con el dedo, como "Más" (barra.js): desde la manija y la parte de arriba siempre, y desde la lista
  // cuando ya esta arriba de todo. Sigue al dedo; al soltar se cierra si se bajo un tercio o rapido, y si no vuelve
  function arrastrable(caja) {
    let y0 = null, x0 = 0, t0 = 0, dy = 0, activo = false, desdeArriba = false;
    caja.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || !celu()) { y0 = null; return; }
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0; activo = false;
      const t = e.target instanceof Element ? e.target : null;
      desdeArriba = y0 - caja.getBoundingClientRect().top < 64 || !!(t && t.closest('.puente-sol-asa, .puente-sol-cab'));
    }, { passive: true });
    caja.addEventListener('touchmove', (e) => {
      if (y0 === null) return;
      const y = e.touches[0].clientY, d = y - y0;
      if (!activo) {
        if (Math.abs(d) < 8) return;
        // (de costado, para arriba, o la lista todavia puede subir: no es para la hoja)
        if (Math.abs(e.touches[0].clientX - x0) > Math.abs(d) || d < 0 || (!desdeArriba && caja.scrollTop > 0)) { y0 = null; return; }
        activo = true; y0 = y; t0 = Date.now(); caja.style.transition = 'none'; caja.style.animation = 'none';
      }
      dy = Math.max(0, y - y0);
      caja.style.transform = 'translateY(' + dy + 'px)';
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    const soltar = () => {
      const era = activo, rapido = dy / Math.max(1, Date.now() - t0);
      y0 = null; activo = false;
      if (!era) return;
      caja.style.transition = '';
      if (dy > caja.offsetHeight / 3 || (rapido > 0.5 && dy > 24)) cerrarListaSuave(); else caja.style.transform = '';
    };
    caja.addEventListener('touchend', soltar, { passive: true });
    caja.addEventListener('touchcancel', soltar, { passive: true });
  }
  // En la PC, Escape la cierra, como la Guía del club (en el celular, el boton atras: cv-celu-atras.js)
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !celu() && byId('puente-solicitudes-caja')) { e.stopPropagation(); cerrarListaSuave(); } }, true);
  function abrirLista() {
    const yaEstaba = !!byId('puente-solicitudes-caja');
    cerrarLista();
    // En el celular la fila esta en el panel de la izquierda: el panel se corre solo
    // (el dueño, 5/12/2026: "deberia correrse solo el panel de la izquierda al tocar ahi")
    try { if (byId('app-body')?.classList.contains('mobile-sidebar-open')) window.app?._closeMobilePanels?.(); } catch { /* sigue */ }
    // (si ya estaba abierta y se vuelve a armar, sin volver a subir)
    const fondo = el('div', 'puente-sol-fondo' + (yaEstaba ? ' puente-sol-quieta' : '')); fondo.id = 'puente-solicitudes-caja';
    const caja = el('div', 'puente-sol-caja');
    caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-modal', 'true'); caja.setAttribute('aria-label', L('Solicitudes de mensajes', 'Message requests'));
    fondo.appendChild(caja);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrarListaSuave(); });
    caja.appendChild(el('div', 'puente-sol-asa'));
    const cab = el('div', 'puente-sol-cab');
    cab.appendChild(el('span', 'puente-sol-cab-ico', '📨'));
    cab.appendChild(el('div', 'puente-sol-titulo', L('Solicitudes de mensajes', 'Message requests')));
    const x = el('button', 'puente-sol-x', '✕'); x.type = 'button'; x.title = L('Cerrar', 'Close'); x.setAttribute('aria-label', L('Cerrar', 'Close')); x.addEventListener('click', cerrarListaSuave);
    cab.appendChild(x);
    caja.appendChild(cab);
    caja.appendChild(el('div', 'puente-sol-nota', L('Gente con la que todavía no hablaste. No te avisan ni suenan hasta que las aceptes, y quien escribe no sabe si las viste.', "People you haven't talked to yet. They don't notify you or make a sound until you accept them, and whoever writes doesn't know if you saw them.")));
    const lista = pendientes();
    if (!lista.length) caja.appendChild(el('div', 'puente-sol-vacio', L('No tenés solicitudes nuevas.', 'You have no new requests.')));
    for (const s of lista) {
      const f = el('div', 'puente-sol-fila');
      const av = el('div', 'puente-sol-av');
      const nombre = (s.de && s.de.nombre) || L('Alguien', 'Someone');
      if (s.de && s.de.avatar) { const i = el('img'); i.src = s.de.avatar; i.alt = ''; av.appendChild(i); } else av.textContent = nombre.charAt(0).toUpperCase();
      const txt = el('div', 'puente-sol-txt');
      txt.appendChild(el('div', 'puente-sol-nombre', nombre));
      txt.appendChild(el('div', 'puente-sol-senales', senales(s)));
      txt.appendChild(el('div', 'puente-sol-cuantos', s.enviados === 1 ? L('1 mensaje', '1 message') : L(`${s.enviados} mensajes`, `${s.enviados} messages`)));
      const ver = el('button', 'puente-sol-btn', L('Ver', 'View')); ver.type = 'button';
      ver.addEventListener('click', () => { cerrarLista(); if (window.app) window.app.switchChannel(s.code); });
      f.append(av, txt, ver);
      caja.appendChild(f);
    }
    if (datos.recibidas.some(s => s.estado !== 'pendiente' || s.vencida)) {
      caja.appendChild(el('div', 'puente-sol-pie', L('Las que rechazaste o tienen más de 30 días no se muestran.', "Requests you declined or that are more than 30 days old aren't shown.")));
    }
    document.body.appendChild(fondo);
    arrastrable(caja);
  }

  // ── En la lista de la izquierda ──
  let pintando = false;
  function pintarLista() {
    const list = byId('dm-list'), app = window.app;
    if (!list || !app) return;
    for (const it of list.querySelectorAll('.dm-item[data-code]')) {
      const esSol = silenciadas.has(it.dataset.code) && it.dataset.code !== app.currentChannel;
      it.classList.toggle('puente-dm-solicitud', esSol);
    }
    const n = pendientes().length;
    let fila = list.querySelector('.puente-sol-fila-lista');
    if (!n) { if (fila) fila.remove(); return; }
    if (!fila) {
      fila = el('div', 'puente-sol-fila-lista');
      fila.setAttribute('role', 'button'); fila.tabIndex = 0;
      fila.addEventListener('click', abrirLista);
      fila.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirLista(); } });
    }
    // (como la fila de "CV Foro": el nombre, cuantas hay y el punto rosa)
    if (fila.dataset.n !== String(n)) {
      const cuantas = n === 1 ? L('1 nueva', '1 new') : L(`${n} nuevas`, `${n} new`);
      fila.textContent = '';
      fila.append(el('span', 'puente-sol-fila-ico', '📨'), el('span', 'puente-sol-fila-txt', L('Solicitudes', 'Requests')), el('span', 'puente-sol-fila-sub', cuantas), el('span', 'puente-sol-fila-punto'));
      fila.setAttribute('aria-label', L(`Solicitudes de mensajes: ${cuantas}`, `Message requests: ${cuantas}`));
      fila.dataset.n = String(n);
    }
    if (list.firstElementChild !== fila) list.insertBefore(fila, list.firstChild);
  }

  // ── Adentro de la conversacion ──
  function pintarConversacion() {
    const msgs = byId('messages'), app = window.app;
    if (!msgs || !app) return;
    const code = app.currentChannel;
    const s = code && recibida(code), e = code && enviada(code), m = code && deMercado(code);
    msgs.classList.toggle('puente-sol-activa', !!s);
    msgs.classList.toggle('puente-sol-tapada', !!s && !vistas.has(code));
    let caja = msgs.querySelector('.puente-sol-aviso');
    let firma = '';
    if (s) firma = 'r|' + code + '|' + s.estado + '|' + vistas.has(code) + '|' + bloqueado(s.de && s.de.id);
    else if (e) firma = 'e|' + code;
    else if (m) firma = 'm|' + code + '|' + m.detalle;
    if (!firma) { if (caja) caja.remove(); return; }
    if (!caja || caja.dataset.firma !== firma) {
      if (caja) caja.remove();
      caja = el('div', 'puente-sol-aviso'); caja.dataset.firma = firma;
      if (s) {
        const nombre = (s.de && s.de.nombre) || L('Alguien', 'Someone');
        caja.appendChild(el('div', 'puente-sol-aviso-titulo', s.estado === 'rechazada' ? L(`Rechazaste la solicitud de ${nombre}`, `You declined ${nombre}'s request`) : L(`${nombre} quiere mandarte un mensaje`, `${nombre} wants to send you a message`)));
        // (una tarjeta como las del club: los datos de la cuenta en etiquetas, Aceptar en rosa como "Entrar", Bloquear
        // en rojo a la derecha y "Mostrar los mensajes" abajo, como enlace)
        const chips = el('div', 'puente-sol-chips');
        for (const p of senalesPartes(s)) chips.appendChild(el('span', 'puente-sol-chip', p));
        caja.appendChild(chips);
        caja.appendChild(el('div', 'puente-sol-aviso-txt', L('No sabe si lo viste. Los links y las fotos se activan cuando aceptes; contestarle también acepta.', "They don't know if you've seen it. Links and photos are turned on when you accept; replying also accepts.")));
        const bts = el('div', 'puente-sol-aviso-bts');
        const b = (t, cls, fn) => { const x = el('button', 'puente-sol-btn ' + cls, t); x.type = 'button'; x.addEventListener('click', () => { x.disabled = true; fn(); }); bts.appendChild(x); };
        b(L('Aceptar', 'Accept'), 'puente-sol-si', () => responder(code, 'aceptar'));
        if (s.estado !== 'rechazada') b(L('Rechazar', 'Decline'), '', () => responder(code, 'rechazar'));
        if (s.de && !bloqueado(s.de.id)) b(L('Bloquear', 'Block'), 'puente-sol-no', () => responder(code, 'bloquear'));
        if (!vistas.has(code)) b(L('Mostrar los mensajes', 'Show the messages'), 'puente-sol-ver', () => { vistas.add(code); pintarConversacion(); });
        caja.appendChild(bts);
      } else if (e) {
        caja.classList.add('puente-sol-aviso-chico');
        caja.appendChild(el('div', 'puente-sol-aviso-txt', L(`Solicitud enviada: ${e.nombre || 'esta persona'} la ve en sus solicitudes, sin aviso. Hasta que la acepte podés mandar ${e.max || datos.max} mensajes en total.`, `Request sent: ${e.nombre || 'this person'} will see it in their requests, without a notification. Until they accept it you can send ${e.max || datos.max} messages in total.`)));
      } else if (m) {
        caja.classList.add('puente-sol-aviso-chico');
        caja.appendChild(el('div', 'puente-sol-aviso-txt', L(`🛒 Por tu publicación: ${m.detalle || 'en el Marketplace'}`, `🛒 About your listing: ${m.detalle || 'on the Marketplace'}`)));
      }
    }
    if (msgs.firstElementChild !== caja) msgs.insertBefore(caja, msgs.firstChild);
  }

  // ── Bloquear desde la tarjeta de perfil ──
  function pintarPerfil() {
    const p = byId('profile-popup');
    if (!p || p.classList.contains('profile-popup-hover')) return;
    const acc = p.querySelector('.profile-popup-actions');
    const dm = acc && acc.querySelector('.profile-dm-btn[data-dm-uid]');
    const yo = window.app && window.app.user && window.app.user.id;
    const id = dm && Number(dm.dataset.dmUid);
    let btn = acc && acc.querySelector('.puente-bloquear-btn');
    if (!dm || !id || id === yo) { if (btn) btn.remove(); return; }
    const si = bloqueado(id);
    const texto = si ? L('✅ Desbloquear', '✅ Unblock') : L('🚫 Bloquear', '🚫 Block');
    if (!btn) {
      btn = el('button', 'profile-popup-action-btn puente-bloquear-btn'); btn.type = 'button';
      btn.addEventListener('click', async () => {
        const ya = bloqueado(btn.dataset.uid);
        if (!ya && !(await cvConfirmar(L('¿Bloquear a esta persona? No te va a poder mandar mensajes privados. Lo podés deshacer cuando quieras.', "Block this person? They won't be able to send you private messages. You can undo it whenever you want."), { danger: true, confirmLabel: L('Bloquear', 'Block') }))) return;
        btn.disabled = true;
        await bloquear(btn.dataset.uid, !ya);
        btn.disabled = false;
        pintarPerfil();
      });
      acc.appendChild(btn);
    }
    btn.dataset.uid = String(id);
    if (btn.textContent !== texto) btn.textContent = texto;
  }

  // ── Mi cuenta: las personas bloqueadas ──
  function pintarCuenta() {
    const borrar = document.querySelector('#settings-modal #section-delete-account');
    if (!borrar) return;
    let sec = document.querySelector('#settings-modal #puente-bloqueados');
    if (!sec) {
      sec = el('div', 'settings-section'); sec.id = 'puente-bloqueados';
      // (solo en Mi cuenta, como "Eliminar la cuenta": si se arma con otra categoria abierta, queda oculta como ella)
      sec.classList.toggle('pas-oculto', borrar.classList.contains('pas-oculto'));
      borrar.parentNode.insertBefore(sec, borrar);
    }
    const firma = JSON.stringify(datos.bloqueados);
    if (sec.dataset.firma === firma) return;
    sec.dataset.firma = firma;
    sec.textContent = '';
    const t = el('h5', 'settings-section-title'); t.appendChild(el('span', '', L('Personas bloqueadas', 'Blocked people'))); sec.appendChild(t);
    sec.appendChild(el('p', 'settings-hint', datos.bloqueados.length ? L('No te pueden mandar mensajes privados ni te llegan avisos por lo que escriben.', "They can't send you private messages, and you don't get notified about what they write.") : L('No bloqueaste a nadie. Se bloquea desde la tarjeta de perfil o desde una solicitud de mensaje.', "You haven't blocked anyone. You can block someone from their profile card or from a message request.")));
    for (const b of datos.bloqueados) {
      const f = el('div', 'puente-bloq-fila');
      f.appendChild(el('span', 'puente-bloq-nombre', b.nombre));
      const x = el('button', 'btn-sm', L('Desbloquear', 'Unblock')); x.type = 'button';
      x.addEventListener('click', async () => { x.disabled = true; await bloquear(b.id, false); });
      f.appendChild(x);
      sec.appendChild(f);
    }
  }

  function pintar() {
    if (pintando) return;
    pintando = true;
    try { pintarLista(); pintarConversacion(); pintarPerfil(); pintarCuenta(); } catch { /* lo intenta en el proximo cambio */ } finally { pintando = false; }
    try { document.dispatchEvent(new Event('puente-dm-lista')); } catch { /* sin DOM */ }
  }

  const st = el('style');
  st.textContent = '#dm-list .dm-item.puente-dm-solicitud{display:none!important}'
    // Con los colores de CV Chat (variables de css/cv-chat.css, asi siguen al tema elegido). El diseño lo eligio el dueño
    // el 5/12/2026: la fila como "CV Foro", la lista como una hoja que sube desde abajo (en la PC, una ventana) y adentro
    // de la conversacion una tarjeta como las del club
    + 'html body .puente-sol-fila-lista{display:flex;align-items:center;gap:.625rem;margin:.5rem .5rem .375rem;padding:.625rem .75rem;background:var(--cv-fondo-232228);border-radius:.5rem;color:var(--cv-texto-fbfbfb);font-size:1rem;font-weight:700;cursor:pointer;-webkit-tap-highlight-color:transparent}'
    + 'html body .puente-sol-fila-lista:hover{background:var(--cv-fondo-2b2a31)}'
    + 'html body .puente-sol-fila-ico{font-size:1.125rem;line-height:1}'
    + 'html body .puente-sol-fila-txt{flex:none;white-space:nowrap}'
    + 'html body .puente-sol-fila-sub{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right;color:var(--cv-texto-dbdee1);font-size:.75rem;font-weight:400}'
    + 'html body .puente-sol-fila-punto{flex:none;width:.5rem;height:.5rem;border-radius:50%;background:var(--cv-fondo-ee2d6f)}'
    + 'html body .puente-sol-fondo{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:var(--cv-fondo-000000-60);animation:puente-hoja-entra .14s ease-out;-webkit-tap-highlight-color:transparent}'
    + 'html body .puente-sol-fondo.puente-sol-quieta{animation:none}'
    + 'html body .puente-sol-fondo.puente-sol-saliendo{opacity:0;transition:opacity .18s ease-in;pointer-events:none}'
    + 'html body .puente-sol-caja{display:flex;flex-direction:column;box-sizing:border-box;width:min(30rem,calc(100vw - 2rem));max-height:85vh;overflow:hidden auto;overscroll-behavior:contain;background:var(--cv-fondo-1a1a1e);border-radius:.75rem;color:var(--cv-texto-dbdee1);box-shadow:0 8px 32px var(--cv-sombra-000000-50)}'
    + 'html body .puente-sol-asa{display:none}'
    + 'html body .puente-sol-cab{display:flex;align-items:center;gap:.5rem;padding:.875rem 1rem;border-bottom:1px solid var(--cv-borde-2b2b30)}'
    + 'html body .puente-sol-cab-ico{font-size:1.125rem;line-height:1}'
    + 'html body .puente-sol-titulo{flex:1 1 auto;font-size:1.0625rem;font-weight:700;color:var(--cv-texto-f2f3f5)}'
    + 'html body .puente-sol-x{flex:none;width:2rem;height:2rem;padding:0;border:0;border-radius:50%;background:transparent;color:var(--cv-texto-b5bac1);font:inherit;font-size:1.25rem;line-height:1;cursor:pointer}'
    + 'html body .puente-sol-x:hover{background:var(--cv-fondo-2b2a31);color:var(--cv-texto-f2f3f5)}'
    + 'html body .puente-sol-nota{margin:0;padding:.875rem 1rem .5rem;color:var(--cv-texto-949ba4);font-size:.8125rem;line-height:1.45}'
    + 'html body .puente-sol-fila{display:flex;align-items:center;gap:.75rem;margin:.25rem .5rem;padding:.625rem .5rem;border-radius:.625rem}'
    + 'html body .puente-sol-fila:hover{background:var(--cv-fondo-232228)}'
    + 'html body .puente-sol-av{flex:0 0 2.75rem;width:2.75rem;height:2.75rem;border-radius:50%;background:var(--cv-fondo-36353b);color:var(--cv-texto-f2f3f5);display:flex;align-items:center;justify-content:center;font-weight:700;overflow:hidden}'
    + 'html body .puente-sol-av img{width:100%;height:100%;object-fit:cover}'
    + 'html body .puente-sol-txt{flex:1 1 auto;min-width:0}'
    + 'html body .puente-sol-nombre{font-size:.9375rem;font-weight:700;color:var(--cv-texto-f2f3f5);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + 'html body .puente-sol-senales{margin-top:.125rem;color:var(--cv-texto-949ba4);font-size:.75rem;line-height:1.35}'
    + 'html body .puente-sol-cuantos{margin-top:.125rem;color:var(--cv-texto-ee2d6f);font-size:.75rem;font-weight:600}'
    + 'html body .puente-sol-pie{margin:0;padding:.5rem 1rem 1rem;color:var(--cv-texto-80848e);font-size:.75rem}'
    + 'html body .puente-sol-vacio{padding:2rem 1rem;text-align:center;color:var(--cv-texto-949ba4)}'
    + 'html body .puente-sol-btn{flex:none;min-height:0;padding:.5rem 1rem;border:0;border-radius:.375rem;background:var(--cv-fondo-36353b);color:var(--cv-texto-dbdee1);font:inherit;font-size:.875rem;font-weight:600;cursor:pointer}'
    + 'html body .puente-sol-btn:hover{background:var(--cv-fondo-3a3940)}'
    + 'html body .puente-sol-btn:disabled{opacity:.6;cursor:default}'
    + 'html body .puente-sol-btn.puente-sol-si,html body .puente-sol-fila .puente-sol-btn{background:var(--cv-fondo-ee2d6f);color:var(--cv-sobre-acento-ffffff);font-weight:700}'
    + 'html body .puente-sol-btn.puente-sol-si:hover,html body .puente-sol-fila .puente-sol-btn:hover{background:var(--cv-fondo-d4245f)}'
    + 'html body .puente-sol-fila .puente-sol-btn{padding:.4375rem .875rem;font-size:.8125rem}'
    + 'html body .puente-sol-btn.puente-sol-no{margin-left:auto;padding-left:.5rem;padding-right:.5rem;background:transparent;color:var(--cv-texto-f23f43)}'
    + 'html body .puente-sol-btn.puente-sol-ver{flex:1 0 100%;padding:.375rem 0;background:transparent;color:var(--cv-texto-00a8fc);text-align:left}'
    + 'html body .puente-sol-aviso{margin:.75rem 1rem;padding:1rem;border:1px solid var(--cv-borde-2f2e35);border-radius:.75rem;background:var(--cv-fondo-232328);color:var(--cv-texto-dbdee1)}'
    + 'html body .puente-sol-aviso-titulo{margin-bottom:.5rem;font-size:1rem;font-weight:800;color:var(--cv-texto-f2f3f5)}'
    + 'html body .puente-sol-chips{display:flex;flex-wrap:wrap;gap:.375rem}'
    + 'html body .puente-sol-chip{padding:.1875rem .5rem;border-radius:1rem;background:var(--cv-fondo-2b2a31);color:var(--cv-texto-b5bac1);font-size:.75rem;white-space:nowrap}'
    + 'html body .puente-sol-aviso-txt{margin-top:.375rem;color:var(--cv-texto-949ba4);font-size:.8125rem;line-height:1.45}'
    + 'html body .puente-sol-aviso-bts{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin-top:.875rem}'
    + 'html body .puente-sol-aviso.puente-sol-aviso-chico{padding:.625rem .875rem;border:0;border-left:3px solid var(--cv-borde-ee2d6f);border-radius:.5rem;background:var(--cv-fondo-232228)}'
    + 'html body .puente-sol-aviso.puente-sol-aviso-chico .puente-sol-aviso-txt{margin:0;color:var(--cv-texto-b5bac1)}'
    + '@keyframes puente-sol-sube{from{transform:translateY(100%)}to{transform:none}}'
    + '@media (max-width:768px){'
    + 'html body .puente-sol-fondo{align-items:flex-end}'
    + 'html body .puente-sol-caja{width:100%;max-height:85vh;max-height:85dvh;border-radius:1.375rem 1.375rem 0 0;padding-bottom:calc(.5rem + env(safe-area-inset-bottom,0px));box-shadow:none;animation:puente-sol-sube .2s ease-out}'
    + 'html body .puente-sol-quieta .puente-sol-caja{animation:none}'
    + 'html body .puente-sol-asa{display:block;flex:none;width:2.5rem;height:.3125rem;margin:.5rem auto 0;border-radius:3px;background:var(--cv-fondo-3a3a40)}'
    + 'html body .puente-sol-cab{padding-top:.5rem;border-bottom:0}'
    + '}'
    + '@media (prefers-reduced-motion:reduce){html body .puente-sol-fondo,html body .puente-sol-caja{animation:none!important;transition:none!important}}'
    + '#messages.puente-sol-tapada [data-msg-id] .message-content,#messages.puente-sol-tapada [data-msg-id] .message-attachments{filter:blur(7px);user-select:none;pointer-events:none}'
    + '#messages.puente-sol-activa [data-msg-id] .message-content a{pointer-events:none;color:inherit;text-decoration:none}'
    + '#messages.puente-sol-activa [data-msg-id] .message-content img:not(.emoji):not(.custom-emoji),#messages.puente-sol-activa [data-msg-id] video,#messages.puente-sol-activa [data-msg-id] .link-preview,#messages.puente-sol-activa [data-msg-id] .message-image{display:none!important}'
    + '#profile-popup .profile-popup-actions .puente-bloquear-btn{flex:0 0 auto!important;width:auto!important;padding-left:14px;padding-right:14px;white-space:nowrap;background:#2b2d31!important;color:#f23f43!important}'
    + '.puente-bloq-fila{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid #2b2d31}';
  (document.head || document.documentElement).appendChild(st);

  // ── Enganchar ──
  let intentos = 0;
  (function enganchar() {
    const app = window.app, so = app && app.socket, list = byId('dm-list'), msgs = byId('messages');
    if (!so || !list || !msgs || typeof app.switchChannel !== 'function') { if (++intentos < 120) setTimeout(enganchar, 1000); return; }
    new MutationObserver(() => pintarLista()).observe(list, { childList: true });
    new MutationObserver(() => pintarConversacion()).observe(msgs, { childList: true });
    new MutationObserver(() => { pintarPerfil(); pintarCuenta(); }).observe(document.body, { childList: true, subtree: false });
    so.on('puente-solicitud', () => setTimeout(pedir, 200));
    so.on('connect', () => setTimeout(pedir, 1500));
    so.on('channel-deleted', () => setTimeout(pedir, 500));
    // (al cambiar de canal: momento 'cambio', cv-base.js)
    cvAl('cambio', () => { setTimeout(pintar, 60); });
    document.addEventListener('click', (e) => { if (e.target && e.target.closest && (e.target.closest('.profile-popup') || e.target.closest('#settings-modal') || e.target.closest('[data-action],[data-dm-uid]'))) setTimeout(() => { pintarPerfil(); pintarCuenta(); }, 120); }, true);
    pedir();
  })();
});

// (puente-privados) Los mensajes privados de CV Chat para la consola de CV Hotel (cv-hotel web/src/app/consola.js).
// Es el mismo sistema de privados: lee con get-messages y descifra con las claves de este dispositivo
// (app._decryptMessages), cifra y manda con send-message como el cuadro de escribir del chat. Solo las conversaciones 1 a
// 1. Las solicitudes recibidas pendientes salen marcadas (solicitud: true) y se aceptan o rechazan desde aca; las
// rechazadas o vencidas no salen. Las conversaciones sin ningun mensaje tampoco (como en la lista del chat): el
// hotel escribe el primero con mandarA, que recien ahi abre la conversacion (y el servidor decide si es una
// solicitud, solicitudes.js). Todo sale como texto: el hotel lo pone con textContent.
// Si falta la clave de la otra persona o cambio, no manda en texto plano: pide hacerlo desde el chat.
cvTemprano('privados-hotel', function () {
  let intentos = 0;
  const app = () => window.app;
  const yo = () => { const a = app(); return a && a.user ? a.user.id : null; };
  // Las conversaciones que se estan abriendo desde el hotel (id de la persona -> cuantas veces): el chat, al abrirse una
  // conversacion, la pone en pantalla; estas no, se escriben desde el hotel (momento '_openDMPiP', cv-base.js)
  const calladas = new Map();
  cvAl('_openDMPiP', function (code) {
    if (!calladas.size) return;
    const c = (this.channels || []).find((x) => x && x.code === code);
    if (c && c.dm_target && calladas.has(c.dm_target.id)) return false;
  });
  const sol = () => window.puenteSolicitudes || null;
  const ocultas = () => { try { return sol() ? sol().ocultas() : new Set(); } catch { return new Set(); } };
  // Una solicitud recibida que espera respuesta / una enviada que todavia no aceptaron
  const solicitud = (code) => { try { const x = sol() && sol().recibida ? sol().recibida(code) : null; return !!(x && x.estado === 'pendiente' && !x.vencida); } catch { return false; } };
  const pendiente = (code) => { try { return !!(sol() && sol().enviada && sol().enviada(code)); } catch { return false; } };
  // Todas las conversaciones 1 a 1 (para buscar y escribir) y las que se muestran en la lista
  const todas = () => {
    const a = app(); if (!a || !Array.isArray(a.channels)) return [];
    const u = yo();
    return a.channels.filter((c) => c && c.is_dm && !c.is_group && c.dm_target && !c.is_self_dm && c.dm_target.id !== u);
  };
  const vacios = new Set();   // sin ningun mensaje (el servidor: puente-dm-recientes, leidos.js)
  let vaciosT = 0;
  const dms = () => { const o = ocultas(); return todas().filter((c) => (!o.has(c.code) || solicitud(c.code)) && !vacios.has(c.code)); };
  const dm = (code) => todas().find((c) => c.code === code) || null;
  const nombre = (c) => String(c.dm_target.displayName || c.dm_target.display_name || c.dm_target.username || L('Alguien', 'Someone'));
  const fecha = (v) => {
    if (typeof v === 'number') return v;
    const s = String(v || '');
    const n = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
    return isFinite(n) ? n : Date.now();
  };
  // Lo que se muestra de un mensaje, en texto
  function texto(m) {
    let s = String((m && m.content) || '').trim();
    if (s.startsWith('spoiler-img:')) s = s.slice(12);
    if (/^e2e-img:/i.test(s) || /^\/uploads\/\S+\.(png|jpe?g|gif|webp|svg)$/i.test(s)) return L('[imagen]', '[image]');
    if (/^e2e-file:/.test(s)) {
      try { const f = JSON.parse(s.slice(9)); const n = String(f.name || ''); return /^voice[-_]|\.(webm|ogg)$/i.test(n) ? L('[mensaje de voz]', '[voice message]') : L('[archivo: ' + (n || 'archivo').slice(0, 60) + ']', `[file: ${(n || 'file').slice(0, 60)}]`); } catch { return L('[archivo]', '[file]'); }
    }
    if (/^\/uploads\//.test(s)) return L('[archivo]', '[file]');
    if (!s && m && m.poll_data) return L('[encuesta]', '[poll]');
    return s.length > 2000 ? s.slice(0, 2000) + '…' : s;
  }
  const forma = (m) => ({ id: m.id, mio: m.user_id === yo(), texto: texto(m), t: fecha(m.created_at) });
  const ultimos = new Map();   // code -> { texto, t, mio, id }
  const anotar = (code, m) => { const x = forma(m); const a = ultimos.get(code); if (!a || (a.id || 0) <= x.id) ultimos.set(code, { texto: x.texto, t: x.t, mio: x.mio, id: x.id }); };

  function conectado() {
    const s = app() && app().socket;
    if (!s) return Promise.resolve(false);
    if (s.connected) return Promise.resolve(true);
    return new Promise((res) => { const t = setTimeout(() => { s.off('connect', ok); res(false); }, 15000); const ok = () => { clearTimeout(t); s.off('connect', ok); res(true); }; s.on('connect', ok); });
  }
  // Los ultimos mensajes de una conversacion, descifrados (una copia: Haven descifra los suyos por su lado)
  async function traer(code, cuantos) {
    const a = app(), ch = dm(code);
    if (!a || !ch || !(await conectado())) return null;
    if (a._dmPublicKeys && !a._dmPublicKeys[ch.dm_target.id] && a._fetchDMPartnerKey) { try { await a._fetchDMPartnerKey(ch); } catch { /* sin clave: se ve "no se pudo descifrar" */ } }
    const crudo = await new Promise((res) => {
      const s = a.socket; let t = null;
      const on = (d) => { if (!d || d.channelCode !== code || d.around || d.before || d.after) return; s.off('message-history', on); clearTimeout(t); res(Array.isArray(d.messages) ? JSON.parse(JSON.stringify(d.messages)) : []); };
      s.on('message-history', on);
      t = setTimeout(() => { s.off('message-history', on); res(null); }, 8000);
      // (si es el canal abierto en el chat, se pide como lo pide Haven: le llega lo mismo)
      s.emit('get-messages', a.currentChannel === code ? { code } : { code, limit: cuantos });
    });
    if (!crudo) return null;
    const l = crudo.filter((m) => m && m.type !== 'notice' && !m.thread_id).sort((x, y) => x.id - y.id).slice(-cuantos);
    try { await a._decryptMessages(l, code); } catch { /* quedan como vinieron */ }
    return l;
  }
  function pedirVacios() {
    const a = app();
    if (!a || !a.socket || !a.socket.connected) return Promise.resolve();
    return new Promise((res) => {
      const t = setTimeout(res, 5000);
      a.socket.emit('puente-dm-recientes', {}, (r) => {
        clearTimeout(t);
        if (r && Array.isArray(r.vacios)) { vacios.clear(); r.vacios.forEach((c) => { if (!ultimos.has(c)) vacios.add(c); }); vaciosT = Date.now(); }
        res();
      });
    });
  }
  let previas = 0;
  async function conversaciones() {
    const a = app(); if (!a) return [];
    if (Date.now() - vaciosT > 60000) await pedirVacios();
    const l = dms().slice().sort((x, y) => (y.last_activity || 0) - (x.last_activity || 0));
    // El ultimo mensaje de las mas nuevas, de a poco (despues se mantiene con lo que llega)
    if (Date.now() - previas > 60000) {
      previas = Date.now();
      const faltan = l.slice(0, 15).filter((c) => !ultimos.has(c.code));
      for (let i = 0; i < faltan.length; i += 5) {
        await Promise.all(faltan.slice(i, i + 5).map(async (c) => { const m = await traer(c.code, 1); if (m && m.length) anotar(c.code, m[m.length - 1]); }));
      }
    }
    return l.map((c) => {
      const u = ultimos.get(c.code);
      const x = { id: c.code, u: c.dm_target.id, nombre: nombre(c), ultimo: u ? { texto: u.texto, t: u.t, mio: u.mio } : null, sinLeer: Number((a.unreadCounts || {})[c.code]) || 0 };
      if (solicitud(c.code)) x.solicitud = true;
      else if (pendiente(c.code)) x.pendiente = true;
      return x;
    });
  }
  async function mensajes(code) {
    const l = await traer(String(code), 50);
    if (!l) throw new Error('no se pudo');
    if (l.length) anotar(String(code), l[l.length - 1]);
    return l.map(forma);
  }
  async function mandar(code, txt) {
    const a = app(), ch = dm(String(code));
    const contenido = String(txt == null ? '' : txt).trim();
    if (!a || !ch) return { error: L('No se encontró la conversación.', 'Conversation not found.') };
    if (!contenido) return { error: L('Escribí algo.', 'Write something.') };
    if (contenido.length > 1000) return { error: L('Es muy largo (hasta 1000 letras).', "It's too long (up to 1000 characters).") };
    if (!(await conectado())) return { error: L('Sin conexión.', 'No connection.') };
    // La clave de la otra persona: si no esta o cambio, no sale en texto plano (eso se decide en el chat)
    let partner = a._getE2EPartnerFor ? a._getE2EPartnerFor(ch.code) : null;
    if (!partner && a.e2e && a.e2e.ready) {
      try { const jwk = await a.e2e.requestPartnerKey(a.socket, ch.dm_target.id); if (jwk) { a._dmPublicKeys[ch.dm_target.id] = jwk; partner = a._getE2EPartnerFor(ch.code); } } catch { /* sin clave */ }
    }
    if (!partner || typeof a._e2eEncryptText !== 'function') return { error: L('No se puede cifrar este mensaje desde acá. Mandalo desde el chat.', "This message can't be encrypted from here. Send it from the chat.") };
    if (a._e2ePinCheck && a._e2ePinCheck(ch.dm_target.id, partner.publicKeyJwk) === 'changed') return { error: L('La clave de ' + nombre(ch) + ' cambió. Revisalo en el chat antes de mandar.', `${nombre(ch)}'s key has changed. Check it in the chat before sending.`) };
    let cifrado;
    try { cifrado = await a._e2eEncryptText(partner, contenido); } catch { return { error: L('No se pudo cifrar el mensaje.', "Couldn't encrypt the message.") }; }
    const s = a.socket;
    return new Promise((res) => {
      let t = null;
      const fin = (r) => { s.off('new-message', on); s.off('error-msg', mal); clearTimeout(t); res(r); };
      const on = (d) => {
        if (!d || d.channelCode !== ch.code || !d.message || d.message.user_id !== yo()) return;
        const m = { id: d.message.id, mio: true, texto: texto({ content: contenido }), t: fecha(d.message.created_at) };
        vacios.delete(ch.code);
        anotar(ch.code, { id: m.id, user_id: yo(), content: contenido, created_at: d.message.created_at });
        fin({ ok: true, mensaje: m });
      };
      const mal = (e) => fin({ error: typeof e === 'string' && e.length < 200 ? e : L('No se pudo mandar.', "Couldn't send it.") });
      s.on('new-message', on); s.on('error-msg', mal);
      t = setTimeout(() => fin({ error: L('No hubo respuesta: fijate en el chat si salió.', 'No response: check in the chat whether it was sent.') }), 10000);
      s.emit('send-message', { code: ch.code, content: cifrado, encrypted: true });
    });
  }
  // con(u): la conversacion con esa persona (la abre si no existe). con(u, { crear: false }): { id: null } si no existe
  async function con(u, op) {
    const a = app(), id = Number(u);
    if (!a || !Number.isInteger(id) || id <= 0 || id === yo()) return { error: L('No se puede.', "That can't be done.") };
    const ya = todas().find((c) => c.dm_target.id === id);
    if (ya) return { id: ya.code };
    if (op && op.crear === false) return { id: null };
    if (!(await conectado())) return { error: L('Sin conexión.', 'No connection.') };
    return new Promise((res) => {
      const s = a.socket; let t = null, vuelta = null;
      // (el chat, al abrirse una conversacion, la pone en pantalla: esta no, se escribe desde el hotel; calladas, arriba)
      calladas.set(id, (calladas.get(id) || 0) + 1);
      const soltar = () => { const n = (calladas.get(id) || 1) - 1; if (n > 0) calladas.set(id, n); else calladas.delete(id); };
      const fin = (r) => { s.off('dm-opened', on); clearTimeout(t); clearInterval(vuelta); setTimeout(soltar, 1500); res(r); };
      const buscar = () => { const c = todas().find((x) => x.dm_target.id === id); if (c) fin({ id: c.code }); };
      const on = () => setTimeout(buscar, 300);
      s.on('dm-opened', on);
      vuelta = setInterval(buscar, 500);
      t = setTimeout(() => { const c = todas().find((x) => x.dm_target.id === id); fin(c ? { id: c.code } : { error: L('No se pudo abrir la conversación.', "Couldn't open the conversation.") }); }, 8000);
      s.emit('start-dm', { targetUserId: id });
    });
  }
  // El primer mensaje a alguien: recien ahi se abre la conversacion (si no sale, queda fuera de la lista)
  async function mandarA(u, txt) {
    const id = Number(u), contenido = String(txt == null ? '' : txt).trim();
    if (!Number.isInteger(id) || id <= 0 || id === yo()) return { error: L('No se puede.', "That can't be done.") };
    if (!contenido) return { error: L('Escribí algo.', 'Write something.') };
    if (contenido.length > 1000) return { error: L('Es muy largo (hasta 1000 letras).', "It's too long (up to 1000 characters).") };
    try { if (sol() && sol().bloqueados && sol().bloqueados().includes(id)) return { error: L('Bloqueaste a esta persona. Para escribirle, desbloqueala desde su perfil en el chat.', 'You blocked this person. To write to them, unblock them from their profile in the chat.') }; } catch { /* sigue */ }
    const ya = todas().find((c) => c.dm_target.id === id);
    const c = ya ? { id: ya.code } : await con(id);
    if (!c || !c.id) return { error: (c && c.error) || L('No se pudo abrir la conversación.', "Couldn't open the conversation.") };
    const r = await mandar(c.id, contenido);
    if (r.error) { if (!ya || vacios.has(c.id)) { vacios.add(c.id); avisar({ tipo: 'lista' }); } return r; }
    return { ok: true, id: c.id, mensaje: r.mensaje };
  }
  async function responder(code, accion) {
    if (!solicitud(String(code))) return { error: L('Esa solicitud ya no está.', 'That request is no longer there.') };
    if (!sol() || typeof sol().responder !== 'function') return { error: L('No se pudo.', "That didn't work.") };
    const r = await sol().responder(String(code), accion);
    avisar({ tipo: 'lista' });
    return r;
  }
  const aceptar = (code) => responder(code, 'aceptar');
  const rechazar = (code) => responder(code, 'rechazar');
  function leido(code) {
    const a = app(), ch = dm(String(code));
    if (!a || !ch) return;
    const u = ultimos.get(ch.code), mid = Math.max(Number(ch.latestMessageId) || 0, (u && u.id) || 0);
    if (!mid) return;
    try { a.socket.emit('mark-read', { code: ch.code, messageId: mid }); } catch { return; }
    if (a.unreadCounts) a.unreadCounts[ch.code] = 0;
    try { a._updateBadge && a._updateBadge(ch.code); } catch { /* sigue */ }
    try { a._renderChannels && a._renderChannels(); } catch { /* sigue */ }
    avisar({ tipo: 'lista' });
  }
  const oyentes = new Set();
  function avisar(ev) { for (const f of oyentes) { try { f(ev); } catch (err) { console.warn('[puente] privados:', err); } } }
  function escuchar(fn) { if (typeof fn !== 'function') return () => {}; oyentes.add(fn); return () => { oyentes.delete(fn); }; }

  const privados = { conversaciones, mensajes, mandar, mandarA, con, leido, escuchar, aceptar, rechazar };
  (function enganchar() {
    const a = app();
    if (!a || !a.socket || !Array.isArray(a.channels) || !window.puenteJuegos || typeof a._decryptMessages !== 'function') { if (++intentos < 120) setTimeout(enganchar, 1000); return; }
    window.puenteJuegos.privados = privados;
    const s = a.socket;
    s.on('new-message', (d) => {
      if (!d || !d.message || d.message.thread_id || !dm(d.channelCode)) return;
      const code = d.channelCode;
      vacios.delete(code);
      if (!oyentes.size) { ultimos.delete(code); previas = 0; return; } // (se vuelve a pedir la proxima vez)
      // (una copia sin descifrar, antes de que Haven toque la suya)
      const m = JSON.parse(JSON.stringify(d.message));
      Promise.resolve().then(() => a._decryptMessages([m], code)).catch(() => {}).then(() => {
        anotar(code, m);
        avisar({ tipo: 'mensaje', id: code, mensaje: forma(m) });
        setTimeout(() => avisar({ tipo: 'lista' }), 300);
      });
    });
    document.addEventListener('puente-solicitudes', () => avisar({ tipo: 'lista' }));
    // (una conversacion nueva todavia no esta en la lista de vacias: se vuelve a pedir)
    for (const ev of ['dm-opened', 'channel-deleted', 'channels-list']) s.on(ev, () => { vaciosT = 0; setTimeout(() => avisar({ tipo: 'lista' }), 400); });
    // Si el hotel ya estaba abierto, que sepa que esta
    document.querySelectorAll('iframe').forEach((f) => { try { f.contentWindow.dispatchEvent(new Event('puente:privados')); } catch { /* otro origen */ } });
  })();
});

// El primer dia de alguien nuevo (primer-dia.js; plan de diciembre, fila 21; el dueño eligio sin saludo del bot): la
// primera vez que entra con la cuenta recien hecha y el email confirmado, lo lleva al canal con mas movimiento de la
// ultima hora y le muestra una invitacion a jugar una partida. Espera a que no haya otra ventana abierta (el cartel
// del email, la Guia, el aviso de las notificaciones). Una sola vez por cuenta (el servidor lo anota). Quien llego por
// el enlace de un canal o de un mensaje (de X, por ejemplo) se queda ahi: se creo la cuenta para ver eso (22/12/2026).
// Y a quien vino a saludar (cv-saludo.js) no se le muestra: ya tiene el saludo escrito.
cvTemprano('primer-dia', function () {
  if (window.name === 'cv-ventana') return;
  try { if (sessionStorage.getItem('puente_saludo')) return; } catch { /* sin almacenamiento */ }
  const token = () => { try { return localStorage.getItem('haven_token') || ''; } catch { return ''; } };
  try { if (JSON.parse(atob(token().split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).isGuest === true) return; } catch { return; }
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const api = (p, post) => fetch('/puente/api/primer-dia' + p, { method: post ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token() }, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null));
  // (ni encima de un juego o del Marketplace: quien se registro para eso lo ve al volver a los canales. Por el lugar que
  // ocupan y no por offsetParent, que en una ventana fija es siempre null: hasta el 21/12/2026 salia encima igual)
  const tapado = () => [...document.querySelectorAll('.modal-overlay, .puente-hoja-fondo, #puente-juegos, #puente-mercado')].some((m) => m.getClientRects().length > 0 && getComputedStyle(m).visibility !== 'hidden');
  // (esto corre antes de que el chat abra el enlace y lo saque de la direccion)
  const enlace = (() => { try { return new URLSearchParams(location.search).get('channel') || ''; } catch { return ''; } })();
  let vueltas = 0;
  function probar() {
    const app = window.app;
    if (!app || typeof app.switchChannel !== 'function' || !Array.isArray(app.channels) || !app.channels.length || tapado()) { if (++vueltas < 900) setTimeout(probar, 2000); return; }
    api('').then((d) => {
      if (!d) return;
      if (d.esperar) { if (++vueltas < 900) setTimeout(probar, 15000); return; }
      if (d.nuevo) mostrar(app, d);
    }).catch(() => { /* sin red: la proxima vez que entre */ });
  }
  function mostrar(app, d) {
    const mios = new Map(app.channels.filter((c) => c && !c.is_dm && !c.is_group).map((c) => [String(c.code), c]));
    const seQueda = !!enlace && String(app.currentChannel) === enlace;
    // (quien viene de "Buscar rivales en CV Chat", cv-club.js: ya esta buscando partida, no se le ofrecen otras)
    const rivales = seQueda && (() => { try { return sessionStorage.getItem('puente_rivales') === '1'; } catch { return false; } })();
    const code = seQueda ? null : (d.canales || []).map(String).find((c) => mios.has(c)), canal = code ? mios.get(code) : null;
    if (canal && String(app.currentChannel) !== code) app.switchChannel(code);
    api('/visto', true).catch(() => {});
    const nombre = (app.user && (app.user.displayName || app.user.username)) || '';
    const t = el('div', 'puente-primer-dia');
    t.setAttribute('role', 'status');
    const x = el('button', 'puente-pd-x', '✕'); x.type = 'button'; x.title = L('Cerrar', 'Close'); x.addEventListener('click', () => t.remove());
    t.append(x, el('b', 'puente-pd-titulo', L(`👋 ¡Hola${nombre ? ', ' + nombre : ''}!`, `👋 Hi${nombre ? ', ' + nombre : ''}!`)));
    t.append(el('p', 'puente-pd-texto', rivales ? L('Ya avisamos que buscás con quién jugar. Si alguien se suma, te contesta acá.', "We've told everyone you're looking for someone to play with. If anyone joins in, they'll reply here.")
      : canal ? L(`Te trajimos a #${canal.name}, donde hay gente charlando ahora. Escribí cuando quieras.`, `We brought you to #${canal.name}, where people are chatting right now. Write whenever you like.`) : L('Escribí cuando quieras: acá se charla de todo.', 'Write whenever you like: we talk about everything here.')));
    if (!rivales) t.append(el('p', 'puente-pd-texto', L('¿Jugamos una partida? Armá una mesa y les avisamos a los que quieren jugar.', "Fancy a game? Open a table and we'll tell the people who want to play.")));
    const fila = el('div', 'puente-pd-juegos');
    for (const [id, txt] of [['truco', '🃏 Truco'], ['pool', '🎱 Pool'], ['', L('Ver todos los juegos', 'See all the games')]]) {
      const a = el('a', 'puente-pd-btn' + (id ? '' : ' otro'), txt);
      a.href = '/app?juegos' + (id ? '=' + id : '');
      a.addEventListener('click', () => setTimeout(() => t.remove(), 0));
      fila.appendChild(a);
    }
    if (!rivales) t.appendChild(fila);
    document.body.appendChild(t);
  }
  const css = el('style');
  css.textContent = `
    .puente-primer-dia { position: fixed; z-index: 9000; right: 16px; bottom: 88px; width: min(360px, calc(100vw - 32px)); box-sizing: border-box; padding: 14px 16px 12px; border-radius: 12px; background: #2b2d31; color: #dbdee1; border: 1px solid rgba(255, 255, 255, .06); box-shadow: 0 8px 28px rgba(0, 0, 0, .45); font-size: 14px; line-height: 1.4; }
    .puente-primer-dia .puente-pd-titulo { display: block; margin: 0 28px 6px 0; font-size: 16px; color: #f2f3f5; }
    .puente-primer-dia .puente-pd-texto { margin: 0 0 8px; color: #b5bac1; }
    .puente-primer-dia .puente-pd-x { position: absolute; top: 8px; right: 8px; width: 28px; height: 28px; border: 0; border-radius: 6px; background: transparent; color: #949ba4; font-size: 14px; cursor: pointer; }
    .puente-primer-dia .puente-pd-x:hover { background: rgba(255, 255, 255, .06); color: #dbdee1; }
    .puente-primer-dia .puente-pd-juegos { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 2px; }
    .puente-primer-dia .puente-pd-btn { padding: 7px 12px; border-radius: 8px; background: #5865f2; color: #fff; font-weight: 600; text-decoration: none; }
    .puente-primer-dia .puente-pd-btn.otro { background: #4e5058; }
    @media (max-width: 600px) { .puente-primer-dia { left: 12px; right: 12px; width: auto; bottom: 76px; } }
  `;
  document.head.appendChild(css);
  setTimeout(probar, 4000);
});
