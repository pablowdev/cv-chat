// Email para recuperar la contraseña (parte del puente).
//
// Haven no tiene email. Con PUENTE_RESEND_KEY en /opt/haven/.env (una clave de
// https://resend.com con permiso solo de envio) el puente agrega:
//
//  - Registro con email obligatorio: el formulario de Haven suma el campo
//    (web/login.js) y el servidor no deja crear la cuenta sin un email valido.
//    Despues llega un mail con un enlace para confirmarlo.
//  - Cartel en /app (web/email.js) para quien todavia no tiene un email
//    confirmado: lo escribe, o usa el de su cuenta de Discord (ya confirmado
//    por Discord, sin mail de confirmacion).
//  - "¿Olvidaste tu contraseña?" (/puente/olvide): un enlace por mail, de un
//    solo uso y que vale 1 hora, para elegir una contraseña nueva. Hace lo mismo
//    que un codigo de recuperacion de Haven (cierra las sesiones y borra las
//    claves de los mensajes directos cifrados). Como la recuperacion con
//    Discord, no vale para administradores ni cuentas con verificacion en dos
//    pasos.
//
// PUENTE_EMAIL_DE es el remitente, por ejemplo "CV Chat <no-responder@tudominio>",
// con un dominio verificado en Resend. Con PUENTE_BREVO_KEY (una clave de API de https://brevo.com,
// con el mismo dominio verificado ahi) Brevo es el respaldo: si Resend llego a su tope del dia o
// falla, el mail sale por Brevo. Los emails quedan solo en la base de datos
// (tabla puente_emails); los enlaces se guardan como hash.
//
//  GET  /puente/api/email/estado        { email, confirmado, pendiente, discord }   (sesion)
//  POST /puente/api/email/guardar       { email } -> manda el mail de confirmacion   (sesion)
//  POST /puente/api/email/reenviar      vuelve a mandar el de confirmacion          (sesion)
//  POST /puente/api/email/discord       { url } para usar el email de Discord        (sesion)
//  GET  /puente/email/confirmar?t=      enlace del mail de confirmacion
//  POST /puente/api/email/olvide        { email } -> manda el enlace para cambiar la contraseña
//  GET  /puente/api/email/restablecer?t=   { usuario }
//  POST /puente/api/email/restablecer   { t, password }

const crypto = require('crypto');

const VERIFY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
// El codigo para confirmar el email desde la app (va en el mismo mail que el enlace): vence en una hora, 5 intentos
const CODIGO_TTL_MS = 60 * 60 * 1000, CODIGO_INTENTOS = 5;
const RESET_TTL_MS = 60 * 60 * 1000;
const DAILY_CAP = 95; // el plan gratis de Resend manda hasta 100 por dia
const BREVO_CAP = 290; // y el de Brevo, hasta 300
// Los envios masivos (invitaciones, la mudanza) paran antes: lo que queda es para los mails que la
// gente espera en el momento (confirmar el email, recuperar la contraseña, los codigos para entrar)
const CUPO_MASIVO = 65, CUPO_MASIVO_BREVO = 240;
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;

let db, log, warn, publicUrl, appName, setPassword;
let key = '', from = '', brevo = '';

function setup(ctx) {
  ({ db, log, warn, publicUrl, appName, setPassword } = ctx);
  key = String(process.env.PUENTE_RESEND_KEY || '').trim();
  from = String(process.env.PUENTE_EMAIL_DE || '').trim();
  brevo = String(process.env.PUENTE_BREVO_KEY || '').trim();
  if (!key) return;
  if (!from) { warn('falta PUENTE_EMAIL_DE (el remitente de los mails): el email queda apagado'); key = ''; return; }
  db.exec(`
    CREATE TABLE IF NOT EXISTS puente_emails (
      haven_user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      confirmado INTEGER NOT NULL DEFAULT 0,
      origen TEXT,
      token_hash TEXT,
      token_vence INTEGER,
      actualizado TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_puente_emails_email ON puente_emails(email);
    CREATE TABLE IF NOT EXISTS puente_email_codigos (
      haven_user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      hash TEXT NOT NULL,
      vence INTEGER NOT NULL,
      intentos INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS puente_email_cambios (
      token_hash TEXT PRIMARY KEY,
      haven_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      vence INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS puente_email_envios (
      enviado INTEGER NOT NULL,
      tipo TEXT NOT NULL,
      clave TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_puente_email_envios ON puente_email_envios(enviado);
    CREATE TABLE IF NOT EXISTS puente_email_salidos (
      enviado INTEGER NOT NULL,
      via TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_puente_email_salidos ON puente_email_salidos(enviado);
  `);
  log('email de recuperacion encendido' + (brevo ? ' (con Brevo de respaldo)' : ''));
}

