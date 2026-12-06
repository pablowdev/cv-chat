// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Proponer emojis y stickers (propuestas.js): un boton "Proponer" en el selector de emojis (el del
// puente en la PC, #puente-rp, y el de Haven en el celular, #emoji-picker), con una ventanita para
// elegir la imagen, el tipo y el nombre. La propuesta se vota en #que-paso con 👍 o 👎 y la aprueba
// un admin desde Admin → Propuestas (window.puentePropuestas.admin, lo llama esa pagina).
cvTemprano('proponer-emojis', function () {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; return n; };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const toast = (t, tipo) => { const app = window.app; if (app && app._showToast) app._showToast(t, tipo || 'info'); };
  async function api(url, body) {
    const r = await fetch(url, body
      ? { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { headers: { Authorization: 'Bearer ' + token() } });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error((d && d.error) || (r.status === 413 ? 'La imagen es muy pesada.' : 'No se pudo. Probá de nuevo.'));
    return d;
  }
  const MAX = { emoji: 30, sticker: 40 };
  // Nombre como en Haven: [a-z0-9_-], sin tildes
  const sanear = (t, tipo) => String(t || '').replace(/\.[a-z0-9]{2,5}$/i, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[\s.]+/g, '_').replace(/[^a-z0-9_-]/g, '').replace(/_+/g, '_').replace(/^[_-]+|[_-]+$/g, '').slice(0, MAX[tipo] || 30);
  const kb = (n) => Math.ceil(n / 1024);

  // ── La ventanita ──
  let abierta = null;
  function cerrar() {
    if (!abierta) return;
    abierta.remove(); abierta = null;
    document.removeEventListener('keydown', onKey, true);
  }
  function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); cerrar(); } }

  function abrir(tipoInicial) {
    cerrar();
    let tipo = tipoInicial === 'sticker' ? 'sticker' : 'emoji';
    let imagen = null, bytes = 0, nombreTocado = false, estado = null, mandando = false;
    const fondo = el('div', 'puente-prop-fondo');
    fondo.id = 'puente-prop';
    const caja = el('div', 'puente-prop-caja');
    caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-modal', 'true');
    fondo.appendChild(caja);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(); });
    caja.addEventListener('click', (e) => e.stopPropagation());

    const titulo = el('div', 'puente-prop-titulo');
    const x = el('button', 'puente-prop-x'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar');
    x.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z"/></svg>';
    x.addEventListener('click', cerrar);
    const cab = el('div', 'puente-prop-cab'); cab.append(titulo, x);

    const modos = el('div', 'puente-prop-modos');
    const bModo = (t, label) => { const b = el('button', 'puente-prop-modo', label); b.type = 'button'; b.dataset.t = t; b.addEventListener('click', () => { tipo = t; pintar(); }); modos.appendChild(b); return b; };
    bModo('emoji', 'Emoji'); bModo('sticker', 'Sticker');

    const estadoBox = el('div', 'puente-prop-estado', 'Fijándome si podés proponer…');

    const zona = el('div', 'puente-prop-zona');
    const vista = el('div', 'puente-prop-vista');
    const img = el('img'); img.alt = ''; img.hidden = true;
    const vacio = el('span', 'puente-prop-vacio', 'Sin imagen');
    vista.append(img, vacio);
    const elegir = el('button', 'puente-prop-elegir', 'Elegí la imagen'); elegir.type = 'button';
    const archivo = el('input'); archivo.type = 'file'; archivo.accept = 'image/png,image/gif,image/webp,image/jpeg'; archivo.hidden = true;
    elegir.addEventListener('click', () => archivo.click());
    const info = el('div', 'puente-prop-info');
    const lado = el('div', 'puente-prop-lado'); lado.append(elegir, info);
    zona.append(vista, lado, archivo);

    const etiqueta = el('label', 'puente-prop-label', 'Nombre');
    const fila = el('div', 'puente-prop-nombre');
    const pre = el('span', 'puente-prop-dos', ':'), post = el('span', 'puente-prop-dos', ':');
    const nombre = el('input'); nombre.type = 'text'; nombre.autocomplete = 'off'; nombre.spellcheck = false; nombre.setAttribute('autocapitalize', 'off');
    fila.append(pre, nombre, post);
    nombre.addEventListener('input', () => {
      nombreTocado = true;
      const s = nombre.value.toLowerCase().replace(/\s/g, '_').replace(/[^a-z0-9_-]/g, '').slice(0, MAX[tipo]);
      if (s !== nombre.value) nombre.value = s;
      error.textContent = '';
    });
    const ayuda = el('div', 'puente-prop-ayuda', 'Se vota en #que-paso con 👍 o 👎. Si a la gente le gusta, un admin la aprueba.');
    const error = el('div', 'puente-prop-error');
    const pie = el('div', 'puente-prop-pie');
    const cancelar = el('button', 'puente-prop-btn', 'Cancelar'); cancelar.type = 'button'; cancelar.addEventListener('click', cerrar);
    const mandar = el('button', 'puente-prop-btn puente-prop-azul', 'Mandar propuesta'); mandar.type = 'button';
    pie.append(cancelar, mandar);

    caja.append(cab, modos, estadoBox, zona, etiqueta, fila, ayuda, error, pie);

    const limite = () => (estado ? (tipo === 'sticker' ? estado.stickerKb : estado.emojiKb) : (tipo === 'sticker' ? 512 : 256));
    function pintar() {
      titulo.textContent = tipo === 'sticker' ? 'Proponé un sticker' : 'Proponé un emoji';
      modos.querySelectorAll('.puente-prop-modo').forEach(b => b.classList.toggle('actual', b.dataset.t === tipo));
      vista.classList.toggle('sticker', tipo === 'sticker');
      pre.hidden = post.hidden = tipo === 'sticker';
      nombre.maxLength = MAX[tipo];
      nombre.placeholder = tipo === 'sticker' ? 'nombre-del-sticker' : 'nombre_del_emoji';
      if (nombre.value.length > MAX[tipo]) nombre.value = nombre.value.slice(0, MAX[tipo]);
      let t = 'PNG, GIF, WebP o JPG, hasta ' + limite() + ' KB.';
      if (imagen) t = kb(bytes) + ' KB' + (bytes > limite() * 1024 ? ' · pesa más de ' + limite() + ' KB' : ' · ' + t);
      info.textContent = t;
      info.classList.toggle('mal', !!imagen && bytes > limite() * 1024);
      mandar.disabled = mandando || !estado || !estado.puede;
      error.textContent = '';
    }
    archivo.addEventListener('change', () => {
      const f = archivo.files && archivo.files[0];
      archivo.value = '';
      if (!f) return;
      if (!/^image\/(png|gif|webp|jpeg)$/.test(f.type)) { error.textContent = 'La imagen tiene que ser PNG, GIF, WebP o JPG.'; return; }
      if (f.size > 4 * 1024 * 1024) { error.textContent = 'Esa imagen es muy pesada.'; return; }
      const lector = new FileReader();
      lector.onload = () => {
        imagen = String(lector.result || ''); bytes = f.size;
        img.src = imagen; img.hidden = false; vacio.hidden = true;
        if (!nombreTocado || !nombre.value) nombre.value = sanear(f.name, tipo);
        pintar();
      };
      lector.onerror = () => { error.textContent = 'No pude leer la imagen.'; };
      lector.readAsDataURL(f);
    });
    mandar.addEventListener('click', async () => {
      if (mandando) return;
      if (!imagen) { error.textContent = 'Elegí la imagen.'; return; }
      if (bytes > limite() * 1024) { error.textContent = 'La imagen pesa ' + kb(bytes) + ' KB: el máximo es ' + limite() + ' KB.'; return; }
      const n = nombre.value.trim();
      if (n.length < 2) { error.textContent = 'Poné un nombre (al menos 2 letras).'; nombre.focus(); return; }
      mandando = true; mandar.disabled = true; mandar.textContent = 'Mandando…';
      try {
        await api('/puente/api/propuestas/proponer', { tipo, nombre: n, imagen });
        cerrar();
        toast('¡Listo! Tu propuesta ya está en #que-paso para que la voten.', 'success');
      } catch (e) {
        mandando = false; mandar.textContent = 'Mandar propuesta'; mandar.disabled = false;
        error.textContent = e.message;
      }
    });

    pintar();
    document.body.appendChild(fondo);
    abierta = fondo;
    document.addEventListener('keydown', onKey, true);
    api('/puente/api/propuestas/estado').then(d => {
      if (abierta !== fondo) return;
      estado = d;
      estadoBox.textContent = d.puede ? (d.pendientes ? 'Tenés ' + d.pendientes + ' de ' + d.maxPendientes + ' propuestas esperando.' : '') : d.motivo;
      estadoBox.classList.toggle('mal', !d.puede);
      estadoBox.hidden = !estadoBox.textContent;
      pintar();
    }).catch(e => { if (abierta === fondo) { estadoBox.textContent = e.message; estadoBox.classList.add('mal'); } });
  }

  // ── El boton en los selectores ──
  function boton(tipoDe) {
    const b = el('button', 'puente-prop-abrir', '＋ Proponer');
    b.type = 'button';
    b.title = 'Proponé un emoji o un sticker para el club';
    b.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); abrir(tipoDe()); });
    return b;
  }
  function decorar() {
    if (!token()) return;
    // El del puente (PC): solo el de escribir, no el de reaccionar
    const rp = document.getElementById('puente-rp');
    if (rp && !rp.querySelector('.puente-prop-abrir')) {
      const head = rp.querySelector('.puente-rp-head');
      const input = rp.querySelector('.puente-rp-search input');
      if (head && input && input.placeholder !== 'Buscá la reacción perfecta') {
        const b = boton(() => {
          const m = rp.querySelector('.puente-rp-modo.actual');
          return m && m.textContent === 'Stickers' ? 'sticker' : 'emoji';
        });
        // en la fila de Stickers / Emoji, a la derecha (no suma alto); si no hay stickers, abajo del buscador
        const modos = rp.querySelector('.puente-rp-modos');
        if (modos) { b.classList.add('en-fila'); modos.appendChild(b); }
        else { head.classList.add('puente-prop-con'); head.appendChild(b); }
      }
    }
    // El de Haven (celular)
    const hp = document.getElementById('emoji-picker');
    if (hp && hp.style.display === 'flex' && !hp.querySelector('.puente-prop-abrir')) {
      const row = hp.querySelector(':scope > .emoji-section-row');
      const b = boton(() => {
        const g = hp.querySelector('.sticker-grid');
        return g && g.offsetParent !== null ? 'sticker' : 'emoji';
      });
      if (row) { b.classList.add('en-fila'); row.appendChild(b); } else hp.appendChild(b);
    }
  }
  const luego = () => { setTimeout(decorar, 60); setTimeout(decorar, 300); };
  document.addEventListener('click', luego, true);
  document.addEventListener('input', (e) => { if (e.target instanceof Element && e.target.closest('#puente-rp, #emoji-picker')) luego(); }, true);
  (function esperar(n) {
    if (!document.body) { if (n < 100) setTimeout(() => esperar(n + 1), 200); return; }
    new MutationObserver(() => { if (document.getElementById('puente-rp') || document.getElementById('emoji-picker')) decorar(); }).observe(document.body, { childList: true });
  })(0);

  // ── Admin → Propuestas ──
  const fecha = (ms) => new Date(ms).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' });
  const ESTADOS = { pendiente: 'Esperando', aprobada: 'Aprobada', rechazada: 'Rechazada' };
  let ver = 'pendientes';
  function admin(box) {
    if (!box) return;
    box.textContent = '';
    const barra = el('div', 'pe-barra');
    barra.appendChild(el('div', 'pm-sub', 'Propuestas de emojis y stickers'));
    const filtros = el('div', 'pe-rangos');
    for (const [k, label] of [['pendientes', 'Esperando'], ['todas', 'Todas']]) {
      const b = el('button', 'pe-rango' + (ver === k ? ' actual' : ''), label); b.type = 'button';
      b.addEventListener('click', () => { ver = k; admin(box); });
      filtros.appendChild(b);
    }
    const act = el('button', 'pe-rango', 'Actualizar'); act.type = 'button'; act.addEventListener('click', () => admin(box));
    filtros.appendChild(act);
    barra.appendChild(filtros);
    const cuerpo = el('div', 'ppz-lista');
    cuerpo.appendChild(el('div', 'pm-sin', 'Cargando…'));
    box.append(barra, cuerpo);
    api('/puente/api/propuestas/admin' + (ver === 'todas' ? '?ver=todas' : '')).then(d => {
      cuerpo.textContent = '';
      const l = (d && d.propuestas) || [];
      if (!l.length) { cuerpo.appendChild(el('div', 'pm-sin', ver === 'todas' ? 'Todavía no hay propuestas.' : 'No hay propuestas esperando.')); return; }
      for (const p of l) cuerpo.appendChild(tarjeta(p, d.votosMin || 5, () => admin(box)));
    }).catch(e => { cuerpo.textContent = ''; cuerpo.appendChild(el('div', 'pm-sin', e.message)); });
  }
  function tarjeta(p, votosMin, recargar) {
    const t = el('div', 'ppz-item' + (p.lista ? ' lista' : '') + ' ppz-' + p.estado);
    const fig = el('div', 'ppz-img' + (p.tipo === 'sticker' ? ' sticker' : ''));
    if (p.imagen) { const i = el('img'); i.src = p.imagen; i.alt = p.nombre; i.loading = 'lazy'; fig.appendChild(i); } else fig.appendChild(el('span', '', p.tipo === 'sticker' ? '🖼️' : '🙂'));
    const datos = el('div', 'ppz-datos');
    const top = el('div', 'ppz-top');
    top.append(el('span', 'ppz-nombre', p.tipo === 'sticker' ? p.nombre : ':' + p.nombre + ':'), el('span', 'ppz-chip', p.tipo === 'sticker' ? 'Sticker' : 'Emoji'));
    if (p.estado !== 'pendiente') top.appendChild(el('span', 'ppz-chip ppz-chip-' + p.estado, ESTADOS[p.estado] || p.estado));
    else if (p.lista) top.appendChild(el('span', 'ppz-chip ppz-chip-lista', 'Lista para aprobar'));
    else if (!p.enPlazo) top.appendChild(el('span', 'ppz-chip', 'Votación cerrada'));
    datos.appendChild(top);
    datos.appendChild(el('div', 'ppz-meta', 'De ' + p.quien.nombre + (p.quien.usuario ? ' (@' + p.quien.usuario + ')' : '') + ' · ' + fecha(p.creado)));
    datos.appendChild(el('div', 'ppz-votos', '👍 ' + p.si + '   👎 ' + p.no + (p.estado === 'pendiente' && !p.lista ? '   (hacen falta ' + votosMin + ' 👍 y más 👍 que 👎)' : '')));
    if (p.motivo) datos.appendChild(el('div', 'ppz-meta', 'Motivo: ' + p.motivo));
    if (p.estado === 'pendiente') {
      const ops = el('div', 'ppz-ops');
      const err = el('div', 'puente-prop-error');
      const aprobar = el('button', 'puente-prop-btn puente-prop-azul', 'Aprobar'); aprobar.type = 'button';
      const rechazar = el('button', 'puente-prop-btn puente-prop-rojo', 'Rechazar'); rechazar.type = 'button';
      aprobar.addEventListener('click', async () => {
        if (!p.lista && !(await cvConfirmar('Todavía no llegó a ' + votosMin + ' 👍 (o tiene más 👎). ¿La aprobás igual?'))) return;
        aprobar.disabled = rechazar.disabled = true; err.textContent = '';
        api('/puente/api/propuestas/aprobar', { id: p.id }).then(() => { toast('Aprobada: ' + p.nombre, 'success'); recargar(); })
          .catch(e => { err.textContent = e.message; aprobar.disabled = rechazar.disabled = false; });
      });
      // El motivo, ahi mismo (sin ventanas del navegador)
      const motivoBox = el('div', 'ppz-motivo'); motivoBox.hidden = true;
      const motivo = el('textarea'); motivo.rows = 2; motivo.maxLength = 300; motivo.placeholder = 'Motivo (opcional): se lo contamos a quien la propuso';
      const confirmar = el('button', 'puente-prop-btn puente-prop-rojo', 'Rechazar propuesta'); confirmar.type = 'button';
      const volver = el('button', 'puente-prop-btn', 'Cancelar'); volver.type = 'button';
      const filaM = el('div', 'ppz-ops'); filaM.append(volver, confirmar);
      motivoBox.append(motivo, filaM);
      rechazar.addEventListener('click', () => { ops.hidden = true; motivoBox.hidden = false; motivo.focus(); });
      volver.addEventListener('click', () => { ops.hidden = false; motivoBox.hidden = true; });
      confirmar.addEventListener('click', () => {
        confirmar.disabled = true; err.textContent = '';
        api('/puente/api/propuestas/rechazar', { id: p.id, motivo: motivo.value }).then(() => { toast('Rechazada: ' + p.nombre, 'info'); recargar(); })
          .catch(e => { err.textContent = e.message; confirmar.disabled = false; });
      });
      ops.append(aprobar, rechazar);
      datos.append(ops, motivoBox, err);
    }
    t.append(fig, datos);
    return t;
  }
  window.puentePropuestas = { abrir, admin };
});

