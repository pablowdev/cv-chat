// Vinculacion de cuentas Haven <-> Discord (parte del puente).
//
//  /puente/vincular            pagina para vincular o desvincular la cuenta
//  /puente/discord/callback    vuelta del inicio de sesion de Discord (OAuth2)
//  /puente/api/estado          GET  -> { vinculado, discord }   (requiere sesion de Haven)
//  /puente/api/iniciar         POST -> { url } para ir a Discord (requiere sesion)
//  /puente/api/desvincular     POST                              (requiere sesion)
//  /puente/aviso.js            aviso "Vincula tu cuenta" que se inyecta en /app
//  /puente/login.js            enlace "¿Olvidaste tu contraseña?" que se inyecta en el login
//  /puente/juegos              la pagina de los juegos para los que no tienen cuenta (juegos.<dominio>, Caddy)
//  /puente/api/recuperar/*     recuperar la contraseña iniciando sesion con Discord
//  /puente/api/clave/*         "Poné una contraseña" para las cuentas creadas con Discord o el foro (clave.js)
//  /puente/api/entrar/codigo   entrar con un codigo por mail, sin contraseña (clave.js)
//  /puente/arranque.js         lo primero que corre en las paginas del chat: la llave y la app de escritorio (arranque.js)
//  /manifest.webmanifest       app instalable con el nombre e icono del servidor (instalable.js)
//
// Recuperar con Discord: quien entra con la cuenta de Discord vinculada puede
// poner una contraseña nueva a su cuenta de Haven. Igual que un codigo de
// recuperacion de Haven: cierra todas las sesiones y borra las claves de los
// mensajes directos cifrados. Por seguridad NO se permite si la cuenta es de
// administrador o tiene la verificacion en dos pasos activada (alguien que le
// robara el Discord no debe poder saltarse eso).
//
// Al vincular, los mensajes historicos de esa cuenta de Discord (tabla
// puente_autores) pasan a la cuenta de Haven; al desvincular vuelven a quedar
// como importados. Una cuenta de Discord solo puede estar vinculada a una de
// Haven, y viceversa.
//
// Necesita DISCORD_CLIENT_SECRET en /opt/haven/.env y, en el Developer Portal,
// el redirect <PUBLIC_URL>/puente/discord/callback.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const adjuntos = require('./adjuntos.js');
const instalable = require('./instalable.js');
const arranque = require('./arranque.js');
const llave = require('./llave.js');
const email = require('./email.js');
const dospasos = require('./dospasos.js');
const revisores = require('./revisores.js');
const clave = require('./clave.js');
const nombres = require('./nombres.js');
const foro = require('./foro.js');
const cuenta = require('./cuenta.js');
const confirmados = require('./confirmados.js');
const wiki = require('./wiki.js');
const foroLector = require('./foro-lector.js');
const foroServicio = require('./foro-servicio.js');
const campana = require('./campana.js');
const entrarEn = require('./entrar-en.js');
const erroresEn = require('./errores-en.js');
const sinSesion = require('./sin-sesion.js');
const idioma = require('./idioma.js');

const STATE_TTL_MS = 10 * 60 * 1000;
const states = new Map(); // state -> { purpose: 'link' | 'recover', userId, exp }
const recoveries = new Map(); // token -> { userId, username, exp } (un solo uso)
const RECOVERY_TTL_MS = 10 * 60 * 1000;
// "Entrar con Discord" (/puente/entrar): la sesion pasa por un codigo de un solo
// uso (nunca por la URL), y la cuenta nueva espera a que acepte las condiciones.
const handoffs = new Map(); // codigo -> { token, user, exp }
const signups = new Map();  // codigo -> { me, exp }
const HANDOFF_TTL_MS = 2 * 60 * 1000, SIGNUP_TTL_MS = 15 * 60 * 1000;
// El registro que hace el puente al crear la cuenta con Discord no pasa por el
// control del email del formulario (el email lo pone despues, ya confirmado por Discord)
const INTERNAL = crypto.randomBytes(16).toString('hex');
let generateToken = null;

let db, io, api, log, warn, publicUrl, clientId = null, clientSecret, verifyToken, onLinked, onUnlinked;

function setup(ctx) {
  ({ db, io, api, log, warn, publicUrl, onLinked = () => {}, onUnlinked = () => {} } = ctx);
  clientSecret = process.env.DISCORD_CLIENT_SECRET || '';
  try { verifyToken = require('/app/src/auth').verifyToken; } catch (err) { warn('no encuentro verifyToken de Haven:', err.message); return; }
  try { generateToken = require('/app/src/auth').generateToken; } catch (err) { warn('no encuentro generateToken de Haven (sin "Entrar con Discord"):', err.message); }
  try { nombres.ensureColumn(db); } catch (err) { warn('nombres:', err.message); }
  try { require('./historial-mover.js').setup({ db, log, warn }); } catch (err) { warn('historial:', err.message); }

  db.exec(`
    CREATE TABLE IF NOT EXISTS puente_autores (
      message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
      discord_user_id TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_puente_autores_user ON puente_autores(discord_user_id);
    -- De quien es el historial de cada cuenta de Discord: de la primera cuenta que la vinculo (probo que
    -- es suya). Desvincular corta la sincronizacion, pero el historial sigue siendo suyo; solo un admin lo mueve.
    CREATE TABLE IF NOT EXISTS puente_historial (
      discord_user_id TEXT PRIMARY KEY,
      haven_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      desde INTEGER NOT NULL
    );
    -- Conversaciones directas que quedaron con una sola persona porque la otra elimino su cuenta
    -- (Haven las muestra como "con vos mismo"). Aca se guarda el nombre que tenia esa persona para
    -- poder marcarlas como "cuenta eliminada" en la lista, sin tocar los mensajes ni el canal.
    CREATE TABLE IF NOT EXISTS puente_dm_huerfanos (
      code TEXT PRIMARY KEY,
      nombre TEXT,
      peer_id INTEGER,
      peer_public_key TEXT,
      anotado TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);
  // Columnas para recuperar la lectura de los mensajes propios: la clave publica ECDH de la
  // persona que elimino su cuenta (la privada se fue con la cuenta, pero la publica alcanza
  // para que el otro lado derive el mismo secreto).
  for (const [col, tipo] of [['peer_id', 'INTEGER'], ['peer_public_key', 'TEXT']]) {
    try { db.exec(`ALTER TABLE puente_dm_huerfanos ADD COLUMN ${col} ${tipo}`); } catch { /* ya existe */ }
  }
  // Se anota solo, en el momento en que se elimina una cuenta: Haven saca a esa persona de sus
  // conversaciones (channel_members) antes de borrar la fila de users, asi que este disparador
  // todavia ve su nombre y su clave publica. Solo DMs de a dos con la otra persona adentro. Si
  // se borra un DM entero (delete-dm), queda una fila de un canal que ya no existe: no se usa.
  // El disparador solo escribe en una tabla del puente y no puede fallar por datos de Haven.
  try {
    db.exec(`CREATE TRIGGER IF NOT EXISTS puente_dm_huerfano_anotar
      BEFORE DELETE ON channel_members
      WHEN EXISTS (SELECT 1 FROM channels c WHERE c.id = OLD.channel_id AND c.is_dm = 1
                     AND COALESCE(c.is_group, 0) = 0 AND COALESCE(c.is_self_dm, 0) = 0)
        AND EXISTS (SELECT 1 FROM channel_members m WHERE m.channel_id = OLD.channel_id AND m.user_id != OLD.user_id)
        AND EXISTS (SELECT 1 FROM users u WHERE u.id = OLD.user_id)
      BEGIN
        INSERT OR REPLACE INTO puente_dm_huerfanos (code, nombre, peer_id, peer_public_key, anotado)
          SELECT c.code, COALESCE(NULLIF(u.display_name, ''), u.username), u.id, u.public_key, CURRENT_TIMESTAMP
          FROM channels c, users u WHERE c.id = OLD.channel_id AND u.id = OLD.user_id;
      END;`);
  } catch (e) { warn('puente: disparador de DMs huerfanos:', e.message); }
  // Los DMs de una cuenta eliminada que cada uno saco de su lista ("Ocultar de mi lista")
  db.exec(`CREATE TABLE IF NOT EXISTS puente_dm_ocultos (
    user_id INTEGER NOT NULL, code TEXT NOT NULL, desde INTEGER NOT NULL, PRIMARY KEY (user_id, code))`);
  // las vinculaciones de antes: ya probaron que son suyas
  db.prepare('INSERT OR IGNORE INTO puente_historial (discord_user_id, haven_user_id, desde) SELECT discord_user_id, haven_user_id, ? FROM puente_vinculos').run(Date.now());

  api('GET', '/oauth2/applications/@me').then(app => {
    if (app && app.id) clientId = app.id;
    else warn('no pude leer el ID de la aplicacion de Discord');
  });
  if (!clientSecret) warn('falta DISCORD_CLIENT_SECRET: la vinculacion de cuentas no funcionara hasta guardarlo');

  email.setup({ db, log, warn, publicUrl, appName, setPassword });
  llave.setup({ db, io, log, appName, publicUrl });
  foro.setup({ db, log });
  cuenta.setup({ db, log, warn, publicUrl, helpers: { json, send, readJson, sessionUser, sessionFor,
    // "Mi cuenta" en la web: Discord y lo del foro viejo
    discord: {
      on: () => !!(clientId && clientSecret),
      info: (userId) => { const l = db.prepare('SELECT discord_user_id, discord_username, discord_global_name, discord_avatar FROM puente_vinculos WHERE haven_user_id = ?').get(userId);
        return l ? { nombre: l.discord_global_name || l.discord_username, usuario: l.discord_username, avatar: l.discord_avatar ? `https://cdn.discordapp.com/avatars/${l.discord_user_id}/${l.discord_avatar}.png?size=128` : null } : null; },
      start: (userId, volver, res) => authorizeUrl({ purpose: 'link', userId, volver }, email.on() ? 'identify email' : 'identify', res),
      unlink: (userId) => {
        const l = db.prepare('SELECT discord_user_id FROM puente_vinculos WHERE haven_user_id = ?').get(userId);
        if (!l) return 0;
        unlink(userId, l.discord_user_id);
        try { onUnlinked(userId); } catch (err) { warn('accesos al desvincular:', err.message); }
        log(`desvinculado: Haven #${userId} <-> Discord ${l.discord_user_id} (el historial sigue en su cuenta)`);
        return 1;
      },
    },
    foro,
    email: (userId) => email.status(userId),
  } });
  wiki.setup({ db, log, warn, publicUrl, helpers: { json, send, readJson } });
  foroLector.setup({ db, log, warn, helpers: { json, sessionUser } });
  campana.setup({ db, io, log, warn, publicUrl });
  // Seguir a una persona en el foro: sus temas nuevos avisan en la campanita, el celular y el mail (seguir.js)
  try { require('./seguir.js').setup({ db, log, warn, publicUrl, helpers: { json, readJson, sessionUser } }); } catch (err) { warn('seguir: no arranco:', err.message); }
  dospasos.setup({ db, log, warn, email, dominio: () => cuenta.dominio(), appName });
  // Las cuentas sin contraseña conocida y entrar con un codigo por mail (despues del foro: lee puente_foro)
  clave.setup({ db, log, warn, email, appName, dominio: () => cuenta.dominio() });
  require('./cifrado.js').setup({ db, io, log, warn, publicUrl, email, campana, avisarUsuario: (...a) => require('./avisos.js').avisarUsuario(...a) });
  foroServicio.setup({ db, log, helpers: { json, sessionUser } });
  // Las vistas previas de los enlaces (la imagen con un pedacito del chat, del foro o de la web)
  require('./vistas.js').setup({ db, log, warn, publicUrl });
  // Las tarjetas de los enlaces guardadas, y junto con los mensajes (previas.js)
  require('./previas.js').setup({ db, io, log, warn });
  // De donde llega la gente que se crea la cuenta (la pestaña "Estadisticas" de la pagina "Miembros")
  require('./origenes.js').setup({ db, log, warn });
  // El equipo sin verificacion en dos pasos queda como miembro comun hasta que la prende
  require('./equipo.js').setup({ db, io, log, warn });
  // Las apps de Haven no se conectan (appHaven): el mensaje les llega como error de conexion
  // (quien puede conectarse: sockets.js, conexion, despues de la llave)
  require('./sockets.js').admision('apps de Haven', (socket, next) => (appHaven(socket.handshake.headers['user-agent']) ? next(new Error(mensajeAppHaven())) : next()));
  preparado = true; // (atender: lo de CV Chat, antes que Haven)
  log('vinculacion de cuentas lista en /puente/vincular');
}

