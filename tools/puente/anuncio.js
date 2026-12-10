// Anuncios como "CV Chat" (el bot del club): un mensaje en un canal con el nombre y la cara de CV Chat, como los avisos
// de #que-paso, para lo que el dueño pide publicar asi (6/12/2026: "que sea con la cuenta bot de cv chat no la mía").
// Solo desde adentro del servidor (127.0.0.1, con docker exec), nunca desde afuera: lo que llega por Caddy viene de otra
// direccion y con X-Forwarded-For. Las fotos tienen que estar ya en /data/uploads: el contenido las nombra con
// /uploads/<archivo> en su renglon, como cualquier mensaje con fotos.
//
//  POST /puente/interno/anuncio   { canal: 'círculo-vicioso', contenido }   -> { ok, id }
//  POST /puente/interno/anuncio   { id, contenido }    corrige un anuncio de CV Chat ya publicado (en vivo, sin "editado")

const QUIEN = 'CV Chat';
const CARA = '/puente/icono-192.png';
let db = null, io = null, log = () => {}, warn = () => {};

function setup(ctx) {
  ({ db, io, log = () => {}, warn = () => {} } = ctx);
}

const desdeAdentro = (req) => {
  const a = String((req.socket && req.socket.remoteAddress) || '');
  return (a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1') && !req.headers['x-forwarded-for'];
};

async function handle(req, res, p, u, h) {
  if (p !== '/puente/interno/anuncio') return false;
  if (!desdeAdentro(req)) return h.json(res, 404, { error: 'No existe.' });
  if (req.method !== 'POST') return h.json(res, 405, { error: 'metodo' });
  if (!db || !io) return h.json(res, 503, { error: 'No disponible.' });
  const body = (await h.readJson(req, 64 * 1024)) || {};
  const canal = String(body.canal || '').trim().toLowerCase();
  const contenido = String(body.contenido || '').replace(/\r/g, '').trim();
  // Corregir uno ya publicado: solo los de CV Chat
  if (body.id) {
    if (!contenido || contenido.length > 8000) return h.json(res, 400, { error: 'Falta el contenido.' });
    try {
      const m = db.prepare('SELECT m.id, c.code FROM messages m JOIN channels c ON c.id = m.channel_id WHERE m.id = ? AND m.is_webhook = 1 AND m.webhook_username = ?').get(Number(body.id) || 0, QUIEN);
      if (!m) return h.json(res, 404, { error: 'No es un anuncio de CV Chat.' });
      db.prepare('UPDATE messages SET content = ? WHERE id = ?').run(contenido, m.id);
      io.to(`channel:${m.code}`).emit('message-edited', { channelCode: m.code, messageId: m.id, content: contenido, editedAt: null, fromPuente: true });
      log(`anuncio: corregido el mensaje ${m.id}`);
      return h.json(res, 200, { ok: true, id: m.id });
    } catch (err) {
      warn('anuncio:', err.message);
      return h.json(res, 500, { error: 'No se pudo.' });
    }
  }
  if (!canal || !contenido || contenido.length > 8000) return h.json(res, 400, { error: 'Falta el canal o el contenido.' });
  try {
    const id = publicar(canal, contenido);
    if (!id) return h.json(res, 404, { error: 'No está ese canal.' });
    return h.json(res, 200, { ok: true, id });
  } catch (err) {
    warn('anuncio:', err.message);
    return h.json(res, 500, { error: 'No se pudo.' });
  }
}

// Un anuncio como CV Chat desde otro modulo del chat (las Metas del club, el informe del mes): el id del mensaje, o null
// si no esta el canal. Sin @everyone: el contenido va tal cual lo arma quien llama
function publicar(canal, contenido) {
  if (!db || !io) return null;
  canal = String(canal || '').trim().toLowerCase();
  contenido = String(contenido || '').replace(/\r/g, '').trim();
  if (!canal || !contenido || contenido.length > 8000) return null;
  const ch = db.prepare('SELECT id, code FROM channels WHERE LOWER(name) = ? AND is_dm = 0 ORDER BY id LIMIT 1').get(canal);
  if (!ch) return null;
  const r = db.prepare('INSERT INTO messages (channel_id, user_id, content, is_webhook, webhook_username, webhook_avatar) VALUES (?, NULL, ?, 1, ?, ?)')
    .run(ch.id, contenido, QUIEN, CARA);
  const id = Number(r.lastInsertRowid);
  io.to(`channel:${ch.code}`).emit('new-message', { channelCode: ch.code, message: {
    id, content: contenido, created_at: new Date().toISOString(), username: QUIEN, user_id: null, avatar: CARA,
    is_webhook: 1, webhook_username: QUIEN, webhook_avatar: CARA, reactions: [], reply_to: null, replyContext: null, edited_at: null, thread: null } });
  log(`anuncio: como CV Chat en #${canal}, mensaje ${id}`);
  return id;
}

module.exports = { setup, handle, publicar };
