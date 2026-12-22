// Verificacion en dos pasos para todos: un codigo por email al entrar desde un dispositivo nuevo (la
// cuenta unica: vale para la web, el chat y el foro, que entran todos por aca). El dispositivo queda
// recordado 30 dias (la cookie cv_disp, del dominio). Quien tiene la verificacion con la app de codigos
// (TOTP de Haven) sigue con esa.
//
// Donde se abre una sesion: el inicio de sesion de Haven (/api/auth/login y el paso del codigo de la app,
// /api/auth/totp/validate: haven/src/auth.js llama a sesionNueva) y entrar con Discord
// (/puente/api/entrar/sesion). En un dispositivo nuevo, en vez de la sesion vuelve
// { puenteCodigo, ticket, email } y la pagina (web/codigo.js) pide el codigo:
//   POST /puente/api/auth/codigo            { ticket, codigo }  -> la sesion que se estaba abriendo
//   POST /puente/api/auth/codigo/reenviar   { ticket }
//   POST /puente/api/auth/codigo/email      { ticket, email }   (cuenta sin email: se manda ahi, y queda confirmado)
// "Entrar con un codigo por mail" (clave.js) usa el mismo paso, con tickets fijos (el mail no se cambia)
// Entrar con Discord a una cuenta con la app de codigos: el mismo paso pide el codigo de la app
// ({ puenteCodigo, ticket, app }), siempre, como el inicio de sesion de Haven.
// y señuelos para las cuentas que no existen o no pueden entrar asi.
// Una cuenta nueva (registrarse) deja recordado el dispositivo donde se creo.

const crypto = require('crypto');
const revisores = require('./revisores.js');
const DISP_DIAS = 30;
const DISP_MS = DISP_DIAS * 24 * 60 * 60 * 1000;
const CODIGO_MS = 10 * 60 * 1000;
const INTENTOS = 5;
let db, log, warn, email, dominio = () => '', appName = () => 'CV Chat';
const tickets = new Map(); // ticket -> { userId, final, exp, hash, intentos, para, enviados }

function setup(ctx) {
  ({ db, log, warn, email } = ctx);
  if (ctx.dominio) dominio = ctx.dominio;
  if (ctx.appName) appName = ctx.appName;
  db.exec(`CREATE TABLE IF NOT EXISTS puente_dispositivos (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    disp TEXT NOT NULL,
    creado INTEGER NOT NULL,
    visto INTEGER NOT NULL,
    PRIMARY KEY (user_id, disp)
  )`);
  setInterval(() => {
    const now = Date.now();
    for (const [k, t] of tickets) if (t.exp < now) tickets.delete(k);
    try { db.prepare('DELETE FROM puente_dispositivos WHERE creado < ?').run(now - DISP_MS); } catch { /* */ }
  }, 10 * 60 * 1000).unref();
  log('dos pasos: codigo por email en cada dispositivo nuevo, listo');
}
const on = () => !!(db && email && email.on && email.on());

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
function cookieDe(req) {
  const m = String(req.headers.cookie || '').match(/(?:^|;\s*)cv_disp=([A-Za-z0-9_-]{20,100})/);
  return m ? m[1] : null;
}
function confiable(req, userId) {
  const c = cookieDe(req);
  if (!c) return false;
  const r = db.prepare('SELECT creado FROM puente_dispositivos WHERE user_id = ? AND disp = ?').get(userId, sha(c));
  if (!r || Date.now() - r.creado > DISP_MS) return false;
  db.prepare('UPDATE puente_dispositivos SET visto = ? WHERE user_id = ? AND disp = ?').run(Date.now(), userId, sha(c));
  return true;
}
// Recuerda este dispositivo para esta cuenta. Devuelve los Set-Cookie: el del dispositivo y, si la cuenta tiene un idioma
// elegido y este navegador todavia no, el del idioma (idioma.js), asi el chat ya se abre en ese
function recordar(req, userId) {
  const c = cookieDe(req) || crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare('INSERT INTO puente_dispositivos (user_id, disp, creado, visto) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, disp) DO UPDATE SET creado = excluded.creado, visto = excluded.visto')
    .run(userId, sha(c), now, now);
  const d = dominio();
  const delIdioma = require('./idioma.js').paraNavegadorNuevo(req, userId);
  return [`cv_disp=${c}; ${d ? `Domain=${d}; ` : ''}Path=/; Max-Age=${DISP_DIAS * 24 * 60 * 60}; HttpOnly; Secure; SameSite=Lax`, ...(delIdioma ? [delIdioma] : [])];
}
const tieneTotp = (userId) => !!(db.prepare('SELECT totp_enabled FROM users WHERE id = ?').get(userId) || {}).totp_enabled;
const tapar = (e) => { const [u, d] = String(e).split('@'); return (u.length <= 2 ? u[0] + '*' : u.slice(0, 2) + '*'.repeat(Math.min(6, u.length - 2))) + '@' + d; };

