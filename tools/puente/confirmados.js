// Sin el email confirmado, una cuenta puede lo mismo que un invitado (parte del puente)
//
// Regla del dueño (25/12/2026): lo que es solo para usuarios registrados es para cuentas con el email confirmado. Hasta
// ese dia el servidor lo miraba solo al escribir en los canales, al publicar en el Marketplace y al intercambiar en CV
// Hotel. Lo demas lo frenaba nada mas que el cartel del chat (web/email.js), y en las paginas propias de los juegos no
// hay cartel: una cuenta sin confirmar entraba a Cstrike, Worms, Hanzi Quest y Capa 2.
//
// Se mira en dos lugares, antes que nada: lo que llega por la conexion del chat (sockets.js, entrante) y los pedidos web
// (vincular.js: atender para lo de Haven, handle para lo del puente). Lo que no esta anotado como libre aca abajo, se
// frena: algo nuevo queda solo para cuentas confirmadas, y a quien le falta confirmar se lo dice. Un juego nuevo no
// necesita nada: se mira su ficha (juegos-registro.js): con "invitados" se juega igual que un invitado, sin eso no.
//
// Nunca se frena a los administradores, a los revisores de las tiendas (revisores.js), a los bots ni a los invitados (que
// ya tienen sus limites). Va con el cartel: se apaga con PUENTE_EMAIL_CONFIRMAR=0, como el.
'use strict';

let db = null, log = () => {}, warn = () => {};
let avisado = false;

// ── ¿Le falta confirmar? ──
const pide = () => process.env.PUENTE_EMAIL_OBLIGATORIO === '1' && process.env.PUENTE_EMAIL_CONFIRMAR !== '0' && require('./email.js').on();
function falta(uid) {
  const id = Number(uid);
  if (!db || !(id > 0) || !pide()) return false;
  try {
    if (require('./email.js').status(id).confirmado) return false;
    const u = db.prepare('SELECT IFNULL(is_guest, 0) invitado, IFNULL(is_admin, 0) admin, IFNULL(is_bot, 0) bot FROM users WHERE id = ?').get(id);
    if (!u || u.invitado || u.admin || u.bot) return false;
    return !require('./revisores.js').esRevisor(db, id);
  } catch (err) {
    // (si no se puede mirar, no se frena a nadie: el chat sigue andando)
    if (!avisado) { avisado = true; warn('confirmados:', err.message); }
    return false;
  }
}

// ── Lo que se le dice ──
// OJO: la pagina de Cstrike cierra la sesion si el error dice "sesion", "cuenta" o "Abri el juego" (su cuenta.js): estos
// textos no llevan ninguna de esas palabras. En ingles: errores-en.js (los dos se prueban en confirmados.test.mjs)
const TEXTOS = {
  jugar: 'Para jugar falta confirmar tu email: tocá el botón del mail que te mandamos (mirá también en spam) y probá de nuevo. ¿No te llegó? Pedí otro en CV Chat.',
  usar: 'Para esto falta confirmar tu email: tocá el botón del mail que te mandamos (mirá también en spam) y probá de nuevo. ¿No te llegó? Pedí otro en CV Chat.',
  // la pagina de Worms tiene arriba una franja para poner el codigo
  worms: 'Para jugar falta confirmar tu email: poné arriba el código que te mandamos (mirá también en spam).',
  // las que nunca pusieron un email
  jugarSin: 'Para jugar falta poner tu email y confirmarlo: entrá a CV Chat, seguí los pasos y probá de nuevo.',
  usarSin: 'Para esto falta poner tu email y confirmarlo: entrá a CV Chat, seguí los pasos y probá de nuevo.',
  wormsSin: 'Para jugar falta poner tu email y confirmarlo: agregalo arriba.',
};
function texto(uid, que) {
  let sin = false;
  try { sin = !require('./email.js').status(Number(uid)).email; } catch { /* el de siempre */ }
  return TEXTOS[que + (sin ? 'Sin' : '')] || TEXTOS.usar;
}

// ── Los juegos ──
// { id, prefijo de sus eventos, si se juega como invitado }, de sus fichas
// (se mira en cada cosa que llega, tambien en los juegos en vivo: se arma de nuevo solo si cambiaron las fichas)
let fichas = null, armados = [];
function juegos() {
  try {
    const l = require('./juegos-registro.js').lista();
    if (l !== fichas) { fichas = l; armados = l.map((j) => ({ id: j.id, pre: String((j.eventos && j.eventos.inicio) || j.id).split(':')[0], libre: !!j.invitados })); }
    return armados;
  } catch { return []; }
}

