// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Celular: el menu lateral como el de la app de Discord. Una columna a la
// izquierda con el boton de mensajes directos y el icono del servidor (lo que
// se ve a la derecha cambia entre los canales y los mensajes directos), el
// nombre del servidor con la cantidad de miembros, y abajo la tarjeta del
// usuario con su avatar y el engranaje de ajustes. El tema (solo en pantallas
// chicas) se encarga del resto del aspecto.
cvTemprano('menu-lateral-celu', function () {
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const CHAT_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.48 3 2 6.94 2 11.8c0 2.4 1.1 4.57 2.88 6.16-.17 1.2-.7 2.36-1.6 3.27a.5.5 0 0 0 .4.86c1.9-.1 3.5-.8 4.66-1.62 1.13.33 2.35.52 3.66.52 5.52 0 10-3.94 10-8.8S17.52 3 12 3Z"/></svg>';

  const KEY_DM = 'puente_ultimo_dm', KEY_CANAL = 'puente_ultimo_canal_servidor';
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  const findCh = (code) => (window.app && Array.isArray(window.app.channels) ? window.app.channels.find(c => c && c.code === code) : null);
  const isDm = (ch) => !!(ch && ch.is_dm);

  // Pantalla de mensajes directos (si todavia no abriste ninguna conversacion):
  // la lista de conversaciones con su avatar, como "Amigos" en Discord
  function dmHome(show) {
    let box = document.getElementById('puente-dm-home');
    if (!show) { if (box) box.remove(); return; }
    const main = document.querySelector('[data-haven-region="main"]');
    if (!main) return;
    if (!box) { box = el('div', 'puente-dm-home'); box.id = 'puente-dm-home'; main.appendChild(box); }
    box.textContent = '';
    box.appendChild(el('div', 'puente-dm-home-title', (window.t ? window.t('cv.sidebar.dm') : 'Mensajes directos')));
    // Las solicitudes de mensajes (solicitudes, mas abajo en este archivo): la misma fila de la lista
    const sol = document.querySelector('#dm-list .puente-sol-fila-lista');
    if (sol) { const f = sol.cloneNode(true); f.addEventListener('click', () => sol.click()); box.appendChild(f); }
    const items = [...document.querySelectorAll('#dm-list .dm-item:not(.puente-dm-vacio):not(.puente-dm-oculto):not(.puente-dm-solicitud), #dm-list .puente-dm-foro')];
    if (!items.length) { box.appendChild(el('div', 'puente-dm-home-empty', 'Todavía no tenés mensajes directos. Para empezar uno, tocá el nombre de una persona y elegí "Mensaje".')); return; }
    for (const item of items) {
      const row = el('button', 'puente-dm-home-row');
      row.type = 'button';
      const av = item.querySelector('.puente-dm-avatar');
      row.appendChild(av ? av.cloneNode(true) : el('span', 'puente-dm-avatar', '?'));
      row.appendChild(el('span', 'puente-dm-home-name', ((item.querySelector('.channel-name') || {}).textContent || '').trim()));
      row.appendChild(el('span', 'puente-dm-home-chat', '💬'));
      row.addEventListener('click', () => { if (!item.dataset.code) item.click(); else if (window.app) window.app.switchChannel(item.dataset.code); });
      box.appendChild(row);
    }
  }

  // La pantalla "Mensajes directos" es una copia de la lista de la izquierda: cuando esa lista
  // cambia (se ocultan las conversaciones vacias, se agregan las del foro), se vuelve a armar.
  let dmHomeCuando = 0;
  document.addEventListener('puente-dm-lista', () => {
    clearTimeout(dmHomeCuando);
    dmHomeCuando = setTimeout(() => { if (document.getElementById('puente-dm-home')) dmHome(true); }, 80);
  });

  function goTo(dms) {
    const app = window.app;
    if (!app || typeof app.switchChannel !== 'function') return;
    const want = store(dms ? KEY_DM : KEY_CANAL);
    const ch = want && findCh(want);
    if (ch && isDm(ch) === dms) { dmHome(false); if (app.currentChannel !== want) app.switchChannel(want); return; }
    if (dms) { dmHome(true); return; }
    dmHome(false);
    // Sin canal guardado y viendo un mensaje directo: el primer canal de la lista
    const first = document.querySelector('#channel-list .channel-item[data-code]');
    if (first && isDm(findCh(app.currentChannel))) app.switchChannel(first.dataset.code);
  }

  // Recordar el ultimo canal y la ultima conversacion privada, y que la lista de
  // la izquierda siga a lo que se esta viendo (abrir un mensaje directo desde un
  // perfil muestra la lista de mensajes directos, como en Discord)
  function followChannels(showDms) {
    let tries = 0;
    (function wait() {
      const app = window.app;
      if (!app || typeof app.switchChannel !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
      const note = (code) => {
        const ch = findCh(code);
        if (!ch) return;
        store(isDm(ch) ? KEY_DM : KEY_CANAL, code);
        dmHome(false);
        showDms(isDm(ch));
      };
      // (al cambiar de canal: momento 'cambio', cv-base.js)
      cvAl('cambio', (code) => { try { note(code); } catch (err) { console.warn('[puente] canal:', err); } });
      if (app.currentChannel) note(app.currentChannel);
    })();
  }

  function build() {
    const sb = document.querySelector('[data-haven-region="navigation-sidebar"]');
    if (!sb || document.getElementById('puente-rail')) return !!sb;
    const rail = el('nav', 'puente-rail');
    rail.id = 'puente-rail';
    const dm = el('button', 'puente-rail-btn puente-rail-dm');
    dm.type = 'button';
    dm.title = (window.t ? window.t('cv.sidebar.dm') : 'Mensajes directos');
    dm.innerHTML = CHAT_ICON;
    const dmBadge = el('span', 'puente-rail-badge');
    dm.appendChild(dmBadge);
    const srv = el('button', 'puente-rail-btn puente-rail-server active');
    srv.type = 'button';
    srv.title = (document.querySelector('.brand-text') || {}).textContent || 'Servidor';
    const img = el('img');
    img.src = '/puente/icono-192.png';
    img.alt = '';
    img.onerror = () => { img.remove(); srv.textContent = (srv.title || 'S').charAt(0); };
    srv.appendChild(img);
    rail.append(dm, el('div', 'puente-rail-sep'), srv);
    sb.insertBefore(rail, sb.firstChild);
    // El icono propio de los mensajes (/puente/icono-mensajes.webp, no va al repositorio); si no esta, el dibujo
    const iconoPropio = (b) => { const im = el('img', 'puente-ico-img'); im.alt = ''; im.draggable = false; im.addEventListener('load', () => { b.querySelector('svg')?.remove(); b.classList.add('con-icono'); b.prepend(im); }); im.src = '/puente/icono-mensajes.webp?v=1'; };
    iconoPropio(dm);

    // En la PC, el mismo boton arriba de todo en la columna de servidores de Haven
    const bar = document.getElementById('server-bar');
    const home = document.getElementById('home-server');
    let pcDm = null, pcBadge = null;
    if (bar && home) {
      pcDm = el('div', 'server-icon puente-pc-dm');
      pcDm.title = (window.t ? window.t('cv.sidebar.dm') : 'Mensajes directos');
      pcDm.innerHTML = CHAT_ICON;
      pcBadge = el('span', 'puente-rail-badge');
      pcDm.appendChild(pcBadge);
      iconoPropio(pcDm);
      bar.insertBefore(pcDm, home);
      bar.insertBefore(el('div', 'server-separator puente-pc-sep'), home);
    }

    const showDms = (on) => {
      // (en el foro de CV Chat, sin los mensajes a la vista, el marcado es el foro: cv-foro.js)
      const foro = !on && !!(window.app && window.app._foroSeccion);
      sb.classList.toggle('puente-ver-dms', on);
      dm.classList.toggle('active', on);
      srv.classList.toggle('active', !on && !foro);
      if (pcDm) pcDm.classList.toggle('active', on);
      if (home) home.classList.toggle('puente-inactivo', on || foro);
      document.querySelectorAll('.puente-fo-btn').forEach(b => b.classList.toggle('active', foro));
      const list = document.getElementById('dm-list');
      if (on && list && list.style.display === 'none') document.getElementById('dm-toggle-header')?.click();
    };
    window.puenteVolverACanales = () => showDms(false);
    dm.addEventListener('click', () => showDms(true));
    srv.addEventListener('click', () => {
      showDms(false);
      // Viendo un mensaje directo: atras de la lista de canales, el ultimo canal donde estabas (como en la PC).
      // Cambiar de canal en el celular cierra la lista: se vuelve a abrir, para que se vean los canales
      const app = window.app;
      if (!app || !isDm(findCh(app.currentChannel))) return;
      goTo(false);
      const body = document.getElementById('app-body');
      const abrir = () => { if (body && !body.classList.contains('mobile-sidebar-open')) document.getElementById('mobile-menu-btn')?.click(); };
      setTimeout(abrir, 60); setTimeout(abrir, 400);
    });
    // En la PC, como Discord de escritorio, cambia toda la pantalla: los mensajes
    // directos abren la ultima conversacion privada (o una pantalla con todas) y
    // el servidor vuelve al ultimo canal donde estabas
    if (pcDm) pcDm.addEventListener('click', () => { showDms(true); goTo(true); });
    if (home) home.addEventListener('click', () => { showDms(false); goTo(false); });
    // "CV Chat" en la barra de arriba ("Chat" en la de abajo del celu, barra.js): los canales, aunque lo ultimo que se
    // vio fueran los mensajes directos. Esos se abren solo con su boton (el dueño, 5/12/2026)
    window.puenteAlServidor = () => { showDms(false); goTo(false); };
    followChannels(showDms);

    // El sobre de los mensajes directos arriba del menu del celular, entre las monedas y la campanita, como en la barra de
    // la PC: la columna de la izquierda ya no se ve (el dueño, 10/12/2026, la opcion A). Sus dos botones quedan escondidos
    // porque otras partes los tocan para abrir los mensajes (.puente-rail-dm) o volver a los canales (.puente-rail-server)
    const brand = sb.querySelector('.sidebar-header .brand');
    let sobreBadge = null;
    if (brand && !brand.querySelector('.puente-celu-dm')) {
      const sobre = el('button', 'puente-celu-dm');
      sobre.type = 'button';
      sobre.title = (window.t ? window.t('cv.sidebar.dm') : 'Mensajes directos');
      sobre.setAttribute('aria-label', (window.t ? window.t('cv.sidebar.dm') : 'Mensajes directos'));
      sobre.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7.5 8 5.5 8-5.5"/></svg>';
      sobreBadge = el('span', 'puente-celu-dm-n');
      sobreBadge.style.display = 'none';
      sobre.appendChild(sobreBadge);
      sobre.addEventListener('click', (e) => { e.stopPropagation(); showDms(true); });
      brand.appendChild(sobre);
    }

    // Mensajes directos sin leer: el numero tambien en el sobre
    const src = document.getElementById('dm-unread-badge');
    const sync = () => {
      const n = src && src.style.display !== 'none' ? src.textContent.trim() : '';
      for (const b of [dmBadge, pcBadge, sobreBadge]) {
        if (!b) continue;
        b.textContent = n;
        b.style.display = n && n !== '0' ? '' : 'none';
      }
    };
    if (src) new MutationObserver(sync).observe(src, { attributes: true, childList: true, characterData: true, subtree: true });
    sync();

    // Ajustes: el engranaje pasa a la tarjeta del usuario, como en Discord
    const gear = document.getElementById('mobile-settings-btn');
    const account = document.querySelector('[data-haven-region="account"]');
    if (gear && account) { gear.classList.add('puente-account-gear'); account.appendChild(gear); document.documentElement.classList.add('puente-gear-cuenta'); }
    return true;
  }

  // Nombre del servidor con "N miembros" y el avatar propio en la tarjeta de abajo
  async function details() {
    const tk = token();
    if (!tk) return false;
    const r = await fetch('/puente/api/estado', { headers: { Authorization: 'Bearer ' + tk } }).catch(() => null);
    if (!r || !r.ok) return false;
    const st = await r.json().catch(() => null);
    if (!st) return false;
    const brand = document.querySelector('[data-haven-region="navigation-sidebar"] .sidebar-header .brand');
    // Debajo del nombre del servidor: cuantos miembros hay en CV Chat, de un vistazo (se actualiza cada unos minutos)
    if (brand && typeof st.miembros === 'number') {
      const txt = st.miembros.toLocaleString(window.i18n && window.i18n.locale === 'en' ? 'en-US' : 'es-AR');
      const existing = document.getElementById('puente-server-info');
      if (existing) {
        const b = existing.querySelector('b');
        if (b) { if (b.textContent !== txt) b.textContent = txt; }
        else { existing.textContent = ''; existing.append(el('b', '', txt), (window.t ? window.t(st.miembros === 1 ? 'cv.sidebar.members_one' : 'cv.sidebar.members_many') : ' miembros')); }
      } else {
        const info = el('div', 'puente-server-info');
        info.append(el('b', '', txt), (window.t ? window.t(st.miembros === 1 ? 'cv.sidebar.members_one' : 'cv.sidebar.members_many') : ' miembros'));
        info.id = 'puente-server-info';
        brand.insertAdjacentElement('afterend', info);
        // (es un boton que abre la lista de miembros, y a los administradores Admin en "Miembros": cv-gente.js, si ya sabe
        // quien entro)
        try { if (window.puenteGente && window.puenteGente.contador) window.puenteGente.contador(info); } catch { /* queda el texto */ }
      }
    }
    const account = document.querySelector('[data-haven-region="account"]');
    if (account && !account.querySelector('.puente-account-avatar')) {
      const av = el('div', 'puente-account-avatar');
      if (st.avatar) { const i = el('img'); i.src = st.avatar; i.alt = ''; av.appendChild(i); }
      else av.textContent = String(st.haven || '?').charAt(0).toUpperCase();
      account.insertBefore(av, account.firstChild);
    }
    return true;
  }

  // Al guardar una foto de perfil nueva Haven solo cambia la vista previa del editor: aca se cambia
  // tambien la de la tarjeta de abajo y la de los mensajes propios ya cargados, sin recargar
  function fotoNueva(url) {
    const account = document.querySelector('[data-haven-region="account"]');
    const av = account && account.querySelector('.puente-account-avatar');
    if (av) {
      av.textContent = '';
      if (url) { const i = el('img'); i.src = url; i.alt = ''; av.appendChild(i); }
      else av.textContent = String((window.app && window.app.user && window.app.user.username) || '?').charAt(0).toUpperCase();
    }
    const me = window.app && window.app.user && window.app.user.id;
    if (me == null) return;
    document.querySelectorAll(`.message[data-user-id="${CSS.escape(String(me))}"]`).forEach(m => {
      const img = m.querySelector('img.message-avatar-img');
      const letra = m.querySelector('div.message-avatar');
      if (url && img) { img.src = url; img.style.display = ''; if (letra) letra.style.display = 'none'; }
      else if (url && letra) {
        const i = document.createElement('img');
        i.className = letra.className.replace(/\bdiscord-import-avatar\b/, '') + ' message-avatar-img';
        i.src = url; i.alt = letra.textContent; i.loading = 'lazy';
        letra.insertAdjacentElement('beforebegin', i);
        letra.style.display = 'none';
      } else if (!url && letra) { if (img) img.style.display = 'none'; letra.style.display = ''; }
    });
  }
  let triesFoto = 0;
  (function vigilarFoto() {
    const app = window.app;
    if (!app || typeof app._commitAvatarSettings !== 'function') { if (++triesFoto < 120) setTimeout(vigilarFoto, 1000); return; }
    // (momentos '_commitAvatarSettings' y '_commitAvatarSettings:listo', cv-base.js)
    let antes;
    cvAl('_commitAvatarSettings', function () { antes = this.user && this.user.avatar; });
    cvAl('_commitAvatarSettings:listo', function () {
      try { const ahora = this.user && this.user.avatar; if (ahora !== antes) fotoNueva(ahora || null); } catch (err) { console.warn('[puente] foto:', err); }
    });
  })();

  let tries = 0;
  (function wait() {
    const ok = build();
    if (!ok && ++tries < 120) { setTimeout(wait, 500); return; }
    let t2 = 0;
    (async function again() {
      if (await details()) {
        // Refresca la cantidad de miembros cada 3 minutos (y al volver a la pestaña si paso ese tiempo)
        let last = Date.now();
        const refrescar = () => {
          if (document.hidden || Date.now() - last < 3 * 60 * 1000) return;
          last = Date.now();
          details();
        };
        setInterval(refrescar, 3 * 60 * 1000);
        document.addEventListener('visibilitychange', refrescar);
        return;
      }
      if (++t2 < 60) setTimeout(again, 5000);
    })();
  })();
});

// La columna de la izquierda, siempre en el mismo orden: mensajes directos, separador, el logo del servidor (el chat),
// Foro, Juegos y Marketplace (el dueño, 3/12/2026; antes Marketplace, Juegos y Foro), y despues los atajos. Hasta el
// 12/12/2026 el codigo original tambien movia el logo cada vez que redibujaba la columna (por eso Marketplace y Juegos
// llegaron a quedar arriba del logo); ya no lo hace.
// Cada vez que algo cambia en la columna (la de la PC o la del celular), se vuelve a este orden.
cvTemprano('orden-columna', function () {
  const ponerDespues = (caja, desde) => {
    let antes = desde;
    for (const cls of PUENTE_ORDEN_COLUMNA) {
      const b = [...caja.children].find((x) => x.classList.contains(cls));
      if (!b) continue;
      if (antes.nextElementSibling !== b) antes.after(b);
      antes = b;
    }
  };
  function ordenar() {
    const bar = document.getElementById('server-bar'), home = document.getElementById('home-server');
    if (bar && home && home.parentNode === bar) {
      const hijo = (cls) => [...bar.children].find((x) => x.classList.contains(cls));
      const dm = hijo('puente-pc-dm'), sep = hijo('puente-pc-sep');
      if (sep && home.previousElementSibling !== sep) bar.insertBefore(sep, home);
      if (dm && sep && sep.previousElementSibling !== dm) bar.insertBefore(dm, sep);
      ponerDespues(bar, home);
    }
    const rail = document.getElementById('puente-rail');
    const srv = rail && [...rail.children].find((x) => x.classList.contains('puente-rail-server'));
    if (srv) ponerDespues(rail, srv);
  }
  let pendiente = false;
  const obs = new MutationObserver(() => {
    if (pendiente) return;
    pendiente = true;
    queueMicrotask(() => { pendiente = false; try { ordenar(); } catch (err) { console.warn('[puente] columna:', err); } });
  });
  // La de la PC (#server-bar, de Haven) y la del celular (#puente-rail, la arma aviso.js mas tarde): cada una cuando aparece
  for (const id of ['server-bar', 'puente-rail']) {
    let t = 0;
    (function wait() {
      const caja = document.getElementById(id);
      if (!caja) { if (++t < 120) setTimeout(wait, 500); return; }
      obs.observe(caja, { childList: true });
      try { ordenar(); } catch (err) { console.warn('[puente] columna:', err); }
    })();
  }
});

// Celular: los mensajes directos como en la app de Discord. Arriba "Mensajes"
// (en vez del nombre del servidor) con un boton + para empezar una conversacion,
// y cada conversacion con el avatar de la otra persona, su nombre y hace cuanto
// fue la ultima actividad. Al tocar una, se abre en pantalla completa (en vez de
// la ventanita flotante de Haven), como en Discord.
cvTemprano('mensajes-directos-celu', function () {
  const mobile = () => window.innerWidth <= 768;
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const avatars = new Map(); // id de usuario -> { avatar, nombre }
  let asking = false;

  function ago(ts) {
    const t = typeof ts === 'number' ? ts : Date.parse(ts);
    if (!t) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + ' min';
    if (s < 86400) return Math.round(s / 3600) + ' h';
    if (s < 30 * 86400) return Math.round(s / 86400) + ' d';
    if (s < 365 * 86400) return Math.round(s / (30 * 86400)) + ' mes';
    return Math.round(s / (365 * 86400)) + ' a';
  }

  function loadAvatars(ids) {
    const missing = ids.filter(id => !avatars.has(id));
    const tk = token();
    if (!missing.length || !tk || asking) return;
    asking = true;
    fetch('/puente/api/avatares?ids=' + missing.join(','), { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d) { for (const id of missing) avatars.set(id, d[id] || { avatar: null }); decorate(); } })
      .catch(() => {}).finally(() => { asking = false; });
  }

  function decorate() {
    const app = window.app;
    const list = document.getElementById('dm-list');
    if (!app || !list || !Array.isArray(app.channels)) return;
    const ids = [];
    for (const item of list.querySelectorAll('.dm-item')) {
      const ch = app.channels.find(c => c && c.code === item.dataset.code);
      if (!ch) continue;
      const huerfano = !!(window.__puenteDmHuerfanos && window.__puenteDmHuerfanos.has(ch.code));
      const target = huerfano ? null : ch.dm_target;
      if (target && target.id) ids.push(target.id);
      let av = item.querySelector('.puente-dm-avatar');
      if (!av) {
        av = el('span', 'puente-dm-avatar');
        item.insertBefore(av, item.firstChild);
      }
      if (huerfano) {
        // Cuenta eliminada: no hay foto que mostrar (la del propio usuario confunde).
        const foto = av.querySelector('img'); if (foto) foto.remove();
        av.classList.add('puente-dm-avatar-huerfano');
        av.textContent = '?';
      } else {
        av.classList.remove('puente-dm-avatar-huerfano');
        const info = target && avatars.get(target.id);
        if (info && info.avatar && !av.querySelector('img')) { av.textContent = ''; const i = el('img'); i.src = info.avatar; i.alt = ''; av.appendChild(i); }
        else if (!av.querySelector('img')) av.textContent = ch.is_group ? '👥' : ((item.querySelector('.channel-name') || {}).textContent || '?').trim().charAt(0).toUpperCase();
      }
      let time = item.querySelector('.puente-dm-time');
      const when = ch.last_activity ? ago(ch.last_activity) : '';
      if (when) {
        if (!time) { time = el('span', 'puente-dm-time'); item.appendChild(time); }
        time.textContent = when;
      }
    }
    if (ids.length) loadAvatars([...new Set(ids)]);
  }

  function header(app) {
    // En la PC: "Mensajes directos" y el + arriba de la columna, en el cuadro de la cabecera que quedaba vacio en la vista
    // de mensajes directos (lo pidio el dueño el 9/12/2026), en vez de la fila de abajo (cv-chat.css, #puente-dms-cab)
    const cab = document.querySelector('[data-haven-region="navigation-sidebar"] .sidebar-header');
    if (cab && !document.getElementById('puente-dms-cab')) {
      const fila = el('div', 'puente-dms-cab');
      fila.id = 'puente-dms-cab';
      const mas = el('button', 'puente-dms-cab-mas');
      mas.type = 'button';
      mas.title = 'Nuevo mensaje';
      mas.setAttribute('aria-label', 'Nuevo mensaje');
      mas.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
      mas.addEventListener('click', (e) => { e.stopPropagation(); document.getElementById('new-group-dm-btn')?.click(); });
      fila.append(el('h2', 'puente-dms-cab-titulo', (window.t ? window.t('cv.sidebar.dm') : 'Mensajes directos')), mas);
      cab.appendChild(fila);
    }
    const pane = document.getElementById('dm-pane');
    if (!pane || document.getElementById('puente-dm-new')) return;
    const plus = el('button', 'puente-dm-new', '+');
    plus.id = 'puente-dm-new';
    plus.type = 'button';
    plus.title = 'Nuevo mensaje';
    plus.addEventListener('click', (e) => { e.stopPropagation(); document.getElementById('new-group-dm-btn')?.click(); });
    const head = document.getElementById('dm-toggle-header');
    if (head) {
      if (!document.getElementById('puente-dm-volver')) {
        const volver = el('button', 'puente-dm-volver');
        volver.id = 'puente-dm-volver';
        volver.type = 'button';
        volver.title = 'Volver a canales';
        volver.setAttribute('aria-label', 'Volver a canales');
        volver.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 18l-6-6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        volver.addEventListener('click', (e) => {
          e.stopPropagation();
          if (typeof window.puenteVolverACanales === 'function') window.puenteVolverACanales();
        });
        head.prepend(volver);
      }
      head.appendChild(plus);
      // Titulo corto como en Discord ("Mensajes"); el de Haven queda para la PC
      const label = head.querySelector('.section-label-text');
      if (label) { const short = el('span', 'puente-dm-title', 'Mensajes'); label.insertAdjacentElement('afterend', short); }
    }
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    const list = document.getElementById('dm-list');
    if (!app || !list) { if (++tries < 120) setTimeout(wait, 500); return; }
    header(app);
    new MutationObserver(() => decorate()).observe(list, { childList: true });
    // Cuando llega la lista de DMs huerfanos (mas abajo en este archivo), se saca la foto propia.
    document.addEventListener('puente-dm-huerfanos', () => decorate());
    decorate();
    setInterval(decorate, 60000); // "hace cuanto" al dia
    // Tocar una conversacion en el celular: pantalla completa, como Discord.
    // Haven ya sabe hacerlo con su ajuste "abrir mensajes directos en pantalla
    // completa": se activa solo durante ese toque y Haven hace el resto (en la PC
    // queda la ventanita flotante, como siempre).
    const KEY = 'haven_dm_fullscreen_default';
    list.addEventListener('click', (e) => {
      if (!mobile()) return;
      const item = e.target instanceof Element && e.target.closest('.dm-item');
      if (!item || e.target.closest('.dm-more-btn')) return;
      let before = null;
      try { before = localStorage.getItem(KEY); localStorage.setItem(KEY, 'true'); } catch { return; }
      setTimeout(() => {
        try { if (before === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, before); } catch { /* sin almacenamiento */ }
        // Por las dudas: si quedo abierto el panel, cerrarlo
        try { if (document.getElementById('app-body')?.classList.contains('mobile-sidebar-open')) app._closeMobilePanels?.(); } catch { /* nada */ }
      }, 0);
    }, true);
  })();
});