async function mandarCodigo(t) {
  const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  t.hash = sha(t.userId + ':' + codigo);
  t.intentos = 0;
  t.exp = Date.now() + CODIGO_MS;
  t.enviados = (t.enviados || 0) + 1;
  // Solo en la copia de prueba (prueba-todo.sh): el codigo va al registro, no por mail
  if (process.env.PUENTE_PRUEBA === '1') { log(`dos pasos (prueba): codigo para Haven #${t.userId}: ${codigo}`); return true; }
  // Habilitar la cuenta del foro viejo (clave.js): todavia no hay cuenta, el mail es el del foro
  if (t.foro) {
    return email.sendMail(t.para, `${codigo} es tu código para habilitar tu cuenta del foro en ${appName()}`, 'Tu cuenta del foro, en CV Chat',
      [`Hola ${t.foro.nombre || ''}: el foro de Círculo Vicioso ahora es parte de ${appName()}, con todo lo que escribiste. Alguien (seguramente vos) pidió habilitar tu cuenta.`, `Tu código es: ${codigo}`, 'Vence en 10 minutos. Si no fuiste vos, no hagas nada: sin el código no pasa nada.'],
      ['Abrir CV Chat', 'https://chat.' + (dominio() || 'circulovicioso.club') + '/'], 'Te llega este mail porque es el que tenías en el foro de Círculo Vicioso.', { codigo: true });
  }
  const u = db.prepare('SELECT username FROM users WHERE id = ?').get(t.userId) || {};
  if (email.idiomaDe(t.userId) === 'en') {
    return email.sendMail(t.para, `${codigo} is your code to sign in to ${appName()}`, 'Your sign-in code',
      [`Hi ${u.username || ''}: someone (probably you) is signing in to your Círculo Vicioso account from a new device.`, `Your code is: ${codigo}`, "It expires in 10 minutes. If this wasn't you, don't share it with anyone and change your password."],
      ['Open CV Chat', 'https://chat.' + (dominio() || 'circulovicioso.club') + '/'], "You're getting this email because your account asks for a code when signing in from a new device.", { en: true, codigo: true });
  }
  const ok = await email.sendMail(t.para, `${codigo} es tu código para entrar a ${appName()}`, 'Tu código para entrar',
    [`Hola ${u.username || ''}: alguien (seguramente vos) está entrando a tu cuenta de Círculo Vicioso desde un dispositivo nuevo.`, `Tu código es: ${codigo}`, 'Vence en 10 minutos. Si no fuiste vos, no lo compartas con nadie y cambiá tu contraseña.'],
    ['Abrir CV Chat', 'https://chat.' + (dominio() || 'circulovicioso.club') + '/'], 'Te llega este mail porque la cuenta pide un código al entrar desde un dispositivo nuevo.', { codigo: true });
  return ok;
}

