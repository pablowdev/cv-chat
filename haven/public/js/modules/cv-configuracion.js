// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Configuracion como la de Discord: a la izquierda las categorias (Ajustes de
// usuario y, para quien administra, Administracion) y a la derecha solo la
// elegida, con su titulo. En el celular, primero la lista de categorias y al
// tocar una su pantalla, con flecha (y el boton atras) para volver.
// Son las mismas secciones de Haven (se guardan como siempre); las que no se
// usan en CV Chat o chocan con su diseño no se muestran.
cvTemprano('configuracion', function () {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const mobile = () => matchMedia('(max-width: 768px)').matches;
  const USER = [
    // (puente-bloqueados: las personas bloqueadas, cv-final.js; hasta el 4/12/2026 se veia en todas las categorias)
    { id: 'cuenta', icon: '👤', name: 'Mi cuenta', extra: 'vinculos', ids: ['section-password', 'section-2fa', 'section-sessions', 'section-recovery', 'puente-bloqueados', 'section-delete-account'] },
    { id: 'perfil', icon: '✨', name: 'Perfil', extra: 'perfil', ids: [] },
    { id: 'notif', icon: '🔔', name: 'Notificaciones', ids: ['section-push', 'section-sounds'] },
    { id: 'idioma', icon: '🌐', name: 'Idioma y hora', ids: ['section-language'] },
    { id: 'acces', icon: '♿', name: 'Accesibilidad y chat', ids: ['section-zoom', 'section-chat-behavior'] },
  ];
  const ADMIN = [
    { id: 'servidor', icon: '🏠', name: 'Servidor', ids: ['section-branding', 'section-presence', 'section-custom-tos'] },
    { id: 'personas', icon: '🛡️', name: 'Miembros y moderación', ids: ['section-members', 'section-roles', 'section-moderation', 'section-security', 'section-automod'] },
    { id: 'contenido', icon: '😀', name: 'Emojis, stickers y archivos', ids: ['section-emojis', 'section-stickers', 'section-gifs', 'section-uploads'] },
    { id: 'manten', icon: '🧰', name: 'Mantenimiento', ids: ['section-backup', 'section-audit-log'] },
  ];
  // Lo que no se usa en CV Chat (o choca con su diseño): no se muestra
  const REMOVED = ['section-layout', 'section-reaction-size', 'section-role-display', 'section-toolbar-icons', 'section-image-display', 'section-embed-size',
    'section-banner-display', 'section-toggle-style', 'section-statusbar', 'section-soundboard-mode', 'section-activity', 'section-score-badges',
    'section-debug', 'section-desktop-shortcuts', 'section-desktop-app',
    // La frase de cifrado de Haven: el cifrado de los privados ya es automatico (cifrado.js) y casi
    // nadie entendia para que era. Si alguien ya tenia una, Haven se la sigue pidiendo en su ventana
    'section-e2e-passphrase',
    'section-ferry', 'section-guests', 'section-whitelist', 'section-template',
    'section-large-server', 'section-sounds-admin', 'section-bots', 'section-tags-admin',
    // De Haven y CV Chat no las usa: actualizar Haven desde aca (romperia lo propio; se actualiza a mano y
    // probado), la voz (apagada en todos los canales), sus insignias (CV Chat tiene sus medallas), sus codigos
    // de invitacion ("Invitar gente" los reemplaza), la limpieza automatica (borraria mensajes) y su editor
    // de diseño (choca con el de CV Chat)
    'section-update', 'section-connectivity', 'section-badges', 'section-invite', 'section-cleanup', 'section-modmode',
    // Nuevas en Haven 4.31 que CV Chat no usa: las llamadas (la voz esta apagada), los tipos de canal y las cuentas de
    // bots. (Sus "Novedades" ya no estan: se sacaron del chat el 4/12/2026)
    'section-call-settings', 'section-channel-types', 'section-bot-accounts'];
  const ALL = [...USER, ...ADMIN].flatMap(c => c.ids).concat(REMOVED);
  let built = false, current = null, refs = {};
  // Haven 4.31 arma sus propias paginas en Configuracion (app-settings-pages.js): esconde las secciones que no son de
  // su pagina (sp-off), achica los textos de ayuda a un boton ⓘ (sp-tip) y cambia margenes (sp-body). Aca las paginas
  // son las de CV Chat, asi que eso se deshace (1/12/2026: no se veian la contraseña, los dos pasos, los avisos...).
  // (las paginas son las de CV Chat: momento '_showSettingsPage', cv-base.js, lo frena siempre)
  cvAl('_showSettingsPage', () => false);
  function sinPaginasHaven() {
    const m = document.getElementById('settings-modal');
    if (!m) return;
    m.classList.remove('sp-search');
    m.querySelectorAll('.sp-body').forEach((x) => x.classList.remove('sp-body'));
    m.querySelectorAll('.sp-nav').forEach((x) => x.classList.remove('sp-nav'));
    m.querySelectorAll('.sp-off').forEach((x) => x.classList.remove('sp-off'));
    m.querySelectorAll('.sp-list').forEach((x) => x.classList.add('pas-fuera'));
    m.querySelectorAll('.sp-tip-btn').forEach((x) => x.remove());
    m.querySelectorAll('.sp-tip').forEach((x) => x.classList.remove('sp-tip', 'sp-tip-open'));
  }
  // Quien entro como invitado (sin cuenta): solo idioma y accesibilidad
  const esInv = () => !!(window.app && window.app.user && window.app.user.isGuest);
  // El tema de CV Chat (js/cv-temas.js): su pantalla aparece cuando hay mas de uno para elegir
  const TEMA = { id: 'tema', icon: '🎨', name: 'Tema', extra: 'temas', ids: [] };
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
    textosAjustes();
  }
  // Textos de Haven que quedaban en ingles, nombrando a Haven o poco claros
  function textosAjustes() {
    const fila = (input) => { const i = document.getElementById(input); return i && i.closest('label'); };
    const ayuda = (lab) => { let n = lab && lab.nextElementSibling; return n && n.matches('.settings-hint') ? n : null; };
    const poner = (input, nombre, explica) => {
      const lab = fila(input); if (!lab) return;
      const sp = lab.querySelector('span'); if (sp && nombre) sp.textContent = nombre;
      const h = ayuda(lab); if (h && explica) h.textContent = explica;
    };
    poner('server-title-input', null, 'Se muestra en la pantalla para entrar, debajo del logo.');
    const tos = document.querySelector('#section-custom-tos .settings-hint');
    if (tos) tos.textContent = 'Los términos de CV Chat: se muestran al crear una cuenta, para aceptarlos. Texto sin formato; una línea en blanco separa los párrafos.';
    const tosT = document.querySelector('#section-custom-tos .settings-section-subtitle span');
    if (tosT) tosT.textContent = 'Términos y condiciones';
    for (const h of refs.modal.querySelectorAll('.settings-hint')) {
      if (/CV Chat Desktop/.test(h.textContent)) h.textContent = h.textContent.replace(/CV Chat Desktop/g, 'la app de PC');
    }
    // Ejemplos que nombraban a Haven: el nombre del servidor y la direccion de vuelta del inicio de sesion externo (la de aca)
    const nombre = document.getElementById('server-name-input');
    if (nombre && /haven/i.test(nombre.placeholder)) nombre.placeholder = 'CV Chat';
    for (const c of refs.modal.querySelectorAll('code')) {
      if (/your-haven-address/.test(c.textContent)) c.textContent = c.textContent.replace(/https?:\/\/your-haven-address/g, location.origin);
      else if (/haven\.db\.pre-restore/.test(c.textContent)) c.textContent = c.textContent.replace(/haven\.db\.pre-restore/g, 'la base anterior (.pre-restore)');
    }
  }
  function backToList() { refs.modal.classList.remove('pas-detalle'); current = null; }

  // Partes de otras secciones que son de Haven y CV Chat no usa (se ocultan; lo guardado sigue igual)
  function sinHaven() {
    const fuera = (e) => { if (e) e.classList.add('pas-fuera'); };
    const fila = (id) => { const i = document.getElementById(id); return i && i.closest('label'); };
    const conAyuda = (lab) => { if (!lab) return; fuera(lab); for (let n = lab.nextElementSibling; n && n.matches('.settings-hint'); n = n.nextElementSibling) fuera(n); };
    const grupo = (id) => { const i = document.getElementById(id); return i && i.closest('.settings-group'); };
    // Un grupo de Seguridad: su titulo y todo lo que sigue hasta el proximo titulo
    const bloque = (clave) => {
      const t = document.querySelector('.settings-group-label span[data-i18n=' + JSON.stringify(clave) + ']');
      const lbl = t && t.closest('.settings-group-label');
      if (!lbl) return;
      fuera(lbl);
      for (let n = lbl.nextElementSibling; n && !n.matches('.settings-group-label'); n = n.nextElementSibling) fuera(n);
    };
    // Servidor: el banner ancho y los valores para miembros nuevos (los temas de Haven ya no existen)
    fuera(grupo('server-banner-file'));
    fuera(document.getElementById('member-defaults-group'));
    // Seguridad: inicio de sesion externo, referrer y privacidad de la voz
    bloque('settings.admin.oidc_group');
    bloque('settings.admin.referrer_policy_group');
    bloque('settings.admin.voice_privacy_group');
    // Notificaciones: lo de la voz
    fuera(fila('voice-master-volume'));
    fuera(fila('soundboard-master-volume'));
    for (const id of ['auto-accept-streams', 'hide-voice-panel', 'sidebar-voice-controls', 'notif-voice-action-cues-enabled']) conAyuda(fila(id));
    for (const id of ['notif-join-volume', 'notif-join-sound', 'notif-leave-volume', 'notif-leave-sound']) fuera(fila(id));
    fuera(document.getElementById('open-sound-manager-user-btn'));
  }

  // Los textos de "Mi cuenta", en castellano de aca y mas claros. Se ponen cada vez que se abre
  // (si Haven vuelve a traducir la pagina, quedan los suyos hasta la proxima vez)
  const TEXTOS = [
    ['#section-password .settings-section-title span', 'Contraseña'],
    ['#current-password', 'Tu contraseña actual', 'placeholder'],
    ['#new-password', 'Contraseña nueva (8 caracteres o más)', 'placeholder'],
    ['#confirm-password', 'Repetí la contraseña nueva', 'placeholder'],
    ['#change-password-btn', 'Cambiar contraseña'],
    ['#section-2fa .settings-section-title span', 'Verificación en dos pasos'],
    ['#totp-enable-area .settings-hint', 'Además de tu contraseña, para entrar te va a pedir un código de 6 números que te da una app en el celular (Google Authenticator, Authy). Aunque alguien sepa tu contraseña, sin tu celular no puede entrar.'],
    ['#totp-enable-btn', 'Activar verificación en dos pasos'],
    ['#totp-setup-area > .settings-hint:first-child', '1. Abrí la app (Google Authenticator, Authy…) y escaneá este código:'],
    ['#totp-setup-area > .settings-hint:nth-of-type(2)', 'Si no podés escanearlo, cargá esta clave a mano:'],
    ['#totp-setup-password', '2. Tu contraseña de CV Chat', 'placeholder'],
    ['#totp-verify-code', '3. El código de 6 números que muestra la app', 'placeholder'],
    ['#totp-verify-setup-btn', 'Verificar y activar'],
    ['#totp-backup-area .settings-hint', 'Guardá estos códigos en un lugar seguro: si perdés el celular, cada uno te deja entrar una vez.'],
    ['#totp-disable-password', 'Tu contraseña, para hacer cambios', 'placeholder'],
    ['#totp-manage-area .settings-hint:first-child span', 'La verificación en dos pasos está activada'],
    ['#totp-disable-btn', 'Desactivar'],
    ['#totp-regen-backup-btn', 'Nuevos códigos de respaldo'],
    ['#totp-backup-area h5 span', 'Códigos de respaldo'],
    ['#totp-copy-backup-btn span', 'Copiar los códigos'],
    ['#section-sessions .settings-hint[data-i18n]', 'Los dispositivos que tienen CV Chat abierto ahora. Si creés que alguien más entró a tu cuenta, cerrá la sesión en los demás y cambiá la contraseña.'],
    ['#revoke-sessions-btn', 'Cerrar sesión en los demás dispositivos'],
    ['#section-recovery .settings-section-title span', 'Códigos de recuperación'],
    ['#section-recovery > .settings-hint[data-i18n]', 'Códigos para volver a entrar si te olvidás la contraseña y no podés usar tu email. Guardalos en un lugar seguro: cada uno sirve una sola vez.'],
    ['#recovery-e2e-warning > span', '⚠️ Ojo: si cambiás la contraseña con uno de estos códigos, tus mensajes privados anteriores ya no se van a poder leer.'],
    ['#recovery-gen-password', 'Tu contraseña', 'placeholder'],
    ['#recovery-generate-btn', 'Crear códigos de recuperación'],
    ['#section-delete-account > .settings-section-title span', 'Eliminar cuenta'],
    ['#section-delete-account > .settings-hint', 'Borra tu cuenta para siempre. No se puede deshacer.'],
    ['#delete-account-btn', 'Eliminar mi cuenta'],
  ];
  function textosCuenta() {
    for (const [sel, txt, attr] of TEXTOS) {
      const e = document.querySelector('#settings-modal ' + sel);
      if (!e) continue;
      if (attr) e.setAttribute(attr, txt); else e.textContent = txt;
    }
    // "Recomendado" al lado del titulo mientras no esta activada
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
    caja.appendChild(el('h5', 'settings-section-title', '🔗 Tus cuentas'));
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
    row(st && st.avatar, '🌐', 'Círculo Vicioso', '@' + (yo.username || '') + ' · la misma cuenta', true, 'Ver', () => { window.open(web + '/cuenta', '_blank', 'noopener'); });
    // (El foro ya no sale como una cuenta: es parte de esta misma desde diciembre de 2026, el dueño el 4/12/2026. Lo que
    // alguien escribio en el foro viejo con otro mail se suma en la linea de abajo)
    if (st && st.disponible) {
      row(st.vinculado && st.discord && st.discord.avatar, '🎮', 'Discord', st.vinculado ? '@' + (st.discord && st.discord.usuario) : 'Sin vincular · para recuperar tu historial', !!st.vinculado,
        st.vinculado ? 'Administrar' : 'Vincular', () => { location.href = '/puente/vincular'; });
    }
    if (window.puenteEmail) {
      const valor = em && em.email ? em.email + (em.confirmado ? ' · confirmado' : ' · sin confirmar') : 'Sin email · para recuperar la contraseña';
      row(null, '✉️', 'Email de recuperación', valor, !!(em && em.confirmado), em && em.email ? 'Cambiar' : 'Agregar', () => window.puenteEmail.open());
    }
    // La app de Android (en prueba hasta que sale en Google Play: window.puentePlay, de instalar.js): "Mandar mi opinión" (opiniones.js)
    if (window.puenteOpinion && window.puenteOpinion.esApp()) row(null, '📱', window.puentePlay && window.puentePlay.publicada ? 'App de Android' : 'App de Android (en prueba)', 'Contanos qué anda mal o qué mejorar', true, 'Opinar', () => window.puenteOpinion.abrir());
    box.appendChild(caja);
    // Lo que alguien escribio en el foro viejo con otro mail (con el mismo, se sumo solo): sumarlo con un codigo que
    // llega a ese mail (clave.js). No es una cuenta aparte: es traer esos mensajes a esta
    if (cf && cf.disponible && !cf.unida) {
      const f = el('div', 'pas-fila');
      const t = el('div', 'pas-fila-texto');
      t.append(el('b', null, '📜 ¿Escribías en el foro viejo?'), el('span', null, 'Si usabas otro mail, sumá lo que escribiste a esta cuenta.'));
      const b = el('button', 'pas-boton', 'Sumar'); b.type = 'button'; b.addEventListener('click', () => sumarForo(fillLinks));
      f.append(t, b); box.appendChild(f);
    }
  }

  // Sumar la cuenta del foro viejo: el mail o el usuario del foro, el codigo que llega a ese mail, y listo
  function sumarForo(listo) {
    if (document.getElementById('puente-sumar-foro')) return;
    const token = (() => { try { return localStorage.getItem('haven_token'); } catch { return null; } })();
    const post = (u, body) => fetch(u, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(r => r.json().catch(() => ({})).then(d => ({ ok: r.ok, d }))).catch(() => ({ ok: false, d: { error: 'No hay conexión. Probá de nuevo.' } }));
    const capa = el('div'); capa.id = 'puente-sumar-foro';
    capa.style.cssText = 'position:fixed;inset:0;z-index:100010;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.7)';
    const caja = el('div');
    caja.style.cssText = 'position:relative;width:100%;max-width:420px;padding:22px;border-radius:10px;background:#313338;color:#dbdee1;font-size:14px;line-height:1.45';
    const cerrar = () => capa.remove();
    capa.addEventListener('click', (e) => { if (e.target === capa) cerrar(); });
    const x = el('button', null, '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar');
    x.style.cssText = 'position:absolute;top:8px;right:10px;border:0;background:none;color:#b5bac1;font-size:24px;cursor:pointer';
    x.addEventListener('click', cerrar);
    const h = el('h2', null, 'Sumar tu cuenta del foro'); h.style.cssText = 'margin:0 0 6px;color:#f2f3f5;font-size:19px';
    const p = el('p', null, 'Poné el mail (o el usuario) que usabas en el foro de Círculo Vicioso: te mandamos un código a ese mail y todo lo que escribiste pasa a esta cuenta.');
    p.style.cssText = 'margin:0 0 12px;color:#b5bac1';
    const input = el('input'); input.type = 'text'; input.maxLength = 200; input.placeholder = 'Tu mail o tu usuario del foro';
    input.style.cssText = 'width:100%;box-sizing:border-box;padding:10px 12px;border:0;border-radius:6px;background:#1e1f22;color:#dbdee1;font:inherit';
    const err = el('div'); err.style.cssText = 'min-height:1.2em;margin:8px 0;color:#f23f43;font-size:13px';
    const btn = el('button', null, 'Mandarme el código'); btn.type = 'button';
    btn.style.cssText = 'width:100%;padding:10px;border:0;border-radius:6px;background:#5865f2;color:#fff;font:inherit;font-weight:600;cursor:pointer';
    caja.append(x, h, p, input, err, btn);
    capa.appendChild(caja);
    document.body.appendChild(capa);
    input.focus();
    let paso = 'dato';
    async function seguir() {
      const v = input.value.trim();
      if (!v) { err.textContent = paso === 'dato' ? 'Escribí tu mail o tu usuario del foro.' : 'Poné el código del mail.'; input.focus(); return; }
      btn.disabled = true; err.textContent = '';
      if (paso === 'dato') {
        const { ok, d } = await post('/puente/api/foro/sumar/codigo', { dato: v });
        btn.disabled = false;
        if (!ok) { err.textContent = (d && d.error) || 'No se pudo. Probá de nuevo.'; return; }
        paso = 'codigo';
        p.textContent = 'Te mandamos un código a ' + (d.email || 'tu mail del foro') + ' para sumar la cuenta de ' + (d.nombre || 'el foro') + '. Vence en 10 minutos (si no llega, revisá el spam).';
        input.value = ''; input.placeholder = 'El código de 6 números'; input.inputMode = 'numeric'; input.maxLength = 6;
        btn.textContent = 'Sumar mi cuenta del foro';
        input.focus();
        return;
      }
      const { ok, d } = await post('/puente/api/foro/sumar', { codigo: v });
      btn.disabled = false;
      if (!ok) { err.textContent = (d && d.error) || 'No se pudo. Probá de nuevo.'; return; }
      h.textContent = '¡Listo!';
      p.textContent = 'Tu cuenta del foro ya es parte de esta: ' + (d.mensajes || 0) + ' mensajes' + (d.megusta ? ', ' + d.megusta + ' me gusta' : '') + ' y lo demás que tenías. Se ve en el foro con tu nombre.';
      input.remove(); err.remove();
      btn.textContent = 'Cerrar';
      btn.onclick = () => { cerrar(); try { listo && listo(); } catch { /* sigue */ } };
      paso = 'listo';
    }
    btn.addEventListener('click', () => { if (paso !== 'listo') seguir(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); seguir(); } if (e.key === 'Escape') cerrar(); });
  }

  function build(modal) {
    if (built) return;
    const box = modal.querySelector('.modal');
    if (!box) return;
    built = true;
    box.classList.add('pas');
    const h3 = box.querySelector('h3');
    if (h3) h3.textContent = 'Configuración';
    // El menu propio (las categorias) en lugar del de Haven y sus pestañas
    const nav = el('nav', 'pas-nav');
    const group = (title, cats) => {
      nav.appendChild(el('div', 'pas-grupo', title));
      for (const c of cats) {
        const b = el('button', 'pas-item'); b.type = 'button'; b.dataset.cat = c.id;
        b.append(el('span', 'pas-ico', c.icon), el('span', 'pas-nombre', c.name), el('span', 'pas-flecha', '›'));
        b.addEventListener('click', () => show(c));
        nav.appendChild(b);
      }
    };
    // El invitado: solo lo que le sirve (idioma y accesibilidad) y, arriba de todo, quedarse con su nombre (su cuenta).
    // Mi cuenta (contraseña, dos pasos, email), el perfil y los avisos son de las cuentas
    if (esInv()) {
      nav.appendChild(el('div', 'pas-grupo', 'Tu cuenta'));
      const b = el('button', 'pas-item pas-crear'); b.type = 'button';
      b.append(el('span', 'pas-ico', '⭐'), el('span', 'pas-nombre', 'Crear mi cuenta'), el('span', 'pas-flecha', '›'));
      b.addEventListener('click', () => { document.getElementById('close-settings-btn')?.click(); setTimeout(() => window.puenteInvitado && window.puenteInvitado.crearCuenta(), 50); });
      nav.appendChild(b);
    }
    group('Ajustes de usuario', misCats());
    const app = window.app;
    if (app && typeof app._hasAnyAdminSettingsAccess === 'function' && app._hasAnyAdminSettingsAccess()) group('Administración', ADMIN);
    // El codigo de CV Chat es libre (AGPL): al pie, el enlace a su codigo fuente, como pide la licencia (12/12/2026)
    const libre = el('a', 'pas-libre', 'CV Chat es software libre · Código fuente');
    libre.href = 'https://github.com/pablowdev/cv-chat'; libre.target = '_blank'; libre.rel = 'noopener noreferrer';
    nav.appendChild(libre);
    // Encabezado del contenido (en el celular, con la flecha para volver)
    const head = el('div', 'pas-cabeza');
    const back = el('button', 'pas-volver', '‹'); back.type = 'button'; back.setAttribute('aria-label', 'Volver');
    back.addEventListener('click', backToList);
    const title = el('h2', 'pas-titulo', '');
    head.append(back, title);
    // Lo propio de CV Chat en cada categoria
    const links = el('div', 'pas-extra'); links.dataset.cat = 'cuenta';
    const perfil = el('div', 'pas-extra'); perfil.dataset.cat = 'perfil';
    const pr = el('div', 'pas-fila');
    const pt = el('div', 'pas-fila-texto'); pt.append(el('b', null, '✨ Tu perfil'), el('span', null, 'Nombre, avatar, estilo del nombre, banner, tema y más.'));
    const pb = el('button', 'pas-boton', 'Editar perfil'); pb.type = 'button';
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
    for (const id of REMOVED) { document.getElementById(id)?.classList.add('pas-fuera'); navItemFor(id)?.classList.add('pas-fuera'); }
    sinHaven();
    sinPaginasHaven();
    const pw = document.getElementById('section-password'), tf = document.getElementById('section-2fa');
    if (pw && tf) pw.insertAdjacentElement('afterend', tf);
    // Al activarla o desactivarla Haven muestra otra parte: el "Recomendado" se acomoda solo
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
    try { sinPaginasHaven(); } catch (err) { console.warn('[puente] configuracion (paginas de Haven):', err); }
    build(modal);
    if (!built) return;
    // En la computadora se abre en "Mi cuenta"; en el celular, en la lista
    if (mobile()) { backToList(); for (const x of refs.extras) x.hidden = true; }
    else show(current || misCats()[0]);
  }
  window.puenteAjustes = {
    enDetalle: () => !!(refs.modal && refs.modal.classList.contains('pas-detalle') && mobile() && document.getElementById('settings-modal')?.style.display === 'flex'),
    volver: () => backToList(),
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
    /* Listas y botones chicos de Haven (valores para miembros nuevos, roles, insignias, idioma, accesibilidad) */
    #settings-modal .pas-contenido .member-defaults-row, #settings-modal .pas-contenido .member-defaults-row span, #settings-modal .pas-contenido .role-preview-item span, #settings-modal .pas-contenido .badge-admin-how, #settings-modal .pas-contenido .density-label, #settings-modal .pas-contenido .a11y-reset-btn, #settings-modal .pas-contenido .lang-name, #settings-modal .pas-contenido .zoom-value, #settings-modal .pas-contenido .whitelist-username, #settings-modal .pas-contenido .whitelist-username * { font-size: .875rem !important; }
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
    #settings-modal #section-2fa.pas-2fa-apagada .settings-section-title::after { content: 'Recomendado'; display: inline-block; margin-left: .375rem; padding: .125rem .5rem; border-radius: 1rem; background: #5865f2; color: #fff; font-size: .75rem; font-weight: 700; }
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
    try { sinPaginasHaven(); } catch (err) { console.warn('[puente] configuracion (paginas de Haven):', err); }
    let was = m.style.display === 'flex';
    new MutationObserver(() => {
      const now = m.style.display === 'flex';
      if (now && !was) { try { opened(); } catch (err) { console.warn('[puente] configuracion:', err); } }
      was = now;
    }).observe(m, { attributes: true, attributeFilter: ['style'] });
  })();
});
