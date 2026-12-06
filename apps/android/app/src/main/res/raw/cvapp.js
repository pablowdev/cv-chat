// window.CVApp: lo que la app de Android le ofrece a la pagina (solo en *.circulovicioso.club; Puente.java). Se habla con
// la app por mensajes (CVAppNativo, que Android pone solo en esas paginas); cada pedido vuelve con su respuesta.
(function () {
  'use strict';
  if (window.CVApp || !window.CVAppNativo) return;
  var nativo = window.CVAppNativo, sec = 0, esperan = {};
  nativo.onmessage = function (e) {
    var m;
    try { m = JSON.parse(e.data); } catch (_) { return; }
    if (!m) return;
    if (m.id && esperan[m.id]) { var f = esperan[m.id]; delete esperan[m.id]; f(m.r === undefined ? null : m.r); return; }
    if (m.evento) { try { window.dispatchEvent(new CustomEvent(m.evento, { detail: m.detalle || null })); } catch (_) { /* nada */ } }
  };
  function pedir(tipo, datos, ms) {
    return new Promise(function (ok) {
      var id = String(++sec);
      esperan[id] = ok;
      setTimeout(function () { if (esperan[id]) { delete esperan[id]; ok(null); } }, ms || 15000);
      try { nativo.postMessage(JSON.stringify({ id: id, tipo: tipo, datos: datos || null })); } catch (_) { delete esperan[id]; ok(null); }
    });
  }
  var api = {
    plataforma: 'android-webview',
    version: '__VERSION__',
    // (1.1.3) el boton atras de Android le pregunta primero a la pagina: window.cvAppAtras (cv-celu-atras.js)
    atras: true,
    // { plataforma, version, fcm (token o null), clave: { p256dh, auth }, permisoAvisos: 'granted'|'denied'|'default' }
    info: function () { return pedir('info', null, 10000); },
    // Pide el permiso de avisos de Android; contesta 'granted' o 'denied' (y avisa con el evento 'cvapp-permiso')
    pedirPermisoAvisos: function () {
      return pedir('permiso', null, 120000).then(function (r) {
        var p = (r && r.permiso) || 'denied';
        try { window.dispatchEvent(new CustomEvent('cvapp-permiso', { detail: { permiso: p } })); } catch (_) { /* nada */ }
        return p;
      });
    },
    abrirAjustesAvisos: function () { return pedir('ajustes'); },
    cerrarAvisos: function (tag) { return pedir('cerrar', { tag: String(tag || '') }); },
    compartir: function (d) { return pedir('compartir', d || {}, 60000); }
  };
  try { Object.defineProperty(window, 'CVApp', { value: Object.freeze(api), configurable: false, enumerable: false, writable: false }); } catch (_) { window.CVApp = api; }
  // Descargas que arma la pagina (<a download> con un blob: o data:): la app las lee con fetch despues del clic
  // (Lanzador.descargar), asi que se anota el nombre que pidio la pagina y el blob no se borra enseguida
  try {
    var anotar = function (a) { try { if (a && a.hasAttribute && a.hasAttribute('download')) window.__cvDescarga = { href: a.href, nombre: a.getAttribute('download') || '' }; } catch (_) { /* nada */ } };
    var clic = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { anotar(this); return clic.apply(this, arguments); };
    document.addEventListener('click', function (e) { anotar(e.target && e.target.closest ? e.target.closest('a[download]') : null); }, true);
    var revocar = URL.revokeObjectURL;
    URL.revokeObjectURL = function (u) { setTimeout(function () { revocar.call(URL, u); }, 60000); };
  } catch (_) { /* nada */ }
  // Compartir (navigator.share) no existe en el WebView: lo hace la app con el menu de Android (texto y enlaces)
  if (!navigator.share) {
    try {
      navigator.share = function (d) {
        d = d || {};
        if (d.files && d.files.length) return Promise.reject(new DOMException('No se pueden compartir archivos', 'NotAllowedError'));
        return pedir('compartir', { title: d.title || '', text: d.text || '', url: d.url || '' }, 60000).then(function (r) {
          if (!r || !r.ok) throw new DOMException('Cancelado', 'AbortError');
        });
      };
      navigator.canShare = function (d) { return !!d && !(d.files && d.files.length) && !!(d.url || d.text || d.title); };
    } catch (_) { /* nada */ }
  }
})();
