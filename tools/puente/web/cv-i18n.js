// Micro-SDK de idiomas compartido para todo Círculo Vicioso (chat, foro, web y los 11 juegos).
// Liviano, sin dependencias. Lee la cookie compartida `cv_lang` en `.circulovicioso.club`,
// sincroniza con `/puente/api/idioma`, soporta iframes via postMessage y aplica fallback a `es`.
(function (root) {
  'use strict';

  const SOPORTADOS = ['es', 'en'];
  const BASE = 'es';
  const COOKIE = 'cv_lang';
  const escuchas = new Set();

  function normalizar(v) {
    const s = String(v || '').trim().toLowerCase().split('-')[0];
    return SOPORTADOS.indexOf(s) >= 0 ? s : null;
  }

  function leerCookie() {
    try {
      const m = String(document.cookie || '').match(/(?:^|;\s*)cv_lang=([^;]+)/);
      if (!m) return null;
      return normalizar(decodeURIComponent(m[1]));
    } catch { return null; }
  }

  function escribirCookie(pref) {
    try {
      const host = String(location.hostname || '').toLowerCase();
      const esProd = host === 'circulovicioso.club' || host.endsWith('.circulovicioso.club');
      const dom = esProd ? '; Domain=.circulovicioso.club; Secure' : '';
      if (pref === 'auto') {
        document.cookie = COOKIE + '=; Path=/; Max-Age=0; SameSite=Lax' + dom;
      } else {
        const code = normalizar(pref) || BASE;
        document.cookie = COOKIE + '=' + code + '; Path=/; Max-Age=31536000; SameSite=Lax' + dom;
      }
    } catch { /* sin cookies */ }
  }

  function deNavegador() {
    try {
      const lista = Array.isArray(navigator.languages) && navigator.languages.length
        ? navigator.languages : [navigator.language || BASE];
      for (let i = 0; i < lista.length; i++) {
        const c = normalizar(lista[i]);
        if (c) return c;
      }
    } catch { /* nada */ }
    return BASE;
  }

  function deQuery() {
    try {
      const q = new URLSearchParams(location.search).get('lang');
      return normalizar(q);
    } catch { return null; }
  }

  function preferencia() {
    const q = deQuery();
    if (q) return q;
    const ck = leerCookie();
    if (ck) return ck;
    try {
      const ls = localStorage.getItem('haven_locale');
      if (ls === 'auto') return 'auto';
      const n = normalizar(ls);
      if (n) return n;
    } catch { /* nada */ }
    return 'auto';
  }

  function idiomaActual() {
    const pref = preferencia();
    return pref === 'auto' ? deNavegador() : pref;
  }

  function notificar(idioma, pref) {
    escuchas.forEach(function (fn) {
      try { fn(idioma, pref); } catch { /* nada */ }
    });
    try {
      document.dispatchEvent(new CustomEvent('cv:idioma', { detail: { idioma: idioma, preferencia: pref } }));
    } catch { /* nada */ }
  }

  function avisarIframes(idioma, pref) {
    try {
      const frames = document.querySelectorAll('iframe');
      for (let i = 0; i < frames.length; i++) {
        try {
          frames[i].contentWindow.postMessage({ type: 'cv:idioma', idioma: idioma, preferencia: pref }, '*');
        } catch { /* iframe cross-origin no listo */ }
      }
    } catch { /* nada */ }
  }

  async function cambiar(pref, opts) {
    const p = pref === 'auto' ? 'auto' : (normalizar(pref) || BASE);
    escribirCookie(p);
    try { localStorage.setItem('haven_locale', p); } catch { /* nada */ }
    const resuelto = p === 'auto' ? deNavegador() : p;
    try { document.documentElement.lang = resuelto; } catch { /* nada */ }
    avisarIframes(resuelto, p);
    notificar(resuelto, p);
    if (!opts || opts.sincronizar !== false) {
      try {
        const headers = { 'Content-Type': 'application/json' };
        const tok = (opts && opts.token) || (function () { try { return localStorage.getItem('haven_token'); } catch { return null; } })();
        if (tok) headers.Authorization = 'Bearer ' + tok;
        const api = (opts && opts.apiUrl) || '/puente/api/idioma';
        await fetch(api, { method: 'POST', credentials: 'include', headers: headers, body: JSON.stringify({ idioma: p }), keepalive: true });
      } catch { /* offline o sin puente */ }
    }
    return resuelto;
  }

  function escuchar(fn) {
    if (typeof fn !== 'function') return function () {};
    escuchas.add(fn);
    return function () { escuchas.delete(fn); };
  }

  // Si corremos adentro de un iframe del chat, escuchar cambios de idioma del padre
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('message', function (ev) {
      const d = ev && ev.data;
      if (!d || d.type !== 'cv:idioma') return;
      const pref = d.preferencia === 'auto' ? 'auto' : (normalizar(d.idioma) || BASE);
      escribirCookie(pref);
      const resuelto = pref === 'auto' ? deNavegador() : pref;
      try { document.documentElement.lang = resuelto; } catch { /* nada */ }
      notificar(resuelto, pref);
    });
  }

  function buscarClave(arbol, clave) {
    const partes = String(clave || '').split('.');
    let cur = arbol;
    for (let i = 0; i < partes.length; i++) {
      if (cur == null || !Object.prototype.hasOwnProperty.call(cur, partes[i])) return null;
      cur = cur[partes[i]];
    }
    return cur;
  }

  function interpolar(texto, vars) {
    let s = String(texto);
    if (!vars) return s;
    for (const k in vars) {
      if (!Object.prototype.hasOwnProperty.call(vars, k)) continue;
      const v = String(vars[k]);
      s = s.split('{{' + k + '}}').join(v).split('{' + k + '}').join(v);
    }
    return s;
  }

  async function pedirJson(url) {
    const r = await fetch(url, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  // Carga un catálogo por plantilla de URL, p. ej. "/locales/{lang}.json?v=1"
  async function cargar(urlPlantilla, opts) {
    const idioma = normalizar(opts && opts.idioma) || idiomaActual();
    const urlDe = function (l) { return String(urlPlantilla).replace('{lang}', l); };
    let base = {};
    let activo = {};
    try {
      if (idioma === BASE) {
        base = await pedirJson(urlDe(BASE));
        activo = base;
      } else {
        const res = await Promise.allSettled([pedirJson(urlDe(idioma)), pedirJson(urlDe(BASE))]);
        base = res[1].status === 'fulfilled' ? res[1].value : {};
        activo = res[0].status === 'fulfilled' ? res[0].value : base;
      }
    } catch { /* fallback vacio */ }

    function t(clave, vars) {
      let val = buscarClave(activo, clave);
      if (val == null && base !== activo) val = buscarClave(base, clave);
      if (val == null) return clave;
      return interpolar(val, vars);
    }

    function aplicarDOM(raiz) {
      const r = raiz || document;
      r.querySelectorAll('[data-i18n]').forEach(function (el) {
        const v = t(el.dataset.i18n); if (v !== el.dataset.i18n) el.textContent = v;
      });
      r.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
        const v = t(el.dataset.i18nPlaceholder); if (v !== el.dataset.i18nPlaceholder) el.placeholder = v;
      });
      r.querySelectorAll('[data-i18n-title]').forEach(function (el) {
        const v = t(el.dataset.i18nTitle); if (v !== el.dataset.i18nTitle) el.title = v;
      });
      r.querySelectorAll('[data-i18n-aria-label]').forEach(function (el) {
        const v = t(el.dataset.i18nAriaLabel); if (v !== el.dataset.i18nAriaLabel) el.setAttribute('aria-label', v);
      });
    }

    return { idioma: idioma, t: t, aplicarDOM: aplicarDOM };
  }

  function localeBcp47(lang) {
    const l = normalizar(lang) || idiomaActual();
    return l === 'es' ? 'es-AR' : l;
  }

  function formatoNumero(n, lang) {
    try { return Number(n || 0).toLocaleString(localeBcp47(lang)); } catch { return String(n || 0); }
  }

  function formatoRelativo(ms, lang) {
    const diffSec = Math.round((ms - Date.now()) / 1000);
    const abs = Math.abs(diffSec);
    try {
      const rtf = new Intl.RelativeTimeFormat(localeBcp47(lang), { numeric: 'auto', style: 'short' });
      if (abs < 60) return rtf.format(diffSec, 'second');
      if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
      if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
      if (abs < 2592000) return rtf.format(Math.round(diffSec / 86400), 'day');
      return rtf.format(Math.round(diffSec / 2592000), 'month');
    } catch { return ''; }
  }

  const api = {
    SOPORTADOS: SOPORTADOS,
    BASE: BASE,
    normalizar: normalizar,
    leerCookie: leerCookie,
    escribirCookie: escribirCookie,
    preferencia: preferencia,
    idiomaActual: idiomaActual,
    cambiar: cambiar,
    escuchar: escuchar,
    cargar: cargar,
    formatoNumero: formatoNumero,
    formatoRelativo: formatoRelativo,
  };

  root.cvI18n = api;
})(typeof window !== 'undefined' ? window : globalThis);
