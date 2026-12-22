// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// "Está escribiendo…" como en Discord (escribiendo.js): los tres puntitos que
// laten, y los nombres en negrita: "Fulano está escribiendo…", "Fulano y Mengano
// están escribiendo…", "A, B y C están escribiendo…", "Varias personas están
// escribiendo…". Junta a los que escriben en la app y en Discord (desde Discord
// dura 10 segundos, como alla); el de cada uno se va cuando llega su mensaje.
// Desde Haven 4.26 Haven lleva la cuenta de quien escribe en cada canal (app-typing.js) y la
// dibuja con _typingRender como texto solo: se dibuja encima con los puntitos, junto con los de
// Discord, abajo del chat.
cvTemprano('escribiendo', function () {
  const typers = new Map(); // clave -> { nombre, hasta }
  let timer = null;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DOTS = '<span class="puente-escribe-puntos" aria-hidden="true"><i></i><i></i><i></i></span>';
  // Los que escriben segun Haven en ese canal (4.26: app-typing.js)
  const deHaven = (code) => { try { const a = window.app; return code && a && typeof a._typingNames === 'function' ? a._typingNames(code) : []; } catch { return []; } };
  function render() {
    const box = document.getElementById('typing-indicator');
    if (!box) return;
    const now = Date.now();
    for (const [k, v] of typers) if (v.hasta <= now) typers.delete(k);
    clearTimeout(timer);
    const app = window.app;
    const names = [...new Set([...deHaven(app && app.currentChannel), ...[...typers.values()].map(v => v.nombre)])];
    if (!names.length) { box.innerHTML = ''; box.classList.remove('puente-escribe'); return; }
    const b = n => `<b>${esc(n)}</b>`;
    const text = names.length === 1 ? L(`${b(names[0])} está escribiendo…`, `${b(names[0])} is typing…`)
      : names.length === 2 ? L(`${b(names[0])} y ${b(names[1])} están escribiendo…`, `${b(names[0])} and ${b(names[1])} are typing…`)
        : names.length === 3 ? L(`${b(names[0])}, ${b(names[1])} y ${b(names[2])} están escribiendo…`, `${b(names[0])}, ${b(names[1])} and ${b(names[2])} are typing…`)
          : L('Varias personas están escribiendo…', 'Several people are typing…');
    box.innerHTML = DOTS + `<span class="puente-escribe-texto">${text}</span>`;
    box.classList.add('puente-escribe');
    if (!typers.size) return; // los de Haven: Haven vuelve a dibujar cuando se vencen
    const next = Math.min(...[...typers.values()].map(v => v.hasta));
    timer = setTimeout(render, Math.max(200, next - now + 50));
  }
  function add(app, username, ms) {
    if (!username) return;
    const u = app._lastOnlineUsers && app._lastOnlineUsers.find(x => x.username === username || x.displayName === username);
    let nombre = username;
    try { if (u && app._getNickname) nombre = app._getNickname(u.id, username) || username; } catch { /* el nombre tal cual */ }
    typers.set(username, { nombre, hasta: Date.now() + ms });
    render();
  }
  function remove(name) {
    let hit = false;
    for (const [k, v] of typers) if (k === name || v.nombre === name) { typers.delete(k); hit = true; }
    if (hit) render();
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || !app.socket) { if (++tries < 120) setTimeout(wait, 500); return; }
    // (despues de que Haven dibuja quien escribe: momento '_typingRender:listo', cv-base.js)
    cvAl('_typingRender:listo', () => { try { render(); } catch (err) { console.warn('[puente] escribiendo:', err); } });
    app.socket.on('puente-escribiendo', (d) => { if (d && d.channelCode === app.currentChannel) add(app, d.username, d.ms || 10000); });
    app.socket.on('new-message', (d) => { if (d && d.message && d.channelCode === app.currentChannel) remove(d.message.username); });
    // (al cambiar de canal se vacia: momento 'antes-de-cambiar', cv-base.js)
    cvAl('antes-de-cambiar', () => { typers.clear(); render(); });
  })();
});

