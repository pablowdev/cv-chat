// La prueba de la app de Android en Google Play: quienes la usan, cuanto y en que, para la pestaña "App" del panel
// de administradores (web/aviso.js), y la medalla "📱 Tester de la app".
//
//  - Medalla: la app de Play abre /app?app=play; web/aviso.js, una vez por sesion, avisa "puente-tester-play" por
//    el socket. Queda para siempre; solo se gana hasta HASTA.
//  - Uso en la app: el contador de uso (uso.js) dice si el tiempo es de la app ({ a: 'play' | 'apk' }); aca se
//    guarda aparte, por dia, persona y seccion (puente_app_uso). Solo totales, como uso.js: nada de lo que se escribe.
//
//  GET  /puente/api/admin/app            (solo administradores) -> todo lo de la pestaña "App"
//  POST /puente/api/admin/app/invitado   { id } (solo administradores): CV Chat lo invita a ser tester (un aviso en su
//                                        campanita y al celular, con el enlace a /tester) y queda anotado

let db = null, warn = () => {};
const HASTA = Date.parse(process.env.PUENTE_TESTER_HASTA || '2027-01-01T03:00:00Z');
// La segunda vuelta de la prueba (Google pidio 14 dias mas desde el 18/11/2026, con 12 testers o mas)
const PRUEBA = { desde: '2026-11-18', hasta: '2026-12-02', minimo: 12 };
const AR = 3 * 3600e3;
const URL_TESTER = 'https://circulovicioso.club/tester';
const URL_PLAY = 'https://play.google.com/store/apps/details?id=club.circulovicioso.chat';
const diaAR = (ms) => new Date(ms - AR).toISOString().slice(0, 10);

// ── La app publicada en Google Play ──
// Mientras la app esta en prueba cerrada, su pagina publica de Play contesta 404; recien cuando sale para todos
// contesta 200. Se pregunta al arrancar y despues cada media hora, hasta que contesta 200: desde ahi queda anotado
// (puente_play_estado) y no se pregunta mas. PUENTE_PLAY_PUBLICADA=1 o 0 lo fuerza (para probar).
// Con la app publicada (pedido del dueño, 9/12/2026: "deberia cambiar ahi y en todos lados donde todavia diga eso
// de la prueba"): el cartel del navegador (instalar.js: vincular.js le escribe el dato) lleva directo a Google Play,
// /puente/android (los botones de la web) manda a Play en vez de a /tester, los avisos del panel ya no hablan de
// testers y la medalla "Tester de la app" no la gana nadie mas.
let publicadaYa = false, revisandoPlay = false;
function publicada() {
  const f = String(process.env.PUENTE_PLAY_PUBLICADA || '').trim();
  if (f === '1') return true;
  if (f === '0') return false;
  return publicadaYa;
}
async function revisarPlay() {
  if (publicadaYa || revisandoPlay || !db) return;
  revisandoPlay = true;
  try {
    const r = await fetch(URL_PLAY + '&hl=es_419', { redirect: 'manual', signal: AbortSignal.timeout(20e3), headers: { 'user-agent': 'Mozilla/5.0 (CV Chat)' } });
    if (r.status !== 200) return;
    publicadaYa = true;
    db.prepare("INSERT OR REPLACE INTO puente_play_estado (clave, valor, cuando) VALUES ('publicada', '1', ?)").run(Date.now());
    warn('play: la app ya está publicada en Google Play: el cartel del chat y los botones de la web llevan a Play');
    // (a los administradores, una sola vez: al celular, o el cartelito con la app abierta)
    try {
      const admins = db.prepare("SELECT id FROM users WHERE is_admin = 1 AND IFNULL(is_guest, 0) = 0 AND username != 'discord-historial'").all();
      for (const a of admins) require('./avisos.js').avisarUsuario(a.id, { title: '🎉 La app ya está en Google Play', body: 'El cartel del chat y los botones de la web ya llevan a Google Play y no hablan más de la prueba.', url: URL_PLAY, tag: 'puente-play-publicada' });
    } catch (err) { warn('play: aviso a los administradores:', err.message); }
  } catch { /* sin internet o tardo: la proxima vuelta */ } finally { revisandoPlay = false; }
}

