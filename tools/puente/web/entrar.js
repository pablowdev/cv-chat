// Pagina "Entrar con Discord" (/puente/entrar, vincular.js del puente).
//  ?listo=<codigo>  la cuenta ya estaba vinculada: se toma la sesion y a la app
//  ?nuevo=<codigo>  Discord sin cuenta: elegir el usuario, aceptar y crearla
//  ?error=<motivo>  algo no se pudo (cancelado, admin, 2fa, ban...)
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const q = new URLSearchParams(location.search);
  history.replaceState(null, '', location.pathname); // los codigos no quedan en el historial
  const API = '/puente/api/entrar/';
  // En ingles si el servidor la mando en ingles (entrar-en.js, paginaPropia: lo que ya viene escrito en la pagina)
  const en = document.documentElement.lang === 'en';
  const L = (es, ingles) => (en ? ingles : es);
  const conIdioma = (url) => url + (en ? '?en=1' : '');
  const note = (text, bad) => { const n = $('nota'); n.textContent = text; n.hidden = !text; n.classList.toggle('mal', !!bad); };
  const post = (url, body) => fetch(conIdioma(url), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(r => r.json().catch(() => ({})).then(d => ({ ok: r.ok, d })));
  const title = (t, sub) => { $('titulo').textContent = t; $('bajada').textContent = sub || ''; };
  const backToLogin = (text) => { $('ir').hidden = false; if (text) $('ir').textContent = text; };

  // La sesion, guardada igual que la guarda Haven al iniciar sesion
  function enter(d) {
    try {
      localStorage.setItem('haven_token', d.token);
      localStorage.setItem('haven_user', JSON.stringify(d.user));
    } catch {
      note(L('Tu navegador no deja guardar la sesión (¿modo privado?).', "Your browser won't let us keep you signed in (private mode?)."), true);
      return backToLogin();
    }
    // Vino a entrar desde la pagina de un juego (cs., worms.): vuelve ahi, ya con su cuenta
    if (!d.juego) return location.replace('/app');
    fetch(conIdioma(API + 'juego'), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + d.token }, body: JSON.stringify(d.juego) })
      .then(r => r.json()).then(x => location.replace(x.ir || '/app')).catch(() => location.replace('/app'));
  }

  const ERRORS = en ? {
    cancelado: ["It wasn't completed", 'You cancelled signing in with Discord.'],
    caducado: ['This step expired', 'It took too long. Tap "Sign in with Discord" again.'],
    discord: ["That didn't work", "Discord didn't answer properly. Try again in a moment."],
    admin: ['Sign in with your password', 'Administrator accounts sign in with username and password, for security.'],
    '2fa': ['Sign in with your password', 'Your account uses two-step verification: sign in with your username, password and the code.'],
    'con-historial': ['Sign in with your account', 'That Discord\'s history is already in a __PUENTE_APP__ account. Sign in with that account (with your username and password, or with an email code) and, if you want, link Discord again from "My account".'],
    ban: ["You can't sign in", 'This account is suspended on this server.'],
  } : {
    cancelado: ['No se completó', 'Cancelaste el inicio de sesión con Discord.'],
    caducado: ['Se venció el paso', 'Tardó demasiado. Volvé a tocar "Entrar con Discord".'],
    discord: ['No se pudo', 'Discord no respondió bien. Probá de nuevo en un momento.'],
    admin: ['Entrá con tu contraseña', 'Las cuentas de administrador entran con usuario y contraseña, por seguridad.'],
    '2fa': ['Entrá con tu contraseña', 'Tu cuenta tiene verificación en dos pasos: entrá con usuario, contraseña y el código.'],
    'con-historial': ['Entrá con tu cuenta', 'El historial de ese Discord ya está en una cuenta de __PUENTE_APP__. Entrá con esa cuenta (con tu usuario y contraseña, o con un código por mail) y, si querés, volvé a vincular Discord desde "Mi cuenta".'],
    ban: ['No podés entrar', 'Esta cuenta está suspendida en este servidor.'],
  };

  if (q.get('listo')) {
    title(L('Entrando…', 'Signing in…'));
    post('/puente/api/entrar/sesion', { codigo: q.get('listo') }).then(({ ok, d }) => {
      if (ok && d.token) return enter(d);
      title(L('Se venció el paso', 'This step expired'), d.error || L('Volvé a tocar "Entrar con Discord".', 'Tap "Sign in with Discord" again.')); backToLogin();
    }).catch(() => { title(L('No hay conexión', 'No connection'), L('Probá de nuevo.', 'Try again.')); backToLogin(); });
    return;
  }

  // El mail de este Discord ya es el de una cuenta: entrar a esa (el Discord nuevo queda unido), o crear otra
  function yaTenes(c, app) {
    const box = $('ya-tenes');
    $('ya-nombre').textContent = c.nombre;
    $('ya-usuario').textContent = '@' + c.usuario;
    if (c.avatar) $('ya-avatar').src = c.avatar; else $('ya-avatar').hidden = true;
    $('ya-texto').textContent = L(`El mail de este Discord es el de tu cuenta de ${app}. Entrá a esa: tus mensajes, tu foto y tus insignias siguen ahí, y desde ahora "Entrar con Discord" te lleva a ella.`,
      `This Discord's email is the one on your ${app} account. Sign in to that one: your messages, your picture and your badges are still there, and from now on "Sign in with Discord" takes you to it.`);
    title(L('Ya tenés una cuenta', 'You already have an account'), '');
    box.hidden = false;
    $('crear').hidden = true;
    $('ya-otra').addEventListener('click', () => { box.hidden = true; $('crear').hidden = false; title(L('Crear tu cuenta en ', 'Create your account on ') + app, L('Con tu cuenta de Discord, en un paso.', 'With your Discord account, in one step.')); });
    $('ya-entrar').addEventListener('click', () => {
      const b = $('ya-entrar');
      b.disabled = true; note('');
      post(API + 'existente', { codigo: q.get('nuevo') || code0 }).then(({ ok, d }) => {
        if (!ok || !d.listo) { b.disabled = false; return note(d.error || L('No se pudo. Probá de nuevo.', "That didn't work. Try again."), true); }
        title(L('Entrando…', 'Signing in…'));
        return post('/puente/api/entrar/sesion', { codigo: d.listo }).then(({ ok, d }) => {
          if (ok && d.token) return enter(d);
          b.disabled = false; note(d.error || L('No se pudo entrar. Volvé a tocar "Entrar con Discord".', 'We couldn\'t sign you in. Tap "Sign in with Discord" again.'), true);
        });
      }).catch(() => { b.disabled = false; note(L('No hay conexión. Probá de nuevo.', 'No connection. Try again.'), true); });
    });
  }
  const code0 = q.get('nuevo');

  if (q.get('nuevo')) {
    const code = q.get('nuevo');
    title(L('Crear tu cuenta', 'Create your account'), '');
    fetch(API + 'nuevo?codigo=' + encodeURIComponent(code) + (en ? '&en=1' : '')).then(r => r.json().then(d => ({ ok: r.ok, d }))).then(({ ok, d }) => {
      if (!ok) { title(L('Se venció el paso', 'This step expired'), d.error || ''); return backToLogin(); }
      title(L('Crear tu cuenta en ', 'Create your account on ') + d.app, L('Con tu cuenta de Discord, en un paso.', 'With your Discord account, in one step.'));
      if (d.avatar) $('avatar').src = d.avatar; else $('avatar').hidden = true;
      $('nombre').textContent = d.nombre;
      $('discord').textContent = '@' + d.discord;
      $('usuario').value = d.usuario;
      $('crear').hidden = false;
      $('otras').hidden = false;
      if (d.existente) yaTenes(d.existente, d.app);
      if (d.juego) { // vino de la pagina de un juego: el que ya tiene cuenta vuelve ahi y entra con su usuario
        $('ir').href = d.juego.url;
        const a = $('otras').querySelector('a');
        a.href = d.juego.url;
        a.textContent = L('¿Ya tenés cuenta? Volvé a ' + d.juego.nombre + ' y entrá con tu usuario', 'Already have an account? Go back to ' + d.juego.nombre + ' and sign in with your username');
      }
      // Las condiciones: las mismas que muestra Haven al registrarse
      $('terminos').addEventListener('click', (e) => { e.preventDefault(); window.open('/?terminos=1', '_blank', 'noopener'); });
    }).catch(() => { title(L('No hay conexión', 'No connection'), L('Recargá la página.', 'Reload the page.')); backToLogin(); });
    $('crear').addEventListener('submit', (e) => {
      e.preventDefault();
      const btn = $('crear').querySelector('button');
      btn.disabled = true; note('');
      post(API + 'crear', { codigo: code, usuario: $('usuario').value.trim(), acepto: $('acepto').checked }).then(({ ok, d }) => {
        if (ok && d.token) return enter(d);
        btn.disabled = false;
        note(d.error || L('No se pudo crear la cuenta.', "The account couldn't be created."), true);
      }).catch(() => { btn.disabled = false; note(L('No hay conexión. Probá de nuevo.', 'No connection. Try again.'), true); });
    });
    return;
  }

  const [t, sub] = ERRORS[q.get('error')] || (en ? ['Sign in with Discord', 'Tap "Sign in with Discord" on the home screen.'] : ['Entrar con Discord', 'Tocá "Entrar con Discord" en la pantalla de inicio.']);
  title(t, sub);
  backToLogin();
})();
