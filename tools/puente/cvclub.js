// CV Club: la suscripcion del club, que se paga con monedas (monedas.js). 200 monedas cada 30 dias. Da lo que en
// Discord es de Nitro y aca era gratis hasta el 20/11/2026: el estilo del nombre (color, degradé y fuente), el tema y el
// banner del perfil (perfil.js), la forma del avatar (que no sea el circulo) y la insignia "CV Club" en el perfil.
// Asi lo tiene quien viene seguido: una persona activa junta 200 en una o dos semanas; la bienvenida sola no alcanza.
//
//  - Se paga desde la pastilla de las monedas. Dura 30 dias (si ya lo tenia, se suma al final).
//  - Se renueva solo si alcanza (se puede apagar); 3 dias antes llega un aviso (campanita, celular y mail). A los del
//    mes gratis, ademas, 10 dias antes (desde el 30/11/2026 su renovacion esta prendida por defecto).
//  - Si se vence: lo elegido queda guardado pero no se ve (la forma del avatar vuelve al circulo hasta que renueve).
//  - Quienes ya usaban algo de esto cuando se lanzo tienen el primer mes gratis (una sola vez).
//  - Los invitados no.
//
//  GET  /puente/api/cvclub          (sesion) { precio, activo, hasta, auto, gratis, saldo, color: { precio, hasta } }
//  POST /puente/api/cvclub/pagar    (sesion) se cobra y suma 30 dias
//  POST /puente/api/cvclub/auto     (sesion) { auto: true|false } renovar solo
//  POST /puente/api/cvclub/color    (sesion) solo el color del nombre, 7 dias por 40 monedas (se suma al final)
//  activo(uid), colorActivo(uid) -> true/false (los usa perfil.js)
//
// El color por una semana (desde el 1/12/2026, plan de diciembre aprobado por el dueño: algo chico en que gastar): quien
// no es de CV Club puede pagar 40 monedas para que su nombre se vea de un color (solido, sin degradé ni fuente) 7 dias.

const PRECIO = 200, DIAS = 30, DIA = 864e5;
const PRECIO_COLOR = 40, DIAS_COLOR = 7;
let db = null, io = null, log = () => {}, warn = () => {};
const M = () => require('./monedas.js');

function setup(ctx) {
  ({ db, io, log, warn } = ctx);
  db.exec(`CREATE TABLE IF NOT EXISTS puente_cvclub (
    user_id INTEGER PRIMARY KEY, hasta INTEGER NOT NULL, auto INTEGER NOT NULL DEFAULT 1, desde INTEGER NOT NULL,
    gratis INTEGER NOT NULL DEFAULT 0, forma TEXT, avisado INTEGER, actualizado INTEGER NOT NULL)`);
  // (el aviso de 10 dias antes, para los del mes gratis)
  try { db.exec('ALTER TABLE puente_cvclub ADD COLUMN avisado10 INTEGER'); } catch { /* ya esta */ }
  // el color del nombre por una semana (fin: cuando ya se aviso a todos que termino)
  db.exec('CREATE TABLE IF NOT EXISTS puente_color_semana (user_id INTEGER PRIMARY KEY, hasta INTEGER NOT NULL, fin INTEGER, actualizado INTEGER NOT NULL)');
  regalarPrimerMes();
  // La forma del avatar: Haven la cambia por el socket (set-avatar-shape); sin CV Club solo se puede el circulo
  if (io) require('./sockets.js').entrante('cvclub: forma del avatar', (socket, paquete, next) => {
    try {
      const [ev, d] = paquete;
      if (ev === 'set-avatar-shape' && d && d.shape && d.shape !== 'circle' && socket.user && !activo(socket.user.id)) {
        socket.emit('avatar-shape-updated', { shape: 'circle' });
        socket.emit('puente-cvclub', { falta: 'forma' });
        return;
      }
    } catch { /* sigue */ }
    next();
  });
  setInterval(() => { try { revisar(); avisar10(); } catch (err) { warn('cvclub:', err.message); } }, 10 * 60e3).unref?.();
  setTimeout(() => { try { revisar(); avisar10(); } catch (err) { warn('cvclub:', err.message); } }, 90e3).unref?.();
}

