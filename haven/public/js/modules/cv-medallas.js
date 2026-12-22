// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Medallas en la tarjeta de perfil (logros.js): una fila debajo del nombre, como
// las insignias de Discord, con la racha si esta encendida. En la tarjeta propia,
// ademas, el acceso a "Tu historia".
cvTemprano('medallas', function () {
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const cache = new Map(); // id -> { at, data }
  const style = document.createElement('style');
  style.textContent = `
    .puente-medallas { display: flex; flex-wrap: wrap; gap: 4px; margin: 8px 0 2px; }
    .puente-medalla { display: inline-flex; align-items: center; gap: 4px; background: var(--bg-tertiary, rgba(0,0,0,.25)); border-radius: 6px; padding: 2px 7px; font-size: 12px; font-weight: 600; color: var(--text-primary, #f2f3f5); cursor: default; }
    .puente-historia-btn { display: flex; align-items: center; justify-content: center; gap: 6px; margin: 10px 0 2px; padding: 8px 10px; border-radius: 6px; background: #5865f2; color: #fff !important; font-weight: 600; font-size: 14px; text-decoration: none !important; }
    .puente-historia-btn:hover { background: #4752c4; }
    .puente-medalla { cursor: pointer; -webkit-tap-highlight-color: transparent; }
    #puente-medalla-globo { position: fixed; z-index: 100020; max-width: min(17rem, calc(100vw - 16px)); padding: .5rem .75rem; border-radius: .5rem; background: #111214; color: #dbdee1; box-shadow: 0 8px 24px rgba(0,0,0,.45); font-size: .875rem; line-height: 1.35; pointer-events: none; animation: puente-fade .12s ease-out; }
    #puente-medalla-globo b { display: block; color: #f2f3f5; font-size: .9375rem; margin-bottom: .125rem; }
    #puente-medalla-globo::after { content: ''; position: absolute; left: var(--flecha, 50%); width: .625rem; height: .625rem; background: #111214; transform: translateX(-50%) rotate(45deg); }
    #puente-medalla-globo.abajo::after { top: -.3125rem; }
    #puente-medalla-globo:not(.abajo)::after { bottom: -.3125rem; }
    #puente-historia-capa { position: fixed; inset: 0; z-index: 100000; background: rgba(0,0,0,.7); display: flex; align-items: center; justify-content: center; animation: puente-fade .18s ease-out; }
    #puente-historia-capa iframe { width: min(720px, 100vw - 32px); height: min(92vh, 100%); border: 0; border-radius: 12px; background: #1e1f22; box-shadow: 0 12px 48px rgba(0,0,0,.55); }
    @media (max-width: 768px) { #puente-historia-capa iframe { width: 100vw; height: 100%; border-radius: 0; } }`;
  document.head.appendChild(style);

  // "Tu historia" en una ventana encima de la app: al cerrarla se sigue donde se estaba
  function closeHistoria() {
    const c = document.getElementById('puente-historia-capa');
    if (!c) return;
    c.remove();
    document.removeEventListener('keydown', onKey, true);
  }
  function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closeHistoria(); } }
  function openHistoria(anio) {
    closeHistoria();
    const app = window.app;
    try { if (app && typeof app._closeProfilePopup === 'function') app._closeProfilePopup(); else document.getElementById('profile-popup')?.remove(); } catch { /* sigue */ }
    const capa = document.createElement('div');
    capa.id = 'puente-historia-capa';
    capa.addEventListener('click', (e) => { if (e.target === capa) closeHistoria(); });
    const frame = document.createElement('iframe');
    const qs = anio ? 'embebida=1&anio=' + encodeURIComponent(anio) : 'embebida=1';
    frame.src = '/puente/historia?' + qs;
    frame.title = L('Tu historia', 'Your story');
    frame.allow = 'clipboard-write; web-share';
    capa.appendChild(frame);
    document.body.appendChild(capa);
    document.addEventListener('keydown', onKey, true);
    frame.addEventListener('load', () => { try { frame.contentWindow.focus(); } catch { /* sigue */ } });
  }
  window.puenteHistoria = { abrir: openHistoria };
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || e.data.puente !== 'historia') return;
    if (e.data.accion === 'cerrar') closeHistoria();
    else if (e.data.accion === 'abrir' && typeof e.data.url === 'string') {
      closeHistoria();
      if (!(window.puenteEnlaces && window.puenteEnlaces.abrir && window.puenteEnlaces.abrir(e.data.url))) location.href = e.data.url;
    }
  });

  let tipTimer = null;
  function hideTip() { clearTimeout(tipTimer); document.getElementById('puente-medalla-globo')?.remove(); }
  function showTip(anchor, m) {
    const prev = document.getElementById('puente-medalla-globo');
    if (prev && prev.dataset.para === m.nombre) { hideTip(); return; } // segundo toque: se cierra
    hideTip();
    const tip = document.createElement('div');
    tip.id = 'puente-medalla-globo'; tip.dataset.para = m.nombre; tip.setAttribute('role', 'tooltip');
    const t = document.createElement('b'); t.textContent = m.emoji + ' ' + m.nombre;
    tip.append(t, document.createTextNode(m.detalle || ''));
    document.body.appendChild(tip);
    const r = anchor.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, M = 8;
    let left = Math.min(Math.max(M, r.left + r.width / 2 - w / 2), innerWidth - w - M);
    let top = r.top - h - 10;
    if (top < M) { top = r.bottom + 10; tip.classList.add('abajo'); }
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
    tip.style.setProperty('--flecha', Math.min(Math.max(12, r.left + r.width / 2 - left), w - 12) + 'px');
    tipTimer = setTimeout(hideTip, 4000);
  }
  // Tocar en otro lado, desplazar o cerrar la tarjeta lo saca
  document.addEventListener('pointerdown', (e) => { if (!(e.target instanceof Element && e.target.closest('.puente-medalla'))) hideTip(); }, true);
  addEventListener('scroll', hideTip, true);

  // El nombre y el detalle de cada medalla los escribe el servidor (logros.js y cada juego), en castellano: aca, en
  // ingles. La que no esta en la lista queda como viene
  const NOMBRES_EN = { pionero: 'Pioneer', leyenda: 'Legend', mil: 'A thousand messages', buho: 'Night owl', destacado: 'Featured of the week', 'mercado-confiable': 'Trusted seller', truquero: 'Old Truco hand', todoterreno: 'All-rounder',
    'hotel-fiel': 'Loyal guest', 'hotel-mueblero': 'Furniture maker', 'hotel-anfitrion': 'Host', fundador: 'Founder', 'campeon-mudanza': 'Cup champion', 'tester-play': 'App tester' };
  const DETALLES_EN = [
    [/^Se sumó a (.+) en su primer mes$/, 'Joined $1 in its first month'], [/^Vinculó su cuenta de Discord$/, 'Linked their Discord account'],
    [/^(\S+) días seguidos escribiendo en (.+)$/, '$1 days in a row writing in $2'], [/^(\S+) mensajes$/, '$1 messages'], [/^Escribe en (.+) desde (\d+)$/, 'Writing in $1 since $2'],
    [/^(\S+) mensajes entre las 3 y las 6 de la mañana$/, '$1 messages between 3 and 6 in the morning'], [/^Estuvo en el podio de (#\S+)$/, 'Made the podium in $1'], [/^Estuvo (\d+) veces en el podio de (#\S+)$/, 'Made the podium in $2 $1 times'],
    [/^(\d+) ventas en el Marketplace, todas con buena opinión$/, '$1 Marketplace sales, all with good reviews'], [/^(Marketplace: .+ \()(\d+) ventas?, (\d+) compras?\)$/, (_s, a, v, x) => a + v + (v === '1' ? ' sale, ' : ' sales, ') + x + (x === '1' ? ' purchase)' : ' purchases)')],
    [/^Ganó (\d+) partidas de truco en (.+)$/, 'Won $1 Truco games in $2'], [/^Le ganó a otra persona en (\d+) juegos distintos: (.+)$/, (_s, n, l) => 'Beat another person in ' + n + ' different games: ' + l.replace('Ajedrez', 'Chess')],
    [/^Entró a CV Hotel (\d+) días distintos$/, 'Came to CV Hotel on $1 different days'], [/^Hizo un mueble del catálogo de CV Hotel$/, "Made a piece of furniture in CV Hotel's catalog"], [/^Hizo (\d+) muebles del catálogo de CV Hotel$/, "Made $1 pieces of furniture in CV Hotel's catalog"],
    [/^(\d+) personas visitaron su sala en CV Hotel$/, '$1 people visited their room in CV Hotel'], [/^Se pasó a CV Chat antes de la mudanza \((.+)\)$/, 'Came to CV Chat before the move ($1)'], [/^Ganó la Copa Mudanza de truco \(noviembre (\d+)\)$/, 'Won the Truco cup of the move (November $1)'],
    [/^Probó la app de CV Chat para Android en Google Play antes de que saliera para todos$/, 'Tried the CV Chat app for Android on Google Play before it was out for everyone'],
    [/^Es parte de CV Club: viene seguido y lo banca con sus CV Coins$/, 'Part of CV Club: comes often and supports it with their CV Coins'], [/^Trajo a 1 persona a (.+)$/, 'Brought 1 person to $1'], [/^Trajo a (\d+) personas a (.+)$/, 'Brought $1 people to $2'],
  ];
  const enIngles = (m) => {
    const d = String(m.detalle || ''), forma = DETALLES_EN.find(([f]) => f.test(d));
    const nombre = NOMBRES_EN[m.id] || String(m.nombre || '').replace(/^Racha de (\d+) días$/, '$1-day streak').replace(/^Desde (\d+)$/, 'Since $1').replace(/^Reclutador\b/, 'Recruiter');
    return Object.assign({}, m, { nombre, detalle: forma ? d.replace(forma[0], forma[1]) : m.detalle });
  };

  async function load(id) {
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.data;
    const tk = token();
    if (!tk) return null;
    const r = await fetch('/puente/api/logros/medallas?u=' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + tk } });
    if (!r.ok) return null;
    const data = await r.json();
    cache.set(id, { at: Date.now(), data });
    return data;
  }

  // Sus numeros en los canales abiertos (actividad.js): mensajes, canal favorito y puesto del mes
  const stats = new Map();
  function loadStats(id) {
    const hit = stats.get(id);
    if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.p;
    const tk = token();
    if (!tk) return Promise.resolve(null);
    const p = fetch('/puente/api/actividad/perfil?u=' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => r.ok ? r.json() : null).catch(() => null);
    stats.set(id, { at: Date.now(), p });
    return p;
  }
  function paintStats(popup, profile, d) {
    if (!d || !d.mensajes || !popup.isConnected || popup.dataset.puenteMedallas !== String(profile.id) || popup.querySelector('.puente-perfil-est:not(.puente-perfil-juegos)')) return;
    const names = popup.querySelector('.profile-popup-names');
    if (!names) return;
    const row = document.createElement('div');
    row.className = 'puente-perfil-est';
    const dato = (n, t, tip) => { const b = document.createElement('span'); b.className = 'puente-perfil-dato'; b.title = tip; const x = document.createElement('b'); x.textContent = n; b.append(x, ' ' + t); row.appendChild(b); };
    dato(d.mensajes.toLocaleString(L('es-AR', 'en-GB')), d.mensajes === 1 ? L('mensaje', 'message') : L('mensajes', 'messages'), L('Mensajes en los canales abiertos de CV Chat', "Messages in CV Chat's open channels"));
    if (d.canal) dato('#' + d.canal, '', L('Donde más escribe', 'Where they write the most'));
    if (d.puestoMes) dato('#' + d.puestoMes, L('del mes', 'this month'), L('Puesto en el ranking de mensajes de este mes', "Place in this month's message ranking"));
    (popup.querySelector('.puente-medallas') || names).insertAdjacentElement('afterend', row);
  }

  // Sus juegos (perfil-juegos.js): partidas y ganadas de cada uno, los que mas jugo primero
  const juegosDe = new Map();
  function loadJuegos(id) {
    const hit = juegosDe.get(id);
    if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.p;
    const tk = token();
    if (!tk) return Promise.resolve(null);
    const p = fetch('/puente/api/perfil/juegos?u=' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => r.ok ? r.json() : null).catch(() => null);
    juegosDe.set(id, { at: Date.now(), p });
    return p;
  }
  function paintJuegos(popup, profile, d) {
    if (!d || !d.juegos || !d.juegos.length || !popup.isConnected || popup.dataset.puenteMedallas !== String(profile.id) || popup.querySelector('.puente-perfil-juegos')) return;
    const names = popup.querySelector('.profile-popup-names');
    if (!names) return;
    const row = document.createElement('div');
    row.className = 'puente-perfil-est puente-perfil-juegos';
    const muestra = d.juegos.slice(0, 4);
    for (const j of muestra) {
      const b = document.createElement('span'); b.className = 'puente-perfil-dato';
      b.title = `${j.nombre}: ${j.partidas} ${j.partidas === 1 ? L('partida', 'game') : L('partidas', 'games')}, ${j.ganadas} ${j.ganadas === 1 ? L('ganada', 'won') : L('ganadas', 'won')}`;
      const x = document.createElement('b'); x.textContent = j.nombre;
      b.append('🎮 ', x, ` ${j.ganadas}/${j.partidas}`);
      row.appendChild(b);
    }
    if (d.juegos.length > muestra.length) {
      const resto = d.juegos.slice(muestra.length);
      const b = document.createElement('span'); b.className = 'puente-perfil-dato';
      b.title = resto.map(j => `${j.nombre}: ${j.ganadas}/${j.partidas}`).join(' · ');
      b.textContent = '+' + resto.length;
      row.appendChild(b);
    }
    row.title = L('Partidas ganadas / jugadas en los Juegos de CV Chat', 'Games won / played in CV Chat Games');
    (popup.querySelector('.puente-perfil-est:not(.puente-perfil-juegos)') || popup.querySelector('.puente-medallas') || names).insertAdjacentElement('afterend', row);
  }

  function paint(popup, profile, data, isSelf, st) {
    if (!popup.isConnected || popup.dataset.puenteMedallas === String(profile.id)) return;
    const names = popup.querySelector('.profile-popup-names');
    if (!names) return;
    popup.dataset.puenteMedallas = String(profile.id);
    let items = (data && data.medallas || []).map((m) => L(m, enIngles(m)));
    if (data && data.racha) {
      // Con la racha encendida, una sola: "🔥 9 días" (la medalla de racha va en el detalle)
      const isStreak = m => /^racha/.test(m.id || '') || /^Racha de /.test(m.nombre || '');
      const medal = items.find(isStreak);
      items = items.filter(m => !isStreak(m));
      items.push({ emoji: '🔥', nombre: data.racha + (data.racha === 1 ? L(' día', ' day') : L(' días', ' days')),
        detalle: L(`Racha: ${data.racha} días seguidos escribiendo en CV Chat` + (medal ? ` · Medalla: ${medal.nombre}` : ''), `Streak: ${data.racha} days in a row writing in CV Chat${medal ? ` · Medal: ${medal.nombre}` : ''}`) });
    }
    if (items.length) {
      const row = document.createElement('div');
      row.className = 'puente-medallas';
      for (const m of items) {
        const b = document.createElement('span');
        b.className = 'puente-medalla';
        b.title = m.detalle || m.nombre;
        b.setAttribute('role', 'button');
        b.tabIndex = 0;
        b.addEventListener('click', (e) => { e.stopPropagation(); showTip(b, m); });
        b.textContent = m.emoji + ' ' + m.nombre;
        row.appendChild(b);
      }
      names.insertAdjacentElement('afterend', row);
    }
    if (st) st.then(d => paintStats(popup, profile, d));
    loadJuegos(profile.id).then(d => paintJuegos(popup, profile, d));
    // El perfil unico: su pagina (la del foro, con sus publicaciones, lo que vende, sus medallas y sus partidas), aca mismo
    if (profile.username && !profile.isGuest && !popup.querySelector('.puente-perfil-completo')) {
      const FORO = 'https://foro.' + location.hostname.replace(/^chat\./, '');
      const pc = document.createElement('a');
      pc.className = 'puente-perfil-completo';
      pc.href = FORO + '/u/' + encodeURIComponent(String(profile.username).toLowerCase());
      pc.textContent = L('Perfil completo', 'Full profile');
      pc.addEventListener('click', (e) => {
        if (e.button || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        try { window.app._closeProfilePopup(); } catch { /* sigue */ }
        if (window.puenteForo) window.puenteForo.abrir(pc.href); else location.href = pc.href;
      });
      (popup.querySelector('.puente-medallas') || names).insertAdjacentElement('afterend', pc);
    }
    if (isSelf) {
        const mes = new Date().getMonth();
      const esTemp2026 = mes === 11 || mes === 0;
      const a = document.createElement('a');
      a.className = esTemp2026 ? 'puente-historia-btn puente-historia-2026' : 'puente-historia-btn';
      const hrefHist = esTemp2026 ? '/puente/historia?anio=2026' : '/puente/historia'; a.href = hrefHist;
      if (esTemp2026) {
        a.innerHTML = '<span class="ph26-izq"><svg class="ph26-sp" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z"/></svg><span>' + L('Tu historia', 'Your story') + '</span></span><span class="ph26-pill">' + L('✨ 2026 NUEVO', '✨ 2026 NEW') + '</span>';
        } else {
          a.textContent = L('Tu historia', 'Your story');
      }
      a.addEventListener('click', (e) => { e.preventDefault(); openHistoria(esTemp2026 ? 2026 : null); });
      (popup.querySelector('.puente-medallas') || names).insertAdjacentElement('afterend', a);
      const inv = document.createElement('button');
      inv.type = 'button'; inv.className = 'puente-invitar-btn'; inv.textContent = L('Invitar gente', 'Invite people');
      inv.addEventListener('click', () => { try { window.app._closeProfilePopup(); } catch { /* sigue */ } if (window.puenteInvitar) window.puenteInvitar(); });
      a.insertAdjacentElement('afterend', inv);
      // "✏️ Editar perfil" y "📝 Notas personales" de Haven, sin el emoji (como los demas botones)
      for (const b of popup.querySelectorAll('.profile-popup-action-btn')) {
        const t = b.firstChild;
        if (t && t.nodeType === 3) t.nodeValue = t.nodeValue.replace(/^[\s\p{Extended_Pictographic}️‍]+/u, '');
      }
    }
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._showProfilePopup !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    // (despues de que Haven arma la tarjeta: momento '_showProfilePopup:listo', cv-base.js)
    cvAl('_showProfilePopup:listo', function (r, profile) {
      try {
        const popup = document.getElementById('profile-popup');
        if (popup && profile && profile.id != null && profile.username !== 'discord-historial') {
          const isSelf = !!(this.user && profile.id === this.user.id);
          if (window.puentePerfil) window.puentePerfil.paintPopup(popup, profile.id);
          const st = loadStats(profile.id);
          load(profile.id).then(data => paint(popup, profile, data, isSelf, st)).catch(() => paint(popup, profile, null, isSelf, st));
        }
      } catch (err) { console.warn('[puente] medallas:', err); }
    });
  })();
});
