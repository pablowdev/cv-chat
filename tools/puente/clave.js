// Cuentas sin contraseña conocida y entrar con un codigo por mail.
//
// 1. "Poné una contraseña": las cuentas que crea el puente (entrar con Discord o con el foro,
//    registerThroughHaven en vincular.js) tienen una contraseña al azar que la persona nunca supo, asi
//    que el "Cambiar contraseña" de Haven (pide la actual) no le sirve. Quedan anotadas en
//    puente_sin_clave; con la sesion abierta y un codigo que llega a su email confirmado, ponen una.
//    No sube password_version, no toca las claves E2E ni cierra sesiones: sigue adentro en todos lados.
//      GET  /puente/api/clave/estado   (sesion) -> { sinClave, email }
//      POST /puente/api/clave/codigo   (sesion) -> manda el codigo al email confirmado
//      POST /puente/api/clave/poner    (sesion) { codigo, password }
//    Se borra la marca al poner una contraseña por el puente (aca, o la recuperacion: setPassword en
//    vincular.js). Si Haven sube password_version por su cuenta (codigos de recuperacion), tambien deja
//    de contar (se guarda la version del momento de la marca).
//
// 2. "Entrar con un codigo por mail" en la pagina de inicio (web/login.js):
//      POST /puente/api/entrar/codigo  { usuario }  (sin sesion; usuario o email confirmado)
//    Contesta siempre lo mismo ({ puenteCodigo, ticket, motivo: 'mail' }) exista o no la cuenta, y la
//    pagina pide el codigo con el mismo paso de dospasos.js (web/codigo.js). Sin admins, cuentas con la
//    app de codigos, invitados ni suspendidas: esas entran con usuario y contraseña.
// 3. Habilitar la cuenta del foro viejo (desde diciembre de 2026 el foro es de CV Chat: haven/src/foro.js): quien
//    escribio en el foro y no tiene cuenta pone su usuario o su mail del foro en "Entrar con un codigo por mail" (o en
//    "Entrar con el foro"); el codigo va a su mail del foro, y con el codigo bien elige su nombre de usuario y acepta
//    las condiciones:
//      POST /puente/api/foro/habilitar  { paso, usuario, acepto }  -> la sesion de su cuenta nueva
//    La cuenta nueva queda con su nombre del foro para mostrar, su mail del foro confirmado y todo lo suyo del foro
//    (mensajes, me gusta, votos, foto). La respuesta del primer paso es la misma de siempre: no se sabe si existe.
// 4. Sumar la cuenta del foro viejo a la propia (Mi cuenta, para quien ya tiene CV Chat con otro mail), con sesion:
//      GET  /puente/api/foro/cuenta        -> { disponible, unida, usuario, nombre, avatar, mensajes }
//      POST /puente/api/foro/sumar/codigo  { dato }    (mail o usuario del foro) -> el codigo va al mail del foro
//      POST /puente/api/foro/sumar         { codigo }  -> todo lo suyo del foro pasa a esta cuenta

const crypto = require('crypto');
const CODIGO_MS = 10 * 60 * 1000;
const INTENTOS = 5;
const VENTANA_MS = 15 * 60 * 1000;
const ENVIOS_POR_CUENTA = 3;    // codigos de "Poné una contraseña" por cuenta cada 15 minutos
const ENTRAR_POR_IP = 5;        // pedidos de "Entrar con un codigo" por IP cada 15 minutos
const ENTRAR_POR_CUENTA = 3;    // y por cuenta (o por lo que se escribio, si no existe)
let db, log = () => {}, warn = () => {}, email, appName = () => 'CV Chat', dominio = () => '';
const codigos = new Map();      // user id -> { hash, exp, intentos }
const pedidos = new Map();      // clave -> [ms, ...] (limites)

