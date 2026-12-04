// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// El icono de la pestaña: el redondo y sin fondo (instalable.js). Haven lo cambia
// por la imagen original del servidor (cuadrada, con fondo) cuando carga; aca se
// vuelve a poner el redondo cada vez que lo cambia.
cvTemprano('icono-pestana', function () {
  const first = document.querySelector('link[rel~="icon"]');
  const ICON = first && first.getAttribute('href');
  if (!ICON || ICON.indexOf('/puente/icono-') !== 0) return; // sin icono propio del servidor: el de Haven
  const fix = () => {
    for (const l of document.querySelectorAll('link[rel~="icon"]')) {
      if ((l.getAttribute('href') || '').indexOf('/puente/icono-') !== 0) { l.removeAttribute('type'); l.setAttribute('href', ICON); }
    }
  };
  new MutationObserver(fix).observe(document.head, { subtree: true, childList: true, attributes: true, attributeFilter: ['href'] });
  fix();
});

// Actualizar sola: cada minuto (y al volver a la app o al reconectarse) se fija si hay una version
// nueva. Si cambio solo el tema, lo cambia en el momento, sin recargar. Si cambio el programa,
// recarga cuando no molesta: con la app en segundo plano, o quieta y sin nada escrito, sin
// llamada de voz ni ventanas abiertas. Nadie tiene que tocar Ctrl+Shift+R ni cerrar la app.
// Tambien cuenta como programa nuevo un cambio de la llave de conexion (llave.js): una pestaña
// vieja, sin la llave, se recarga sola antes de que se termine el tiempo en que todavia entra.
cvTemprano('actualizar-sola', () => {
  let base = null, pendiente = false, ultimaAccion = Date.now();
  const leer = () => fetch('/puente/version', { cache: 'no-store', credentials: 'same-origin' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  for (const ev of ['pointerdown', 'keydown', 'touchstart', 'wheel']) addEventListener(ev, () => { ultimaAccion = Date.now(); }, { capture: true, passive: true });
  function temaNuevo() {
    // Primero se baja el tema nuevo y despues se le cambia la direccion a cada copia (Haven a veces
    // lo carga dos veces), asi no parpadea y Haven sigue manejando sus propios elementos
    const url = '/themes/discord-plus.theme.css?_=' + Date.now();
    const pre = document.createElement('link');
    pre.rel = 'preload'; pre.as = 'style'; pre.href = url;
    pre.addEventListener('load', () => {
      for (const l of document.querySelectorAll('link[rel="stylesheet"]')) if (/\/themes\/discord-plus\.theme\.css/.test(l.getAttribute('href') || '')) l.href = url;
      pre.remove();
    }, { once: true });
    pre.addEventListener('error', () => pre.remove(), { once: true });
    document.head.appendChild(pre);
  }
  function tranquilo() {
    const a = window.app;
    if (a && a.voice && a.voice.inVoice) return false; // en una llamada, nunca
    if (document.hidden) return true;
    if (Date.now() - ultimaAccion < 45000) return false;
    const escrito = [...document.querySelectorAll('textarea, input[type="text"], input:not([type]), [contenteditable="true"]')]
      .some(x => x.offsetParent !== null && String(x.value != null ? x.value : x.textContent).trim());
    if (escrito) return false;
    if (document.getElementById('puente-juegos') || document.getElementById('puente-mercado')) return false; // jugando o en el Marketplace: espera a que salga
    if ([...document.querySelectorAll('.modal-overlay, .jg-aviso-fondo')].some(x => x.offsetParent !== null && getComputedStyle(x).display !== 'none')) return false;
    return true;
  }
  function intentar() {
    if (!pendiente || !tranquilo()) return;
    pendiente = false;
    location.reload();
  }
  async function revisar() {
    const v = await leer();
    if (!v) return;
    if (!base) { base = v; return; }
    if (v.css !== base.css) { base.css = v.css; temaNuevo(); }
    if (v.js !== base.js) { base.js = v.js; pendiente = true; }
    intentar();
  }
  revisar();
  setInterval(revisar, 60000);
  setInterval(intentar, 10000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) intentar(); else revisar(); });
  addEventListener('focus', revisar);
  // al reconectarse (por ejemplo, despues de un reinicio del servidor)
  let t = 0;
  (function enganchar() {
    const s = window.app && window.app.socket;
    if (!s) { if (++t < 120) setTimeout(enganchar, 1000); return; }
    s.on('connect', () => setTimeout(revisar, 3000));
  })();
});