// ── HTTP ──
// atender: /puente/*, el manifiesto y los iconos de la app, y lo que en CV Chat no va (la app de Haven...). Haven lo
// llama primero que nada en cada pedido (haven/server.js, por src/cvchat.js): o el pedido se
// atiende aca, o sigue a Haven (next). Lo demas lo llaman las rutas de Haven, cada una en su lugar: las paginas / y
// /app (pagina, marcos), iniciar sesion y crearse la cuenta (usuarioParaEntrar, antesDeRegistrar, sesionNueva) y las
// vistas previas de los enlaces (vistaPrevia, vistaPreviaGuardar). Hasta que termina setup (o si le falta algo de
// Haven), todo va como en Haven
let preparado = false;
function atender(req, res, next) {
  if (!preparado || typeof req.url !== 'string') return next();
  const url = req.url;
  if (appHaven(req.headers['user-agent'])) { json(res, 403, { error: mensajeAppHaven(), message: mensajeAppHaven() }); return; }
  // Subir un archivo, sin el email confirmado (confirmados.js; lo del puente, en handle)
  if (req.method === 'POST' && /^\/api\/upload/i.test(url)) {
    const freno = confirmados.frenoWeb(req, url.split('?')[0], sessionUser);
    if (freno) { json(res, 403, freno); req.resume(); return; }
  }
  // (los archivos con ?v= que se guardan un dia: haven/server.js, express.static)
  if (url.startsWith('/manifest.webmanifest') || url.startsWith('/puente/icono-') || url.startsWith('/icon-192.svg') || url.startsWith('/icon-512.svg') || url.startsWith('/locales/')) {
    try { if (instalable.handle(db, req, res)) return; } catch (err) { warn('error en', url, err.message); }
  }
  // App de Android: los enlaces del chat se abren en la app (y en la TWA de antes, sin la barra del navegador arriba), y
  // las contraseñas guardadas del sitio sirven en la app (get_login_creds; desde la 1.1.0, la sesion es de la app).
  // PUENTE_ANDROID_PAQUETE y PUENTE_ANDROID_SHA256 (la huella del certificado con que se firma)
  if (url === '/.well-known/assetlinks.json' && process.env.PUENTE_ANDROID_PAQUETE && process.env.PUENTE_ANDROID_SHA256) {
    const huellas = String(process.env.PUENTE_ANDROID_SHA256).split(',').map(x => x.trim().toUpperCase()).filter(x => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(x));
    json(res, 200, [{ relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'], target: { namespace: 'android_app', package_name: String(process.env.PUENTE_ANDROID_PAQUETE).replace(/[^a-zA-Z0-9_.]/g, ''), sha256_cert_fingerprints: huellas } }]);
    return;
  }
  if (req.method === 'GET') {
    const ruta = url.split('?')[0];
    // La app de Haven (la de Google Play) u otra app que meta CV Chat adentro de su propia
    // ventana: se veia sin el diseño de CV Chat. Va a la pagina para bajar la app propia
    if (PAGINAS_APP.has(ruta) && appAjena(req)) { redirect(res, '/puente/descargar?desde=otra-app'); return; }
    // /app.html (los enlaces para compartir un canal, la vuelta de "Conectar" de Haven): la
    // misma pagina que /app, con el diseño de CV Chat. El #... lo conserva el navegador
    if (ruta === '/app.html') { redirect(res, '/app' + url.slice(ruta.length)); return; }
    if (ruta === '/index.html') { redirect(res, '/' + url.slice(ruta.length)); return; }
    // (solo los temas publicados, los de CV Chat: haven/server.js, temasPublicados)
  }
  // (la app de codigos muestra "CV Chat: usuario" con el logo: haven/src/auth.js, /totp/setup)
  // (iniciar sesion, crearse la cuenta y el codigo por email en un dispositivo nuevo: haven/src/auth.js, con
  // usuarioParaEntrar, antesDeRegistrar y sesionNueva, mas abajo)
  if (url === '/historia2026' || url.startsWith('/historia2026?') || url.startsWith('/h/')) {
    handle(req, res).catch(err => { warn('error en', url, err.message); send(res, 500, 'text/plain', 'Error interno'); });
    return;
  }
  if (url.startsWith('/puente/')) {
    handle(req, res).catch(err => { warn('error en', url, err.message); send(res, 500, 'text/plain', 'Error interno'); });
    return;
  }
  // (las paginas / y /app con lo de CV Chat: haven/server.js las manda con pagina y marcos, mas abajo; las vistas
  // previas de los enlaces: haven/src/routes/link-preview.js, con vistaPrevia y vistaPreviaGuardar, tambien mas abajo)
  next();
}

// Las vistas previas de los enlaces (haven/src/routes/link-preview.js, por src/cvchat.js), con la sesion ya revisada
// por Haven y antes que lo suyo. true si ya se contesto; si no, el enlace con el que sigue Haven
async function vistaPrevia(req, res, url) {
  if (!preparado) return url;
  // Un enlace a una publicacion del Marketplace (/app?mercado=<id> o la web) o al Marketplace: su tarjeta (mercado.js)
  if (mercadoPreview(res, url)) return true;
  // Un enlace a un mensaje (de CV Chat o de Discord) se ve como "#canal › mensaje"
  // (web/aviso.js): sin tarjeta de vista previa
  if (isMessageLink(url)) { json(res, 400, { error: 'enlace a un mensaje' }); return true; }
  // Las ya guardadas, al instante; lo que se conteste se guarda (previas.js; lo de Haven, con vistaPreviaGuardar)
  if (req.method === 'GET' && require('./previas.js').servir(res, url, sessionUser(req))) return true;
  // (Un enlace al foro sigue como cualquier sitio: se lee la pagina del foro, con su tarjeta, y una direccion del foro
  // viejo lleva a la nueva con un 301)
  const x = twitterAX(url);
  if (await tweetPreview(req, res, x, url)) return true;
  return x;
}
// Lo que contesta Haven por un enlace (url: como se pidio) queda guardado para la proxima vez (previas.js)
function vistaPreviaGuardar(url, data) {
  if (!preparado) return;
  require('./previas.js').contestada(url, data);
}

// Haven arma una tarjeta completa (autor, texto, video, estadisticas) para los
// enlaces de x.com / twitter.com, pero no reconoce los dominios que se usan en
// Discord para que los tuits se vean bien (fixupx, fxtwitter, vxtwitter, fixvx, faggotx...).
// Para esos usa un lector generico con un resultado pobre. Antes de que Haven
// pida la vista previa, se traduce el enlace al de x.com equivalente.
const TWITTER_PROXY = /^https?:\/\/(?:[a-z0-9-]+\.)?(?:fxtwitter|fixupx|vxtwitter|fixvx|twittpr|faggotx)\.com\/([A-Za-z0-9_]{1,20})\/status(?:es)?\/(\d+)/i;
function twitterAX(enlace) {
  const m = String(enlace).match(TWITTER_PROXY);
  return m ? `https://x.com/${m[1]}/status/${m[2]}` : enlace;
}

// Tarjeta de los tuits: Haven la pide a la API publica de fxtwitter una sola vez
// (6 s) y, si en ese momento falla, se queda 30 minutos con una vista previa
// vacia: el enlace sale pelado. Aca se pide con un reintento, se guardan solo
// las que salieron bien y, si igual falla, sigue Haven como siempre. Misma
// tarjeta que arma Haven (mismos datos), y con su misma regla de dominios.
const TWEET_RE = /^https?:\/\/(?:(?:www\.|mobile\.)?(?:twitter|x)\.com)\/([A-Za-z0-9_]{1,20})\/status(?:es)?\/(\d+)/i;
const tweetCache = new Map(); // id del tuit -> { at, data }
const TWEET_TTL_MS = 30 * 60 * 1000;
// (las dos, con la sesion ya revisada por Haven: vistaPrevia)
function mercadoPreview(res, url) {
  let target, own;
  try { target = new URL(url); own = publicUrl ? new URL(publicUrl).host : null; } catch { return false; }
  const mercado = require('./mercado.js');
  const id = mercado.idDeEnlace(target.href, own);
  // el Marketplace entero: la portada, con las ultimas publicaciones
  const portada = !id && mercado.esPortada(target.href, own);
  if (!id && !portada) return false;
  const data = portada ? mercado.vistaPortada() : mercado.vistaPrevia(id);
  if (data) send(res, 200, 'application/json', JSON.stringify({ ...data, url: target.href }));
  else json(res, 404, { error: 'no esta' });
  return true;
}
// (lo que contestan los tuits queda guardado, como lo de Haven: previas.js)
// target: el enlace del tuit (el de x.com); pedida: como se pidio. true si ya se contesto; si no, sigue Haven
async function tweetPreview(req, res, target, pedida) {
  if (req.method !== 'GET') return false;
  const m = TWEET_RE.exec(target);
  if (!m) return false;
  try { if (!require('/app/src/automod').previewAllowed(target)) return false; } catch { return false; }
  const reply = (data) => {
    const d = { ...data, url: target };
    require('./previas.js').contestada(pedida, d);
    send(res, 200, 'application/json', JSON.stringify(d));
  };
  const hit = tweetCache.get(m[2]);
  if (hit && Date.now() - hit.at < TWEET_TTL_MS) { reply(hit.data); return true; }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(`https://api.fxtwitter.com/${m[1]}/status/${m[2]}`, {
        signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CVChatBot/1.0; +https://circulovicioso.club)' } });
      const tw = r.ok ? (await r.json())?.tweet : null;
      if (tw) {
        const a = tw.author || {};
        // (si el tuit no trae nada propio, va lo del tuit que cita: el video o las fotos del citado)
        const q = tw.quote || null;
        const propias = tw.media?.photos?.length || tw.media?.videos?.length;
        const media = propias ? tw.media : (q?.media || {});
        const photos = (media.photos || []).map(p => p.url).filter(Boolean);
        const vid = media.videos?.[0] || null;
        const qa = q?.author?.screen_name;
        const text = (tw.text || '') + (q && q.text ? `\n\n↪ ${qa ? '@' + qa : 'Cita'}: ${q.text}` : '');
        const data = {
          kind: 'twitter', siteName: 'X / Twitter', accentColor: '#1d9bf0',
          author: a.name || null, handle: a.screen_name ? `@${a.screen_name}` : null, avatar: a.avatar_url || null,
          title: a.name ? `${a.name} on X` : 'X / Twitter', text: text || null, description: text.slice(0, 280) || null,
          image: vid?.thumbnail_url || photos[0] || null, images: photos.length >= 2 ? photos.slice(0, 4) : undefined,
          video: vid?.url || null, videoType: vid?.url ? 'video/mp4' : undefined,
          // (las medidas, para la tarjeta de los tuits que llegan de Discord: web/aviso.js, conVideo)
          videoW: vid?.width || undefined, videoH: vid?.height || undefined,
          stats: { replies: tw.replies ?? -1, reposts: tw.retweets ?? -1, likes: tw.likes ?? -1, views: tw.views ?? -1 },
        };
        tweetCache.set(m[2], { at: Date.now(), data });
        if (tweetCache.size > 2000) tweetCache.delete(tweetCache.keys().next().value);
        reply(data);
        return true;
      }
      if (r.status === 404) break; // el tuit no existe (o lo borraron): que siga Haven
    } catch { /* se vuelve a intentar */ }
    if (attempt === 0) await new Promise(ok => setTimeout(ok, 1500));
  }
  return false; // que siga Haven
}

// La pagina de inicio de sesion ('inicio', /) o la del chat ('app', /app) con lo de CV Chat: login.js o aviso.js antes
// de </body>, el logo, la pantalla de carga, las tarjetas para compartir... La arma Haven y la manda asi (haven/server.js,
// por src/cvchat.js, enviarPagina). null hasta que termina setup: va la de Haven tal cual
// La pantalla de carga con el logo esta escrita al final del <head> de app.html (desde el 17/12/2026; antes se agregaba
// aca): lo que se agrega antes de ella va en el mismo orden de siempre, y la ventanita de mensajes pone la suya en su lugar
const CARGA = '<link rel="preload" href="/puente/logo-carga.png?w=640" as="image">';
const antesDeLaCarga = (html, s) => (html.includes(CARGA) ? html.replace(CARGA, () => s + CARGA) : html.replace('</head>', () => s + '</head>'));
function enLugarDeLaCarga(html, s) {
  const i = html.indexOf(CARGA);
  const j = i < 0 ? -1 : html.indexOf('</style>', i);
  return j < 0 ? html.replace('</head>', () => s + '</head>') : html.slice(0, i) + s + html.slice(j + '</style>'.length);
}
function pagina(req, html, cual) {
  if (!preparado || typeof html !== 'string') return null;
  // (desde el 4/12/2026 lo fijo esta escrito en haven/public/index.html y app.html: login.js, origen.js, el logo y el
  // saludo de la pantalla de entrar, login.css, la lista de mensajes directos ya ordenada y sin "Bienvenido a Haven".
  // Aca queda lo que depende del servidor o de la direccion)
  const src = cual === 'app' ? '/puente/aviso.js' : '/puente/login.js';
  // Lo que las partes propias del chat necesitan saber del servidor (haven/public/js/modules/cv-base.js cvConfig): el
  // titulo de la pestaña, los canales de inicio y el nombre de la app. Antes iba escrito adentro de aviso.js al servirlo
  if (cual === 'app' && html.includes('</head>') && !html.includes('name="cv-config"')) {
    const cfg = {
      titulo: String(process.env.PUENTE_TITULO || '').replace(/[^\p{L}\p{N} ._!?¡¿-]/gu, '').slice(0, 60),
      canalInicio: String(process.env.PUENTE_CANAL_INICIO || '').replace(/[^\p{L}\p{N}_,-]/gu, '').slice(0, 200),
      app: appName(),
    };
    const attr = JSON.stringify(cfg).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    html = antesDeLaCarga(html, `<meta name="cv-config" content="${attr}">`);
  }
  // Un enlace al Marketplace sin la sesion del chat: al Marketplace de la web, que se ve sin cuenta; uno
  // de los juegos: a jugar como invitado (afuera.js, antes que Haven; origen.js primero, para que cuente de
  // donde llego); y quien viene de la sala de un juego a saludar o a buscar rivales, entra con la sesion del juego
  if (src === '/puente/aviso.js' && new RegExp('^/app/?\\?(?:.*&)?(?:' + ['mercado', 'juegos', 'hola', 'saludo', 'rivales', ...registro().lista().filter((j) => j.mesa).map((j) => j.id)].join('|') + ')(?:[=&]|$)').test(req.url || '') && html.includes('</head>')) html = antesDeLaCarga(html, '<script src="/puente/origen.js"></script><script src="/puente/afuera.js"></script>');
  // La ventanita de mensajes de la web y del foro (/app?ventana=1): no se ve el chat entero mientras
  // carga, solo cuando ya esta la lista de mensajes (aviso.js pone puente-ventana-lista); si no, a los 4 s
  if (src === '/puente/aviso.js' && /[?&]ventana=1(&|$)/.test(req.url || '') && html.includes('</head>')) html = enLugarDeLaCarga(html, '<style>html{background:' + (/[?&]tema=oscuro(&|$)/.test(req.url || '') ? '#3a3a3a' : '#313338') + '}@keyframes puente-ventana-ver{to{visibility:visible}}html:not(.puente-ventana-lista) body{visibility:hidden;animation:puente-ventana-ver 0s 4s forwards}' +
    // mientras tanto, una ruedita en el medio
    '@keyframes puente-ventana-gira{to{transform:rotate(360deg)}}@keyframes puente-ventana-fin{to{visibility:hidden}}' +
    'html:not(.puente-ventana-lista)::after{content:"";position:fixed;left:50%;top:45%;width:1.75rem;height:1.75rem;margin:-0.875rem;box-sizing:border-box;border:3px solid #4e5058;border-top-color:#5865f2;border-radius:50%;animation:puente-ventana-gira .8s linear 6,puente-ventana-fin 0s 4s forwards}</style>');
  // Cualquier otro enlace al chat sin la sesion del club: derecho a la pantalla de entrar, sin bajar el chat (sin-sesion.js)
  if (src === '/puente/aviso.js' && !html.includes('src="/puente/afuera.js"')) html = sinSesion.pagina(req, html);
  // Pantalla de inicio de sesion ("/"; el nombre, el logo, el saludo y login.css estan en index.html): si hay email
  // (email.js), la marca para que login.js ponga el campo del email al crear la cuenta (el servidor lo pide:
  // antesDeRegistrar) y "¿Olvidaste tu contraseña?"; y llegando a jugar como invitado (?jugar=, afuera.js),
  // html.puente-pre: la tarjeta no se ve hasta que login.js pone la entrada de invitado (index.html, como mucho 2,5 s).
  // (Hasta el 17/12/2026 esto pasaba solo si el titulo seguia diciendo HAVEN, que aca se cambiaba por el nombre del
  // servidor: desde que index.html dice "CV Chat", el 15/12, no aparecia el campo del email y nadie podia crearse la cuenta)
  if (html.includes('data-haven-page="auth"')) {
    if (email.on() && !html.includes('name="puente-email"')) html = html.replace('</head>', '<meta name="puente-email" content="1"></head>');
    if (/[?&]jugar=/.test(req.url || '')) html = html.replace(/<html\b([^>]*)>/i, (m, a) => (/\bclass="/i.test(a) ? m.replace(/\bclass="/i, 'class="puente-pre ') : '<html' + a + ' class="puente-pre">'));
    // Con el navegador en ingles (o si la persona eligio ingles), ya sale del servidor en ingles (entrar-en.js)
    if (entrarEn.quiere(req)) { try { html = entrarEn.pagina(html); } catch (err) { warn('la pantalla de entrar en ingles:', err.message); } }
  }
  // (La pantalla de carga con el logo, como Discord, esta escrita en app.html desde el 17/12/2026: CARGA, arriba)
  // Cartel para agregar un email de recuperacion (email.js)
  if (email.on() && html.includes('id="no-channel-msg"') && !html.includes('/puente/email.js')) {
    html = html.replace('</body>', '<script src="/puente/email.js" defer></script></body>');
  }
  html = shareTags(html, req.url);
  { const quien = lectorDe(req); if (quien) log(`tarjeta: ${quien} leyo ${String(req.url || '').slice(0, 120)}`); }
  return conVersiones(arranque.pageHead(instalable.pageHead(db, html)));
}

// Los archivos del puente que carga la pagina al abrir (arranque.js e instalar.js antes de dibujar nada, barra.css, y
// los demas al final), con su version en la direccion: el navegador los guarda y al abrir no pregunta por ellos. Antes
// iba una pregunta al servidor por cada uno en cada apertura (no-cache, o sin guardar: arranque.js), y la pagina
// esperaba las respuestas para dibujarse y para arrancar el chat (19/12/2026). La version cambia cuando cambia lo que
// se manda (claveArmado: el archivo, los datos del servidor que se le escriben adentro y los juegos). Las otras paginas
// que cargan estos archivos sin version (la web, el foro, CV Worms, CV Hotel) siguen como siempre
const GUARDAR_SIEMPRE = 'public, max-age=31536000, immutable';
const VERSIONADOS = /(src|href)="\/puente\/(arranque\.js|instalar\.js|email\.js|origen\.js|barra\.js|barra\.css|login\.js|login\.css|afuera\.js|cv-i18n\.js)"/g;
function claveArmado(file) {
  let st;
  try { st = fs.statSync(path.join(STATIC, file)); } catch { return null; }
  return `${st.size}:${st.mtimeMs}:${process.env.PUENTE_TITULO || ''}:${process.env.PUENTE_CANAL_INICIO || ''}:${appName()}:${registro().firma()}:${playPublicada() ? 1 : 0}`;
}
const versionDe = (texto) => crypto.createHash('sha1').update(String(texto)).digest('base64url').slice(0, 12);
function versionPedida(req) {
  const u = String((req && req.url) || '');
  const i = u.indexOf('?');
  return i < 0 ? null : new URLSearchParams(u.slice(i + 1)).get('v');
}
function conVersiones(html) {
  if (typeof html !== 'string') return html;
  return html.replace(VERSIONADOS, (m, attr, f) => {
    let v = null;
    try {
      if (f === 'arranque.js') v = arranque.on() ? versionDe(arranque.script()) : null;
      else { const c = claveArmado(f); v = c ? versionDe(c) : null; }
    } catch { v = null; }
    return v ? `${attr}="/puente/${f}?v=${v}"` : m;
  });
}

// La politica de contenido de esas paginas (src/cvchat.js, enviarPagina, que tambien les saca X-Frame-Options): los
// mensajes en una ventanita de la web y del foro (barra.js): el chat se puede abrir adentro de esas paginas propias, y
// de ninguna otra
function marcos(value) {
  if (!preparado || typeof value !== 'string') return value;
  // (y la consola de CV Hotel en su dominio propio: la ventanita de mensajes; solo enmarcar, no es una pagina que pregunte quien es)
  value = value.replace("frame-ancestors 'self'", "frame-ancestors 'self' " + [...cuenta.origins(), ...(cuenta.dominio() ? ['https://hotel.' + cuenta.dominio()] : [])].join(' '));
  // Y el foro y la web adentro del chat (el boton del foro, aviso.js). Tambien los
  // juegos que terminan en otro dominio (CS 1.6: cliente.origen en su ficha).
  const fuentes = new Set(cuenta.origins());
  try {
    for (const j of require('./juegos-registro.js').lista()) if (j.cliente && j.cliente.origen) fuentes.add(j.cliente.origen);
  } catch { /* sin fichas: quedan las de siempre */ }
  if (fuentes.size) value = value.replace("frame-src 'self'", "frame-src 'self' " + [...fuentes].join(' '));
  return value;
}

const DESCARGAS = { android: 'CV-Chat-Android.apk', windows: 'CV-Chat-Windows.exe' };
let versionCache = null;
function appVersion() {
  if (versionCache && Date.now() - versionCache.t < 5000) return versionCache.v;
  const huella = (files) => {
    const h = crypto.createHash('sha1');
    for (const f of files) { try { const st = fs.statSync(f); h.update(f + ':' + st.size + ':' + st.mtimeMs + ';'); } catch { h.update(f + ':-;'); } }
    return h.digest('hex').slice(0, 12);
  };
  let haven = '';
  try { haven = require('/app/package.json').version || ''; } catch { /* fuera del contenedor */ }
  const v = {
    // (y app.js: el programa del navegador esta en la imagen; cada imagen nueva lo trae con otra fecha y la app abierta se
    // recarga cuando no molesta)
    js: huella([path.join(STATIC, 'aviso.js'), path.join(STATIC, 'instalar.js'), path.join(__dirname, 'arranque.js'), path.join(__dirname, 'llave.js'), '/app/public/js/app.js']) + '-' + haven,
    css: huella(['/app/public/css/cv-chat.css']), // (el aspecto del chat, en la imagen desde el 4/12/2026)
  };
  versionCache = { t: Date.now(), v };
  return v;
}
// Los .js y .css de /puente/ ya armados, con su huella (ver el GET de esos archivos)
const armados = new Map();
// El navegador ya tiene esa version (If-None-Match). Sin el W/ que le agrega Caddy al comprimir
const mismaHuella = (pedido, etag) => String(pedido || '').split(/\s*,\s*/).some(t => t.replace(/^W\//, '') === etag);
function send(res, status, type, body, headers = {}) {
  if (res.headersSent) return;
  // Las imagenes, sonidos y letras van sin "charset" y con su largo (Content-Length): los lectores de vistas previas
  // (X sobre todo) son quisquillosos con eso y dejan la tarjeta sin imagen. El resto, como siempre
  const binario = /^(image\/(?!svg)|audio\/|video\/|font\/)/.test(type) && body != null && (Buffer.isBuffer(body) || ArrayBuffer.isView(body));
  const cab = { 'Content-Type': binario ? type : type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (binario) cab['Content-Length'] = body.byteLength;
  res.writeHead(status, { ...cab, ...headers });
  res.end(body);
}
// Los que leen enlaces para armar vistas previas (para anotar en el registro que vinieron y que se les dio)
const LECTOR = /twitterbot|facebookexternalhit|facebot|whatsapp|telegrambot|discordbot|slackbot|linkedinbot|mastodon|signal|skypeuripreview|redditbot|applebot|embedly|vkshare|pinterest|iframely/i;
const lectorDe = (req) => { const ua = String((req && req.headers && req.headers['user-agent']) || ''); const m = LECTOR.exec(ua); return m ? m[0] : null; };
// La version de una imagen de tapa (cambia si cambia el archivo): asi X y los demas la vuelven a bajar
// La app de Android ya publicada en Google Play (tester-play.js)
const playPublicada = () => { try { return require('./tester-play.js').publicada() === true; } catch { return false; } };
function versionTapa(id) {
  try { const st = fs.statSync(path.join(STATIC, 'tapas', id + '.jpg')); return st.size.toString(36) + Math.round(st.mtimeMs).toString(36); } catch { return ''; }
}
// (los errores, en ingles para quien tiene el club en ingles: errores-en.js)
const json = (res, status, obj) => send(res, status, 'application/json', JSON.stringify(erroresEn.salida(res, obj)));
// La de cada pedido (handle): con la pantalla de entrar en ingles (?en=1), los errores salen en ingles (entrar-en.js)
const jsonDe = (p, u) => (u.searchParams.get('en') === '1' && entrarEn.RUTAS.test(p) ? entrarEn.conIngles(json) : json);
const redirect = (res, to) => send(res, 302, 'text/plain', '', { Location: to });

// ── Solo la app de CV Chat ──
// La app de Haven abre el servidor adentro de un marco (iframe) de su propia ventana, y otras apps
// lo abren en un WebView propio (la marca "; wv)" del navegador). Las de CV Chat no: la de Windows es
// su propia ventana, y la de Android era Chrome mismo (TWA) hasta la 1.0.7; desde la 1.1.0 es un
// WebView propio, que se reconoce por su marca (APP_ANDROID_PROPIA)
const PAGINAS_APP = new Set(['/', '/index.html', '/app', '/app.html']);
const APP_ANDROID_PROPIA = / CVChatApp\/\d/;
// Los navegadores de adentro de las redes (Instagram, Facebook, TikTok...) y los que estan hechos
// sobre un WebView (DuckDuckGo) tambien llevan esa marca, pero ahi CV Chat se ve como en cualquier
// navegador: esos siguen entrando
const NAVEGADOR_DE_RED = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Line\/|Twitter|TikTok|musical_ly|Snapchat|Pinterest|LinkedInApp|GSA\/|WhatsApp|Telegram|Discord|DuckDuckGo/i;
// Las apps propias de Haven (la de Android de Google Play, "Haven-Android/8.7.2 (...)", y la de
// iPhone) no abren la pagina: arman su propio chat con los datos del servidor, sin nada de lo de
// CV Chat. No entran (ni la conexion ni los pedidos), con un mensaje para bajar la app de CV Chat.
// Las imagenes que bajan con el cliente generico de Android (Dalvik) no se tocan: ese lo usan
// muchas otras apps para las vistas previas
const APP_HAVEN = /^Haven-(?:Android|iOS)\/|HavenMobile/i;
const appHaven = (ua) => APP_HAVEN.test(String(ua || ''));
const mensajeAppHaven = () => `Esta app no es la de ${appName()}. Bajá la app de ${appName()} desde ${publicUrl || ''}/puente/descargar`;
function appAjena(req) {
  const h = req.headers;
  // En un marco: solo adentro de las paginas propias (la ventanita de mensajes de la web y del foro, barra.js)
  if (h['sec-fetch-dest'] === 'iframe') return !['same-origin', 'same-site'].includes(h['sec-fetch-site']);
  const app = String(h['x-requested-with'] || ''); // el nombre de la app de Android que abre la pagina (si lo manda)
  if (/haven/i.test(app)) return true;
  const ua = String(h['user-agent'] || '');
  // La de Android de CV Chat desde la 1.1.0 es un WebView propio: se marca con "CVChatApp/" (apps/android, Lanzador)
  if (APP_ANDROID_PROPIA.test(ua) && (!app || app === 'club.circulovicioso.chat')) return false;
  // La app de escritorio de Haven (Electron, como la de CV Chat, que se marca con "CVChat/")
  if (/ Electron\//.test(ua) && !/ CVChat\//.test(ua)) return true;
  return /; wv\)/.test(ua) && !NAVEGADOR_DE_RED.test(ua);
}

// Un enlace a un mensaje o canal de Discord, o a CV Chat mismo (para su vista previa: vistaPrevia)
function isMessageLink(enlace) {
  let target;
  try { target = new URL(enlace); } catch { return false; }
  if (/^(?:(?:ptb|canary)\.)?discord(?:app)?\.com$/i.test(target.hostname) && target.pathname.startsWith('/channels/')) return true;
  let own = null;
  try { own = publicUrl ? new URL(publicUrl).hostname : null; } catch { /* sin PUBLIC_URL */ }
  return !!own && target.hostname === own && /^\/app(?:\.html)?$/.test(target.pathname);
}

// Canales de Discord que ve cualquiera del servidor y esta cuenta todavia no (para el aviso de vincular)
function abiertosSinVincular() {
  try { const a = require('./accesos.js'); return a.isEnabled() && a.openToUnlinked(); } catch { return false; }
}
function hiddenChannels(havenUserId) {
  let locked = new Set();
  try { locked = require('./accesos.js').lockedChannelIds(); } catch { /* sin accesos */ }
  const rows = db.prepare(`SELECT id FROM channels WHERE discord_channel_id IS NOT NULL AND is_dm = 0 AND parent_channel_id IS NULL
    AND id NOT IN (SELECT channel_id FROM channel_members WHERE user_id = ?)`).all(havenUserId);
  return rows.filter(r => !locked.has(r.id)).length;
}

function sessionUser(req) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const decoded = token ? verifyToken(token) : null;
  if (!decoded || !decoded.id) return null;
  // Una cuenta baneada no usa nada de esto (Haven ya le corta el chat; su sesion sigue firmada)
  try { if (db.prepare('SELECT 1 FROM bans WHERE user_id = ?').get(decoded.id)) return null; } catch { /* sin la tabla */ }
  return db.prepare('SELECT id, username, display_name FROM users WHERE id = ?').get(decoded.id) || null;
}

// Reacciones rapidas del menu del celular (web/aviso.js), como la fila de
// Discord: las que mas usa la persona y, para completar, las mas usadas del
// servidor. Los emojis del servidor van con su imagen.
const FREQ_N = 7, FREQ_TTL_MS = 10 * 60 * 1000;
const freqCache = new Map(); // user id (0 = servidor) -> { at, list }
function topReactions(userId) {
  const hit = freqCache.get(userId);
  if (hit && Date.now() - hit.at < FREQ_TTL_MS) return hit.list;
  const list = (userId
    ? db.prepare('SELECT emoji, COUNT(*) n FROM reactions WHERE user_id = ? GROUP BY emoji ORDER BY n DESC LIMIT 40').all(userId)
    : db.prepare('SELECT emoji, COUNT(*) n FROM reactions GROUP BY emoji ORDER BY n DESC LIMIT 40').all()).map(r => r.emoji);
  freqCache.set(userId, { at: Date.now(), list });
  return list;
}
function frequentReactions(userId, n = FREQ_N) {
  const custom = new Map(db.prepare('SELECT name, filename FROM custom_emojis').all().map(r => [r.name, r.filename]));
  const out = [], seen = new Set();
  for (const e of [...topReactions(userId), ...topReactions(0), '👍', '❤️', '😂', '😮', '😢', '🔥', '👀']) {
    if (out.length >= n || seen.has(e)) continue;
    const m = /^:([a-z0-9_-]+):$/.exec(e);
    if (m && !custom.has(m[1])) continue; // emoji que ya no existe
    seen.add(e);
    out.push(m ? { emoji: e, url: '/uploads/' + custom.get(m[1]) } : { emoji: e });
  }
  return out;
}

// Quien reacciono a un mensaje, por emoji, como la ventana de Discord (web/aviso.js).
// Las de Discord salen persona por persona (reacciones.js las consulta a Discord
// la primera vez y despues las mantiene al dia).
function canSeeMessage(user, messageId) {
  const m = db.prepare('SELECT channel_id FROM messages WHERE id = ?').get(messageId);
  if (!m) return false;
  const admin = db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id);
  if (admin && admin.is_admin) return true;
  return !!db.prepare('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?').get(m.channel_id, user.id);
}
async function whoReacted(user, messageId) {
  if (!canSeeMessage(user, messageId)) return null;
  const reacciones = require('./reacciones.js');
  try { if (await reacciones.refreshFromDiscord(messageId)) reacciones.emitReactions(messageId); } catch { /* sin Discord: lo que ya se sabe */ }
  return reacciones.reactorsOf(messageId, user.id);
}
// La aplicacion avisa que mensajes se estan viendo; los que tienen reacciones de
// Discord sin consultar se consultan (de a uno) y se actualizan para todos.
function reviewReactions(user, ids) {
  const reacciones = require('./reacciones.js');
  let n = 0;
  for (const id of ids) {
    if (!reacciones.needsReview(id) || !canSeeMessage(user, id)) continue;
    n++;
    reacciones.refreshFromDiscord(id).then(changed => { if (changed) reacciones.emitReactions(id); }).catch(() => {});
  }
  return n;
}

const STATIC = path.join(__dirname, 'web');
async function handle(req, res) {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname;
  const json = jsonDe(p, u);
  require('./origenes.js').alServirPagina(req, res, p, u); // (la pagina propia de un juego: por donde llego)
  // Lo que es solo para cuentas con el email confirmado (confirmados.js). Antes que nada: ningun modulo tiene que mirarlo
  if (p.startsWith('/puente/api/')) {
    const freno = confirmados.frenoWeb(req, p, (r) => sessionUser(r) || cuenta.userFromCookie(r));
    if (freno) { cuenta.cors(req, res); json(res, 403, freno); req.resume(); return; }
  }
  // Las imagenes propias tambien contestan a HEAD (X y otros lectores de vistas previas preguntan asi
  // primero; con un error dejan la tarjeta vacia). Se atiende como GET: Node no manda el cuerpo de un HEAD
  if (req.method === 'HEAD' && !p.startsWith('/puente/api/') && /\.(png|jpe?g|webp|gif|ico)$/i.test(p)) req.method = 'GET';
  if (p.startsWith('/puente/vista/')) {
    const r = await require('./vistas.js').handle(req, res, p, u, { send });
    if (r !== false) return;
  }
  if (p.startsWith('/puente/api/auth/codigo')) {
    const r = await dospasos.handle(req, res, p, { json, readJson });
    if (r !== false) return;
  }
  // "Dejar de recibir" el resumen de los domingos, desde el mail (resumen-semanal.js)
  if (p === '/puente/resumen/baja') {
    const r = await require('./resumen-semanal.js').handle(req, res, p, u, { json });
    if (r !== false) return;
  }

  // Mensajes directos que quedaron con una sola persona porque la otra cuenta se elimino. Haven los
  // muestra como "con vos mismo" (usa al propio usuario cuando no hay otro miembro); aviso.js los
  // marca con el nombre anotado en puente_dm_huerfanos o, si no hay, como "Cuenta eliminada".
  // Solo las conversaciones del que pregunta: no se expone ninguna ajena.
  if (p === '/puente/api/dm/huerfanos' && req.method === 'GET') {
    const yo = sessionUser(req);
    if (!yo) return json(res, 401, { error: 'sin sesion' });
    const huerfanos = db.prepare(`
      SELECT c.id, c.code, h.nombre, h.peer_id, h.peer_public_key
      FROM channels c
      LEFT JOIN puente_dm_huerfanos h ON h.code = c.code
      WHERE c.is_dm = 1 AND COALESCE(c.is_group, 0) = 0 AND COALESCE(c.is_self_dm, 0) = 0
        AND (SELECT COUNT(*) FROM channel_members m WHERE m.channel_id = c.id) = 1
        AND EXISTS (SELECT 1 FROM channel_members m WHERE m.channel_id = c.id AND m.user_id = ?)
    `).all(yo.id);
    // Si quedaron mensajes de la persona que se fue (Haven los deja sin autor si no pidio borrarlos)
    // y si este usuario saco la conversacion de su lista. No se cuentan huecos: no hay forma de
    // saber cuantos mensajes de esa persona se borraron sin confundirlos con los de otros canales.
    const suyos = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE channel_id = ? AND user_id IS NULL');
    const oculto = db.prepare('SELECT 1 FROM puente_dm_ocultos WHERE user_id = ? AND code = ?');
    for (const h of huerfanos) {
      h.quedanSuyos = suyos.get(h.id).n > 0;
      h.oculto = !!oculto.get(yo.id, h.code);
      delete h.id;
    }
    return json(res, 200, { huerfanos });
  }
  // Solicitudes de mensajes y bloqueos (solicitudes.js)
  if (p.startsWith('/puente/api/dm/solicitudes') || p === '/puente/api/dm/bloquear') {
    const r = await require('./solicitudes.js').handle(req, res, p, { json, readJson, sessionUser });
    if (r !== false) return;
  }
  // "Ocultar de mi lista" / "Mostrar" una conversacion con una cuenta eliminada. Solo las propias.
  if (p === '/puente/api/dm/huerfanos/ocultar' && req.method === 'POST') {
    const yo = sessionUser(req);
    if (!yo) return json(res, 401, { error: 'sin sesion' });
    const body = await readJson(req).catch(() => null);
    const code = body && typeof body.code === 'string' ? body.code : '';
    if (!/^[a-f0-9]{8}$/i.test(code)) return json(res, 400, { error: 'conversacion' });
    const es = db.prepare(`
      SELECT 1 FROM channels c
      WHERE c.code = ? AND c.is_dm = 1 AND COALESCE(c.is_group, 0) = 0
        AND (SELECT COUNT(*) FROM channel_members m WHERE m.channel_id = c.id) = 1
        AND EXISTS (SELECT 1 FROM channel_members m WHERE m.channel_id = c.id AND m.user_id = ?)
    `).get(code, yo.id);
    if (!es) return json(res, 404, { error: 'conversacion' });
    if (body.oculto === false) db.prepare('DELETE FROM puente_dm_ocultos WHERE user_id = ? AND code = ?').run(yo.id, code);
    else db.prepare('INSERT OR IGNORE INTO puente_dm_ocultos (user_id, code, desde) VALUES (?, ?, ?)').run(yo.id, code, Date.now());
    return json(res, 200, { ok: true });
  }

  if (req.method === 'GET' && (p === '/puente/vincular' || p === '/puente/vincular.js' || p === '/puente/aviso.js' || p === '/puente/login.js' || p === '/puente/instalar.js' || p === '/puente/vincular.css' || p === '/puente/login.css' || p === '/puente/email.js' || p === '/puente/olvide.js' || p === '/puente/olvide' || p === '/puente/entrar' || p === '/puente/entrar.js' || p === '/puente/historia' || p === '/puente/historia.js' || p === '/puente/historia.css' || p === '/puente/descargar' || p === '/puente/descargar.js' || p === '/puente/descargar.css' || p === '/puente/barra.js' || p === '/puente/cv-i18n.js' || p === '/puente/barra.css' || p === '/puente/wiki.js' || p === '/puente/wiki.css' || p === '/puente/codigo.js' || p === '/puente/origen.js' || p === '/puente/afuera.js' || p === '/puente/juegos' || p === '/puente/juegos-en' || p === '/puente/juegos.js' || p === '/puente/juegos.css' || p === '/puente/capa2-admin' || p === '/puente/capa2-admin.js' || p === '/puente/capa2-admin.css' || p === '/puente/economia-admin' || p === '/puente/economia-admin.js' || p === '/puente/economia-admin.css' || p === '/puente/economia' || p === '/puente/economia.js' || p === '/puente/economia.css')) {
    const file = p === '/puente/juegos' || p === '/puente/juegos-en' ? 'juegos.html' : p === '/puente/capa2-admin' ? 'capa2-admin.html' : p === '/puente/economia-admin' ? 'economia-admin.html' : p === '/puente/economia' ? 'economia.html' : p === '/puente/descargar' ? 'descargar.html' : p === '/puente/vincular' ? 'vincular.html' : p === '/puente/olvide' ? 'olvide.html' : p === '/puente/entrar' ? 'entrar.html' : p === '/puente/historia' ? 'historia.html' : p.slice('/puente/'.length);
    const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'application/javascript';
    // Los .js y .css se guardan ya armados (aviso.js pesa 1 MB) y van con una huella (ETag): el
    // navegador pregunta siempre (no-cache, asi nunca usa uno viejo) y si no cambio recibe un 304
    // de pocos bytes y usa el que ya tiene, sin volver a bajarlo ni a compilarlo. Pedidos con su version en la direccion
    // (?v=, la que les pone la pagina del chat: conVersiones), se guardan sin preguntar
    const guardable = !file.endsWith('.html');
    const clave = guardable ? claveArmado(file) : null;
    const cache = clave && versionPedida(req) === versionDe(clave) ? GUARDAR_SIEMPRE : 'no-cache';
    const guardado = clave && armados.get(file);
    if (guardado && guardado.clave === clave) {
      if (mismaHuella(req.headers['if-none-match'], guardado.etag)) {
        res.writeHead(304, { ETag: guardado.etag, 'Cache-Control': cache });
        return res.end();
      }
      return send(res, 200, type, guardado.body, { ETag: guardado.etag, 'Cache-Control': cache });
    }
    let body = fs.readFileSync(path.join(STATIC, file));
    // Titulo de la pestana (PUENTE_TITULO): se escribe en aviso.js y login.js al servirlos.
    if (file.endsWith('.js')) {
      // Solo letras, numeros, espacios y signos simples (va dentro de un string de JS).
      const title = String(process.env.PUENTE_TITULO || '').replace(/[^\p{L}\p{N} ._!?¡¿-]/gu, '').slice(0, 60);
      // Canales que se abren al entrar por primera vez (PUENTE_CANAL_INICIO): nombres separados por comas.
      const start = String(process.env.PUENTE_CANAL_INICIO || '').replace(/[^\p{L}\p{N}_,-]/gu, '').slice(0, 200);
      body = body.toString('utf8').replace(/__PUENTE_TITULO__/g, title).replace(/__PUENTE_CANAL_INICIO__/g, start);
      // Los juegos, para afuera.js, instalar.js y login.js (corren antes que Haven y no pueden esperar al registro)
      if (body.includes('/*__PUENTE_JUEGOS__*/null')) { const pj = registro().paraPaginas(); body = body.replace(/\/\*__PUENTE_JUEGOS__\*\/null/g, () => pj); }
      // La app de Android ya publicada en Google Play (tester-play.js), para instalar.js: el cartel lleva directo a Play
      if (body.includes('/*__PUENTE_PLAY__*/false')) body = body.replace(/\/\*__PUENTE_PLAY__\*\/false/g, () => (playPublicada() ? 'true' : 'false'));
    }
    // Nombre de la app ("CV Chat") en las paginas y sus textos, en vez de "Haven"
    if (file.endsWith('.html') || file.endsWith('.js')) {
      const app = file.endsWith('.html')
        ? appName().replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
        : appName().replace(/[\\'"`\r\n<>]/g, ''); // va dentro de un string de JS
      body = body.toString('utf8').replace(/__PUENTE_APP__/g, app);
    }
    // La vuelta de Discord y "¿Olvidaste tu contraseña?", en ingles como la pantalla de entrar (o con ?en=1, el enlace
    // del mail en ingles): entrar-en.js
    if ((file === 'entrar.html' || file === 'olvide.html') && (u.searchParams.get('en') === '1' || entrarEn.quiere(req))) body = entrarEn.paginaPropia(body);
    // El panel de la economia al compartir su enlace (WhatsApp, X, Telegram): su titulo, su texto y su tarjeta
    if (file === 'economia.html') {
      body = tarjetaEconomia(body.toString('utf8'));
      const quien = lectorDe(req); if (quien) log(`tarjeta: ${quien} leyo ${String(req.url || '').slice(0, 120)}`);
    }
    // La pagina de descargas: la app de Android, en prueba (los pasos de /tester) o ya publicada en Google Play
    // (tester-play.js: cambia sola el dia que sale; las .html se arman en cada pedido)
    if (file === 'descargar.html') {
      const pub = playPublicada();
      body = body.toString('utf8')
        .replace('__ANDROID_HREF__', pub ? 'https://play.google.com/store/apps/details?id=club.circulovicioso.chat' : 'https://circulovicioso.club/tester?de=chat-descargar')
        .replace('__ANDROID_BOTON__', pub ? 'Bajala de Google Play' : 'Sumate como tester')
        .replace('__ANDROID_TEXTO__', pub ? 'La app de Android está en <b>Google Play</b>: instalala con la cuenta de Google de tu celular. Se actualiza sola y te avisa cuando te escriben.'
          : 'La app de Android está en prueba en <b>Google Play</b>: se baja sumándote como tester, en 3 pasos y con la cuenta de Google de tu celular.');
    }
    // La pagina de los juegos (juegos.html) se ve en juegos.<dominio> y lleva al chat (PUBLIC_URL). En ingles, en
    // juegos.<dominio>/en (juegos-en.js), y a cada persona se la lleva a la de su idioma
    if (file === 'juegos.html') {
      const chat = String(publicUrl || '').replace(/\/+$/, '').replace(/["<>&]/g, '');
      const en = p === '/puente/juegos-en', enIng = require('./juegos-en.js'), origen = chat.replace(/^(https?:\/\/)chat\./, '$1juegos.');
      if (require('./traducciones.js').alSuyo(req, res, { actual: en ? 'en' : 'es', otra: origen + (en ? '/' : '/en'), lista: true, navegador: true, q: u.searchParams })) return;
      // todos los juegos (los que tienen su tapa apaisada y estan abiertos a todos): primero los de "pagina", en ese
      // orden, y despues los demas por "orden". Los que no se juegan como invitado llevan el cartel "Solo usuarios": al
      // elegirlo, login.js lo dice e invita a crear la cuenta
      const e = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const R = registro();
      const pj = R.lista().filter((j) => j.enlace && R.tapaDe(j) && R.abierto(j)).sort((a, b) => (a.pagina || 1e6) - (b.pagina || 1e6) || a.orden - b.orden);
      // (puente-sala-vivo: lo que pasa ahora en ese juego, lo pone juegos.js)
      // Las tapas achicadas al tamaño en que se ven (la velocidad, miniaturas.js: ?w=320 y 640; la original para
      // pantallas grandes de alta definicion)
      const tapaImg = (u) => {
        if (!/^\/puente\/tapas\/[a-z0-9-]{2,24}\.jpg(?:\?v=[\w.-]+)?$/.test(u)) return `src="${e(u)}"`;
        const q = u.includes('?') ? '&' : '?';
        return `src="${e(u + q + 'w=640')}" srcset="${e(u + q + 'w=320')} 320w, ${e(u + q + 'w=640')} 640w, ${e(u)} 1200w" sizes="(max-width: 599px) calc(50vw - 17px), (max-width: 1088px) calc(50vw - 28px), 516px" decoding="async"`;
      };
      // CV Hotel se prueba sin cuenta en su propio dominio: para quien llega sin sesion (y para los buscadores), su tarjeta
      // va ahi; con la sesion, juegos.js la deja como las demas (data-chat: el enlace al chat)
      const prueba = (j) => (j.id === 'hotel' && /^https?:\/\/chat\./.test(chat) ? chat.replace(/^(https?:\/\/)chat\./, '$1hotel.') + '/' : '');
      const lista = pj.map((j) => `      <a class="puente-sala-juego${j.invitados ? '' : prueba(j) ? ' prueba' : ' solo'}" data-juego="${e(j.id)}" ${prueba(j) ? `href="${prueba(j)}" data-chat="__CHAT__/app?juegos=${e(j.enlace.param)}"` : `href="__CHAT__/app?juegos=${e(j.enlace.param)}"`}><span class="puente-sala-tapa"><img ${tapaImg(String(j.enlace.imagen || ''))} alt="${e(en ? enIng.nombre(j) : j.nombre)}" width="1200" height="630"></span><span class="puente-sala-txt"><b>${e(en ? enIng.nombre(j) : j.nombre)}</b><small>${e(en ? enIng.sub(j) : j.sub)}</small><small class="puente-sala-vivo" hidden></small></span><span class="puente-sala-jugar">${en ? enIng.boton(j.invitados ? 'jugar' : prueba(j) ? 'prueba' : 'solo') : j.invitados ? 'Jugar' : prueba(j) ? 'Probar sin cuenta' : 'Solo usuarios'}</span></a>`).join('\n');
      // (la descripcion dice "sin registrarte": ahi van solo los que se juegan como invitado)
      const nombres = e((en ? enIng.y : yNombres)(pj.filter((j) => j.invitados).map((j) => (en ? enIng.nombre(j) : j.nombre))));
      // La vista previa de la pagina al compartirla: la tarjeta de CV Juegos (tapas/juegos-tarjeta.jpg, propia de cada
      // servidor), si esta; si no, la de siempre (tapas/juegos.jpg, que sigue siendo la de los enlaces a Juegos del chat)
      const tarjeta = fs.existsSync(path.join(STATIC, 'tapas', 'juegos-tarjeta.jpg')) ? '/puente/tapas/juegos-tarjeta.jpg?v=' + versionTapa('juegos-tarjeta') : null;
      body = enIng.pagina(body.toString('utf8'), en, e(appName())).replace('</head>', () => enIng.datos(pj, en, (j) => prueba(j) || `__CHAT__/app?juegos=${encodeURIComponent(j.enlace.param)}`) + '\n</head>');
      if (tarjeta) body = body.replace(/__ORIGEN__\/puente\/tapas\/juegos\.jpg(?=")/g, () => '__ORIGEN__' + tarjeta);
      body = body.replace('__JUEGOS_LISTA__', () => lista).replace(/__JUEGOS_NOMBRES__/g, () => nombres).replace(/__CHAT__/g, chat).replace(/__ORIGEN__/g, origen);
      res.setHeader('Vary', 'Accept-Language, Cookie'); res.setHeader('Content-Language', en ? 'en' : 'es');
    }
    if (clave) {
      const etag = '"' + crypto.createHash('sha1').update(body).digest('base64url').slice(0, 20) + '"';
      armados.set(file, { clave, etag, body });
      if (mismaHuella(req.headers['if-none-match'], etag)) {
        res.writeHead(304, { ETag: etag, 'Cache-Control': cache });
        return res.end();
      }
      return send(res, 200, type, body, { ETag: etag, 'Cache-Control': cache });
    }
    return send(res, 200, type, body);
  }

  // Logo de la pantalla de carga: tools/puente/web/logo-carga.png (propio de cada servidor,
  // no va al repositorio); si no esta, el icono de la app
  // Imagen grande de las notificaciones (avisos.js): tools/puente/web/icono-notificacion.png,
  // propia de cada servidor (no va al repositorio); si no esta, el icono de la app
  if (p === '/puente/icono-notificacion.png' && req.method === 'GET') {
    const file = path.join(STATIC, 'icono-notificacion.png');
    if (!fs.existsSync(file)) { res.writeHead(302, { Location: '/puente/icono-192.png' }); return res.end(); }
    return send(res, 200, 'image/png', fs.readFileSync(file), { 'Cache-Control': 'public, max-age=604800' });
  }

  // Iconos del Marketplace, Juegos, el foro y los mensajes directos en la columna de la izquierda:
  // tools/puente/web/icono-<cual>.webp, propios de cada servidor (no van al repositorio); si no estan,
  // aviso.js usa los dibujados
  const icoCol = req.method === 'GET' && /^\/puente\/icono-(mercado|juegos|foro|mensajes)\.webp$/.exec(p);
  if (icoCol) {
    const file = path.join(STATIC, 'icono-' + icoCol[1] + '.webp');
    if (!fs.existsSync(file)) return send(res, 404, 'text/plain; charset=utf-8', 'Sin icono');
    return send(res, 200, 'image/webp', fs.readFileSync(file), { 'Cache-Control': 'public, max-age=604800' });
  }

  const arteHist = (req.method === 'GET' || req.method === 'HEAD') && /^\/puente\/(conejo-cvcoin|monos-tribu|lagarto-overo|bosque-oregon|ingeniero|canales-mono|historia-musica)\.(webp|mp4|mp3)$/.exec(p);
    if (arteHist) {
      const file = path.join(STATIC, arteHist[1] + '.' + arteHist[2]);
    if (!fs.existsSync(file)) return send(res, 404, 'text/plain; charset=utf-8', 'Sin arte');
    const ct = arteHist[2] === 'mp4' ? 'video/mp4' : arteHist[2] === 'mp3' ? 'audio/mpeg' : 'image/webp';
    const buf = fs.readFileSync(file);
      return send(res, 200, ct, req.method === 'HEAD' ? Buffer.alloc(0) : buf, { 'Cache-Control': 'public, max-age=604800', 'Content-Length': String(buf.length) });
  }
  if (p === '/puente/logo-carga.png' && req.method === 'GET') {
    const file = path.join(STATIC, 'logo-carga.png');
    if (!fs.existsSync(file)) { res.writeHead(302, { Location: '/puente/icono-512.png' }); return res.end(); }
    // (?w=<ancho>: achicado en WebP para la pantalla de entrar y la de carga, miniaturas.js; si no se puede, el original)
    const w = Number(u.searchParams.get('w')) || 0;
    if (w && await require('./miniaturas.js').serveWeb(req, res, 'logo-carga.png', w, 'public, max-age=604800')) return;
    return send(res, 200, 'image/png', fs.readFileSync(file), { 'Cache-Control': 'public, max-age=604800' });
  }

  // Dibujos de las cartas del truco: tools/puente/web/cartas/<palo>-<n>.webp y dorso.webp, propios de
  // cada servidor (no van al repositorio); si no estan, el juego usa las cartas simples
  const naipe = req.method === 'GET' && /^\/puente\/cartas\/((?:espada|basto|oro|copa)-(?:[1-7]|1[012])|dorso|banner)\.webp$/.exec(p);
  if (naipe) {
    const file = path.join(STATIC, 'cartas', naipe[1] + '.webp');
    if (!fs.existsSync(file)) return send(res, 404, 'text/plain; charset=utf-8', 'Sin dibujo');
    return send(res, 200, 'image/webp', fs.readFileSync(file), { 'Cache-Control': 'public, max-age=604800' });
  }

  // La letra de CV (Inter, la misma del chat: /app/public/fonts) para todas las paginas del club (barra.css): desde un
  // solo lugar, asi el navegador la baja una vez para todas (las paginas del club son el mismo sitio y comparten lo
  // guardado). Con permiso para cualquier pagina (es una letra libre) y guardada un año (no cambia)
  const letra = req.method === 'GET' && /^\/puente\/letras\/(inter-latin(?:-ext)?-wght-normal)\.woff2$/.exec(p);
  if (letra) {
    let buf = null;
    try { buf = fs.readFileSync(path.join('/app/public/fonts', letra[1] + '.woff2')); } catch { /* no esta */ }
    if (!buf) return send(res, 404, 'text/plain; charset=utf-8', 'Sin letra');
    return send(res, 200, 'font/woff2', buf, { 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' });
  }

  // Vista previa de los enlaces a los juegos (og:image): tools/puente/web/tapas/<juego>.jpg (y chat.jpg, la del chat, foro.jpg, la del foro,
  // economia.jpg, la del panel de la economia, y <seccion>-tarjeta.jpg, la de una seccion al compartir su pagina: juegos-tarjeta.jpg,
  // marketplace-tarjeta.jpg), propias de cada servidor (las arma tools/mazo-pixel/tapas-enlace.js); si no estan, va el logo
  const tapa = req.method === 'GET' && /^\/puente\/tapas\/([a-z0-9-]{2,24})\.jpg$/.exec(p);
  if (tapa && (tapa[1] === 'juegos' || tapa[1] === 'chat' || tapa[1] === 'foro' || tapa[1] === 'economia' || /^[a-z0-9]+-tarjeta$/.test(tapa[1]) || registro().lista().some((j) => registro().tapaDe(j) === tapa[1]))) {
    const file = path.join(STATIC, 'tapas', tapa[1] + '.jpg');
    const quien = lectorDe(req);
    if (!fs.existsSync(file)) { if (quien) warn(`tarjeta: ${quien} pidio ${p} y no esta`); return send(res, 404, 'text/plain; charset=utf-8', 'Sin imagen'); }
    if (quien) log(`tarjeta: ${quien} bajo la imagen ${p} (${req.method}${req.headers.range ? ', ' + req.headers.range : ''})`);
    // (?w=<ancho>: achicada en WebP para las paginas del club, miniaturas.js; las vistas previas de los enlaces piden
    // la original, sin ?w)
    const w = !quien && Number(u.searchParams.get('w')) || 0;
    if (w && await require('./miniaturas.js').serveWeb(req, res, 'tapas/' + tapa[1] + '.jpg', w, 'public, max-age=86400')) return;
    return send(res, 200, 'image/jpeg', fs.readFileSync(file), { 'Cache-Control': 'public, max-age=86400' });
  }

  // Pool (pool.js): su pantalla (juego.js y juego.css), su tapa y sus sonidos (taco, bola, tronera, tunel y
  // campana .wav, propios del servidor: no van al repositorio), en web/pool/. Con huella, como aviso.js
  const plArch = req.method === 'GET' && /^\/puente\/pool\/(juego\.js|juego\.css|tapa\.jpg|(?:taco|bola|tronera|tunel|campana)\.wav)$/.exec(p);
  if (plArch) {
    const file = path.join(STATIC, 'pool', plArch[1]);
    let st; try { st = fs.statSync(file); } catch { return send(res, 404, 'text/plain', 'No está'); }
    const etag = '"' + st.size.toString(36) + '-' + Math.round(st.mtimeMs).toString(36) + '"';
    if (mismaHuella(req.headers['if-none-match'], etag)) { res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' }); return res.end(); }
    const tipo = { js: 'application/javascript', css: 'text/css', jpg: 'image/jpeg', wav: 'audio/wav' }[plArch[1].split('.').pop()];
    let body = fs.readFileSync(file);
    if (plArch[1] === 'juego.js') body = body.toString('utf8').replace(/__PUENTE_APP__/g, appName().replace(/[\\'"`\r\n<>]/g, ''));
    return send(res, 200, tipo, body, { ETag: etag, 'Cache-Control': 'no-cache' });
  }

  // Truco y Ajedrez (truco.js, ajedrez.js): su pantalla (juego.js y su estilo, juego.css; cada uno tiene su repositorio
  // aparte), en web/<juego>/. Con huella, como aviso.js
  const trArch = req.method === 'GET' && /^\/puente\/(truco|ajedrez)\/(juego\.(?:js|css))$/.exec(p);
  if (trArch) {
    const file = path.join(STATIC, trArch[1], trArch[2]);
    let st; try { st = fs.statSync(file); } catch { return send(res, 404, 'text/plain', 'No está'); }
    const etag = '"' + st.size.toString(36) + '-' + Math.round(st.mtimeMs).toString(36) + '"';
    if (mismaHuella(req.headers['if-none-match'], etag)) { res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' }); return res.end(); }
    if (trArch[2] === 'juego.css') return send(res, 200, 'text/css', fs.readFileSync(file), { ETag: etag, 'Cache-Control': 'no-cache' });
    const body = fs.readFileSync(file).toString('utf8').replace(/__PUENTE_APP__/g, appName().replace(/[\\'"`\r\n<>]/g, ''));
    return send(res, 200, 'application/javascript', body, { ETag: etag, 'Cache-Control': 'no-cache' });
  }

  // Las direcciones propias de los juegos, de sus modulos de servidor (juegos-registro.js conRutas): el pase de
  // BACITY (/puente/api/bacity/entrada), las voces grabadas de WORGS (/puente/api/worgs/voz, /puente/worgs/voz/...)
  if (p.startsWith('/puente/')) {
    let rutas = [];
    try { rutas = registro().conRutas(); } catch (err) { warn('juegos: rutas:', err.message); }
    for (const m of rutas) {
      if (!m.rutas.some(r => (r.endsWith('/') ? p.startsWith(r) : p === r))) continue;
      const r = await m.handle(req, res, p, u, { sessionUser, json, send });
      if (r !== false) return;
    }
  }

  // Curveball: el juego (juego.html, juego.js, juego.css y tapa.jpg), en web/curveball/. Se sirve solo
  // lo que esta adentro de esa carpeta y con los tipos conocidos, como WORGS. Con huella, como aviso.js.
  const cbArch = req.method === 'GET' && /^\/puente\/curveball\/(juego\.html|juego\.js|juego\.css|tapa\.jpg)$/.exec(p);
  if (cbArch) {
    const file = path.join(STATIC, 'curveball', cbArch[1]);
    let st; try { st = fs.statSync(file); } catch { return send(res, 404, 'text/plain; charset=utf-8', 'No está'); }
    const ext = cbArch[1].split('.').pop();
    const tipo = { html: 'text/html; charset=utf-8', js: 'application/javascript; charset=utf-8', css: 'text/css; charset=utf-8', jpg: 'image/jpeg' }[ext];
    const cache = ext === 'jpg' ? 'public, max-age=604800' : 'no-cache';
    const etag = '"' + st.size.toString(36) + '-' + Math.round(st.mtimeMs).toString(36) + '"';
    if (cache === 'no-cache' && mismaHuella(req.headers['if-none-match'], etag)) { res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' }); return res.end(); }
    return send(res, 200, tipo, fs.readFileSync(file), { ETag: etag, 'Cache-Control': cache });
  }

  // Para el monitor de afuera (UptimeRobot, por palabra clave): dice "respaldo ok" solo si el ultimo respaldo salio
  // bien y tiene menos de 36 horas (deploy/servidor/haven-backup.sh lo anota en haven-data/puente-respaldo.json).
  // Publico y sin detalles.
  if (p === '/puente/salud-respaldo' && req.method === 'GET') {
    let r = null;
    try { r = JSON.parse(fs.readFileSync('/data/puente-respaldo.json', 'utf8')); } catch { /* todavia no hay */ }
    const bien = !!(r && r.ok) && !!r.fecha && Date.now() - Date.parse(r.fecha) <= 36 * 3600e3;
    return send(res, 200, 'text/plain; charset=utf-8', bien ? 'respaldo ok' : 'respaldo con problemas', { 'Cache-Control': 'no-store' });
  }

  // El registro de los Juegos (juegos-registro.js): las fichas que deja cada juego al instalarse, y los archivos
  // de los juegos que no tienen su propia ruta aca (las carpetas de abajo siguen con la suya)
  if (req.method === 'GET' && (p === '/puente/api/juegos/registro' || /^\/puente\/[a-z0-9-]{2,24}\/[^/]+$/.test(p))) {
    const yaServidas = new Set(['truco', 'ajedrez', 'misionrisk', 'pool', 'curveball', 'worgs', 'shoppa', 'cartas', 'tapas', 'descargas', 'fuentes', 'vista', 'tema', 'api']);
    if (require('./juegos-registro.js').handle(req, res, p, { json, send, appName, mismaHuella, yaServidas })) return;
  }

  // WORGS: el juego (juego.html, motor.js, mapas.js...) y la pagina de prueba de la fisica, en web/worgs/.
  // Se sirve solo lo que esta adentro de esa carpeta y con los tipos conocidos. /puente/shoppa/ (el nombre de antes)
  // sigue andando, para los enlaces viejos. (Proyecto Gusanos se saco.)
  const carpetaJuego = req.method === 'GET' && /^\/puente\/(worgs|shoppa)\//.exec(p);
  if (carpetaJuego) {
    let rel = p.slice(('/puente/' + carpetaJuego[1] + '/').length);
    try { rel = decodeURIComponent(rel); } catch { return send(res, 400, 'text/plain; charset=utf-8', 'Ruta inválida'); }
    if (rel === '') rel = 'index.html';
    const raiz = path.join(STATIC, 'worgs');
    const file = path.join(raiz, rel);
    const dentro = file.startsWith(raiz + path.sep);
    if (!dentro || !/^(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+$/.test(rel) || rel.split('/').some(x => x === '.' || x === '..')) {
      return send(res, 404, 'text/plain; charset=utf-8', 'No encontrado');
    }
    let st; try { st = fs.statSync(file); } catch { return send(res, 404, 'text/plain; charset=utf-8', 'No encontrado'); }
    if (!st.isFile()) return send(res, 404, 'text/plain; charset=utf-8', 'No encontrado');
    const ext = rel.slice(rel.lastIndexOf('.') + 1).toLowerCase();
    const tipo = { html: 'text/html', css: 'text/css', js: 'application/javascript', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', wav: 'audio/wav' }[ext] || 'application/octet-stream';
    const cache = /^(png|jpe?g|webp|wav)$/.test(ext) ? 'public, max-age=604800' : 'no-cache';
    const etag = '"' + st.size.toString(36) + '-' + Math.round(st.mtimeMs).toString(36) + '"';
    if (cache === 'no-cache' && mismaHuella(req.headers['if-none-match'], etag)) { res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' }); return res.end(); }
    return send(res, 200, tipo, fs.readFileSync(file), { ETag: etag, 'Cache-Control': cache });
  }

  // GlobalSiege (misionrisk.js): su pantalla (juego.js, juego.css y mapa.js) y el arte del juego
  // original (el mapa, las mascaras de los paises, las cartas, los dados y el sonido, de
  // tools/misionrisk/armar-arte.js) y su banner (armar-banner.js), en web/misionrisk/.
  // Van con huella, como aviso.js: el navegador pregunta siempre y si no cambio recibe un 304
  const mrArch = req.method === 'GET' && /^\/puente\/misionrisk\/(juego\.js|juego\.css|mapa\.js|mapa\.jpg|paises-[123]\.png|cartas\.png|cartitas\.png|dados\.png|ding\.wav|tapa\.jpg|banner\.webp)$/.exec(p);
  if (mrArch) {
    const file = path.join(STATIC, 'misionrisk', mrArch[1]);
    let st; try { st = fs.statSync(file); } catch { return send(res, 404, 'text/plain', 'No está'); }
    const etag = '"' + st.size.toString(36) + '-' + Math.round(st.mtimeMs).toString(36) + '"';
    if (mismaHuella(req.headers['if-none-match'], etag)) { res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' }); return res.end(); }
    const tipo = { js: 'application/javascript', css: 'text/css', jpg: 'image/jpeg', png: 'image/png', wav: 'audio/wav', webp: 'image/webp' }[mrArch[1].split('.').pop()];
    let body = fs.readFileSync(file);
    if (mrArch[1] === 'juego.js') body = body.toString('utf8').replace(/__PUENTE_APP__/g, appName().replace(/[\\'"`\r\n<>]/g, ''));
    return send(res, 200, tipo, body, { ETag: etag, 'Cache-Control': 'no-cache' });
  }

  // Las apps para descargar (pagina /puente/descargar): web/descargas/CV-Chat-Android.apk y
  // CV-Chat-Windows.exe, propias de cada servidor (no van al repositorio), con su version en
  // web/descargas/versiones.json ({ "android": "1.0.0", "windows": "1.0.0" })
  if (p === '/puente/descargas.json' && req.method === 'GET') {
    const dir = path.join(STATIC, 'descargas');
    let ver = {}; try { ver = JSON.parse(fs.readFileSync(path.join(dir, 'versiones.json'), 'utf8')); } catch { /* sin versiones */ }
    const out = {};
    for (const [k, archivo] of Object.entries(DESCARGAS)) { if (k === 'android') continue; try { out[k] = { tam: fs.statSync(path.join(dir, archivo)).size, version: ver[k] || null }; } catch { /* no esta */ } }
    return json(res, 200, out);
  }
  // La app de Android ya no se baja de aca (2026-11-22, el dueño): se baja de Google Play sumandose como tester (y, ya
  // publicada, directo de Google Play: tester-play.js)
  if (req.method === 'GET' && p === '/puente/descargas/' + DESCARGAS.android) { res.writeHead(302, { Location: playPublicada() ? 'https://play.google.com/store/apps/details?id=club.circulovicioso.chat' : 'https://circulovicioso.club/tester?de=apk', 'Cache-Control': 'no-store' }); return res.end(); }
  // (la app de Windows se actualiza sola con latest.yml y el .blockmap, de electron-builder)
  const bajar = req.method === 'GET' && /^\/puente\/descargas\/([A-Za-z0-9-]+\.(?:apk|exe|exe\.blockmap|yml))$/.exec(p);
  if (bajar && (Object.values(DESCARGAS).includes(bajar[1]) || bajar[1] === 'latest.yml' || bajar[1] === DESCARGAS.windows + '.blockmap')) {
    const file = path.join(STATIC, 'descargas', bajar[1]);
    if (!fs.existsSync(file)) return send(res, 404, 'text/plain; charset=utf-8', 'Todavía no está disponible');
    const st = fs.statSync(file);
    res.writeHead(200, { 'Content-Type': bajar[1].endsWith('.apk') ? 'application/vnd.android.package-archive' : bajar[1].endsWith('.yml') ? 'text/yaml; charset=utf-8' : 'application/octet-stream', 'Content-Length': st.size, 'Content-Disposition': `attachment; filename="${bajar[1]}"`, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(file).pipe(res);
    return;
  }

  // Version de lo que ve la app (web/aviso.js con el tema, y Haven): la app abierta la consulta
  // cada tanto y se actualiza sola cuando cambia (aviso.js, "Actualizar sola")
  if (p === '/puente/version' && req.method === 'GET') {
    return json(res, 200, appVersion());
  }

  // (CV Chat: aca estaba /puente/api/ui-fija, por donde un administrador publicaba su diseño para todos; salio con
  // tema-fijo.js en la etapa 3l, 18/12/2026: el diseño esta escrito en el chat)
  // (y con su nombre viejo, /puente/tema-fijo.js, que cargan CV Worms y CV Hotel: arranque.js, RUTAS)
  if (arranque.RUTAS.includes(p) && req.method === 'GET') {
    // (con su version en la direccion, la de la pagina del chat: se guarda; el nombre viejo y sin version, como siempre)
    const cuerpo = arranque.script();
    const fijo = p === '/puente/arranque.js' && versionPedida(req) === versionDe(cuerpo);
    return send(res, 200, 'application/javascript', cuerpo, fijo ? { 'Cache-Control': GUARDAR_SIEMPRE } : {});
  }

  // Pagina "Miembros" (web/aviso.js), como la de Discord: solo administradores
  if (p === '/puente/api/miembros' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const admin = db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id);
    if (!admin || !admin.is_admin) return json(res, 403, { error: 'solo administradores' });
    const miembros = members();
    // de donde se conecta cada uno (geo.js, aproximado por la IP)
    try { const lu = require('./geo.js').lugarDeCada(); for (const m of miembros) { const l = lu.get(m.id); if (l) m.lugar = l; } } catch (err) { console.warn('[puente] geo miembros:', err.message); }
    return json(res, 200, { miembros });
  }
  // Volver a mandarle a alguien el mail para confirmar su email (boton en "Miembros"), con los mismos
  // limites que cuando lo pide la persona
  if (p === '/puente/api/miembros/reenviar' && req.method === 'POST') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const admin = db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id);
    if (!admin || !admin.is_admin) return json(res, 403, { error: 'solo administradores' });
    if (!email.on()) return json(res, 404, { error: 'El email no está configurado en el servidor.' });
    const body = await readJson(req);
    const id = body && Number.isInteger(body.id) ? body.id : 0;
    const otro = id && db.prepare('SELECT id, is_guest FROM users WHERE id = ?').get(id);
    if (!otro || otro.is_guest) return json(res, 404, { error: 'No está esa cuenta.' });
    const r = await email.resend(id);
    return json(res, r.ok ? 200 : 400, r);
  }

  // Como salio la ultima copia de seguridad (deploy/servidor/haven-backup.sh la anota en haven-data/puente-respaldo.json):
  // solo administradores, para el aviso de la pagina "Miembros" si fallo o hace mas de un dia y medio que no hay
  if (p === '/puente/api/respaldo' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const admin = db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id);
    if (!admin || !admin.is_admin) return json(res, 403, { error: 'solo administradores' });
    let r = null;
    try { r = JSON.parse(fs.readFileSync('/data/puente-respaldo.json', 'utf8')); } catch { /* todavia no hay */ }
    const vieja = !r || !r.fecha || Date.now() - Date.parse(r.fecha) > 36 * 3600e3;
    return json(res, 200, { ok: !!(r && r.ok) && !vieja, fecha: r && r.fecha || null, error: r && r.error || (vieja ? 'No hay una copia de seguridad de las últimas 36 horas.' : null), aviso: r && r.aviso || null });
  }

  // Los emails de las cuentas, en una planilla (CSV con ";", se abre directo en Excel o
  // Google Sheets): solo administradores, desde la pagina "Miembros"
  if (p === '/puente/api/miembros/emails.csv' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const admin = db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id);
    if (!admin || !admin.is_admin) return json(res, 403, { error: 'solo administradores' });
    let rows = [];
    try {
      rows = db.prepare(`SELECT u.username, u.display_name, u.created_at, e.email, e.confirmado, e.origen, v.discord_username
                         FROM puente_emails e JOIN users u ON u.id = e.haven_user_id
                         LEFT JOIN puente_vinculos v ON v.haven_user_id = u.id
                         WHERE e.email IS NOT NULL AND e.email != '' ORDER BY u.created_at`).all();
    } catch { /* sin la tabla de emails */ }
    const cell = v => { const s = String(v == null ? '' : v); return /[;"\n\r]/.test(s) || /^[=+\-@]/.test(s) ? '"' + s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""') + '"' : s; };
    const lines = [['usuario', 'nombre', 'email', 'confirmado', 'de donde salio', 'registrado', 'discord'].join(';')];
    for (const r of rows) {
      lines.push([r.username, r.display_name || r.username, r.email, r.confirmado ? 'si' : 'no', r.origen === 'discord' ? 'Discord' : 'lo escribio',
        String(r.created_at || '').slice(0, 10), r.discord_username || ''].map(cell).join(';'));
    }
    const body = '﻿' + lines.join('\r\n') + '\r\n';
    log(`emails: ${user.username} descargo la lista (${rows.length})`);
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="emails-${new Date().toISOString().slice(0, 10)}.csv"` });
    return res.end(body);
  }

  // Personas para completar from: y mentions: del buscador (buscar.js)
  if (p === '/puente/api/buscar/personas' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    return json(res, 200, { personas: require('./buscar.js').people(u.searchParams.get('q') || '') });
  }

  // Cuales de estos mensajes son de un bot o webhook de Discord (etiqueta "APP", web/aviso.js)
  if (p === '/puente/api/apps' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const ids = [...new Set(String(u.searchParams.get('ids') || '').split(',').map(x => parseInt(x, 10)).filter(x => x > 0))].slice(0, 200);
    if (!ids.length) return json(res, 200, { apps: [] });
    const ph = ids.map(() => '?').join(',');
    let apps = [];
    try {
      apps = db.prepare(`SELECT message_id id FROM puente_apps WHERE message_id IN (${ph})
                          UNION SELECT pa.message_id FROM puente_autores pa JOIN puente_bots b ON b.discord_user_id = pa.discord_user_id
                          WHERE pa.message_id IN (${ph})`).all(...ids, ...ids).map(r => r.id);
    } catch { /* sin las tablas todavia */ }
    return json(res, 200, { apps });
  }

  if (p === '/puente/api/reacciones-frecuentes' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const n = Math.max(1, Math.min(36, parseInt(u.searchParams.get('n'), 10) || FREQ_N));
    return json(res, 200, { emojis: frequentReactions(user.id, n) });
  }

  // Avatares para la lista de mensajes directos del celular (web/aviso.js)
  if (p === '/puente/api/avatares' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const ids = String(u.searchParams.get('ids') || '').split(',').map(x => parseInt(x, 10)).filter(x => x > 0).slice(0, 200);
    const out = {};
    const q = db.prepare('SELECT id, avatar, COALESCE(display_name, username) name FROM users WHERE id = ?');
    for (const id of ids) { const r = q.get(id); if (r) out[id] = { avatar: r.avatar || null, nombre: r.name }; }
    return json(res, 200, out);
  }

  // A donde lleva un enlace a un mensaje o a un canal, de CV Chat (?id= o ?codigo=)
  // o de Discord (?discord=<mensaje>&canal=<canal o hilo>), para abrirlo aca mismo
  // (web/aviso.js). Solo si la persona puede ver ese canal; si no, la misma
  // respuesta que si no existiera.
  // Imagenes livianas para el chat (miniaturas.js): publicas, como /uploads
  if (p.startsWith('/puente/mini/') && req.method === 'GET') return require('./miniaturas.js').serve(req, res, p);

  // Embeds de Discord de estos mensajes (embeds.js), para dibujar las vistas previas al instante
  if (p === '/puente/api/embeds' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const ids = [...new Set(String(u.searchParams.get('ids') || '').split(',').map(x => parseInt(x, 10)).filter(x => x > 0))].slice(0, 100);
    return json(res, 200, await require('./embeds.js').forUser(user, ids));
  }

  // La ✕ de la vista previa de un enlace (embeds.js)
  if (p === '/puente/api/embeds/quitar' && req.method === 'POST') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const body = await readJson(req);
    const id = parseInt(body && body.id, 10);
    if (!(id > 0)) return json(res, 400, { error: 'Falta el mensaje.' });
    const r = await require('./embeds.js').quitar(user, id);
    return json(res, r.status || 200, r);
  }

  if (p === '/puente/api/mensaje' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const sp = u.searchParams, snow = v => /^\d{5,25}$/.test(v || '');
    const byMsg = db.prepare('SELECT id, channel_id, thread_id FROM messages WHERE id = ?');
    const didQ = db.prepare('SELECT id, channel_id, thread_id FROM messages WHERE discord_message_id = ?');
    const byDid = did => didQ.get(did) || didQ.get('thread-' + did) || null; // dos busquedas por el indice (con OR recorre todo)
    let m = null, chId = null;
    const id = parseInt(sp.get('id'), 10);
    if (id > 0) m = byMsg.get(id) || null;
    else if (snow(sp.get('discord'))) m = byDid(sp.get('discord'));
    if (m) chId = m.channel_id;
    else if (/^[a-f0-9]{8}$/i.test(sp.get('codigo') || '')) chId = (db.prepare('SELECT id FROM channels WHERE code = ?').get(sp.get('codigo')) || {}).id || null;
    if (!chId && snow(sp.get('canal'))) {
      const c = db.prepare('SELECT id FROM channels WHERE discord_channel_id = ?').get(sp.get('canal'));
      if (c) chId = c.id;
      else { m = byDid(sp.get('canal')); if (m) chId = m.channel_id; } // un hilo: su mensaje de origen
    }
    const ch = chId ? db.prepare('SELECT id, code, name, is_dm FROM channels WHERE id = ?').get(chId) : null;
    const admin = (db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id) || {}).is_admin;
    const member = ch && db.prepare('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?').get(ch.id, user.id);
    if (!ch || !(member || (admin && !ch.is_dm))) return json(res, 404, { error: 'no esta' });
    const out = { codigo: ch.code, canal: ch.is_dm ? null : ch.name, mensaje: m ? m.id : null, hilo: m && m.thread_id ? m.thread_id : null };
    // Con &vista=1, un pedacito del canal (o de alrededor del mensaje) para mostrar debajo del enlace (aviso.js)
    if (sp.get('vista') === '1' && !ch.is_dm) { try { out.vista = require('./vistas.js').pedacitoDatos(ch, m ? m.id : null, sp.get('en') === '1'); } catch (err) { warn('vistas: pedacito:', err.message); } }
    return json(res, 200, out);
  }

  // Canales con candadito en la lista (accesos.js): solo de los canales que la persona ya ve
  if (p === '/puente/api/canales-cerrados' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const locked = require('./accesos.js').lockedChannelIds();
    const admin = db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id);
    const rows = admin && admin.is_admin
      ? db.prepare('SELECT id, code FROM channels WHERE is_dm = 0').all()
      : db.prepare('SELECT c.id, c.code FROM channel_members m JOIN channels c ON c.id = m.channel_id WHERE m.user_id = ? AND c.is_dm = 0').all(user.id);
    return json(res, 200, { codigos: rows.filter(r => locked.has(r.id)).map(r => r.code) });
  }

  if (p === '/puente/api/permisos' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const accesos = require('./accesos.js');
    const code = String(u.searchParams.get('canal') || '');
    const admin = db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id);
    const perms = accesos.isEnabled() && /^[a-f0-9]{8}$/i.test(code) ? accesos.channelPermissions(user.id, !!(admin && admin.is_admin), code) : null;
    return json(res, 200, perms || { enviar: true, hilos: true, reaccionar: true, adjuntar: true });
  }

  if (p === '/puente/api/reacciones/revisar' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const ids = String(u.searchParams.get('mensajes') || '').split(',').map(x => parseInt(x, 10)).filter(x => x > 0).slice(0, 60);
    return json(res, 200, { revisando: reviewReactions(user, ids) });
  }

  if (p === '/puente/api/reacciones' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const id = parseInt(u.searchParams.get('mensaje'), 10);
    if (!id) return json(res, 400, { error: 'falta el mensaje' });
    const list = await whoReacted(user, id);
    return list ? json(res, 200, { reacciones: list }) : json(res, 404, { error: 'no encontrado' });
  }

  if (p === '/puente/api/estado' && req.method === 'GET') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const link = db.prepare('SELECT discord_user_id, discord_username, discord_global_name, discord_avatar FROM puente_vinculos WHERE haven_user_id = ?').get(user.id);
    return json(res, 200, {
      vinculado: !!link,
      haven: user.display_name || user.username,
      discord: link ? { id: link.discord_user_id, nombre: link.discord_global_name || link.discord_username, usuario: link.discord_username,
        avatar: link.discord_avatar ? `https://cdn.discordapp.com/avatars/${link.discord_user_id}/${link.discord_avatar}.png?size=128` : null } : null,
      disponible: !!(clientId && clientSecret),
      // Para el menu lateral del celular (como Discord): miembros y avatar propio
      // (sin los invitados: entran a jugar sin cuenta y se borran al irse; contarlos hacia subir y bajar el numero)
      miembros: db.prepare("SELECT COUNT(*) n FROM users WHERE username != 'discord-historial' AND IFNULL(is_guest, 0) = 0").get().n,
      // y los de Discord (club.js: el numero del canal contador de alla), para "4.342 en Discord · 288 en CV Chat"
      enDiscord: (() => { try { return require('./club.js').enDiscord(db); } catch { return null; } })(),
      avatar: (db.prepare('SELECT avatar FROM users WHERE id = ?').get(user.id) || {}).avatar || null,
      // Sin vincular: cuantos canales de Discord (de los que ve cualquiera) veria al vincular.
      // Si las cuentas sin vincular ya ven esos canales (PUENTE_SIN_VINCULAR_VEN=publicos), ninguno:
      // al registrarse todavia no los tiene (se los da un instante despues) y el aviso decia, sin
      // ser cierto, que sin Discord no se ven
      canalesOcultos: link || abiertosSinVincular() ? 0 : hiddenChannels(user.id),
    });
  }

  if (p === '/puente/api/iniciar' && req.method === 'POST') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    if (!clientId || !clientSecret) return json(res, 503, { error: 'La vinculacion todavia no esta configurada en el servidor.' });
    const now = Date.now();
    for (const [k, v] of states) if (v.exp < now) states.delete(k);
    const state = crypto.randomBytes(24).toString('hex');
    return json(res, 200, { url: authorizeUrl({ purpose: 'link', userId: user.id }, email.on() ? 'identify email' : 'identify', res) });
  }

  if (p === '/puente/api/desvincular' && req.method === 'POST') {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    const link = db.prepare('SELECT discord_user_id FROM puente_vinculos WHERE haven_user_id = ?').get(user.id);
    if (!link) return json(res, 200, { ok: true });
    unlink(user.id, link.discord_user_id);
    try { onUnlinked(user.id); } catch (err) { warn('accesos al desvincular:', err.message); }
    log(`desvinculado: Haven #${user.id} <-> Discord ${link.discord_user_id} (el historial sigue en su cuenta)`);
    return json(res, 200, { ok: true });
  }

  if (p === '/puente/api/recuperar/iniciar' && req.method === 'POST') {
    if (!clientId || !clientSecret) return json(res, 503, { error: 'La recuperación todavía no está configurada en el servidor.' });
    return json(res, 200, { url: authorizeUrl({ purpose: 'recover' }, 'identify', res) });
  }

  if (p === '/puente/api/recuperar/estado' && req.method === 'GET') {
    const r = recoveries.get(u.searchParams.get('token') || '');
    if (!r || r.exp < Date.now()) return json(res, 404, { error: 'El enlace de recuperación caducó. Volvé a empezar.' });
    return json(res, 200, { usuario: r.username });
  }

  if (p === '/puente/api/recuperar/confirmar' && req.method === 'POST') {
    const body = await readJson(req);
    const token = body && typeof body.token === 'string' ? body.token : '';
    const password = body && typeof body.password === 'string' ? body.password : '';
    const r = recoveries.get(token);
    if (!r || r.exp < Date.now()) return json(res, 404, { error: 'El enlace de recuperación caducó. Volvé a empezar.' });
    if (password.length < 8 || password.length > 128) return json(res, 400, { error: 'La contraseña tiene que tener entre 8 y 128 caracteres.' });
    recoveries.delete(token); // un solo uso
    const user = db.prepare('SELECT id, username, is_admin, totp_enabled, password_version FROM users WHERE id = ?').get(r.userId);
    if (!user || user.is_admin || user.totp_enabled) return json(res, 403, { error: 'Esta cuenta no se puede recuperar con Discord.' });
    await setPassword(user, password, 'con Discord');
    return json(res, 200, { ok: true, usuario: user.username });
  }

  // ── Email de recuperacion (email.js) ──
  if (p.startsWith('/puente/api/email/') || p === '/puente/email/confirmar') {
    if (!email.on()) return json(res, 404, { error: 'apagado' });
    if (p === '/puente/email/confirmar' && req.method === 'GET') {
      const r = email.confirm(u.searchParams.get('t') || '');
      // en ingles: el de la cuenta; si el enlace no sirve, el idioma del navegador
      const en = r.ok ? r.idioma === 'en' : !/^es\b/i.test(String(req.headers['accept-language'] || 'es').trim());
      if (en) return send(res, r.ok ? 200 : 400, 'text/html', resultPage(r.ok ? 'Email confirmed' : "Couldn't confirm",
        r.ok ? `Done: ${r.email} is confirmed. If you ever forget your password, you can recover it with this email.` : email.traducir(r.error, true), true));
      return send(res, r.ok ? 200 : 400, 'text/html', resultPage(r.ok ? 'Email confirmado' : 'No se pudo confirmar',
        r.ok ? `Listo: ${r.email} quedó confirmado. Si alguna vez olvidás tu contraseña, la podés recuperar con él.` : r.error));
    }
    if (p === '/puente/api/email/olvide' && req.method === 'POST') {
      const body = await readJson(req);
      // Detras de Caddy: la ultima direccion de X-Forwarded-For es la de quien pide
      const ip = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress || '?';
      const r = await email.forgot(body && body.email, ip);
      return json(res, r.ok ? 200 : 400, r);
    }
    if (p === '/puente/api/email/restablecer' && req.method === 'GET') {
      const r = email.resetInfo(u.searchParams.get('t') || '');
      return r ? json(res, 200, r) : json(res, 404, { error: email.traducir('El enlace caducó o ya se usó. Pedí uno nuevo.', u.searchParams.get('en') === '1') });
    }
    if (p === '/puente/api/email/restablecer' && req.method === 'POST') {
      const body = await readJson(req);
      const r = await email.reset(body && typeof body.t === 'string' ? body.t : '', body && typeof body.password === 'string' ? body.password : '');
      if (!r.ok && body && body.en) r.error = email.traducir(r.error, true);
      return json(res, r.ok ? 200 : r.status, r);
    }
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    if (p === '/puente/api/email/estado' && req.method === 'GET') {
      const linked = !!db.prepare('SELECT 1 FROM puente_vinculos WHERE haven_user_id = ?').get(user.id);
      // Con PUENTE_EMAIL_OBLIGATORIO=1, quien no tiene email (salvo los invitados) no puede cerrar el cartel sin poner uno
      const guest = (db.prepare('SELECT is_guest FROM users WHERE id = ?').get(user.id) || {}).is_guest;
      // (las cuentas de revision de las tiendas, revisores.js: sin el cartel, los revisores no pueden recibir el codigo)
      const obligatorio = process.env.PUENTE_EMAIL_OBLIGATORIO === '1' && !guest && !revisores.esRevisor(db, user.id);
      // Y desde el 30/11/2026 tiene que estar confirmado: sin eso, el cartel no se cierra (PUENTE_EMAIL_CONFIRMAR=0 lo apaga)
      const confirmar = obligatorio && process.env.PUENTE_EMAIL_CONFIRMAR !== '0';
      return json(res, 200, { ...email.status(user.id), discord: !!(clientId && clientSecret), vinculado: linked, obligatorio, confirmar, invitado: !!guest });
    }
    if (p === '/puente/api/email/guardar' && req.method === 'POST') {
      const body = await readJson(req);
      const r = await email.saveAndVerify(user.id, body && body.email, email.pistaDe(req));
      return json(res, r.ok ? 200 : 400, r);
    }
    // El codigo del mail de confirmacion, puesto en el cartel (web/email.js)
    if (p === '/puente/api/email/codigo' && req.method === 'POST') {
      const body = await readJson(req);
      const r = email.confirmarConCodigo(user.id, body && body.codigo);
      return json(res, r.ok ? 200 : 400, r);
    }
    if (p === '/puente/api/email/reenviar' && req.method === 'POST') {
      const r = await email.resend(user.id);
      return json(res, r.ok ? 200 : 400, r);
    }
    if (p === '/puente/api/email/discord' && req.method === 'POST') {
      if (!clientId || !clientSecret) return json(res, 503, { error: 'Discord no está configurado en el servidor.' });
      return json(res, 200, { url: authorizeUrl({ purpose: 'email', userId: user.id }, 'identify email', res) });
    }
    return send(res, 404, 'text/plain', 'No encontrado');
  }

  // ── Entrar con Discord ──
  if (p === '/puente/api/entrar/iniciar' && req.method === 'POST') {
    if (!clientId || !clientSecret || !generateToken) return json(res, 503, { error: 'Entrar con Discord todavía no está configurado en el servidor.' });
    return json(res, 200, { url: authorizeUrl({ purpose: 'login' }, 'identify email', res) });
  }
  // Lo mismo desde la pagina de un juego (cs., worms.): /puente/entrar/discord?app=cs16&volver=/ va derecho a Discord y, al
  // terminar, vuelve al juego con la sesion abierta. Si algo no se pudo, vuelve igual y el juego lo dice (#cverror=<motivo>)
  if (p === '/puente/entrar/discord' && req.method === 'GET') {
    const j = cuenta.juego(u.searchParams.get('app'), u.searchParams.get('volver'));
    if (!j) return send(res, 404, 'text/plain; charset=utf-8', 'No está.');
    const listo = clientId && clientSecret && generateToken;
    return send(res, 302, 'text/plain', '', { Location: listo ? authorizeUrl({ purpose: 'login', juego: j }, 'identify email', res) : cuenta.aJuego(j, '#cverror=discord'), 'Cache-Control': 'no-store' });
  }
  // La vuelta al juego (web/entrar.js), con la sesion que se acaba de abrir: un codigo de un solo uso para su pagina
  if (p === '/puente/api/entrar/juego' && req.method === 'POST') {
    const body = (await readJson(req)) || {}, user = sessionUser(req);
    const j = cuenta.juego(body.app, body.volver);
    if (!user || !j) return json(res, user ? 404 : 401, { error: 'El paso caducó. Volvé a tocar "Entrar con Discord".' });
    log(`entrar con Discord desde un juego: ${user.username} (Haven #${user.id}) a ${j.app}`);
    return json(res, 200, { ir: cuenta.pase(user.id, j) });
  }
  if (p === '/puente/api/entrar/sesion' && req.method === 'POST') {
    const body = await readJson(req);
    const code = body && typeof body.codigo === 'string' ? body.codigo : '';
    const h = handoffs.get(code);
    handoffs.delete(code); // un solo uso
    if (!h || h.exp < Date.now()) return json(res, 404, { error: 'El paso caducó. Volvé a tocar "Entrar con Discord".' });
    const abierta = { token: h.token, user: h.user, ...(h.juego ? { juego: h.juego } : {}) };
    // Con la app de codigos (TOTP de Haven): siempre su codigo, como al entrar con la contraseña (dospasos.js)
    if (dospasos.on() && dospasos.tieneTotp(h.user.id)) return json(res, 200, dospasos.pedirApp(h.user.id, abierta));
    if (dospasos.on() && !dospasos.confiable(req, h.user.id)) return json(res, 200, await dospasos.pedir(req, h.user.id, abierta));
    return json(res, 200, abierta);
  }
  // Entrar con un codigo por mail (clave.js): siempre con el codigo, aunque el dispositivo sea conocido. Tambien quien
  // escribio en el foro viejo y todavia no tiene cuenta: el codigo va a su mail del foro, y despues la habilita
  // (/puente/api/auth/codigo/pedir: el mismo pedido desde la pagina de un juego, que solo pasa las direcciones de auth/codigo)
  if ((p === '/puente/api/entrar/codigo' || p === '/puente/api/auth/codigo/pedir') && req.method === 'POST') {
    if (!generateToken) return json(res, 503, { error: 'Entrar con un código no está disponible ahora. Entrá con tu usuario y contraseña.' });
    return clave.entrar(req, res, { json, readJson, sessionFor, dospasos, usernameTaken });
  }
  if (p === '/puente/api/foro/habilitar' && req.method === 'POST') {
    if (!generateToken) return json(res, 503, { error: 'Habilitar la cuenta no está disponible ahora. Probá en un rato.' });
    return clave.habilitarForo(req, res, { json, readJson, sessionFor, dospasos, register: registerThroughHaven, usernameProblem, email });
  }
  if (p === '/puente/api/entrar/nuevo' && req.method === 'GET') {
    const sg = signups.get(u.searchParams.get('codigo') || '');
    if (!sg || sg.exp < Date.now()) return json(res, 404, { error: 'El paso caducó. Volvé a tocar "Entrar con Discord".' });
    const ya = cuentaConMismoMail(sg.me);
    return json(res, 200, { nombre: sg.me.global_name || sg.me.username, discord: sg.me.username, avatar: discordAvatarUrl(sg.me), usuario: proposeUsername(sg.me), app: appName(),
      ...(ya ? { existente: { usuario: ya.username, nombre: ya.display_name || ya.username, avatar: ya.avatar || null } } : {}),
      ...(sg.juego ? { juego: cuenta.fichaJuego(sg.juego) } : {}) });
  }
  // Un Discord nuevo con el mismo mail que una cuenta que ya existe (la persona borro o cambio su Discord):
  // en vez de una cuenta vacia, entra a la suya y el Discord nuevo queda unido a ella. Discord confirmo
  // ese mail y es el mismo que la cuenta tiene confirmado (el mismo que sirve para "¿Olvidaste tu
  // contraseña?"); igual, en un dispositivo nuevo llega el codigo por mail (dospasos.js).
  if (p === '/puente/api/entrar/existente' && req.method === 'POST') {
    const body = await readJson(req);
    const code = body && typeof body.codigo === 'string' ? body.codigo : '';
    const sg = signups.get(code);
    if (!sg || sg.exp < Date.now()) return json(res, 404, { error: 'El paso caducó. Volvé a tocar "Entrar con Discord".' });
    if (db.prepare('SELECT 1 FROM puente_vinculos WHERE discord_user_id = ?').get(sg.me.id)) { signups.delete(code); return json(res, 409, { error: 'Ese Discord ya tiene una cuenta. Volvé a tocar "Entrar con Discord".' }); }
    const ya = cuentaConMismoMail(sg.me);
    if (!ya) return json(res, 404, { error: 'No encontramos una cuenta con el mail de este Discord.' });
    signups.delete(code);
    const me = sg.me;
    const antes = db.prepare('SELECT discord_username FROM puente_vinculos WHERE haven_user_id = ?').get(ya.id);
    const moved = link(ya.id, me);
    try { await onLinked(me.id); } catch (err) { warn('accesos al vincular:', err.message); }
    log(`entro con un Discord nuevo a su cuenta (mismo mail): ${ya.username} (Haven #${ya.id}) <-> Discord ${me.username} (${me.id})${antes ? '; antes era ' + antes.discord_username : ''}; ${moved} mensajes historicos`);
    const hc = crypto.randomBytes(24).toString('hex');
    handoffs.set(hc, { ...sessionFor(ya.id), juego: sg.juego, exp: Date.now() + HANDOFF_TTL_MS });
    return json(res, 200, { listo: hc });
  }
  if (p === '/puente/api/entrar/crear' && req.method === 'POST') {
    const body = await readJson(req);
    const code = body && typeof body.codigo === 'string' ? body.codigo : '';
    const sg = signups.get(code);
    if (!sg || sg.exp < Date.now()) return json(res, 404, { error: 'El paso caducó. Volvé a tocar "Entrar con Discord".' });
    if (!body.acepto) return json(res, 400, { error: 'Tenés que aceptar las condiciones y confirmar que tenés 18 años o más.' });
    const username = String(body.usuario || '').trim();
    const problem = usernameProblem(username) || require('./identidad.js').problem(0, username, sg.me.id);
    if (problem) return json(res, 400, { error: problem });
    if (db.prepare('SELECT 1 FROM puente_vinculos WHERE discord_user_id = ?').get(sg.me.id)) { signups.delete(code); return json(res, 409, { error: 'Ese Discord ya tiene una cuenta. Volvé a tocar "Entrar con Discord".' }); }
    if (historyOwner(sg.me.id)) { signups.delete(code); return json(res, 409, { error: MSG_CON_HISTORIAL() }); }
    const r = await registerThroughHaven(req, username);
    if (!r.ok) return json(res, 400, { error: r.error });
    signups.delete(code);
    const me = sg.me;
    const moved = link(r.user.id, me);
    try {
      const av = me.avatar ? await adjuntos.avatar(me.id, me.avatar) : null;
      if (av) db.prepare('UPDATE users SET avatar = ? WHERE id = ? AND avatar IS NULL').run(av, r.user.id);
    } catch (err) { warn('avatar de Discord:', err.message); }
    try { await onLinked(me.id); } catch (err) { warn('accesos al vincular:', err.message); }
    try { email.fromDiscordIfMissing(r.user.id, me); } catch (err) { warn('email de Discord:', err.message); }
    log(`cuenta nueva con Discord: ${username} (Haven #${r.user.id}) <-> Discord ${me.username} (${me.id}); ${moved} mensajes historicos pasados a su cuenta`);
    if (dospasos.on()) res.setHeader('Set-Cookie', [].concat(res.getHeader('Set-Cookie') || [], dospasos.recordar(req, r.user.id)));
    return json(res, 200, { ...sessionFor(r.user.id), ...(sg.juego ? { juego: sg.juego } : {}) });
  }

  // Solo en la copia de prueba (PUENTE_PRUEBA_ENTRAR=1): la vuelta de Discord, simulada
  if (p === '/puente/api/entrar/prueba' && req.method === 'POST' && process.env.PUENTE_PRUEBA_ENTRAR === '1') {
    const body = await readJson(req);
    if (!body || !body.me || !body.me.id) return json(res, 400, { error: 'falta me' });
    return json(res, 200, loginWithDiscord(body.me, cuenta.juego(body.app, body.volver)));
  }

  if (p === '/puente/discord/callback' && req.method === 'GET') {
    const state = u.searchParams.get('state') || '';
    const entry = states.get(state);
    states.delete(state);
    // Al entrar con Discord, los avisos van a /puente/entrar; el resto, a /puente/vincular
    // Desde "Mi cuenta" de la web (entry.volver): vuelve ahi. Desde la pagina de un juego (entry.juego): si no se pudo, tambien
    const back = (params) => send(res, 302, 'text/plain', '', { Location: entry && entry.juego && params.error ? cuenta.aJuego(entry.juego, '#cverror=' + params.error) : entry && entry.volver ? ((to, params) => { const v = new URL(to); for (const [k, x] of Object.entries(params)) v.searchParams.set(k, x); return v.href; })(entry.volver, { vinculo: 'discord', ...params })
      : `${entry && entry.purpose === 'login' ? '/puente/entrar' : '/puente/vincular'}?${new URLSearchParams(params)}` });
    if (u.searchParams.get('error')) return back({ error: 'cancelado' });
    if (!entry || entry.exp < Date.now()) return back({ error: 'caducado' });
    // Atado al navegador que lo empezo (cookie puente_discord = state). Si no, alguien podia mandarle su enlace de
    // Discord a otra persona y quedarse con el Discord (y el email) de ella. Vincular y confirmar el email lo exigen;
    // entrar y recuperar, no (ahi no hay nada que robar, y en el celular la vuelta puede abrir otro navegador).
    const cDiscord = ((req.headers.cookie || '').match(/(?:^|;\s*)puente_discord=([^;]+)/) || [])[1] || '';
    const borrarDiscord = 'puente_discord=; Path=/puente/discord; Max-Age=0; HttpOnly; Secure; SameSite=Lax', dcDiscord = cuenta.dominioCookie(req, true);
    res.setHeader('Set-Cookie', [].concat(res.getHeader('Set-Cookie') || [], borrarDiscord, ...(dcDiscord ? [borrarDiscord + dcDiscord] : [])));
    if (cDiscord && cDiscord !== state) return back({ error: 'caducado' });
    if (!cDiscord && (entry.purpose === 'link' || entry.purpose === 'email')) { warn(`OAuth: vuelta de Discord sin la cookie del navegador que lo empezo (${entry.purpose}, Haven #${entry.userId})`); return back({ error: 'caducado' }); }
    const code = u.searchParams.get('code');
    if (!code) return back({ error: 'cancelado' });

    const tokenRes = await fetch('https://discord.com/api/v10/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'authorization_code', code, redirect_uri: redirectUri() }),
      signal: AbortSignal.timeout(15000),
    });
    const tok = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tok.access_token) { warn('OAuth: Discord rechazo el codigo', tokenRes.status, tok.error || ''); return back({ error: 'discord' }); }
    const meRes = await fetch('https://discord.com/api/v10/users/@me', { headers: { Authorization: `Bearer ${tok.access_token}` }, signal: AbortSignal.timeout(15000) });
    const me = await meRes.json().catch(() => ({}));
    // El token solo hacia falta para saber quien es: se revoca enseguida.
    fetch('https://discord.com/api/v10/oauth2/token/revoke', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, token: tok.access_token }),
    }).catch(() => {});
    if (!me.id) return back({ error: 'discord' });

    if (entry.purpose === 'login') return back(loginWithDiscord(me, entry.juego));

    if (entry.purpose === 'email') {
      const r = email.on() ? email.fromDiscord(entry.userId, me) : { error: 'sin-email' };
      return send(res, 302, 'text/plain', '', { Location: `/app?puente_email=${r.ok ? 'ok' : r.error}` });
    }

    if (entry.purpose === 'recover') {
      const l = db.prepare('SELECT haven_user_id FROM puente_vinculos WHERE discord_user_id = ?').get(me.id);
      if (!l) return back({ error: 'sin-vinculo' });
      const user = db.prepare('SELECT id, username, is_admin, totp_enabled FROM users WHERE id = ?').get(l.haven_user_id);
      if (!user) return back({ error: 'sin-vinculo' });
      if (user.is_admin) return back({ error: 'recuperar-admin' });
      if (user.totp_enabled) return back({ error: 'recuperar-2fa' });
      const token = crypto.randomBytes(24).toString('hex');
      recoveries.set(token, { userId: user.id, username: user.username, exp: Date.now() + RECOVERY_TTL_MS });
      return back({ recuperar: token });
    }

    if (entry.purpose !== 'link') return back({ error: 'caducado' });
    const other = db.prepare('SELECT haven_user_id FROM puente_vinculos WHERE discord_user_id = ?').get(me.id);
    if (other && other.haven_user_id !== entry.userId) return back({ error: 'ocupada' });

    const moved = link(entry.userId, me);
    const ajeno = moved < 0;
    // Sin avatar en Haven: usar el de Discord (no pisa uno elegido en Haven).
    try {
      const u = db.prepare('SELECT avatar FROM users WHERE id = ?').get(entry.userId);
      if (u && !u.avatar && me.avatar) {
        const av = await adjuntos.avatar(me.id, me.avatar);
        if (av) db.prepare('UPDATE users SET avatar = ? WHERE id = ? AND avatar IS NULL').run(av, entry.userId);
      }
    } catch (err) { warn('avatar de Discord:', err.message); }
    try { await onLinked(me.id); } catch (err) { warn('accesos al vincular:', err.message); }
    email.fromDiscordIfMissing(entry.userId, me);
    log(`vinculado: Haven #${entry.userId} <-> Discord ${me.username} (${me.id}); ${ajeno ? 'el historial es de otra cuenta, no se movio' : moved + ' mensajes historicos pasados a su cuenta'}`);
    return back(ajeno ? { ok: '1', historial: 'ajeno' } : { ok: '1', mensajes: String(moved) });
  }

  // La pestaña "App" del panel: los testers de Google Play (tester-play.js); y, publicas, si la app ya esta en Play
  // (/puente/api/app-play) y el boton de Android de la web (/puente/android: a Play, o a /tester mientras esta en prueba)
  if (p === '/puente/api/admin/app' || p === '/puente/api/admin/app/invitado' || p === '/puente/api/admin/app/opinar' || p === '/puente/api/app-play' || p === '/puente/android') {
    const r = await require('./tester-play.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // El torneo del sabado (torneo.js): anotarse, borrarse y la tabla
  if (p.startsWith('/puente/api/torneo')) {
    const r = await require('./torneo.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // «Saludar en CV Chat», de las salas de los juegos y del mail de bienvenida (saludar.js)
  if (p === '/puente/saludar' && require('./saludar.js').handle(req, res, p, u)) return;
  // El primer dia de alguien nuevo: el canal con movimiento y la invitacion a jugar (primer-dia.js)
  if (p.startsWith('/puente/api/primer-dia')) {
    const r = await require('./primer-dia.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // CV Club: la suscripcion con monedas (cvclub.js)
  if (p.startsWith('/puente/api/cvclub')) {
    const r = await require('./cvclub.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // Las monedas del Marketplace: las ventas esperando o para revisar (monedas-mercado.js, administradores)
  if (p === '/puente/api/admin/mercado-monedas') {
    const r = await require('./monedas-mercado.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // La economia del club: los numeros de todas las cuentas juntas, para todas (economia-publica.js; la pagina es /puente/economia)
  if (p === '/puente/api/economia' || p === '/puente/api/economia/resumen') {
    const r = await require('./economia-publica.js').handle(req, res, p, u, { db, sessionUser, json });
    if (r !== false) return;
  }
  // Las Metas del club: ver, aportar y (administradores) armarlas (metas.js)
  if (p === '/puente/api/metas' || p === '/puente/api/metas/aportar' || p === '/puente/api/admin/metas') {
    const r = await require('./metas.js').handle(req, res, p, u, { db, sessionUser, json, readJson });
    if (r !== false) return;
  }
  // Admin → Pendientes: lo que espera a un administrador, de todos lados (admin-pendientes.js)
  if (p === '/puente/api/admin/pendientes' || p === '/puente/api/admin/pendientes/denuncia') {
    const r = await require('./admin-pendientes.js').handle(req, res, p, u, { db, sessionUser, json, readJson });
    if (r !== false) return;
  }
  // Los articulos utiles del foro para aprobar (foro-articulos.js, administradores)
  if (p === '/puente/api/admin/foro-articulos') {
    const r = await require('./foro-articulos.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // Las monedas del club: el resumen para los administradores (monedas.js)
  if (p === '/puente/api/admin/monedas' || p.startsWith('/puente/api/admin/monedas/') || p === '/puente/api/monedas/mias') {
    const r = await require('./monedas.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // Las tarjetas de acciones, cripto, monedas y dolar en los mensajes: los datos al momento del mensaje (cotiza.js)
  if (p === '/puente/api/cotiza') {
    const r = await require('./cotiza.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // "Mandar mi opinión" sobre la app (opiniones.js)
  if (p === '/puente/api/opinion' || p === '/puente/api/opinion/mia' || p === '/puente/api/admin/opinion/responder') {
    const r = await require('./opiniones.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // Los juegos de cada uno en su tarjeta de perfil (perfil-juegos.js)
  if (p === '/puente/api/perfil/juegos') {
    const r = await require('./perfil-juegos.js').handle(req, res, p, u, { sessionUser, json });
    if (r !== false) return;
  }
  if (p.startsWith('/puente/api/perfil/') || p.startsWith('/puente/fuentes/')) {
    const r = await require('./perfil.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // El perfil unico: lo que la pagina de cada persona (foro /u/<usuario>) muestra con la sesion (perfil-completo.js)
  if (p === '/puente/api/perfil-completo') {
    const r = await require('./perfil-completo.js').handle(req, res, p, u, { db, json, warn, sessionUser, webUser: cuenta.userFromCookie, allowedOrigin: cuenta.allowedOrigin });
    if (r !== false) return;
  }
  // Preferencia de idioma compartida en todo el ecosistema (idioma.js)
  if (p === '/puente/api/idioma') {
    const r = await require('./idioma.js').handle(req, res, p, u, { sessionUser, webUser: cuenta.userFromCookie, allowedOrigin: (o) => cuenta.allowedOrigin(o) || cuenta.esJuego(o), json, readJson });
    if (r !== false) return;
  }
  // Lo que pasa ahora (el chat en el foro y el foro en el chat: ahora.js)
  if (p === '/puente/api/ahora') {
    const r = await require('./ahora.js').handle(req, res, p, u, { db, io, json, warn, sessionUser, webUser: cuenta.userFromCookie, allowedOrigin: cuenta.allowedOrigin, publicUrl });
    if (r !== false) return;
  }
  // El buscador de todo CV (la caja de la barra de arriba, barra.js): el foro, la gente, los canales, la wiki y el Marketplace
  if (p === '/puente/api/buscar-todo') {
    const r = await require('./buscar-todo.js').handle(req, res, p, u, { db, json, warn, sessionUser, webUser: cuenta.userFromCookie, allowedOrigin: cuenta.allowedOrigin, publicUrl });
    if (r !== false) return;
  }
  if (p.startsWith('/puente/api/mercado/')) {
    const r = await require('./mercado.js').handle(req, res, p, u, { sessionUser, json, readJson, webUser: cuenta.userFromCookie, allowedOrigin: cuenta.allowedOrigin });
    if (r !== false) return;
  }
  if (p === '/puente/api/campana' || p === '/puente/api/campana/leer' || p === '/puente/api/campana/tema') {
    const r = await campana.handle(req, res, p, u, { sessionUser, json, readJson, webUser: cuenta.userFromCookie, allowedOrigin: cuenta.allowedOrigin });
    if (r !== false) return;
  }
  // Un anuncio como "CV Chat" en un canal: solo desde adentro del servidor (anuncio.js)
  if (p === '/puente/interno/anuncio') {
    const r = await require('./anuncio.js').handle(req, res, p, u, { json, readJson });
    if (r !== false) return;
  }
  // Quien esta conectado ahora, para el control de partidas en juego: solo desde adentro del servidor (conectados.js)
  if (p === '/puente/interno/conectados') {
    const r = await require('./conectados.js').handle(req, res, p, u, { json });
    if (r !== false) return;
  }
  // Agregar un emoji o una pegatina al club con CV Coins (agregar.js; antes, las propuestas y las pegatinas propias)
  if (p === '/puente/api/agregar') {
    const r = await require('./agregar.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  if (p === '/puente/api/chat-en') {
    const r = await require('./chat-en.js').handle(req, res, p, u, { sessionUser, json });
    if (r !== false) return;
  }
  if (p === '/puente/api/guardados' || p === '/puente/api/guardados/ids') {
    const r = await require('./guardados.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  if (p.startsWith('/puente/api/actividad/')) {
    const r = await require('./actividad.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // Sumar la cuenta del foro viejo a la propia (Mi cuenta: clave.js)
  if (p === '/puente/api/foro/cuenta' || p.startsWith('/puente/api/foro/sumar')) {
    const r = await clave.cuentaForo(req, res, p, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  if (p.startsWith('/puente/api/clave/')) {
    const r = await clave.handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  if (p === '/puente/api/mudanza' || p === '/puente/api/copa') {
    const r = await require('./mudanza-plan.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // La pantalla de entrar para los que no tienen cuenta: lo que esta pasando en el club (portada.js)
  if (p === '/puente/api/portada') {
    const r = await require('./portada.js').handle(req, res, p, u, { json, db, io, warn });
    if (r !== false) return;
  }
  // "Ahora en el club" y "El club hoy", arriba de la lista de canales (club.js)
  if (p === '/puente/api/club') {
    const r = await require('./club.js').handle(req, res, p, u, { sessionUser, json, db, io, warn });
    if (r !== false) return;
  }
  // "Avisame cuando haya partida" por HTTP para dominios sueltos de los juegos (busco-partida.js)
  if (p === '/puente/api/busco') {
    const r = await require('./busco-partida.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  if (p === '/puente/api/medir') {
    const r = await require('./medidas.js').handle(req, res, p, u, { json, allowedOrigin: cuenta.allowedOrigin });
    if (r !== false) return;
  }
  if (p === '/puente/api/uso') {
    const r = await require('./uso.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  if (p === '/puente/api/estadisticas') {
    const r = await require('./panel-estadisticas.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // El desafio del dia (desafio.js): para la pantalla de inicio del invitado
  if (p === '/puente/api/juegos/desafio') {
    const r = await require('./desafio.js').handle(req, res, p, u, { sessionUser, json });
    if (r !== false) return;
  }
  // "Quedate con este nombre": el invitado pasa a ser una cuenta (invitados.js)
  if (p === '/puente/api/invitado/cuenta') {
    const r = await require('./invitados.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  // Capa 2 en Admin (capa2-admin.js): lo que manda el juego y la gente de cada minuto (solo administradores)
  if (p === '/puente/api/capa2/estadisticas') {
    const r = await require('./capa2-admin.js').handle(req, res, p, u, { sessionUser, json });
    if (r !== false) return;
  }
  if (p === '/puente/api/estadisticas/paises') {
    const r = await require('./geo.js').handle(req, res, p, u, { sessionUser, json });
    if (r !== false) return;
  }
  if (p === '/puente/api/estadisticas/juegos') {
    const r = await require('./juegos-estadisticas.js').handle(req, res, p, u, { sessionUser, json });
    if (r !== false) return;
  }
  if (p.startsWith('/puente/api/origen/')) {
    const r = await require('./origenes.js').handle(req, res, p, u, { sessionUser, json, allowedOrigin: cuenta.allowedOrigin });
    if (r !== false) return;
  }
  if (p === '/puente/api/presencia') {
    const r = await require('./presencia.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  if (p === '/puente/api/denunciar') {
    const r = await require('./denuncias.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  if (p.startsWith('/puente/api/invitacion/')) {
    const r = await require('./invitaciones.js').handle(req, res, p, u, { sessionUser, json, readJson });
    if (r !== false) return;
  }
  if (p === '/puente/api/seguir' || p === '/puente/seguir/baja') {
    const r = await require('./seguir.js').handle(req, res, p, u);
    if (r !== false) return;
  }
  if (p.startsWith('/puente/api/cuenta/') || p === '/puente/cuenta/salir' || p === '/puente/cuenta/autorizar') {
    const r = await cuenta.handle(req, res, p, u);
    if (r !== false) return;
  }
  if (p.startsWith('/puente/api/wiki/')) {
    const r = await wiki.handle(req, res, p, u);
    if (r !== false) return;
  }
  if (p === '/puente/api/foro/privados') {
    const r = await foroServicio.handle(req, res, p, u);
    if (r !== false) return;
  }
  if (p === '/puente/api/foro/buscar' || p === '/puente/api/foro/vista') {
    const r = await foroLector.handle(req, res, p, u);
    if (r !== false) return;
  }
  if (p.startsWith('/puente/api/logros/') || p === '/historia2026' || p.startsWith('/h/')) {
    const r = await require('./logros.js').handle(req, res, p, u, { sessionUser, json, io });
    if (r !== false) return;
  }

  return send(res, 404, 'text/plain', 'No encontrado');
}

// Titulo y vista previa al compartir el enlace (WhatsApp, Telegram, X, Discord):
// esos sitios leen la pagina sin ejecutarla, asi que va escrito en el HTML. En
// lugar de "Haven | Login", el nombre de la app (PUENTE_TITULO) con el logo y
// una descripcion corta. Los enlaces a los juegos (/app?juegos, /app?juegos=truco)
// muestran la tapa del juego en vez del logo: su nombre, su texto y su tapa apaisada salen de su ficha
// (juegos-registro.js; la tapa es /puente/tapas/<nombre>.jpg, propia de cada servidor).
const registro = () => require('./juegos-registro.js');
// "Truco, Pool y Ajedrez"
const yNombres = (n) => (n.length > 1 ? n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1] : n.join(''));
// La biblioteca (/app?juegos): nombra a los juegos que tienen la vista previa de su enlace (no a los que van aparte)
function enlaceBiblioteca() {
  const n = registro().lista().filter((j) => registro().tapaDe(j) && !j.tarjeta.aparte).map((j) => j.nombre);
  return { nombre: 'Juegos', desc: (n.length ? yNombres(n) + ' para jugar' : 'Juegos para jugar') + ' con la gente del chat.', tapa: 'juegos', param: null };
}
// El panel de la economia (/puente/economia, economia.html): la tarjeta apaisada es tapas/economia.jpg (1200x630, propia
// de cada servidor, la misma de la pagina de la economia de la web); si no esta, el enlace va con titulo y texto, sin imagen
function tarjetaEconomia(html) {
  if (html.includes('property="og:title"')) return html;
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const row = db.prepare("SELECT value FROM server_settings WHERE key = 'server_name'").get();
  const title = `La economía del club · ${appName()}`;
  const desc = 'Las CV Coins de todas las cuentas juntas, en vivo: cuántas hay, de dónde salen, en qué se gastan y cómo se reparten.';
  const image = fs.existsSync(path.join(STATIC, 'tapas', 'economia.jpg')) ? (publicUrl || '') + '/puente/tapas/economia.jpg?v=' + versionTapa('economia') : '';
  const tags = `<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}">` +
    `<meta property="og:site_name" content="${esc(String((row && row.value) || '').trim() || appName())}"><meta property="og:description" content="${esc(desc)}">` +
    `<meta name="description" content="${esc(desc)}">` +
    (image ? `<meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` +
      `<meta property="og:image:type" content="image/jpeg"><meta property="og:image:alt" content="${esc(title)}">` : '') +
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}">` +
    (image ? `<meta name="twitter:image" content="${esc(image)}"><meta name="twitter:image:alt" content="${esc(title)}">` : '');
  return html.replace('</head>', tags + '</head>');
}

function shareTags(html, url) {
  if (!process.env.PUENTE_TITULO || html.includes('property="og:title"')) return html;
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const row = db.prepare("SELECT value FROM server_settings WHERE key = 'server_name'").get();
  const server = String((row && row.value) || '').trim();
  let title = appName();
  let desc = server ? `El chat de ${server}. Entrá y creá tu cuenta.` : 'Entrá y creá tu cuenta.';
  let image = '/puente/logo-carga.png', grande = false, enlace = '/';
  // La tarjeta del chat, apaisada (1200x630, propia de cada servidor): si no esta, va el logo cuadrado
  if (fs.existsSync(path.join(STATIC, 'tapas', 'chat.jpg'))) { image = '/puente/tapas/chat.jpg?v=' + versionTapa('chat'); grande = true; }
  // La portada con algo mas (/?v=2): la direccion tal cual, para que X lea la tarjeta de nuevo en vez de usar la que tenia guardada
  const raiz = /^\/\?/.test(String(url || '')) ? [...new URL(String(url), 'http://x').searchParams].filter(([k, x]) => /^[a-z_]{1,20}$/.test(k) && /^[\w.-]{0,40}$/.test(x)) : [];
  if (raiz.length) enlace = '/?' + raiz.map(([k, x]) => x ? `${k}=${x}` : k).join('&');
  const q = /^\/app\/?\?(?:.*&)?juegos(?:=([a-z0-9-]*))?(?:&|$)/.exec(String(url || ''));
  const fj = q && q[1] ? registro().deEnlace(q[1]) : null;
  const juego = q && (!q[1] ? enlaceBiblioteca() : fj && registro().tapaDe(fj) ? { nombre: fj.nombre, desc: fj.enlace.desc, tapa: registro().tapaDe(fj), param: fj.enlace.param } : null);
  if (juego && fs.existsSync(path.join(STATIC, 'tapas', juego.tapa + '.jpg'))) {
    title = `${juego.nombre} · ${title}`; desc = juego.desc;
    image = `/puente/tapas/${juego.tapa}.jpg?v=${versionTapa(juego.tapa)}`; grande = true;
    enlace = juego.param ? `/app?juegos=${juego.param}` : '/app?juegos';
    // con algo mas (?juegos=pool&v=2): la direccion tal cual, para que X lea la tarjeta de nuevo en vez de usar la que tenia guardada
    const extra = new URL(String(url), 'http://x').searchParams;
    const resto = [...extra].filter(([k, x]) => k !== 'juegos' && /^[a-z_]{1,20}$/.test(k) && /^[a-z0-9_-]{0,20}$/i.test(x));
    if (resto.length) enlace += '&' + resto.map(([k, x]) => x ? `${k}=${x}` : k).join('&');
  }
  // Una sala de CV Hotel (/app?juegos=cvhotel&sala=<sala>, el boton 🔗 de cada sala): su nombre, su texto y su foto
  // (hotel.js: enlaceSala; null si no se puede mostrar afuera: queda la tarjeta del hotel; sin foto todavia, la tapa)
  if (juego && fj && fj.id === 'hotel') {
    const sala = new URL(String(url), 'http://x').searchParams.get('sala');
    let s = null;
    try { s = sala && /^[a-z0-9-]{2,20}$/.test(sala) ? require('./hotel.js').enlaceSala(sala) : null; } catch (err) { warn('hotel: enlace de sala:', err.message); }
    if (s) { title = `${s.title} · ${appName()}`; desc = s.desc; if (s.image) image = s.image; }
  }
  // Una mesa (/app?truco=<id>, ?pool=<id>...: el id del juego): la tapa de ese juego, "Te invitaron a jugar..."
  const mq = !juego && /^\/app\/?\?/.test(String(url || '')) ? new URL(String(url), 'http://x').searchParams : null;
  const jm = mq && registro().lista().find((j) => j.mesa && registro().tapaDe(j) && /^[a-z0-9_-]{1,40}$/i.test(mq.get(j.id) || ''));
  if (jm && fs.existsSync(path.join(STATIC, 'tapas', registro().tapaDe(jm) + '.jpg'))) {
    const t = registro().tapaDe(jm);
    title = `Te invitaron a jugar ${jm.nombre} · ${title}`; desc = jm.enlace.desc;
    image = `/puente/tapas/${t}.jpg?v=${versionTapa(t)}`; grande = true;
    enlace = `/app?${jm.id}=${encodeURIComponent(mq.get(jm.id))}`;
  }
  // Un canal o un mensaje de un canal que ve cualquiera con cuenta: un pedacito del chat (vistas.js)
  const chq = !juego && /^\/app\/?\?/.test(String(url || '')) ? new URL(String(url), 'http://x').searchParams : null;
  if (chq && /^[a-f0-9]{8}$/i.test(chq.get('channel') || '')) {
    const msg = /^\d+$/.test(chq.get('message') || '') ? chq.get('message') : null;
    let v = null;
    try { v = require('./vistas.js').chatEnlace(chq.get('channel'), msg); } catch (err) { warn('vistas: enlace:', err.message); }
    if (v) {
      title = `${v.title} · ${title}`; desc = v.desc; image = v.image; grande = true;
      // (con su ?de= o ?v=, si trae: es otra direccion para X, y lee la tarjeta de nuevo)
      enlace = `/app?channel=${chq.get('channel')}` + (msg ? `&message=${msg}` : '') + ['de', 'v'].filter(k => /^[\w.-]{1,40}$/.test(chq.get(k) || '')).map(k => `&${k}=${chq.get(k)}`).join('');
    }
  }
  // La invitacion para alguien de X (/app?hola=<usuario>): "Hey @usuario, sumate" con su foto (vistas.js)
  if (chq && chq.has('hola')) {
    let v = null;
    try { v = require('./vistas.js').holaEnlace(chq.get('hola')); } catch (err) { warn('vistas: hola:', err.message); }
    if (v) { title = v.title; desc = v.desc; image = v.image; grande = true; enlace = '/app?hola=' + v.usuario + (/^[\w.-]{1,40}$/.test(chq.get('invita') || '') ? '&invita=' + encodeURIComponent(chq.get('invita')) : ''); }
  }
  if (publicUrl) image = publicUrl + image;
  // El Marketplace (/app?mercado): la imagen con las ultimas publicaciones, como la de la web; una
  // publicacion (/app?mercado=<id>): su titulo, precio y foto (mercado.js)
  let medidas = grande;
  if (chq && chq.has('mercado')) {
    let v = null;
    try { const mk = require('./mercado.js'); v = /^\d+$/.test(chq.get('mercado') || '') ? mk.vistaPrevia(chq.get('mercado')) : mk.vistaPortada(); } catch (err) { warn('vistas: mercado:', err.message); }
    if (v) {
      const id = /^\d+$/.test(chq.get('mercado') || '') ? chq.get('mercado') : '';
      title = `${v.title} · ${appName()}`; desc = String(v.description || '').replace(/\s+/g, ' ').trim();
      // (la de una publicacion: la misma que en marketplace.<dominio>, con el precio al lado de la foto)
      const tarjeta = id ? require('./mercado.js').articuloVista(id) : null;
      if (tarjeta || v.image) { image = tarjeta ? tarjeta.imagen : v.image; grande = medidas = true; }
      // la direccion tal cual se compartio (con su ?de=...): si no, X usa la tarjeta que ya tenia guardada de la otra
      enlace = '/app?' + [...chq].filter(([k, x]) => /^[a-z_]{1,20}$/.test(k) && x.length <= 60).map(([k, x]) => x ? `${k}=${encodeURIComponent(x)}` : k).join('&');
    }
  }
  const tags = `<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}">` +
    `<meta property="og:site_name" content="${esc(server || title)}"><meta property="og:description" content="${esc(desc)}">` +
    `<meta name="description" content="${esc(desc)}"><meta property="og:image" content="${esc(image)}">` +
    (medidas ? '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' : '') +
    (/\.jpe?g(\?|$)/i.test(image) ? '<meta property="og:image:type" content="image/jpeg">' : /\.png(\?|$)/i.test(image) ? '<meta property="og:image:type" content="image/png">' : '') +
    `<meta property="og:image:alt" content="${esc(title)}">` +
    (publicUrl ? `<meta property="og:url" content="${esc(publicUrl + enlace)}">` : '') +
    `<meta name="twitter:card" content="${grande ? 'summary_large_image' : 'summary'}"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}">` +
    `<meta name="twitter:image" content="${esc(image)}"><meta name="twitter:image:alt" content="${esc(title)}">`;
  return html.replace(/<title[^>]*>[^<]*<\/title>/i, `<title>${esc(title)}</title>`).replace('</head>', tags + '</head>');
}

function appName() {
  const row = db.prepare("SELECT value FROM server_settings WHERE key = 'server_name'").get();
  return String(process.env.PUENTE_TITULO || (row && row.value) || 'Haven').trim() || 'Haven';
}

// Contraseña nueva, lo mismo que hace Haven al usar un codigo de recuperacion:
// borra las claves de los mensajes directos cifrados y cierra las sesiones
// abiertas (Haven deja de aceptar sus tokens al subir password_version).
async function setPassword(user, password, how) {
  const bcrypt = require('/app/node_modules/bcryptjs');
  const hash = await bcrypt.hash(password, 12);
  db.prepare(`UPDATE users SET password_hash = ?, password_version = ?, temp_password_hash = NULL, must_change_password = 0,
                public_key = NULL, encrypted_private_key = NULL, e2e_key_salt = NULL, e2e_secret = NULL
              WHERE id = ?`).run(hash, (user.password_version || 1) + 1, user.id);
  clave.desmarcar(user.id); // ya tiene una contraseña que sabe
  try {
    for (const so of io.of('/').sockets.values()) {
      if (so.user && so.user.id === user.id) { so.emit('force-logout', { reason: 'password_changed' }); so.disconnect(true); }
    }
  } catch { /* sin sesiones abiertas */ }
  log(`recuperacion ${how}: contraseña nueva para "${user.username}" (Haven #${user.id}); sesiones cerradas y claves E2E borradas`);
}

// Pagina chiquita de resultado (confirmar el email), con el aspecto del ingreso
function resultPage(title, text, en) {
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!doctype html><html lang="${en ? 'en' : 'es'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(appName())}</title><link rel="stylesheet" href="/puente/login.css"></head>
<body class="auth-page"><div class="auth-container"><div class="auth-card"><div class="auth-header">
<img class="puente-login-logo" src="/puente/logo-carga.png?w=320" alt=""><h1>${esc(title)}</h1><p class="puente-login-sub">${esc(text)}</p></div>
<a class="btn-primary puente-boton" href="/app">${en ? 'Go to' : 'Ir a'} ${esc(appName())}</a></div></div></body></html>`;
}

// Todos los usuarios con lo que muestra la pagina "Miembros": desde cuando
// estan, su cuenta de Discord (y su antiguedad, que va en el numero de la
// cuenta), con que invitacion entraron, roles, mensajes y algunas señales.
let membersCache = null, historialCache = null;
function members() {
  if (membersCache && Date.now() - membersCache.at < 60 * 1000) return membersCache.list;
  const users = db.prepare(`SELECT id, username, display_name, avatar, created_at, is_admin, is_guest, totp_enabled
                            FROM users WHERE username != 'discord-historial'`).all();
  const counts = new Map(db.prepare(`SELECT user_id, COUNT(*) n, MAX(created_at) ultimo FROM messages
                                     WHERE user_id IS NOT NULL AND imported_from IS NULL GROUP BY user_id`).all().map(r => [r.user_id, r]));
  const roles = new Map();
  for (const r of db.prepare(`SELECT ur.user_id, r.name, r.color FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                              WHERE ur.channel_id IS NULL ORDER BY r.level DESC`).all()) {
    if (!roles.has(r.user_id)) roles.set(r.user_id, []);
    if (!roles.get(r.user_id).some(x => x.nombre === r.name)) roles.get(r.user_id).push({ nombre: r.name, color: r.color || null });
  }
  const invites = new Map(db.prepare(`SELECT u.user_id, c.code, c.label FROM invite_code_uses u JOIN invite_codes c ON c.id = u.invite_code_id`)
    .all().map(r => [r.user_id, r.label || r.code]));
  const links = new Map(db.prepare('SELECT haven_user_id, discord_user_id, discord_username, discord_global_name, linked_at FROM puente_vinculos').all()
    .map(r => [r.haven_user_id, r]));
  // El email de cada cuenta (la pagina es solo para administradores) y si esta confirmado
  let emails = new Map(), correos = new Map();
  try {
    for (const r of db.prepare('SELECT haven_user_id, email, confirmado FROM puente_emails').all()) {
      emails.set(r.haven_user_id, r.confirmado ? 'confirmado' : 'pendiente');
      if (r.email) correos.set(r.haven_user_id, r.email);
    }
  } catch { /* sin email */ }
  const online = new Set();
  try { for (const so of io.of('/').sockets.values()) if (so.user && so.user.id) online.add(so.user.id); } catch { /* sin conexiones */ }
  // Ultima vez conectado y desde donde entra (presencia.js)
  let presencia = new Map();
  // De donde llego (origenes.js)
  const origenes = require('./origenes.js').deCadaUno();
  // Cuanto uso CV Chat en la ultima semana (uso.js)
  let minutos7 = new Map();
  try { minutos7 = require('./uso.js').minutos7(); } catch { /* sin medir */ }
  try { presencia = require('./presencia.js').todas(); } catch { /* sin presencia */ }
  // Mensajes de Discord de cada cuenta (el historial que paso a su cuenta al vincular y lo que escribio
  // en Discord despues; el autor de Discord queda en puente_autores). Casi no cambian: cada 30 minutos
  if (!historialCache || Date.now() - historialCache.at > 30 * 60 * 1000) {
    historialCache = { at: Date.now(), map: new Map(db.prepare(`SELECT m.user_id, COUNT(*) n FROM puente_autores a JOIN messages m ON m.id = a.message_id
                                                                WHERE m.user_id IS NOT NULL GROUP BY m.user_id`).all().map(r => [r.user_id, r.n])) };
  }
  // Denuncias recibidas (denuncias.js)
  let denuncias = new Map();
  try { denuncias = new Map(db.prepare('SELECT autor_id, COUNT(*) n FROM puente_denuncias WHERE autor_id IS NOT NULL GROUP BY autor_id').all().map(r => [r.autor_id, r.n])); } catch { /* sin denuncias */ }
  const utc = s => (!s ? null : s.endsWith('Z') ? s : s.replace(' ', 'T') + 'Z');
  const discordCreated = id => { try { return new Date(Number((BigInt(id) >> 22n) + 1420070400000n)).toISOString(); } catch { return null; } };
  const list = users.map(u => {
    const c = counts.get(u.id), l = links.get(u.id);
    return {
      id: u.id, nombre: u.display_name || u.username, usuario: u.username, avatar: u.avatar || null,
      desde: utc(u.created_at), admin: !!u.is_admin, invitado: !!u.is_guest, dosPasos: !!u.totp_enabled,
      // los de CV Chat (sin los de Discord, que van aparte en recuperados)
      mensajes: c ? Math.max(0, c.n - (historialCache.map.get(u.id) || 0)) : 0, ultimo: c ? utc(c.ultimo) : null,
      roles: roles.get(u.id) || [], invitacion: invites.get(u.id) || null,
      discord: l ? { usuario: l.discord_username, nombre: l.discord_global_name || null, desde: discordCreated(l.discord_user_id), vinculado: utc(l.linked_at) } : null,
      email: emails.get(u.id) || null, correo: correos.get(u.id) || null, enLinea: online.has(u.id),
      visto: online.has(u.id) ? new Date().toISOString() : ((presencia.get(u.id) || {}).visto || null),
      entraDesde: (presencia.get(u.id) || {}).desde || null, usa: (presencia.get(u.id) || {}).usadas || [],
      recuperados: historialCache.map.get(u.id) || 0, denuncias: denuncias.get(u.id) || 0, origen: origenes.get(u.id) || null,
      minutos7: minutos7.get(u.id) || 0,
    };
  });
  membersCache = { at: Date.now(), list };
  return list;
}

function redirectUri() { return `${publicUrl}/puente/discord/callback`; }

function authorizeUrl(entry, scope = 'identify', res = null) {
  const now = Date.now();
  for (const [k, v] of states) if (v.exp < now) states.delete(k);
  for (const [k, v] of recoveries) if (v.exp < now) recoveries.delete(k);
  const state = crypto.randomBytes(24).toString('hex');
  states.set(state, { ...entry, exp: now + STATE_TTL_MS });
  if (res) res.setHeader('Set-Cookie', [].concat(res.getHeader('Set-Cookie') || [], `puente_discord=${state}; Path=/puente/discord; Max-Age=${Math.round(STATE_TTL_MS / 1000)}; HttpOnly; Secure; SameSite=Lax${cuenta.dominioCookie(res.req)}`));
  const q = new URLSearchParams({ client_id: clientId, response_type: 'code', scope, redirect_uri: redirectUri(), state, prompt: 'consent' });
  return `https://discord.com/oauth2/authorize?${q}`;
}

function readJson(req, limit = 10000) {
  return new Promise(resolve => {
    let size = 0; const parts = [];
    req.on('data', c => { size += c.length; if (size > limit) { req.destroy(); resolve(null); } else parts.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch { resolve(null); } });
    req.on('error', () => resolve(null));
  });
}


// ── Entrar con Discord: ayudas ──
// Que hacer con quien volvio de Discord: { listo } (entra), { nuevo } (crear la cuenta) o { error }
// (juego: la pagina del juego desde la que vino, para volver ahi)
function loginWithDiscord(me, juego = null) {
  const now = Date.now();
  for (const m of [handoffs, signups]) for (const [k, v] of m) if (v.exp < now) m.delete(k);
  const code = crypto.randomBytes(24).toString('hex');
  const l = db.prepare('SELECT haven_user_id FROM puente_vinculos WHERE discord_user_id = ?').get(String(me.id));
  if (!l) {
    if (require('./baneos.js').isDiscordBanned(me.id)) return { error: 'ban' };
    // Su historial ya es de una cuenta (que lo desvinculo): que entre con esa, en vez de crear otra
    if (historyOwner(me.id)) return { error: 'con-historial' };
    signups.set(code, { me, juego, exp: now + SIGNUP_TTL_MS }); return { nuevo: code };
  }
  const user = db.prepare('SELECT id, username, is_admin, totp_enabled FROM users WHERE id = ?').get(l.haven_user_id);
  if (!user) return { error: 'discord' };
  // Como en la recuperacion: los admins y las cuentas con verificacion en dos pasos, con contraseña
  // Admins y cuentas con la app de codigos: tambien, con el codigo por email en un dispositivo nuevo (dospasos.js)
  if (!dospasos.on() && user.is_admin) return { error: 'admin' };
  if (!dospasos.on() && user.totp_enabled) return { error: '2fa' };
  if (db.prepare('SELECT 1 FROM bans WHERE user_id = ?').get(user.id)) return { error: 'ban' };
  handoffs.set(code, { ...sessionFor(user.id), juego, exp: now + HANDOFF_TTL_MS });
  log(`entro con Discord: ${user.username} (Haven #${user.id})`);
  return { listo: code };
}
// La cuenta que tiene confirmado el mismo mail que Discord confirmo (o null). Con las mismas reglas que
// "Entrar con Discord": sin las suspendidas, y sin admins ni cuentas con codigos si no hay codigo por mail
function cuentaConMismoMail(me) {
  try {
    if (!email.on() || !me || !me.verified || !me.email) return null;
    const addr = String(me.email).trim().toLowerCase();
    const u = db.prepare(`SELECT u.id, u.username, u.display_name, u.avatar, u.is_admin, u.totp_enabled
                          FROM puente_emails e JOIN users u ON u.id = e.haven_user_id
                          WHERE lower(e.email) = ? AND e.confirmado = 1`).get(addr);
    if (!u) return null;
    if (!dospasos.on() && (u.is_admin || u.totp_enabled)) return null;
    if (db.prepare('SELECT 1 FROM bans WHERE user_id = ?').get(u.id)) return null;
    return u;
  } catch (err) { warn('entrar: mismo mail:', err.message); return null; }
}
// La sesion de Haven para una cuenta (como la da su inicio de sesion)
function sessionFor(userId) {
  const u = db.prepare('SELECT id, username, display_name, is_admin FROM users WHERE id = ?').get(userId);
  const user = { id: u.id, username: u.username, isAdmin: !!u.is_admin, displayName: u.display_name || u.username };
  return { token: generateToken({ id: user.id, username: user.username, isAdmin: user.isAdmin, displayName: user.displayName }), user };
}
function discordAvatarUrl(me) {
  if (me.avatar) return `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=128`;
  return `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(me.id) >> 22n) % 6}.png`;
}
const RESERVED = () => String(process.env.ADMIN_USERNAME || '').toLowerCase();
const usernameTaken = name => !!db.prepare('SELECT 1 FROM users WHERE LOWER(username) = LOWER(?)').get(name) || name.toLowerCase() === RESERVED() || name.toLowerCase() === 'discord-historial';
// Las reglas de usuario de Haven: 3 a 20 caracteres, letras, numeros y "_"
function usernameProblem(name) {
  if (name.length < 3 || name.length > 20) return 'El nombre de usuario tiene que tener entre 3 y 20 caracteres.';
  if (!/^[a-zA-Z0-9_]+$/.test(name)) return 'El nombre de usuario solo puede tener letras, números y "_".';
  if (usernameTaken(name)) return 'Ese nombre de usuario ya existe: elegí otro.';
  return null;
}
// El de Discord, adaptado a esas reglas y libre
function proposeUsername(me) {
  let base = String(me.username || '').replace(/[^a-zA-Z0-9_]+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20);
  if (base.length < 3) base = (base + '_cv').replace(/^_+/, '').padEnd(3, '0').slice(0, 20);
  if (!usernameTaken(base)) return base;
  for (let i = 2; i < 1000; i++) { const c = base.slice(0, 20 - String(i).length) + i; if (!usernameTaken(c)) return c; }
  return base.slice(0, 14) + crypto.randomBytes(3).toString('hex');
}
// Crear la cuenta con el registro de Haven (sus reglas, roles y canales de entrada),
// con una contraseña al azar: se entra con Discord, y si quiere una contraseña, la
// pone con "¿Olvidaste tu contraseña?"
async function registerThroughHaven(req, username) {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress || '';
  const password = crypto.randomBytes(24).toString('base64url');
  try {
    const r = await fetch(`http://127.0.0.1:${process.env.PORT || 3000}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, 'X-Puente-Interno': INTERNAL },
      body: JSON.stringify({ username, password, eulaVersion: '2.0', ageVerified: true }),
      signal: AbortSignal.timeout(20000),
    });
    const data = await r.json().catch(() => ({}));
    // Con una contraseña que la persona no sabe: "Poné una contraseña" (clave.js)
    if (r.ok && data.user && data.user.id) {
      clave.marcar(data.user.id);
      require('./origenes.js').alCrear(data.user.id, req);
      if (/[?&]en=1(?:&|$)/.test(req.url || '')) naceEnIngles(data.user.id); // (la pagina en ingles pide con ?en=1: entrar-en.js)
      return { ok: true, user: data.user };
    }
    if (data.code === 'username_unavailable') return { ok: false, error: 'Ese nombre de usuario ya existe: elegí otro.' };
    if (r.status === 429) return { ok: false, error: 'Hubo demasiados intentos. Esperá un rato y probá de nuevo.' };
    if (r.status === 403) return { ok: false, error: 'El registro de cuentas nuevas está cerrado ahora. Pedile ayuda a un administrador.' };
    warn('entrar con Discord: Haven no creo la cuenta:', r.status, data.error || '');
    return { ok: false, error: 'No se pudo crear la cuenta. Probá de nuevo en un momento.' };
  } catch (err) {
    warn('entrar con Discord:', err.message);
    return { ok: false, error: 'No se pudo crear la cuenta. Probá de nuevo en un momento.' };
  }
}

// Iniciar sesion: Haven compara el usuario letra por letra, y en el celular el teclado pone la primera en mayuscula
// ("Coso1947"); otros escriben su email. Devuelve el usuario como esta guardado: sin espacios de mas, sin importar
// mayusculas (si hay una sola cuenta asi) o, si se escribio un email, la cuenta con ese email confirmado. Si no aparece,
// queda lo escrito (Haven contesta lo de siempre: usuario o contraseña incorrectos). La contraseña no se toca. Lo llama
// haven/src/auth.js (/login, antes que lo de Haven, por src/cvchat.js)
function usuarioParaEntrar(escrito) {
  if (!preparado || typeof escrito !== 'string') return escrito;
  const dato = escrito.trim();
  let usuario = dato;
  if (dato && !db.prepare('SELECT 1 FROM users WHERE username = ?').get(dato)) {
    const iguales = db.prepare('SELECT username FROM users WHERE username = ? COLLATE NOCASE AND IFNULL(is_guest, 0) = 0 LIMIT 2').all(dato);
    if (iguales.length === 1) usuario = iguales[0].username;
    else if (!iguales.length && dato.includes('@')) {
      const porEmail = db.prepare(`SELECT u.username FROM puente_emails e JOIN users u ON u.id = e.haven_user_id
        WHERE lower(e.email) = ? AND e.confirmado = 1 AND IFNULL(u.is_guest, 0) = 0 LIMIT 2`).all(dato.toLowerCase());
      if (porEmail.length === 1) usuario = porEmail[0].username;
    }
  }
  return usuario;
}

// Crearse una cuenta: el email es obligatorio (email.js) y no se puede usar el nombre de otra persona (identidad.js).
// Devuelve el error para mostrar, o null. El email no le llega a Haven: se guarda (y se manda a confirmar) cuando la
// cuenta queda creada (sesionNueva). Las cuentas que crea el puente mismo (con INTERNAL) no pasan por aca. Lo llama
// haven/src/auth.js (/register, antes que lo de Haven, por src/cvchat.js)
const registros = new WeakMap(); // pedido -> { email, pista, en }
function antesDeRegistrar(req) {
  if (!preparado || !email.on() || req.headers['x-puente-interno'] === INTERNAL) return null;
  const body = req.body;
  if (!body || typeof body !== 'object') return 'Solicitud inválida.';
  const en = body.en === true; // (la pantalla de entrar en ingles, web/login.js: el error, en ingles)
  delete body.en;
  const r = email.paraRegistrarse(body, (b) => require('./identidad.js').problem(0, String(b.username || '')));
  if (r.error) return en ? entrarEn.traducir(r.error) : r.error;
  delete body.email;
  registros.set(req, { email: r.email, pista: email.pistaDe(req), en });
  return null;
}

// La cuenta creada desde la pantalla de entrar en ingles queda en ingles, como si la persona lo hubiera elegido en
// Configuracion → Idioma y hora (pedido del dueño, 22/12/2026): el chat se le abre en ingles la primera vez y tambien en
// un dispositivo nuevo (la cookie va con la del dispositivo: dospasos.js, recordar), y lo mismo el resto del club y los
// mails. Va antes de armar la respuesta. Las cuentas que ya existian siguen como estaban
function naceEnIngles(id) {
  try { idioma.guardar(id, 'en'); } catch (err) { warn('el idioma de la cuenta nueva:', err.message); }
}

// Una sesion nueva ('entrar', 'app' o 'registro': haven/src/auth.js, por src/cvchat.js): lo que se contesta. La cuenta
// nueva guarda su email; en un dispositivo nuevo, en vez de la sesion se pide el codigo que llega por email, y donde ya
// se paso, el dispositivo queda recordado (dospasos.js)
async function sesionNueva(req, res, como, cuerpo) {
  if (!preparado || !cuerpo || !cuerpo.token || !cuerpo.user || !cuerpo.user.id) return cuerpo;
  const id = cuerpo.user.id;
  const reg = como === 'registro' ? registros.get(req) : null;
  if (como === 'registro') require('./origenes.js').alCrear(id, req); // por donde llego (las del puente mismo, en registerThroughHaven)
  if (reg && reg.en) naceEnIngles(id);
  if (reg) setImmediate(() => email.saveAndVerify(id, reg.email, reg.pista).catch(err => warn('email al registrarse:', err.message)));
  return dospasos.on() ? dospasos.sesionNueva(req, res, como, cuerpo) : cuerpo;
}

const MSG_CON_HISTORIAL = () => `El historial de ese Discord ya está en una cuenta de ${appName()}. Entrá con esa cuenta (con tu usuario y contraseña, o con un código por mail) y, si querés, volvé a vincular Discord desde "Mi cuenta".`;
function ghostId() {
  const g = db.prepare("SELECT id FROM users WHERE username = 'discord-historial'").get();
  return g ? g.id : null;
}

// Devuelve cuantos mensajes del historial pasaron a la cuenta, o -1 si ese historial es de otra cuenta
function historyOwner(discordUserId) { const r = db.prepare('SELECT haven_user_id FROM puente_historial WHERE discord_user_id = ?').get(String(discordUserId)); return r ? r.haven_user_id : null; }
function link(havenUserId, me) {
  return db.transaction(() => {
    const prev = db.prepare('SELECT discord_user_id FROM puente_vinculos WHERE haven_user_id = ?').get(havenUserId);
    if (prev && prev.discord_user_id !== me.id) unlink(havenUserId, prev.discord_user_id);
    db.prepare(`INSERT INTO puente_vinculos (discord_user_id, haven_user_id, discord_username, discord_global_name, discord_avatar)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(discord_user_id) DO UPDATE SET discord_username = excluded.discord_username,
                  discord_global_name = excluded.discord_global_name, discord_avatar = excluded.discord_avatar`)
      .run(me.id, havenUserId, me.username, me.global_name || null, me.avatar || null);
    nombres.applyName(db, havenUserId, me.global_name || me.username);
    const owner = historyOwner(me.id);
    if (owner && owner !== havenUserId) return -1;
    if (!owner) db.prepare('INSERT INTO puente_historial (discord_user_id, haven_user_id, desde) VALUES (?, ?, ?)').run(String(me.id), havenUserId, Date.now());
    // Sin el nombre de Discord guardado en cada mensaje: se ven con el de la cuenta (nombres.js). Con muchos mensajes,
    // en tandas en segundo plano para no trabar el chat (historial-mover.js)
    return require('./historial-mover.js').mover(havenUserId, me.id);
  })();
}

// Desvincular corta la sincronizacion; el historial sigue siendo de la cuenta (puente_historial)
function unlink(havenUserId, discordUserId) {
  return db.transaction(() => {
    nombres.releaseName(db, havenUserId);
    db.prepare('DELETE FROM puente_vinculos WHERE haven_user_id = ?').run(havenUserId);
    return 0;
  })();
}
// Solo para admins: pasar el historial de una cuenta de Discord a otra cuenta (o devolverlo al importado con null)
function moveHistory(discordUserId, toHavenUserId) {
  discordUserId = String(discordUserId);
  return db.transaction(() => {
    require('./historial-mover.js').olvidar(discordUserId); // si estaba pasando en tandas, lo de aca manda
    const from = historyOwner(discordUserId);
    const dest = toHavenUserId || ghostId();
    const n = db.prepare(`UPDATE messages SET user_id = ?, imported_from = ${toHavenUserId ? 'NULL' : "'discord'"}
                          WHERE id IN (SELECT message_id FROM puente_autores WHERE discord_user_id = ?)${from ? ' AND user_id = ?' : " AND imported_from = 'discord'"}`)
      .run(...[dest, discordUserId].concat(from ? [from] : [])).changes;
    if (toHavenUserId) db.prepare('INSERT OR REPLACE INTO puente_historial (discord_user_id, haven_user_id, desde) VALUES (?, ?, ?)').run(discordUserId, toHavenUserId, Date.now());
    else db.prepare('DELETE FROM puente_historial WHERE discord_user_id = ?').run(discordUserId);
    return n;
  })();
}

// El puente y la sincronizacion apuntan aqui el autor de cada mensaje de Discord.
function recordAuthor(messageId, discordUserId) {
  if (messageId && discordUserId) db.prepare('INSERT OR IGNORE INTO puente_autores (message_id, discord_user_id) VALUES (?, ?)').run(messageId, discordUserId);
}

module.exports = { setup, atender, pagina, marcos, usuarioParaEntrar, antesDeRegistrar, sesionNueva, vistaPrevia, vistaPreviaGuardar, appName, recordAuthor, whoReacted, historyOwner, moveHistory, members };
