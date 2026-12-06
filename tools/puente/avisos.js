// Notificaciones (push) de los mensajes que llegan desde Discord.
//
// Haven avisa de lo que se escribe en Haven, pero los mensajes que trae el
// puente no pasan por su codigo de mensajes, asi que nadie se enteraba si lo
// mencionaban desde Discord. Aca, como en Discord, se avisa a quien:
//  - mencionan (@persona, con la cuenta vinculada),
//  - le responden un mensaje suyo,
//  - esta en el canal cuando hay un @everyone o @here.
// Con las mismas reglas que Haven: no a quien tiene la app abierta y enfocada,
// ni a quien silencio el canal, ni a quien escribio. Usa las suscripciones y
// las claves de Haven (web-push ya viene configurado por Haven). La app de Android (desde la 1.1.0) recibe los mismos
// avisos por Firebase (avisos-app.js).

let db, io, log, warn, webpush = null;

function setup(ctx) {
  ({ db, io, log, warn } = ctx);
  try { webpush = require('/app/node_modules/web-push'); } catch { warn('avisos: sin web-push, no hay notificaciones de Discord'); }
  brand();
  try { require('./avisos-app.js').setup({ db, warn }); } catch (err) { warn('avisos: app de Android:', err.message); }
  // La app de la PC (aviso.js) dice cual es su suscripcion: mientras esta conectada (aunque este
  // escondida junto al reloj) ya avisa ella, con su sonido y un cartel de Windows sin sonido, como
  // Discord. Si ademas llegaba la notificacion del servidor, sonaba dos veces lo mismo.
  io.on('connection', (socket) => {
    socket.on('puente-push-propio', (data) => {
      if (!socket.user || !data || typeof data.endpoint !== 'string' || data.endpoint.length > 2000) return;
      try {
        const mio = db.prepare('SELECT 1 FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').get(data.endpoint, socket.user.id);
        socket.puentePushPropio = mio ? data.endpoint : null;
      } catch { /* sin la tabla */ }
    });
  });
}

// Esa suscripcion es de una app de la PC abierta ahora
function avisaLaApp(endpoint) {
  if (!endpoint || !io) return false;
  for (const [, s] of io.sockets.sockets) if (s.connected && s.puentePushPropio === endpoint) return true;
  return false;
}

// Quien tiene la app de Android (desde la 1.1.0) recibe los avisos ahi, por Firebase (avisos-app.js), y nada por el
// navegador. Esas suscripciones son de un celular (en la PC no se guardan: puente.js, push-subscribe), casi siempre del
// mismo, de cuando la app era Chrome por dentro: el mismo aviso llegaba dos veces, uno con el icono de Chrome (el dueño,
// 6/12/2026: "La del icono de chrome no debería llegar, solamente debería llegar la de la app de cv chat")
function conLaAppAndroid(endpoint) {
  if (!endpoint || !db) return false;
  try {
    const s = db.prepare('SELECT user_id FROM push_subscriptions WHERE endpoint = ?').get(endpoint);
    return !!s && require('./avisos-app.js').tieneApp(db, s.user_id);
  } catch { return false; }
}

// Todas las notificaciones (las de Haven tambien: usan este mismo modulo) salen
// con la imagen propia del servidor a la derecha (web/icono-notificacion.png; si
// no hay, el icono de la app) en vez de la "H" de Haven, y en castellano:
// "Fulano en #canal" en vez de "Fulano in #canal".
//
// Y como en Discord, Haven ya no avisa de cada mensaje de un canal: solo de los
// mensajes directos y de los que te mencionan, te responden o tienen @everyone/@here.
const ICON = '/puente/icono-notificacion.png';
function brand() {
  if (!webpush || webpush.__puenteMarca) return;
  const send = webpush.sendNotification.bind(webpush);
  webpush.sendNotification = function (sub, payload, ...rest) {
    try {
      if (sub && avisaLaApp(sub.endpoint)) return Promise.resolve(); // ya aviso la app abierta
      if (sub && conLaAppAndroid(sub.endpoint)) return Promise.resolve(); // le llega por la app de Android
      if (typeof payload === 'string' && payload.startsWith('{')) {
        let p = JSON.parse(payload);
        if (p.__puente) delete p.__puente; // de onInbound: ya viene filtrado
        else if (!wanted(sub, p)) return Promise.resolve();
        p = enCastellano(p);
        if (!p.icon) p.icon = ICON;
        p = alPost(p);
        payload = JSON.stringify(p);
      }
    } catch { /* se manda como venia */ }
    return send(sub, payload, ...rest);
  };
  webpush.__puenteMarca = true;
}

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// Notificacion de Haven: si a quien le llega le corresponde. Ante la duda (sin
// canal o sin saber de quien es la suscripcion) se manda, como hacia Haven.
function wanted(sub, p) {
  if (!p.channelCode || !sub || !sub.endpoint) return true;
  const ps = db.prepare('SELECT user_id FROM push_subscriptions WHERE endpoint = ?').get(sub.endpoint);
  if (!ps) return true;
  return quiere(ps.user_id, p);
}

