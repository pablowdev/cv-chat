// Partidas en juego (lo usan deploy/desplegar.mjs antes de reiniciar Haven y haven-mantenimiento.sh): imprime cada
// tabla de mesas con partidas "jugando" tocadas en los ultimos 20 minutos y al final "listo". Si solo dice "listo",
// no hay nadie jugando. Corre adentro del contenedor (docker exec -i haven node - < haven-vivas.js); solo lee la base.
// instalar.sh lo deja en /usr/local/lib/haven/haven-vivas.js.
const d = require('/app/node_modules/better-sqlite3')('/data/haven.db', { readonly: true });
const desde = Date.now() - 20 * 60e3;
for (const t of d.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'puente_%_mesas'").all().map(r => r.name)) {
  try { const n = d.prepare(`SELECT estado FROM ${t} WHERE actualizado > ?`).all(desde).filter(r => { try { return JSON.parse(r.estado).estado === 'jugando'; } catch { return false; } }).length; if (n) console.log(t, n, 'jugando (ultimos 20 min)'); } catch (e) { console.log(t, 'err', e.message); }
}
console.log('listo');