// ── La conexion del chat ──
// Lo que sigue libre: leer, lo propio (la cuenta, el perfil, las claves de los mensajes privados, los avisos), sacar o
// deshacer algo que ya estaba, y lo que la pagina manda sola. Una prueba mira que cada pedido que atiende Haven este en
// LIBRES o en FRENADOS (lo que no este en ninguna se frena igual)
const LIBRES = new Set(`
  get-channels join-channel enter-channel get-messages search-messages get-channel-media get-channel-threads get-thread-messages
  get-pinned-messages get-scheduled-messages get-forum-unread get-thread-read-state get-channel-members get-channel-member-roles
  get-all-members get-server-settings get-invite-codes get-webhooks get-audit-log get-idle-online get-media-cache-stats
  get-link-policy get-automod-domains get-automod-log get-bots get-channel-add-members get-member-channels get-group-invites
  get-group-roster get-group-keys get-signing-key get-public-key get-encrypted-key get-sessions get-role-menu get-roles
  get-user-roles get-perm-panel get-role-assignment-data get-role-channel-access get-mod-history get-pending-warnings get-bans
  get-deleted-users get-ip-bans get-name-color get-user-profile get-preferences get-connections get-connect-token
  get-voice-counts request-online-users request-voice-users search-upload-tags admin-list-tags
  mark-read mark-read-channel mark-all-read mark-forum-read mark-thread-read mark-burning ack-mod-warning
  typing ping-check visibility-change reply-ping disconnect
  delete-message delete-messages remove-reaction unvote-poll cancel-scheduled-message delete-dm leave-group-dm decline-group-dm
  self-purge-messages self-delete-account
  rename-user set-avatar set-border set-border-transform set-avatar-shape set-animate-profile set-status set-bio
  set-banner-color set-profile-theme set-birthday set-nickname set-nicknames-bulk set-preference delete-preference
  push-subscribe push-unsubscribe register-fcm-token unregister-fcm-token set-push-scope
  publish-public-key store-encrypted-key store-signing-backup publish-signing-key publish-group-epoch request-group-rewrap
  rewrap-group-key
  dm-call-decline voice-offer voice-answer voice-ice-candidate voice-leave screen-share-stopped request-screen-renegotiate
  webcam-stopped stream-watch stream-unwatch voice-mute-state voice-speaking voice-activity voice-deafen-state music-stop
  music-finished
`.trim().split(/\s+/));
const FRENADOS = new Set(`
  send-message send-thread-message edit-message schedule-message update-scheduled-message add-reaction create-poll vote-poll
  vote-topic tema-portada set-topic-meta set-message-tags bulk-tag-messages set-message-nsfw set-message-highlight
  set-official-mode pin-message unpin-message archive-message unarchive-message move-messages move-messages-to-thread
  move-messages-out-of-thread delete-channel-media
  start-dm start-group-dm accept-group-dm invite-group-dm remove-group-member delete-group-dm-for-everyone
  voice-join voice-rejoin voice-kick screen-share-started webcam-started
  music-share music-share-playlist music-control music-seek music-queue-remove music-queue-reorder music-queue-shuffle music-search
  create-channel create-temp-channel create-sub-channel delete-channel delete-sub-channel rename-channel reorder-channels
  move-channel reparent-channel invite-to-channel remove-from-channel toggle-channel-permission toggle-cleanup-exempt
  toggle-welcome-channel set-slow-mode set-channel-default-role set-sort-alphabetical set-voice-user-limit set-voice-bitrate
  set-channel-expiry set-channel-role-gate set-notification-type set-channel-afk set-channel-category set-channel-topic
  update-channel-code-settings rotate-channel-code add-all-members add-channel-members update-channel-members
  update-server-setting create-invite-code update-invite-code delete-invite-code create-webhook delete-webhook toggle-webhook
  update-webhook test-webhook admin-reset-user-password clear-media-cache add-automod-domain remove-automod-domain
  clear-automod-strikes
  create-bot regenerate-bot-token set-bot-disabled rename-bot bot-avatar-changed add-bot-creator remove-bot-creator delete-bot
  bot-interaction edit-bot-parts
  warn-user add-mod-note revoke-mod-case kick-user scrub-user-messages ban-user unban-user dismiss-ban-appeal delete-user
  bulk-remove-users mute-user unmute-user ban-ip unban-ip
  set-name-color set-user-server-perm reset-user-server-perms update-role-menu create-role-menu toggle-self-role create-role
  update-role delete-role set-user-server-perms reset-roles-to-default assign-role revoke-role update-role-channel-access
  reapply-role-access promote-user update-groups transfer-admin rename-user-global
  admin-set-tag-role admin-create-tag admin-rename-tag admin-delete-tag
`.trim().split(/\s+/));
// de un juego que es solo para usuarios: mirar la tarjeta o la sala, e irse
const LIBRES_JUEGO = new Set(['inicio', 'salir']);