// "Poné una contraseña" (clave.js): las cuentas que se crearon con Discord o con el foro tienen una
// contraseña al azar que nunca supieron, y el "Cambiar contraseña" de Haven pide la actual. En
// Ajustes -> Contraseña, a esas se les saca el campo de la actual y la nueva se pone con un codigo que
// llega a su email confirmado. El boton se ataja antes que Haven (en la captura); con la contraseña
// puesta queda todo como era. Haven y "Mi cuenta" (textosCuenta) vuelven a poner sus textos al abrir:
// se mira el boton y la ventana, y se vuelve a acomodar
cvTemprano('pone-contrasena', function () {
  if (window.__puenteSinClave) return;
  window.__puenteSinClave = true;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const usuario = () => { try { return (JSON.parse(localStorage.getItem('haven_user') || 'null') || {}).username || ''; } catch { return ''; } };
  const BOTON = 'Poné una contraseña', BOTON_HAVEN = 'Cambiar contraseña';
  let estado = null, pidiendo = null, ultimo = 0, enviando = false, botonVisto = null;

  function api(p, body) {
    const h = { Authorization: 'Bearer ' + token() };
    const opts = body === undefined ? { headers: h } : { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, h), body: JSON.stringify(body) };
    return fetch('/puente/api/clave/' + p, opts).then(r => r.json().catch(() => ({})).then(d => ({ ok: r.ok, status: r.status, d: d || {} })))
      .catch(() => ({ ok: false, status: 0, d: { error: 'No hay conexión. Probá de nuevo.' } }));
  }
  // El estado, como mucho una vez por minuto (o ya, si se pide)
  function cargar(ya) {
    if (!token()) return Promise.resolve(null);
    if (pidiendo) return pidiendo;
    if (!ya && Date.now() - ultimo < 60000) return Promise.resolve(estado);
    pidiendo = api('estado').then(r => { pidiendo = null; ultimo = Date.now(); if (r.ok) estado = r.d; return estado; });
    return pidiendo;
  }
  function decir(t, tipo) {
    const s = $('password-status');
    if (!s) return;
    s.textContent = t || '';
    s.className = 'settings-hint' + (tipo ? ' ' + tipo : '');
  }
  function zona() {
    let z = $('puente-sinclave-zona');
    if (!z) {
      const btn = $('change-password-btn');
      if (!btn) return null;
      z = el('div'); z.id = 'puente-sinclave-zona'; z.style.marginTop = '8px';
      btn.insertAdjacentElement('afterend', z);
    }
    z.textContent = '';
    return z;
  }

  // Pone o saca lo de "sin contraseña" segun el estado
  function aplicar() {
    const btn = $('change-password-btn'), cur = $('current-password');
    if (!btn || !cur) return;
    if (botonVisto !== btn) { botonVisto = btn; new MutationObserver(aplicar).observe(btn, { childList: true, characterData: true, subtree: true }); }
    const grupo = cur.closest('.form-group') || cur;
    if (estado && estado.sinClave) {
      if (grupo.style.display !== 'none') { grupo.style.display = 'none'; grupo.dataset.puenteSinClave = '1'; }
      if (btn.textContent !== BOTON) btn.textContent = BOTON;
      if (!$('puente-sinclave-hint')) {
        const hint = el('small', 'settings-hint', `Tu cuenta se creó con ${estado.via === 'foro' ? 'el foro' : 'Discord'}: todavía no tiene contraseña.`);
        hint.id = 'puente-sinclave-hint'; hint.style.display = 'block'; hint.style.marginBottom = '6px';
        const form = btn.closest('.password-change-form') || btn.parentElement;
        form.insertBefore(hint, form.firstChild);
      }
    } else {
      if (grupo.dataset.puenteSinClave) { grupo.style.display = ''; delete grupo.dataset.puenteSinClave; }
      if (btn.textContent === BOTON) btn.textContent = BOTON_HAVEN;
      const hint = $('puente-sinclave-hint'); if (hint) hint.remove();
      const z = $('puente-sinclave-zona'); if (z) z.remove();
    }
  }

  function validar() {
    const np = ($('new-password') || {}).value || '', conf = ($('confirm-password') || {}).value || '';
    if (!np) return 'Escribí la contraseña nueva.';
    if (np.length < 8) return 'La contraseña tiene que tener 8 caracteres o más.';
    if (np.length > 128) return 'La contraseña puede tener hasta 128 caracteres.';
    if (np !== conf) return 'Las dos contraseñas no coinciden.';
    const u = usuario();
    if (u && np.toLowerCase().includes(u.toLowerCase())) return 'La contraseña no puede tener tu nombre de usuario adentro.';
    return null;
  }
  async function mandar() {
    const problema = validar();
    if (problema) return decir(problema, 'error');
    if (enviando) return;
    enviando = true;
    const btn = $('change-password-btn'); if (btn) btn.disabled = true;
    decir('Mandando el código…');
    const r = await api('codigo', {});
    enviando = false; if (btn) btn.disabled = false;
    if (!r.ok) {
      if (r.status === 409) { estado = Object.assign({}, estado, { sinClave: false }); aplicar(); cargar(true).then(aplicar); }
      decir(r.d.error || 'No se pudo. Probá de nuevo.', 'error');
      if (r.d.sinEmail && window.puenteEmail) {
        const z = zona();
        if (z) { const b = el('button', 'btn-sm btn-full', 'Agregar mi email'); b.type = 'button'; b.addEventListener('click', () => window.puenteEmail.open()); z.appendChild(b); }
      }
      return;
    }
    decir(`Te mandamos un código a ${r.d.email || 'tu email'}. Ponelo acá abajo.`);
    mostrarCodigo();
  }
  function mostrarCodigo() {
    const z = zona();
    if (!z) return;
    const g = el('div', 'form-group compact');
    const i = el('input'); i.type = 'text'; i.inputMode = 'numeric'; i.autocomplete = 'one-time-code'; i.maxLength = 7; i.placeholder = 'El código de 6 números';
    g.appendChild(i);
    const ok = el('button', 'btn-sm btn-full', 'Confirmar'); ok.type = 'button';
    const otro = el('button', 'btn-sm btn-full', 'Mandar otro código'); otro.type = 'button'; otro.style.marginTop = '6px';
    z.append(g, ok, otro);
    setTimeout(() => i.focus(), 50);
    const confirmar = async () => {
      const c = i.value.replace(/\D/g, '');
      if (c.length !== 6) return decir('El código tiene 6 números.', 'error');
      const problema = validar();
      if (problema) return decir(problema, 'error');
      ok.disabled = true;
      const r = await api('poner', { codigo: c, password: $('new-password').value });
      ok.disabled = false;
      if (!r.ok) return decir(r.d.error || 'No se pudo. Probá de nuevo.', 'error');
      listo();
    };
    ok.addEventListener('click', confirmar);
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); confirmar(); } });
    otro.addEventListener('click', async () => {
      otro.disabled = true;
      const r = await api('codigo', {});
      if (r.ok) decir(`Listo: te mandamos otro a ${r.d.email || 'tu email'}.`); else decir(r.d.error || 'No se pudo.', 'error');
      setTimeout(() => { otro.disabled = false; }, 20000);
    });
  }
  function listo() {
    estado = Object.assign({}, estado, { sinClave: false }); ultimo = Date.now();
    for (const id of ['new-password', 'confirm-password']) { const x = $(id); if (x) x.value = ''; }
    aplicar();
    decir('✅ Listo, ya podés entrar con tu usuario y esta contraseña.', 'success');
    cargar(true).then(aplicar);
  }

  // El boton, antes que el de Haven
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('#change-password-btn') : null;
    if (!b || !estado || !estado.sinClave) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    mandar();
  }, true);

  // Al abrir Ajustes (la ventana cambia de estilo): el estado y acomodar
  let intentos = 0;
  function enganchar() {
    const m = $('settings-modal');
    if (!m) { if (++intentos < 30) setTimeout(enganchar, 1000); return; }
    const mirar = () => { if (m.style.display === 'none') return; aplicar(); cargar().then(aplicar); };
    new MutationObserver(mirar).observe(m, { attributes: true, attributeFilter: ['style', 'class'] });
    mirar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enganchar); else enganchar();
});

