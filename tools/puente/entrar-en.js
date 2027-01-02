// El camino para entrar a CV Chat, en ingles para quien no lee castellano (pedidos del dueño, 22/12/2026 y 1/1/2027):
// la pantalla de entrar y crear la cuenta (haven/public/index.html), la vuelta de Discord (/puente/entrar), "¿Olvidaste
// tu contraseña?" (/puente/olvide) y los errores que el servidor le muestra a la persona en esos pasos.
//
// - Quien eligio un idioma (la galleta cv_lang de todo el club) ve ese. Sin elegir: ingles si el primer idioma del
//   navegador es ingles; castellano, si es castellano (o catalan, gallego o vasco); y con otro (aleman, portugues...), segun
//   se hable castellano o no en su pais, como en el foro. En el navegador, la barra (web/barra.js, __cvLang) e i18n.js
//   (haven/public/js, _detect) siguen el idioma con que salio la pagina, asi no cambia mientras carga.
// - Las paginas salen del servidor ya en ingles: cambia el texto de cada etiqueta, ni los ids ni la estructura.
// - Los mensajes de error se escriben en castellano, como siempre, en cada modulo (dospasos.js, clave.js, email.js,
//   identidad.js y vincular.js). Con la pantalla en ingles, las paginas piden con ?en=1 (web/login.js, codigo.js,
//   entrar.js, olvide.js y email.js) y el error sale traducido con la tabla de aca abajo. Un mensaje nuevo en esas rutas
//   va tambien en la tabla: lo revisa pruebas/entrar-en.test.mjs.

const fs = require('fs');
const idioma = require('./idioma.js');

function quiere(req) {
  const elegido = idioma.leerCookie(req);
  if (elegido) return elegido === 'en';
  const acepta = String((req && req.headers && req.headers['accept-language']) || ''), primero = idioma.normalizar(acepta.split(',')[0].split(';')[0]);
  if (primero) return primero === 'en';
  return require('./traducciones.js').segunElPais(req) === 'en';
}

// ── Las paginas ──
const lang = (html) => html.replace(/(<html\b[^>]*\s)lang="es"/i, (_m, antes) => antes + 'lang="en"');
const texto = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const atributo = (s) => texto(s).replace(/"/g, '&quot;');

// Los textos en ingles del chat (los mismos que despues pone i18n.js), leidos de nuevo solo si cambio el archivo
const TEXTOS = '/app/public/locales/en.json';
let leidos = null; // { mtime, textos }
function textosEn() {
  const mtime = fs.statSync(TEXTOS).mtimeMs;
  if (!leidos || leidos.mtime !== mtime) leidos = { mtime, textos: JSON.parse(fs.readFileSync(TEXTOS, 'utf8')) };
  return leidos.textos;
}

// La pantalla de entrar (index.html): cada etiqueta con data-i18n, data-i18n-html o data-i18n-placeholder
function pagina(html, textos = textosEn()) {
  const de = (clave) => {
    const v = clave.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : null), textos);
    return typeof v === 'string' ? v : null;
  };
  return lang(html)
    .replace(/(<([a-z][a-z0-9]*)\b[^>]*\sdata-i18n="([\w.-]+)"[^>]*>)[^<]*(?=<\/\2>)/gi,
      (todo, abre, _tag, clave) => { const v = de(clave); return v === null ? todo : abre + texto(v); })
    .replace(/(<([a-z][a-z0-9]*)\b[^>]*\sdata-i18n-html="([\w.-]+)"[^>]*>)[\s\S]*?(?=<\/\2>)/gi,
      (todo, abre, _tag, clave) => { const v = de(clave); return v === null ? todo : abre + v; })
    .replace(/<[a-z][a-z0-9]*\b[^>]*\sdata-i18n-placeholder="([\w.-]+)"[^>]*>/gi, (todo, clave) => {
      const v = de(clave);
      return v === null ? todo : todo.replace(/(\splaceholder=")[^"]*/i, (_m, antes) => antes + atributo(v));
    });
}

