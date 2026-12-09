// "La economía del club" (/puente/economia): los numeros de todas las cuentas juntas (economia-publica.js)
(function () {
  'use strict';
  const token = (() => { try { return localStorage.getItem('haven_token'); } catch { return null; } })();
  const main = document.getElementById('economia');
  const estado = document.getElementById('estado');
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const fmt = (n) => Number(n || 0).toLocaleString('es-AR');
  const monedas = (n) => fmt(n) + ' CV Coins';
  const fecha = (ms) => new Date(ms).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });

  function decir(texto, enlace) {
    estado.textContent = texto;
    if (enlace) { estado.append(' '); const a = el('a', null, enlace[0]); a.href = enlace[1]; estado.appendChild(a); }
  }
  if (!token) { decir('Para ver la economía del club entrá con tu cuenta.', ['Entrar', '/?volver=' + encodeURIComponent(location.pathname)]); return; }

  function tarjeta(titulo, nota) {
    const t = el('section', 'tarjeta');
    t.appendChild(el('h2', null, titulo));
    if (nota) t.appendChild(el('p', 'nota', nota));
    return t;
  }
  // Una barra por cosa: el nombre, cuantas y que parte del total
  function filas(caja, lista, total, gasto) {
    const max = Math.max(1, ...lista.map((x) => x.n));
    for (const x of lista) {
      const f = el('div', 'fila' + (gasto ? ' gasto' : ''));
      const top = el('div', 'fila-top');
      const pct = total ? Math.round((x.n / total) * 100) : null;
      top.append(el('b', null, x.nombre), el('span', null, fmt(x.n) + (pct == null ? '' : ' · ' + (pct || !x.n ? pct + '%' : 'menos de 1%'))));
      const pista = el('div', 'pista'); const i = el('i'); i.style.width = Math.max(0.5, (x.n / max) * 100) + '%'; pista.appendChild(i);
      f.append(top, pista);
      caja.appendChild(f);
    }
  }

  function pintar(d) {
    estado.remove();
    const cifras = el('div', 'cifras');
    for (const [n, texto] of [[monedas(d.total), 'hay ahora entre todas las cuentas'], [fmt(d.cuentas), 'cuentas tienen CV Coins'],
      [monedas(d.dias30.creadas), 'se crearon en los últimos 30 días'], [monedas(d.dias30.gastadas), 'se gastaron en los últimos 30 días']]) {
      const c = el('div', 'cifra'); c.append(el('b', null, n), el('span', null, texto)); cifras.appendChild(c);
    }
    main.appendChild(cifras);

    const salen = tarjeta('De dónde salen', 'Las que se crearon en los últimos 30 días. Las de bienvenida son 100 por cuenta, y casi todas se dieron el 20/11, cuando arrancaron las CV Coins.');
    filas(salen, d.dias30.salen, d.dias30.creadas, false);
    main.appendChild(salen);

    const van = tarjeta('En qué se gastan', 'Lo que se gastó en los últimos 30 días.');
    if (d.dias30.van.length) filas(van, d.dias30.van, d.dias30.gastadas, true);
    else van.appendChild(el('p', 'nota', 'Todavía no se gastó nada.'));
    main.appendChild(van);

    // Semana a semana (desde la primera con movimiento)
    const sem = d.semanas.slice(d.semanas.findIndex((s) => s.creadas || s.gastadas));
    if (sem.length && (sem[0].creadas || sem[0].gastadas)) {
      const t = tarjeta('Semana a semana', 'Cuántas se crearon y cuántas se gastaron cada semana (de lunes a domingo). La última va por la mitad.');
      const ley = el('div', 'leyenda'); ley.innerHTML = '<span><i></i>Se crearon</span><span class="g"><i></i>Se gastaron</span>'; t.appendChild(ley);
      const max = Math.max(1, ...sem.map((s) => Math.max(s.creadas, s.gastadas)));
      for (const s of sem) {
        const fila = el('div', 'semana');
        fila.appendChild(el('div', 'cuando', 'Desde el ' + fecha(s.desde)));
        for (const [n, cls] of [[s.creadas, ''], [s.gastadas, ' g']]) {
          const l = el('div', 'linea' + cls);
          const p = el('div', 'pista'); const i = el('i'); i.style.width = (n ? Math.max(0.5, (n / max) * 100) : 0) + '%'; if (!n) i.hidden = true; p.appendChild(i);
          l.append(p, el('span', null, fmt(n)));
          fila.appendChild(l);
        }
        t.appendChild(fila);
      }
      main.appendChild(t);
    }

    // El regulador (regulador.js): si esta mirando o ajustando, y lo que paga menos del 100%
    const r = d.regulador;
    if (r && r.estado !== 'apagado') {
      let texto;
      if (r.estado === 'mirando') texto = 'Está mirando: desde el ' + fecha(r.desde) + ', cada lunes puede bajar un poco lo que se gana en el lugar que más CV Coins crea, si se crean muchas más de las que se gastan. Nunca toca precios, saldos ni lo ya ganado.';
      else if (r.bajos && r.bajos.length) texto = 'Esta semana, ' + r.bajos.map((b) => 'lo que se gana ' + b.donde + ' está al ' + b.pct + '%').join(' y ') + ': se crean muchas más CV Coins de las que se gastan. Cuando se equilibra, vuelve al 100%.';
      else texto = 'Todo se paga al 100%.';
      const t = tarjeta('El regulador', texto);
      if (r.ultima) t.appendChild(el('p', 'nota', 'Lo último que anotó (lunes ' + r.ultima.semana.split('-').reverse().slice(0, 2).join('/') + '): ' + r.ultima.motivo));
      main.appendChild(t);
    }

    const rep = tarjeta('Cómo se reparten');
    const ul = el('div', 'cifras');
    for (const [n, texto] of [[monedas(d.mediana), 'tiene la cuenta del medio (la mitad tiene menos y la otra mitad, más)'],
      [d.diezPorCiento + '%', 'de todas las CV Coins las tiene el 10% de las cuentas con más']]) {
      const c = el('div', 'cifra'); c.append(el('b', null, n), el('span', null, texto)); ul.appendChild(c);
    }
    rep.appendChild(ul);
    main.appendChild(rep);

    const pie = el('p', 'pie', 'Los números se actualizan cada hora. Las correcciones que hace un administrador no se cuentan. ¿Cómo ganar más? En el chat, tocá tus CV Coins (arriba, al lado de la campanita).');
    main.appendChild(pie);
  }

  fetch('/puente/api/economia', { headers: { Authorization: 'Bearer ' + token } })
    .then((r) => r.json().then((d) => ({ ok: r.ok, status: r.status, d })))
    .then(({ ok, status, d }) => {
      if (ok) return pintar(d);
      if (status === 401) return decir('Tu sesión se cerró. Volvé a entrar para ver la economía del club.', ['Entrar', '/?volver=' + encodeURIComponent(location.pathname)]);
      decir(d.error || 'No se pudo cargar. Probá de nuevo en un rato.');
    })
    .catch(() => decir('No hay conexión. Probá de nuevo en un rato.'));
})();
