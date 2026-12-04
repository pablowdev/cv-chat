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

// Las fotos de perfil que se pueden mover (GIF, PNG, WebP) Haven las muestra quietas hasta pasar por encima:
// para eso las copiaba a un lienzo del tamaño original y las pasaba a PNG, de a una y con el chat trabado
// (en un celular lento, mas de 2 segundos al abrir). Las de las fotos de perfil, que se ven chiquitas, ahora se
// copian al tamaño en que se ven (hasta 160 px); las demas imagenes, como siempre.
// (puente-fotos-livianas)
cvTemprano('fotos-que-se-mueven', function () {
  const MAX = 160;
  let tries = 0;
  (function esperar() {
    const app = window.app;
    if (!app || typeof app._frozenFrame !== 'function' || typeof app._freezePfpImg !== 'function') { if (++tries < 120) setTimeout(esperar, 500); return; }
    const avatares = new Set();
    const origFreeze = app._freezePfpImg, origFrozen = app._frozenFrame;
    app._freezePfpImg = function (img) {
      try { if (img && !img.dataset.animDone) { const u = img.getAttribute('src') || ''; if (u && !u.startsWith('data:')) avatares.add(u); } } catch { /* sigue */ }
      return origFreeze.apply(this, arguments);
    };
    app._frozenFrame = function (url) {
      if (!avatares.has(url)) return origFrozen.apply(this, arguments);
      if (!this._frozenFrames) this._frozenFrames = new Map();
      const ya = this._frozenFrames.get(url);
      if (ya) return ya;
      const p = new Promise((resolve) => {
        const im = new Image();
        im.decoding = 'async';
        im.onload = async () => {
          try {
            const w = im.naturalWidth || 1, h = im.naturalHeight || 1, k = Math.min(1, MAX / Math.max(w, h));
            const cw = Math.max(1, Math.round(w * k)), chh = Math.max(1, Math.round(h * k));
            const c = document.createElement('canvas'); c.width = cw; c.height = chh;
            const ctx = c.getContext('2d');
            // (achicada fuera del hilo principal cuando el navegador puede)
            let fuente = im;
            if (typeof createImageBitmap === 'function') { try { fuente = await createImageBitmap(im, { resizeWidth: cw, resizeHeight: chh, resizeQuality: 'high' }); } catch { fuente = im; } }
            ctx.drawImage(fuente, 0, 0, cw, chh);
            if (fuente !== im && fuente.close) fuente.close();
            resolve(c.toDataURL('image/png'));
          } catch { resolve(null); }
        };
        im.onerror = () => resolve(null);
        im.src = url;
      });
      this._frozenFrames.set(url, p);
      return p;
    };
  })();
});

// (puente-aviso-eliminar-cuenta) En la ventana de Haven para eliminar la cuenta, que quede claro
// que pasa con los mensajes privados: con "Eliminar todos mis mensajes" se borran tambien de las
// conversaciones de los demas; sin tildarlo, quedan con el nombre "Usuario eliminado".
cvTemprano('aviso-eliminar-cuenta', function () {
  const SIN = 'Tus mensajes se quedan donde están, también en las conversaciones privadas, pero sin tu nombre: van a aparecer como "Usuario eliminado".';
  const CON = 'Se borran todos tus mensajes, también los de las conversaciones privadas: a la otra persona le queda solo lo que escribió ella, con el aviso de que eliminaste tu cuenta.';
  function poner(ov) {
    const tilde = ov.querySelector('#self-delete-scrub');
    if (!tilde) return;
    let nota = ov.querySelector('.puente-eliminar-nota');
    if (!nota) {
      nota = document.createElement('small');
      nota.className = 'settings-hint puente-eliminar-nota';
      nota.style.cssText = 'display:block;margin:0 0 8px;color:#f0b232';
      const pista = ov.querySelector('.self-delete-status');
      if (pista && pista.parentNode) pista.parentNode.insertBefore(nota, pista); else return;
      tilde.addEventListener('change', () => { nota.textContent = tilde.checked ? CON : SIN; });
      // La pista de Haven ("[Usuario eliminado]") queda tapada por esta, que es mas completa
      const vieja = tilde.closest('label') && tilde.closest('label').nextElementSibling;
      if (vieja && vieja.classList.contains('settings-hint') && vieja !== nota) vieja.style.display = 'none';
    }
    nota.textContent = tilde.checked ? CON : SIN;
  }
  function mirar() {
    new MutationObserver((cambios) => {
      for (const c of cambios) for (const n of c.addedNodes) {
        if (n.nodeType === 1 && n.classList && n.classList.contains('self-delete-overlay')) poner(n);
      }
    }).observe(document.body, { childList: true });
  }
  if (document.body) mirar(); else document.addEventListener('DOMContentLoaded', mirar);
});