const on = () => !!key;
const hash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const norm = e => String(e || '').trim().toLowerCase();
const valid = e => e.length <= 200 && EMAIL_RE.test(e);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Otra cuenta ya tiene ese email confirmado
// ── El idioma del mail de confirmacion (pedido del dueño, 27/11/2026: la gente de paises donde no se habla
// español no confirmaba). Español si el navegador esta en español, o si se conecta desde un pais de habla hispana;
// si no, ingles. Sin ningun dato, español. Queda guardado (puente_emails.idioma) para los reenvios.
const HISPANOS = new Set(['AR', 'UY', 'CL', 'PY', 'BO', 'PE', 'EC', 'CO', 'VE', 'MX', 'ES', 'CR', 'PA', 'GT', 'HN', 'SV', 'NI', 'DO', 'CU', 'PR', 'GQ']);
let conIdioma = null;
function columnaIdioma() {
  if (conIdioma === null) {
    try {
      if (!db.prepare('PRAGMA table_info(puente_emails)').all().some((c) => c.name === 'idioma')) db.exec('ALTER TABLE puente_emails ADD COLUMN idioma TEXT');
      conIdioma = true;
    } catch (err) { warn('email: idioma:', err.message); conIdioma = false; }
  }
  return conIdioma;
}
// pista: { ip, lang } de quien se esta registrando (sin pista: su ultima IP conocida)
function idiomaPara(userId, pista) {
  const lang = String((pista && pista.lang) || '').trim().toLowerCase();
  if (/^es\b/.test(lang)) return 'es';
  let ip = pista && pista.ip;
  if (!ip) { try { const r = db.prepare('SELECT ip FROM user_ips WHERE user_id = ? ORDER BY last_seen DESC LIMIT 1').get(userId); ip = r && r.ip; } catch { /* sin user_ips */ } }
  let pais = null;
  if (ip) { try { const l = require('./geo.js').buscar([ip]).get(ip); pais = l ? l[0] : null; } catch { /* sin la base de ubicaciones */ } }
  if (pais) return HISPANOS.has(pais) ? 'es' : 'en';
  if (lang) return 'en'; // (un navegador que no esta en español y ningun pais)
  return 'es';
}
const ipDe = (req) => String((req && req.headers && req.headers['x-forwarded-for']) || '').split(',').pop().trim() || (req && req.socket && req.socket.remoteAddress) || '';
// El idioma de una cuenta para cualquier mail: el guardado, o se calcula (y se guarda) con su ultima IP
function idiomaDe(userId) {
  try {
    const exp = require('./idioma.js').explicitoDe(userId);
    if (exp) return exp;
  } catch { /* sin idioma.js */ }
  try {
    if (!columnaIdioma()) return 'es';
    const r = db.prepare('SELECT idioma FROM puente_emails WHERE haven_user_id = ?').get(userId);
    if (r && r.idioma) return r.idioma;
    const i = idiomaPara(userId, null);
    if (r) db.prepare('UPDATE puente_emails SET idioma = ? WHERE haven_user_id = ?').run(i, userId);
    return i;
  } catch { return 'es'; }
}
// Los errores que llegan a las paginas de confirmar y de la contraseña nueva, en ingles
const EN = {
  'El enlace caducó o ya se usó. Pedí uno nuevo desde CV Chat.': 'The link expired or was already used. Ask for a new one from CV Chat.',
  'Ese email ya está confirmado en otra cuenta.': 'That email is already confirmed on another account.',
  'El enlace caducó o ya se usó. Pedí uno nuevo.': 'The link expired or was already used. Ask for a new one.',
  'La contraseña tiene que tener entre 8 y 128 caracteres.': 'The password must be between 8 and 128 characters.',
  'La contraseña no puede contener tu nombre de usuario.': "The password can't contain your username.",
};
const traducir = (m, en) => (en && EN[m]) || m;
const pistaDe = (req) => (req ? { ip: ipDe(req), lang: String((req.headers && req.headers['accept-language']) || '') } : null);

function takenByOther(email, userId) {
  return !!db.prepare('SELECT 1 FROM puente_emails WHERE email = ? AND confirmado = 1 AND haven_user_id != ?').get(email, userId);
}

// Un mail recien confirmado: si es el de alguien del foro viejo que todavia no habilito su cuenta, se unen (todo lo
// suyo del foro pasa a esta cuenta: haven/src/foro.js), como al pasar el foro con las cuentas del mismo mail
function alConfirmar(userId, rawEmail) {
  try {
    const r = require('/app/src/foro.js').habilitarPorEmail(db, userId, rawEmail);
    if (r && !r.error) log(`email: Haven #${userId} unida a la persona ${r.userid} del foro viejo (mismo mail): ${r.mensajes} mensajes, ${r.megusta} me gusta, ${r.votos} votos`);
    else if (r && r.error) warn(`email (foro viejo): ${r.error} (Haven #${userId})`);
  } catch (err) { if (err.code !== 'MODULE_NOT_FOUND') warn('email (foro viejo):', err.message); }
}