// "Activá las notificaciones": casi nadie las tenia prendidas (estan escondidas
// en los ajustes) y sin ellas la gente vuelve a Discord para enterarse. A quien
// tiene la cuenta vinculada y todavia no eligio, un cartel abajo (como los de
// Haven) con "Activar", que usa el mismo alta de Haven. "Ahora no" lo esconde una
// semana. En iPhone/iPad las notificaciones solo andan con la app instalada, asi
// que ahi solo aparece dentro de la app.
//
// En la app de Android (desde la 1.1.0, un WebView: window.CVApp) no hay Web Push: los avisos los muestra la app y
// llegan por Firebase, cerrados con la clave publica de ese celular. El interruptor de Ajustes, el cartel y el
// "anotarse solo" hacen lo mismo pidiendo el permiso de Android (CVApp.pedirPermisoAvisos) y anotando el celular en el
// servidor ('register-fcm-token', con su clave: tools/puente/avisos-app.js), como Haven con la suscripcion web.
cvTemprano('activa-notificaciones', function () {
  const LATER_KEY = 'puente_notif_luego';
  const LATER_MS = 7 * 24 * 3600 * 1000;
  const storage = (fn) => { try { return fn(); } catch { return null; } };
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const C = window.CVApp && typeof window.CVApp.info === 'function' ? window.CVApp : null; // la app de Android
  if (!C) {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
    if (ios && !standalone) return;
    if (!ios && !/Android|Mobile/i.test(navigator.userAgent)) return; // en la PC no hay notificaciones del sistema (app-context.js, _sinPushEnCompu)
  }

  // Quien apaga las notificaciones push en Ajustes (el interruptor de Haven) no se vuelve a anotar solo
  const APAGADO_KEY = 'puente_push_apagado';
  document.addEventListener('change', (e) => {
    if (!e.isTrusted || !e.target || e.target.id !== 'push-notif-enabled') return;
    storage(() => (e.target.checked ? localStorage.removeItem(APAGADO_KEY) : localStorage.setItem(APAGADO_KEY, '1')));
  }, true);

  // El permiso ya esta dado (la app de Android lo pide al abrirse, o se dio antes) pero este celular
  // no esta anotado: sin cartel (el permiso no se vuelve a pedir) se anota como lo hace Haven, sin sus
  // carteles de error si falla. Una vez por dia como mucho.
  const REINTENTO_KEY = 'puente_push_intento';
  async function anotarSolo(app) {
    if (storage(() => localStorage.getItem(APAGADO_KEY))) return;
    if (Number(storage(() => localStorage.getItem(REINTENTO_KEY)) || 0) > Date.now()) return;
    try { if (await app._swRegistration.pushManager.getSubscription()) return; } catch { return; }
    if (!app.socket || !app.socket.connected) return;
    storage(() => localStorage.setItem(REINTENTO_KEY, String(Date.now() + 24 * 3600 * 1000)));
    try {
      const r = await fetch('/api/push/vapid-key');
      if (!r.ok) return;
      const { publicKey } = await r.json();
      const b64 = (publicKey + '='.repeat((4 - publicKey.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/');
      const clave = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const sub = await app._swRegistration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
      const j = sub.toJSON();
      app._pushSubscription = sub;
      app.socket.emit('push-subscribe', { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth }, scope: typeof app._pushScope === 'function' ? app._pushScope() : 'mentions' });
      const tg = document.getElementById('push-notif-enabled'); if (tg) tg.checked = true;
      storage(() => localStorage.removeItem(REINTENTO_KEY));
    } catch (err) { console.warn('[puente] notificaciones: no se pudo anotar este celular', err && err.message); }
  }

  // ── La app de Android ──
  const textoApp = (i, prendido) => (!i || !i.fcm || !i.clave ? L('Este celular no puede recibir notificaciones', "This phone can't receive notifications")
    : i.permisoAvisos === 'denied' ? L('Bloqueadas en los ajustes de Android', 'Blocked in the Android settings') : prendido ? L('Activadas', 'On') : L('Desactivadas', 'Off'));
  // Anota este celular en el servidor (si tiene el permiso y no las apago en Ajustes)
  async function anotarApp(app, forzar) {
    if (!app || (!forzar && storage(() => localStorage.getItem(APAGADO_KEY)))) return false;
    const i = await C.info().catch(() => null);
    window.__cvAvisosApp = i ? i.permisoAvisos : null;
    if (!i || !i.fcm || !i.clave || i.permisoAvisos !== 'granted') return false;
    app._fcmToken = i.fcm;
    if (!app.socket || !app.socket.connected) return false;
    app.socket.emit('register-fcm-token', { token: i.fcm, scope: typeof app._pushScope === 'function' ? app._pushScope() : 'mentions', pushKey: i.clave });
    return true;
  }
  async function activarApp(app) {
    const st = document.getElementById('push-notif-status'), tg = document.getElementById('push-notif-enabled');
    const antes = await C.info().catch(() => null);
    // (bloqueadas de antes: Android ya no pregunta, hay que prenderlas en sus ajustes)
    if (antes && antes.permisoAvisos === 'denied') {
      if (tg) tg.checked = false;
      if (st) st.textContent = textoApp(antes, false);
      if (app._showToast) app._showToast(L('Prendé las notificaciones de CV Chat en los ajustes de Android y volvé', 'Turn on CV Chat notifications in the Android settings and come back'), 'info');
      C.abrirAjustesAvisos();
      return false;
    }
    const p = await C.pedirPermisoAvisos();
    if (p !== 'granted') {
      if (tg) tg.checked = false;
      if (st) st.textContent = L('Desactivadas', 'Off');
      return false;
    }
    storage(() => localStorage.removeItem(APAGADO_KEY));
    const ok = await anotarApp(app, true);
    if (tg) tg.checked = ok;
    if (st) st.textContent = ok ? L('Activadas', 'On') : textoApp(await C.info().catch(() => null), false);
    return ok;
  }
  if (C) {
    // Ajustes → Notificaciones, en vez de lo de Web Push de Haven (momentos de cv-base.js; devolver false lo toma esta parte)
    cvAl('_setupPushNotifications', function () {
      const app = this;
      const tg = document.getElementById('push-notif-enabled'), st = document.getElementById('push-notif-status');
      const pintar = () => C.info().then((i) => {
        window.__cvAvisosApp = i ? i.permisoAvisos : null;
        const prendido = !!(i && i.fcm && i.clave && i.permisoAvisos === 'granted' && !storage(() => localStorage.getItem(APAGADO_KEY)));
        if (tg) { tg.disabled = false; tg.checked = prendido; }
        if (st) st.textContent = textoApp(i, prendido);
      }).catch(() => {});
      pintar();
      if (tg) tg.addEventListener('change', () => { if (tg.checked) app._subscribePush(); else app._unsubscribePush(); });
      // Cada vez que se abre, al reconectar y si Firebase cambia el token, se vuelve a anotar (como Haven con la web)
      const otraVez = () => { anotarApp(app, false).then(pintar); };
      if (app.socket) app.socket.on('connect', otraVez);
      window.addEventListener('cvapp-token', otraVez);
      // (al volver de los ajustes de Android, por si las prendieron ahi)
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') otraVez(); });
      otraVez();
      return false;
    }, { primero: true });
    cvAl('_subscribePush', function () { activarApp(this).catch(() => {}); return false; }, { primero: true });
    cvAl('_unsubscribePush', function () {
      const app = this, st = document.getElementById('push-notif-status');
      storage(() => localStorage.setItem(APAGADO_KEY, '1'));
      if (app._fcmToken && app.socket) app.socket.emit('unregister-fcm-token', { token: app._fcmToken });
      if (st) st.textContent = L('Desactivadas', 'Off');
      return false;
    }, { primero: true });
  }

  async function checkApp() {
    const app = window.app;
    if (!app || !app.socket) return;
    const i = await C.info().catch(() => null);
    window.__cvAvisosApp = i ? i.permisoAvisos : null;
    if (!i || !i.fcm || !i.clave || i.permisoAvisos !== 'default') return; // (con permiso ya se anoto al abrir)
    if (storage(() => localStorage.getItem(APAGADO_KEY))) return;
    if (Number(storage(() => localStorage.getItem(LATER_KEY)) || 0) > Date.now()) return;
    const token = storage(() => localStorage.getItem('haven_token'));
    const st = await fetch('/puente/api/estado', { headers: { Authorization: 'Bearer ' + token } }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (!st || !st.vinculado) return;
    if (document.getElementById('puente-vincular-capa') || document.getElementById('puente-notif')) return;
    show(app);
  }

  async function check() {
    if (C) return checkApp();
    if (Notification.permission === 'granted') {
      const app = window.app;
      if (app && app._swRegistration) await anotarSolo(app);
      return;
    }
    if (Notification.permission !== 'default') return;
    if (Number(storage(() => localStorage.getItem(LATER_KEY)) || 0) > Date.now()) return;
    const app = window.app;
    if (!app || typeof app._subscribePush !== 'function' || !app._swRegistration) return;
    try { if (await app._swRegistration.pushManager.getSubscription()) return; } catch { /* sigue */ }
    const token = storage(() => localStorage.getItem('haven_token'));
    const st = await fetch('/puente/api/estado', { headers: { Authorization: 'Bearer ' + token } }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (!st || !st.vinculado) return; // a los sin vincular primero se les pide eso
    if (document.getElementById('puente-vincular-capa') || document.getElementById('puente-notif')) return;
    show(app);
  }

  function show(app) {
    const box = document.createElement('div');
    box.id = 'puente-notif';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', L('Activar notificaciones', 'Turn on notifications'));
    const icon = document.createElement('div'); icon.className = 'pn-icono'; icon.textContent = '🔔';
    const txt = document.createElement('div'); txt.className = 'pn-texto';
    const t1 = document.createElement('b'); t1.textContent = L('Activá las notificaciones', 'Turn on notifications');
    const t2 = document.createElement('span'); t2.textContent = L('Enterate cuando te mencionan o te responden.', 'Find out when someone mentions you or replies to you.');
    txt.append(t1, t2);
    const btns = document.createElement('div'); btns.className = 'pn-botones';
    const yes = document.createElement('button'); yes.type = 'button'; yes.className = 'pn-si'; yes.textContent = L('Activar', 'Turn on');
    const no = document.createElement('button'); no.type = 'button'; no.className = 'pn-no'; no.textContent = L('Ahora no', 'Not now');
    btns.append(yes, no);
    box.append(icon, txt, btns);
    document.body.appendChild(box);
    no.addEventListener('click', () => { storage(() => localStorage.setItem(LATER_KEY, String(Date.now() + LATER_MS))); box.remove(); });
    yes.addEventListener('click', async () => {
      // El cartel se va enseguida: el pedido de permiso puede tardar (o no volver nunca, en
      // algunas apps), y no tiene que quedar trabado en la pantalla
      box.remove();
      if (C) {
        const ok = await activarApp(app).catch(() => false);
        if (ok && app._showToast) app._showToast(L('Listo: te vamos a avisar cuando te mencionen', "Done: we'll let you know when someone mentions you"), 'success');
        else if (!ok) storage(() => localStorage.setItem(LATER_KEY, String(Date.now() + LATER_MS)));
        return;
      }
      try { await Promise.race([app._subscribePush(), new Promise(r => setTimeout(r, 60000))]); } catch { /* Haven ya muestra el error */ }
      if (Notification.permission === 'granted' && app._showToast) app._showToast(L('Listo: te vamos a avisar cuando te mencionen', "Done: we'll let you know when someone mentions you"), 'success');
      else if (Notification.permission === 'default') storage(() => localStorage.setItem(LATER_KEY, String(Date.now() + LATER_MS)));
    });
  }

  const style = document.createElement('style');
  style.textContent = `
    #puente-notif { position: fixed; left: 50%; bottom: calc(5.5rem + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 100002;
      width: min(26rem, calc(100vw - 24px)); box-sizing: border-box; display: grid; grid-template-columns: auto 1fr; gap: .25rem .75rem; align-items: center;
      padding: .875rem 1rem; border-radius: .875rem; background: #2b2a30; color: #dbdee1; box-shadow: 0 10px 32px rgba(0,0,0,.5); animation: puente-fade .2s ease-out; }
    #puente-notif .pn-icono { grid-row: span 2; font-size: 1.75rem; }
    #puente-notif .pn-texto { display: flex; flex-direction: column; gap: .125rem; font-size: .875rem; line-height: 1.35; color: #b5bac1; }
    #puente-notif .pn-texto b { color: #f2f3f5; font-size: .9375rem; }
    #puente-notif .pn-botones { display: flex; gap: .5rem; justify-content: flex-end; }
    #puente-notif button { min-height: 2.25rem; padding: 0 1rem; border: 0; border-radius: .5rem; font: inherit; font-size: .875rem; font-weight: 600; cursor: pointer; }
    #puente-notif .pn-si { background: #d8336f; color: #fff; }
    #puente-notif .pn-si:hover { background: #e63e7b; }
    #puente-notif .pn-no { background: transparent; color: #b5bac1; }
    #puente-notif .pn-no:hover { color: #f2f3f5; }`;
  document.head.appendChild(style);

  // Un rato despues de entrar (que no sea lo primero que se ve)
  setTimeout(function loop(n) {
    if (window.app && (C ? window.app.socket : window.app._swRegistration)) { check(); return; }
    if ((n || 0) < 30) setTimeout(() => loop((n || 0) + 1), 2000);
  }, 20000);
});

// Invitaciones (invitaciones.js):
//  - Al entrar con una cuenta nueva que llego por un enlace de invitacion, se
//    anota quien la invito (el enlace lo guardo login.js).
//  - "🤝 Invitar gente" en la tarjeta de perfil propia (y el boton "Invitar usuarios"
//    de la columna derecha): tu enlace para copiar o compartir, y cuantas personas trajiste.
//  - Abajo, "Invitá a alguien de X": se pone su usuario (o el link de su posteo) y se arma la tarjeta con su
//    nombre y su foto (vistas.js, /app?hola=<usuario>&invita=<vos>, que tambien cuenta para tu medalla), para
//    responderle en X o copiar el link.
cvTemprano('invitaciones', function () {
  const CV_APP = window.cvConfig().app || 'CV Chat'; // (el nombre de la app; antes se escribia al servir aviso.js)
  const storage = (fn) => { try { return fn(); } catch { return null; } };
  const token = () => storage(() => localStorage.getItem('haven_token'));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  // Anotar quien invito (una sola vez)
  let tries = 0;
  (function claim() {
    const saved = storage(() => JSON.parse(localStorage.getItem('puente_invita') || 'null'));
    if (!saved) return;
    if (!token()) { if (++tries < 60) setTimeout(claim, 5000); return; }
    fetch('/puente/api/invitacion/reclamar', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ u: saved.u }) })
      .then(r => (r.ok ? r.json() : null)).then(d => {
        if (!d) return;
        storage(() => localStorage.removeItem('puente_invita'));
        if (d.ok && window.app && window.app._showToast) window.app._showToast(L(`¡Bienvenido! Te invitó ${d.nombre}`, `Welcome! ${d.nombre} invited you`), 'success');
      }).catch(() => { /* se vuelve a probar la proxima vez */ });
  })();

  // Ventana con el enlace propio
  function close() { document.getElementById('puente-invitar-capa')?.remove(); }
  async function open() {
    close();
    const back = el('div'); back.id = 'puente-invitar-capa';
    const box = el('div', 'pi-tarjeta');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    const x = el('button', 'pi-cerrar', '×'); x.type = 'button'; x.setAttribute('aria-label', L('Cerrar', 'Close')); x.addEventListener('click', close);
    box.append(x, el('div', 'pi-icono', '🤝'), el('h2', 'pi-titulo', L('Invitá a alguien a ' + CV_APP, `Invite someone to ${CV_APP}`)));
    box.appendChild(el('p', 'pi-texto', L('Mandale tu enlace. Cuando se cree la cuenta y confirme su email, cuenta para tu medalla 🤝 Reclutador (sube con 3, 10 y 25), y los que más traen salen cada semana en #que-paso.', 'Send them your link. Once they create their account and confirm their email, it counts towards your 🤝 Recruiter medal (it levels up at 3, 10 and 25), and the people who bring in the most are featured every week in #que-paso.')));
    const row = el('div', 'pi-fila');
    const input = el('input', 'pi-enlace'); input.readOnly = true; input.value = L('Cargando…', 'Loading…');
    const copy = el('button', 'pi-copiar', L('Copiar', 'Copy')); copy.type = 'button';
    row.append(input, copy);
    box.appendChild(row);
    const share = el('button', 'pi-compartir', L('Compartir', 'Share')); share.type = 'button';
    if (navigator.share) box.appendChild(share);
    const stats = el('p', 'pi-cuenta', '');
    box.appendChild(stats);
    const conX = seccionX(box);
    back.appendChild(box);
    back.addEventListener('click', (e) => { if (e.target === back) close(); });
    document.body.appendChild(back);
    const d = await fetch('/puente/api/invitacion/mia', { headers: { Authorization: 'Bearer ' + token() } }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (!d) { input.value = L('No se pudo cargar. Probá de nuevo.', "Couldn't load it. Try again."); return; }
    input.value = d.enlace;
    conX(d.enlace);
    stats.textContent = d.invitados
      ? L(`Ya trajiste ${d.invitados === 1 ? 'a 1 persona' : `a ${d.invitados} personas`}` + (d.pendientes ? ` (y ${d.pendientes} más que todavía no confirmaron su cuenta).` : '.'), `You've already brought in ${d.invitados === 1 ? '1 person' : `${d.invitados} people`}${d.pendientes ? ` (and ${d.pendientes} more who haven't confirmed their account yet).` : '.'}`)
      : d.pendientes ? L(`${d.pendientes === 1 ? 'Una persona entró' : `${d.pendientes} personas entraron`} con tu enlace y todavía no confirmó su cuenta.`, `${d.pendientes === 1 ? 'One person joined' : `${d.pendientes} people joined`} with your link, but the account isn't confirmed yet.`) : L('Todavía no trajiste a nadie: ¡estrená tu enlace!', "You haven't brought anyone in yet: try out your link!");
    const text = L(`Sumate a ${CV_APP}, el chat de la comunidad: ${d.enlace}`, `Join ${CV_APP}, the community chat: ${d.enlace}`);
    copy.addEventListener('click', () => {
      const done = () => { copy.textContent = L('¡Copiado!', 'Copied!'); setTimeout(() => { copy.textContent = L('Copiar', 'Copy'); }, 1800); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(d.enlace).then(done, () => { input.select(); document.execCommand('copy'); done(); });
      else { input.select(); document.execCommand('copy'); done(); }
    });
    share.addEventListener('click', () => { navigator.share({ title: CV_APP, text }).catch(() => {}); });
  }
  // ── Invitá a alguien de X ──
  // Su usuario (@fulano, fulano) o un link de X (de su perfil o de un posteo suyo: con el del posteo, el boton le
  // responde ahi mismo)
  const NO_SON = new Set(['home', 'i', 'intent', 'search', 'explore', 'notifications', 'messages', 'settings', 'share', 'compose', 'hashtag', 'login', 'signup', 'tos', 'privacy']);
  function deX(t) {
    t = String(t || '').trim();
    let m = /(?:^|\/\/|\b)(?:www\.|mobile\.)?(?:x|twitter)\.com\/@?([A-Za-z0-9_]{1,15})(?:\/status(?:es)?\/(\d{5,25}))?/i.exec(t);
    if (m) return NO_SON.has(m[1].toLowerCase()) ? null : { u: m[1], post: m[2] || null };
    m = /^@?([A-Za-z0-9_]{1,15})$/.exec(t);
    return m ? { u: m[1], post: null } : null;
  }
  const LOGO_X = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.67l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64Z"/></svg>';
  function seccionX(box) {
    const sec = el('div', 'pi-x');
    const tit = el('h3', 'pi-x-titulo'); tit.innerHTML = LOGO_X; tit.appendChild(document.createTextNode(L(' Invitá a alguien de X', ' Invite someone from X')));
    const ayuda = el('p', 'pi-x-texto', L('Poné su usuario o pegá el link de su posteo: te armamos una tarjeta con su nombre y su foto para responderle.', "Enter their username or paste the link to their post: we'll make you a card with their name and photo to reply to them."));
    const campo = el('input', 'pi-x-campo'); campo.type = 'text'; campo.placeholder = L('@usuario o link del posteo', '@username or post link');
    campo.autocomplete = 'off'; campo.autocapitalize = 'off'; campo.spellcheck = false; campo.setAttribute('aria-label', L('Usuario de X o link del posteo', 'X username or post link'));
    const vista = el('div', 'pi-x-vista'); vista.hidden = true;
    const img = el('img'); img.alt = ''; const carga = el('div', 'pi-x-carga', L('Armando la tarjeta…', 'Making the card…'));
    vista.append(img, carga);
    const nota = el('p', 'pi-x-nota', '');
    const botones = el('div', 'pi-x-botones'); botones.hidden = true;
    const resp = el('button', 'pi-x-responder'); resp.type = 'button';
    const copiar = el('button', 'pi-x-copiar', L('Copiar link', 'Copy link')); copiar.type = 'button';
    botones.append(resp, copiar);
    sec.append(tit, ayuda, campo, vista, nota, botones);
    box.appendChild(sec);
    let base = null, quien = null, ahora = null, espera = null;
    const enlace = () => `${base}/app?hola=${encodeURIComponent(ahora.u)}` + (quien ? `&invita=${encodeURIComponent(quien)}` : '');
    function mostrar() {
      clearTimeout(espera);
      const x = deX(campo.value);
      if (!campo.value.trim()) { ahora = null; vista.hidden = true; botones.hidden = true; nota.textContent = ''; nota.classList.remove('mal'); return; }
      if (!x) { ahora = null; vista.hidden = true; botones.hidden = true; nota.textContent = L('Ese no parece un usuario de X (letras, números y _, hasta 15).', "That doesn't look like an X username (letters, numbers and _, up to 15)."); nota.classList.add('mal'); return; }
      nota.classList.remove('mal');
      const igual = ahora && ahora.u.toLowerCase() === x.u.toLowerCase();
      ahora = x;
      resp.innerHTML = LOGO_X; resp.appendChild(document.createTextNode(x.post ? L(' Responder en X', ' Reply on X') : L(' Mencionarlo en X', ' Mention them on X')));
      nota.textContent = x.post ? L(`Así lo va a ver @${x.u} en X. El botón le responde a su posteo.`, `This is how @${x.u} will see it on X. The button replies to their post.`) : L(`Así lo va a ver @${x.u} en X. Para responderle a un posteo suyo, pegá el link del posteo.`, `This is how @${x.u} will see it on X. To reply to one of their posts, paste the link to the post.`);
      botones.hidden = !base;
      vista.hidden = false;
      if (igual) return;
      // (la tarjeta, cuando deja de escribir)
      vista.classList.add('cargando'); img.removeAttribute('src');
      espera = setTimeout(() => { img.src = '/puente/vista/hola.jpg?u=' + encodeURIComponent(x.u); }, 650);
    }
    img.addEventListener('load', () => vista.classList.remove('cargando'));
    img.addEventListener('error', () => { carga.textContent = L('No se pudo armar la tarjeta. Probá de nuevo.', "Couldn't make the card. Try again."); });
    campo.addEventListener('input', () => { carga.textContent = L('Armando la tarjeta…', 'Making the card…'); mostrar(); });
    campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); campo.blur(); } });
    resp.addEventListener('click', () => {
      if (!ahora || !base) return;
      const texto = ahora.post ? enlace() : `@${ahora.u} ${enlace()}`;
      const url = 'https://x.com/intent/tweet?' + (ahora.post ? 'in_reply_to=' + ahora.post + '&' : '') + 'text=' + encodeURIComponent(texto);
      window.open(url, '_blank', 'noopener');
    });
    copiar.addEventListener('click', () => {
      if (!ahora || !base) return;
      const t = enlace();
      const done = () => { copiar.textContent = L('¡Copiado!', 'Copied!'); setTimeout(() => { copiar.textContent = L('Copiar link', 'Copy link'); }, 1800); };
      const aMano = () => { const i = el('input'); i.value = t; document.body.appendChild(i); i.select(); try { document.execCommand('copy'); } catch { /* nada */ } i.remove(); done(); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, aMano); else aMano();
    });
    // cuando llega tu enlace: de ahi salen la direccion del chat y tu usuario (para que cuente para tu medalla)
    return (tuyo) => {
      try { const u = new URL(tuyo, location.origin); base = u.origin; quien = u.searchParams.get('invita'); } catch { base = location.origin; }
      mostrar();
    };
  }
  window.puenteInvitar = open;
  // El boton "Invitar usuarios" de la columna derecha abria la ventana de Haven (enlaces con
  // canales, usos y vencimiento), que mareaba: abre esta. Quien se registra ve todos los canales
  // abiertos igual, con o sin enlace. La de Haven sigue en Ajustes para los administradores.
  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element) || !e.target.closest('#right-btn-invite-popout')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    open();
  }, true);

  const style = el('style');
  style.textContent = `
    #puente-invitar-capa { position: fixed; inset: 0; z-index: 100012; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0,0,0,.7); animation: puente-fade .18s ease-out; }
    #puente-invitar-capa .pi-tarjeta { position: relative; width: 100%; max-width: 26rem; max-height: 100%; overflow-y: auto; box-sizing: border-box; padding: 1.75rem 1.5rem 1.25rem; border-radius: 1rem; background: #242429; color: #dbdee1; text-align: center; box-shadow: 0 16px 48px rgba(0,0,0,.5); }
    #puente-invitar-capa .pi-cerrar { position: absolute; top: .5rem; right: .75rem; border: 0; background: transparent; color: #b5bac1; font-size: 1.75rem; line-height: 1; cursor: pointer; }
    #puente-invitar-capa .pi-icono { font-size: 2.75rem; }
    #puente-invitar-capa .pi-titulo { margin: .5rem 0; font-size: 1.375rem; font-weight: 800; color: #f2f3f5; }
    #puente-invitar-capa .pi-texto { margin: 0 0 1rem; font-size: .9375rem; line-height: 1.45; color: #b5bac1; }
    #puente-invitar-capa .pi-fila { display: flex; gap: .5rem; }
    #puente-invitar-capa .pi-enlace { flex: 1 1 auto; min-width: 0; height: 2.75rem; padding: 0 .75rem; border: 1px solid #3a3940; border-radius: .5rem; background: #121214; color: #dbdee1; font: inherit; font-size: .875rem; }
    #puente-invitar-capa .pi-copiar, #puente-invitar-capa .pi-compartir { min-height: 2.75rem; padding: 0 1rem; border: 0; border-radius: .5rem; background: #5865f2; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
    #puente-invitar-capa .pi-copiar:hover, #puente-invitar-capa .pi-compartir:hover { background: #4752c4; }
    #puente-invitar-capa .pi-compartir { width: 100%; margin-top: .5rem; background: #4e5058; }
    #puente-invitar-capa .pi-cuenta { margin: 1rem 0 0; font-size: .9375rem; color: #f2f3f5; font-weight: 600; }
    #puente-invitar-capa .pi-x { margin-top: 1.25rem; padding-top: 1.1rem; border-top: 1px solid #3a3940; text-align: left; }
    #puente-invitar-capa .pi-x-titulo { display: flex; align-items: center; gap: .4rem; margin: 0 0 .35rem; font-size: 1.0625rem; font-weight: 800; color: #f2f3f5; }
    #puente-invitar-capa .pi-x-texto { margin: 0 0 .75rem; font-size: .875rem; line-height: 1.45; color: #b5bac1; }
    #puente-invitar-capa .pi-x-campo { width: 100%; box-sizing: border-box; height: 2.75rem; padding: 0 .75rem; border: 1px solid #3a3940; border-radius: .5rem; background: #121214; color: #f2f3f5; font: inherit; font-size: 1rem; }
    #puente-invitar-capa .pi-x-campo:focus { outline: none; border-color: #ff4f9a; }
    #puente-invitar-capa .pi-x-vista { position: relative; margin-top: .75rem; aspect-ratio: 1200 / 630; border-radius: .75rem; overflow: hidden; background: #121214; border: 1px solid #3a3940; }
    #puente-invitar-capa .pi-x-vista img { display: block; width: 100%; height: 100%; object-fit: cover; }
    #puente-invitar-capa .pi-x-carga { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; color: #b5bac1; font-size: .875rem; }
    #puente-invitar-capa .pi-x-vista.cargando img { visibility: hidden; }
    #puente-invitar-capa .pi-x-vista.cargando .pi-x-carga { display: flex; }
    #puente-invitar-capa .pi-x-nota { margin: .5rem 0 0; font-size: .8125rem; line-height: 1.4; color: #b5bac1; }
    #puente-invitar-capa .pi-x-nota:empty { display: none; }
    #puente-invitar-capa .pi-x-nota.mal { color: #f0b232; }
    #puente-invitar-capa .pi-x-botones { display: flex; gap: .5rem; margin-top: .75rem; }
    #puente-invitar-capa .pi-x-botones[hidden] { display: none; }
    #puente-invitar-capa .pi-x-responder, #puente-invitar-capa .pi-x-copiar { flex: 1 1 0; display: flex; align-items: center; justify-content: center; gap: .35rem; min-height: 2.75rem; padding: 0 .75rem; border: 0; border-radius: 999px; white-space: nowrap; font-size: .9375rem; font: inherit; font-weight: 700; cursor: pointer; }
    #puente-invitar-capa .pi-x-responder { background: #f2f3f5; color: #0f0f10; }
    #puente-invitar-capa .pi-x-responder:hover { background: #fff; }
    #puente-invitar-capa .pi-x-copiar { background: #4e5058; color: #fff; }
    #puente-invitar-capa .pi-x-copiar:hover { background: #6d6f78; }
    .puente-invitar-btn { display: flex; align-items: center; justify-content: center; gap: 6px; margin: 6px 0 2px; padding: 8px 10px; border-radius: 6px; background: #4e5058; color: #fff !important; font-weight: 600; font-size: 14px; text-decoration: none !important; border: 0; width: 100%; cursor: pointer; font-family: inherit; }
    .puente-invitar-btn:hover { background: #6d6f78; }
    .puente-profile-sheet .puente-invitar-btn { order: 1; }`;
  document.head.appendChild(style);
});