function setup(ctx) {
  ({ db, log, warn, email } = ctx);
  if (ctx.appName) appName = ctx.appName;
  if (ctx.dominio) dominio = ctx.dominio;
  try {
    const habia = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'puente_sin_clave'").get();
    db.exec(`CREATE TABLE IF NOT EXISTS puente_sin_clave (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      desde INTEGER NOT NULL,
      version INTEGER NOT NULL DEFAULT 1
    )`);
    // Una sola vez (al crear la tabla): las cuentas de antes que se crearon con Discord o con el foro.
    // Vinculadas a los pocos minutos de crearse y sin cambiar nunca la contraseña (password_version <= 1)
    if (!habia) {
      let n = 0;
      const now = Date.now();
      for (const [tabla, col, campo] of [['puente_vinculos', 'haven_user_id', 'linked_at'], ['puente_foro', 'haven_user_id', 'vinculado']]) {
        try {
          n += db.prepare(`INSERT OR IGNORE INTO puente_sin_clave (user_id, desde, version)
            SELECT u.id, ?, IFNULL(u.password_version, 1) FROM ${tabla} v JOIN users u ON u.id = v.${col}
            WHERE IFNULL(u.password_version, 1) <= 1 AND IFNULL(u.is_guest, 0) = 0
              AND v.${campo} IS NOT NULL AND u.created_at IS NOT NULL
              AND abs(julianday(v.${campo}) - julianday(u.created_at)) * 1440 <= 5`).run(now).changes;
        } catch (err) { warn(`sin clave: no pude revisar ${tabla}:`, err.message); }
      }
      log(`sin clave: ${n} cuentas creadas con Discord o el foro quedan para "Poné una contraseña"`);
    }
  } catch (err) { warn('sin clave: no pude preparar la tabla:', err.message); }
  setInterval(() => {
    const now = Date.now();
    for (const [k, c] of codigos) if (c.exp < now) codigos.delete(k);
    for (const [k, l] of pedidos) { const x = l.filter(t => now - t < VENTANA_MS); if (x.length) pedidos.set(k, x); else pedidos.delete(k); }
  }, 10 * 60 * 1000).unref();
}

// La cuenta se creo con una contraseña al azar (registerThroughHaven)
function marcar(userId) {
  try {
    const u = db.prepare('SELECT password_version FROM users WHERE id = ?').get(userId);
    if (!u) return;
    db.prepare('INSERT OR REPLACE INTO puente_sin_clave (user_id, desde, version) VALUES (?, ?, ?)').run(userId, Date.now(), u.password_version || 1);
  } catch (err) { warn('sin clave: marcar:', err.message); }
}
function desmarcar(userId) {
  try { db.prepare('DELETE FROM puente_sin_clave WHERE user_id = ?').run(userId); codigos.delete(userId); } catch (err) { warn('sin clave: desmarcar:', err.message); }
}
function sinClave(userId) {
  try {
    const r = db.prepare('SELECT s.version, u.password_version FROM puente_sin_clave s JOIN users u ON u.id = s.user_id WHERE s.user_id = ?').get(userId);
    return !!r && (r.password_version || 1) <= r.version;
  } catch { return false; }
}

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const tapar = (e) => { const [u, d] = String(e).split('@'); if (!d) return null; return (u.length <= 2 ? u[0] + '*' : u.slice(0, 2) + '*'.repeat(Math.min(6, u.length - 2))) + '@' + d; };
const ipDe = (req) => String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || (req.socket && req.socket.remoteAddress) || '?';
// Limite: true si todavia hay lugar (y lo anota)
function hayLugar(clave, max) {
  const now = Date.now();
  const l = (pedidos.get(clave) || []).filter(t => now - t < VENTANA_MS);
  if (l.length >= max) { pedidos.set(clave, l); return false; }
  l.push(now); pedidos.set(clave, l);
  return true;
}
const emailConfirmado = (userId) => { try { const e = email.status(userId); return e.confirmado && e.email ? e.email : null; } catch { return null; } };

// El problema con la contraseña, con las reglas de Haven (o null)
function problemaClave(password, username) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) return 'La contraseña tiene que tener entre 8 y 128 caracteres.';
  if (username && password.toLowerCase().includes(String(username).toLowerCase())) return 'La contraseña no puede tener tu nombre de usuario adentro.';
  return null;
}

