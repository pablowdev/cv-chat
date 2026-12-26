// CV Chat: «Pasá a saludar» (tools/puente/saludar.js). Quien toca «Saludar en CV Chat» en la sala de un juego, o el botón
// del mail de bienvenida, llega a /app?channel=<#cosas>&saludo=<juego>: el chat se abre en ese canal con un saludo ya
// escrito en el cuadro y, arriba, una línea que lo explica. No se manda nada solo: la persona lo cambia si quiere y lo manda.
//  - Si falta entrar o confirmar el email, el saludo espera en la pestaña (sessionStorage) y aparece al volver.
//  - La línea se va al mandarlo, al borrarlo, con la ✕ o al pasar a otro canal. El saludo sin tocar no queda como borrador
//    (app._textoPuesto, que miran app-drafts.js y cv-varios-2.js): si no lo manda, la próxima vez el cuadro está vacío.
//  - En esta llegada no se abren encima la Guía, el «¡Hola!» del primer día ni lo de vincular Discord (cv-club.js,
//    cv-final.js y cv-inicio.js miran CLAVE): quedan para la próxima vez.
const CLAVE = 'puente_saludo';

// Por qué juego vino: [castellano, inglés]
const VINE = {
  cs16: ['vine por el CV Strike', 'I came for CV Strike'],
  worms: ['vine por el Worms', 'I came for Worms'],
  truco: ['vine por el Truco', 'I came for Truco'],
  pool: ['vine por el Pool', 'I came for Pool'],
  ajedrez: ['vine por el Ajedrez', 'I came for Chess'],
  elasto: ['vine por el Elastomania', 'I came for Elastomania'],
  globalsiege: ['vine por el GlobalSiege', 'I came for GlobalSiege'],
  curveball: ['vine por el Curveball', 'I came for Curveball'],
  hanzi: ['vine por el Hanzi Quest', 'I came for Hanzi Quest'],
  shoppa: ['vine por el WORGS', 'I came for WORGS'],
  worgsnormal: ['vine por el WORGS', 'I came for WORGS'],
  hotel: ['vine por CV Hotel', 'I came for CV Hotel'],
  bacity: ['vine por Capa 2', 'I came for Capa 2'],
};
export function textoDelSaludo(juego) {
  const v = Object.prototype.hasOwnProperty.call(VINE, juego) ? VINE[juego] : null;
  return v ? L(`¡Hola! Recién llego al club, ${v[0]} 👋`, `Hi! I just joined the club, ${v[1]} 👋`) : L('¡Hola! Recién llego al club 👋', 'Hi! I just joined the club 👋');
}

cvTemprano('saludo', function () {
  if (window.name === 'cv-ventana') return;
  let juego = '', canal = '';
  try {
    const q = new URLSearchParams(location.search);
    // (corre después de 'enlace-sin-sesion', cv-inicio.js, que al volver de entrar repone el ?channel= en la dirección)
    canal = q.get('channel') || '';
    if (q.has('saludo')) sessionStorage.setItem(CLAVE, /^[a-z0-9]{1,20}$/.test(q.get('saludo')) ? q.get('saludo') : 'cv');
    juego = sessionStorage.getItem(CLAVE) || '';
    if (!juego || !localStorage.getItem('haven_token')) return;
    // (se recargó la página: el chat ya había sacado el canal de la dirección)
    if (canal) sessionStorage.setItem(CLAVE + '_canal', canal); else canal = sessionStorage.getItem(CLAVE + '_canal') || '';
  } catch { return; }
  const olvidar = () => { try { sessionStorage.removeItem(CLAVE); sessionStorage.removeItem(CLAVE + '_canal'); } catch { /* sin almacenamiento */ } };
  if (!/^[a-f0-9]{8}$/i.test(canal)) { olvidar(); return; }

  const byId = (id) => document.getElementById(id);
  const texto = textoDelSaludo(juego);
  let tira = null, vueltas = 0;

  function escribir(valor) {
    const cuadro = byId('message-input');
    cuadro.value = valor; // (en la compu, cv-pc-edicion.js lo pasa solo a #puente-editor)
    cuadro.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function sacar() {
    if (tira) { tira.remove(); tira = null; }
    olvidar();
  }
  function poner(app) {
    const cuadro = byId('message-input'), area = byId('message-input-area');
    const habia = cuadro.value.trim();
    if (habia && habia !== texto) { olvidar(); return; } // (ya estaba escribiendo otra cosa: no se le pisa)
    app._textoPuesto = texto;
    app.lastTypingEmit = Date.now(); // (los demás no ven «está escribiendo»: todavía no tocó nada)
    if (!habia) escribir(texto);
    tira = document.createElement('div');
    tira.className = 'cv-saludo';
    tira.setAttribute('role', 'status');
    const dice = document.createElement('span'), x = document.createElement('button');
    dice.textContent = L('Te dejamos un saludo escrito: cambialo como quieras y mandalo.', "We've written a hello for you: change it however you like and send it.");
    x.type = 'button'; x.textContent = '✕'; x.title = L('Cerrar', 'Close'); x.setAttribute('aria-label', L('Cerrar', 'Close'));
    x.addEventListener('click', sacar);
    tira.append(dice, x);
    area.before(tira);
    // Mandado o borrado: el cuadro queda vacío. En otro canal, el chat ya puso lo de ese canal
    const mirar = setInterval(() => {
      if (!tira) { clearInterval(mirar); return; }
      if (String(app.currentChannel) !== canal) sacar(); else if (!cuadro.value.trim()) sacar();
    }, 400);
  }
  (function esperar() {
    const app = window.app, area = byId('message-input-area');
    // (con el canal abierto y sus mensajes a la vista)
    if (app && String(app.currentChannel) === canal && area && area.getClientRects().length && byId('messages')?.childElementCount) { poner(app); return; }
    // (mientras le falta confirmar el email no corre el tiempo; si después el canal no se abre en un minuto, nada)
    if (!byId('puente-email-modal')) vueltas++;
    if (vueltas < 240) setTimeout(esperar, 250); else olvidar();
  })();

  const css = document.createElement('style');
  css.textContent = `
    .cv-saludo { display: flex; align-items: center; gap: 8px; margin: 0 12px 6px; padding: 8px 6px 8px 14px; border-radius: 12px; background: var(--cv-fondo-2b2d31, #2b2d31); color: var(--cv-texto-dbdee1, #dbdee1); font-size: 14px; line-height: 1.35; }
    .cv-saludo span { flex: 1; min-width: 0; }
    .cv-saludo button { flex: none; width: 32px; height: 32px; border: 0; border-radius: 8px; background: transparent; color: var(--cv-texto-949ba4, #949ba4); font-size: 14px; cursor: pointer; }
    .cv-saludo button:hover { background: rgba(255, 255, 255, .06); color: var(--cv-texto-dbdee1, #dbdee1); }
    @media (min-width: 769px) { .cv-saludo { margin: 0 16px 6px; } }`;
  document.head.appendChild(css);
});
