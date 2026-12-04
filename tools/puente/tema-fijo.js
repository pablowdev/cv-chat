// Diseño fijo (PUENTE_TEMA_FIJO=1): todos ven el mismo diseño que eligen los
// administradores; nadie mas puede cambiarlo.
//
//  - Diseño (disposicion del menu lateral, densidad, tamaño de reacciones,
//    iconos, imagenes, banner, barra de estado...): Haven guarda esas opciones
//    en el navegador de cada uno. Cuando un administrador abre la app, sus
//    valores se publican en el servidor (uno para pantallas tactiles y otro
//    para la PC); a los demas se les cargan esos valores antes de que arranque
//    Haven y no se pueden cambiar.
//  - /puente/tema-fijo.js corre antes que theme-init.js, asi la primera
//    pantalla (tambien la de inicio de sesion) ya sale bien, sin parpadeo.
//  - Salvo para los administradores, se ocultan las secciones de diseño de
//    Configuracion.
//  - Los temas, efectos y complementos de Haven no existen mas desde el
//    4/12/2026 (los temas son los de CV Chat, js/cv-temas.js): las elecciones
//    viejas guardadas ('theme', 'effects') se borran y no se guardan ni se
//    mandan.

const on = () => process.env.PUENTE_TEMA_FIJO === '1';
// channel_order: el orden de canales propio de cada uno (Haven 4.23); todos ven el del servidor
const BLOCKED_PREFS = new Set(['theme', 'effects', 'channel_order']);

// Opciones de diseño que Haven guarda en el navegador
const UI_KEYS = [
  'haven-layout', 'haven-layout-v2', 'haven-panel-layout', 'haven-density', 'haven-channel-scroll',
  'haven-toggle-style', 'haven-emojisize', 'haven-role-display', 'haven-fontsize',
  'haven-embed-size', 'haven-image-mode', 'haven-toolbar-icons', 'haven-toolbar-order', 'haven-toolbar-visible-slots',
  'haven_animate_chat', 'haven_animate_pfp', 'haven_banner_header_mode', 'haven_banner_height', 'haven_banner_offset',
  'haven_compact_composer', 'haven_hide_send_btn', 'haven_show_statusbar',
  // (sin los temas, efectos, colores propios y complementos de Haven, que no existen mas desde el 4/12/2026)
  // Haven 4.23: categorias como lista o pestanas y aspecto de los mensajes oficiales. (Zoom y Accesibilidad
  // no: cada uno elige lo suyo en su dispositivo, por ejemplo el tamaño del texto si ve poco)
  'haven_category_layout', 'haven_official_style',
];
const UI_SET = new Set(UI_KEYS);
const FORMS = new Set(['pc', 'movil']);
// Secciones de Configuracion que solo ven los administradores
const UI_SECTIONS = ['section-layout', 'section-reaction-size', 'section-role-display', 'section-toolbar-icons',
  'section-image-display', 'section-embed-size', 'section-banner-display', 'section-toggle-style', 'section-statusbar'];

