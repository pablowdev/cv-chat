// Bienvenida diferida por mail + recordatorios de confirmacion de email para cuentas nuevas.
//
//  1) Mail de bienvenida (3 h despues de registrarse, una sola vez por cuenta):
//     A cuentas reales (no invitados, no revisores) con email confirmado, creadas hace entre 3 h y 7 dias,
//     que no se dieron de baja (puente_resumen_bajas). Desde el 26/12/2026 (el dueño) es una invitacion a saludar en el
//     chat y nada mas: nombra el juego por el que vino cada persona y el boton abre el chat con un saludo escrito
//     (saludar.js). Con baja en 1 toque (reutiliza el enlace firmado de resumen-semanal.js).
//     Sale de dia (DESDE a HASTA, hora de Argentina): a quien va a saludar, que le conteste alguien. A quien ya escribio
//     en el chat no se le manda: queda anotado como hecho.
//
//  2) Recordatorios de confirmacion (hasta 2 avisos espaciados):
//     A cuentas reales creadas hace entre 3 h y 14 dias cuyo email sigue sin confirmar (puente_emails.confirmado = 0):
//       - Recordatorio #1: desde las 3 h del registro.
//       - Recordatorio #2 (ultimo): desde las 36 h del registro y al menos 24 h despues del #1.
//     Renueva el enlace y el codigo de 6 numeros (email.enviarRecordatorioConfirmacion) en el idioma de la cuenta.
//
// Seguridad de cupo:
//   - Revisa email.hayLugarMasivo() antes de cada envio (nunca toca la reserva de codigos de entrada).
//   - Guarda cada envio en puente_bienvenida_mail (user_id, tipo) para no repetir aunque reinicie el servidor.
//   - PUENTE_BIENVENIDA_MAIL=0 lo apaga.

const HORA = 3600e3;
const DIA = 864e5;
const PAUSA_MS = 1500;
const ESPERA_BIENVENIDA_MS = 3 * HORA;
const VENTANA_BIENVENIDA_MS = 7 * DIA;
const ESPERA_CONFIRMAR_1_MS = 3 * HORA;
const ESPERA_CONFIRMAR_2_MS = 36 * HORA;
const SEPARACION_CONFIRMAR_MS = 24 * HORA;
const VENTANA_CONFIRMAR_MS = 14 * DIA;
const DESDE = 11, HASTA = 23; // a que horas sale la bienvenida (de Argentina)

let db = null, log = () => {}, warn = () => {}, publicUrl = '';
let corriendo = false;