// Abrir una sesion en un dispositivo nuevo: en vez de la sesion, el paso del codigo.
// final: lo que se devuelve cuando el codigo esta bien ({ token, user } o lo que tocara)
// opts.fijo: el codigo va solo al email confirmado (no se puede cambiar) y se reenvia una vez.
// opts.alListo: se llama con el codigo bien
async function pedir(req, userId, final, opts = {}) {
  const t = { userId, final, exp: Date.now() + CODIGO_MS, enviados: 0, fijo: !!opts.fijo, alListo: opts.alListo || null };
  const ticket = crypto.randomBytes(24).toString('base64url');
  tickets.set(ticket, t);
  const em = email.status(userId);
  if (!em.email) { t.sinEmail = true; return { puenteCodigo: true, ticket, sinEmail: true }; }
  t.para = em.email;
  t.emailConfirmado = !!em.confirmado;
  // Sin confirmar: poner el codigo que llego ahi tambien lo confirma
  if (!em.confirmado) t.nuevoEmail = em.email;
  const ok = await mandarCodigo(t);
  return { puenteCodigo: true, ticket, email: tapar(em.email), ...(ok ? {} : { noSalio: true }) };
}
// Un codigo para alguien sin cuenta todavia (la persona del foro viejo que habilita la suya: clave.js). clave: lo que
// lo identifica ('foro:<numero>'), para: su mail, foro: { nombre } para el mail. Con el codigo bien se contesta lo que
// devuelva alVerificar() (sin recordar el dispositivo: todavia no hay cuenta). Fijo: el mail no se cambia
async function pedirPara({ clave, para, foro, alVerificar }) {
  const t = { userId: String(clave), para, foro: foro || null, alVerificar, final: null, exp: Date.now() + CODIGO_MS, enviados: 0, fijo: true, emailConfirmado: true };
  const ticket = crypto.randomBytes(24).toString('base64url');
  tickets.set(ticket, t);
  const ok = await mandarCodigo(t);
  return { puenteCodigo: true, ticket, email: tapar(para), ...(ok ? {} : { noSalio: true }) };
}

// Un paso que no abre nada (clave.js): para la cuenta que no existe o no puede entrar con un codigo,
// la misma respuesta que una de verdad. Ningun codigo le sirve y "Mandar otro" no manda nada
function senuelo() {
  const ticket = crypto.randomBytes(24).toString('base64url');
  tickets.set(ticket, { userId: 0, final: null, falso: true, fijo: true, exp: Date.now() + CODIGO_MS, hash: sha(crypto.randomBytes(32).toString('hex')), intentos: 0, para: '-', enviados: 1 });
  return ticket;
}

