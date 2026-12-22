'use strict';

// CV Chat: lo que la web del foro le pide al chat por su pagina puente (../foroPuente.cliente.js) y no es un mensaje:
// la portada de un tema (../foro.js).

const foro = require('../foro');

module.exports = function register(socket, ctx) {
  const { db } = ctx;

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
};