async function mandarCodigo(user, para) {
  const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  codigos.set(user.id, { hash: sha(user.id + ':' + codigo), exp: Date.now() + CODIGO_MS, intentos: 0 });
  // Solo en la copia de prueba: el codigo va al registro, no por mail
  if (process.env.PUENTE_PRUEBA === '1') { log(`sin clave (prueba): codigo para Haven #${user.id}: ${codigo}`); return true; }
  const abrir = 'https://chat.' + (dominio() || 'circulovicioso.club') + '/app';
  if (email.idiomaDe(user.id) === 'en') return email.sendMail(para, `${codigo} is your code to set a password`, 'Your code to set a password',
    [`Hi ${user.username}: you asked to set a password on your ${appName()} account.`, `Your code is: ${codigo}`, "It expires in 10 minutes. If this wasn't you, don't share it with anyone."],
    ['Open CV Chat', abrir], "You're getting this email because someone with your session open asked to set a password.", { en: true, codigo: true });
  return email.sendMail(para, `${codigo} es tu código para poner tu contraseña`, 'Tu código para poner una contraseña',
    [`Hola ${user.username}: pediste poner una contraseña en tu cuenta de ${appName()}.`, `Tu código es: ${codigo}`, 'Vence en 10 minutos. Si no fuiste vos, no lo compartas con nadie.'],
    ['Abrir CV Chat', 'https://chat.' + (dominio() || 'circulovicioso.club') + '/app'], 'Te llega este mail porque alguien con tu sesión abierta pidió poner una contraseña.', { codigo: true });
}

async function handle(req, res, p, u, h) {
  const { sessionUser, json, readJson } = h;
  if (!['/puente/api/clave/estado', '/puente/api/clave/codigo', '/puente/api/clave/poner'].includes(p)) return false;
  try {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    if (p === '/puente/api/clave/estado' && req.method === 'GET') {
      const e = emailConfirmado(user.id);
      const sc = sinClave(user.id);
      // Con que se creo (para el texto): el foro si no tiene Discord vinculado
      let via = 'discord';
      if (sc) { try { if (!db.prepare('SELECT 1 FROM puente_vinculos WHERE haven_user_id = ?').get(user.id) && db.prepare('SELECT 1 FROM puente_foro WHERE haven_user_id = ?').get(user.id)) via = 'foro'; } catch { /* sin foro */ } }
      return json(res, 200, { sinClave: sc, email: e ? tapar(e) : null, via });
    }
    if (req.method !== 'POST') return false;
    if (!sinClave(user.id)) return json(res, 409, { error: 'Tu cuenta ya tiene contraseña: cambiala con tu contraseña actual.' });
    if (p === '/puente/api/clave/codigo') {
      if (!email || !email.on || !email.on()) return json(res, 503, { error: 'Ahora no podemos mandar mails. Probá más tarde.' });
      const para = emailConfirmado(user.id);
      if (!para) return json(res, 400, { error: 'Primero agregá y confirmá un email: el código te llega ahí.', sinEmail: true });
      if (!hayLugar('clave:' + user.id, ENVIOS_POR_CUENTA)) return json(res, 429, { error: 'Ya te mandamos varios códigos: revisá tu correo (y el spam) o probá en un rato.' });
      const ok = await mandarCodigo(user, para);
      if (!ok) return json(res, 502, { error: 'No se pudo mandar el mail. Probá de nuevo en un momento.' });
      return json(res, 200, { ok: true, email: tapar(para) });
    }
    // poner
    const body = await readJson(req) || {};
    const full = db.prepare('SELECT id, username FROM users WHERE id = ?').get(user.id);
    if (!full) return json(res, 401, { error: 'sin sesion' });
    // Primero la contraseña (sin gastar un intento del codigo)
    const problema = problemaClave(body.password, full.username);
    if (problema) return json(res, 400, { error: problema });
    const c = codigos.get(user.id);
    if (!c || c.exp < Date.now()) { codigos.delete(user.id); return json(res, 400, { error: 'El código venció: pedí otro.' }); }
    if (++c.intentos > INTENTOS) { codigos.delete(user.id); return json(res, 429, { error: 'Demasiados intentos: pedí otro código.' }); }
    const codigo = String(body.codigo || '').replace(/\D/g, '');
    if (codigo.length !== 6 || !crypto.timingSafeEqual(Buffer.from(sha(user.id + ':' + codigo)), Buffer.from(c.hash))) return json(res, 400, { error: 'Ese código no es. Revisá el último mail que te llegó.' });
    const bcrypt = require('/app/node_modules/bcryptjs');
    const hash = await bcrypt.hash(body.password, 12);
    // Solo el hash: sin subir password_version (las sesiones siguen) y sin tocar las claves E2E
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
    codigos.delete(user.id);
    desmarcar(user.id);
    log(`sin clave: "${full.username}" (Haven #${user.id}) puso su contraseña con un codigo por mail`);
    return json(res, 200, { ok: true });
  } catch (err) {
    warn('sin clave:', err.message);
    return json(res, 500, { error: 'Algo falló. Probá de nuevo en un momento.' });
  }
}