function activo(uid) {
  try { const r = db.prepare('SELECT hasta FROM puente_cvclub WHERE user_id = ?').get(Number(uid)); return !!r && r.hasta > Date.now(); } catch { return false; }
}
function fila(uid) { return db.prepare('SELECT * FROM puente_cvclub WHERE user_id = ?').get(Number(uid)) || null; }
function colorHasta(uid) { try { const r = db.prepare('SELECT hasta FROM puente_color_semana WHERE user_id = ?').get(Number(uid)); return r && r.hasta > Date.now() ? r.hasta : 0; } catch { return 0; } }
function colorActivo(uid) { return colorHasta(uid) > 0; }
// a todos: como se ve ahora el nombre de alguien
function mostrar(uid) {
  if (!io) return;
  try { const p = require('./perfil.js'); io.emit('puente-perfil', { id: Number(uid), ...(p.estiloDe ? p.estiloDe(uid) : {}) }); } catch { /* sin perfil */ }
}
// Pagar el color por una semana: 7 dias desde hoy, o desde que se termina si todavia lo tiene
function pagarColor(uid) {
  const u = db.prepare('SELECT IFNULL(is_guest, 0) g FROM users WHERE id = ?').get(Number(uid));
  if (!u || u.g) return { error: 'Es para cuentas del club.' };
  const ahora = Date.now(), antes = colorHasta(uid), desde = antes || ahora, hasta = desde + DIAS_COLOR * DIA;
  const r = M().cobrar(Number(uid), PRECIO_COLOR, { tipo: 'color-semana', origen: 'chat', clave: `color-semana:${uid}:${new Date(desde).toISOString().slice(0, 16)}`, detalle: 'Color del nombre por una semana' });
  if (!r.ok) return { error: r.falta ? `Te faltan ${r.falta} CV Coins.` : 'No se pudo cobrar.', falta: r.falta || 0 };
  db.prepare(`INSERT INTO puente_color_semana (user_id, hasta, fin, actualizado) VALUES (?, ?, NULL, ?)
    ON CONFLICT(user_id) DO UPDATE SET hasta = excluded.hasta, fin = NULL, actualizado = excluded.actualizado`).run(Number(uid), hasta, ahora);
  if (!antes) mostrar(uid);
  log(`cvclub: ${uid} pago el color por una semana, hasta ${new Date(hasta).toISOString().slice(0, 10)}`);
  return { ok: true, hasta, saldo: r.saldo };
}

// Lo que se ve de alguien: al entrar (o renovar) vuelve su estilo y su forma; al vencerse, se esconden
function prender(uid) {
  const f = fila(uid);
  if (f && f.forma && f.forma !== 'circle') {
    try { db.prepare('UPDATE users SET avatar_shape = ? WHERE id = ?').run(f.forma, Number(uid)); } catch { /* sin columna */ }
  }
  try { const p = require('./perfil.js'); if (io && p.estiloDe) io.emit('puente-perfil', { id: Number(uid), ...p.estiloDe(uid) }); } catch { /* sin perfil */ }
}
function apagar(uid) {
  try {
    const u = db.prepare('SELECT avatar_shape s FROM users WHERE id = ?').get(Number(uid));
    if (u && u.s && u.s !== 'circle') {
      db.prepare('UPDATE puente_cvclub SET forma = ? WHERE user_id = ?').run(u.s, Number(uid));
      db.prepare("UPDATE users SET avatar_shape = 'circle' WHERE id = ?").run(Number(uid));
    }
  } catch { /* sin columna */ }
  if (io) io.emit('puente-perfil', { id: Number(uid) });
}

// El mismo aviso por mail, a quien tiene el email confirmado (con el boton que abre la pastilla de las monedas)
function mandarMail(uid, asunto, titulo, parrafos, en) {
  try {
    const email = require('./email.js');
    if (!email.on || !email.on()) return;
    const em = email.status(Number(uid));
    if (!em || !em.email || !em.confirmado) return;
    const url = String(process.env.PUBLIC_URL || 'https://chat.circulovicioso.club').replace(/\/+$/, '') + '/app?monedas=1';
    email.sendMail(em.email, asunto, titulo, parrafos, [en ? 'See my CV Club' : 'Ver mi CV Club', url],
      en ? 'You get this because your CV Chat account has CV Club.' : 'Te llega porque tu cuenta de CV Chat tiene CV Club.', en ? { en: true } : {})
      .catch((err) => warn('cvclub: mail:', err.message));
  } catch (err) { warn('cvclub: mail:', err.message); }
}
const enIngles = (uid) => { try { return require('./email.js').idiomaDe(Number(uid)) === 'en'; } catch { return false; } };
const diaAR = (t) => { const d = new Date(t - 3 * 3600e3); return d.getUTCDate() + '/' + (d.getUTCMonth() + 1); };