// Lo mismo por persona (tambien para la app de Android: avisos-app.js)
function quiere(userId, p) {
  if (!p || !p.channelCode) return true;
  const ch = db.prepare('SELECT id, is_dm, is_group FROM channels WHERE code = ?').get(p.channelCode);
  if (!ch || ch.is_dm || ch.is_group) return true;
  const me = db.prepare('SELECT username, display_name FROM users WHERE id = ?').get(userId);
  if (!me) return true;
  // El mensaje entero (Haven corta el texto a 120): el ultimo del canal que empiece igual
  const body = String(p.body || '');
  const start = body.endsWith('...') ? body.slice(0, -3) : body;
  const recent = db.prepare('SELECT content, reply_to FROM messages WHERE channel_id = ? ORDER BY id DESC LIMIT 8').all(ch.id);
  const m = recent.find(r => String(r.content || '').startsWith(start)) || { content: body, reply_to: null };
  const text = String(m.content || '');
  if (/@(everyone|here)\b/i.test(text)) return true;
  for (const n of [me.username, me.display_name]) {
    if (n && new RegExp('@' + escapeRe(n) + '(?![\\p{L}\\p{N}_])', 'iu').test(text)) return true;
  }
  if (m.reply_to) {
    const r = db.prepare('SELECT user_id FROM messages WHERE id = ?').get(m.reply_to);
    if (r && r.user_id === userId) return true;
  }
  return false;
}

// Los avisos en castellano y como un mensajero (el dueño, 6/12/2026, al probar un mensaje directo): "Fulano en #canal"
// en vez de "Fulano in #canal"; un mensaje directo con el nombre de quien escribio solo (salian "Fulano en #DM", porque los
// directos se llaman "DM") y uno de un grupo "Fulano en el grupo"; y los textos fijos que manda el servidor en ingles (un
// directo cifrado decia "Sent a message")
const TEXTOS = [
  [/^Sent a message$/, 'Te mandó un mensaje'],
  [/^🔥 Sent a burn message$/, '🔥 Te mandó un mensaje que se borra al leerlo'],
  [/^🔥 Sent a self-destructing message$/, '🔥 Te mandó un mensaje que se borra solo'],
  [/^Started a thread on your message: /, 'Abrió un hilo en tu mensaje: '],
];
function enCastellano(p) {
  if (!p || typeof p !== 'object') return p;
  const q = { ...p };
  if (typeof q.body === 'string') for (const [re, t] of TEXTOS) q.body = q.body.replace(re, t);
  if (typeof q.title !== 'string') return q;
  const m = /^(.+) in #(.*)$/.exec(q.title);
  if (!m) return q;
  let ch = null;
  try { ch = q.channelCode && db ? db.prepare('SELECT is_dm, is_group FROM channels WHERE code = ?').get(q.channelCode) : null; } catch { ch = null; }
  if (ch && ch.is_dm) q.title = ch.is_group ? `${m[1]} en el grupo` : m[1];
  else q.title = m[2] ? `${m[1]} en #${m[2]}` : m[1];
  return q;
}

// El mensaje de un aviso de Haven: el ultimo del canal que empiece como su texto (Haven lo corta a 120 y a la respuesta
// que abre un hilo le antepone "Started a thread on your message: "), o null
function mensajeDe(chId, body) {
  let t = String(body || '').replace(/^Started a thread on your message: /, '');
  if (t.endsWith('...')) t = t.slice(0, -3);
  if (!t.trim()) return null;
  const recent = db.prepare('SELECT id, content FROM messages WHERE channel_id = ? ORDER BY id DESC LIMIT 8').all(chId);
  return recent.find(r => String(r.content || '').startsWith(t)) || null;
}

// Un aviso de un foro (desde el 5/12/2026, el dueño: "me debería llevar directamente al post que me contestó, no a la
// categoría"): lleva a ese post. Haven solo manda el canal, y tocarlo abria la categoria del foro; ahora tambien va la
// direccion del mensaje (/app?channel=...&message=..., que la pagina abre en la web del foro: cv-foro.js _foroWebIr).
// La app de Android, con channelCode, cambia de canal y no mira la direccion: a ella le va sin channelCode (sinCanal),
// asi abre la direccion (recargando, si estaba abierta). Va despues del filtro (quiere usa channelCode).
function alPost(p, { sinCanal = false } = {}) {
  try {
    if (!p || typeof p.channelCode !== 'string' || !/^[a-f0-9]{8}$/i.test(p.channelCode)) return p;
    const ch = db.prepare('SELECT id, is_forum, is_dm FROM channels WHERE code = ?').get(p.channelCode);
    if (!ch || !ch.is_forum || ch.is_dm) return p;
    // (ya viene con la direccion del post: los avisos del puente, campana.js avisarTema)
    const ya = typeof p.url === 'string' && /^\/app\?channel=([a-f0-9]{8})&message=\d+$/i.exec(p.url);
    if (ya && ya[1] === p.channelCode) { const q = { ...p }; if (sinCanal) delete q.channelCode; return q; }
    const m = mensajeDe(ch.id, p.body);
    if (!m) return p;
    const q = { ...p, url: `/app?channel=${p.channelCode}&message=${m.id}`, tag: p.tag || `haven-${p.channelCode}` };
    if (sinCanal) delete q.channelCode;
    return q;
  } catch {
    return p;
  }
}

