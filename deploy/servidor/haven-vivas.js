// Partidas en juego (lo usan deploy/desplegar.mjs y deploy/armar-imagen.mjs antes de reiniciar Haven, y
// haven-mantenimiento.sh): imprime cada tabla de mesas con partidas "jugando" tocadas en los ultimos 20 minutos y al
// final "listo". Si solo dice "listo", no hay nadie jugando. Corre adentro del contenedor
// (docker exec -i haven node - < haven-vivas.js); solo lee la base. instalar.sh lo deja en
// /usr/local/lib/haven/haven-vivas.js.
// Desde el 17/12/2026 (el dueño: "cambia el control de partidas asi") cuenta una partida solo si alguno de sus jugadores
// tiene CV Chat abierto ahora (/puente/interno/conectados, conectados.js): una partida por turnos que nadie esta mirando
// (un Pool que suma un tiro por dia) ya no frena una subida. Si el chat no contesta, o no se sabe quien juega en esa
// mesa, la partida cuenta, como antes.
const d = require('/app/node_modules/better-sqlite3')('/data/haven.db', { readonly: true });
const desde = Date.now() - 20 * 60e3;

// Quien juega en una mesa: la lista de jugadores (Truco, Pool, Ajedrez, Curveball...) o los asientos de GlobalSiege
// (sin la compu). null: no se sabe
function jugadoresDe(g) {
  if (Array.isArray(g.jugadores)) return g.jugadores.map(Number).filter((x) => x > 0);
  if (Array.isArray(g.asientos)) return g.asientos.filter((a) => a && a.uid && !a.compu).map((a) => Number(a.uid)).filter((x) => x > 0);
  return null;
}

async function conectados() {
  try {
    const r = await fetch('http://127.0.0.1:3000/puente/interno/conectados', { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    const j = await r.json();
    return Array.isArray(j.ids) ? new Set(j.ids.map(Number)) : null;
  } catch { return null; }
}

(async () => {
  const conn = await conectados();
  for (const t of d.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'puente_%_mesas'").all().map(r => r.name)) {
    try {
      let n = 0;
      for (const r of d.prepare(`SELECT estado FROM ${t} WHERE actualizado > ?`).all(desde)) {
        let g; try { g = JSON.parse(r.estado); } catch { continue; }
        if (!g || g.estado !== 'jugando') continue;
        const js = conn ? jugadoresDe(g) : null;
        if (!conn || !js || !js.length || js.some((x) => conn.has(x))) n++;
      }
      if (n) console.log(t, n, 'jugando (ultimos 20 min)');
    } catch (e) { console.log(t, 'err', e.message); }
  }
  console.log('listo');
})();
