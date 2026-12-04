// CV Chat: la pagina puente del foro (/foro-puente en el dominio del chat; src/foroWeb.js). La web del foro la abre
// escondida para publicar, responder y dar me gusta con la cuenta de CV Chat: entra con la cookie de la cuenta (como la
// app) y manda todo por la misma conexion que la app, asi pasa por los mismos controles del servidor (permisos, cuentas
// nuevas, filtros, temas cerrados) y llega a todos en vivo. Solo le hace caso al foro (window.__cvForo).
(function () {
  'use strict';
  const FORO = window.__cvForo;
  if (!FORO || window.parent === window) return;
  const avisar = (m) => { try { window.parent.postMessage(Object.assign({ cvForo: 1 }, m), FORO); } catch { /* nada */ } };
  let token = null, yo = null, socket = null, conectado = null;

  async function sesion() {
    const r = await fetch('/puente/api/cuenta/token', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (!r.ok) return null;
    const d = await r.json().catch(() => null);
    return d && d.token && d.user ? d : null;
  }

  // La conexion, como la de la app (con su propia pestaña)
  function conectar() {
    if (conectado) return conectado;
    conectado = new Promise((ok, mal) => {
      if (typeof window.io !== 'function') { mal(new Error('No cargó la conexión del chat.')); return; }
      const tabId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
      socket = window.io({ auth: { token, tabId }, reconnectionDelay: 1500, reconnectionDelayMax: 10000 });
      let primera = true;
      socket.on('connect', () => { if (primera) { primera = false; ok(); } });
      socket.on('connect_error', (err) => {
        if (!primera) return;
        primera = false; conectado = null;
        try { socket.close(); } catch { /* nada */ }
        mal(new Error(/auth|token|session|unauthori/i.test(String(err && err.message)) ? 'sin sesion' : (err && err.message) || 'No se pudo conectar con el chat.'));
      });
      socket.on('disconnect', (motivo) => { if (motivo === 'io server disconnect') avisar({ tipo: 'caido', error: 'El chat cerró la conexión.' }); });
      // Lo que el servidor rechaza llega como 'error-msg'
      socket.on('error-msg', (m) => { for (const f of escuchas.error.slice()) f(m); });
      socket.on('new-message', (d) => { for (const f of escuchas.nuevo.slice()) f(d); });
      socket.on('message-edited', (d) => { for (const f of escuchas.editado.slice()) f(d); });
      setTimeout(() => { if (primera) { primera = false; conectado = null; mal(new Error('El chat tardó demasiado en contestar.')); } }, 20000);
    });
    return conectado;
  }
  const escuchas = { error: [], nuevo: [], editado: [] };
  function escuchar(tipo, fn) { escuchas[tipo].push(fn); return () => { const i = escuchas[tipo].indexOf(fn); if (i >= 0) escuchas[tipo].splice(i, 1); }; }

  // Las fotos, como las sube la app (/api/upload con la sesion). Llegan leidas: { nombre, tipo, datos (bytes) }
  async function subir(f) {
    const blob = new Blob([f.datos], { type: /^image\/(jpeg|png|gif|webp)$/.test(f.tipo) ? f.tipo : 'image/jpeg' });
    const fd = new FormData();
    fd.append('scope', 'channel');
    fd.append('image', blob, String(f.nombre || 'foto').slice(0, 100));
    const r = await fetch('/api/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: fd });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error('sin sesion');
    if (!r.ok || !d.url) throw new Error(d.error || 'No se pudo subir la foto.');
    return d.url;
  }
  async function contenido(texto, fotos) {
    const lineas = [];
    const t = String(texto || '').replace(/\r\n?/g, '\n').trim();
    if (t) lineas.push(t);
    for (const f of (Array.isArray(fotos) ? fotos : []).slice(0, 10)) if (f && f.datos instanceof ArrayBuffer && f.datos.byteLength) lineas.push(await subir(f));
    return lineas.join('\n');
  }

  // Manda algo y espera la respuesta del servidor: lo que confirma (alNuevo, o .listo()) o un 'error-msg' (con ese
  // mensaje). Devuelve la promesa, con .listo(valor) para darla por buena
  function esperar(ms, alNuevo, tipo = 'nuevo') {
    let listo = () => {};
    const p = new Promise((ok, mal) => {
      let hecho = false;
      const fin = (f, v) => { if (hecho) return; hecho = true; sacarE(); sacarN(); clearTimeout(t); f(v); };
      const sacarE = escuchar('error', (m) => fin(mal, new Error(String(m || 'El servidor no lo aceptó.'))));
      const sacarN = alNuevo ? escuchar(tipo, (d) => { const r = alNuevo(d); if (r) fin(ok, r); }) : () => {};
      const t = setTimeout(() => fin(mal, new Error('El servidor no contestó.')), ms);
      listo = (v) => fin(ok, v);
    });
    p.listo = (v) => listo(v);
    return p;
  }

  // La portada de un tema (el editor grande): una foto ya subida, o '' para sacarla
  function ponerPortada(tema, url) {
    return new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('El servidor no contestó.')), 20000);
      socket.emit('tema-portada', { tema, url: url || '' }, (r) => {
        clearTimeout(t);
        if (!r || r.error) mal(new Error((r && r.error) || 'No se pudo poner la portada.')); else ok(r);
      });
    });
  }

  const ACCIONES = {
    async publicar(m) {
      const canal = String(m.canal || ''), titulo = String(m.titulo || '').trim().slice(0, 120);
      if (!/^[a-f0-9]{8}$/i.test(canal)) throw new Error('Elegí la categoría.');
      if (!titulo) throw new Error('Poné un título.');
      const portada = typeof m.portada === 'string' ? m.portada : '';
      const cuerpo = await contenido(m.texto, m.fotos);
      if (!cuerpo && !portada) throw new Error('Escribí algo o agregá una foto.');
      await conectar();
      // Entrar a la categoria: asi llega la publicacion nueva (y se sabe su numero)
      socket.emit('enter-channel', { code: canal });
      const espera = esperar(30000, (d) => (d && d.channelCode === canal && d.message && Number(d.message.user_id) === Number(yo.id) && !d.message.thread_id ? { tema: d.message.id } : null));
      // (un tema con solo la portada lleva el titulo como texto: el chat no publica mensajes vacios)
      socket.emit('send-message', { code: canal, title: titulo, content: cuerpo || titulo });
      const r = await espera;
      if (portada) { try { await ponerPortada(r.tema, portada); } catch (err) { r.avisoPortada = err.message; } }
      return r;
    },
    // La vista previa de un enlace (los editores del foro la piden mientras se escribe): el chat la busca y la guarda
    // (/api/link-preview, como en la app), y la web del foro la muestra (su /vista). -> { ok }
    async vista(m) {
      const u = typeof m.url === 'string' ? m.url.trim() : '';
      if (!/^https?:\/\/[^\s<>"'`]+$/i.test(u) || u.length > 2000) throw new Error('Ese enlace no sirve.');
      const r = await fetch('/api/link-preview?url=' + encodeURIComponent(u), { headers: { Authorization: 'Bearer ' + token } });
      if (r.status === 401) throw new Error('sin sesion');
      return { ok: r.ok };
    },
    // Subir una foto (el editor grande: la portada, o una foto en el texto) -> { url }
    async subir(m) {
      const f = Array.isArray(m.fotos) ? m.fotos[0] : null;
      if (!f || !(f.datos instanceof ArrayBuffer) || !f.datos.byteLength) throw new Error('No llegó la foto.');
      return { url: await subir(f) };
    },
    async responder(m) {
      const tema = Number(m.tema);
      if (!Number.isInteger(tema) || tema <= 0) throw new Error('No está ese tema.');
      const cuerpo = await contenido(m.texto, m.fotos);
      if (!cuerpo) throw new Error('Escribí algo o agregá una foto.');
      await conectar();
      const datos = { parentId: tema, content: cuerpo };
      if (Number.isInteger(m.respondeA) && m.respondeA > 0) datos.replyTo = m.respondeA;
      const espera = esperar(30000);
      socket.emit('send-thread-message', datos, (r) => {
        if (r && r.success) espera.listo({ ok: true });
        else if (r && r.error) for (const f of escuchas.error.slice()) f(r.error);
      });
      return espera;
    },
    async megusta(m) {
      const tema = Number(m.tema), valor = m.valor === 0 ? 0 : 1;
      await conectar();
      return new Promise((ok, mal) => {
        const t = setTimeout(() => mal(new Error('El servidor no contestó.')), 20000);
        socket.emit('vote-topic', { messageId: tema, value: valor }, (r) => {
          clearTimeout(t);
          if (!r || r.error) mal(new Error((r && r.error) || 'No se pudo.'));
          else ok({ likes: r.likes, mine: r.mine });
        });
      });
    },
    // Cambiar un tema o una respuesta propia: el texto (con las fotos que quedan, en su lugar, y las nuevas al final) y,
    // en un tema, el titulo (con sus mismas etiquetas). El servidor confirma con 'message-edited' o dice que no
    async editar(m) {
      const id = Number(m.mensaje), canal = String(m.canal || '');
      if (!Number.isInteger(id) || id <= 0 || !/^[a-f0-9]{8}$/i.test(canal)) throw new Error('Ese mensaje ya no está.');
      const titulo = typeof m.titulo === 'string' ? m.titulo.trim().replace(/\s+/g, ' ').slice(0, 120) : null;
      if (titulo !== null && !titulo) throw new Error('Poné un título.');
      const cuerpo = await contenido(m.texto, m.fotos);
      if (!cuerpo) throw new Error('Escribí algo o dejá una foto.');
      await conectar();
      // Entrar a la categoria: asi llega la confirmacion
      socket.emit('enter-channel', { code: canal });
      const espera = esperar(30000, (d) => (d && Number(d.messageId) === id ? { ok: true } : null), 'editado');
      if (titulo !== null) socket.emit('set-topic-meta', { messageId: id, title: titulo, tags: Array.isArray(m.etiquetas) ? m.etiquetas.filter((x) => typeof x === 'string').slice(0, 5) : [] });
      socket.emit('edit-message', { messageId: id, content: cuerpo, channelCode: canal });
      const r = await espera;
      // (la portada, si se edito un tema en el editor grande)
      if (typeof m.portada === 'string') await ponerPortada(id, m.portada);
      return r;
    },
    async reaccion(m) {
      const id = Number(m.mensaje), emoji = typeof m.emoji === 'string' ? m.emoji : '👍';
      await conectar();
      // add-reaction no contesta: si el servidor no la acepta, manda un 'error-msg' enseguida
      const espera = esperar(1500).catch((err) => { if (/no contestó/.test(err.message)) return { ok: true }; throw err; });
      socket.emit(m.quitar ? 'remove-reaction' : 'add-reaction', { messageId: id, emoji });
      return espera;
    },
  };

  window.addEventListener('message', async (e) => {
    if (e.origin !== FORO || e.source !== window.parent) return;
    const m = e.data;
    if (!m || !m.cvForo || !m.id || !Object.prototype.hasOwnProperty.call(ACCIONES, m.tipo)) return;
    try {
      if (!token) throw new Error('sin sesion');
      const r = await ACCIONES[m.tipo](m);
      avisar(Object.assign({ id: m.id }, r || { ok: true }));
    } catch (err) {
      avisar({ id: m.id, error: (err && err.message) || 'No se pudo.' });
    }
  });

  async function empezar() {
    try {
      const s = await sesion();
      if (!s) { avisar({ tipo: 'listo', sesion: false }); return; }
      token = s.token; yo = s.user;
      avisar({ tipo: 'listo', sesion: true, yo: { id: yo.id, usuario: yo.username, nombre: yo.displayName } });
      conectar().catch(() => { /* se reintenta al publicar */ });
    } catch { avisar({ tipo: 'listo', sesion: false }); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', empezar); else empezar();
})();
