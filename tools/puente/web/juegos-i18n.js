// Traductor compartido para la biblioteca de Juegos dentro de CV Chat (#puente-juegos)
// y los 5 juegos embebidos en pantalla (Truco, Pool, Ajedrez, GlobalSiege y Curveball).
(function () {
  'use strict';
  if (window.__cvJuegosI18n) return;

  var BASE = '/puente/juegos-locales/';
  var mapaEsEn = null;
  var cargando = null;
  var aplicando = false;

  var PATRONES_EN = [
    [/^1\s+en\s+la\s+ciudad$/, '1 in the city'],
    [/^(\d+)\s+en\s+la\s+ciudad$/, '$1 in the city'],
    [/^1\s+en\s+el\s+hotel$/, '1 in the hotel'],
    [/^(\d+)\s+en\s+el\s+hotel$/, '$1 in the hotel'],
    [/^1\s+en\s+Dust2$/, '1 in Dust2'],
    [/^(\d+)\s+en\s+Dust2$/, '$1 in Dust2'],
    [/^1\s+en\s+la\s+sala$/, '1 in lobby'],
    [/^(\d+)\s+en\s+la\s+sala$/, '$1 in lobby'],
    [/^1\s+partida\s+ahora$/, '1 match now'],
    [/^(\d+)\s+partidas\s+ahora$/, '$1 matches now'],
    [/^1\s+mesa\s+esperando$/, '1 table waiting'],
    [/^(\d+)\s+mesas\s+esperando$/, '$1 tables waiting'],
    [/^(.+)\s+busca\s+rival$/, '$1 is looking for an opponent'],
    [/^Turno\s+de\s+(.+)$/, "$1's turn"]
  ];

  function idiomaActual() {
    try {
      if (window.i18n && typeof window.i18n.getLocale === 'function') {
        var l = String(window.i18n.getLocale() || '').toLowerCase().split(/[-_]/)[0];
        if (l === 'en' || l === 'es') return l;
      }
    } catch (_) {}
    try {
      var m = document.cookie.match(/(?:^|;\s*)cv_lang=([^;]+)/);
      if (m) {
        var c = decodeURIComponent(m[1]).trim().toLowerCase().split(/[-_]/)[0];
        if (c === 'en' || c === 'es') return c;
      }
    } catch (_) {}
    return 'es';
  }

  function cargarDic() {
    if (mapaEsEn) return Promise.resolve(mapaEsEn);
    if (cargando) return cargando;
    cargando = Promise.all([
      fetch(BASE + 'es.json?v=1', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }),
      fetch(BASE + 'en.json?v=1', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; })
    ]).then(function (arr) {
      var es = arr[0] || {}, en = arr[1] || {};
      mapaEsEn = {};
      Object.keys(es).forEach(function (k) {
        if (es[k] && en[k]) mapaEsEn[es[k].trim()] = en[k];
      });
      return mapaEsEn;
    });
    return cargando;
  }

  function traducir(str, lang) {
    if (!str || lang !== 'en' || !mapaEsEn) return str;
    var trimmed = str.trim();
    if (mapaEsEn[trimmed]) return str.replace(trimmed, mapaEsEn[trimmed]);
    for (var i = 0; i < PATRONES_EN.length; i++) {
      if (PATRONES_EN[i][0].test(trimmed)) {
        return trimmed.replace(PATRONES_EN[i][0], PATRONES_EN[i][1]);
      }
    }
    return str;
  }

  function aplicarEn(raiz) {
    if (!raiz || aplicando) return;
    var lang = idiomaActual();
    aplicando = true;
    try {
      var walker = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, null);
      var nodo;
      while ((nodo = walker.nextNode())) {
        var p = nodo.parentElement;
        if (!p || p.tagName === 'SCRIPT' || p.tagName === 'STYLE') continue;
        if (lang === 'es') {
          if (nodo._cvJgEs !== undefined && nodo.nodeValue !== nodo._cvJgEs) {
            nodo.nodeValue = nodo._cvJgEs;
          }
        } else {
          var cur = nodo.nodeValue || '';
          var tr = traducir(cur, lang);
          if (tr !== cur) {
            if (nodo._cvJgEs === undefined) nodo._cvJgEs = cur;
            nodo.nodeValue = tr;
          }
        }
      }
    } finally {
      aplicando = false;
    }
  }

  function aplicar() {
    var root = document.getElementById('puente-juegos');
    if (!root) return;
    cargarDic().then(function () { aplicarEn(root); });
  }

  var obsTimer = null;
  var obs = new MutationObserver(function () {
    if (aplicando) return;
    if (!document.getElementById('puente-juegos')) return;
    clearTimeout(obsTimer);
    obsTimer = setTimeout(aplicar, 45);
  });
  obs.observe(document.body, { childList: true, subtree: true, characterData: true });

  window.addEventListener('i18n:changed', aplicar);
  window.addEventListener('cv:idioma', aplicar);
  aplicar();

  window.__cvJuegosI18n = { aplicar: aplicar };
})();
