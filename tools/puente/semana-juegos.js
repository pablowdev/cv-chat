// Los juegos en el resumen de la semana, el que sale los lunes en #que-paso (logros.js): cuanta gente jugo y cuantas horas,
// los juegos con mas gente, los que mas partidas jugaron, quien gano el torneo y los records nuevos de Elastomania
// (el dueño, 28/12/2026: "quisiera que sumes estadisticas de los juegos").
//
// Sale todo de lo que ya se guarda: el tiempo de uso (uso.js), las partidas que cada juego le pasa al chat
// (juegos-registro.js, conChat), el torneo (torneo.js) y los tiempos de Elastomania (elasto.js). La linea que no tiene
// nada interesante no se pone. Con nombre van solo cuentas: ni invitados ni los que eligieron aparecer invisibles. Y de
// cada uno, lo que ya se ve en su perfil (cuantas partidas): nunca sus horas ni contra quien jugo.

const AR = 3 * 3600 * 1000; // Argentina, UTC-3 todo el año (los dias de puente_uso son de aca)
const diaAR = (ms) => new Date(ms - AR).toISOString().slice(0, 10);
const MIN_SEG = 60; // menos de un minuto en un juego es haberlo abierto, no haberlo jugado
const MIN_GENTE = 5, MIN_PARTIDAS = 3; // con menos que esto no hay nada para contar
const OCULTOS = new Set(['invisible', 'offline']);

const num = (n) => Number(n).toLocaleString('es-AR');
const mayores = (mapa, n) => [...mapa].sort((a, b) => b[1] - a[1]).slice(0, n);

// desde y hasta: en ms (hasta no se incluye). registro: para las pruebas
function datos(db, desde, hasta, registro = require('./juegos-registro.js')) {
  const filas = (sql, ...a) => { try { return db.prepare(sql).all(...a); } catch { return []; } }; // (un juego sin su tabla)
  const cuentas = new Map(filas("SELECT id, COALESCE(NULLIF(display_name, ''), username) nombre, status FROM users WHERE COALESCE(is_guest, 0) = 0").map((u) => [u.id, u]));
  const conNombre = (id) => { const u = cuentas.get(id); return !!u && !OCULTOS.has(String(u.status || '').toLowerCase()); };
  const top = (mapa, n = 3) => mayores(mapa, n).map(([id, cuantas]) => ({ nombre: cuentas.get(id).nombre, n: cuantas }));
  const lunes = diaAR(desde), domingo = diaAR(hasta - 1);

  // Los juegos abiertos a todos, con el nombre de su ficha
  const abiertos = registro.lista().filter((j) => registro.abierto(j));
  const nombres = new Map(abiertos.flatMap((j) => j.estadisticas.map((e) => [e.id, e.nombre])));

  // Quien jugo y cuanto (sin "j:juegos", que es la sala donde se elige)
  const gente = new Set(), porJuego = new Map();
  let seg = 0;
  for (const r of filas("SELECT seccion, user_id, SUM(seg) seg FROM puente_uso WHERE seccion LIKE 'j:%' AND dia >= ? AND dia <= ? GROUP BY seccion, user_id", lunes, domingo)) {
    const juego = nombres.get(r.seccion.slice(2));
    if (!juego || !cuentas.has(r.user_id) || r.seg < MIN_SEG) continue;
    gente.add(r.user_id); seg += r.seg;
    porJuego.set(juego, (porJuego.get(juego) || 0) + 1);
  }

  // Las partidas terminadas de cada uno, en todos los juegos que las guardan
  const partidas = new Map();
  for (const { ficha, chat } of registro.conChat()) {
    if (!chat.partidas || !abiertos.some((j) => j.id === ficha.id)) continue;
    let l = [];
    try { l = chat.partidas.leer() || []; } catch { continue; } // (un juego que falla no tira a los demas)
    for (const p of l) {
      if (!p || !(p.fin >= desde && p.fin < hasta) || !Array.isArray(p.humanos)) continue;
      for (const h of new Set(p.humanos)) if (conNombre(h)) partidas.set(h, (partidas.get(h) || 0) + 1);
    }
  }
  for (const [id, n] of partidas) if (n < MIN_PARTIDAS) partidas.delete(id);

  // El torneo del fin de semana, si se jugo (el resultado ya salio con su nombre)
  let torneo = null;
  for (const t of filas("SELECT juego, resultado FROM puente_torneos WHERE estado = 'pagado' AND sabado >= ? AND sabado <= ?", lunes, domingo)) {
    try {
      const g = JSON.parse(t.resultado).podio[0];
      torneo = { juego: nombres.get(t.juego) || t.juego, nombre: (cuentas.get(g.u) || {}).nombre || g.nombre };
    } catch { /* sin resultado */ }
  }

  // Los records del club que se hicieron esta semana en Elastomania, contados como el propio juego (elasto.js,
  // recordsPorNivel): de cada nivel, el mejor tiempo de una cuenta que sigue; en un empate, el primero
  const records = new Map(), vistos = new Set();
  if (nombres.has('elasto')) {
    for (const r of filas('SELECT nivel, user_id, actualizado FROM puente_elasto_tiempos ORDER BY tiempo_cs, actualizado')) {
      if (vistos.has(r.nivel) || !cuentas.has(r.user_id)) continue;
      vistos.add(r.nivel);
      if (r.actualizado >= desde && r.actualizado < hasta && conNombre(r.user_id)) records.set(r.user_id, (records.get(r.user_id) || 0) + 1);
    }
  }

  return { personas: gente.size, horas: Math.round(seg / 3600), juegos: mayores(porJuego, 3).map(([nombre, n]) => ({ nombre, n })),
    partidas: top(partidas), torneo, records: { juego: nombres.get('elasto') || '', quienes: top(records) } };
}

// Las lineas del mensaje (ninguna, si casi nadie jugo). Los dibujitos, con color: 🎮 y 🔝 son grises y no se ven en lo oscuro
function renglones(d) {
  if (!d || d.personas < MIN_GENTE) return [];
  const lista = (l, primero = '') => l.map((x, i) => `${x.nombre} (${num(x.n)}${i ? '' : primero})`).join(' · ');
  const medallas = ['🥇 ', '🥈 ', '🥉 '];
  const out = [`👾 **${num(d.personas)} personas jugaron${d.horas > 1 ? ` ${num(d.horas)} horas** entre todas` : '**'}`];
  if (d.juegos.length > 1) out.push(`📊 **Los juegos con más gente:** ${lista(d.juegos)}`);
  if (d.partidas.length) out.push(`🕹️ **Los que más partidas jugaron:** ${lista(d.partidas.map((x, i) => ({ ...x, nombre: medallas[i] + x.nombre })))}`);
  if (d.torneo) out.push(`🏆 **Torneo de ${d.torneo.juego}:** ganó ${d.torneo.nombre}`);
  const r = d.records.quienes;
  if (r.length) out.push(`🏍️ **Récords nuevos en ${d.records.juego}:** ${lista(r, r[0].n === 1 ? ' nivel' : ' niveles')}`);
  return out;
}

module.exports = { datos, renglones };
