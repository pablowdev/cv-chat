// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// "/foro <texto>" en el cuadro de escribir: busca en el foro (foro-lector.js) sin mandar nada al
// canal. Cada resultado se abre en el foro o se pega su enlace en el mensaje.
cvTemprano('buscar-en-foro', function () {
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const st = el('style');
  st.textContent = '#puente-foro-buscar{position:fixed;inset:0;z-index:10050;display:flex;align-items:flex-start;justify-content:center;padding:8vh 12px 12px;background:rgba(0,0,0,.6)}'
    + '#puente-foro-buscar .pfb{width:100%;max-width:620px;max-height:80vh;display:flex;flex-direction:column;background:var(--bg-secondary,#2b2d31);border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.5);overflow:hidden}'
    + '#puente-foro-buscar .pfb-cab{display:flex;gap:8px;padding:12px;border-bottom:1px solid rgba(255,255,255,.08)}'
    + '#puente-foro-buscar input{flex:1;min-width:0;padding:10px 12px;border-radius:8px;border:0;background:var(--bg-tertiary,#1e1f22);color:inherit;font:inherit}'
    + '#puente-foro-buscar .pfb-x{border:0;background:none;color:inherit;font-size:22px;cursor:pointer;padding:0 8px}'
    + '#puente-foro-buscar .pfb-lista{overflow:auto;padding:6px}'
    + '#puente-foro-buscar .pfb-item{display:block;padding:10px 12px;border-radius:8px;color:inherit;text-decoration:none}'
    + '#puente-foro-buscar .pfb-item:hover{background:rgba(255,255,255,.06)}'
    + '#puente-foro-buscar .pfb-t{font-weight:700}'
    + '#puente-foro-buscar .pfb-m{font-size:12px;opacity:.7;margin:2px 0 4px}'
    + '#puente-foro-buscar .pfb-x2{font-size:13px;opacity:.85;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}'
    + '#puente-foro-buscar .pfb-pegar{margin-top:6px;font-size:12px;border:0;border-radius:6px;padding:4px 10px;background:var(--accent,#5865f2);color:#fff;cursor:pointer}'
    + '#puente-foro-buscar .pfb-nada{padding:18px;text-align:center;opacity:.75}';
  document.head.appendChild(st);
  const input = () => byId('message-input');
  function cerrar() { const o = byId('puente-foro-buscar'); if (o) o.remove(); }
  async function buscar(q, lista) {
    lista.textContent = '';
    lista.appendChild(el('div', 'pfb-nada', L('Buscando en el foro…', 'Searching the forum…')));
    try {
      const r = await fetch('/puente/api/foro/buscar?q=' + encodeURIComponent(q), { headers: { Authorization: 'Bearer ' + (localStorage.getItem('haven_token') || '') } });
      const d = await r.json().catch(() => ({}));
      lista.textContent = '';
      if (!r.ok) { lista.appendChild(el('div', 'pfb-nada', d.error || L('No se pudo buscar.', "Couldn't search."))); return; }
      if (!d.resultados.length) { lista.appendChild(el('div', 'pfb-nada', L('No hay temas del foro con "' + q + '".', `There are no forum topics with "${q}".`))); return; }
      for (const t of d.resultados) {
        const a = el('a', 'pfb-item'); a.href = t.url; a.target = '_blank'; a.rel = 'noopener';
        a.appendChild(el('div', 'pfb-t', t.tema));
        a.appendChild(el('div', 'pfb-m', t.canal + ' · ' + t.autor + ' · ' + new Date(t.fecha).toLocaleDateString(L('es-AR', 'en-GB'), { day: '2-digit', month: '2-digit', year: 'numeric' }) + (t.respuestas ? ' · ' + t.respuestas + (t.respuestas === 1 ? L(' respuesta', ' reply') : L(' respuestas', ' replies')) : '')));
        if (t.texto) a.appendChild(el('div', 'pfb-x2', t.texto));
        const pegar = el('button', 'pfb-pegar', L('Pegar el enlace en el mensaje', 'Paste the link into the message'));
        pegar.type = 'button';
        pegar.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const i = input(); if (i) { i.value = (i.value ? i.value + ' ' : '') + t.url; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); } cerrar(); });
        a.appendChild(pegar);
        lista.appendChild(a);
      }
    } catch { lista.textContent = ''; lista.appendChild(el('div', 'pfb-nada', L('No hay conexión.', 'No connection.'))); }
  }
  function abrir(q) {
    cerrar();
    const o = el('div'); o.id = 'puente-foro-buscar';
    const box = el('div', 'pfb'), cab = el('form', 'pfb-cab'), campo = el('input'), x = el('button', 'pfb-x', '×'), lista = el('div', 'pfb-lista');
    campo.type = 'search'; campo.placeholder = L('Buscar en el foro', 'Search the forum'); campo.value = q; x.type = 'button'; x.setAttribute('aria-label', L('Cerrar', 'Close'));
    cab.append(campo, x); box.append(cab, lista); o.appendChild(box); document.body.appendChild(o);
    cab.addEventListener('submit', (e) => { e.preventDefault(); if (campo.value.trim().length >= 2) buscar(campo.value.trim(), lista); });
    x.addEventListener('click', cerrar);
    o.addEventListener('click', (e) => { if (e.target === o) cerrar(); });
    o.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });
    if (q.length >= 2) buscar(q, lista); else lista.appendChild(el('div', 'pfb-nada', L('Escribí qué buscar en el foro.', 'Type what to search for in the forum.')));
    setTimeout(() => campo.focus(), 30);
  }
  window.puenteForoBuscar = { abierto: () => !!byId('puente-foro-buscar'), cerrar };
  let t = 0;
  (function enganchar() {
    const app = window.app;
    if (!app || typeof app._sendMessage !== 'function' || !input()) { if (++t < 120) setTimeout(enganchar, 1000); return; }
    // (momento '_sendMessage', cv-base.js: devolver false lo toma; va primero, antes que guardar una edicion en el celu)
    cvAl('_sendMessage', function () {
      const i = input();
      const m = i && /^\/foro(?:\s+([\s\S]*))?$/i.exec(i.value.trim());
      if (m) {
        i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true }));
        try { this._hideSlashDropdown && this._hideSlashDropdown(); this._hideMentionDropdown && this._hideMentionDropdown(); } catch { /* */ }
        abrir((m[1] || '').trim());
        return false;
      }
    }, { primero: true });
  })();
});

