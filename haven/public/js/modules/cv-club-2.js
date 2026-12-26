// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// "＋ Agregar" en los selectores de emojis (el de la compu, #puente-rp, y el del celular, #emoji-picker): agregar un emoji o
// una pegatina al club con CV Coins, para todos (cv-pegatinas.js, tools/puente/agregar.js). Antes era "＋ Proponer": se
// votaba en #que-paso y la aprobaba un admin (el dueño la cambio el 6/12/2026).
cvTemprano('agregar-al-club', function () {
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  function boton(tipoDe) {
    const b = document.createElement('button');
    b.className = 'puente-prop-abrir';
    b.type = 'button';
    b.textContent = L('＋ Agregar', '＋ Add');
    b.title = L('Agregá un emoji o una pegatina para todo el club', 'Add an emoji or a sticker for the whole club');
    b.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); if (window.cvPegatinas) window.cvPegatinas.agregar(tipoDe()); });
    return b;
  }
  function decorar() {
    if (!token() || !window.cvPegatinas || !window.cvPegatinas.puede()) return;
    // El de la compu: solo el de escribir, no el de reaccionar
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
    // El del celular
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
  const BOTON = L('Poné una contraseña', 'Set a password'), BOTON_HAVEN = L('Cambiar contraseña', 'Change password');
  let estado = null, pidiendo = null, ultimo = 0, enviando = false, botonVisto = null;

  function api(p, body) {
    const h = { Authorization: 'Bearer ' + token() };
    const opts = body === undefined ? { headers: h } : { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, h), body: JSON.stringify(body) };
    return fetch('/puente/api/clave/' + p, opts).then(r => r.json().catch(() => ({})).then(d => ({ ok: r.ok, status: r.status, d: d || {} })))
      .catch(() => ({ ok: false, status: 0, d: { error: L('No hay conexión. Probá de nuevo.', 'No connection. Try again.') } }));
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
        const hint = el('small', 'settings-hint', L(`Tu cuenta se creó con ${estado.via === 'foro' ? 'el foro' : 'Discord'}: todavía no tiene contraseña.`, `Your account was created with ${estado.via === 'foro' ? 'the forum' : 'Discord'}: it has no password yet.`));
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
    if (!np) return L('Escribí la contraseña nueva.', 'Enter the new password.');
    if (np.length < 8) return L('La contraseña tiene que tener 8 caracteres o más.', 'The password must be at least 8 characters.');
    if (np.length > 128) return L('La contraseña puede tener hasta 128 caracteres.', 'The password can have up to 128 characters.');
    if (np !== conf) return L('Las dos contraseñas no coinciden.', "The two passwords don't match.");
    const u = usuario();
    if (u && np.toLowerCase().includes(u.toLowerCase())) return L('La contraseña no puede tener tu nombre de usuario adentro.', "The password can't contain your username.");
    return null;
  }
  async function mandar() {
    const problema = validar();
    if (problema) return decir(problema, 'error');
    if (enviando) return;
    enviando = true;
    const btn = $('change-password-btn'); if (btn) btn.disabled = true;
    decir(L('Mandando el código…', 'Sending the code…'));
    const r = await api('codigo', {});
    enviando = false; if (btn) btn.disabled = false;
    if (!r.ok) {
      if (r.status === 409) { estado = Object.assign({}, estado, { sinClave: false }); aplicar(); cargar(true).then(aplicar); }
      decir(r.d.error || L('No se pudo. Probá de nuevo.', "That didn't work. Try again."), 'error');
      if (r.d.sinEmail && window.puenteEmail) {
        const z = zona();
        if (z) { const b = el('button', 'btn-sm btn-full', L('Agregar mi email', 'Add my email')); b.type = 'button'; b.addEventListener('click', () => window.puenteEmail.open()); z.appendChild(b); }
      }
      return;
    }
    decir(L(`Te mandamos un código a ${r.d.email || 'tu email'}. Ponelo acá abajo.`, `We sent a code to ${r.d.email || 'your email'}. Enter it below.`));
    mostrarCodigo();
  }
  function mostrarCodigo() {
    const z = zona();
    if (!z) return;
    const g = el('div', 'form-group compact');
    const i = el('input'); i.type = 'text'; i.inputMode = 'numeric'; i.autocomplete = 'one-time-code'; i.maxLength = 7; i.placeholder = L('El código de 6 números', 'The 6-digit code');
    g.appendChild(i);
    const ok = el('button', 'btn-sm btn-full', L('Confirmar', 'Confirm')); ok.type = 'button';
    const otro = el('button', 'btn-sm btn-full', L('Mandar otro código', 'Send another code')); otro.type = 'button'; otro.style.marginTop = '6px';
    z.append(g, ok, otro);
    setTimeout(() => i.focus(), 50);
    const confirmar = async () => {
      const c = i.value.replace(/\D/g, '');
      if (c.length !== 6) return decir(L('El código tiene 6 números.', 'The code has 6 digits.'), 'error');
      const problema = validar();
      if (problema) return decir(problema, 'error');
      ok.disabled = true;
      const r = await api('poner', { codigo: c, password: $('new-password').value });
      ok.disabled = false;
      if (!r.ok) return decir(r.d.error || L('No se pudo. Probá de nuevo.', "That didn't work. Try again."), 'error');
      listo();
    };
    ok.addEventListener('click', confirmar);
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); confirmar(); } });
    otro.addEventListener('click', async () => {
      otro.disabled = true;
      const r = await api('codigo', {});
      if (r.ok) decir(L(`Listo: te mandamos otro a ${r.d.email || 'tu email'}.`, `Done: we sent another one to ${r.d.email || 'your email'}.`)); else decir(r.d.error || L('No se pudo.', "That didn't work."), 'error');
      setTimeout(() => { otro.disabled = false; }, 20000);
    });
  }
  function listo() {
    estado = Object.assign({}, estado, { sinClave: false }); ultimo = Date.now();
    for (const id of ['new-password', 'confirm-password']) { const x = $(id); if (x) x.value = ''; }
    aplicar();
    decir(L('✅ Listo, ya podés entrar con tu usuario y esta contraseña.', '✅ Done! You can now sign in with your username and this password.'), 'success');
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
    caja.append(el('div', 'pop-t', app ? L('¿Qué te parece la app?', 'What do you think of the app?') : L('¿Qué te parece CV Chat?', 'What do you think of CV Chat?')),
      el('div', 'pop-s', app ? L('Estás probando la app de CV Chat para Android antes que nadie. Contanos qué anda mal, qué falta o qué cambiarías: lo leemos todo y lo arreglamos en las próximas versiones.', "You're trying the CV Chat app for Android before anyone else. Tell us what's wrong, what's missing or what you'd change: we read everything and fix it in the next versions.")
        : L('Contanos qué anda mal, qué falta o qué cambiarías: lo leemos todo.', "Tell us what's wrong, what's missing or what you'd change: we read everything.")));
    let puntaje = null;
    const est = el('div', 'pop-estrellas'); est.setAttribute('aria-label', L('Puntaje (opcional)', 'Rating (optional)'));
    const bs = [1, 2, 3, 4, 5].map((n) => {
      const b = el('button', '', '★'); b.type = 'button'; b.setAttribute('aria-label', n + (n === 1 ? L(' estrella', ' star') : L(' estrellas', ' stars')));
      b.addEventListener('click', () => { puntaje = puntaje === n ? null : n; bs.forEach((x, i) => x.classList.toggle('si', !!puntaje && i < puntaje)); });
      est.appendChild(b); return b;
    });
    const t = el('textarea', 'pop-texto'); t.maxLength = 1500; t.placeholder = L('Ej.: las notificaciones no me llegan, me gustaría poder…', "E.g.: I'm not getting notifications, I'd like to be able to…");
    const acc = el('div', 'pop-acc');
    const no = el('button', 'pop-btn', L('Ahora no', 'Not now')); no.type = 'button';
    const si = el('button', 'pop-btn pop-si', L('Mandar', 'Send')); si.type = 'button';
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
      if (texto.length < 3) { t.focus(); return toast(L('Escribí qué te pareció.', 'Write what you think first.'), 'error'); }
      si.disabled = true; si.textContent = L('Mandando…', 'Sending…');
      try {
        const res = await fetch('/puente/api/opinion', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ls('haven_token') },
          body: JSON.stringify({ texto, puntaje, plataforma: plataforma(), version: ses('puente_app_v') || null }) });
        const r = await res.json().catch(() => null);
        if (!res.ok) throw new Error((r && r.error) || L('No se pudo mandar. Probá de nuevo.', "Couldn't send it. Try again."));
      } catch (err) { si.disabled = false; si.textContent = L('Mandar', 'Send'); return toast(err.message || L('No se pudo mandar. Probá de nuevo.', "Couldn't send it. Try again."), 'error'); }
      fin();
      ls('puente_opinion_pedida', '1');
      toast(L('¡Gracias! Lo vamos a leer.', "Thank you! We'll read it."), 'success');
      // En la app de Google Play: que la misma opinion llegue tambien a Google. En la prueba, a los comentarios privados
      // (los ve Google para aprobar la app); ya publicada (window.puentePlay, de instalar.js), como reseña, y solo si le
      // puso 4 o 5 estrellas. Se copia y se abre la pagina de la app en Play para pegarla
      const publicada = !!(window.puentePlay && window.puentePlay.publicada);
      if (ses('puente_app_play') && (!publicada || puntaje >= 4)) setTimeout(() => enPlay(texto, publicada), 600);
    });
    document.body.appendChild(fondo);
    setTimeout(() => t.focus(), 50);
  }
  const PLAY = 'https://play.google.com/store/apps/details?id=club.circulovicioso.chat';
  function enPlay(texto, publicada) {
    const fondo = el('div', 'pop-fondo');
    const caja = el('div', 'pop-caja'); caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-modal', 'true');
    caja.append(el('div', 'pop-t', publicada ? L('¿Nos dejás tu reseña en Google Play?', 'Would you leave us a review on Google Play?') : L('¿Nos ayudás con la app de CV Chat?', 'Would you help us with the CV Chat app?')),
      el('div', 'pop-s', publicada ? L('Nos ayuda un montón a que la encuentre más gente. Copiamos lo que escribiste: pegalo en tu reseña.', 'It really helps more people find it. We copied what you wrote: paste it into your review.')
        : L('Google aprueba la app según las opiniones que los testers dejan en Google Play. Copiamos lo que escribiste: pegalo en la página de la app, en "Comentarios privados para el desarrollador".', `Google approves the app based on the feedback testers leave on Google Play. We copied what you wrote: paste it on the app's page, under "Private feedback to developer".`)));
    const acc = el('div', 'pop-acc');
    const no = el('button', 'pop-btn', L('Ahora no', 'Not now')); no.type = 'button';
    const si = el('button', 'pop-btn pop-si', publicada ? L('Dejar mi reseña', 'Leave my review') : L('Pegarla en Google Play', 'Paste it on Google Play')); si.type = 'button';
    acc.append(no, si); caja.appendChild(acc); fondo.appendChild(caja);
    const fin = () => fondo.remove();
    no.addEventListener('click', fin);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) fin(); });
    si.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(texto); toast(L('Copiada: pegala en Google Play', 'Copied: paste it on Google Play'), 'success'); } catch { /* sin portapapeles: se abre igual */ }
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
  const num = (n) => (Number(n) || 0).toLocaleString(L('es-AR', 'en-GB'));
  // (la moneda del club, con "CV": el dueño, 6/12/2026; antes una "B")
  const MONEDA = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#e0a83a"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="#fff3c4" stroke-width="1.6" opacity=".8"/><path d="M11.8 10.1A2.7 2.7 0 1 0 11.8 13.9M13.4 9.4l1.7 5.2 1.7-5.2" fill="none" stroke="#5a3d06" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const TIPOS = { 'bienvenida': L('Bienvenida', 'Welcome'), 'primer-paso': L('Primeros pasos', 'First steps'), 'partida': L('Partida', 'Game'), 'partida-ganada': L('Partida ganada', 'Game won'), 'compu': L('Contra la compu', 'Against the computer'), 'compu-ganada': L('Le ganaste a la compu', 'You beat the computer'), 'desafio': L('Juego del día', 'Game of the day'), 'tiempo-hotel': L('Tiempo en CV Hotel', 'Time in CV Hotel'), 'dia-activo': L('Día activo', 'Active day'), 'racha': L('Racha', 'Streak'), 'semanal': L('Días charlando', 'Days chatting'), 'reacciones': L('Reacciones', 'Reactions'), 'podio': L('Podio de la semana', 'Weekly podium'), 'invitacion': L('Invitaciones', 'Invites'), 'ranking-primero': L('Primero en Curveball', 'First in Curveball'), 'cvclub': 'CV Club', 'conversion-hotel': L('Tus CV Coins del hotel', 'Your hotel CV Coins'), 'conversion-capa2': L('Tu plata de Capa 2', 'Your Capa 2 money'), 'foro-tema': L('Tema en el foro', 'Forum topic'), 'foro-respuesta': L('Respuesta en el foro', 'Forum reply'), 'foro-respondido': L('Te respondieron en el foro', 'Someone replied to you in the forum'), 'foro-megusta': L('Me gusta en el foro', 'Like in the forum'), 'foro-destacado': L('Tema destacado en el foro', 'Featured forum topic'), 'foro-articulo': L('Artículo premiado en el foro', 'Prize-winning forum article'), 'mercado-publicacion': L('Publicación en el Marketplace', 'Marketplace listing'), 'mercado-venta': L('Venta en el Marketplace', 'Marketplace sale'), 'mercado-compra': L('Compra en el Marketplace', 'Marketplace purchase'), 'mercado-opinion': L('Opinión en el Marketplace', 'Marketplace review'), 'mercado-destacar': L('Destacar en el Marketplace', 'Featured on the Marketplace'), 'color-semana': L('Color del nombre (7 días)', 'Name color (7 days)'), 'cvclub-regalo': L('Regalo de CV Club', 'CV Club gift'), 'color-semana-regalo': L('Regalo de color (7 días)', 'Color gift (7 days)'), 'torneo-inscripcion': L('Inscripción al torneo', 'Tournament entry'), 'torneo-devolucion': L('Devolución del torneo', 'Tournament refund'), 'torneo-premio': L('Premio del torneo', 'Tournament prize') };
  const tipoDe = (t) => TIPOS[t] || (/^capa2-/.test(t) ? 'Capa 2' : /^hotel-/.test(t) ? 'CV Hotel' : t);
  const JUEGOS = { truco: 'Truco', pool: 'Pool', ajedrez: L('Ajedrez', 'Chess'), funball: 'Funball', curveball: 'Curveball', globalsiege: 'GlobalSiege' };
  // Los primeros pasos y el detalle de cada movimiento los escribe el servidor (monedas.js, monedas-fuentes.js,
  // torneo.js, cvclub.js...), en castellano: aca, como se dicen en ingles. Lo que no esta en la lista queda igual
  const PASOS_EN = { bienvenida: 'Confirm your email', muneco: 'Make your character in CV Hotel', mensaje: 'Write your first message in a channel (paid the next day)', partida: 'Play a game against another person',
    sala: 'Put 3 pieces of furniture in a CV Hotel room', foro: 'Post your first topic in the forum (200 characters or a photo; paid the next day)', mercado: 'Post something on the Marketplace (with a photo; paid the next day)' };
  const JUEGO_EN = (n) => (n === 'Ajedrez' ? 'Chess' : n);
  const DETALLES_EN = [
    [/^Bienvenida al confirmar el email$/, 'For confirming your email'], [/^Uniste tu cuenta del foro$/, 'You linked your forum account'],
    [/^Tu primer mensaje en un canal$/, 'Your first message in a channel'], [/^Primera partida contra una persona$/, 'First game against a person'],
    [/^Armaste tu muñeco en CV Hotel$/, 'You made your character in CV Hotel'], [/^Decoraste una sala en CV Hotel$/, 'You decorated a CV Hotel room'],
    [/^Tu primer tema en el foro$/, 'Your first topic in the forum'], [/^Tu primera publicación en el Marketplace$/, 'Your first Marketplace listing'],
    [/^Día activo$/, 'Active day'], [/^(\d+) días seguidos$/, '$1 days in a row'], [/^(\d+) días? charlando$/, '$1 days chatting'],
    [/^(\d+) personas reaccionaron a tus mensajes$/, '$1 people reacted to your messages'], [/^Puesto (\d+) de la semana$/, 'Number $1 of the week'],
    [/^Tu invitado confirmó su cuenta$/, 'Your guest confirmed their account'], [/^Tu invitado ya usa CV Chat$/, 'Your guest now uses CV Chat'], [/^Tu invitado sigue en CV Chat$/, 'Your guest is still in CV Chat'],
    [/^Tiempo en CV Hotel$/, 'Time in CV Hotel'], [/^Tus monedas del hotel, pasadas a las del club$/, 'Your hotel coins, turned into club coins'],
    [/^Pintaste (?:la pared|el piso)$/, (s) => (s.includes('pared') ? 'You painted the wall' : 'You painted the floor')], [/^Vendiste (.+)$/, 'You sold $1'], [/^Aprobaron tu mueble (.+)$/, 'Your furniture was approved: $1'],
    [/^Primero en el ranking de Curveball$/, 'First in the Curveball ranking'], [/^Puesto (\d+) de la semana en (.+) \((\d+) (kills|XP)\)$/, 'Number $1 of the week in $2 ($3 $4)'],
    [/^Misiones del día en Hanzi Quest$/, "The day's missions in Hanzi Quest"], [/^Racha de (\d+) días en Hanzi Quest$/, '$1-day streak in Hanzi Quest'],
    [/^Tema nuevo en el foro$/, 'New topic in the forum'], [/^Respuesta en el foro$/, 'Reply in the forum'], [/^Te respondieron en el foro$/, 'Someone replied to you in the forum'],
    [/^Le gustó a alguien lo que escribiste en el foro$/, 'Someone liked what you wrote in the forum'], [/^Tu tema quedó destacado en el foro$/, 'Your topic was featured in the forum'],
    [/^Artículo premiado en el foro: /, 'Prize-winning forum article: '], [/^Dejaste tu opinión$/, 'You left your review'], [/^Destacar "(.*)" (\d+) días$/, 'Feature “$1” for $2 days'],
    [/^CV Club \(se renovó solo\)$/, 'CV Club (renewed automatically)'], [/^CV Club \((\d+) días\)$/, 'CV Club ($1 days)'], [/^Color del nombre por una semana$/, 'Name color for a week'],
    [/^Regalo de CV Club para (.+)$/, 'CV Club gift for $1'], [/^Regalo de color \((\d+) días\) para (.+)$/, 'Color gift ($1 days) for $2'],
    [/^Torneo de (\S+) del (.+)$/, (_s, j, d) => JUEGO_EN(j) + ' tournament, ' + d], [/^(\d+)° en el torneo de (\S+) del (.+)$/, (_s, n, j, d) => 'Number ' + n + ' in the ' + JUEGO_EN(j) + ' tournament, ' + d],
    [/^Te borraste del torneo del (.+)$/, 'You left the tournament, $1'], [/^El torneo del (.+) no se jugó$/, 'The tournament was not played, $1'],
    [/^Pegatina (.+)$/, 'Sticker $1'], [/^No se pudo agregar (.+)$/, "Couldn't add $1"],
  ];
  const enIngles = (d) => { for (const [forma, en] of DETALLES_EN) if (forma.test(d)) return d.replace(forma, en); return d; };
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
    panel = el('div', 'puente-monedas-panel' + (enCelular ? ' pmo-celular' : '')); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', L('Tus CV Coins', 'Your CV Coins'));
    const barra = el('div', 'pc-cab');
    barra.appendChild(el('span', 'pc-titulo', L('Tus CV Coins', 'Your CV Coins')));
    const x = el('button', 'pc-cerrar'); x.type = 'button'; x.setAttribute('aria-label', L('Cerrar', 'Close')); x.textContent = '✕';
    x.addEventListener('click', cerrar);
    barra.appendChild(x);
    panel.appendChild(barra);
    const cab = el('div', 'pmo-cab');
    const s = el('div', 'pmo-saldo'); s.innerHTML = MONEDA; s.appendChild(el('b', null, num(datos.saldo))); s.appendChild(el('span', null, 'CV Coins'));
    cab.appendChild(s);
    if (datos.modo !== 'activo') cab.appendChild(el('p', 'pmo-nota', L('Modo sombra: solo lo ven los administradores. Se anota todo lo que ganás y queda para cuando se lance.', 'Shadow mode: only administrators can see this. Everything you earn is recorded and kept for the launch.')));
    else cab.appendChild(el('p', 'pmo-nota', L('Las CV Coins del club: las mismas en el chat, en CV Hotel y en Capa 2.', "The club's CV Coins: the same ones in the chat, CV Hotel and Capa 2.")));
    cab.appendChild(el('p', 'pmo-nota', L(`Ganaste ${num(datos.ganado)} · gastaste ${num(datos.gastado)}`, `Earned ${num(datos.ganado)} · spent ${num(datos.gastado)}`)));
    // Tu semana (economia-publica.js tuSemana): lo que ganaste por tu actividad y gastaste en 7 dias, al lado de la cuenta del
    // medio (solo lo ves vos; sin nada de nadie en particular)
    const sem = datos.semana;
    if (sem) {
      const t = el('p', 'pmo-semana');
      t.appendChild(el('b', null, L('Tu semana: ', 'This week: ')));
      t.appendChild(document.createTextNode(L(`ganaste ${num(sem.ganado)} por tu actividad y gastaste ${num(sem.gastado)}.` +
        (sem.personas >= 5 ? ` La cuenta del medio ganó ${num(sem.mediana)}` + (sem.superaA != null && sem.superaA >= 1 ? `; ganaste más que el ${sem.superaA}% de las que ganaron algo.` : '.') : ''), `you earned ${num(sem.ganado)} for your activity and spent ${num(sem.gastado)}.${sem.personas >= 5 ? ` The median account earned ${num(sem.mediana)}${sem.superaA != null && sem.superaA >= 1 ? `; you earned more than ${sem.superaA}% of those who earned any.` : '.'}` : ''}`)));
      cab.appendChild(t);
    }
    panel.appendChild(cab);
    // La economia del club, en vivo (economia-publica.js): arriba de todo (la opcion A que eligio el dueño el 9/12/2026)
    const eco = el('a', 'pmo-eco');
    eco.href = '/puente/economia';
    const ecoT = el('span', 'pmo-eco-t');
    ecoT.append(el('b', null, L('La economía del club, en vivo', 'The club economy, live')), el('span', null, L('Cuántas hay, de dónde salen, en qué se gastan y las Metas del club', 'How many there are, where they come from, what they are spent on and the club Goals')));
    eco.append(el('span', 'pmo-eco-ico', '📊'), ecoT, el('span', 'pmo-eco-ir', '›'));
    panel.appendChild(eco);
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
        club.appendChild(el('p', 'pmo-ganar-p', L(`Lo tenés hasta el ${d.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' })}${c.gratis ? ' (mes de regalo)' : ''}: tu estilo de nombre, banner, tema y forma del avatar se ven para todos.`, `You have it until ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'numeric' })}${c.gratis ? ' (free month)' : ''}: your name style, banner, theme and avatar shape are visible to everyone.`)));
        const l = el('label', 'pmo-club-auto'), x = document.createElement('input');
        x.type = 'checkbox'; x.checked = !!c.auto;
        x.addEventListener('change', () => fetch('/puente/api/cvclub/auto', { method: 'POST', headers: { Authorization: 'Bearer ' + tok(), 'Content-Type': 'application/json' }, body: JSON.stringify({ auto: x.checked }) }).then((r) => r.json()).then(pintarClub).catch(() => {}));
        l.append(x, el('span', null, L(`Renovar solo (${c.precio} CV Coins cada 30 días)`, `Renew automatically (${c.precio} CV Coins every 30 days)`)));
        club.appendChild(l);
      } else {
        club.appendChild(el('p', 'pmo-ganar-p', L(`Color, degradé y fuente del nombre, tema y banner del perfil, forma del avatar y la insignia ✨. ${c.precio} CV Coins por 30 días.`, `Name color, gradient and font, profile theme and banner, avatar shape and the ✨ badge. ${c.precio} CV Coins for 30 days.`)));
        const b = el('button', 'pmo-club-btn', c.saldo >= c.precio ? L(`Sumarme (${c.precio} CV Coins)`, `Join (${c.precio} CV Coins)`) : L(`Te faltan ${c.precio - c.saldo} CV Coins`, `You need ${c.precio - c.saldo} more CV Coins`));
        b.type = 'button'; b.disabled = c.saldo < c.precio;
        b.addEventListener('click', () => {
          b.disabled = true;
          fetch('/puente/api/cvclub/pagar', { method: 'POST', headers: { Authorization: 'Bearer ' + tok() } }).then((r) => r.json()).then((d) => {
            if (d && d.ok) { pintarClub(d); pedir().then((x) => { if (x && x.visible) { datos = x; pintar(); const sb = panel && panel.querySelector('.pmo-saldo b'); if (sb) sb.textContent = num(x.saldo); } }); }
            else b.textContent = (d && d.error) || L('No se pudo.', "That didn't work.");
          }).catch(() => { b.disabled = false; });
        });
        club.appendChild(b);
      }
      // Regalar CV Club (30d) o color semanal (7d) a otra persona
      const reg = el('details', 'pmo-regalar');
      reg.appendChild(el('summary', null, L('🎁 Regalar a alguien', '🎁 Give someone a gift')));
      let que = 'cvclub', seq = 0, tmr = null;
      const ops = el('div', 'pmo-reg-ops');
      const bClub = el('button', 'pmo-reg-op on', `CV Club (${c.precio})`); bClub.type = 'button';
      const bCol = el('button', 'pmo-reg-op', `Color 7d (${(c.color && c.color.precio) || 40})`); bCol.type = 'button';
      const elegir = (k) => { que = k; bClub.classList.toggle('on', k === 'cvclub'); bCol.classList.toggle('on', k === 'color'); };
      bClub.addEventListener('click', () => elegir('cvclub'));
      bCol.addEventListener('click', () => elegir('color'));
      ops.append(bClub, bCol);
      const inp = el('input', 'pmo-reg-in'); inp.type = 'search'; inp.placeholder = L('Buscar persona del club…', 'Search for a club member…');
      const res = el('div', 'pmo-reg-res'), msg = el('div', 'pmo-reg-msg');
      res.hidden = true;
      inp.addEventListener('input', () => {
        clearTimeout(tmr);
        const q = inp.value.trim();
        if (q.length < 2) { res.textContent = ''; res.hidden = true; return; }
        tmr = setTimeout(() => {
          const my = ++seq;
          fetch('/puente/api/cvclub/personas?q=' + encodeURIComponent(q), { headers: { Authorization: 'Bearer ' + tok() } })
            .then((r) => r.json()).then((d) => {
              if (my !== seq || !res.isConnected) return;
              res.textContent = '';
              const lista = (d && d.personas) || [];
              res.hidden = false;
              if (!lista.length) { const e = el('div', 'pmo-reg-cab', L('Sin resultados', 'No results')); res.appendChild(e); return; }
              res.appendChild(el('div', 'pmo-reg-cab', L('Personas del club', 'Club members')));
              for (const p of lista) {
                const it = el('button', 'pmo-reg-item'); it.type = 'button';
                if (p.avatar) { const im = el('img', 'pmo-reg-av'); im.src = p.avatar; im.alt = ''; im.loading = 'lazy'; it.appendChild(im); }
                else it.appendChild(el('span', 'pmo-reg-av', (p.nombre || p.usuario || '?').slice(0, 1).toUpperCase()));
                const txt = el('span', 'pmo-reg-t');
                txt.append(el('b', null, p.nombre || p.usuario), el('small', null, '@' + p.usuario));
                it.appendChild(txt);
                it.addEventListener('click', async () => {
                  const costo = que === 'cvclub' ? c.precio : ((c.color && c.color.precio) || 40);
                  const queTxt = que === 'cvclub' ? L('un mes de CV Club', 'a month of CV Club') : L('7 días de color de nombre', '7 days of name color');
                  if (typeof window.cvConfirmar === 'function' && !(await window.cvConfirmar(L(`¿Regalar ${queTxt} a ${p.nombre} por ${costo} CV Coins?`, `Give ${queTxt} to ${p.nombre} for ${costo} CV Coins?`)))) return;
                  it.disabled = true; msg.textContent = L('Enviando regalo…', 'Sending the gift…');
                  fetch('/puente/api/cvclub/regalar', { method: 'POST', headers: { Authorization: 'Bearer ' + tok(), 'Content-Type': 'application/json' }, body: JSON.stringify({ para: p.id, que }) })
                    .then((r) => r.json()).then((g) => {
                      if (g && g.ok) {
                        pintarClub(g);
                        pedir().then((x) => { if (x && x.visible) { datos = x; pintar(); const sb = panel && panel.querySelector('.pmo-saldo b'); if (sb) sb.textContent = num(x.saldo); } });
                        if (window.app && window.app.showToast) window.app.showToast(L(`¡Listo! Le regalaste ${queTxt} a ${p.nombre}`, `Done! You gave ${queTxt} to ${p.nombre}`), 'success');
                      } else { it.disabled = false; msg.textContent = (g && g.error) || L('No se pudo regalar.', "Couldn't send the gift."); }
                    }).catch(() => { it.disabled = false; msg.textContent = L('No se pudo regalar.', "Couldn't send the gift."); });
                });
                res.appendChild(it);
              }
            }).catch(() => {});
        }, 250);
      });
      reg.append(ops, inp, res, msg);
      club.appendChild(reg);

    };
    fetch('/puente/api/cvclub', { headers: { Authorization: 'Bearer ' + tok() }, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then(pintarClub).catch(() => club.remove());
    // los primeros pasos (mientras falte alguno) y como se gana mas
    const pasos = Array.isArray(datos.pasos) ? datos.pasos : [];
    if (pasos.some((p) => !p.hecho)) {
      const b = el('div', 'pmo-bloque');
      b.appendChild(el('div', 'pmo-bloque-t', L('Primeros pasos', 'First steps')));
      for (const p of pasos) {
        const f = el('div', 'pmo-paso' + (p.hecho ? ' hecho' : ''));
        f.append(el('span', 'pmo-paso-c', p.hecho ? '✓' : '○'), el('span', 'pmo-paso-t', L(p.texto, PASOS_EN[p.id] || p.texto)), el('span', 'pmo-paso-n', '+' + num(p.monedas)));
        b.appendChild(f);
      }
      lista.appendChild(b);
    }
    const g = el('details', 'pmo-bloque pmo-ganar');
    g.appendChild(el('summary', 'pmo-bloque-t', L('¿Cómo gano más?', 'How do I earn more?')));
    // (lo mismo que explica la Guía del club, en #monedas, mas corto; el dueño, 12/12/2026: al dia con todo lo nuevo)
    for (const t of [L('💬 Charlando y entrando seguido: 10 por cada día activo (un mensaje, una partida o 10 minutos en CV Chat) y 30 más cada 7 días seguidos. Cada semana, más por los días que escribiste y las reacciones que recibiste, y premios para los 3 que más participaron.', '💬 Chatting and coming by often: 10 for each active day (a message, a game or 10 minutes in CV Chat) and 30 more for every 7 days in a row. Each week, more for the days you wrote and the reactions you got, plus prizes for the 3 people who took part the most.'),
      L('🎮 Jugando partidas contra otras personas: Truco, Pool, Ajedrez, Curveball y GlobalSiege (contra la compu, un poco).', '🎮 Playing against other people: Truco, Pool, Chess, Curveball and GlobalSiege (a little less against the computer).'),
      L('🏆 En el torneo del fin de semana (sábado y domingo, a la hora que quieras): 100 más el pozo para el primero, 50 para el segundo y 25 para el tercero.', '🏆 In the weekend tournament (Saturday and Sunday, whenever you like): 100 plus the pot for first place, 50 for second and 25 for third.'),
      L('🎯 Con los premios de cada semana en CV Strike y Hanzi Quest, y 100 por salir primero en el ranking de Curveball (una vez por mes).', '🎯 With the weekly prizes in CV Strike and Hanzi Quest, and 100 for finishing first in the Curveball ranking (once a month).'),
      L('🏨 Estando en CV Hotel, y 🌆 trabajando en Capa 2 (taxi, delivery, colectivo, carreras) o con la renta de tus negocios.', '🏨 Spending time in CV Hotel, and 🌆 working in Capa 2 (taxi, delivery, bus, races) or with the income from your businesses.'),
      L('📝 Escribiendo en el foro: temas y respuestas, y más cuando otros te responden o les gusta tu tema. Un artículo útil puede llevarse 300, 500 o 1000.', '📝 Writing in the forum: topics and replies, and more when others reply to you or like your topic. A useful article can earn 300, 500 or 1000.'),
      L('🛍️ Usando el Marketplace: publicando (con foto), vendiendo y comprando (cuando se confirma la venta) y dejando tu opinión.', '🛍️ Using the Marketplace: posting (with a photo), selling and buying (once the sale is confirmed) and leaving your review.'),
      L('📨 Invitando amigos: 50 cuando confirman su cuenta, y más si se quedan.', '📨 Inviting friends: 50 when they confirm their account, and more if they stay.'),
      L('🛋️ Se gastan en CV Club o el color de tu nombre, regalos para otros, emojis y pegatinas para todo el club, muebles de CV Hotel, todo lo de Capa 2, destacar en el Marketplace, el torneo y las Metas del club.', '🛋️ You can spend them on CV Club or your name color, gifts for others, emojis and stickers for the whole club, CV Hotel furniture, everything in Capa 2, featuring a listing on the Marketplace, the tournament and the club Goals.'),
      L('📖 Todo explicado en la Guía del club, arriba de los canales, al lado de los miembros.', "📖 It's all explained in the Club guide, above the channels, next to the members.")]) g.appendChild(el('p', 'pmo-ganar-p', t));
    lista.appendChild(g);
    if (datos.movimientos && datos.movimientos.length) lista.appendChild(el('div', 'pmo-bloque-t pmo-movs-t', L('Movimientos', 'Activity')));
    if (!datos.movimientos || !datos.movimientos.length) lista.appendChild(el('div', 'pmo-vacio', L('Todavía no hay movimientos.', 'No activity yet.')));
    for (const m of datos.movimientos || []) {
      const f = el('div', 'pmo-fila'), izq = el('div', 'pmo-que');
      izq.appendChild(el('div', 'pmo-tipo', tipoDe(m.tipo)));
      const det = m.detalle ? (JUEGOS[m.detalle] || L(m.detalle, enIngles(m.detalle))) : '';
      const d = new Date(m.t);
      izq.appendChild(el('div', 'pmo-det', (det ? det + ' · ' : '') + d.toLocaleDateString(L('es-AR', 'en-GB'), { day: 'numeric', month: 'numeric' }) + ' ' + d.toLocaleTimeString(L('es-AR', 'en-GB'), { hour: '2-digit', minute: '2-digit' })));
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
    btn = el('button', 'puente-monedas-btn'); btn.id = 'puente-monedas-btn'; btn.type = 'button'; btn.title = L('Tus CV Coins', 'Your CV Coins');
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
