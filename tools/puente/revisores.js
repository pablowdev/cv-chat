// Cuentas de revision de las tiendas (Google Play): entran con usuario y contraseña desde cualquier dispositivo, sin el
// codigo por mail de dispositivo nuevo (dospasos.js) ni el cartel que exige confirmar el mail (vincular.js,
// /puente/api/email/estado). Los revisores de Google no pueden recibir codigos: sin esto no pasaban de la pantalla de
// entrar (el dueño, 5/12/2026).
//
// La lista no va al repositorio: /data/puente-revisores.txt (haven-data en el servidor), un nombre de usuario por
// renglon (los que empiezan con # no cuentan). Se vuelve a leer cuando cambia. Solo valen cuentas comunes: una cuenta
// de administrador nunca se saltea nada aunque este en la lista, y si la cuenta usa la app de codigos (TOTP), esa sigue
// pidiendose (dospasos.js solo saltea el codigo por mail).
'use strict';
const fs = require('fs');

const ARCHIVO = process.env.PUENTE_REVISORES_ARCHIVO || '/data/puente-revisores.txt';
let leido = { mtime: -1, nombres: new Set() };

function nombres() {
  let st;
  try { st = fs.statSync(ARCHIVO); } catch { leido = { mtime: -1, nombres: new Set() }; return leido.nombres; }
  if (st.mtimeMs !== leido.mtime) {
    const n = new Set();
    for (const l of fs.readFileSync(ARCHIVO, 'utf8').split(/\r?\n/)) {
      const s = l.trim().toLowerCase();
      if (s && !s.startsWith('#')) n.add(s);
    }
    leido = { mtime: st.mtimeMs, nombres: n };
  }
  return leido.nombres;
}

// ¿Esta cuenta (id de Haven) es de revision? db: la base de Haven (better-sqlite3)
function esRevisor(db, userId) {
  try {
    const n = nombres();
    if (!n.size || !db) return false;
    const u = db.prepare('SELECT username, is_admin FROM users WHERE id = ?').get(Number(userId));
    return !!(u && !u.is_admin && n.has(String(u.username || '').toLowerCase()));
  } catch { return false; }
}

module.exports = { esRevisor, ARCHIVO };
