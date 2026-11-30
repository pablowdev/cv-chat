// Tercera vuelta de la prueba de Google Play (30/11/2026): antes de volver a pedir produccion (alrededor del 3/12),
// dos mails cortos, uno solo por cuenta (puente_play_ronda3):
//   - android: a quien usa CV Chat desde el navegador de Android (puente_android_web) y todavia no es tester, para que
//     pruebe la app;
//   - testers: a quien ya usa la app de Play (puente_testers_play), para que deje su opinion.
// Solo a cuentas con el email confirmado. Se corre a mano adentro del contenedor (esta fuera de tools/puente, asi
// subirlo no reinicia Haven):
//   docker exec -w /app haven node /tools/play-ronda3.js ver
//   docker exec -w /app haven node /tools/play-ronda3.js probar android|testers <id>   (solo a esa cuenta, sin anotarlo)
//   docker exec -w /app haven node /tools/play-ronda3.js mandar android|testers         (respeta el cupo masivo)

const Database = require(require.resolve('better-sqlite3', { paths: ['/app'] })); // la de Haven
const email = require('/tools/puente/email.js');

const PAUSA_MS = 1200;
const TESTER = 'https://circulovicioso.club/tester?de=android';
const OPINION = 'https://chat.circulovicioso.club/app?opinion=1';
const PLAY = 'https://play.google.com/store/apps/details?id=club.circulovicioso.chat';

const MAILS = {
  android: {
    asunto: 'Usás CV Chat en el celular: probá la app',
    titulo: 'La app de CV Chat para Android',
    parrafos: (nombre) => [
      `¡Hola ${nombre}! Vimos que entrás a CV Chat desde el navegador de tu Android.`,
      'La app es el mismo CV Chat, pero te avisa al toque cuando te escriben y la tenés a un toque en el celular. Está en prueba en Google Play y, para que Google la publique para todos, necesitamos gente que la use estos días.',
      'Son tres pasos y te llevás la medalla 📱 Tester de la app:',
      { texto: 'Instalar la app →', url: TESTER },
      'Si algo no te anda, mantené apretado el ícono de la app y tocá "Opinar". ¡Gracias por bancar al club!',
    ],
    boton: ['Instalar la app', TESTER],
    pie: 'Te llega porque usás CV Chat desde Android con este email confirmado. Es un único mail.',
  },
  testers: {
    asunto: '¿Cómo te anda la app de CV Chat?',
    titulo: '¿Cómo te anda la app?',
    parrafos: (nombre) => [
      `¡Hola ${nombre}! Gracias por probar la app de CV Chat para Android. En estos días sale la versión 1.0.7 y se actualiza sola desde Google Play.`,
      'Para publicarla para todos, Google mira que los testers la usen y cuenten qué les parece. ¿Nos dejás tu opinión? Son dos minutos:',
      { texto: 'Dejar mi opinión →', url: OPINION },
      'Y si podés, dejala también en Google Play, en "Comentarios privados para el desarrollador":',
      { texto: 'Abrir la app en Google Play →', url: PLAY },
      '¡Gracias por bancar al club!',
    ],
    boton: ['Dejar mi opinión', OPINION],
    pie: 'Te llega porque sos tester de la app de CV Chat. Es un único mail.',
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const [modo, tipo, id] = process.argv.slice(2);
  if (!['ver', 'mandar', 'probar'].includes(modo) || (modo !== 'ver' && !MAILS[tipo])) { console.log('uso: node play-ronda3.js ver | probar android|testers <id> | mandar android|testers'); process.exit(1); }
  const db = new Database('/data/haven.db');
  db.pragma('busy_timeout = 5000');
  const log = (...a) => console.log('[play-ronda3]', ...a), warn = (...a) => console.warn('[play-ronda3]', ...a);
  const appName = () => {
    const r = db.prepare("SELECT value FROM server_settings WHERE key = 'server_name'").get();
    return String(process.env.PUENTE_APP || (r && r.value) || 'CV Chat');
  };
  email.setup({ db, log, warn, publicUrl: String(process.env.PUBLIC_URL || '').replace(/\/+$/, ''), appName, setPassword: () => {} });
  if (!email.on()) { console.log('el email esta apagado'); process.exit(1); }
  db.exec('CREATE TABLE IF NOT EXISTS puente_play_ronda3 (haven_user_id INTEGER PRIMARY KEY, tipo TEXT NOT NULL, enviado INTEGER NOT NULL)');
  const base = `SELECT u.id, COALESCE(u.display_name, u.username) nombre, e.email FROM users u
    JOIN puente_emails e ON e.haven_user_id = u.id AND e.confirmado = 1
    WHERE IFNULL(u.is_guest, 0) = 0 AND u.username != 'discord-historial'
      AND u.id NOT IN (SELECT haven_user_id FROM puente_play_ronda3)`;
  const grupos = {
    android: () => db.prepare(`${base} AND u.id IN (SELECT user_id FROM puente_android_web) AND u.id NOT IN (SELECT user_id FROM puente_testers_play) ORDER BY u.id`).all(),
    testers: () => db.prepare(`${base} AND u.id IN (SELECT user_id FROM puente_testers_play) ORDER BY u.id`).all(),
  };
  const ya = (t) => db.prepare('SELECT COUNT(*) n FROM puente_play_ronda3 WHERE tipo = ?').get(t).n;
  for (const t of Object.keys(grupos)) console.log(`${t}: mandados ${ya(t)} | faltan ${grupos[t]().length}`);
  if (modo === 'ver') process.exit(0);
  const m = MAILS[tipo];
  if (modo === 'probar') {
    const u = db.prepare("SELECT u.id, COALESCE(u.display_name, u.username) nombre, e.email FROM users u JOIN puente_emails e ON e.haven_user_id = u.id AND e.confirmado = 1 WHERE u.id = ?").get(Number(id));
    if (!u) { console.log('esa cuenta no tiene email confirmado'); process.exit(1); }
    console.log(await email.sendMail(u.email, m.asunto, m.titulo, m.parrafos(u.nombre), m.boton, m.pie) ? 'prueba mandada' : 'no salio');
    process.exit(0);
  }
  const faltan = grupos[tipo]();
  let enviados = 0, fallas = 0;
  for (const p of faltan) {
    if (!email.hayLugarMasivo()) { console.log('se para aca (cupo del dia): lo que queda es para los mails de confirmar, recuperar y los codigos'); break; }
    const ok = await email.sendMail(p.email, m.asunto, m.titulo, m.parrafos(p.nombre), m.boton, m.pie);
    if (ok) {
      db.prepare('INSERT OR IGNORE INTO puente_play_ronda3 (haven_user_id, tipo, enviado) VALUES (?, ?, ?)').run(p.id, tipo, Date.now());
      db.prepare('INSERT INTO puente_email_envios (enviado, tipo, clave) VALUES (?, ?, ?)').run(Date.now(), 'play-ronda3', String(p.id));
      enviados++; fallas = 0;
    } else if (++fallas >= 3) { console.log('tres fallas seguidas: se corta (puede ser el limite del dia)'); break; }
    await sleep(PAUSA_MS);
  }
  console.log(`listo: ${enviados} mandados ahora | faltan ${faltan.length - enviados}`);
  process.exit(0);
})();