// El email queda confirmado sin el enlace: la persona puso el codigo que le llego ahi (dospasos.js)
function confirmarDirecto(userId, rawEmail) {
  const e = String(rawEmail || '').trim().toLowerCase();
  db.prepare(`INSERT INTO puente_emails (haven_user_id, email, confirmado, origen, token_hash, token_vence) VALUES (?, ?, 1, 'codigo', NULL, NULL)
              ON CONFLICT(haven_user_id) DO UPDATE SET email = excluded.email, confirmado = 1, token_hash = NULL, token_vence = NULL, actualizado = CURRENT_TIMESTAMP`).run(userId, e);
  alConfirmar(userId, e);
}
function status(userId) {
  const r = db.prepare('SELECT email, confirmado FROM puente_emails WHERE haven_user_id = ?').get(userId);
  return { email: r ? r.email : null, confirmado: !!(r && r.confirmado) };
}

// Limites: cuantos mails de un tipo y clave (usuario, IP, email) en la ultima hora
function recent(tipo, clave, ms = 60 * 60 * 1000) {
  return db.prepare('SELECT COUNT(*) n FROM puente_email_envios WHERE tipo = ? AND clave = ? AND enviado > ?').get(tipo, clave, Date.now() - ms).n;
}
function note(tipo, clave) {
  db.prepare('INSERT INTO puente_email_envios (enviado, tipo, clave) VALUES (?, ?, ?)').run(Date.now(), tipo, clave);
  db.prepare('DELETE FROM puente_email_envios WHERE enviado < ?').run(Date.now() - 2 * 24 * 60 * 60 * 1000);
}

const DIA_MS = 24 * 60 * 60 * 1000;
const enElDia = () => db.prepare('SELECT COUNT(*) n FROM puente_email_envios WHERE enviado > ?').get(Date.now() - DIA_MS).n;
// Los que salieron de verdad por cada servicio en las ultimas 24 horas (todos, tambien los codigos y
// los avisos que no se anotan en puente_email_envios). Para Resend vale la cuenta mas alta de las dos
const salidos = (via) => db.prepare('SELECT COUNT(*) n FROM puente_email_salidos WHERE via = ? AND enviado > ?').get(via, Date.now() - DIA_MS).n;
// Los ultimos lugares del dia son solo para los codigos de entrada (opts.codigo): los demas mails paran antes, asi
// nadie puede agotar el cupo pidiendo confirmaciones o recuperaciones y dejar a todos sin poder entrar
// (el domingo el resumen semanal llega a ~305 mails: con esto, despues siguen quedando lugares para los demas)
const RESERVA_CODIGOS = 15, RESERVA_CODIGOS_BREVO = 25;
const lugarResend = (codigo) => Math.max(salidos('resend'), enElDia()) < DAILY_CAP - (codigo ? 0 : RESERVA_CODIGOS);
const lugarBrevo = (codigo) => !!brevo && salidos('brevo') < BREVO_CAP - (codigo ? 0 : RESERVA_CODIGOS_BREVO);
// Si un envio masivo puede mandar uno mas sin comerse la reserva de los mails importantes
const hayLugarMasivo = () => enElDia() < CUPO_MASIVO + (brevo ? CUPO_MASIVO_BREVO : 0);

async function porResend(to, subject, html, text, headers) {
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ from, to: [to], subject, html, text }, headers ? { headers } : {})),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) { warn('email: Resend respondio', r.status, (await r.text().catch(() => '')).slice(0, 200)); return false; }
    return true;
  } catch (err) { warn('email: no pude mandar el mail:', err.message); return false; }
}
// El remitente "Nombre <direccion>" como lo pide Brevo
function remitente() {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1] || appName(), email: m[2].trim() } : { name: appName(), email: from };
}
async function porBrevo(to, subject, html, text, headers) {
  try {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': brevo, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(Object.assign({ sender: remitente(), to: [{ email: to }], subject, htmlContent: html, textContent: text }, headers ? { headers } : {})),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) { warn('email: Brevo respondio', r.status, (await r.text().catch(() => '')).slice(0, 200)); return false; }
    return true;
  } catch (err) { warn('email: no pude mandar el mail por Brevo:', err.message); return false; }
}