function setup(ctx) {
  ({ db, warn } = ctx);
  db.exec(`
    CREATE TABLE IF NOT EXISTS puente_testers_play (user_id INTEGER PRIMARY KEY, desde INTEGER NOT NULL, ultimo INTEGER NOT NULL, veces INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS puente_app_uso (
      dia TEXT NOT NULL, user_id INTEGER NOT NULL, app TEXT NOT NULL, seccion TEXT NOT NULL, seg INTEGER NOT NULL DEFAULT 0, visitas INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (dia, user_id, app, seccion)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS puente_invitados_tester (user_id INTEGER PRIMARY KEY, cuando INTEGER NOT NULL, por INTEGER);
    CREATE TABLE IF NOT EXISTS puente_pedidos_opinion (user_id INTEGER PRIMARY KEY, cuando INTEGER NOT NULL, por INTEGER);
    CREATE TABLE IF NOT EXISTS puente_android_web (user_id INTEGER PRIMARY KEY, primero TEXT NOT NULL, ultimo TEXT NOT NULL);
  `);
  // por donde llego cada tester (la cookie cv_tester_de: la pagina /tester, el cartel del chat...)
  if (!db.prepare("SELECT 1 FROM pragma_table_info('puente_testers_play') WHERE name = 'origen'").get()) db.exec('ALTER TABLE puente_testers_play ADD COLUMN origen TEXT');
  // la app publicada en Google Play (ver publicada): anotada, o se pregunta hasta que lo este
  db.exec('CREATE TABLE IF NOT EXISTS puente_play_estado (clave TEXT PRIMARY KEY, valor TEXT NOT NULL, cuando INTEGER NOT NULL)');
  publicadaYa = !!db.prepare("SELECT 1 FROM puente_play_estado WHERE clave = 'publicada' AND valor = '1'").get();
  if (!publicadaYa) {
    setTimeout(revisarPlay, 90e3).unref();
    const t = setInterval(() => { if (publicadaYa) clearInterval(t); else revisarPlay(); }, 30 * 60e3);
    t.unref();
  }
  ctx.io.on('connection', (socket) => {
    let hecho = false;
    socket.on('puente-tester-play', (d) => {
      if (hecho || !socket.user || socket.user.isGuest) return;
      hecho = true;
      const de = d && typeof d.de === 'string' && /^[a-z0-9-]{1,20}$/.test(d.de) ? d.de : null;
      try {
        const ahora = Date.now();
        const ya = db.prepare('SELECT 1 FROM puente_testers_play WHERE user_id = ?').get(socket.user.id);
        if (ya) db.prepare('UPDATE puente_testers_play SET ultimo = ?, veces = veces + 1, origen = COALESCE(origen, ?) WHERE user_id = ?').run(ahora, de, socket.user.id);
        // (con la app ya publicada en Play no hay mas testers: no se gana la medalla)
        else if (ahora < HASTA && !publicada()) db.prepare('INSERT INTO puente_testers_play (user_id, desde, ultimo, origen) VALUES (?, ?, ?, ?)').run(socket.user.id, ahora, ahora, de);
      } catch (err) { warn('tester play:', err.message); }
    });
  });
}

// uso.js: el tiempo que se uso desde la app (filas: [[seccion, segundos]])
function uso(dia, userId, app, filas, visitas) {
  if (!db || (app !== 'play' && app !== 'apk')) return;
  const poner = db.prepare(`INSERT INTO puente_app_uso (dia, user_id, app, seccion, seg, visitas) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(dia, user_id, app, seccion) DO UPDATE SET seg = seg + excluded.seg, visitas = visitas + excluded.visitas`);
  for (const [k, n] of filas) poner.run(dia, userId, app, k, n, 0);
  if (visitas) poner.run(dia, userId, app, filas.length ? filas[0][0] : 'otros', 0, visitas);
}