function avisar(uid, titulo, texto) {
  try { require('./campana.js').registrar(Number(uid), { origen: 'chat', titulo, texto, url: '/app?monedas=1', clave: 'cvclub-' + uid + '-' + Date.now() }); } catch (err) { warn('cvclub: campanita:', err.message); }
  try { require('./avisos.js').avisarUsuario(Number(uid), { title: titulo, body: texto, url: '/app?monedas=1', tag: 'puente-cvclub' }); } catch { /* sin push */ }
}

// Cobrar 30 dias (desde hoy o desde que se vence, si todavia lo tiene)
function pagar(uid, renovacion = false) {
  const u = db.prepare('SELECT IFNULL(is_guest, 0) g FROM users WHERE id = ?').get(Number(uid));
  if (!u || u.g) return { error: 'CV Club es para cuentas del club.' };
  const ahora = Date.now(), f = fila(uid), desde = f && f.hasta > ahora ? f.hasta : ahora, hasta = desde + DIAS * DIA;
  const r = M().cobrar(Number(uid), PRECIO, { tipo: 'cvclub', origen: 'chat', clave: `cvclub:${uid}:${new Date(desde).toISOString().slice(0, 10)}`, detalle: renovacion ? 'CV Club (se renovó solo)' : 'CV Club (30 días)' });
  if (!r.ok) return { error: r.falta ? `Te faltan ${r.falta} CV Coins.` : 'No se pudo cobrar.', falta: r.falta || 0 };
  const estaba = f && f.hasta > ahora;
  db.prepare(`INSERT INTO puente_cvclub (user_id, hasta, auto, desde, gratis, avisado, actualizado) VALUES (?, ?, 1, ?, 0, NULL, ?)
    ON CONFLICT(user_id) DO UPDATE SET hasta = excluded.hasta, avisado = NULL, actualizado = excluded.actualizado`).run(Number(uid), hasta, ahora, ahora);
  if (!estaba) prender(uid);
  log(`cvclub: ${uid} ${renovacion ? 'renovó' : 'pagó'} hasta ${new Date(hasta).toISOString().slice(0, 10)}`);
  return { ok: true, hasta, saldo: r.saldo };
}
// Regalar 30 dias de CV Club o 7 dias de color de nombre a otra persona del club
function regalar(deUid, paraUid, que) {
const de = Number(deUid), para = Number(paraUid);
if (que !== 'cvclub' && que !== 'color') return { error: 'Elegí CV Club o color semanal.' };
const uDe = db.prepare('SELECT id, COALESCE(display_name, username) n, IFNULL(is_guest, 0) g FROM users WHERE id = ?').get(de);
if (!uDe || uDe.g) return { error: 'Es para cuentas del club.' };
if (!(para > 0) || para === de) return { error: 'Elegí a otra persona del club.' };
const uPara = db.prepare("SELECT id, username, COALESCE(display_name, username) n, IFNULL(is_guest, 0) g FROM users WHERE id = ? AND username != 'discord-historial'").get(para);
if (!uPara || uPara.g) return { error: 'Esa cuenta no puede recibir regalos.' };
const ahora = Date.now(), deNombre = String(uDe.n), paraNombre = String(uPara.n);
if (que === 'cvclub') {
  const r = M().cobrar(de, PRECIO, { tipo: 'cvclub-regalo', origen: 'chat', clave: `cvclub-regalo:${de}:${para}:${ahora}`, detalle: `Regalo de CV Club para ${paraNombre}` });
if (!r.ok) return { error: r.falta ? `Te faltan ${r.falta} CV Coins.` : 'No se pudo cobrar.', falta: r.falta || 0 };
const f = fila(para), estaba = !!(f && f.hasta > ahora), desde = estaba ? f.hasta : ahora, hasta = desde + DIAS * DIA;
db.prepare(`INSERT INTO puente_cvclub (user_id, hasta, auto, desde, gratis, avisado, actualizado) VALUES (?, ?, 0, ?, 0, NULL, ?)
  ON CONFLICT(user_id) DO UPDATE SET hasta = excluded.hasta, auto = CASE WHEN ? THEN auto ELSE 0 END, avisado = NULL, actualizado = excluded.actualizado`).run(para, hasta, ahora, ahora, estaba ? 1 : 0);
if (!estaba) prender(para);
avisar(para, `🎁 ${deNombre} te regaló un mes de CV Club`, 'Tenés 30 días más de estilo de nombre, banner, tema y forma del avatar.');
mandarMail(para, `${deNombre} te regaló un mes de CV Club`, '¡Te regalaron CV Club!', [`${deNombre} te regaló 30 días de CV Club en CV Chat.`, 'Ya podés usar color, degradé, fuente, banner, tema y forma del avatar desde tu perfil.'], enIngles(para));
log(`cvclub: ${de} regalo CV Club a ${para} hasta ${new Date(hasta).toISOString().slice(0, 10)}`);
return { ok: true, que, para: paraNombre, hasta, saldo: r.saldo };
}
  
  const r = M().cobrar(de, PRECIO_COLOR, { tipo: 'color-semana-regalo', origen: 'chat', clave: `color-regalo:${de}:${para}:${ahora}`, detalle: `Regalo de color (7 días) para ${paraNombre}` });
if (!r.ok) return { error: r.falta ? `Te faltan ${r.falta} CV Coins.` : 'No se pudo cobrar.', falta: r.falta || 0 };
const antes = colorHasta(para), desde = antes || ahora, hasta = desde + DIAS_COLOR * DIA;
db.prepare(`INSERT INTO puente_color_semana (user_id, hasta, fin, actualizado) VALUES (?, ?, NULL, ?)
  ON CONFLICT(user_id) DO UPDATE SET hasta = excluded.hasta, fin = NULL, actualizado = excluded.actualizado`).run(para, hasta, ahora);
if (!antes) mostrar(para);
avisar(para, `🎁 ${deNombre} te regaló color de nombre por 7 días`, 'Elegí tu color desde tu perfil: se va a ver para todos durante una semana.');
log(`cvclub: ${de} regalo color semanal a ${para} hasta ${new Date(hasta).toISOString().slice(0, 10)}`);
return { ok: true, que, para: paraNombre, hasta, saldo: r.saldo };
}
// Cada 10 minutos: los que se vencen (renovar o apagar) y el aviso de 3 dias antes
function revisar() {
  const ahora = Date.now();
  for (const f of db.prepare('SELECT * FROM puente_cvclub WHERE hasta <= ? AND hasta > ?').all(ahora, ahora - 7 * DIA)) {
    if (f.auto) {
      const r = pagar(f.user_id, true);
      if (r.ok) { avisar(f.user_id, '✨ Se renovó tu CV Club', `Se cobraron ${PRECIO} CV Coins: lo tenés 30 días más.`); continue; }
    }
    apagar(f.user_id);
    // (marca de que ya se apago: hasta queda en el pasado y no se vuelve a procesar)
    db.prepare('UPDATE puente_cvclub SET hasta = ?, actualizado = ? WHERE user_id = ?').run(ahora - 7 * DIA - 1, ahora, f.user_id);
    avisar(f.user_id, 'Se terminó tu CV Club', f.auto ? `No te alcanzaron las CV Coins para renovarlo (${PRECIO}). Tu estilo queda guardado: vuelve cuando lo renueves.` : 'Tu estilo queda guardado: vuelve cuando lo renueves desde la pastilla de CV Coins.');
  }
  for (const f of db.prepare('SELECT * FROM puente_cvclub WHERE hasta > ? AND hasta <= ? AND avisado IS NULL').all(ahora, ahora + 3 * DIA)) {
    db.prepare('UPDATE puente_cvclub SET avisado = ? WHERE user_id = ?').run(ahora, f.user_id);
    const s = M().saldo(f.user_id);
    const texto = f.auto ? (s >= PRECIO ? `Se renueva solo: se cobran ${PRECIO} CV Coins.` : `Para renovarlo hacen falta ${PRECIO} CV Coins y tenés ${s}.`) : 'Renovalo desde la pastilla de CV Coins para no perder tu estilo.';
    avisar(f.user_id, 'Tu CV Club se vence en 3 días', texto);
    mandarAviso(f, s, 3);
  }
  // el color por una semana que termino: que todos lo dejen de ver
  try {
    for (const f of db.prepare('SELECT user_id FROM puente_color_semana WHERE hasta <= ? AND fin IS NULL').all(ahora)) {
      db.prepare('UPDATE puente_color_semana SET fin = ? WHERE user_id = ?').run(ahora, f.user_id);
      mostrar(f.user_id);
    }
  } catch (err) { warn('cvclub: color:', err.message); }
}

