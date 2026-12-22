// Quien abre el chat (/app) sin la sesion del club, por ejemplo tocando en X el enlace de un mensaje o la primera vez en
// la app de Android: dos scripts al principio de la pagina lo mandan derecho a la pantalla de entrar (web/origen.js, que
// anota de donde llego, y web/afuera.js, que guarda a donde iba).
//
// Hasta el 22/12/2026 lo mandaba el chat mismo (haven/public/js/app.js) despues de bajarse entero: mas de 200 archivos,
// unos 10 segundos en un celular con internet floja, y quien se cansaba antes no quedaba ni contado como visita.
//
// Solo si el pedido no trae la cookie de la cuenta (cv_cuenta, cuenta.js): a quien ya es del club no se le agrega nada. Van
// antes que las hojas de estilo, que si no los harian esperar. La ventanita de mensajes (?ventana=1) no es una visita.

const SCRIPTS = '<script src="/puente/origen.js"></script><script src="/puente/afuera.js"></script>';
const conCuenta = (req) => /(?:^|;\s*)cv_cuenta=[A-Za-z0-9_-]{20,100}/.test(String((req && req.headers && req.headers.cookie) || ''));

function pagina(req, html) {
  if (conCuenta(req) || /[?&]ventana=1(?:&|$)/.test(String((req && req.url) || ''))) return html;
  return html.replace(/<meta charset="[^"]*">/i, (m) => m + SCRIPTS);
}

module.exports = { pagina, SCRIPTS };