function setup(ctx) {
  ({ db, log, warn } = ctx);
  publicUrl = String(ctx.publicUrl || process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  db.exec(`
    CREATE TABLE IF NOT EXISTS puente_bienvenida_mail (
      user_id INTEGER NOT NULL,
      tipo TEXT NOT NULL,
      cuando INTEGER NOT NULL,
      PRIMARY KEY (user_id, tipo)
    );
  `);
  if (String(process.env.PUENTE_BIENVENIDA_MAIL || '1').trim() === '0') return;
  setInterval(() => revisar().catch((err) => warn('bienvenida-mail:', err.message)), 20 * 60e3).unref();
  setTimeout(() => revisar().catch((err) => warn('bienvenida-mail:', err.message)), 3 * 60e3).unref();
  log('bienvenida-mail: encendido (bienvenida diferida + recordatorios de confirmacion)');
}

const horaAR = (ms) => new Date(ms - 3 * HORA).getUTCHours();

function esRevisor(uid) {
  try { return require('./revisores.js').esRevisor(db, uid); } catch { return false; }
}

function bajaPara(uid) {
  try {
    const r = require('./resumen-semanal.js');
    if (typeof r.enlaceBaja === 'function') return r.enlaceBaja(uid);
  } catch { /* sin resumen */ }
  return null;
}

function pendientesBienvenida(ahoraMs = Date.now()) {
  const maxSeg = Math.floor((ahoraMs - ESPERA_BIENVENIDA_MS) / 1000);
  const minSeg = Math.floor((ahoraMs - VENTANA_BIENVENIDA_MS) / 1000);
  const rows = db.prepare(`
    SELECT u.id, COALESCE(u.display_name, u.username) nombre, e.email
    FROM users u
    JOIN puente_emails e ON e.haven_user_id = u.id AND e.confirmado = 1
    WHERE IFNULL(u.is_guest, 0) = 0
      AND u.username != 'discord-historial'
      AND NOT EXISTS (SELECT 1 FROM bans bn WHERE bn.user_id = u.id)
      AND CAST(strftime('%s', u.created_at) AS INTEGER) BETWEEN ? AND ?
      AND NOT EXISTS (SELECT 1 FROM puente_resumen_bajas b WHERE b.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM puente_bienvenida_mail m WHERE m.user_id = u.id AND m.tipo = 'bienvenida')
    ORDER BY u.id ASC
  `).all(minSeg, maxSeg);
  return rows.filter((u) => !esRevisor(u.id));
}

function pendientesConfirmacion(ahoraMs = Date.now()) {
  const minSeg = Math.floor((ahoraMs - VENTANA_CONFIRMAR_MS) / 1000);
  const max1Seg = Math.floor((ahoraMs - ESPERA_CONFIRMAR_1_MS) / 1000);
  const max2Seg = Math.floor((ahoraMs - ESPERA_CONFIRMAR_2_MS) / 1000);
  const sep2Ms = ahoraMs - SEPARACION_CONFIRMAR_MS;

  const primero = db.prepare(`
    SELECT u.id, COALESCE(u.display_name, u.username) nombre, e.email, 1 AS intento, 'confirmar-1' AS tipo
    FROM users u
    JOIN puente_emails e ON e.haven_user_id = u.id AND e.confirmado = 0
    WHERE IFNULL(u.is_guest, 0) = 0
      AND u.username != 'discord-historial'
      AND NOT EXISTS (SELECT 1 FROM bans bn WHERE bn.user_id = u.id)
      AND CAST(strftime('%s', u.created_at) AS INTEGER) BETWEEN ? AND ?
      AND NOT EXISTS (SELECT 1 FROM puente_bienvenida_mail m WHERE m.user_id = u.id AND m.tipo = 'confirmar-1')
    ORDER BY u.id ASC
  `).all(minSeg, max1Seg);

  const segundo = db.prepare(`
    SELECT u.id, COALESCE(u.display_name, u.username) nombre, e.email, 2 AS intento, 'confirmar-2' AS tipo
    FROM users u
    JOIN puente_emails e ON e.haven_user_id = u.id AND e.confirmado = 0
    JOIN puente_bienvenida_mail m1 ON m1.user_id = u.id AND m1.tipo = 'confirmar-1' AND m1.cuando <= ?
    WHERE IFNULL(u.is_guest, 0) = 0
      AND u.username != 'discord-historial'
      AND NOT EXISTS (SELECT 1 FROM bans bn WHERE bn.user_id = u.id)
      AND CAST(strftime('%s', u.created_at) AS INTEGER) BETWEEN ? AND ?
      AND NOT EXISTS (SELECT 1 FROM puente_bienvenida_mail m2 WHERE m2.user_id = u.id AND m2.tipo = 'confirmar-2')
    ORDER BY u.id ASC
  `).all(sep2Ms, minSeg, max2Seg);

  return [...primero, ...segundo].filter((u) => !esRevisor(u.id));
}

// u: { id, nombre }. juego: por cual vino ('' si no se sabe)
function armarBienvenida(u, juego, en) {
  const saludar = require('./saludar.js');
  const nombre = String(u.nombre || '').trim(), para = saludar.paraQue(juego, en);
  const boton = saludar.enlace(publicUrl, juego, 'mail');
  if (en) {
    return {
      asunto: `${nombre ? nombre + ', come' : 'Come'} say hi on CV Chat`,
      titulo: 'Come say hi 👋',
      parrafos: [`Hi${nombre ? ', ' + nombre : ''}! ${para ? `The account you made to ${para} also works on CV Chat` : 'Your account lets you talk on CV Chat'}, where the club talks every day: games, music, politics, memes and whatever comes up.`],
      boton: ['Say hi', boton],
      pie: 'We send this email only once, because you created your account at Círculo Vicioso.',
    };
  }
  return {
    asunto: `${nombre ? nombre + ', pasá' : 'Pasá'} a saludar por CV Chat`,
    titulo: 'Pasá a saludar 👋',
    parrafos: [`¡Hola${nombre ? ', ' + nombre : ''}! ${para ? `La cuenta que te hiciste para ${para} también sirve para CV Chat` : 'Con tu cuenta ya podés escribir en CV Chat'}, donde la gente del club charla todos los días: juegos, música, política, memes y lo que venga.`],
    boton: ['Ir a saludar', boton],
    pie: 'Te mandamos este mail una sola vez, por haber creado tu cuenta en Círculo Vicioso.',
  };
}

async function revisar(deps = {}) {
  if (corriendo || !db) return { bienvenidas: 0, recordatorios: 0 };
  const email = deps.email || require('./email.js');
  if (!email.on()) return { bienvenidas: 0, recordatorios: 0 };
  const ahoraMs = typeof deps.ahora === 'number' ? deps.ahora : Date.now();
  const pausaMs = typeof deps.pausaMs === 'number' ? deps.pausaMs : PAUSA_MS;

  corriendo = true;
  let bienvenidas = 0, recordatorios = 0, fallas = 0;
  try {
    // 1) Recordatorios de confirmacion (prioridad: destraba cuentas nuevas sin confirmar)
    for (const u of pendientesConfirmacion(ahoraMs)) {
      if (!email.hayLugarMasivo()) {
        log(`bienvenida-mail: cupo masivo alcanzado (${recordatorios} recordatorios, ${bienvenidas} bienvenidas); sigue despues`);
        break;
      }
      const r = await email.enviarRecordatorioConfirmacion(u.id, u.intento);
      if (r && r.skip) {
        db.prepare('INSERT OR IGNORE INTO puente_bienvenida_mail (user_id, tipo, cuando) VALUES (?, ?, ?)').run(u.id, u.tipo, ahoraMs);
        continue;
      }
      if (!r || !r.ok) {
        if (++fallas >= 3) { warn('bienvenida-mail: tres fallas seguidas, se corta por ahora'); break; }
        continue;
      }
      fallas = 0;
      db.prepare('INSERT OR IGNORE INTO puente_bienvenida_mail (user_id, tipo, cuando) VALUES (?, ?, ?)').run(u.id, u.tipo, ahoraMs);
      db.prepare('INSERT INTO puente_email_envios (enviado, tipo, clave) VALUES (?, ?, ?)').run(ahoraMs, 'recordar-confirmar', String(u.id));
      recordatorios++;
      if (pausaMs > 0) await new Promise((res) => setTimeout(res, pausaMs));
    }

    // 2) Mail de bienvenida diferido para cuentas confirmadas
    const deDia = horaAR(ahoraMs) >= DESDE && horaAR(ahoraMs) < HASTA;
    if (fallas < 3 && deDia) {
      const saludar = require('./saludar.js');
      for (const u of pendientesBienvenida(ahoraMs)) {
        const escribio = saludar.yaEscribio(u.id);
        if (escribio === null) continue; // (no se sabe: la proxima vez)
        if (escribio) { db.prepare('INSERT OR IGNORE INTO puente_bienvenida_mail (user_id, tipo, cuando) VALUES (?, ?, ?)').run(u.id, 'bienvenida', ahoraMs); continue; }
        if (!email.hayLugarMasivo()) {
          log(`bienvenida-mail: cupo masivo alcanzado (${recordatorios} recordatorios, ${bienvenidas} bienvenidas); sigue despues`);
          break;
        }
        const en = typeof email.idiomaDe === 'function' && email.idiomaDe(u.id) === 'en';
        const m = armarBienvenida(u, saludar.juegoDe(u.id), en);
        const baja = deps.baja ? deps.baja(u.id) : bajaPara(u.id);
        const ok = await email.sendMail(u.email, m.asunto, m.titulo, m.parrafos, m.boton, m.pie, Object.assign({ en }, baja ? { baja } : {}));
        if (!ok) {
          if (++fallas >= 3) { warn('bienvenida-mail: tres fallas seguidas, se corta por ahora'); break; }
          continue;
        }
        fallas = 0;
        db.prepare('INSERT OR IGNORE INTO puente_bienvenida_mail (user_id, tipo, cuando) VALUES (?, ?, ?)').run(u.id, 'bienvenida', ahoraMs);
        db.prepare('INSERT INTO puente_email_envios (enviado, tipo, clave) VALUES (?, ?, ?)').run(ahoraMs, 'bienvenida', String(u.id));
        bienvenidas++;
        if (pausaMs > 0) await new Promise((res) => setTimeout(res, pausaMs));
      }
    }

    if (recordatorios || bienvenidas) {
      log(`bienvenida-mail: ${recordatorios} recordatorio${recordatorios === 1 ? '' : 's'} de confirmacion, ${bienvenidas} bienvenida${bienvenidas === 1 ? '' : 's'}`);
    }
    return { bienvenidas, recordatorios };
  } finally {
    corriendo = false;
  }
}

module.exports = {
  setup,
  revisar,
  _test: { pendientesBienvenida, pendientesConfirmacion, armarBienvenida },
};