// (puente-solicitudes) Solicitudes de mensajes y bloqueos (servidor: solicitudes.js).
//  - Lo que es solicitud recibida no aparece en la lista de mensajes directos: arriba se ve
//    "Solicitudes de mensajes (N)", que abre la lista con quien escribe y lo que ayuda a decidir.
//  - Una solicitud no suena ni cuenta como no leida: para Haven esa conversacion esta silenciada
//    (se agrega a haven_muted_channels solo al leerla, nunca se guarda).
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
      if (accion !== 'aceptar' && accion !== 'rechazar') return { error: 'No se puede.' };
      try {
        const r = await fetch('/puente/api/dm/solicitudes/responder', { method: 'POST', cache: 'no-store', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ code, accion }) });
        if (!r.ok) return { error: r.status === 404 ? 'Esa solicitud ya no está.' : 'No se pudo.' };
        await pedir();
        return { ok: true };
      } catch { return { error: 'Sin conexión.' }; }
    },
  };
  const vistas = new Set();        // solicitudes cuyos mensajes ya se destaparon (hasta recargar)

  // ── Silencio solo de lectura: Haven lee la lista de silenciadas en cada mensaje ──
  const CLAVE = 'haven_muted_channels';
  try {
    const leer = Storage.prototype.getItem, guardar = Storage.prototype.setItem;
    Storage.prototype.getItem = function (k) {
      const v = leer.apply(this, arguments);
      if (k !== CLAVE || !silenciadas.size || this !== window.localStorage) return v;
      try { const l = JSON.parse(v || '[]'); if (!Array.isArray(l)) return v; return JSON.stringify([...new Set([...l, ...silenciadas])]); } catch { return v; }
    };
    Storage.prototype.setItem = function (k, v) {
      if (k === CLAVE && silenciadas.size && this === window.localStorage) {
        try { const l = JSON.parse(v); if (Array.isArray(l)) v = JSON.stringify(l.filter(c => !silenciadas.has(c))); } catch { /* como vino */ }
      }
      return guardar.call(this, k, v);
    };
  } catch { /* sin almacenamiento */ }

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
  function senales(s) {
    const x = s.senales || {};
    const partes = [];
    if (x.dias != null) partes.push(x.dias < 1 ? 'Cuenta creada hoy' : x.dias === 1 ? 'Cuenta de 1 día' : x.dias < 60 ? `Cuenta de ${x.dias} días` : `Cuenta de ${Math.round(x.dias / 30)} meses`);
    if (x.discord) partes.push('Discord unido');
    if (x.foro) partes.push('Foro unido');
    partes.push(x.activo ? `Activo ${x.activo} ${x.activo === 1 ? 'día' : 'días'} en el club` : 'Todavía no participó en el club');
    return partes.join(' · ');
  }

  // ── La lista de solicitudes ──
  function cerrarLista() { const c = byId('puente-solicitudes-caja'); if (c) c.remove(); }
  function abrirLista() {
    cerrarLista();
    const fondo = el('div', 'puente-sol-fondo'); fondo.id = 'puente-solicitudes-caja';
    const caja = el('div', 'puente-sol-caja');
    fondo.appendChild(caja);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrarLista(); });
    const cab = el('div', 'puente-sol-cab');
    cab.appendChild(el('div', 'puente-sol-titulo', 'Solicitudes de mensajes'));
    const x = el('button', 'puente-sol-x', '×'); x.type = 'button'; x.title = 'Cerrar'; x.addEventListener('click', cerrarLista);
    cab.appendChild(x);
    caja.appendChild(cab);
    caja.appendChild(el('div', 'puente-sol-nota', 'Gente con la que todavía no hablaste. No te avisan ni suenan hasta que las aceptes, y quien escribe no sabe si las viste.'));
    const lista = pendientes();
    if (!lista.length) caja.appendChild(el('div', 'puente-sol-vacio', 'No tenés solicitudes nuevas.'));
    for (const s of lista) {
      const f = el('div', 'puente-sol-fila');
      const av = el('div', 'puente-sol-av');
      const nombre = (s.de && s.de.nombre) || 'Alguien';
      if (s.de && s.de.avatar) { const i = el('img'); i.src = s.de.avatar; i.alt = ''; av.appendChild(i); } else av.textContent = nombre.charAt(0).toUpperCase();
      const txt = el('div', 'puente-sol-txt');
      txt.appendChild(el('div', 'puente-sol-nombre', nombre));
      txt.appendChild(el('div', 'puente-sol-senales', senales(s)));
      txt.appendChild(el('div', 'puente-sol-cuantos', s.enviados === 1 ? '1 mensaje' : `${s.enviados} mensajes`));
      const ver = el('button', 'puente-sol-btn', 'Ver'); ver.type = 'button';
      ver.addEventListener('click', () => { cerrarLista(); if (window.app) window.app.switchChannel(s.code); });
      f.append(av, txt, ver);
      caja.appendChild(f);
    }
    if (datos.recibidas.some(s => s.estado !== 'pendiente' || s.vencida)) {
      caja.appendChild(el('div', 'puente-sol-pie', 'Las que rechazaste o tienen más de 30 días no se muestran.'));
    }
    document.body.appendChild(fondo);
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
    const texto = `📨 Solicitudes de mensajes`;
    if (fila.dataset.n !== String(n)) {
      fila.textContent = '';
      fila.appendChild(el('span', 'puente-sol-fila-txt', texto));
      fila.appendChild(el('span', 'puente-sol-fila-n', String(n)));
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
        const nombre = (s.de && s.de.nombre) || 'Alguien';
        caja.appendChild(el('div', 'puente-sol-aviso-titulo', s.estado === 'rechazada' ? `Rechazaste la solicitud de ${nombre}` : `${nombre} quiere mandarte un mensaje`));
        caja.appendChild(el('div', 'puente-sol-aviso-txt', senales(s)));
        caja.appendChild(el('div', 'puente-sol-aviso-txt', 'No sabe si lo viste. Los links y las fotos se activan cuando aceptes; contestarle también acepta.'));
        const bts = el('div', 'puente-sol-aviso-bts');
        const b = (t, cls, fn) => { const x = el('button', 'puente-sol-btn ' + cls, t); x.type = 'button'; x.addEventListener('click', () => { x.disabled = true; fn(); }); bts.appendChild(x); };
        if (!vistas.has(code)) b('Mostrar los mensajes', '', () => { vistas.add(code); pintarConversacion(); });
        b('Aceptar', 'puente-sol-si', () => responder(code, 'aceptar'));
        if (s.estado !== 'rechazada') b('Rechazar', '', () => responder(code, 'rechazar'));
        if (s.de && !bloqueado(s.de.id)) b('Bloquear', 'puente-sol-no', () => responder(code, 'bloquear'));
        caja.appendChild(bts);
      } else if (e) {
        caja.classList.add('puente-sol-aviso-chico');
        caja.appendChild(el('div', 'puente-sol-aviso-txt', `Solicitud enviada: ${e.nombre || 'esta persona'} la ve en sus solicitudes, sin aviso. Hasta que la acepte podés mandar ${e.max || datos.max} mensajes en total.`));
      } else if (m) {
        caja.classList.add('puente-sol-aviso-chico');
        caja.appendChild(el('div', 'puente-sol-aviso-txt', `🛒 Por tu publicación: ${m.detalle || 'en el Marketplace'}`));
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
    const texto = si ? '✅ Desbloquear' : '🚫 Bloquear';
    if (!btn) {
      btn = el('button', 'profile-popup-action-btn puente-bloquear-btn'); btn.type = 'button';
      btn.addEventListener('click', async () => {
        const ya = bloqueado(btn.dataset.uid);
        if (!ya && !(await cvConfirmar('¿Bloquear a esta persona? No te va a poder mandar mensajes privados. Lo podés deshacer cuando quieras.', { danger: true, confirmLabel: 'Bloquear' }))) return;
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
      borrar.parentNode.insertBefore(sec, borrar);
    }
    const firma = JSON.stringify(datos.bloqueados);
    if (sec.dataset.firma === firma) return;
    sec.dataset.firma = firma;
    sec.textContent = '';
    const t = el('h5', 'settings-section-title'); t.appendChild(el('span', '', 'Personas bloqueadas')); sec.appendChild(t);
    sec.appendChild(el('p', 'settings-hint', datos.bloqueados.length ? 'No te pueden mandar mensajes privados ni te llegan avisos por lo que escriben.' : 'No bloqueaste a nadie. Se bloquea desde la tarjeta de perfil o desde una solicitud de mensaje.'));
    for (const b of datos.bloqueados) {
      const f = el('div', 'puente-bloq-fila');
      f.appendChild(el('span', 'puente-bloq-nombre', b.nombre));
      const x = el('button', 'btn-sm', 'Desbloquear'); x.type = 'button';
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
    + '.puente-sol-fila-lista{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:4px .5rem 6px;padding:.5rem .625rem;border-radius:.375rem;background:#232428;color:#dbdee1;font-size:.875rem;font-weight:600;cursor:pointer}'
    + '.puente-sol-fila-lista:hover{background:#2e3035}'
    + '.puente-sol-fila-n{background:#da373c;color:#fff;border-radius:10px;padding:0 7px;font-size:.75rem;line-height:1.25rem;min-width:1.25rem;text-align:center}'
    + '.puente-sol-fondo{position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px}'
    + '.puente-sol-caja{background:#1e1f22;color:#dbdee1;border-radius:10px;width:min(440px,100%);max-height:85vh;overflow:auto;padding:16px;box-shadow:0 8px 30px rgba(0,0,0,.5)}'
    + '.puente-sol-cab{display:flex;align-items:center;justify-content:space-between}'
    + '.puente-sol-titulo{font-size:1.05rem;font-weight:700}'
    + '.puente-sol-x{background:none;border:0;color:#b5bac1;font-size:1.5rem;cursor:pointer;min-width:2.5rem;min-height:2.5rem}'
    + '.puente-sol-nota,.puente-sol-pie{color:#949ba4;font-size:.8125rem;margin:6px 0 12px}'
    + '.puente-sol-pie{margin:12px 0 0}'
    + '.puente-sol-vacio{color:#949ba4;padding:16px 0;text-align:center}'
    + '.puente-sol-fila{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #2b2d31}'
    + '.puente-sol-av{flex:0 0 40px;width:40px;height:40px;border-radius:50%;background:#5865f2;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;overflow:hidden}'
    + '.puente-sol-av img{width:100%;height:100%;object-fit:cover}'
    + '.puente-sol-txt{flex:1 1 auto;min-width:0}'
    + '.puente-sol-nombre{font-weight:600}'
    + '.puente-sol-senales,.puente-sol-cuantos{color:#949ba4;font-size:.8125rem}'
    + '.puente-sol-btn{background:#2b2d31;color:#dbdee1;border:1px solid #3f4147;border-radius:4px;padding:6px 12px;font-size:.8125rem;cursor:pointer;min-height:2.25rem}'
    + '.puente-sol-btn:hover{background:#35373c}.puente-sol-btn:disabled{opacity:.6}'
    + '.puente-sol-btn.puente-sol-si{background:#248046;border-color:#248046;color:#fff}'
    + '.puente-sol-btn.puente-sol-no{color:#f23f43}'
    + '.puente-sol-aviso{margin:12px 16px;padding:12px 14px;border-radius:8px;background:#232428;border:1px solid #3f4147;color:#dbdee1}'
    + '.puente-sol-aviso.puente-sol-aviso-chico{padding:8px 12px;border-left:3px solid #5865f2}'
    + '.puente-sol-aviso-titulo{font-weight:700;margin-bottom:4px}'
    + '.puente-sol-aviso-txt{color:#b5bac1;font-size:.8125rem;margin-top:2px}'
    + '.puente-sol-aviso-bts{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}'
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
// (app._decryptMessages), cifra y manda con send-message como el panel flotante de Haven. Solo las conversaciones 1 a
// 1. Las solicitudes recibidas pendientes salen marcadas (solicitud: true) y se aceptan o rechazan desde aca; las
// rechazadas o vencidas no salen. Las conversaciones sin ningun mensaje tampoco (como en la lista del chat): el
// hotel escribe el primero con mandarA, que recien ahi abre la conversacion (y el servidor decide si es una
// solicitud, solicitudes.js). Todo sale como texto: el hotel lo pone con textContent.
// Si falta la clave de la otra persona o cambio, no manda en texto plano: pide hacerlo desde el chat.
cvTemprano('privados-hotel', function () {
  let intentos = 0;
  const app = () => window.app;
  const yo = () => { const a = app(); return a && a.user ? a.user.id : null; };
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
  const nombre = (c) => String(c.dm_target.displayName || c.dm_target.display_name || c.dm_target.username || 'Alguien');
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
    if (/^e2e-img:/i.test(s) || /^\/uploads\/\S+\.(png|jpe?g|gif|webp|svg)$/i.test(s)) return '[imagen]';
    if (/^e2e-file:/.test(s)) {
      try { const f = JSON.parse(s.slice(9)); const n = String(f.name || ''); return /^voice[-_]|\.(webm|ogg)$/i.test(n) ? '[mensaje de voz]' : '[archivo: ' + (n || 'archivo').slice(0, 60) + ']'; } catch { return '[archivo]'; }
    }
    if (/^\/uploads\//.test(s)) return '[archivo]';
    if (!s && m && m.poll_data) return '[encuesta]';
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
    if (!a || !ch) return { error: 'No se encontró la conversación.' };
    if (!contenido) return { error: 'Escribí algo.' };
    if (contenido.length > 1000) return { error: 'Es muy largo (hasta 1000 letras).' };
    if (!(await conectado())) return { error: 'Sin conexión.' };
    // La clave de la otra persona: si no esta o cambio, no sale en texto plano (eso se decide en el chat)
    let partner = a._getE2EPartnerFor ? a._getE2EPartnerFor(ch.code) : null;
    if (!partner && a.e2e && a.e2e.ready) {
      try { const jwk = await a.e2e.requestPartnerKey(a.socket, ch.dm_target.id); if (jwk) { a._dmPublicKeys[ch.dm_target.id] = jwk; partner = a._getE2EPartnerFor(ch.code); } } catch { /* sin clave */ }
    }
    if (!partner || typeof a._e2eEncryptText !== 'function') return { error: 'No se puede cifrar este mensaje desde acá. Mandalo desde el chat.' };
    if (a._e2ePinCheck && a._e2ePinCheck(ch.dm_target.id, partner.publicKeyJwk) === 'changed') return { error: 'La clave de ' + nombre(ch) + ' cambió. Revisalo en el chat antes de mandar.' };
    let cifrado;
    try { cifrado = await a._e2eEncryptText(partner, contenido); } catch { return { error: 'No se pudo cifrar el mensaje.' }; }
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
      const mal = (e) => fin({ error: typeof e === 'string' && e.length < 200 ? e : 'No se pudo mandar.' });
      s.on('new-message', on); s.on('error-msg', mal);
      t = setTimeout(() => fin({ error: 'No hubo respuesta: fijate en el chat si salió.' }), 10000);
      s.emit('send-message', { code: ch.code, content: cifrado, encrypted: true });
    });
  }
  // con(u): la conversacion con esa persona (la abre si no existe). con(u, { crear: false }): { id: null } si no existe
  async function con(u, op) {
    const a = app(), id = Number(u);
    if (!a || !Number.isInteger(id) || id <= 0 || id === yo()) return { error: 'No se puede.' };
    const ya = todas().find((c) => c.dm_target.id === id);
    if (ya) return { id: ya.code };
    if (op && op.crear === false) return { id: null };
    if (!(await conectado())) return { error: 'Sin conexión.' };
    return new Promise((res) => {
      const s = a.socket; let t = null, vuelta = null;
      // (el chat, al abrirse una conversacion, la pone en pantalla: esta no, se escribe desde el hotel)
      const antes = a._openDMPiP;
      const callada = function (code) { const c = (this.channels || []).find((x) => x && x.code === code); if (c && c.dm_target && c.dm_target.id === id) return; return antes.apply(this, arguments); };
      if (typeof antes === 'function') a._openDMPiP = callada;
      const fin = (r) => { s.off('dm-opened', on); clearTimeout(t); clearInterval(vuelta); setTimeout(() => { if (a._openDMPiP === callada) a._openDMPiP = antes; }, 1500); res(r); };
      const buscar = () => { const c = todas().find((x) => x.dm_target.id === id); if (c) fin({ id: c.code }); };
      const on = () => setTimeout(buscar, 300);
      s.on('dm-opened', on);
      vuelta = setInterval(buscar, 500);
      t = setTimeout(() => { const c = todas().find((x) => x.dm_target.id === id); fin(c ? { id: c.code } : { error: 'No se pudo abrir la conversación.' }); }, 8000);
      s.emit('start-dm', { targetUserId: id });
    });
  }
  // El primer mensaje a alguien: recien ahi se abre la conversacion (si no sale, queda fuera de la lista)
  async function mandarA(u, txt) {
    const id = Number(u), contenido = String(txt == null ? '' : txt).trim();
    if (!Number.isInteger(id) || id <= 0 || id === yo()) return { error: 'No se puede.' };
    if (!contenido) return { error: 'Escribí algo.' };
    if (contenido.length > 1000) return { error: 'Es muy largo (hasta 1000 letras).' };
    try { if (sol() && sol().bloqueados && sol().bloqueados().includes(id)) return { error: 'Bloqueaste a esta persona. Para escribirle, desbloqueala desde su perfil en el chat.' }; } catch { /* sigue */ }
    const ya = todas().find((c) => c.dm_target.id === id);
    const c = ya ? { id: ya.code } : await con(id);
    if (!c || !c.id) return { error: (c && c.error) || 'No se pudo abrir la conversación.' };
    const r = await mandar(c.id, contenido);
    if (r.error) { if (!ya || vacios.has(c.id)) { vacios.add(c.id); avisar({ tipo: 'lista' }); } return r; }
    return { ok: true, id: c.id, mensaje: r.mensaje };
  }
  async function responder(code, accion) {
    if (!solicitud(String(code))) return { error: 'Esa solicitud ya no está.' };
    if (!sol() || typeof sol().responder !== 'function') return { error: 'No se pudo.' };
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
// del email, la Guia, el aviso de las notificaciones). Una sola vez por cuenta (el servidor lo anota).
cvTemprano('primer-dia', function () {
  if (window.name === 'cv-ventana') return;
  const token = () => { try { return localStorage.getItem('haven_token') || ''; } catch { return ''; } };
  try { if (JSON.parse(atob(token().split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).isGuest === true) return; } catch { return; }
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const api = (p, post) => fetch('/puente/api/primer-dia' + p, { method: post ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token() }, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null));
  const tapado = () => [...document.querySelectorAll('.modal-overlay, .puente-hoja-fondo')].some((m) => m.offsetParent !== null && getComputedStyle(m).display !== 'none');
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
    const code = (d.canales || []).map(String).find((c) => mios.has(c)), canal = code ? mios.get(code) : null;
    if (canal && String(app.currentChannel) !== code) app.switchChannel(code);
    api('/visto', true).catch(() => {});
    const nombre = (app.user && (app.user.displayName || app.user.username)) || '';
    const t = el('div', 'puente-primer-dia');
    t.setAttribute('role', 'status');
    const x = el('button', 'puente-pd-x', '✕'); x.type = 'button'; x.title = 'Cerrar'; x.addEventListener('click', () => t.remove());
    t.append(x, el('b', 'puente-pd-titulo', `👋 ¡Hola${nombre ? ', ' + nombre : ''}!`));
    t.append(el('p', 'puente-pd-texto', canal ? `Te trajimos a #${canal.name}, donde hay gente charlando ahora. Escribí cuando quieras.` : 'Escribí cuando quieras: acá se charla de todo.'));
    t.append(el('p', 'puente-pd-texto', '¿Jugamos una partida? Armá una mesa y les avisamos a los que quieren jugar.'));
    const fila = el('div', 'puente-pd-juegos');
    for (const [id, txt] of [['truco', '🃏 Truco'], ['pool', '🎱 Pool'], ['', 'Ver todos los juegos']]) {
      const a = el('a', 'puente-pd-btn' + (id ? '' : ' otro'), txt);
      a.href = '/app?juegos' + (id ? '=' + id : '');
      a.addEventListener('click', () => setTimeout(() => t.remove(), 0));
      fila.appendChild(a);
    }
    t.appendChild(fila);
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
