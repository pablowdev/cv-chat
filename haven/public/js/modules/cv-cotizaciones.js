// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Las listas de sugerencias del cuadro de texto (menciones @, canales #, emojis : y comandos /, de
// Haven) se quedaban abiertas al mover el cursor sin escribir (con un clic, un toque o las flechas): Haven recordaba
// donde estaba la @ y, al apretar Enter o Shift+Enter, "elegia" la sugerencia y reemplazaba todo el texto entre esa @ y
// el cursor (se borraba medio mensaje). Arreglo, sin tocar Haven (va antes que sus teclas):
//  - Shift+Enter es siempre un salto de linea: cierra las listas antes.
//  - Mover el cursor sin escribir las cierra (se vuelven a abrir al escribir).
//  - Enter o Tab solo eligen si lo que esta justo antes del cursor sigue siendo lo que se estaba buscando.
cvTemprano('sugerencias', function () {
  const LISTAS = ['mention-dropdown', 'channel-dropdown', 'emoji-dropdown', 'slash-dropdown'];
  // lo que tiene que haber justo antes del cursor para que cada lista tenga sentido (las de Haven: app-autocomplete.js)
  const ANTES = { 'mention-dropdown': /@([^@\n]{0,30})$/, 'channel-dropdown': /#([^#\s]{0,40})$/, 'emoji-dropdown': /:([\w+-]{1,40})$/, 'slash-dropdown': /^\/\S*$/ };
  const abiertas = () => LISTAS.map((id) => document.getElementById(id)).filter((d) => d && d.style.display !== 'none');
  const cerrar = (ds) => { for (const d of ds) d.style.display = 'none'; };
  const esCuadro = (t) => t && t.tagName === 'TEXTAREA' && document.getElementById('mention-dropdown');
  document.addEventListener('keydown', (e) => {
    if (!esCuadro(e.target)) return;
    const ds = abiertas();
    if (!ds.length) return;
    if (e.key === 'Enter' && e.shiftKey) { cerrar(ds); return; }
    if (e.key === 'Enter' || e.key === 'Tab') {
      const antes = e.target.value.slice(0, e.target.selectionStart);
      cerrar(ds.filter((d) => (ANTES[d.id] ? !ANTES[d.id].test(antes) : e.target.selectionStart !== e.target.selectionEnd)));
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) cerrar(ds);
  }, true);
  const alMover = (e) => { if (esCuadro(e.target)) { const ds = abiertas(); if (ds.length) cerrar(ds); } };
  document.addEventListener('mouseup', alMover, true);
  document.addEventListener('touchend', alMover, true);
});

// Las tarjetas de cotizaciones en los mensajes: quien escribe $UMAC, $BTC, $BLUE o $DÓLAR ve debajo del mensaje el
// precio de ese momento (el mismo para todos, aunque lo lean dias despues) y un graficito; los datos los da cotiza.js.
// Hasta 3 por mensaje, al final, como las vistas previas: se quitan igual (la ✕ en la PC, o mantener apretado el
// mensaje en el celular) y no vuelven. Los botones del periodo (1D, 1S, 1M, 1A; el dolar 1S, 1M, 6M, 1A) cambian el
// grafico solo para quien los toca. Cuentan los simbolos en mayusculas ($hola no es nada), fuera de los enlaces, el
// codigo y las citas; las palabras del dolar y las monedas, como se escriban ($blue, $Dólar). (puente-cotizas)
cvTemprano('cotizaciones', function () {
  const token = () => { try { return localStorage.getItem('haven_token') || ''; } catch { return ''; } };
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
  const AR = 'America/Argentina/Buenos_Aires';
  const LISTAS = '#messages, #thread-messages';
  const PALABRAS = new Set(['BLUE', 'MEP', 'CCL', 'OFICIAL', 'MAYORISTA', 'TARJETA', 'CRIPTO', 'DOLAR', 'DOLARES', 'USDARS', 'ARSUSD', 'EUR', 'BRL']);
  const RE = /(^|[\s([{¿¡"'“‘«,;:])\$([A-Za-zÑñÁÉÍÓÚÜáéíóúü][A-Za-z0-9ÑñÁÉÍÓÚÜáéíóúü]{0,9}(?:[.\-=][A-Za-z]{1,4})?)(?=$|[\s)\]}?!.,;:"'”’»…])/g;
  const FUERA = 'a, code, pre, blockquote, .puente-cotizas, .puente-embeds, .link-preview, .edited-tag, .mention, .spoiler, .spoiler-text, .reply-banner';
  const sinTildes = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const MONEDA = { USD: 'US$ ', ARS: '$ ', EUR: '€ ', BRL: 'R$ ', GBP: '£ ' };
  const nf = (n, d) => Math.abs(n).toLocaleString(L('es-AR', 'en-GB'), { minimumFractionDigits: d, maximumFractionDigits: d });
  // (lo que vale menos de 0,0001, como $MAGAIBA a US$ 0,00001898, con 4 cifras que se vean y no "0,000019"; su cambio,
  // con 2: un cambio de 0,0000003 no es "0,000000")
  const chico = (n, cifras) => Math.min(12, Math.ceil(-Math.log10(n)) + cifras - 1);
  const dec = (n) => { n = Math.abs(n); return n >= 1000 ? 0 : n >= 1 ? 2 : n >= 0.01 ? 4 : n >= 0.0001 || !n ? 6 : chico(n, 4); };
  // (el cambio, con sus propios decimales: MELI a US$ 1.355 que se movio US$ 0,45 no es "+0")
  const decCambio = (n, precio) => { n = Math.abs(n); return n === 0 ? 2 : n >= 100 || (Math.abs(precio) >= 1000 && n >= 10) ? 0 : n >= 0.1 ? 2 : n >= 0.0001 ? 4 : chico(n, 2); };
  // (las monedas cerca de 1, como el euro en dolares, con 4 decimales)
  const plata = (c, v) => (MONEDA[c.moneda] || (c.moneda ? c.moneda + ' ' : '')) + nf(v, c.tipo === 'moneda' && Math.abs(v) < 10 ? 4 : dec(v));
  const fecha = (t) => new Date(t).toLocaleDateString(L('es-AR', 'en-GB'), { day: '2-digit', month: '2-digit', timeZone: AR });
  const hora = (t) => new Date(t).toLocaleTimeString(L('es-AR', 'en-GB'), { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: AR });
  const fechaAnio = (t) => new Date(t).toLocaleDateString(L('es-AR', 'en-GB'), { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: AR });

  // ── Los simbolos de un mensaje (hasta 3, sin repetir) ──
  function simbolos(cont) {
    if (!cont.textContent.includes('$')) return [];
    const out = [], vistos = new Set();
    const w = document.createTreeWalker(cont, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => { const f = n.parentElement && n.parentElement.closest(FUERA); return f && cont.contains(f) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; },
    });
    for (let n = w.nextNode(); n && out.length < 3; n = w.nextNode()) {
      RE.lastIndex = 0;
      let m;
      while ((m = RE.exec(n.nodeValue)) && out.length < 3) {
        const crudo = m[2], norm = sinTildes(crudo).toUpperCase();
        if (crudo !== crudo.toUpperCase() && !PALABRAS.has(norm)) continue; // (en minusculas, solo el dolar y las monedas)
        if (norm === 'USD' || norm === 'ARS' || vistos.has(norm)) continue;
        vistos.add(norm);
        out.push(crudo);
      }
    }
    return out;
  }
  // Lo mismo sobre el texto crudo, mientras se escribe: donde estan los simbolos que van a tener tarjeta (los 3
  // primeros distintos, cada vez que aparecen), sin contar el codigo, las citas, los spoilers ni los enlaces, que en
  // el mensaje no cuentan. Devuelve [[desde, hasta]] (desde el $). Lo usa el cuadro de texto (puente-tickers-al-escribir)
  function rangosEnTexto(txt) {
    let s = String(txt || '');
    if (!s.includes('$')) return [];
    const tapar = (re) => { s = s.replace(re, (m) => ' '.repeat(m.length)); };
    tapar(/```[\s\S]*?```/g); tapar(/`[^`\n]+`/g); tapar(/\|\|.+?\|\|/g); tapar(/^>.*$/gm); tapar(/https?:\/\/\S+/g);
    // (las marcas de formato, como las aplica Haven, tampoco: en el mensaje **$MELI** queda $MELI en negrita, con tarjeta)
    const marcas = (re, n) => { s = s.replace(re, (m) => ' '.repeat(n) + m.slice(n, m.length - n) + ' '.repeat(n)); };
    marcas(/__(.+?)__/g, 2); marcas(/\*\*(.+?)\*\*/g, 2); marcas(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, 1); marcas(/~~(.+?)~~/g, 2);
    const hallados = [], elegidos = [];
    RE.lastIndex = 0;
    let m;
    while ((m = RE.exec(s))) {
      const crudo = m[2], norm = sinTildes(crudo).toUpperCase();
      if (crudo !== crudo.toUpperCase() && !PALABRAS.has(norm)) continue;
      if (norm === 'USD' || norm === 'ARS') continue;
      if (!elegidos.includes(norm)) { if (elegidos.length >= 3) continue; elegidos.push(norm); }
      const ini = m.index + m[1].length;
      hallados.push([ini, ini + 1 + crudo.length]);
    }
    return hallados;
  }
  window.puenteCotizasTexto = rangosEnTexto;
  // la hora del mensaje (como la guarda Haven: UTC, con o sin la Z), en milisegundos y sin las fracciones
  function horaDe(msgEl) {
    const s = String(msgEl.dataset.time || '').trim();
    const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(s);
    if (m) return Date.parse(m[1] + 'T' + m[2] + (m[3] || 'Z'));
    const t = Date.parse(s);
    return isNaN(t) ? Date.now() : Math.floor(t / 1000) * 1000;
  }
  // el texto del mensaje (no el de otro adentro)
  function contenido(msgEl) {
    for (const c of msgEl.querySelectorAll('.message-content, .thread-msg-content')) if (c.closest('[data-msg-id]') === msgEl) return c;
    return null;
  }
  // (le quitaron la vista previa: lo sabe el historial, o lo contesta cotiza.js si el historial llego antes de tiempo)
  const quitadas = new Set();
  const quitada = (msgEl) => msgEl.dataset.sinVista === '1' || quitadas.has(String(msgEl.dataset.msgId)) || !!(window.puenteVistaQuitada && window.puenteVistaQuitada(msgEl.dataset.msgId));

  // ── Los datos (cotiza.js): de a pocos a la vez, y lo que ya vino no se vuelve a pedir ──
  const cache = new Map(); // simbolo|t|periodo -> promesa de la tarjeta (o null)
  let activos = 0; const cola = [];
  function enCola(fn) {
    return new Promise((ok) => {
      const correr = () => { activos++; fn().then(ok, () => ok(null)).finally(() => { activos--; const sig = cola.shift(); if (sig) sig(); }); };
      if (activos < 3) correr(); else cola.push(correr);
    });
  }
  function pedir(sims, t, p, id) {
    const clave = (s) => s + '|' + t + '|' + (p || '');
    const faltan = sims.filter((s) => !cache.has(clave(s)));
    if (faltan.length) {
      if (cache.size > 400) cache.clear();
      const resp = enCola(() => fetch('/puente/api/cotiza?s=' + encodeURIComponent(faltan.join(',')) + '&t=' + t + (p ? '&p=' + encodeURIComponent(p) : '') + (id ? '&m=' + encodeURIComponent(id) : ''), { headers: { Authorization: 'Bearer ' + token() } })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null));
      for (const s of faltan) {
        cache.set(clave(s), resp.then((d) => {
          if (d && d.quitada) { if (id) quitadas.add(String(id)); cache.delete(clave(s)); return null; }
          const c = d && d.cartas ? d.cartas[s] : undefined;
          if (c === undefined || (c && c.falla)) { cache.delete(clave(s)); return null; } // (no contesto: la proxima vez se pide de nuevo)
          return c;
        }));
      }
    }
    return Promise.all(sims.map((s) => cache.get(clave(s))));
  }

  // ── Dibujar ──
  // el grafico: la linea fina, el area apenas pintada y la referencia punteada en gris, con su valor del lado
  // contrario a la linea; queda 14 px libres arriba y abajo para ese texto
  function dibujar(box) {
    const c = box._carta, w = Math.round(box.clientWidth), h = Math.round(box.clientHeight);
    if (!c || w < 40 || h < 30) return;
    const s = c.serie, t0 = s[0][0], t1 = s[s.length - 1][0] || t0 + 1, sube = c.precio >= c.ref, color = sube ? '#2dc770' : '#f23f43';
    const vals = s.map((q) => q[1]).concat([c.ref, c.precio]);
    let lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (hi === lo) { hi += 1; lo -= 1; }
    const X = (t) => ((t - t0) / (t1 - t0 || 1)) * (w - 6) + 1, Y = (v) => (1 - (v - lo) / (hi - lo)) * (h - 28) + 14;
    const pts = s.map((q) => [X(q[0]), Y(q[1])]);
    const linea = pts.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
    const fin = pts[pts.length - 1], area = linea + ' L ' + fin[0].toFixed(1) + ' ' + h + ' L ' + pts[0][0].toFixed(1) + ' ' + h + ' Z';
    const yr = Y(c.ref), cola2 = pts.slice(Math.floor(pts.length * 0.7));
    const lineaAbajo = cola2.reduce((a, q) => a + q[1], 0) / cola2.length > yr;
    const id = 'pcg' + Math.random().toString(36).slice(2, 8);
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', L('Gráfico de ' + c.nombre + ': de ' + plata(c, s[0][1]) + ' a ' + plata(c, c.precio), `${c.nombre} chart: from ${plata(c, s[0][1])} to ${plata(c, c.precio)}`));
    svg.innerHTML = '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + color + '" stop-opacity=".26"/><stop offset="1" stop-color="' + color + '" stop-opacity="0"/></linearGradient></defs>'
      + '<line x1="0" x2="' + w + '" y1="' + yr.toFixed(1) + '" y2="' + yr.toFixed(1) + '" stroke="#55565e" stroke-width="1" stroke-dasharray="3 3"/>'
      + '<path d="' + area + '" fill="url(#' + id + ')"/>'
      + '<path d="' + linea + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'
      + '<circle cx="' + fin[0].toFixed(1) + '" cy="' + fin[1].toFixed(1) + '" r="3.5" fill="' + color + '" stroke="#222126" stroke-width="2"/>';
    const tx = document.createElementNS(ns, 'text');
    tx.setAttribute('x', String(w - 2)); tx.setAttribute('y', (lineaAbajo ? yr - 4 : yr + 11).toFixed(1));
    tx.setAttribute('text-anchor', 'end'); tx.setAttribute('class', 'pc-ref');
    tx.textContent = c.refTxt + ' ' + nf(c.ref, dec(c.ref));
    svg.appendChild(tx);
    box.textContent = '';
    box.appendChild(svg);
  }
  // (se redibuja si cambia el ancho: girar el celular, abrir un hilo; la que ya no esta se suelta)
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver((es) => {
    for (const e of es) { if (!e.target.isConnected) { ro.unobserve(e.target); continue; } try { dibujar(e.target); } catch { /* sigue */ } }
  }) : null;
  function eje(c) {
    const a = c.serie[0][0], b = c.serie[c.serie.length - 1][0];
    if (c.periodo === '1D') return fecha(a) === fecha(b) ? [hora(a), hora(b)] : [fecha(a) + ' ' + hora(a), fecha(b) + ' ' + hora(b)];
    if (c.periodo === '6M' || c.periodo === '1A') return [fechaAnio(a), fechaAnio(b)];
    return [fecha(a), fecha(b)];
  }
  // una tarjeta: ctx = { id (del mensaje), sim (como se escribio), t (hora del mensaje) }
  function tarjeta(c, ctx) {
    if (c.tipo === 'tabla') return tabla(c, ctx);
    const sube = c.precio >= c.ref;
    const k = el('div', 'puente-cotiza ' + (sube ? 'sube' : 'baja'));
    k.dataset.sim = ctx.sim;
    k.appendChild(el('div', 'pc-sitio', c.sitio));
    const tt = el(c.url ? 'a' : 'div', 'pc-titulo');
    if (c.url) { tt.href = c.url; tt.target = '_blank'; tt.rel = 'noopener noreferrer nofollow'; }
    tt.append(el('b', null, '$' + ctx.sim.toUpperCase()), el('span', null, ' · ' + c.nombre));
    k.appendChild(tt);
    const cambio = c.precio - c.ref, pct = c.ref ? (cambio / c.ref) * 100 : 0;
    const p = el('div', 'pc-precio');
    p.appendChild(el('span', 'pc-valor', plata(c, c.precio)));
    const v = el('span', 'pc-var', (sube ? '▲ +' : '▼ −') + nf(cambio, decCambio(cambio, c.precio)) + ' (' + (sube ? '+' : '−') + nf(pct, 2) + '%)');
    v.appendChild(el('small', null, c.etiqueta));
    p.appendChild(v);
    k.appendChild(p);
    if (c.tipo === 'dolar') k.appendChild(el('div', 'pc-extra', L((c.compra != null ? 'Compra ' + plata(c, c.compra) + ' · ' : '') + 'Venta ' + plata(c, c.precio), `${c.compra != null ? `Buy ${plata(c, c.compra)} · ` : ''}Sell ${plata(c, c.precio)}`)));
    const g = el('div', 'pc-graf'); g._carta = c;
    k.appendChild(g);
    const [a, b] = eje(c), e = el('div', 'pc-eje');
    e.append(el('span', null, a), el('span', null, b));
    k.appendChild(e);
    // el pie: los periodos y la fuente, en una sola linea
    const pie = el('div', 'pc-pie'), per = el('div', 'pc-periodos');
    per.setAttribute('role', 'group'); per.setAttribute('aria-label', L('Período del gráfico', 'Chart period'));
    for (const x of c.periodos || []) {
      const bt = el('button', x === c.periodo ? 'activo' : null, x); bt.type = 'button';
      bt.title = { '1D': L('Un día', 'One day'), '1S': L('Una semana', 'One week'), '1M': L('Un mes', 'One month'), '6M': L('Seis meses', 'Six months'), '1A': L('Un año', 'One year') }[x] || x;
      bt.setAttribute('aria-pressed', String(x === c.periodo));
      bt.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); if (x !== c.periodo) cambiar(k, ctx, x); });
      per.appendChild(bt);
    }
    pie.append(per, el('span', 'pc-fuente', c.fuente));
    k.appendChild(pie);
    setTimeout(() => { try { dibujar(g); } catch { /* sigue */ } if (ro) ro.observe(g); }, 0);
    return k;
  }
  // $DÓLAR: todos en una tabla (compra, venta y lo que cambio en el dia)
  function tabla(c, ctx) {
    const k = el('div', 'puente-cotiza pc-tabla');
    k.dataset.sim = ctx.sim;
    k.appendChild(el('div', 'pc-sitio', c.sitio));
    const tt = el('div', 'pc-titulo');
    tt.append(el('b', null, '$' + ctx.sim.toUpperCase()), el('span', null, ' · ' + c.nombre));
    k.appendChild(tt);
    const tb = el('table', 'pc-dolares'), cab = el('tr');
    for (const x of ['', L('Compra', 'Buy'), L('Venta', 'Sell'), L('Día', 'Day')]) cab.appendChild(el('th', null, x));
    tb.appendChild(cab);
    for (const f of c.filas) {
      const tr = el('tr'), sube = f.varDia == null || f.varDia >= 0;
      tr.append(el('td', null, f.nombre), el('td', null, f.compra == null ? '—' : nf(f.compra, 0)), el('td', null, nf(f.venta, 0)),
        el('td', f.varDia == null ? null : sube ? 'sube' : 'baja', f.varDia == null ? '—' : (sube ? '▲ ' : '▼ ') + nf(f.varDia, 1) + '%'));
      tb.appendChild(tr);
    }
    k.appendChild(tb);
    const pie = el('div', 'pc-pie');
    pie.appendChild(el('span', 'pc-fuente', L('En pesos · ' + c.fuente + ' · ' + fecha(c.cuando) + ' ' + hora(c.cuando), `In pesos · ${c.fuente} · ${fecha(c.cuando)} ${hora(c.cuando)}`)));
    k.appendChild(pie);
    return k;
  }
  // otro periodo (solo para quien lo toca): se pide y se cambia la tarjeta; queda elegido para ese mensaje
  const elegido = new Map(); // id|simbolo -> periodo
  function cambiar(k, ctx, p) {
    elegido.set(ctx.id + '|' + ctx.sim, p);
    if (elegido.size > 300) elegido.delete(elegido.keys().next().value);
    k.classList.add('pc-cargando');
    pedir([ctx.sim], ctx.t, p, ctx.id).then(([c]) => {
      if (!k.isConnected) return;
      k.classList.remove('pc-cargando');
      if (!c || c.sinDatos) { try { window.app && window.app._showToast && window.app._showToast(L('No hay datos para ese período.', 'There is no data for that period.'), 'info'); } catch { /* sin aviso */ } return; }
      k.replaceWith(tarjeta(c, ctx));
    });
  }

  // ── Cada mensaje: sus tarjetas al final, una vez (y de nuevo si cambia el texto) ──
  function procesar(msgEl) {
    if (!msgEl.isConnected || !msgEl.dataset.msgId) return;
    const cont = contenido(msgEl);
    if (!cont) return;
    const viejo = cont.querySelector(':scope > .puente-cotizas');
    const sims = quitada(msgEl) ? [] : simbolos(cont), clave = sims.join(',');
    if (!sims.length) { if (viejo) viejo.remove(); return; }
    if (viejo && viejo.dataset.sims === clave) return; // (ya estan)
    const id = msgEl.dataset.msgId, t = horaDe(msgEl);
    // (la caja queda aunque ningun simbolo tenga datos, vacia y sin verse: asi no se vuelve a pedir en cada cambio)
    const box = el('div', 'puente-cotizas'); box.dataset.sims = clave;
    if (viejo) viejo.replaceWith(box); else cont.appendChild(box);
    pedir(sims, t, '', id).then((cartas) => {
      if (!box.isConnected || quitada(msgEl)) return;
      cartas.forEach((c, i) => {
        if (!c || c.sinDatos) return;
        const ctx = { id, sim: sims[i], t }, k = tarjeta(c, ctx);
        box.appendChild(k);
        const p = elegido.get(id + '|' + sims[i]);
        if (p && p !== c.periodo) cambiar(k, ctx, p);
      });
    });
  }
  // lo que cambia en las listas de mensajes (mensajes nuevos, los que se cargan, los editados): se mira despues
  const pendientes = new Set();
  let programado = false;
  function anotar(m) {
    if (!m || !m.dataset || !m.dataset.msgId) return;
    pendientes.add(m);
    if (programado) return;
    programado = true;
    // (un temporizador y no requestAnimationFrame: con la pestaña en segundo plano tambien se arman)
    setTimeout(() => {
      programado = false;
      const l = [...pendientes]; pendientes.clear();
      for (const x of l) { try { procesar(x); } catch (err) { console.warn('[puente] cotizaciones:', err); } }
    }, 30);
  }
  const obs = new MutationObserver((muts) => {
    for (const mu of muts) {
      const tg = mu.target.nodeType === 1 ? mu.target : mu.target.parentElement;
      if (!tg || !tg.closest(LISTAS) || tg.closest('.puente-cotizas')) continue;
      if (mu.type === 'childList') {
        let propios = mu.addedNodes.length > 0;
        for (const n of mu.addedNodes) {
          if (n.nodeType !== 1) { propios = false; continue; }
          if (n.classList.contains('puente-cotizas')) continue;
          propios = false;
          if (n.matches('[data-msg-id]')) anotar(n);
          else for (const m of n.querySelectorAll('[data-msg-id]')) anotar(m);
        }
        if (propios) continue;
      }
      anotar(tg.closest('[data-msg-id]'));
    }
  });
  obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  setTimeout(() => { for (const m of document.querySelectorAll('#messages [data-msg-id], #thread-messages [data-msg-id]')) anotar(m); }, 1500);
  // Le quitaron la vista previa a un mensaje (la ✕): las tarjetas tambien se van, para todos
  (function esperar(n) {
    const app = window.app;
    if (!app || !app.socket) { if (n < 120) setTimeout(() => esperar(n + 1), 1000); return; }
    app.socket.on('puente-embeds', (d) => {
      if (!d || !d.messageId || !Array.isArray(d.embeds) || d.embeds.length || d.haven) return;
      quitadas.add(String(d.messageId));
      document.querySelectorAll('[data-msg-id="' + String(d.messageId).replace(/[^\w-]/g, '') + '"] .puente-cotizas').forEach((b) => b.remove());
    });
  })(0);
});

// Mientras se escribe, los simbolos que van a tener tarjeta ($UMAC, $BTC, $BLUE) se ven en azul, como en X: asi se
// sabe que se detectaron. En la PC el cuadro principal es el de los emojis dibujados, que los marca el mismo (ped-tic).
// Los demas (el del celular y el de los hilos) son cuadros de texto, que no
// pueden pintar una parte de su texto: encima va una copia exacta (misma letra, tamaño, margenes, ancho y
// desplazamiento; no se puede tocar ni seleccionar) con los simbolos en azul, y el texto propio del cuadro se vuelve
// transparente (el cursor y la seleccion siguen siendo los suyos). Solo mientras hay alguno: sin simbolos, el cuadro
// queda como siempre. Si algo falla, vuelve a lo normal.
// (puente-tickers-al-escribir)
cvTemprano('simbolos-en-azul', function () {
  const CAJAS = '#message-input, #thread-input';
  const COPIAR = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'fontStretch', 'fontFeatureSettings', 'fontKerning',
    'lineHeight', 'letterSpacing', 'wordSpacing', 'textIndent', 'textTransform', 'textAlign', 'tabSize', 'direction',
    'wordBreak', 'overflowWrap', 'hyphens', 'textRendering', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderTopLeftRadius', 'borderTopRightRadius',
    'borderBottomLeftRadius', 'borderBottomRightRadius'];
  // (en el iPhone el cuadro tiene 3 px de margen de mas a los costados, que no figuran en su estilo)
  const IOS = /iP(hone|ad|od)/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const ZW = String.fromCharCode(0x200b);
  const st = document.createElement('style');
  st.textContent = 'textarea.pc-tic-on{color:transparent!important;-webkit-text-fill-color:transparent!important}'
    + 'textarea.pc-tic-on::selection{color:transparent;-webkit-text-fill-color:transparent;background:rgba(88,101,242,.45)}'
    + '.pc-tic-espejo{position:absolute;display:none;box-sizing:border-box;margin:0;overflow:hidden;pointer-events:none;user-select:none;'
    + '-webkit-user-select:none;background:transparent!important;border-style:solid!important;border-color:transparent!important;box-shadow:none!important;z-index:1}'
    + '.pc-tic-espejo.on{display:block}.pc-tic-espejo .pc-tic,.puente-editor .ped-tic{color:#00a8fc}';
  document.head.appendChild(st);
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const datos = new WeakMap(); // cuadro -> { espejo, on, color, caret, txt, pos }
  const valorNativo = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  // (el de la PC, escondido debajo del de los emojis: ese no se toca, y menos su color, que el otro copia)
  const escondido = (ta) => ta.classList.contains('puente-ta-oculto');

  // Como muestra el cuadro los espacios y los saltos de linea: Chrome los respeta aunque su estilo diga "normal" (en
  // el celular lo dice) y otro navegador podria juntarlos. Se prueba una vez, con un cuadro invisible
  const modos = new Map();
  function modoEspejo(ws) {
    if (ws !== 'normal' && ws !== 'pre-line') return ws;
    if (!modos.has(ws)) {
      let r = 'pre-wrap';
      const p = document.createElement('textarea');
      try {
        p.setAttribute('aria-hidden', 'true'); p.tabIndex = -1;
        p.style.cssText = ['position:absolute', 'left:-9999px', 'top:0', 'visibility:hidden', 'width:120px', 'height:0', 'min-height:0',
          'margin:0', 'padding:0', 'border:0', 'font:16px/20px monospace', 'overflow:hidden', 'resize:none', 'white-space:' + ws].join('!important;') + '!important';
        document.body.appendChild(p);
        const alto = (v) => { valorNativo.set.call(p, v); return p.scrollHeight; };
        const una = alto('x x');
        r = alto('x' + ' '.repeat(40) + 'x') > una ? 'pre-wrap' : alto('x\nx') > una ? 'pre-line' : 'normal';
      } catch { /* queda pre-wrap, como en Chrome */ } finally { p.remove(); }
      modos.set(ws, r);
    }
    return modos.get(ws);
  }

  const activos = new Set(); // los cuadros con la copia encima
  function apagar(ta) {
    const d = datos.get(ta);
    ta.classList.remove('pc-tic-on');
    activos.delete(ta);
    if (!d) return;
    d.espejo.classList.remove('on'); d.espejo.textContent = '';
    if (d.on) { if (d.caret) ta.style.setProperty('caret-color', d.caret); else ta.style.removeProperty('caret-color'); }
    d.on = false; d.txt = null; d.pos = '';
  }
  // la copia, del mismo tamaño y en el mismo lugar que el cuadro (sin la barra de desplazamiento, si tiene)
  function medir(ta, d) {
    const cs = getComputedStyle(ta), e = d.espejo;
    for (const p of COPIAR) e.style[p] = cs[p];
    e.style.whiteSpace = modoEspejo(cs.whiteSpace);
    const bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0, bt = parseFloat(cs.borderTopWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0;
    e.style.width = (ta.clientWidth + bl + br) + 'px';
    e.style.height = (ta.clientHeight + bt + bb) + 'px';
    e.style.left = ta.offsetLeft + 'px';
    e.style.top = ta.offsetTop + 'px';
    // (una capa arriba del cuadro, que tiene la suya y en el celular un fondo propio; las listas de menciones y
    // emojis siguen arriba de todo)
    const z = parseInt(cs.zIndex, 10);
    e.style.zIndex = String(Number.isFinite(z) ? z + 1 : 1);
    if (IOS) { e.style.paddingLeft = (parseFloat(cs.paddingLeft) + 3) + 'px'; e.style.paddingRight = (parseFloat(cs.paddingRight) + 3) + 'px'; }
    // (por si la copia no se ubica respecto de lo mismo que el cuadro: se corrige con lo que se ve)
    const r1 = ta.getBoundingClientRect(), r2 = e.getBoundingClientRect();
    if (Math.abs(r1.left - r2.left) > 0.05) e.style.left = (ta.offsetLeft + r1.left - r2.left) + 'px';
    if (Math.abs(r1.top - r2.top) > 0.05) e.style.top = (ta.offsetTop + r1.top - r2.top) + 'px';
    d.pos = ta.offsetLeft + ',' + ta.offsetTop + ',' + ta.clientWidth + ',' + ta.clientHeight;
  }
  function pintar(ta) {
    if (!ta.isConnected || escondido(ta) || typeof window.puenteCotizasTexto !== 'function') return apagar(ta);
    const txt = valorNativo.get.call(ta), rs = window.puenteCotizasTexto(txt);
    if (!rs.length || !ta.offsetParent) return apagar(ta);
    let d = datos.get(ta);
    if (!d || !d.espejo.isConnected) {
      const e = document.createElement('div');
      e.className = 'pc-tic-espejo'; e.setAttribute('aria-hidden', 'true');
      d = { espejo: e, on: false, color: '', caret: '', txt: null, pos: '' };
      datos.set(ta, d);
    }
    if (d.espejo.nextSibling !== ta) ta.before(d.espejo);
    // el color del texto, antes de volverlo transparente (para la copia y el cursor)
    if (!d.on) {
      d.color = getComputedStyle(ta).color;
      d.caret = ta.style.getPropertyValue('caret-color');
      ta.style.setProperty('caret-color', d.color);
    }
    let html = '', i = 0;
    for (const [a, b] of rs) { html += esc(txt.slice(i, a)) + '<span class="pc-tic">' + esc(txt.slice(a, b)) + '</span>'; i = b; }
    html += esc(txt.slice(i)) + (txt.endsWith('\n') ? ZW : '');
    d.espejo.style.color = d.color;
    d.espejo.innerHTML = html;
    d.espejo.classList.add('on');
    medir(ta, d);
    ta.classList.add('pc-tic-on');
    d.on = true; d.txt = txt;
    d.espejo.scrollTop = ta.scrollTop; d.espejo.scrollLeft = ta.scrollLeft;
    activos.add(ta); vigilar();
  }
  const pendientes = new Set();
  let programado = false;
  function programar(ta) {
    pendientes.add(ta);
    if (programado) return;
    programado = true;
    Promise.resolve().then(() => {
      programado = false;
      for (const x of [...pendientes]) { pendientes.delete(x); try { pintar(x); } catch (err) { try { apagar(x); } catch { /* sigue */ } console.warn('[puente] tickers al escribir:', err); } }
    });
  }
  // Mientras hay una copia encima, cada tanto se mira que siga igual que el cuadro: si el texto cambio sin avisar,
  // si el cuadro se movio, se escondio o lo sacaron, se arregla (o se saca la copia)
  let reloj = 0;
  function vigilar() {
    if (reloj) return;
    reloj = setInterval(() => {
      for (const ta of [...activos]) {
        const d = datos.get(ta);
        if (!d || !d.on) { activos.delete(ta); continue; }
        if (!ta.isConnected) { apagar(ta); d.espejo.remove(); continue; }
        if (escondido(ta) || !ta.offsetParent || valorNativo.get.call(ta) !== d.txt
          || ta.offsetLeft + ',' + ta.offsetTop + ',' + ta.clientWidth + ',' + ta.clientHeight !== d.pos) programar(ta);
      }
      if (!activos.size) { clearInterval(reloj); reloj = 0; }
    }, 400);
  }
  // Cada cuadro, la primera vez: tambien cuando el chat le cambia el texto por su cuenta (al mandar lo vacia, al
  // editar o citar lo llena), cuando cambia de tamaño y cuando se desplaza. Si otro ya escuchaba ese cambio, se
  // engancha encima de el y lo sigue llamando
  function enganchar(ta) {
    if (escondido(ta)) return;
    const actual = Object.getOwnPropertyDescriptor(ta, 'value');
    if (!actual || actual.set !== ta.__pcTicSet) {
      const base = actual && actual.get && actual.set ? actual : valorNativo;
      const set = function (v) { base.set.call(this, v); programar(this); };
      try {
        Object.defineProperty(ta, 'value', { configurable: true, enumerable: true, get() { return base.get.call(this); }, set });
        ta.__pcTicSet = set;
      } catch { /* sin eso: igual se repinta con cada tecla, y el reloj lo revisa */ }
    }
    if (ta.__pcTicObs) return;
    ta.__pcTicObs = true;
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { const d = datos.get(ta); if (d && d.on) programar(ta); }).observe(ta);
    ta.addEventListener('scroll', () => { const d = datos.get(ta); if (d && d.on) { d.espejo.scrollTop = ta.scrollTop; d.espejo.scrollLeft = ta.scrollLeft; } }, { passive: true });
  }
  const esCaja = (t) => t instanceof HTMLTextAreaElement && t.matches(CAJAS);
  for (const ev of ['input', 'focusin', 'keyup', 'cut', 'paste', 'compositionend']) {
    document.addEventListener(ev, (e) => { if (esCaja(e.target)) { enganchar(e.target); programar(e.target); } }, true);
  }
  // (si la ventana cambia de tamaño, la caja tambien: se vuelve a medir)
  window.addEventListener('resize', () => { for (const ta of activos) programar(ta); }, { passive: true });
  // al abrir, los que ya existen (con texto guardado, por ejemplo)
  setTimeout(() => { for (const ta of document.querySelectorAll(CAJAS)) { if (!(ta instanceof HTMLTextAreaElement)) continue; enganchar(ta); programar(ta); } }, 2000);
});
