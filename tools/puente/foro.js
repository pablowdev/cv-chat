// Las cuentas del foro viejo, en las cuentas de CV Chat.
//
// El foro es de CV Chat desde el 3/12/2026 (haven/src/foro.js y foroWeb.js), con la cuenta de siempre: no hay otra cuenta
// que conectar. Lo que queda del de antes es quien era cada uno:
//  - puente_foro: que cuenta de CV Chat es cada persona del foro viejo. La lee clave.js, foro-servicio.js (sus mensajes
//    privados de alla) y solicitudes.js, y la escribe habilitar (haven/src/foro.js) cuando alguien suma la suya con el
//    codigo que le llega a su mail del foro (clave.js).
//  - foro_viejo_personas (la deja el pasaje del foro): las personas, con la cuenta de quien ya sumo la suya.
// (Hasta el 10/12/2026 aca se entraba, se creaba la cuenta y se la unia con el foro viejo; ese foro ya no existe.)

let db;

function setup(ctx) {
  db = ctx.db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS puente_foro (
      haven_user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      foro_user_id INTEGER NOT NULL UNIQUE,
      foro_username TEXT NOT NULL,
      foro_avatar TEXT,
      vinculado TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);
  // ("cuentas del foro: listo" como siempre: deploy/desplegar.mjs compara los modulos "listo" de antes y despues de reiniciar)
  ctx.log('cuentas del foro: listo (las del foro viejo se suman con un codigo a su mail, clave.js)');
}

// Para "Mi cuenta" de la web (cuenta.js): la cuenta del foro viejo que ya es parte de la suya { usuario, nombre }, o null.
// Por foro_viejo_personas, igual que "Sumar tu cuenta del foro" (clave.js): en puente_foro hay ademas cuentas que el foro
// viejo creaba solas al entrar con la de CV Chat, sin nada escrito ahi, y esa gente puede tener otra de antes
function info(havenUserId) {
  let p = null;
  try { p = db.prepare('SELECT usuario, nombre FROM foro_viejo_personas WHERE haven_user_id = ? ORDER BY userid LIMIT 1').get(havenUserId); } catch { /* sin el foro viejo */ }
  if (!p) return null;
  const usuario = p.usuario || p.nombre || '';
  return { usuario, nombre: p.nombre || usuario };
}

module.exports = { setup, info };
