// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Candadito en el # de los canales cerrados, como en Discord: los de Discord que
// @everyone no ve y los privados propios de Haven (el puente sabe cuales,
// /puente/api/canales-cerrados). Se vuelve a poner cada vez que Haven redibuja
// la lista de canales.
cvTemprano('candadito', function () {
  let locked = new Set();
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  function paint() {
    for (const item of document.querySelectorAll('#channel-list .channel-item[data-code]')) {
      const on = locked.has(item.dataset.code);
      if (item.classList.contains('puente-cerrado') !== on) item.classList.toggle('puente-cerrado', on);
    }
  }
  function load() {
    const tk = token();
    if (!tk) return;
    fetch('/puente/api/canales-cerrados', { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => (r.ok ? r.json() : null)).then(d => { if (d && Array.isArray(d.codigos)) { locked = new Set(d.codigos); paint(); } }).catch(() => {});
  }
  let tries = 0;
  (function wait() {
    const list = document.getElementById('channel-list');
    if (!list || !token()) { if (++tries < 120) setTimeout(wait, 500); return; }
    let pending = false;
    new MutationObserver(() => { if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; paint(); }); } })
      .observe(list, { childList: true, subtree: true });
    load();
    setInterval(load, 5 * 60 * 1000);
  })();
});

