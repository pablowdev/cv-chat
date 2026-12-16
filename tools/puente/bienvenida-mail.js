// Bienvenida diferida por mail + recordatorios de confirmacion de email para cuentas nuevas.
//
//  1) Mail de bienvenida (3 h despues de registrarse, una sola vez por cuenta):
//     A cuentas reales (no invitados, no revisores) con email confirmado, creadas hace entre 3 h y 7 dias,
//     que no se dieron de baja (puente_resumen_bajas). Muestra los temas activos del foro, los juegos del club
//     y el enlace directo a CV Chat, con baja en 1 toque (reutiliza el enlace firmado de resumen-semanal.js).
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

let db = null, log = () => {}, warn = () => {}, publicUrl = '', foroUrl = '', juegosUrl = '';
let corriendo = false;

function urlsDesde(pub) {
  const clean = String(pub || process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  let dom = String(process.env.CUENTA_DOMINIO || '').replace(/^\.+/, '').toLowerCase();
  if (!dom && clean) {
    try {
      const parts = new URL(clean).hostname.split('.');
      if (parts.length >= 3) dom = parts.slice(1).join('.');
    } catch { /* sin dominio */ }
  }
  const foro = String(process.env.FORO_URL || (dom ? `https://foro.${dom}` : '')).replace(/\/+$/, '');
  const juegos = dom ? `https://juegos.${dom}` : (clean ? `${clean}/app?juegos` : '');
  return { publicUrl: clean, foroUrl: foro, juegosUrl: juegos };
}

function setup(ctx) {
  ({ db, log, warn } = ctx);
  ({ publicUrl, foroUrl, juegosUrl } = urlsDesde(ctx.publicUrl));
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

const corto = (t, n) => {
  t = String(t || '').trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
};

function esRevisor(uid) {
  try { return require('./revisores.js').esRevisor(db, uid); } catch { return false; }
}

function temasForo(limite = 3) {
  try {
    const lista = require('/app/src/foroWeb.js').recientes(db, limite);
    return Array.isArray(lista) ? lista.slice(0, limite) : [];
  } catch {
    return [];
  }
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

function armarBienvenida(u, foro, en) {
  const nombre = String(u.nombre || '').trim();
  if (en) {
    const p = [
      `Hi${nombre ? ' ' + nombre : ''}! Thanks for joining Círculo Vicioso. Your account works everywhere in the club: CV Chat, the forum, and all games.`,
      { titulo: '🎮 Games ready to play with your account' },
      'Worms Armageddon, Cstrike 1.6, Elastomania, Truco, Pool, Chess, Curveball, Global Siege, Hanzi Quest, CV Hotel, and Capa 2.',
    ];
    if (juegosUrl) p.push({ texto: 'Browse all club games →', url: juegosUrl });
    if (foro && foro.length) {
      p.push({ titulo: '📰 Active discussions on CV Forum' });
      for (const f of foro) {
        p.push({ texto: `${corto(f.tema, 72)}${f.respuestas ? ` (${f.respuestas})` : ''}`, url: f.url });
      }
      if (foroUrl) p.push({ texto: 'Open CV Forum →', url: foroUrl });
    }
    p.push({ titulo: '💬 Drop by CV Chat' });
    p.push("That's where we organize Worms and CS matches, chat about games, movies, and tech, and earn CV Coins by participating.");
    return {
      asunto: `Welcome to Círculo Vicioso${nombre ? ', ' + nombre : ''}!`,
      titulo: 'Welcome to Círculo Vicioso!',
      parrafos: p,
      boton: ['Open CV Chat', `${publicUrl}/app`],
      pie: "You're receiving this one-time welcome email because you joined Círculo Vicioso.",
    };
  }

  const p = [
    `¡Hola${nombre ? ' ' + nombre : ''}! Gracias por sumarte a Círculo Vicioso. Tu cuenta ya sirve en todo el club: el chat, el foro y todos los juegos.`,
    { titulo: '🎮 Todo lo que podés jugar con tu cuenta' },
    'Worms Armageddon, Cstrike 1.6, Elastomania, Truco, Pool, Ajedrez, Curveball, Global Siege, Hanzi Quest, CV Hotel y Capa 2.',
  ];
  if (juegosUrl) p.push({ texto: 'Ver todos los juegos del club →', url: juegosUrl });
  if (foro && foro.length) {
    p.push({ titulo: '📰 Lo que se está hablando en el foro' });
    for (const f of foro) {
      p.push({ texto: `${corto(f.tema, 72)}${f.respuestas ? ` (${f.respuestas})` : ''}`, url: f.url });
    }
    if (foroUrl) p.push({ texto: 'Entrar a CV Foro →', url: foroUrl });
  }
  p.push({ titulo: '💬 Pasate por CV Chat' });
  p.push('Ahí armamos partidas de Worms y Cstrike, charlamos de juegos, pelis y tecnología, y además sumás CV Coins de bienvenida al participar.');
  return {
    asunto: `¡Bienvenido a Círculo Vicioso${nombre ? ', ' + nombre : ''}!`,
    titulo: '¡Bienvenido a Círculo Vicioso!',
    parrafos: p,
    boton: ['Entrar a CV Chat', `${publicUrl}/app`],
    pie: 'Te mandamos este mail una sola vez por haberte sumado a Círculo Vicioso.',
  };
}

async function revisar(deps = {}) {
  if (corriendo || !db) return { bienvenidas: 0, recordatorios: 0 };
  const email = deps.email || require('./email.js');
  if (!email.on()) return { bienvenidas: 0, recordatorios: 0 };
  const ahoraMs = typeof deps.ahora === 'number' ? deps.ahora : Date.now();
  const pausaMs = typeof deps.pausaMs === 'number' ? deps.pausaMs : PAUSA_MS;
  const foro = Array.isArray(deps.foro) ? deps.foro : temasForo(3);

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
    if (fallas < 3) {
      for (const u of pendientesBienvenida(ahoraMs)) {
        if (!email.hayLugarMasivo()) {
          log(`bienvenida-mail: cupo masivo alcanzado (${recordatorios} recordatorios, ${bienvenidas} bienvenidas); sigue despues`);
          break;
        }
        const en = typeof email.idiomaDe === 'function' && email.idiomaDe(u.id) === 'en';
        const m = armarBienvenida(u, foro, en);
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
  _test: { pendientesBienvenida, pendientesConfirmacion, armarBienvenida, urlsDesde },
};