// Entrar con Discord o con el foro a una cuenta con la app de codigos (TOTP de Haven): siempre se pide el codigo
// de la app, como al entrar con la contraseña. Con las reglas de Haven (auth.js): cada codigo sirve una vez, 10
// errores en 15 minutos frenan la cuenta (los mismos que cuentan en su inicio de sesion) y vale un codigo de respaldo.
function pedirApp(userId, final) {
  const ticket = crypto.randomBytes(24).toString('base64url');
  tickets.set(ticket, { userId, final, app: true, exp: Date.now() + CODIGO_MS, intentos: 0, enviados: 0 });
  return { puenteCodigo: true, ticket, app: true };
}
function codigoApp(req, res, json, t, ticket, dato) {
  let auth, OTPAuth;
  try { auth = require('/app/src/auth'); OTPAuth = require('/app/node_modules/otpauth'); } catch (err) {
    warn('dos pasos (app de codigos):', err.message);
    return json(res, 503, { error: 'Ahora no se puede revisar el código de la app. Entrá con tu usuario y contraseña.' });
  }
  if (auth.totpLimited(t.userId)) return json(res, 429, { error: 'Demasiados códigos equivocados. Esperá unos minutos y volvé a iniciar sesión.' });
  if (++t.intentos > INTENTOS) { tickets.delete(ticket); return json(res, 429, { error: 'Demasiados intentos: volvé a iniciar sesión.' }); }
  const u = db.prepare('SELECT username, totp_enabled, totp_secret FROM users WHERE id = ?').get(t.userId);
  if (!u || !u.totp_enabled || !u.totp_secret) { tickets.delete(ticket); return json(res, 404, { error: 'Se venció el paso: volvé a iniciar sesión.' }); }
  const code = String(dato || '').replace(/\s/g, '');
  const totp = new OTPAuth.TOTP({ issuer: 'Haven', label: u.username, algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(u.totp_secret) });
  const ok = (/^\d{6}$/.test(code) && auth.acceptTotpCode(t.userId, totp, code)) || usarRespaldo(t.userId, code);
  if (!ok) { auth.noteTotpFail(t.userId); return json(res, 400, { error: 'Ese código no es. Poné el que muestra ahora la app.' }); }
  tickets.delete(ticket);
  res.setHeader('Set-Cookie', [].concat(res.getHeader('Set-Cookie') || [], recordar(req, t.userId)));
  log(`dos pasos: codigo de la app verificado para Haven #${t.userId} (entrar con Discord o el foro)`);
  return json(res, 200, t.final);
}
// Un codigo de respaldo de Haven (XXXX-XXXX, guardado con sha256 en totp_backup_codes): sirve una vez
function usarRespaldo(userId, code) {
  const n = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (n.length !== 8) return false;
  const buscado = Buffer.from(sha(n.slice(0, 4) + '-' + n.slice(4)), 'hex');
  for (const bc of db.prepare('SELECT id, code_hash FROM totp_backup_codes WHERE user_id = ? AND used = 0').all(userId)) {
    const h = Buffer.from(String(bc.code_hash || ''), 'hex');
    if (h.length === buscado.length && crypto.timingSafeEqual(h, buscado)) {
      db.prepare('UPDATE totp_backup_codes SET used = 1 WHERE id = ?').run(bc.id);
      log(`dos pasos: codigo de respaldo usado por Haven #${userId}`);
      return true;
    }
  }
  return false;
}