// La campanita adentro de la app (campana.js), a la derecha del nombre del servidor: las respuestas
// y menciones de CV Chat y las del foro, las mismas de la campanita de la web. El numerito se
// actualiza en el momento ("puente-campana"); al abrirla quedan vistas. Tocar un aviso lleva al
// mensaje, o al post del foro adentro de la app. En el celular la lista ocupa toda la pantalla.
cvTemprano('campanita', function () {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; return n; };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const celular = () => matchMedia('(max-width: 768px), (pointer: coarse)').matches;
  const CAMPANA = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-1.7 1.7A1 1 0 0 0 4 19.4h16a1 1 0 0 0 .7-1.7L19 16Z"/></svg>';
  let btn = null, badge = null, panel = null, n = 0;
  function ago(ms) {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    for (const [sec, one, many] of [[86400, L('día', 'day'), L('días', 'days')], [3600, L('hora', 'hour'), L('horas', 'hours')], [60, L('minuto', 'minute'), L('minutos', 'minutes')]]) if (s >= sec) { const k = Math.floor(s / sec); return L('hace ' + k + ' ' + (k === 1 ? one : many), `${k} ${k === 1 ? one : many} ago`); }
    return L('recién', 'just now');
  }
  function pintar() {
    if (!badge) return;
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.hidden = !n;
    if (btn) btn.title = n ? L('Notificaciones (' + n + ' sin leer)', `Notifications (${n} unread)`) : L('Notificaciones', 'Notifications');
  }
  function contar() {
    const tk = token(); if (!tk) return;
    fetch('/puente/api/campana', { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => (r.ok ? r.json() : null)).then(d => { if (d) { n = d.sinLeer || 0; pintar(); } }).catch(() => {});
  }
  function cerrar() {
    if (!panel) return;
    panel.remove(); panel = null;
    document.removeEventListener('mousedown', fuera, true); document.removeEventListener('keydown', tecla, true);
  }
  function fuera(e) { if (panel && !panel.contains(e.target) && !(btn && btn.contains(e.target))) cerrar(); }
  function tecla(e) { if (e.key === 'Escape') { e.stopPropagation(); cerrar(); } }
  function ir(a) {
    cerrar();
    const url = String(a.url || '');
    const foro = /^https?:\/\/foro\./.test(url);
    if (foro && window.puenteForo) { try { const u = new URL(url); window.puenteForo.abrir(u.pathname + u.search + u.hash); return; } catch { /* abajo */ } }
    if (!foro && window.puenteEnlaces && window.puenteEnlaces.abrir(url)) return;
    // las monedas (CV Club, lo que se gano): se abre su panel, sin recargar
    if (/^\/app\?monedas(=1)?$/.test(url) && window.puenteMonedas) { window.puenteMonedas.abrir(); return; }
    // ya esta en la app: "/app" solo no lleva a ningun lado (recargar reiniciaba todo)
    if (/^\/app\/?$/.test(url)) return;
    if (url) location.href = url;
  }
  function abrir() {
    if (panel) { cerrar(); return; }
    panel = el('div', 'puente-campana-panel' + (celular() ? ' pc-celular' : ''));
    panel.id = 'puente-campana-panel';
    const cab = el('div', 'pc-cab');
    cab.appendChild(el('span', 'pc-titulo', L('Notificaciones', 'Notifications')));
    const x = el('button', 'pc-cerrar'); x.type = 'button'; x.setAttribute('aria-label', L('Cerrar', 'Close')); x.textContent = '✕';
    x.addEventListener('click', cerrar);
    cab.appendChild(x);
    const lista = el('div', 'pc-lista');
    lista.appendChild(el('div', 'pc-vacio', L('Cargando…', 'Loading…')));
    panel.append(cab, lista);
    if (!celular() && btn) {
      const r = btn.getBoundingClientRect();
      panel.style.top = (r.bottom + 6) + 'px';
      panel.style.left = Math.max(8, Math.min(r.left - 8, innerWidth - 400)) + 'px';
    }
    document.body.appendChild(panel);
    document.addEventListener('mousedown', fuera, true); document.addEventListener('keydown', tecla, true);
    fetch('/puente/api/campana', { headers: { Authorization: 'Bearer ' + token() } })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status))).then(d => {
        if (!panel) return;
        lista.textContent = '';
        const avisos = (d && d.avisos) || [];
        if (!avisos.length) lista.appendChild(el('div', 'pc-vacio', L('Todavía no tenés notificaciones. Acá vas a ver cuando te respondan o te mencionen, en CV Chat y en el foro.', "No notifications yet. You'll see replies and mentions here, from CV Chat and the forum.")));
        for (const a of avisos) {
          const it = el('button', 'pc-item' + (a.leido ? '' : ' pc-nueva')); it.type = 'button';
          it.appendChild(el('span', 'pc-icono', a.origen === 'foro' ? '🗨️' : a.origen === 'wiki' ? '📚' : '💬'));
          const tx = el('span', 'pc-textos');
          tx.appendChild(el('span', 'pc-t1', a.titulo));
          if (a.texto) tx.appendChild(el('span', 'pc-t2', a.texto));
          tx.appendChild(el('span', 'pc-t3', (a.origen === 'foro' ? L('Foro · ', 'Forum · ') : a.origen === 'wiki' ? 'Wiki · ' : 'CV Chat · ') + ago(a.fecha)));
          it.appendChild(tx);
          it.addEventListener('click', () => ir(a));
          lista.appendChild(it);
        }
        // Abierta: quedan vistas
        if (d && d.sinLeer) fetch('/puente/api/campana/leer', { method: 'POST', headers: { Authorization: 'Bearer ' + token() } }).catch(() => {});
        n = 0; pintar();
      }).catch(() => { if (panel) { lista.textContent = ''; lista.appendChild(el('div', 'pc-vacio', L('No se pudieron cargar las notificaciones.', "Couldn't load your notifications."))); } });
  }
  function poner() {
    const brand = document.querySelector('[data-haven-region="navigation-sidebar"] .sidebar-header .brand');
    if (!brand) return false;
    if (document.getElementById('puente-campana-btn')) return true;
    btn = el('button', 'puente-campana-btn'); btn.id = 'puente-campana-btn'; btn.type = 'button';
    btn.innerHTML = CAMPANA;
    badge = el('span', 'puente-campana-n'); badge.hidden = true;
    btn.appendChild(badge);
    btn.addEventListener('click', (e) => { e.stopPropagation(); abrir(); });
    brand.appendChild(btn);
    pintar();
    return true;
  }
  let tries = 0, enganchado = null;
  (function wait() {
    const app = window.app;
    if (!app || !app.socket || !token() || !poner()) { if (++tries < 120) setTimeout(wait, 500); return; }
    contar();
    if (enganchado !== app.socket) {
      enganchado = app.socket;
      app.socket.on('puente-campana', (d) => { n = (d && d.sinLeer) || 0; pintar(); });
      app.socket.on('connect', contar);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) contar(); });
    // Haven a veces vuelve a armar la barra: si se perdio el boton, se vuelve a poner
    setInterval(() => { if (!document.getElementById('puente-campana-btn')) poner(); }, 3000);
  })();
});

// Desde donde se entra (app de Android, app de PC, iPhone, navegador del celular o de la PC): se le
// avisa al servidor una vez por apertura, para la pagina "Miembros" (presencia.js)
cvTemprano('desde-donde', function () {
  const ses = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };
  const q = new URLSearchParams(location.search);
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let plataforma;
  if (window.puenteApp || /CVChat\//.test(ua)) plataforma = 'pc-app';
  else if (q.get('app') === 'android' || q.get('app') === 'play' || ses('puente_app_android') || ses('puente_app_play') ||
    /^android-app:\/\/club\.circulovicioso\.chat/.test(document.referrer || '')) plataforma = 'android-app';
  else if (ios && instalada) plataforma = 'iphone-app';
  else plataforma = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || ios ? 'celular-web' : 'pc-web';
  window.__puentePlataforma = plataforma; // (para los errores y la velocidad: mas abajo)
  let tries = 0;
  (function avisar() {
    let tk = null;
    try { tk = localStorage.getItem('haven_token'); } catch { /* sin almacenamiento */ }
    if (!tk) { if (++tries < 60) setTimeout(avisar, 2000); return; }
    fetch('/puente/api/presencia', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk }, body: JSON.stringify({ plataforma }) }).catch(() => {});
  })();
});