// ── Entrar con un codigo por mail ──
const espera = (ms) => new Promise(r => setTimeout(r, ms));
const foroNativo = () => require('/app/src/foro.js');
async function entrar(req, res, h) {
  const { json, readJson, sessionFor, dospasos } = h;
  try {
    const body = await readJson(req) || {};
    const dato = String(body.usuario || '').trim().slice(0, 200);
    if (!dato) return json(res, 400, { error: 'Escribí tu usuario o tu mail.' });
    if (!dospasos || !dospasos.on()) return json(res, 503, { error: 'Entrar con un código no está disponible ahora. Entrá con tu usuario y contraseña.' });
    if (!hayLugar('entrar-ip:' + ipDe(req), ENTRAR_POR_IP)) return json(res, 429, { error: 'Pediste varios códigos seguidos. Esperá un rato y probá de nuevo.' });
    let user = null;
    if (!dato.includes('@')) user = db.prepare('SELECT id, username, is_admin, totp_enabled, is_guest FROM users WHERE lower(username) = lower(?)').get(dato) || null;
    else user = db.prepare(`SELECT u.id, u.username, u.is_admin, u.totp_enabled, u.is_guest FROM puente_emails e JOIN users u ON u.id = e.haven_user_id
                            WHERE lower(e.email) = ? AND e.confirmado = 1`).get(dato.toLowerCase()) || null;
    if (!hayLugar('entrar-cuenta:' + (user ? user.id : dato.toLowerCase()), ENTRAR_POR_CUENTA)) return json(res, 429, { error: 'Pediste varios códigos seguidos. Esperá un rato y probá de nuevo.' });
    // La misma respuesta para todos: no se sabe si la cuenta existe ni a que mail va
    const respuesta = (ticket) => ({ puenteCodigo: true, ticket, motivo: 'mail', email: dato.includes('@') ? tapar(dato.toLowerCase()) : null });
    let apta = !!user && !user.is_admin && !user.totp_enabled && !user.is_guest && user.username !== 'discord-historial';
    if (apta) { try { if (db.prepare('SELECT 1 FROM bans WHERE user_id = ?').get(user.id)) apta = false; } catch { /* sin la tabla */ } }
    if (apta && !emailConfirmado(user.id)) apta = false;
    // Alguien del foro viejo que todavia no tiene cuenta (por su usuario o su mail del foro): el codigo va a su mail
    // del foro, y con el codigo bien, el paso de habilitarla (pasoForo)
    if (!user) {
      let p = null;
      try { p = foroNativo().durmiente(db, dato); } catch (err) { warn('habilitar foro:', err.message); }
      if (p && dospasos.pedirPara) {
        if (!hayLugar('entrar-foro:' + p.userid, ENTRAR_POR_CUENTA)) return json(res, 429, { error: 'Pediste varios códigos seguidos. Esperá un rato y probá de nuevo.' });
        const r = await dospasos.pedirPara({ clave: 'foro:' + p.userid, para: p.email, foro: { nombre: p.nombre }, alVerificar: () => pasoForo(p.userid, h) });
        if (r.noSalio) warn(`habilitar foro: no salio el mail para la persona ${p.userid} del foro`);
        log(`habilitar foro: codigo pedido para ${p.usuario} (foro #${p.userid})`);
        return json(res, 200, respuesta(r.ticket));
      }
    }
    if (!apta) {
      await espera(300 + crypto.randomInt(0, 900)); // como lo que tarda mandar el mail
      return json(res, 200, respuesta(dospasos.senuelo()));
    }
    const u = user;
    const r = await dospasos.pedir(req, u.id, sessionFor(u.id), { fijo: true, alListo: () => log(`entro con codigo por mail: ${u.username} (Haven #${u.id})`) });
    if (r.noSalio) warn(`entrar con codigo: no salio el mail para Haven #${u.id}`);
    return json(res, 200, respuesta(r.ticket));
  } catch (err) {
    warn('entrar con codigo:', err.message);
    return json(res, 500, { error: 'Algo falló. Probá de nuevo en un momento.' });
  }
}