// que se le frena por la conexion: 'jugar', 'usar' o nada
function deSocket(evento) {
  const dos = evento.indexOf(':');
  if (dos > 0) {
    const pre = evento.slice(0, dos), j = juegos().find((x) => x.pre === pre);
    if (j) return j.libre || LIBRES_JUEGO.has(evento.slice(dos + 1)) ? null : 'jugar';
    return evento === 'busco:leer' ? null : 'usar';
  }
  // (puente-...: lo que la pagina del chat le pide al puente: las claves, lo no leido, los avisos)
  return evento.startsWith('puente-') || LIBRES.has(evento) ? null : 'usar';
}

function entra(socket, packet, next) {
  const evento = packet && packet[0];
  const que = typeof evento === 'string' ? deSocket(evento) : null;
  if (!que || !socket.user || !falta(socket.user.id)) return next();
  const worms = evento.startsWith('worms:');
  const t = require('./errores-en.js').paraSocket(socket, texto(socket.user.id, worms ? 'worms' : que));
  const cb = packet[packet.length - 1];
  if (typeof cb === 'function') cb({ error: t, requiereEmail: true });
  if (worms) { if (typeof cb !== 'function') socket.emit('worms:aviso', { texto: t }); }
  else if (!evento.includes(':')) socket.emit('error-msg', t);
  anotar(socket.user.id, evento);
  // (no sigue: ni las otras revisiones ni Haven)
}

// ── Los pedidos web ──
// Del puente (/puente/api/...), lo que sigue libre aunque cambie algo: entrar, la cuenta, el email, lo propio y denunciar
const LIBRES_WEB = /^(auth|entrar|clave|recuperar|email|cuenta|idioma|uso|medir|presencia|origen|invitacion|invitado|primer-dia|campana|denunciar|iniciar|desvincular|foro\/(habilitar|sumar|cuenta)|dm\/(bloquear|huerfanos)|embeds\/quitar|torneo\/borrarme|mercado\/denunciar)(\/|$)/;
// De los juegos que son solo para usuarios: en el hotel, mirar (el catalogo y las salas se ven sin cuenta) y su pantalla
// para confirmar el email; en Hanzi Quest, los audios y la tabla de posiciones
const LIBRES_WEB_JUEGO = { hotel: (r, lee) => lee || r === 'hotel/mail', hanzi: (r, lee) => lee && /^hanzi\/(audio\/|ranking$)/.test(r) };

// que se le frena por la web: 'jugar', 'usar' o nada. ruta: la direccion ya limpia (la que mira cada modulo)
function deWeb(metodo, ruta) {
  if (metodo === 'OPTIONS') return null;
  if (!ruta.startsWith('/puente/')) return /^\/api\/upload/i.test(ruta) && metodo !== 'GET' && metodo !== 'HEAD' ? 'usar' : null;
  if (!ruta.startsWith('/puente/api/')) return null;
  const r = ruta.slice('/puente/api/'.length), raiz = r.split('/')[0], lee = metodo === 'GET' || metodo === 'HEAD';
  const j = juegos().find((x) => x.id === raiz);
  if (j) return j.libre || (LIBRES_WEB_JUEGO[raiz] && LIBRES_WEB_JUEGO[raiz](r, lee)) ? null : 'jugar';
  if (lee) return r === 'actividad/miembros' ? 'usar' : null;
  return LIBRES_WEB.test(r) ? null : 'usar';
}

// quien(req): la cuenta del pedido, o null. Devuelve lo que hay que contestar (con un 403), o null si el pedido sigue
function frenoWeb(req, ruta, quien) {
  const que = deWeb(req.method, ruta);
  if (!que) return null;
  const u = quien(req);
  if (!u || !falta(u.id)) return null;
  anotar(u.id, `${req.method} ${ruta}`);
  return { error: texto(u.id, que), requiereEmail: true };
}

// ── Para el registro del servidor: que se freno, una vez por hora cada cosa ──
const anotados = new Map();
function anotar(uid, que) {
  const k = uid + ' ' + que, ahora = Date.now();
  if (ahora - (anotados.get(k) || 0) < 3600e3) return;
  if (anotados.size > 500) for (const [x, t] of anotados) if (ahora - t > 3600e3 || anotados.size > 500) anotados.delete(x);
  anotados.set(k, ahora);
  log(`confirmados: a Haven #${uid} le falta confirmar el email: ${que}`);
}

function setup(ctx) {
  ({ db, log, warn } = ctx);
  require('./sockets.js').entrante('confirmados', entra);
}

module.exports = { setup, falta, frenoWeb, _test: { TEXTOS, LIBRES, FRENADOS, deSocket, deWeb, entra, texto, anotados } };