// Atajos: debajo de los iconos fijos de la columna de la izquierda (en la PC y en el celular), los accesos directos
// que arma cada persona: juegos (con cuantos hay adentro) y otras partes de la app (canales, foro, wiki, Marketplace,
// Guardados). Se guardan en su cuenta (atajos.js). "+" agrega; clic derecho o mantener apretado: subir, bajar o sacar;
// en la PC tambien se pueden arrastrar para cambiar el orden. (puente-atajos-columna)
cvTemprano('atajos', function () {
  if (window.name === 'cv-ventana') return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const token = () => { try { return localStorage.getItem('haven_token') || ''; } catch { return ''; } };
  const PARTES = {
    foro: { nombre: 'Foro', ico: 'M4 5h16v10H8l-4 4V5zm3 3v2h10V8H7zm0 4v1h7v-1H7z' },
    wiki: { nombre: 'Wiki', ico: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4zm2 2v11a1 1 0 0 0 1 1h9V7a1 1 0 0 0-1-1H7zm2 2h6v2H9V8zm0 4h6v2H9v-2z' },
    mercado: { nombre: 'Marketplace', ico: 'M6 7V6a6 6 0 0 1 12 0v1h3l-1.5 13h-15L3 7h3zm2 0h8V6a4 4 0 0 0-8 0v1z' },
    guardados: { nombre: 'Guardados', ico: 'M6 3h12v18l-6-4-6 4V3z' },
  };
  let atajos = [], gente = {}, maximo = 8, fichas = null, cargado = false;

  const st = el('style');
  st.textContent = '.puente-at{position:relative;cursor:pointer;display:flex;align-items:center;justify-content:center;overflow:visible!important;padding:0!important;border-radius:14px!important;background:#2a2930!important;color:#e8e8ee;font-weight:700;font-size:13px;line-height:1;user-select:none}'
    + '.puente-at img{width:100%;height:100%;object-fit:cover;border-radius:14px;display:block;pointer-events:none}'
    + '.puente-at svg{width:22px;height:22px}'
    + '.puente-at:hover{filter:brightness(1.12)}'
    + '.puente-at.arrastrando{opacity:.4}'
    + '.puente-at-n{position:absolute;right:-5px;bottom:-4px;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:#23a55a;color:#fff;font-size:11px;font-weight:800;line-height:16px;text-align:center;box-shadow:0 0 0 2px #1e1f22;pointer-events:none}'
    + '.puente-at-mas{background:transparent!important;border:1.5px dashed #5a5a66!important;color:#a0a0ae;font-size:22px;font-weight:400}'
    + '.puente-at-mas:hover{border-color:#ff3d7f!important;color:#ff3d7f}'
    + '.puente-at-menu{position:fixed;z-index:100000;background:#2b2d31;border:1px solid #3f4147;border-radius:10px;padding:6px;min-width:170px;box-shadow:0 12px 32px rgba(0,0,0,.45)}'
    + '.puente-at-menu button{display:block;width:100%;text-align:left;background:none;border:0;color:#e8e8ee;font-size:14px;padding:8px 10px;border-radius:6px;cursor:pointer}'
    + '.puente-at-menu button:hover{background:#3a3c42}.puente-at-menu button.rojo{color:#f2777a}'
    + '.puente-at-fondo{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px}'
    + '.puente-at-hoja{background:#2b2d31;color:#e8e8ee;border-radius:14px;width:min(440px,100%);max-height:min(620px,90vh);display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.5)}'
    + '.puente-at-cab{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid #3f4147;font-size:16px;font-weight:700}'
    + '.puente-at-cuerpo{overflow:auto;padding:10px 16px 16px}'
    + '.puente-at-sub{font-size:12px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:#a0a0ae;margin:12px 0 8px}'
    + '.puente-at-grilla{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}'
    + '.puente-at-op{display:flex;align-items:center;gap:8px;background:#1e1f22;border:1px solid #3f4147;border-radius:10px;padding:7px 8px;color:#e8e8ee;font-size:13px;cursor:pointer;text-align:left}'
    + '.puente-at-op:hover{border-color:#6a6a78}.puente-at-op.si{border-color:#ff3d7f;background:#3a1f2b}'
    + '.puente-at-op .mini{width:28px;height:28px;border-radius:8px;flex:none;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#2a2930;font-weight:700}'
    + '.puente-at-op .mini img{width:100%;height:100%;object-fit:cover}.puente-at-op .mini svg{width:18px;height:18px}'
    + '.puente-at-pie{padding:10px 16px 14px;border-top:1px solid #3f4147;display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#a0a0ae}'
    + '.puente-at-pie button{background:#ff3d7f;color:#fff;border:0;border-radius:8px;padding:8px 16px;font-weight:700;cursor:pointer}'
    + '.puente-at-x{background:none;border:0;color:#a0a0ae;font-size:22px;cursor:pointer;line-height:1}';
  document.head.appendChild(st);

  const icono = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="' + d + '"/></svg>';
  const ficha = (id) => (fichas || []).find((j) => j.id === id) || null;
  const canal = (code) => { try { return ((window.app && window.app.channels) || []).find((c) => c.code === code) || null; } catch { return null; } };
  const claveDe = (a) => a.tipo + ':' + (a.id || a.code || '');

  // Lo que se ve de cada atajo: nombre, imagen o dibujo, y si sigue existiendo
  function datosDe(a) {
    if (a.tipo === 'juego') { const j = ficha(a.id); return j ? { nombre: j.nombre, img: j.tapa || (j.enlace && j.enlace.imagen) || null, fondo: j.fondo } : null; }
    if (a.tipo === 'canal') { const c = canal(a.code); return c ? { nombre: '#' + c.name, letras: '#' + String(c.name || '').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2) } : null; }
    const p = PARTES[a.tipo]; return p ? { nombre: p.nombre, ico: p.ico } : null;
  }
  // Como se ve un atajo (si cambia, se rehace; si no, se deja como esta)
  const caraDe = (d) => JSON.stringify([d.nombre || '', d.img || '', d.ico || '', d.letras || '', d.fondo || '']);
  // El numerito de gente adentro (juegos) y el titulo, cambiando solo lo que hace falta
  function ponerGente(n, a, d) {
    const g = a.tipo === 'juego' ? gente[a.id] | 0 : 0;
    let c = n.querySelector('.puente-at-n');
    const titulo = g > 0 ? d.nombre + ' · ' + g + (g === 1 ? ' persona adentro' : ' personas adentro') : d.nombre;
    if (g > 0) {
      const txt = g > 99 ? '99+' : String(g);
      if (!c) { c = el('span', 'puente-at-n'); n.append(c); }
      if (c.textContent !== txt) c.textContent = txt;
    } else if (c) c.remove();
    if (n.title !== titulo) n.title = titulo;
  }
  function pintarDentro(n, d) {
    if (d.img) {
      const im = el('img'); im.alt = ''; im.draggable = false;
      // (si la imagen no llega: las iniciales del nombre)
      im.addEventListener('error', () => { im.remove(); n.prepend(document.createTextNode(String(d.nombre || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(' ').map((p) => p.charAt(0)).join('').slice(0, 2).toUpperCase())); });
      im.src = d.img; n.append(im); if (d.fondo) n.style.setProperty('background', d.fondo, 'important');
    }
    else if (d.ico) n.insertAdjacentHTML('beforeend', icono(d.ico));
    else n.append(document.createTextNode(d.letras || '?'));
  }

  // Cerrar lo que este abierto a la izquierda (juegos, Marketplace, foro) antes de ir a otro lado
  function cerrarPaginas() {
    try { if (window.puenteJuegos && window.puenteJuegos.abierto()) { if (window.puenteJuegos.ocultar) window.puenteJuegos.ocultar(); else { let k = 0; while (window.puenteJuegos.abierto() && k++ < 20) window.puenteJuegos.atras(); } } } catch { /* sigue */ }
    try { let k = 0; while (window.puenteMercado && window.puenteMercado.abierto() && k++ < 20) window.puenteMercado.atras(); } catch { /* sigue */ }
    try { if (window.puenteForo && window.puenteForo.abierto()) window.puenteForo.cerrar(); } catch { /* sigue */ }
  }
  function abrir(a) {
    try {
      if (a.tipo === 'juego') { cerrarPaginas(); window.puenteJuegos && window.puenteJuegos.abrirJuego(a.id); }
      else if (a.tipo === 'canal') { cerrarPaginas(); window.app && window.app.switchChannel(a.code); }
      else if (a.tipo === 'foro') window.puenteForo && window.puenteForo.abrir();
      else if (a.tipo === 'wiki') window.puenteForo && window.puenteForo.abrir('https://circulovicioso.club/wiki');
      else if (a.tipo === 'mercado') { cerrarPaginas(); window.puenteMercado && window.puenteMercado.abrir(); }
      else if (a.tipo === 'guardados') window.puenteGuardados && window.puenteGuardados.abrir();
    } catch (err) { console.warn('[puente] atajo:', err); }
  }

  async function guardar() {
    try {
      const r = await fetch('/puente/api/atajos', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() }, body: JSON.stringify({ atajos }) });
      const d = await r.json().catch(() => null);
      if (d && Array.isArray(d.atajos)) atajos = d.atajos;
    } catch { /* la proxima */ }
    pintar();
  }
  async function cargar() {
    const tk = token();
    if (!tk) return;
    try {
      if (!fichas) { const r = await fetch('/puente/api/juegos/registro'); const d = await r.json(); fichas = Array.isArray(d.juegos) ? d.juegos : []; }
      const r = await fetch('/puente/api/atajos', { headers: { Authorization: 'Bearer ' + tk } });
      if (!r.ok) return;
      const d = await r.json();
      atajos = Array.isArray(d.atajos) ? d.atajos : [];
      gente = d.gente || {};
      maximo = d.maximo || 8;
      cargado = true;
      pintar();
    } catch { /* la proxima */ }
  }

  // El menu de un atajo (clic derecho o mantener apretado)
  function menu(a, x, y) {
    document.querySelector('.puente-at-menu')?.remove();
    const m = el('div', 'puente-at-menu');
    const i = atajos.findIndex((b) => claveDe(b) === claveDe(a));
    const op = (t, fn, rojo) => { const b = el('button', rojo ? 'rojo' : '', t); b.type = 'button'; b.addEventListener('click', () => { m.remove(); fn(); }); m.append(b); };
    // el juego que esta abierto (en la pantalla o en segundo plano): volver a el o salir sin tener que entrar
    const J = window.puenteJuegos, enJuego = a.tipo === 'juego' && !!J && !!J.actual && J.actual() === a.id;
    if (!enJuego) op('Abrir', () => abrir(a));
    else {
      if (J.enSegundoPlano && J.enSegundoPlano()) op('Volver al juego', () => abrir(a));
      op('Salir del juego', () => J.salir(), true);
    }
    if (i > 0) op('Subir', () => { atajos.splice(i - 1, 0, atajos.splice(i, 1)[0]); guardar(); });
    if (i >= 0 && i < atajos.length - 1) op('Bajar', () => { atajos.splice(i + 1, 0, atajos.splice(i, 1)[0]); guardar(); });
    op('Sacar de la barra', () => { atajos = atajos.filter((b) => claveDe(b) !== claveDe(a)); guardar(); }, true);
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
    m.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
    setTimeout(() => document.addEventListener('pointerdown', function fuera(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', fuera, true); } }, true), 0);
  }

  // La ventana para agregar: juegos, otras partes y canales; tocar marca o desmarca
  function elegir() {
    document.querySelector('.puente-at-fondo')?.remove();
    const fondo = el('div', 'puente-at-fondo');
    const hoja = el('div', 'puente-at-hoja'); hoja.setAttribute('role', 'dialog'); hoja.setAttribute('aria-label', 'Agregar atajos');
    const cab = el('div', 'puente-at-cab'); cab.append(el('span', '', 'Tus atajos'));
    const x = el('button', 'puente-at-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); cab.append(x);
    const cuerpo = el('div', 'puente-at-cuerpo');
    const pie = el('div', 'puente-at-pie'); const cuenta = el('span'); const listo = el('button', '', 'Listo'); listo.type = 'button'; pie.append(cuenta, listo);
    const cerrar = () => { fondo.remove(); guardar(); };
    x.addEventListener('click', cerrar); listo.addEventListener('click', cerrar);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(); });
    const contar = () => { cuenta.textContent = atajos.length + ' de ' + maximo; };
    const opcion = (a, d, grilla) => {
      const b = el('button', 'puente-at-op'); b.type = 'button';
      const mini = el('span', 'mini'); pintarDentro(mini, d);
      b.append(mini, el('span', '', d.nombre));
      const marcar = () => b.classList.toggle('si', atajos.some((y) => claveDe(y) === claveDe(a)));
      b.addEventListener('click', () => {
        const ya = atajos.findIndex((y) => claveDe(y) === claveDe(a));
        if (ya >= 0) atajos.splice(ya, 1);
        else if (atajos.length < maximo) atajos.push(a);
        else { cuenta.textContent = 'Ya tenés ' + maximo + ': sacá uno para agregar otro'; return; }
        marcar(); contar(); pintar();
      });
      marcar(); grilla.append(b);
    };
    const seccion = (titulo, items) => {
      if (!items.length) return;
      cuerpo.append(el('div', 'puente-at-sub', titulo));
      const g = el('div', 'puente-at-grilla'); cuerpo.append(g);
      for (const [a, d] of items) opcion(a, d, g);
    };
    seccion('Juegos', (fichas || []).map((j) => { const a = { tipo: 'juego', id: j.id }; return [a, datosDe(a)]; }).filter((p) => p[1]));
    seccion('Otras partes', Object.keys(PARTES).map((k) => { const a = { tipo: k }; return [a, datosDe(a)]; }));
    let canales = [];
    try { canales = ((window.app && window.app.channels) || []).filter((c) => c && c.code && !c.is_dm && !c.isDm && c.name); } catch { canales = []; }
    seccion('Canales', canales.slice(0, 80).map((c) => { const a = { tipo: 'canal', code: c.code }; return [a, datosDe(a)]; }).filter((p) => p[1]));
    contar();
    hoja.append(cab, cuerpo, pie); fondo.append(hoja); document.body.append(fondo);
  }

  // Un atajo en la columna (cls: 'server-icon' en la PC, 'puente-rail-btn' en el celular)
  let arrastrado = null;
  function nodo(a, cls) {
    const d = datosDe(a);
    if (!d) return null;
    const n = el(cls === 'server-icon' ? 'div' : 'button', cls + ' puente-at puente-at-x-item');
    if (n.tagName === 'BUTTON') n.type = 'button';
    n.title = d.nombre; n.setAttribute('aria-label', d.nombre); n.setAttribute('role', 'button'); n.tabIndex = 0;
    n.dataset.clave = claveDe(a); n.dataset.cara = caraDe(d);
    pintarDentro(n, d);
    ponerGente(n, a, d);
    n.addEventListener('click', (e) => { e.stopPropagation(); if (n.dataset.largo) { delete n.dataset.largo; return; } abrir(a); });
    n.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(a); } });
    n.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); menu(a, e.clientX, e.clientY); });
    // mantener apretado (celular): el menu
    let t = null;
    // (la marca de "fue mantener apretado" dura hasta el toque siguiente: si al soltar no llega el clic, no se come
    // el proximo toque)
    n.addEventListener('touchstart', (e) => { delete n.dataset.largo; const p = e.touches[0]; t = setTimeout(() => { n.dataset.largo = '1'; menu(a, p.clientX, p.clientY); }, 550); }, { passive: true });
    for (const ev of ['touchend', 'touchmove', 'touchcancel']) n.addEventListener(ev, () => clearTimeout(t), { passive: true });
    // arrastrar (PC)
    if (cls === 'server-icon') {
      n.draggable = true;
      n.addEventListener('dragstart', (e) => { arrastrado = claveDe(a); n.classList.add('arrastrando'); try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', arrastrado); } catch { /* sigue */ } });
      n.addEventListener('dragend', () => { n.classList.remove('arrastrando'); arrastrado = null; });
      n.addEventListener('dragover', (e) => { if (arrastrado) e.preventDefault(); });
      n.addEventListener('drop', (e) => {
        e.preventDefault();
        const de = atajos.findIndex((b) => claveDe(b) === arrastrado), a2 = atajos.findIndex((b) => claveDe(b) === claveDe(a));
        if (de < 0 || a2 < 0 || de === a2) return;
        atajos.splice(a2, 0, atajos.splice(de, 1)[0]); guardar();
      });
    }
    return n;
  }

  // Pinta los atajos en las dos columnas, despues del ultimo icono fijo. Si ya estan (los mismos, en orden y en su
  // lugar), solo cambian los numeritos de gente: rehacerlos cada 30 s (cargar) hacia parpadear la columna en Chrome, y
  // ademas Haven y el orden de la columna movian el logo del club (el dueño, 5/12/2026)
  function pintarEn(barra, despuesDe, cls, sepCls) {
    if (!barra) return;
    const ancla = despuesDe.map((s) => barra.querySelector(s)).find(Boolean);
    const quiero = atajos.map((a) => [a, datosDe(a)]).filter((p) => p[1]);
    const hay = [...barra.querySelectorAll('.puente-at-x-item:not(.puente-at-mas)')];
    const fila = [barra.querySelector('.puente-at-sep'), ...hay, barra.querySelector('.puente-at-mas')];
    const enSuLugar = !!ancla && fila.every(Boolean) && barra.querySelectorAll('.puente-at-sep').length === 1
      && barra.querySelectorAll('.puente-at-mas').length === 1 && ancla.nextElementSibling === fila[0]
      && fila.every((n, i) => i === fila.length - 1 || n.nextElementSibling === fila[i + 1])
      && hay.length === quiero.length && hay.every((n, i) => n.dataset.clave === claveDe(quiero[i][0]) && n.dataset.cara === caraDe(quiero[i][1]));
    if (enSuLugar) { hay.forEach((n, i) => ponerGente(n, quiero[i][0], quiero[i][1])); return; }
    for (const v of barra.querySelectorAll('.puente-at-x-item, .puente-at-sep')) v.remove();
    if (!ancla) return;
    const sep = el('div', sepCls + ' puente-at-sep');
    const lista = [sep];
    for (const a of atajos) { const n = nodo(a, cls); if (n) lista.push(n); }
    const mas = el(cls === 'server-icon' ? 'div' : 'button', cls + ' puente-at puente-at-mas puente-at-x-item', '+');
    if (mas.tagName === 'BUTTON') mas.type = 'button';
    mas.title = 'Agregar un atajo'; mas.setAttribute('aria-label', 'Agregar un atajo'); mas.setAttribute('role', 'button'); mas.tabIndex = 0;
    mas.addEventListener('click', (e) => { e.stopPropagation(); elegir(); });
    lista.push(mas);
    ancla.after(...lista);
  }
  function pintar() {
    if (!cargado) return;
    // (despues del ultimo icono fijo de la columna: PUENTE_ORDEN_COLUMNA, de atras para adelante)
    const fijos = [...PUENTE_ORDEN_COLUMNA].reverse().map((c) => '.' + c);
    pintarEn(document.getElementById('server-bar'), [...fijos, '#home-server'], 'server-icon', 'server-separator');
    pintarEn(document.getElementById('puente-rail'), [...fijos, '.puente-rail-server'], 'puente-rail-btn', 'puente-rail-sep');
  }
  // si alguna columna se vuelve a armar (o los iconos fijos llegan despues), se vuelven a poner
  function revisar() {
    if (!cargado) return;
    for (const id of ['server-bar', 'puente-rail']) {
      const b = document.getElementById(id);
      if (!b) continue;
      const mas = b.querySelector('.puente-at-mas');
      const fijos = PUENTE_ORDEN_COLUMNA.map((c) => b.querySelector('.' + c)).filter(Boolean);
      if (!mas || fijos.some((f) => !(f.compareDocumentPosition(mas) & Node.DOCUMENT_POSITION_FOLLOWING))) { pintar(); return; }
      // (los canales llegan despues que los atajos: cuando aparecen, se pintan los que faltaban)
      if (b.querySelectorAll('.puente-at-x-item:not(.puente-at-mas)').length !== atajos.filter((a) => datosDe(a)).length) { pintar(); return; }
    }
  }
  let intentos = 0;
  (function esperar() {
    if (!token() || !document.getElementById('server-bar') && !document.getElementById('puente-rail')) { if (++intentos < 60) setTimeout(esperar, 1000); return; }
    // (quien entro como invitado no tiene donde guardarlos: ni atajos ni el "+")
    try { if (JSON.parse(atob(token().split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).isGuest) return; } catch { /* sigue */ }
    cargar();
    setInterval(revisar, 2000);
    setInterval(() => { if (document.visibilityState === 'visible') cargar(); }, 30000);
  })();
  window.puenteAtajos = { abrir: elegir, recargar: cargar };
});

