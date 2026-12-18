// Lo primero que corre en las paginas del chat (/app y la de entrar, /): /puente/arranque.js, antes que theme-init.js
// y que todo lo demas. Va con PUENTE_TEMA_FIJO=1 (el nombre es de cuando tambien traia el diseño fijo para todos,
// tema-fijo.js: desde la etapa 3l, 18/12/2026, el diseño esta escrito en el chat y ya no se publica ni se impone).
//
//  - La llave de la conexion en vivo (llave.js).
//  - Adentro de la ventana de otra app (la de Haven de Google Play: un marco de otro origen, o su puente Capacitor): a
//    la pagina para bajar la app de CV Chat. Lo mismo hace el servidor (vincular.js, appAjena). (La ventanita de
//    mensajes de la web y del foro, barra.js, es un marco de las paginas propias: esa si)
//  - La app de CV Chat para Windows (apps/windows) es Electron: Haven, al ver "Electron" en el navegador, se armaba como
//    su propia app de escritorio (otra disposicion, barra de estado). Se le saca esa palabra para que se vea igual que la
//    web (hoy la mira voice.js), queda la marca window.puenteApp para reconocerla, y arranca en castellano si nadie
//    eligio otro idioma: ahi Haven elige el del sistema, que siempre es ingles.

const llave = require('./llave.js');

const on = () => process.env.PUENTE_TEMA_FIJO === '1';

const AJENA = `(function(){try{var ajena=!!window.Capacitor;if(window.top!==window){try{ajena=ajena||window.top.location.origin!==location.origin;}catch(e){var an=(location.ancestorOrigins&&location.ancestorOrigins[0])||document.referrer||'',dom=location.hostname.replace(/^[^.]+\\./,''),h='';try{h=new URL(an).hostname;}catch(e2){}ajena=!(h===dom||h.slice(-dom.length-1)==='.'+dom);}}` +
  `if(ajena){location.replace('/puente/descargar?desde=otra-app');return;}}catch(e){}})();`;

const ESCRITORIO = `(function(){try{var na=navigator.userAgent;if(/Electron\\/|CVChat\\//.test(na)){window.puenteApp=true;var limpio=na.replace(/ Electron\\/[^ ]+/,'');Object.defineProperty(navigator,'userAgent',{get:function(){return limpio;},configurable:true});}}catch(e){}})();` +
  `(function(){try{if(window.puenteApp&&localStorage.getItem('haven_locale')===null)localStorage.setItem('haven_locale','es');}catch(e){}})();`;

// Sus direcciones. /puente/tema-fijo.js es el nombre viejo (hasta la etapa 3l, 18/12/2026) y NO se saca: lo siguen
// cargando paginas de otros dominios para traer la llave antes de socket.io y conectarse al chat (CV Worms,
// web/index.html; CV Hotel, web/src/app/ingreso.js), y Caddy lo deja pasar en hotel., worms. y elastomania.
// (El 18/12/2026 estuvo sin servirse unas horas y esas paginas se quedaron sin llave: pruebas/arranque.test.mjs)
const RUTAS = ['/puente/arranque.js', '/puente/tema-fijo.js'];

function script() {
  return llave.script() + AJENA + ESCRITORIO;
}

function pageHead(html) {
  if (!on()) return html;
  // (antes de theme-init.js, el primer script de la pagina)
  const marker = '<script src="/js/theme-init.js';
  if (!html.includes(marker) || html.includes('/puente/arranque.js')) return html;
  return html.replace(marker, '<script src="/puente/arranque.js"></script>' + marker);
}

module.exports = { script, pageHead, on, RUTAS };