// A los del mes gratis, 10 dias antes de que termine: que se renueva solo (o como seguir) y como apagarlo
function avisar10() {
  const ahora = Date.now();
  for (const f of db.prepare('SELECT * FROM puente_cvclub WHERE gratis = 1 AND hasta > ? AND hasta <= ? AND avisado10 IS NULL').all(ahora + 3 * DIA, ahora + 10 * DIA)) {
    db.prepare('UPDATE puente_cvclub SET avisado10 = ? WHERE user_id = ?').run(ahora, f.user_id);
    const s = M().saldo(f.user_id);
    const texto = f.auto
      ? (s >= PRECIO ? `Se renueva solo por ${PRECIO} CV Coins. Si no lo querés, apagá la renovación en la pastilla de CV Coins.` : `Se renueva solo por ${PRECIO} CV Coins, y tenés ${s}. Si no lo querés, apagá la renovación en la pastilla de CV Coins.`)
      : `Para seguir con tu estilo, prendé la renovación automática o pagalo (${PRECIO} CV Coins) desde la pastilla de CV Coins.`;
    avisar(f.user_id, `Tu mes gratis de CV Club termina el ${diaAR(f.hasta)}`, texto);
    mandarAviso(f, s, 10);
  }
}
// El mail de los avisos de 10 y de 3 dias
function mandarAviso(f, s, dias) {
  const en = enIngles(f.user_id), fecha = diaAR(f.hasta), gratis = !!f.gratis;
  if (en) {
    const que = gratis ? `Your free month of CV Club ends on ${fecha}` : `Your CV Club ends on ${fecha}`;
    const parr = [`${que} (in ${dias} days).`, f.auto ? (s >= PRECIO ? `It renews by itself for ${PRECIO} coins (you have ${s}). If you don't want it, turn off the renewal from the coins pill.` : `It renews by itself for ${PRECIO} coins, but you have ${s}. Earn the rest by chatting and playing, or turn off the renewal from the coins pill.`) : `To keep your name style, banner, theme and avatar shape, turn on the automatic renewal or pay it (${PRECIO} coins) from the coins pill.`];
    return mandarMail(f.user_id, que, 'CV Club', parr, true);
  }
  const que = gratis ? `Tu mes gratis de CV Club termina el ${fecha}` : `Tu CV Club se vence el ${fecha}`;
  const parr = [`${que} (en ${dias} días).`, f.auto ? (s >= PRECIO ? `Se renueva solo por ${PRECIO} CV Coins (tenés ${s}). Si no lo querés, apagá la renovación desde la pastilla de CV Coins.` : `Se renueva solo por ${PRECIO} CV Coins, pero tenés ${s}. Juntá lo que falta charlando y jugando, o apagá la renovación desde la pastilla de CV Coins.`) : `Para seguir con el estilo de tu nombre, el banner, el tema y la forma del avatar, prendé la renovación automática o pagalo (${PRECIO} CV Coins) desde la pastilla de CV Coins.`];
  mandarMail(f.user_id, que, 'CV Club', parr, false);
}

