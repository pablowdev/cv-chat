// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// El enlace de un canal (o de un mensaje) abierto sin sesion: Haven manda a la pagina de entrar sin
// el ?channel=, y al entrar o crearse la cuenta quedaba en el canal de inicio. Se guarda aca (en la
// pestaña) y al volver a /app con la sesion abierta se lo vuelve a poner, antes de que Haven lo lea
cvTemprano('enlace-sin-sesion', function () {
  try {
    const q = new URLSearchParams(location.search);
    const tk = localStorage.getItem('haven_token');
    const ch = q.get('channel'), msg = q.get('message');
    if (!tk) {
      // (recuperar la cuenta del foro viejo, desde circulovicioso.club/cuenta: al entrar vuelve a eso, cv-configuracion.js)
      if (q.get('foro-viejo') === '1') sessionStorage.setItem('puente_volver', location.origin + '/app?foro-viejo=1');
      if (ch && /^[a-f0-9]{8}$/i.test(ch)) {
        sessionStorage.setItem('haven_pending_channel', ch);
        if (msg && /^\d+$/.test(msg)) sessionStorage.setItem('haven_pending_message', msg); else sessionStorage.removeItem('haven_pending_message');
      }
      return;
    }
    const guardado = sessionStorage.getItem('haven_pending_channel');
    if (!guardado || ch || q.get('invite') || !/^[a-f0-9]{8}$/i.test(guardado)) return;
    const m = sessionStorage.getItem('haven_pending_message');
    q.set('channel', guardado);
    if (m && /^\d+$/.test(m)) q.set('message', m);
    history.replaceState(history.state, '', location.pathname + '?' + q.toString() + location.hash);
  } catch { /* sin almacenamiento */ }
});