// Version nueva de la app instalada (apps/): la pagina se actualiza sola, pero la app (el icono,
// los permisos) solo cambia al reinstalarla. Si la app es mas vieja que la del servidor, un aviso
// con "Actualizar": en Android baja el APK nuevo, que se instala encima sin perder nada; en Windows,
// desde la version 1.0.1 la app se actualiza sola y este aviso solo le aparece a la 1.0.0.
cvTemprano('version-app', () => {
  const ver = (a) => String(a || '0').split('.').map(n => parseInt(n, 10) || 0);
  const menor = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; };
  const ses = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch { return null; } return v; };
  let plataforma = null, actual = null;
  const w = navigator.userAgent.match(/CVChat\/([\d.]+)/);
  if (w) { plataforma = 'windows'; actual = w[1]; }
  else {
    const q = new URLSearchParams(location.search);
    // la de Google Play se actualiza desde la tienda: sin este aviso
    if (q.get('app') === 'play') ses('puente_app_play', '1');
    if (ses('puente_app_play')) return;
    if (q.get('app') === 'android') ses('puente_app_android', q.get('v') || '1.0.0');
    // la 1.0.1 y anteriores no avisan su version: se las reconoce porque Android abre la pagina desde la app
    else if (/^android-app:\/\/club\.circulovicioso\.chat/.test(document.referrer || '') && !ses('puente_app_android')) ses('puente_app_android', '1.0.0');
    if (ses('puente_app_android')) { plataforma = 'android'; actual = ses('puente_app_android'); }
  }
  if (!plataforma) return;
  if (plataforma === 'windows' && !menor(actual, '1.0.1')) return; // esa ya se actualiza sola
  setTimeout(async () => {
    const d = await fetch('/puente/descargas.json', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const ultima = d && d[plataforma] && d[plataforma].version;
    if (!ultima || !menor(actual, ultima)) return;
    const KEY = 'puente_app_luego_' + plataforma + '_' + ultima;
    try { if (Number(localStorage.getItem(KEY) || 0) > Date.now()) return; } catch { /* sigue */ }
    if (document.getElementById('puente-app-nueva')) return;
    const box = document.createElement('div'); box.id = 'puente-app-nueva'; box.setAttribute('role', 'dialog');
    const icon = document.createElement('div'); icon.className = 'pa-icono'; icon.textContent = '⬆️';
    const txt = document.createElement('div'); txt.className = 'pa-texto';
    const t1 = document.createElement('b'); t1.textContent = 'Hay una versión nueva de la app';
    const t2 = document.createElement('span');
    t2.textContent = plataforma === 'android' ? 'Tocá Actualizar, abrí el archivo cuando termine de bajar y tocá Instalar. No se pierde nada.' : 'Tocá Actualizar, abrí el instalador cuando termine y listo. Después se actualiza sola.';
    txt.append(t1, t2);
    const btns = document.createElement('div'); btns.className = 'pa-botones';
    const yes = document.createElement('a'); yes.className = 'pa-si'; yes.textContent = 'Actualizar';
    yes.href = plataforma === 'android' ? '/puente/descargas/CV-Chat-Android.apk' : '/puente/descargas/CV-Chat-Windows.exe';
    yes.setAttribute('download', '');
    const no = document.createElement('button'); no.type = 'button'; no.className = 'pa-no'; no.textContent = 'Más tarde';
    btns.append(yes, no); box.append(icon, txt, btns);
    const cerrar = (dias) => { try { localStorage.setItem(KEY, String(Date.now() + dias * 864e5)); } catch { /* nada */ } box.remove(); };
    no.addEventListener('click', () => cerrar(3));
    yes.addEventListener('click', () => setTimeout(() => cerrar(1), 300));
    const st = document.createElement('style');
    st.textContent = `#puente-app-nueva{position:fixed;left:50%;top:calc(.75rem + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:100003;width:min(26rem,calc(100vw - 24px));box-sizing:border-box;display:grid;grid-template-columns:auto 1fr;gap:.25rem .75rem;align-items:center;padding:.875rem 1rem;border-radius:.875rem;background:#2b2a30;color:#dbdee1;box-shadow:0 10px 32px rgba(0,0,0,.5);animation:puente-fade .2s ease-out}
#puente-app-nueva .pa-icono{grid-row:span 2;font-size:1.5rem}
#puente-app-nueva .pa-texto{display:flex;flex-direction:column;gap:.125rem;font-size:.875rem;line-height:1.35;color:#b5bac1}
#puente-app-nueva .pa-texto b{color:#f2f3f5;font-size:.9375rem}
#puente-app-nueva .pa-botones{display:flex;gap:.5rem;justify-content:flex-end}
#puente-app-nueva .pa-si,#puente-app-nueva .pa-no{display:inline-flex;align-items:center;min-height:2.25rem;padding:0 1rem;border:0;border-radius:.5rem;font:inherit;font-size:.875rem;font-weight:600;cursor:pointer;text-decoration:none}
#puente-app-nueva .pa-si{background:#5865f2;color:#fff}
#puente-app-nueva .pa-no{background:transparent;color:#b5bac1}`;
    document.head.appendChild(st);
    document.body.appendChild(box);
  }, 8000);
});