async function handle(req, res, p, h) {
  const { json, readJson } = h;
  if (!['/puente/api/auth/codigo', '/puente/api/auth/codigo/reenviar', '/puente/api/auth/codigo/email'].includes(p) || req.method !== 'POST') return false;
  const body = await readJson(req) || {};
  const t = tickets.get(String(body.ticket || ''));
  if (!t || t.exp < Date.now()) return json(res, 404, { error: 'Se venció el paso: volvé a iniciar sesión.' });
  if (t.app) {
    if (p !== '/puente/api/auth/codigo') return json(res, 400, { error: 'Este paso es con el código de tu app.' });
    return codigoApp(req, res, json, t, String(body.ticket), body.codigo);
  }
  if (p === '/puente/api/auth/codigo/reenviar') {
    if (!t.para) return json(res, 400, { error: 'Poné tu email primero.' });
    if (t.enviados >= (t.fijo ? 2 : 4)) return json(res, 429, { error: 'Ya te mandamos varios códigos: revisá tu correo (y la carpeta de spam), o volvé a iniciar sesión en un rato.' });
    if (t.falso) { t.enviados++; return json(res, 200, { ok: true }); }
    const ok = await mandarCodigo(t);
    return json(res, ok ? 200 : 502, ok ? { ok: true } : { error: 'No se pudo mandar el mail. Probá de nuevo en un momento.' });
  }
  if (p === '/puente/api/auth/codigo/email') {
    // Entrar con un codigo por mail: va solo al email confirmado de la cuenta
    if (t.fijo) return json(res, 403, { error: 'Para entrar con un código, la cuenta necesita un email confirmado.' });
    // Solo para la cuenta sin email, o con uno sin confirmar (por si lo escribio mal). Un email confirmado no se
    // cambia desde aca: si no, con la contraseña (o un Discord o foro vinculado) alcanzaba para desviar el codigo
    // a otro email y quedarse con la cuenta.
    if (t.emailConfirmado) return json(res, 403, { error: 'El código va al email confirmado de tu cuenta. Si ya no tenés acceso a ese email, escribinos a pablowdev@gmail.com.' });
    // Cuentas sin email: se manda a ese (y queda confirmado al poner el codigo)
    const e = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 200) return json(res, 400, { error: 'Ese email no parece válido.' });
    if (email.takenByOther && email.takenByOther(e, t.userId)) return json(res, 409, { error: 'Ese email ya es de otra cuenta.' });
    if (t.enviados >= 4) return json(res, 429, { error: 'Demasiados intentos: volvé a iniciar sesión en un rato.' });
    t.para = e; t.nuevoEmail = e;
    const ok = await mandarCodigo(t);
    return json(res, ok ? 200 : 502, ok ? { ok: true, email: tapar(e) } : { error: 'No se pudo mandar el mail. Revisá el email y probá de nuevo.' });
  }
  // El codigo
  const codigo = String(body.codigo || '').replace(/\D/g, '');
  if (!t.hash) return json(res, 400, { error: 'Poné tu email primero.' });
  if (++t.intentos > INTENTOS) { tickets.delete(String(body.ticket)); return json(res, 429, { error: 'Demasiados intentos: volvé a iniciar sesión.' }); }
  if (codigo.length !== 6 || !crypto.timingSafeEqual(Buffer.from(sha(t.userId + ':' + codigo)), Buffer.from(t.hash))) return json(res, 400, { error: 'Ese código no es. Revisá el último mail que te llegó.' });
  tickets.delete(String(body.ticket));
  // Sin cuenta todavia (habilitar la del foro viejo): lo que arme quien pidio el codigo
  if (t.alVerificar) {
    let final = null;
    try { final = await t.alVerificar(); } catch (err) { warn('dos pasos (sin cuenta):', err.message); }
    log(`dos pasos: codigo verificado para ${t.userId}`);
    return final ? json(res, 200, final) : json(res, 500, { error: 'Algo falló. Probá de nuevo en un momento.' });
  }
  if (t.nuevoEmail && email.confirmarDirecto) email.confirmarDirecto(t.userId, t.nuevoEmail);
  res.setHeader('Set-Cookie', [].concat(res.getHeader('Set-Cookie') || [], recordar(req, t.userId)));
  log(`dos pasos: dispositivo nuevo verificado para Haven #${t.userId}`);
  if (t.alListo) { try { t.alListo(); } catch (err) { warn('dos pasos:', err.message); } }
  return json(res, 200, t.final);
}

// Una sesion nueva de Haven (haven/src/auth.js, por vincular.js sesionNueva): lo que se contesta.
//  - 'entrar' (usuario y contraseña): en un dispositivo nuevo, en vez de la sesion, el paso del codigo por email; con
//    la app de codigos (TOTP de Haven) ya se paso su codigo, y el dispositivo queda recordado.
//  - 'app' (el codigo de la app de codigos) y 'registro' (la cuenta nueva): el dispositivo queda recordado.
async function sesionNueva(req, res, como, cuerpo) {
  const id = cuerpo.user.id;
  if (como === 'entrar' && !tieneTotp(id)) {
    if (confiable(req, id)) return cuerpo;
    // (las cuentas de revision de las tiendas, revisores.js: sin el codigo por mail; el dispositivo queda recordado)
    if (revisores.esRevisor(db, id)) {
      log(`dos pasos: cuenta de revision Haven #${id}, sin codigo`);
      res.setHeader('Set-Cookie', [].concat(res.getHeader('Set-Cookie') || [], recordar(req, id)));
      return cuerpo;
    }
    return pedir(req, id, cuerpo);
  }
  res.setHeader('Set-Cookie', [].concat(res.getHeader('Set-Cookie') || [], recordar(req, id)));
  return cuerpo;
}

module.exports = { setup, on, handle, confiable, recordar, pedir, pedirPara, pedirApp, senuelo, sesionNueva, tieneTotp };
