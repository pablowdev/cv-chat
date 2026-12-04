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

  // La portada de un tema (el editor grande de la web del foro, por su pagina puente): { tema, url } -> { ok } o { error }.
  // Solo quien escribio el tema (o un admin); una foto subida al chat (/uploads/...). Sin url, se saca.
  socket.on('tema-portada', (data, cb) => {
    const responder = typeof cb === 'function' ? cb : () => {};
    if (!socket.user) return responder({ error: 'sin sesion' });
    try {
      const id = Number(data && data.tema);
      const url = typeof (data && data.url) === 'string' ? data.url.trim() : '';
      const t = Number.isInteger(id) && id > 0
        ? db.prepare('SELECT m.id, m.user_id, m.thread_id, c.is_forum FROM messages m JOIN channels c ON c.id = m.channel_id WHERE m.id = ?').get(id) : null;
      if (!t || !t.is_forum || t.thread_id) return responder({ error: 'Ese tema ya no está.' });
      if (t.user_id !== socket.user.id && !socket.user.isAdmin) return responder({ error: 'Solo quien escribió el tema puede cambiar su portada.' });
      if (url && !foro.portadaValida(url)) return responder({ error: 'Esa foto no sirve de portada.' });
      foro.ponerPortada(db, id, url || null);
      responder({ ok: true });
    } catch (err) {
      console.warn('[foro] portada de un tema:', err.message);
      responder({ error: 'No se pudo poner la portada.' });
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