function setup({ db, io, log }) {
  if (!on()) return;
  db.exec(`CREATE TABLE IF NOT EXISTS puente_ui_fija (
    forma TEXT PRIMARY KEY,
    valores TEXT NOT NULL,
    actualizado TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  require('./sockets.js').entrante('tema fijo: preferencias', (socket, packet, next) => {
    const [event, data] = packet;
    if (event === 'set-preference' && data && BLOCKED_PREFS.has(data.key)) return; // no se guarda
    next();
  });
  // (y las preferencias que se le mandan a cada uno: preferencias, que llama sockets.js antes de que Haven las mande)
  // Las elecciones viejas ya no sirven: se borran para que no vuelvan si se apaga esto.
  const n = db.prepare("DELETE FROM user_preferences WHERE key IN ('theme', 'effects', 'channel_order')").run().changes;
  log(`tema fijo para todos${n ? ` (${n} elecciones propias borradas)` : ''}`);
}

// Las preferencias que Haven le manda a cada uno (sockets.js, antes de mandarlas): sin el tema propio (Haven aplica el
// del servidor). Un objeto nuevo: el de Haven queda igual
function preferencias(payload) {
  if (!on() || !payload || typeof payload !== 'object') return payload;
  const p = { ...payload };
  for (const k of BLOCKED_PREFS) delete p[k];
  return p;
}

function published(db) {
  const out = {};
  try {
    for (const r of db.prepare('SELECT forma, valores FROM puente_ui_fija').all()) {
      try { out[r.forma] = JSON.parse(r.valores); } catch { /* fila rota: se ignora */ }
    }
  } catch { /* tabla todavia no creada */ }
  return out;
}

// Un administrador publica su diseño (POST /puente/api/ui-fija)
function publish(db, forma, valores) {
  if (!FORMS.has(forma) || !valores || typeof valores !== 'object') return false;
  const clean = {};
  for (const [k, v] of Object.entries(valores)) {
    if (UI_SET.has(k) && typeof v === 'string' && v.length <= 20000) clean[k] = v;
  }
  db.prepare("INSERT INTO puente_ui_fija (forma, valores, actualizado) VALUES (?, ?, datetime('now')) ON CONFLICT(forma) DO UPDATE SET valores = excluded.valores, actualizado = excluded.actualizado")
    .run(forma, JSON.stringify(clean));
  return true;
}

// Script que va antes de theme-init.js
function script(db) {
  const ui = JSON.stringify(published(db));
  const keys = JSON.stringify(UI_KEYS);
  // La app de CV Chat (apps/windows) es Electron: Haven, al ver "Electron" en el navegador, se arma
  // como su propia app de escritorio (otra disposicion, barra de estado). Se le saca esa palabra para
  // que se vea igual que la web, y queda la marca window.puenteApp para reconocerla
  // Adentro de la ventana de otra app (la de Haven de Google Play: un marco de otro origen, o su puente
  // Capacitor): a la pagina para bajar la app de CV Chat. Lo mismo hace el servidor (vincular.js, appAjena)
  // (la ventanita de mensajes de la web y del foro, barra.js, es un marco de las paginas propias: esa si)
  return `(function(){try{var ajena=!!window.Capacitor;if(window.top!==window){try{ajena=ajena||window.top.location.origin!==location.origin;}catch(e){var an=(location.ancestorOrigins&&location.ancestorOrigins[0])||document.referrer||'',dom=location.hostname.replace(/^[^.]+\\./,''),h='';try{h=new URL(an).hostname;}catch(e2){}ajena=!(h===dom||h.slice(-dom.length-1)==='.'+dom);}}` +
    `if(ajena){location.replace('/puente/descargar?desde=otra-app');return;}}catch(e){}})();` +
    `(function(){try{var na=navigator.userAgent;if(/Electron\\/|CVChat\\//.test(na)){window.puenteApp=true;var limpio=na.replace(/ Electron\\/[^ ]+/,'');Object.defineProperty(navigator,'userAgent',{get:function(){return limpio;},configurable:true});}}catch(e){}})();` +
    // (aca se sacaba la copia repetida del tema de archivo; desde el 4/12/2026 el aspecto es parte de la app, css/cv-chat.css)
    `(function(){try{` +
    `var ui=${ui},keys=${keys},lock={};keys.forEach(function(k){lock[k]=1;});` +
    `var forma=matchMedia('(pointer: coarse)').matches?'movil':'pc';` +
    `var u=null;try{u=JSON.parse(localStorage.getItem('haven_user')||'null');}catch(e){}` +
    `var ls=localStorage,P=Storage.prototype,set=P.setItem,rem=P.removeItem;` +
    // En la app de escritorio (Electron) Haven elige el idioma por el del sistema, que ahi siempre es ingles: en castellano
    // y siempre con el diseño publicado, sin publicar nada (el diseño se arma desde el navegador)
    `var app=!!window.puenteApp;` +
    `if(app&&ls.getItem('haven_locale')===null)set.call(ls,'haven_locale','es');` +
    `if(u&&u.isAdmin&&!app){document.documentElement.classList.add('puente-ui-admin');` +
      // Un administrador que abre la app en un lugar nuevo (otro navegador, la app de escritorio) arranca
      // con el diseño publicado, en vez de publicar el de fabrica de Haven para todos
      `if(ui[forma]&&!keys.some(function(k){return ls.getItem(k)!==null;})){var f0=ui[forma];keys.forEach(function(k){if(Object.prototype.hasOwnProperty.call(f0,k))set.call(ls,k,f0[k]);});}` +
      // Administrador: lo que elige se publica para todos
      `var timer=null,send=function(){clearTimeout(timer);timer=setTimeout(function(){var tk=ls.getItem('haven_token');if(!tk)return;` +
        `var v={};keys.forEach(function(k){var x=ls.getItem(k);if(x!==null)v[k]=x;});` +
        `fetch('/puente/api/ui-fija',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+tk},body:JSON.stringify({forma:forma,valores:v})}).catch(function(){});},2000);};` +
      `P.setItem=function(k,v){var r=set.call(this,k,v);if(this===ls&&lock[k])send();return r;};` +
      `P.removeItem=function(k){var r=rem.call(this,k);if(this===ls&&lock[k])send();return r;};` +
      `if(keys.some(function(k){return ls.getItem(k)!==null;}))setTimeout(send,8000);` +
    `}else if(ui[forma]){var f=ui[forma];` +
      // Los demas: el diseño publicado, sin poder cambiarlo
      `keys.forEach(function(k){if(Object.prototype.hasOwnProperty.call(f,k))set.call(ls,k,f[k]);else rem.call(ls,k);});` +
      `P.setItem=function(k,v){if(this===ls&&lock[k])return;return set.call(this,k,v);};` +
      `P.removeItem=function(k){if(this===ls&&lock[k])return;return rem.call(this,k);};` +
    `}}catch(e){}})();`;
}

const HIDE_CSS = '<style id="puente-tema-fijo">#arrange-channels-btn{display:none!important}' +
  'html:not(.puente-ui-admin) .settings-subsection:has(#official-style-select),html:not(.puente-ui-admin) #official-style-select{display:none!important}' +
  UI_SECTIONS.map(s => `html:not(.puente-ui-admin) .settings-nav-item[data-target="${s}"],html:not(.puente-ui-admin) #${s}`).join(',') +
  '{display:none!important}</style>';

function pageHead(db, html) {
  if (!on()) return html;
  // (antes de theme-init.js, que lee la densidad y lo demas al arrancar; hasta el 4/12/2026 iba antes de theme-compat.js)
  const marker = '<script src="/js/theme-init.js';
  if (!html.includes(marker) || html.includes('/puente/tema-fijo.js')) return html;
  // (la letra se pide de entrada en app.html e index.html, con el aspecto del chat: css/cv-chat.css)
  return html.replace(marker, `<script src="/puente/tema-fijo.js"></script>${HIDE_CSS}${marker}`);
}

module.exports = { setup, script, pageHead, publish, on, preferencias };
