// "La economía del club" (/puente/economia): el panel en vivo de las CV Coins de todas las cuentas juntas
// (economia-publica.js) y las Metas del club (metas.js: por ahora, torneos especiales). Se actualiza solo cada minuto
// mientras se ve. Solo totales: nada de nadie en particular (los cuidados estan en economia-publica.js).
// Los graficos: SVG a mano, con el detalle al pasar el mouse o tocar y una tabla con los numeros de cada uno. Colores
// (probados para daltonismo y contra el fondo): azul lo que se crea, naranja lo que se gasta, violeta los de una sola
// serie; verde, amarillo y rojo solo para el semaforo, siempre con su dibujo y su palabra.
(function () {
  'use strict';
  const token = (() => { try { return localStorage.getItem('haven_token'); } catch { return null; } })();
  const panel = document.getElementById('panel');
  const vivo = document.getElementById('vivo');
  const vivoTexto = document.getElementById('vivo-texto');
  const AR = 'America/Argentina/Buenos_Aires';
  const NS = 'http://www.w3.org/2000/svg';
  const MIN = 60e3, DIA = 864e5;
  const COL = { creadas: '#4c9bf8', gastadas: '#f28a3c', una: '#a98bfa' };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const sv = (tag, at) => { const e = document.createElementNS(NS, tag); if (at) for (const k in at) e.setAttribute(k, at[k]); return e; };
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('es-AR');
  const dec = (n, d = 1) => (Number(n) || 0).toLocaleString('es-AR', { maximumFractionDigits: d });
  const pct = (n, d = 1) => dec(n, d) + '%';
  const hora = (ms) => new Date(ms).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: AR });
  const fecha = (ms) => new Date(ms).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric', timeZone: AR });
  const diaTxt = (s) => { const p = String(s).split('-'); return Number(p[2]) + '/' + Number(p[1]); };
  const monedas = (n) => fmt(n) + ' CV Coins';

  let datos = null, metas = null, puede = true, motivo = '', periodo = '7d';
  let ultimo = 0, pidiendo = false, parado = false, ancho = 0;
  const abiertos = new Set(); // las tablas "Ver los números" abiertas (siguen abiertas al actualizar)
  const aportes = new Map(); // lo que alguien esta por aportar (no se borra al actualizar)

  function estado(texto, enlace) {
    vivoTexto.textContent = texto;
    if (enlace) { vivoTexto.append(' '); const a = el('a', null, enlace[0]); a.href = enlace[1]; vivoTexto.appendChild(a); }
  }
  function parar(texto, entrar) {
    parado = true;
    vivo.classList.add('quieto');
    estado(texto, entrar ? ['Entrar', '/?volver=' + encodeURIComponent(location.pathname)] : null);
  }
  if (!token) { parar('Para ver la economía del club entrá con tu cuenta.', true); return; }

  const pedir = (url, op) => fetch(url, Object.assign({ headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } }, op || {}))
    .then((r) => r.json().catch(() => ({})).then((d) => ({ ok: r.ok, status: r.status, d })));

  function traer() {
    if (pidiendo || parado) return;
    pidiendo = true;
    Promise.all([pedir('/puente/api/economia'), pedir('/puente/api/metas').catch(() => null)])
      .then(([e, m]) => {
        if (!e.ok) {
          if (e.status === 401) return parar('Tu sesión se cerró. Volvé a entrar para ver la economía del club.', true);
          if (e.status === 403) return parar(e.d.error || 'Para ver la economía del club hace falta una cuenta.');
          if (e.status === 429) return estado('Muchos pedidos seguidos: se actualiza en un minuto.');
          if (!datos) return estado(e.d.error || 'No se pudo cargar. Probá de nuevo en un rato.');
          return estado('No se pudo actualizar: se vuelve a intentar en un minuto.');
        }
        datos = e.d; ultimo = Date.now();
        if (m && m.ok) { metas = m.d.metas || []; puede = m.d.puede !== false; motivo = m.d.motivo || ''; }
        estado('En vivo · números de las ' + hora(datos.actualizado) + ' · se actualiza solo cada minuto');
        pintar();
      })
      .catch(() => estado(datos ? 'Sin conexión: se vuelve a intentar en un minuto.' : 'No hay conexión. Probá de nuevo en un rato.'))
      .finally(() => { pidiendo = false; });
  }

  // ── Piezas ──
  function tarjeta(id, titulo, nota) {
    const t = el('section', 'tarjeta');
    t.id = id;
    t.appendChild(el('h2', null, titulo));
    if (nota) t.appendChild(el('p', 'nota', nota));
    return t;
  }
  function tabla(clave, cabeza, filas, titulo) {
    const d = el('details', 'numeros');
    d.open = abiertos.has(clave);
    d.addEventListener('toggle', () => { if (d.open) abiertos.add(clave); else abiertos.delete(clave); });
    d.appendChild(el('summary', null, titulo || 'Ver los números'));
    const t = el('table'), cab = el('thead'), fila = el('tr');
    for (const c of cabeza) fila.appendChild(el('th', null, c));
    cab.appendChild(fila); t.appendChild(cab);
    const cuerpo = el('tbody');
    for (const f of filas) { const tr = el('tr'); f.forEach((c, i) => tr.appendChild(el('td', i ? 'n' : null, c))); cuerpo.appendChild(tr); }
    t.appendChild(cuerpo);
    const caja = el('div', 'tabla'); caja.appendChild(t); d.appendChild(caja);
    return d;
  }
  function leyenda(series) {
    const l = el('div', 'leyenda');
    for (const [nombre, color] of series) { const s = el('span'); const i = el('i'); i.style.background = color; s.append(i, nombre); l.appendChild(s); }
    return l;
  }
  function cifra(numero, texto) { const c = el('div', 'cifra'); c.append(el('b', null, numero), el('span', null, texto)); return c; }
  // Una escala con pasos redondos (1, 2 o 5 por una potencia de 10)
  function escala(max, n) {
    n = n || 4;
    if (!(max > 0)) return { tope: n, paso: 1 };
    const crudo = max / n, p = Math.pow(10, Math.floor(Math.log10(crudo)));
    const paso = Math.max(1, [1, 2, 5, 10].map((m) => m * p).find((x) => x >= crudo) || 10 * p);
    return { tope: Math.ceil(max / paso) * paso, paso };
  }
  const barra = (x, y, w, h) => { const r = Math.min(4, w / 2, h); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };

  // El marco de un grafico: el SVG al ancho de la tarjeta (se vuelve a dibujar si cambia) y su cartelito
  function marco(alto, izq, etiqueta) {
    const wrap = el('div', 'grafico');
    const W = Math.max(260, Math.min(640, (panel.clientWidth || 600) - 38)), H = alto;
    const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': etiqueta || '' });
    const tip = el('div', 'tip'); tip.hidden = true;
    wrap.append(s, tip);
    return { wrap, s, tip, W, H, m: { l: izq || 44, r: 14, t: 12, b: 26 } };
  }
  function punto(f, e) { const r = f.s.getBoundingClientRect(); return { x: (e.clientX - r.left) * (f.W / r.width), y: (e.clientY - r.top) * (f.W / r.width) }; }
  function mostrar(f, x, y, lineas) {
    f.tip.replaceChildren(...lineas.map(([texto, color, titulo]) => {
      const p = el('div', titulo ? 'tt' : null);
      if (color) { const i = el('i'); i.style.background = color; p.appendChild(i); }
      p.append(texto);
      return p;
    }));
    f.tip.hidden = false;
    const r = f.s.getBoundingClientRect(), k = r.width / f.W;
    const tw = f.tip.offsetWidth, th = f.tip.offsetHeight;
    let left = x * k + 14;
    if (left + tw > r.width) left = x * k - tw - 14;
    if (left < 0) left = Math.max(0, Math.min(r.width - tw, x * k - tw / 2));
    let top = y * k - th - 10;
    if (top < 0) top = y * k + 14;
    f.tip.style.left = left + 'px';
    f.tip.style.top = top + 'px';
  }
  const esconder = (f) => { f.tip.hidden = true; };
  function grilla(f, tope, paso, y, fy) {
    for (let v = 0; v <= tope + 1e-9; v += paso) {
      f.s.appendChild(sv('line', { x1: f.m.l, x2: f.W - f.m.r, y1: y(v), y2: y(v), class: v ? 'grilla' : 'base' }));
      const t = sv('text', { x: f.m.l - 8, y: y(v) + 4, class: 'eje', 'text-anchor': 'end' });
      t.textContent = (fy || fmt)(v);
      f.s.appendChild(t);
    }
  }

  // Barras de a pares (lo creado y lo gastado de cada bloque), con la base abajo y la punta redondeada
  function barras(f, grupos, series, etiqueta, detalle) {
    const max = Math.max(1, ...grupos.flatMap((g) => series.map(([k]) => g[k] || 0)));
    const { tope, paso } = escala(max);
    const alto = f.H - f.m.t - f.m.b;
    const y = (v) => f.m.t + alto * (1 - v / tope);
    grilla(f, tope, paso, y);
    const w = (f.W - f.m.l - f.m.r) / grupos.length, hueco = Math.max(4, w * 0.3);
    const bw = Math.max(2, (w - hueco - 2 * (series.length - 1)) / series.length);
    const bandas = [];
    grupos.forEach((g, i) => {
      const banda = sv('rect', { x: f.m.l + i * w, y: f.m.t, width: w, height: alto, class: 'banda' });
      f.s.appendChild(banda); bandas.push(banda);
      series.forEach(([k, , color], j) => {
        const v = g[k] || 0;
        if (!v) return;
        const x = f.m.l + i * w + hueco / 2 + j * (bw + 2), yy = y(v);
        f.s.appendChild(sv('path', { d: barra(x, yy, bw, y(0) - yy), fill: color }));
      });
      const e = etiqueta(i);
      if (e) { const t = sv('text', { x: f.m.l + i * w + w / 2, y: f.H - 8, class: 'eje', 'text-anchor': 'middle' }); t.textContent = e; f.s.appendChild(t); }
    });
    const tapa = sv('rect', { x: f.m.l, y: 0, width: f.W - f.m.l - f.m.r, height: f.H, fill: 'transparent' });
    f.s.appendChild(tapa);
    const mover = (ev) => {
      const p = punto(f, ev), i = Math.max(0, Math.min(grupos.length - 1, Math.floor((p.x - f.m.l) / w)));
      bandas.forEach((b, j) => b.classList.toggle('activa', j === i));
      mostrar(f, f.m.l + i * w + w / 2, f.m.t + 10, detalle(grupos[i]));
    };
    tapa.addEventListener('pointermove', mover);
    tapa.addEventListener('pointerdown', mover);
    tapa.addEventListener('pointerleave', () => { bandas.forEach((b) => b.classList.remove('activa')); esconder(f); });
  }

  // Lineas en el tiempo: una o mas series, con la cruz y los puntos del dia que se mira. Si un valor es mucho mas alto
  // que los demas (el dia de las bienvenidas), la escala sigue a los demas y ese punto se marca arriba con su numero.
  function lineas(f, n, series, etiqueta, detalle, op) {
    op = op || {};
    const vals = series.flatMap((se) => Array.from({ length: n }, (_, i) => Number(se.v(i)) || 0));
    const orden = [...vals].sort((a, b) => b - a);
    let max = Math.max(1, orden[0] || 0);
    const recorte = op.recorte && orden.length > 3 && orden[1] > 0 && orden[0] > 3 * orden[1];
    if (recorte) max = orden[1] * 1.15;
    const { tope, paso } = escala(max);
    const alto = f.H - f.m.t - f.m.b;
    const x = (i) => f.m.l + (n <= 1 ? (f.W - f.m.l - f.m.r) / 2 : (f.W - f.m.l - f.m.r) * i / (n - 1));
    const y = (v) => f.m.t + alto * (1 - Math.min(v, tope) / tope);
    grilla(f, tope, paso, y, op.fy);
    const marcas = Math.min(n, op.marcas || 5);
    for (let k = 0; k < marcas; k++) {
      const i = marcas === 1 ? 0 : Math.round(k * (n - 1) / (marcas - 1));
      const t = sv('text', { x: x(i), y: f.H - 8, class: 'eje', 'text-anchor': k === 0 ? 'start' : k === marcas - 1 ? 'end' : 'middle' });
      t.textContent = etiqueta(i);
      f.s.appendChild(t);
    }
    for (const se of series) {
      const d = Array.from({ length: n }, (_, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(Number(se.v(i)) || 0).toFixed(1)}`).join('');
      if (op.area && series.length === 1) f.s.appendChild(sv('path', { d: `${d}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`, fill: se.color, 'fill-opacity': '0.12' }));
      f.s.appendChild(sv('path', { d, fill: 'none', stroke: se.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      if (recorte) {
        for (let i = 0; i < n; i++) {
          const v = Number(se.v(i)) || 0;
          if (v <= tope) continue;
          f.s.appendChild(sv('circle', { cx: x(i), cy: y(tope), r: 4, fill: se.color, stroke: '#1e1e22', 'stroke-width': 2 }));
          const t = sv('text', { x: Math.min(f.W - f.m.r, Math.max(f.m.l, x(i) + 8)), y: f.m.t + 4, class: 'eje fuera', 'text-anchor': x(i) > f.W - 90 ? 'end' : 'start' });
          t.textContent = '↑ ' + fmt(v);
          f.s.appendChild(t);
        }
      }
    }
    if (n < 1) return;
    const cruz = sv('line', { x1: 0, x2: 0, y1: f.m.t, y2: f.H - f.m.b, class: 'cruz' });
    cruz.style.display = 'none';
    f.s.appendChild(cruz);
    const puntos = series.map((se) => { const c = sv('circle', { r: 4.5, fill: se.color, stroke: '#1e1e22', 'stroke-width': 2 }); c.style.display = 'none'; f.s.appendChild(c); return c; });
    const tapa = sv('rect', { x: f.m.l - 6, y: 0, width: f.W - f.m.l - f.m.r + 12, height: f.H, fill: 'transparent' });
    f.s.appendChild(tapa);
    const mover = (ev) => {
      const p = punto(f, ev);
      const i = n <= 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round((p.x - f.m.l) / ((f.W - f.m.l - f.m.r) / (n - 1)))));
      cruz.setAttribute('x1', x(i)); cruz.setAttribute('x2', x(i)); cruz.style.display = '';
      series.forEach((se, j) => { puntos[j].setAttribute('cx', x(i)); puntos[j].setAttribute('cy', y(Number(se.v(i)) || 0)); puntos[j].style.display = ''; });
      mostrar(f, x(i), Math.min(...series.map((se) => y(Number(se.v(i)) || 0))), detalle(i));
    };
    tapa.addEventListener('pointermove', mover);
    tapa.addEventListener('pointerdown', mover);
    tapa.addEventListener('pointerleave', () => { cruz.style.display = 'none'; puntos.forEach((c) => { c.style.display = 'none'; }); esconder(f); });
  }

  // ── Las partes del panel ──
  const ICONOS = {
    verde: '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="#23a55a"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    amarillo: '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M12 2.2 23 21H1Z" fill="#f0b232" stroke="#f0b232" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 9v5" stroke="#1a1a1e" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="17.4" r="1.4" fill="#1a1a1e"/></svg>',
    rojo: '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="#f23f43"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
  };
  const PALABRA = { verde: 'Sana', amarillo: 'Para mirar', rojo: 'Desbalanceada' };

  function semaforo(s) {
    const t = el('section', 'tarjeta semaforo');
    t.id = 'salud';
    if (!s) { t.appendChild(el('h2', null, 'Cómo está')); t.appendChild(el('p', 'nota', 'Todavía no hay datos suficientes.')); return t; }
    t.classList.add('s-' + s.color);
    const cab = el('div', 'sem-cab');
    const ic = el('span', 'sem-icono'); ic.innerHTML = ICONOS[s.color] || '';
    const txt = el('div');
    txt.append(el('span', 'sem-que', 'Cómo está la economía'), el('b', 'sem-palabra', PALABRA[s.color] || ''));
    cab.append(ic, txt);
    t.appendChild(cab);
    const crece = s.crece >= 0 ? `lo que hay entre todos creció ${pct(s.crece)} por semana` : `lo que hay entre todos bajó ${pct(-s.crece)} por semana`;
    t.appendChild(el('p', null, `En las últimas ${s.semanas} semanas, ${crece}, y se gastó el ${pct(s.gasto, 0)} de lo que se creó.`));
    t.appendChild(el('p', 'nota', `Está sana si crece ${dec(s.creceMax)}% o menos por semana, o si se gasta el ${dec(s.gastoMin, 0)}% o más de lo que se crea: la misma regla que usa el regulador. Si se crean muchas más de las que se gastan, cada CV Coin rinde menos (como la inflación).`));
    return t;
  }

  function cifras(d) {
    const c = el('div', 'cifras');
    c.append(
      cifra(fmt(d.total), 'CV Coins hay ahora entre todas las cuentas'),
      cifra(fmt(d.cuentas), 'cuentas tienen CV Coins'),
      cifra('+' + fmt(d.hoy.creadas) + ' / −' + fmt(d.hoy.gastadas), 'se crearon y se gastaron hoy (desde las 0 h)'),
      cifra(pct(d.velocidad), 'de todo lo que hay se gastó en los últimos 7 días'),
    );
    return c;
  }

  function ultimaHora(v) {
    const t = tarjeta('hora', 'La última hora', `De ${hora(v.desde)} a ${hora(v.hasta)}, en bloques de 5 minutos. Se ve con 5 minutos de demora y sin nombres, para que nadie pueda saber qué hizo otra persona.`);
    t.appendChild(leyenda([['Se crearon', COL.creadas], ['Se gastaron', COL.gastadas]]));
    const total = v.bloques.reduce((s, b) => s + b.creadas + b.gastadas, 0);
    const f = marco(170, 44, 'Lo creado y lo gastado en la última hora, cada 5 minutos');
    barras(f, v.bloques, [['creadas', 'Se crearon', COL.creadas], ['gastadas', 'Se gastaron', COL.gastadas]],
      (i) => (i % 3 === 0 ? hora(v.bloques[i].t) : ''),
      (b) => [[`${hora(b.t)} a ${hora(b.t + 5 * MIN)}`, null, true], [`Se crearon ${fmt(b.creadas)}`, COL.creadas], [`Se gastaron ${fmt(b.gastadas)}`, COL.gastadas]]);
    t.appendChild(f.wrap);
    if (!total) t.appendChild(el('p', 'nota centro', 'En esta hora no se movieron CV Coins.'));
    t.appendChild(el('h3', null, 'Lo que pasó'));
    if (v.paso.length) {
      const ul = el('ul', 'paso');
      for (const p of v.paso) { const li = el('li'); li.append(el('b', null, fmt(p.n)), ' ' + p.texto); ul.appendChild(li); }
      t.appendChild(ul);
    } else t.appendChild(el('p', 'nota', 'Nada para contar: se cuenta lo que pasó 3 veces o más, entre 2 cuentas o más.'));
    t.appendChild(tabla('hora', ['De', 'Se crearon', 'Se gastaron'], v.bloques.map((b) => [`${hora(b.t)} a ${hora(b.t + 5 * MIN)}`, fmt(b.creadas), fmt(b.gastadas)])));
    return t;
  }

  // ── Las Metas del club (por ahora, torneos especiales) ──
  function metaVista(m) {
    const c = el('article', 'meta m-' + m.estado);
    const cab = el('div', 'meta-cab');
    cab.append(el('span', 'meta-icono', m.icono || '🏆'), el('h3', null, m.titulo));
    const ahora = Date.now();
    let chip;
    if (m.estado === 'abierta') {
      const dias = Math.max(0, Math.ceil((m.hasta - ahora) / DIA));
      chip = dias <= 1 ? 'Abierta · termina hoy' : `Abierta · quedan ${dias} días`;
    } else if (m.estado === 'cumplida') chip = m.entregada ? '¡Cumplida y hecha!' : '¡Cumplida!';
    else if (m.estado === 'vencida') chip = 'No se completó · se devolvió todo';
    else chip = 'Cerrada · se devolvió todo';
    cab.appendChild(el('span', 'chip', chip));
    c.appendChild(cab);
    if (m.descripcion) c.appendChild(el('p', null, m.descripcion));
    if (m.premio) { const p = el('p', 'premio'); p.append(el('b', null, m.estado === 'cumplida' ? 'Destrabó: ' : 'Si se cumple: '), m.premio); c.appendChild(p); }
    const parte = Math.min(100, (m.juntado / Math.max(1, m.objetivo)) * 100);
    const pista = el('div', 'progreso');
    pista.setAttribute('role', 'progressbar'); pista.setAttribute('aria-valuemin', '0'); pista.setAttribute('aria-valuemax', String(m.objetivo)); pista.setAttribute('aria-valuenow', String(m.juntado));
    pista.setAttribute('aria-label', `${fmt(m.juntado)} de ${fmt(m.objetivo)} CV Coins`);
    const relleno = el('i'); relleno.style.width = (m.juntado ? Math.max(1.5, parte) : 0) + '%'; pista.appendChild(relleno);
    c.appendChild(pista);
    const linea = el('div', 'meta-linea');
    linea.append(el('span', null, `${fmt(m.juntado)} de ${fmt(m.objetivo)} CV Coins · ${fmt(m.personas)} ${m.personas === 1 ? 'cuenta aportó' : 'cuentas aportaron'}`), el('b', null, pct(parte, 0)));
    c.appendChild(linea);
    if (m.tuyo > 0) c.appendChild(el('p', 'tuyo', `Vos pusiste ${monedas(m.tuyo)}.`));
    if (m.estado === 'abierta') c.appendChild(formAporte(m));
    return c;
  }

  function formAporte(m) {
    const caja = el('div', 'aportar');
    const maximo = Math.min(m.tope - m.tuyo, m.objetivo - m.juntado);
    if (!puede) { caja.appendChild(el('p', 'nota', motivo || 'Ahora no podés aportar.')); return caja; }
    if (maximo <= 0) { caja.appendChild(el('p', 'nota', `Ya pusiste lo máximo por cuenta en esta meta (${monedas(m.tope)}).`)); return caja; }
    const minimo = Math.min(m.minimo, maximo);
    const guardado = aportes.get(m.id) || {};
    const fila = el('div', 'aportar-fila');
    const campo = el('input');
    campo.type = 'number'; campo.min = String(minimo); campo.max = String(maximo); campo.step = '1'; campo.inputMode = 'numeric';
    campo.placeholder = `De ${fmt(minimo)} a ${fmt(maximo)}`;
    campo.setAttribute('aria-label', 'Cuántas CV Coins aportar');
    if (guardado.monto) campo.value = guardado.monto;
    const boton = el('button', 'btn', 'Aportar');
    boton.type = 'button';
    fila.append(campo, boton);
    const rapidos = el('div', 'rapidos');
    const poner = (n) => { campo.value = n; campo.dispatchEvent(new Event('input')); campo.focus(); };
    for (const n of [10, 50, 100, 200]) {
      if (n < minimo || n > maximo) continue;
      const b = el('button', 'rapido', fmt(n)); b.type = 'button';
      b.addEventListener('click', () => poner(n));
      rapidos.appendChild(b);
    }
    if (![10, 50, 100, 200].includes(maximo)) { const b = el('button', 'rapido', 'Todo lo que puedo (' + fmt(maximo) + ')'); b.type = 'button'; b.addEventListener('click', () => poner(maximo)); rapidos.appendChild(b); }
    const aviso = el('p', 'aviso');
    aviso.setAttribute('aria-live', 'polite');
    if (guardado.aviso) { aviso.textContent = guardado.aviso; aviso.classList.toggle('ok', !!guardado.ok); }
    caja.append(fila, rapidos, aviso);
    caja.appendChild(el('p', 'nota chica', `Mínimo ${fmt(m.minimo)}, hasta ${fmt(m.tope)} por cuenta. Lo aportado se gasta; si la meta no se completa a tiempo, se te devuelve.`));
    let confirmando = false;
    const volver = () => { confirmando = false; boton.textContent = 'Aportar'; boton.classList.remove('confirmar'); };
    campo.addEventListener('input', () => { aportes.set(m.id, { monto: campo.value }); volver(); aviso.textContent = ''; });
    boton.addEventListener('click', () => {
      const n = Math.floor(Number(campo.value));
      if (!Number.isFinite(n) || n < minimo || n > maximo) { aviso.className = 'aviso'; aviso.textContent = `Elegí de ${fmt(minimo)} a ${fmt(maximo)} CV Coins.`; campo.focus(); return; }
      if (!confirmando) { confirmando = true; boton.textContent = `Sí, aportar ${fmt(n)}`; boton.classList.add('confirmar'); aviso.className = 'aviso'; aviso.textContent = 'Tocá de nuevo para confirmar.'; return; }
      boton.disabled = true; campo.disabled = true;
      pedir('/puente/api/metas/aportar', { method: 'POST', body: JSON.stringify({ meta: m.id, monto: n }) })
        .then(({ ok, d }) => {
          if (!ok || !d.ok) aportes.set(m.id, { monto: campo.value, aviso: d.error || 'No se pudo. Probá de nuevo.' });
          else {
            aportes.set(m.id, { aviso: (d.puesto < n ? `Se tomaron ${monedas(d.puesto)}: era lo que faltaba. ` : `Aportaste ${monedas(d.puesto)}. `) + (d.cumplida ? '¡Con eso se cumplió la meta!' : '¡Gracias!'), ok: true });
            if (d.meta && metas) metas = metas.map((x) => (x.id === d.meta.id ? d.meta : x));
          }
          volver();
          pintar();
          setTimeout(traer, 1500);
        })
        .catch(() => { aportes.set(m.id, { monto: campo.value, aviso: 'No hay conexión. Probá de nuevo.' }); volver(); pintar(); });
    });
    return caja;
  }

  function seccionMetas() {
    const t = tarjeta('metas', 'Metas del club', 'Torneos especiales que se hacen si entre todos juntamos las CV Coins que hacen falta. Lo que se aporta se gasta y sale de circulación (cuida el valor de todas); si una meta no se completa a tiempo, a cada uno se le devuelve lo suyo. Nadie ve cuánto puso otro.');
    const lista = metas || [];
    if (!lista.length) { t.appendChild(el('p', 'vacio', 'Ahora no hay metas abiertas. Cuando se arme un torneo especial para juntar entre todos, aparece acá y se avisa en #que-paso.')); return t; }
    for (const m of lista) t.appendChild(metaVista(m));
    return t;
  }

  // (la parte de cada renglon, sobre lo que suma la lista: una devolucion de algo comprado antes del periodo resta del total
  // pero no de un renglon, y las partes pasarian del 100%)
  function filas(caja, lista, color) {
    const total = lista.reduce((s, x) => s + x.n, 0);
    const max = Math.max(1, ...lista.map((x) => x.n));
    for (const x of lista) {
      const f = el('div', 'fila');
      const top = el('div', 'fila-top');
      const parte = total ? (x.n / total) * 100 : 0;
      top.append(el('span', 'fila-nombre', x.nombre), el('span', 'fila-n', fmt(x.n) + ' · ' + (parte >= 1 || !x.n ? pct(parte, 0) : 'menos de 1%')));
      const pista = el('div', 'pista'); const i = el('i'); i.style.width = Math.max(1, (x.n / max) * 100) + '%'; i.style.background = color; pista.appendChild(i);
      f.append(top, pista);
      caja.appendChild(f);
    }
  }
  const PERIODOS = [['24h', '24 horas'], ['7d', '7 días'], ['30d', '30 días']];
  function flujos(fl) {
    const t = tarjeta('flujos', 'De dónde salen y en qué se gastan');
    const tabs = el('div', 'tabs');
    tabs.setAttribute('role', 'tablist');
    for (const [k, nombre] of PERIODOS) {
      const b = el('button', 'tab' + (k === periodo ? ' activa' : ''), nombre);
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', k === periodo ? 'true' : 'false');
      b.addEventListener('click', () => { periodo = k; pintar(); });
      tabs.appendChild(b);
    }
    t.appendChild(tabs);
    const f = fl[periodo];
    t.appendChild(el('p', 'resumen', f.creadas
      ? `Se crearon ${monedas(f.creadas)} y se gastaron ${fmt(f.gastadas)}: por cada 100 que se crearon, se gastaron ${fmt((f.gastadas / f.creadas) * 100)}.`
      : `Se gastaron ${monedas(f.gastadas)} y no se creó ninguna.`));
    const dos = el('div', 'dos');
    const salen = el('div', 'col');
    salen.append(el('h3', null, 'De dónde salen'), el('p', 'nota chica', 'Las canillas: lo que se gana.'));
    if (f.salen.length) filas(salen, f.salen, COL.creadas); else salen.appendChild(el('p', 'nota', 'No se creó ninguna.'));
    const van = el('div', 'col');
    van.append(el('h3', null, 'En qué se gastan'), el('p', 'nota chica', 'Los desagües: lo que las saca de circulación.'));
    if (f.van.length) filas(van, f.van, COL.gastadas); else van.appendChild(el('p', 'nota', 'No se gastó nada.'));
    dos.append(salen, van);
    t.appendChild(dos);
    t.appendChild(el('p', 'nota chica', 'Un renglón de menos de 5 cuentas se suma a «Otros», para que no se pueda saber lo de nadie. Las devoluciones se descuentan de lo gastado.'));
    return t;
  }

  function poder(c) {
    const t = tarjeta('canasta', 'Lo que cuesta la canasta del club', 'Cinco cosas que cualquiera compra, con el precio de la última vez que alguien las pagó.');
    const ul = el('ul', 'canasta');
    for (const it of c.items) { const li = el('li'); li.append(el('span', null, it.nombre), el('b', null, fmt(it.precio))); ul.appendChild(li); }
    const tot = el('li', 'total'); tot.append(el('span', null, 'Toda la canasta'), el('b', null, monedas(c.total))); ul.appendChild(tot);
    t.appendChild(ul);
    t.appendChild(el('h3', null, 'Cuántas semanas de actividad hacen falta para comprarla'));
    const s = c.semanas;
    if (s.length >= 2) {
      const f = marco(180, 40, 'Semanas de actividad típica que cuesta la canasta, semana a semana');
      lineas(f, s.length, [{ nombre: 'Semanas', color: COL.una, v: (i) => s[i].semanas || 0 }], (i) => fecha(s[i].desde),
        (i) => [[`Semana del ${fecha(s[i].desde)}`, null, true], [`La cuenta típica ganó ${monedas(s[i].ingreso)}`], [`La canasta costaba ${dec(s[i].semanas)} semanas`, COL.una]],
        { fy: (v) => dec(v), area: true });
      t.appendChild(f.wrap);
    } else if (s.length === 1) t.appendChild(el('p', 'nota', `La semana del ${fecha(s[0].desde)}, la cuenta típica ganó ${monedas(s[0].ingreso)}: la canasta costaba ${dec(s[0].semanas)} semanas.`));
    else t.appendChild(el('p', 'nota', 'Todavía no hay semanas completas para medirlo.'));
    t.appendChild(el('p', 'nota', 'La cuenta típica es la del medio entre las que ganaron algo esa semana (sin bienvenidas ni premios). Si la línea baja, ganar es más fácil comparado con los precios y cada CV Coin rinde menos (como la inflación); si sube, cuesta más. Los precios del club son fijos: lo que cambia es cuánto se gana.'));
    if (s.length) t.appendChild(tabla('canasta', ['Semana del', 'La cuenta típica ganó', 'Semanas'], s.map((x) => [fecha(x.desde), fmt(x.ingreso), dec(x.semanas)])));
    return t;
  }

  function reparto(r) {
    const t = tarjeta('reparto', 'Cómo se reparten');
    const c = el('div', 'cifras');
    c.appendChild(cifra(fmt(r.mediana), 'tiene la cuenta del medio: la mitad de las cuentas tiene menos y la otra mitad, más'));
    if (r.top10 != null) c.appendChild(cifra(pct(r.top10), 'de todas las CV Coins las tiene el 10% de las cuentas con más'));
    t.appendChild(c);
    if (!r.lorenz) { t.appendChild(el('p', 'nota', 'Con menos de 50 cuentas no se muestra el reparto por partes, para que no se pueda saber lo de nadie.')); return t; }
    const fila = el('div', 'lorenz-fila');
    const f = marco(250, 40, 'Curva de Lorenz del reparto de las CV Coins');
    const lado = Math.min(f.W - f.m.l - f.m.r, f.H - f.m.t - f.m.b);
    f.W = f.m.l + lado + f.m.r;
    f.s.setAttribute('viewBox', `0 0 ${f.W} ${f.H}`); f.s.setAttribute('width', f.W);
    f.wrap.classList.add('cuadrado');
    const X = (p) => f.m.l + lado * p, Y = (p) => f.m.t + lado * (1 - p);
    for (const p of [0, 0.25, 0.5, 0.75, 1]) {
      f.s.appendChild(sv('line', { x1: X(0), x2: X(1), y1: Y(p), y2: Y(p), class: p ? 'grilla' : 'base' }));
      const ty = sv('text', { x: X(0) - 6, y: Y(p) + 4, class: 'eje', 'text-anchor': 'end' }); ty.textContent = Math.round(p * 100) + '%'; f.s.appendChild(ty);
      const tx = sv('text', { x: X(p), y: f.H - 8, class: 'eje', 'text-anchor': p === 0 ? 'start' : p === 1 ? 'end' : 'middle' }); tx.textContent = Math.round(p * 100) + '%'; f.s.appendChild(tx);
    }
    f.s.appendChild(sv('line', { x1: X(0), y1: Y(0), x2: X(1), y2: Y(1), class: 'parejo' }));
    const tp = sv('text', { x: X(0.5) - 6, y: Y(0.5) - 8, class: 'eje', 'text-anchor': 'end', transform: `rotate(-45 ${X(0.5) - 6} ${Y(0.5) - 8})` }); tp.textContent = 'reparto parejo'; f.s.appendChild(tp);
    const pts = r.lorenz;
    const d = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${X(px).toFixed(1)},${Y(py).toFixed(1)}`).join('');
    f.s.appendChild(sv('path', { d: `${d}L${X(0)},${Y(0)}Z`, fill: COL.una, 'fill-opacity': '0.12' }));
    f.s.appendChild(sv('path', { d, fill: 'none', stroke: COL.una, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
    const pto = sv('circle', { r: 4.5, fill: COL.una, stroke: '#1e1e22', 'stroke-width': 2 }); pto.style.display = 'none'; f.s.appendChild(pto);
    const tapa = sv('rect', { x: X(0) - 6, y: 0, width: lado + 12, height: f.H, fill: 'transparent' }); f.s.appendChild(tapa);
    const mover = (ev) => {
      const p = punto(f, ev);
      const i = Math.max(1, Math.min(pts.length - 1, Math.round(((p.x - f.m.l) / lado) * (pts.length - 1))));
      const [px, py] = pts[i];
      pto.setAttribute('cx', X(px)); pto.setAttribute('cy', Y(py)); pto.style.display = '';
      mostrar(f, X(px), Y(py), i === pts.length - 1
        ? [['Todas las cuentas', null, true], ['tienen el 100% de las CV Coins', COL.una]]
        : [[`El ${Math.round(px * 100)}% de las cuentas con menos`, null, true], [`tiene el ${pct(py * 100)} de todas las CV Coins`, COL.una]]);
    };
    tapa.addEventListener('pointermove', mover); tapa.addEventListener('pointerdown', mover);
    tapa.addEventListener('pointerleave', () => { pto.style.display = 'none'; esconder(f); });
    const lado2 = el('div', 'lorenz-texto');
    lado2.append(el('b', 'gini', dec(r.gini, 2)), el('span', null, 'índice de Gini'));
    lado2.appendChild(el('p', 'nota', 'De 0 a 1: 0 es que todas las cuentas tienen lo mismo y 1, que una sola tiene todo. La curva muestra cuánto tiene cada parte de las cuentas, de las que menos tienen a las que más: cuanto más lejos de la diagonal, más desparejo.'));
    fila.append(f.wrap, lado2);
    t.appendChild(fila);
    t.appendChild(tabla('reparto', ['Las cuentas con menos', 'Tienen'], pts.slice(1).map(([px, py]) => [Math.round(px * 100) + '%', pct(py * 100)])));
    return t;
  }

  function regulador(r) {
    if (!r) return null;
    let texto;
    if (r.estado === 'mirando') texto = `Está mirando: desde el ${fecha(r.desde)}, cada lunes puede bajar un poco lo que se gana en el lugar que más CV Coins crea, si se crean muchas más de las que se gastan. Nunca toca precios, saldos ni lo ya ganado, y vuelve a subir solo cuando se equilibra.`;
    else if (r.estado === 'apagado') texto = 'Está apagado: no cambia nada de lo que se gana.';
    else if (r.bajos && r.bajos.length) texto = 'Esta semana, ' + r.bajos.map((b) => `lo que se gana ${b.donde} está al ${b.pct}%`).join(' y ') + ': se crean muchas más CV Coins de las que se gastan. Cuando se equilibra, vuelve al 100%.';
    else texto = 'Todo se paga al 100%.';
    const t = tarjeta('regulador', 'El regulador', texto);
    if (r.ultima) t.appendChild(el('p', 'nota', `Lo último que anotó (lunes ${diaTxt(r.ultima.semana)}): ${r.ultima.motivo}`));
    return t;
  }

  function historia(h) {
    const t = tarjeta('historia', h.length >= 90 ? 'Los últimos 90 días' : 'Desde que hay CV Coins');
    if (h.length < 2) { t.appendChild(el('p', 'nota', 'Todavía no hay días suficientes.')); return t; }
    t.appendChild(el('h3', null, 'Cuántas hay'));
    const f1 = marco(170, 50, 'Las CV Coins que había al terminar cada día');
    lineas(f1, h.length, [{ nombre: 'Hay', color: COL.una, v: (i) => h[i].circulacion }], (i) => diaTxt(h[i].dia),
      (i) => [[diaTxt(h[i].dia), null, true], [`Había ${monedas(h[i].circulacion)}`, COL.una]], { area: true });
    t.appendChild(f1.wrap);
    t.appendChild(el('h3', null, 'Lo que se creó y se gastó cada día'));
    t.appendChild(leyenda([['Se crearon', COL.creadas], ['Se gastaron', COL.gastadas]]));
    const f2 = marco(180, 50, 'Lo creado y lo gastado cada día');
    lineas(f2, h.length, [{ nombre: 'Se crearon', color: COL.creadas, v: (i) => h[i].creadas }, { nombre: 'Se gastaron', color: COL.gastadas, v: (i) => h[i].gastadas }],
      (i) => diaTxt(h[i].dia), (i) => [[diaTxt(h[i].dia), null, true], [`Se crearon ${fmt(h[i].creadas)}`, COL.creadas], [`Se gastaron ${fmt(h[i].gastadas)}`, COL.gastadas]], { recorte: true });
    t.appendChild(f2.wrap);
    t.appendChild(el('p', 'nota chica', 'Un día mucho más alto que los demás (como el de las bienvenidas, 100 por cuenta) se marca arriba con su número, para que se vean bien los otros días.'));
    t.appendChild(tabla('historia', ['Día', 'Se crearon', 'Se gastaron', 'Había'], [...h].reverse().map((x) => [diaTxt(x.dia), fmt(x.creadas), fmt(x.gastadas), fmt(x.circulacion)])));
    return t;
  }

  const GLOSARIO = [
    ['Canillas y desagües', 'Las canillas crean CV Coins (charlar, jugar, escribir en el foro, las bienvenidas); los desagües las sacan de circulación (CV Club, el color del nombre, los torneos, los emojis para todos, las Metas del club). Una economía sana necesita que los desagües se lleven una buena parte de lo que crean las canillas.'],
    ['Cuántas hay', 'Todas las CV Coins que tienen las cuentas ahora: el dinero en circulación.'],
    ['Velocidad', 'Qué parte de todo lo que hay se gasta en una semana. Si se guardan y nadie gasta, la economía se frena.'],
    ['Inflación', 'Cuando se crean muchas más CV Coins de las que se gastan, cada una rinde menos: con la misma actividad se junta más, y lo que hay en el club cuesta menos esfuerzo.'],
    ['La cuenta del medio', 'La mediana: la mitad de las cuentas tiene menos y la otra mitad, más. Dice más que el promedio, que unas pocas cuentas con mucho tiran para arriba.'],
    ['Índice de Gini y curva de Lorenz', 'Las dos miden qué tan parejo es el reparto. Gini va de 0 (todas igual) a 1 (una sola tiene todo).'],
    ['Poder de compra', 'Cuántas semanas de actividad típica hacen falta para comprar la canasta del club.'],
    ['El regulador', 'Una regla fija y pública: si durante 4 semanas se crean muchas más CV Coins de las que se gastan, baja un poco lo que se gana en el lugar que más crea, de a 10% y nunca por debajo del 60%. Cuando se equilibra, vuelve a subir. No toca precios ni saldos.'],
    ['¿Por qué la demora y los grupos?', 'Lo en vivo se ve con 5 minutos de demora y en bloques de 5 minutos, y todo lo que tiene menos de 5 cuentas va a «Otros»: así nadie puede saber qué hizo otra persona ni sacar ventaja de lo que se ve acá.'],
  ];
  function glosario() {
    const d = el('details', 'tarjeta glosario');
    d.id = 'glosario';
    d.open = abiertos.has('glosario');
    d.addEventListener('toggle', () => { if (d.open) abiertos.add('glosario'); else abiertos.delete('glosario'); });
    d.appendChild(el('summary', null, '¿Qué quiere decir cada cosa?'));
    const dl = el('dl');
    for (const [k, v] of GLOSARIO) dl.append(el('dt', null, k), el('dd', null, v));
    d.appendChild(dl);
    return d;
  }

  function pie() {
    const p = el('p', 'pie', 'Se actualiza solo cada minuto mientras mirás. Las correcciones que hace un administrador no se cuentan. Nada de lo que se ve acá es de una persona en particular, y nada de acá mueve CV Coins (salvo lo que vos aportes a una meta). Para mostrarlo a alguien sin cuenta: ');
    const a = el('a', null, 'circulovicioso.club/economia'); a.href = 'https://circulovicioso.club/economia'; a.target = '_blank'; a.rel = 'noopener';
    p.append(a, '.');
    return p;
  }

  // ── Todo junto ──
  function pintar() {
    if (!datos) return;
    ancho = panel.clientWidth;
    const d = datos;
    // (si alguien esta escribiendo cuanto aportar, esa parte no se vuelve a armar)
    const metasViejas = document.getElementById('metas');
    const ocupado = !!(metasViejas && metasViejas.contains(document.activeElement) && document.activeElement.tagName === 'INPUT');
    const partes = [
      semaforo(d.salud), cifras(d), ultimaHora(d.vivo),
      ocupado ? metasViejas : seccionMetas(),
      flujos(d.flujos), poder(d.canasta), reparto(d.reparto), regulador(d.regulador), historia(d.historia), glosario(),
      pie(),
    ].filter(Boolean);
    panel.replaceChildren(...partes);
  }

  // Cada minuto mientras se ve (y enseguida al volver a la pestaña, si ya paso el minuto)
  setInterval(() => { if (document.visibilityState === 'visible') traer(); }, MIN);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - ultimo > 55e3) traer(); });
  // (los graficos van al ancho de la tarjeta: si cambia, se vuelven a dibujar)
  let cambio = 0;
  if (window.ResizeObserver) new ResizeObserver(() => { clearTimeout(cambio); cambio = setTimeout(() => { if (datos && Math.abs(panel.clientWidth - ancho) > 16) pintar(); }, 200); }).observe(panel);
  traer();
})();