// ── Habilitar la cuenta del foro viejo ──
const PASO_MS = 30 * 60 * 1000;
const pasos = new Map(); // paso -> { foroUserId, email, nombre, exp }
setInterval(() => { const now = Date.now(); for (const [k, v] of pasos) if (v.exp < now) pasos.delete(k); }, 10 * 60 * 1000).unref();

// El nombre del foro, con las reglas de Haven para el usuario (3 a 20: letras, numeros y "_") y libre (tambien de los
// nombres reservados de la comunidad: identidad.js; el suyo del foro no cuenta)
function proponerUsuario(nombre, usernameTakenHaven, foroUserId) {
  const usernameTaken = (n) => { if (usernameTakenHaven(n)) return true; try { return !!require('./identidad.js').problem(0, n, null, { foroUserId }); } catch { return false; } };
  let base = String(nombre || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_]+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20);
  if (base.length < 3) base = (base + '_cv').replace(/^_+/, '').padEnd(3, '0').slice(0, 20);
  if (!usernameTaken(base)) return base;
  for (let i = 2; i < 1000; i++) { const c = base.slice(0, 20 - String(i).length) + i; if (!usernameTaken(c)) return c; }
  return base.slice(0, 14) + crypto.randomBytes(3).toString('hex');
}

// Con el codigo bien (dospasos.js): el paso de elegir el nombre y aceptar las condiciones
function pasoForo(foroUserId, h) {
  const p = db.prepare('SELECT userid, usuario, nombre, email, haven_user_id FROM foro_viejo_personas WHERE userid = ?').get(foroUserId);
  if (!p || p.haven_user_id) return { error: 'Esa cuenta del foro ya está habilitada: entrá con tu usuario de CV Chat.' };
  const paso = crypto.randomBytes(24).toString('base64url');
  const nombre = p.nombre || p.usuario;
  pasos.set(paso, { foroUserId, email: String(p.email || '').trim().toLowerCase(), nombre, exp: Date.now() + PASO_MS });
  let mensajes = 0;
  try { const d = foroNativo().durmiente(db, p.email); mensajes = d ? d.mensajes : 0; } catch { /* sin el numero */ }
  return { puenteForo: { paso, usuario: proponerUsuario(p.usuario || nombre, h.usernameTaken, foroUserId), nombre, mensajes } };
}

