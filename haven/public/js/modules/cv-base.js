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
//      'bienvenida-mostrada' ()               Haven mostro "Bienvenido" (no habia canal abierto)
//      'sin-clave' ()                         falta el secreto del cifrado en este dispositivo (o tiene claves viejas):
//                                             lo pasan los otros dispositivos de la cuenta; la contraseña no se pide nunca
//      '<funcion>' y '<funcion>:listo'        antes y despues de una funcion de Haven con frente (la de Haven queda en
//                                             <funcion>Haven); devolver false en el de antes la toma la parte
//    Los que se contestan (_cvContestar): la parte devuelve { valor } y esa es la respuesta de la funcion.
//    Las funciones corren con this = la app.
//  - Dos arranques, en el orden de las partes:
//      cvTemprano(nombre, fn): las partes que estaban en aviso.js y pasaron tal cual. Corren donde corria aviso.js, antes
//        de que este la app (la esperan ellas, como antes): asi lo suyo (estilos, escuchas de la pagina) queda en el
//        mismo orden que antes respecto de Haven. app.js llama arrancarTemprano() apenas carga.
//      _cvArrancar(): las partes escritas sobre la app (this = la app). Las llama app.js apenas esta la app.
//    Cada parte va aparte: si una falla, las demas siguen.
// El registro es uno solo para todo (window.__cv), asi da igual desde que archivo se use.

// (en las pruebas de Haven, que corren en Node, no hay window)
const W = typeof window !== 'undefined' ? window : globalThis;
const G = W.__cv || (W.__cv = { ganchos: {}, temprano: [], config: null, arrancoTemprano: false });

W.cvConfig = function cvConfig() {
  if (!G.config) {
    let c = {};
    try {
      const m = typeof document !== 'undefined' && document.querySelector('meta[name="cv-config"]');
      if (m && m.content) c = JSON.parse(m.content) || {};
    } catch { c = {}; }
    G.config = c;
  }
  return G.config;
};

// (opciones.primero: va adelante de los que ya estaban; para el que puede frenar el momento)
W.cvAl = function cvAl(momento, fn, opciones) {
  if (typeof fn !== 'function') return;
  const lista = (G.ganchos[momento] = G.ganchos[momento] || []);
  if (opciones && opciones.primero) lista.unshift(fn); else lista.push(fn);
};

W.cvTemprano = function cvTemprano(nombre, fn) {
  if (typeof fn !== 'function') return;
  if (G.arrancoTemprano) { try { fn(); } catch (err) { console.warn('[CV Chat] ' + nombre + ':', err); } return; }
  G.temprano.push([nombre, fn]);
};

export function arrancarTemprano() {
  if (G.arrancoTemprano) return;
  G.arrancoTemprano = true;
  for (const [nombre, fn] of G.temprano.splice(0)) {
    try { fn(); } catch (err) { console.warn('[CV Chat] ' + nombre + ':', err); }
  }
}

// Las partes escritas sobre la app, en el orden en que estaban en aviso.js
const PARTES = [
  '_cvTitulo',          // cv-ventana.js: el titulo de la pestaña ("#canal | servidor")
  '_cvGlobito',         // cv-ventana.js: los no leidos en el icono de la app instalada
  '_cvCanalAlEntrar',   // cv-ventana.js: al entrar, un canal (nunca "Bienvenido a Haven")
];

// La PC: el navegador o la app de la PC, en Windows, Mac o Linux (un iPad dice ser una Mac, pero tiene pantalla tactil)
const nav = typeof navigator !== 'undefined' ? navigator : { userAgent: '' };
const COMPU = !/Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent) && !(nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);

export default {

cvConfig() { return W.cvConfig(); },

_enCompu() { return COMPU; },

cvAl(momento, fn, opciones) { W.cvAl(momento, fn, opciones); },

_cvAvisar(momento, ...datos) {
  const lista = G.ganchos[momento];
  if (!lista) return true;
  for (const fn of lista.slice()) {
    let r;
    try { r = fn.apply(this, datos); } catch (err) { console.warn('[CV Chat] ' + momento + ':', err); continue; }
    if (r === false) return false;
  }
  return true;
},

// Los momentos que se contestan (funciones de Haven que devuelven algo, como _dmSendGateAsk): cada parte puede devolver
// { valor } (o una promesa que termina en eso) y esa es la respuesta; si ninguna, null y sigue lo de Haven.
async _cvContestar(momento, ...datos) {
  const lista = G.ganchos[momento];
  if (!lista) return null;
  for (const fn of lista.slice()) {
    let r;
    try { r = await fn.apply(this, datos); } catch (err) { console.warn('[CV Chat] ' + momento + ':', err); continue; }
    if (r && typeof r === 'object' && 'valor' in r) return r;
  }
  return null;
},

_cvArrancar() {
  if (this._cvArrancado) return;
  this._cvArrancado = true;
  for (const p of PARTES) {
    try { if (typeof this[p] === 'function') this[p](); } catch (err) { console.warn('[CV Chat] ' + p + ':', err); }
  }
},

};
