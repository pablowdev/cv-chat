// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// "Actividad" para todos (actividad.js y "Tu historia" de logros.js): arriba de los canales, al lado
// de "Miembros". Cuatro pestañas: lo ultimo (los mensajes mas nuevos de tus canales, la primera),
// lo mejor de la semana (los mensajes con mas reacciones, de los canales que ve cada uno), tu resumen (lo de "Tu historia", en corto) y el ranking del mes. En
// diciembre (y hasta el 21 de enero) se suma "Tu año": el año entero de cada uno.
// En la PC va al lado de los canales; en el celular ocupa la pantalla y el "atras" la cierra.
cvTemprano('actividad', function () {
  const mobile = () => matchMedia('(max-width: 768px), (pointer: coarse)').matches;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; return n; };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const fmt = n => Number(n || 0).toLocaleString(L('es-AR', 'en-GB'));
  const ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M4 20h16v2H4v-2Zm1-2V10h3v8H5Zm5.5 0V4h3v14h-3ZM16 18v-6h3v6h-3Z"/></svg>';
  const MESES = [L('enero', 'January'), L('febrero', 'February'), L('marzo', 'March'), L('abril', 'April'), L('mayo', 'May'), L('junio', 'June'), L('julio', 'July'), L('agosto', 'August'), L('septiembre', 'September'), L('octubre', 'October'), L('noviembre', 'November'), L('diciembre', 'December')];
  const pedir = (url) => fetch(url, { headers: { Authorization: 'Bearer ' + token() } }).then(r => (r.ok ? r.json() : Promise.reject(r.status)));
  function ago(iso) {
    const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
    for (const [sec, one, many] of [[86400, L('día', 'day'), L('días', 'days')], [3600, L('hora', 'hour'), L('horas', 'hours')], [60, L('minuto', 'minute'), L('minutos', 'minutes')]]) if (s >= sec) { const k = Math.floor(s / sec); return L('hace ' + k + ' ' + (k === 1 ? one : many), `${k} ${k === 1 ? one : many} ago`); }
    return L('recién', 'just now');
  }
  // Texto con los emojis del servidor (:nombre:) como imagen, sin meter HTML de nadie
  function conEmojis(texto, pers) {
    const span = el('span');
    let ultimo = 0;
    const t = String(texto || '');
    for (const m of t.matchAll(/:([\w~-]+):/g)) {
      if (!pers[m[1]]) continue;
      span.appendChild(document.createTextNode(t.slice(ultimo, m.index)));
      const img = el('img', 'pa-emoji'); img.src = pers[m[1]]; img.alt = m[0]; span.appendChild(img);
      ultimo = m.index + m[0].length;
    }
    span.appendChild(document.createTextNode(t.slice(ultimo)));
    return span;
  }
  function avatar(p) {
    const av = el('div', 'pm-avatar pa-avatar');
    if (p && p.avatar) { const i = el('img'); i.src = p.avatar; i.alt = ''; i.loading = 'lazy'; av.appendChild(i); }
    else av.textContent = String((p && p.nombre) || '?').charAt(0).toUpperCase();
    return av;
  }

  let page = null, pushed = false, tab = 'ultimo', mesRanking = null;
  function close(fromBack) {
    if (!page) return;
    page.remove(); page = null; document.removeEventListener('keydown', onKey, true);
    if (pushed) { pushed = false; if (fromBack !== true && history.state && history.state.puenteActividad) history.back(); }
  }
  addEventListener('popstate', () => { if (page && pushed) { pushed = false; close(true); } });
  function onKey(e) { if (e.key === 'Escape' && page) { e.stopPropagation(); close(); } }
  function ir(url) { close(); if (!(window.puenteEnlaces && window.puenteEnlaces.abrir(url))) location.href = url; }

  // ── Lo ultimo: los mensajes mas nuevos de tus canales, del mas nuevo al mas viejo ──
  // Cada mensaje en su globo; los seguidos del mismo canal (una charla: menos de media hora entre uno y otro) van juntos
  // en uno, con el canal una vez arriba y la charla en orden, como en el chat (el dueño, 6/12/2026)
  const CHARLA_MS = 30 * 60e3;
  const canalDe = (m) => { try { return new URL(m.url, location.href).searchParams.get('channel') || m.canal; } catch { return m.canal; } };
  function globos(lista, mensajes, pers, ultimo) {
    // ultimo: { globo, canal, fecha } el globo de mas abajo (con "Ver mas", la charla puede seguir en la tanda nueva)
    let g = ultimo || null;
    for (const m of mensajes) {
      const canal = canalDe(m), t = new Date(m.fecha).getTime();
      if (!g || g.canal !== canal || !(Math.abs(g.fecha - t) <= CHARLA_MS)) {
        const caja = el('div', 'pa-globo');
        caja.appendChild(el('div', 'pa-globo-canal', '#' + m.canal));
        lista.appendChild(caja);
        g = { globo: caja, canal, fecha: t, n: 0 };
      }
      // (la tanda viene del mas nuevo al mas viejo: en el globo, cada uno va arriba del anterior)
      const item = itemUltimo(m, pers);
      const primero = g.globo.querySelector('.pa-msg');
      if (primero) g.globo.insertBefore(item, primero); else g.globo.appendChild(item);
      g.fecha = t; g.n++;
      g.globo.classList.toggle('pa-charla', g.n > 1);
    }
    return g;
  }
  function itemUltimo(m, pers) {
    const it = el('button', 'pa-msg'); it.type = 'button';
    it.appendChild(avatar(m.autor));
    const cuerpo = el('div', 'pa-msg-c');
    const cab = el('div', 'pa-msg-cab');
    cab.append(el('span', 'pa-msg-n', m.autor.nombre), el('span', 'pa-msg-f', ago(m.fecha)));
    cuerpo.appendChild(cab);
    if (m.texto || !m.foto) { const tx = el('div', 'pa-msg-t'); tx.appendChild(conEmojis(m.texto || L('[sin texto]', '[no text]'), pers)); cuerpo.appendChild(tx); }
    if (m.foto) { const foto = el('img', 'pa-foto'); foto.src = m.foto; foto.alt = ''; foto.loading = 'lazy'; cuerpo.appendChild(foto); }
    it.appendChild(cuerpo);
    it.addEventListener('click', () => ir(m.url));
    return it;
  }
  function pintarUltimo(box, d) {
    box.textContent = '';
    if (!d.mensajes.length) { box.appendChild(el('div', 'pm-sin', L('Todavía no hay mensajes en tus canales.', 'There are no messages in your channels yet.'))); return; }
    box.appendChild(el('div', 'pa-intro', L('Lo último que se escribió en tus canales.', 'The latest messages in your channels.')));
    const lista = el('div', 'pa-ultimo pa-globos');
    let ultimoGlobo = globos(lista, d.mensajes, d.personalizados || {});
    box.appendChild(lista);
    if (!d.mas) return;
    const mas = el('button', 'pa-boton pa-ult-mas', L('Ver más', 'Show more')); mas.type = 'button';
    mas.addEventListener('click', () => {
      mas.disabled = true; mas.textContent = L('Cargando…', 'Loading…');
      pedir('/puente/api/actividad/ultimos?antes=' + d.mensajes[d.mensajes.length - 1].id).then(d2 => {
        if (!page || tab !== 'ultimo') return;
        ultimoGlobo = globos(lista, d2.mensajes, d2.personalizados || {}, ultimoGlobo);
        d.mensajes = d.mensajes.concat(d2.mensajes);
        if (d2.mas && d2.mensajes.length) { mas.disabled = false; mas.textContent = L('Ver más', 'Show more'); } else mas.remove();
      }).catch(() => { mas.disabled = false; mas.textContent = L('Ver más', 'Show more'); });
    });
    box.appendChild(mas);
  }

  // ── Lo mejor de la semana ──
  // Los canales encajan como ladrillos: cada tarjeta ocupa las filas chiquitas (4 px) que mide, asi la de
  // abajo sube hasta donde termina la de arriba en su columna; se reacomoda sola cuando cargan las fotos
  const FILA = 4, HUECO = 16;
  let ladrillos = null;
  const acomodar = (t) => { t.style.gridRowEnd = 'span ' + Math.max(1, Math.ceil((t.getBoundingClientRect().height + HUECO) / FILA)); };
  function pintarMejor(box, d) {
    box.textContent = '';
    if (!d.canales.length) { box.appendChild(el('div', 'pm-sin', L('Esta semana todavía no hay mensajes con reacciones en tus canales.', 'No messages with reactions in your channels this week yet.'))); return; }
    box.appendChild(el('div', 'pa-intro', L('Los mensajes con más reacciones de los últimos 7 días, en tus canales.', 'The messages with the most reactions from the last 7 days, in your channels.')));
    for (const c of d.canales) {
      const sec = el('div', 'pe-caja pa-canal');
      const t = el('button', 'pa-canal-t', '#' + c.canal); t.type = 'button';
      t.addEventListener('click', () => { close(); if (window.app) window.app.switchChannel(c.code); });
      sec.appendChild(t);
      for (const m of c.mensajes) {
        const it = el('button', 'pa-msg'); it.type = 'button';
        it.appendChild(avatar(m.autor));
        const cuerpo = el('div', 'pa-msg-c');
        const cab = el('div', 'pa-msg-cab'); cab.append(el('span', 'pa-msg-n', m.autor.nombre), el('span', 'pa-msg-f', ago(m.fecha)));
        const tx = el('div', 'pa-msg-t'); if (m.texto || !m.foto) tx.appendChild(conEmojis(m.texto || L('[sin texto]', '[no text]'), d.personalizados));
        const foto = m.foto ? el('img', 'pa-foto') : null;
        if (foto) { foto.src = m.foto; foto.alt = ''; foto.loading = 'lazy'; }
        const rs = el('div', 'pa-reacs');
        for (const r of m.reacciones) {
          const chip = el('span', 'pa-reac');
          const k = /^:([\w~-]+):$/.exec(r.emoji);
          if (k && d.personalizados[k[1]]) { const i = el('img', 'pa-emoji'); i.src = d.personalizados[k[1]]; i.alt = r.emoji; chip.appendChild(i); }
          else chip.appendChild(document.createTextNode(r.emoji));
          chip.appendChild(el('span', '', fmt(r.n)));
          rs.appendChild(chip);
        }
        cuerpo.append(cab);
        if (tx.childNodes.length) cuerpo.appendChild(tx);
        if (foto) cuerpo.appendChild(foto);
        cuerpo.appendChild(rs);
        it.appendChild(cuerpo);
        it.addEventListener('click', () => ir(m.url));
        sec.appendChild(it);
      }
      box.appendChild(sec);
    }
    box.classList.add('pa-ladrillos');
    const tarjetas = [...box.children];
    tarjetas.forEach(acomodar);
    if (typeof ResizeObserver === 'function') {
      ladrillos = new ResizeObserver((cambios) => { for (const c of cambios) acomodar(c.target); });
      tarjetas.forEach(t => ladrillos.observe(t));
    }
  }

  // ── Tu resumen (lo de "Tu historia") ──
  function pintarResumen(box, h) {
    box.textContent = '';
    if (!h || !h.mensajes) {
      box.appendChild(el('div', 'pm-sin', L('Todavía no escribiste en los canales. Cuando escribas, acá vas a ver tu resumen: tus canales, tu horario, tus reacciones y tu racha.', "You haven't written in the channels yet. Once you do, you'll see your summary here: your channels, your busiest hours, your reactions and your streak.")));
      return;
    }
    const datos = el('div', 'pe-totales');
    const dato = (l, v, extra) => { const c = el('div', 'pe-total'); c.appendChild(el('div', 'pe-total-l', l)); const f = el('div', 'pe-total-fila'); f.appendChild(el('span', 'pe-total-n', v)); if (extra) f.appendChild(el('span', 'pe-var', extra)); c.appendChild(f); datos.appendChild(c); };
    dato(L('Mensajes', 'Messages'), fmt(h.mensajes), h.puesto ? L('puesto ' + fmt(h.puesto) + ' de ' + fmt(h.de), `ranked ${fmt(h.puesto)} of ${fmt(h.de)}`) : '');
    dato(L('Reacciones que recibiste', 'Reactions you got'), fmt(h.reacciones));
    dato(L('Palabras', 'Words'), fmt(h.palabras));
    if (h.racha) dato(L('Racha', 'Streak'), fmt(h.racha.actual) + (h.racha.actual === 1 ? L(' día', ' day') : L(' días', ' days')), L('la mejor: ' + fmt(h.racha.mejor), `best: ${fmt(h.racha.mejor)}`));
    box.appendChild(datos);
    // Tus canales
    if (h.canales && h.canales.length) {
      const c = el('div');
      const max = h.canales[0].n || 1;
      for (const x of h.canales) {
        const f = el('div', 'pe-fila');
        const top = el('div', 'pe-fila-top'); top.append(el('span', 'pe-fila-n', '#' + x.nombre), el('span', 'pe-fila-v', fmt(x.n)));
        const fondo = el('div', 'pe-fila-fondo'); const llena = el('div', 'pe-fila-llena'); llena.style.width = Math.max(2, (x.n / max) * 100) + '%'; fondo.appendChild(llena);
        f.append(top, fondo); c.appendChild(f);
      }
      const caja = el('div', 'pe-caja'); caja.append(el('div', 'pe-titulo', L('Tus canales', 'Your channels')), c); box.appendChild(caja);
    }
    // Tu horario (hora de Argentina)
    if (h.horas) {
      const max = Math.max(1, ...h.horas);
      const pico = h.horas.indexOf(Math.max(...h.horas));
      const g = el('div', 'pa-horas');
      h.horas.forEach((v, i) => { const b = el('div', 'pa-hora' + (i === pico ? ' pico' : '')); b.style.height = Math.max(4, (v / max) * 100) + '%'; b.title = i + ' h: ' + fmt(v); g.appendChild(b); });
      const ej = el('div', 'pa-horas-eje'); for (const t of ['0', '6', '12', '18', '23']) ej.appendChild(el('span', '', t));
      const caja = el('div', 'pe-caja'); caja.append(el('div', 'pe-titulo', L('Tu horario', 'Your hours')), el('div', 'pa-intro', L('Escribís más a las ' + pico + ' h.', `You write the most around ${pico}:00.`)), g, ej); box.appendChild(caja);
    }
    // Tus emojis y a quien mas le respondes
    const otros = el('div', 'pe-caja');
    otros.appendChild(el('div', 'pe-titulo', L('Lo tuyo', 'All about you')));
    if (h.emojis && h.emojis.length) {
      const f = el('div', 'pa-linea'); f.appendChild(el('span', 'pa-linea-l', L('Tus emojis:', 'Your emojis:')));
      for (const e of h.emojis) { if (e.url) { const i = el('img', 'pa-emoji'); i.src = e.url; i.alt = ':' + e.nombre + ':'; f.appendChild(i); } else f.appendChild(el('span', 'pa-emoji-t', e.e)); }
      otros.appendChild(f);
    }
    if (h.respuestas && h.respuestas.length) otros.appendChild(el('div', 'pa-linea', L('A quien más le respondés: ' + h.respuestas.map(r => r.nombre).join(', '), `The person you reply to the most: ${h.respuestas.map(r => r.nombre).join(', ')}`)));
    if (h.masReaccionado) {
      const b = el('button', 'pa-msg'); b.type = 'button';
      const cuerpo = el('div', 'pa-msg-c');
      cuerpo.append(el('div', 'pa-msg-cab', L('Tu mensaje con más reacciones (' + fmt(h.masReaccionado.n) + ') · #' + h.masReaccionado.canal, `Your message with the most reactions (${fmt(h.masReaccionado.n)}) · #${h.masReaccionado.canal}`)));
      const tx = el('div', 'pa-msg-t'); tx.appendChild(conEmojis(h.masReaccionado.texto, h.personalizados || {})); cuerpo.appendChild(tx);
      b.appendChild(cuerpo);
      b.addEventListener('click', () => ir(h.masReaccionado.url));
      otros.appendChild(b);
    }
    box.appendChild(otros);
    if (window.puenteHistoria) {
      const ver = el('button', 'pa-boton', L('📖 Ver tu historia completa', '📖 See your full story')); ver.type = 'button';
      ver.addEventListener('click', () => { close(); window.puenteHistoria.abrir(); });
      box.appendChild(ver);
    }
  }

  // ── Ranking del mes ──
  function pintarRanking(box, d) {
    box.textContent = '';
    const [a, m] = d.mes.split('-').map(Number);
    const hoy = new Date();
    const actual = a === hoy.getFullYear() && m === hoy.getMonth() + 1;
    const cab = el('div', 'pa-mes');
    const ant = el('button', 'pe-rango', '‹'); ant.type = 'button'; ant.title = L('Mes anterior', 'Previous month');
    ant.addEventListener('click', () => { const d2 = new Date(Date.UTC(a, m - 2, 1)); mesRanking = d2.toISOString().slice(0, 7); cargar(); });
    const sig = el('button', 'pe-rango', '›'); sig.type = 'button'; sig.title = L('Mes siguiente', 'Next month'); sig.disabled = actual;
    sig.addEventListener('click', () => { const d2 = new Date(Date.UTC(a, m, 1)); mesRanking = d2.toISOString().slice(0, 7); cargar(); });
    cab.append(ant, el('span', 'pa-mes-n', MESES[m - 1] + ' ' + a + (actual ? L(' (hasta hoy)', ' (so far)') : '')), sig);
    box.appendChild(cab);
    const col = (titulo, r, unidad) => {
      const caja = el('div', 'pe-caja');
      caja.appendChild(el('div', 'pe-titulo', titulo));
      if (!r.top.length) caja.appendChild(el('div', 'pe-nota', L('Todavía nadie este mes.', 'Nobody yet this month.')));
      for (const p of r.top) {
        const f = el('div', 'pa-rank' + (p.yo ? ' yo' : ''));
        f.appendChild(el('span', 'pa-rank-p', p.puesto <= 3 ? ['🥇', '🥈', '🥉'][p.puesto - 1] : String(p.puesto)));
        f.appendChild(avatar(p));
        f.appendChild(el('span', 'pa-rank-n', p.nombre + (p.yo ? L(' (vos)', ' (you)') : '')));
        f.appendChild(el('span', 'pa-rank-v', fmt(p.n) + ' ' + unidad));
        caja.appendChild(f);
      }
      if (r.yo && r.yo.puesto > 10) caja.appendChild(el('div', 'pe-nota', L('Vos: puesto ' + fmt(r.yo.puesto) + ' de ' + fmt(r.yo.de) + ' (' + fmt(r.yo.n) + ' ' + unidad + ').', `You: number ${fmt(r.yo.puesto)} of ${fmt(r.yo.de)} (${fmt(r.yo.n)} ${unidad}).`)));
      else if (!r.yo) caja.appendChild(el('div', 'pe-nota', L('Vos todavía no entrás en este ranking.', "You're not in this ranking yet.")));
      return caja;
    };
    box.appendChild(col(L('Los que más escribieron', 'Most messages'), d.mensajes, L('mensajes', 'messages')));
    box.appendChild(col(L('Los que más reacciones recibieron', 'Most reactions received'), d.reacciones, L('reacciones', 'reactions')));
    box.appendChild(el('div', 'pe-nota pa-pie', L('Cuentan los mensajes de los canales abiertos a todos, escritos desde CV Chat o desde Discord con la cuenta vinculada.', 'It counts messages in the channels open to everyone, written from CV Chat or from Discord with a linked account.')));
  }

  // ── Tu año en CV Chat: en diciembre y las primeras semanas de enero (el año que termino) ──
  function anioVisible() {
    const d = new Date(Date.now() - 3 * 3600 * 1000); // hora de Argentina
    const m = d.getUTCMonth(), dia = d.getUTCDate(), a = d.getUTCFullYear();
    if (m === 11) return a;
    if (m === 0 && dia <= 21) return a - 1;
    return window.puenteAnioSiempre ? a : null;
  }
  function pintarAnio(box, d) {
    box.textContent = '';
    const tapa = el('div', 'pe-caja pa-anio-tapa');
    tapa.append(el('div', 'pa-anio-a', String(d.anio)), el('div', 'pa-anio-s', L('Tu año en CV Chat', 'Your year in CV Chat')));
    box.appendChild(tapa);
    if (!d.mensajes) {
      box.appendChild(el('div', 'pm-sin', L('Este año no escribiste en los canales abiertos. ¡El que viene puede ser tu año!', "You haven't written in the open channels this year. Next year could be yours!")));
      return;
    }
    const datos = el('div', 'pe-totales');
    const dato = (l, v, extra) => { const c = el('div', 'pe-total'); c.appendChild(el('div', 'pe-total-l', l)); const f = el('div', 'pe-total-fila'); f.appendChild(el('span', 'pe-total-n', v)); if (extra) f.appendChild(el('span', 'pe-var', extra)); c.appendChild(f); datos.appendChild(c); };
    dato(L('Mensajes', 'Messages'), fmt(d.mensajes), d.puesto ? L('puesto ' + fmt(d.puesto) + ' de ' + fmt(d.de), `ranked ${fmt(d.puesto)} of ${fmt(d.de)}`) : '');
    dato(L('Reacciones que recibiste', 'Reactions you got'), fmt(d.reacciones));
    if (d.dias) dato(L('Días que escribiste desde la app', 'Days you wrote from the app'), fmt(d.dias));
    if (d.mejorMes != null) dato(L('Tu mejor mes', 'Your best month'), MESES[d.mejorMes], L(fmt(d.meses[d.mejorMes]) + ' mensajes', `${fmt(d.meses[d.mejorMes])} messages`));
    box.appendChild(datos);
    // Mes a mes
    const max = Math.max(1, ...d.meses);
    const g = el('div', 'pa-horas pa-meses');
    d.meses.forEach((v, i) => { const b = el('div', 'pa-hora' + (i === d.mejorMes ? ' pico' : '')); b.style.height = Math.max(4, (v / max) * 100) + '%'; b.title = MESES[i] + ': ' + fmt(v); g.appendChild(b); });
    const ej = el('div', 'pa-horas-eje pa-meses-eje'); for (const t of MESES) ej.appendChild(el('span', '', t.charAt(0).toUpperCase()));
    const caja = el('div', 'pe-caja'); caja.append(el('div', 'pe-titulo', L('Mes a mes', 'Month by month')), g, ej); box.appendChild(caja);
    // Tus canales del año
    if (d.canales && d.canales.length) {
      const c = el('div');
      const top = d.canales[0].n || 1;
      for (const x of d.canales) {
        const f = el('div', 'pe-fila');
        const t = el('div', 'pe-fila-top'); t.append(el('span', 'pe-fila-n', '#' + x.name), el('span', 'pe-fila-v', fmt(x.n)));
        const fondo = el('div', 'pe-fila-fondo'); const llena = el('div', 'pe-fila-llena'); llena.style.width = Math.max(2, (x.n / top) * 100) + '%'; fondo.appendChild(llena);
        f.append(t, fondo); c.appendChild(f);
      }
      const cc = el('div', 'pe-caja'); cc.append(el('div', 'pe-titulo', L('Donde más escribiste', 'Where you wrote the most')), c); box.appendChild(cc);
    }
    box.appendChild(el('div', 'pe-nota pa-pie', L('Cuentan los mensajes de los canales abiertos a todos, escritos desde CV Chat o desde Discord con la cuenta vinculada.', 'It counts messages in the channels open to everyone, written from CV Chat or from Discord with a linked account.')));
  }

  function cargar() {
    if (!page) return;
    page.querySelectorAll('.pm-pestana').forEach(b => b.classList.toggle('actual', b.dataset.v === tab));
    const box = page.querySelector('.pa-cuerpo');
    if (ladrillos) { ladrillos.disconnect(); ladrillos = null; }
    box.classList.remove('pa-ladrillos');
    box.textContent = ''; box.appendChild(el('div', 'pm-sin', L('Cargando…', 'Loading…')));
    const fallo = () => { if (page) { box.textContent = ''; box.appendChild(el('div', 'pm-sin', L('No se pudo cargar. Probá de nuevo en un rato.', "Couldn't load this. Try again in a while."))); } };
    if (tab === 'ultimo') pedir('/puente/api/actividad/ultimos').then(d => { if (page && tab === 'ultimo') pintarUltimo(box, d); }).catch(fallo);
    else if (tab === 'mejor') pedir('/puente/api/actividad/destacados').then(d => { if (page && tab === 'mejor') pintarMejor(box, d); }).catch(fallo);
    else if (tab === 'resumen') pedir('/puente/api/logros/historia').then(d => { if (page && tab === 'resumen') pintarResumen(box, d); }).catch(fallo);
    else if (tab === 'anio') pedir('/puente/api/actividad/anio?anio=' + anioVisible()).then(d => { if (page && tab === 'anio') pintarAnio(box, d); }).catch(fallo);
    else pedir('/puente/api/actividad/ranking' + (mesRanking ? '?mes=' + mesRanking : '')).then(d => { if (page && tab === 'ranking') pintarRanking(box, d); }).catch(fallo);
  }
  function open() {
    close();
    const otra = document.getElementById('puente-miembros'); if (otra) { const x = otra.querySelector('.pm-cerrar'); if (x) x.click(); }
    const side = document.querySelector('aside.sidebar');
    page = el('div', 'puente-miembros puente-actividad'); page.id = 'puente-actividad';
    const small = mobile();
    if (small) page.classList.add('pm-celular');
    page.style.left = (small ? 0 : side ? side.getBoundingClientRect().right : 0) + 'px';
    const head = el('div', 'pm-head');
    const title = el('div', 'pm-titulo'); title.innerHTML = ICON;
    const tabs = el('div', 'pm-pestanas');
    const anio = anioVisible();
    tab = 'ultimo'; // siempre abre en "Lo ultimo"
    const pestanas = [['ultimo', L('Lo último', 'Latest')], ['mejor', L('Lo mejor de la semana', 'Best of the week')], ['resumen', L('Tu resumen', 'Your summary')], ['ranking', L('Ranking del mes', 'Monthly ranking')]];
    if (anio) pestanas.push(['anio', L('Tu ' + anio, `Your ${anio}`)]);
    for (const [v, label] of pestanas) {
      const t = el('button', 'pm-pestana', label); t.type = 'button'; t.dataset.v = v;
      t.addEventListener('click', () => { tab = v; cargar(); });
      tabs.appendChild(t);
    }
    title.appendChild(tabs);
    const x = el('button', 'pm-cerrar'); x.type = 'button'; x.title = L('Cerrar (Esc)', 'Close (Esc)');
    x.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z"/></svg>';
    x.addEventListener('click', close);
    head.append(title, x);
    const vista = el('div', 'pe-vista pa-vista');
    vista.appendChild(el('div', 'pa-cuerpo'));
    page.append(head, vista);
    document.body.appendChild(page);
    document.addEventListener('keydown', onKey, true);
    if (small) { try { history.pushState({ puenteActividad: 1 }, ''); pushed = true; } catch { /* sin historial */ } }
    cargar();
  }

  function addEntry() {
    const list = document.getElementById('channel-list');
    if (!list || document.getElementById('puente-actividad-btn')) return;
    const b = el('button', 'puente-miembros-btn'); b.id = 'puente-actividad-btn'; b.type = 'button';
    b.innerHTML = ICON; b.appendChild(el('span', '', L('Actividad', 'Activity')));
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
    // despues de "Miembros" (los admins lo tienen), asi quedan en ese orden
    setTimeout(addEntry, 600);
    // (al elegir un canal o un mensaje directo se vuelve al chat: momento 'antes-de-cambiar', cv-base.js)
    cvAl('antes-de-cambiar', () => { close(); });
    // Si se abre "Miembros", esta se cierra
    new MutationObserver(() => { if (page && document.getElementById('puente-miembros')) close(); }).observe(document.body, { childList: true });
    addEventListener('resize', () => { if (page && !page.classList.contains('pm-celular')) { const s = document.querySelector('aside.sidebar'); page.style.left = (s ? s.getBoundingClientRect().right : 0) + 'px'; } });
  })();
});

