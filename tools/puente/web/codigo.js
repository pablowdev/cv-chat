// El codigo por email al entrar desde un dispositivo nuevo (dospasos.js). Cuando el servidor contesta
// { puenteCodigo, ticket } en vez de la sesion, se pide el codigo aca, y la pagina (el inicio de sesion
// de Haven, o entrar con Discord o el foro) recibe la sesion como siempre: no se entera del paso.
// Con { app: true } (entrar con Discord o el foro a una cuenta con la app de codigos) pide el codigo de la app.
(function () {
  'use strict';
  if (window.__puenteCodigo) return;
  window.__puenteCodigo = true;
  const RUTAS = /\/api\/auth\/(login|totp\/validate)(\?|$)|\/puente\/api\/entrar\/(sesion|codigo)(\?|$)/;
  // En ingles con la pantalla en ingles: la de entrar (login.js, __cvEntrar) o la vuelta de Discord (entrar.html, que el
  // servidor manda con lang="en"). Con ?en=1 los errores del servidor tambien vienen en ingles (entrar-en.js)
  const en = () => (window.__cvEntrar ? window.__cvEntrar.en : document.documentElement.lang === 'en');
  const L = (es, ingles) => (en() ? ingles : es);
  const FIN = /Se venció|Demasiados|expired|Too many/; // (con estos errores hay que empezar de nuevo)
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const st = el('style');
  st.textContent = '#puente-codigo{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.65);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}'
    + '#puente-codigo .pc{width:100%;max-width:400px;padding:26px 24px 22px;border-radius:14px;background:#2b2d31;color:#dbdee1;box-shadow:0 16px 48px rgba(0,0,0,.5);text-align:center}'
    + '#puente-codigo h2{margin:0 0 8px;color:#f2f3f5;font-size:20px}#puente-codigo p{margin:0 0 14px;color:#b5bac1;font-size:14px}'
    + '#puente-codigo input{box-sizing:border-box;width:100%;margin:0 0 12px;padding:12px 14px;border:0;border-radius:8px;background:#1e1f22;color:#f2f3f5;font:inherit;font-size:18px;text-align:center;letter-spacing:.2em}'
    + '#puente-codigo input[type=email]{letter-spacing:normal;font-size:15px}'
    + '#puente-codigo button{width:100%;padding:12px;border:0;border-radius:8px;background:#5865f2;color:#fff;font:inherit;font-weight:600;cursor:pointer}#puente-codigo button:disabled{opacity:.6}'
    + '#puente-codigo .pc-sec{margin-top:10px;background:none;color:#949cf7;font-weight:400;font-size:13px;padding:4px}'
    + '#puente-codigo .pc-error{min-height:18px;margin:-4px 0 10px;color:#f23f43;font-size:13px}';
  document.head.appendChild(st);

  const post = (p, body) => origFetch('/puente/api/auth/codigo' + p + (en() ? '?en=1' : ''), { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(body) })
    .then(r => r.json().then(d => ({ ok: r.ok, d }))).catch(() => ({ ok: false, d: { error: L('No hay conexión. Probá de nuevo.', 'No connection. Try again.') } }));

  // Muestra el paso y resuelve con la sesion (o null si se cierra)
  function pedirCodigo(paso) {
    return new Promise((resolve) => {
      const viejo = document.getElementById('puente-codigo'); if (viejo) viejo.remove();
      const o = el('div'); o.id = 'puente-codigo';
      const box = el('div', 'pc'); o.appendChild(box); document.body.appendChild(o);
      const error = (t) => { box.querySelector('.pc-error').textContent = t || ''; };
      const cancelar = el('button', 'pc-sec', L('Cancelar', 'Cancel')); cancelar.type = 'button';
      cancelar.addEventListener('click', () => { o.remove(); resolve(null); });
      function codigo(email) {
        box.textContent = '';
        box.append(el('h2', null, L('Revisá tu email', 'Check your email')),
          el('p', null, paso.motivo === 'mail'
            // Entrar con un codigo por mail (clave.js): no se dice si la cuenta existe
            ? L(`Si tenés cuenta (en CV Chat o en el foro) con ese mail o usuario, te mandamos un código${email ? ' a ' + email : ''}. Ponelo acá para seguir.`,
              `If you have an account (on CV Chat or on the forum) with that email or username, we've sent you a code${email ? ' at ' + email : ''}. Enter it here to continue.`)
            : L(`Por seguridad, la primera vez que entrás desde este dispositivo te pedimos un código. Te lo mandamos a ${email || 'tu email'}${paso.noSalio ? ' (si no llega, tocá "Mandar otro")' : ''}.`,
              `For your security, we ask for a code the first time you sign in from this device. We've sent it to ${email || 'your email'}${paso.noSalio ? ' (if it doesn\'t arrive, tap "Send another code")' : ''}.`)));
        const i = el('input'); i.inputMode = 'numeric'; i.autocomplete = 'one-time-code'; i.maxLength = 7; i.placeholder = '000000';
        const b = el('button', null, L('Entrar', 'Sign in')); b.type = 'button';
        const otro = el('button', 'pc-sec', L('Mandar otro código', 'Send another code')); otro.type = 'button';
        box.append(i, el('div', 'pc-error'), b, otro, cancelar);
        setTimeout(() => i.focus(), 50);
        const ir = async () => {
          const c = i.value.replace(/\D/g, '');
          if (c.length !== 6) return error(L('El código tiene 6 números.', 'The code has 6 digits.'));
          b.disabled = true; error('');
          const r = await post('', { ticket: paso.ticket, codigo: c });
          b.disabled = false;
          if (!r.ok) { error(r.d.error || L('No se pudo.', "That didn't work.")); if (FIN.test(r.d.error || '')) b.disabled = true; return; }
          o.remove(); resolve(r.d);
        };
        b.addEventListener('click', ir);
        i.addEventListener('keydown', (e) => { if (e.key === 'Enter') ir(); });
        i.addEventListener('input', () => { if (i.value.replace(/\D/g, '').length === 6) ir(); });
        otro.addEventListener('click', async () => {
          otro.disabled = true;
          const r = await post('/reenviar', { ticket: paso.ticket });
          error(r.ok ? '' : r.d.error); if (r.ok) otro.textContent = L('Listo: te mandamos otro', "Done: we've sent another one");
          setTimeout(() => { otro.disabled = false; }, 20000);
        });
      }
      function sinEmail() {
        box.textContent = '';
        box.append(el('h2', null, L('Poné tu email', 'Enter your email')),
          el('p', null, L('Para entrar desde un dispositivo nuevo te mandamos un código por email. Tu cuenta todavía no tiene uno: ponelo y te mandamos el código ahí.',
            "To sign in from a new device we send you a code by email. Your account doesn't have an email yet: enter it and we'll send the code there.")));
        const i = el('input'); i.type = 'email'; i.autocomplete = 'email'; i.placeholder = L('tu@email.com', 'you@email.com');
        const b = el('button', null, L('Mandarme el código', 'Send me the code')); b.type = 'button';
        box.append(i, el('div', 'pc-error'), b, cancelar);
        setTimeout(() => i.focus(), 50);
        const ir = async () => {
          b.disabled = true; error('');
          const r = await post('/email', { ticket: paso.ticket, email: i.value });
          b.disabled = false;
          if (!r.ok) return error(r.d.error || L('No se pudo.', "That didn't work."));
          codigo(r.d.email);
        };
        b.addEventListener('click', ir);
        i.addEventListener('keydown', (e) => { if (e.key === 'Enter') ir(); });
      }
      function app() {
        box.textContent = '';
        box.append(el('h2', null, L('Código de tu app', 'Code from your app')),
          el('p', null, L('Tu cuenta tiene la verificación en dos pasos con una app de códigos. Poné el código de 6 números que muestra la app, o uno de tus códigos de respaldo.',
            'Your account uses two-step verification with a code app. Enter the 6-digit code the app shows, or one of your backup codes.')));
        const i = el('input'); i.autocomplete = 'one-time-code'; i.maxLength = 9; i.placeholder = '000000'; i.spellcheck = false;
        const b = el('button', null, L('Entrar', 'Sign in')); b.type = 'button';
        box.append(i, el('div', 'pc-error'), b, cancelar);
        setTimeout(() => i.focus(), 50);
        const ir = async () => {
          const c = i.value.replace(/\s/g, '');
          if (!/^\d{6}$/.test(c) && c.replace(/[^A-Za-z0-9]/g, '').length !== 8) return error(L('El código de la app tiene 6 números (el de respaldo, 8 letras y números).', 'The app code has 6 digits (a backup code has 8 letters and numbers).'));
          b.disabled = true; error('');
          const r = await post('', { ticket: paso.ticket, codigo: c });
          b.disabled = false;
          if (!r.ok) { error(r.d.error || L('No se pudo.', "That didn't work.")); if (FIN.test(r.d.error || '')) b.disabled = true; else i.select(); return; }
          o.remove(); resolve(r.d);
        };
        b.addEventListener('click', ir);
        i.addEventListener('keydown', (e) => { if (e.key === 'Enter') ir(); });
        i.addEventListener('input', () => { if (/^\d{6}$/.test(i.value.replace(/\s/g, ''))) ir(); });
      }
      if (paso.app) app(); else if (paso.sinEmail) sinEmail(); else codigo(paso.email);
    });
  }

  const origFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const r = await origFetch(input, init);
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!RUTAS.test(url) || !r.ok) return r;
    let d;
    try { d = await r.clone().json(); } catch { return r; }
    if (!d || !d.puenteCodigo || !d.ticket) return r;
    const final = await pedirCodigo(d);
    if (!final) return new Response(JSON.stringify({ error: L('Cancelaste el código.', 'You cancelled the code.') }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    return new Response(JSON.stringify(final), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
})();