function strip(text) {
  return String(text || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '🖼️')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_~`>|]+/g, '')
    .replace(/\s+/g, ' ').trim();
}

// d: { channel: { id, code, name }, content, msg, replyToId, author }
function onInbound(d) {
  if (!webpush || !d || !d.channel) return;
  try {
    const msg = d.msg || {};
    const want = new Set();
    const byDiscord = db.prepare('SELECT haven_user_id FROM puente_vinculos WHERE discord_user_id = ?');
    for (const u of msg.mentions || []) {
      const l = u && byDiscord.get(String(u.id));
      if (l) want.add(l.haven_user_id);
    }
    if (d.replyToId) {
      const p = db.prepare(`SELECT m.user_id, pa.discord_user_id d FROM messages m LEFT JOIN puente_autores pa ON pa.message_id = m.id WHERE m.id = ?`).get(d.replyToId);
      if (p) {
        const l = p.d ? byDiscord.get(String(p.d)) : null;
        if (l) want.add(l.haven_user_id);
        else if (p.user_id && !p.d) want.add(p.user_id);
      }
    }
    if (msg.mention_everyone) {
      for (const r of db.prepare('SELECT user_id FROM channel_members WHERE channel_id = ?').all(d.channel.id)) want.add(r.user_id);
    }
    // Nunca a quien escribio
    if (msg.author) { const me = byDiscord.get(String(msg.author.id)); if (me) want.delete(me.haven_user_id); }
    if (!want.size) return;

    const active = new Set();
    for (const [, s] of io.sockets.sockets) if (s.user && s.hasFocus !== false) active.add(s.user.id);
    let muted = new Set();
    try { muted = new Set(db.prepare('SELECT user_id FROM user_channel_prefs WHERE channel_code = ? AND muted = 1').all(d.channel.code).map(r => r.user_id)); } catch { /* sin la tabla */ }
    const member = db.prepare('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?');

    const body = strip(d.content);
    const datos = {
      title: `${d.author || 'Alguien'} en #${d.channel.name}`,
      body: body.length > 120 ? body.slice(0, 117) + '...' : body || 'Te mencionó',
      channelCode: d.channel.code, tag: `haven-${d.channel.code}`, url: '/app', __puente: 1,
    };
    const payload = JSON.stringify(datos);
    let sent = 0;
    for (const uid of want) {
      if (active.has(uid) || muted.has(uid) || !member.get(d.channel.id, uid)) continue;
      app(uid, datos);
      for (const sub of db.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?').all(uid)) {
        sent++;
        webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 3600 })
          .catch(err => {
            if (err && (err.statusCode === 404 || err.statusCode === 410)) {
              try { db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint); } catch { /* otra vez sera */ }
            }
          });
      }
    }
    if (sent) log(`avisos: ${sent} notificacion${sent === 1 ? '' : 'es'} de un mensaje de Discord en #${d.channel.name}`);
  } catch (err) { warn('avisos:', err.message); }
}

// Un aviso para una persona (las notificaciones del foro, foro-servicio.js): en la app abierta,
// un cartelito (aviso.js, "puente-aviso"); si no la tiene abierta y enfocada, la notificacion push
// (canal: el del aviso, para que la pagina abierta del service worker lo use: un foro va al post de url, alPost)
function avisarUsuario(userId, { title, body, url, tag, canal }) {
  try {
    let enfocada = false;
    for (const [, s] of io.sockets.sockets) {
      if (s.user && s.user.id === userId) { s.emit('puente-aviso', { title, body, url }); if (s.hasFocus !== false) enfocada = true; }
    }
    if (enfocada) return;
    const datos = { title, body: body && body.length > 140 ? body.slice(0, 137) + '...' : (body || ''), tag: tag || 'puente-foro', url: url || '/app', __puente: 1 };
    if (typeof canal === 'string' && /^[a-f0-9]{8}$/i.test(canal)) datos.channelCode = canal;
    app(userId, datos);
    if (!webpush) return;
    const payload = JSON.stringify(datos);
    for (const sub of db.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?').all(userId)) {
      webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 3600 })
        .catch(err => { if (err && (err.statusCode === 404 || err.statusCode === 410)) { try { db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint); } catch { /* */ } } });
    }
  } catch (err) { warn('avisos: avisar:', err.message); }
}

// El mismo aviso en los celulares con la app de Android (avisos-app.js; sin Firebase en el servidor, nada)
function app(userId, datos) {
  try { require('./avisos-app.js').aUsuario(db, userId, datos); } catch (err) { warn('avisos: app de Android:', err.message); }
}

module.exports = { setup, onInbound, avisarUsuario, quiere, alPost, enCastellano };
