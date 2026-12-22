// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Configuracion como la de Discord: a la izquierda las categorias (Ajustes de
// usuario y, para quien administra, Administracion) y a la derecha solo la
// elegida, con su titulo. En el celular, primero la lista de categorias y al
// tocar una su pantalla, con flecha (y el boton atras) para volver.
// Son las mismas secciones de Haven (se guardan como siempre); las que CV Chat
// no usaba salieron del chat (etapas 3i y 3l).
cvTemprano('configuracion', function () {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const mobile = () => matchMedia('(max-width: 768px)').matches;
  const USER = [
    // (puente-bloqueados: las personas bloqueadas, cv-final.js; hasta el 4/12/2026 se veia en todas las categorias)
    { id: 'cuenta', icon: '👤', name: L('Mi cuenta', 'My account'), key: 'cv.settings.my_account', extra: 'vinculos', ids: ['section-password', 'section-2fa', 'section-sessions', 'section-recovery', 'puente-bloqueados', 'section-delete-account'] },
    { id: 'perfil', icon: '✨', name: L('Perfil', 'Profile'), key: 'cv.settings.profile', extra: 'perfil', ids: [] },
    { id: 'notif', icon: '🔔', name: L('Notificaciones', 'Notifications'), key: 'cv.settings.notifications', ids: ['section-push', 'section-sounds'] },
    { id: 'idioma', icon: '🌐', name: L('Idioma y hora', 'Language & time'), key: 'cv.settings.language_time', ids: ['section-language'] },
    { id: 'acces', icon: '♿', name: L('Accesibilidad y chat', 'Accessibility & chat'), key: 'cv.settings.accessibility_chat', ids: ['section-zoom', 'section-chat-behavior'] },
  ];
  const ADMIN = [
    { id: 'servidor', icon: '🏠', name: L('Servidor', 'Server'), key: 'cv.settings.server', ids: ['section-branding', 'section-presence', 'section-custom-tos'] },
    { id: 'personas', icon: '🛡️', name: L('Miembros y moderación', 'Members & moderation'), key: 'cv.settings.members_mod', ids: ['section-members', 'section-roles', 'section-moderation', 'section-security', 'section-automod'] },
    { id: 'contenido', icon: '😀', name: L('Emojis, stickers y archivos', 'Emojis, stickers & files'), key: 'cv.settings.emojis_files', ids: ['section-emojis', 'section-stickers', 'section-gifs', 'section-uploads'] },
    { id: 'manten', icon: '🧰', name: L('Mantenimiento', 'Maintenance'), key: 'cv.settings.maintenance', ids: ['section-backup', 'section-audit-log'] },
  ];
  // (Las secciones que CV Chat no usaba se sacaron del chat con su codigo: en la etapa 3i, 17/12/2026, en Ajustes de
  // usuario el soundboard, voz y video, actividad y contenido sensible, y en Administracion invitados, quien puede
  // registrarse, sonidos, webhooks, etiquetas, conexion de la voz, codigo de invitacion, limpieza y bots; en la etapa 3l,
  // 18/12/2026, las de diseño: disposicion, reacciones, roles, iconos, imagenes, vistas previas, banner e interruptores,
  // que son las mismas para todos. Lo guardado queda como estaba)
  const ALL = [...USER, ...ADMIN].flatMap(c => c.ids);
  let built = false, current = null, refs = {};
  // Quien entro como invitado (sin cuenta): solo idioma y accesibilidad
  const esInv = () => !!(window.app && window.app.user && window.app.user.isGuest);
  // El tema de CV Chat (js/cv-temas.js): su pantalla aparece cuando hay mas de uno para elegir
  const TEMA = { id: 'tema', icon: '🎨', name: L('Tema', 'Theme'), extra: 'temas', ids: [] };
  const hayTemas = () => { try { return !!(window.cvTemas && window.cvTemas.lista().length > 1); } catch (e) { return false; } };
  const misCats = () => {
    const cats = esInv() ? USER.filter(c => c.id === 'idioma' || c.id === 'acces') : USER.slice();
    if (hayTemas()) cats.splice(esInv() ? cats.length : cats.findIndex(c => c.id === 'perfil') + 1, 0, TEMA);
    return cats;
  };

  const navItemFor = id => document.querySelector(`#settings-nav .settings-nav-item[data-target="${id}"]`);
  // Haven esconde algunas secciones segun los permisos (su item del menu queda oculto)
  const allowed = id => { const n = navItemFor(id); return !n || n.style.display !== 'none'; };
  const isAdminCat = c => ADMIN.includes(c);

  function show(cat) {
    const app = window.app;
    current = cat;
    if (app && typeof app._switchSettingsTab === 'function') app._switchSettingsTab(isAdminCat(cat) ? 'admin' : 'user');
    for (const id of ALL) document.getElementById(id)?.classList.toggle('pas-oculto', !cat.ids.includes(id) || !allowed(id));
    for (const x of refs.extras) x.hidden = x.dataset.cat !== cat.id;
    refs.title.textContent = cat.name;
    refs.nav.querySelectorAll('.pas-item').forEach(b => b.classList.toggle('activo', b.dataset.cat === cat.id));
    refs.modal.classList.add('pas-detalle');
    const body = refs.modal.querySelector(isAdminCat(cat) ? '#settings-body-admin' : '#settings-body-user');
    if (body) body.scrollTop = 0;
    refs.content.scrollTop = 0;
    if (cat.extra === 'vinculos') { fillLinks(); textosCuenta(); }
    if (cat.extra === 'temas') llenarTemas();
    const partes = [...refs.modal.querySelectorAll('.admin-settings')];
    partes.forEach(x => x.classList.remove('pas-primera'));
    const primera = partes.find(x => x.offsetParent !== null);
    if (primera) primera.classList.add('pas-primera');
  }
  // (Los textos de Haven que quedaban en ingles, nombrando a Haven o poco claros, estan en es.json y app.html desde el
  // 17/12/2026; antes se cambiaban aca, textosAjustes)
  function backToList() { refs.modal.classList.remove('pas-detalle'); current = null; }

  // "Mi cuenta": la verificacion en dos pasos resaltada mientras no esta activada (pas-2fa-apagada). (Sus textos,
  // en castellano de aca y mas claros, estan en es.json desde el 17/12/2026; antes se cambiaban aca al abrir)
  function textosCuenta() {
    const sec = document.getElementById('section-2fa');
    const off = document.getElementById('totp-enable-area');
    if (sec) sec.classList.toggle('pas-2fa-apagada', !!(off && off.style.display !== 'none'));
  }

  // "Mi cuenta": la misma cuenta en la pagina y el foro, Discord vinculado y el email de recuperacion,
  // en una sola tarjeta: una fila por cuenta, con su foto, el usuario de cada una y el email a la vista
  async function fillLinks() {
    const box = refs.links;
    const token = (() => { try { return localStorage.getItem('haven_token'); } catch { return null; } })();
    const pedir = (u) => fetch(u, { headers: { Authorization: 'Bearer ' + token } }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [st, em, cf] = await Promise.all([pedir('/puente/api/estado'), window.puenteEmail ? pedir('/puente/api/email/estado') : null, pedir('/puente/api/foro/cuenta')]);
    box.textContent = '';
    const caja = el('div', 'settings-section pas-cuentas');
    caja.appendChild(el('h5', 'settings-section-title', L('🔗 Tus cuentas', '🔗 Your accounts')));
    const yo = (window.app && window.app.user) || {};
    const row = (foto, icon, title, valor, bien, label, fn) => {
      const r = el('div', 'pas-cta');
      const ic = el('div', 'pas-cta-ico');
      if (foto) { const i = el('img'); i.src = foto; i.alt = ''; i.addEventListener('error', () => { i.remove(); ic.textContent = icon; }); ic.appendChild(i); } else ic.textContent = icon;
      const t = el('div', 'pas-cta-texto'); t.append(el('b', null, title), el('span', 'pas-cta-valor' + (bien ? ' bien' : ''), valor));
      const b = el('button', 'pas-cta-boton', label); b.type = 'button'; b.addEventListener('click', fn);
      r.append(ic, t, b); caja.appendChild(r);
    };
    // La cuenta del club: una sola para todo (el chat, el foro, la pagina, los juegos...). Decia "Página y chat" (el
    // dueño, 6/12/2026: "una sola cuenta engloba todo el ecosistema completo")
    const web = 'https://' + location.hostname.replace(/^chat\./, '');
    row(st && st.avatar, '🌐', 'Círculo Vicioso', L('@' + (yo.username || '') + ' · la misma cuenta', `@${yo.username || ''} · the same account`), true, L('Ver', 'View'), () => { window.open(web + '/cuenta', '_blank', 'noopener'); });
    // (El foro ya no sale como una cuenta: es parte de esta misma desde diciembre de 2026, el dueño el 4/12/2026. Lo que
    // alguien escribio en el foro viejo con otro mail se suma en la linea de abajo)
    if (st && st.disponible) {
      row(st.vinculado && st.discord && st.discord.avatar, '🎮', 'Discord', st.vinculado ? '@' + (st.discord && st.discord.usuario) : L('Sin vincular · para recuperar tu historial', 'Not linked · to recover your history'), !!st.vinculado,
        st.vinculado ? L('Administrar', 'Manage') : L('Vincular', 'Link'), () => { location.href = '/puente/vincular'; });
    }
    if (window.puenteEmail) {
      const valor = em && em.email ? em.email + (em.confirmado ? L(' · confirmado', ' · confirmed') : L(' · sin confirmar', ' · not confirmed')) : L('Sin email · para recuperar la contraseña', 'No email · to recover your password');
      row(null, '✉️', L('Email de recuperación', 'Recovery email'), valor, !!(em && em.confirmado), em && em.email ? L('Cambiar', 'Change') : L('Agregar', 'Add'), () => window.puenteEmail.open());
    }
    // La app de Android (en prueba hasta que sale en Google Play: window.puentePlay, de instalar.js): "Mandar mi opinión" (opiniones.js)
    if (window.puenteOpinion && window.puenteOpinion.esApp()) row(null, '📱', window.puentePlay && window.puentePlay.publicada ? L('App de Android', 'Android app') : L('App de Android (en prueba)', 'Android app (in testing)'), L('Contanos qué anda mal o qué mejorar', "Tell us what's wrong or what to improve"), true, L('Opinar', 'Give feedback'), () => window.puenteOpinion.abrir());
    box.appendChild(caja);
    // Lo que alguien escribio en el foro viejo con otro mail (con el mismo, se sumo solo): sumarlo con un codigo que
    // llega a ese mail (clave.js). No es una cuenta aparte: es traer esos mensajes a esta
    if (cf && cf.disponible && !cf.unida) {
      const f = el('div', 'pas-fila');
      const t = el('div', 'pas-fila-texto');
      t.append(el('b', null, L('📜 ¿Escribías en el foro viejo?', '📜 Did you write in the old forum?')), el('span', null, L('Si usabas otro mail, sumá lo que escribiste a esta cuenta.', 'If you used a different email, add what you wrote to this account.')));
      const b = el('button', 'pas-boton', L('Sumar', 'Add')); b.type = 'button'; b.addEventListener('click', () => sumarForo(fillLinks));
      f.append(t, b); box.appendChild(f);
    }
  }

  // Sumar la cuenta del foro viejo: el mail o el usuario del foro, el codigo que llega a ese mail, y listo
  function sumarForo(listo) {
    if (document.getElementById('puente-sumar-foro')) return;
    const token = (() => { try { return localStorage.getItem('haven_token'); } catch { return null; } })();
    const post = (u, body) => fetch(u, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(r => r.json().catch(() => ({})).then(d => ({ ok: r.ok, d }))).catch(() => ({ ok: false, d: { error: L('No hay conexión. Probá de nuevo.', 'No connection. Try again.') } }));
    const capa = el('div'); capa.id = 'puente-sumar-foro';
    capa.style.cssText = 'position:fixed;inset:0;z-index:100010;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.7)';
    const caja = el('div');
    caja.style.cssText = 'position:relative;width:100%;max-width:420px;padding:22px;border-radius:10px;background:#313338;color:#dbdee1;font-size:14px;line-height:1.45';
    const cerrar = () => capa.remove();
    capa.addEventListener('click', (e) => { if (e.target === capa) cerrar(); });
    const x = el('button', null, '×'); x.type = 'button'; x.setAttribute('aria-label', L('Cerrar', 'Close'));
    x.style.cssText = 'position:absolute;top:8px;right:10px;border:0;background:none;color:#b5bac1;font-size:24px;cursor:pointer';
    x.addEventListener('click', cerrar);
    const h = el('h2', null, L('Sumar tu cuenta del foro', 'Add your forum account')); h.style.cssText = 'margin:0 0 6px;color:#f2f3f5;font-size:19px';
    const p = el('p', null, L('Poné el mail (o el usuario) que usabas en el foro de Círculo Vicioso: te mandamos un código a ese mail y todo lo que escribiste pasa a esta cuenta.', "Enter the email (or username) you used in the Círculo Vicioso forum: we'll send a code to that email, and everything you wrote moves to this account."));
    p.style.cssText = 'margin:0 0 12px;color:#b5bac1';
    const input = el('input'); input.type = 'text'; input.maxLength = 200; input.placeholder = L('Tu mail o tu usuario del foro', 'Your forum email or username');
    input.style.cssText = 'width:100%;box-sizing:border-box;padding:10px 12px;border:0;border-radius:6px;background:#1e1f22;color:#dbdee1;font:inherit';
    const err = el('div'); err.style.cssText = 'min-height:1.2em;margin:8px 0;color:#f23f43;font-size:13px';
    const btn = el('button', null, L('Mandarme el código', 'Send me the code')); btn.type = 'button';
    btn.style.cssText = 'width:100%;padding:10px;border:0;border-radius:6px;background:#5865f2;color:#fff;font:inherit;font-weight:600;cursor:pointer';
    caja.append(x, h, p, input, err, btn);
    capa.appendChild(caja);
    document.body.appendChild(capa);
    input.focus();
    let paso = 'dato';
    async function seguir() {
      const v = input.value.trim();
      if (!v) { err.textContent = paso === 'dato' ? L('Escribí tu mail o tu usuario del foro.', 'Enter your forum email or username.') : L('Poné el código del mail.', 'Enter the code from the email.'); input.focus(); return; }
      btn.disabled = true; err.textContent = '';
      if (paso === 'dato') {
        const { ok, d } = await post('/puente/api/foro/sumar/codigo', { dato: v });
        btn.disabled = false;
        if (!ok) { err.textContent = (d && d.error) || L('No se pudo. Probá de nuevo.', "That didn't work. Try again."); return; }
        paso = 'codigo';
        p.textContent = L('Te mandamos un código a ' + (d.email || 'tu mail del foro') + ' para sumar la cuenta de ' + (d.nombre || 'el foro') + '. Vence en 10 minutos (si no llega, revisá el spam).', `We sent a code to ${d.email || 'your forum email'} to add the account ${d.nombre || 'the forum'}. It expires in 10 minutes (if it doesn't arrive, check your spam folder).`);
        input.value = ''; input.placeholder = L('El código de 6 números', 'The 6-digit code'); input.inputMode = 'numeric'; input.maxLength = 6;
        btn.textContent = L('Sumar mi cuenta del foro', 'Add my forum account');
        input.focus();
        return;
      }
      const { ok, d } = await post('/puente/api/foro/sumar', { codigo: v });
      btn.disabled = false;
      if (!ok) { err.textContent = (d && d.error) || L('No se pudo. Probá de nuevo.', "That didn't work. Try again."); return; }
      h.textContent = L('¡Listo!', 'Done!');
      p.textContent = L('Tu cuenta del foro ya es parte de esta: ' + (d.mensajes || 0) + ' mensajes' + (d.megusta ? ', ' + d.megusta + ' me gusta' : '') + ' y lo demás que tenías. Se ve en el foro con tu nombre.', `Your forum account is now part of this one: ${d.mensajes || 0} messages${d.megusta ? `, ${d.megusta} likes` : ''} and everything else you had. It shows in the forum under your name.`);
      input.remove(); err.remove();
      btn.textContent = L('Cerrar', 'Close');
      btn.onclick = () => { cerrar(); try { listo && listo(); } catch { /* sigue */ } };
      paso = 'listo';
    }
    btn.addEventListener('click', () => { if (paso !== 'listo') seguir(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); seguir(); } if (e.key === 'Escape') cerrar(); });
  }

  // El enlace "Recuperarla" de la fila Foro de circulovicioso.club/cuenta (/app?foro-viejo=1): el mismo cuadro, apenas se
  // ve el chat. A quien ya sumo la suya se lo dice (los invitados no tienen cuenta que sumar)
  async function foroViejo() {
    const app = window.app, token = (() => { try { return localStorage.getItem('haven_token'); } catch { return null; } })();
    if (!app || !token || (app.user && app.user.isGuest)) return;
    const cf = await fetch('/puente/api/foro/cuenta', { headers: { Authorization: 'Bearer ' + token } }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (cf && cf.unida) { app._showToast(L('Tu cuenta ya tiene lo de tu cuenta del foro viejo (' + cf.nombre + ').', `This account already has everything from your old forum account (${cf.nombre}).`), 'success'); return; }
    if (cf && !cf.disponible) return;
    sumarForo();
  }
  (function porEnlace() {
    if (new URLSearchParams(location.search).get('foro-viejo') !== '1') return;
    if (!document.documentElement.classList.contains('puente-listo')) { setTimeout(porEnlace, 150); return; }
    const q = new URLSearchParams(location.search);
    q.delete('foro-viejo');
    const resto = q.toString();
    history.replaceState(history.state, '', location.pathname + (resto ? '?' + resto : '') + location.hash);
    foroViejo();
  })();

  function build(modal) {
    if (built) return;
    const box = modal.querySelector('.modal');
    if (!box) return;
    built = true;
    box.classList.add('pas');
    // (el titulo, "Configuración" sin el ⚙️, esta escrito asi en app.html desde el 17/12/2026)
    // El menu propio (las categorias) en lugar del de Haven y sus pestañas
    const nav = el('nav', 'pas-nav');
    const group = (title, cats) => {
      nav.appendChild(el('div', 'pas-grupo', title));
      for (const c of cats) {
        const b = el('button', 'pas-item'); b.type = 'button'; b.dataset.cat = c.id;
        b.append(el('span', 'pas-ico', c.icon), el('span', 'pas-nombre', (c.key && window.t ? window.t(c.key) : c.name)), el('span', 'pas-flecha', '›'));
        b.addEventListener('click', () => show(c));
        nav.appendChild(b);
      }
    };
    // El invitado: solo lo que le sirve (idioma y accesibilidad) y, arriba de todo, quedarse con su nombre (su cuenta).
    // Mi cuenta (contraseña, dos pasos, email), el perfil y los avisos son de las cuentas
    if (esInv()) {
      nav.appendChild(el('div', 'pas-grupo', L('Tu cuenta', 'Your account')));
      const b = el('button', 'pas-item pas-crear'); b.type = 'button';
      b.append(el('span', 'pas-ico', '⭐'), el('span', 'pas-nombre', L('Crear mi cuenta', 'Create my account')), el('span', 'pas-flecha', '›'));
      b.addEventListener('click', () => { document.getElementById('close-settings-btn')?.click(); setTimeout(() => window.puenteInvitado && window.puenteInvitado.crearCuenta(), 50); });
      nav.appendChild(b);
    }
    group(L('Ajustes de usuario', 'User settings'), misCats());
    const app = window.app;
    if (app && typeof app._hasAnyAdminSettingsAccess === 'function' && app._hasAnyAdminSettingsAccess()) group(L('Administración', 'Administration'), ADMIN);
    // El codigo de CV Chat es libre (AGPL): al pie, el enlace a su codigo fuente, como pide la licencia (12/12/2026)
    const libre = el('a', 'pas-libre', L('CV Chat es software libre · Código fuente', 'CV Chat is free software · Source code'));
    libre.href = 'https://github.com/pablowdev/cv-chat'; libre.target = '_blank'; libre.rel = 'noopener noreferrer';
    nav.appendChild(libre);
    // Encabezado del contenido (en el celular, con la flecha para volver)
    const head = el('div', 'pas-cabeza');
    const back = el('button', 'pas-volver', '‹'); back.type = 'button'; back.setAttribute('aria-label', L('Volver', 'Back'));
    back.addEventListener('click', backToList);
    const title = el('h2', 'pas-titulo', '');
    head.append(back, title);
    // Lo propio de CV Chat en cada categoria
    const links = el('div', 'pas-extra'); links.dataset.cat = 'cuenta';
    const perfil = el('div', 'pas-extra'); perfil.dataset.cat = 'perfil';
    const pr = el('div', 'pas-fila');
    const pt = el('div', 'pas-fila-texto'); pt.append(el('b', null, L('✨ Tu perfil', '✨ Your profile')), el('span', null, L('Nombre, avatar, estilo del nombre, banner, tema y más.', 'Name, avatar, name style, banner, theme and more.')));
    const pb = el('button', 'pas-boton', L('Editar perfil', 'Edit profile')); pb.type = 'button';
    pb.addEventListener('click', () => { document.getElementById('close-settings-btn')?.click(); setTimeout(() => window.app && window.app._openRenameModal && window.app._openRenameModal(), 50); });
    pr.append(pt, pb); perfil.appendChild(pr);
    const content = el('div', 'pas-contenido');
    const bodyUser = box.querySelector('#settings-body-user'), bodyAdmin = box.querySelector('#settings-body-admin');
    const navOld = box.querySelector('#settings-nav');
    const wrap = (bodyUser || bodyAdmin) && (bodyUser || bodyAdmin).parentElement;
    if (!wrap) return;
    wrap.classList.add('pas-cuerpo');
    wrap.insertBefore(nav, wrap.firstChild);
    const temas = el('div', 'pas-extra pas-temas'); temas.dataset.cat = 'tema';
    content.append(head, links, perfil, temas);
    // Los cuerpos de Haven van dentro del contenido
    wrap.insertBefore(content, nav.nextSibling);
    if (bodyUser) content.appendChild(bodyUser);
    if (bodyAdmin) content.appendChild(bodyAdmin);
    const save = box.querySelector('.admin-save-bar'); if (save) content.appendChild(save);
    if (navOld) navOld.classList.add('pas-fuera');
    box.querySelector('#settings-tab-bar')?.classList.add('pas-fuera');
    const pw = document.getElementById('section-password'), tf = document.getElementById('section-2fa');
    if (pw && tf) pw.insertAdjacentElement('afterend', tf);
    // Al activarla o desactivarla Haven muestra otra parte: el resaltado se acomoda solo
    const zona = document.getElementById('totp-enable-area');
    if (zona && tf) new MutationObserver(() => tf.classList.toggle('pas-2fa-apagada', zona.style.display !== 'none')).observe(zona, { attributes: true, attributeFilter: ['style'] });
    refs = { modal: box, nav, content, title, links, temas, extras: [links, perfil, temas] };
  }

  // Los temas para elegir: la muestra de sus colores y el nombre; el elegido, marcado. Se ve enseguida (cv-temas.js)
  function llenarTemas() {
    const caja = refs.temas;
    if (!caja || !window.cvTemas) return;
    const actual = window.cvTemas.actual();
    caja.textContent = '';
    for (const t of window.cvTemas.lista()) {
      const b = el('button', 'pas-tema' + (t.id === actual ? ' activo' : '')); b.type = 'button';
      b.setAttribute('aria-pressed', t.id === actual ? 'true' : 'false');
      const m = el('span', 'pas-tema-muestra');
      for (const c of t.muestra || []) { const s = el('span'); s.style.background = c; m.appendChild(s); }
      b.append(m, el('span', 'pas-tema-nombre', t.nombre));
      b.addEventListener('click', () => { if (window.cvTemas.poner(t.id)) llenarTemas(); });
      caja.appendChild(b);
    }
  }
  // (si cambia desde otro lado, por ejemplo desde otro dispositivo, la pantalla abierta se pone al dia)
  document.addEventListener('cv:tema', () => { if (refs.temas && !refs.temas.hidden) llenarTemas(); });

  function opened() {
    const modal = document.getElementById('settings-modal');
    if (!modal) return;
    build(modal);
    if (!built) return;
    // En la computadora se abre en "Mi cuenta"; en el celular, en la lista
    if (mobile()) { backToList(); for (const x of refs.extras) x.hidden = true; }
    else show(current || misCats()[0]);
  }
  window.puenteAjustes = {
    enDetalle: () => !!(refs.modal && refs.modal.classList.contains('pas-detalle') && mobile() && document.getElementById('settings-modal')?.style.display === 'flex'),
    volver: () => backToList(),
    foroViejo,
  };

  const css = el('style');
  css.textContent = `
    .pas-fuera, .pas-oculto { display: none !important; }
    #settings-modal .modal.pas { width: min(64rem, calc(100vw - 32px)); max-width: none; height: min(46rem, calc(100vh - 32px)); max-height: none; display: flex; flex-direction: column; padding: 0; overflow: hidden; background: #1a1a1e; border: 1px solid #2a2a30; border-radius: 1rem; }
    #settings-modal { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; background: rgba(0, 0, 0, .78) !important; }
    #settings-modal .modal.pas .settings-header { display: flex; align-items: center; justify-content: space-between; margin: 0; padding: 1rem 1.25rem 1rem 1.5rem; border-bottom: 1px solid #26262b; }
    #settings-modal .modal.pas .settings-header h3 { margin: 0; font-size: 1.25rem; font-weight: 800; }
    #settings-modal .pas-cuerpo { flex: 1 1 auto; min-height: 0; display: flex !important; flex-direction: row; overflow: hidden; gap: 0; }
    #settings-modal .pas-nav { flex: 0 0 15rem; overflow-y: auto; padding: 1rem .75rem; background: #141417; border-right: 1px solid #26262b; }
    #settings-modal .pas-grupo { padding: .75rem .625rem .375rem; font-size: .6875rem; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; color: #80848e; }
    #settings-modal .pas-item { display: flex; align-items: center; gap: .625rem; width: 100%; padding: .5rem .625rem; border: 0; border-radius: .375rem; background: transparent; color: #b5bac1; font: inherit; font-size: .9375rem; font-weight: 500; text-align: left; cursor: pointer; }
    #settings-modal .pas-item:hover { background: #232228; color: #dbdee1; }
    #settings-modal .pas-item.activo { background: #2e2d33; color: #fff; }
    #settings-modal .pas-libre { display: block; margin: 1.5rem .625rem .25rem; color: #6d6f78; font-size: .75rem; line-height: 1.4; text-decoration: none; }
    #settings-modal .pas-libre:hover { color: #b5bac1; text-decoration: underline; }
    #settings-modal .pas-ico { width: 1.25rem; text-align: center; }
    #settings-modal .pas-nombre { flex: 1 1 auto; }
    #settings-modal .pas-flecha { display: none; color: #80848e; font-size: 1.25rem; }
    #settings-modal .pas-contenido { flex: 1 1 auto; min-width: 0; overflow-y: auto; padding: 1.25rem 2rem 2rem; overscroll-behavior: contain; }
    #settings-modal .pas-cabeza { display: flex; align-items: center; gap: .5rem; margin-bottom: .75rem; }
    #settings-modal .pas-volver { display: none; width: 2.25rem; height: 2.25rem; border: 0; border-radius: 50%; background: #2b2a30; color: #dbdee1; font-size: 1.5rem; line-height: 1; cursor: pointer; }
    #settings-modal .pas-titulo { margin: 0; font-size: 1.375rem; font-weight: 800; color: #f2f3f5; }
    #settings-modal .pas-contenido #settings-body-user, #settings-modal .pas-contenido #settings-body-admin { overflow: visible !important; height: auto !important; max-height: none !important; padding: 0 !important; flex: none !important; }
    #settings-modal .pas-contenido .settings-section { border-top: 0 !important; margin: 0 0 1rem !important; padding: 1rem 1.125rem !important; background: #202024; border-radius: .75rem; }
    #settings-modal .pas-contenido .settings-section-title { margin: 0 0 .75rem; font-size: .75rem; font-weight: 700; text-transform: uppercase; letter-spacing: .02em; color: #b5bac1; }
    #settings-modal .pas-contenido input[type="text"], #settings-modal .pas-contenido input[type="password"], #settings-modal .pas-contenido input[type="email"], #settings-modal .pas-contenido select, #settings-modal .pas-contenido textarea { background: #121214; border: 1px solid #2e2d32; border-radius: .5rem; color: #dbdee1; padding: .5rem .75rem; font: inherit; }
    #settings-modal .pas-contenido .btn-sm { min-height: 2.25rem; padding: 0 .875rem; border-radius: .5rem; font-weight: 600; }
    #settings-modal .pas-extra[hidden] { display: none; }
    #settings-modal .pas-fila { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin: 0 0 .75rem; padding: 1rem 1.125rem; background: #202024; border-radius: .75rem; }
    #settings-modal .pas-fila-texto { display: flex; flex-direction: column; gap: .25rem; min-width: 0; }
    #settings-modal .pas-fila-texto b { color: #f2f3f5; font-size: 1rem; }
    #settings-modal .pas-fila-texto span { color: #949ba4; font-size: .875rem; }
    #settings-modal .pas-boton { flex: 0 0 auto; min-height: 2.25rem; padding: 0 1rem; border: 0; border-radius: .5rem; background: #5865f2; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
    #settings-modal .pas-boton:hover { background: #4752c4; }
    #settings-modal .pas-temas:not([hidden]) { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: .75rem; }
    #settings-modal .pas-tema { display: flex; flex-direction: column; gap: .5rem; padding: .625rem; border: 2px solid transparent; border-radius: .75rem; background: #202024; color: #dbdee1; font: inherit; text-align: left; cursor: pointer; }
    #settings-modal .pas-tema:hover { background: #26252b; }
    #settings-modal .pas-tema.activo { border-color: #5865f2; }
    #settings-modal .pas-tema-muestra { display: flex; height: 3.5rem; border-radius: .5rem; overflow: hidden; }
    #settings-modal .pas-tema-muestra span { flex: 1 1 0; }
    #settings-modal .pas-tema-nombre { font-weight: 600; font-size: .9375rem; }
    /* Todas las categorias: cada opcion en una fila (nombre a la izquierda, el control a la derecha) y su
       explicacion debajo, a la izquierda; textos de 14-15 px */
    #settings-modal .pas-contenido .toggle-row, #settings-modal .pas-contenido .select-row, #settings-modal .pas-contenido .volume-row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; min-height: 2.5rem; margin: .375rem 0 0 !important; padding: 0 !important; font-size: .9375rem !important; color: #f2f3f5; }
    #settings-modal .pas-contenido .toggle-row > span, #settings-modal .pas-contenido .select-row > span, #settings-modal .pas-contenido .volume-row > span { flex: 1 1 auto; min-width: 0; font-size: .9375rem !important; font-weight: 500; color: #f2f3f5; }
    #settings-modal .pas-contenido .volume-row input[type="range"] { margin-left: auto !important; flex: 0 1 10rem; }
    #settings-modal .pas-contenido .vol-readout { min-width: 3rem; font-size: .875rem !important; color: #b5bac1; }
    #settings-modal .pas-contenido .settings-hint, #settings-modal .pas-contenido small.settings-hint { display: block; text-align: left !important; margin: .125rem 0 .5rem !important; padding: 0 !important; border: 0 !important; font-size: .875rem !important; line-height: 1.45; color: #949ba4; }
    #settings-modal .pas-contenido .settings-hint:empty { display: none; }
    #settings-modal .pas-contenido .settings-hint { white-space: normal !important; min-height: 0 !important; flex: none !important; height: auto !important; }
    #settings-modal .pas-contenido .admin-settings { gap: .25rem !important; }
    /* Listas y botones chicos de Haven (roles, insignias, idioma, accesibilidad) */
    #settings-modal .pas-contenido .role-preview-item span, #settings-modal .pas-contenido .badge-admin-how, #settings-modal .pas-contenido .density-label, #settings-modal .pas-contenido .a11y-reset-btn, #settings-modal .pas-contenido .lang-name, #settings-modal .pas-contenido .zoom-value, #settings-modal .pas-contenido .whitelist-username, #settings-modal .pas-contenido .whitelist-username * { font-size: .875rem !important; }
    #settings-modal .pas-contenido .badge-admin-group-label, #settings-modal .pas-contenido .muted-text { font-size: .8125rem !important; }
    #settings-modal .pas-contenido .notif-settings { gap: 0 !important; }
    #settings-modal .pas-contenido select { min-height: 2.5rem; font-size: .9375rem !important; padding: 0 2rem 0 .75rem; flex: 0 1 16rem; max-width: 60%; }
    #settings-modal .pas-contenido .select-row input.settings-text-input { flex: 0 1 18rem; max-width: 60%; font-size: .9375rem !important; }
    /* Administracion: subtitulos como los titulos de las tarjetas, y cada parte separada por una linea */
    #settings-modal .pas-contenido .admin-settings { margin-top: 1.25rem !important; padding-top: 1.25rem !important; border-top: 1px solid #2b2b31 !important; }
    #settings-modal .pas-contenido .admin-settings.pas-primera { margin-top: 0 !important; padding-top: 0 !important; border-top: 0 !important; }
    #settings-modal .pas-contenido .settings-section-subtitle { margin: 0 0 .5rem !important; padding: 0 !important; border: 0 !important; font-size: 1rem !important; font-weight: 700; text-transform: none !important; letter-spacing: 0 !important; color: #f2f3f5 !important; }
    #settings-modal .pas-contenido .settings-section-subtitle span { font-size: 1rem !important; }
    #settings-modal .pas-contenido .settings-section-subtitle::after, #settings-modal .pas-contenido .settings-section-title::after { display: none !important; }
    #settings-modal .pas-contenido .settings-group-label { font-size: .875rem !important; font-weight: 600; text-transform: none !important; letter-spacing: 0 !important; color: #dbdee1 !important; }
    #settings-modal .pas-contenido .settings-group { padding-left: 0 !important; border-left: 0 !important; }
    #settings-modal .pas-contenido .settings-btn-grid { grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr)) !important; gap: .5rem !important; margin: .5rem 0 .75rem; }
    #settings-modal .pas-contenido .settings-btn-grid button { white-space: normal; text-align: center; line-height: 1.2; min-height: 2.5rem; }
    #settings-modal .pas-contenido #admin-mod-panel > .settings-section-title:empty, #settings-modal .pas-contenido #admin-mod-panel > hr:first-child { display: none; }
    @media (max-width: 768px) {
      #settings-modal .pas-contenido select, #settings-modal .pas-contenido .select-row input.settings-text-input { max-width: 55%; }
      #settings-modal .pas-contenido .volume-row input[type="range"] { flex-basis: 7rem; }
    }
    /* "Tus cuentas": una fila compacta por cuenta */
    #settings-modal .pas-cuentas { padding-bottom: .375rem !important; }
    #settings-modal .pas-cta { display: flex; align-items: center; gap: .75rem; padding: .625rem 0; border-top: 1px solid #2b2b31; }
    #settings-modal .pas-cuentas .settings-section-title + .pas-cta { border-top: 0; padding-top: .25rem; }
    #settings-modal .pas-cta-ico { flex: 0 0 2.25rem; width: 2.25rem; height: 2.25rem; border-radius: 50%; overflow: hidden; display: flex; align-items: center; justify-content: center; background: #2b2a30; font-size: 1.125rem; }
    #settings-modal .pas-cta-ico img { width: 100%; height: 100%; object-fit: cover; }
    #settings-modal .pas-cta-texto { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: .0625rem; }
    #settings-modal .pas-cta-texto b { color: #f2f3f5; font-size: .9375rem; font-weight: 700; }
    #settings-modal .pas-cta-valor { color: #b5bac1; font-size: .875rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #settings-modal .pas-cta-valor.bien { color: #dbdee1; }
    #settings-modal .pas-cta-boton { flex: 0 0 auto; min-height: 2.125rem; padding: 0 .875rem; border: 1px solid #3a3a42; border-radius: .5rem; background: transparent; color: #f2f3f5; font: inherit; font-size: .875rem; font-weight: 600; cursor: pointer; }
    #settings-modal .pas-cta-boton:hover { background: #2b2a30; border-color: #4e4e57; }
    #settings-modal .pas-contenido .settings-hint, #settings-modal .pas-contenido p.settings-hint { font-size: .875rem; line-height: 1.45; color: #b5bac1; }
    #settings-modal .pas-contenido input[type="text"], #settings-modal .pas-contenido input[type="password"], #settings-modal .pas-contenido input[type="email"] { font-size: 1rem; min-height: 2.75rem; }
    #settings-modal .pas-contenido .btn-sm { min-height: 2.5rem; font-size: .9375rem; }
    /* "Mi cuenta": titulos como los de las filas de arriba (Pagina, Foro...), sin mayusculas chiquitas */
    #settings-modal #settings-body-user .settings-section-title, #settings-modal .pas-cuentas .settings-section-title { display: flex; align-items: center; gap: .375rem; margin: 0 0 .5rem; padding: 0; border: 0; font-size: 1rem; font-weight: 700; text-transform: none; letter-spacing: 0; color: #f2f3f5; }
    #settings-modal #settings-body-user .settings-section-title::after { display: none; }
    #settings-modal #settings-body-user .password-change-form, #settings-modal #settings-body-user .form-group.compact { display: flex; flex-direction: column; gap: .5rem; margin: 0; }
    #settings-modal #settings-body-user .password-change-form { margin-top: .75rem; }
    /* Las acciones principales, en azul */
    #settings-modal #change-password-btn, #settings-modal #totp-verify-setup-btn, #settings-modal #recovery-generate-btn, #settings-modal #totp-enable-btn, #settings-modal #totp-backup-done-btn, #settings-modal #recovery-codes-done-btn { background: #5865f2 !important; color: #fff !important; border: 0 !important; opacity: 1 !important; }
    #settings-modal #change-password-btn:hover, #settings-modal #totp-verify-setup-btn:hover, #settings-modal #recovery-generate-btn:hover, #settings-modal #totp-enable-btn:hover { background: #4752c4 !important; }
    #settings-modal #change-password-btn { margin-top: .25rem; }
    #settings-modal #totp-verify-setup-btn { margin-top: .625rem; }
    #settings-modal #totp-cancel-setup-btn { background: transparent !important; color: #b5bac1 !important; border: 0 !important; opacity: 1 !important; }
    /* Verificacion en dos pasos: resaltada mientras no esta activada */
    #settings-modal #section-2fa.pas-2fa-apagada { background: linear-gradient(135deg, rgba(88,101,242,.16), rgba(88,101,242,.05)); box-shadow: inset 0 0 0 1px rgba(88,101,242,.55); }
    /* (aca habia un "Recomendado" pintado al lado del titulo, ::after, que no se veia: la regla de .pas-contenido de mas arriba
       esconde el ::after de todos los titulos; salio el 18/12/2026) */
    #settings-modal #totp-enable-btn { min-height: 2.75rem; font-size: 1rem; font-weight: 700; }
    #settings-modal #totp-enable-area .settings-hint { margin: 0 0 .875rem !important; }
    #settings-modal #totp-setup-area img#totp-qr-img { max-width: 13rem !important; }
    #settings-modal #totp-secret-text { font-size: .9375rem !important; color: #f2f3f5; }
    #settings-modal #totp-verify-code { letter-spacing: .375rem; }
    #settings-modal #totp-verify-code::placeholder { letter-spacing: normal; font-size: .9375rem; }
    #settings-modal #totp-manage-area .settings-hint:first-child { color: #23a55a !important; font-weight: 700; font-size: .9375rem; }
    #settings-modal #totp-manage-area .form-group.compact { margin-bottom: .625rem; }
    #settings-modal #totp-disable-btn { background: transparent !important; color: #f23f43 !important; border: 1px solid rgba(242,63,67,.6) !important; }
    #settings-modal #totp-disable-btn:hover { background: rgba(242,63,67,.1) !important; }
    /* Cerrar sesion en los demas: sin el boton rojo gigante (no es peligroso, solo corta las otras sesiones) */
    #settings-modal #revoke-sessions-btn { width: auto !important; max-width: 100%; min-height: 2.5rem; margin-top: .75rem; padding: .5rem 1rem; white-space: normal; background: transparent !important; color: #f23f43 !important; border: 1px solid rgba(242,63,67,.6) !important; font-size: .9375rem; font-weight: 600; }
    #settings-modal #revoke-sessions-btn:hover { background: rgba(242,63,67,.1) !important; }
    #settings-modal #recovery-e2e-warning { background: rgba(240,178,50,.1) !important; border-color: rgba(240,178,50,.45) !important; font-size: .875rem !important; line-height: 1.45; color: #dbdee1 !important; }
    #settings-modal #recovery-generate-area { display: flex; flex-direction: column; gap: .5rem; }
    #settings-modal #delete-account-btn { min-height: 2.5rem; font-size: .9375rem; }
    /* La X redonda, como la del menu y la flecha de volver, sin el ⛶ de agrandar ni la marquita de estirar (el dueño
       eligió la "B" el 11/12/2026 para el celular y pidió lo mismo en la compu) */
    #settings-modal .modal.pas { resize: none; }
    #settings-modal .modal-expand-btn { display: none; }
    #settings-modal .settings-close-btn { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 2.25rem; height: 2.25rem; min-width: 2.25rem; padding: 0; border: 0; border-radius: 50%; background: #303036; color: #efeff1; font-size: 0; }
    #settings-modal .settings-close-btn::before { content: ''; flex: none; width: 1.25rem; height: 1.25rem; background: currentColor; -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 6l12 12M18 6 6 18'/%3E%3C/svg%3E") center / contain no-repeat; mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 6l12 12M18 6 6 18'/%3E%3C/svg%3E") center / contain no-repeat; }
    /* Idioma (el dueño eligió la "A" el 11/12/2026, celular y compu): una fila con el idioma elegido y una flecha; al
       tocarla, los idiomas en la hoja de "Más" (en la compu, en el medio de la pantalla: i18n.js + barra.js cvBarra.lista) */
    #settings-modal #section-language > .select-row { min-height: 3rem; }
    #settings-modal #section-language .lang-picker { min-width: 0; }
    #settings-modal #section-language .lang-picker-btn { gap: .375rem; padding: .5rem 0 .5rem .5rem; border: 0; background: transparent; color: #b5bac1; justify-content: flex-end; }
    #settings-modal #section-language .lang-picker-btn .lang-flag, #settings-modal #section-language .lang-picker-btn .lang-caret { display: none; }
    #settings-modal #section-language .lang-picker-btn .lang-name { font-size: .9375rem !important; color: #b5bac1; }
    #settings-modal #section-language .lang-picker-btn::after { content: ''; flex: none; width: 1.125rem; height: 1.125rem; background: #80848e; -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m9 6 6 6-6 6'/%3E%3C/svg%3E") center / contain no-repeat; mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m9 6 6 6-6 6'/%3E%3C/svg%3E") center / contain no-repeat; }
    @media (max-width: 768px) {
      /* (min-width 0: el ancho minimo de la ventana, 26.25rem, le ganaba al 100vw y en un celular de 360 px se cortaban el
         titulo, la flecha de volver y la X; 11/12/2026) */
      #settings-modal .modal.pas { width: 100vw; min-width: 0; height: 100%; border-radius: 0; border: 0; }
      #settings-modal .pas-nav { flex: 1 1 auto; border-right: 0; background: #1a1a1e; padding: .5rem 1rem 1rem; }
      #settings-modal .pas-item { padding: .875rem .75rem; font-size: 1rem; background: #202024; border-radius: 0; border-bottom: 1px solid #1a1a1e; }
      #settings-modal .pas-flecha { display: inline; }
      #settings-modal .pas-contenido { display: none; padding: 1rem; }
      #settings-modal .pas.pas-detalle .pas-nav { display: none; }
      #settings-modal .pas.pas-detalle .pas-contenido { display: block; }
      #settings-modal .pas-volver { display: inline-flex; align-items: center; justify-content: center; }
      #settings-modal .pas-fila { flex-direction: column; align-items: stretch; }
    }`;
  document.head.appendChild(css);

  // Cada vez que se abre la ventana de Haven
  let tries = 0;
  (function wait() {
    const m = document.getElementById('settings-modal');
    if (!m || !window.app) { if (++tries < 120) setTimeout(wait, 500); return; }
    let was = m.style.display === 'flex';
    new MutationObserver(() => {
      const now = m.style.display === 'flex';
      if (now && !was) { try { opened(); } catch (err) { console.warn('[puente] configuracion:', err); } }
      was = now;
    }).observe(m, { attributes: true, attributeFilter: ['style'] });
  })();
});
