// Cartel "Agregá un email" en /app (email.js del puente), con el aspecto del de
// instalar la app: para quien todavia no tiene un email confirmado, que sirve
// para recuperar la contraseña. Se escribe a mano (llega un mail para
// confirmarlo) o se usa el de la cuenta de Discord. "Ahora no" lo vuelve a
// mostrar a los pocos dias (salvo que sea obligatorio: desde el 30/11/2026 hay que confirmarlo con el codigo que
// llega por mail para usar CV Chat). window.puenteEmail.open() lo abre desde la tarjeta
// de la cuenta, tambien para cambiar el email.
(function () {
  'use strict';
  const SNOOZE_KEY = 'puente_email_luego';
  const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
  const store = fn => { try { return fn(localStorage); } catch { return null; } };
  const token = () => store(s => s.getItem('haven_token'));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  // En ingles con el chat en ingles, o recien llegado de la pantalla de entrar en ingles (login.js, cv_entrar_en). Con
  // ?en=1 los errores del servidor tambien vienen en ingles (entrar-en.js)
  const en = () => {
    try {
      const i = window.i18n;
      if (i && (i.locale === 'en' || i.preference !== 'auto')) return i.locale === 'en' || i.preference === 'en';
      return sessionStorage.getItem('cv_entrar_en') === '1';
    } catch { return false; }
  };
  const L = (es, ingles) => (en() ? ingles : es);
  const call = (method, url, body) => fetch(url + (en() ? '?en=1' : ''), {
    method, headers: Object.assign({ Authorization: 'Bearer ' + token() }, body ? { 'Content-Type': 'application/json' } : {}),
    body: body ? JSON.stringify(body) : undefined,
  }).then(r => r.json().catch(() => ({})).then(d => ({ ok: r.ok, d })));

  // El campo y los botones con el aspecto de la app
  function styles() {
    if (document.getElementById('puente-email-css')) return;
    const s = el('style');
    s.id = 'puente-email-css';
    s.textContent = '#puente-email-modal .puente-email-form{display:flex;flex-direction:column;gap:.5rem;width:100%;max-width:22rem;margin:0 auto}' +
      '#puente-email-modal .puente-email-form input{box-sizing:border-box;width:100%;height:2.75rem;padding:0 .875rem;border:1px solid #2e2d32;' +
      'border-radius:.5rem;background:#121214;color:#dbdee1;font:inherit;font-size:1rem;outline:none}' +
      '#puente-email-modal .puente-email-form input:focus{border-color:#5865f2}' +
      '#puente-email-modal .puente-email-form button,#puente-email-modal .puente-email-discord{width:100%;height:2.75rem;margin:0}' +
      '#puente-email-modal .puente-email-discord{display:block;max-width:22rem;margin:0 auto;background:#5865f2;color:#fff;border:0}' +
      '#puente-email-modal .android-beta-promo-actions{margin-top:.75rem}' +
      '#puente-email-modal .puente-email-mas{display:flex;flex-wrap:wrap;justify-content:center;gap:.25rem 1rem;margin-top:.5rem}';
    document.head.appendChild(s);
  }

  let overlay = null;
  // Si la cuenta ya puede usar el chat (el email confirmado, o sin que haga falta): lo espera la Guia de la primera vez
  // (cv-club.js), para no taparle a quien recien se registra el codigo que tiene que poner
  let yaPuede = false;
  function close() {
    if (!overlay) return;
    if (!overlay.classList.contains('puente-email-obligatorio')) yaPuede = true;
    overlay.remove(); overlay = null;
  }
  // El email quedo confirmado: el chat vuelve a mirar si se puede escribir en el canal abierto (cv-reacciones-permisos.js)
  const confirmado = () => { try { document.dispatchEvent(new CustomEvent('puente-email-confirmado')); } catch { /* */ } };
  // Un juego que se abrio abajo del cartel (un enlace a un juego) y no dejo entrar por faltar esto (confirmados.js): se
  // carga de nuevo, y ahora si
  function reabrirJuego() {
    for (const f of document.querySelectorAll('#puente-juegos iframe')) { try { f.src = f.getAttribute('src'); } catch { /* queda como estaba */ } }
  }
  // Mientras es obligatorio, Escape no lo cierra, y si algo lo esconde vuelve a aparecer
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay && overlay.classList.contains('puente-email-obligatorio')) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  setInterval(() => {
    if (overlay && overlay.classList.contains('puente-email-obligatorio')) {
      if (!overlay.isConnected) document.body.appendChild(overlay);
      if (overlay.style.display !== 'flex') overlay.style.display = 'flex';
    }
  }, 1000);
  function snooze() { store(s => s.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS))); close(); }

  // state: { email, confirmado, discord, obligatorio, confirmar } ; msg: texto de resultado opcional ;
  // editar: mostrar el campo del email aunque haya uno esperando confirmacion (para cambiarlo)
  // Con state.confirmar (desde el 30/11/2026) el email tiene que quedar confirmado para usar CV Chat: el cartel no se
  // cierra hasta poner el codigo que llega por mail (o tocar su enlace), y ahi mismo se puede cambiar el email, por si
  // se puso uno que no sirve.
  function build(state, msg, editar) {
    close();
    styles();
    overlay = el('div', 'modal-overlay');
    overlay.id = 'puente-email-modal';
    overlay.style.display = 'flex';
    const card = el('div', 'modal android-beta-promo');

    const icon = el('div', 'android-beta-promo-icon', '✉️');
    icon.style.cssText = 'font-size:2.5rem;display:flex;align-items:center;justify-content:center';
    const badge = el('span', 'android-beta-promo-badge', L('TU CUENTA', 'YOUR ACCOUNT'));
    badge.style.background = 'var(--accent-bright,#5865f2)';
    const pending = !!state.email && !state.confirmado;
    // Obligatorio (PUENTE_EMAIL_OBLIGATORIO): sin email, o sin confirmarlo (state.confirmar), no se puede cerrar
    const forced = !!state.obligatorio && (!state.email || (!!state.confirmar && !state.confirmado));
    overlay.classList.toggle('puente-email-obligatorio', forced);
    // Esperando confirmacion: se pide el codigo (salvo que quiera cambiar el email)
    const conCodigo = pending && !editar;
    const title = el('h3', 'android-beta-promo-title', state.confirmado ? L('Tu email de recuperación', 'Your recovery email') : pending ? L('Confirmá tu email', 'Confirm your email')
      : forced ? L('Agregá tu email para seguir', 'Add your email to continue') : L('Agregá un email', 'Add an email'));
    const sub = el('p', 'android-beta-promo-subtitle', state.confirmado
      ? L('Tu email confirmado es ' + state.email + '. Si olvidás tu contraseña, te mandamos ahí un enlace para recuperarla.',
        'Your confirmed email is ' + state.email + ". If you forget your password, we'll send a link there to recover it.")
      : conCodigo
        ? L('Te mandamos un código de 6 números a ' + state.email + (forced ? '. Para usar CV Chat, ponelo acá' : '. Ponelo acá') + ' (o tocá el enlace del mail). Fijate también en la carpeta de spam.',
          "We've sent a 6-digit code to " + state.email + (forced ? '. To use CV Chat, enter it here' : '. Enter it here') + ' (or tap the link in the email). Check your spam folder too.')
        : pending
          ? L('Escribí el email que quieras usar y te mandamos ahí un código nuevo.', "Enter the email you want to use and we'll send a new code there.")
          : forced
            ? L('Para usar CV Chat necesitás un email que funcione: te mandamos un código para confirmarlo. Sirve también para recuperar tu contraseña y no se muestra a nadie.',
              "To use CV Chat you need an email that works: we'll send you a code to confirm it. It also lets you recover your password, and nobody else sees it.")
            : L('Si alguna vez perdés tu contraseña, te mandamos un enlace a este email para recuperarla. No se muestra a nadie.',
              "If you ever lose your password, we'll send a link to this email to recover it. Nobody else sees it."));

    const status = el('p', 'puente-email-msg', msg || '');
    status.style.cssText = 'margin:0 0 .75rem;font-size:.875rem;min-height:1.2em;color:var(--text-secondary,#b5bac1)';
    const parts = [icon, badge, title, sub, status];

    if (conCodigo) {
      // El codigo que llego por mail
      const form = el('form', 'puente-email-form');
      const input = el('input');
      input.inputMode = 'numeric'; input.autocomplete = 'one-time-code'; input.maxLength = 7; input.placeholder = '000000';
      input.style.cssText = 'text-align:center;letter-spacing:.2em;font-size:1.125rem';
      const listo = el('button', 'btn btn-accent android-beta-submit', L('Confirmar', 'Confirm'));
      listo.type = 'submit';
      form.append(input, listo);
      let mandando = false;
      const ir = () => {
        const c = input.value.replace(/\D/g, '');
        if (c.length !== 6) { status.textContent = L('El código tiene 6 números.', 'The code has 6 digits.'); return; }
        if (mandando) return;
        mandando = true; listo.disabled = true; status.textContent = L('Revisando…', 'Checking…');
        call('POST', '/puente/api/email/codigo', { codigo: c }).then(({ ok, d }) => {
          mandando = false; listo.disabled = false;
          if (!ok) { status.textContent = d.error || L('No se pudo. Probá de nuevo.', "That didn't work. Try again."); input.select(); return; }
          confirmado();
          // (a quien recien se registra: el aviso y al chat; antes le aparecia el formulario para cambiar el email)
          if (forced) { yaPuede = true; close(); reabrirJuego(); const a = window.app; if (a && a._showToast) a._showToast(L('¡Listo! Tu email quedó confirmado.', 'Done! Your email is confirmed.'), 'success'); return; }
          build(Object.assign({}, state, { email: d.email || state.email, confirmado: true }), L('¡Listo! Tu email quedó confirmado.', 'Done! Your email is confirmed.'));
          setTimeout(() => { if (overlay && !overlay.classList.contains('puente-email-obligatorio')) close(); }, 2500);
        }).catch(() => { mandando = false; listo.disabled = false; status.textContent = L('No hay conexión. Probá de nuevo.', 'No connection. Try again.'); });
      };
      form.addEventListener('submit', (e) => { e.preventDefault(); ir(); });
      input.addEventListener('input', () => { if (input.value.replace(/\D/g, '').length === 6) ir(); });
      // Otro codigo, o cambiar el email (por si el que puso no sirve)
      const mas = el('div', 'puente-email-mas');
      const otro = el('button', 'btn android-beta-promo-later', L('Mandar otro código', 'Send another code'));
      otro.type = 'button';
      otro.addEventListener('click', () => {
        otro.disabled = true; status.textContent = L('Mandando…', 'Sending…');
        call('POST', '/puente/api/email/reenviar').then(({ ok, d }) => {
          if (ok && d.confirmado) { confirmado(); build(Object.assign({}, state, { confirmado: true }), L('¡Listo!', 'Done!')); return; }
          status.textContent = ok ? L('Te mandamos otro código a ', "We've sent another code to ") + state.email + '.' : (d.error || L('No se pudo. Probá de nuevo en un rato.', "That didn't work. Try again in a while."));
          setTimeout(() => { otro.disabled = false; }, 20000);
        }).catch(() => { otro.disabled = false; status.textContent = L('No hay conexión. Probá de nuevo.', 'No connection. Try again.'); });
      });
      const cambiar = el('button', 'btn android-beta-promo-later', L('Cambiar el email', 'Change the email'));
      cambiar.type = 'button';
      cambiar.addEventListener('click', () => build(state, '', true));
      mas.append(otro, cambiar);
      parts.push(form, mas);
      setTimeout(() => input.focus(), 50);
    } else {
      // El email: agregarlo, cambiarlo (tambien el que espera confirmacion) o, ya confirmado, cambiarlo por otro
      const form = el('form', 'puente-email-form');
      const input = el('input');
      input.type = 'email'; input.required = true; input.maxLength = 200; input.autocomplete = 'email';
      input.placeholder = L('tu@email.com', 'you@email.com');
      const save = el('button', 'btn btn-accent android-beta-submit', state.confirmado ? L('Cambiar el email', 'Change the email') : L('Mandarme el código', 'Send me the code'));
      save.type = 'submit';
      form.append(input, save);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const value = input.value.trim();
        save.disabled = true; status.textContent = L('Mandando…', 'Sending…');
        call('POST', '/puente/api/email/guardar', { email: value }).then(({ ok, d }) => {
          save.disabled = false;
          if (!ok) { status.textContent = d.error || L('No se pudo. Probá de nuevo en un rato.', "That didn't work. Try again in a while."); return; }
          if (d.confirmado) { confirmado(); build(Object.assign({}, state, { email: value, confirmado: true }), L('¡Listo!', 'Done!')); return; }
          build(Object.assign({}, state, { email: value, confirmado: false }), L('Te mandamos un código a ', "We've sent a code to ") + value + '.');
        }).catch(() => { save.disabled = false; status.textContent = L('No hay conexión. Probá de nuevo.', 'No connection. Try again.'); });
      });
      parts.push(form);
      if (pending) {
        // (cambiando el que espera confirmacion: volver a poner el codigo que ya llego)
        const mas = el('div', 'puente-email-mas');
        const volver = el('button', 'btn android-beta-promo-later', L('Ya tengo el código', 'I already have the code'));
        volver.type = 'button';
        volver.addEventListener('click', () => build(state, ''));
        mas.appendChild(volver);
        parts.push(mas);
      }
      if (!state.confirmado) setTimeout(() => input.focus(), 50);
    }

    if (state.discord && !state.confirmado) {
      const or = el('div', '', L('o', 'or'));
      or.style.cssText = 'margin:.75rem 0;font-size:.8125rem;color:var(--text-muted,#80848e)';
      const dc = el('button', 'btn puente-email-discord', L('Usar el email de mi Discord', 'Use my Discord email'));
      dc.type = 'button';
      dc.addEventListener('click', () => {
        dc.disabled = true;
        call('POST', '/puente/api/email/discord').then(({ ok, d }) => {
          if (ok && d.url) { location.href = d.url; return; }
          dc.disabled = false; status.textContent = d.error || L('No se pudo. Probá de nuevo.', "That didn't work. Try again.");
        }).catch(() => { dc.disabled = false; status.textContent = L('No hay conexión. Probá de nuevo.', 'No connection. Try again.'); });
      });
      parts.push(or, dc);
    }

    if (!forced) {
      const actions = el('div', 'android-beta-promo-actions');
      const later = el('button', 'btn android-beta-promo-later', state.confirmado ? L('Cerrar', 'Close') : L('Ahora no', 'Not now'));
      later.type = 'button';
      later.addEventListener('click', () => (state.confirmado ? close() : snooze()));
      actions.appendChild(later);
      parts.push(actions);
    }

    card.append(...parts);
    overlay.appendChild(card);
    overlay.addEventListener('click', (e) => { if (e.target === overlay && !forced) (state.confirmado ? close() : snooze()); });
    document.body.appendChild(overlay);
  }

  function open(msg) {
    if (!token()) return;
    call('GET', '/puente/api/email/estado').then(({ ok, d }) => { if (ok) build(d, msg); }).catch(() => {});
  }
  window.puenteEmail = { open: () => open(), listo: () => yaPuede && !overlay };

  // Vuelta de Discord con el boton "Usar el email de mi Discord"
  const RESULTS = () => ({
    ok: L('¡Listo! Guardamos el email de tu cuenta de Discord.', "Done! We've saved the email of your Discord account."),
    'sin-email': L('Tu cuenta de Discord no tiene un email confirmado. Escribí uno acá.', "Your Discord account doesn't have a confirmed email. Enter one here."),
    'email-ocupado': L('El email de tu Discord ya está en uso en otra cuenta. Escribí otro.', 'Your Discord email is already in use on another account. Enter another one.'),
  });
  function fromUrl() {
    const q = new URLSearchParams(location.search);
    const r = q.get('puente_email');
    if (!r) return null;
    q.delete('puente_email');
    const rest = q.toString();
    history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    return RESULTS()[r] || L('No se pudo usar el email de Discord. Probá de nuevo.', "We couldn't use your Discord email. Try again.");
  }

  function maybeShow() {
    if (overlay) return;
    // No encima de otro cartel (el de instalar la app, los de Haven)
    const busy = [...document.querySelectorAll('.modal-overlay')].some(m => m.id !== 'puente-email-modal' && getComputedStyle(m).display !== 'none');
    if (busy) { setTimeout(maybeShow, 5000); return; }
    call('GET', '/puente/api/email/estado').then(({ ok, d }) => {
      if (!ok || d.confirmado || d.invitado) { yaPuede = true; return; } // (los invitados, jugar sin cuenta: sin email)
      // (sin email, o sin confirmar si hay que confirmarlo: no se puede dejar para despues)
      const forced = d.obligatorio && (!d.email || !!d.confirmar);
      const until = parseInt(store(s => s.getItem(SNOOZE_KEY)) || '0', 10);
      if (!forced && until > Date.now()) { yaPuede = true; return; } // "Ahora no" vale solo si ya puso uno o no es obligatorio
      build(d);
    }).catch(() => { yaPuede = true; });
  }

  const primera = !store(s => s.getItem('puente_ultimo_canal'));
  function start() {
    const msg = fromUrl();
    let tries = 0;
    (function wait() {
      if (!token()) { if (++tries < 120) setTimeout(wait, 5000); return; }
      if (msg) { setTimeout(() => open(msg), 1500); return; }
      // (la primera vez en este dispositivo, enseguida: es lo unico que falta para usar el chat)
      setTimeout(maybeShow, primera ? 1200 : 4000);
    })();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