// "Mandar mi opinión" sobre la app (opiniones.js): para la prueba de Google Play. Quien usa la app de Android la
// encuentra en Configuración → Mi cuenta; ademas, al segundo dia de usar la app, una tarjeta una sola vez; y
// /app?opinion=1 (el enlace de los mails a los testers) la abre directo. Llega a los admins.
cvTemprano('opiniones', function () {
  const q = new URLSearchParams(location.search);
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } return v; };
  const ses = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch { return null; } return v; };
  if (q.get('v')) ses('puente_app_v', q.get('v'));
  const plataforma = () => window.__puentePlataforma || '';
  const esApp = () => plataforma() === 'android-app';
  const usuario = () => (window.app && window.app.user) || null;
  const toast = (t, k) => { try { window.app._showToast(t, k || 'info'); } catch { /* sin aviso */ } };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const css = document.createElement('style');
  css.textContent = `
    .pop-fondo { position: fixed; inset: 0; z-index: 100050; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(0,0,0,.7); animation: puente-fade .15s ease-out; }
    .pop-caja { width: 100%; max-width: 27rem; max-height: calc(100vh - 2rem); overflow: auto; padding: 1.25rem; border-radius: .75rem; background: #242429; box-shadow: 0 .5rem 2rem rgba(0,0,0,.6); color: #dbdee1; box-sizing: border-box; }
    .pop-t { font-size: 1.25rem; font-weight: 800; color: #f2f3f5; }
    .pop-s { margin-top: .5rem; font-size: .9375rem; line-height: 1.4; color: #b5bac1; }
    .pop-estrellas { display: flex; gap: .25rem; margin-top: 1rem; }
    .pop-estrellas button { width: 2.5rem; height: 2.5rem; border: 0; border-radius: .5rem; background: #2b2a30; color: #4e5058; font-size: 1.375rem; cursor: pointer; }
    .pop-estrellas button.si { color: #f0b232; }
    .pop-texto { display: block; width: 100%; box-sizing: border-box; min-height: 7rem; margin-top: .75rem; padding: .75rem; border: 1px solid #3f3f46; border-radius: .5rem; background: #1a191e; color: #f2f3f5; font: inherit; font-size: 1rem; resize: vertical; }
    .pop-texto:focus { outline: 2px solid #5865f2; border-color: transparent; }
    .pop-acc { display: flex; justify-content: flex-end; gap: .5rem; margin-top: 1rem; }
    .pop-btn { min-height: 2.75rem; padding: 0 1.125rem; border: 0; border-radius: .5rem; background: #4e5058; color: #fff; font-size: .9375rem; font-weight: 600; cursor: pointer; }
    .pop-btn.pop-si { background: #5865f2; }
    .pop-btn:disabled { opacity: .6; cursor: default; }`;
  document.head.appendChild(css);

  let abierta = false;
  function abrir() {
    const u = usuario();
    if (abierta || !u || u.isGuest) return;
    abierta = true;
    const fondo = el('div', 'pop-fondo');
    const caja = el('div', 'pop-caja'); caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-modal', 'true');
    const app = esApp();
    caja.append(el('div', 'pop-t', app ? '¿Qué te parece la app?' : '¿Qué te parece CV Chat?'),
      el('div', 'pop-s', app ? 'Estás probando la app de CV Chat para Android antes que nadie. Contanos qué anda mal, qué falta o qué cambiarías: lo leemos todo y lo arreglamos en las próximas versiones.'
        : 'Contanos qué anda mal, qué falta o qué cambiarías: lo leemos todo.'));
    let puntaje = null;
    const est = el('div', 'pop-estrellas'); est.setAttribute('aria-label', 'Puntaje (opcional)');
    const bs = [1, 2, 3, 4, 5].map((n) => {
      const b = el('button', '', '★'); b.type = 'button'; b.setAttribute('aria-label', n + (n === 1 ? ' estrella' : ' estrellas'));
      b.addEventListener('click', () => { puntaje = puntaje === n ? null : n; bs.forEach((x, i) => x.classList.toggle('si', !!puntaje && i < puntaje)); });
      est.appendChild(b); return b;
    });
    const t = el('textarea', 'pop-texto'); t.maxLength = 1500; t.placeholder = 'Ej.: las notificaciones no me llegan, me gustaría poder…';
    const acc = el('div', 'pop-acc');
    const no = el('button', 'pop-btn', 'Ahora no'); no.type = 'button';
    const si = el('button', 'pop-btn pop-si', 'Mandar'); si.type = 'button';
    acc.append(no, si);
    caja.append(est, t, acc);
    fondo.appendChild(caja);
    const fin = () => { abierta = false; document.removeEventListener('keydown', kd, true); fondo.remove(); };
    const kd = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(); } };
    document.addEventListener('keydown', kd, true);
    no.addEventListener('click', fin);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) fin(); });
    si.addEventListener('click', async () => {
      const texto = t.value.trim();
      if (texto.length < 3) { t.focus(); return toast('Escribí qué te pareció.', 'error'); }
      si.disabled = true; si.textContent = 'Mandando…';
      try {
        const res = await fetch('/puente/api/opinion', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ls('haven_token') },
          body: JSON.stringify({ texto, puntaje, plataforma: plataforma(), version: ses('puente_app_v') || null }) });
        const r = await res.json().catch(() => null);
        if (!res.ok) throw new Error((r && r.error) || 'No se pudo mandar. Probá de nuevo.');
      } catch (err) { si.disabled = false; si.textContent = 'Mandar'; return toast(err.message || 'No se pudo mandar. Probá de nuevo.', 'error'); }
      fin();
      ls('puente_opinion_pedida', '1');
      toast('¡Gracias! Lo vamos a leer.', 'success');
      // En la app de Google Play: que la misma opinion llegue tambien a Google (los comentarios privados de la prueba, que
      // ve Google para aprobar la app). Se copia y se abre la pagina de la app en Play para pegarla
      if (ses('puente_app_play')) setTimeout(() => enPlay(texto), 600);
    });
    document.body.appendChild(fondo);
    setTimeout(() => t.focus(), 50);
  }
  const PLAY = 'https://play.google.com/store/apps/details?id=club.circulovicioso.chat';
  function enPlay(texto) {
    const fondo = el('div', 'pop-fondo');
    const caja = el('div', 'pop-caja'); caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-modal', 'true');
    caja.append(el('div', 'pop-t', '¿Nos ayudás con la app de CV Chat?'),
      el('div', 'pop-s', 'Google aprueba la app según las opiniones que los testers dejan en Google Play. Copiamos lo que escribiste: pegalo en la página de la app, en "Comentarios privados para el desarrollador".'));
    const acc = el('div', 'pop-acc');
    const no = el('button', 'pop-btn', 'Ahora no'); no.type = 'button';
    const si = el('button', 'pop-btn pop-si', 'Pegarla en Google Play'); si.type = 'button';
    acc.append(no, si); caja.appendChild(acc); fondo.appendChild(caja);
    const fin = () => fondo.remove();
    no.addEventListener('click', fin);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) fin(); });
    si.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(texto); toast('Copiada: pegala en Google Play', 'success'); } catch { /* sin portapapeles: se abre igual */ }
      fin();
      window.open(PLAY, '_blank', 'noopener');
    });
    document.body.appendChild(fondo);
  }
  window.puenteOpinion = { abrir, esApp };

  let tries = 0;
  (function esperar() {
    const u = usuario();
    if (!u) { if (++tries < 120) setTimeout(esperar, 500); return; }
    if (u.isGuest) return;
    // la app de Google Play, durante la prueba: la medalla "Tester de la app" (tester-play.js), una vez por sesion
    if (esApp() && ses('puente_app_play') && !ses('puente_tester_avisado')) { try { const de = (document.cookie.match(/(?:^|; )cv_tester_de=([a-z0-9-]{1,20})/) || [])[1] || null; window.app.socket.emit('puente-tester-play', { de }); ses('puente_tester_avisado', '1'); } catch { /* sin socket */ } }
    // /app?opinion-play=<id> (el aviso de una respuesta a su opinion): su opinion lista para copiarla en Google Play
    if (/^[0-9]{1,9}$/.test(q.get('opinion-play') || '')) {
      fetch('/puente/api/opinion/mia?id=' + q.get('opinion-play'), { headers: { Authorization: 'Bearer ' + ls('haven_token') } })
        .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && d.texto) setTimeout(() => enPlay(d.texto), 1200); }).catch(() => {});
      return;
    }
    // /app?opinion=1 (desde un mail): se abre ya
    if (q.get('opinion') === '1') { setTimeout(abrir, 1500); return; }
    if (!esApp()) return;
    // en la app de Android: al segundo dia de usarla, una sola vez
    if (!ls('puente_app_desde')) ls('puente_app_desde', String(Date.now()));
    const desde = Number(ls('puente_app_desde')) || Date.now();
    if (!ls('puente_opinion_pedida') && Date.now() - desde > 864e5) {
      setTimeout(() => {
        if (document.visibilityState !== 'visible' || document.querySelector('.pop-fondo, .jg-aviso-fondo, #settings-modal.active, .modal.active')) return;
        ls('puente_opinion_pedida', '1'); abrir();
      }, 25000);
    }
  })();
});

