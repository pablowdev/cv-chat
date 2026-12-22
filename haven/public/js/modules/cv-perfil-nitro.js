// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Perfil como en Discord con Nitro, pero gratis (perfil.js):
//  - Se ve en todos lados: el estilo del nombre (color, degradé y fuente) en los
//    mensajes, la lista de miembros y la tarjeta; el tema (degradé de dos colores)
//    y el banner en la tarjeta de perfil.
//  - "Editar perfil" es uno solo, se abra desde donde se abra (el menu de abajo a
//    la izquierda, la tarjeta, la lista): el de Haven rearmado como el de Discord,
//    con las opciones a la izquierda, la vista previa en vivo al medio y lo que en
//    CV Chat es gratis a la derecha. Usa las mismas piezas de Haven (foto, marco,
//    forma, biografia, cumpleaños, animaciones, grupos) para guardarlas como
//    siempre; el estilo, el tema y el banner los guarda perfil.js.
cvTemprano('perfil-nitro', function () {
  const CV_APP = window.cvConfig().app || 'CV Chat'; // (el nombre de la app; antes se escribia al servir aviso.js)
  const storage = (fn) => { try { return fn(); } catch { return null; } };
  const token = () => storage(() => localStorage.getItem('haven_token'));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const okColor = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  const okUrl = b => typeof b === 'string' && /^\/uploads\/puente-banners\/[\w.-]+$/.test(b);
  const FONTS = [
    ['normal', 'Normal', "inherit"],
    ['redondeada', L('Redondeada', 'Rounded'), "'PuenteRedondeada', sans-serif"],
    ['manuscrita', L('Manuscrita', 'Handwritten'), "'PuenteManuscrita', cursive"],
    ['moderna', L('Moderna', 'Modern'), "'PuenteModerna', sans-serif"],
    ['medieval', 'Medieval', "'PuenteMedieval', serif"],
    ['pixel', 'Pixel', "'VT323', monospace"],
    ['terror', L('Terror', 'Horror'), "'PuenteTerror', cursive"],
    ['angosta', L('Angosta', 'Narrow'), "'PuenteAngosta', sans-serif"],
  ];
  const fontCss = k => (FONTS.find(f => f[0] === k) || FONTS[0])[2];
  let map = {};

  // ── Como se ve en todos lados ──
  const style = el('style'); style.id = 'puente-colores';
  document.head.appendChild(style);
  function nameRules(sel, v) {
    const r = [];
    if (v.f && v.f !== 'normal') r.push(`font-family: ${fontCss(v.f)} !important;` + (v.f === 'pixel' ? ' font-size: 1.12em;' : '') + (v.f === 'angosta' ? ' letter-spacing: .02em;' : ''));
    if (okColor(v.c) && okColor(v.c2)) r.push(`background: linear-gradient(90deg, ${v.c}, ${v.c2}) !important; -webkit-background-clip: text !important; background-clip: text !important; color: transparent !important; -webkit-text-fill-color: transparent !important;`);
    else if (okColor(v.c)) r.push(`color: ${v.c} !important;`);
    return r.length ? `${sel} { ${r.join(' ')} }` : '';
  }
  function paintColors() {
    const rules = [];
    for (const [id, v] of Object.entries(map)) {
      if (!/^\d+$/.test(id)) continue;
      rules.push(nameRules(`.message[data-user-id="${id}"] .message-author, .thread-message[data-user-id="${id}"] .thread-msg-author, .user-item[data-user-id="${id}"] .user-item-name, #profile-popup[data-puente-uid="${id}"] .profile-popup-displayname`, v));
    }
    style.textContent = rules.filter(Boolean).join('\n');
  }
  function paintPopup(popup, id) {
    if (!popup) return;
    popup.dataset.puenteUid = String(id);
    const v = map[id] || {};
    const banner = popup.querySelector('.profile-popup-banner');
    const themed = okColor(v.t1) && okColor(v.t2);
    popup.classList.toggle('puente-tema', themed);
    if (themed) popup.style.setProperty('--pt', `linear-gradient(180deg, ${v.t1}, ${v.t2})`);
    if (banner) {
      if (okUrl(v.b)) { banner.style.background = `#202024 center / cover no-repeat url("${v.b}")`; banner.classList.add('puente-con-banner'); }
      else if (themed) banner.style.background = v.t1;
    }
  }
  async function load() {
    const d = await fetch('/puente/api/perfil/todos', { headers: { Authorization: 'Bearer ' + token() } }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (d) { map = d; paintColors(); }
  }

  // ── El editor ──
  const PALETTE = ['#f23f43', '#f47b67', '#f0b232', '#fee75c', '#57f287', '#23a55a', '#1abc9c', '#00a8fc', '#5865f2', '#9b59b6', '#eb459e', '#ff73fa', '#e67e22', '#99aab5', '#ffffff'];
  const THEMES = [['#5865f2', '#eb459e'], ['#1abc9c', '#2c3e50'], ['#f0b232', '#e74c3c'], ['#0b1d3a', '#3a7bd5'], ['#3b0a45', '#ff4f9a'], ['#2d3436', '#636e72'], ['#00a8fc', '#57f287'], ['#7b2ff7', '#f107a3']];
  let st = null, built = false, refs = {};

  function section(title, hint) {
    const s = el('section', 'pep-sec');
    s.appendChild(el('h4', 'pep-titulo', title));
    if (hint) s.appendChild(el('p', 'pep-ayuda', hint));
    return s;
  }

  function preview() {
    const app = window.app, me = app && app.user;
    if (!me || !refs.card) return;
    const name = (document.getElementById('rename-input') || {}).value || me.displayName || me.username;
    refs.pName.textContent = name;
    refs.pUser.textContent = '@' + me.username;
    const bio = ((document.getElementById('edit-profile-bio') || {}).value || '').trim();
    refs.pBio.textContent = bio || L('Contá algo de vos en "Sobre mí".', 'Write something about yourself in "About me".');
    refs.pBio.classList.toggle('vacio', !bio);
    // Nombre con su estilo
    refs.pName.removeAttribute('style');
    const v = { c: st.color, c2: st.mode === 'degrade' ? st.color2 : null, f: st.fuente };
    if (st.mode === 'sin') { v.c = null; v.c2 = null; }
    if (v.f && v.f !== 'normal') refs.pName.style.fontFamily = fontCss(v.f).replace(/ !important/, '');
    if (okColor(v.c) && okColor(v.c2)) Object.assign(refs.pName.style, { background: `linear-gradient(90deg, ${v.c}, ${v.c2})`, webkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', webkitTextFillColor: 'transparent' });
    else if (okColor(v.c)) refs.pName.style.color = v.c;
    // Tema y banner
    const themed = okColor(st.tema1) && okColor(st.tema2);
    refs.card.style.background = themed ? `linear-gradient(180deg, ${st.tema1}, ${st.tema2})` : '';
    refs.card.classList.toggle('con-tema', themed);
    refs.pBanner.style.background = okUrl(st.banner) ? `#202024 center / cover no-repeat url("${st.banner}")` : themed ? st.tema1 : '';
    // Foto: la misma que muestra el editor de Haven
    const shape = (document.querySelector('#avatar-shape-picker .avatar-shape-btn.active') || {}).dataset?.shape || 'circle';
    refs.pAvatar.className = 'pep-t-avatar avatar-' + (/^[a-z]+$/.test(shape) ? shape : 'circle');
    const src = avatarSrc();
    refs.pAvatar.textContent = '';
    if (src) { const i = el('img'); i.src = src; i.alt = ''; refs.pAvatar.appendChild(i); }
    else refs.pAvatar.textContent = (name || '?').trim().charAt(0).toUpperCase();
    // Botones elegidos
    refs.fonts.querySelectorAll('button').forEach(b => b.classList.toggle('activo', b.dataset.f === (st.fuente || 'normal')));
    refs.modes.querySelectorAll('button').forEach(b => b.classList.toggle('activo', b.dataset.m === st.mode));
    refs.colorRow.hidden = st.mode === 'sin';
    refs.c2.hidden = st.mode !== 'degrade';
    refs.c1.value = st.color || '#5865f2'; refs.c2.value = st.color2 || '#eb459e';
    refs.t1.value = st.tema1 || '#5865f2'; refs.t2.value = st.tema2 || '#eb459e';
    refs.themeNone.classList.toggle('activo', !themed);
    refs.bannerRm.hidden = !okUrl(st.banner);
    refs.fonts.querySelectorAll('button span').forEach(s => { s.textContent = name; });
  }
  function avatarSrc() {
    const p = document.getElementById('avatar-upload-preview');
    const img = p && p.querySelector('img');
    if (img && img.src) return img.src;
    const bg = p ? getComputedStyle(p).backgroundImage : '';
    const m = /url\("?(.*?)"?\)/.exec(bg || '');
    if (m) return m[1];
    const app = window.app;
    return app && app.user && app.user.avatar ? app.user.avatar : null;
  }

  function build(modal) {
    const box = modal.querySelector('.modal');
    if (!box || built) return;
    built = true;
    const app = window.app;
    const $ = (id) => document.getElementById(id);
    box.classList.add('pep-modal');
    modal.classList.add('pep-overlay');

    const grid = el('div', 'pep-grid');
    const left = el('div', 'pep-opciones'), mid = el('div', 'pep-medio'), right = el('aside', 'pep-beneficios');
    grid.append(left, mid, right);

    // Nombre
    const nameGroup = $('rename-input')?.closest('.form-group');
    box.querySelector('.modal-desc')?.remove();
    let s = section(L('Nombre para mostrar', 'Display name'), L('Cualquier nombre de hasta 32 caracteres.', 'Any name of up to 32 characters.'));
    if (nameGroup) { nameGroup.querySelector('label')?.remove(); s.appendChild(nameGroup); }
    left.appendChild(s);

    // Estilo del nombre
    s = section(L('Estilo del nombre', 'Name style'), L('Fuente y color, como el de Nitro.', "Font and color, like Nitro's."));
    const fonts = el('div', 'pep-fuentes');
    for (const [k, label, css] of FONTS) {
      const b = el('button', 'pep-fuente'); b.type = 'button'; b.dataset.f = k; b.title = label;
      const sample = el('span'); sample.style.fontFamily = css; b.append(sample, el('small', null, label));
      b.addEventListener('click', () => { st.fuente = k === 'normal' ? null : k; preview(); });
      fonts.appendChild(b);
    }
    const modes = el('div', 'pep-modos');
    for (const [m, label] of [['sin', L('Sin color', 'No color')], ['solido', 'Color'], ['degrade', L('Degradé', 'Gradient')]]) {
      const b = el('button', null, label); b.type = 'button'; b.dataset.m = m;
      b.addEventListener('click', () => { st.mode = m; if (m !== 'sin' && !st.color) st.color = '#5865f2'; if (m === 'degrade' && !st.color2) st.color2 = '#eb459e'; preview(); });
      modes.appendChild(b);
    }
    const colorRow = el('div', 'pep-colores');
    const c1 = el('input'); c1.type = 'color'; c1.title = 'Color'; c1.addEventListener('input', () => { st.color = c1.value.toLowerCase(); preview(); });
    const c2 = el('input'); c2.type = 'color'; c2.title = L('Segundo color', 'Second color'); c2.addEventListener('input', () => { st.color2 = c2.value.toLowerCase(); preview(); });
    const sw = el('div', 'pep-muestras');
    for (const c of PALETTE) {
      const b = el('button', 'pep-muestra'); b.type = 'button'; b.style.background = c; b.title = c;
      b.addEventListener('click', () => { st.color = c; preview(); });
      sw.appendChild(b);
    }
    colorRow.append(c1, c2, sw);
    s.append(fonts, modes, colorRow);
    left.appendChild(s);

    // Avatar, forma y decoracion
    s = section('Avatar', L('JPG, PNG, WebP o GIF animado.', 'JPG, PNG, WebP or animated GIF.'));
    const avatarRow = $('avatar-upload-btn')?.closest('.avatar-upload-row');
    if (avatarRow) {
      const notes = [];
      for (let n = avatarRow.nextElementSibling; n && n.tagName === 'SMALL'; n = n.nextElementSibling) notes.push(n);
      s.appendChild(avatarRow);
      notes.filter(n => n.id === 'avatar-edit-note').forEach(n => s.appendChild(n));
      notes.filter(n => n.id !== 'avatar-edit-note').forEach(n => n.remove());
    }
    const shape = $('avatar-shape-picker');
    if (shape) {
      s.appendChild(el('h5', 'pep-sub', L('Forma', 'Shape'))); s.appendChild(shape);
      shape.addEventListener('click', () => setTimeout(preview, 0)); // Haven marca la elegida y despues se ve en la vista previa
    }
    left.appendChild(s);

    s = section(L('Decoración del avatar', 'Avatar decoration'), L('Una imagen (PNG con transparencia o GIF) que rodea tu foto.', 'An image (PNG with transparency or GIF) that goes around your photo.'));
    const borderRow = $('border-upload-btn')?.closest('.avatar-upload-row');
    if (borderRow) {
      for (let n = borderRow.nextElementSibling; n && n.tagName === 'SMALL'; n = borderRow.nextElementSibling) n.remove();
      s.appendChild(borderRow);
    }
    left.appendChild(s);

    // Banner
    s = section(L('Banner del perfil', 'Profile banner'), L('Una imagen o un GIF arriba de tu tarjeta.', 'An image or a GIF at the top of your card.'));
    const brow = el('div', 'pep-fila');
    const file = el('input'); file.type = 'file'; file.accept = 'image/png,image/jpeg,image/webp,image/gif'; file.hidden = true;
    const up = el('button', 'pep-boton', L('Cambiar banner', 'Change banner')); up.type = 'button';
    const rm = el('button', 'pep-boton gris', L('Quitar', 'Remove')); rm.type = 'button';
    const note = el('p', 'pep-nota', '');
    const say = (t, bad) => { note.textContent = t; note.classList.toggle('mal', !!bad); };
    up.addEventListener('click', () => file.click());
    file.addEventListener('change', () => {
      const f = file.files && file.files[0];
      file.value = '';
      if (!f) return;
      if (f.size > 6 * 1024 * 1024) { say(L('La imagen es muy pesada (hasta 6 MB).', 'The image is too large (up to 6 MB).'), true); return; }
      const rd = new FileReader();
      rd.onload = async () => {
        up.disabled = true; say(L('Subiendo…', 'Uploading…'));
        const r = await fetch('/puente/api/perfil/banner', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ imagen: rd.result }) }).catch(() => null);
        const d = r ? await r.json().catch(() => ({})) : {};
        up.disabled = false;
        if (!r || !r.ok) { say(d.error || L('No se pudo subir. Probá de nuevo.', "Couldn't upload it. Try again."), true); return; }
        st.banner = d.banner; map[app.user.id] = { ...(map[app.user.id] || {}), b: d.banner }; say(''); preview();
      };
      rd.readAsDataURL(f);
    });
    rm.addEventListener('click', async () => {
      const r = await fetch('/puente/api/perfil/banner', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ quitar: true }) }).catch(() => null);
      if (r && r.ok) { st.banner = null; if (map[app.user.id]) delete map[app.user.id].b; preview(); }
    });
    brow.append(up, rm, file);
    s.append(brow, note);
    left.appendChild(s);

    // Tema del perfil
    s = section(L('Tema del perfil', 'Profile theme'), L('Un degradé de dos colores en toda tu tarjeta.', 'A two-color gradient across your whole card.'));
    const trow = el('div', 'pep-colores');
    const t1 = el('input'); t1.type = 'color'; t1.title = L('Principal', 'Primary');
    const t2 = el('input'); t2.type = 'color'; t2.title = L('Acento', 'Accent');
    t1.addEventListener('input', () => { st.tema1 = t1.value.toLowerCase(); if (!st.tema2) st.tema2 = t2.value.toLowerCase(); preview(); });
    t2.addEventListener('input', () => { st.tema2 = t2.value.toLowerCase(); if (!st.tema1) st.tema1 = t1.value.toLowerCase(); preview(); });
    const tl = el('div', 'pep-etiquetas'); tl.append(el('span', null, L('Principal', 'Primary')), el('span', null, L('Acento', 'Accent')));
    const presets = el('div', 'pep-muestras');
    const themeNone = el('button', 'pep-sin-tema', L('Sin tema', 'No theme')); themeNone.type = 'button';
    themeNone.addEventListener('click', () => { st.tema1 = null; st.tema2 = null; preview(); });
    presets.appendChild(themeNone);
    for (const [a, b] of THEMES) {
      const bt = el('button', 'pep-muestra'); bt.type = 'button'; bt.style.background = `linear-gradient(180deg, ${a}, ${b})`;
      bt.addEventListener('click', () => { st.tema1 = a; st.tema2 = b; preview(); });
      presets.appendChild(bt);
    }
    trow.append(t1, t2);
    s.append(trow, tl, presets);
    left.appendChild(s);

    // Sobre mi, cumpleaños, animaciones
    const bioGroup = $('edit-profile-bio')?.closest('.form-group');
    if (bioGroup) { s = section(L('Sobre mí', 'About me')); bioGroup.querySelector('label')?.remove(); bioGroup.querySelector('.muted-text')?.remove(); s.appendChild(bioGroup); left.appendChild(s); }
    const bday = $('edit-profile-birthday')?.closest('.form-group');
    if (bday) { s = section(L('Cumpleaños', 'Birthday'), L('Se elige una sola vez.', 'You can only choose it once.')); bday.querySelector('label[for="edit-profile-birthday"]')?.remove(); s.appendChild(bday); left.appendChild(s); }
    const anim = $('animate-profile-select');
    if (anim) {
      s = section(L('Animaciones', 'Animations'), L('Cuándo se mueven tu foto y tu decoración si son GIF.', 'When your photo and your decoration move, if they are GIFs.'));
      const t = $('animate-learn-more-toggle'), b = $('animate-learn-more-body');
      s.appendChild(anim);
      if (t) s.appendChild(t);
      if (b) s.appendChild(b);
      left.appendChild(s);
    }
    // Lo que sobra del editor viejo (titulos sueltos) no se ve. Escondido y no sacado: desde Haven 4.31 ahi adentro
    // estan su banner y su tema, y al abrir el editor los busca (sin ellos tiraba un error y el nuestro no se
    // actualizaba desde la segunda vez, 1/12/2026)
    // (son dos desde la 4.31: el segundo dejaba "Borde" y "Perfil animado" sueltos arriba de todo)
    box.querySelectorAll('.avatar-settings').forEach((x) => x.classList.add('pep-fuera'));

    // Mas opciones: grupos
    const more = el('details', 'pep-mas');
    more.appendChild(el('summary', null, L('Más opciones', 'More options')));
    const groups = $('rename-modal-groups-section'); if (groups) more.appendChild(groups);
    left.appendChild(more);

    // Vista previa (al medio)
    const card = el('div', 'pep-tarjeta');
    const pBanner = el('div', 'pep-t-banner');
    const pAvatar = el('div', 'pep-t-avatar');
    const body = el('div', 'pep-t-cuerpo');
    const pName = el('div', 'pep-t-nombre'), pUser = el('div', 'pep-t-usuario');
    const pBioT = el('div', 'pep-t-titulo', L('Sobre mí', 'About me')), pBio = el('div', 'pep-t-bio');
    body.append(pName, pUser, pBioT, pBio);
    card.append(pBanner, pAvatar, body);
    mid.append(el('div', 'pep-vista-titulo', L('Vista previa', 'Preview')), card);

    // Gratis en CV Chat (a la derecha)
    right.appendChild(el('h4', 'pep-titulo', L('Gratis en ' + CV_APP, `Free in ${CV_APP}`)));
    right.appendChild(el('p', 'pep-ayuda', L('Lo que en Discord se paga con Nitro, acá viene incluido.', 'What you pay for with Nitro on Discord is included here.')));
    const tbl = el('div', 'pep-tabla');
    const row = (cells, head) => { const r = el('div', 'pep-tfila' + (head ? ' cabeza' : '')); cells.forEach((c, i) => r.appendChild(el('span', i ? 'pep-tcel' : 'pep-tnom', c))); tbl.appendChild(r); };
    row(['', 'Discord', 'Nitro', CV_APP], true);
    for (const r of [
      [L('Banner del perfil', 'Profile banner'), '✕', '✓', '✓'], [L('Tema del perfil', 'Profile theme'), '✕', '✓', '✓'], [L('Estilo del nombre', 'Name style'), '✕', '✓', '✓'],
      [L('Avatar animado (GIF)', 'Animated avatar (GIF)'), '✕', '✓', '✓'], [L('Decoración propia', 'Your own decoration'), '✕', '✕', '✓'], [L('Archivos', 'Files'), '10 MB', '500 MB', '25 MB'],
      [L('Emojis en todos lados', 'Emojis everywhere'), '✕', '✓', '✓'], [L('Tu historia y medallas', 'Your story and medals'), '✕', '✕', '✓'],
    ]) row(r);
    right.appendChild(tbl);
    right.appendChild(el('p', 'pep-precio', L('Nitro cuesta unos US$ 10 por mes. Acá, nada.', 'Nitro costs about US$ 10 a month. Here, nothing.')));

    const actions = box.querySelector('.modal-actions');
    box.insertBefore(grid, actions);
    refs = { card, pBanner, pAvatar, pName, pUser, pBio, fonts, modes, colorRow, c1, c2, t1, t2, themeNone, bannerRm: rm };

    // Vista previa en vivo
    for (const id of ['rename-input', 'edit-profile-bio']) $(id)?.addEventListener('input', preview);
    const ap = $('avatar-upload-preview');
    if (ap) new MutationObserver(preview).observe(ap, { attributes: true, childList: true, subtree: true });

    // Guardar: el estilo y el tema van a perfil.js; lo demas lo guarda Haven
    $('save-rename-btn')?.addEventListener('click', () => saveStyle(), true);
  }

  async function saveStyle() {
    if (!st) return;
    const app = window.app;
    const body = {
      color: st.mode === 'sin' ? null : st.color, color2: st.mode === 'degrade' ? st.color2 : null,
      fuente: st.fuente || null, tema1: st.tema1 || null, tema2: st.tema2 || null,
    };
    const cur = map[app.user.id] || {};
    if (body.color === (cur.c || null) && body.color2 === (cur.c2 || null) && body.fuente === (cur.f || null) && body.tema1 === (cur.t1 || null) && body.tema2 === (cur.t2 || null)) return;
    const r = await fetch('/puente/api/perfil/estilo', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) { if (app._showToast) app._showToast(d.error || L('No se pudo guardar el estilo', "Couldn't save the style"), 'error'); return; }
    map[app.user.id] = d.perfil || {};
    paintColors();
  }

  // (Los nombres de los botones del editor ("Cambiar avatar", "Recortar", "Quitar", "Subir decoración", "Ajustar",
  // "Guardar cambios") y el titulo "Editar perfil" estan en app.html y es.json desde el 18/12/2026; antes se ponian aca
  // cada vez que se abria)
  function openEditor(app) {
    const modal = document.getElementById('rename-modal');
    if (!modal) return;
    build(modal);
    const v = map[app.user.id] || {};
    st = { color: v.c || null, color2: v.c2 || null, mode: v.c && v.c2 ? 'degrade' : v.c ? 'solido' : 'sin', fuente: v.f || null, tema1: v.t1 || null, tema2: v.t2 || null, banner: v.b || null };
    preview();
    const box = modal.querySelector('.pep-opciones'); if (box) box.scrollTop = 0;
    // CV Club (cvclub.js): sin la suscripcion se puede mirar todo, pero guardar un estilo, el banner o la forma no
    if (box) {
      const viejo = box.querySelector('.pep-club'); if (viejo) viejo.remove();
      fetch('/puente/api/cvclub', { headers: { Authorization: 'Bearer ' + token() } }).then((r) => (r.ok ? r.json() : null)).then((c) => {
        if (!c || c.activo || box.querySelector('.pep-club')) return;
        const a = el('div', 'pep-club');
        a.appendChild(el('b', '', L('✨ Esto es de CV Club', '✨ This is part of CV Club')));
        a.appendChild(el('p', '', L(`El color, degradé y fuente del nombre, el tema, el banner y la forma del avatar son de CV Club: ${c.precio} CV Coins por mes. Podés probar cómo queda; para que lo vean todos, sumate.`, `The name color, gradient and font, the theme, the banner and the avatar shape are part of CV Club: ${c.precio} CV Coins a month. You can try how it looks; join so that everyone can see it.`)));
        const b = el('button', 'pep-club-btn', c.saldo >= c.precio ? L(`Sumarme a CV Club (${c.precio} CV Coins)`, `Join CV Club (${c.precio} CV Coins)`) : L(`Te faltan ${c.precio - c.saldo} CV Coins`, `You need ${c.precio - c.saldo} more CV Coins`));
        b.type = 'button'; b.disabled = c.saldo < c.precio;
        b.addEventListener('click', () => {
          b.disabled = true;
          fetch('/puente/api/cvclub/pagar', { method: 'POST', headers: { Authorization: 'Bearer ' + token() } }).then((r) => r.json()).then((d) => {
            if (d && d.ok) { a.textContent = ''; a.appendChild(el('b', '', L('✨ ¡Ya sos de CV Club! Guardá tu estilo.', "✨ You're in CV Club now! Save your style."))); }
            else { b.textContent = (d && d.error) || L('No se pudo.', "That didn't work."); }
          }).catch(() => { b.disabled = false; });
        });
        a.appendChild(b);
        // o solo el color del nombre, por una semana (cvclub.js, desde el 1/12/2026): solido, sin degradé ni fuente
        if (c.color) {
          const dia = (t) => new Date(t).toLocaleDateString(L('es-AR', 'en-GB'), { day: 'numeric', month: 'numeric' });
          const pc = el('p', 'pep-club-color');
          a.appendChild(pc);
          if (c.color.hasta) pc.textContent = L(`🎨 Tu color se ve hasta el ${dia(c.color.hasta)}: elegí un color sólido y guardá.`, `🎨 Your color is visible until ${dia(c.color.hasta)}: choose a solid color and save.`);
          else {
            pc.textContent = L(`¿Solo el color del nombre? ${c.color.precio} CV Coins por ${c.color.dias} días (sólido, sin degradé ni fuente).`, `Just the name color? ${c.color.precio} CV Coins for ${c.color.dias} days (solid, without gradient or font).`);
            const k = el('button', 'pep-club-btn pep-club-color-btn', c.saldo >= c.color.precio ? L(`Solo el color (${c.color.precio} CV Coins)`, `Just the color (${c.color.precio} CV Coins)`) : L(`Te faltan ${c.color.precio - c.saldo} CV Coins`, `You need ${c.color.precio - c.saldo} more CV Coins`));
            k.type = 'button'; k.disabled = c.saldo < c.color.precio;
            k.addEventListener('click', () => {
              k.disabled = true;
              fetch('/puente/api/cvclub/color', { method: 'POST', headers: { Authorization: 'Bearer ' + token() } }).then((r) => r.json()).then((d) => {
                if (d && d.ok) { k.remove(); pc.textContent = L(`🎨 ¡Listo! Tu color se ve hasta el ${dia(d.color.hasta)}: elegí un color sólido y guardá.`, `🎨 Done! Your color is visible until ${dia(d.color.hasta)}: choose a solid color and save.`); }
                else { k.textContent = (d && d.error) || L('No se pudo.', "That didn't work."); }
              }).catch(() => { k.disabled = false; });
            });
            a.appendChild(k);
          }
        }
        box.insertBefore(a, box.firstChild);
      }).catch(() => {});
    }
  }
  window.puentePerfil = { open: () => { const app = window.app; if (app && app._openRenameModal) app._openRenameModal(); }, paintPopup };

  const css = el('style');
  css.textContent = `
    @font-face { font-family: 'PuenteRedondeada'; src: url('/puente/fuentes/fredoka.woff2') format('woff2'); font-display: swap; }
    @font-face { font-family: 'PuenteManuscrita'; src: url('/puente/fuentes/pacifico.woff2') format('woff2'); font-display: swap; }
    @font-face { font-family: 'PuenteModerna'; src: url('/puente/fuentes/orbitron.woff2') format('woff2'); font-display: swap; }
    @font-face { font-family: 'PuenteMedieval'; src: url('/puente/fuentes/medievalsharp.woff2') format('woff2'); font-display: swap; }
    @font-face { font-family: 'PuenteTerror'; src: url('/puente/fuentes/creepster.woff2') format('woff2'); font-display: swap; }
    @font-face { font-family: 'PuenteAngosta'; src: url('/puente/fuentes/bebas-neue.woff2') format('woff2'); font-display: swap; }
    html body #profile-popup.puente-tema.puente-tema { background: var(--pt) !important; border-color: transparent !important; }
    html body #profile-popup.puente-tema.puente-tema .profile-popup-body { background: rgba(17, 18, 20, .55); margin: 0 .5rem .5rem; border-radius: .5rem; }
    html body #profile-popup.puente-tema.puente-tema .profile-popup-avatar { border-color: transparent !important; }
    html body #profile-popup.puente-tema.puente-tema .profile-popup-status-dot { border-color: transparent !important; }

    #rename-modal .pep-club { margin: 1rem 0 .25rem; padding: .875rem 1rem; border-radius: .75rem; background: linear-gradient(135deg, rgba(224, 168, 58, .16), rgba(120, 80, 220, .14)); border: 1px solid rgba(224, 168, 58, .35); color: #f2f3f5; }
    #rename-modal .pep-club p { margin: .375rem 0 .625rem; font-size: .8125rem; color: #c9ccd1; line-height: 1.4; }
    #rename-modal .pep-club-btn { border: 0; border-radius: .5rem; padding: .5rem .875rem; background: #e0a83a; color: #2a1d05; font: inherit; font-weight: 700; cursor: pointer; }
    #rename-modal .pep-club-btn:disabled { background: #3a3940; color: #949ba4; cursor: default; }
    #rename-modal .pep-club-color { margin-top: .875rem !important; }
    #rename-modal .pep-club-color-btn { background: transparent; color: #e0a83a; box-shadow: inset 0 0 0 1px #e0a83a; }
    #rename-modal .pep-club-color-btn:disabled { box-shadow: none; }
    #rename-modal .pep-fuera { display: none !important; }
    #rename-modal.pep-overlay { align-items: center; justify-content: center; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; background: rgba(0, 0, 0, .78) !important; }
    #rename-modal .pep-modal { contain: layout paint; }
    #rename-modal .pep-opciones, #rename-modal .pep-beneficios, #rename-modal .pep-medio { overscroll-behavior: contain; }
    #rename-modal .pep-modal { position: relative; width: min(72rem, calc(100vw - 32px)); max-width: none; height: min(52rem, calc(100vh - 32px)); max-height: none; display: flex; flex-direction: column; padding: 0; overflow: hidden; background: #1a1a1e; border: 1px solid #2a2a30; border-radius: 1rem; }
    #rename-modal .pep-modal > h3 { margin: 0; padding: 1.125rem 1.5rem; font-size: 1.25rem; border-bottom: 1px solid #26262b; }
    #rename-modal .pep-cerrar { position: absolute; top: .75rem; right: 1rem; z-index: 2; width: 2.25rem; height: 2.25rem; border: 0; border-radius: 50%; background: #2b2a30; color: #dbdee1; font-size: 1.5rem; line-height: 1; cursor: pointer; }
    #rename-modal .pep-cerrar:hover { background: #3a3940; color: #fff; }
    #rename-modal .pep-grid { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(18rem, 1fr) minmax(19rem, 22rem) minmax(18rem, 21rem); }
    #rename-modal .pep-opciones { overflow-y: auto; padding: .5rem 1.5rem 1.5rem; border-right: 1px solid #26262b; scrollbar-width: thin; }
    #rename-modal .pep-medio { overflow-y: auto; padding: 1.5rem; background: #141417; display: flex; flex-direction: column; align-items: center; }
    #rename-modal .pep-beneficios { overflow-y: auto; padding: 1.25rem; border-left: 1px solid #26262b; }
    #rename-modal .pep-sec { padding: 1rem 0; border-bottom: 1px solid #26262b; }
    #rename-modal .pep-titulo { margin: 0 0 .25rem; font-size: .75rem; font-weight: 700; text-transform: uppercase; letter-spacing: .02em; color: #b5bac1; }
    #rename-modal .pep-ayuda { margin: 0 0 .625rem; font-size: .8125rem; color: #80848e; }
    #rename-modal .pep-sub { margin: .75rem 0 .375rem; font-size: .75rem; color: #b5bac1; font-weight: 600; }
    #rename-modal .pep-sec .form-group { margin: 0 !important; }
    #rename-modal .pep-sec input[type="text"], #rename-modal .pep-sec textarea, #rename-modal .pep-sec input[type="date"], #rename-modal .pep-sec select { width: 100%; box-sizing: border-box; background: #121214; border: 1px solid #2e2d32; border-radius: .5rem; color: #dbdee1; padding: .625rem .75rem; font: inherit; }
    #rename-modal .pep-fuentes { display: grid; grid-template-columns: repeat(4, 1fr); gap: .375rem; margin-bottom: .625rem; }
    #rename-modal .pep-fuente { display: flex; flex-direction: column; align-items: center; gap: .125rem; min-width: 0; padding: .5rem .25rem; border: 2px solid transparent; border-radius: .5rem; background: #232228; color: #f2f3f5; cursor: pointer; }
    #rename-modal .pep-fuente span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 1rem; }
    #rename-modal .pep-fuente small { font-size: .6875rem; color: #949ba4; }
    #rename-modal .pep-fuente.activo, #rename-modal .pep-modos button.activo, #rename-modal .pep-sin-tema.activo { border-color: #5865f2; background: #2c2d4a; }
    #rename-modal .pep-modos { display: flex; gap: .375rem; margin-bottom: .625rem; }
    #rename-modal .pep-modos button, #rename-modal .pep-sin-tema { flex: 1 1 0; min-height: 2.25rem; border: 2px solid transparent; border-radius: .5rem; background: #232228; color: #dbdee1; font: inherit; font-size: .875rem; cursor: pointer; }
    #rename-modal .pep-sin-tema { flex: 0 0 auto; padding: 0 .75rem; }
    #rename-modal .pep-colores { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
    #rename-modal .pep-colores[hidden] { display: none; }
    #rename-modal .pep-colores input[type="color"] { width: 3rem; height: 2.25rem; padding: 0; border: 1px solid #2e2d32; border-radius: .5rem; background: none; cursor: pointer; }
    #rename-modal .pep-colores input[hidden] { display: none; }
    #rename-modal .pep-muestras { display: flex; flex-wrap: wrap; gap: .375rem; margin-top: .5rem; width: 100%; }
    #rename-modal .pep-muestra { width: 1.75rem; height: 1.75rem; padding: 0; border: 2px solid #1a1a1e; border-radius: 50%; cursor: pointer; box-shadow: 0 0 0 1px #3a3940; }
    #rename-modal .pep-etiquetas { display: flex; gap: .5rem; margin-top: .25rem; font-size: .6875rem; color: #949ba4; }
    #rename-modal .pep-etiquetas span { width: 3rem; text-align: center; }
    #rename-modal .pep-fila { display: flex; gap: .5rem; flex-wrap: wrap; }
    #rename-modal .pep-boton, #rename-modal .avatar-upload-row .btn-sm { min-height: 2.25rem; padding: 0 .875rem; border: 0; border-radius: .5rem; background: #5865f2; color: #fff; font: inherit; font-size: .875rem; font-weight: 600; cursor: pointer; }
    #rename-modal .pep-boton.gris, #rename-modal .avatar-upload-row .btn-sm:not(:first-of-type) { background: #3a3940; }
    #rename-modal .pep-boton[hidden] { display: none; }
    #rename-modal .pep-nota { min-height: 1em; margin: .375rem 0 0; font-size: .8125rem; color: #7fd6a2; }
    #rename-modal .pep-nota.mal { color: #f0c36a; }
    #rename-modal .avatar-upload-row { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
    #rename-modal .pep-mas { margin-top: 1rem; }
    #rename-modal .pep-mas summary { cursor: pointer; font-size: .875rem; font-weight: 600; color: #b5bac1; padding: .5rem 0; }
    #rename-modal .pep-vista-titulo { align-self: stretch; font-size: .75rem; font-weight: 700; text-transform: uppercase; color: #b5bac1; margin-bottom: .75rem; }
    #rename-modal .pep-tarjeta { width: 100%; max-width: 21rem; border-radius: .875rem; overflow: hidden; background: #232428; box-shadow: 0 8px 24px rgba(0,0,0,.35); position: relative; }
    #rename-modal .pep-t-banner { height: 7.5rem; background: #5865f2; }
    #rename-modal .pep-t-avatar { position: absolute; top: 4.5rem; left: 1rem; width: 5.5rem; height: 5.5rem; border-radius: 50%; border: .375rem solid #232428; background: #5865f2; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 2rem; font-weight: 800; overflow: hidden; }
    #rename-modal .pep-tarjeta.con-tema .pep-t-avatar { border-color: transparent; }
    #rename-modal .pep-t-avatar img { width: 100%; height: 100%; object-fit: cover; }
    #rename-modal .pep-t-cuerpo { margin: 3.25rem .5rem .5rem; padding: .875rem 1rem 1rem; border-radius: .625rem; background: rgba(17,18,20,.55); }
    #rename-modal .pep-t-nombre { font-size: 1.375rem; font-weight: 800; color: #f2f3f5; overflow-wrap: anywhere; display: inline-block; }
    #rename-modal .pep-t-usuario { font-size: .875rem; color: #b5bac1; margin-bottom: .75rem; }
    #rename-modal .pep-t-titulo { font-size: .75rem; font-weight: 700; color: #dbdee1; margin-bottom: .25rem; }
    #rename-modal .pep-t-bio { font-size: .875rem; color: #dbdee1; white-space: pre-wrap; overflow-wrap: anywhere; }
    #rename-modal .pep-t-bio.vacio { color: #80848e; font-style: italic; }
    #rename-modal .pep-tabla { display: flex; flex-direction: column; border-radius: .625rem; overflow: hidden; border: 1px solid #2a2a30; margin-top: .5rem; }
    #rename-modal .pep-tfila { display: grid; grid-template-columns: minmax(0, 1fr) 2.75rem 2.75rem 3.5rem; align-items: center; gap: .25rem; padding: .5rem .625rem; font-size: .8125rem; border-top: 1px solid #26262b; }
    #rename-modal .pep-tfila.cabeza { border-top: 0; background: #232228; font-weight: 700; color: #b5bac1; font-size: .6875rem; text-transform: uppercase; }
    #rename-modal .pep-tcel { text-align: center; color: #949ba4; }
    #rename-modal .pep-tfila:not(.cabeza) .pep-tcel:last-child { color: #57f287; font-weight: 700; }
    #rename-modal .pep-tfila.cabeza .pep-tcel:last-child { color: #c9cdfb; }
    #rename-modal .pep-precio { margin: .875rem 0 0; font-size: .8125rem; color: #b5bac1; }
    #rename-modal .pep-modal > .modal-actions { flex: 0 0 auto; margin: 0; padding: .875rem 1.5rem; border-top: 1px solid #26262b; background: #1a1a1e; display: flex; gap: .5rem; align-items: center; }
    #rename-modal .pep-modal > .modal-actions .btn-sm { min-height: 2.5rem; padding: 0 1.25rem; border-radius: .5rem; font-weight: 600; }
    @media (max-width: 1100px) { #rename-modal .pep-grid { grid-template-columns: 1fr minmax(18rem, 21rem); } #rename-modal .pep-beneficios { grid-column: 1 / -1; border-left: 0; border-top: 1px solid #26262b; } }
    @media (max-width: 768px) {
      #rename-modal .pep-modal { width: 100vw; height: 100%; border-radius: 0; border: 0; }
      #rename-modal .pep-grid { display: flex; flex-direction: column; overflow-y: auto; }
      #rename-modal .pep-medio { order: -1; flex: 0 0 auto; padding: 1rem; overflow: visible; }
      #rename-modal .pep-opciones { overflow: visible; border-right: 0; padding: 0 1rem 1rem; }
      #rename-modal .pep-beneficios { overflow: visible; border-left: 0; border-top: 1px solid #26262b; padding: 1rem; }
      #rename-modal .pep-fuentes { grid-template-columns: repeat(4, 1fr); }
      #rename-modal .pep-modal > .modal-actions { padding-bottom: calc(.875rem + env(safe-area-inset-bottom, 0px)); }
    }`;
  document.head.appendChild(css);

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || !app.socket || !token() || typeof app._openRenameModal !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    load();
    setInterval(load, 10 * 60 * 1000);
    app.socket.on('puente-perfil', (d) => {
      if (!d || !Number.isInteger(d.id)) return;
      const v = {};
      for (const k of ['c', 'c2', 't1', 't2']) if (okColor(d[k])) v[k] = d[k];
      if (typeof d.f === 'string') v.f = d.f;
      if (okUrl(d.b)) v.b = d.b;
      if (Object.keys(v).length) map[d.id] = v; else delete map[d.id];
      paintColors();
    });
    // Un solo "Editar perfil", se abra desde donde se abra
    // (momento '_openRenameModal', cv-base.js: lo toma, con lo de Haven adentro)
    cvAl('_openRenameModal', function (...a) {
      // Si a Haven le falla algo al abrirlo, el editor de CV Chat igual se arma y se pone al dia
      try { this._openRenameModalHaven(...a); } catch (err) { console.warn('[puente] editor de perfil (Haven):', err); }
      try { openEditor(this); } catch (err) { console.warn('[puente] editor de perfil:', err); }
      return false;
    });
  })();
});