// Los que ya usaban algo de esto: el primer mes gratis, una sola vez
function regalarPrimerMes() {
  if (db.prepare("SELECT 1 FROM puente_cvclub WHERE gratis = 1 LIMIT 1").get()) return;
  try { if (db.prepare("SELECT value FROM server_settings WHERE key = 'puente_cvclub_regalo'").get()) return; } catch { return; }
  const ids = new Set();
  try { for (const r of db.prepare("SELECT haven_user_id id FROM puente_perfil WHERE color IS NOT NULL OR banner IS NOT NULL OR fuente IS NOT NULL OR tema1 IS NOT NULL").all()) ids.add(r.id); } catch { /* sin perfil */ }
  try { for (const r of db.prepare("SELECT id FROM users WHERE avatar_shape IS NOT NULL AND avatar_shape != 'circle' AND IFNULL(is_guest, 0) = 0").all()) ids.add(r.id); } catch { /* sin columna */ }
  const ahora = Date.now(), hasta = ahora + DIAS * DIA;
  for (const id of ids) {
    if (!db.prepare('SELECT 1 FROM users WHERE id = ? AND IFNULL(is_guest, 0) = 0').get(id)) continue;
    // (sin renovarse solo: no lo pidieron; al terminar, si quieren, lo pagan desde la pastilla)
    db.prepare('INSERT OR IGNORE INTO puente_cvclub (user_id, hasta, auto, desde, gratis, actualizado) VALUES (?, ?, 0, ?, 1, ?)').run(id, hasta, ahora, ahora);
    avisar(id, '✨ Tenés un mes gratis de CV Club', `El estilo de tu nombre, el banner, el tema y la forma del avatar ahora son de CV Club (${PRECIO} CV Coins por mes). Como ya los usabas, el primer mes es gratis; después, si querés seguir, lo renovás desde la pastilla de CV Coins.`);
  }
  try { db.prepare("INSERT OR REPLACE INTO server_settings (key, value) VALUES ('puente_cvclub_regalo', ?)").run(String(ahora)); } catch { /* sin settings */ }
  if (ids.size) log(`cvclub: un mes gratis para ${ids.size} que ya lo usaban`);
}

