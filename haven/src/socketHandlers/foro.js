'use strict';

// CV Chat: lo que pide la seccion del foro en la app (public/js/modules/cv-foro.js): la portada (los foros que ve
// esta persona, con sus numeros, y los ultimos temas) y adonde lleva un mensaje del foro o algo del foro viejo
// (../foro.js).

const foro = require('../foro');

module.exports = function register(socket, ctx) {
  const { db } = ctx;

  // Como el punto de los foros (forumUnread.js): miembro del canal y que su rol lo deje pasar. Un error, no.
  const puede = (ch) => {
    if (!socket.user) return false;
    if (socket.user.isAdmin) return true;
    try {
      if (!db.prepare('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?').get(ch.id, socket.user.id)) return false;
      return !!ctx.roleGateAllows(socket.user.id, ch);
    } catch (err) {
      console.warn('[foro] acceso:', err.message);
      return false;
    }
  };

  // { canales: [codigos de los foros que tiene en su lista] } -> { foros, recientes }
  socket.on('foro-portada', (data, cb) => {
    if (typeof cb !== 'function' || !socket.user) return;
    try {
      const codigos = Array.isArray(data && data.canales) ? [...new Set(data.canales.filter((c) => typeof c === 'string' && c.length <= 64))].slice(0, 100) : [];
      if (!codigos.length) return cb({ foros: [], recientes: [] });
      const filas = db.prepare(`SELECT id, code, name, topic, position, role_gate FROM channels WHERE is_forum = 1 AND is_dm = 0 AND code IN (${codigos.map(() => '?').join(',')})`).all(...codigos);
      cb(foro.portada(db, filas.filter(puede)));
    } catch (err) {
      console.warn('[foro] portada:', err.message);
      cb({ error: 'No se pudo cargar el foro.' });
    }
  });

  // { mensaje: id } (de aca), { nodo: 123 } o { foro: 'gordoteca' } (de una direccion del foro viejo)
  //   -> { canal, tema, respuesta } o null (tampoco si no puede ver ese foro)
  socket.on('foro-donde', (data, cb) => {
    if (typeof cb !== 'function' || !socket.user) return;
    try {
      const r = foro.donde(db, { mensaje: data && data.mensaje, nodo: data && data.nodo, foro: data && data.foro });
      if (!r) return cb(null);
      const ch = db.prepare('SELECT id, code, role_gate FROM channels WHERE id = ?').get(r.canalId);
      cb(ch && puede(ch) ? { canal: r.canal, tema: r.tema, respuesta: r.respuesta } : null);
    } catch (err) {
      console.warn('[foro] donde:', err.message);
      cb(null);
    }
  });
};