// Los avisos del foro (foro-servicio.js): un cartelito abajo, que lleva al foro
cvTemprano('avisos-del-foro', function () {
  const st = document.createElement('style');
  st.textContent = '#puente-aviso-cartel{position:fixed;right:16px;bottom:16px;z-index:10060;display:flex;flex-direction:column;gap:8px;max-width:min(360px,calc(100vw - 32px))}'
    + '#puente-aviso-cartel a{display:block;padding:12px 14px;border-radius:10px;background:var(--bg-secondary,#2b2d31);color:inherit;text-decoration:none;box-shadow:0 8px 28px rgba(0,0,0,.45);border-left:3px solid #ee2d6f;animation:puenteAvisoEntra .25s ease-out}'
    + '#puente-aviso-cartel b{display:block;font-size:13px;margin-bottom:2px}#puente-aviso-cartel span{font-size:12px;opacity:.8;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}'
    + '@keyframes puenteAvisoEntra{from{transform:translateY(12px);opacity:0}}';
  document.head.appendChild(st);
  function mostrar(d) {
    let box = document.getElementById('puente-aviso-cartel');
    if (!box) { box = document.createElement('div'); box.id = 'puente-aviso-cartel'; document.body.appendChild(box); }
    const a = document.createElement('a');
    a.href = d.url || '#'; a.target = '_blank'; a.rel = 'noopener';
    const b = document.createElement('b'); b.textContent = d.title || L('El foro', 'The forum'); a.appendChild(b);
    if (d.body) { const s2 = document.createElement('span'); s2.textContent = d.body; a.appendChild(s2); }
    // Un mensaje (las respuestas de un tema, campana.js: "/app?channel=...&message=...") o una direccion del foro: aca
    // mismo, sin otra pestaña (el de un foro abre el foro: cv-foro.js _foroWebIr)
    a.addEventListener('click', (e) => {
      a.remove();
      const u = String(d.url || '');
      try {
        if (/^\/app\?[^#]*\bmessage=\d+/.test(u) && window.puenteEnlaces && window.puenteEnlaces.abrir(location.origin + u)) { e.preventDefault(); return; }
        const x = new URL(u, location.href);
        if (/^foro\./.test(x.hostname) && window.puenteForo) { e.preventDefault(); window.puenteForo.abrir(x.href); }
      } catch { /* la direccion, como antes */ }
    });
    box.appendChild(a);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => a.remove(), 9000);
  }
  let t = 0;
  (function enganchar() {
    const s3 = window.app && window.app.socket;
    if (!s3 || typeof s3.on !== 'function') { if (++t < 120) setTimeout(enganchar, 1000); return; }
    s3.on('puente-aviso', mostrar);
  })();
});

// Los mensajes privados del foro, en CV Chat (foro-servicio.js): son el principio de la misma conversacion.
//  - Con quien tambien tiene la cuenta del foro unida: en su mensaje directo, arriba de todo, lo que se
//    hablaron en el foro (no estaba cifrado) y al final de eso el cartel de que desde ahi esta cifrado.
//  - Con quien tiene solo cuenta del foro: se lee igual, en el chat, pero no hay mensajes privados con esa
//    persona hasta que una su cuenta del foro con CV Chat.
// La lista de mensajes directos, la misma en todo el sistema: solo las conversaciones donde alguna vez hubo
// un mensaje (las que se abrieron y quedaron vacias no aparecen, salvo la que se esta mirando o si se
// hablaron en el foro), y las del foro con quien no tiene conversacion en CV Chat.
// Y /app?mensajes=1 (el boton de mensajes de la barra de la web y del foro) abre los mensajes directos, y
// en la ventanita de mensajes de la web y del foro (barra.js) el chat abre directo la lista.
cvTemprano('privados-del-foro', function () {
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const token = () => { try { return localStorage.getItem('haven_token') || ''; } catch { return ''; } };
  const fecha = (t) => new Date(t).toLocaleString(L('es-AR', 'en-GB'), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const api = (q) => fetch('/puente/api/foro/privados' + q, { headers: { Authorization: 'Bearer ' + token() } }).then(r => r.json()).catch(() => null);
  const chans = () => (window.app && Array.isArray(window.app.channels) ? window.app.channels : []);
  // Las conversaciones sin ningun mensaje (se abrieron y nunca se escribio) no cuentan como
  // "conversacion en CV Chat": la fila del foro sigue siendo del foro.
  const vacios = new Set(), recien = new Set();
  let vaciosListo = false;
  const dmCon = (id) => {
    // Hasta que el servidor diga cuales conversaciones estan vacias, la fila del foro manda:
    // no se abre un DM que capaz se creo vacio al tocarla antes.
    if (!vaciosListo) return null;
    return chans().find(c => c && c.is_dm && !c.is_group && c.dm_target && c.dm_target.id === id && !vacios.has(c.code));
  };
  const unico = (c) => (c.cuentas.length === 1 && c.cuentas[0]) || null;

  // El servidor (vincular.js, /puente/api/dm/huerfanos) dice cuales DMs quedaron con una sola
  // persona y el nombre que tenia la otra cuenta antes de eliminarse.
  async function pedirHuerfanos() {
    try {
      const r = await fetch('/puente/api/dm/huerfanos', { headers: { Authorization: 'Bearer ' + token() }, cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      huerfanos.clear();
      huerfanosPeer.clear();
      huerfanosSuyos.clear();
      huerfanosOcultos.clear();
      for (const x of (d && d.huerfanos) || []) {
        if (!x || !x.code) continue;
        huerfanos.set(x.code, String(x.nombre || ''));
        let jwk = null;
        try { jwk = x.peer_public_key ? JSON.parse(x.peer_public_key) : null; } catch { /* clave invalida */ }
        if (x.peer_id && jwk && jwk.x && jwk.y) huerfanosPeer.set(x.code, { id: Number(x.peer_id), jwk });
        if (x.quedanSuyos) huerfanosSuyos.add(x.code);
        if (x.oculto) huerfanosOcultos.add(x.code);
      }
      // La lista de DMs (mas arriba en este archivo) tambien necesita saber cuales son huerfanos
      // para no ponerles la foto del propio usuario.
      window.__puenteDmHuerfanos = huerfanos;
      repararE2E();
      try { document.dispatchEvent(new Event('puente-dm-huerfanos')); } catch { /* sin DOM */ }
      aplicar();
      ponerAvisoHuerfano();
    } catch { /* sin red */ }
  }
  // "Ocultar de mi lista" / "Volver a mostrar": se guarda en el servidor (vale en todos los
  // dispositivos) y se puede deshacer con "Mostrar" al final de la lista.
  async function ocultarHuerfano(code, oculto) {
    try {
      const r = await fetch('/puente/api/dm/huerfanos/ocultar', {
        method: 'POST', cache: 'no-store',
        headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, oculto }),
      });
      if (!r.ok) return;
      if (oculto) huerfanosOcultos.add(code); else huerfanosOcultos.delete(code);
      if (oculto) verOcultos = false;
      // (la conversacion abierta sigue a la vista; sale de la lista al cambiar a otra)
      aplicar();
      ponerAvisoHuerfano();
    } catch { /* sin red: queda como estaba */ }
  }
  // Haven marca el DM huerfano como "con vos mismo" (dm_target = tu usuario) y usa tu clave
  // publica. Con la clave publica de la persona que se fue, el cliente deriva el mismo secreto
  // ECDH que se uso al escribir y puede leer los mensajes propios que quedaron cifrados.
  function repararE2E() {
    const app = window.app;
    if (!app || !Array.isArray(app.channels) || !huerfanosPeer.size) return;
    if (!app._dmPublicKeys) app._dmPublicKeys = {};
    for (const [code, p] of huerfanosPeer) {
      const ch = app.channels.find(c => c && c.code === code);
      if (!ch) continue;
      if (!ch.dm_target || ch.dm_target.id !== p.id) ch.dm_target = { id: p.id, username: huerfanos.get(code) || L('Cuenta eliminada', 'Deleted account') };
      ch.is_self_dm = 0;
      app._dmPublicKeys[p.id] = p.jwk;
    }
    // Si la conversacion huerfana ya esta abierta, volver a cargarla una vez para que Haven
    // descifre con la clave corregida (si el dispositivo tiene la clave privada de la cuenta).
    const actual = app.currentChannel;
    if (actual && huerfanosPeer.has(actual) && !redecifrado.has(actual)) {
      redecifrado.add(actual);
      setTimeout(() => { try { if (window.app && window.app.currentChannel === actual) window.app.switchChannel(actual); } catch { /* nada */ } }, 120);
    }
  }

  function marcarHuerfanos() {
    repararE2E();
    const list = byId('dm-list'), app = window.app;
    if (!list || !app) return;
    for (const it of list.querySelectorAll('.dm-item[data-code]')) {
      const code = it.dataset.code;
      if (!huerfanos.has(code)) {
        it.classList.remove('puente-dm-huerfano', 'puente-dm-oculto');
        continue;
      }
      it.classList.toggle('puente-dm-oculto', huerfanosOcultos.has(code) && !verOcultos && code !== app.currentChannel);
      const nombre = huerfanos.get(code);
      const texto = nombre ? L(`${nombre} (cuenta eliminada)`, `${nombre} (deleted account)`) : L('Cuenta eliminada', 'Deleted account');
      const name = it.querySelector('.channel-name');
      if (name && name.textContent !== texto) name.textContent = texto;
      it.classList.add('puente-dm-huerfano');
      it.title = nombre
        ? L(`La cuenta de ${nombre} fue eliminada.`, `${nombre}'s account was deleted.`)
        : L('La otra persona eliminó su cuenta.', 'The other person deleted their account.');
    }
    // Al final de la lista: cuantas hay ocultas, con "Mostrar" (o "Ocultar" si se estan viendo)
    const ocultas = [...list.querySelectorAll('.dm-item[data-code]')].filter(it => huerfanosOcultos.has(it.dataset.code)).length;
    let pie = list.querySelector('.puente-dm-ocultas');
    if (!ocultas) { if (pie) pie.remove(); }
    else {
      const texto = verOcultos
        ? L('Ocultar las conversaciones de cuentas eliminadas', 'Hide conversations with deleted accounts')
        : (ocultas === 1 ? L('1 conversación oculta (cuenta eliminada) · Mostrar', '1 hidden conversation (deleted account) · Show') : L(`${ocultas} conversaciones ocultas (cuentas eliminadas) · Mostrar`, `${ocultas} hidden conversations (deleted accounts) · Show`));
      if (!pie) {
        pie = el('div', 'puente-dm-ocultas');
        pie.setAttribute('role', 'button');
        pie.tabIndex = 0;
        const alternar = () => { verOcultos = !verOcultos; aplicar(); };
        pie.addEventListener('click', alternar);
        pie.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(); } });
      }
      if (pie.textContent !== texto) pie.textContent = texto;
      if (pie !== list.lastElementChild) list.appendChild(pie);
    }
    // La cabecera del DM abierto también dice el nombre viejo, no el tuyo.
    if (huerfanos.has(app.currentChannel)) {
      const cab = byId('channel-header-name');
      if (cab) {
        const nombre = huerfanos.get(app.currentChannel);
        const texto = nombre ? L(`@ ${nombre} (cuenta eliminada)`, `@ ${nombre} (deleted account)`) : L('@ Cuenta eliminada', '@ Deleted account');
        if (cab.textContent !== texto) cab.textContent = texto;
        cab.title = L('La otra persona eliminó su cuenta.', 'The other person deleted their account.');
      }
    }
  }

  // Arriba de la conversacion con una cuenta eliminada, un solo aviso (sin contar mensajes: no hay
  // forma segura de saber cuantos se borraron), con "Ocultar de mi lista" / "Volver a mostrar".
  let avisoPoniendo = false;
  function ponerAvisoHuerfano() {
    if (avisoPoniendo) return;
    const app = window.app, msgs = byId('messages');
    if (!msgs) return;
    const code = app && app.currentChannel;
    let caja = msgs.querySelector('.puente-dm-aviso-huerfano');
    if (!code || !huerfanos.has(code)) { if (caja) caja.remove(); return; }
    const nombre = huerfanos.get(code) || '';
    const quien = nombre || L('La otra persona', 'The other person');
    const texto = huerfanosSuyos.has(code)
      ? L(`${quien} eliminó su cuenta. Sus mensajes quedaron sin nombre ("Usuario eliminado").`, `${quien} deleted their account. Their messages no longer show a name.`)
      : L(`${quien} eliminó su cuenta y sus mensajes se borraron con ella. Lo que escribiste vos sigue acá.`, `${quien} deleted their account and their messages were deleted with it. What you wrote is still here.`);
    const oculto = huerfanosOcultos.has(code);
    const firma = code + '|' + texto + '|' + oculto;
    avisoPoniendo = true;
    try {
      if (!caja || caja.dataset.firma !== firma) {
        if (caja) caja.remove();
        caja = el('div', 'puente-dm-aviso-huerfano');
        caja.dataset.firma = firma;
        caja.appendChild(el('span', 'puente-dm-aviso-texto', texto));
        const b = el('button', 'puente-dm-aviso-btn', oculto ? L('Volver a mostrar en mi lista', 'Show in my list again') : L('Ocultar de mi lista', 'Hide from my list'));
        b.type = 'button';
        b.addEventListener('click', () => { b.disabled = true; ocultarHuerfano(code, !oculto); });
        caja.appendChild(b);
      }
      if (msgs.firstElementChild !== caja) msgs.insertBefore(caja, msgs.firstChild);
    } finally { avisoPoniendo = false; }
  }

  const COLORES = ['#5865f2', '#3ba55d', '#faa61a', '#ed4245', '#eb459e', '#9b59b6', '#1abc9c'];
  const color = (s) => COLORES[[...String(s)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7) % COLORES.length];
  const AVISO = L('⚠️ Estos mensajes son del foro: no están cifrados (el foro los guardaba como texto común).', "⚠️ These messages are from the forum: they aren't encrypted (the forum stored them as plain text).");
  const CIFRADO = L('🔒 Desde acá, los mensajes son de CV Chat y están cifrados de punta a punta: solo los pueden leer ustedes dos.', '🔒 From here on, the messages are from CV Chat and are end-to-end encrypted: only the two of you can read them.');
  // Las conversaciones del foro se muestran al final de la lista, como siempre. El historial del foro
  // dentro de un DM se muestra solo con la cuenta unida de esa persona; nunca en el DM de una cuenta
  // eliminada (Haven lo marca como "con vos mismo") ni en el de uno mismo.
  const MOSTRAR_FORO = true;
  // DMs que quedaron con una sola persona porque la otra elimino su cuenta. Haven los muestra como
  // "con vos mismo"; aca se guarda el nombre que tenian para marcarlos como cuenta eliminada.
  const huerfanos = new Map();
  // Y la clave publica ECDH de esa persona, para que el cliente pueda derivar el mismo secreto y
  // leer los mensajes propios que quedaron cifrados (la privada se fue con la cuenta).
  const huerfanosPeer = new Map(); // code -> { id, jwk }
  const huerfanosSuyos = new Set(); // los que conservan mensajes de la persona que se fue
  const huerfanosOcultos = new Set(); // los que este usuario saco de su lista
  let verOcultos = false; // "Mostrar" al final de la lista (hasta recargar)
  const redecifrado = new Set();

  const st = el('style');
  st.textContent = '#dm-list .puente-dm-vacio{display:none!important}'
    + '#dm-list .dm-item.puente-dm-huerfano .channel-name{color:#96969e;font-style:italic}'
    + '#dm-list .dm-item.puente-dm-huerfano .channel-hash{opacity:.55}'
    + '#dm-list .puente-dm-avatar.puente-dm-avatar-huerfano{display:flex;align-items:center;justify-content:center;background:#2b2d31;color:#96969e;font-weight:700;border-radius:50%;width:2rem;height:2rem;font-size:.95rem;flex:0 0 auto}'
    + '@media (max-width:768px){#dm-list .puente-dm-avatar.puente-dm-avatar-huerfano{width:2.5rem;height:2.5rem;font-size:1.0625rem}}'
    + '#dm-list .dm-item.puente-dm-oculto{display:none!important}'
    + '#dm-list .puente-dm-ocultas{margin:6px .5rem 10px;padding:6px .5rem;border-radius:.375rem;color:#80848e;font-size:.8125rem;cursor:pointer;text-align:center}'
    + '#dm-list .puente-dm-ocultas:hover{background:#29292e;color:#dbdee1}'
    + '.puente-dm-aviso-huerfano{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:10px 16px;padding:10px 14px;border:0;background:#2b2a30;color:#b5bac1;font-size:13px;border-radius:12px}' // (tarjeta de CV, sin la franja de Haven: 18/12/2026)
    + '.puente-dm-aviso-huerfano .puente-dm-aviso-texto{flex:1 1 220px}'
    + '.puente-dm-aviso-huerfano .puente-dm-aviso-btn{flex:0 0 auto;background:#3c3b41;color:#fbfbfb;border:0;border-radius:999px;padding:6px 14px;font-size:12.5px;font-weight:600;cursor:pointer;min-height:2rem}'
    + '.puente-dm-aviso-huerfano .puente-dm-aviso-btn:hover{background:#46454c}'
    // (las mismas medidas que las conversaciones del chat, discord-plus.theme.css)
    + '#dm-list .puente-dm-foro{display:flex;align-items:center;cursor:pointer;min-height:2.75rem;gap:.75rem;margin:1px .5rem;padding:.25rem .5rem;border-radius:.375rem}'
    + '#dm-list .puente-dm-foro:hover{background:#29292e}'
    + '#dm-list .puente-dm-foro .channel-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.9375rem;font-weight:500;color:#96969e}'
    + '#dm-list .puente-dm-foro:hover .channel-name,#dm-list .puente-dm-foro.active .channel-name{color:#fbfbfb}'
    + '#dm-list .puente-dm-foro .channel-hash{display:none}'
    + '#dm-list .puente-dm-foro .puente-dm-avatar{display:flex;flex-shrink:0;width:2rem;height:2rem;border-radius:50%;overflow:hidden;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:.875rem}'
    + '#dm-list .puente-dm-foro .puente-dm-avatar img{width:100%;height:100%;object-fit:cover}'
    + '#dm-list .puente-dm-foro.active{background:#343338}'
    + '@media (max-width:768px){#dm-list .puente-dm-foro{min-height:3.5rem;gap:.875rem;margin:0;padding:.375rem .75rem;border-radius:0}'
    + '#dm-list .puente-dm-foro .channel-name{font-size:1.0625rem;color:#dbdee1}'
    + '#dm-list .puente-dm-foro .puente-dm-avatar{width:2.5rem;height:2.5rem;font-size:1.0625rem}}'
    + '.puente-dm-foro-tag{flex:0 0 auto;padding:1px 6px;border-radius:4px;background:rgba(255,255,255,.06);color:#96969e;font-size:10px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}'
    + '.puente-foro-hist{padding:8px 0}'
    // (los carteles: tarjetas de CV, grises y centradas, sin el fondo de color ni la franja de Haven; el dueño, 18/12/2026:
    // "carteles verdes de haven")
    + '.pfh-aviso,.pfh-cifrado,.pfv-pie{margin:10px 16px;padding:10px 14px;border:0;border-radius:12px;background:#2b2a30;color:#b5bac1;font-size:13px;line-height:1.45;text-align:center}'
    + '.puente-foro-msj{position:relative}.puente-foro-msj+.puente-foro-msj.pfh-sep{margin-top:.75rem}'
    + '.puente-foro-msj .message-avatar{display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;object-fit:cover}'
    + '.puente-foro-msj .pfh-asunto{display:block;margin-bottom:2px;color:#96969e;font-size:12px}'
    + '.puente-foro-msj .pfh-sin-avatar{visibility:hidden}'
    // la linea donde termina lo del foro (sin cifrar)
    + '.pfh-fin{display:flex;align-items:center;gap:10px;margin:18px 16px 10px;color:#e9cd8f;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;white-space:nowrap}'
    + '.pfh-fin::before,.pfh-fin::after{content:"";flex:1 1 auto;height:1px;background:#f0b232;opacity:.55}'
    // con una clase y no con :has(): ese selector hacia recalcular los estilos de la pagina entera en cada letra
    + '[data-haven-region="main"].puente-con-foro-vista{position:relative}'
    // lo que hay detras (el cuadro de escribir de la conversacion anterior) no se ve ni se toca
    + '[data-haven-region="main"].puente-con-foro-vista > :not(#puente-foro-vista){visibility:hidden!important;pointer-events:none!important}'
    + '#puente-foro-vista{position:absolute;inset:0;z-index:60;display:flex;flex-direction:column;background:#1a1a1e;color:#dbdee1}'
    + '#puente-foro-vista .pfv-cab{flex:0 0 auto;display:flex;align-items:center;gap:10px;min-height:48px;padding:0 16px;border-bottom:1px solid #29292d;font-weight:700;color:#fbfbfb}'
    + '#puente-foro-vista .pfv-volver{display:none;border:0;background:none;color:inherit;font-size:20px;cursor:pointer;padding:0 6px 0 0}'
    + '@media (max-width:768px){#puente-foro-vista .pfv-volver{display:block}}'
    + '#puente-foro-vista .pfv-lista{flex:1 1 auto;overflow-y:auto}'
    + '.pfv-pie{flex:0 0 auto;margin:8px 16px 16px;font-size:14px}';
  document.head.appendChild(st);

  // ── Los mensajes del foro, con el aspecto de los del chat ──
  const formato = (t) => { try { return window.app && typeof window.app._formatContent === 'function' ? window.app._formatContent(t) : null; } catch { return null; } };
  function avatar(m) {
    const ini = (m.de || '?').trim().charAt(0).toUpperCase();
    const letra = el('div', 'message-avatar', ini); letra.style.backgroundColor = color(m.de);
    if (!m.foto) return letra;
    const i = el('img', 'message-avatar message-avatar-img'); i.src = m.foto; i.alt = ini; i.loading = 'lazy';
    i.addEventListener('error', () => i.replaceWith(letra));
    return i;
  }
  function mensaje(m, prev) {
    const seguido = prev && prev.de === m.de && m.fecha - prev.fecha < 10 * 60 * 1000 && !m.titulo;
    const d = el('div', 'puente-foro-msj' + (seguido ? '' : ' pfh-sep'));
    const row = el('div', 'message-row'), body = el('div', 'message-body');
    const av = avatar(m); if (seguido) av.classList.add('pfh-sin-avatar');
    if (!seguido) {
      const head = el('div', 'message-header');
      const a = el('span', 'message-author', m.de); a.style.color = m.mio ? '#fbfbfb' : color(m.de);
      head.append(a, el('span', 'message-time', fecha(m.fecha)));
      body.appendChild(head);
    }
    const c = el('div', 'message-content');
    if (m.titulo) c.appendChild(el('span', 'pfh-asunto', L('Asunto: ' + m.titulo, `Subject: ${m.titulo}`)));
    const html = formato(m.texto);
    if (html != null) { const x = el('div'); x.innerHTML = html; c.appendChild(x); } else { const x = el('div', null, m.texto); x.style.whiteSpace = 'pre-wrap'; c.appendChild(x); }
    body.appendChild(c);
    row.append(av, body); d.appendChild(row);
    return d;
  }
  function historial(mensajes, pie) {
    const box = el('div', 'puente-foro-hist');
    box.appendChild(el('div', 'pfh-aviso', AVISO));
    mensajes.forEach((m, i) => box.appendChild(mensaje(m, mensajes[i - 1])));
    box.appendChild(el('div', 'pfh-fin', L('Hasta acá, los mensajes del foro (sin cifrar)', 'Up to here, the forum messages (not encrypted)')));
    if (pie) box.appendChild(pie);
    return box;
  }

  // ── En el mensaje directo con alguien que tiene la cuenta del foro unida: el principio de la charla ──
  let actual = null, pedido = 0; // { code, box }
  function poner() {
    const msgs = byId('messages');
    if (!actual) return;
    if (!msgs || !window.app || window.app.currentChannel !== actual.code) { actual.box.remove(); actual = null; return; }
    if (msgs.firstElementChild === actual.box) return;
    const abajo = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 120;
    msgs.insertBefore(actual.box, msgs.firstChild);
    if (abajo) msgs.scrollTop = msgs.scrollHeight;
  }
  async function enConversacion() {
    const app = window.app;
    const ch = app ? chans().find(c => c && c.code === app.currentChannel) : null;
    if (actual && (!ch || actual.code !== ch.code)) { actual.box.remove(); actual = null; }
    // Un DM de una cuenta eliminada (Haven le pone el propio usuario como dm_target) o el DM de uno
    // mismo no llevan historial del foro: `?con=<yo>` traeria los privados con cualquier persona.
    if (ch && ch.is_dm && !ch.is_group && ch.dm_target && (huerfanos.has(ch.code) || (app.user && ch.dm_target.id === app.user.id))) {
      pedido++;
      const h = byId('puente-foro-historial');
      if (h) h.remove();
      if (actual && actual.code === ch.code) { actual.box.remove(); actual = null; }
      return;
    }
    if (!ch || !ch.is_dm || ch.is_group || !ch.dm_target || (actual && actual.code === ch.code)) return;
    const yo = ++pedido;
    const d = await api('?con=' + encodeURIComponent(ch.dm_target.id));
    if (yo !== pedido || !d || !d.mensajes || !d.mensajes.length || app.currentChannel !== ch.code) return;
    actual = { code: ch.code, box: historial(d.mensajes, el('div', 'pfh-cifrado', CIFRADO)) };
    actual.box.id = 'puente-foro-historial';
    poner();
  }

  // ── Con quien tiene solo cuenta del foro: la conversacion en el chat, para leer ──
  function cerrarVista() { const v = byId('puente-foro-vista'); if (v) v.remove(); document.querySelectorAll('.puente-con-foro-vista').forEach(n => n.classList.remove('puente-con-foro-vista')); document.querySelectorAll('#dm-list .puente-dm-foro.active').forEach(n => n.classList.remove('active')); }
  // Si la vista se va por otro lado, main deja de esconder lo de atras
  let mainVigilado = null;
  function vigilarMain(main) {
    if (mainVigilado === main) return;
    mainVigilado = main;
    new MutationObserver(() => { if (!byId('puente-foro-vista')) main.classList.remove('puente-con-foro-vista'); }).observe(main, { childList: true });
  }
  function vista(c) {
    const main = document.querySelector('[data-haven-region="main"]');
    if (!main) return;
    cerrarVista();
    const nombre = c.con.join(', ') || L('Vos', 'You');
    const v = el('div'); v.id = 'puente-foro-vista';
    const cab = el('div', 'pfv-cab'), volver = el('button', 'pfv-volver', '←');
    volver.type = 'button'; volver.title = L('Mensajes', 'Messages'); volver.addEventListener('click', () => { const m = byId('mobile-menu-btn'); if (m) m.click(); });
    cab.append(volver, el('span', null, '@ ' + nombre), el('span', 'puente-dm-foro-tag', 'foro'));
    const lista = el('div', 'pfv-lista'); lista.appendChild(historial(c.mensajes));
    const quien = c.con.filter((n, i) => !c.cuentas[i]).join(', ') || nombre;
    v.append(cab, lista, el('div', 'pfv-pie', L(`💬 ${quien} tiene solo cuenta del foro. Los mensajes privados son los de CV Chat: cuando una su cuenta del foro con la de la página (en "Mi cuenta"), pueden seguir hablando acá mismo, con mensajes cifrados.`, `💬 ${quien} only has a forum account. Private messages now live in CV Chat: once they link their forum account to the one on the site (under "My account"), you can keep talking right here, with encrypted messages.`)));
    main.appendChild(v);
    main.classList.add('puente-con-foro-vista'); vigilarMain(main);
    lista.scrollTop = lista.scrollHeight;
    const dh = byId('puente-dm-home'); if (dh) dh.remove();
    const body = byId('app-body'); if (body) body.classList.remove('mobile-sidebar-open');
    visto.marcar(c);
    aplicar();
    const it = document.querySelector(`#dm-list .puente-dm-foro[data-foro="${CSS.escape(c.clave)}"]`); if (it) it.classList.add('active');
  }

  // Cuales del foro ya se vieron (para marcar las que tienen algo nuevo). La primera vez, todas vistas
  const visto = {
    todo() { try { return JSON.parse(localStorage.getItem('puente_foro_visto') || 'null'); } catch { return {}; } },
    guardar(v) { try { localStorage.setItem('puente_foro_visto', JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
    marcar(c) { const v = visto.todo() || {}; const u = c.mensajes[c.mensajes.length - 1]; v[c.clave] = u ? u.fecha : Date.now(); visto.guardar(v); },
    nuevo(c) { const v = visto.todo() || {}; const u = c.mensajes[c.mensajes.length - 1]; return !!(u && !u.mio && u.fecha > (v[c.clave] || 0)); },
    empezar(l) { if (visto.todo()) return; const v = {}; for (const c of l) { const u = c.mensajes[c.mensajes.length - 1]; v[c.clave] = u ? u.fecha : 0; } visto.guardar(v); },
  };

  // ── La lista de mensajes directos ──
  let foro = [], obs = null;
  function aplicar() {
    const list = byId('dm-list'), app = window.app;
    if (!list || !app) return;
    if (obs) obs.disconnect();
    try {
      for (const it of list.querySelectorAll('.dm-item[data-code]')) {
        const code = it.dataset.code;
        const ocultar = vacios.has(code) && !recien.has(code) && code !== app.currentChannel;
        it.classList.toggle('puente-dm-vacio', ocultar);
      }
      // Las del foro: ocultas por pedido del dueño (ver MOSTRAR_FORO, arriba). Se sacan las que
      // hubiera dejado una version anterior. Con MOSTRAR_FORO = true vuelven al final de la lista.
      list.querySelectorAll('.puente-dm-foro').forEach(n => n.remove());
      if (MOSTRAR_FORO) {
        const abierta = byId('puente-foro-vista') && (list.querySelector('.puente-dm-foro.active') || {}).dataset;
        for (const c of foro) {
          const id = unico(c);
          if (id && dmCon(id)) continue;
          const nombre = c.con.join(', ') || L('Vos', 'You');
          const it = el('div', 'channel-item puente-dm-foro' + (abierta && abierta.foro === c.clave ? ' active' : '')); it.dataset.foro = c.clave;
          it.title = L('Mensajes del foro con ' + nombre, `Forum messages with ${nombre}`);
          const av = el('span', 'puente-dm-avatar');
          const f = c.fotos && c.fotos.length === 1 && c.fotos[0];
          if (f) { const i = el('img'); i.src = f; i.alt = ''; i.loading = 'lazy'; i.addEventListener('error', () => { i.remove(); av.textContent = nombre.charAt(0).toUpperCase(); }); av.appendChild(i); }
          else { av.textContent = c.con.length > 1 ? '👥' : (nombre.trim().charAt(0).toUpperCase() || '?'); av.style.backgroundColor = color(nombre); }
          it.append(av, el('span', 'channel-name', nombre), el('span', 'puente-dm-foro-tag', 'foro'));
          if (visto.nuevo(c)) it.appendChild(el('span', 'channel-badge', '1'));
          it.addEventListener('click', () => abrir(c));
          list.appendChild(it);
        }
      }
      marcarHuerfanos();
      // La pantalla "Mensajes directos" (dmHome, mas arriba) es una copia de esta lista: se vuelve
      // a armar para que no muestre las conversaciones vacias ni se pierda lo del foro.
      try { document.dispatchEvent(new Event('puente-dm-lista')); } catch { /* sin DOM */ }
    } finally { if (obs) obs.observe(list, { childList: true }); }
  }
  function abrir(c) {
    const id = unico(c);
    // Con una conversacion real en CV Chat (con mensajes): abrir ese DM; el historial del foro
    // aparece arriba. Si solo hay cuenta del foro (o un DM vacio que se abrio antes), se lee el
    // foro aca mismo y la fila sigue marcada "foro": no se crea una conversacion vacia.
    const dm = id && dmCon(id);
    if (dm && window.app && typeof window.app.switchChannel === 'function') {
      cerrarVista();
      window.app.switchChannel(dm.code);
      return;
    }
    vista(c);
  }

  function pedir() {
    const app = window.app, so = app && app.socket;
    if (so && so.connected) {
      so.emit('puente-dm-recientes', {}, (r) => {
        if (!r || !Array.isArray(r.vacios)) return;
        vacios.clear(); r.vacios.forEach(c => vacios.add(c));
        vaciosListo = true;
        aplicar();
      });
    }
    api('').then(d => { if (d && Array.isArray(d.conversaciones)) { visto.empezar(d.conversaciones); foro = d.conversaciones; aplicar(); } });
  }

  let t = 0;
  (function enganchar() {
    const app = window.app, so = app && app.socket, list = byId('dm-list'), msgs = byId('messages');
    if (!so || !list || !msgs || typeof app.switchChannel !== 'function' || !Array.isArray(app.channels)) { if (++t < 120) setTimeout(enganchar, 1000); return; }
    // Cada vez que Haven vuelve a dibujar la lista o los mensajes
    obs = new MutationObserver(() => aplicar());
    obs.observe(list, { childList: true });
    new MutationObserver(() => { poner(); ponerAvisoHuerfano(); }).observe(msgs, { childList: true });
    so.on('new-message', (d) => { if (d && vacios.delete(d.channelCode)) aplicar(); });
    so.on('dm-opened', (d) => { if (d && d.code) { recien.add(d.code); aplicar(); } });
    so.on('connect', () => { setTimeout(pedir, 1500); setTimeout(pedirHuerfanos, 1600); });
    setTimeout(pedir, 1200);
    setTimeout(pedirHuerfanos, 1300);
    // Al cambiar de conversacion (momentos de cv-base.js)
    cvAl('antes-de-cambiar', (code) => {
      // Antes de cargar los mensajes: si es un DM huerfano, dejar la clave publica de la otra
      // persona para que Haven lo descifre (la clave privada de la cuenta sigue en el dispositivo).
      repararE2E();
      if (typeof code === 'string' && huerfanosPeer.has(code)) redecifrado.add(code);
      cerrarVista();
    });
    cvAl('cambio', () => { setTimeout(() => { aplicar(); enConversacion(); marcarHuerfanos(); ponerAvisoHuerfano(); }, 50); });
    // Abrir otra cosa (un mensaje directo de la lista, los canales, la pantalla de mensajes): se cierra la del foro
    document.addEventListener('click', (e) => {
      if (!byId('puente-foro-vista') || !(e.target instanceof Element)) return;
      if (e.target.closest('#dm-list .dm-item, .server-icon, .puente-rail-btn, #channel-list .channel-item:not(.puente-dm-foro), .puente-dm-home-row')) cerrarVista();
    }, true);
    setTimeout(enConversacion, 800);
    // /app?mensajes=1: abrir los mensajes directos
    const q = new URLSearchParams(location.search);
    if (q.get('mensajes')) {
      history.replaceState(null, '', location.pathname);
      setTimeout(() => { const b = document.querySelector('.puente-pc-dm, .puente-rail-dm'); if (b) b.click(); }, 1500);
    }
  })();

  // ── En la ventanita de mensajes de la web y del foro ──
  if (window.name === 'cv-ventana' && window.top !== window) {
    document.documentElement.classList.add('puente-ventana');
    // Solo los mensajes: la lista ocupa toda la ventanita (sin servidores, canales ni la barra de abajo), y
    // detras nunca se ve un canal: el lugar de la conversacion solo aparece con un mensaje directo abierto
    const v = el('style');
    v.textContent = 'html.puente-ventana #puente-rail,html.puente-ventana .sidebar-bottom,html.puente-ventana .sidebar-resize-handle,html.puente-ventana .channel-header #search-container{display:none!important}'
      + 'html.puente-ventana .sidebar{padding-left:0!important;width:100%!important;max-width:none!important}'
      + 'html.puente-ventana:not(.pv-conv) [data-haven-region="main"]{visibility:hidden}';
    document.head.appendChild(v);
    // ?tema=oscuro (la consola de CV Hotel, un telefono con pantalla oscura): gris oscuro y letras claras
    if (/[?&]tema=oscuro(&|$)/.test(location.search)) {
      document.documentElement.classList.add('puente-ventana-oscuro');
      const o = el('style');
      o.textContent = 'html.puente-ventana-oscuro,html.puente-ventana-oscuro body{background:#3a3a3a!important;color-scheme:dark}'
        + 'html.puente-ventana-oscuro{--bg-primary:#3a3a3a!important;--bg-secondary:#333333!important;--bg-tertiary:#444444!important;--bg-hover:#474747!important;--bg-active:#505050!important;--bg-input:#2c2c2c!important;--bg-card:#333333!important;'
        + '--text-primary:#f2f2f2!important;--text-secondary:#c8c8c8!important;--text-muted:#8e8e8e!important;--border:#4a4a4a!important;--border-light:#575757!important}'
        // (el tema del club pinta los paneles con colores fijos)
        + 'html.puente-ventana-oscuro :is(.sidebar,.sidebar-mod-container,.dm-section-pane,.main,.message-area,[data-haven-region=main],[data-haven-region=message-area],[data-haven-region=channel-header],[data-haven-region=composer],[data-haven-region=context-sidebar]){background:#3a3a3a!important}'
        + 'html.puente-ventana-oscuro body #message-input-area{background:#333333!important}'
        + 'html.puente-ventana-oscuro [data-haven-region=channel-header]{border-bottom-color:#4a4a4a!important}';
      document.head.appendChild(o);
    }
    const enDm = () => { const a = window.app, ch = a && chans().find(c => c && c.code === a.currentChannel); return !!(ch && ch.is_dm) || !!byId('puente-foro-vista'); };
    // Sin un mensaje directo abierto, la lista queda a la vista
    const mantener = () => {
      const dm = enDm(), body = byId('app-body');
      document.documentElement.classList.toggle('pv-conv', dm);
      if (!dm && body && !body.classList.contains('mobile-sidebar-open')) { const m = byId('mobile-menu-btn'); if (m) m.click(); }
    };
    let toque = 0;
    document.addEventListener('pointerdown', (e) => { if (e.isTrusted) toque = Date.now(); }, true);
    let tv = 0;
    (function vigilar() {
      const app = window.app, body = byId('app-body');
      if (!app || typeof app.switchChannel !== 'function' || !body) { if (++tv < 120) setTimeout(vigilar, 500); return; }
      new MutationObserver(() => setTimeout(mantener, 0)).observe(body, { attributes: true, attributeFilter: ['class'] });
      // Un canal (un enlace en un mensaje): en el chat completo, en otra pestaña, y aca no se cambia (va primero: frena
      // el cambio antes que nadie haga lo suyo). Momentos de cv-base.js
      cvAl('antes-de-cambiar', (code) => {
        const ch = chans().find(c => c && c.code === code);
        if (ch && !ch.is_dm && Date.now() - toque < 1500) { window.open(location.origin + '/app?channel=' + encodeURIComponent(code), '_blank', 'noopener'); return false; }
      }, { primero: true });
      cvAl('cambio', () => { setTimeout(mantener, 80); });
      setInterval(mantener, 1500);
    })();
    // Los mensajes directos, y la lista de conversaciones (no la ultima abierta), como un mensajero.
    // Se insiste hasta que se ven (el chat termina de armarse de a poco)
    let n = 0, toco = false;
    // (si la persona ya empezo a usarlo, se deja de insistir)
    ['pointerdown', 'keydown'].forEach(e => document.addEventListener(e, (ev) => { if (ev.isTrusted) toco = true; }, { capture: true, once: true }));
    // Hasta que esta la lista de mensajes la ventanita no se ve (el servidor la manda escondida):
    // asi no aparece el chat entero un segundo
    const mostrar = () => document.documentElement.classList.add('puente-ventana-lista');
    (function mensajes() {
      if (toco) { mostrar(); return; }
      const app = window.app, side = document.querySelector('.sidebar'), body = byId('app-body');
      const listo = side && side.classList.contains('puente-ver-dms') && (!byId('mobile-menu-btn') || !byId('mobile-menu-btn').offsetParent || (body && body.classList.contains('mobile-sidebar-open')));
      if (listo) mostrar();
      if (listo && n > 3) return;
      if (app && side) {
        if (!side.classList.contains('puente-ver-dms')) { const b = document.querySelector('.puente-rail-dm') || document.querySelector('.puente-pc-dm'); if (b) b.click(); }
        else if (body && !body.classList.contains('mobile-sidebar-open')) { const m = byId('mobile-menu-btn'); if (m && m.offsetParent) m.click(); }
      }
      if (++n < 40) setTimeout(mensajes, 700); else mostrar();
    })();
    // ?con=<id de la cuenta>: directo a la conversacion con esa persona (si no se escribe nada, no queda en la lista)
    const conId = Number(new URLSearchParams(location.search).get('con'));
    if (Number.isInteger(conId) && conId > 0) {
      let k = 0;
      (function abrirCon() {
        const a = window.app;
        if (!a || !a.socket || !a.socket.connected || !a.user || !document.documentElement.classList.contains('puente-ventana-lista')) { if (++k < 60) setTimeout(abrirCon, 500); return; }
        toco = true;
        if (a.user.id === conId) return;
        const ya = chans().find(c => c && c.is_dm && !c.is_group && c.dm_target && c.dm_target.id === conId);
        if (ya) a.switchChannel(ya.code); else a.socket.emit('start-dm', { targetUserId: conId });
      })();
    }
  }
});

// El cifrado de los mensajes directos para todos, sin que nadie tenga que hacer nada (cifrado.js):
//  - Quien no tiene claves (entro con Discord, con el foro o desde la pagina, sin escribir la contraseña):
//    se le crean en su dispositivo, protegidas con un secreto al azar que queda solo en sus dispositivos.
//  - Un dispositivo nuevo recibe ese secreto de otro de sus dispositivos abiertos, cifrado para el (el
//    servidor solo lo pasa de uno al otro, sin poder leerlo). Si no hay otro abierto, se reintenta solo.
//  - Ningun mensaje directo sale sin cifrar: si la otra persona todavia no tiene claves, el mensaje queda
//    esperando en este dispositivo y se manda cifrado apenas ella entra; a ella le llega el aviso.
cvTemprano('cifrado', function () {
  const byId = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } } };
  const b64 = (buf) => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
  const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
  const app = () => window.app;
  const listo = () => !!(app() && app().e2e && app().e2e.ready);
  const secreto = () => { const a = app(); const s = (a && a._e2eWrappingKey) || ls.get('haven_sync_key'); return /^[0-9a-f]{64}$/.test(s || '') ? s : null; };
  const chans = () => (app() && Array.isArray(app().channels) ? app().channels : []);

  const st = el('style');
  st.textContent = '.puente-espera{margin:8px 16px;padding:10px 14px;border-radius:8px;border-left:3px solid #faa61a;background:rgba(250,166,26,.08);color:#e9cd8f;font-size:13px;line-height:1.45}'
    + '.puente-espera .pe-msj{display:flex;gap:8px;align-items:flex-start;margin-top:6px;padding:6px 8px;border-radius:6px;background:rgba(0,0,0,.18);color:#dbdee1;font-size:14px;white-space:pre-wrap;word-break:break-word}'
    + '.puente-espera .pe-msj span{flex:1}.puente-espera .pe-x{border:0;background:none;color:#96969e;font-size:16px;cursor:pointer;padding:0 2px}'
    + '.puente-llave-aviso{margin:8px 16px;padding:10px 14px;border-radius:8px;border-left:3px solid #5865f2;background:#222327;color:#b5bac1;font-size:13px;line-height:1.45}'
    + '.puente-llave-aviso button{margin-top:6px;border:0;background:none;padding:0;color:#949cf7;font:inherit;text-decoration:underline;cursor:pointer}';
  document.head.appendChild(st);

  // ── Las claves ──
  // bloqueado: este dispositivo tiene claves viejas (distintas de las del servidor) y le faltan las nuevas
  // (momento 'sin-clave', abajo). Hasta que llegan, nada se manda con las viejas.
  let bloqueado = false;
  async function coinciden() {
    const a = app();
    try {
      const probe = await new window.HavenE2E()._fetchBackupWithState(a.socket);
      if (probe.status !== 'present' || !probe.serverPublicKey) return true;
      const mia = await crypto.subtle.exportKey('jwk', a.e2e._keyPair.publicKey);
      return !mia || mia.x === probe.serverPublicKey.x;
    } catch { return true; }
  }
  async function iniciar(secretoHex) {
    try { sessionStorage.setItem('haven_e2e_wrap', secretoHex); } catch { /* sin almacenamiento */ }
    const antes = bloqueado;
    bloqueado = false;
    try { await app()._initE2E(); } catch (err) { console.warn('[puente] cifrado:', err); }
    if (listo() && antes && !bloqueado && !(await coinciden())) bloqueado = true;
    const ok = listo() && !bloqueado;
    if (ok) { ls.set('haven_sync_key', secretoHex); esperandoOtro = false; quitarAvisoLlave(); setTimeout(mandarEsperando, 500); }
    else if (antes) bloqueado = true;
    return ok;
  }
  let asegurando = false, esperandoOtro = false;
  async function asegurar() {
    const a = app();
    if (asegurando || !a || !a.socket || !a.socket.connected || typeof a._initE2E !== 'function' || typeof window.HavenE2E === 'undefined') return;
    if (listo() && !bloqueado) { esperandoOtro = false; return; }
    if (bloqueado) { esperandoOtro = true; await pedirLlave().catch(() => {}); mostrarAvisoLlave(); return; }
    asegurando = true;
    try {
      // Este dispositivo ya tenia el secreto
      const s = secreto();
      if (s && await iniciar(s)) return;
      // ¿Hay claves de esta cuenta en algun lado?
      const probe = await new window.HavenE2E()._fetchBackupWithState(a.socket).catch(() => ({ status: 'unknown' }));
      if (probe.status === 'none') {
        // La primera vez: las claves se crean aca, con un secreto al azar que no sale de sus dispositivos
        await iniciar(hex(crypto.getRandomValues(new Uint8Array(32))));
      } else if (probe.status === 'present') {
        // Ya tiene claves (de otro dispositivo): se las pide a ese
        esperandoOtro = true;
        await pedirLlave();
        mostrarAvisoLlave();
      }
    } finally { asegurando = false; }
  }

  // ── Pasar el secreto entre los dispositivos de la misma cuenta (cifrado para el que lo pide) ──
  let efimera = null;
  async function pedirLlave() {
    efimera = await crypto.subtle.generateKey(ECDH, true, ['deriveKey']);
    app().socket.emit('puente-llave-pedir', { pub: await crypto.subtle.exportKey('jwk', efimera.publicKey) });
  }
  async function claveCon(mia, suPub, uso) {
    const otra = await crypto.subtle.importKey('jwk', suPub, ECDH, false, []);
    return crypto.subtle.deriveKey({ name: 'ECDH', public: otra }, mia, { name: 'AES-GCM', length: 256 }, false, [uso]);
  }
  async function alPedido(d) {
    const s = secreto();
    if (!listo() || bloqueado || !s || !d || !d.de || !d.pub) return;
    try {
      const mia = await crypto.subtle.generateKey(ECDH, true, ['deriveKey']);
      const k = await claveCon(mia.privateKey, d.pub, 'encrypt');
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(s));
      app().socket.emit('puente-llave-dar', { para: d.de, pub: await crypto.subtle.exportKey('jwk', mia.publicKey), iv: b64(iv), ct: b64(ct) });
    } catch (err) { console.warn('[puente] cifrado: no se pudo pasar la clave:', err); }
  }
  async function alRecibir(d) {
    if (!efimera || !d) return;
    try {
      const k = await claveCon(efimera.privateKey, d.pub, 'decrypt');
      const s = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(d.iv) }, k, unb64(d.ct)));
      if (!/^[0-9a-f]{64}$/.test(s)) return;
      efimera = null;
      if (await iniciar(s)) esperandoOtro = false;
    } catch (err) { console.warn('[puente] cifrado: no se pudo usar la clave recibida:', err); }
  }

  // Sin otro dispositivo abierto: el aviso en la conversacion (y empezar de cero, si ya no hay otro)
  function quitarAvisoLlave() { document.querySelectorAll('.puente-llave-aviso').forEach(n => n.remove()); }
  function mostrarAvisoLlave() {
    const a = app(), msgs = byId('messages');
    const ch = a && chans().find(c => c && c.code === a.currentChannel);
    if (!esperandoOtro || (listo() && !bloqueado) || !msgs || !ch || !ch.is_dm || msgs.querySelector('.puente-llave-aviso')) return;
    const box = el('div', 'puente-llave-aviso', L('🔐 Para ver tus mensajes privados acá, abrí CV Chat un momento en otro celular o compu donde ya lo usás (o entrá con tu contraseña de CV Chat). Se pasan solos.', '🔐 To see your private messages here, open CV Chat for a moment on another phone or computer where you already use it (or sign in with your CV Chat password). They move over on their own.'));
    const cero = el('button', null, L('¿Ya no tenés otro? Empezar de cero en este', "Don't have another one anymore? Start from scratch on this one"));
    cero.type = 'button';
    cero.addEventListener('click', async () => {
      if (!(await cvConfirmar(L('Se crean claves nuevas en este dispositivo. Los mensajes privados cifrados de antes no se van a poder leer más. ¿Seguir?', "New keys will be created on this device. Your earlier encrypted private messages won't be readable anymore. Continue?"), { danger: true }))) return;
      cero.disabled = true;
      try {
        const nuevo = hex(crypto.getRandomValues(new Uint8Array(32)));
        const e = a.e2e || new window.HavenE2E();
        if (!a.e2e) await e._openDB();
        await e.resetKeys(a.socket, nuevo);
        await e.publishKey(a.socket, true).catch(() => {});
        ls.set('haven_sync_key', nuevo);
        esperandoOtro = false;
        await iniciar(nuevo);
      } catch (err) { console.warn('[puente] cifrado: no se pudo empezar de cero:', err); cero.disabled = false; }
    });
    box.appendChild(el('br')); box.appendChild(cero);
    msgs.appendChild(box);
  }

  // ── Los mensajes que esperan a que la otra persona tenga claves ──
  const clave = () => 'puente_pm_espera:' + ((app() && app().user && app().user.id) || '');
  const leerEspera = () => { try { return JSON.parse(ls.get(clave()) || '[]'); } catch { return []; } };
  const guardarEspera = (l) => ls.set(clave(), JSON.stringify(l));
  let captura = null, encolado = false;

  async function socio(ch) {
    const a = app();
    let p = a._getE2EPartnerFor(ch.code);
    if (!p && listo() && ch.dm_target) {
      try { const jwk = await a.e2e.requestPartnerKey(a.socket, ch.dm_target.id); if (jwk) { a._dmPublicKeys[ch.dm_target.id] = jwk; p = a._getE2EPartnerFor(ch.code); } } catch { /* sin clave */ }
    }
    return p;
  }
  async function mandarEsperando() {
    const a = app();
    if (!a || !a.socket || !a.socket.connected || !listo() || bloqueado) return;
    const l = leerEspera();
    if (!l.length) return;
    const quedan = [];
    for (const m of l) {
      const ch = chans().find(c => c && c.code === m.code);
      if (!ch) continue; // ya no esta esa conversacion
      const p = await socio(ch);
      if (!p) { quedan.push(m); continue; }
      try {
        const content = await a._e2eEncryptText(p, m.texto);
        a.socket.emit('send-message', { code: m.code, content, encrypted: true, replyTo: m.reply || null });
      } catch (err) { console.warn('[puente] cifrado: no se pudo mandar uno que esperaba:', err); quedan.push(m); }
    }
    guardarEspera(quedan);
    pintarEspera();
  }
  function pintarEspera() {
    const a = app(), msgs = byId('messages');
    if (!a || !msgs) return;
    msgs.querySelectorAll('.puente-espera').forEach(n => n.remove());
    const ch = chans().find(c => c && c.code === a.currentChannel);
    const mios = leerEspera().filter(m => ch && m.code === ch.code);
    if (!mios.length) return;
    const nombre = (ch.dm_target && ch.dm_target.username) || L('la otra persona', 'the other person');
    const box = el('div', 'puente-espera', L(`⏳ ${nombre} todavía no entró a CV Chat desde que los mensajes privados son cifrados. ${mios.length === 1 ? 'Este mensaje se manda' : 'Estos mensajes se mandan'} cifrado${mios.length === 1 ? '' : 's'} apenas entre (ya le avisamos por email y con una notificación).`, `⏳ ${nombre} hasn't opened CV Chat since private messages became encrypted. ${mios.length === 1 ? 'This message will be sent' : 'These messages will be sent'}, encrypted, as soon as they come in (we already let them know by email and with a notification).`));
    for (const m of mios) {
      const r = el('div', 'pe-msj'); r.appendChild(el('span', null, m.texto));
      const x = el('button', 'pe-x', '×'); x.type = 'button'; x.title = L('No mandarlo', "Don't send it");
      x.addEventListener('click', () => { guardarEspera(leerEspera().filter(z => z.id !== m.id)); pintarEspera(); });
      r.appendChild(x); box.appendChild(r);
    }
    msgs.appendChild(box);
    msgs.scrollTop = msgs.scrollHeight;
  }

  // ── Sin la clave: la contraseña no se pide nunca (quien entra con Discord, el foro o la pagina no la
  // sabe). Cuando el chat necesita el secreto y este dispositivo no lo tiene, o tiene claves viejas
  // (momento 'sin-clave': _cvSinClave, app-platform.js), se pide a los otros dispositivos de la cuenta,
  // como en un dispositivo nuevo, y en los mensajes privados queda el aviso de siempre.
  cvAl('sin-clave', function () {
    bloqueado = true; esperandoOtro = true;
    if (this.socket && this.socket.connected) pedirLlave().catch(() => {});
    setTimeout(mostrarAvisoLlave, 300);
  });

  let t = 0;
  (function enganchar() {
    const a = app();
    if (!a || !a.socket || typeof a._dmSendGateAsk !== 'function' || typeof a._sendMessage !== 'function' || !byId('messages')) { if (++t < 120) setTimeout(enganchar, 1000); return; }
    // Nada sale sin cifrar: sin la clave de la otra persona (o sin las propias todavia), el texto espera
    // (momento '_dmSendGateAsk', cv-base.js, con _cvContestar: { valor: null } es "no se manda"; sin respuesta, lo de Haven)
    cvAl('_dmSendGateAsk', async function (ch) {
      const p = ch && !bloqueado ? await socio(ch) : null;
      if (p) return; // con la clave de la otra persona: lo de Haven
      if (ch && !ch.is_group && captura && captura.code === ch.code && captura.texto) {
        const l = leerEspera();
        l.push({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 8), code: ch.code, texto: captura.texto, reply: captura.reply, t: Date.now() });
        guardarEspera(l);
        encolado = true;
        if (!listo() || bloqueado) asegurar(); else this.socket.emit('puente-pm-espera', { code: ch.code }, () => {});
        setTimeout(pintarEspera, 50);
      } else if (typeof this._showToast === 'function') {
        this._showToast(listo() && !bloqueado ? L('Las fotos y archivos se pueden mandar cuando la otra persona entre a CV Chat (sus mensajes privados son cifrados).', 'Photos and files can be sent once the other person opens CV Chat (their private messages are encrypted).') : L('Un momento: se están preparando tus mensajes cifrados en este dispositivo.', 'One moment: your encrypted messages are being set up on this device.'), 'info');
      }
      return { valor: null };
    });
    // Lo que se manda, por si tiene que esperar (momentos '_sendMessage' y '_sendMessage:listo', cv-base.js)
    let cuadro = null;
    cvAl('_sendMessage', function () {
      const i = byId('message-input');
      cuadro = i;
      captura = { code: this.currentChannel, texto: i ? i.value.trim() : '', reply: this.replyingTo ? this.replyingTo.id : null };
    });
    cvAl('_sendMessage:listo', function () {
      const i = cuadro;
      cuadro = null;
      if (encolado && i) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); if (typeof this._clearReply === 'function') this._clearReply(); }
      encolado = false; captura = null;
    });
    a.socket.on('puente-llave-pedido', alPedido);
    a.socket.on('puente-llave-recibida', alRecibir);
    a.socket.on('connect', () => setTimeout(() => { asegurar(); if (esperandoOtro && (!listo() || bloqueado)) pedirLlave().catch(() => {}); mandarEsperando(); }, 2500));
    // Al cambiar de conversacion: lo que espera y el aviso
    cvAl('cambio', () => { setTimeout(() => { pintarEspera(); quitarAvisoLlave(); mostrarAvisoLlave(); }, 300); });
    new MutationObserver(() => {
      const msgs = byId('messages');
      if (!msgs) return;
      const e = msgs.querySelector('.puente-espera');
      if (leerEspera().length && (!e || e !== msgs.lastElementChild)) { if (e) msgs.appendChild(e); else pintarEspera(); }
    }).observe(byId('messages'), { childList: true });
    // Despues de que el chat intento lo suyo con el cifrado
    setTimeout(asegurar, 6000);
    setInterval(() => { asegurar(); mandarEsperando(); if (esperandoOtro && !listo()) pedirLlave().catch(() => {}); }, 45000);
    setTimeout(mandarEsperando, 9000);
  })();
});
