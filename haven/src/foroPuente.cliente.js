// CV Chat: la pagina puente del foro (/foro-puente en el dominio del chat; src/foroWeb.js). La web del foro la abre
// escondida para publicar, responder y dar me gusta con la cuenta de CV Chat: entra con la cookie de la cuenta (como la
// app) y manda todo por la misma conexion que la app, asi pasa por los mismos controles del servidor (permisos, cuentas
// nuevas, filtros, temas cerrados) y llega a todos en vivo. Solo le hace caso al foro (window.__cvForo).
(function () {
  'use strict';
  const FORO = window.__cvForo;
  if (!FORO || window.parent === window) return;
  const L = (es, en) => (document.documentElement.lang === 'en' ? en : es); // (en el idioma del foro: foroWeb.js puenteRouter)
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
      if (typeof window.io !== 'function') { mal(new Error(L('No cargó la conexión del chat.', 'The chat connection didn\'t load.'))); return; }
      const tabId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
      socket = window.io({ auth: { token, tabId }, reconnectionDelay: 1500, reconnectionDelayMax: 10000 });
      let primera = true;
      socket.on('connect', () => {
        // Esta conexion esta escondida: nunca cuenta como "la app a la vista". Haven no le manda avisos al celular a quien
        // tiene una app a la vista (socketHandlers/index.js, activeUserIds) y toda conexion nueva cuenta como a la vista
        // hasta que la pagina dice lo contrario: antes del 5/12/2026, despues de publicar, responder o dar me gusta en el
        // foro, esta conexion seguia abierta (en el foro de la app, aunque se cerrara o la app quedara atras) y bloqueaba
        // todos los avisos de esa persona. En cada conexion (tambien al reconectarse)
        try { socket.emit('visibility-change', { visible: false }); } catch { /* nada */ }
        if (primera) { primera = false; ok(); }
      });
      socket.on('connect_error', (err) => {
        if (!primera) return;
        primera = false; conectado = null;
        try { socket.close(); } catch { /* nada */ }
        mal(new Error(/auth|token|session|unauthori/i.test(String(err && err.message)) ? 'sin sesion' : (err && err.message) || L('No se pudo conectar con el chat.', 'Couldn\'t connect to the chat.')));
      });
      socket.on('disconnect', (motivo) => { if (motivo === 'io server disconnect') avisar({ tipo: 'caido', error: L('El chat cerró la conexión.', 'The chat closed the connection.') }); });
      // Lo que el servidor rechaza llega como 'error-msg'
      socket.on('error-msg', (m) => { for (const f of escuchas.error.slice()) f(m); });
      socket.on('new-message', (d) => { for (const f of escuchas.nuevo.slice()) f(d); });
      socket.on('message-edited', (d) => { for (const f of escuchas.editado.slice()) f(d); });
      // (lo que confirma una moderacion: fijado, desfijado, tema cambiado o borrado)
      for (const evento of ['message-pinned', 'message-unpinned', 'topic-updated', 'message-deleted', 'poll-updated']) socket.on(evento, (d) => { for (const f of escuchas.mod.slice()) f({ evento, datos: d }); });
      setTimeout(() => { if (primera) { primera = false; conectado = null; mal(new Error(L('El chat tardó demasiado en contestar.', 'The chat didn\'t answer in time.'))); } }, 20000);
    });
    return conectado;
  }
  const escuchas = { error: [], nuevo: [], editado: [], mod: [] };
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
    if (!r.ok || !d.url) throw new Error(d.error || L('No se pudo subir la foto.', 'The photo couldn\'t be uploaded.'));
    return d.url;
  }
  // Un video, como lo sube la app (/api/upload-file, con su mismo limite de peso): da su renglon, igual que en el chat. Con
  // XMLHttpRequest, que cuenta cuanto va subido (avance, de 0 a 1). Con foro=1 el servidor le hace la tapa (src/foroVideo.js)
  const VIDEOS = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'video/x-m4v': 'm4v' };
  const peso = (n) => (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
  function subirVideo(f, avance) {
    return new Promise((ok, mal) => {
      let nombre = String(f.nombre || 'video').replace(/[[\]\r\n]+/g, ' ').trim().slice(-100);
      if (!/\.(?:mp4|m4v|mov|webm)$/i.test(nombre)) nombre += '.' + (VIDEOS[f.tipo] || 'mp4');
      const fd = new FormData();
      fd.append('scope', 'channel');
      fd.append('foro', '1');
      fd.append('file', new Blob([f.datos], { type: VIDEOS[f.tipo] ? f.tipo : 'video/mp4' }), nombre);
      const x = new XMLHttpRequest();
      x.open('POST', '/api/upload-file');
      x.setRequestHeader('Authorization', 'Bearer ' + token);
      x.upload.onprogress = (e) => { if (e.lengthComputable) avance(e.loaded / e.total); };
      x.onload = () => {
        let d = {};
        try { d = JSON.parse(x.responseText) || {}; } catch { /* sin datos */ }
        if (x.status === 401) mal(new Error('sin sesion'));
        else if (x.status !== 200 || !d.url) mal(new Error(d.error || L('No se pudo subir el video.', 'The video couldn\'t be uploaded.')));
        else if (!/^video\//.test(d.mimetype || '')) mal(new Error(L('Ese archivo no es un video.', 'That file isn\'t a video.')));
        else ok(`[file:${String(d.originalName || nombre).replace(/[[\]\r\n]+/g, ' ')}](${d.url}|${peso(Number(d.fileSize) || 0)})`);
      };
      x.onerror = () => mal(new Error(L('Se cortó la conexión mientras se subía el video. Probá de nuevo.', 'The connection was lost while the video was uploading. Try again.')));
      x.send(fd);
    });
  }
  // Un video llega ya subido, con su renglon ({ linea }: el foro los sube de a uno, con 'subir')
  const RENGLON_VIDEO = /^\[file:[^\]\n]{1,140}\]\(\/uploads\/[^\s|)]+\|[^)\n]{1,20}\)$/;
  async function contenido(texto, fotos) {
    const lineas = [];
    const t = String(texto || '').replace(/\r\n?/g, '\n').trim();
    if (t) lineas.push(t);
    for (const f of (Array.isArray(fotos) ? fotos : []).slice(0, 10)) {
      if (f && typeof f.linea === 'string' && RENGLON_VIDEO.test(f.linea)) lineas.push(f.linea);
      else if (f && f.datos instanceof ArrayBuffer && f.datos.byteLength) lineas.push(await subir(f));
    }
    return lineas.join('\n');
  }

  // Manda algo y espera la respuesta del servidor: lo que confirma (alNuevo, o .listo()) o un 'error-msg' (con ese
  // mensaje). Devuelve la promesa, con .listo(valor) para darla por buena
  function esperar(ms, alNuevo, tipo = 'nuevo') {
    let listo = () => {};
    const p = new Promise((ok, mal) => {
      let hecho = false;
      const fin = (f, v) => { if (hecho) return; hecho = true; sacarE(); sacarN(); clearTimeout(t); f(v); };
      const sacarE = escuchar('error', (m) => fin(mal, new Error(String(m || L('El servidor no lo aceptó.', 'The server didn\'t accept it.')))));
      const sacarN = alNuevo ? escuchar(tipo, (d) => { const r = alNuevo(d); if (r) fin(ok, r); }) : () => {};
      const t = setTimeout(() => fin(mal, new Error(L('El servidor no contestó.', 'The server didn\'t answer.'))), ms);
      listo = (v) => fin(ok, v);
    });
    p.listo = (v) => listo(v);
    return p;
  }

  // La portada de un tema (el editor grande): una foto ya subida, o '' para sacarla
  function ponerPortada(tema, url) {
    return new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error(L('El servidor no contestó.', 'The server didn\'t answer.'))), 20000);
      socket.emit('tema-portada', { tema, url: url || '' }, (r) => {
        clearTimeout(t);
        if (!r || r.error) mal(new Error((r && r.error) || L('No se pudo poner la portada.', 'The cover couldn\'t be added.'))); else ok(r);
      });
    });
  }

  const ACCIONES = {
    async publicar(m) {
      const canal = String(m.canal || ''), titulo = String(m.titulo || '').trim().slice(0, 120);
      if (!/^[a-f0-9]{8}$/i.test(canal)) throw new Error(L('Elegí la categoría.', 'Choose a category.'));
      if (!titulo) throw new Error(L('Poné un título.', 'Add a title.'));
      const portada = typeof m.portada === 'string' ? m.portada : '';
      const enc = m.encuesta && typeof m.encuesta === 'object' ? m.encuesta : null;
      const cuerpo = await contenido(m.texto, m.fotos);
      if (!cuerpo && !portada && !enc) throw new Error(L('Escribí algo o agregá una foto o un video.', 'Write something, or add a photo or a video.'));
      await conectar();
      // Entrar a la categoria: asi llega la publicacion nueva (y se sabe su numero)
      socket.emit('enter-channel', { code: canal });
      const espera = esperar(30000, (d) => (d && d.channelCode === canal && d.message && Number(d.message.user_id) === Number(yo.id) && !d.message.thread_id ? { tema: d.message.id } : null));
      if (enc) {
        const opts = (Array.isArray(enc.opciones) ? enc.opciones : []).map((x) => String(x || '').trim()).filter(Boolean).slice(0, 10);
        const preg = String(enc.pregunta || titulo).trim().slice(0, 300);
        if (opts.length < 2) throw new Error(L('La encuesta necesita al menos 2 opciones.', 'The poll needs at least 2 options.'));
        socket.emit('create-poll', { title: titulo, body: cuerpo || '', question: preg, options: opts, multiVote: !!enc.multi });
      } else {
        // (un tema con solo la portada lleva el titulo como texto: el chat no publica mensajes vacios)
        socket.emit('send-message', { code: canal, title: titulo, content: cuerpo || titulo });
      }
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
    // Subir una foto (el editor grande: la portada, o una foto en el texto) -> { url }; o un video -> { linea }, su renglon
    async subir(m) {
      const f = Array.isArray(m.fotos) ? m.fotos[0] : null;
      if (!f || !(f.datos instanceof ArrayBuffer) || !f.datos.byteLength) throw new Error(L('No llegó el archivo.', 'The file didn\'t arrive.'));
      if (f.video) return { linea: await subirVideo(f, (parte) => avisar({ id: m.id, tipo: 'avance', parte })) };
      return { url: await subir(f) };
    },
    async responder(m) {
      const tema = Number(m.tema);
      if (!Number.isInteger(tema) || tema <= 0) throw new Error(L('No está ese tema.', 'That topic isn\'t here.'));
      const cuerpo = await contenido(m.texto, m.fotos);
      if (!cuerpo) throw new Error(L('Escribí algo o agregá una foto o un video.', 'Write something, or add a photo or a video.'));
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
    async votarEncuesta(m) {
      const tema = Number(m.tema), opcion = Number(m.opcion), canal = String(m.canal || '');
      if (!Number.isInteger(tema) || tema <= 0 || !Number.isInteger(opcion) || opcion < 0 || !/^[a-f0-9]{8}$/i.test(canal)) throw new Error(L('Encuesta inválida.', 'Invalid poll.'));
      await conectar();
      socket.emit('enter-channel', { code: canal });
      return new Promise((ok, mal) => {
        // (hasta el 9/12/2026 llamaba a una funcion "quitar" que no existe: el voto se hacia pero la respuesta nunca
        // volvia a la pagina; ahora con lo que devuelve escuchar())
        let sacarMod = null, sacarErr = null;
        const fin = () => { clearTimeout(t); if (sacarMod) sacarMod(); if (sacarErr) sacarErr(); };
        const t = setTimeout(() => { fin(); mal(new Error(L('El servidor no contestó.', 'The server didn\'t answer.'))); }, 15000);
        const onErr = (e) => { fin(); mal(new Error(String(e || L('No se pudo votar.', 'The vote didn\'t go through.')))); };
        const onMod = ({ evento, datos }) => {
          if (evento !== 'poll-updated' || !datos || Number(datos.messageId) !== tema) return;
          fin();
          const votos = {}, mios = [];
          for (const [k, arr] of Object.entries(datos.votes || {})) {
            const lista = Array.isArray(arr) ? arr : [];
            votos[k] = lista.length;
            if (lista.some((v) => Number(v.userId || v.user_id) === Number(yo.id))) mios.push(Number(k));
          }
          ok({ votos, total: Number(datos.totalVotes) || 0, mios });
        };
        sacarMod = escuchar('mod', onMod); sacarErr = escuchar('error', onErr);
        socket.emit(m.quitar ? 'unvote-poll' : 'vote-poll', { messageId: tema, optionIndex: opcion });
      });
    },
    async megusta(m) {
      const tema = Number(m.tema), valor = m.valor === 0 ? 0 : 1;
      await conectar();
      return new Promise((ok, mal) => {
        const t = setTimeout(() => mal(new Error(L('El servidor no contestó.', 'The server didn\'t answer.'))), 20000);
        socket.emit('vote-topic', { messageId: tema, value: valor }, (r) => {
          clearTimeout(t);
          if (!r || r.error) mal(new Error((r && r.error) || L('No se pudo.', 'That didn\'t work.')));
          else ok({ likes: r.likes, mine: r.mine });
        });
      });
    },
    // Cambiar un tema o una respuesta propia: el texto (con las fotos que quedan, en su lugar, y las nuevas al final) y,
    // en un tema, el titulo (con sus mismas etiquetas). El servidor confirma con 'message-edited' o dice que no
    async editar(m) {
      const id = Number(m.mensaje), canal = String(m.canal || '');
      if (!Number.isInteger(id) || id <= 0 || !/^[a-f0-9]{8}$/i.test(canal)) throw new Error(L('Ese mensaje ya no está.', 'That message is no longer here.'));
      const titulo = typeof m.titulo === 'string' ? m.titulo.trim().replace(/\s+/g, ' ').slice(0, 120) : null;
      if (titulo !== null && !titulo) throw new Error(L('Poné un título.', 'Add a title.'));
      const cuerpo = await contenido(m.texto, m.fotos);
      if (!cuerpo) throw new Error(L('Escribí algo o dejá una foto o un video.', 'Write something, or leave a photo or a video.'));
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
    // Moderar (los administradores, desde el foro mismo): fijar o desfijar un tema, cerrarlo o abrirlo (con su mismo
    // titulo y etiquetas: set-topic-meta los vuelve a escribir), moverlo a otra categoria (con sus respuestas) y borrar
    // un tema o una respuesta. Cada una espera la confirmacion del servidor o su "no"
    async moderar(m) {
      const id = Number(m.mensaje), canal = String(m.canal || ''), op = String(m.op || '');
      if (!Number.isInteger(id) || id <= 0 || !/^[a-f0-9]{8}$/i.test(canal)) throw new Error(L('Ese tema ya no está.', 'That topic is no longer here.'));
      await conectar();
      // (en la categoria: asi llegan las confirmaciones, y fijar usa la categoria en la que se esta)
      socket.emit('enter-channel', { code: canal });
      await new Promise((r) => setTimeout(r, 400));
      const NO = { 'Message is already pinned': L('Ya estaba fijado.', 'It was already pinned.'), 'Message is not pinned': L('No estaba fijado.', 'It wasn\'t pinned.'), 'Channel has reached the 50-pin limit': L('Esa categoría ya tiene 50 fijados.', 'That category already has 50 pinned topics.'), 'Message not found': L('Ese mensaje ya no está.', 'That message is no longer here.') };
      const decir = (msg) => NO[msg] || (/permission/i.test(String(msg)) ? L('No tenés permiso para eso.', 'You don\'t have permission for that.') : String(msg || L('No se pudo.', 'That didn\'t work.')));
      const confirmado = (evento, ms = 10000) => new Promise((ok, mal) => {
        let fin = null;
        const listo = (fn, v) => { if (fin) return; fin = true; clearTimeout(reloj); quitar(); quitarError(); fn(v); };
        const quitar = escuchar('mod', (d) => { if (d.evento === evento && d.datos && Number(d.datos.messageId) === id) listo(ok, { ok: true }); });
        const quitarError = escuchar('error', (msg) => listo(mal, new Error(decir(msg))));
        const reloj = setTimeout(() => listo(mal, new Error(L('El servidor no contestó.', 'The server didn\'t answer.'))), ms);
      });
      if (op === 'fijar' || op === 'desfijar') {
        const e = confirmado(op === 'fijar' ? 'message-pinned' : 'message-unpinned');
        socket.emit(op === 'fijar' ? 'pin-message' : 'unpin-message', { messageId: id });
        return e;
      }
      if (op === 'cerrar' || op === 'abrir') {
        if (typeof m.titulo !== 'string') throw new Error(L('Falta el título del tema.', 'The topic needs a title.'));
        const etiquetas = Array.isArray(m.etiquetas) ? m.etiquetas.filter((x) => typeof x === 'string').slice(0, 5) : [];
        const e = confirmado('topic-updated');
        socket.emit('set-topic-meta', { messageId: id, title: m.titulo, tags: etiquetas, closed: op === 'cerrar' });
        return e;
      }
      if (op === 'borrar') {
        const e = confirmado('message-deleted');
        socket.emit('delete-message', { messageId: id, channelCode: canal });
        return e;
      }
      if (op === 'mover') {
        const destino = String(m.destino || '');
        if (!/^[a-f0-9]{8}$/i.test(destino) || destino === canal) throw new Error(L('Elegí otra categoría.', 'Choose another category.'));
        return new Promise((ok, mal) => {
          const reloj = setTimeout(() => mal(new Error(L('El servidor no contestó.', 'The server didn\'t answer.'))), 15000);
          socket.emit('move-messages', { messageIds: [id], fromChannel: canal, toChannel: destino }, (r) => {
            clearTimeout(reloj);
            if (!r || r.error) mal(new Error(decir(r && r.error) || L('No se pudo mover.', 'It couldn\'t be moved.'))); else ok({ ok: true, movidos: r.moved, respuestas: r.brought });
          });
        });
      }
      throw new Error(L('No sé hacer eso.', 'I can\'t do that.'));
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
      avisar({ id: m.id, error: (err && err.message) || L('No se pudo.', 'That didn\'t work.') });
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