// uso.js: esta persona uso CV Chat desde el navegador de un celular Android (no la app): candidata a tester
function android(userId, dia) {
  if (!db) return;
  db.prepare('INSERT INTO puente_android_web (user_id, primero, ultimo) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET ultimo = excluded.ultimo').run(userId, dia, dia);
}

// Para logros.js: [[id, emoji, nombre, detalle]]
function insignias(uid) {
  try {
    if (db && db.prepare('SELECT 1 FROM puente_testers_play WHERE user_id = ?').get(Number(uid))) {
      return [['tester-play', '📱', 'Tester de la app', 'Probó la app de CV Chat para Android en Google Play antes de que saliera para todos']];
    }
  } catch { /* sin la tabla */ }
  return [];
}

// ── La pestaña "App" ──
function nombreSeccion(k, canales, juegos) {
  if (k.startsWith('c:')) { const c = canales.get(Number(k.slice(2))); return c ? '#' + c : 'un canal'; }
  if (k.startsWith('j:')) { const id = k.slice(2); return juegos.get(id) || id; }
  return { dm: 'Mensajes directos', mercado: 'Marketplace', foro: 'Foro', miembros: 'Miembros', otros: 'Otros' }[k] || k;
}

function datos() {
  const ahora = Date.now(), hoy = diaAR(ahora);
  const hace = (n) => diaAR(ahora - n * 864e5);
  const persona = db.prepare('SELECT id, COALESCE(display_name, username) nombre, avatar FROM users WHERE id = ?');
  const canales = new Map(db.prepare('SELECT id, name FROM channels WHERE IFNULL(is_dm, 0) = 0').all().map((c) => [c.id, c.name]));
  const juegos = new Map();
  try { for (const f of require('./juegos-registro.js').lista()) { juegos.set(f.id, f.nombre); for (const e of f.estadisticas || []) if (e && e.id) juegos.set(e.id, e.nombre); } } catch { /* sin registro */ }

  // Los ultimos 14 dias: cuantos usaron la app de Play cada dia (y la del APK, para comparar)
  const dias = [];
  for (let i = 13; i >= 0; i--) dias.push(hace(i));
  const porDia = (app) => {
    const m = new Map(db.prepare(`SELECT dia, COUNT(DISTINCT user_id) n FROM puente_app_uso WHERE app = ? AND dia >= ? AND seg > 0 GROUP BY dia`).all(app, dias[0]).map((r) => [r.dia, r.n]));
    return dias.map((d) => m.get(d) || 0);
  };
  const serie = { dias, play: porDia('play'), apk: porDia('apk') };
  const distintos = (app, desde) => db.prepare('SELECT COUNT(DISTINCT user_id) n FROM puente_app_uso WHERE app = ? AND dia >= ? AND seg > 0').get(app, desde).n;
  const minutos = (app, desde) => Math.round((db.prepare('SELECT COALESCE(SUM(seg), 0) s FROM puente_app_uso WHERE app = ? AND dia >= ?').get(app, desde).s) / 60);

  // Cada tester: desde cuando, la ultima vez, cuantos dias la uso en los ultimos 14, cuanto y en que
  // Por donde llego: lo que trajo de la pagina o el cartel (cookie) o, si no, lo que le llego antes de abrir la app
  const cuando = (sql, id) => { try { const r = db.prepare(sql).get(id); return r ? r.c : null; } catch { return null; } };
  const llego = (t) => {
    if (t.origen) return t.origen;
    const inv = cuando('SELECT cuando c FROM puente_invitados_tester WHERE user_id = ?', t.user_id);
    if (inv && inv < t.desde) return 'aviso';
    const rec = cuando('SELECT enviado c FROM puente_recordatorio_play WHERE haven_user_id = ?', t.user_id);
    if (rec && rec < t.desde) return 'mail';
    const ip = cuando('SELECT enviado c FROM puente_invitaciones_play WHERE haven_user_id = ?', t.user_id);
    if (ip && ip < t.desde) return 'mail-nov';
    return null;
  };
  const testers = db.prepare('SELECT user_id, desde, ultimo, veces, origen FROM puente_testers_play ORDER BY ultimo DESC').all().map((t) => {
    const p = persona.get(t.user_id) || { id: t.user_id, nombre: '(cuenta borrada)', avatar: null };
    const d14 = db.prepare("SELECT COUNT(DISTINCT dia) n, COALESCE(SUM(seg), 0) s FROM puente_app_uso WHERE user_id = ? AND app = 'play' AND dia >= ?").get(t.user_id, dias[0]);
    const hoyS = db.prepare("SELECT COALESCE(SUM(seg), 0) s FROM puente_app_uso WHERE user_id = ? AND app = 'play' AND dia = ?").get(t.user_id, hoy).s;
    const ult = db.prepare("SELECT MAX(dia) d FROM puente_app_uso WHERE user_id = ? AND app = 'play' AND seg > 0").get(t.user_id).d;
    const top = db.prepare("SELECT seccion, SUM(seg) s FROM puente_app_uso WHERE user_id = ? AND app = 'play' AND dia >= ? GROUP BY seccion ORDER BY s DESC LIMIT 3").all(t.user_id, dias[0])
      .filter((r) => r.s > 0).map((r) => ({ que: nombreSeccion(r.seccion, canales, juegos), min: Math.round(r.s / 60) }));
    let opiniones = 0;
    try { opiniones = db.prepare('SELECT COUNT(*) n FROM puente_opiniones WHERE user_id = ?').get(t.user_id).n; } catch { /* sin opiniones */ }
    return { id: p.id, nombre: p.nombre, avatar: p.avatar, desde: t.desde, llego: llego(t), pedidoOpinion: cuando('SELECT cuando c FROM puente_pedidos_opinion WHERE user_id = ?', t.user_id), ultimo: Math.max(t.ultimo, ult ? Date.parse(ult + 'T12:00:00Z') : 0), ultimoDia: ult,
      dias14: d14.n, min14: Math.round(d14.s / 60), minHoy: Math.round(hoyS / 60), aperturas: t.veces, top, opiniones };
  });
  const ids = new Set(testers.map((t) => t.id));

  // A quienes invitar: primero los que usan CV Chat desde el navegador de un celular Android (se sabe desde el 19/11);
  // despues, aparte, los que mas lo usaron en la semana sin ese dato. Ninguno es tester todavia
  const androidWeb = new Set(db.prepare('SELECT user_id FROM puente_android_web WHERE ultimo >= ?').all(dias[0]).map((r) => r.user_id));
  const candidatos = db.prepare(`SELECT user_id, SUM(seg) s, COUNT(DISTINCT dia) d FROM puente_uso WHERE dia >= ? GROUP BY user_id ORDER BY s DESC LIMIT 300`).all(hace(13))
    .filter((r) => !ids.has(r.user_id)).map((r) => {
      const p = persona.get(r.user_id); const g = p && db.prepare('SELECT IFNULL(is_guest, 0) g, is_admin a FROM users WHERE id = ?').get(r.user_id);
      const inv = p && db.prepare('SELECT cuando FROM puente_invitados_tester WHERE user_id = ?').get(r.user_id);
      return p && !g.g ? { id: p.id, nombre: p.nombre, avatar: p.avatar, min7: Math.round(r.s / 60), dias7: r.d, invitado: inv ? inv.cuando : null, android: androidWeb.has(r.user_id), apk: !!db.prepare("SELECT 1 FROM puente_app_uso WHERE user_id = ? AND app = 'apk' AND dia >= ? LIMIT 1").get(r.user_id, hace(13)) } : null;
    }).filter(Boolean);
  const candAndroid = candidatos.filter((c) => c.android);
  const candOtros = candidatos.filter((c) => !c.android).slice(0, 15);

  let opiniones = [];
  try {
    opiniones = db.prepare('SELECT o.id, o.texto, o.puntaje, o.plataforma, o.version, o.cuando, o.user_id, o.respuesta, o.respondida FROM puente_opiniones o ORDER BY o.id DESC LIMIT 30').all()
      .map((o) => ({ ...o, nombre: (persona.get(o.user_id) || {}).nombre || '(cuenta borrada)', esTester: ids.has(o.user_id) }));
  } catch { /* sin opiniones */ }

  const activosHoy = testers.filter((t) => t.ultimoDia === hoy).length;
  const transcurridos = Math.max(0, Math.min(14, Math.floor((ahora - Date.parse(PRUEBA.desde + 'T21:56:00Z')) / 864e5)));
  return {
    ahora, hoy, prueba: { ...PRUEBA, transcurridos },
    resumen: {
      testers: testers.length, activosHoy, activos7: distintos('play', hace(6)), activos14: distintos('play', dias[0]),
      minHoy: minutos('play', hoy), min7: minutos('play', hace(6)), apk7: distintos('apk', hace(6)),
      nuevos7: testers.filter((t) => t.desde >= ahora - 7 * 864e5).length,
    },
    serie, testers, candidatos: candAndroid, otros: candOtros, opiniones,
    origenes: testers.reduce((m, t) => { const k = t.llego || 'sin-dato'; m[k] = (m[k] || 0) + 1; return m; }, {}),
  };
}

