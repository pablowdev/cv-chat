// «Pasá a saludar»: el chat, para quien se hizo la cuenta por un juego y todavía no escribió (parte del puente)
//
// El dueño, 25/12/2026: que los que se registran por un juego sepan que existe el chat y pasen a saludar.
//  - Las salas de Cstrike y de Worms le muestran una tarjeta con el botón «Saludar en CV Chat» a quien nunca escribió.
//    Se los dice GET /puente/api/cuenta/yo (`saludar: true`, cuenta.js); apenas escribe, la tarjeta no sale más.
//  - El mail de bienvenida (bienvenida-mail.js) trae el mismo botón y nombra el juego por el que vino cada persona.
//  - El botón va a GET /puente/saludar?j=<juego>, que abre el chat en #cosas con un saludo ya escrito en el cuadro, para
//    mandarlo así o cambiarlo (haven/public/js/modules/cv-saludo.js). No se manda nada solo.
// Cuántas veces se tocó cada botón queda en puente_contadores (clave saludar:<juego>:<sala|mail>).
'use strict';

const CANAL = 'cosas';

// Los juegos, como se nombran al decir para qué se hizo la cuenta: [castellano, inglés]. (La clave es el nombre corto
// del juego en el uso por secciones, uso.js)
const JUEGOS = {
  cs16: ['jugar al Counter-Strike', 'play Counter-Strike'],
  worms: ['jugar al Worms', 'play Worms'],
  truco: ['jugar al Truco', 'play Truco'],
  pool: ['jugar al Pool', 'play Pool'],
  ajedrez: ['jugar al Ajedrez', 'play Chess'],
  elasto: ['jugar a Elastomania', 'play Elastomania'],
  globalsiege: ['jugar a GlobalSiege', 'play GlobalSiege'],
  curveball: ['jugar a Curveball', 'play Curveball'],
  hanzi: ['jugar a Hanzi Quest', 'play Hanzi Quest'],
  shoppa: ['jugar al WORGS', 'play WORGS'],
  worgsnormal: ['jugar al WORGS', 'play WORGS'],
  hotel: ['entrar a CV Hotel', 'visit CV Hotel'],
  bacity: ['entrar a Capa 2', 'visit Capa 2'],
};
// Las páginas propias de los juegos: el comienzo de su dirección
const PAGINAS = { cs: 'cs16', worms: 'worms', hotel: 'hotel', capa2: 'bacity' };

let db = null, warn = () => {};
let avisado = false;

function setup(ctx) {
  ({ db, warn } = ctx);
}

const esJuego = (id) => Object.prototype.hasOwnProperty.call(JUEGOS, String(id || ''));
const juego = (id) => (esJuego(id) ? String(id) : '');

// ── ¿Escribió alguna vez? ──
// (nunca se busca en los mensajes por persona, que no tiene índice y son muchísimos: sale del resumen por persona de
// panel-estadisticas.js, que se pone al día cada 5 minutos, y lo de recién, de los mensajes que todavía no sumó. Los
// privados no cuentan)
// true, false o null si no se sabe (el resumen todavía no se armó, o falló)
function yaEscribio(uid) {
  const id = Number(uid);
  if (!db || !(id > 0)) return null;
  try {
    if (db.prepare('SELECT 1 FROM puente_est_u WHERE user_id = ? LIMIT 1').get(id)) return true;
    const hasta = (db.prepare("SELECT valor FROM puente_est_estado WHERE clave = 'ultimo_u'").get() || {}).valor;
    if (!(hasta > 0)) return null;
    return !!db.prepare(`SELECT 1 FROM messages m JOIN channels c ON c.id = m.channel_id
                        WHERE m.id > ? AND m.user_id = ? AND c.is_dm = 0 AND IFNULL(m.is_webhook, 0) = 0 LIMIT 1`).get(hasta, id);
  } catch (err) {
    if (!avisado) { avisado = true; warn('saludar:', err.message); }
    return null;
  }
}

// ¿Se le ofrece pasar a saludar? A las cuentas con el email confirmado (sin eso no pueden escribir) que nunca escribieron
function leToca(uid) {
  const id = Number(uid);
  if (!db || !(id > 0)) return false;
  try {
    const u = db.prepare('SELECT IFNULL(is_guest, 0) invitado, IFNULL(is_bot, 0) bot FROM users WHERE id = ?').get(id);
    if (!u || u.invitado || u.bot || require('./confirmados.js').falta(id)) return false;
    return yaEscribio(id) === false;
  } catch (err) {
    if (!avisado) { avisado = true; warn('saludar:', err.message); }
    return false;
  }
}

// ── Por qué juego vino ──
// La página propia de un juego donde se hizo la cuenta; si se registró en otra parte, el juego que más jugó; si no, ''
function juegoDe(uid) {
  const id = Number(uid);
  if (!db || !(id > 0)) return '';
  try {
    const o = db.prepare('SELECT aterrizaje FROM puente_origenes WHERE user_id = ?').get(id);
    const pagina = PAGINAS[String((o && o.aterrizaje) || '').split('.')[0].toLowerCase()];
    if (pagina) return pagina;
  } catch { /* sin origenes.js */ }
  try {
    const filas = db.prepare("SELECT seccion, SUM(seg) s FROM puente_uso WHERE user_id = ? AND seccion LIKE 'j:%' GROUP BY seccion ORDER BY s DESC").all(id);
    for (const f of filas) { const j = juego(f.seccion.slice(2)); if (j) return j; }
  } catch { /* sin uso.js */ }
  return '';
}

// «jugar al Counter-Strike», en el idioma de la persona; '' si no hay juego
const paraQue = (id, en) => (esJuego(id) ? JUEGOS[id][en ? 1 : 0] : '');

// La dirección del botón. de: 'sala' (la página del juego) o 'mail'
const enlace = (base, id, de) => `${base}/puente/saludar?j=${juego(id) || 'cv'}${de === 'mail' ? '&de=mail' : ''}`;

// ── GET /puente/saludar?j=<juego> ──
function contar(id, de) {
  try {
    db.prepare('INSERT INTO puente_contadores (dia, clave, n) VALUES (?, ?, 1) ON CONFLICT(dia, clave) DO UPDATE SET n = n + 1')
      .run(new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10), `saludar:${id || 'cv'}:${de}`);
  } catch { /* sin medidas.js: el botón anda igual */ }
}
function handle(req, res, p, u) {
  if (p !== '/puente/saludar' || (req.method !== 'GET' && req.method !== 'HEAD')) return false;
  const id = juego(u.searchParams.get('j'));
  let ch = null;
  try { ch = require('./juegos-aviso.js').canalPorNombre(db, CANAL); } catch (err) { warn('saludar:', err.message); }
  if (req.method === 'GET') contar(id, u.searchParams.get('de') === 'mail' ? 'mail' : 'sala');
  res.writeHead(303, { Location: '/app' + (ch ? `?channel=${ch.code}&saludo=${id || 'cv'}` : ''), 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin' });
  res.end();
  return true;
}

module.exports = { setup, handle, leToca, yaEscribio, juegoDe, paraQue, enlace, _test: { JUEGOS, PAGINAS } };