// paragraphs: textos; para el resumen semanal (resumen-semanal.js) tambien { titulo } (un subtitulo) y { texto, url }
// (una linea que es un enlace). opts.baja: el enlace para dejar de recibir ese mail (abajo y en List-Unsubscribe)
async function sendMail(to, subject, title, paragraphs, button, footer, opts = {}) {
  const codigo = !!opts.codigo;
  if (!lugarResend(codigo) && !lugarBrevo(codigo)) {
    warn(`email: se llego al limite de mails del dia${codigo ? '' : ' (fuera de la reserva para codigos)'}; no se manda`);
    return false;
  }
  const name = appName();
  const logo = publicUrl ? `${publicUrl}/puente/logo-carga.png` : '';
  const html = `<!doctype html><html lang="${opts.en ? 'en' : 'es'}"><body style="margin:0;padding:0;background:#f2f3f5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f3f5;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:32px 28px;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#2e3035">
${logo ? `<tr><td align="center" style="padding-bottom:16px"><img src="${esc(logo)}" width="88" height="88" alt="" style="display:block;border:0"></td></tr>` : ''}
<tr><td style="font-size:22px;font-weight:700;text-align:center;padding-bottom:16px">${esc(title)}</td></tr>
${paragraphs.map(p => typeof p === 'string' ? `<tr><td style="font-size:15px;line-height:1.5;padding-bottom:12px">${esc(p)}</td></tr>`
  : p && p.titulo ? `<tr><td style="font-size:17px;font-weight:700;padding:12px 0 8px">${esc(p.titulo)}</td></tr>`
  : p && p.url ? `<tr><td style="font-size:15px;line-height:1.45;padding-bottom:10px"><a href="${esc(p.url)}" style="color:#4752c4;text-decoration:none">${esc(p.texto)}</a></td></tr>` : '').join('')}
<tr><td align="center" style="padding:12px 0 20px"><a href="${esc(button[1])}" style="display:inline-block;background:#5865f2;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 24px;border-radius:8px">${esc(button[0])}</a></td></tr>
<tr><td style="font-size:12px;line-height:1.5;color:#80848e">${esc(footer)}${opts.baja ? ` <a href="${esc(opts.baja)}" style="color:#80848e">${opts.en ? 'Unsubscribe' : 'Dejar de recibir este mail'}</a>` : ''}<br><br>${opts.en ? 'If the button doesn\'t work, copy this link into your browser:' : 'Si el botón no funciona, copiá este enlace en el navegador:'}<br><span style="word-break:break-all">${esc(button[1])}</span></td></tr>
</table>
<div style="font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:12px;color:#80848e;padding-top:12px">${esc(name)}</div>
</td></tr></table></body></html>`;
  const plano = paragraphs.map(p => typeof p === 'string' ? p : p && p.titulo ? p.titulo.toUpperCase() : p && p.url ? `${p.texto}\n${p.url}` : '').filter(Boolean);
  const text = `${title}\n\n${plano.join('\n\n')}\n\n${button[0]}: ${button[1]}\n\n${footer}${opts.baja ? `\nPara dejar de recibir este mail: ${opts.baja}` : ''}\n\n${name}`;
  const headers = opts.baja ? { 'List-Unsubscribe': `<${opts.baja}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : null;
  // Primero Resend; si no tiene lugar o falla, Brevo
  let via = null;
  if (lugarResend(codigo) && await porResend(to, subject, html, text, headers)) via = 'resend';
  else if (lugarBrevo(codigo) && await porBrevo(to, subject, html, text, headers)) via = 'brevo';
  if (!via) return false;
  db.prepare('INSERT INTO puente_email_salidos (enviado, via) VALUES (?, ?)').run(Date.now(), via);
  db.prepare('DELETE FROM puente_email_salidos WHERE enviado < ?').run(Date.now() - 2 * DIA_MS);
  return true;
}

// Guarda el email (sin confirmar) y manda el enlace para confirmarlo
async function saveAndVerify(userId, rawEmail, pista) {
  const email = norm(rawEmail);
  if (!valid(email)) return { error: 'Ese email no parece válido.' };
  if (takenByOther(email, userId)) return { error: 'Ese email ya está en uso en otra cuenta.' };
  const cur = db.prepare('SELECT email, confirmado FROM puente_emails WHERE haven_user_id = ?').get(userId);
  if (cur && cur.confirmado && cur.email === email) return { ok: true, confirmado: true };
  if (recent('confirmar', String(userId)) >= 4) return { error: 'Mandamos varios mails seguidos. Probá de nuevo en un rato.' };
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare(`INSERT INTO puente_emails (haven_user_id, email, confirmado, origen, token_hash, token_vence, actualizado)
              VALUES (?, ?, 0, 'manual', ?, ?, CURRENT_TIMESTAMP)
              ON CONFLICT(haven_user_id) DO UPDATE SET email = excluded.email, confirmado = 0, origen = 'manual',
                token_hash = excluded.token_hash, token_vence = excluded.token_vence, actualizado = CURRENT_TIMESTAMP`)
    .run(userId, email, hash(token), Date.now() + VERIFY_TTL_MS);
  note('confirmar', String(userId));
  // y un codigo de 6 numeros, para confirmarlo sin salir de la app (el cartel de web/email.js lo pide)
  const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  db.prepare(`INSERT INTO puente_email_codigos (haven_user_id, email, hash, vence, intentos) VALUES (?, ?, ?, ?, 0)
              ON CONFLICT(haven_user_id) DO UPDATE SET email = excluded.email, hash = excluded.hash, vence = excluded.vence, intentos = 0`)
    .run(userId, email, hash(userId + ':' + codigo), Date.now() + CODIGO_TTL_MS);
  if (process.env.PUENTE_PRUEBA === '1') log(`email (prueba): codigo para confirmar el de Haven #${userId}: ${codigo}`);
  const u = db.prepare('SELECT username FROM users WHERE id = ?').get(userId);
  // el idioma: el que la cuenta tiene elegido (idioma.js; tambien la creada desde la pantalla en ingles), el de esta vez
  // (con la pista de quien se registra), el guardado, o por su ultima IP
  let idioma = null;
  if (columnaIdioma()) {
    const guardado = (db.prepare('SELECT idioma FROM puente_emails WHERE haven_user_id = ?').get(userId) || {}).idioma;
    idioma = require('./idioma.js').explicitoDe(userId) || (pista ? idiomaPara(userId, pista) : guardado || idiomaPara(userId, null));
    db.prepare('UPDATE puente_emails SET idioma = ? WHERE haven_user_id = ?').run(idioma, userId);
  }
  const enlace = `${publicUrl}/puente/email/confirmar?t=${token}`;
  const ok = idioma === 'en'
    ? await sendMail(email, `${codigo} is your code to confirm your email on ${appName()}`, 'Confirm your email',
      [`Hi${u ? ' ' + u.username : ''}!`, `Your code is: ${codigo}`, `Type it in ${appName()} (it expires in an hour), or tap the button. You'll also be able to use this email to recover your password if you ever forget it.`],
      ['Confirm my email', enlace],
      "If this wasn't you, just ignore this email: nothing happens unless you confirm it.", { en: true, codigo: true })
    : await sendMail(email, `${codigo} es tu código para confirmar tu email en ${appName()}`, 'Confirmá tu email',
      [`¡Hola${u ? ' ' + u.username : ''}!`, `Tu código es: ${codigo}`, `Ponelo en ${appName()} (vence en una hora), o tocá el botón. Con este email también vas a poder recuperar tu contraseña si alguna vez la olvidás.`],
      ['Confirmar mi email', enlace],
      'Si no fuiste vos, ignorá este mail: sin confirmarlo no pasa nada.', { codigo: true });
  if (ok) log(`email: mail de confirmacion para Haven #${userId}${idioma === 'en' ? ' (en ingles)' : ''}`);
  return ok || process.env.PUENTE_PRUEBA === '1' ? { ok: true, confirmado: false } : { error: 'No pudimos mandar el mail. Probá de nuevo en un rato.' };
}

// El codigo del mail de confirmacion, puesto en la app: confirma el email que esta esperando (el mismo al que se mando)
function confirmarConCodigo(userId, rawCodigo) {
  const cur = db.prepare('SELECT email, confirmado FROM puente_emails WHERE haven_user_id = ?').get(userId);
  if (cur && cur.confirmado) return { ok: true, confirmado: true, email: cur.email };
  const c = db.prepare('SELECT email, hash, vence, intentos FROM puente_email_codigos WHERE haven_user_id = ?').get(userId);
  if (!cur || !c || c.email !== cur.email || c.vence < Date.now()) return { error: 'El código venció. Tocá "Mandar otro código".' };
  if (c.intentos >= CODIGO_INTENTOS) return { error: 'Demasiados intentos. Tocá "Mandar otro código".' };
  db.prepare('UPDATE puente_email_codigos SET intentos = intentos + 1 WHERE haven_user_id = ?').run(userId);
  const codigo = String(rawCodigo == null ? '' : rawCodigo).replace(/\D/g, '');
  const a = Buffer.from(hash(userId + ':' + codigo)), b = Buffer.from(String(c.hash));
  if (codigo.length !== 6 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { error: 'Ese código no es. Revisá el último mail que te llegó.' };
  if (takenByOther(c.email, userId)) return { error: 'Ese email ya está confirmado en otra cuenta. Poné otro.' };
  db.prepare('UPDATE puente_emails SET confirmado = 1, token_hash = NULL, token_vence = NULL, actualizado = CURRENT_TIMESTAMP WHERE haven_user_id = ?').run(userId);
  db.prepare('DELETE FROM puente_email_codigos WHERE haven_user_id = ?').run(userId);
  log(`email: confirmado con el codigo para Haven #${userId}`);
  alConfirmar(userId, c.email);
  return { ok: true, confirmado: true, email: c.email };
}

async function resend(userId) {
  const cur = db.prepare('SELECT email, confirmado FROM puente_emails WHERE haven_user_id = ?').get(userId);
  if (!cur) return { error: 'Todavía no agregaste un email.' };
  if (cur.confirmado) return { ok: true, confirmado: true };
  return saveAndVerify(userId, cur.email);
}

// A quien se le puede recordar que confirme (null si no corresponde), con el enlace renovado por 7 dias
function paraRecordar(userId) {
  if (!on()) return null;
  const cur = db.prepare('SELECT email, confirmado FROM puente_emails WHERE haven_user_id = ?').get(userId);
  if (!cur || cur.confirmado) return null;
  if (takenByOther(cur.email, userId)) return null;
  if (db.prepare('SELECT 1 FROM bans WHERE user_id = ?').get(userId)) return null;
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('UPDATE puente_emails SET token_hash = ?, token_vence = ? WHERE haven_user_id = ? AND confirmado = 0')
    .run(hash(token), Date.now() + VERIFY_TTL_MS, userId);
  const u = db.prepare('SELECT COALESCE(display_name, username) nombre, username FROM users WHERE id = ?').get(userId);
  const nombre = (u && (u.nombre || u.username)) ? String(u.nombre || u.username).trim() : '';
  return { cur, nombre, usuario: (u && u.username) || '', en: idiomaDe(userId) === 'en', enlace: `${publicUrl}/puente/email/confirmar?t=${token}` };
}
// Recordatorio automatico para cuentas que todavia no confirmaron su email (bienvenida-mail.js).
// Renueva el enlace (7 dias) y manda fuera de la reserva de codigos de entrada. Sin codigo de 6 numeros (16/12/2026): vence
// en una hora y el recordatorio sale a cualquier hora, y al renovarlo pisaba el que la persona pudiera estar escribiendo.
// Tampoco a cuentas baneadas.
async function enviarRecordatorioConfirmacion(userId, intento = 1) {
  const para = paraRecordar(userId);
  if (!para) return { skip: true };
  const { cur, nombre, en, enlace } = para;
  const segundo = intento >= 2;
  // (con el ultimo aviso encendido, sin-confirmar.js, este ya no es el ultimo mail: no lo dice)
  if (segundo && require('./sin-confirmar.js').encendido()) {
    const ok = en
      ? await sendMail(cur.email, `Reminder: confirm your email on ${appName()}`, 'You still need to confirm your email',
        [`Hi${nombre ? ' ' + nombre : ''}!`, `Your ${appName()} account still needs email confirmation.`,
          `Tap the button below to unlock CV Chat, the forum, password recovery, and all club games (Worms, CV Strike, Elastomania, Truco, Pool, CV Hotel & more).`],
        ['Confirm my email now', enlace], "If this wasn't you, ignore this email.", { en: true })
      : await sendMail(cur.email, `Te falta confirmar tu email en ${appName()}`, 'Tu email sigue sin confirmar',
        [`¡Hola${nombre ? ' ' + nombre : ''}!`, `Tu cuenta en ${appName()} sigue sin email confirmado.`,
          `Con un toque en el botón de abajo queda lista para usar CV Chat, el foro, recuperar tu contraseña si la olvidás y jugar a todos los juegos del club (Worms, CV Strike, Elastomania, Truco, Pool, CV Hotel y más).`],
        ['Confirmar mi email ahora', enlace], 'Si no fuiste vos, ignorá este mail.');
    if (ok) log(`email: recordatorio #${intento} de confirmacion para Haven #${userId}${en ? ' (en ingles)' : ''}`);
    return { ok };
  }
  const ok = en
    ? (segundo
      ? await sendMail(cur.email, `Final reminder: confirm your email on ${appName()}`, 'Final reminder to confirm your email',
        [`Hi${nombre ? ' ' + nombre : ''}!`, `Just one last nudge: your ${appName()} account still needs email confirmation.`,
          `Tap the button below to unlock CV Chat, the forum, password recovery, and all club games (Worms, CV Strike, Elastomania, Truco, Pool, CV Hotel & more).`],
        ['Confirm my email now', enlace],
        "This is the last reminder we'll send about this. If this wasn't you, ignore this email.", { en: true })
      : await sendMail(cur.email, `Confirm your email on ${appName()}`, 'One last step: confirm your email',
        [`Hi${nombre ? ' ' + nombre : ''}!`, `You created your account on ${appName()}, and you just need to confirm your email to finish setting it up.`,
          `Tap the button below. That unlocks CV Chat & Forum, password recovery, and your welcome CV Coins.`],
        ['Confirm my email', enlace],
        "If you didn't create this account, just ignore this email.", { en: true }))
    : (segundo
      ? await sendMail(cur.email, `Último aviso: confirmá tu email en ${appName()}`, 'Último recordatorio para confirmar tu email',
        [`¡Hola${nombre ? ' ' + nombre : ''}!`, `Te avisamos una última vez: tu cuenta en ${appName()} sigue sin email confirmado.`,
          `Con un toque en el botón de abajo queda lista para usar CV Chat, el foro, recuperar tu contraseña si la olvidás y jugar a todos los juegos del club (Worms, CV Strike, Elastomania, Truco, Pool, CV Hotel y más).`],
        ['Confirmar mi email ahora', enlace],
        'Es el último recordatorio que te mandamos por esto. Si no fuiste vos, ignorá este mail.')
      : await sendMail(cur.email, `Confirmá tu email en ${appName()}`, 'Te falta confirmar tu email',
        [`¡Hola${nombre ? ' ' + nombre : ''}!`, `Creaste tu cuenta en ${appName()}, pero todavía falta confirmar tu email para terminarla.`,
          `Tocá el botón de abajo para confirmarlo. Así vas a poder entrar a CV Chat y al foro, recuperar tu contraseña si la olvidás y sumar tus CV Coins de bienvenida.`],
        ['Confirmar mi email', enlace],
        'Si no creaste esta cuenta, podés ignorar este mail.'));
  if (ok) log(`email: recordatorio #${intento} de confirmacion para Haven #${userId}${en ? ' (en ingles)' : ''}`);
  return { ok };
}

// El ultimo mail a una cuenta vacia, sin uso y sin confirmar, antes de borrarla (sin-confirmar.js). dia: AAAA-MM-DD, el del borrado
async function enviarUltimoAviso(userId, dia) {
  const para = paraRecordar(userId);
  if (!para) return { skip: true };
  const { cur, nombre, usuario, en, enlace } = para, f = new Date(dia + 'T12:00:00Z');
  const fecha = en ? f.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }) : f.toLocaleDateString('es-AR', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  const ok = en
    ? await sendMail(cur.email, `Your ${appName()} account will be deleted on ${fecha}`, 'Do you want to keep your account?',
      [`Hi${nombre ? ' ' + nombre : ''}!`, `You created the account ${usuario} on ${appName()}, but you never confirmed your email and you haven't used it in a while.`,
        `To keep it, tap the button before ${fecha}. That's all it takes.`,
        "If you do nothing, it will be deleted that day and the name will be free for someone else. It can't be recovered afterwards, but you can create a new one anytime."],
      ['Keep my account', enlace], "If you didn't create this account, you don't need to do anything.", { en: true })
    : await sendMail(cur.email, `Tu cuenta en ${appName()} se borra el ${fecha}`, '¿Querés quedarte con tu cuenta?',
      [`¡Hola${nombre ? ' ' + nombre : ''}!`, `Creaste la cuenta ${usuario} en ${appName()}, pero nunca confirmaste tu email y hace rato que no la usás.`,
        `Para quedártela, tocá el botón antes del ${fecha}. Con eso alcanza.`,
        'Si no hacés nada, ese día se borra y el nombre queda libre para otra persona. Después no se puede recuperar, pero podés crear otra cuando quieras.'],
      ['Quedarme con mi cuenta', enlace], 'Si no creaste esta cuenta, no hace falta que hagas nada.');
  if (ok) log(`email: ultimo aviso para Haven #${userId} (se borra el ${dia})${en ? ' (en ingles)' : ''}`);
  return { ok };
}

function confirm(token) {
  const r = token && db.prepare('SELECT haven_user_id, email, token_vence FROM puente_emails WHERE token_hash = ?').get(hash(token));
  if (!r || r.token_vence < Date.now()) return { error: 'El enlace caducó o ya se usó. Pedí uno nuevo desde CV Chat.' };
  if (takenByOther(r.email, r.haven_user_id)) return { error: 'Ese email ya está confirmado en otra cuenta.' };
  db.prepare('UPDATE puente_emails SET confirmado = 1, token_hash = NULL, token_vence = NULL, actualizado = CURRENT_TIMESTAMP WHERE haven_user_id = ?').run(r.haven_user_id);
  log(`email: confirmado para Haven #${r.haven_user_id}`);
  alConfirmar(r.haven_user_id, r.email);
  return { ok: true, email: r.email, idioma: idiomaDe(r.haven_user_id) };
}

// El email que Discord ya confirmo (al vincular, o con el boton del cartel)
function fromDiscord(userId, me) {
  const email = norm(me && me.email);
  if (!me || !me.verified || !valid(email)) return { error: 'sin-email' };
  if (takenByOther(email, userId)) return { error: 'email-ocupado' };
  db.prepare(`INSERT INTO puente_emails (haven_user_id, email, confirmado, origen, actualizado)
              VALUES (?, ?, 1, 'discord', CURRENT_TIMESTAMP)
              ON CONFLICT(haven_user_id) DO UPDATE SET email = excluded.email, confirmado = 1, origen = 'discord',
                token_hash = NULL, token_vence = NULL, actualizado = CURRENT_TIMESTAMP`).run(userId, email);
  log(`email: tomado de Discord para Haven #${userId}`);
  alConfirmar(userId, email);
  return { ok: true };
}
// Al vincular: solo si todavia no tiene uno confirmado (no pisa el que eligio)
function fromDiscordIfMissing(userId, me) {
  if (!on() || status(userId).confirmado) return;
  try { fromDiscord(userId, me); } catch (err) { warn('email de Discord:', err.message); }
}

// "¿Olvidaste tu contraseña?": siempre la misma respuesta, exista o no la cuenta
async function forgot(rawEmail, ip) {
  const email = norm(rawEmail);
  if (!valid(email)) return { error: 'Ese email no parece válido.' };
  if (recent('olvide-ip', ip) >= 6 || recent('olvide', email) >= 3) return { error: 'Pediste varios enlaces seguidos. Probá de nuevo en un rato.' };
  note('olvide-ip', ip);
  const r = db.prepare(`SELECT u.id, u.username, u.is_admin, u.totp_enabled FROM puente_emails e JOIN users u ON u.id = e.haven_user_id
                        WHERE e.email = ? AND e.confirmado = 1`).get(email);
  if (!r) return { ok: true };
  note('olvide', email);
  const en = idiomaDe(r.id) === 'en';
  if ((r.is_admin || r.totp_enabled) && en) {
    await sendMail(email, `Recover your password on ${appName()}`, 'Recover your password',
      [`Hi ${r.username}!`, "You asked to recover your password, but this account can't be recovered by email because " +
        (r.is_admin ? "it's an administrator account." : 'it has two-step verification turned on.') + ' Use one of your recovery codes.'],
      ['Go to ' + appName(), publicUrl + '/'], "If this wasn't you, ignore this email: your password didn't change.", { en: true });
    return { ok: true };
  }
  if (r.is_admin || r.totp_enabled) {
    await sendMail(email, `Recuperar tu contraseña en ${appName()}`, 'Recuperar tu contraseña',
      [`¡Hola ${r.username}!`, 'Pediste recuperar tu contraseña, pero esta cuenta no se puede recuperar por email porque ' +
        (r.is_admin ? 'es de administrador.' : 'tiene la verificación en dos pasos activada.') + ' Usá una de tus claves de recuperación.'],
      ['Ir a ' + appName(), publicUrl + '/'], 'Si no fuiste vos, ignorá este mail: tu contraseña no cambió.');
    return { ok: true };
  }
  db.prepare('DELETE FROM puente_email_cambios WHERE vence < ?').run(Date.now());
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO puente_email_cambios (token_hash, haven_user_id, vence) VALUES (?, ?, ?)').run(hash(token), r.id, Date.now() + RESET_TTL_MS);
  const ok = en
    ? await sendMail(email, `Recover your password on ${appName()}`, 'Recover your password',
      [`Hi ${r.username}!`, 'Tap the button to choose a new password. The link is valid for 1 hour and works only once.'],
      ['Choose a new password', `${publicUrl}/puente/olvide?t=${token}&en=1`],
      "If this wasn't you, ignore this email: your password doesn't change until you use the link.", { en: true })
    : await sendMail(email, `Recuperar tu contraseña en ${appName()}`, 'Recuperar tu contraseña',
      [`¡Hola ${r.username}!`, 'Tocá el botón para elegir una contraseña nueva. El enlace vale por 1 hora y sirve una sola vez.'],
      ['Elegir una contraseña nueva', `${publicUrl}/puente/olvide?t=${token}`],
      'Si no fuiste vos, ignorá este mail: tu contraseña no cambia hasta que uses el enlace.');
  if (ok) log(`email: enlace para cambiar la contraseña de "${r.username}" (Haven #${r.id})`);
  return { ok: true };
}

function resetInfo(token) {
  const r = token && db.prepare('SELECT c.vence, u.username FROM puente_email_cambios c JOIN users u ON u.id = c.haven_user_id WHERE c.token_hash = ?').get(hash(token));
  if (!r || r.vence < Date.now()) return null;
  return { usuario: r.username };
}

async function reset(token, password) {
  const r = token && db.prepare('SELECT haven_user_id, vence FROM puente_email_cambios WHERE token_hash = ?').get(hash(token));
  if (!r || r.vence < Date.now()) return { status: 404, error: 'El enlace caducó o ya se usó. Pedí uno nuevo.' };
  const user = db.prepare('SELECT id, username, is_admin, totp_enabled, password_version FROM users WHERE id = ?').get(r.haven_user_id);
  if (!user || user.is_admin || user.totp_enabled) return { status: 403, error: 'Esta cuenta no se puede recuperar por email.' };
  if (password.length < 8 || password.length > 128) return { status: 400, error: 'La contraseña tiene que tener entre 8 y 128 caracteres.' };
  if (password.toLowerCase().includes(user.username.toLowerCase())) return { status: 400, error: 'La contraseña no puede contener tu nombre de usuario.' };
  db.prepare('DELETE FROM puente_email_cambios WHERE haven_user_id = ?').run(user.id); // un solo uso
  await setPassword(user, password, 'por email');
  return { ok: true, usuario: user.username };
}

// Crearse una cuenta en Haven (POST /api/auth/register; vincular.js, antesDeRegistrar): sin un email valido no se
// crea. Devuelve { error } o { email } (normalizado). validate(body): otro error antes (los nombres reservados), o null.
// El email se guarda, y se manda el mail de confirmacion, cuando la cuenta queda creada (saveAndVerify).
function paraRegistrarse(body, validate) {
  const other = typeof validate === 'function' ? validate(body) : null;
  if (other) return { error: other };
  const email = norm(body.email);
  if (!email) return { error: 'Poné tu email: sirve para recuperar la contraseña si la olvidás.' };
  if (!valid(email)) return { error: 'Ese email no parece válido.' };
  if (takenByOther(email, 0)) return { error: 'Ese email ya está en uso en otra cuenta.' };
  return { email };
}

// Para los juegos que lo preguntan aparte (Elastomania, al guardar un tiempo): si esa cuenta ya puede (confirmados.js)
const emailConfirmadoParaJugar = (userId) => !require('./confirmados.js').falta(userId);

module.exports = { setup, on, norm, valid, status, emailConfirmadoParaJugar, sendMail, pistaDe, idiomaPara, idiomaDe, traducir, hayLugarMasivo, takenByOther, confirmarDirecto, saveAndVerify, confirmarConCodigo, resend, enviarRecordatorioConfirmacion, enviarUltimoAviso, confirm, fromDiscord, fromDiscordIfMissing, forgot, resetInfo, reset, paraRegistrarse };
