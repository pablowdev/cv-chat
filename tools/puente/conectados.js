// Quien tiene CV Chat abierto ahora (los ids de las cuentas con una conexion), para el control de partidas en juego de
// antes de reiniciar (deploy/servidor/haven-vivas.js; el dueño, 17/12/2026: que cuente solo las partidas con algun
// jugador conectado, asi una partida por turnos que nadie esta mirando no frena una subida). Solo desde adentro del
// servidor (127.0.0.1, con docker exec), nunca desde afuera, como anuncio.js.
//
//  GET /puente/interno/conectados   -> { ids: [1, 26, ...] }

let io = null;

function setup(ctx) { io = (ctx && ctx.io) || null; }

const desdeAdentro = (req) => {
  const a = String((req.socket && req.socket.remoteAddress) || '');
  return (a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1') && !req.headers['x-forwarded-for'];
};

function ids() {
  const out = new Set();
  try { for (const s of io.of('/').sockets.values()) if (s.user && s.user.id) out.add(Number(s.user.id)); } catch { /* sin conexiones */ }
  return [...out];
}

async function handle(req, res, p, u, h) {
  if (p !== '/puente/interno/conectados') return false;
  if (!desdeAdentro(req)) return h.json(res, 404, { error: 'No existe.' });
  if (req.method !== 'GET') return h.json(res, 405, { error: 'metodo' });
  if (!io) return h.json(res, 503, { error: 'No disponible.' });
  if (res.setHeader) res.setHeader('Cache-Control', 'no-store');
  return h.json(res, 200, { ids: ids() });
}

module.exports = { setup, handle };
