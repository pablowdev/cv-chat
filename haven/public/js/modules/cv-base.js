// CV Chat: lo comun a las partes propias del chat (las que vivian en tools/puente/web/aviso.js, encima de Haven, y van
// pasando al codigo del chat; unificacion, etapa 4).
//  - cvConfig(): lo que manda el servidor en <meta name="cv-config"> (tools/puente/vincular.js pagina): el titulo de la
//    pestaña, el canal que se abre al entrar por primera vez y el nombre de la app. Antes se escribia adentro de aviso.js
//    al servirlo (__PUENTE_TITULO__, __PUENTE_CANAL_INICIO__, __PUENTE_APP__).
//  - cvAl(momento, fn) y _cvAvisar(momento, ...datos): los momentos de la app en los que cada parte hace lo suyo, en un
//    solo lugar y en orden. Antes cada parte reemplazaba la funcion de Haven por encima (cambiar de canal tenia 20 capas)
//    y lo que pasaba dependia de quien llegaba primero: una vez el foro no se cerraba al elegir un canal porque su capa
//    nunca se habia puesto. Momentos:
//      'antes-de-cambiar' (codigo)            antes de cambiar de canal; devolver false lo frena (y no sigue nadie mas)
//      'cambio' (codigo, anterior, promesa)   ya cambiado (lo de una vez; la promesa termina con el historial pedido)
//      'bienvenida' ()                        Haven va a mostrar "Bienvenido": devolver false la evita
//  - _cvArrancar(): arranca las partes propias, de a una y en orden (si una falla, las demas siguen). La llama app.js
//    apenas esta la app.

// Las partes, en el orden en que estaban en aviso.js
const PARTES = [
  '_cvTitulo',          // cv-ventana.js: el titulo de la pestaña ("#canal | servidor")
  '_cvGlobito',         // cv-ventana.js: los no leidos en el icono de la app instalada
  '_cvCanalAlEntrar',   // cv-ventana.js: al entrar, un canal (nunca "Bienvenido a Haven")
];

export default {

cvConfig() {
  if (!this._cvConfigLeida) {
    let c = {};
    try {
      const m = document.querySelector('meta[name="cv-config"]');
      if (m && m.content) c = JSON.parse(m.content) || {};
    } catch { c = {}; }
    this._cvConfigLeida = c;
  }
  return this._cvConfigLeida;
},

cvAl(momento, fn) {
  if (typeof fn !== 'function') return;
  if (!this._cvGanchos) this._cvGanchos = {};
  (this._cvGanchos[momento] = this._cvGanchos[momento] || []).push(fn);
},

_cvAvisar(momento, ...datos) {
  const lista = this._cvGanchos && this._cvGanchos[momento];
  if (!lista) return true;
  for (const fn of lista.slice()) {
    let r;
    try { r = fn.apply(this, datos); } catch (err) { console.warn('[CV Chat] ' + momento + ':', err); continue; }
    if (r === false) return false;
  }
  return true;
},

_cvArrancar() {
  if (this._cvArrancado) return;
  this._cvArrancado = true;
  for (const p of PARTES) {
    try { if (typeof this[p] === 'function') this[p](); } catch (err) { console.warn('[CV Chat] ' + p + ':', err); }
  }
},

};
