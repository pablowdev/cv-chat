// CV Chat: la lista de miembros para todos (el dueño, 11/12/2026, de las fotos: la "A", en filas, y en "Más activos" con
// los mensajes de cada uno). Se abre tocando "N miembros" arriba de los canales (cv-menu-celu.js); a los administradores
// ese numero les abre Admin en "Miembros" (cv-miembros.js, window.puenteAdmin). Muestra solo lo que ya muestra el perfil
// de cada uno (/puente/api/actividad/miembros, tools/puente/actividad.js) y tocando a alguien se abre su perfil. Es una
// pagina como Actividad y Guardados: una sola a la vez, atras la cierra (cv-celu-atras.js) y en el celular ocupa la
// pantalla.
cvTemprano('gente', function () {
  const mobile = () => matchMedia('(max-width: 768px), (pointer: coarse)').matches;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; return n; };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const invitado = () => document.documentElement.classList.contains('puente-invitado');
  const ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-3.3 0-7 1.7-7 4.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-1.5C16 15.7 12.3 14 9 14Zm8-2a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm.5 2c-.6 0-1.2.1-1.7.2 1.3 1 2.2 2.4 2.2 4.3V20a3 3 0 0 1-.2 1H21a1 1 0 0 0 1-1v-1.2c0-2.6-2.4-4.8-4.5-4.8Z"/></svg>';
  const X = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z"/></svg>';
  const ORDENES = [['nuevos', L('Más nuevos', 'Newest')], ['activos', L('Más activos', 'Most active')], ['az', 'A–Z']];
  const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const mes = (iso) => (iso ? new Date(iso).toLocaleDateString(L('es-AR', 'en-GB'), { month: 'short', year: 'numeric' }).replace('.', '') : '');
  const num = (n) => (Number(n) || 0).toLocaleString(L('es-AR', 'en-GB'));

  let page = null, pushed = false, gente = null, orden = 'nuevos', busca = '';
  function close(fromBack) {
    if (!page) return;
    page.remove(); page = null; document.removeEventListener('keydown', onKey, true);
    if (pushed) { pushed = false; if (fromBack !== true && history.state && history.state.puenteGente) history.back(); }
  }
  addEventListener('popstate', () => { if (page && pushed) { pushed = false; close(true); } });
  function onKey(e) { if (e.key === 'Escape' && page) { e.stopPropagation(); close(); } }

  // Su perfil, como en Admin y Actividad
  function abrirPerfil(id, anchor) {
    const app = window.app;
    if (!app || !app.socket) return;
    app._isHoverPopup = false; app._hoverTarget = null; app._profilePopupAnchor = anchor;
    app.socket.emit('get-user-profile', { userId: id });
  }
  function cara(m) {
    const letra = () => el('span', 'pg-av', String(m.nombre || '?').trim().charAt(0).toUpperCase());
    if (!m.avatar) return letra();
    const i = el('img', 'pg-av'); i.src = m.avatar; i.alt = ''; i.loading = 'lazy'; i.decoding = 'async';
    i.addEventListener('error', () => i.replaceWith(letra()), { once: true });
    return i;
  }
  function fila(m) {
    const f = el('button', 'pg-fila'); f.type = 'button';
    const av = cara(m);
    const tx = el('span', 'pg-tx');
    tx.append(el('b', '', m.nombre), el('span', '', orden === 'activos'
      ? L(num(m.mensajes) + (m.mensajes === 1 ? ' mensaje' : ' mensajes') + ' · desde ' + mes(m.desde), `${num(m.mensajes) + (m.mensajes === 1 ? ' message' : ' messages')} · since ${mes(m.desde)}`)
      : L('@' + String(m.usuario || '').toLowerCase() + ' · en CV Chat desde ' + mes(m.desde), `@${String(m.usuario || '').toLowerCase()} · in CV Chat since ${mes(m.desde)}`)));
    f.append(av, tx);
    if (m.admin) f.appendChild(el('span', 'pg-rol', 'Admin'));
    f.addEventListener('click', () => abrirPerfil(m.id, f.querySelector('.pg-av') || f));
    return f;
  }
  function pintar() {
    if (!page || !gente) return;
    page.querySelectorAll('.pg-chip').forEach((b) => b.classList.toggle('actual', b.dataset.o === orden));
    const box = page.querySelector('.pg-lista');
    const q = sinTildes(busca.trim());
    const lista = gente.filter((m) => !q || sinTildes(m.nombre).includes(q) || sinTildes(m.usuario).includes(q));
    // (por las letras: ",,kjh" va con la k; los nombres sin letras ni numeros, al final)
    const letras = (m) => sinTildes(m.nombre).replace(/^[^\p{L}\p{N}]+/u, '') || '￿';
    const porNombre = (a, b) => letras(a).localeCompare(letras(b), 'es', { sensitivity: 'base' });
    if (orden === 'activos') lista.sort((a, b) => (b.mensajes - a.mensajes) || porNombre(a, b));
    else if (orden === 'az') lista.sort(porNombre);
    else lista.sort((a, b) => (Date.parse(b.desde || 0) || 0) - (Date.parse(a.desde || 0) || 0));
    box.textContent = '';
    if (!lista.length) { box.appendChild(el('div', 'pm-sin', q ? L('No hay nadie con ese nombre.', "There's nobody with that name.") : L('Todavía no hay nadie.', "There's nobody yet."))); return; }
    const frag = document.createDocumentFragment();
    for (const m of lista) frag.appendChild(fila(m));
    box.appendChild(frag);
  }

  function open() {
    if (invitado()) return;
    close();
    // Una sola pagina a la vez: se cierran Admin, Actividad y Guardados
    for (const id of ['puente-miembros', 'puente-actividad', 'puente-guardados']) {
      const otra = document.getElementById(id);
      if (otra) { const x = otra.querySelector('.pm-cerrar'); if (x) x.click(); else otra.remove(); }
    }
    const side = document.querySelector('aside.sidebar');
    page = el('div', 'puente-miembros puente-gente'); page.id = 'puente-gente';
    const small = mobile();
    if (small) page.classList.add('pm-celular');
    page.style.left = (small ? 0 : side ? side.getBoundingClientRect().right : 0) + 'px';
    const head = el('div', 'pm-head');
    const title = el('div', 'pm-titulo'); title.innerHTML = ICON;
    title.append(L('Miembros', 'Members'), el('span', 'pg-total', gente ? num(gente.length) : ''));
    const x = el('button', 'pm-cerrar'); x.type = 'button'; x.title = L('Cerrar (Esc)', 'Close (Esc)'); x.setAttribute('aria-label', L('Cerrar', 'Close'));
    x.innerHTML = X;
    x.addEventListener('click', () => close());
    head.append(title, x);
    const barra = el('div', 'pg-barra');
    const buscar = el('input', 'pg-buscar'); buscar.type = 'search'; buscar.placeholder = L('Buscar a alguien del club', 'Search for someone in the club'); buscar.value = busca;
    buscar.setAttribute('aria-label', L('Buscar a alguien del club', 'Search for someone in the club')); buscar.autocomplete = 'off';
    buscar.addEventListener('input', () => { busca = buscar.value; pintar(); });
    const chips = el('div', 'pg-orden');
    for (const [o, label] of ORDENES) {
      const b = el('button', 'pg-chip', label); b.type = 'button'; b.dataset.o = o;
      b.addEventListener('click', () => { orden = o; pintar(); page && page.querySelector('.pg-cuerpo').scrollTo(0, 0); });
      chips.appendChild(b);
    }
    barra.append(buscar, chips);
    const cuerpo = el('div', 'pg-cuerpo');
    const box = el('div', 'pg-lista');
    box.appendChild(el('div', 'pm-sin', L('Cargando…', 'Loading…')));
    cuerpo.appendChild(box);
    page.append(head, barra, cuerpo);
    document.body.appendChild(page);
    document.addEventListener('keydown', onKey, true);
    if (small) { try { history.pushState({ puenteGente: 1 }, ''); pushed = true; } catch { /* sin historial */ } }
    else buscar.focus(); // (en el celular no: abriria el teclado)
    if (gente) pintar();
    fetch('/puente/api/actividad/miembros', { headers: { Authorization: 'Bearer ' + (token() || '') } })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((d) => {
        gente = Array.isArray(d && d.miembros) ? d.miembros : [];
        if (!page) return;
        const t = page.querySelector('.pg-total'); if (t) t.textContent = num(gente.length);
        pintar();
      }).catch(() => { if (page && !gente) { box.textContent = ''; box.appendChild(el('div', 'pm-sin', L('No se pudo cargar. Probá de nuevo en un rato.', "Couldn't load this. Try again in a while."))); } });
  }

  // El numero de miembros de arriba del menu (cv-menu-celu.js) es un boton para los que tienen cuenta: a los
  // administradores les abre Admin en "Miembros" y a los demas, esta lista. Lo arma el que llega segundo: este modulo,
  // cuando ya se sabe quien entro, o el menu, cuando ya tiene el numero (window.puenteGente.contador)
  function contador(info) {
    if (!info || info.tagName === 'BUTTON' || invitado()) return;
    const app = window.app;
    const admin = !!(app && app.user && app.user.isAdmin);
    const b = el('button', (info.className ? info.className + ' ' : '') + 'es-boton');
    b.type = 'button'; b.id = info.id; b.title = admin ? L('Ver la lista de miembros en Admin', 'See the member list in Admin') : L('Ver la lista de miembros', 'See the member list');
    b.append(...info.childNodes);
    b.addEventListener('click', () => {
      const a = window.app;
      if (a && a.user && a.user.isAdmin && window.puenteAdmin && window.puenteAdmin.miembros) window.puenteAdmin.miembros();
      else if (page) close(); else open();
    });
    info.replaceWith(b);
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || !app.user || !document.getElementById('channel-list')) { if (++tries < 120) setTimeout(wait, 500); return; }
    if (invitado()) return;
    window.puenteGente = { abrir: open, cerrar: () => close(), contador };
    contador(document.getElementById('puente-server-info'));
    // (al elegir un canal o un mensaje directo se vuelve al chat: momento 'antes-de-cambiar', cv-base.js)
    cvAl('antes-de-cambiar', () => { close(); });
    // Si se abre Admin, Actividad o Guardados, esta se cierra
    new MutationObserver(() => {
      if (page && (document.getElementById('puente-miembros') || document.getElementById('puente-actividad') || document.getElementById('puente-guardados'))) close();
    }).observe(document.body, { childList: true });
    addEventListener('resize', () => { if (page && !page.classList.contains('pm-celular')) { const s = document.querySelector('aside.sidebar'); page.style.left = (s ? s.getBoundingClientRect().right : 0) + 'px'; } });
  })();
});
