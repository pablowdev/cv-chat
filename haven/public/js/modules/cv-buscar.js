// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// PC: los resultados de la busqueda como los de Discord. Arriba "N resultados"
// con los botones Filtros y Ordenar; los mensajes agrupados por canal (con su
// categoria a la derecha), cada uno con la foto de quien lo escribio y las
// vistas previas de los enlaces ya abiertas; abajo las paginas numeradas con
// Anterior y Siguiente. Es el mismo panel de Haven (la busqueda, saltar al
// mensaje y las paginas son las suyas); solo cambia como se ve.
cvTemprano('resultados-busqueda-pc', function () {
  if (matchMedia('(pointer: coarse)').matches) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; return n; };
  const PAGE = 25;
  const SORTS = [['newest', L('Más nuevos', 'Newest')], ['oldest', L('Más viejos', 'Oldest')], ['relevant', L('Más relevantes', 'Most relevant')]];
  const svg = d => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  const IC_FILTER = svg('M3 5h18v2H3V5Zm3 6h12v2H6v-2Zm4 6h4v2h-4v-2Z');
  const IC_SORT = svg('M8 3 4 7h3v10h2V7h3L8 3Zm8 18 4-4h-3V7h-2v10h-3l4 4Z');

  function closeSortMenu() { document.getElementById('puente-sr-orden')?.remove(); }
  function sortMenu(app, anchor, current) {
    closeSortMenu();
    const m = el('div', 'puente-sr-orden');
    m.id = 'puente-sr-orden';
    for (const [k, label] of SORTS) {
      const b = el('button', 'puente-sr-orden-item' + (k === current ? ' actual' : ''), label); b.type = 'button';
      b.addEventListener('click', (e) => { e.stopPropagation(); closeSortMenu(); try { app._searchSetSort(k); } catch { /* nada */ } });
      m.appendChild(b);
    }
    document.body.appendChild(m);
    const r = anchor.getBoundingClientRect();
    m.style.top = (r.bottom + 6) + 'px';
    m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px';
    setTimeout(() => document.addEventListener('mousedown', function off(e) { if (!m.contains(e.target)) { closeSortMenu(); document.removeEventListener('mousedown', off, true); } }, true), 0);
  }

  function decorate(app) {
    const panel = document.getElementById('search-panel');
    if (!panel || panel.style.display === 'none') return;
    const st = app._searchGetState && app._searchGetState(app._searchContextKey());
    if (!st || st.stale) return;
    const total = st.serverPaged ? (st.total || 0) : (st.results || []).length;

    // Encabezado
    const count = document.getElementById('search-panel-count');
    if (count) {
      count.textContent = '';
      count.classList.add('puente-sr-cabeza');
      count.appendChild(el('span', 'puente-sr-total', total.toLocaleString(L('es-AR', 'en-GB')) + (total === 1 ? L(' resultado', ' result') : L(' resultados', ' results'))));
      const tools = el('span', 'puente-sr-botones');
      const nf = (st.filters ? Object.values(st.filters).filter(v => v && v !== 'false').length : 0);
      const fb = el('button', 'puente-sr-boton'); fb.type = 'button'; fb.innerHTML = IC_FILTER;
      fb.appendChild(el('span', '', L('Filtros' + (nf ? ' (' + nf + ')' : ''), `Filters${nf ? ' (' + nf + ')' : ''}`)));
      fb.addEventListener('click', (e) => { e.stopPropagation(); const i = document.getElementById('search-input'); if (i) i.focus(); });
      const sb = el('button', 'puente-sr-boton'); sb.type = 'button'; sb.innerHTML = IC_SORT;
      sb.appendChild(el('span', '', L('Ordenar', 'Sort')));
      if (!st.isDM) { sb.addEventListener('click', (e) => { e.stopPropagation(); sortMenu(app, sb, st.sort || 'newest'); }); tools.append(fb, sb); }
      count.appendChild(tools);
    }

    // Mensajes: agrupados por canal, con la foto
    const list = document.getElementById('search-panel-list');
    if (list) {
      const byId = new Map((st.results || []).map(r => [String(r.id), r]));
      const cats = new Map((app.channels || []).map(c => [c.code, c.category || '']));
      let prev = null;
      for (const item of list.querySelectorAll('.search-result-item')) {
        const r = byId.get(String(item.dataset.msgId)) || {};
        const code = item.dataset.channelCode || '';
        const old = item.querySelector('.search-result-channel');
        if (old) old.remove();
        if (code && code !== prev) {
          const h = el('div', 'puente-sr-canal');
          h.append(el('span', 'puente-sr-canal-nombre', '# ' + (r.channel_name || code)));
          const cat = r.channel_category || cats.get(code);
          if (cat) h.append(el('span', 'puente-sr-canal-cat', cat));
          item.before(h);
        }
        prev = code || prev;
        if (!item.querySelector('.puente-sr-avatar')) {
          const av = el('div', 'puente-sr-avatar');
          if (r.avatar) { const img = el('img'); img.src = r.avatar; img.alt = ''; img.loading = 'lazy'; av.appendChild(img); }
          else av.textContent = String(r.username || (item.querySelector('.search-result-author') || {}).textContent || '?').trim().charAt(0).toUpperCase();
          item.prepend(av);
          item.classList.add('puente-sr');
        }
      }
      // Las vistas previas abiertas, como Discord (Haven las deja detras de un boton)
      list.querySelectorAll('.search-load-embed').forEach((b, i) => setTimeout(() => { if (b.isConnected) b.click(); }, 50 * i));
    }

    // Paginas numeradas
    const pager = document.getElementById('search-panel-pager');
    if (pager) {
      pager.classList.add('puente-sr-paginas');
      pager.querySelector('.puente-sr-nums')?.remove();
      const pages = Math.max(1, Math.ceil(total / PAGE));
      const cur = Math.min(st.page || 1, pages);
      const nums = el('div', 'puente-sr-nums');
      const go = (n) => { if (n !== cur) try { app._searchGoToPageAbsolute(String(n)); } catch { /* nada */ } };
      const btn = (label, n, cls) => { const b = el('button', 'puente-sr-num' + (cls ? ' ' + cls : ''), label); b.type = 'button'; if (n) b.addEventListener('click', () => go(n)); else b.disabled = true; return b; };
      nums.appendChild(btn(L('‹ Anterior', '‹ Previous'), cur > 1 ? cur - 1 : 0, 'puente-sr-flecha'));
      const want = new Set([1, pages, cur - 1, cur, cur + 1].filter(n => n >= 1 && n <= pages));
      if (cur <= 3) [2, 3].forEach(n => n <= pages && want.add(n));
      let last = 0;
      for (const n of [...want].sort((a, b) => a - b)) {
        if (n - last > 1) nums.appendChild(el('span', 'puente-sr-puntos', '…'));
        nums.appendChild(btn(String(n), n === cur ? 0 : n, n === cur ? 'actual' : ''));
        last = n;
      }
      nums.appendChild(btn(L('Siguiente ›', 'Next ›'), cur < pages ? cur + 1 : 0, 'puente-sr-flecha'));
      pager.appendChild(nums);
    }
  }

  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._searchRenderPanel !== 'function') { if (++tries < 120) setTimeout(wait, 500); return; }
    // (despues de que Haven dibuja los resultados: momento '_searchRenderPanel:listo', cv-base.js)
    cvAl('_searchRenderPanel:listo', function () { try { decorate(this); } catch (err) { console.warn('[puente] resultados de la busqueda:', err); } });
  })();
});