// Aviso "Vinculá tu cuenta de Discord" dentro de Haven (/app), para quien
// todavia no la vinculo. Sin vincular solo se ven los canales propios de Haven,
// asi que el aviso lo dice claro:
//  - Al entrar, una tarjeta en el medio ("Te falta un paso") con el boton de
//    Discord, que lleva directo a Discord. "Ahora no" la esconde hasta el otro dia.
//  - Arriba de los canales, un recuadro con cuantos canales mas se ven al
//    vincular (asi el chat vacio no queda sin explicacion). Tiene una X: quien
//    lo cierra no lo vuelve a ver (puede vincular igual desde /puente/vincular).
cvTemprano('vincular-discord', function () {
  const HIDE_KEY = 'puente_aviso_oculto_hasta';
  const HIDE_MS = 20 * 3600 * 1000; // hasta el otro dia
  const CAJA_KEY = 'puente_caja_discord_cerrada';
  const DISCORD_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52.07.07 0 0 0-.08.04c-.21.38-.44.87-.61 1.25a18.27 18.27 0 0 0-5.49 0 12.64 12.64 0 0 0-.62-1.25.08.08 0 0 0-.08-.04 19.74 19.74 0 0 0-4.89 1.52.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.23-1.99a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.89.08.08 0 0 1-.01-.13l.37-.29a.07.07 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.07.07 0 0 1 .08.01l.37.29a.08.08 0 0 1-.01.13c-.6.35-1.22.65-1.87.89a.08.08 0 0 0-.04.11c.36.7.77 1.36 1.22 1.99a.08.08 0 0 0 .09.03 19.84 19.84 0 0 0 6-3.03.08.08 0 0 0 .03-.06c.5-5.18-.84-9.67-3.55-13.66a.06.06 0 0 0-.03-.03ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42Zm7.97 0c-1.18 0-2.15-1.08-2.15-2.42 0-1.33.95-2.42 2.15-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Z"/></svg>';

  function storage(fn) { try { return fn(); } catch { return null; } }
  const vieneDeUnJuego = !!storage(() => sessionStorage.getItem('puente_rivales') || sessionStorage.getItem('puente_saludo')) || /[?&](rivales|saludo)=/.test(location.search);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const canales = (n) => n === 1 ? L('1 canal más', '1 more channel') : L(n + ' canales más', `${n} more channels`);

  // Directo a Discord (sin pasar por la pagina de vincular)
  async function start(btn) {
    const token = storage(() => localStorage.getItem('haven_token'));
    if (btn) btn.disabled = true;
    try {
      const r = await fetch('/puente/api/iniciar', { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.url) { location.href = d.url; return; }
    } catch { /* abajo */ }
    location.href = '/puente/vincular';
  }

  async function check() {
    const token = storage(() => localStorage.getItem('haven_token'));
    if (!token) return false; // todavia en el login: volver a probar
    // Los invitados (jugar sin cuenta) no tienen Discord que vincular: sin el cartel
    try { if (JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).isGuest) return true; } catch { /* sigue */ }
    const res = await fetch('/puente/api/estado', { headers: { Authorization: 'Bearer ' + token } }).catch(() => null);
    if (!res || !res.ok) return res && res.status === 401 ? false : true;
    const st = await res.json().catch(() => null);
    if (!st || st.vinculado || !st.disponible) return true;
    if (!storage(() => localStorage.getItem(CAJA_KEY))) sidebarBox(st.canalesOcultos || 0);
    const until = Number(storage(() => localStorage.getItem(HIDE_KEY)) || 0);
    // (quien viene de un juego a buscar rivales o a saludar llega para eso: la tarjeta no se le pone encima, queda para otra vez)
    if (until <= Date.now() && !vieneDeUnJuego) card(st.canalesOcultos || 0);
    return true;
  }

  function card(hidden) {
    if (document.getElementById('puente-vincular-capa')) return;
    const back = el('div'); back.id = 'puente-vincular-capa';
    const box = el('div', 'pv-tarjeta');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'pv-titulo');
    const icon = el('div', 'pv-icono'); icon.innerHTML = DISCORD_SVG;
    const title = el('h2', 'pv-titulo', hidden ? L('Te falta un paso', 'One step to go') : L('¿Estabas en Discord?', 'Were you on Discord?')); title.id = 'pv-titulo';
    const text = el('p', 'pv-texto', hidden
      ? L(`Vinculá tu cuenta de Discord para ver ${canales(hidden)} y todo tu historial de mensajes. Es un clic.`, `Link your Discord account to see ${canales(hidden)} and your whole message history. It takes one click.`)
      : L('Vinculá tu cuenta y recuperá todos tus mensajes de Discord. Es un clic.', 'Link your account and get all your Discord messages back. It takes one click.'));
    const list = el('ul', 'pv-lista');
    const items = hidden
      ? [L('Todos los canales del servidor, con su historial', "All the server's channels, with their history"), L('Tus mensajes de Discord pasan a tu cuenta', 'Your Discord messages move to your account'), L('Lo que escribas acá sale en Discord con tu nombre y tu foto', 'What you write here shows up on Discord with your name and photo')]
      : [L('Tu historial de mensajes de Discord pasa a tu cuenta', 'Your Discord message history moves to your account'), L('Lo que escribas sale en Discord verificado, sin "sin verificar"', 'What you write shows up on Discord as verified, without the "sin verificar" label'), L('Ves también los canales de tus roles de Discord', 'You also see the channels of your Discord roles')];
    for (const t of items) list.appendChild(el('li', null, t));
    const go = el('button', 'pv-boton'); go.type = 'button'; go.innerHTML = DISCORD_SVG; go.appendChild(el('span', null, L('Vincular con Discord', 'Link with Discord')));
    go.addEventListener('click', () => start(go));
    const later = el('button', 'pv-luego', L('Ahora no', 'Not now')); later.type = 'button';
    // Si ya ve los canales, el recordatorio vuelve en una semana (no al otro dia)
    const close = () => { storage(() => localStorage.setItem(HIDE_KEY, String(Date.now() + (hidden ? HIDE_MS : 7 * 24 * 3600 * 1000)))); back.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    later.addEventListener('click', close);
    back.addEventListener('click', (e) => { if (e.target === back) close(); });
    document.addEventListener('keydown', onKey, true);
    box.append(icon, title, text, list, go, later);
    back.appendChild(box);
    document.body.appendChild(back);
  }

  // Recuadro fijo arriba de la lista de canales
  function sidebarBox(hidden) {
    let tries = 0;
    (function put() {
      const list = document.getElementById('channel-list');
      if (!list) { if (++tries < 60) setTimeout(put, 500); return; }
      if (document.getElementById('puente-vincular-caja')) return;
      const box = el('div'); box.id = 'puente-vincular-caja';
      const x = el('button', 'pvc-cerrar'); x.type = 'button'; x.title = L('Cerrar', 'Close'); x.setAttribute('aria-label', L('Cerrar', 'Close'));
      x.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z"/></svg>';
      x.addEventListener('click', () => { storage(() => localStorage.setItem(CAJA_KEY, '1')); box.remove(); });
      box.appendChild(x);
      box.appendChild(el('div', 'pvc-titulo', hidden ? L(`🔒 Hay ${canales(hidden)}`, `🔒 ${canales(hidden)}`) : L('🔗 ¿Estabas en Discord?', '🔗 Were you on Discord?')));
      box.appendChild(el('div', 'pvc-texto', hidden ? L('Vinculá tu Discord para verlos y recuperar tu historial.', 'Link your Discord to see them and get your history back.') : L('Vinculá tu cuenta para recuperar tu historial y verificar tu nombre.', 'Link your account to get your history back and verify your name.')));
      const go = el('button', 'pvc-boton'); go.type = 'button'; go.innerHTML = DISCORD_SVG; go.appendChild(el('span', null, L('Vincular con Discord', 'Link with Discord')));
      go.addEventListener('click', () => start(go));
      box.appendChild(go);
      const ref = document.getElementById('puente-atajos') || list;
      ref.parentElement.insertBefore(box, ref);
    })();
  }

  const style = el('style');
  style.textContent = `
    #puente-vincular-capa { position: fixed; inset: 0; z-index: 100003; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0,0,0,.7); animation: puente-fade .18s ease-out; }
    #puente-vincular-capa .pv-tarjeta { width: 100%; max-width: 26rem; box-sizing: border-box; padding: 1.75rem 1.5rem 1.25rem; border-radius: 1rem; background: #242429; color: #dbdee1; text-align: center; box-shadow: 0 16px 48px rgba(0,0,0,.5); font-family: inherit; }
    #puente-vincular-capa .pv-icono { display: inline-flex; align-items: center; justify-content: center; width: 4rem; height: 4rem; border-radius: 50%; background: #5865f2; color: #fff; }
    #puente-vincular-capa .pv-icono svg { width: 2.25rem; height: 2.25rem; }
    #puente-vincular-capa .pv-titulo { margin: 1rem 0 .5rem; font-size: 1.5rem; font-weight: 800; color: #f2f3f5; }
    #puente-vincular-capa .pv-texto { margin: 0 0 1rem; font-size: 1rem; line-height: 1.45; color: #b5bac1; }
    #puente-vincular-capa .pv-lista { margin: 0 0 1.25rem; padding: 0; list-style: none; text-align: left; }
    #puente-vincular-capa .pv-lista li { position: relative; padding: .375rem 0 .375rem 1.75rem; font-size: .9375rem; color: #dbdee1; }
    #puente-vincular-capa .pv-lista li::before { content: '✓'; position: absolute; left: .25rem; top: .375rem; color: #23a55a; font-weight: 800; }
    #puente-vincular-capa .pv-boton, #puente-vincular-caja .pvc-boton { display: flex; align-items: center; justify-content: center; gap: .5rem; width: 100%; min-height: 3rem; border: 0; border-radius: .625rem; background: #5865f2; color: #fff; font: inherit; font-size: 1rem; font-weight: 700; cursor: pointer; }
    #puente-vincular-capa .pv-boton:hover, #puente-vincular-caja .pvc-boton:hover { background: #4752c4; }
    #puente-vincular-capa .pv-boton:disabled, #puente-vincular-caja .pvc-boton:disabled { opacity: .7; cursor: default; }
    #puente-vincular-capa .pv-luego { margin-top: .5rem; padding: .75rem; width: 100%; border: 0; background: transparent; color: #b5bac1; font: inherit; font-size: .9375rem; cursor: pointer; }
    #puente-vincular-capa .pv-luego:hover { color: #f2f3f5; text-decoration: underline; }
    #puente-vincular-caja { position: relative; margin: .5rem .5rem .375rem; padding: .75rem; border-radius: .625rem; background: rgba(88,101,242,.14); border: 1px solid rgba(88,101,242,.45); }
    #puente-vincular-caja .pvc-titulo { font-size: .9375rem; font-weight: 700; color: #f2f3f5; padding-right: 1.5rem; }
    #puente-vincular-caja .pvc-cerrar { position: absolute; top: .375rem; right: .375rem; display: flex; align-items: center; justify-content: center; width: 1.75rem; height: 1.75rem; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #b5bac1; cursor: pointer; }
    #puente-vincular-caja .pvc-cerrar:hover { background: rgba(255,255,255,.08); color: #f2f3f5; }
    #puente-vincular-caja .pvc-texto { margin: .25rem 0 .625rem; font-size: .8125rem; line-height: 1.35; color: #b5bac1; }
    #puente-vincular-caja .pvc-boton { min-height: 2.5rem; font-size: .9375rem; }
    #puente-vincular-caja .pvc-boton svg { width: 1.25rem; height: 1.25rem; }`;
  document.head.appendChild(style);

  // Tras registrarse o iniciar sesion la sesion aparece sin recargar la pagina.
  let tries = 0;
  (async function loop() {
    if (await check()) return;
    if (++tries < 120) setTimeout(loop, 5000);
  })();
});
