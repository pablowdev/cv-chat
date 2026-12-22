// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// PC: pagina "Miembros" como la de Discord (solo administradores): arriba de
// los canales, "Miembros" abre una tabla con todos los usuarios, su email (y si
// esta confirmado), desde cuando estan, su @usuario de Discord y la antiguedad de
// esa cuenta, cuantos mensajes escribieron y cuando fue el ultimo, y señales
// (administrador, sin vincular, denuncias...). La invitacion, si entraron con una, va al lado del nombre.
// Arriba, un resumen (nuevos de hoy y de la semana, cuantos confirmaron el email, vincularon Discord
// y escribieron) y filtros rapidos. "Ultima vez": cuando se conecto y desde donde entra (presencia.js);
// debajo de los mensajes, cuantos de Discord pasaron a su cuenta al vincular. Se busca por nombre y se ordena
// tocando las columnas. Tocar a alguien abre su perfil.
// En el celular: pantalla completa con una lista (como la app de Discord), un
// menu para ordenar, y el boton "atras" del telefono la cierra.
cvTemprano('miembros', function () {
  const mobile = () => matchMedia('(max-width: 768px), (pointer: coarse)').matches;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; return n; };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-3.3 0-7 1.7-7 4.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-1.5C16 15.7 12.3 14 9 14Zm8-2a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm.5 2c-.6 0-1.2.1-1.7.2 1.3 1 2.2 2.4 2.2 4.3V20a3 3 0 0 1-.2 1H21a1 1 0 0 0 1-1v-1.2c0-2.6-2.4-4.8-4.5-4.8Z"/></svg>';
  function ago(iso) {
    if (!iso) return '—';
    const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
    const units = [[31536000, 'año', 'años'], [2592000, 'mes', 'meses'], [86400, 'día', 'días'], [3600, 'hora', 'horas'], [60, 'minuto', 'minutos']];
    for (const [sec, one, many] of units) if (s >= sec) { const n = Math.floor(s / sec); return 'hace ' + n + ' ' + (n === 1 ? one : many); }
    return 'recién';
  }
  const fecha = iso => (iso ? new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  // minutos -> "45 min", "3 h 20 min"
  const duracion = (min) => { min = Math.round(min || 0); const h = Math.floor(min / 60), r = min % 60; return h ? h + ' h' + (r ? ' ' + r + ' min' : '') : min + ' min'; };

  let page = null, data = [], sortKey = 'desde', sortDir = -1, term = '', filtro = 'todos';
  const inicioHoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const FILTROS = [
    ['todos', 'Todos', () => true],
    ['hoy', 'Nuevos de hoy', m => m.desde && Date.parse(m.desde) >= inicioHoy()],
    ['sinEmail', 'Sin email confirmado', m => !m.invitado && m.email !== 'confirmado'],
    ['sinDiscord', 'Sin Discord', m => !m.discord && !m.invitado],
    ['nunca', 'No escribieron en CV Chat', m => !m.mensajes],
  ];
  const COLS = [
    ['nombre', 'NOMBRE'], ['correo', 'EMAIL'], ['desde', 'MIEMBRO DESDE'], ['discord', 'DISCORD'],
    ['mensajes', 'MENSAJES'], ['ultimo', 'ÚLTIMO MENSAJE'], ['visto', 'ÚLTIMA VEZ'], ['senales', 'SEÑALES'],
  ];
  const value = (m, k) => k === 'nombre' ? String(m.nombre).toLowerCase() : k === 'discord' ? String((m.discord && m.discord.usuario) || '').toLowerCase() :
    k === 'correo' ? String(m.correo || '').toLowerCase() : k === 'senales' ? signals(m).length : (m[k] ?? '');
  // Cada tipo de etiqueta tiene su color de fondo (Discord, email, admin...); cuando falta, el texto va
  // en rojo sobre ese mismo fondo (" falta"). Siempre en el mismo orden: (email,) Discord, si nunca
  // escribio, 2 pasos, admin, invitado, denuncias
  function signals(m, conDiscord) {
    const out = [];
    // ("En línea" ya va en la columna "Última vez")
    if (conDiscord && m.discord) out.push(['@' + m.discord.usuario, 'discord']);
    else if (!m.discord && !m.invitado) out.push(['Sin Discord', 'discord falta']);
    // Entro hace entre 1 y 7 dias y nunca mando un mensaje en CV Chat: para darle la bienvenida (a
    // todos los que nunca escribieron los muestra el filtro "No escribieron en CV Chat")
    const hace = m.desde ? Date.now() - Date.parse(m.desde) : 0;
    if (!m.invitado && !m.mensajes && hace > 864e5 && hace <= 7 * 864e5) out.push(['Todavía no escribió', 'actividad falta']);
    if (m.dosPasos) out.push(['2 pasos', 'dospasos']);
    if (m.admin) out.push(['Admin', 'admin']);
    if (m.invitado) out.push(['Invitado', 'gris']);
    if (m.denuncias) out.push([m.denuncias + (m.denuncias === 1 ? ' denuncia' : ' denuncias'), 'mal']);
    return out;
  }
  // El email: confirmado, sin confirmar o sin email (los invitados no tienen)
  function emailSenal(m, corto) {
    if (m.invitado) return null;
    if (!m.correo) return ['Sin email', 'email falta'];
    return m.email === 'confirmado' ? [corto ? 'Confirmado' : 'Email confirmado', 'email'] : [corto ? 'Sin confirmar' : 'Email sin confirmar', 'email falta'];
  }
  // Boton para volver a mandarle el mail de confirmacion (solo si tiene email y no lo confirmo)
  function botonReenviar(m) {
    if (m.invitado || !m.correo || m.email === 'confirmado') return null;
    const b = el('button', 'pm-reenviar', 'Reenviar mail');
    b.type = 'button';
    b.title = 'Volver a mandarle el mail para confirmar su email';
    b.addEventListener('click', (e) => {
      e.stopPropagation(); // la fila abre el perfil
      if (b.disabled) return;
      b.disabled = true; b.textContent = 'Mandando…';
      fetch('/puente/api/miembros/reenviar', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: m.id }) })
        .then(r => r.json().catch(() => ({}))).then(d => {
          if (d && d.confirmado) { m.email = 'confirmado'; b.textContent = 'Ya lo confirmó'; return; }
          if (d && d.ok) { b.textContent = 'Mail enviado ✓'; b.classList.add('listo'); return; }
          b.textContent = (d && d.error) || 'No se pudo mandar'; b.classList.add('error'); b.title = b.textContent;
          setTimeout(() => { if (b.isConnected) { b.disabled = false; b.textContent = 'Reenviar mail'; b.classList.remove('error'); } }, 6000);
        }).catch(() => { b.disabled = false; b.textContent = 'Sin conexión, probá de nuevo'; });
    });
    return b;
  }

  let pushed = false;
  function close(fromBack) {
    if (!page) return;
    page.remove(); page = null; document.removeEventListener('keydown', onKey, true);
    if (pushed) { pushed = false; if (fromBack !== true && history.state && history.state.puenteMiembros) history.back(); }
  }
  addEventListener('popstate', () => { if (page && pushed) { pushed = false; close(true); } });
  // Escape cierra la pagina (si hay un perfil abierto, primero ese, como siempre)
  function onKey(e) {
    if (e.key !== 'Escape' || !page) return;
    const pop = [...document.querySelectorAll('.profile-popup, .user-profile-popup')].some(p => p.isConnected && getComputedStyle(p).display !== 'none' && p.getClientRects().length);
    e.stopPropagation();
    if (pop) { try { window.app._closeProfilePopup(); } catch { /* nada */ } return; }
    close();
  }

  // Resumen: nuevos de hoy y de la semana, y que parte confirmo el email, vinculo Discord y escribio
  function resumen() {
    const box = page && page.querySelector('.pm-resumen');
    if (!box || !data.length) return;
    const hoy = inicioHoy(), semana = Date.now() - 7 * 864e5;
    const personas = data.filter(m => !m.invitado);
    const n = personas.length || 1;
    const pct = (x) => Math.round((x / n) * 100) + '%';
    const datos = [
      [data.filter(m => m.desde && Date.parse(m.desde) >= hoy).length, 'nuevos hoy'],
      [data.filter(m => m.desde && Date.parse(m.desde) >= semana).length, 'en los últimos 7 días'],
      [pct(personas.filter(m => m.email === 'confirmado').length), 'confirmaron el email'],
      [pct(personas.filter(m => m.discord).length), 'vincularon Discord'],
      [pct(personas.filter(m => m.mensajes > 0).length), 'escribieron en CV Chat'],
      [data.filter(m => m.enLinea).length, 'en línea ahora'],
    ];
    box.textContent = '';
    for (const [num, label] of datos) { const d = el('div', 'pm-dato'); d.append(el('div', 'pm-dato-n', String(num)), el('div', 'pm-dato-l', label)); box.appendChild(d); }
  }

  // De donde se conecta (geo.js, aproximado por la IP): "Argentina · Rosario" (el pais primero: si no entra, se corta la ciudad)
  const lugarTxt = (m) => (m.lugar ? [nombrePais(m.lugar.pais), String(m.lugar.ciudad || '').replace(/\s*\(.*\)\s*$/, '')].filter(Boolean).join(' · ') : '');
  // Si esa conexion es por una VPN (geo.js), al lado del lugar va un aviso: quizas no es donde esta. Al tocarlo (o con el
  // mouse encima) lo explica, con el lugar de la ultima vez que entro sin VPN
  const avisoVpn = (m) => {
    const l = m.lugar;
    if (!l || !l.vpn) return null;
    const donde = (x) => [String(x.ciudad || '').replace(/\s*\(.*\)\s*$/, ''), nombrePais(x.pais)].filter(Boolean).join(', ');
    const texto = (l.vpn === 'vpn' ? 'Entra por una VPN' : 'Entra por una red de servidores, como las de las VPN') + ': quizás no es su ubicación real.' +
      (l.sinVpn ? ' La última vez sin VPN: ' + donde(l.sinVpn) + (l.sinVpn.visto ? ' (' + ago(new Date(l.sinVpn.visto).toISOString()) + ')' : '') + '.' : '');
    const b = el('button', 'pm-vpn', '⚠️ ' + (l.vpn === 'vpn' ? 'VPN' : '¿VPN?'));
    b.type = 'button'; b.title = texto; b.setAttribute('aria-label', texto);
    b.addEventListener('click', (e) => { e.stopPropagation(); window.app?._showToast(texto, 'info', null, 7000); });
    return b;
  };
  function renderRows() {
    const body = page.querySelector('.pm-filas');
    body.textContent = '';
    const q = term.trim().toLowerCase();
    const pasa = (FILTROS.find(x => x[0] === filtro) || FILTROS[0])[2];
    const list = data.filter(m => pasa(m) && (!q || String(m.nombre).toLowerCase().includes(q) || String(m.usuario).toLowerCase().includes(q) ||
      String(m.correo || '').toLowerCase().includes(q) || (m.discord && String(m.discord.usuario || '').toLowerCase().includes(q))));
    resumen();
    page.querySelectorAll('.pm-filtro').forEach(b => b.classList.toggle('actual', b.dataset.f === filtro));
    list.sort((a, b) => { const x = value(a, sortKey), y = value(b, sortKey); return (x > y ? 1 : x < y ? -1 : 0) * sortDir; });
    page.querySelector('.pm-total').textContent = list.length === data.length ? data.length + ' miembros' : list.length + ' de ' + data.length;
    page.querySelectorAll('.pm-th').forEach(th => {
      th.classList.toggle('actual', th.dataset.k === sortKey);
      th.dataset.dir = th.dataset.k === sortKey ? (sortDir > 0 ? '▲' : '▼') : '';
    });
    if (mobile()) { renderList(body, list); if (!list.length) body.appendChild(el('div', 'pm-sin', 'No hay nadie así.')); return; }
    for (const m of list) {
      const tr = el('div', 'pm-fila');
      const who = el('div', 'pm-c pm-nombre');
      const av = el('div', 'pm-avatar');
      if (m.avatar) { const img = el('img'); img.src = m.avatar; img.alt = ''; img.loading = 'lazy'; av.appendChild(img); }
      else av.textContent = String(m.nombre).charAt(0).toUpperCase();
      if (m.enLinea) av.appendChild(el('span', 'pm-punto'));
      const names = el('div', 'pm-nombres');
      const n2 = el('div', 'pm-n2', m.usuario);
      if (m.invitacion) n2.appendChild(el('span', 'pm-chip pm-invitacion', m.invitacion));
      names.append(el('div', 'pm-n1', m.nombre), n2);
      who.append(av, names);
      // Email: la direccion y la etiqueta (confirmado o no)
      const mail = el('div', 'pm-c pm-dos');
      if (m.correo) { const dir = el('div', 'pm-n1 pm-correo', m.correo); dir.title = m.correo; mail.appendChild(dir); }
      const es = emailSenal(m, true);
      if (es) mail.appendChild(el('span', 'pm-senal ' + es[1], es[0]));
      else mail.appendChild(el('span', 'pm-vacio', '—'));
      const rb = botonReenviar(m);
      if (rb) mail.appendChild(rb);
      const since = el('div', 'pm-c pm-dos'); since.appendChild(el('div', 'pm-n1 pm-correo', ago(m.desde))); since.title = fecha(m.desde);
      // y de donde llego (origenes.js)
      if (m.lugar) { const lu = el('div', 'pm-n2', '📍 ' + lugarTxt(m)); lu.style.cssText = 'white-space: normal; overflow: visible; text-overflow: clip; overflow-wrap: anywhere;'; const av2 = avisoVpn(m); if (av2) lu.append(' ', av2); since.appendChild(lu); since.title += ' · ' + [m.lugar.ciudad, m.lugar.provincia, nombrePais(m.lugar.pais)].filter(Boolean).join(', ') + ' (aproximado)'; }
      if (m.origen) { since.appendChild(el('div', 'pm-n2', 'llegó desde ' + m.origen.fuente + (m.origen.estimado ? ' (estimado)' : ''))); since.title += ' · llegó desde ' + m.origen.fuente + (m.origen.detalle ? ' (' + m.origen.detalle + ')' : ''); }
      // Discord: el @usuario y la antiguedad de esa cuenta
      const dc = el('div', 'pm-c pm-dos');
      if (m.discord) {
        dc.appendChild(el('div', 'pm-n1 pm-correo', '@' + m.discord.usuario));
        if (m.discord.desde) dc.appendChild(el('div', 'pm-n2', 'cuenta de ' + ago(m.discord.desde)));
        dc.title = '@' + m.discord.usuario + (m.discord.desde ? ' · cuenta creada el ' + fecha(m.discord.desde) : '');
      } else dc.appendChild(el('span', 'pm-vacio', '—'));
      // Mensajes en CV Chat y, debajo, los de Discord que pasaron a su cuenta
      const msgs = el('div', 'pm-c pm-num pm-dos');
      msgs.appendChild(el('div', 'pm-n1 pm-correo', m.mensajes.toLocaleString('es-AR')));
      if (m.recuperados) msgs.appendChild(el('div', 'pm-n2', '+' + m.recuperados.toLocaleString('es-AR') + ' de Discord'));
      const last = el('div', 'pm-c', ago(m.ultimo)); last.title = fecha(m.ultimo);
      // Ultima vez conectado y desde donde entra
      const seen = el('div', 'pm-c pm-dos');
      seen.appendChild(el('div', 'pm-n1 pm-correo' + (m.enLinea ? ' pm-ok-txt' : ''), m.enLinea ? 'En línea' : m.visto ? ago(m.visto) : '—'));
      if (m.entraDesde) seen.appendChild(el('div', 'pm-n2', m.entraDesde));
      if (m.minutos7) seen.appendChild(el('div', 'pm-n2', 'Usó ' + duracion(m.minutos7) + ' en 7 días'));
      seen.title = (m.visto && !m.enLinea ? fecha(m.visto) : '') + (m.usa && m.usa.length ? (m.visto && !m.enLinea ? ' · ' : '') + 'Usó: ' + m.usa.join(', ') : '');
      const sig = el('div', 'pm-c pm-roles');
      for (const [label, kind] of signals(m)) sig.appendChild(el('span', 'pm-senal ' + kind, label));
      tr.append(who, mail, since, dc, msgs, last, seen, sig);
      tr.addEventListener('click', () => {
        const app = window.app;
        if (!app || !app.socket) return;
        app._isHoverPopup = false; app._hoverTarget = null; app._profilePopupAnchor = av;
        app.socket.emit('get-user-profile', { userId: m.id });
      });
      body.appendChild(tr);
    }
    if (!list.length) body.appendChild(el('div', 'pm-sin', 'No hay nadie con ese nombre.'));
  }

  // Lista del celular: foto, nombre, @usuario, una linea con los datos y las señales
  function avatarOf(m) {
    const av = el('div', 'pm-avatar');
    if (m.avatar) { const img = el('img'); img.src = m.avatar; img.alt = ''; img.loading = 'lazy'; av.appendChild(img); }
    else av.textContent = String(m.nombre).charAt(0).toUpperCase();
    if (m.enLinea) av.appendChild(el('span', 'pm-punto'));
    return av;
  }
  function renderList(body, list) {
    for (const m of list) {
      const row = el('div', 'pm-item');
      const av = avatarOf(m);
      const info = el('div', 'pm-item-info');
      const names = el('div', 'pm-item-nombres');
      names.append(el('span', 'pm-n1', m.nombre), el('span', 'pm-n2', m.usuario));
      // Dos lineas: lo que hace en CV Chat, y desde donde entra y de donde llego
      const bits = ['Desde ' + ago(m.desde).replace(/^hace /, 'hace '), m.mensajes.toLocaleString('es-AR') + (m.mensajes === 1 ? ' mensaje' : ' mensajes')];
      if (m.recuperados) bits[1] += ' (+' + m.recuperados.toLocaleString('es-AR') + ' de Discord)';
      if (m.ultimo) bits.push('último ' + ago(m.ultimo));
      if (m.minutos7) bits.push('usó ' + duracion(m.minutos7) + ' en 7 días');
      const bits2 = [m.enLinea ? 'En línea' : m.visto ? 'Conectado ' + ago(m.visto) : 'Sin conexiones registradas'];
      if (m.entraDesde) bits2.push(m.entraDesde);
      const meta2 = el('div', 'pm-item-meta', bits2.join(' · '));
      if (m.lugar) { meta2.append(' · 📍 ' + lugarTxt(m)); const vpn = avisoVpn(m); if (vpn) meta2.append(' ', vpn); }
      if (m.origen) meta2.append(' · llegó desde ' + m.origen.fuente);
      const meta = el('div', 'pm-item-meta', bits.join(' · '));
      const correo = m.correo ? el('div', 'pm-item-meta pm-correo', m.correo) : null;
      const chips = el('div', 'pm-roles');
      const es = emailSenal(m);
      if (es) chips.appendChild(el('span', 'pm-senal ' + es[1], es[0]));
      for (const [label, kind] of signals(m, true)) chips.appendChild(el('span', 'pm-senal ' + kind, label));
      if (m.invitacion) chips.appendChild(el('span', 'pm-chip pm-invitacion', m.invitacion));
      const rb = botonReenviar(m);
      if (rb) chips.appendChild(rb);
      info.append(names, meta, meta2);
      if (correo) info.appendChild(correo);
      if (chips.childNodes.length) info.appendChild(chips);
      row.append(av, info);
      row.addEventListener('click', () => {
        const app = window.app;
        if (!app || !app.socket) return;
        app._isHoverPopup = false; app._hoverTarget = null; app._profilePopupAnchor = av;
        app.socket.emit('get-user-profile', { userId: m.id });
      });
      body.appendChild(row);
    }
  }

  // ── Pestaña "Estadisticas" (estadisticas.js): solo administradores, en la misma pagina ──
  let rangoEst = '4s', vista = 'miembros';
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const fmt = n => Number(n || 0).toLocaleString('es-AR');
  function etiqueta(e, paso) {
    if (paso === 'mes') { const [, m] = e.split('-'); return MESES[Number(m) - 1]; }
    const [, m, d] = e.split('-'); return Number(d) + '/' + Number(m);
  }
  function variacion(act, ant) {
    // (sin nada en el periodo anterior, por ejemplo antes de que existiera, no hay con que comparar)
    if (!ant) return act ? ['sin datos de antes', ''] : ['', ''];
    const p = Math.round(((act - ant) / ant) * 100);
    return [(p > 0 ? '↑ +' : p < 0 ? '↓ ' : '') + p + '%', p > 0 ? 'sube' : p < 0 ? 'baja' : ''];
  }
  // Barras en SVG; con dos series quedan apiladas (la primera abajo)
  function barras(series, etiquetas, paso, colores) {
    const W = 640, H = 200, izq = 34, abajo = 22, arriba = 8;
    const n = etiquetas.length, tot = etiquetas.map((_, i) => series.reduce((s, v) => s + (v[i] || 0), 0));
    const max = Math.max(1, ...tot);
    const ancho = (W - izq) / n, barra = Math.max(2, ancho * 0.62);
    const y = v => H - abajo - ((H - abajo - arriba) * v) / max;
    let svg = `<svg viewBox="0 0 ${W} ${H}" class="pe-svg" role="img">`;
    for (const f of [0, 0.5, 1]) {
      const v = Math.round(max * f), yy = y(v);
      svg += `<line x1="${izq}" x2="${W}" y1="${yy}" y2="${yy}" class="pe-guia"/><text x="${izq - 6}" y="${yy + 4}" class="pe-eje" text-anchor="end">${fmt(v)}</text>`;
    }
    const cada = Math.ceil(n / 12);
    etiquetas.forEach((e, i) => {
      const x = izq + i * ancho + (ancho - barra) / 2;
      let base = 0;
      series.forEach((s, k) => {
        const v = s[i] || 0; if (!v) return;
        const y1 = y(base + v), y0 = y(base);
        svg += `<rect x="${x}" y="${y1}" width="${barra}" height="${Math.max(1, y0 - y1)}" rx="2" fill="${colores[k]}"><title>${etiqueta(e, paso)}: ${fmt(v)}</title></rect>`;
        base += v;
      });
      if (i % cada === 0) svg += `<text x="${x + barra / 2}" y="${H - 6}" class="pe-eje" text-anchor="middle">${etiqueta(e, paso)}</text>`;
    });
    return svg + '</svg>';
  }
  // Grafico de linea estilo X Analytics (SVG con gradiente, guia vertical y tooltip interactivo al pasar el mouse o el dedo)
  let modoRegLinea = 'nuevos';
  try { modoRegLinea = localStorage.getItem('puente_pe_reg_modo') || 'nuevos'; } catch { /* sin almacenamiento */ }
  const DIAS_SEM = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  function etiquetaLarga(e, paso) {
    if (paso === 'mes') { const [a, m] = e.split('-'); const ms = MESES[Number(m) - 1] || m; return ms.charAt(0).toUpperCase() + ms.slice(1) + ' ' + a; }
    const [a, m, d] = e.split('-').map(Number);
    const ms = MESES[m - 1] || String(m);
    if (paso === 'semana') return 'Semana del ' + d + ' ' + ms;
    const dt = new Date(Date.UTC(a, m - 1, d));
    return DIAS_SEM[dt.getUTCDay()] + ' ' + d + ' ' + ms;
  }
  function graficoLineaX(valores, etiquetas, paso, opts) {
    const W = 680, H = 228, izq = 44, der = 14, arriba = 16, abajo = 28;
    const n = etiquetas.length;
    const color = (opts && opts.color) || '#1d9bf0';
    const uid = 'pe-lg-' + Math.random().toString(36).slice(2, 8);
    const minRaw = Math.min(...valores), maxRaw = Math.max(...valores);
    let minY = 0, maxY = Math.max(4, maxRaw);
    if (opts && opts.zoom) {
      const span = Math.max(1, maxRaw - minRaw);
      minY = Math.max(0, Math.floor(minRaw - span * 0.15));
      maxY = Math.ceil(maxRaw + span * 0.12);
      if (maxY <= minY) maxY = minY + 4;
    } else if (maxRaw > 4) {
      const step = Math.pow(10, Math.floor(Math.log10(maxRaw / 3)));
      const nice = [1, 2, 2.5, 5, 10].find(m => m * step * 3 >= maxRaw) || 10;
      maxY = Math.ceil(nice * step * 3);
    }
    const plotW = W - izq - der, plotH = H - arriba - abajo;
    const xOf = i => n <= 1 ? izq + plotW / 2 : izq + (i / (n - 1)) * plotW;
    const yOf = v => arriba + plotH - ((v - minY) / Math.max(1, maxY - minY)) * plotH;
    const pts = valores.map((v, i) => [xOf(i), yOf(v), v]);
    const pathD = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const areaD = pathD + ' L' + pts[n - 1][0].toFixed(1) + ' ' + (H - abajo) + ' L' + pts[0][0].toFixed(1) + ' ' + (H - abajo) + ' Z';
    let svg = `<svg viewBox="0 0 ${W} ${H}" class="pe-svg pe-linea-svg" role="img" aria-label="Gráfico de registros de usuarios">`;
    svg += `<defs><linearGradient id="${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity="0.26"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`;
    for (let k = 0; k <= 3; k++) {
      const v = Math.round(minY + ((maxY - minY) * k) / 3), yy = yOf(v);
      svg += `<line x1="${izq}" x2="${W - der}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" class="${k === 0 ? 'pe-guia' : 'pe-linea-guia'}"/>`;
      svg += `<text x="${izq - 8}" y="${(yy + 4).toFixed(1)}" class="pe-eje" text-anchor="end">${fmt(v)}</text>`;
    }
    const cada = Math.max(1, Math.ceil(n / 7));
    etiquetas.forEach((e, i) => {
      if (i % cada === 0 || i === n - 1) {
        if (i === n - 1 && n > 2 && (i % cada) < cada * 0.45 && (i % cada) !== 0) return;
        const anc = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
        svg += `<text x="${xOf(i).toFixed(1)}" y="${H - 7}" class="pe-eje" text-anchor="${anc}">${etiqueta(e, paso)}</text>`;
      }
    });
    svg += `<path d="${areaD}" fill="url(#${uid})"/>`;
    svg += `<path d="${pathD}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="pe-linea-trazo"/>`;
    if (n <= 14) {
      for (const p of pts) svg += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.2" fill="${color}" stroke="#1e1e22" stroke-width="1.5"/>`;
    }
    svg += `<line x1="0" x2="0" y1="${arriba}" y2="${H - abajo}" class="pe-linea-cursor" style="display:none"/>`;
    svg += `<circle cx="0" cy="0" r="8" fill="${color}" fill-opacity="0.22" class="pe-linea-halo" style="display:none"/>`;
    svg += `<circle cx="0" cy="0" r="4.5" fill="${color}" stroke="#ffffff" stroke-width="2" class="pe-linea-punto" style="display:none"/>`;
    svg += '</svg>';
    const wrap = el('div', 'pe-linea-wrap');
    wrap.innerHTML = svg;
    const tip = el('div', 'pe-linea-tip');
    tip.hidden = true;
    wrap.appendChild(tip);
    const svgEl = wrap.querySelector('svg');
    const cursor = svgEl.querySelector('.pe-linea-cursor');
    const halo = svgEl.querySelector('.pe-linea-halo');
    const punto = svgEl.querySelector('.pe-linea-punto');
    const mostrar = (clientX) => {
      const r = svgEl.getBoundingClientRect();
      if (!r.width) return;
      const sx = ((clientX - r.left) / r.width) * W;
      const frac = Math.max(0, Math.min(1, (sx - izq) / Math.max(1, plotW)));
      const idx = n <= 1 ? 0 : Math.round(frac * (n - 1));
      const [px, py, val] = pts[idx];
      cursor.setAttribute('x1', px.toFixed(1)); cursor.setAttribute('x2', px.toFixed(1)); cursor.style.display = '';
      halo.setAttribute('cx', px.toFixed(1)); halo.setAttribute('cy', py.toFixed(1)); halo.style.display = '';
      punto.setAttribute('cx', px.toFixed(1)); punto.setAttribute('cy', py.toFixed(1)); punto.style.display = '';
      tip.textContent = '';
      tip.append(el('div', 'pe-linea-tip-f', etiquetaLarga(etiquetas[idx], paso)), el('div', 'pe-linea-tip-v', opts && opts.textoTip ? opts.textoTip(idx, val) : fmt(val)));
      tip.hidden = false;
      const leftPct = (px / W) * 100;
      const topPct = Math.max(6, (py / H) * 100 - 8);
      tip.style.left = leftPct + '%';
      tip.style.top = topPct + '%';
      tip.classList.toggle('izq', leftPct > 68);
      tip.classList.toggle('der', leftPct < 24);
    };
    const ocultar = () => { cursor.style.display = 'none'; halo.style.display = 'none'; punto.style.display = 'none'; tip.hidden = true; };
    svgEl.addEventListener('pointermove', e => mostrar(e.clientX));
    svgEl.addEventListener('pointerdown', e => mostrar(e.clientX));
    wrap.addEventListener('pointerleave', ocultar);
    return wrap;
  }
  function tarjetaRegistrosLinea(d) {
    const c = el('div', 'pe-caja pe-ancha pe-linea-caja');
    const nuevos = (d.serie && d.serie.nuevos) || [];
    const tieneAcum = Array.isArray(d.serie && d.serie.acumulado) && d.serie.acumulado.length === nuevos.length;
    const acumulado = tieneAcum ? d.serie.acumulado : null;
    if (!tieneAcum && modoRegLinea === 'acumulado') modoRegLinea = 'nuevos';
    const pasoLbl = d.paso === 'dia' ? 'Por día' : d.paso === 'semana' ? 'Por semana' : 'Por mes';
    const cab = el('div', 'pe-linea-cab');
    const izq = el('div', 'pe-linea-izq');
    izq.appendChild(el('div', 'pe-titulo', 'Registros de usuarios'));
    const kpi = el('div', 'pe-linea-kpi');
    const meta = el('div', 'pe-linea-meta');
    izq.append(kpi, meta);
    const modoBox = el('div', 'pe-linea-modo');
    const bNuevos = el('button', 'pe-linea-btn', pasoLbl); bNuevos.type = 'button';
    const bAcum = el('button', 'pe-linea-btn', 'Acumulado'); bAcum.type = 'button';
    if (tieneAcum) modoBox.append(bNuevos, bAcum);
    cab.append(izq, modoBox);
    const cuerpo = el('div');
    c.append(cab, cuerpo);
    const [act, ant] = (d.totales && d.totales.nuevos) || [0, 0];
    const pintar = () => {
      bNuevos.classList.toggle('actual', modoRegLinea === 'nuevos');
      bAcum.classList.toggle('actual', modoRegLinea === 'acumulado');
      kpi.textContent = ''; meta.textContent = ''; cuerpo.textContent = '';
      if (modoRegLinea === 'acumulado' && acumulado && acumulado.length) {
        const ult = acumulado[acumulado.length - 1];
        const base = typeof d.baseAcumulado === 'number' ? d.baseAcumulado : Math.max(0, ult - act);
        kpi.appendChild(el('span', 'pe-linea-num', fmt(ult)));
        if (act > 0) {
          const pctC = base > 0 ? ' (+' + Math.round((act / base) * 100) + '%)' : '';
          kpi.appendChild(el('span', 'pe-var sube', '↑ +' + fmt(act) + pctC));
        }
        meta.textContent = 'Total de cuentas registradas · De ' + fmt(base) + ' a ' + fmt(ult) + ' en este período';
        cuerpo.appendChild(graficoLineaX(acumulado, d.etiquetas, d.paso, {
          color: '#1d9bf0', zoom: true,
          textoTip: (i, v) => fmt(v) + ' miembros' + (nuevos[i] ? ' (+' + fmt(nuevos[i]) + ')' : ''),
        }));
      } else {
        kpi.appendChild(el('span', 'pe-linea-num', fmt(act)));
        const [txt, cls] = variacion(act, ant);
        if (txt) {
          const v = el('span', 'pe-var ' + cls, txt);
          v.title = ant ? 'Comparado con el período anterior del mismo largo' : 'En el período anterior no hubo datos para comparar';
          kpi.appendChild(v);
        }
        const n = Math.max(1, nuevos.length);
        const prom = (act / n).toFixed(1).replace('.', ',');
        const pico = nuevos.length ? Math.max(...nuevos) : 0;
        const unidad = d.paso === 'dia' ? 'día' : d.paso === 'semana' ? 'semana' : 'mes';
        meta.textContent = 'Promedio: ' + prom + ' por ' + unidad + ' · Pico: ' + fmt(pico);
        cuerpo.appendChild(graficoLineaX(nuevos, d.etiquetas, d.paso, {
          color: '#1d9bf0', zoom: false,
          textoTip: (_i, v) => fmt(v) + (v === 1 ? ' registro' : ' registros'),
        }));
      }
    };
    bNuevos.addEventListener('click', () => { modoRegLinea = 'nuevos'; try { localStorage.setItem('puente_pe_reg_modo', 'nuevos'); } catch {} pintar(); });
    bAcum.addEventListener('click', () => { modoRegLinea = 'acumulado'; try { localStorage.setItem('puente_pe_reg_modo', 'acumulado'); } catch {} pintar(); });
    pintar();
    return c;
  }
  function tarjeta(titulo, cuerpo, extra) {
    const c = el('div', 'pe-caja' + (extra ? ' ' + extra : ''));
    c.appendChild(el('div', 'pe-titulo', titulo));
    if (typeof cuerpo === 'string') { const d = el('div'); d.innerHTML = cuerpo; c.appendChild(d); } else if (cuerpo) c.appendChild(cuerpo);
    return c;
  }
  function filaBarra(nombre, valor, total, texto) {
    const f = el('div', 'pe-fila');
    const top = el('div', 'pe-fila-top'); top.append(el('span', 'pe-fila-n', nombre), el('span', 'pe-fila-v', texto || fmt(valor)));
    const fondo = el('div', 'pe-fila-fondo'); const llena = el('div', 'pe-fila-llena'); llena.style.width = (total ? Math.max(1, (valor / total) * 100) : 0) + '%';
    fondo.appendChild(llena); f.append(top, fondo); return f;
  }
  // ── El resumen escrito, arriba de todo: lo principal del periodo en pocas frases (con reglas fijas) ──
  const PERIODO = { '7d': 'los últimos 7 días', '4s': 'las últimas 4 semanas', '3m': 'los últimos 3 meses', '1a': 'el último año' };
  // una frase con partes en negrita: ['texto ', ['b', 'numero'], ' mas texto']
  function frase(partes) {
    const li = el('li');
    for (const p of partes) { if (Array.isArray(p)) li.appendChild(el('b', '', p[1])); else li.appendChild(document.createTextNode(p)); }
    return li;
  }
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const cambio = (act, ant) => { if (!ant) return ''; const p = Math.round(((act - ant) / ant) * 100); return p > 4 ? ' (' + p + '% más que en el período anterior)' : p < -4 ? ' (' + Math.abs(p) + '% menos que en el período anterior)' : ' (casi igual que en el período anterior)'; };
  function resumenEscrito(d, o) {
    const T = d.totales, out = [];
    const per = PERIODO[d.rango] || 'este período';
    // Llegadas y de donde
    const [nv, nvAnt] = T.nuevos;
    const p1 = ['En ' + per + ' llegaron ', ['b', fmt(nv)], nv === 1 ? ' persona nueva' : ' personas nuevas', cambio(nv, nvAnt)];
    if (o && o.fuentes) {
      const top = o.fuentes.filter(f => f.fuente !== 'Sin dato' && f.cuentas > 0).slice(0, 2);
      if (top.length) { p1.push('; la mayoría desde ', ['b', top[0].fuente], ' (' + fmt(top[0].cuentas) + ')'); if (top[1]) p1.push(' y después ', ['b', top[1].fuente], ' (' + fmt(top[1].cuentas) + ')'); }
    }
    out.push(frase(p1.concat('.')));
    // Embudo
    const E = Object.fromEntries(d.embudo || []);
    const base = E['Se registraron'] || 0;
    if (base) out.push(frase(['De ellas, el ', ['b', pct(E['Escribieron en CV Chat'], base) + '%'], ' escribió en CV Chat y el ', ['b', pct(E['Volvieron otro día'], base) + '%'], ' volvió otro día.']));
    // Activos y tiempo
    const t = d.tiempo;
    const p3 = ['Entraron ', ['b', fmt(T.activos[0])], ' personas'];
    if (t && t.minutos[0]) {
      p3.push('; cada una pasó en promedio ', ['b', duracion(t.porDia[0])], ' por día que entró');
      if (t.porDia[1]) { const c = Math.round(((t.porDia[0] - t.porDia[1]) / t.porDia[1]) * 100); if (Math.abs(c) > 4) p3.push(' (' + (c > 0 ? c + '% más' : Math.abs(c) + '% menos') + ' que antes)'); }
      const sec = (t.secciones || []).filter(s => s.nombre !== 'Panel de administradores').slice(0, 3).map(s => s.nombre);
      if (sec.length) p3.push(', sobre todo en ', ['b', sec.join(', ').replace(/, ([^,]*)$/, ' y $1')]);
    }
    out.push(frase(p3.concat('.')));
    // Mensajes y la mudanza
    const cv = T.cv[0], dc = T.dc[0];
    if (cv + dc) out.push(frase(['Se escribieron ', ['b', fmt(cv + dc)], ' mensajes en los canales', cambio(cv + dc, T.cv[1] + T.dc[1]), '; el ', ['b', pct(cv, cv + dc) + '%'], ' desde CV Chat. Mensajes privados: ' + fmt(T.dm[0]) + '.']));
    // Canales: el mas activo, y lo que mas subio y bajo (con algo de movimiento)
    if (d.canales && d.canales.length) {
      const p5 = ['El canal más activo fue ', ['b', '#' + d.canales[0].nombre], ' (' + fmt(d.canales[0].n) + ' mensajes)'];
      const mov = d.canales.filter(c => c.ant >= 20).map(c => ({ c, v: Math.round(((c.n - c.ant) / c.ant) * 100) }));
      const sube = mov.filter(x => x.v >= 20).sort((a, b) => b.v - a.v)[0], baja = mov.filter(x => x.v <= -20).sort((a, b) => a.v - b.v)[0];
      if (sube) p5.push('; el que más creció, ', ['b', '#' + sube.c.nombre], ' (+' + sube.v + '%)');
      if (baja) p5.push('; el que más bajó, ', ['b', '#' + baja.c.nombre], ' (' + baja.v + '%)');
      out.push(frase(p5.concat('.')));
    }
    // El momento de mas actividad
    let mx = 0, dia = 0, hora = 0;
    (d.calor || []).forEach((f, i) => f.forEach((v, h) => { if (v > mx) { mx = v; dia = i; hora = h; } }));
    if (mx) out.push(frase(['El momento de más actividad: los ', ['b', ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'][dia] + ' a las ' + hora + ' h'], '.']));
    // Juegos y Marketplace
    out.push(frase(['Se jugaron ', ['b', fmt(T.partidas[0])], ' partidas', cambio(T.partidas[0], T.partidas[1]), ' y se publicaron ', ['b', fmt(T.publicaciones[0])], ' cosas en el Marketplace.']));
    // Retencion: el grupo mas reciente que ya tiene su semana siguiente
    const ret = (d.retencion || []).filter(r => r.semanas.length).slice(-1)[0];
    if (ret) out.push(frase(['De los que llegaron la semana del ' + etiqueta(ret.semana, 'dia') + ', el ', ['b', ret.semanas[0] + '%'], ' volvió a entrar la semana siguiente.']));
    // Dispositivo
    const dis = Object.entries(d.dispositivos || {}).sort((a, b) => b[1] - a[1])[0];
    if (dis && d.personasDispositivo) out.push(frase(['El dispositivo más usado: ', ['b', dis[0]], ' (' + pct(dis[1], d.personasDispositivo) + '% de quienes entraron).']));
    const ul = el('ul', 'pe-resumen');
    out.forEach(li => ul.appendChild(li));
    const c = tarjeta('Resumen', ul, 'pe-ancha pe-resumen-caja');
    if (t && t.desde && t.desde > d.desde) c.appendChild(el('div', 'pe-nota', 'El tiempo de uso se mide desde el ' + etiqueta(t.desde, 'dia') + '.'));
    return c;
  }
  // ── Tiempo de uso (uso.js) ──
  function tarjetaTiempo(d) {
    const t = d.tiempo, box = el('div');
    if (!t || !t.minutos[0]) { box.appendChild(el('div', 'pe-nota', 'Todavía no hay datos: se empezó a medir hace poco. Cuenta solo el tiempo con CV Chat a la vista y en uso.')); return tarjeta('Tiempo de uso', box); }
    const datos = el('div', 'pe-totales');
    const dato = (l, v, act, ant) => {
      const c = el('div', 'pe-total'); c.appendChild(el('div', 'pe-total-l', l));
      const f = el('div', 'pe-total-fila'); f.appendChild(el('span', 'pe-total-n', v));
      if (ant) { const [txt, cls] = variacion(act, ant); if (txt) f.appendChild(el('span', 'pe-var ' + cls, txt)); }
      c.appendChild(f); datos.appendChild(c);
    };
    dato('En total', duracion(t.minutos[0]), t.minutos[0], t.minutos[1]);
    dato('Por persona, por día', duracion(t.porDia[0]), t.porDia[0], t.porDia[1]);
    dato('Visitas', fmt(t.visitas[0]), t.visitas[0], t.visitas[1]);
    dato('Cada visita, en promedio', duracion(t.porVisita[0]), t.porVisita[0], t.porVisita[1]);
    box.appendChild(datos);
    const maxS = Math.max(1, ...t.secciones.map(s => s.minutos));
    for (const s of t.secciones.slice(0, 10)) box.appendChild(filaBarra(s.nombre, s.minutos, maxS, duracion(s.minutos) + ' · ' + pct(s.minutos, t.minutos[0]) + '%'));
    box.appendChild(el('div', 'pe-nota', 'Solo el tiempo con CV Chat a la vista y en uso (sin tocar nada por 2 minutos, deja de contar). Una visita nueva es volver después de 30 minutos.'));
    return tarjeta('Tiempo de uso', box, 'pe-ancha');
  }
  // ── Retencion: de cada semana de llegada, que parte volvio en las semanas siguientes ──
  function tarjetaRetencion(d) {
    const box = el('div', 'pe-ret');
    const filas = d.retencion || [];
    if (!filas.length) { box.appendChild(el('div', 'pe-nota', 'Todavía no hay semanas completas para medir.')); return tarjeta('¿Vuelven?', box); }
    const cab = el('div', 'pe-ret-fila pe-ret-cab');
    for (const t of ['Llegaron la semana del', 'Personas', '1.ª semana', '2.ª', '3.ª', '4.ª']) cab.appendChild(el('span', '', t));
    box.appendChild(cab);
    for (const r of filas) {
      const f = el('div', 'pe-ret-fila');
      f.append(el('span', '', etiqueta(r.semana, 'dia') + (r.aprox ? ' ≈' : '')), el('span', '', fmt(r.personas)));
      for (let k = 0; k < 4; k++) {
        const v = r.semanas[k];
        const c = el('span', 'pe-ret-c', v == null ? '' : v + '%');
        if (v != null) c.style.background = 'rgba(88, 101, 242, ' + (0.12 + 0.75 * (v / 100)).toFixed(2) + ')';
        f.appendChild(c);
      }
      box.appendChild(f);
    }
    box.appendChild(el('div', 'pe-nota', 'Qué parte de los que llegaron cada semana volvió a entrar en cada una de las semanas siguientes.' + (filas.some(r => r.aprox) ? ' ≈: aproximado; antes del ' + etiqueta(d.activosDesde, 'dia') + ' solo cuenta a quien escribió (no a quien entró a leer).' : '')));
    return tarjeta('¿Vuelven?', box, 'pe-ancha');
  }
  // ── Lo de mas (panel-estadisticas.js "extra" y medidas.js) ──
  // Una tabla chica: cabecera y filas de celdas (texto); la primera columna, mas ancha
  function tablaChica(cab, filas, nota) {
    const box = el('div', 'pe-tabla');
    const fila = (celdas, cls) => { const f = el('div', 'pe-tabla-fila' + (cls ? ' ' + cls : '')); f.style.gridTemplateColumns = 'minmax(8rem, 2fr) repeat(' + (cab.length - 1) + ', minmax(4.5rem, 1fr))'; celdas.forEach(c => f.appendChild(c instanceof Node ? c : el('span', '', c))); return f; };
    box.appendChild(fila(cab, 'pe-tabla-cab'));
    filas.forEach(c => box.appendChild(fila(c)));
    if (nota) box.appendChild(el('div', 'pe-nota', nota));
    return box;
  }
  const abrirPerfil = (id) => { const app = window.app; if (app && app.socket) { app._isHoverPopup = false; app._hoverTarget = null; app.socket.emit('get-user-profile', { userId: id }); } };
  function tarjetasExtra(box, d) {
    const x = d.extra || {}, m = x.medidas || {};
    const desdeM = m.medidoDesde && m.medidoDesde > d.desde ? 'Se mide desde el ' + etiqueta(m.medidoDesde, 'dia') + '.' : '';
    // Si vuelven, segun de donde llegaron
    if (x.retencionOrigen) {
      const filas = x.retencionOrigen.map(r => [r.fuente, fmt(r.personas), r.semana1 + '%', r.siguen + '%']);
      box.appendChild(tarjeta('¿Vuelven? Según de dónde llegaron', filas.length ? tablaChica(['Llegaron desde', 'Personas', 'Volvieron la 1.ª semana', 'Siguen viniendo'], filas,
        'Los que llegaron hace entre 1 y 8 semanas. "Siguen viniendo": entraron en las últimas 2 semanas.') : el('div', 'pe-nota', 'Todavía no hay datos.'), 'pe-ancha'));
    }
    // Quienes dejaron de venir
    if (x.enRiesgo) {
      const lista = el('div', 'pe-riesgo');
      for (const p of x.enRiesgo) {
        const f = el('button', 'pe-riesgo-fila'); f.type = 'button';
        f.append(el('span', 'pe-riesgo-n', p.nombre), el('span', 'pe-riesgo-u', '@' + p.usuario), el('span', 'pe-riesgo-d', 'última vez: ' + etiqueta(p.ultimo, 'dia') + ' · ' + p.dias + ' días en las 8 semanas'));
        f.addEventListener('click', () => abrirPerfil(p.id));
        lista.appendChild(f);
      }
      if (!x.enRiesgo.length) lista.appendChild(el('div', 'pe-nota', 'Nadie: todos los que venían seguido siguen viniendo.'));
      else lista.appendChild(el('div', 'pe-nota', (x.enRiesgoTotal > x.enRiesgo.length ? 'Los primeros ' + x.enRiesgo.length + ' de ' + fmt(x.enRiesgoTotal) + '. ' : '') + 'Entraron al menos 3 días en las últimas 8 semanas y ninguno en las últimas 2. Tocá a alguien para ver su perfil y escribirle.'));
      box.appendChild(tarjeta('Dejaron de venir' + (x.enRiesgoTotal ? ' (' + fmt(x.enRiesgoTotal) + ')' : ''), lista));
    }
    // Que tan pegada es la comunidad
    if (x.pegada && x.pegada.mau) {
      const p = x.pegada, c = el('div');
      const cab = el('div', 'pe-mudanza'); cab.append(el('span', 'pe-mudanza-n', p.pct + '%'), el('span', 'pe-mudanza-l', 'de los que entran en el mes entra cada día (' + fmt(p.dau) + ' de ' + fmt(p.mau) + ')'));
      c.appendChild(cab);
      const tot = p.semana.reduce((a, b) => a + b, 0), maxS = Math.max(1, ...p.semana);
      p.semana.forEach((n, i) => c.appendChild(filaBarra((i + 1) + (i ? ' días' : ' día') + ' de 7', n, maxS, fmt(n) + ' · ' + pct(n, tot) + '%')));
      c.appendChild(el('div', 'pe-nota', 'Arriba: el promedio de gente por día sobre la gente del mes (más es mejor; 20% ya es bueno). Abajo: cuántos días de la última semana entró cada uno de los que entraron.' + (p.dias < 30 ? ' Con ' + p.dias + ' días de datos.' : '')));
      box.appendChild(tarjeta('¿Qué tan pegada es la comunidad?', c));
    }
    // Comparar grupos
    if (x.grupos && x.grupos.length) {
      const filas = x.grupos.map(g => [g.grupo, fmt(g.personas), String(g.dias).replace('.', ','), duracion(g.minutos), String(g.mensajes).replace('.', ',')]);
      box.appendChild(tarjeta('Comparar grupos', tablaChica(['Grupo', 'Personas', 'Días que entró', 'Tiempo por día', 'Mensajes por persona'], filas,
        'De los que entraron en este período. Alguien que usa celular y PC cuenta en los dos.'), 'pe-ancha'));
    }
    // Uso de funciones
    if (m.funciones) {
      const c = el('div');
      const base = m.usuariosFn || Math.max(1, ...m.funciones.map(f => f.personas));
      for (const f of m.funciones.slice(0, 20)) {
        const [txt] = f.antes ? variacion(f.personas, f.antes) : [''];
        c.appendChild(filaBarra(f.funcion, f.personas, base, fmt(f.personas) + (f.personas === 1 ? ' persona' : ' personas') + ' · ' + fmt(f.veces) + (f.veces === 1 ? ' vez' : ' veces') + (txt ? '  ' + txt : '')));
      }
      if (!m.funciones.length) c.appendChild(el('div', 'pe-nota', 'Todavía no hay datos.'));
      if (m.nunca && m.nunca.length && m.funciones.length) c.appendChild(el('div', 'pe-nota', 'Nadie usó en este período: ' + m.nunca.join(', ') + '.'));
      if (x.tipos && x.tipos.total) {
        const t = x.tipos;
        c.appendChild(el('div', 'pe-nota', 'De los ' + fmt(t.total) + ' mensajes escritos desde CV Chat en los canales: ' + pct(t.respuestas, t.total) + '% respuestas, ' + pct(t.archivos, t.total) + '% con fotos o archivos, ' +
          pct(t.enlaces, t.total) + '% con enlaces, ' + fmt(t.gifs) + ' GIF y ' + fmt(t.encuestas) + ' encuestas.'));
      }
      if (desdeM) c.appendChild(el('div', 'pe-nota', desdeM));
      box.appendChild(tarjeta('Uso de cada función', c, 'pe-ancha'));
    }
    // Errores y velocidad
    if (m.cargas) {
      const c = el('div');
      if (m.cargas.length) c.appendChild(tablaChica(['Dispositivo', 'Aperturas', 'Tarda en abrir', 'Más de 8 s'], m.cargas.map(k => [k.dispositivo, fmt(k.veces), String(k.segundos).replace('.', ',') + ' s', fmt(k.lentas)])));
      const e = el('div', 'pe-errores');
      e.appendChild(el('div', 'pe-sub', m.erroresTotal ? fmt(m.erroresTotal) + (m.erroresTotal === 1 ? ' error' : ' errores') + ' en los dispositivos de la gente' : 'Sin errores anotados en este período.'));
      for (const r of m.errores || []) {
        const f = el('div', 'pe-error');
        f.append(el('div', 'pe-error-m', r.mensaje), el('div', 'pe-error-d', fmt(r.n) + (r.n === 1 ? ' vez · ' : ' veces · ') + r.dispositivos.join(', ') + (r.donde ? ' · ' + r.donde : '') + ' · último: ' + etiqueta(r.ultimo, 'dia')));
        e.appendChild(f);
      }
      c.appendChild(e);
      if (desdeM) c.appendChild(el('div', 'pe-nota', desdeM));
      box.appendChild(tarjeta('Errores y velocidad', c, 'pe-ancha'));
    }
    // Que se mira en la web, la wiki y el foro, y las busquedas
    if (m.paginas) {
      const c = el('div');
      const lindo = (p) => p.replace(/^circulovicioso\.club/, 'web').replace(/^foro\.circulovicioso\.club/, 'foro').replace(/^chat\.circulovicioso\.club/, 'chat').replace(/^(web|foro|chat)$/, '$1 (portada)');
      const maxV = Math.max(1, ...m.paginas.map(p => p.vistas));
      for (const p of m.paginas.slice(0, 15)) c.appendChild(filaBarra(lindo(p.pagina), p.vistas, maxV, fmt(p.vistas) + (p.vistas === 1 ? ' vista · ' : ' vistas · ') + (p.seg >= 60 ? Math.round(p.seg / 60) + ' min' : p.seg + ' s') + ' · leída ' + p.lectura + '%'));
      if (!m.paginas.length) c.appendChild(el('div', 'pe-nota', 'Todavía no hay datos.'));
      else c.appendChild(el('div', 'pe-nota', 'Tiempo promedio a la vista y hasta dónde se bajó en la página, en promedio.' + (desdeM ? ' ' + desdeM : '')));
      box.appendChild(tarjeta('Lo más visto en la web, la wiki y el foro', c));
      const b = el('div');
      const DONDE = { wiki: 'Wiki', ffs: 'Full Fat Search', mercado: 'Marketplace', chat: 'Chat' };
      if (m.sinResultado && m.sinResultado.length) {
        b.appendChild(el('div', 'pe-sub', 'No encontraron nada'));
        for (const s of m.sinResultado.slice(0, 10)) b.appendChild(el('div', 'pe-busq pe-busq-sin', '“' + s.termino + '” · ' + (DONDE[s.donde] || s.donde) + ' · ' + fmt(s.sin) + (s.sin === 1 ? ' vez' : ' veces')));
      }
      if (m.busquedas && m.busquedas.length) {
        b.appendChild(el('div', 'pe-sub', 'Lo más buscado'));
        for (const s of m.busquedas.slice(0, 12)) b.appendChild(el('div', 'pe-busq', '“' + s.termino + '” · ' + (DONDE[s.donde] || s.donde) + ' · ' + fmt(s.veces) + (s.veces === 1 ? ' vez' : ' veces')));
      } else b.appendChild(el('div', 'pe-nota', 'Todavía no hay búsquedas anotadas.'));
      b.appendChild(el('div', 'pe-nota', 'En la wiki, Full Fat Search, el Marketplace y el buscador del chat.'));
      box.appendChild(tarjeta('Búsquedas', b));
    }
    // Mails, notificaciones e invitaciones
    const mi = el('div');
    mi.appendChild(filaBarra('Llegaron desde un mail', x.desdeMail || 0, Math.max(1, x.desdeMail || 0, x.desdeNotificacion || 0), fmt(x.desdeMail || 0) + (x.desdeMail === 1 ? ' visita' : ' visitas')));
    mi.appendChild(filaBarra('Tocaron una notificación', x.desdeNotificacion || 0, Math.max(1, x.desdeMail || 0, x.desdeNotificacion || 0), fmt(x.desdeNotificacion || 0) + (x.desdeNotificacion === 1 ? ' vez' : ' veces')));
    mi.appendChild(el('div', 'pe-nota', 'Mails: los enlaces de los mails de CV Chat. Notificaciones: las tocadas con CV Chat abierto en la PC o el navegador (las de la app de Android no se ven). Cuántos mails se abren solo lo saben Resend y Brevo.'));
    if (x.invitadores && x.invitadores.length) {
      mi.appendChild(el('div', 'pe-sub', 'Quién trajo a quién'));
      for (const i of x.invitadores) {
        const f = el('button', 'pe-riesgo-fila'); f.type = 'button';
        f.append(el('span', 'pe-riesgo-n', i.nombre), el('span', 'pe-riesgo-d', 'trajo ' + fmt(i.trajo) + ' · siguen viniendo ' + fmt(i.siguen)));
        f.addEventListener('click', () => abrirPerfil(i.id));
        mi.appendChild(f);
      }
    }
    box.appendChild(tarjeta('Mails, notificaciones e invitaciones', mi));
  }
  // ── Bajar en planilla (CSV, con ; para que Excel en castellano lo abra bien) ──
  function bajarCSV(nombre, filas) {
    const celda = (v) => { const s = v == null ? '' : String(v); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const txt = '﻿' + filas.map(f => f.map(celda).join(';')).join('\r\n');
    const a = el('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' })); a.download = nombre;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function csvEstadisticas(d) {
    const f = [['Estadísticas de CV Chat', d.desde + ' a ' + d.hasta], []];
    f.push(['Totales', 'Este período', 'Período anterior']);
    for (const [k, l] of [['nuevos', 'Nuevos miembros'], ['activos', 'Activos'], ['cv', 'Mensajes desde CV Chat'], ['dc', 'Mensajes desde Discord'], ['dm', 'Mensajes privados'], ['reacciones', 'Reacciones'], ['partidas', 'Partidas'], ['publicaciones', 'Publicaciones del Marketplace']])
      f.push([l].concat(d.totales[k] || []));
    f.push([], ['Por período', 'Nuevos', 'Mensajes CV Chat', 'Mensajes Discord', 'Privados', 'Activos']);
    d.etiquetas.forEach((e, i) => f.push([e, d.serie.nuevos[i], d.serie.cv[i], d.serie.dc[i], d.serie.dm[i], d.serie.activos[i]]));
    f.push([], ['Canal', 'Mensajes', 'Período anterior']); for (const c of d.canales) f.push(['#' + c.nombre, c.n, c.ant]);
    if (d.tiempo) { f.push([], ['Tiempo de uso', 'Minutos']); for (const s of d.tiempo.secciones) f.push([s.nombre, s.minutos]); }
    const x = d.extra || {}, m = x.medidas || {};
    if (m.funciones) { f.push([], ['Función', 'Personas', 'Veces']); for (const r of m.funciones) f.push([r.funcion, r.personas, r.veces]); }
    if (x.grupos) { f.push([], ['Grupo', 'Personas', 'Días que entró', 'Minutos por día', 'Mensajes por persona']); for (const g of x.grupos) f.push([g.grupo, g.personas, g.dias, g.minutos, g.mensajes]); }
    if (x.retencionOrigen) { f.push([], ['Llegaron desde', 'Personas', '% volvió la 1.ª semana', '% sigue viniendo']); for (const r of x.retencionOrigen) f.push([r.fuente, r.personas, r.semana1, r.siguen]); }
    if (m.paginas) { f.push([], ['Página', 'Vistas', 'Segundos promedio', '% leído']); for (const p of m.paginas) f.push([p.pagina, p.vistas, p.seg, p.lectura]); }
    if (m.busquedas) { f.push([], ['Búsqueda', 'Dónde', 'Veces', 'Sin resultado']); for (const b of m.busquedas) f.push([b.termino, b.donde, b.veces, b.sin]); }
    if (x.enRiesgo) { f.push([], ['Dejaron de venir', 'Usuario', 'Última vez', 'Días en 8 semanas']); for (const p of x.enRiesgo) f.push([p.nombre, p.usuario, p.ultimo, p.dias]); }
    bajarCSV('estadisticas-cv-chat-' + d.rango + '-' + d.hasta + '.csv', f);
  }
  function csvMiembros(lista) {
    const f = [['Nombre', 'Usuario', 'Email', 'Email confirmado', 'Miembro desde', 'Discord', 'Mensajes en CV Chat', 'Mensajes de Discord', 'Último mensaje', 'Última vez', 'Entra desde', 'Usó en 7 días (min)', 'Llegó desde', 'Admin']];
    for (const m of lista) f.push([m.nombre, m.usuario, m.correo || '', m.email === 'confirmado' ? 'sí' : 'no', (m.desde || '').slice(0, 10), m.discord ? m.discord.usuario : '', m.mensajes, m.recuperados || 0,
      (m.ultimo || '').slice(0, 10), m.enLinea ? 'en línea' : (m.visto || '').slice(0, 10), m.entraDesde || '', m.minutos7 || 0, m.origen ? m.origen.fuente : '', m.admin ? 'sí' : '']);
    bajarCSV('miembros-cv-chat-' + new Date().toISOString().slice(0, 10) + '.csv', f);
  }
  function botonesCSV(d) {
    const c = el('div', 'pe-csv');
    const b1 = el('button', 'pe-csv-btn', 'Bajar estas estadísticas (planilla)'); b1.type = 'button'; b1.addEventListener('click', () => csvEstadisticas(d));
    const b2 = el('button', 'pe-csv-btn', 'Bajar la lista de miembros (planilla)'); b2.type = 'button';
    b2.addEventListener('click', () => {
      if (data && data.length) return csvMiembros(data);
      fetch('/puente/api/miembros', { headers: { Authorization: 'Bearer ' + token() } }).then(r => r.json()).then(j => csvMiembros(j.miembros || [])).catch(() => {});
    });
    c.append(b1, b2);
    return c;
  }
  function pintarEstadisticas(box, d, o) {
    box.textContent = '';
    if (!d.resumenListo) box.appendChild(el('div', 'pe-aviso', 'Armando el resumen de mensajes por primera vez: los números de mensajes pueden estar incompletos unos minutos.'));
    try { box.appendChild(resumenEscrito(d, o)); } catch (err) { console.warn('resumen:', err); }
    box.appendChild(botonesCSV(d));
    // Totales con su variacion respecto del periodo anterior
    const T = d.totales;
    const totales = el('div', 'pe-totales');
    for (const [k, label] of [['nuevos', 'Nuevos miembros'], ['activos', 'Activos'], ['cv', 'Mensajes desde CV Chat'], ['dc', 'Mensajes desde Discord'],
      ['dm', 'Mensajes privados'], ['reacciones', 'Reacciones'], ['partidas', 'Partidas jugadas'], ['publicaciones', 'Publicaciones del Marketplace']]) {
      const [act, ant] = T[k] || [0, 0];
      const c = el('div', 'pe-total');
      c.appendChild(el('div', 'pe-total-l', label));
      const fila = el('div', 'pe-total-fila'); fila.appendChild(el('span', 'pe-total-n', fmt(act)));
      const [txt, cls] = variacion(act, ant);
      if (txt && !(k === 'activos' && d.activosDesde && d.activosDesde > d.desde)) {
        const v = el('span', 'pe-var ' + cls, txt);
        v.title = ant ? 'Comparado con el período anterior del mismo largo' : 'En el período anterior no hubo nada para comparar (todavía no existía o no se contaba)';
        fila.appendChild(v);
      }
      c.appendChild(fila);
      totales.appendChild(c);
    }
    box.appendChild(totales);
    const S = d.serie;
    // (el "Termometro de la mudanza", que comparaba los mensajes de CV Chat con los de Discord, se saco el 10/12/2026: la
    // mudanza termino y Discord quedo para leer)
    // Grafico de linea de registros (estilo X Analytics), arriba de todo en Crecimiento
    box.appendChild(tarjetaRegistrosLinea(d));
    // Nuevos miembros, segun de donde llegaron (origenes.js); si eso no cargo, solo cuantos
    box.appendChild(o ? nuevosPorOrigen(o) : tarjeta('Nuevos miembros', barras([S.nuevos], d.etiquetas, d.paso, ['#3ba55d'])));
    const act = el('div'); act.innerHTML = barras([S.activos], d.etiquetas, d.paso, ['#f0b232']);
    if (d.activosDesde && d.activosDesde > d.desde) act.appendChild(el('div', 'pe-nota', 'Se anota desde el ' + etiqueta(d.activosDesde, 'dia') + ': antes no hay datos.'));
    box.appendChild(tarjeta(d.paso === 'dia' ? 'Activos por día' : d.paso === 'semana' ? 'Activos por semana' : 'Activos por mes', act));
    // Mapa de horas (de Argentina)
    const max = Math.max(1, ...d.calor.flat());
    const mapa = el('div', 'pe-calor');
    mapa.appendChild(el('div', 'pe-calor-esq'));
    for (let hh = 0; hh < 24; hh++) mapa.appendChild(el('div', 'pe-calor-h', hh % 3 === 0 ? String(hh) : ''));
    d.calor.forEach((fila, i) => {
      mapa.appendChild(el('div', 'pe-calor-d', DIAS[i]));
      fila.forEach((v, hh) => { const c = el('div', 'pe-calor-c'); c.style.opacity = String(0.08 + 0.92 * (v / max)); c.title = DIAS[i] + ' ' + hh + ' h: ' + fmt(v) + ' mensajes'; mapa.appendChild(c); });
    });
    box.appendChild(tarjeta('Horas de actividad (hora de Argentina)', mapa, 'pe-ancha'));
    // Canales
    const can = el('div');
    const maxC = Math.max(1, ...d.canales.map(c => c.n));
    for (const c of d.canales.slice(0, 12)) {
      const [txt] = c.ant ? variacion(c.n, c.ant) : [''];
      const f = filaBarra('#' + c.nombre, c.n, maxC, fmt(c.n) + (txt ? '  ' + txt : ''));
      f.classList.add('pe-clic'); f.addEventListener('click', () => { if (window.app) window.app.switchChannel(c.code); });
      can.appendChild(f);
    }
    if (!d.canales.length) can.appendChild(el('div', 'pe-nota', 'Sin mensajes en este período.'));
    box.appendChild(tarjeta('Canales más activos', can));
    // Embudo
    const emb = el('div');
    const base = d.embudo[0][1] || 0;
    for (const [label, v] of d.embudo) emb.appendChild(filaBarra(label, v, base, fmt(v) + (base ? ' · ' + Math.round((v / base) * 100) + '%' : '')));
    emb.appendChild(el('div', 'pe-nota', 'De quienes se registraron en este período.'));
    box.appendChild(tarjeta('Embudo de los nuevos', emb));
    // Dispositivos
    const dis = el('div');
    const lista = Object.entries(d.dispositivos).sort((a, b) => b[1] - a[1]);
    const totD = d.personasDispositivo || lista.reduce((s, [, v]) => s + v, 0);
    for (const [k, v] of lista) dis.appendChild(filaBarra(k, v, totD, Math.round((v / totD) * 100) + '% · ' + fmt(v)));
    if (!lista.length) dis.appendChild(el('div', 'pe-nota', 'Todavía no hay datos: se empezó a anotar hace poco.'));
    else if (d.personasDispositivo) dis.appendChild(el('div', 'pe-nota', 'De las ' + fmt(d.personasDispositivo) + ' personas que entraron en este período. Quien usa más de uno cuenta en cada uno.'));
    box.appendChild(tarjeta('Dispositivo', dis));
    box.appendChild(tarjetaTiempo(d));
    box.appendChild(tarjetaRetencion(d));
    try { tarjetasExtra(box, d); } catch (err) { console.warn('estadisticas (extra):', err); }
  }
  function cargarEstadisticas() {
    const box = page && page.querySelector('.pe-cuerpo');
    if (!box) return;
    // (solo los del periodo de Estadisticas: las secciones de abajo tambien son pastillas)
    page.querySelectorAll('.pe-vista .pe-rango[data-r]').forEach(b => b.classList.toggle('actual', b.dataset.r === rangoEst));
    box.textContent = ''; box.appendChild(el('div', 'pm-sin', 'Calculando…'));
    const pedir = u => fetch(u, { headers: { Authorization: 'Bearer ' + token() } }).then(r => (r.ok ? r.json() : Promise.reject(r.status)));
    Promise.all([pedir('/puente/api/estadisticas?rango=' + rangoEst), pedir('/puente/api/origen/admin?rango=' + rangoEst).catch(() => null),
      pedir('/puente/api/estadisticas/paises').catch(() => null)])
      .then(([d, o, g]) => { if (page) { pintarEstadisticas(box, d, o); if (o) pintarOrigen(box, o); if (g) pintarPaises(box, g); seccionar(box); } })
      .catch(() => { if (page) { box.textContent = ''; box.appendChild(el('div', 'pm-sin', 'No se pudieron cargar las estadísticas.')); } });
  }
  // Estadisticas por secciones (la reorganizacion de Admin, 9/12/2026): cada tarjeta va en la suya, por su titulo; arriba,
  // una pastilla por seccion. La que se eligio queda en este dispositivo
  const SECCIONES = [['resumen', 'Resumen'], ['crecimiento', 'Crecimiento'], ['uso', 'Uso'], ['retencion', 'Retención'], ['web', 'Web y mails'], ['tecnico', 'Técnico']];
  const SECCION_DE = [
    ['Resumen', 'resumen'],
    ['Registros de usuarios', 'crecimiento'], ['Nuevos miembros', 'crecimiento'], ['Embudo de los nuevos', 'crecimiento'], ['De dónde', 'crecimiento'], ['Sitios y enlaces', 'crecimiento'], ['Enlaces con etiqueta', 'crecimiento'],
    ['Enlaces a canales', 'crecimiento'], ['Los nuevos, uno por uno', 'crecimiento'], ['Armá un enlace', 'crecimiento'],
    ['Argentina, por provincia', 'crecimiento'], ['Cada persona, con su país', 'crecimiento'],
    ['Activos por', 'uso'], ['Horas de actividad', 'uso'], ['Canales más activos', 'uso'], ['Dispositivo', 'uso'], ['Tiempo de uso', 'uso'],
    ['Uso de cada función', 'uso'], ['Búsquedas', 'uso'],
    ['¿Vuelven?', 'retencion'], ['Dejaron de venir', 'retencion'], ['¿Qué tan pegada', 'retencion'], ['Comparar grupos', 'retencion'],
    ['Lo más visto', 'web'], ['Mails, notificaciones', 'web'], ['Visitas por día', 'web'],
    ['Errores y velocidad', 'tecnico'],
  ];
  let seccionEst = 'resumen';
  try { seccionEst = localStorage.getItem('puente_pe_seccion') || 'resumen'; } catch { /* sin almacenamiento */ }
  // (lo que no es una tarjeta, el aviso, los botones para bajar y los totales, va arriba del resumen; una tarjeta nueva
  // que no esta en la lista, en Uso)
  function seccionDe(c) {
    if (!c.classList.contains('pe-caja')) return 'resumen';
    const t = ((c.querySelector('.pe-titulo') || {}).textContent || '').trim();
    const x = SECCION_DE.find(([pre]) => t.startsWith(pre));
    return x ? x[1] : 'uso';
  }
  function seccionar(box) {
    if (!SECCIONES.some(([k]) => k === seccionEst)) seccionEst = 'resumen';
    for (const c of box.children) {
      if (c.classList.contains('pm-sin')) { c.hidden = false; continue; } // ("Calculando…" y los errores, siempre)
      if (!c.dataset.seccion) c.dataset.seccion = seccionDe(c);
      c.hidden = c.dataset.seccion !== seccionEst;
    }
    if (page) page.querySelectorAll('.pe-seccion').forEach(b => b.classList.toggle('actual', b.dataset.s === seccionEst));
  }
  function verVista(v) {
    vista = v;
    if (!page) return;
    // (Juegos tiene adentro su resumen y las paginas de los juegos que traen la suya, CV Hotel, Capa 2...: arriba, una
    // pastilla por cada una; Más tiene App y Mudanza)
    const deJuegos = v === 'juegos' || String(v).startsWith('ja-');
    const deMas = v === 'app' || v === 'mudanza';
    page.querySelectorAll('.pm-pestana').forEach(b => b.classList.toggle('actual',
      b.dataset.v === v || (deJuegos && b.dataset.v === 'juegos') || (deMas && b.classList.contains('pm-mas'))));
    const sub = page.querySelector('.pj-sub');
    if (sub) { sub.hidden = !deJuegos; sub.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('actual', b.dataset.v === v)); }
    const pp = page.querySelector('.pp-vista'); if (pp) pp.hidden = v !== 'pendientes';
    if (v === 'pendientes') cargarPendientes();
    page.querySelector('.pm-card').hidden = v !== 'miembros';
    page.querySelector('.pe-vista').hidden = v !== 'estadisticas';
    const mz = page.querySelector('.pmz-vista'); if (mz) mz.hidden = v !== 'mudanza';
    const mk = page.querySelector('.pk-vista'); if (mk) mk.hidden = v !== 'marketplace';
    const jg = page.querySelector('.pj-vista'); if (jg) jg.hidden = v !== 'juegos';
    if (v === 'juegos' && !page.querySelector('.pj-cuerpo').childNodes.length) cargarJuegosEst();
    // La app de Android en Google Play (tester-play.js): en vivo mientras se mira
    const ap = page.querySelector('.pa2-vista'); if (ap) ap.hidden = v !== 'app';
    if (v === 'app') cargarApp(); else clearTimeout(appT);
    if (v === 'mudanza') cargarMudanza();
    // (las de los juegos: su pagina se carga la primera vez que se abre)
    page.querySelectorAll('.pja-vista').forEach(x => {
      x.hidden = x.dataset.v !== v;
      if (x.hidden || x.firstChild) return;
      const f = document.createElement('iframe');
      f.src = x.dataset.url; f.title = x.dataset.nombre || 'Admin';
      f.style.cssText = 'position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: #1a1a1e;';
      x.appendChild(f);
    });
    if (v === 'marketplace') cargarMarketplace();
    if (v === 'estadisticas' && !page.querySelector('.pe-cuerpo').childNodes.length) cargarEstadisticas();
  }
  // Pestaña "Pendientes" (tools/puente/admin-pendientes.js; la reorganizacion de Admin, 9/12/2026): lo que espera a un
  // administrador, de todos lados. Cada cosa se resuelve donde siempre (un toque lleva ahi); las denuncias de mensajes,
  // que no tenian lugar, aca mismo. Arriba, los avisos (el respaldo, las alertas de los ultimos dias)
  // Lo que la reorganizacion de Admin suma a su aspecto: Pendientes, el numero en su pestaña, las pastillas de Juegos y de
  // las secciones de Estadisticas, y el menu "Más" (con el aspecto del de reordenar)
  function estiloAdmin() {
    if (document.getElementById('pm-admin2-estilo')) return;
    const st = el('style'); st.id = 'pm-admin2-estilo';
    st.textContent = '.pp-vista{flex:1 1 auto;min-height:0;overflow:auto;padding:1.25rem;scrollbar-width:thin}'
      + '.pp-vista[hidden],.pj-sub[hidden]{display:none!important}.pm-celular .pp-vista{padding:0.75rem}'
      + '.pp-cuerpo{display:flex;flex-direction:column;gap:0.75rem;max-width:56rem}.pp-cuerpo>.pmz-paso{margin:0}'
      + '.pp-grupo.pp-rojo{border-left:3px solid var(--cv-borde-f23f43)}.pp-grupo.pp-verde{border-left:3px solid var(--cv-borde-23a55a)}'
      + '.pp-texto{margin:0 0 0.5rem}.pp-denuncia{margin-top:0.625rem}'
      + '.pp-quien{margin-top:0.25rem;font-size:0.875rem;color:var(--cv-texto-b5bac1)}'
      + '.pp-cita{margin-top:0.375rem;padding:0.375rem 0.625rem;border-left:3px solid var(--cv-borde-4e5058);border-radius:0.25rem;background:rgba(255,255,255,.04);white-space:pre-wrap;overflow-wrap:anywhere;font-size:0.875rem}'
      + '.pm-cuenta{display:inline-block;min-width:1.25rem;margin-left:0.375rem;padding:0 0.375rem;box-sizing:border-box;border-radius:999px;background:#da373c;color:#fff;font-size:0.75rem;font-weight:700;line-height:1.25rem;text-align:center}'
      + '.pj-sub{display:flex;flex:0 0 auto;gap:0.375rem;flex-wrap:wrap;padding:0.75rem 1.25rem 0}'
      + '.pe-secciones{display:flex;gap:0.375rem;flex-wrap:wrap;margin:-0.25rem 0 1rem}'
      + '.pm-celular .pj-sub{padding:0.5rem 0.75rem 0}.pm-celular .pj-sub,.pm-celular .pe-secciones{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}'
      + '.pm-celular .pj-sub .pe-rango,.pm-celular .pe-secciones .pe-rango{flex:0 0 auto}'
      + '.pm-mas-panel{width:17rem}.pm-mas-fila{display:flex;flex-direction:column;align-items:flex-start;gap:0.125rem;padding:0.375rem 0;border-bottom:1px solid #2e2d32}'
      + '.pm-mas-fila:last-child{border-bottom:0}.pm-mas-fila .pe-nota{margin:0 0.5rem 0.25rem}'
      + '.pm-mas-item{padding:0.375rem 0.5rem;border:0;border-radius:0.375rem;background:transparent;color:#fbfbfb;font:inherit;font-weight:700;cursor:pointer}'
      + '.pm-mas-item:hover,.pm-mas-item.actual{background:#35343a}';
    document.head.appendChild(st);
  }
  function armarVistaPendientes() {
    const v = el('div', 'pp-vista'); v.hidden = true;
    const barra = el('div', 'pe-barra');
    barra.appendChild(el('div', 'pm-sub', 'Pendientes'));
    const act = el('button', 'pe-rango', 'Actualizar'); act.type = 'button'; act.addEventListener('click', () => cargarPendientes());
    barra.appendChild(act);
    v.append(barra, el('div', 'pp-cuerpo'));
    return v;
  }
  // El numero en la pestaña
  function cuentaPendientes(n) {
    const t = page && page.querySelector('.pm-pestana[data-v="pendientes"]');
    if (!t) return;
    let c = t.querySelector('.pm-cuenta');
    if (!n) { if (c) c.remove(); return; }
    if (!c) { c = el('span', 'pm-cuenta'); t.appendChild(c); }
    c.textContent = n > 99 ? '99+' : String(n);
    t.setAttribute('aria-label', 'Pendientes: ' + n);
  }
  function cargarPendientes() {
    const box = page && page.querySelector('.pp-cuerpo');
    if (!box) return;
    if (!box.childNodes.length) box.appendChild(el('div', 'pm-sin', 'Cargando…'));
    fetch('/puente/api/admin/pendientes', { headers: { Authorization: 'Bearer ' + token() } })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(d => { if (page) { cuentaPendientes(d.total); pintarPendientes(box, d); } })
      .catch(() => { if (page) { box.textContent = ''; box.appendChild(el('div', 'pm-sin', 'No se pudo cargar lo pendiente.')); } });
  }
  // Adonde lleva cada cosa: una pestaña, o la pagina de un juego adentro de Juegos
  function irA(ir) {
    if (!ir || !page) return;
    if (ir.juego) return verVista(page.querySelector('.pja-vista[data-v="ja-' + ir.juego + '"]') ? 'ja-' + ir.juego : 'juegos');
    if (ir.vista) verVista(ir.vista);
  }
  const cuandoPd = (ms) => {
    const d = new Date(ms);
    return isNaN(d) ? '' : d.toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' });
  };
  function pintarPendientes(box, d) {
    box.textContent = '';
    for (const a of d.avisos || []) {
      const x = el('div', 'pmz-paso' + (a.tipo === 'alerta' ? '' : ' pmz-error'));
      const top = el('div', 'pmz-paso-top');
      top.appendChild(el('b', null, (a.tipo === 'alerta' ? '🔔 ' : '⚠️ ') + a.texto));
      if (a.cuando) top.appendChild(el('span', 'pe-nota', cuandoPd(a.cuando)));
      x.appendChild(top);
      box.appendChild(x);
    }
    if (!d.grupos || !d.grupos.length) { box.appendChild(el('div', 'pm-sin', 'Nada pendiente. 👌')); return; }
    for (const g of d.grupos) {
      const cuerpo = el('div');
      if (g.texto) cuerpo.appendChild(el('div', 'pe-nota pp-texto', g.texto));
      if (g.ir) {
        const fila = el('div', 'pmz-paso-ops');
        const b = el('button', 'pmz-btn pmz-azul', 'Ir'); b.type = 'button'; b.addEventListener('click', () => irA(g.ir));
        fila.appendChild(b); cuerpo.appendChild(fila);
      }
      for (const it of g.items || []) cuerpo.appendChild(denunciaPd(it));
      box.appendChild(tarjeta(g.titulo + ' (' + g.n + ')', cuerpo, 'pp-grupo pp-' + (g.color === 'rojo' ? 'rojo' : 'verde')));
    }
  }
  // Una denuncia de un mensaje: el motivo, el mensaje, quien lo escribio y quien lo denuncio; verlo en el chat, y "Listo"
  function denunciaPd(it) {
    const f = el('div', 'pmz-paso pk-denuncia pp-denuncia');
    const top = el('div', 'pmz-paso-top');
    top.append(el('b', null, it.motivo), el('span', 'pe-nota', cuandoPd(it.creado)));
    f.appendChild(top);
    f.appendChild(el('div', 'pp-quien', 'De ' + it.autor + (it.canal ? ' en #' + it.canal : ', en un mensaje privado') + ' · la mandó ' + it.denunciante));
    if (it.texto) f.appendChild(el('div', 'pp-cita', it.texto));
    if (it.detalle) f.appendChild(el('div', 'pe-nota', 'Detalle: ' + it.detalle));
    const ops = el('div', 'pmz-paso-ops');
    if (it.code && it.mensaje && window.app) {
      const ver = el('button', 'pmz-btn', 'Ver el mensaje'); ver.type = 'button';
      ver.addEventListener('click', () => {
        const app = window.app;
        close();
        try {
          // (en un hilo: el canal y el hilo, abierto en esa respuesta)
          if (it.hilo && app._openThread) {
            if (it.code !== app.currentChannel) app.switchChannel(it.code);
            setTimeout(() => { app._threadJumpTarget = Number(it.mensaje); app._openThread(Number(it.hilo)); }, 600);
          } else if (app._searchJumpTo) app._searchJumpTo(it.code, Number(it.mensaje));
          else app.switchChannel(it.code);
        } catch (err) { console.warn('pendientes: ver el mensaje:', err); }
      });
      ops.appendChild(ver);
    }
    const listo = el('button', 'pmz-btn pmz-azul', 'Listo'); listo.type = 'button';
    listo.title = 'Ya la revisaste: deja de estar pendiente';
    listo.addEventListener('click', () => {
      listo.disabled = true;
      fetch('/puente/api/admin/pendientes/denuncia', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: it.id }) })
        .then(r => (r.ok ? cargarPendientes() : Promise.reject(r.status)))
        .catch(() => { listo.disabled = false; listo.textContent = 'No se pudo: tocá de nuevo'; });
    });
    ops.appendChild(listo);
    f.appendChild(ops);
    return f;
  }
  // Pestaña "App" (tester-play.js): la prueba de la app de Android en Google Play, en vivo. Cuantos testers hay y
  // cuantos la usan cada dia (Google pide 12 o mas durante 14 dias), quienes son, cuanto la usan y en que, a quienes
  // conviene invitar y lo que opinan. Se actualiza sola cada 30 segundos mientras se mira
  let appT = null;
  function armarVistaApp() {
    const v = el('div', 'pe-vista pa2-vista'); v.hidden = true;
    v.appendChild(el('div', 'pe-cuerpo pa2-cuerpo'));
    return v;
  }
  function cargarApp(silencioso) {
    const box = page && page.querySelector('.pa2-cuerpo');
    if (!box) return;
    if (!silencioso) { box.textContent = ''; box.appendChild(el('div', 'pm-sin', 'Cargando…')); }
    fetch('/puente/api/admin/app', { headers: { Authorization: 'Bearer ' + token() } })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(d => { if (page && !(silencioso && box.querySelector('.pa2-op-ta'))) pintarApp(box, d); }) // (no se rearma mientras se escribe una respuesta)
      .catch(() => { if (page && !silencioso) { box.textContent = ''; box.appendChild(el('div', 'pm-sin', 'No se pudo cargar lo de la app.')); } });
    clearTimeout(appT);
    appT = setTimeout(() => { if (page && vista === 'app' && document.visibilityState === 'visible') cargarApp(true); }, 30000);
  }
  const haceApp = (ms) => {
    if (!ms) return '—';
    const m = Math.round((Date.now() - ms) / 60e3);
    return m < 2 ? 'recién' : m < 60 ? `hace ${m} min` : m < 36 * 60 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`;
  };
  function personaApp(p) {
    const n = el('span', 'pa2-persona');
    const a = el('span', 'pa2-av');
    if (p.avatar) { const i = el('img'); i.src = p.avatar; i.alt = ''; i.onerror = () => { i.remove(); a.textContent = (p.nombre || '?').charAt(0).toUpperCase(); }; a.appendChild(i); }
    else a.textContent = (p.nombre || '?').charAt(0).toUpperCase();
    const b = el('button', 'pa2-nombre', p.nombre); b.type = 'button'; b.title = 'Ver perfil';
    b.addEventListener('click', () => abrirPerfil(p.id));
    n.append(a, b);
    return n;
  }
  const ORIGEN_APP = { x: 'X (Twitter)', discord: 'Discord', instagram: 'Instagram', whatsapp: 'WhatsApp', google: 'Google', chat: 'Un enlace en el chat', web: 'La web del club',
    pagina: 'La página /tester', otro: 'Otro sitio', cartel: 'El cartel del chat', aviso: 'Aviso de CV Chat', mail: 'Mail a los testers', 'mail-nov': 'Mail de invitación (1/11)', 'sin-dato': 'Sin dato' };
  // "Pedir opinión": CV Chat le avisa al tester que deje su opinión en Google Play (los comentarios privados de la prueba)
  function botonOpinar(x) {
    const b = el('button', 'pa2-invitar'); b.type = 'button';
    const marcar = (cuando) => { b.textContent = 'Pedida ' + haceApp(cuando); b.classList.add('hecho'); b.title = 'Ya le llegó el aviso de CV Chat; se le puede volver a pedir mañana'; };
    if (x.pedidoOpinion) marcar(x.pedidoOpinion); else b.textContent = 'Pedir opinión';
    b.addEventListener('click', async () => {
      if (b.disabled) return;
      b.disabled = true; const antes = b.textContent; b.textContent = 'Mandando…';
      try {
        const r = await fetch('/puente/api/admin/app/opinar', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: x.id }) });
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error((j && j.error) || 'No se pudo.');
        x.pedidoOpinion = j.cuando; marcar(j.cuando);
      } catch (err) { b.textContent = antes; if (window.app && window.app._showToast) window.app._showToast(err.message || 'No se pudo.', 'error'); }
      b.disabled = false;
    });
    return b;
  }
  // "Invitar": CV Chat (no quien toca) le avisa en su campanita y al celular, con el enlace a /tester
  function botonInvitar(x) {
    const b = el('button', 'pa2-invitar'); b.type = 'button';
    const marcar = (cuando) => { b.textContent = 'Invitado ' + haceApp(cuando); b.classList.add('hecho'); b.title = 'Ya le llegó el aviso de CV Chat; se puede volver a invitar mañana'; };
    if (x.invitado) marcar(x.invitado); else b.textContent = 'Invitar';
    b.addEventListener('click', async () => {
      if (b.disabled) return;
      b.disabled = true; const antes = b.textContent; b.textContent = 'Mandando…';
      try {
        const r = await fetch('/puente/api/admin/app/invitado', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: x.id }) });
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error((j && j.error) || 'No se pudo.');
        x.invitado = j.cuando; marcar(j.cuando);
      } catch (err) { b.textContent = antes; if (window.app && window.app._showToast) window.app._showToast(err.message || 'No se pudo invitar.', 'error'); }
      b.disabled = false;
    });
    return b;
  }
  // Responder una opinion: le llega como aviso (campanita y celular) con el nombre de quien responde (opiniones.js)
  function respuestaOpinion(o) {
    const w = el('div', 'pa2-op-resp');
    const pintar = () => {
      w.textContent = '';
      if (o.respuesta) {
        w.append(el('div', 'pa2-op-resp-t', 'Tu respuesta · ' + haceApp(o.respondida)), el('div', 'pa2-op-texto', o.respuesta));
        return;
      }
      const b = el('button', 'pa2-invitar', 'Responder'); b.type = 'button';
      b.addEventListener('click', () => {
        w.textContent = '';
        const t = el('textarea', 'pa2-op-ta'); t.maxLength = 240; t.rows = 3; t.placeholder = 'Le llega como aviso, con tu nombre (hasta 240 letras)';
        const lbl = el('label', 'pa2-op-play'); const chk = el('input'); chk.type = 'checkbox'; chk.checked = o.plataforma === 'android-app';
        lbl.append(chk, document.createTextNode(' Que el aviso le abra su opinión lista para copiarla en Google Play'));
        const acc = el('div', 'pa2-op-acc');
        const cancelar = el('button', 'pa2-invitar hecho', 'Cancelar'); cancelar.type = 'button';
        const mandar = el('button', 'pa2-invitar', 'Mandar'); mandar.type = 'button';
        cancelar.addEventListener('click', pintar);
        mandar.addEventListener('click', async () => {
          const texto = t.value.trim();
          if (texto.length < 2) return t.focus();
          mandar.disabled = true; mandar.textContent = 'Mandando…';
          try {
            const r = await fetch('/puente/api/admin/opinion/responder', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: o.id, texto, play: chk.checked }) });
            const j = await r.json().catch(() => null);
            if (!r.ok) throw new Error((j && j.error) || 'No se pudo.');
            o.respuesta = texto; o.respondida = j.respondida; pintar();
          } catch (err) { mandar.disabled = false; mandar.textContent = 'Mandar'; if (window.app && window.app._showToast) window.app._showToast(err.message || 'No se pudo.', 'error'); }
        });
        acc.append(cancelar, mandar); w.append(t, lbl, acc); t.focus();
      });
      w.appendChild(b);
    };
    pintar();
    return w;
  }
  function pintarApp(box, d) {
    const sc = box.parentNode, scroll = sc ? sc.scrollTop : 0; // (la que se desplaza es la vista)
    box.textContent = '';
    const R = d.resumen, P = d.prueba;
    // 1. En pocas palabras, y lo que pide Google
    const ul = el('ul', 'pe-resumen');
    ul.appendChild(frase([['b', fmt(R.testers)], R.testers === 1 ? ' persona abrió' : ' personas abrieron', ' la app de Google Play desde que se mide (tienen la medalla 📱 Tester de la app)', R.nuevos7 ? `; ${fmt(R.nuevos7)} en los últimos 7 días.` : '.']));
    ul.appendChild(frase(['Hoy la usaron ', ['b', fmt(R.activosHoy)], R.activosHoy === 1 ? ' persona' : ' personas', R.minHoy ? ` (${duracion(R.minHoy)} en total)` : '', '; en los últimos 7 días, ', ['b', fmt(R.activos7)], R.min7 ? ` (${duracion(R.min7)})` : '', '.']));
    const faltan = Math.max(0, 14 - P.transcurridos);
    ul.appendChild(frase(['Google pide por lo menos ', ['b', String(P.minimo)], ' testers durante 14 días: van ', ['b', String(P.transcurridos)], ' de 14' + (faltan ? ` (se puede volver a pedir producción el ${P.hasta.slice(8, 10)}/${P.hasta.slice(5, 7)})` : ' (ya se puede volver a pedir producción)') + '.']));
    if (R.apk7) ul.appendChild(frase(['Además, ', ['b', fmt(R.apk7)], R.apk7 === 1 ? ' persona usó' : ' personas usaron', ' la app que se baja de la página (no cuenta para Google).']));
    box.appendChild(tarjeta('En pocas palabras', ul, 'pe-ancha pe-resumen-caja'));

    // 2. Los totales
    const tot = el('div', 'pe-totales');
    const dato = (l, v, nota) => { const c = el('div', 'pe-total'); c.append(el('div', 'pe-total-l', l), el('div', 'pe-total-n', v)); if (nota) c.appendChild(el('div', 'pe-nota', nota)); tot.appendChild(c); };
    dato('Testers', fmt(R.testers), 'Abrieron la app de Play');
    dato('Hoy en la app', fmt(R.activosHoy), R.minHoy ? duracion(R.minHoy) : '');
    dato('Últimos 7 días', fmt(R.activos7), R.min7 ? duracion(R.min7) : '');
    dato('Últimos 14 días', fmt(R.activos14), 'Usaron la app de Play');
    dato('Prueba de Google', P.transcurridos + ' / 14 días', `Mínimo ${P.minimo} testers`);
    box.appendChild(tot);

    // 3. Por dia
    const g = el('div');
    g.innerHTML = barritas(d.serie.play, d.serie.dias.map(x => x.slice(8, 10) + '/' + x.slice(5, 7)), '#23a55a');
    g.appendChild(el('div', 'pe-nota', `Personas que usaron la app de Google Play cada día. La línea de Google: ${P.minimo} o más.`));
    box.appendChild(tarjeta('Cada día, en la app', g, 'pe-ancha'));

    // 3b. Por donde llegaron
    const org = Object.entries(d.origenes || {}).sort((a, b) => b[1] - a[1]);
    if (org.length) {
      const og = el('div', 'pe-totales');
      for (const [k, n] of org) { const c = el('div', 'pe-total'); c.append(el('div', 'pe-total-l', ORIGEN_APP[k] || k), el('div', 'pe-total-n', fmt(n))); og.appendChild(c); }
      const cuerpoOg = el('div'); cuerpoOg.append(og, el('div', 'pe-nota', 'Por dónde llegó cada tester. Se sabe desde el 19/11: la página /tester (y de qué sitio venían), el cartel del chat, el aviso de CV Chat (Invitar) o el mail a los testers. Para un tuit, usá https://circulovicioso.club/tester?de=x y para un mensaje en Discord ?de=discord.'));
      box.appendChild(tarjeta('Por dónde llegaron', cuerpoOg, 'pe-ancha'));
    }

    // 4. Los testers
    const t = el('div', 'pe-tabla');
    const cab = ['Tester', 'Llegó por', 'Última vez', 'Días (de 14)', 'Tiempo (14 días)', 'Hoy', 'Lo que más usa', 'Opiniones', ''];
    const fila = (celdas, cls) => { const f = el('div', 'pe-tabla-fila' + (cls ? ' ' + cls : '')); f.style.gridTemplateColumns = 'minmax(9rem, 1.6fr) minmax(7rem, 1fr) minmax(5.5rem, 1fr) minmax(4.5rem, .7fr) minmax(5.5rem, 1fr) minmax(4rem, .7fr) minmax(9rem, 2fr) minmax(4.5rem, .7fr) minmax(8rem, 1fr)'; for (const c of celdas) { const x = el('span'); if (c instanceof Node) x.appendChild(c); else x.textContent = c; f.appendChild(x); } return f; };
    t.appendChild(fila(cab, 'pe-tabla-cab'));
    if (!d.testers.length) t.appendChild(el('div', 'pm-sin', 'Todavía nadie abrió la app de Google Play desde que se mide.'));
    for (const x of d.testers) {
      t.appendChild(fila([personaApp(x), ORIGEN_APP[x.llego] || (x.llego ? x.llego : 'Sin dato'), haceApp(x.ultimo), x.dias14 + (x.dias14 >= 7 ? ' 🔥' : ''), x.min14 ? duracion(x.min14) : '—', x.minHoy ? duracion(x.minHoy) : '—',
        x.top.length ? x.top.map(s => `${s.que} (${duracion(s.min)})`).join(' · ') : '—', x.opiniones ? String(x.opiniones) : '—', botonOpinar(x)], x.ultimoDia === d.hoy ? 'pa2-hoy' : ''));
    }
    const ct = el('div', 'pa2-scroll'); ct.appendChild(t);
    ct.appendChild(el('div', 'pe-nota', '"Pedir opinión": CV Chat le avisa (campanita y celular) que deje su opinión en Google Play, en los comentarios privados de la prueba, que son los que ve Google (una vez por día como mucho). El tiempo es el que tuvieron la app a la vista y en uso. "Lo que más usa" son las secciones en las que más tiempo pasaron (canales, juegos, mensajes directos, foro). Tocá un nombre para ver su perfil y mandarle un mensaje.'));
    box.appendChild(tarjeta(`Los testers (${fmt(d.testers.length)})`, ct, 'pe-ancha'));

    // 5. A quienes invitar
    const ci = el('div', 'pe-tabla');
    const filaC = (celdas, cls) => { const f = el('div', 'pe-tabla-fila' + (cls ? ' ' + cls : '')); f.style.gridTemplateColumns = 'minmax(9rem, 1.6fr) minmax(6rem, 1fr) minmax(4rem, .6fr) minmax(8rem, 1.3fr) minmax(7.5rem, 1fr)'; for (const c of celdas) { const x = el('span'); if (c instanceof Node) x.appendChild(c); else x.textContent = c; f.appendChild(x); } return f; };
    ci.appendChild(filaC(['Persona', 'En CV Chat (14 días)', 'Días', 'Nota', ''], 'pe-tabla-cab'));
    if (!d.candidatos.length) ci.appendChild(el('div', 'pm-sin', 'Todavía nadie: la lista se va llenando a medida que la gente entra desde el navegador de su celular Android.'));
    for (const x of d.candidatos) ci.appendChild(filaC([personaApp(x), duracion(x.min7), String(x.dias7), x.apk ? 'Usa la app del APK: que se pase a la de Play' : '', botonInvitar(x)]));
    const cc = el('div', 'pa2-scroll'); cc.appendChild(el('div', 'pe-nota pa2-explica', 'Usan CV Chat desde el navegador de un celular Android (no la app) y todavía no son testers: son los más fáciles de sumar. Se sabe desde el 19/11, así que la lista se va llenando.')); cc.appendChild(ci);
    if (d.otros && d.otros.length) {
      const co = el('div', 'pe-tabla');
      co.appendChild(filaC(['Persona', 'En CV Chat (14 días)', 'Días', 'Nota', ''], 'pe-tabla-cab'));
      for (const x of d.otros) co.appendChild(filaC([personaApp(x), duracion(x.min7), String(x.dias7), x.apk ? 'Usa la app del APK: que se pase a la de Play' : '', botonInvitar(x)]));
      cc.append(el('div', 'pa2-subtitulo', `Otros que usan mucho CV Chat (${fmt(d.otros.length)})`), el('div', 'pe-nota pa2-explica', 'Los que más usaron CV Chat en las últimas 2 semanas, sin el dato de desde qué dispositivo (puede ser la PC o un iPhone). Invitalos si sabés que tienen Android.'), co);
    }
    cc.appendChild(el('div', 'pe-nota', '"Invitar": CV Chat le manda un aviso a su campanita y al celular con el enlace a circulovicioso.club/tester (una vez por día como mucho).'));
    box.appendChild(tarjeta(`A quiénes invitar (${fmt(d.candidatos.length)} desde Android)`, cc, 'pe-ancha'));

    // 6. Opiniones
    const op = el('div', 'pa2-opiniones');
    if (!d.opiniones.length) op.appendChild(el('div', 'pm-sin', 'Todavía no llegó ninguna opinión.'));
    for (const o of d.opiniones) {
      const c = el('div', 'pa2-opinion');
      const cab2 = el('div', 'pa2-op-cab');
      cab2.append(personaApp({ id: o.user_id, nombre: o.nombre }), el('span', 'pa2-op-meta', [o.puntaje ? '★'.repeat(o.puntaje) + '☆'.repeat(5 - o.puntaje) : '', o.plataforma === 'android-app' ? 'app de Android' + (o.version ? ' ' + o.version : '') : (o.plataforma || 'web'), haceApp(o.cuando)].filter(Boolean).join(' · ')));
      c.append(cab2, el('div', 'pa2-op-texto', o.texto));
      c.appendChild(respuestaOpinion(o));
      op.appendChild(c);
    }
    box.appendChild(tarjeta('Lo que opinan', op, 'pe-ancha'));
    box.appendChild(el('div', 'pe-nota pa2-al-dia', 'Se actualiza sola cada 30 segundos · ' + new Date(d.ahora).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })));
    if (sc) sc.scrollTop = scroll;
  }
  // Pestaña "Mudanza" (mudanza-plan.js): el cronograma que el servidor cumple solo, como va, y los
  // botones para pausar, posponer, hacer un paso ahora, cambiar un texto o deshacer lo de Discord
  function armarVistaMudanza() {
    const v = el('div', 'pmz-vista'); v.hidden = true;
    v.appendChild(el('div', 'pmz-cuerpo'));
    return v;
  }
  const fechaMz = (ms) => new Date(ms).toLocaleString('es-AR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' });
  const ESTADOS_MZ = { pendiente: 'Programado', 'en curso': 'En curso', hecho: 'Hecho', error: 'Con error', vencido: 'Se salteó', salteado: 'Salteado' };
  async function mudanzaApi(body) {
    const r = await fetch('/puente/api/mudanza', body
      ? { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { headers: { Authorization: 'Bearer ' + token() } });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error((d && d.error) || 'No se pudo.');
    return d;
  }
  function cargarMudanza(datos) {
    const cuerpo = page && page.querySelector('.pmz-cuerpo');
    if (!cuerpo) return;
    if (!datos) {
      if (!cuerpo.childNodes.length) cuerpo.appendChild(el('div', 'pm-sin', 'Cargando…'));
      mudanzaApi().then(cargarMudanza).catch(e => { cuerpo.textContent = ''; cuerpo.appendChild(el('div', 'pm-sin', e.message)); });
      return;
    }
    const aviso = (t) => { if (window.app && window.app._showToast) window.app._showToast(t, 'error'); };
    const hacer = async (body, pregunta) => {
      if (pregunta && !(await cvConfirmar(pregunta))) return;
      mudanzaApi(body).then(d => { cargarMudanza(d); if (body.accion === 'ejecutar') setTimeout(() => cargarMudanza(), 4000); }).catch(e => aviso(e.message));
    };
    cuerpo.textContent = '';
    // Como esta y los botones generales
    const cab = el('div', 'pmz-cab');
    cab.appendChild(el('div', 'pmz-estado' + (datos.estado === 'activo' ? ' activo' : ''),
      datos.estado === 'activo' ? 'En marcha: el servidor cumple el cronograma solo, aunque nadie tenga la compu prendida.' : 'En pausa: no se hace nada hasta que lo reanudes.'));
    if (datos.ensayo) cab.appendChild(el('div', 'pmz-ensayo', 'Copia de prueba: no toca Discord ni manda emails, solo anota lo que haría.'));
    if (datos.esperarPlay) cab.appendChild(el('div', 'pmz-ensayo', 'El anuncio principal espera a que la app esté publicada en Google Play: si a esa hora todavía no está, todo lo que falta se corre un día.'));
    const acc = el('div', 'pmz-acciones');
    const boton = (txt, cls, fn) => { const b = el('button', 'pmz-btn' + (cls ? ' ' + cls : ''), txt); b.type = 'button'; b.addEventListener('click', fn); acc.appendChild(b); };
    boton(datos.estado === 'activo' ? 'Pausar todo' : 'Reanudar', datos.estado === 'activo' ? '' : 'pmz-azul', () => hacer({ accion: datos.estado === 'activo' ? 'pausar' : 'reanudar' }));
    boton('Posponer una semana', '', () => hacer({ accion: 'posponer', dias: 7 }, 'Se corre una semana todo lo que falta. Las fechas escritas con {corte} se acomodan solas; si escribiste otras a mano, después revisá esos textos. ¿Seguimos?'));
    if (datos.soloLectura || datos.lento) boton('Deshacer en Discord', 'pmz-rojo', () => hacer({ accion: 'deshacer' }, 'Los permisos y el modo lento de Discord vuelven a como estaban antes de la mudanza. ¿Seguimos?'));
    cab.appendChild(acc);
    cuerpo.appendChild(cab);
    // Numeros
    const n = datos.numeros || {};
    const nums = el('div', 'pm-resumen pmz-numeros');
    for (const [num, label] of [[n.discordPorcentaje + '%', 'escrito desde Discord (7 días)'], [n.enDiscordConCuenta, 'escriben en Discord teniendo cuenta'],
      [n.enDiscordSinCuenta, 'escriben en Discord sin cuenta'], [n.cuentas, 'cuentas en CV Chat'], [n.fundadores, 'fundadores'], [n.privados + ' · ' + n.emails, 'privados · emails mandados']]) {
      const d = el('div', 'pm-dato'); d.append(el('div', 'pm-dato-n', String(num)), el('div', 'pm-dato-l', label)); nums.appendChild(d);
    }
    cuerpo.appendChild(nums);
    // El cronograma
    const lista = el('div', 'pmz-pasos');
    for (const p of datos.pasos || []) {
      const fila = el('div', 'pmz-paso pmz-' + p.estado.replace(' ', '-'));
      const top = el('div', 'pmz-paso-top');
      top.append(el('span', 'pmz-cuando', fechaMz(p.cuando)), el('span', 'pmz-nombre', p.nombre), el('span', 'pmz-chip', ESTADOS_MZ[p.estado] || p.estado));
      fila.appendChild(top);
      if (p.detalle) fila.appendChild(el('div', 'pmz-detalle', p.detalle + (p.hecho ? ' · ' + fechaMz(p.hecho) : '')));
      const ops = el('div', 'pmz-paso-ops');
      const link = (txt, fn) => { const b = el('button', 'pmz-link', txt); b.type = 'button'; b.addEventListener('click', fn); ops.appendChild(b); };
      if (p.texto) link(p.estado === 'pendiente' ? 'Ver o cambiar el texto' : 'Ver el texto', () => editor(fila, p));
      if (p.estado === 'pendiente') {
        link('Hacerlo ahora', () => hacer({ accion: 'ejecutar', clave: p.clave }, '¿Hacer "' + p.nombre + '" ahora, sin esperar al ' + fechaMz(p.cuando) + '?'));
        link('Saltear', () => hacer({ accion: 'saltear', clave: p.clave }, '¿Saltear "' + p.nombre + '"? No se va a hacer.'));
      }
      if (ops.childNodes.length) fila.appendChild(ops);
      lista.appendChild(fila);
    }
    cuerpo.appendChild(lista);
    function editor(fila, p) {
      const ya = fila.querySelector('.pmz-editor');
      if (ya) { ya.remove(); return; }
      const box = el('div', 'pmz-editor');
      const ta = el('textarea', 'pmz-texto'); ta.value = p.texto; ta.readOnly = p.estado !== 'pendiente'; ta.rows = Math.min(16, p.texto.split('\n').length + 2);
      box.appendChild(ta);
      box.appendChild(el('div', 'pmz-ayuda', '{enlace} es el enlace para pasarse; {corte} es el día del corte ("martes 1/12") y {corte_fecha} solo la fecha ("1/12"); {play} es la app en Google Play; {cuentas} y {fundadores} se completan solos al mandarlo.'));
      if (p.estado === 'pendiente') { const g = el('button', 'pmz-btn pmz-azul', 'Guardar el texto'); g.type = 'button'; g.addEventListener('click', () => hacer({ accion: 'texto', clave: p.clave, texto: ta.value })); box.appendChild(g); }
      fila.appendChild(box);
    }
  }

  // Pestaña "Marketplace" (mercado.js, /admin): numeros, ventas con lo que opinaron, las publicaciones de
  // cada uno, denuncias y reputacion. Tocar una publicacion la abre en el Marketplace
  // ── De donde llega la gente (origenes.js), dentro de "Estadisticas" ──
  const COLORES_ORIGEN = ['#5865f2', '#3ba55d', '#f0b232', '#ee2d6f', '#9b84ec', '#80848e', '#4e5058'];
  const estimadoTxt = 'Las cuentas de antes de que se empezara a anotar (el 1/11/2026) están estimadas: quien entró con Discord o con el foro, o los vinculó al crear la cuenta, vino de ahí.';
  function nuevosPorOrigen(d) {
    const colorDe = new Map(d.serie.map((s, i) => [s.fuente, s.fuente === 'Sin dato' ? '#3a3940' : COLORES_ORIGEN[i % COLORES_ORIGEN.length]]));
    const g = el('div');
    const ley = el('div', 'pe-leyenda po-leyenda');
    for (const s of d.serie) { const sp = el('span'); const i = el('i'); i.style.background = colorDe.get(s.fuente); sp.append(i, s.fuente); ley.appendChild(sp); }
    const graf = el('div'); graf.innerHTML = barras(d.serie.map(s => s.v), d.etiquetas, d.paso, d.serie.map(s => colorDe.get(s.fuente)));
    g.append(ley, graf);
    if (d.estimadas) g.appendChild(el('div', 'pe-nota', estimadoTxt));
    return tarjeta('Nuevos miembros, según de dónde llegaron', g, 'pe-ancha');
  }
  function pintarOrigen(box, d) {
    // Cada fuente: cuentas, visitas y cuantos de los que llegaron se crearon la cuenta
    const lista = el('div');
    const maxF = Math.max(1, ...d.fuentes.map(f => f.cuentas));
    for (const f of d.fuentes) {
      // Que parte de las visitas termino en una cuenta: solo con las cuentas anotadas (las estimadas son de
      // antes de que se contaran las visitas) y si da algo con sentido; si no, solo cuantas visitas hubo
      const medidas = f.cuentas - (f.estimadas || 0);
      const nVis = fmt(f.visitas) + (f.visitas === 1 ? ' visita' : ' visitas');
      const pct = !f.visitas ? '' : medidas > 0 && medidas <= f.visitas ? ' · ' + Math.round((medidas / f.visitas) * 100) + '% de ' + nVis : ' · ' + nVis;
      const est = f.estimadas ? ' (' + (f.estimadas === f.cuentas ? 'estimado' : fmt(f.estimadas) + ' estimadas') + ')' : '';
      lista.appendChild(filaBarra(f.fuente, f.cuentas, maxF, fmt(f.cuentas) + (f.cuentas === 1 ? ' cuenta' : ' cuentas') + est + pct));
    }
    if (!d.fuentes.length) lista.appendChild(el('div', 'pe-nota', 'Todavía no hay datos en este período.'));
    box.appendChild(tarjeta('De dónde llegan los nuevos', lista));
    const vis = el('div'); vis.innerHTML = barras([d.visitasSerie], d.etiquetas, d.paso, ['#f0b232']);
    vis.appendChild(el('div', 'pe-nota', 'Navegadores que llegaron a la web, el foro o el chat desde algún lado (sin contar a los miembros que ya tenían la sesión abierta).'));
    box.appendChild(tarjeta(d.paso === 'dia' ? 'Visitas por día' : d.paso === 'semana' ? 'Visitas por semana' : 'Visitas por mes', vis));
    // Los sitios y las campañas
    if (d.detalles.length) {
      const det = el('div');
      const maxD = Math.max(1, ...d.detalles.map(x => x.cuentas));
      for (const x of d.detalles) det.appendChild(filaBarra(x.detalle, x.cuentas, maxD, fmt(x.cuentas)));
      box.appendChild(tarjeta('Sitios y enlaces', det));
    }
    // Los enlaces con etiqueta (?de=x3): cuántos entraron por cada publicación y cuántos se crearon la cuenta
    if (d.enlaces && d.enlaces.length) {
      const enl = el('div');
      const maxE = Math.max(1, ...d.enlaces.map(x => x.visitas));
      for (const x of d.enlaces) enl.appendChild(filaBarra('de=' + x.enlace, x.visitas, maxE, (x.visitas ? fmt(x.visitas) + (x.visitas === 1 ? ' visita' : ' visitas') + ' · ' : '') + fmt(x.cuentas) + (x.cuentas === 1 ? ' cuenta' : ' cuentas')));
      enl.appendChild(el('div', 'pe-nota', 'Las visitas de cada enlace se cuentan desde el 21/12/2026.'));
      box.appendChild(tarjeta('Enlaces con etiqueta', enl));
    }
    // Los enlaces de canales (el botón de la cadenita): cuántos entraron por cada uno y desde dónde
    if (d.canales && d.canales.length) {
      const can = el('div');
      const maxC = Math.max(1, ...d.canales.map(x => x.visitas));
      for (const x of d.canales) {
        can.appendChild(filaBarra(x.canal, x.visitas, maxC, fmt(x.visitas) + (x.visitas === 1 ? ' visita' : ' visitas') + (x.cuentas ? ' · ' + fmt(x.cuentas) + (x.cuentas === 1 ? ' cuenta' : ' cuentas') : '')));
        if (x.fuentes) can.appendChild(el('div', 'pe-nota', 'Desde: ' + x.fuentes));
      }
      can.appendChild(el('div', 'pe-nota', 'Para saber de qué publicación vino cada uno, agregale al enlace una etiqueta: &de=x, &de=whatsapp, &de=instagram...'));
      box.appendChild(tarjeta('Enlaces a canales', can));
    }
    // Las ultimas cuentas, una por una
    const rec = el('div', 'po-lista');
    for (const r of d.recientes) {
      const f = el('div', 'po-item');
      const av = el('div', 'pm-avatar');
      if (r.avatar) { const im = el('img'); im.src = r.avatar; im.alt = ''; im.loading = 'lazy'; av.appendChild(im); } else av.textContent = String(r.nombre).charAt(0).toUpperCase();
      const info = el('div', 'po-info');
      info.append(el('div', 'pm-n1', r.nombre + ' · ' + r.fuente + (r.estimado ? ' (estimado)' : '')), el('div', 'pm-n2', [r.detalle, r.campania, r.dispositivo, r.aterrizaje ? 'entró por ' + r.aterrizaje : '', ago(r.desde)].filter(Boolean).join(' · ')));
      f.append(av, info);
      f.title = fecha(r.desde);
      f.addEventListener('click', () => { const app = window.app; if (!app || !app.socket) return; app._isHoverPopup = false; app._hoverTarget = null; app._profilePopupAnchor = av; app.socket.emit('get-user-profile', { userId: r.id }); });
      rec.appendChild(f);
    }
    if (!d.recientes.length) rec.appendChild(el('div', 'pe-nota', 'No hay cuentas nuevas en este período.'));
    box.appendChild(tarjeta('Los nuevos, uno por uno', rec, 'pe-ancha'));
    // Enlaces con etiqueta: para saber cuantos llegan por WhatsApp, Telegram o una publicacion
    const arma = el('div', 'po-arma');
    const nombre = el('input', 'pm-buscar po-etiqueta'); nombre.type = 'text'; nombre.placeholder = 'Etiqueta: whatsapp, x, instagram, video-220…'; nombre.maxLength = 40;
    const dest = el('select', 'pm-orden po-destino');
    const dom = d.dominio || 'circulovicioso.club';
    for (const [v, label] of [['https://' + dom + '/', 'La página de inicio'], ['https://chat.' + dom + '/?registro=1&', 'Crear una cuenta en CV Chat'], ['https://foro.' + dom + '/', 'El foro']]) {
      const o = el('option', null, label); o.value = v; dest.appendChild(o);
    }
    const sale = el('div', 'po-sale');
    const copiar = el('button', 'pe-rango', 'Copiar'); copiar.type = 'button';
    const armar = () => {
      const tag = nombre.value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const base = dest.value;
      sale.textContent = tag ? base + (base.endsWith('&') ? '' : '?') + 'de=' + tag : 'Escribí una etiqueta';
      copiar.disabled = !tag;
    };
    nombre.addEventListener('input', armar); dest.addEventListener('change', armar);
    copiar.addEventListener('click', () => { const t = sale.textContent; if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => { if (window.app && window.app._showToast) window.app._showToast('Enlace copiado', 'success'); }); });
    const filaB = el('div', 'po-fila'); filaB.append(nombre, dest);
    const filaS = el('div', 'po-fila'); filaS.append(sale, copiar);
    arma.append(filaB, filaS, el('div', 'pe-nota', 'WhatsApp y Telegram no dicen de dónde viene la gente: con un enlace así, todo el que entre por ahí queda anotado con esa etiqueta.'));
    armar();
    box.appendChild(tarjeta('Armá un enlace con etiqueta', arma, 'pe-ancha'));
  }

  function armarVistaMarketplace() {
    const v = el('div', 'pk-vista'); v.hidden = true;
    const barra = el('div', 'pe-barra');
    barra.appendChild(el('div', 'pm-sub', 'Marketplace'));
    const act = el('button', 'pe-rango', 'Actualizar'); act.type = 'button'; act.addEventListener('click', () => cargarMarketplace(true));
    barra.appendChild(act);
    v.append(barra, el('div', 'pk-cuerpo'));
    return v;
  }
  const fechaMk = (ms) => (ms ? new Date(ms).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' }) : '—');
  const precioMk = (it) => (it.precio == null ? 'A convenir' : ({ ARS: '$', USD: 'US$', USDT: 'USDT ' }[it.moneda] || '$') + fmt(it.precio));
  const quienMk = (p) => (p ? p.nombre + (p.usuario && p.usuario !== p.nombre ? ' (@' + p.usuario + ')' : '') : 'alguien que ya no está');
  const ESTADO_PUB = { activa: 'Activa', vendida: 'Vendida', borrada: 'Borrada' };
  const ESTADO_VENTA = { pendiente: 'Esperando que el comprador confirme', confirmada: 'Confirmada', rechazada: 'El comprador dijo que no' };
  function cargarMarketplace(forzar) {
    const cuerpo = page && page.querySelector('.pk-cuerpo');
    if (!cuerpo || (cuerpo.childNodes.length && !forzar)) return;
    cuerpo.textContent = ''; cuerpo.appendChild(el('div', 'pm-sin', 'Cargando…'));
    fetch('/puente/api/mercado/admin', { headers: { Authorization: 'Bearer ' + token() } })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(d => { if (page) pintarMarketplace(cuerpo, d); })
      .catch(() => { if (page) { cuerpo.textContent = ''; cuerpo.appendChild(el('div', 'pm-sin', 'No se pudo cargar la actividad del Marketplace.')); } });
  }
  // Las monedas del Marketplace (monedas-mercado.js): las ventas que esperan sus 7 dias y las que tienen señales
  // de ser falsas ("Para revisar": no se pagan solas). Lo pagado no se quita.
  function monedasMk(box, abrir) {
    const c = tarjeta('CV Coins: ventas para revisar', el('div', 'pm-sin', 'Cargando…'), 'pe-ancha');
    box.appendChild(c);
    const cuerpo = c.lastChild;
    const fecha = (ms) => new Date(ms).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' });
    const ESTADO = { revisar: 'Para revisar', espera: 'Se paga sola', aprobado: 'Pagar igual', pagado: 'Pagada', no: 'No se paga' };
    const pintar = (d) => {
      cuerpo.textContent = '';
      const pend = d.ventas.filter(v => v.estado === 'revisar' || v.estado === 'espera' || v.estado === 'aprobado');
      cuerpo.appendChild(el('div', 'pe-nota', 'Este mes el Marketplace pagó ' + fmt(d.mes.monedas) + ' CV Coins a ' + fmt(d.mes.personas) + (d.mes.personas === 1 ? ' persona' : ' personas') +
        ' (tope: ' + d.tope + ' por persona). Las ventas se pagan a los 7 días; las que tienen señales esperan a que las revises.'));
      if (!d.ventas.length) { cuerpo.appendChild(el('div', 'pe-nota', 'Todavía no hay ventas confirmadas desde que el Marketplace paga CV Coins.')); return; }
      if (!pend.length) cuerpo.appendChild(el('div', 'pe-nota', 'No hay ventas esperando.'));
      for (const v of d.ventas) {
        const f = el('div', 'pmz-paso');
        const top = el('div', 'pmz-paso-top');
        const t = el('button', 'pk-link', v.titulo); t.type = 'button'; t.title = 'Abrir en el Marketplace'; t.addEventListener('click', () => abrir(v.item));
        top.append(el('span', 'pmz-cuando', fecha(v.t)), t, el('span', 'pmz-chip', ESTADO[v.estado] || v.estado));
        f.appendChild(top);
        const det = [quienMk(v.vende) + ' le vendió a ' + quienMk(v.compra)];
        if (v.estado === 'espera' || v.estado === 'aprobado') det.push('se paga el ' + fecha(v.pagarEn));
        if (v.nota) det.push(v.nota + (v.resueltoPor ? ' · ' + v.resueltoPor : ''));
        f.appendChild(el('div', 'pmz-detalle', det.join(' · ')));
        if (v.senales.length) f.appendChild(el('div', 'pmz-detalle', '⚠️ ' + v.senales.join(' · ')));
        const accion = v.estado === 'revisar' ? ['pagar', 'Pagar igual'] : (v.estado === 'espera' || v.estado === 'aprobado') ? ['no', 'No pagar'] : null;
        if (accion) {
          const b = el('button', 'pm-filtro', accion[1]); b.type = 'button';
          b.addEventListener('click', () => {
            b.disabled = true;
            fetch('/puente/api/admin/mercado-monedas', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ clave: v.clave, accion: accion[0] }) })
              .then(r => r.json().catch(() => ({}))).then(x => { if (x && x.ok) pintar(x); else { b.disabled = false; b.textContent = (x && x.error) || 'No se pudo'; } })
              .catch(() => { b.disabled = false; });
          });
          f.appendChild(b);
        }
        cuerpo.appendChild(f);
      }
    };
    fetch('/puente/api/admin/mercado-monedas', { headers: { Authorization: 'Bearer ' + token() } })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status))).then(d => { if (c.isConnected) pintar(d); })
      .catch(() => { cuerpo.textContent = ''; cuerpo.appendChild(el('div', 'pm-sin', 'No se pudieron cargar las CV Coins del Marketplace.')); });
  }
  function pintarMarketplace(box, d) {
    box.textContent = '';
    const abrir = (id) => { close(); setTimeout(() => { const a = document.createElement('a'); a.href = location.origin + '/app?mercado=' + id; document.body.appendChild(a); a.click(); a.remove(); }, 50); };
    const enlace = (it) => { const a = el('button', 'pk-link', it.titulo); a.type = 'button'; a.title = 'Abrir en el Marketplace'; a.addEventListener('click', () => abrir(it.id)); return a; };
    monedasMk(box, abrir);
    const R = d.resumen;
    const tot = el('div', 'pe-totales');
    for (const [n, label] of [[R.activas, 'Publicaciones activas'], [R.vendidas, 'Marcadas como vendidas'], [R.ventasConfirmadas, 'Ventas confirmadas'],
      [R.ventasPendientes, 'Ventas sin confirmar'], [R.opinionesPositivas + ' 👍 · ' + R.opinionesNegativas + ' 👎', 'Opiniones'], [R.denuncias, 'Denuncias'],
      [R.guardados, 'Guardadas por alguien'], [R.personas, 'Personas que usaron el Marketplace']]) {
      const c = el('div', 'pe-total'); c.appendChild(el('div', 'pe-total-l', label));
      const f = el('div', 'pe-total-fila'); f.appendChild(el('span', 'pe-total-n', typeof n === 'number' ? fmt(n) : n)); c.appendChild(f);
      tot.appendChild(c);
    }
    box.appendChild(tot);
    // Ventas, con lo que se escribieron
    const vs = el('div');
    for (const v of d.ventas) {
      const f = el('div', 'pmz-paso pk-venta pk-' + v.estado);
      const top = el('div', 'pmz-paso-top');
      top.append(el('span', 'pmz-cuando', fechaMk(v.creado)), enlace(v.item), el('span', 'pk-precio', precioMk(v.item)), el('span', 'pmz-chip', ESTADO_VENTA[v.estado] || v.estado));
      f.appendChild(top);
      f.appendChild(el('div', 'pmz-detalle', 'Vendió ' + quienMk(v.vendedor) + ' · compró ' + quienMk(v.comprador)));
      for (const o of v.opiniones) {
        const op = el('div', 'pk-opinion' + (o.positiva ? '' : ' pk-mala'));
        op.append(el('span', 'pk-op-q', (o.positiva ? '👍 ' : '👎 ') + quienMk(o.de) + ' sobre ' + quienMk(o.para) + ' (' + (o.rol === 'vendedor' ? 'como vendedor' : 'como comprador') + ') · ' + fechaMk(o.creado)));
        if (o.comentario) op.appendChild(el('div', 'pk-op-t', '“' + o.comentario + '”'));
        f.appendChild(op);
      }
      if (v.estado === 'confirmada' && v.opiniones.length < 2) f.appendChild(el('div', 'pmz-detalle', v.opiniones.length ? 'Falta que opine uno de los dos.' : 'Todavía no opinó ninguno.'));
      vs.appendChild(f);
    }
    if (!d.ventas.length) vs.appendChild(el('div', 'pe-nota', 'Todavía nadie marcó una venta a otra persona del club (eso es lo que habilita confirmar y opinar).'));
    if (d.fuera.length) {
      vs.appendChild(el('div', 'pk-sub', 'Marcadas como "vendido fuera de la app" (sin comprador, así que sin opiniones)'));
      for (const it of d.fuera) {
        const f = el('div', 'pmz-paso pk-fuera'); const top = el('div', 'pmz-paso-top');
        top.append(el('span', 'pmz-cuando', it.vendidaEn ? fechaMk(it.vendidaEn) : 'fecha no anotada'), enlace(it), el('span', 'pk-precio', precioMk(it)));
        f.append(top, el('div', 'pmz-detalle', 'De ' + quienMk(it.vendedor)));
        vs.appendChild(f);
      }
    }
    box.appendChild(tarjeta('Ventas y opiniones', vs, 'pe-ancha'));
    // Denuncias
    if (d.denuncias.length) {
      const dn = el('div');
      for (const x of d.denuncias) {
        const f = el('div', 'pmz-paso pk-denuncia'); const top = el('div', 'pmz-paso-top');
        top.append(el('span', 'pmz-cuando', fechaMk(x.creado)), enlace(x.item), el('span', 'pmz-chip', x.item.oculta ? 'Oculta' : ESTADO_PUB[x.item.estado] || x.item.estado));
        f.append(top, el('div', 'pmz-detalle', 'Denunció ' + quienMk(x.de) + (x.motivo ? ': “' + x.motivo + '”' : ' (sin motivo)')));
        dn.appendChild(f);
      }
      box.appendChild(tarjeta('Denuncias', dn, 'pe-ancha'));
    }
    // Personas: lo que publico cada una y su reputacion
    const ps = el('div', 'pk-tabla');
    const cab = el('div', 'pk-fila pk-cab'); for (const t of ['Persona', 'Publicó', 'Activas', 'Ventas', 'Compras', 'Reputación']) cab.appendChild(el('span', '', t)); ps.appendChild(cab);
    for (const x of d.personas) {
      const f = el('div', 'pk-fila');
      f.append(el('span', 'pk-nombre', quienMk(x.persona)), el('span', '', fmt(x.publicaciones)), el('span', '', fmt(x.activas)), el('span', '', fmt(x.ventas)), el('span', '', fmt(x.compras)),
        el('span', '', x.porcentaje == null ? 'sin opiniones' : x.porcentaje + '% · ' + x.positivas + ' 👍 ' + x.negativas + ' 👎'));
      ps.appendChild(f);
    }
    box.appendChild(tarjeta('Personas', ps, 'pe-ancha'));
    // Todas las publicaciones de CV Chat
    const pb = el('div');
    for (const it of d.publicaciones) {
      const f = el('div', 'pmz-paso pk-pub pk-' + it.estado + (it.vencida ? ' pk-vencida' : ''));
      const top = el('div', 'pmz-paso-top');
      top.append(el('span', 'pmz-cuando', fechaMk(it.creado)), it.estado === 'borrada' ? el('span', 'pmz-nombre', it.titulo) : enlace(it), el('span', 'pk-precio', precioMk(it)),
        el('span', 'pmz-chip', it.oculta ? 'Oculta' : it.vencida ? 'Vencida' : ESTADO_PUB[it.estado] || it.estado));
      f.appendChild(top);
      const det = ['De ' + quienMk(it.vendedor), it.tipo === 'servicio' ? 'servicio' : it.condicion || 'producto', it.zona, it.fotos + (it.fotos === 1 ? ' foto' : ' fotos'),
        it.guardados ? 'guardada por ' + it.guardados : '', it.denuncias ? it.denuncias + (it.denuncias === 1 ? ' denuncia' : ' denuncias') : '',
        it.renovado !== it.creado ? 'renovada ' + fechaMk(it.renovado) : '', it.vendidaEn ? 'vendida ' + fechaMk(it.vendidaEn) : ''].filter(Boolean);
      f.appendChild(el('div', 'pmz-detalle', det.join(' · ')));
      pb.appendChild(f);
    }
    if (!d.publicaciones.length) pb.appendChild(el('div', 'pe-nota', 'Todavía no hay publicaciones.'));
    pb.appendChild(el('div', 'pe-nota', 'Los ' + fmt(R.delForo) + ' avisos que se habían traído de tejemanejes quedan guardados pero no se muestran.'));
    box.appendChild(tarjeta('Publicaciones (' + fmt(d.publicaciones.length) + ')', pb, 'pe-ancha'));
  }

  // ── En "Estadisticas": de donde es cada cuenta (geo.js), por la IP de su ultima conexion (aproximado). No depende
  // del periodo elegido: es la ultima ubicacion conocida de cada una ──
  let nombrePais = (cc) => cc;
  try { const dn = new Intl.DisplayNames(['es'], { type: 'region' }); nombrePais = (cc) => { try { return dn.of(cc) || cc; } catch { return cc; } }; } catch { /* sin Intl */ }
  let filtroPais = '';
  function pintarPaises(box, d) {
    if (d.sinBase) { box.appendChild(tarjeta('De dónde son', el('div', 'pe-nota', 'Todavía se está preparando la base de ubicaciones. Probá de nuevo en unos minutos.'))); return; }
    const N = d.conLugar, ar = d.paises.find(p => p.pais === 'AR');
    const afuera = d.paises.filter(p => p.pais !== 'AR');
    const nAfuera = afuera.reduce((s, p) => s + p.personas, 0);
    // 1. Por pais, con lo principal arriba (tocar uno abre la lista de su gente)
    const cp = el('div');
    const ul = el('ul', 'pe-resumen');
    ul.appendChild(frase(['Se sabe de dónde se conectan ', ['b', fmt(N)], ' de ' + fmt(d.total) + ' cuentas, de ', ['b', fmt(d.paises.length)], d.paises.length === 1 ? ' país.' : ' países.']));
    if (ar && nAfuera) ul.appendChild(frase([['b', pct(ar.personas, N) + '%'], ' en Argentina; afuera, sobre todo ', afuera.slice(0, 3).map(p => nombrePais(p.pais) + ' (' + fmt(p.personas) + ')').join(', ') + '.']));
    cp.appendChild(ul);
    for (const p of d.paises) {
      const f = filaBarra(nombrePais(p.pais), p.personas, d.paises[0].personas, fmt(p.personas) + ' · ' + fmt(p.activas) + ' en 30 días');
      f.style.cursor = 'pointer'; f.title = 'Ver solo a los de ' + nombrePais(p.pais);
      f.addEventListener('click', () => { filtroPais = filtroPais === p.pais ? '' : p.pais; abrirLista(); });
      cp.appendChild(f);
    }
    box.appendChild(tarjeta('De dónde son (por país)', cp));
    // 2. Argentina por provincia
    if (d.provincias.length) {
      const cv = el('div');
      for (const p of d.provincias) cv.appendChild(filaBarra(p.nombre, p.personas, d.provincias[0].personas, fmt(p.personas) + ' · ' + fmt(p.activas) + ' en 30 días'));
      box.appendChild(tarjeta('Argentina, por provincia', cv));
    }
    // 3. Cada persona: plegada (son cientos); se abre con el boton o tocando un pais
    const cab = ['Persona', 'País', 'Provincia', 'Ciudad', 'Última conexión', 'También desde'];
    const cl = el('div', 'pg-lista');
    const ver = el('button', 'pm-orden', 'Ver la lista (' + fmt(N) + ')'); ver.type = 'button';
    const elegir = el('select', 'pm-orden pg-elegir'); elegir.hidden = true;
    const op = (v, t) => { const o = el('option', '', t); o.value = v; return o; };
    elegir.appendChild(op('', 'Todos los países (' + fmt(N) + ')'));
    for (const p of d.paises) elegir.appendChild(op(p.pais, nombrePais(p.pais) + ' (' + fmt(p.personas) + ')'));
    elegir.addEventListener('change', () => { filtroPais = elegir.value; pintarLista(); });
    const tp = el('div', 'pe-tabla pj-personas'); tp.hidden = true;
    const fila = (celdas, cls) => { const f = el(cls === 'pe-tabla-cab' ? 'div' : 'button', 'pe-tabla-fila' + (cls ? ' ' + cls : '')); f.style.gridTemplateColumns = 'minmax(9rem, 1.6fr) repeat(' + (cab.length - 1) + ', minmax(6rem, 1fr))'; f.style.minWidth = '46rem'; celdas.forEach(c => f.appendChild(c instanceof Node ? c : el('span', '', c))); return f; };
    function pintarLista() {
      if (!page) return;
      elegir.value = filtroPais;
      tp.textContent = '';
      tp.appendChild(fila(cab, 'pe-tabla-cab'));
      for (const p of d.personas) {
        if (filtroPais && p.pais !== filtroPais) continue;
        const n = el('span', 'pj-persona');
        if (p.avatar) { const i = el('img'); i.src = p.avatar; i.alt = ''; i.loading = 'lazy'; n.appendChild(i); }
        n.appendChild(el('span', '', p.nombre));
        const f = fila([n, nombrePais(p.pais), p.provincia || '—', p.ciudad || '—', p.visto ? cuandoJg(p.visto) : '—', p.otros.length ? p.otros.map(nombrePais).join(', ') : '—']);
        f.type = 'button'; f.title = 'Ver el perfil de ' + p.nombre;
        f.addEventListener('click', () => abrirPerfil(p.id));
        tp.appendChild(f);
      }
    }
    function abrirLista() {
      ver.hidden = true; elegir.hidden = false; tp.hidden = false; pintarLista();
      cl.scrollIntoView({ behavior: cvDesplazamiento(), block: 'start' });
    }
    ver.addEventListener('click', abrirLista);
    cl.append(ver, elegir, tp);
    const sin = [d.sinIp ? fmt(d.sinIp) + (d.sinIp === 1 ? ' cuenta nunca se conectó' : ' cuentas nunca se conectaron') + ' (o se conectaron antes de que se anotara)' : '', d.sinDato ? fmt(d.sinDato) + ' sin ubicación conocida' : ''].filter(Boolean).join('; ');
    cl.appendChild(el('div', 'pe-nota', 'No depende del período elegido: es la última ubicación de cada cuenta. Es aproximado: sale de la IP de la última conexión, buscada adentro del servidor (no se manda a ningún lado). Con VPN o con los datos del celular puede marcar otra ciudad, o hasta otro país. "También desde": otros países desde los que se conectó.' + (sin ? ' No están: ' + sin + '.' : '') + ' Ubicaciones: IP Geolocation by DB-IP (db-ip.com, CC BY 4.0), base de ' + d.base.mes + '.'));
    box.appendChild(tarjeta('Cada persona, con su país', cl, 'pe-ancha'));
  }

  // ── Pestaña "Juegos" (juegos-estadisticas.js): que juegos se juegan, quien, cuanto tiempo, contra quien y como
  // terminan, con las partidas terminadas y el tiempo de uso ──
  let rangoJg = '4s';
  // id -> [nombre, color], de las fichas (y los que traigan las estadisticas sin ficha, en gris)
  let JG = {}, JG_ORDEN = [];
  function armarJG(js, d) {
    JG = {}; JG_ORDEN = [];
    const sumar = (id, nombre, color) => { if (!JG[id]) { JG[id] = [nombre, color || '#949ba4']; JG_ORDEN.push(id); } };
    for (const j of js) for (const e of j.estadisticas || [{ id: j.id, nombre: j.nombre }]) sumar(e.id, e.nombre, e.color);
    for (const j of d.juegos || []) sumar(j.id, j.nombre || j.id);
  }
  const MOTIVO_JG = { puntos: 'Llegó a los puntos', ultimo: 'Quedó un solo equipo',abandono: 'Abandonó alguien', mate: 'Jaque mate', ahogado: 'Ahogado (tablas)', tablas: 'Tablas',
    tiempo: 'Se acabó el reloj', meta: 'Llegó a la meta', bolas: 'Sin bolas', rendicion: 'Se rindió alguien', inactividad: 'No jugó a tiempo' };
  const PERIODO_JG = { '7d': 'los últimos 7 días', '4s': 'las últimas 4 semanas', '3m': 'los últimos 3 meses', '1a': 'el último año', todo: 'todo este tiempo' };
  const nombreJg = (id) => (JG[id] || [id])[0];
  const cuandoJg = (ms) => (ms ? new Date(ms).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' }) : '—');
  function armarVistaJuegos() {
    const v = el('div', 'pj-vista'); v.hidden = true;
    const barra = el('div', 'pe-barra');
    barra.appendChild(el('div', 'pm-sub', 'Juegos'));
    const rangos = el('div', 'pe-rangos');
    for (const [k, label] of [['7d', '7D'], ['4s', '4S'], ['3m', '3M'], ['1a', '1A'], ['todo', 'Todo']]) {
      const b = el('button', 'pe-rango pj-rango', label); b.type = 'button'; b.dataset.r = k;
      b.title = { '7d': 'Últimos 7 días', '4s': 'Últimas 4 semanas', '3m': 'Últimos 3 meses', '1a': 'Último año', todo: 'Desde la primera partida' }[k];
      b.addEventListener('click', () => { rangoJg = k; cargarJuegosEst(); });
      rangos.appendChild(b);
    }
    barra.appendChild(rangos);
    v.append(barra, el('div', 'pe-cuerpo pj-cuerpo'));
    return v;
  }
  function cargarJuegosEst() {
    const box = page && page.querySelector('.pj-cuerpo');
    if (!box) return;
    page.querySelectorAll('.pj-rango').forEach(b => b.classList.toggle('actual', b.dataset.r === rangoJg));
    box.textContent = ''; box.appendChild(el('div', 'pm-sin', 'Calculando…'));
    Promise.all([fetch('/puente/api/estadisticas/juegos?rango=' + rangoJg, { headers: { Authorization: 'Bearer ' + token() } })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status))), registroJuegos().catch(() => [])])
      .then(([d, js]) => { armarJG(js, d); if (page) pintarJuegos(box, d); })
      .catch(() => { if (page) { box.textContent = ''; box.appendChild(el('div', 'pm-sin', 'No se pudieron cargar las estadísticas de los juegos.')); } });
  }
  // Barritas chicas en SVG (las horas del dia)
  function barritas(valores, etiquetas, color) {
    const W = 640, H = 150, izq = 26, abajo = 20, arriba = 8, n = valores.length, max = Math.max(1, ...valores);
    const ancho = (W - izq) / n, b = Math.max(2, ancho * 0.7);
    const y = v => H - abajo - ((H - abajo - arriba) * v) / max;
    let svg = `<svg viewBox="0 0 ${W} ${H}" class="pe-svg" role="img">`;
    for (const f of [0, 1]) { const v = Math.round(max * f), yy = y(v); svg += `<line x1="${izq}" x2="${W}" y1="${yy}" y2="${yy}" class="pe-guia"/><text x="${izq - 6}" y="${yy + 4}" class="pe-eje" text-anchor="end">${fmt(v)}</text>`; }
    valores.forEach((v, i) => {
      const x = izq + i * ancho + (ancho - b) / 2;
      if (v) svg += `<rect x="${x}" y="${y(v)}" width="${b}" height="${Math.max(1, y(0) - y(v))}" rx="2" fill="${color}"><title>${etiquetas[i]}: ${fmt(v)}</title></rect>`;
      if (i % 3 === 0) svg += `<text x="${x + b / 2}" y="${H - 5}" class="pe-eje" text-anchor="middle">${etiquetas[i]}</text>`;
    });
    return svg + '</svg>';
  }
  function pintarJuegos(box, d) {
    box.textContent = '';
    const R = d.resumen, per = PERIODO_JG[d.rango] || 'este período';
    const usoParcial = d.usoDesde && d.usoDesde > d.desde;
    const juegos = JG_ORDEN.map(id => d.juegos.find(j => j.id === id)).filter(Boolean);
    const totP = R.partidas[0];
    if (!totP && !R.minutos[0]) { box.appendChild(el('div', 'pm-sin', 'Todavía no se jugó nada en ' + per + '.')); return; }

    // 1. Lo principal, en pocas frases
    const ul = el('ul', 'pe-resumen');
    const masJugado = [...juegos].sort((a, b) => b.partidas - a.partidas)[0];
    ul.appendChild(frase(['En ' + per + ' se terminaron ', ['b', fmt(totP)], totP === 1 ? ' partida' : ' partidas', cambio(totP, R.partidas[1]), '.']));
    if (masJugado && masJugado.partidas) ul.appendChild(frase(['El más jugado: ', ['b', masJugado.nombre], ' (' + pct(masJugado.partidas, totP) + '% de las partidas, ' + fmt(masJugado.jugadores) + (masJugado.jugadores === 1 ? ' persona' : ' personas') + ').']));
    ul.appendChild(frase([['b', fmt(R.jugadores[0])], R.jugadores[0] === 1 ? ' persona jugó' : ' personas jugaron', cambio(R.jugadores[0], R.jugadores[1]), R.nuevos ? '; ' : '.', ...(R.nuevos ? [['b', fmt(R.nuevos)], ' por primera vez.'] : [])]));
    if (totP) ul.appendChild(frase([['b', pct(totP - R.contraPersonas[0], totP) + '%'], ' fueron contra la compu y ', ['b', pct(R.contraPersonas[0], totP) + '%'], ' entre personas (' + fmt(R.contraPersonas[0]) + ').']));
    if (R.minutos[0]) ul.appendChild(frase(['Con un juego abierto estuvieron ', ['b', duracion(R.minutos[0])], ' en total (' + duracion(R.minutosPorJugador) + ' por persona)' + (usoParcial ? ', medido desde el ' + etiqueta(d.usoDesde, 'dia') : '') + '.']));
    if (R.sala) ul.appendChild(frase(['De las ', ['b', fmt(R.sala)], ' personas que abrieron la sala de juegos, ', ['b', pct(R.salaJugaron, R.sala) + '%'], ' llegó a jugar algo.']));
    if (R.invitados) ul.appendChild(frase(['Sin cuenta: ', ['b', fmt(R.invitados)], R.invitados === 1 ? ' invitado' : ' invitados', ' entraron a jugar' + (R.invitadosMin ? ' (' + duracion(R.invitadosMin) + ' en total)' : '') + '.']));
    box.appendChild(tarjeta('En pocas palabras', ul, 'pe-ancha pe-resumen-caja'));

    // 2. Los totales
    const tot = el('div', 'pe-totales');
    const dato = (l, v, act, ant, nota) => {
      const c = el('div', 'pe-total'); c.appendChild(el('div', 'pe-total-l', l));
      const f = el('div', 'pe-total-fila'); f.appendChild(el('span', 'pe-total-n', v));
      if (ant != null && d.rango !== 'todo') { const [txt, cls] = variacion(act, ant); if (txt) f.appendChild(el('span', 'pe-var ' + cls, txt)); }
      c.appendChild(f); if (nota) c.appendChild(el('div', 'pe-nota', nota)); tot.appendChild(c);
    };
    dato('Partidas terminadas', fmt(totP), totP, R.partidas[1]);
    dato('Personas que jugaron', fmt(R.jugadores[0]), R.jugadores[0], R.jugadores[1]);
    dato('Entre personas', fmt(R.contraPersonas[0]), R.contraPersonas[0], R.contraPersonas[1]);
    dato('Jugaron por primera vez', fmt(R.nuevos));
    dato('Tiempo en partidas', duracion(R.minutosPartidas[0]), R.minutosPartidas[0], R.minutosPartidas[1], 'De que empieza a que termina cada una');
    dato('Con un juego abierto', duracion(R.minutos[0]), R.minutos[0], usoParcial ? null : R.minutos[1], usoParcial ? 'Se mide desde el ' + etiqueta(d.usoDesde, 'dia') : 'A la vista y en uso');
    dato('Invitados (sin cuenta)', fmt(R.invitados), null, null, R.invitadosMin ? duracion(R.invitadosMin) + ' jugando' : '');
    dato('Ahora', fmt(R.ahora.jugando) + ' · ' + fmt(R.ahora.esperando), null, null, 'Partidas en juego (último día) · mesas esperando rival');
    box.appendChild(tot);

    // 3. Partidas por dia, semana o mes, de cada juego (apiladas)
    const g = el('div');
    g.innerHTML = barras(JG_ORDEN.map(id => d.serie.juegos[id] || []), d.serie.etiquetas, d.serie.paso, JG_ORDEN.map(id => JG[id][1]));
    const ley = el('div', 'pj-leyenda');
    for (const id of JG_ORDEN) { const s = el('span', 'pj-ley'); const c = el('i'); c.style.background = JG[id][1]; s.append(c, document.createTextNode(JG[id][0])); ley.appendChild(s); }
    g.appendChild(ley);
    box.appendChild(tarjeta('Partidas por ' + ({ dia: 'día', semana: 'semana', mes: 'mes' }[d.serie.paso] || 'período'), g, 'pe-ancha'));

    // 4. Cada juego, comparado
    const cab = ['Juego', 'Partidas', 'Personas', 'Contra la compu', 'Entre personas', 'En partidas', 'Con el juego abierto', 'Una partida dura', 'Abandonos'];
    const t = el('div', 'pe-tabla');
    const fila = (celdas, cls) => { const f = el('div', 'pe-tabla-fila' + (cls ? ' ' + cls : '')); f.style.gridTemplateColumns = 'minmax(7rem, 1.5fr) repeat(' + (cab.length - 1) + ', minmax(5rem, 1fr))'; f.style.minWidth = '52rem'; celdas.forEach(c => f.appendChild(c instanceof Node ? c : el('span', '', c))); return f; };
    t.appendChild(fila(cab, 'pe-tabla-cab'));
    for (const j of juegos) {
      const n = el('span', 'pj-juego'); const c = el('i'); c.style.background = JG[j.id][1]; n.append(c, document.createTextNode(j.nombre));
      const [vtxt] = d.rango !== 'todo' ? variacion(j.partidas, j.antes) : [''];
      t.appendChild(fila([n, fmt(j.partidas) + (vtxt ? ' (' + vtxt + ')' : ''), fmt(j.jugadores), fmt(j.contraCompu), fmt(j.contraPersonas), duracion(j.minutosPartidas),
        j.minutos ? duracion(j.minutos) + ' · ' + fmt(j.personasUso) + ' pers.' : '—', j.duracion ? duracion(j.duracion) : '—', j.partidas ? j.abandonos + '%' : '—']));
    }
    const nota = el('div', 'pe-nota', '"Una partida dura": la mitad dura menos que eso (la mediana). Las partidas que quedan abiertas mucho tiempo cuentan hasta 2 horas. Con invitados no se guardan: de ellos queda solo el tiempo.');
    const cj = el('div'); cj.append(t, nota);
    box.appendChild(tarjeta('Cada juego', cj, 'pe-ancha'));

    // 5. El detalle de cada juego: como terminan, como se juegan y cuanto le gana la compu
    for (const j of juegos) {
      if (!j.partidas) continue;
      const c = el('div');
      const top = el('div', 'pe-totales');
      const mini = (l, v) => { const x = el('div', 'pe-total'); x.append(el('div', 'pe-total-l', l), el('div', 'pe-total-n', v)); top.appendChild(x); };
      mini('Partidas', fmt(j.partidas));
      if (j.ganaCompu != null) mini('La compu gana', j.ganaCompu + '%');
      if (j.jugadas) mini('Jugadas por partida', fmt(j.jugadas));
      if (j.rondas) mini('Rondas por partida', fmt(j.rondas));
      c.appendChild(top);
      if (j.motivos.length) {
        c.appendChild(el('div', 'pe-sub', 'Cómo terminan'));
        for (const m of j.motivos.slice(0, 5)) c.appendChild(filaBarra(MOTIVO_JG[m.m] || m.m, m.n, j.partidas, fmt(m.n) + ' · ' + pct(m.n, j.partidas) + '%'));
      }
      if (j.detalles.length) {
        c.appendChild(el('div', 'pe-sub', 'Cómo se juega'));
        for (const x of j.detalles) c.appendChild(filaBarra(x.d, x.n, j.partidas, fmt(x.n) + ' · ' + pct(x.n, j.partidas) + '%'));
      }
      box.appendChild(tarjeta(j.nombre, c));
    }

    // 6. Cuando se juega
    const cu = el('div');
    const hs = [...Array(24).keys()].map(h => h + ' h');
    const hw = el('div'); hw.innerHTML = barritas(d.horas, hs, '#5865f2'); cu.appendChild(hw);
    cu.appendChild(el('div', 'pe-sub', 'Por día de la semana'));
    const maxD = Math.max(1, ...d.dias);
    DIAS.forEach((n, i) => cu.appendChild(filaBarra(n, d.dias[i], maxD, fmt(d.dias[i]))));
    cu.appendChild(el('div', 'pe-nota', 'Hora de Argentina, cuando terminó cada partida.'));
    box.appendChild(tarjeta('Cuándo se juega', cu));

    // 7. Los que mas se enfrentan
    const rv = el('div');
    if (!d.rivales.length) rv.appendChild(el('div', 'pe-nota', 'Todavía no hubo partidas entre personas en ' + per + '.'));
    for (const r of d.rivales) {
      const f = el('button', 'pe-riesgo-fila'); f.type = 'button'; f.title = 'Ver el perfil de ' + r.a.nombre;
      f.append(el('span', 'pe-riesgo-n', r.a.nombre + ' vs ' + r.b.nombre), el('span', 'pe-riesgo-d', fmt(r.partidas) + (r.partidas === 1 ? ' partida' : ' partidas') + ' · ' + r.ganaA + ' a ' + r.ganaB + ' · ' + nombreJg(r.juego)));
      f.addEventListener('click', () => abrirPerfil(r.a.id));
      rv.appendChild(f);
    }
    box.appendChild(tarjeta('Los que más se enfrentan', rv));

    // 8. Quien juega
    const cabP = ['Persona', 'Partidas', 'Gana', 'Contra la compu', 'Entre personas', 'En partidas', 'Con el juego abierto', 'Su juego', 'Última'];
    const tp = el('div', 'pe-tabla pj-personas');
    const filaP = (celdas, cls) => { const f = el(cls === 'pe-tabla-cab' ? 'div' : 'button', 'pe-tabla-fila' + (cls ? ' ' + cls : '')); f.style.gridTemplateColumns = 'minmax(9rem, 1.6fr) repeat(' + (cabP.length - 1) + ', minmax(4.75rem, 1fr))'; f.style.minWidth = '54rem'; celdas.forEach(c => f.appendChild(c instanceof Node ? c : el('span', '', c))); return f; };
    tp.appendChild(filaP(cabP, 'pe-tabla-cab'));
    for (const p of d.personas) {
      const n = el('span', 'pj-persona');
      if (p.avatar) { const i = el('img'); i.src = p.avatar; i.alt = ''; i.loading = 'lazy'; n.appendChild(i); }
      n.appendChild(el('span', '', p.nombre));
      if (p.nuevo) n.appendChild(el('span', 'pj-nuevo', 'nuevo'));
      const f = filaP([n, fmt(p.partidas), p.victorias == null ? '—' : p.victorias + '%', fmt(p.compu), fmt(p.personas), p.minutosPartidas ? duracion(p.minutosPartidas) : '—',
        p.minutos ? duracion(p.minutos) : '—', p.favorito ? nombreJg(p.favorito) : '—', p.ultimo ? cuandoJg(p.ultimo) : '—']);
      f.type = 'button'; f.title = 'Ver el perfil de ' + p.nombre;
      f.addEventListener('click', () => abrirPerfil(p.id));
      tp.appendChild(f);
    }
    const cp = el('div'); cp.appendChild(tp);
    cp.appendChild(el('div', 'pe-nota', '"Gana": de sus partidas con ganador (sin tablas ni las que no terminaron). "nuevo": jugó por primera vez en este período. Tocá una persona para ver su perfil.'));
    box.appendChild(tarjeta('Quién juega (' + fmt(d.personas.length) + ')', cp, 'pe-ancha'));

    // 9. Las ultimas partidas
    const ur = el('div');
    for (const p of d.recientes) {
      const f = el('div', 'pe-error');
      const quienes = p.jugadores.map(x => x.nombre).join(' vs ') + (p.compu ? (p.jugadores.length ? ' vs ' : '') + 'la compu' : '');
      const gano = p.ganador === 'compu' ? 'ganó la compu' : p.ganador ? 'ganó ' + p.ganador : p.motivo === 'tablas' || p.motivo === 'ahogado' ? 'tablas' : '';
      f.append(el('div', 'pj-partida-t', nombreJg(p.juego) + ' · ' + quienes),
        el('div', 'pe-error-d', [cuandoJg(p.fin), p.minutos ? duracion(p.minutos) : '', gano, MOTIVO_JG[p.motivo] || p.motivo || '', p.detalle].filter(Boolean).join(' · ')));
      ur.appendChild(f);
    }
    box.appendChild(tarjeta('Últimas partidas', ur, 'pe-ancha'));

    // 10. Para bajar en planilla
    const csv = el('div', 'pe-csv');
    const b = el('button', 'pe-csv-btn', 'Bajar en planilla (CSV)'); b.type = 'button';
    b.addEventListener('click', () => {
      const f = [['Juegos de CV Chat', d.desde + ' a ' + d.hasta], [], ['Juego', 'Partidas', 'Período anterior', 'Personas', 'Contra la compu', 'Entre personas', 'Minutos en partidas', 'Minutos con el juego abierto', 'Duración típica (min)', '% abandonos', '% gana la compu']];
      for (const j of juegos) f.push([j.nombre, j.partidas, j.antes, j.jugadores, j.contraCompu, j.contraPersonas, j.minutosPartidas, j.minutos, j.duracion, j.abandonos, j.ganaCompu == null ? '' : j.ganaCompu]);
      f.push([], ['Persona', 'Usuario', 'Partidas', '% gana', 'Contra la compu', 'Entre personas', 'Minutos en partidas', 'Minutos con un juego abierto', 'Su juego', 'Última partida']);
      for (const p of d.personas) f.push([p.nombre, p.usuario, p.partidas, p.victorias == null ? '' : p.victorias, p.compu, p.personas, p.minutosPartidas, p.minutos, p.favorito ? nombreJg(p.favorito) : '', p.ultimo ? new Date(p.ultimo).toISOString().slice(0, 16).replace('T', ' ') : '']);
      f.push([], ['Período', ...JG_ORDEN.map(nombreJg)]);
      d.serie.etiquetas.forEach((e, i) => f.push([e, ...JG_ORDEN.map(id => (d.serie.juegos[id] || [])[i] || 0)]));
      f.push([], ['Hora', 'Partidas']); d.horas.forEach((n, h) => f.push([h, n]));
      bajarCSV('juegos-cv-chat-' + d.rango + '-' + d.hasta + '.csv', f);
    });
    csv.appendChild(b);
    box.appendChild(csv);
  }

  function armarVistaEstadisticas() {
    const v = el('div', 'pe-vista'); v.hidden = true;
    const barra = el('div', 'pe-barra');
    barra.appendChild(el('div', 'pm-sub', 'Estadísticas'));
    const rangos = el('div', 'pe-rangos');
    for (const [k, label] of [['7d', '7D'], ['4s', '4S'], ['3m', '3M'], ['1a', '1A']]) {
      const b = el('button', 'pe-rango', label); b.type = 'button'; b.dataset.r = k;
      b.title = { '7d': 'Últimos 7 días', '4s': 'Últimas 4 semanas', '3m': 'Últimos 3 meses', '1a': 'Último año' }[k];
      b.addEventListener('click', () => { rangoEst = k; cargarEstadisticas(); });
      rangos.appendChild(b);
    }
    barra.appendChild(rangos);
    // Las secciones (seccionar)
    const secs = el('div', 'pe-secciones');
    for (const [k, label] of SECCIONES) {
      const b = el('button', 'pe-rango pe-seccion' + (k === seccionEst ? ' actual' : ''), label); b.type = 'button'; b.dataset.s = k;
      b.addEventListener('click', () => {
        seccionEst = k;
        try { localStorage.setItem('puente_pe_seccion', k); } catch { /* sin almacenamiento */ }
        const box = page && page.querySelector('.pe-cuerpo');
        if (box) { seccionar(box); v.scrollTop = 0; }
      });
      secs.appendChild(b);
    }
    v.append(barra, secs, el('div', 'pe-cuerpo'));
    return v;
  }

  // (inicial: la pestaña con la que abre, si existe; sin ella, la primera, como siempre)
  function open(inicial) {
    close();
    const side = document.querySelector('aside.sidebar');
    page = el('div', 'puente-miembros');
    page.id = 'puente-miembros';
    const small = mobile();
    if (small) page.classList.add('pm-celular');
    const left = small ? 0 : side ? side.getBoundingClientRect().right : 0;
    page.style.left = left + 'px';
    const head = el('div', 'pm-head');
    // Las pestañas (reorganizadas el 9/12/2026): Pendientes (lo primero que se ve), Miembros, Estadísticas (por
    // secciones), Juegos (con CV Hotel, Capa 2...), Marketplace y Economía; App y Mudanza, en "Más"
    const title = el('div', 'pm-titulo'); title.innerHTML = ICON;
    const tabs = el('div', 'pm-pestanas');
    for (const [v, label] of [['pendientes', 'Pendientes'], ['miembros', 'Miembros'], ['estadisticas', 'Estadísticas'], ['juegos', 'Juegos'], ['marketplace', 'Marketplace']]) {
      const t = el('button', 'pm-pestana', label); t.type = 'button'; t.dataset.v = v; t.dataset.nombre = label;
      t.addEventListener('click', () => verVista(v));
      tabs.appendChild(t);
    }
    estiloAdmin();
    title.appendChild(tabs);
    const x = el('button', 'pm-cerrar'); x.type = 'button'; x.title = 'Cerrar (Esc)';
    x.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z"/></svg>';
    x.addEventListener('click', close);
    head.append(title, x);
    const card = el('div', 'pm-card');
    // Si la copia de seguridad de la noche fallo (o hace mas de un dia y medio que no hay): un aviso arriba
    const avisoRespaldo = el('div', 'pm-respaldo'); avisoRespaldo.hidden = true; card.appendChild(avisoRespaldo);
    fetch('/puente/api/respaldo', { headers: { Authorization: 'Bearer ' + (localStorage.getItem('haven_token') || '') } })
      .then(r => (r.ok ? r.json() : null)).then(d => {
        if (!d || (d.ok && !d.aviso)) return;
        const cuando = d.fecha ? new Date(d.fecha).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;
        avisoRespaldo.textContent = d.ok ? `⚠️ La copia de seguridad principal está bien, pero ${d.aviso}.` : `⚠️ La copia de seguridad no salió bien${cuando ? ' (última: ' + cuando + ')' : ''}: ${String(d.error || 'revisá /var/log/haven/backup.log en el servidor').replace(/\.+$/, '')}.`;
        avisoRespaldo.classList.toggle('leve', !!d.ok);
        avisoRespaldo.hidden = false;
      }).catch(() => {});
    const bar = el('div', 'pm-bar');
    const h = el('div', 'pm-sub'); h.append(el('span', '', 'Miembros recientes'), el('span', 'pm-total', ''));
    const search = el('input', 'pm-buscar'); search.type = 'text'; search.placeholder = 'Buscar por nombre, usuario o email';
    // (al volver a abrir, la busqueda arranca vacia: antes quedaba la anterior aplicada con el cuadro vacio)
    term = '';
    search.addEventListener('input', () => { term = search.value; renderRows(); });
    bar.append(h, search);
    if (small) {
      const order = el('select', 'pm-orden');
      order.setAttribute('aria-label', 'Ordenar');
      for (const [v, label] of [['desde:-1', 'Más nuevos primero'], ['desde:1', 'Más viejos primero'], ['nombre:1', 'Por nombre'], ['mensajes:-1', 'Más mensajes'], ['ultimo:-1', 'Escribieron hace poco'], ['visto:-1', 'Conectados hace poco']]) {
        const o = el('option', null, label); o.value = v; order.appendChild(o);
      }
      order.value = sortKey + ':' + sortDir;
      if (order.value !== sortKey + ':' + sortDir) order.value = 'desde:-1';
      order.addEventListener('change', () => { const [k, dir] = order.value.split(':'); sortKey = k; sortDir = Number(dir); renderRows(); });
      bar.appendChild(order);
    }
    // Resumen (se llena con los datos) y filtros rapidos
    const stats = el('div', 'pm-resumen');
    // Una flechita pliega todo lo de arriba (buscador, orden, resumen y filtros) para ver mas lista;
    // se recuerda en este dispositivo
    const plegar = el('button', 'pm-plegar'); plegar.type = 'button';
    plegar.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 8.6l6.3 6.3-1.4 1.4L12 11.4l-4.9 4.9-1.4-1.4L12 8.6Z"/></svg>';
    const plegado = (si) => {
      card.classList.toggle('pm-plegado', si);
      plegar.title = si ? 'Mostrar el buscador, el resumen y los filtros' : 'Esconder el buscador, el resumen y los filtros';
      plegar.setAttribute('aria-label', plegar.title);
      plegar.setAttribute('aria-expanded', String(!si));
    };
    let oculto = false;
    try { oculto = localStorage.getItem('puente_pm_menu') === 'plegado'; } catch { /* sin almacenamiento */ }
    plegado(oculto);
    plegar.addEventListener('click', () => {
      oculto = !card.classList.contains('pm-plegado');
      plegado(oculto);
      try { localStorage.setItem('puente_pm_menu', oculto ? 'plegado' : 'abierto'); } catch { /* sin almacenamiento */ }
    });
    h.appendChild(plegar);
    const filtros = el('div', 'pm-filtros');
    for (const [k, label] of FILTROS) {
      const b = el('button', 'pm-filtro', label); b.type = 'button'; b.dataset.f = k;
      b.addEventListener('click', () => { filtro = k; renderRows(); });
      filtros.appendChild(b);
    }
    const table = el('div', 'pm-tabla');
    const thead = el('div', 'pm-fila pm-encabezado');
    for (const [k, label] of COLS) {
      const th = el('button', 'pm-c pm-th', label); th.type = 'button'; th.dataset.k = k;
      th.addEventListener('click', () => { if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = k === 'nombre' ? 1 : -1; } renderRows(); });
      thead.appendChild(th);
    }
    const rows = el('div', 'pm-filas');
    rows.appendChild(el('div', 'pm-sin', 'Cargando…'));
    table.append(thead, rows);
    card.append(bar, stats, filtros, table);
    // Juegos: su resumen y, al lado, las paginas de los juegos que traen la suya (se suman abajo, con el registro)
    const subJuegos = el('div', 'pj-sub'); subJuegos.hidden = true;
    {
      const b = el('button', 'pe-rango', 'Resumen'); b.type = 'button'; b.dataset.v = 'juegos';
      b.addEventListener('click', () => verVista('juegos'));
      subJuegos.appendChild(b);
    }
    // (las vistas que buscan la primera .pe-vista y .pe-cuerpo, Estadisticas, siguen primeras)
    page.append(head, subJuegos, card, armarVistaEstadisticas(), armarVistaJuegos(), armarVistaApp(), armarVistaMarketplace(), armarVistaMudanza(), armarVistaPendientes());
    document.body.appendChild(page);
    // Economía (monedas.js): las monedas del club, en un marco como las pestañas de los juegos (economia-admin.html)
    {
      const t = el('button', 'pm-pestana', 'Economía'); t.type = 'button'; t.dataset.v = 'economia';
      t.addEventListener('click', () => verVista('economia'));
      tabs.appendChild(t);
      const box = el('div', 'pja-vista'); box.hidden = true;
      box.dataset.v = 'economia'; box.dataset.url = '/puente/economia-admin'; box.dataset.nombre = 'Economía';
      box.style.cssText = 'flex: 1 1 auto; min-height: 0; position: relative;';
      page.appendChild(box);
    }
    // Más: App y Mudanza (lo que se mira poco), en un menu al lado de las pestañas
    const mas = el('button', 'pm-pestana pm-mas', 'Más ▾'); mas.type = 'button';
    mas.setAttribute('aria-haspopup', 'true'); mas.title = 'App y Mudanza';
    let panelMas = null;
    const cerrarMas = () => { if (panelMas) { panelMas.remove(); panelMas = null; } };
    mas.addEventListener('click', (e) => {
      e.stopPropagation();
      if (panelMas) return cerrarMas();
      cerrarOrden();
      panelMas = el('div', 'pm-orden-panel pm-mas-panel');
      panelMas.addEventListener('click', (ev) => ev.stopPropagation());
      for (const [v, label, nota] of [['app', 'App', 'La app de Android: quiénes la usan y lo que opinan'], ['mudanza', 'Mudanza', 'Los pasos de la mudanza desde Discord']]) {
        const b = el('button', 'pm-mas-item' + (vista === v ? ' actual' : ''), label); b.type = 'button';
        b.addEventListener('click', () => { cerrarMas(); verVista(v); });
        const fila = el('div', 'pm-mas-fila'); fila.append(b, el('span', 'pe-nota', nota));
        panelMas.appendChild(fila);
      }
      page.appendChild(panelMas);
      // (abajo del boton, sin salirse de la pantalla)
      const r = mas.getBoundingClientRect(), pr = page.getBoundingClientRect();
      panelMas.style.right = 'auto';
      panelMas.style.top = Math.round(r.bottom - pr.top + 6) + 'px';
      panelMas.style.left = Math.round(Math.max(8, Math.min(r.left - pr.left, pr.width - panelMas.offsetWidth - 8))) + 'px';
    });
    page.addEventListener('click', cerrarMas);
    // Reordenar las pestañas: el boton ⇅, siempre al final, abre la lista con flechas para subir y bajar cada una.
    // El orden se guarda en este dispositivo; las pestañas nuevas van al final hasta que se las mueva. Al abrir Admin
    // se ve la primera. (Con la reorganizacion del 9/12/2026 el orden guardado empieza de nuevo: _v2)
    const ORDEN = 'puente_pm_pestanas_v2';
    const leerOrden = () => { try { const o = JSON.parse(localStorage.getItem(ORDEN) || '[]'); return Array.isArray(o) ? o : []; } catch { return []; } };
    const guardarOrden = (o) => { try { if (o) localStorage.setItem(ORDEN, JSON.stringify(o)); else localStorage.removeItem(ORDEN); } catch { /* sin almacenamiento */ } };
    if (!document.getElementById('pm-orden-estilo')) {
      const st = el('style'); st.id = 'pm-orden-estilo';
      st.textContent = '.pm-reordenar{font-size:1.125rem;padding:0.375rem 0.625rem}'
        + '.pm-orden-panel{position:absolute;z-index:5;top:3.5rem;right:0.75rem;width:min(20rem,calc(100% - 1.5rem));max-height:calc(100% - 4.5rem);overflow:auto;box-sizing:border-box;padding:0.75rem;border-radius:0.5rem;background:#232227;border:1px solid #3a3940;box-shadow:0 8px 24px rgba(0,0,0,.45);color:#dbdee1}'
        + '.pm-orden-panel h3{margin:0 0 0.5rem;font-size:1rem;color:#fbfbfb}.pm-orden-panel p{margin:0 0 0.625rem;font-size:0.8125rem;color:#949ba4}'
        + '.pm-orden-fila{display:flex;align-items:center;gap:0.5rem;padding:0.375rem 0.25rem;border-bottom:1px solid #2e2d32}.pm-orden-fila span{flex:1;font-weight:600}'
        + '.pm-orden-fila button,.pm-orden-pie button{min-width:2.5rem;min-height:2.25rem;border:0;border-radius:0.375rem;background:#35343a;color:#fbfbfb;font:inherit;cursor:pointer}'
        + '.pm-orden-fila button:disabled{opacity:.3;cursor:default}.pm-orden-pie{display:flex;gap:0.5rem;justify-content:space-between;margin-top:0.75rem}'
        + '.pm-orden-pie .pm-orden-listo{background:#5865f2;padding:0 1rem}.pm-orden-pie .pm-orden-volver{background:transparent;color:#949ba4;padding:0 0.25rem}';
      document.head.appendChild(st);
    }
    const reordenar = el('button', 'pm-pestana pm-reordenar', '⇅'); reordenar.type = 'button';
    reordenar.title = 'Reordenar las pestañas'; reordenar.setAttribute('aria-label', reordenar.title);
    const pestanas = () => [...tabs.querySelectorAll('.pm-pestana[data-v]')];
    let nOrig = 0;
    const ordenar = () => {
      const orden = leerOrden(), bs = pestanas();
      for (const b of bs) if (!b.dataset.orig) b.dataset.orig = String(nOrig++); // (el orden de siempre)
      const lugar = (b) => { const i = orden.indexOf(b.dataset.v); return i < 0 ? 1000 + Number(b.dataset.orig) : i; };
      bs.sort((a, b) => lugar(a) - lugar(b));
      for (const b of bs) tabs.appendChild(b);
      tabs.appendChild(mas);
      tabs.appendChild(reordenar);
    };
    let panelOrden = null;
    const cerrarOrden = () => { if (panelOrden) { panelOrden.remove(); panelOrden = null; } };
    const dibujarOrden = () => {
      const bs = pestanas();
      panelOrden.textContent = '';
      panelOrden.append(el('h3', null, 'Reordenar las pestañas'), el('p', null, 'Subí o bajá cada una. Se guarda en este dispositivo.'));
      bs.forEach((b, i) => {
        const fila = el('div', 'pm-orden-fila');
        const mover = (d) => { const o = bs.map(x => x.dataset.v); [o[i], o[i + d]] = [o[i + d], o[i]]; guardarOrden(o); ordenar(); dibujarOrden(); };
        const sube = el('button', null, '↑'); sube.type = 'button'; sube.disabled = i === 0; sube.setAttribute('aria-label', 'Subir ' + b.textContent); sube.addEventListener('click', () => mover(-1));
        const baja = el('button', null, '↓'); baja.type = 'button'; baja.disabled = i === bs.length - 1; baja.setAttribute('aria-label', 'Bajar ' + b.textContent); baja.addEventListener('click', () => mover(1));
        fila.append(el('span', null, b.dataset.nombre || b.textContent), sube, baja);
        panelOrden.appendChild(fila);
      });
      const pie = el('div', 'pm-orden-pie');
      const volver = el('button', 'pm-orden-volver', 'Orden de siempre'); volver.type = 'button';
      volver.addEventListener('click', () => { guardarOrden(null); ordenar(); dibujarOrden(); });
      const listo = el('button', 'pm-orden-listo', 'Listo'); listo.type = 'button'; listo.addEventListener('click', cerrarOrden);
      pie.append(volver, listo);
      panelOrden.appendChild(pie);
    };
    reordenar.addEventListener('click', (e) => {
      e.stopPropagation();
      if (panelOrden) return cerrarOrden();
      cerrarMas();
      panelOrden = el('div', 'pm-orden-panel');
      panelOrden.addEventListener('click', (ev) => ev.stopPropagation());
      page.appendChild(panelOrden);
      dibujarOrden();
    });
    page.addEventListener('click', cerrarOrden);
    ordenar();
    verVista(inicial && pestanas().some(b => b.dataset.v === inicial) ? inicial : (pestanas()[0] || {}).dataset ? pestanas()[0].dataset.v : 'pendientes');
    // (el numero de Pendientes en su pestaña, aunque se abra en otra)
    if (vista !== 'pendientes') cargarPendientes();
    // Las paginas de los juegos que traen la suya (en su ficha, "admin": CV Hotel; y Capa 2): adentro de Juegos, una
    // pastilla al lado de "Resumen" y la pagina del juego en un marco
    fetch('/puente/api/juegos/registro').then(r => (r.ok ? r.json() : null)).then(d => {
      if (!page || !d || !Array.isArray(d.juegos)) return;
      for (const j of d.juegos) {
        const v = 'ja-' + j.id;
        // (Capa 2 no trae la suya: la arma el chat con lo que manda el juego, capa2-admin.js)
        const ad = j.admin || (j.id === 'bacity' ? { nombre: j.nombre || 'Capa 2', url: '/puente/capa2-admin' } : null);
        if (!ad || page.querySelector('.pja-vista[data-v="' + v + '"]')) continue;
        const t = el('button', 'pe-rango' + (vista === v ? ' actual' : ''), ad.nombre); t.type = 'button'; t.dataset.v = v;
        t.addEventListener('click', () => verVista(v));
        subJuegos.appendChild(t);
        const box = el('div', 'pja-vista'); box.hidden = true;
        box.dataset.v = v; box.dataset.url = ad.url; box.dataset.nombre = ad.nombre;
        box.style.cssText = 'flex: 1 1 auto; min-height: 0; position: relative;';
        page.appendChild(box);
      }
    }).catch(() => {});
    document.addEventListener('keydown', onKey, true);
    if (small) { try { history.pushState({ puenteMiembros: 1 }, ''); pushed = true; } catch { /* sin historial */ } }
    else search.focus(); // en el celular no: abriria el teclado
    fetch('/puente/api/miembros', { headers: { Authorization: 'Bearer ' + token() } })
      .then(r => (r.ok ? r.json() : null)).then(d => {
        if (!page) return;
        if (!d || !Array.isArray(d.miembros)) { rows.textContent = ''; rows.appendChild(el('div', 'pm-sin', 'No se pudo cargar la lista.')); return; }
        data = d.miembros;
        renderRows();
      }).catch(() => { if (page) { rows.textContent = ''; rows.appendChild(el('div', 'pm-sin', 'No hay conexión.')); } });
  }

  // El numero de miembros de arriba del menu, para los administradores: Admin en "Miembros" (el dueño, 11/12/2026). El
  // boton lo arma cv-gente.js (a los demas les abre la lista de miembros para todos)
  const verMiembros = () => { if (page) verVista('miembros'); else open('miembros'); };

  // "Admin" arriba de los canales (la pagina de miembros y estadisticas)
  function addEntry(app) {
    if (!app.user || !app.user.isAdmin) return;
    const pane = document.getElementById('channels-pane');
    const list = document.getElementById('channel-list');
    if (!pane || !list || document.getElementById('puente-miembros-btn')) return;
    const b = el('button', 'puente-miembros-btn');
    b.id = 'puente-miembros-btn'; b.type = 'button';
    b.innerHTML = ICON;
    b.appendChild(el('span', '', 'Admin'));
    b.addEventListener('click', () => (page ? close() : open()));
    // Admin, Actividad y Guardados van juntos en una fila arriba de los canales (#puente-atajos)
    let fila = document.getElementById('puente-atajos');
    if (!fila) { fila = el('div'); fila.id = 'puente-atajos'; list.parentElement.insertBefore(fila, list); }
    fila.appendChild(b);
  }
  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || !app.user || !document.getElementById('channel-list')) { if (++tries < 120) setTimeout(wait, 500); return; }
    addEntry(app);
    if (app.user.isAdmin) window.puenteAdmin = { miembros: verMiembros };
    // Al elegir un canal (o un mensaje directo) se vuelve al chat
    // (al elegir un canal o un mensaje directo se vuelve al chat: momento 'antes-de-cambiar', cv-base.js)
    cvAl('antes-de-cambiar', () => { close(); });
    addEventListener('resize', () => { if (page && !page.classList.contains('pm-celular')) { const s = document.querySelector('aside.sidebar'); page.style.left = (s ? s.getBoundingClientRect().right : 0) + 'px'; } });
  })();
});