async function habilitarForo(req, res, h) {
  const { json, readJson, sessionFor, dospasos, register, usernameProblem, email } = h;
  try {
    const body = await readJson(req) || {};
    const clave = String(body.paso || '');
    const paso = pasos.get(clave);
    if (!paso || paso.exp < Date.now()) return json(res, 404, { error: 'Se venció el paso: volvé a pedir el código.' });
    if (!body.acepto) return json(res, 400, { error: 'Tenés que aceptar las condiciones y confirmar que tenés 18 años o más.' });
    const usuario = String(body.usuario || '').trim();
    let problema = usernameProblem(usuario);
    if (!problema) { try { problema = require('./identidad.js').problem(0, usuario, null, { foroUserId: paso.foroUserId }); } catch { /* sin ese control */ } }
    if (problema) return json(res, 400, { error: problema });
    const p = db.prepare('SELECT haven_user_id FROM foro_viejo_personas WHERE userid = ?').get(paso.foroUserId);
    if (!p || p.haven_user_id) { pasos.delete(clave); return json(res, 409, { error: 'Esa cuenta del foro ya está habilitada: entrá con tu usuario de CV Chat.' }); }
    if (email && email.takenByOther && email.takenByOther(paso.email, 0)) {
      pasos.delete(clave);
      return json(res, 409, { error: 'Ese mail ya está en otra cuenta de CV Chat: entrá con esa y sumá tu cuenta del foro desde Mi cuenta.' });
    }
    const r = await register(req, usuario);
    if (!r.ok) return json(res, 400, { error: r.error });
    pasos.delete(clave);
    const uid = r.user.id;
    const x = foroNativo().habilitar(db, paso.foroUserId, uid, 'habilitada');
    if (x.error) warn(`habilitar foro: ${x.error} (foro #${paso.foroUserId}, Haven #${uid})`);
    try { email.confirmarDirecto(uid, paso.email); } catch (err) { warn('habilitar foro (mail):', err.message); }
    const nombre = String(paso.nombre || '').trim().slice(0, 32);
    // Su nombre del foro para mostrar, si no es el de otra persona de la comunidad (identidad.js)
    let nombreLibre = false;
    try { nombreLibre = !require('./identidad.js').problem(uid, nombre, null, { foroUserId: paso.foroUserId }); } catch { nombreLibre = false; }
    if (nombre && nombre !== usuario && nombreLibre) { try { db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(nombre, uid); } catch (err) { warn('habilitar foro (nombre):', err.message); } }
    if (dospasos.on()) res.setHeader('Set-Cookie', [].concat(res.getHeader('Set-Cookie') || [], dospasos.recordar(req, uid)));
    log(`habilitar foro: cuenta habilitada ${usuario} (Haven #${uid}) <- foro #${paso.foroUserId}: ${x.mensajes || 0} mensajes, ${x.megusta || 0} me gusta, ${x.votos || 0} votos`);
    return json(res, 200, sessionFor(uid));
  } catch (err) {
    warn('habilitar foro:', err.message);
    return json(res, 500, { error: 'Algo falló. Probá de nuevo en un momento.' });
  }
}