// Las del puente (web/entrar.html y olvide.html): cada etiqueta trae su texto en ingles en data-en
function paginaPropia(html) {
  return lang(html).replace(/(<([a-z][a-z0-9]*)\b[^>]*\sdata-en="([^"]*)"[^>]*>)[^<]*(?=<\/\2>)/gi, (_m, abre, _tag, en) => abre + en);
}

// ── Los errores ──
const RUTAS = /^\/puente\/api\/(auth\/codigo|email|entrar|foro\/habilitar)(\/|$)/;
const EN = {
  // El codigo por mail y el de la app de codigos (dospasos.js)
  'Ahora no se puede revisar el código de la app. Entrá con tu usuario y contraseña.': "The app code can't be checked right now. Sign in with your username and password.",
  'Demasiados códigos equivocados. Esperá unos minutos y volvé a iniciar sesión.': 'Too many wrong codes. Wait a few minutes and sign in again.',
  'Demasiados intentos: volvé a iniciar sesión.': 'Too many attempts: sign in again.',
  'Demasiados intentos: volvé a iniciar sesión en un rato.': 'Too many attempts: sign in again in a while.',
  'Se venció el paso: volvé a iniciar sesión.': 'This step expired: sign in again.',
  'Ese código no es. Poné el que muestra ahora la app.': "That's not the code. Enter the one the app shows now.",
  'Ese código no es. Revisá el último mail que te llegó.': "That's not the code. Check the latest email you got.",
  'Este paso es con el código de tu app.': 'This step needs the code from your app.',
  'Poné tu email primero.': 'Enter your email first.',
  'Ya te mandamos varios códigos: revisá tu correo (y la carpeta de spam), o volvé a iniciar sesión en un rato.': "We've already sent you several codes: check your email (and the spam folder), or sign in again in a while.",
  'No se pudo mandar el mail. Probá de nuevo en un momento.': "We couldn't send the email. Try again in a moment.",
  'No se pudo mandar el mail. Revisá el email y probá de nuevo.': "We couldn't send the email. Check the address and try again.",
  'Para entrar con un código, la cuenta necesita un email confirmado.': 'To sign in with a code, the account needs a confirmed email.',
  'El código va al email confirmado de tu cuenta. Si ya no tenés acceso a ese email, escribinos a pablowdev@gmail.com.': "The code goes to your account's confirmed email. If you can't use that email any more, write to us at pablowdev@gmail.com.",
  'Ese email no parece válido.': "That email doesn't look valid.",
  'Ese email ya es de otra cuenta.': 'That email already belongs to another account.',
  'Algo falló. Probá de nuevo en un momento.': 'Something went wrong. Try again in a moment.',
  // Entrar con un codigo por mail y habilitar la cuenta del foro viejo (clave.js)
  'Escribí tu usuario o tu mail.': 'Enter your username or email.',
  'Entrar con un código no está disponible ahora. Entrá con tu usuario y contraseña.': "Signing in with a code isn't available right now. Sign in with your username and password.",
  'Pediste varios códigos seguidos. Esperá un rato y probá de nuevo.': 'You asked for several codes in a row. Wait a while and try again.',
  'Esa cuenta del foro ya está habilitada: entrá con tu usuario de CV Chat.': 'That forum account is already active: sign in with your CV Chat username.',
  'Se venció el paso: volvé a pedir el código.': 'This step expired: ask for the code again.',
  'Tenés que aceptar las condiciones y confirmar que tenés 18 años o más.': "You need to accept the terms and confirm that you're 18 or older.",
  'Ese mail ya está en otra cuenta de CV Chat: entrá con esa y sumá tu cuenta del foro desde Mi cuenta.': 'That email is already on another CV Chat account: sign in with that one and add your forum account from My account.',
  // El email de la cuenta y la contraseña nueva (email.js; los de las paginas de confirmar ya estan ahi, en traducir)
  'Poné tu email: sirve para recuperar la contraseña si la olvidás.': 'Enter your email: it lets you recover your password if you forget it.',
  'Ese email ya está en uso en otra cuenta.': 'That email is already in use on another account.',
  'Mandamos varios mails seguidos. Probá de nuevo en un rato.': "We've sent several emails in a row. Try again in a while.",
  'No pudimos mandar el mail. Probá de nuevo en un rato.': "We couldn't send the email. Try again in a while.",
  'El código venció. Tocá "Mandar otro código".': 'The code expired. Tap "Send another code".',
  'Demasiados intentos. Tocá "Mandar otro código".': 'Too many attempts. Tap "Send another code".',
  'Ese email ya está confirmado en otra cuenta. Poné otro.': 'That email is already confirmed on another account. Enter another one.',
  'Todavía no agregaste un email.': "You haven't added an email yet.",
  'Pediste varios enlaces seguidos. Probá de nuevo en un rato.': 'You asked for several links in a row. Try again in a while.',
  'Esta cuenta no se puede recuperar por email.': "This account can't be recovered by email.",
  // Los nombres (vincular.js, usernameProblem, e identidad.js)
  'El nombre de usuario tiene que tener entre 3 y 20 caracteres.': 'The username must be between 3 and 20 characters.',
  'El nombre de usuario solo puede tener letras, números y "_".': 'The username can only have letters, numbers and "_".',
  'Ese nombre de usuario ya existe: elegí otro.': 'That username is taken: choose another one.',
  'Ese nombre es de otra persona de la comunidad. Si es tuyo, vinculá tu Discord para usarlo.': "That name belongs to someone else in the community. If it's yours, link your Discord to use it.",
  'Ese nombre es de alguien del foro de Círculo Vicioso. Si es tuyo, entrá con tu mail del foro ("Entrar con el foro") y habilitá tu cuenta.': 'That name belongs to someone from the Círculo Vicioso forum. If it\'s yours, sign in with your forum email ("Sign in with the forum") and activate your account.',
  // Entrar y crear la cuenta con Discord, y crear la cuenta (vincular.js)
  'Solicitud inválida.': 'Invalid request.',
  'Discord no está configurado en el servidor.': "Discord isn't set up on the server.",
  'Entrar con Discord todavía no está configurado en el servidor.': "Signing in with Discord isn't set up on the server yet.",
  'El paso caducó. Volvé a tocar "Entrar con Discord".': 'This step expired. Tap "Sign in with Discord" again.',
  'Habilitar la cuenta no está disponible ahora. Probá en un rato.': "Activating the account isn't available right now. Try again in a while.",
  'Ese Discord ya tiene una cuenta. Volvé a tocar "Entrar con Discord".': 'That Discord already has an account. Tap "Sign in with Discord" again.',
  'No encontramos una cuenta con el mail de este Discord.': "We couldn't find an account with this Discord's email.",
  'Hubo demasiados intentos. Esperá un rato y probá de nuevo.': 'Too many attempts. Wait a while and try again.',
  'El registro de cuentas nuevas está cerrado ahora. Pedile ayuda a un administrador.': 'New sign-ups are closed right now. Ask an administrator for help.',
  'No se pudo crear la cuenta. Probá de nuevo en un momento.': "The account couldn't be created. Try again in a moment.",
};
// (con el nombre de la app adentro: vincular.js, MSG_CON_HISTORIAL)
const HISTORIAL = /^El historial de ese Discord ya está en una cuenta de (.+?)\. Entrá con esa cuenta/;

function traducir(mensaje) {
  if (typeof mensaje !== 'string') return mensaje;
  if (EN[mensaje]) return EN[mensaje];
  const h = HISTORIAL.exec(mensaje);
  if (h) return `That Discord's history is already in a ${h[1]} account. Sign in with that account (with your username and password, or with an email code) and, if you want, link Discord again from "My account".`;
  return require('./email.js').traducir(mensaje, true);
}
// La funcion que contesta (json, de vincular.js), con el error en ingles
const conIngles = (json) => (res, status, obj) => json(res, status, obj && typeof obj.error === 'string' ? { ...obj, error: traducir(obj.error) } : obj);

module.exports = { quiere, pagina, paginaPropia, RUTAS, traducir, conIngles };