// Leido en todos lados (leidos.js): lo que se lee en un dispositivo deja de estar en negrita en
// los otros que estan abiertos. Ademas, al volver a la app (o al reconectarse) se pide la cuenta
// del servidor, porque Haven se queda con la suya aunque el servidor ya tenga otra.
cvTemprano('leido-en-todos-lados', () => {
  let t = 0;
  function aplicar(counts) {
    const a = window.app;
    if (!a || !a.unreadCounts || !counts) return;
    let cambio = false;
    for (const [code, n] of Object.entries(counts)) {
      const antes = a.unreadCounts[code] || 0;
      // el canal que se esta viendo nunca vuelve a negrita por esto (lo lee este mismo dispositivo)
      if (code === a.currentChannel && !document.hidden && n > antes) continue;
      if (antes === n) continue;
      a.unreadCounts[code] = n;
      try { a._updateBadge && a._updateBadge(code); } catch { /* sigue */ }
      cambio = true;
    }
    if (!cambio) return;
    for (const f of ['_updateNestedIndicators', '_updateDmSectionBadge', '_updateTabTitle', '_updateDesktopBadge']) {
      try { if (typeof a[f] === 'function') a[f](); } catch { /* sigue */ }
    }
  }
  function pedir() {
    const s = window.app && window.app.socket;
    if (!s || !s.connected) return;
    s.emit('puente-no-leidos', {}, (r) => { if (r && r.counts) aplicar(r.counts); });
  }
  (function enganchar() {
    const s = window.app && window.app.socket;
    if (!s || !window.app.unreadCounts) { if (++t < 120) setTimeout(enganchar, 1000); return; }
    s.on('puente-leido', (d) => aplicar(d && d.counts));
    s.on('connect', () => setTimeout(pedir, 2500));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(pedir, 800); });
    addEventListener('focus', () => setTimeout(pedir, 800));
    setTimeout(pedir, 5000);
  })();
});

// Visor de fotos en el celu (puente-visor-borde): al deslizar, Haven corre la foto con el dedo y al
// soltar pasa a la siguiente. En la ultima (o en la primera hacia atras) no hay a donde pasar y la foto
// quedaba corrida a la mitad. Ahi se resiste un poco al arrastrarla, como en Discord, y al soltar
// vuelve a su lugar.
cvTemprano('visor-borde', function () {
  let t = 0;
  (function enganchar() {
    const app = window.app, lb = document.getElementById('image-lightbox'), img = document.getElementById('lightbox-img');
    if (!app || !lb || !img || !app._iz || typeof app._lightboxNavigate !== 'function' || typeof app._izApply !== 'function') { if (++t < 120) setTimeout(enganchar, 1000); return; }
    // Hacia donde no hay otra foto: 1 despues de la ultima, -1 antes de la primera
    const sinOtra = (dir) => {
      const imgs = typeof app._getLightboxImages === 'function' ? app._getLightboxImages() : [];
      const i = app._lightboxIndex + dir;
      return !(app._lightboxIndex >= 0) || i < 0 || i >= imgs.length;
    };
    // (si no habia otra foto para ese lado, la foto vuelve a su lugar: momentos '_lightboxNavigate', cv-base.js)
    let antesNav = null;
    cvAl('_lightboxNavigate', function () { antesNav = this._lightboxIndex; });
    cvAl('_lightboxNavigate:listo', function () { if (this._lightboxIndex === antesNav) { try { this._izApply(true); } catch { /* sigue */ } } });
    // Despues del de Haven (se agrega mas tarde): solo cambia cuanto se corre en el borde
    lb.addEventListener('pointermove', (e) => {
      const g = app._iz && app._iz.gesture;
      if (!g || !g.swiping || g.pinch) return;
      const dx = e.clientX - g.x0;
      if (dx && sinOtra(dx < 0 ? 1 : -1)) img.style.transform = `translateX(${dx / 3}px)`;
    });
  })();
});