// ── Sumar la cuenta del foro viejo a la propia ──
const sumas = new Map(); // userId -> { foroUserId, hash, exp, intentos }
function mandarCodigoSumar(user, per, codigo) {
  if (process.env.PUENTE_PRUEBA === '1') { log(`sumar foro (prueba): codigo para Haven #${user.id} (foro #${per.userid}): ${codigo}`); return Promise.resolve(true); }
  return email.sendMail(per.email, `${codigo} es tu código para sumar tu cuenta del foro a ${appName()}`, 'Tu cuenta del foro, en CV Chat',
    [`Hola ${per.nombre || ''}: ${user.username} pidió sumar tu cuenta del foro de Círculo Vicioso a su cuenta de ${appName()}, con todo lo que escribiste.`, `Tu código es: ${codigo}`, 'Vence en 10 minutos. Si no fuiste vos, no lo compartas con nadie: sin el código no pasa nada.'],
    ['Abrir CV Chat', 'https://chat.' + (dominio() || 'circulovicioso.club') + '/app'], 'Te llega este mail porque es el que tenías en el foro de Círculo Vicioso.', { codigo: true });
}
async function cuentaForo(req, res, p, h) {
  const { sessionUser, json, readJson } = h;
  if (!['/puente/api/foro/cuenta', '/puente/api/foro/sumar/codigo', '/puente/api/foro/sumar'].includes(p)) return false;
  try {
    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'sin sesion' });
    let nat = null;
    try { nat = foroNativo(); } catch { nat = null; }
    if (!nat || !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'foro_viejo_personas'").get()) return json(res, 200, { disponible: false });
    const mia = db.prepare('SELECT userid, usuario, nombre, avatar FROM foro_viejo_personas WHERE haven_user_id = ?').get(user.id);
    if (p === '/puente/api/foro/cuenta' && req.method === 'GET') {
      if (!mia) return json(res, 200, { disponible: true, unida: false });
      const n = db.prepare("SELECT COUNT(DISTINCT m.id) AS n FROM messages m JOIN foro_viejo_nodos x ON x.message_id = m.id WHERE x.userid = ? AND x.tipo NOT IN ('Attach', 'Photo')").get(mia.userid).n;
      return json(res, 200, { disponible: true, unida: true, usuario: mia.usuario, nombre: mia.nombre || mia.usuario, avatar: mia.avatar || null, mensajes: n });
    }
    if (req.method !== 'POST') return false;
    if (mia) return json(res, 409, { error: 'Tu cuenta ya tiene unida una cuenta del foro.' });
    const body = await readJson(req) || {};
    if (p === '/puente/api/foro/sumar/codigo') {
      if (!email || !email.on || !email.on()) return json(res, 503, { error: 'Ahora no podemos mandar mails. Probá más tarde.' });
      if (!hayLugar('foro-sumar:' + user.id, ENVIOS_POR_CUENTA)) return json(res, 429, { error: 'Ya te mandamos varios códigos: revisá el correo (y el spam) o probá en un rato.' });
      const per = nat.durmiente(db, String(body.dato || '').trim().slice(0, 200));
      if (!per) return json(res, 404, { error: 'No encontramos una cuenta del foro sin unir con ese mail o usuario. Si ya la uniste a otra cuenta de CV Chat, entrá con esa.' });
      const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      sumas.set(user.id, { foroUserId: per.userid, hash: sha(user.id + ':foro:' + codigo), exp: Date.now() + 10 * 60 * 1000, intentos: 0 });
      const ok = await mandarCodigoSumar(user, per, codigo);
      if (!ok) return json(res, 502, { error: 'No se pudo mandar el mail. Probá de nuevo en un momento.' });
      log(`sumar foro: codigo pedido por ${user.username} (Haven #${user.id}) para foro #${per.userid}`);
      return json(res, 200, { ok: true, email: tapar(per.email), nombre: per.nombre, mensajes: per.mensajes });
    }
    // sumar
    const sm = sumas.get(user.id);
    if (!sm || sm.exp < Date.now()) { sumas.delete(user.id); return json(res, 400, { error: 'El código venció: pedí otro.' }); }
    if (++sm.intentos > INTENTOS) { sumas.delete(user.id); return json(res, 429, { error: 'Demasiados intentos: pedí otro código.' }); }
    const codigo = String(body.codigo || '').replace(/\D/g, '');
    if (codigo.length !== 6 || !crypto.timingSafeEqual(Buffer.from(sha(user.id + ':foro:' + codigo)), Buffer.from(sm.hash))) return json(res, 400, { error: 'Ese código no es. Revisá el último mail que te llegó.' });
    sumas.delete(user.id);
    const r = nat.habilitar(db, sm.foroUserId, user.id, 'sumada');
    if (r.error) return json(res, 409, { error: r.error });
    log(`sumar foro: ${user.username} (Haven #${user.id}) sumo la cuenta del foro #${sm.foroUserId}: ${r.mensajes} mensajes, ${r.megusta} me gusta, ${r.votos} votos`);
    return json(res, 200, { ok: true, mensajes: r.mensajes, megusta: r.megusta, votos: r.votos });
  } catch (err) {
    warn('sumar foro:', err.message);
    return json(res, 500, { error: 'Algo falló. Probá de nuevo en un momento.' });
  }
}

module.exports = { setup, marcar, desmarcar, sinClave, handle, entrar, habilitarForo, cuentaForo };