async function handle(req, res, p, u, h) {
  // Publicas: si la app ya esta en Google Play (para la web: /tester lleva a Play cuando ya salio) y el boton de
  // Android de la web, que lleva a Play o, mientras esta en prueba, a la pagina de los testers (con su ?de=)
  if (p === '/puente/api/app-play') {
    if (req.method !== 'GET') return h.json(res, 405, { error: 'metodo' });
    res.setHeader('Access-Control-Allow-Origin', '*');
    return h.json(res, 200, { publicada: publicada(), url: publicada() ? URL_PLAY : URL_TESTER });
  }
  if (p === '/puente/android') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return h.json(res, 405, { error: 'metodo' });
    const de = (u && u.searchParams.get('de')) || '';
    const destino = publicada() ? URL_PLAY : URL_TESTER + (/^[a-z0-9-]{1,20}$/.test(de) ? '?de=' + de : '');
    res.writeHead(302, { Location: destino, 'Cache-Control': 'no-store' });
    res.end();
    return true;
  }
  if (p !== '/puente/api/admin/app' && p !== '/puente/api/admin/app/invitado' && p !== '/puente/api/admin/app/opinar') return false;
  const user = h.sessionUser(req);
  if (!user) return h.json(res, 401, { error: 'sin sesion' });
  const a = db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id);
  if (!a || !a.is_admin) return h.json(res, 403, { error: 'solo administradores' });
  // Pedirle a un tester que deje su opinion en Google Play (los comentarios privados de la prueba, que ve Google):
  // CV Chat le avisa en la campanita y al celular, con el enlace a la pagina de la app en Play
  if (p === '/puente/api/admin/app/opinar') {
    if (req.method !== 'POST') return h.json(res, 405, { error: 'metodo' });
    const b = (await h.readJson(req, 2000).catch(() => null)) || {};
    const id = Number(b.id);
    if (!(id > 0) || !db.prepare('SELECT 1 FROM puente_testers_play WHERE user_id = ?').get(id)) return h.json(res, 400, { error: 'No es tester.' });
    const ya = db.prepare('SELECT cuando FROM puente_pedidos_opinion WHERE user_id = ?').get(id);
    if (ya && Date.now() - ya.cuando < 20 * 3600e3) return h.json(res, 429, { error: 'Ya se lo pediste hoy.' });
    // (con la app ya publicada, la opinion es la reseña de Google Play)
    const titulo = publicada() ? 'CV Chat: ¿nos dejás tu reseña?' : 'CV Chat: ¡necesitamos tu opinión de la app!';
    const texto = publicada() ? 'Si te gusta la app, dejá tu reseña en Google Play: nos ayuda un montón a que la encuentre más gente 🙏'
      : 'Necesitamos opiniones de la app para que Google la apruebe en Play Store. Si podés, entrá un segundo y comentá algo de la app acá 🙏';
    try { require('./campana.js').registrar(id, { origen: 'chat', titulo, texto, url: URL_PLAY, clave: 'tester-op-' + id + '-' + diaAR(Date.now()) }); } catch (err) { warn('tester play: campanita:', err.message); }
    try { require('./avisos.js').avisarUsuario(id, { title: titulo, body: texto, url: URL_PLAY, tag: 'puente-tester-op' }); } catch (err) { warn('tester play: aviso:', err.message); }
    db.prepare('INSERT INTO puente_pedidos_opinion (user_id, cuando, por) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET cuando = excluded.cuando, por = excluded.por').run(id, Date.now(), user.id);
    return h.json(res, 200, { ok: true, cuando: Date.now() });
  }
  if (p === '/puente/api/admin/app/invitado') {
    if (req.method !== 'POST') return h.json(res, 405, { error: 'metodo' });
    const b = (await h.readJson(req, 2000).catch(() => null)) || {};
    const id = Number(b.id);
    if (!(id > 0) || !db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)) return h.json(res, 400, { error: 'No existe esa cuenta.' });
    const ya = db.prepare('SELECT cuando FROM puente_invitados_tester WHERE user_id = ?').get(id);
    if (ya && Date.now() - ya.cuando < 20 * 3600e3) return h.json(res, 429, { error: 'Ya lo invitaste hoy.' });
    // El aviso es de CV Chat, no de quien toca el boton: en la campanita y al celular (o el cartelito, con la app abierta)
    // (con la app ya publicada: que la baje de Google Play, sin testers ni medalla)
    const ya2 = publicada(), urlInv = ya2 ? URL_PLAY : URL_TESTER;
    const titulo = ya2 ? 'CV Chat: ¿tenés Android? Bajate la app' : 'CV Chat: ¿tenés Android? Sé tester de la app';
    const texto = ya2 ? 'La app de CV Chat ya está en Google Play: instalala y tené el chat en tu celular, con avisos cuando te escriben.'
      : 'Bajate la app de CV Chat en Google Play antes que nadie y llevate la medalla 📱 Tester de la app. Es un botón y seguís los pasos.';
    try { require('./campana.js').registrar(id, { origen: 'chat', titulo, texto, url: urlInv, clave: 'tester-inv-' + id + '-' + diaAR(Date.now()) }); } catch (err) { warn('tester play: campanita:', err.message); }
    try { require('./avisos.js').avisarUsuario(id, { title: titulo, body: texto, url: urlInv, tag: 'puente-tester-inv' }); } catch (err) { warn('tester play: aviso:', err.message); }
    db.prepare('INSERT INTO puente_invitados_tester (user_id, cuando, por) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET cuando = excluded.cuando, por = excluded.por').run(id, Date.now(), user.id);
    return h.json(res, 200, { ok: true, cuando: Date.now() });
  }
  if (req.method !== 'GET') return h.json(res, 405, { error: 'metodo' });
  try { return h.json(res, 200, datos()); } catch (err) { warn('tester play: admin:', err.message); return h.json(res, 500, { error: 'No se pudo cargar.' }); }
}

module.exports = { setup, insignias, uso, android, handle, publicada, _test: { datos, revisarPlay } };