function estado(uid) {
  const f = fila(uid), ahora = Date.now();
  return { precio: PRECIO, dias: DIAS, activo: !!f && f.hasta > ahora, hasta: f && f.hasta > ahora ? f.hasta : 0, auto: f ? !!f.auto : true, gratis: !!(f && f.gratis && f.hasta > ahora), saldo: M().saldo(uid),
    color: { precio: PRECIO_COLOR, dias: DIAS_COLOR, hasta: colorHasta(uid) } };
}

async function handle(req, res, p, u, h) {
  if (!p.startsWith('/puente/api/cvclub')) return false;
  const user = h.sessionUser(req);
  if (!user) return h.json(res, 401, { error: 'sin sesion' });
  res.setHeader('Cache-Control', 'no-store');
  if (p === '/puente/api/cvclub' && req.method === 'GET') return h.json(res, 200, estado(user.id));
  if (p === '/puente/api/cvclub/pagar' && req.method === 'POST') {
    const r = pagar(user.id);
    return r.ok ? h.json(res, 200, { ok: true, ...estado(user.id) }) : h.json(res, 400, r);
  }
  if (p === '/puente/api/cvclub/color' && req.method === 'POST') {
    const r = pagarColor(user.id);
    return r.ok ? h.json(res, 200, { ok: true, ...estado(user.id) }) : h.json(res, 400, r);
  }
  if (p === '/puente/api/cvclub/auto' && req.method === 'POST') {
    const b = (await h.readJson(req, 1000)) || {};
    if (!fila(user.id)) return h.json(res, 400, { error: 'Todavía no tenés CV Club.' });
    db.prepare('UPDATE puente_cvclub SET auto = ?, actualizado = ? WHERE user_id = ?').run(b.auto ? 1 : 0, Date.now(), user.id);
    return h.json(res, 200, { ok: true, ...estado(user.id) });
  }
if (p === '/puente/api/cvclub/personas' && req.method === 'GET') {
const q = String((u && u.searchParams.get('q')) || '').trim().slice(0, 40);
if (q.length < 2) return h.json(res, 200, { personas: [] });
const like = '%' + q.replace(/[\%_]/g, (c) => '\\' + c) + '%';
const rows = db.prepare(`SELECT id, username usuario, COALESCE(display_name, username) nombre, avatar FROM users
  WHERE id != ? AND username != 'discord-historial' AND COALESCE(is_guest, 0) = 0 AND COALESCE(is_bot, 0) = 0
  AND (username LIKE ? ESCAPE '\\' OR display_name LIKE ? ESCAPE '\\') ORDER BY username COLLATE NOCASE LIMIT 8`).all(user.id, like, like);
return h.json(res, 200, { personas: rows });
}
if (p === '/puente/api/cvclub/regalar' && req.method === 'POST') {
const b = (await h.readJson(req, 1000)) || {};
const r = regalar(user.id, b.para, b.que);
return r.ok ? h.json(res, 200, { ...r, ...estado(user.id) }) : h.json(res, 400, r);
}
  return h.json(res, 404, { error: 'no existe' });
}

// La insignia en el perfil (logros.js)
function insignias(uid) {
  return activo(uid) ? [['cvclub', '✨', 'CV Club', 'Es parte de CV Club: viene seguido y lo banca con sus CV Coins']] : [];
}

module.exports = { setup, handle, activo, colorActivo, insignias, estado, regalar, PRECIO, PRECIO_COLOR, _revisar: revisar };