// Guardados (guardados.js), como los marcadores de X: cada uno guarda mensajes desde la barrita del
// mensaje (el marcador), el menu del mensaje o la hoja del celular, y los ve en "Guardados", arriba de
// los canales al lado de "Actividad": lo ultimo guardado primero, tocando uno se va al mensaje.
// window.puenteGuardados lo usan la barrita y los menus (mas abajo) para guardar y pintar el marcador.
cvTemprano('guardados', function () {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; return n; };
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const mobile = () => matchMedia('(max-width: 768px), (pointer: coarse)').matches;
  const VACIO = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M6 2h12a1 1 0 0 1 1 1v19l-7-4.5L5 22V3a1 1 0 0 1 1-1Zm1 2v14.3l5-3.2 5 3.2V4H7Z"/></svg>';
  const LLENO = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M6 2h12a1 1 0 0 1 1 1v19l-7-4.5L5 22V3a1 1 0 0 1 1-1Z"/></svg>';
  const ids = new Set();
  let cargados = false;

  function cargarIds() {
    const tk = token();
    if (!tk) return Promise.resolve(false);
    return fetch('/puente/api/guardados/ids', { headers: { Authorization: 'Bearer ' + tk } })
      .then(r => (r.ok ? r.json() : null)).then(d => {
        if (!d || !Array.isArray(d.ids)) return false;
        ids.clear(); d.ids.forEach(i => ids.add(i)); cargados = true;
        document.querySelectorAll('[data-guardar-id]').forEach(pintar);
        return true;
      }).catch(() => false);
  }
  // Un boton o item con data-guardar-id: el marcador lleno si esta guardado
  function pintar(b) {
    const si = ids.has(Number(b.dataset.guardarId));
    b.classList.toggle('puente-guardado', si);
    const ic = b.querySelector('.puente-guardar-ico') || (b.classList.contains('puente-tb-guardar') ? b : null);
    if (ic) ic.innerHTML = si ? LLENO : VACIO;
    const lb = b.querySelector('.puente-guardar-txt');
    if (lb) lb.textContent = si ? L('Quitar de guardados', 'Remove from saved') : L('Guardar mensaje', 'Save message');
    if (b.classList.contains('puente-tb-guardar')) b.dataset.tip = si ? L('Quitar de guardados', 'Remove from saved') : L('Guardar', 'Save');
  }
  function alternar(id) {
    id = Number(id);
    const tk = token();
    if (!id || !tk) return Promise.resolve(null);
    const si = !ids.has(id);
    const toast = (t, k) => { try { window.app && window.app._showToast && window.app._showToast(t, k); } catch { /* sin aviso */ } };
    return fetch('/puente/api/guardados', { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify({ id, si }) })
      .then(r => r.json().catch(() => ({})).then(d => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) { toast(d.error || L('No se pudo guardar.', "Couldn't save it."), 'error'); return null; }
        if (si) ids.add(id); else ids.delete(id);
        document.querySelectorAll('[data-guardar-id="' + id + '"]').forEach(pintar);
        toast(si ? L('🔖 Guardado en Guardados', '🔖 Added to Saved') : L('Se quitó de Guardados', 'Removed from Saved'), 'success');
        return si;
      }).catch(() => { toast(L('No se pudo guardar. Probá de nuevo.', "Couldn't save it. Try again."), 'error'); return null; });
  }

  // ── La seccion "Guardados" ──
  let page = null, pushed = false, antes = null;
  function ago(iso) {
    const s = Math.max(0, (Date.now() - (typeof iso === 'number' ? iso : Date.parse(iso))) / 1000);
    for (const [sec, one, many] of [[31536000, L('año', 'year'), L('años', 'years')], [2592000, L('mes', 'month'), L('meses', 'months')], [86400, L('día', 'day'), L('días', 'days')], [3600, L('hora', 'hour'), L('horas', 'hours')], [60, L('minuto', 'minute'), L('minutos', 'minutes')]]) if (s >= sec) { const k = Math.floor(s / sec); return L('hace ' + k + ' ' + (k === 1 ? one : many), `${k} ${k === 1 ? one : many} ago`); }
    return L('recién', 'just now');
  }
  function conEmojis(texto, pers) {
    const span = el('span');
    let ultimo = 0;
    const t = String(texto || '');
    for (const m of t.matchAll(/:([\w~-]+):/g)) {
      if (!pers[m[1]]) continue;
      span.appendChild(document.createTextNode(t.slice(ultimo, m.index)));
      const img = el('img', 'pa-emoji'); img.src = pers[m[1]]; img.alt = m[0]; span.appendChild(img);
      ultimo = m.index + m[0].length;
    }
    span.appendChild(document.createTextNode(t.slice(ultimo)));
    return span;
  }
  function avatar(p) {
    const av = el('div', 'pm-avatar pa-avatar');
    if (p && p.avatar) { const i = el('img'); i.src = p.avatar; i.alt = ''; i.loading = 'lazy'; av.appendChild(i); }
    else av.textContent = String((p && p.nombre) || '?').charAt(0).toUpperCase();
    return av;
  }
  function close(fromBack) {
    if (!page) return;
    page.remove(); page = null; document.removeEventListener('keydown', onKey, true);
    if (pushed) { pushed = false; if (fromBack !== true && history.state && history.state.puenteGuardados) history.back(); }
  }
  addEventListener('popstate', () => { if (page && pushed) { pushed = false; close(true); } });
  function onKey(e) { if (e.key === 'Escape' && page) { e.stopPropagation(); close(); } }
  function ir(url) { close(); if (!(window.puenteEnlaces && window.puenteEnlaces.abrir(url))) location.href = url; }

  function item(m, pers) {
    const caja = el('div', 'pe-caja pg-item');
    const cab = el('div', 'pg-cab');
    cab.appendChild(el('span', 'pg-canal', m.privado ? '🔒 ' + m.canal : '#' + m.canal));
    cab.appendChild(el('span', 'pg-cuando', L('guardado ' + ago(m.guardado), `saved ${ago(m.guardado)}`)));
    const q = el('button', 'pg-quitar'); q.type = 'button'; q.title = L('Quitar de guardados', 'Remove from saved'); q.setAttribute('aria-label', L('Quitar de guardados', 'Remove from saved')); q.innerHTML = LLENO;
    q.addEventListener('click', (e) => {
      e.stopPropagation();
      alternar(m.id).then(si => { if (si === false) { caja.classList.add('pg-sale'); setTimeout(() => { caja.remove(); vacio(); }, 200); } });
    });
    cab.appendChild(q);
    const msg = el('button', 'pa-msg'); msg.type = 'button';
    msg.appendChild(avatar(m.autor));
    const cuerpo = el('div', 'pa-msg-c');
    const c2 = el('div', 'pa-msg-cab'); c2.append(el('span', 'pa-msg-n', m.autor.nombre), el('span', 'pa-msg-f', ago(m.fecha)));
    cuerpo.appendChild(c2);
    if (m.privado) cuerpo.appendChild(el('div', 'pa-msg-t pg-privado', L('Mensaje privado cifrado: tocalo para verlo.', 'Encrypted private message: tap to read it.')));
    else {
      if (m.texto || !m.foto) { const tx = el('div', 'pa-msg-t'); tx.appendChild(conEmojis(m.texto || L('[sin texto]', '[no text]'), pers)); cuerpo.appendChild(tx); }
      if (m.foto) { const f = el('img', 'pa-foto'); f.src = m.foto; f.alt = ''; f.loading = 'lazy'; cuerpo.appendChild(f); }
    }
    msg.appendChild(cuerpo);
    msg.addEventListener('click', () => ir(m.url));
    caja.append(cab, msg);
    return caja;
  }
  function vacio() {
    const box = page && page.querySelector('.pg-lista');
    if (box && !box.querySelector('.pg-item') && !box.querySelector('.pm-sin')) {
      box.appendChild(el('div', 'pm-sin', L('Todavía no guardaste mensajes. Tocá el marcador 🔖 de un mensaje (en el celular, mantenelo apretado) y lo vas a encontrar acá.', "You haven't saved any messages yet. Tap the 🔖 bookmark on a message (on your phone, press and hold the message) and you'll find it here.")));
    }
  }
  function cargar(mas) {
    if (!page) return;
    const box = page.querySelector('.pg-lista');
    const boton = page.querySelector('.pg-mas');
    if (!mas) { box.textContent = ''; box.appendChild(el('div', 'pm-sin', L('Cargando…', 'Loading…'))); antes = null; }
    if (boton) boton.disabled = true;
    fetch('/puente/api/guardados' + (mas && antes ? '?antes=' + antes : ''), { headers: { Authorization: 'Bearer ' + token() } })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status))).then(d => {
        if (!page) return;
        if (!mas) box.textContent = '';
        for (const m of d.mensajes) box.appendChild(item(m, d.personalizados || {}));
        antes = d.antes;
        if (boton) { boton.hidden = !d.mas; boton.disabled = false; }
        vacio();
      }).catch(() => { if (page && !mas) { box.textContent = ''; box.appendChild(el('div', 'pm-sin', L('No se pudo cargar. Probá de nuevo en un rato.', "Couldn't load this. Try again in a while."))); } if (boton) boton.disabled = false; });
  }
  function open() {
    close();
    // Una sola pagina a la vez: se cierran Actividad y Miembros
    const act = document.getElementById('puente-actividad'); if (act) document.getElementById('puente-actividad-btn')?.click();
    const mie = document.getElementById('puente-miembros'); if (mie && !mie.classList.contains('puente-actividad')) mie.querySelector('.pm-cerrar')?.click();
    const side = document.querySelector('aside.sidebar');
    page = el('div', 'puente-miembros puente-actividad puente-guardados'); page.id = 'puente-guardados';
    const small = mobile();
    if (small) page.classList.add('pm-celular');
    page.style.left = (small ? 0 : side ? side.getBoundingClientRect().right : 0) + 'px';
    const head = el('div', 'pm-head');
    const title = el('div', 'pm-titulo'); title.innerHTML = LLENO; title.appendChild(el('span', 'pg-titulo', L('Guardados', 'Saved')));
    const x = el('button', 'pm-cerrar'); x.type = 'button'; x.title = L('Cerrar (Esc)', 'Close (Esc)');
    x.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4Z"/></svg>';
    x.addEventListener('click', close);
    head.append(title, x);
    const vista = el('div', 'pe-vista pa-vista');
    const col = el('div', 'pg-columna');
    col.appendChild(el('div', 'pa-intro', L('Los mensajes que guardaste. Solo los ves vos.', 'The messages you saved. Only you can see them.')));
    col.appendChild(el('div', 'pg-lista'));
    const mas = el('button', 'pa-boton pg-mas', L('Ver más', 'Show more')); mas.type = 'button'; mas.hidden = true;
    mas.addEventListener('click', () => cargar(true));
    col.appendChild(mas);
    vista.appendChild(col);
    page.append(head, vista);
    document.body.appendChild(page);
    document.addEventListener('keydown', onKey, true);
    if (small) { try { history.pushState({ puenteGuardados: 1 }, ''); pushed = true; } catch { /* sin historial */ } }
    cargar(false);
  }

  window.puenteGuardados = { es: (id) => ids.has(Number(id)), alternar, pintar, abrir: open, VACIO, LLENO, cargados: () => cargados };

  function addEntry() {
    const list = document.getElementById('channel-list');
    if (!list || document.getElementById('puente-guardados-btn')) return;
    const b = el('button', 'puente-miembros-btn'); b.id = 'puente-guardados-btn'; b.type = 'button';
    b.innerHTML = LLENO; b.appendChild(el('span', '', L('Guardados', 'Saved')));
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
    cargarIds();
    // despues de "Miembros" y "Actividad", asi quedan en ese orden
    setTimeout(addEntry, 900);
    // (al elegir un canal o un mensaje directo se vuelve al chat: momento 'antes-de-cambiar', cv-base.js)
    cvAl('antes-de-cambiar', () => { close(); });
    // Si se abre Actividad o Miembros, esta se cierra
    new MutationObserver(() => {
      if (!page) return;
      const otra = document.getElementById('puente-actividad') || [...document.querySelectorAll('#puente-miembros')].find(p => p !== page);
      if (otra) close();
    }).observe(document.body, { childList: true });
    addEventListener('resize', () => { if (page && !page.classList.contains('pm-celular')) { const s = document.querySelector('aside.sidebar'); page.style.left = (s ? s.getBoundingClientRect().right : 0) + 'px'; } });
  })();
});