// Las monedas del club (monedas.js): la pastilla al lado de la campanita con el saldo, que abre los ultimos
// movimientos. Por ahora la ven solo los administradores (el servidor dice si se ve: "visible"); para todos cuando
// la economia este activa. Los textos van siempre con textContent.
cvTemprano('monedas', function () {
  const tok = () => { try { return localStorage.getItem('haven_token') || ''; } catch { return ''; } };
  const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
  const num = (n) => (Number(n) || 0).toLocaleString('es-AR');
  // (la moneda del club, con "CV": el dueño, 6/12/2026; antes una "B")
  const MONEDA = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#e0a83a"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="#fff3c4" stroke-width="1.6" opacity=".8"/><path d="M11.8 10.1A2.7 2.7 0 1 0 11.8 13.9M13.4 9.4l1.7 5.2 1.7-5.2" fill="none" stroke="#5a3d06" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const TIPOS = { 'bienvenida': 'Bienvenida', 'primer-paso': 'Primeros pasos', 'partida': 'Partida', 'partida-ganada': 'Partida ganada', 'compu': 'Contra la compu', 'compu-ganada': 'Le ganaste a la compu', 'desafio': 'Juego del día', 'tiempo-hotel': 'Tiempo en CV Hotel', 'dia-activo': 'Día activo', 'racha': 'Racha', 'semanal': 'Días charlando', 'reacciones': 'Reacciones', 'podio': 'Podio de la semana', 'invitacion': 'Invitaciones', 'ranking-primero': 'Primero en Curveball', 'cvclub': 'CV Club', 'conversion-hotel': 'Tus CV Coins del hotel', 'conversion-capa2': 'Tu plata de Capa 2', 'foro-tema': 'Tema en el foro', 'foro-respuesta': 'Respuesta en el foro', 'foro-respondido': 'Te respondieron en el foro', 'foro-megusta': 'Me gusta en el foro', 'foro-destacado': 'Tema destacado en el foro', 'foro-articulo': 'Artículo premiado en el foro', 'mercado-publicacion': 'Publicación en el Marketplace', 'mercado-venta': 'Venta en el Marketplace', 'mercado-compra': 'Compra en el Marketplace', 'mercado-opinion': 'Opinión en el Marketplace', 'mercado-destacar': 'Destacar en el Marketplace', 'color-semana': 'Color del nombre (7 días)', 'torneo-inscripcion': 'Inscripción al torneo', 'torneo-devolucion': 'Devolución del torneo', 'torneo-premio': 'Premio del torneo' };
  const tipoDe = (t) => TIPOS[t] || (/^capa2-/.test(t) ? 'Capa 2' : /^hotel-/.test(t) ? 'CV Hotel' : t);
  const JUEGOS = { truco: 'Truco', pool: 'Pool', ajedrez: 'Ajedrez', funball: 'Funball', curveball: 'Curveball', globalsiege: 'GlobalSiege' };
  let btn = null, panel = null, datos = null;
  const pedir = () => fetch('/puente/api/monedas/mias', { headers: { Authorization: 'Bearer ' + tok() }, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  function pintar() { if (btn && datos) btn.querySelector('.puente-monedas-n').textContent = num(datos.saldo); }
  function cerrar() { if (panel) { panel.remove(); panel = null; document.removeEventListener('click', fuera, true); document.removeEventListener('keydown', tecla, true); } }
  function fuera(e) { if (panel && !panel.contains(e.target) && !btn.contains(e.target)) cerrar(); }
  function tecla(e) { if (e.key === 'Escape') cerrar(); }
  function abrir() {
    if (panel) { cerrar(); return; }
    // (en el celular, a pantalla completa y por encima de todo, como la campanita: si no, queda abajo de los canales)
    const enCelular = matchMedia('(max-width: 768px), (pointer: coarse)').matches;
    panel = el('div', 'puente-monedas-panel' + (enCelular ? ' pmo-celular' : '')); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Tus CV Coins');
    const barra = el('div', 'pc-cab');
    barra.appendChild(el('span', 'pc-titulo', 'Tus CV Coins'));
    const x = el('button', 'pc-cerrar'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.textContent = '✕';
    x.addEventListener('click', cerrar);
    barra.appendChild(x);
    panel.appendChild(barra);
    const cab = el('div', 'pmo-cab');
    const s = el('div', 'pmo-saldo'); s.innerHTML = MONEDA; s.appendChild(el('b', null, num(datos.saldo))); s.appendChild(el('span', null, 'CV Coins'));
    cab.appendChild(s);
    if (datos.modo !== 'activo') cab.appendChild(el('p', 'pmo-nota', 'Modo sombra: solo lo ven los administradores. Se anota todo lo que ganás y queda para cuando se lance.'));
    else cab.appendChild(el('p', 'pmo-nota', 'Las CV Coins del club: las mismas en el chat, en CV Hotel y en Capa 2.'));
    cab.appendChild(el('p', 'pmo-nota', `Ganaste ${num(datos.ganado)} · gastaste ${num(datos.gastado)}`));
    panel.appendChild(cab);
    const lista = el('div', 'pmo-lista');
    // CV Club (cvclub.js): la suscripcion con monedas
    const club = el('div', 'pmo-bloque pmo-club');
    lista.appendChild(club);
    const pintarClub = (c) => {
      club.textContent = '';
      if (!c) { club.remove(); return; }
      club.appendChild(el('div', 'pmo-bloque-t', '✨ CV Club'));
      if (c.activo) {
        const d = new Date(c.hasta);
        club.appendChild(el('p', 'pmo-ganar-p', `Lo tenés hasta el ${d.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' })}${c.gratis ? ' (mes de regalo)' : ''}: tu estilo de nombre, banner, tema y forma del avatar se ven para todos.`));
        const l = el('label', 'pmo-club-auto'), x = document.createElement('input');
        x.type = 'checkbox'; x.checked = !!c.auto;
        x.addEventListener('change', () => fetch('/puente/api/cvclub/auto', { method: 'POST', headers: { Authorization: 'Bearer ' + tok(), 'Content-Type': 'application/json' }, body: JSON.stringify({ auto: x.checked }) }).then((r) => r.json()).then(pintarClub).catch(() => {}));
        l.append(x, el('span', null, `Renovar solo (${c.precio} CV Coins cada 30 días)`));
        club.appendChild(l);
      } else {
        club.appendChild(el('p', 'pmo-ganar-p', `Color, degradé y fuente del nombre, tema y banner del perfil, forma del avatar y la insignia ✨. ${c.precio} CV Coins por 30 días.`));
        const b = el('button', 'pmo-club-btn', c.saldo >= c.precio ? `Sumarme (${c.precio} CV Coins)` : `Te faltan ${c.precio - c.saldo} CV Coins`);
        b.type = 'button'; b.disabled = c.saldo < c.precio;
        b.addEventListener('click', () => {
          b.disabled = true;
          fetch('/puente/api/cvclub/pagar', { method: 'POST', headers: { Authorization: 'Bearer ' + tok() } }).then((r) => r.json()).then((d) => {
            if (d && d.ok) { pintarClub(d); pedir().then((x) => { if (x && x.visible) { datos = x; pintar(); const sb = panel && panel.querySelector('.pmo-saldo b'); if (sb) sb.textContent = num(x.saldo); } }); }
            else b.textContent = (d && d.error) || 'No se pudo.';
          }).catch(() => { b.disabled = false; });
        });
        club.appendChild(b);
      }
    };
    fetch('/puente/api/cvclub', { headers: { Authorization: 'Bearer ' + tok() }, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then(pintarClub).catch(() => club.remove());
    // los primeros pasos (mientras falte alguno) y como se gana mas
    const pasos = Array.isArray(datos.pasos) ? datos.pasos : [];
    if (pasos.some((p) => !p.hecho)) {
      const b = el('div', 'pmo-bloque');
      b.appendChild(el('div', 'pmo-bloque-t', 'Primeros pasos'));
      for (const p of pasos) {
        const f = el('div', 'pmo-paso' + (p.hecho ? ' hecho' : ''));
        f.append(el('span', 'pmo-paso-c', p.hecho ? '✓' : '○'), el('span', 'pmo-paso-t', p.texto), el('span', 'pmo-paso-n', '+' + num(p.monedas)));
        b.appendChild(f);
      }
      lista.appendChild(b);
    }
    const g = el('details', 'pmo-bloque pmo-ganar');
    g.appendChild(el('summary', 'pmo-bloque-t', '¿Cómo gano más?'));
    for (const t of ['🎮 Jugando partidas contra otras personas: Truco, Pool, Ajedrez, Funball, Curveball y GlobalSiege (contra la compu, un poco).',
      '💬 Charlando en los canales y entrando seguido: cada día activo suma, y cada 7 días seguidos, más.',
      '🏨 Estando en CV Hotel, y 🌆 trabajando en Capa 2 (taxi, delivery, colectivo, carreras).',
      '📝 Escribiendo en el foro (con tu cuenta del foro unida): temas y respuestas, y más cuando otros te responden o les gusta lo que escribiste.',
      '🛍️ Usando el Marketplace: publicando (con foto), vendiendo y comprando (cuando se confirma la venta) y dejando tu opinión.',
      '🏆 Saliendo primero en el ranking de Curveball: 100 (una vez por mes).',
      '📨 Invitando amigos: 50 cuando confirman su cuenta, y más si se quedan.',
      '🛋️ Se gastan en muebles de CV Hotel y en todo lo de Capa 2.']) g.appendChild(el('p', 'pmo-ganar-p', t));
    lista.appendChild(g);
    if (datos.movimientos && datos.movimientos.length) lista.appendChild(el('div', 'pmo-bloque-t pmo-movs-t', 'Movimientos'));
    if (!datos.movimientos || !datos.movimientos.length) lista.appendChild(el('div', 'pmo-vacio', 'Todavía no hay movimientos.'));
    for (const m of datos.movimientos || []) {
      const f = el('div', 'pmo-fila'), izq = el('div', 'pmo-que');
      izq.appendChild(el('div', 'pmo-tipo', tipoDe(m.tipo)));
      const det = m.detalle ? (JUEGOS[m.detalle] || m.detalle) : '';
      const d = new Date(m.t);
      izq.appendChild(el('div', 'pmo-det', (det ? det + ' · ' : '') + d.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' }) + ' ' + d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })));
      f.append(izq, el('div', 'pmo-delta ' + (m.delta >= 0 ? 'mas' : 'menos'), (m.delta >= 0 ? '+' : '−') + num(Math.abs(m.delta))));
      lista.appendChild(f);
    }
    panel.appendChild(lista);
    document.body.appendChild(panel);
    if (!enCelular) {
      const r = btn.getBoundingClientRect();
      panel.style.top = Math.round(r.bottom + 6) + 'px';
      panel.style.left = Math.round(Math.max(8, Math.min(r.left, window.innerWidth - panel.offsetWidth - 8))) + 'px';
    }
    setTimeout(() => { document.addEventListener('click', fuera, true); document.addEventListener('keydown', tecla, true); }, 0);
    pedir().then((d) => { if (d && d.visible) { datos = d; pintar(); } });
  }
  function poner() {
    const campana = document.getElementById('puente-campana-btn');
    if (!campana) return false;
    if (document.getElementById('puente-monedas-btn')) return true;
    btn = el('button', 'puente-monedas-btn'); btn.id = 'puente-monedas-btn'; btn.type = 'button'; btn.title = 'Tus CV Coins';
    btn.innerHTML = MONEDA; btn.appendChild(el('span', 'puente-monedas-n', ''));
    btn.addEventListener('click', (e) => { e.stopPropagation(); abrir(); });
    campana.parentNode.insertBefore(btn, campana);
    pintar();
    return true;
  }
  // (la campanita abre este panel: los avisos de CV Club y de lo ganado)
  window.puenteMonedas = { abrir: () => { if (datos && btn && !panel) abrir(); } };
  let intentos = 0;
  (function esperar() {
    if (!tok() || !document.getElementById('puente-campana-btn')) { if (++intentos < 120) setTimeout(esperar, 1000); return; }
    pedir().then((d) => {
      if (!d || !d.visible) return; // (no le toca verla: no se pone nada)
      datos = d; poner();
      // (?monedas=1 en la direccion, como lo abre una notificacion del celular: el panel)
      try { const q = new URLSearchParams(location.search); if (q.has('monedas')) { q.delete('monedas'); history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); setTimeout(() => { if (!panel) abrir(); }, 400); } } catch { /* sin historial */ }
      setInterval(() => { if (!document.getElementById('puente-monedas-btn')) poner(); }, 3000);
      setInterval(() => { if (document.visibilityState === 'visible') pedir().then((x) => { if (x && x.visible) { datos = x; pintar(); } }); }, 60000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) pedir().then((x) => { if (x && x.visible) { datos = x; pintar(); } }); });
    });
  })();
});
